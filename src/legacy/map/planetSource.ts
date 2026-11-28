import '../../../.local-deps/vendor-planet/noise.js';
import '../../../.local-deps/vendor-planet/planet.js';
import '../../../.local-deps/vendor-planet/image-heightmap.js';
import '../../../.local-deps/vendor-planet/terrain-import.js';
import {
  SKETCH_W, SKETCH_H, SKETCH_SEA, SKETCH_SHELF, SKETCH_LAND, SKETCH_HILLS,
  SKETCH_PLATEAU, SKETCH_MOUNTAIN, type Sketch,
} from '../../../.local-deps/vendor-atlas/gen/sketch';
import {FINE_W, FINE_H, FINE_LAND, FINE_WATER, GREY_W, GREY_H} from '../../../.local-deps/vendor-atlas/gen/sketchFine';
import {fieldSeed, planetaryScale, type PlanetParameters} from './natural/parameters';

type Report = (stage: string, fraction: number) => void;
export interface Heights {
  width: number;
  height: number;
  samples: Float32Array;
  lakes?: Uint8Array | null;
  plates?: PlateGrid;
}
interface PlateGrid {width: number; height: number; ids: Uint8Array | Int16Array}
interface GrayScale {
  bitDepth: number;
  seaGray: number;
  maxElevation: number;
  minElevation: number;
  invert: boolean;
}
const planetScope = self as unknown as {
  Planet: {
    build(config: Record<string, unknown>, progress: Report): {W: number; H: number; elev: Float32Array; lakeSeed: Uint8Array | null; plate: PlateGrid['ids']; cW: number; cH: number};
    hypotheticalTectonics(config: Record<string, unknown>, samples: Float32Array, progress: Report): {plate: PlateGrid['ids']};
  };
  ImageHeightmap: {convert(image: Pick<ImageData, 'width' | 'height' | 'data'> & {bitDepth: number}, target: {W: number; H: number}):
    Omit<GrayScale, 'bitDepth' | 'invert'> & {width: number; height: number; gray: Uint16Array}};
  TerrainImport: {grayElevation(gray: number, scale: GrayScale): number};
};

function geologyConfig(seed: number, width: number, height: number, land: number, p: PlanetParameters) {
  return {
    seed: fieldSeed(seed, 1), W: width, H: height, radius: p.radiusKm, plates: p.plates, activity: p.activity, land,
    northPole: 'random', southPole: 'random', newWorld: 'random',
    cores: p.continents ? [p.continents, p.continents] : [6, 8], coreSpread: 100,
    structIdx: 1, coast: p.coast, interior: 1, rules: 2,
  };
}

export function naturalTerrain(seed: number, land: number, p: PlanetParameters, progress: Report): Heights {
  const width = planetaryScale(p).geologyWidth;
  const {W, H, elev, lakeSeed, plate, cW, cH} = planetScope.Planet.build(
    geologyConfig(seed, width, width / 2, land, p), (label, fraction) => progress(label, Math.min(1, fraction / 0.52)));
  return {width: W, height: H, samples: elev, lakes: lakeSeed, plates: {width: cW, height: cH, ids: plate}};
}

export function importPlates(source: Heights, seed: number, p: PlanetParameters): PlateGrid {
  const width = Math.min(source.width, 544);
  const height = width / 2;
  const {plate} = planetScope.Planet.hypotheticalTectonics(
    geologyConfig(seed, source.width, source.height, 0.3, p), source.samples, () => {});
  return {width, height, ids: plate};
}

export function starTerrain(seed: number, land: number, plates: number, progress: Report): Heights {
  const {W, H, elev, lakeSeed} = planetScope.Planet.build({
    seed: seed | 0, W: 1088, H: 544, radius: 6371, plates, activity: 1, land,
    northPole: 'random', southPole: 'random', newWorld: 'random',
    cores: [6, 8], coreSpread: 100, structIdx: 1, coast: 1, interior: 1, rules: 2,
  }, (stage, fraction) => progress(stage, Math.min(1, fraction / 0.52)));
  if (lakeSeed) {
    for (let i = 0; i < elev.length; i++) {
      if (lakeSeed[i]) elev[i] = -Math.max(1, Math.abs(elev[i]));
    }
  }
  return {width: W, height: H, samples: elev};
}

export async function imageTerrain(blob: Blob, interpretation: 'outline' | 'heightmap', seaLevel: number): Promise<Heights> {
  const bitmap = await createImageBitmap(blob);
  try {
    if (interpretation === 'heightmap' && bitmap.width !== bitmap.height * 2) {
      throw new Error('灰度高度图要求使用 2∶1 的全球投影。');
    }
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
    const canvas = new OffscreenCanvas(Math.max(2, Math.round(bitmap.width * scale)), Math.max(2, Math.round(bitmap.height * scale)));
    const ctx = canvas.getContext('2d', {willReadFrequently: true})!;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const {width, height, data} = ctx.getImageData(0, 0, canvas.width, canvas.height);

    if (interpretation === 'outline') {
      const heightmap = planetScope.ImageHeightmap.convert({width, height, data, bitDepth: 8},
        {W: FINE_W, H: FINE_H});
      const range = {...heightmap, bitDepth: 16, invert: false};
      return {
        width: heightmap.width, height: heightmap.height,
        samples: Float32Array.from(heightmap.gray, gray => planetScope.TerrainImport.grayElevation(gray, range)),
      };
    }

    const range = {bitDepth: 8, seaGray: seaLevel, minElevation: -6000, maxElevation: 6500, invert: false};
    const samples = new Float32Array(width * height);
    for (let i = 0; i < samples.length; i++) {
      const p = i * 4;
      if (data[p] !== data[p + 1] || data[p] !== data[p + 2] || data[p + 3] !== 255) {
        throw new Error('高度图需要不透明的灰度像素。彩色地图请选择识别海陆。');
      }
      samples[i] = planetScope.TerrainImport.grayElevation(data[p], range);
    }
    return {width, height, samples};
  } finally {
    bitmap.close();
  }
}

export function atlasTerrain(source: Heights): {sketch: Sketch; fraction: number} {
  const {width, height, samples} = source;
  function sample(x: number, y: number, w: number, h: number) {
    return samples[Math.floor((y + 0.5) * height / h) * width + Math.floor((x + 0.5) * width / w)];
  }
  const grid = new Uint8Array(SKETCH_W * SKETCH_H);
  for (let y = 0; y < SKETCH_H; y++) {
    for (let x = 0; x < SKETCH_W; x++) {
      const z = sample(x, y, SKETCH_W, SKETCH_H);
      grid[y * SKETCH_W + x] = z <= -450 ? SKETCH_SEA : z <= 0 ? SKETCH_SHELF :
        z < 380 ? SKETCH_LAND : z < 950 ? SKETCH_HILLS : z < 1750 ? SKETCH_PLATEAU :
        SKETCH_MOUNTAIN + (z > 3500 ? 2 : z > 2500 ? 1 : 0);
    }
  }
  const mask = new Uint8Array(FINE_W * FINE_H);
  let land = 0;
  let area = 0;
  for (let y = 0; y < FINE_H; y++) {
    const weight = Math.sin(Math.PI * (y + 0.5) / FINE_H);
    area += weight * FINE_W;
    for (let x = 0; x < FINE_W; x++) {
      const dry = sample(x, y, FINE_W, FINE_H) > 0;
      mask[y * FINE_W + x] = dry ? FINE_LAND : FINE_WATER;
      if (dry) land += weight;
    }
  }
  if (land === 0 || (area - land) / area < 1e-8) throw new Error('地形需要同时包含海洋和陆地，请调整海平面或更换图片。');
  const grey = new Uint8Array(GREY_W * GREY_H);
  for (let y = 0; y < GREY_H; y++) {
    for (let x = 0; x < GREY_W; x++) {
      const z = sample(x, y, GREY_W, GREY_H);
      if (z > 0) grey[y * GREY_W + x] = Math.max(1, Math.round(255 * Math.min(1, z / 4200) ** (1 / 1.6)));
    }
  }
  return {sketch: {grid, mask, trace: true, coast: 0, fill: 'exact', heights: {grey, off: null}}, fraction: land / area};
}
