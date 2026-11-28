import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import type {AtlasPreview} from './atlas';
import type {MapFrame, MapGrid, MapSelection} from './mapTypes';
import {greatCircle, projectionNames, projections} from './natural/projection';

interface AtlasView {
  atlas: AtlasPreview;
  selection: MapSelection;
  grid: MapGrid;
  contour: MapFrame['contour'];
  switching: boolean;
  radiusKm: number;
}

export function MapPreview({source, atlasView}: {
  source: HTMLCanvasElement | ImageBitmap | string;
  atlasView?: AtlasView;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const input = useRef<{image?: HTMLCanvasElement | ImageBitmap | HTMLImageElement; atlasView?: AtlasView}>({});
  const controls = useRef({zoom: (_factor: number) => {}, reset: () => {}, refresh: () => {}});
  const [error, setError] = useState('');
  const [ruler, setRuler] = useState<{km: number; width: number}>();
  const atlas = atlasView?.atlas;

  useLayoutEffect(() => {
    const before = input.current.atlasView;
    const changed = before?.atlas !== atlasView?.atlas || before?.selection !== atlasView?.selection ||
      before?.grid !== atlasView?.grid || before?.contour !== atlasView?.contour || input.current.image !== source;
    input.current.atlasView = atlasView;
    if (typeof source !== 'string') input.current.image = source;
    if (changed) controls.current.refresh();
  }, [source, atlasView]);

  useEffect(() => {
    if (typeof source !== 'string') return;
    const picture = new Image();
    picture.onload = () => {
      input.current.image = picture;
      controls.current.refresh();
    };
    picture.src = source;
    return () => { picture.onload = null; };
  }, [source]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    let paintRequest = 0;
    let refinementTimer = 0;
    let version = 0;
    let working = false;
    let waiting: {version: number; frame: MapFrame} | undefined;
    let disposed = false;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let zoomLevel = 1;
    let centerX = 0.5;
    let centerY = 0.5;
    let drag: {id: number; x: number; y: number} | undefined;

    function fit() {
      return Math.min(width - 24, 2 * (height - 24));
    }
    function refine() {
      if (disposed || working || !atlas || !waiting) return;
      const job = waiting;
      waiting = undefined;
      working = true;
      void atlas.renderMap({kind: 'frame', frame: job.frame}).then(bitmap => {
        try {
          if (disposed || version !== job.version || !canvas.clientWidth) return;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(bitmap, 0, 0);
          canvas.dataset.quality = 'viewport';
          setError('');
        } finally {
          bitmap.close();
        }
      }).catch(() => {
        if (!disposed && job.version === version) setError('无法绘制地图细节，已保留底图。');
      }).finally(() => {
        working = false;
        refine();
      });
    }
    function paint() {
      paintRequest = 0;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      if (width <= 24 || height <= 24) return;
      const {image, atlasView: view} = input.current;
      dpr = Math.min(2.5, window.devicePixelRatio || 1);
      const physicalWidth = Math.round(width * dpr);
      const physicalHeight = Math.round(height * dpr);
      if (canvas.width !== physicalWidth || canvas.height !== physicalHeight) {
        canvas.width = physicalWidth;
        canvas.height = physicalHeight;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      canvas.dataset.quality = 'overview';
      if (!image) return;
      const w = fit() * zoomLevel;
      const h = w / 2;
      const curved = view && view.selection.projection !== 'equirect';
      const limitY = Math.min(0.5, height / (2 * h));
      centerY = Math.max(limitY, Math.min(1 - limitY, centerY));
      if (w <= width) centerX = 0.5;
      else if (curved) {
        const limitX = width / (2 * w);
        centerX = Math.max(limitX, Math.min(1 - limitX, centerX));
      } else centerX = ((centerX % 1) + 1) % 1;
      const x = width / 2 - centerX * w;
      const y = height / 2 - centerY * h;
      ctx.imageSmoothingQuality = 'high';
      const offsets = !curved && w > width ? [-w, 0, w] : [0];
      for (const offset of offsets) ctx.drawImage(image, x + offset, y, w, h);
      if (view) {
        const projection = projections[view.selection.projection];
        const scale = w / view.atlas.worldWidth;
        const a = projection.inverse((width/2-x)/scale,(height/2-y)/scale,true);
        const b = projection.inverse((width/2-x+10)/scale,(height/2-y)/scale,true);
        if (a && b) {
          const kmPerPixel = greatCircle(a,b,view.radiusKm)/10;
          if (kmPerPixel > 0) {
            const target = 90*kmPerPixel;
            const unit = 10**Math.floor(Math.log10(target));
            const km = [5,2,1].map(v=>v*unit).find(v=>v<=target) ?? unit;
            const length = km/kmPerPixel;
            setRuler(previous=>previous?.km===km && Math.abs(previous.width-length)<.1 ? previous : {km,width:length});
          } else setRuler(undefined);
        } else setRuler(undefined);
      }

      if (view && !view.switching && (zoomLevel >= 1.2 || view.grid || view.contour)) {
        const frameVersion = version;
        const frame = {...view.selection, grid: view.grid, contour: view.contour,
          width: physicalWidth, height: physicalHeight, dpr, zoom: zoomLevel,
          x: x * dpr, y: y * dpr, scale: w * dpr / view.atlas.worldWidth};
        refinementTimer = window.setTimeout(() => {
          if (frameVersion !== version) return;
          waiting = {version: frameVersion, frame};
          refine();
        }, 85);
      }
    }
    function schedule() {
      version++;
      waiting = undefined;
      window.clearTimeout(refinementTimer);
      if (!paintRequest) paintRequest = requestAnimationFrame(paint);
    }
    function zoom(factor: number, x = width / 2, y = height / 2) {
      const {image} = input.current;
      if (!image || fit() <= 0) return;
      const imageWidth = image instanceof HTMLImageElement ? image.naturalWidth : image.width;
      const max = atlas ? 8 : Math.max(1, imageWidth / (fit() * dpr) * 1.25);
      const next = Math.max(1, Math.min(max, zoomLevel * factor));
      const change = (1 / zoomLevel - 1 / next) / fit();
      centerX += (x - width / 2) * change;
      centerY += (y - height / 2) * change * 2;
      zoomLevel = next;
      schedule();
    }
    function reset() {
      zoomLevel = 1;
      centerX = centerY = 0.5;
      setError('');
      schedule();
    }
    function onWheel(event: WheelEvent) {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
      zoom(Math.exp(-delta * 0.0015), event.clientX - rect.left, event.clientY - rect.top);
    }
    function start(event: PointerEvent) {
      if (event.button || drag) return;
      canvas.setPointerCapture(event.pointerId);
      drag = {id: event.pointerId, x: event.clientX, y: event.clientY};
    }
    function move(event: PointerEvent) {
      if (!drag || event.pointerId !== drag.id || fit() <= 0) return;
      const w = fit() * zoomLevel;
      centerX -= (event.clientX - drag.x) / w;
      centerY -= (event.clientY - drag.y) * 2 / w;
      drag.x = event.clientX;
      drag.y = event.clientY;
      schedule();
    }
    function stop(event: PointerEvent) {
      if (event.pointerId === drag?.id) drag = undefined;
    }

    controls.current = {zoom, reset, refresh: schedule};
    const observer = new ResizeObserver(schedule);
    observer.observe(canvas);
    window.addEventListener('resize', schedule);
    canvas.addEventListener('wheel', onWheel, {passive: false});
    canvas.addEventListener('pointerdown', start);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('lostpointercapture', stop);
    schedule();
    return () => {
      disposed = true;
      cancelAnimationFrame(paintRequest);
      window.clearTimeout(refinementTimer);
      observer.disconnect();
      window.removeEventListener('resize', schedule);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('pointerdown', start);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('lostpointercapture', stop);
    };
  }, [atlas]);

  const projection = atlasView?.selection.projection ?? 'equirect';
  return <div className="map-view">
    <canvas ref={canvasRef} aria-label={projectionNames[projection] + '地图，拖动平移，滚轮缩放'} />
    {ruler && <div className="map-ruler" aria-label="地图比例尺（视野中心）">
      <span>{ruler.km.toLocaleString('zh-CN')} km</span><i style={{width:ruler.width}}/>
    </div>}
    {error && <span className="map-error" role="status">{error}</span>}
    <div className="map-controls" aria-label="地图缩放">
      <button type="button" aria-label="放大地图" onClick={() => controls.current.zoom(1.5)}>+</button>
      <button type="button" aria-label="缩小地图" onClick={() => controls.current.zoom(1 / 1.5)}>−</button>
      <button type="button" onClick={() => controls.current.reset()}>全图</button>
    </div>
  </div>;
}
