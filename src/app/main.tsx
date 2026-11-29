import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Globe} from '../legacy/map/Globe';
import {MapPreview} from '../legacy/map/MapPreview';
import {AtlasMapPanel, useAtlasMap} from '../legacy/map/AtlasMapPanel';
import {initialWorld, parseWorld, applyPack, World, type WorldState} from '../legacy/world/world';
import {desktop, readJson, saveJson, readPlanetPackage, savePlanetPackage} from './platform';
import {getCurrentWindow} from '@tauri-apps/api/window';
import {randomSurface} from '../legacy/map/surface';
import {generateAtlas, type AtlasPreview, type GenerationProgress} from '../legacy/map/atlas';
import {NATURAL_GENERATOR, planetaryScale} from '../legacy/map/natural/parameters';
import {FoundationDemo} from '../ui/FoundationDemo';
import {DesktopFrame} from '../ui/DesktopFrame';
import {Button, Dialog, Notice} from '../ui/controls';
import {WorldHome} from '../ui/WorldHome';
import {WorldSources, type WorldSource} from '../ui/WorldSources';
import {usePlanetWorkspace, type PlanetCatalogEntry, type PlanetCommand} from '../map/workspace/planetCatalog';
import {Launcher, MainMenu, type MenuPage} from '../ui/Launcher';
import {Credits, MenuSettings} from '../ui/MenuSettings';
import {readPreferences, writePreferences, type MenuPreferences} from './preferences';
import '../ui/tokens.css';
import './style.css';

function usesGenerator(world: WorldState) {
  return (world.generator === NATURAL_GENERATOR || world.generator === 'planet-atlas-1' || world.generator === 'civ-atlas-1.8.0') &&
    (world.surface?.mode === 'random' || (world.surface?.mode === 'image' &&
      (world.surface.interpretation === 'outline' || world.surface.interpretation === 'heightmap')));
}

function App() {
  const [preferences, setPreferences] = useState(readPreferences);
  const [page, setPage] = useState<MenuPage>(() => preferences.skipTitle ? 'menu' : 'title');
  const [showPlanet, setShowPlanet] = useState(false);
  const [catalog, setCatalog] = useState<PlanetCatalogEntry[]>([]);
  const [catalogState, setCatalogState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [feedback, setFeedback] = useState<{text:string; tone:'error' | 'success' | 'empty'}>();
  const [confirmExit, setConfirmExit] = useState(false);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const returnPage = useRef<MenuPage>('worlds');
  const sourceParent = useRef<MenuPage>('start');
  const previousPage = useRef<MenuPage>('start');
  const [world, setWorld] = useState(initialWorld);
  const [legacyDirty, setLegacyDirty] = useState(false);
  const [message, setMessage] = useState('');
  const [atlas, setAtlas] = useState<AtlasPreview>();
  const [mapVersion, setMapVersion] = useState(0);
  const [view, setView] = useState<'globe' | 'map'>('globe');
  const [generation, setGeneration] = useState<GenerationProgress>();
  const sidebar = useRef<HTMLElement>(null);

  const refresh = useCallback(() => setCatalogAttempt(value => value + 1), []);
  const backFromMap = useCallback(() => {
    setShowPlanet(false);
    setPage(returnPage.current);
    refresh();
  }, [refresh]);
  const backToSources = useCallback(() => {
    if (returnPage.current !== 'worlds') sourceParent.current = returnPage.current;
    setShowPlanet(false);
    setPage('sources');
  }, []);
  const workspace = usePlanetWorkspace({onBack:backFromMap, onSources:backToSources, onCatalogChange:refresh});
  const {request} = workspace;

  useEffect(() => {
    if (showPlanet || (page !== 'menu' && page !== 'worlds')) return;
    let active = true;
    setCatalogState('loading');
    void request<PlanetCatalogEntry[]>({type:'atelier:catalog'}).then(entries => {
      if (!active) return;
      setCatalog(entries.sort((a,b) => (b.visited ?? b.updated ?? 0) - (a.visited ?? a.updated ?? 0)));
      setCatalogState('ready');
    }, () => { if (active) setCatalogState('error'); });
    return () => {active = false;};
  }, [page, showPlanet, catalogAttempt, request]);

  useEffect(() => {
    if (!desktop) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWindow().onCloseRequested(event => {
      event.preventDefault();
      setConfirmExit(true);
    }).then(stop => { if (disposed) stop(); else unlisten = stop; }).catch(reportError);
    return () => { disposed = true; unlisten?.(); };
  }, []);

  useLayoutEffect(() => { if (sidebar.current) sidebar.current.scrollTop = 0; }, [mapVersion]);

  useEffect(() => {
    if (desktop || !legacyDirty) return;
    const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [legacyDirty]);

  function reportError(error: unknown) {
    setFeedback({tone:'error', text:error instanceof Error ? error.message : String(error)});
  }

  async function run(action: () => Promise<void>) {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setFeedback(undefined);
    setMessage('');
    try { await action(); return true; }
    catch (error) { reportError(error); return false; }
    finally {
      running.current = false;
      setBusy(false);
      setGeneration(undefined);
    }
  }

  function navigate(next: MenuPage) {
    setFeedback(undefined);
    setPage(next);
  }

  function createFrom(parent: MenuPage) {
    sourceParent.current = parent;
    navigate('sources');
  }

  function goBack() {
    if (busy) return;
    if (page === 'title') return;
    if (page === 'menu') navigate('title');
    else if (page === 'sources') navigate(sourceParent.current);
    else if (page === 'components') navigate('credits');
    else if (page === 'legacy') navigate(previousPage.current);
    else navigate('menu');
  }

  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (event.defaultPrevented || document.querySelector('dialog[open]') || showPlanet) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        goBack();
      }
      if (event.key === 'Enter' && page === 'title' && event.target instanceof HTMLHeadingElement) navigate('menu');
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [page, showPlanet, busy]);

  function openEmbedded(command: PlanetCommand, destination: MenuPage) {
    void run(async () => {
      returnPage.current = destination;
      await request(command);
      setShowPlanet(true);
    });
  }

  function importPackage() {
    void run(async () => {
      const file = await readPlanetPackage();
      if (!file) return;
      returnPage.current = 'worlds';
      await request({type:'atelier:import', file});
      setShowPlanet(true);
    });
  }

  function openLegacy() {
    previousPage.current = page;
    load(false);
  }

  function continueWorld() {
    const recent = catalog.find(entry => entry.available);
    if (recent) openEmbedded({type:'atelier:open', key:recent.key}, 'menu');
    else if (catalogState === 'error') setFeedback({tone:'error', text:'无法读取世界目录。请在世界管理中重试。'});
    else setFeedback({tone:'empty', text:catalogState === 'loading' ? '正在读取世界目录。' : '没有可继续的世界。请先新建世界或导入现有世界包。'});
  }

  async function worldAction(kind: 'rename' | 'delete' | 'export' | 'copy', item: PlanetCatalogEntry, name?: string) {
    return run(async () => {
      if (kind === 'rename' && name) {
        await request({type:'atelier:rename', key:item.key, name});
        refresh();
        setFeedback({tone:'success', text:'世界名称已保存。'});
      } else if (kind === 'delete') {
        await request({type:'atelier:delete', key:item.key});
        refresh();
        setFeedback({tone:'success', text:'已从本机目录移除世界。'});
      } else {
        const blob = await request<Blob>({type:'atelier:export', key:item.key});
        if (await savePlanetPackage(blob, kind === 'copy' ? item.name + '（副本）' : item.name)) {
          setFeedback({tone:'success', text:kind === 'copy' ? '已写出世界包副本。' : '世界包已导出。'});
        }
      }
    });
  }

  function changePreferences(value: MenuPreferences) {
    setPreferences(value);
    try { writePreferences(value); }
    catch { setFeedback({tone:'error', text:'当前环境无法持久化设置，本次会话中仍然生效。'}); }
  }

  async function exitGame() {
    const done = await run(async () => {
      if (workspace.started) await request({type:'atelier:can-leave'});
      if (!desktop) {
        setShowPlanet(false);
        navigate('title');
        return;
      }
      await getCurrentWindow().destroy();
    });
    if (done) setConfirmExit(false);
  }

  const raster = useMemo(() => {
    if (usesGenerator(world)) return atlas?.globe;
    if (world.surface?.mode === 'random') return randomSurface(world.seed, world.surface.land);
    if (world.surface?.mode === 'image') return world.surface.image;
  }, [world, atlas]);
  const atlasMap = useAtlasMap(atlas);
  const map = atlasMap.bitmap ?? raster;
  const scale = world.planet ? planetaryScale(world.planet) : undefined;
  useEffect(() => () => atlas?.dispose(), [atlas]);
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
    void run(async () => {
      const text = await readJson();
      if (text === null) return;
      if (pack) {
        setWorld(applyPack(world, text));
        setLegacyDirty(true);
      }
      else {
        await openWorld(parseWorld(text));
        setLegacyDirty(false);
        setPage('legacy');
      }
      setMessage(pack ? '已加载内容包。配色用于空白球面。' : '世界已读取。');
    });
  }

  const recent = catalog.find(entry => entry.available);
  const recentLabel = recent ? recent.name : catalogState === 'loading' ? '正在读取本机世界' : catalogState === 'error' ? '世界目录暂不可用' : '暂无可继续的世界';
  const legacyPage = page === 'legacy';
  const shellHidden = showPlanet || legacyPage || page === 'components';

  return <>
    {workspace.started && <section className="planet-workspace" hidden={!showPlanet} aria-label="星球推演地图工作区">
      <iframe ref={workspace.iframe} src="./planet/engine/index.html" title="星球推演地图工作区"/>
    </section>}
    {page === 'components' && <FoundationDemo onExit={() => navigate('credits')}/>}
    <Launcher page={page} preferences={preferences} hidden={shellHidden} onBack={goBack}>
      {page === 'title' && <Button kind="primary" className="ww-enter" onClick={() => navigate('menu')}>进入游戏 <span aria-hidden="true">→</span></Button>}
      {page === 'menu' && <MainMenu onContinue={continueWorld} onNavigate={navigate} onExit={() => setConfirmExit(true)} recent={recentLabel}/>}
      {page === 'start' && <nav className="ww-start-menu" aria-label="游戏入口">
        <Button kind="primary" aria-labelledby="ww-new-label" aria-describedby="ww-new-help" onClick={() => createFrom('start')} disabled={busy}><span id="ww-new-label">新建世界</span><small id="ww-new-help">自然生成、图片导入或空白手绘</small></Button>
        <Button aria-labelledby="ww-read-label" aria-describedby="ww-read-help" onClick={() => navigate('worlds')} disabled={busy}><span id="ww-read-label">读取世界</span><small id="ww-read-help">打开本机目录中的世界</small></Button>
        <Button aria-labelledby="ww-old-label" aria-describedby="ww-old-help" onClick={openLegacy} disabled={busy}><span id="ww-old-label">导入旧世界</span><small id="ww-old-help">读取旧版 JSON 存档</small></Button>
      </nav>}
      {page === 'worlds' && <WorldHome worlds={catalog} status={catalogState} busy={busy} error={feedback?.tone === 'error' ? feedback.text : undefined}
        onCreate={() => createFrom('worlds')} onLibrary={() => openEmbedded({type:'atelier:library'}, 'worlds')}
        onImport={importPackage} onOpen={key => openEmbedded({type:'atelier:open', key}, 'worlds')} onRetry={refresh} onAction={worldAction}/>}
      {page === 'sources' && !showPlanet && <WorldSources onChoose={(source: WorldSource) => openEmbedded({type:'atelier:create', source}, 'worlds')}/>}
      {page === 'settings' && <MenuSettings value={preferences} onChange={changePreferences} onWorlds={() => navigate('worlds')} onCredits={() => navigate('credits')}/>}
      {page === 'credits' && <Credits onComponents={() => navigate('components')}/>}
      {!shellHidden && feedback && <div className="ww-feedback"><Notice tone={feedback.tone} title={feedback.text}>{feedback.tone === 'error' && '操作未完成。'}</Notice></div>}
      {!shellHidden && busy && <div className="ww-feedback"><Notice tone="loading" title={generation?.stage || '正在处理'}>{generation && <progress value={generation.progress} max={1}/>}</Notice></div>}
    </Launcher>
    {legacyPage && <DesktopFrame title="旧版工作区" actions={<div className="workbench-actions">
      <Button kind="quiet" onClick={goBack}>返回主界面</Button>
      <Button disabled={busy} onClick={() => load(false)}>读取世界</Button>
    </div>}>
    <div className="ui-world-legacy">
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
            <button disabled={busy} onClick={() => run(async () => {
              const validated = World.parse(world);
              if (await saveJson(JSON.stringify(validated, null, 2), validated.name)) {
                setLegacyDirty(false);
                setMessage('世界文件已保存。');
              }
            })}>保存当前世界</button>
          </div>
          <details><summary>本地内容包</summary>
            <div className="buttons"><button disabled={busy} onClick={() => load(true)}>载入本地内容包</button></div>
            {world.packs.map(pack => <div className="pack" key={pack.id}>
              <strong>{pack.name}</strong><small>{pack.id} · {pack.version}</small>
              <button disabled={busy} onClick={() => {
                setWorld({...world, packs: world.packs.filter(p => p.id !== pack.id)});
                setLegacyDirty(true);
              }}>停用</button>
            </div>)}
          </details>
      </aside>
    </section>
    </div>
    {(busy || message || generation || feedback) && <footer className="ui-world-feedback" role="status">{generation ? generation.stage : feedback?.text || message || '正在处理…'}</footer>}
    </DesktopFrame>}
    <div className="ui-theme-dark">
      <Dialog open={confirmExit} title={desktop ? '退出游戏' : '返回标题页'} onDismiss={() => {if (!busy) setConfirmExit(false);}}
        actions={<><Button disabled={busy} onClick={() => setConfirmExit(false)}>取消</Button>
          <Button kind="primary" disabled={busy} onClick={() => void exitGame()}>{desktop ? '确认退出' : '确认返回'}</Button></>}>
        <p>{desktop ? '退出 Worldweave？地图工作区会先完成草稿保存。' : '浏览器预览将返回标题页。你可以随时关闭此标签页。'}</p>
        {legacyDirty && <p>{desktop ? '旧版世界有未保存的配色包变更。退出前可取消并另存为 JSON。' : '旧版世界有未保存的配色包变更，关闭标签页前可另存为 JSON。'}</p>}
        {feedback?.tone === 'error' && <p role="alert">{feedback.text}</p>}
      </Dialog>
    </div>
  </>;
}

createRoot(document.getElementById('root')!).render(<App/>);
