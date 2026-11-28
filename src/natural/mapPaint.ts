import {clamp} from './parameters';
import type {MapData} from './worldEngine';
import type {MapBase} from '../mapTypes';

type Stops = readonly (readonly [number, number])[];
const depth: Stops = [[0,0x7bb4b7],[300,0x4e8f9f],[2500,0x265c82],[6500,0x102e53]];
const paperSea: Stops = [[0,0xbcc6ba],[1200,0xa1b7b2],[6800,0x829ca2]];
const earth: Stops = [[0,0x82a870],[500,0xb3bd82],[1600,0xc2a173],[3700,0x96745e],[6500,0xf4ebdf]];
const temperature: Stops = [[-45,0x765eaa],[-16,0x517ec7],[0,0xaecdd8],[12,0x85b891],[24,0xf2ce84],[38,0xc45e4b]];
const rain: Stops = [[0,0xe7cf99],[350,0xd1bc83],[750,0x9eba8a],[1550,0x4f9d91],[3100,0x386390],[5500,0x463963]];
const currents: Stops = [[-5,0x234a90],[-1,0x72a6cd],[0,0xdce9e6],[1,0xe0a56d],[5,0xb74b41]];
const biomeColors = [0x72959e,0x8cb1b5,0xdfe9e9,0xf3f0e6,0xa8a994,0x648572,0xb0a788,0xcfaf7c,0x9fa674,
  0x78995f,0x558867,0xd4b67f,0xb0a867,0x788f53,0x548358,0x789784];
const climate = [0x397d65,0xdaae6e,0xc5a773,0xe7c085,0xc5be85,0x86a876,0x91ac83,0xb4b88a,
  0x719eb2,0x78b6ab,0x7489af,0x7e75a8,0xc2c2b1,0xeceff0];

function channel(color: number, shift: number) { return (color >> shift) & 255; }

function mix(a: number, b: number, t: number) {
  const r = Math.round(channel(a,16) * (1-t) + channel(b,16) * t);
  const g = Math.round(channel(a,8) * (1-t) + channel(b,8) * t);
  const blue = Math.round(channel(a,0) * (1-t) + channel(b,0) * t);
  return (r << 16) | (g << 8) | blue;
}

function ramp(stops: Stops, value: number) {
  let i = 0;
  while (i < stops.length - 2 && value > stops[i + 1][0]) i++;
  const [start, from] = stops[i];
  const [end, to] = stops[i + 1];
  return mix(from,to,clamp((value-start)/(end-start),0,1));
}

const plateColors = Array.from({length: 256}, (_, i) => {
  const hue = ((i * 137.508 + 42) % 360) / 60;
  function tint(offset: number) {
    return Math.round(200 - 82 * Math.max(0, Math.min((hue+offset)%6, 4-(hue+offset)%6, 1)));
  }
  return (tint(0)<<16)|(tint(4)<<8)|tint(2);
});

function soften(values: Float32Array, w: number, h: number) {
  const field = new Float32Array(values.length);
  for (let y = 0; y < h; y++) {
    const n = Math.max(0,y-2)*w;
    const s = Math.min(h-1,y+2)*w;
    const row = y*w;
    for (let x = 0; x < w; x++) {
      field[row+x] = (4*values[row+x] + values[n+x]+values[s+x] +
        values[row+(x+w-2)%w]+values[row+(x+2)%w])/8;
    }
  }
  return field;
}

function satelliteFields(data: MapData) {
  const {fieldWidth:w, fieldHeight:h, temperature, precipitation, ice} = data;
  const warmth = soften(temperature,w,h);
  const rain = soften(precipitation,w,h);
  const colors = Uint32Array.from(warmth,(t,i) => {
    const green = clamp((rain[i]-170)/(830+Math.max(0,t)*13),0,1);
    const dry = mix(0x9a9b7b,0xc6a97c,clamp((t-5)/27,0,1));
    const wet = mix(0x688b61,0x325640,clamp((rain[i]-450)/2200,0,1));
    const cover = mix(dry,wet,green);
    return mix(cover,0xf5f2e6,clamp((-t-8)/15,0,1));
  });
  return {colors,ice:soften(ice,w,h)};
}

export function reliefTexture(data: MapData, base: MapBase) {
  const {width, height, elevation, water, fieldWidth, fieldHeight} = data;
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(width,height);
  const px = image.data;
  const rowIndex = Uint32Array.from({length:width},(_,x)=>Math.floor((x+.5)*fieldWidth/width));
  const hand = base === 'fantasy';
  const orbital = base === 'satellite' ? satelliteFields(data) : undefined;
  const terrainStyle = hand || base === 'satellite' || base === 'geography' || base === 'elevation';
  for (let y = 0; y < height; y++) {
    const row = y * width;
    const north = Math.max(0, y-1) * width;
    const south = Math.min(height-1,y+1) * width;
    const fieldRow = Math.floor((y+.5)*fieldHeight/height)*fieldWidth;
    const sy = clamp((y+.5)*fieldHeight/height-.5,0,fieldHeight-1);
    const rowA = Math.floor(sy)*fieldWidth;
    const rowB = Math.min(fieldHeight-1,Math.floor(sy)+1)*fieldWidth;
    const fy = sy - Math.floor(sy);
    const latScale = Math.max(.15, Math.sin((y+.5)*Math.PI/height));
    for (let x = 0; x < width; x++) {
      const i = row+x;
      const f = fieldRow+rowIndex[x];
      const z = elevation[i];
      const wet = water[i];
      const b = data.biome[f];
      const left = row+(x+width-1)%width;
      const right = row+(x+1)%width;
      const edge = wet !== water[right] || wet !== water[south+x] || wet !== water[left] || wet !== water[north+x];
      let color = 0;
      switch (base) {
        case 'elevation':
        case 'geography': color = wet === 1 ? ramp(depth,-z) : wet === 2 ? 0x86b6c4 : ramp(earth,z); break;
        case 'white': color = wet ? z > -250 || wet === 2 ? 0xbcd8e1 : 0xa6c7d9 : 0xf3efe7; break;
        case 'satellite': {
          const sx = (x+.5)*fieldWidth/width-.5;
          const left = (Math.floor(sx)+fieldWidth)%fieldWidth;
          const right = (left+1)%fieldWidth;
          const fx = sx-Math.floor(sx);
          const palette = orbital!.colors;
          const terrain = mix(mix(palette[rowA+left],palette[rowA+right],fx),mix(palette[rowB+left],palette[rowB+right],fx),fy);
          color = wet ? wet === 2 ? 0x4c8c9e : ramp(depth,-z) : mix(terrain,0xc5b5a0,clamp((z-1500)/5000,0,.58));
          break;
        }
        case 'fantasy':
          color = wet ? wet === 2 ? 0x9fbfc0 : ramp(paperSea,-z) :
            mix(mix(0xece2bb,biomeColors[b] ?? 0xb4aa85,.41),0xa98b66,clamp((z-350)/4600,0,.55));
          break;
        case 'biomes': color = wet === 1 ? 0x87a6ad : wet === 2 ? 0xa8c4c7 : biomeColors[b]; break;
        case 'plates': color = mix(plateColors[data.plate[f]],wet ? 0x7a9aad : 0xe5cf96,.18); break;
        case 'temperature': color = ramp(temperature,data.temperature[f]); break;
        case 'precipitation': color = ramp(rain,data.precipitation[f]); break;
        case 'climate': color = wet ? 0xa3bbc1 : climate[data.climate[f]] ?? 0xe5dace; break;
        case 'currents': color = wet === 1 ? ramp(currents,data.currentU[f]*5) : wet === 2 ? 0xa1c5ca : 0xded8bc; break;
      }
      const ice = orbital?.ice[f] ?? data.ice[f];
      if (terrainStyle && wet === 1 && ice > .08) color = mix(color, hand ? 0xe9eae0 : 0xe4edf0,clamp(ice,0,.95));
      if (hand && !wet && b === 3) color = 0xf4eee0;
      let lighting = 1;
      if (terrainStyle && !edge) {
        const sx = (elevation[right]-elevation[left]) / (1150 * latScale);
        const sy = (elevation[south+x]-elevation[north+x]) / 1150;
        const light = (1 + .56*sx + .72*sy) / Math.sqrt(1+sx*sx+sy*sy);
        lighting = 1 + clamp(light-1,-.55,.36) * (wet ? .23 : hand ? .48 : .83);
      }
      if (hand) lighting += ((((Math.imul(x, 12347) ^ Math.imul(y, 56179)) >>> 8) & 31)-15) / 820;
      const offset = i*4;
      px[offset] = channel(color,16)*lighting;
      px[offset+1] = channel(color,8)*lighting;
      px[offset+2] = channel(color,0)*lighting;
      px[offset+3] = 255;
    }
  }
  ctx.putImageData(image,0,0);
  return canvas;
}
