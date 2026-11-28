import {buildMesh, components, type Mesh} from '../../../../.local-deps/vendor-atlas/gen/mesh';
import {geometryOf, sphereSpacing} from '../../../../.local-deps/vendor-atlas/gen/geometry';
import {mulberry32} from '../../../../.local-deps/vendor-atlas/gen/util';
import {drainage, accumulate} from '../../../../.local-deps/vendor-atlas/gen/erosion';
import {computeClimate} from '../../../../.local-deps/vendor-atlas/gen/climate';
import {computeCurrents} from '../../../../.local-deps/vendor-atlas/gen/currents';
import {computeSeaIce} from '../../../../.local-deps/vendor-atlas/gen/seaice';
import {Biome, classifyBiome, LAND_ICE_BELOW} from '../../../../.local-deps/vendor-atlas/gen/biomes';
import {wetlandSuitability, WETLAND_CUT} from '../../../../.local-deps/vendor-atlas/gen/wetland';
import {classOf} from '../../../../.local-deps/vendor-atlas/gen/koppen';
import {importPlates, imageTerrain, naturalTerrain, type Heights} from '../planetSource';
import type {WorldState} from '../../world/world';
import {clamp, fieldSeed, mapWidth, mapHeight, planetaryScale, type PlanetParameters} from './parameters';
import {physicalClimate} from './solar';

export type Water = 0 | 1 | 2;
export interface RiverLine {points: Float32Array; flux: number}
export interface MapData {
  width: number;
  height: number;
  elevation: Float32Array;
  water: Uint8Array;
  fieldWidth: number;
  fieldHeight: number;
  plate: Uint8Array;
  biome: Uint8Array;
  climate: Uint8Array;
  temperature: Float32Array;
  precipitation: Float32Array;
  seasonalRange: Float32Array;
  currentU: Float32Array;
  currentV: Float32Array;
  ice: Float32Array;
  rivers: RiverLine[];
  seed: number;
}

export interface NaturalWorld {
  seed: number;
  parameters: PlanetParameters;
  mesh: Mesh;
  terrain: Heights;
  water: Uint8Array;
  elevation: Float32Array;
  plate: Uint8Array;
  receiver: Int32Array;
  lakeLevel: Float32Array;
  flux: Float32Array;
  temperature: Float32Array;
  precipitation: Float32Array;
  seasonalRange: Float32Array;
  windX: Float32Array;
  windY: Float32Array;
  ice: Float32Array;
  biome: Uint8Array;
  currentU: Float32Array;
  currentV: Float32Array;
  rivers: RiverLine[];
}

type Report = (stage: string, progress: number) => void;
const wrap = (x: number, width: number) => ((x % width) + width) % width;

export function gridIndex(u: number, v: number, width: number, height: number) {
  return clamp(Math.floor(v * height), 0, height - 1) * width + wrap(Math.floor(u * width), width);
}

export function sampleHeight(source: Heights, u: number, v: number) {
  const {width, height, samples} = source;
  const x = u * width - 0.5;
  const y = clamp(v * height - 0.5, 0, height - 1);
  const row = Math.floor(y);
  const col = Math.floor(x);
  const a = wrap(col, width);
  const b = (a + 1) % width;
  const fy = y - row;
  const fx = x - col;
  const upper = row * width;
  const lower = Math.min(height - 1, row + 1) * width;
  return ((1 - fx) * samples[upper + a] + fx * samples[upper + b]) * (1 - fy) +
    ((1 - fx) * samples[lower + a] + fx * samples[lower + b]) * fy;
}

function detectInlandWater(source: Heights) {
  const {width: w, height: h, samples} = source;
  const lakes = new Uint8Array(samples.length);
  const queue = new Int32Array(samples.length);
  const component = new Int32Array(samples.length).fill(-1);
  let largest = -1;
  let max = 0;
  let id = 0;
  for (let i = 0; i < samples.length; i++) {
    if (samples[i] > 0 || component[i] >= 0) continue;
    let tail = 0;
    function enter(j: number) {
      if (samples[j] <= 0 && component[j] < 0) {
        component[j] = id;
        queue[tail++] = j;
      }
    }
    enter(i);
    for (let head = 0; head < tail; head++) {
      const c = queue[head];
      const y = Math.floor(c / w);
      const x = c - y * w;
      enter(y * w + (x + 1) % w);
      enter(y * w + (x + w - 1) % w);
      if (y > 0) enter(c - w);
      if (y + 1 < h) enter(c + w);
    }
    if (tail > max) {
      max = tail;
      largest = id;
    }
    id++;
  }
  for (let i = 0; i < lakes.length; i++) lakes[i] = component[i] >= 0 && component[i] !== largest ? 1 : 0;
  return lakes;
}

function traceRiverNetwork(mesh: Mesh, water: Uint8Array, receiver: Int32Array, flux: Float32Array,
  threshold: number, temperature: Float32Array): RiverLine[] {
  const {x, y, n} = mesh;
  const geo = geometryOf(mesh);
  const active = Uint8Array.from(water, (kind, i) =>
    kind === 0 && flux[i] >= threshold && temperature[i] >= LAND_ICE_BELOW && receiver[i] >= 0 ? 1 : 0);
  const donors = new Uint16Array(n);
  for (let i = 0; i < n; i++) if (active[i] && active[receiver[i]]) donors[receiver[i]]++;
  const network: RiverLine[] = [];
  const mid = [0, 0];
  for (let i = 0; i < n; i++) {
    if (!active[i] || donors[i] === 1) continue;
    const points = [x[i], y[i]];
    let at = i;
    let channel = flux[i];
    while (active[at]) {
      const next = receiver[at];
      if (water[next] !== 0) {
        geo.mid(at, next, mid);
        points.push(mid[0], mid[1]);
        break;
      }
      points.push(x[next], y[next]);
      if (!active[next] || donors[next] > 1) break;
      at = next;
      channel = Math.max(channel, flux[at]);
    }
    if (points.length >= 4) network.push({points: Float32Array.from(points), flux: channel / threshold});
  }
  return network;
}

export async function generateNaturalWorld(saved: WorldState, report: Report): Promise<NaturalWorld> {
  const {planet: parameters, surface, seed} = saved;
  if (!parameters || !surface || surface.mode === 'blank') throw new Error('缺少新版星球参数或地形来源。');
  let terrain: Heights;
  if (surface.mode === 'random') {
    terrain = naturalTerrain(seed, surface.land / 100, parameters, (label, fraction) => report(label, 0.36 * fraction));
  } else {
    if (surface.interpretation !== 'outline' && surface.interpretation !== 'heightmap') throw new Error('请选择轮廓或高度图。');
    report('读取地图海陆与高程', 0.06);
    const [, mime, payload] = /^data:([^;]+);base64,(.*)$/.exec(surface.image)!;
    const bytes = Uint8Array.from(atob(payload), character => character.charCodeAt(0));
    terrain = await imageTerrain(new Blob([bytes], {type: mime}), surface.interpretation, surface.seaLevel ?? 128);
    terrain.lakes = detectInlandWater(terrain);
    terrain.plates = importPlates(terrain, seed, parameters);
  }

  const scale = planetaryScale(parameters);
  report('构建球面地块', 0.39);
  const mesh = buildMesh(mapWidth, mapHeight, sphereSpacing(mapWidth, scale.cells), mulberry32(fieldSeed(seed, 2)));
  const {n, x, y} = mesh;
  const elevation = new Float32Array(n);
  const water = new Uint8Array(n);
  const land = new Uint8Array(n);
  const plate = new Uint8Array(n);
  const lakeLevel = new Float32Array(n);
  const plates = terrain.plates!;
  for (let i = 0; i < n; i++) {
    const u = x[i] / mapWidth;
    const v = y[i] / mapHeight;
    const at = gridIndex(u, v, terrain.width, terrain.height);
    const raw = terrain.samples[at];
    const lake = terrain.lakes?.[at];
    water[i] = lake ? 2 : raw > 0 ? 0 : 1;
    land[i] = water[i] === 1 ? 0 : 1;
    const z = sampleHeight(terrain, u, v);
    elevation[i] = lake ? raw : raw > 0 ? Math.max(0.05, z) : Math.min(0, z);
    plate[i] = plates.ids[gridIndex(u, v, plates.width, plates.height)];
  }
  if (!land.includes(0) || !water.includes(0)) throw new Error('地形需要同时包含海洋和陆地，请调整海平面或更换图片。');

  report('核对湖盆与排水', 0.49);
  const route = drainage(mesh, land, elevation, 0.015);
  const basins = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (water[i] === 2 || (water[i] === 0 && route.filled[i] - elevation[i] > 8)) basins[i] = 1;
  }
  for (const basin of components(mesh, basins)) {
    const authored = basin.some(i => water[i] === 2);
    if (!authored && (basin.length < 2 || basin.length > n * 0.007)) continue;
    if (surface.mode === 'image' && !authored) continue;
    for (const i of basin) {
      if (surface.mode === 'image' && water[i] !== 2) continue;
      water[i] = 2;
      lakeLevel[i] = Math.max(elevation[i] + 0.5, route.filled[i]);
    }
  }

  report('计算日照、风场和洋流', 0.58);
  const physical = physicalClimate(parameters);
  const currents = computeCurrents(mesh, water, scale.kmPerUnit);
  const climate = computeClimate(mesh, elevation, water, {
    seed: fieldSeed(seed, 3), temperature: parameters.temperature, rainfall: parameters.rainfall, physical,
  }, currents, true);
  const {temperature, precipitation, windX, windY} = climate;
  const seasonalRange = Float32Array.from(y, (value, i) => 2 * physical.seasonalAmplitude(90 - value / mapHeight * 180, water[i] === 1));
  const ice = computeSeaIce(mesh, elevation, water, temperature, windX, windY, fieldSeed(seed, 4));

  report('累积径流并描出生态', 0.72);
  const runoff = new Float32Array(n);
  const area = scale.area / n;
  for (let i = 0; i < n; i++) {
    if (!land[i]) continue;
    const pet = 250 + 22 * Math.max(0, temperature[i]);
    runoff[i] = area * (temperature[i] < LAND_ICE_BELOW ? 0.003 : Math.max(0.025, (precipitation[i] - 0.45 * pet) / 1000));
  }
  const flux = accumulate(route, land, runoff, new Float32Array(n));
  const riverThreshold = 125000;
  const wet = wetlandSuitability({mesh, elevation, water, temperature, precipitation, flux, riverThreshold, kmPerUnit: scale.kmPerUnit});
  const biome = Uint8Array.from(water, (kind, i) => kind === 0 && wet[i] >= WETLAND_CUT ? Biome.Wetland :
    classifyBiome(temperature[i], precipitation[i], kind, ice[i]));
  const rivers = traceRiverNetwork(mesh, water, route.receiver, flux, riverThreshold, temperature);
  return {seed, parameters, mesh, terrain, elevation, water, plate, receiver: route.receiver, lakeLevel,
    flux, temperature, precipitation, seasonalRange, windX, windY, ice, biome, currentU: currents.u, currentV: currents.v, rivers};
}

export function mapFromWorld(world: NaturalWorld): MapData {
  const {terrain, mesh, seed, rivers} = world;
  const width = terrain.width;
  const height = terrain.height;
  const rasterWater = new Uint8Array(width * height);
  const fieldWidth = 768;
  const fieldHeight = 384;
  const size = fieldWidth * fieldHeight;
  const refs = new Int32Array(size);
  const locate = geometryOf(mesh).locator();
  for (let y = 0; y < fieldHeight; y++) {
    for (let x = 0; x < fieldWidth; x++) {
      refs[y * fieldWidth + x] = locate((x + 0.5) * mapWidth / fieldWidth, (y + 0.5) * mapHeight / fieldHeight);
    }
  }
  for (let y = 0; y < height; y++) {
    const row = Math.floor((y + 0.5) * fieldHeight / height) * fieldWidth;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const cell = refs[row + Math.floor((x + 0.5) * fieldWidth / width)];
      rasterWater[i] = terrain.lakes?.[i] ? 2 : terrain.samples[i] <= 0 ? 1 :
        world.water[cell] === 2 && terrain.samples[i] < world.lakeLevel[cell] ? 2 : 0;
    }
  }
  const values = (field: Float32Array) => Float32Array.from(refs, i => field[i]);
  return {
    width, height, elevation: terrain.samples, water: rasterWater, fieldWidth, fieldHeight, seed, rivers,
    plate: Uint8Array.from(refs, i => world.plate[i]),
    biome: Uint8Array.from(refs, i => world.biome[i]),
    climate: Uint8Array.from(refs, i => classOf(world.temperature[i], world.seasonalRange[i], world.precipitation[i])),
    temperature: values(world.temperature), precipitation: values(world.precipitation),
    seasonalRange: values(world.seasonalRange), currentU: values(world.currentU), currentV: values(world.currentV), ice: values(world.ice),
  };
}
