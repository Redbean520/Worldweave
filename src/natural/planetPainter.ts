import {gridIndex, type MapData} from './worldEngine';
import {projections, type Projection} from './projection';
import {clamp, fieldSeed, mapHeight, mapWidth} from './parameters';
import {reliefTexture} from './mapPaint';
import type {ContourKind, MapBase, MapFrame, MapSelection} from '../mapTypes';

type Ctx = OffscreenCanvasRenderingContext2D;
interface View {width: number; height: number; x: number; y: number; scale: number; zoom: number; dpr: number}
interface LineLevel {value: number; segments: Float32Array}
interface Symbol {u: number; v: number; kind: 'mountain' | 'forest'; tier: number}
const contours = {
  elev: {levels: [250, 500, 1000, 1500, 2000, 3000, 4000, 5500], unit: ' m'},
  temp: {levels: [-40,-30,-20,-10,0,10,20,30,40], unit: '°C'},
  precip: {levels: [200,400,600,1000,1500,2000,3000,4000], unit: ' mm'},
};

function linesFor(field: ArrayLike<number>, width: number, height: number, levels: number[]): LineLevel[] {
  const edges = [[0,1],[1,2],[2,3],[3,0]] as const;
  const xs = [0,1,1,0];
  const ys = [0,0,1,1];
  const values = new Float64Array(4);
  return levels.map(value => {
    const points: number[] = [];
    const crossing = new Float64Array(8);
    for (let y = 0; y < height - 1; y++) {
      for (let x = 0; x < width; x++) {
        const offset = y * width;
        const east = (x+1)%width;
        values[0] = field[offset+x]; values[1] = field[offset+east];
        values[2] = field[offset+width+east]; values[3] = field[offset+width+x];
        const low = Math.min(values[0],values[1],values[2],values[3]);
        const high = Math.max(values[0],values[1],values[2],values[3]);
        if (low >= value || high < value) continue;
        let n = 0;
        for (const [a,b] of edges) {
          if ((values[a] < value) === (values[b] < value)) continue;
          const t = (value-values[a])/(values[b]-values[a]);
          crossing[n++] = (x+.5+xs[a]+t*(xs[b]-xs[a]))/width;
          crossing[n++] = (y+.5+ys[a]+t*(ys[b]-ys[a]))/height;
        }
        if (n === 4) points.push(crossing[0],crossing[1],crossing[2],crossing[3]);
        if (n === 8) {
          const first = (values[0]+values[1]+values[2]+values[3])/4 >= value;
          if (first === (values[0] >= value)) {
            points.push(crossing[0],crossing[1],crossing[2],crossing[3],crossing[4],crossing[5],crossing[6],crossing[7]);
          } else {
            points.push(crossing[0],crossing[1],crossing[6],crossing[7],crossing[2],crossing[3],crossing[4],crossing[5]);
          }
        }
      }
    }
    return {value, segments: Float32Array.from(points)};
  });
}

function drawTerrain(ctx: Ctx, source: OffscreenCanvas, projection: Projection, view: View) {
  const {x,y,scale, width,height} = view;
  const w = mapWidth * scale;
  if (projection.id === 'equirect') {
    const copies = w > width ? [-w,0,w] : [0];
    for (const offset of copies) ctx.drawImage(source, x+offset,y,w,mapHeight*scale);
    return;
  }
  for (let py = Math.max(0,Math.floor(y)); py < Math.min(height,Math.ceil(y+mapHeight*scale)); py++) {
    const row = projection.row((py+.5-y)/scale);
    if (!row || row.span <= 0) continue;
    const left = x + row.left * scale;
    const span = row.span * scale;
    if (left >= width || left+span <= 0) continue;
    const src = clamp(row.v * source.height - .5,0,source.height-1);
    ctx.drawImage(source,0,src,source.width,1,left,py,span,1);
  }
}

/** Every segment is clamped at the date line before drawing on a curved map. */
function painter(ctx: Ctx, projection: Projection, view: View) {
  const {x,y,scale,width,height} = view;
  const period = mapWidth*scale;
  const copies = projection.id === 'equirect' && period > width ? [-period,0,period] : [0];
  function segment(u: number, v: number, u2: number, v2: number) {
    if ((v < projection.latitudeLimit && v2 < projection.latitudeLimit) ||
      (v > 1-projection.latitudeLimit && v2 > 1-projection.latitudeLimit)) return;
    if (u2-u > .5) u2--;
    if (u-u2 > .5) u2++;
    if (u >= 1) {u--;u2--;}
    if (u2 > 1 || u2 < 0) {
      const seam = u2 > 1 ? 1 : 0;
      const fraction = (seam-u)/(u2-u);
      const v0 = v + (v2-v)*fraction;
      line(u,v,seam,v0);
      line(1-seam,v0,u2+(seam === 1 ? -1 : 1),v2);
    } else line(u,v,u2,v2);
  }
  function line(u: number, v: number, u2: number, v2: number) {
    const a = projection.point(u,v);
    const b = projection.point(u2,v2);
    const ay=y+a[1]*scale;
    const by=y+b[1]*scale;
    if (Math.max(ay,by) < -4 || Math.min(ay,by) > height+4) return;
    for (const shift of copies) {
      const ax=x+a[0]*scale+shift;
      const bx=x+b[0]*scale+shift;
      if (Math.max(ax,bx) < -4 || Math.min(ax,bx) > width+4) continue;
      ctx.moveTo(ax,ay); ctx.lineTo(bx,by);
    }
  }
  return {segment,copies};
}

function mapOutline(ctx: Ctx, projection: Projection, view: View) {
  const {x,y,scale,width} = view;
  ctx.beginPath();
  if (projection.id === 'equirect') {
    const w = mapWidth*scale;
    if (w > width) ctx.rect(0,y,width,mapHeight*scale);
    else ctx.rect(x,y,w,mapHeight*scale);
  } else {
    for (const side of [0,1]) {
      for (let i = 0; i <= 90; i++) {
        const [px,py] = projection.point(side,Math.abs(side-i/90));
        if (!side && i === 0) ctx.moveTo(x+px*scale,y+py*scale);
        else ctx.lineTo(x+px*scale,y+py*scale);
      }
    }
    ctx.closePath();
  }
  ctx.clip();
}

export class PlanetPainter {
  private textures = new Map<MapBase,OffscreenCanvas>();
  private overviews = new Map<string,OffscreenCanvas>();
  private contourPaths = new Map<ContourKind, LineLevel[]>();
  private coasts: Float32Array;
  private marks: Symbol[] = [];

  constructor(private data: MapData) {
    const width = Math.min(data.width, 1440);
    const height = Math.round(width/2);
    const shore = Uint8Array.from({length:width*height},(_,i) =>
      data.water[gridIndex((i%width+.5)/width,(Math.floor(i/width)+.5)/height,data.width,data.height)] ? 0 : 1);
    this.coasts = linesFor(shore,width,height,[.5])[0].segments;
    for (let j = 0; j < 112; j++) {
      for (let i = 0; i < 228; i++) {
        const hash = fieldSeed(data.seed,i+j*228+51);
        const u = (i+.15+.7*((hash&255)/255))/228;
        const v = (j+.15+.7*(((hash>>>8)&255)/255))/112;
        const at = gridIndex(u,v,data.width,data.height);
        if (data.water[at]) continue;
        const f = gridIndex(u,v,data.fieldWidth,data.fieldHeight);
        const b = data.biome[f];
        const z = data.elevation[at];
        if (z > 900 && (hash >>> 16) % 5 < clamp(z/650,2,4)) this.marks.push({u,v,kind:'mountain',tier:hash%5});
        else if ([5,9,10,13,14].includes(b) && (hash>>>16)%3===0) this.marks.push({u,v,kind:'forest',tier:hash%4});
      }
    }
  }

  private texture(base: MapBase) {
    let source = this.textures.get(base);
    if (source) {
      this.textures.delete(base);
      this.textures.set(base,source);
      return source;
    }
    source = reliefTexture(this.data,base);
    this.textures.set(base,source);
    if (this.textures.size > 5) this.textures.delete(this.textures.keys().next().value!);
    return source;
  }

  base(selection: MapSelection) {
    const key = selection.base+':'+selection.projection;
    let cached = this.overviews.get(key);
    if (cached) {
      this.overviews.delete(key);
      this.overviews.set(key,cached);
      return cached;
    }
    const canvas = new OffscreenCanvas(2048,1024);
    this.paint(canvas,{...selection,width:canvas.width,height:canvas.height,scale:1,x:0,y:0,dpr:1.7,zoom:1,grid:0,contour:null});
    this.overviews.set(key,canvas);
    if (this.overviews.size > 6) this.overviews.delete(this.overviews.keys().next().value!);
    return canvas;
  }

  thumbnail(base: MapBase) {
    const source = this.base({base,projection:'equirect'});
    const preview = new OffscreenCanvas(128,72);
    preview.getContext('2d')!.drawImage(source,0,0,128,72);
    return preview.transferToImageBitmap();
  }

  viewport(frame: MapFrame) {
    const canvas = new OffscreenCanvas(frame.width,frame.height);
    this.paint(canvas,frame);
    return canvas.transferToImageBitmap();
  }

  globe() {
    const canvas = new OffscreenCanvas(3072,1536);
    this.paint(canvas,{base:'satellite',projection:'equirect',width:3072,height:1536,scale:1.5,x:0,y:0,dpr:1,zoom:1,grid:0,contour:null});
    return canvas;
  }

  private paint(canvas: OffscreenCanvas, frame: MapFrame) {
    const ctx = canvas.getContext('2d')!;
    const projection = projections[frame.projection];
    const {base,dpr,zoom} = frame;
    drawTerrain(ctx,this.texture(base),projection,frame);
    mapOutline(ctx,projection,frame);
    const {segment,copies} = painter(ctx,projection,frame);
    const hand = base === 'fantasy';
    const ink = base === 'satellite' || base === 'elevation' ? '#edf0db' : '#554a37';
    const trace = (points: Float32Array) => {
      for (let i = 0; i < points.length; i+=4) segment(points[i],points[i+1],points[i+2],points[i+3]);
    };
    if (hand || base === 'geography' || base === 'satellite' || base === 'white') {
      ctx.beginPath();
      trace(this.coasts);
      ctx.strokeStyle = hand ? '#4a4e3c' : base === 'satellite' ? '#b7d4b5' : '#759c9f';
      ctx.globalAlpha = hand ? .84 : base === 'satellite' ? .3 : .55;
      ctx.lineWidth = dpr * (hand ? .8 : .58);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (hand || base === 'geography' || base === 'elevation' || base === 'satellite') {
      ctx.strokeStyle = hand ? '#3f7785' : base === 'satellite' ? '#5c97a5' : '#3178a1';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const river of this.data.rivers) {
        if (river.flux < (zoom < 1.25 ? 1.35 : 1)) continue;
        ctx.beginPath();
        const p = river.points;
        for (let i = 2; i < p.length; i+=2) segment(p[i-2]/mapWidth,p[i-1]/mapHeight,p[i]/mapWidth,p[i+1]/mapHeight);
        ctx.lineWidth = dpr*clamp(.46+Math.log2(river.flux)*.21,.5,2.25);
        ctx.stroke();
      }
    }
    if (hand) {
      for (const mark of this.marks) {
        if (mark.v < projection.latitudeLimit || mark.v > 1-projection.latitudeLimit) continue;
        if (mark.tier > (zoom < 1.25 ? 0 : zoom < 2.5 ? 2 : 4)) continue;
        const [mx,my] = projection.point(mark.u,mark.v);
        const y = frame.y + my*frame.scale;
        const size = dpr * clamp(3.7 + zoom * .55,4,8);
        if (y < -size || y > frame.height+size) continue;
        for (const shift of copies) {
          const x = frame.x + mx*frame.scale + shift;
          if (x < -size || x > frame.width+size) continue;
          ctx.beginPath();
          if (mark.kind === 'mountain') {
            ctx.moveTo(x-size,y+size*.5);
            ctx.lineTo(x-size*.18,y-size*.72);
            ctx.lineTo(x+size*.75,y+size*.48);
            ctx.lineTo(x+size*.11,y+size*.22);
            ctx.lineTo(x-size*.18,y-size*.66);
            ctx.fillStyle = '#d7c397';
            ctx.strokeStyle = '#655746';
          } else {
            ctx.moveTo(x,y-size*.77);
            ctx.lineTo(x-size*.47,y+size*.25);
            ctx.lineTo(x+size*.47,y+size*.25);
            ctx.closePath();
            ctx.fillStyle = '#8b9b69';
            ctx.strokeStyle = '#526b49';
          }
          ctx.lineWidth = dpr*.49;
          ctx.fill();
          ctx.stroke();
        }
      }
    }
    if (base === 'currents') {
      ctx.beginPath();
      ctx.strokeStyle = '#304b67';
      ctx.lineWidth = dpr*.8;
      for (let j = 1; j < 23; j++) for (let i = 0; i < 52; i++) {
        const u = (i+.5)/52;
        const v = j/23;
        const field = gridIndex(u,v,this.data.fieldWidth,this.data.fieldHeight);
        const dx = this.data.currentU[field]*.011;
        const dy = this.data.currentV[field]*.022;
        if (Math.hypot(dx,dy) < .001) continue;
        const endX = u+dx;
        const endY = v+dy;
        segment(u,v,endX,endY);
        segment(endX,endY,endX-dx*.36+dy*.14,endY-dy*.36-dx*.57);
        segment(endX,endY,endX-dx*.36-dy*.14,endY-dy*.36+dx*.57);
      }
      ctx.stroke();
    }
    if (frame.grid) {
      ctx.beginPath();
      for (let lon = frame.grid; lon < 360; lon+=frame.grid) {
        for (let i = 0; i < 48; i++) segment(lon/360,i/48,lon/360,(i+1)/48);
      }
      for (let lat = frame.grid; lat < 180; lat+=frame.grid) {
        for (let i = 0; i < 48; i++) segment(i/48,lat/180,(i+1)/48,lat/180);
      }
      ctx.lineWidth = dpr*.7;
      ctx.strokeStyle = ink;
      ctx.globalAlpha = .42;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (frame.contour) {
      const kind = frame.contour;
      let lines = this.contourPaths.get(kind);
      if (!lines) {
        const values = kind === 'elev' ? this.data.elevation : kind === 'temp' ? this.data.temperature : this.data.precipitation;
        const width = kind === 'elev' ? this.data.width : this.data.fieldWidth;
        const height = kind === 'elev' ? this.data.height : this.data.fieldHeight;
        lines = linesFor(values,width,height,contours[kind].levels);
        this.contourPaths.set(kind,lines);
      }
      ctx.strokeStyle = ink;
      ctx.fillStyle = ink;
      ctx.font = Math.round(10*dpr)+'px sans-serif';
      const slots = new Set<string>();
      for (const line of lines) {
        ctx.beginPath();
        trace(line.segments);
        ctx.lineWidth = dpr*.7;
        ctx.globalAlpha = .64;
        ctx.stroke();
        ctx.globalAlpha = 1;
        for (let i = 0; i < line.segments.length; i+=536) {
          const [px,py] = projection.point(line.segments[i],line.segments[i+1]);
          const x = frame.x + px*frame.scale;
          const y = frame.y + py*frame.scale;
          if (x<15*dpr || y<15*dpr || x>frame.width-75*dpr || y>frame.height-12*dpr) continue;
          const slot = Math.floor(x/(110*dpr))+':'+Math.floor(y/(52*dpr));
          if (slots.has(slot)) continue;
          slots.add(slot);
          ctx.strokeStyle = base === 'satellite' || base === 'elevation' ? '#263c47' : '#eee5cc';
          ctx.lineWidth = dpr*2;
          const text = line.value+contours[kind].unit;
          ctx.strokeText(text,x,y);
          ctx.fillText(text,x,y);
          ctx.strokeStyle = ink;
        }
      }
    }
  }
}
