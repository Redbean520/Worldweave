import {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Globe} from '../legacy/map/Globe';
import {MapPreview} from '../legacy/map/MapPreview';
import {AtlasMapPanel, useAtlasMap} from '../legacy/map/AtlasMapPanel';
import {initialWorld, parseWorld, applyPack, World, type WorldState} from '../legacy/world/world';
import {readJson, saveJson} from './platform';
import {randomSurface} from '../legacy/map/surface';
import {generateAtlas, type AtlasPreview, type GenerationProgress} from '../legacy/map/atlas';
import {NATURAL_GENERATOR, planetaryScale} from '../legacy/map/natural/parameters';
import {FoundationDemo} from '../ui/FoundationDemo';
import {DesktopFrame} from '../ui/DesktopFrame';
import {Button} from '../ui/controls';
import {WorldHome} from '../ui/WorldHome';
import {WorldSources, type WorldSource} from '../ui/WorldSources';
import {readPlanetCatalog, type PlanetCatalogEntry} from '../map/workspace/planetCatalog';
import './style.css';

type PlanetCommand = {type: 'atelier:create'; source: WorldSource} | {type: 'atelier:library'} | {type: 'atelier:open'; key: string};

function usesGenerator(world: WorldState) {
  return (world.generator === NATURAL_GENERATOR || world.generator === 'planet-atlas-1' || world.generator === 'civ-atlas-1.8.0') &&
    (world.surface?.mode === 'random' || (world.surface?.mode === 'image' &&
      (world.surface.interpretation === 'outline' || world.surface.interpretation === 'heightmap')));
}

function App() {
  const [world, setWorld] = useState(initialWorld);
  const [planetStarted, setPlanetStarted] = useState(false);
  const [showPlanet, setShowPlanet] = useState(false);
  const [showSources, setShowSources] = useState(false);
  const [showFoundation, setShowFoundation] = useState(false);
  const [showLegacy, setShowLegacy] = useState(false);
  const [catalog, setCatalog] = useState<PlanetCatalogEntry[]>([]);
  const [catalogState, setCatalogState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const foundationEntry = useRef<HTMLButtonElement>(null);
  const creationEntry = useRef<HTMLButtonElement>(null);
  const planetFrame = useRef<HTMLIFrameElement>(null);
  const frameReady = useRef(false);
  const pendingCommand = useRef<PlanetCommand | undefined>(undefined);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [atlas, setAtlas] = useState<AtlasPreview>();
  const [mapVersion, setMapVersion] = useState(0);
  const [view, setView] = useState<'globe' | 'map'>('globe');
  const [generation, setGeneration] = useState<GenerationProgress>();
  const sidebar = useRef<HTMLElement>(null);
  const raster = useMemo(() => {
    if (usesGenerator(world)) return atlas?.globe;
    if (world.surface?.mode === 'random') return randomSurface(world.seed, world.surface.land);
    if (world.surface?.mode === 'image') return world.surface.image;
  }, [world, atlas]);
  const atlasMap = useAtlasMap(atlas);
  const map = atlasMap.bitmap ?? raster;
  const scale = world.planet ? planetaryScale(world.planet) : undefined;
  useEffect(() => () => atlas?.dispose(), [atlas]);
  useEffect(() => {
    const receiveFromPlanet = (event: MessageEvent) => {
      const frame = planetFrame.current?.contentWindow;
      if (!frame || event.origin !== location.origin || event.source !== frame) return;
      if (event.data?.type === 'atelier:ready') {
        frameReady.current = true;
        if (pendingCommand.current) frame.postMessage(pendingCommand.current, location.origin);
        pendingCommand.current = undefined;
      }
      if (event.data?.type === 'atelier:catalog-changed') setCatalogAttempt(value => value + 1);
      if (event.data?.type === 'atelier:back') {
        setShowSources(false);
        setShowPlanet(false);
      }
      if (event.data?.type === 'atelier:show-sources') {
        setShowSources(true);
        setShowPlanet(false);
      }
    };
    window.addEventListener('message', receiveFromPlanet);
    return () => window.removeEventListener('message', receiveFromPlanet);
  }, []);
  useEffect(() => {
    if (showPlanet) return;
    let active = true;
    setCatalogState('loading');
    void readPlanetCatalog().then(worlds => {
      if (!active) return;
      setCatalog(worlds);
      setCatalogState('ready');
    }, () => { if (active) setCatalogState('error'); });
    return () => { active = false; };
  }, [showPlanet, catalogAttempt]);
  useLayoutEffect(() => { if (sidebar.current) sidebar.current.scrollTop = 0; }, [mapVersion]);

  function openPlanetWorkspace(command: PlanetCommand) {
    if (frameReady.current) planetFrame.current?.contentWindow?.postMessage(command, location.origin);
    else pendingCommand.current = command;
    setPlanetStarted(true);
    setShowPlanet(true);
  }

  async function action(run: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try { await run(); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); setGeneration(undefined); }
  }

  async function openWorld(next: WorldState) {
    let preview: AtlasPreview | undefined;
    if (usesGenerator(next)) {
      setGeneration({stage: '准备生成星球', progress: 0});
      preview = await generateAtlas(next, setGeneration);
    }
    setAtlas(preview);
    setWorld(next);
    setMapVersion(version => version + 1);
    setView(preview || next.surface?.mode === 'image' || next.surface?.mode === 'random' ? 'map' : 'globe');
  }

  function load(pack: boolean) {
    void action(async () => {
      const text = await readJson();
      if (text === null) return;
      if (pack) setWorld(applyPack(world, text));
      else {
        await openWorld(parseWorld(text));
        setShowLegacy(true);
      }
      setMessage(pack ? '已加载内容包。配色用于空白球面。' : '世界已读取。');
    });
  }

  return <>
    {planetStarted && <section className="planet-workspace" hidden={!showPlanet} aria-label="星球推演地图工作区">
      <iframe ref={planetFrame} src="./planet/engine/index.html" title="星球推演地图工作区"/>
    </section>}
    {showFoundation && <FoundationDemo onExit={() => {setShowFoundation(false); requestAnimationFrame(() => foundationEntry.current?.focus());}}/>}
    <DesktopFrame hidden={showPlanet || showFoundation} title={showSources ? '创建世界' : showLegacy ? '旧版工作区' : '我的世界'}
      actions={showSources ? <Button onClick={() => {
        setShowSources(false);
        requestAnimationFrame(() => creationEntry.current?.focus());
      }}>返回我的世界</Button> : <div className="workbench-actions">
      <Button kind="quiet" ref={foundationEntry} onClick={() => setShowFoundation(true)}>组件样例</Button>
      <Button kind="quiet" onClick={() => setShowLegacy(!showLegacy)}>{showLegacy ? '返回我的世界' : '旧版工作区'}</Button>
      <Button disabled={busy} onClick={() => load(false)}>读取世界</Button>
    </div>}>
    {showSources && !showPlanet && <WorldSources onChoose={source => openPlanetWorkspace({type:'atelier:create', source})}/>}
    {!showLegacy && !showSources && <WorldHome worlds={catalog} loading={catalogState === 'loading'} error={catalogState === 'error'} disabled={busy}
      createButton={creationEntry} onCreate={() => setShowSources(true)}
      onLibrary={() => openPlanetWorkspace({type:'atelier:library'})}
      onOpen={key => openPlanetWorkspace({type:'atelier:open', key})}
      onRetry={() => setCatalogAttempt(value => value + 1)}/>}
    {showLegacy && <div className="ui-world-legacy">
    <section className="layout creator">
      <article className="preview">
        <div className="planet-heading"><h2>{world.name}</h2><p>{view === 'globe' ? '拖动旋转' : '拖动平移'} · 滚轮缩放</p></div>
        {map && <div className="view-switch" role="group" aria-label="世界视图">
          <button type="button" aria-pressed={view === 'globe'} onClick={() => setView('globe')}>星球</button>
          <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}>{atlas ? '地形地图' : '平面地图'}</button>
        </div>}
        <div className="view-stage" hidden={view !== 'globe'}>
          <Globe color={world.packs.at(-1)?.oceanColor ?? '#204b63'} raster={raster} atlas={atlas}/>
        </div>
        {map && <div className="view-stage map-stage" hidden={view !== 'map'}>
          <MapPreview key={mapVersion} source={map} atlasView={atlas ? {
            atlas, selection: atlasMap.shown,
            grid: atlasMap.overlays.grid ? atlasMap.overlays.step : 0,
            contour: atlasMap.overlays.contour, switching: atlasMap.pending,
            radiusKm: world.planet?.radiusKm ?? 40000/(2*Math.PI),
          } : undefined}/>
        </div>}
        <div className="caption">{atlas ?
          view === 'globe' ? '卫星地表 · 3,072 × 1,536' : atlasMap.shown.base === 'elevation' ? <span className="elevation-key">
            <span>海深</span><span className="elevation-colors" aria-hidden="true"/><span>高山</span>
          </span> : null :
          world.surface?.mode === 'image' ? '导入地图 · 原图颜色' : world.surface?.mode === 'random' ? '海陆预览' : '空白球面'}</div>
      </article>
      <aside className="creation-panel" ref={sidebar}>
          {scale && world.planet && <dl className="planet-facts" aria-label="星球数值">
            <div><dt>半径</dt><dd>{world.planet.radiusKm.toLocaleString('zh-CN')} km</dd></div>
            <div><dt>赤道周长</dt><dd>{Math.round(scale.circumference).toLocaleString('zh-CN')} km</dd></div>
            <div><dt>表面积</dt><dd>{(scale.area/1e6).toLocaleString('zh-CN',{maximumFractionDigits:1})} 百万 km²</dd></div>
            <div><dt>球面地块</dt><dd>{(atlas?.cells ?? scale.cells).toLocaleString('zh-CN')}</dd></div>
          </dl>}
          {scale && world.planet && <details className="planet-orbit">
            <summary>天文数值</summary>
            <dl className="planet-facts">
              <div><dt>自转</dt><dd>{world.planet.rotationHours} 小时</dd></div>
              <div><dt>公转</dt><dd>{world.planet.orbitDays} 个 24 小时日</dd></div>
              <div><dt>轴倾</dt><dd>{world.planet.tilt}°</dd></div>
              <div><dt>辐照</dt><dd>{world.planet.irradiance} W/m²</dd></div>
            </dl>
          </details>}
          {atlas && <AtlasMapPanel key={mapVersion} atlas={atlas} map={atlasMap} globe={view === 'globe'}
            onGlobe={() => setView('globe')} onMap={() => setView('map')}/>}
          <h2>旧版世界</h2>
          <div className="buttons">
            <button disabled={busy} onClick={() => action(async () => {
              const validated = World.parse(world);
              if (await saveJson(JSON.stringify(validated, null, 2), validated.name)) setMessage('世界文件已保存。');
            })}>保存当前世界</button>
          </div>
          <details><summary>本地内容包</summary>
            <div className="buttons"><button disabled={busy} onClick={() => load(true)}>载入本地内容包</button></div>
            {world.packs.map(pack => <div className="pack" key={pack.id}>
              <strong>{pack.name}</strong><small>{pack.id} · {pack.version}</small>
              <button disabled={busy} onClick={() => setWorld({...world, packs: world.packs.filter(p => p.id !== pack.id)})}>停用</button>
            </div>)}
          </details>
      </aside>
    </section>
    </div>}
    {(busy || message || generation) && <footer className="ui-world-feedback" role="status">{generation ? <div className="generation">
      <span>{generation.stage}</span><progress aria-label="星球生成进度" value={generation.progress} max={1}/>
    </div> : busy ? message || '正在处理…' : message}</footer>}
    </DesktopFrame>
  </>;
}

createRoot(document.getElementById('root')!).render(<App/>);


