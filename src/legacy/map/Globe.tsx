import {useEffect, useRef} from 'react';
import {
  AmbientLight, CanvasTexture, DirectionalLight, Mesh, MeshLambertMaterial, OrthographicCamera,
  Scene, SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import {clamp} from './natural/parameters';
import type {AtlasPreview} from './atlas';

const pi = Math.PI;
const fill = .9;

export function Globe({color, raster, atlas}: {
  color: string;
  raster?: HTMLCanvasElement | ImageBitmap | string;
  atlas?: AtlasPreview;
}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = host.current!;
    let surface = document.createElement('canvas');
    let renderer: WebGLRenderer | undefined;
    try { renderer = new WebGLRenderer({canvas:surface,antialias:true,alpha:true}); }
    catch { surface = document.createElement('canvas'); }
    const cpu = renderer ? null : surface.getContext('2d');
    root.appendChild(surface);

    const scene = new Scene();
    const geometry = new SphereGeometry(1, 120, 72);
    const material = new MeshLambertMaterial({color});
    const sphere = new Mesh(geometry,material);
    scene.add(sphere,new AmbientLight(0xf3f7ff,1.48));
    const sun = new DirectionalLight(0xfff0da,2.05);
    scene.add(sun);
    const camera = new OrthographicCamera(-1,1,1,-1,.1,100);
    const lightOffset = new Vector3();
    let texture: CanvasTexture | undefined;
    let pixels: ImageData | undefined;
    let textureWidth = 0;
    let redraw = 0;
    let disposed = false;
    let width = 0, height = 0, ratio = 0;
    const startLon = atlas?.longitude ?? 0;
    const startLat = 18*pi/180;
    let lon = startLon, lat = startLat, zoom = 1;
    let drag: {id:number;x:number;y:number} | undefined;
    const rgb = Number.parseInt(color.slice(1),16);
    const copy = document.createElement('canvas');

    function upload(img: HTMLImageElement | HTMLCanvasElement | ImageBitmap) {
      if (disposed) return;
      textureWidth = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
      const h = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
      copy.width = textureWidth; copy.height = h;
      const ctx = copy.getContext('2d')!;
      ctx.drawImage(img,0,0);
      if (renderer) {
        texture?.dispose();
        texture = new CanvasTexture(copy);
        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = Math.min(8,renderer.capabilities.getMaxAnisotropy());
        material.map = texture;
        material.color.set(0xffffff);
        material.needsUpdate = true;
      } else pixels = ctx.getImageData(0,0,copy.width,copy.height);
      schedule();
    }
    if (typeof raster === 'string') {
      const image = new Image();
      image.onload = () => upload(image);
      image.src = raster;
    } else if (raster) upload(raster);

    function draw() {
      redraw = 0;
      const w = root.clientWidth, h = root.clientHeight;
      if (!w || !h) return;
      const dpr = renderer ? Math.min(2.5,window.devicePixelRatio||1) : Math.min(1,640/Math.max(w,h));
      const diameter = fill*Math.min(w,h)*zoom;
      surface.dataset.diameter = diameter.toFixed(1);
      if (renderer) {
        if (width !== w || height !== h || ratio !== dpr) {
          renderer.setPixelRatio(dpr);
          renderer.setSize(w,h,false);
        }
        camera.left=-w/diameter; camera.right=w/diameter;
        camera.top=h/diameter; camera.bottom=-h/diameter;
        const c = Math.cos(lat);
        camera.position.set(5*c*Math.cos(lon),5*Math.sin(lat),-5*c*Math.sin(lon));
        camera.lookAt(0,0,0);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        lightOffset.set(-3,4,5).transformDirection(camera.matrixWorld).multiplyScalar(5);
        sun.position.copy(lightOffset);
        renderer.render(scene,camera);
      } else if (cpu) {
        const sw = Math.max(1,Math.round(w*dpr)), sh = Math.max(1,Math.round(h*dpr));
        if (surface.width !== sw || surface.height !== sh) { surface.width=sw; surface.height=sh; }
        const img = cpu.createImageData(sw,sh);
        const r = diameter*dpr/2;
        const sin = Math.sin(lat), cos = Math.cos(lat);
        for (let y = Math.max(0,Math.floor(sh/2-r)); y < Math.min(sh,Math.ceil(sh/2+r)); y++) {
          const ty = (sh/2-y-.5)/r;
          for (let x = Math.max(0,Math.floor(sw/2-r)); x < Math.min(sw,Math.ceil(sw/2+r)); x++) {
            const tx = (x+.5-sw/2)/r;
            const z = 1-tx*tx-ty*ty;
            if (z <= 0) continue;
            const tz = Math.sqrt(z);
            const u = ((.5 + (lon+Math.atan2(tx,tz*cos-ty*sin))/(2*pi))%1+1)%1;
            const v = .5-Math.asin(clamp(tz*sin+ty*cos,-1,1))/pi;
            const p = pixels ? (Math.min(copy.height-1,Math.floor(v*copy.height))*copy.width+Math.floor(u*copy.width))*4 : 0;
            const i = (y*sw+x)*4;
            const light = .67 + .42*Math.max(0,-.42*tx+.5*ty+.75*tz);
            img.data[i] = (pixels ? pixels.data[p] : rgb>>16)*light;
            img.data[i+1] = (pixels ? pixels.data[p+1] : (rgb>>8)&255)*light;
            img.data[i+2] = (pixels ? pixels.data[p+2] : rgb&255)*light;
            img.data[i+3] = clamp(z*r,0,1)*255;
          }
        }
        cpu.putImageData(img,0,0);
      }
      width=w; height=h; ratio=dpr;
    }
    function schedule() { if (!redraw) redraw = requestAnimationFrame(draw); }
    function rotate(x: number,y: number) {
      const size = Math.max(1,Math.min(root.clientWidth,root.clientHeight)*zoom*fill);
      lon -= x/size*2.8;
      lat = clamp(lat+y/size*2.8,-pi*.495,pi*.495);
      schedule();
    }
    function zoomBy(factor: number) {
      const short = Math.min(root.clientWidth,root.clientHeight);
      const max = textureWidth ? clamp(textureWidth/Math.max(short,1),2,4) : 3;
      zoom = clamp(zoom*factor,.52,max);
      schedule();
    }
    function wheel(event: WheelEvent) {
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
      zoomBy(Math.exp(-delta*.0015));
    }
    function press(event: PointerEvent) {
      if (event.button || drag) return;
      surface.setPointerCapture(event.pointerId);
      drag = {id:event.pointerId,x:event.clientX,y:event.clientY};
    }
    function move(event: PointerEvent) {
      if (!drag || drag.id !== event.pointerId) return;
      rotate(event.clientX-drag.x,event.clientY-drag.y);
      drag.x=event.clientX; drag.y=event.clientY;
    }
    function release(event: PointerEvent) { if (drag?.id === event.pointerId) drag=undefined; }
    function keys(event: KeyboardEvent) {
      switch (event.key) {
        case 'ArrowLeft': rotate(-24,0); break;
        case 'ArrowRight': rotate(24,0); break;
        case 'ArrowUp': rotate(0,-24); break;
        case 'ArrowDown': rotate(0,24); break;
        case '+': zoomBy(1.2); break;
        case '-': zoomBy(1/1.2); break;
        case 'Home': lon=startLon; lat=startLat; zoom=1; schedule(); break;
        default: return;
      }
      event.preventDefault();
    }
    const observer = new ResizeObserver(schedule);
    observer.observe(root);
    window.addEventListener('resize',schedule);
    surface.addEventListener('wheel',wheel,{passive:false});
    surface.addEventListener('pointerdown',press);
    surface.addEventListener('pointermove',move);
    surface.addEventListener('lostpointercapture',release);
    root.addEventListener('keydown',keys);
    schedule();
    return () => {
      disposed=true;
      cancelAnimationFrame(redraw);
      observer.disconnect();
      window.removeEventListener('resize',schedule);
      root.removeEventListener('keydown',keys);
      texture?.dispose();
      material.dispose();
      geometry.dispose();
      renderer?.dispose();
      surface.remove();
    };
  },[color,raster,atlas]);
  return <div className="globe" ref={host} tabIndex={0} aria-label="星球总览，拖动旋转，滚轮缩放"/>;
}
