import {PlanetPainter} from './natural/planetPainter';
import {NATURAL_GENERATOR, mapWidth} from './natural/parameters';
import {legacyMap} from './legacyWorld';
import {generateNaturalWorld, mapFromWorld} from './natural/worldEngine';
import type {MapRequest} from './mapTypes';
import type {WorldState} from '../world/world';

let renderer: PlanetPainter | undefined;

self.onmessage = async ({data}: MessageEvent<{world: WorldState} | {id: number; request: MapRequest}>) => {
  if ('request' in data) {
    const {id,request} = data;
    try {
      if (!renderer) throw new Error('地图尚未准备好。');
      const bitmap = request.kind === 'base' ? await createImageBitmap(renderer.base(request.selection)) :
        request.kind === 'frame' ? renderer.viewport(request.frame) : renderer.thumbnail(request.base);
      self.postMessage({id,bitmap},{transfer:[bitmap]});
    } catch (error) {
      self.postMessage({id,error:String(error)});
    }
    return;
  }
  try {
    const report = (stage: string, progress: number) => self.postMessage({stage,progress});
    const modern = data.world.generator === NATURAL_GENERATOR;
    const natural = modern ? await generateNaturalWorld(data.world,report) : undefined;
    if (natural) report('采样海岸和数据底图',.81);
    const mapData = natural ? mapFromWorld(natural) : await legacyMap(data.world,report);
    report('绘制手绘底图与卫星地表',.93);
    renderer = new PlanetPainter(mapData);
    const map = await createImageBitmap(renderer.base({base:'fantasy',projection:'equirect'}));
    const globe = renderer.globe().transferToImageBitmap();
    const longitude = landFacingLongitude(mapData.width,mapData.height,mapData.water);
    self.postMessage({globe,map,longitude,worldWidth:mapWidth,cells:natural?.mesh.n},{transfer:[globe,map]});
  } catch (error) {
    self.postMessage({error:String(error)});
  }
};

function landFacingLongitude(width: number, height: number, water: Uint8Array) {
  const columns = new Float64Array(72);
  for (let y = 0; y < height; y += 8) {
    const weight = Math.sin(Math.PI * (y + 0.5) / height) ** 2;
    for (let x = 0; x < columns.length; x++) {
      if (!water[y * width + Math.floor((x + 0.5) * width / columns.length)]) columns[x] += weight;
    }
  }

  let best = -1;
  let center = 0;
  for (let x = 0; x < columns.length; x++) {
    let coverage = 0;
    for (let offset = -17; offset <= 17; offset++) {
      coverage += columns[(x + offset + columns.length) % columns.length] * Math.cos(offset * Math.PI / 36);
    }
    if (coverage > best) {
      best = coverage;
      center = x;
    }
  }
  return ((center + 0.5) / columns.length - 0.5) * 2 * Math.PI;
}
