import {useEffect, useRef, useState} from 'react';
import type {AtlasPreview} from './atlas';
import {contourNames, dataLayers, mapStyles, type ContourKind, type MapBase, type MapGrid, type MapSelection} from './mapTypes';
import {projectionIds, projectionNames} from './natural/projection';

const defaults: MapSelection = {base: 'fantasy', projection: 'equirect'};
const gridSteps = [10, 15, 30] as const;
const contourKinds = Object.keys(contourNames) as ContourKind[];

export function useAtlasMap(atlas?: AtlasPreview) {
  const [choice, setChoice] = useState<{atlas: AtlasPreview; value: MapSelection}>();
  const [painted, setPainted] = useState<{atlas: AtlasPreview; value: MapSelection; bitmap: ImageBitmap}>();
  const [failure, setFailure] = useState<{atlas: AtlasPreview; value: MapSelection; text: string}>();
  const [overlay, setOverlay] = useState<{atlas: AtlasPreview; grid: boolean; step: Exclude<MapGrid, 0>; contour: ContourKind | null}>();
  const [pump, setPump] = useState(0);
  const inFlight = useRef<AtlasPreview | undefined>(undefined);
  const desired = choice?.atlas === atlas && choice ? choice.value : defaults;
  const display = painted?.atlas === atlas && painted ? painted : undefined;
  const error = failure && failure.atlas === atlas && failure.value === desired ? failure.text : undefined;
  const overlays = overlay?.atlas === atlas && overlay ? overlay : {grid: false, step: 30 as const, contour: null};
  const shown = display?.value ?? defaults;
  const bitmap = display?.bitmap ?? atlas?.map;
  const latest = useRef({atlas, desired});
  latest.current = {atlas, desired};

  useEffect(() => {
    setChoice(undefined);
    setPainted(undefined);
    setFailure(undefined);
    setOverlay(undefined);
  }, [atlas]);

  useEffect(() => {
    if (!atlas || inFlight.current === atlas || error ||
      (desired.base === shown.base && desired.projection === shown.projection)) return;
    let active = true;
    const timer = window.setTimeout(() => {
      inFlight.current = atlas;
      void atlas.renderMap({kind: 'base', selection: desired}).then(result => {
        if (active && latest.current.atlas === atlas && latest.current.desired === desired) {
          setPainted({atlas, value: desired, bitmap: result});
        } else result.close();
      }).catch(reason => {
        if (active) setFailure({atlas, value: desired, text: reason.message});
      }).finally(() => {
        if (inFlight.current === atlas) inFlight.current = undefined;
        if (latest.current.atlas === atlas && latest.current.desired !== desired) setPump(value => value + 1);
      });
    }, 70);

    return () => { active = false; window.clearTimeout(timer); };
  }, [atlas, desired, shown, error, pump]);

  useEffect(() => {
    return () => display?.bitmap.close();
  }, [display]);

  function choose(next: Partial<MapSelection>) {
    if (atlas) {
      setFailure(undefined);
      setChoice({atlas, value: {...desired, ...next}});
    }
  }

  function changeOverlay(next: Partial<typeof overlays>) {
    if (atlas) setOverlay({atlas, ...overlays, ...next});
  }

  return {desired, shown, bitmap, error, overlays, choose, changeOverlay,
    pending: !!atlas && !error && (desired.base !== shown.base || desired.projection !== shown.projection)};
}

export function AtlasMapPanel({atlas, map, globe, onGlobe, onMap}: {
  atlas: AtlasPreview;
  map: ReturnType<typeof useAtlasMap>;
  globe: boolean;
  onGlobe: () => void;
  onMap: () => void;
}) {
  const [thumbs, setThumbs] = useState<Partial<Record<MapBase, string>>>({});

  useEffect(() => {
    let disposed = false;
    let timer: number | undefined;
    let index = 0;
    function next() {
      if (disposed || index >= mapStyles.length) return;
      const {id} = mapStyles[index++];
      void atlas.renderMap({kind: 'thumb', base: id}).then(bitmap => {
        try {
          if (disposed) return;
          const canvas = document.createElement('canvas');
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
          setThumbs(previous => ({...previous, [id]: canvas.toDataURL('image/png')}));
        } finally {
          bitmap.close();
        }
      }).catch(() => {}).finally(() => {
        if (!disposed) timer = window.setTimeout(next, 180);
      });
    }
    timer = window.setTimeout(next, 350);
    return () => { disposed = true; window.clearTimeout(timer); };
  }, [atlas]);

  function selectBase(base: MapBase) {
    map.choose({base});
    onMap();
  }

  return <section className="atlas-panel" aria-label="自然地图">
    <fieldset>
      <legend>底图</legend>
      <div className="atlas-styles">{mapStyles.map(style =>
        <button type="button" key={style.id} aria-pressed={map.desired.base === style.id}
          onClick={() => selectBase(style.id)}>
          <span className="atlas-thumbnail" style={{backgroundColor: style.color}}>
            {thumbs[style.id] && <img src={thumbs[style.id]} alt=""/>}
          </span>{style.name}
        </button>)}</div>
    </fieldset>
    <fieldset>
      <legend>数据底图</legend>
      <div className="atlas-chips">{(['biomes', 'elevation', 'plates', 'temperature', 'precipitation', 'climate', 'currents'] as const).map(id =>
        <button type="button" key={id} aria-pressed={map.desired.base === id} onClick={() => selectBase(id)}>
          {dataLayers[id]}
        </button>)}</div>
    </fieldset>
    <fieldset className="atlas-overlays">
      <legend>叠加</legend>
      <div className="atlas-overlay-row">
        <label><input type="checkbox" checked={map.overlays.grid} onChange={e => {
          map.changeOverlay({grid: e.target.checked}); onMap();
        }}/>经纬网</label>
        <div className="atlas-chips" role="group" aria-label="经纬网间距">{gridSteps.map(step =>
          <button key={step} type="button" aria-pressed={map.overlays.step === step} onClick={() => {
            map.changeOverlay({step, grid: true}); onMap();
          }}>{step}°</button>)}</div>
      </div>
      <div className="atlas-overlay-row">
        <label><input type="checkbox" checked={map.overlays.contour !== null} onChange={e => {
          map.changeOverlay({contour: e.target.checked ? 'elev' : null}); onMap();
        }}/>等值线</label>
        <div className="atlas-chips atlas-contours" role="group" aria-label="等值线类型">{contourKinds.map(contour =>
          <button key={contour} type="button" aria-pressed={map.overlays.contour === contour}
            onClick={() => { map.changeOverlay({contour}); onMap(); }}>{contourNames[contour]}</button>)}</div>
      </div>
    </fieldset>
    <fieldset>
      <legend>投影</legend>
      <div className="atlas-projections">{projectionIds.map(projection =>
        <button key={projection} type="button" aria-pressed={!globe && map.desired.projection === projection}
          onClick={() => { map.choose({projection}); onMap(); }}>
          <span className={'projection-shape projection-' + projection} aria-hidden="true"/>
          {projectionNames[projection]}
        </button>)}
        <button type="button" aria-pressed={globe} onClick={onGlobe}>
          <span className="projection-shape projection-globe" aria-hidden="true"/>地球仪
        </button>
      </div>
    </fieldset>
    <p className="atlas-status" aria-live="polite">{map.error ?? (map.pending ? '正在绘制地图…' : '')}</p>
  </section>;
}
