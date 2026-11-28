import {DEFAULT_PARAMS, generateWorld} from '../../../.local-deps/vendor-atlas/gen/world';
import {rasterize} from '../../../.local-deps/vendor-atlas/gen/raster';
import {annualRange, classOf} from '../../../.local-deps/vendor-atlas/gen/koppen';
import {atlasTerrain, imageTerrain, starTerrain} from './planetSource';
import type {MapData} from './natural/worldEngine';
import type {WorldState} from '../world/world';

export async function legacyMap(saved: WorldState, report: (stage: string, progress: number) => void): Promise<MapData> {
  const {surface, seed, generator} = saved;
  if (!surface || surface.mode === 'blank') throw new Error('缺少地形来源。');
  let landFraction = surface.mode === 'random' ? surface.land / 100 : DEFAULT_PARAMS.landFraction;
  const plates = surface.plates ?? (generator === 'planet-atlas-1' ? 14 : DEFAULT_PARAMS.plates);
  let prepared;
  if (generator === 'planet-atlas-1' && surface.mode === 'random') {
    prepared = atlasTerrain(starTerrain(seed, landFraction, plates,
      (stage, fraction) => report('旧版星球地质 · '+stage,fraction*.31)));
  } else if (surface.mode === 'image' && (surface.interpretation === 'outline' || surface.interpretation === 'heightmap')) {
    report('分析旧版地图海陆与高低',.08);
    const [,mime,payload] = /^data:([^;]+);base64,(.*)$/.exec(surface.image)!;
    const bytes = Uint8Array.from(atob(payload),character => character.charCodeAt(0));
    prepared = atlasTerrain(await imageTerrain(new Blob([bytes],{type:mime}),surface.interpretation,surface.seaLevel ?? 128));
    landFraction = prepared.fraction;
  }
  const offset = prepared ? .32 : 0;
  const world = generateWorld({...DEFAULT_PARAMS,seed,landFraction,plates,
    temperature:surface.temperature ?? DEFAULT_PARAMS.temperature,rainfall:surface.rainfall ?? DEFAULT_PARAMS.rainfall},
    (stage,fraction) => report('旧版自然地理 · '+stage,offset + fraction*(.81-offset)),undefined,prepared?.sketch);
  report('转换旧版自然地图',.82);
  const raster = rasterize(world);
  const {w:width,h:height} = raster;
  const f = 768;
  const h = 384;
  const keys = Int32Array.from({length:f*h},(_,i) =>
    Math.floor((Math.floor(i/f)+.5)*height/h)*width + Math.floor((i%f+.5)*width/f));
  const values = (field: Float32Array) => Float32Array.from(keys,i=>field[i]);
  const seasonalRange = Float32Array.from(keys,i=>annualRange(90 - 180 * (Math.floor(i/width)+.5)/height,.45));
  return {
    width,height,elevation:raster.elev,water:raster.water,fieldWidth:f,fieldHeight:h,seed,
    plate:Uint8Array.from(keys,i=>world.tect.plate[raster.cell[i]]),
    biome:Uint8Array.from(keys,i=>raster.biome[i]),
    climate:Uint8Array.from(keys,(i,k)=>classOf(raster.temp[i],seasonalRange[k],raster.precip[i])),
    temperature:values(raster.temp),precipitation:values(raster.precip),seasonalRange,
    currentU:Float32Array.from(keys,i=>world.currents.u[raster.cell[i]]),
    currentV:Float32Array.from(keys,i=>world.currents.v[raster.cell[i]]),ice:values(raster.ice),
    rivers:world.rivers.map(river=>{
      const points = new Float32Array(river.pts.length/3*2);
      let peak = 0;
      for (let i=0,j=0;i<river.pts.length;i+=3) {
        points[j++]=river.pts[i];
        points[j++]=river.pts[i+1];
        peak=Math.max(peak,river.pts[i+2]);
      }
      return {points,flux:peak/world.riverThreshold};
    }),
  };
}
