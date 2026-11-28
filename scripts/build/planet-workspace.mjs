import {cpSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mapInputsDir} from './map-inputs.mjs';

// Stage the portable release with a small integration patch. Keep the reference intact.
export function stagePlanetWorkspace(command) {
  const source = join(mapInputsDir, 'planet-site');
  const publicDir = fileURLToPath(new URL(`../../node_modules/.cache/planet-workspace-${command}/`, import.meta.url));
  const target = resolve(publicDir, 'planet');
  mkdirSync(target, {recursive:true});
  cpSync(resolve(source, 'engine'), resolve(target, 'engine'), {recursive:true});
  cpSync(resolve(source, 'app'), resolve(target, 'app'), {recursive:true});
  const ui = name => readFileSync(new URL(`../../src/map/workspace/ui/${name}`, import.meta.url), 'utf8');
  writeFileSync(resolve(target, 'engine/atelier-workspace.css'), ui('workspace.css'));
  writeFileSync(resolve(target, 'engine/atelier-wizard.css'), ui('workspace-wizard.css'));
  writeFileSync(resolve(target, 'engine/atelier-workspace.js'), ui('workspace.js'));

  function patch(path, changes) {
    const filename = resolve(target, 'engine', path);
    let script = readFileSync(filename, 'utf8').replace(/\r\n/g, '\n');
    for (const [original, adapted] of changes) {
      const at = script.indexOf(original);
      if (at < 0 || script.indexOf(original, at + original.length) >= 0) {
        throw new Error(`《星球推演》1.5.1 integration anchor changed in ${path}: ${original}`);
      }
      script = script.slice(0, at) + adapted + script.slice(at + original.length);
    }
    writeFileSync(filename, script);
  }

  const originalPage = readFileSync(resolve(source, 'engine/index.html'), 'utf8').replace(/\r\n/g, '\n');
  const originalHeader = originalPage.match(/  <header class="appbar"[^]*?<\/header>/)?.[0];
  const originalWizard = originalPage.match(/  <div class="overlay wizard"[^]*?(?=\n\n\n  <!-- 首页)/)?.[0];
  const originalSources = readFileSync(resolve(source, 'engine/app/wizard.js'), 'utf8').split(/\r?\n/).find(line => line.includes("? '<div class=\"world-source-options\""));
  if (!originalHeader || !originalWizard || !originalSources) throw new Error('《星球推演》1.5.1 layout anchors changed.');
  patch('index.html', [
    ['<link rel="stylesheet" href="../app/engine-theme.css?v=150-20261120name1">', ''],
    ['<script src="../app/engine-bridge.js?v=150-20261120alpine2"></script>', ''],
    [originalHeader, ui('workspace-header.html').trim()],
    [originalWizard, ui('workspace-wizard.html').trim()],
    ['<div id="tip" class="tip" hidden></div>', `<div id="tip" class="tip" hidden></div>\n    ${ui('workspace-preview.html').trim()}`],
    ['编辑地图<small>切到哪张图就改哪张：地形、国家、省份、文化、城市、道路</small>', '编辑地图<small>绘制轮廓、地形与湖泊</small>'],
    ['</head>', '<link rel="stylesheet" href="atelier-natural.css">\n<link rel="stylesheet" href="atelier-workspace.css">\n<link rel="stylesheet" href="atelier-wizard.css">\n</head>'],
    ['</body>', '<script src="atelier-workspace.js" defer></script>\n</body>'],
  ]);
  writeFileSync(resolve(target, 'engine/atelier-natural.css'), `
    #homeLib, #homeRel, #homeSpecies, .home-actions .hsep,
    [data-tab="human"], [data-act="library"], [data-act="religions"], [data-act="species"],
    #rail [data-tool="history"], #rail [data-tool="military"], #rail [data-tool="person"],
    #infoBody > h3:nth-of-type(4), #infoBody > h3:nth-of-type(4) ~ *,
    .wz-libs, .ed-strip [data-strip]:not([data-strip="terrain"]), .ed-strip .ed-sep { display: none !important; }
  `);

  patch('app/wizard.js', [
    [originalSources, `        ? ${JSON.stringify(ui('workspace-sources.html').trim())}`],
    ['const { Q, PAGES } = G.Config;', 'const { Q } = G.Config;\n  const PAGES = G.Config.PAGES.filter(step => !step.military);'],
    ['let blankState, geographyOnly = false;', 'let blankState, geographyOnly = false, sourceInWorkbench = false;'],
    ['function open(state, done, closable, resume) {', 'function open(state, done, closable, resume, source) {'],
    ["    $('wizard').hidden = false;\n    draw();", `    $('wizard').hidden = false;
    sourceInWorkbench = !!source;
    if (source) chooseSource(source);
    else draw();`],
    ['  function optBtn(st, q, o, i) {', `  function chooseSource(source) {
    if (source === 'blank') {
      blankState ||= G.Config.defaults();
      page = BLANK_SIZE;
    } else {
      mapMode = source === 'upload';
      if (!mapMode) { G.MapImport.cancel(st); st = {...st}; delete st.terrainInput; delete st.creation; }
      page = mapMode ? -1 : 0;
    }
    draw();
    $('wizBody').scrollTop = 0;
  }

  function returnToSources() {
    if (!sourceInWorkbench || $('wizard').hidden) return false;
    close();
    window.parent.postMessage({type:'atelier:show-sources'}, location.origin);
    return true;
  }

  function optBtn(st, q, o, i) {`],
    [`        if (source.dataset.worldSource === 'blank') {
          blankState ||= G.Config.defaults(); page = BLANK_SIZE;
          draw(); $('wizBody').scrollTop = 0; return;
        }
        if (source.dataset.worldSource === 'studio') { close(); G.Studio.startDialog(); return; }
        mapMode = source.dataset.worldSource === 'upload';
        if (!mapMode) { G.MapImport.cancel(st); st = {...st}; delete st.terrainInput; delete st.creation; }
        page = mapMode ? -1 : 0; draw(); $('wizBody').scrollTop = 0; return;`, `        if (source.dataset.worldSource === 'studio') { close(); G.Studio.startDialog(); return; }
        chooseSource(source.dataset.worldSource);
        return;`],
    [`$('wizPrev').addEventListener('click', () => { page = page > 0 ? page - 1 : page === 0 && mapMode ? -1 : -2; draw(); $('wizBody').scrollTop = 0; });`, `$('wizPrev').addEventListener('click', () => {
      const previous = page > 0 ? page - 1 : page === 0 && mapMode ? -1 : -2;
      if (previous === -2 && returnToSources()) return;
      page = previous; draw(); $('wizBody').scrollTop = 0;
    });`],
    ["$('wizClose').addEventListener('click', () => { close();", "$('wizClose').addEventListener('click', () => { if (returnToSources()) return; close();"],
    ['G.Wizard = { open, close, editCivilization };', 'G.Wizard = { open, close, editCivilization, returnToSources };'],
    ["    const sourceStep = page < 0;", `    const sourceStep = page < 0;
    $('wizard').dataset.source = page === BLANK_SIZE ? 'blank' : mapMode ? 'upload' : page === -2 ? 'choice' : 'procedural';`],
    ["page <= 0 ? '返回选择' : '上一步'", "page === 0 && mapMode ? '返回图片' : page <= 0 ? '返回选择' : '上一步'"],
    ["'确定星球半径和网格后，从空白海洋开始绘制。'", "'空白手绘'"],
    ["'上传图片后，可以继续设置世界，也可以直接编辑。'", "'导入图片'"],
    ["    const P = PAGES[page];\n    $('wizSteps')", "    const P = PAGES[page];\n    $('wizTitle').textContent = P.t;\n    $('wizSteps')"],
    ['<button data-p="${i}" class="${i === page', '<button type="button" data-p="${i}" aria-label="${p.t}" ${i === page ? \'aria-current="step"\' : \'\'} class="${i === page'],
    ['<span><b>${p.t}</b><small>', "<span><b>${['星球','运转','地质','气候','总览'][i]}</b><small>"],
    ['第 6 步总结整体倾向', '最后一步总结整体倾向'],
    ['class="opt${on ? \' on\' : \'\'}${h ? \' has-hint\' : \'\'}" data-q', 'type="button" class="opt${on ? \' on\' : \'\'}${h ? \' has-hint\' : \'\'}" aria-pressed="${on}" data-q'],
    ['<em>${qi + 1}</em>${q.t}', '${q.t}'],
    ['  function questions(st, P) {', `  function gridDescription(st) {
    const {W, H, km} = G.Config.gridOf(st);
    return W + ' × ' + H + ' 格 · 赤道每格约 ' + km.toFixed(1) + ' 公里';
  }

  function questions(st, P) {`],
    ['let html = P.q.map(qi =>', "const radius = Q.findIndex(q => q.id === 'radius');\n    const indices = P.q.includes(radius) ? [radius, ...P.q.filter(i => i !== radius)] : P.q;\n    let html = indices.map(qi =>"],
    ['${extra(st, q)}${customBlock(st, q)}</div>', '${extra(st, q)}${customBlock(st, q)}${q.id === \'radius\' ? `<small data-wizard-grid aria-live="polite">${gridDescription(st)}</small>` : \'\'}</div>'],
    ['o.v[t.dataset.ck] = v; t.value = v; return;', "o.v[t.dataset.ck] = v; t.value = v; const grid = root.querySelector('[data-wizard-grid]'); if (grid && t.dataset.cq === 'radius') grid.textContent = gridDescription(st); return;"],
    ['if (o) { st.a[o.dataset.q] = o.dataset.v; redraw(); return; }', `if (o) {
        st.a[o.dataset.q] = o.dataset.v;
        const restoreFocus = document.activeElement === o;
        redraw();
        if (restoreFocus) root.querySelector('[data-q="' + o.dataset.q + '"][data-v="' + o.dataset.v + '"]')?.focus({preventScroll:true});
        return;
      }`],
    ['仅导入地理</label>', '导入后直接进入地形编辑</label>'],
    ['进入空世界', '开始绘制'],
    ['按生成设置推演海陆与地形', '按生成设置计算海陆与地形'],
    ['<em>⚙</em>推演参数', '生成参数'],
    ['<em>▧</em>地图来源', '地图来源'],
    ['<em>≈</em>世界总结 <small class="trend-sub">这些选择叠加出的整体倾向</small>', '自然地理概览'],
    ['      <section><h6>文明格局</h6>${civ}</section>\n      ${M ? `<section><h6>军事</h6>${M.trend(st, fact)}</section>` : \'\'}', ''],
    ['天文、气候和人文设置继续生效。', '天文和气候设置继续生效。'],
    ['`第 ${page + 1} / ${PAGES.length} 步 · ${P.t}`', '`${mapMode ? \'导入图片\' : \'程序生成\'} · 第 ${page + 1} / ${PAGES.length} 步`'],
    ['Q.map((q, i) => { const o =', 'Q.map((q, i) => { if (!PAGES.some(step => step.q.includes(i))) return \'\'; const o ='],
    ['${G.MilitarySettings ? G.MilitarySettings.summary(st).map(m => `<button type="button" data-p="${PAGES.findIndex(pg => pg.military)}"><span>${m.n}. ${m.t}</span><b>${m.b}</b><small>${m.s}</small></button>`).join(\'\') : \'\'}', ''],
    ["P.final ? '开始推演'", "P.final ? '生成自然地图'"],
  ]);

  patch('app/map-import.js', [
    ['ctx.putImageData(image, 0, 0);', `ctx.putImageData(image, 0, 0);
        if (selector === '[data-map-preview]') window.dispatchEvent(new Event('atelier:preview'));`],
  ]);

  patch('app/world-store.js', [
    ['    })).then(() => { committed = copy(value); }, error =>', `    })).then(() => {
      committed = copy(value);
      if (G.parent !== G) G.parent.postMessage({type:'atelier:catalog-changed'}, G.location.origin);
    }, error =>`],
    ['  G.WorldStore = { init, list, save };', `  async function catalog() {
    await init();
    return new Promise((resolve, reject) => {
      if (!db) { reject(new Error('世界存储连接已关闭')); return; }
      const tx = db.transaction('state', 'readonly');
      const get = tx.objectStore('state').get('worlds');
      tx.oncomplete = () => resolve((Array.isArray(get.result) ? get.result : [])
        .filter(record => typeof record?.key === 'string' && typeof record.name === 'string')
        .map(({key, name, updated, summary, thumb}) => ({key, name, updated, summary, thumb})));
      tx.onerror = () => reject(tx.error || new Error('无法读取世界目录'));
      tx.onabort = () => reject(tx.error || new Error('读取世界目录中断'));
    });
  }
  G.WorldStore = { init, list, save, catalog };`],
  ]);

  patch('core/render.js', [
    ["paper: '#ebe1c8',", "paper: '#eee3c8',"],
    ["sea: lut([[-7000, '#93adb3'], [-3500, '#a2bbbd'], [-1200, '#b2c8c6'], [-200, '#c3d5cf'], [0, '#d1dfd6']], -7000, 0),", "sea: lut([[-7000, '#87aeb8'], [-3500, '#9ebfc4'], [-1200, '#b4cdd0'], [-200, '#c9ddda'], [0, '#d9e7de']], -7000, 0),"],
    ["lake: '#aec7c4', coast: '#5a4a32', wave: '#5b7c80', shore: '#e6eadf', lift: '#f3eee2'", "lake: '#a9c9cf', coast: '#42594e', wave: '#547982', shore: '#e3eee5', lift: '#f3eee2'"],
  ]);

  patch('core/worker.js', [
    ['    if (creation) {\n      // 预览只取已完成的地形', '    if (creation || cfg.atelierNatural) {\n      // 预览只取已完成的地形'],
    ["const authored=creation?.buildMode==='authored';", "const authored=!cfg.atelierNatural && creation?.buildMode==='authored';"],
    ['if(authored){\n      progress(\'地图 · 载入当前编辑\',0.976);', `if (cfg.atelierNatural) {
      // The original renderer expects geography and empty overlay tables for uninhabited maps.
      const geography = G.Society.run(P, Cl, Hy, cfgAt('s'), () => {}, {geographyOnly:true, authored:true});
      const d = G.Creation.newDoc({W:P.W/2, H:P.H/2, radius:cfg.radius, seed:cfg.seed, name:cfg.atelierName});
      const land = Uint8Array.from(P.elev, (height, i) => +(height > 0 && !Hy.lake[i]));
      G.Creation.ensureHuman(d, {W:P.W, H:P.H, land});
      nextWorld = G.CreationCurrent.fromDraft(nextWorld, {...G.Creation.engineInput(d, {current:true}), name:d.name}, geography);
      refreshAuthored(nextWorld);
    } else if(authored){
      progress('地图 · 载入当前编辑',0.976);`],
    ['if(!authored && creation && creationFull)nextWorld=', 'if(!cfg.atelierNatural && !authored && creation && creationFull)nextWorld='],
    ['if (current) nextWorld = prepareCurrentWorld(nextWorld,current,progress);', 'if (current && !cfg.atelierNatural) nextWorld = prepareCurrentWorld(nextWorld,current,progress);'],
    ['else if (!authored && creation && creationFull) refreshCurrentTopics(nextWorld);', 'else if (!cfg.atelierNatural && !authored && creation && creationFull) refreshCurrentTopics(nextWorld);'],
    ['topicZones(P, Cl, Hy, Cv, Cv.riverNames, Z, fn => OVERLAY_TASKS.push(fn));', 'topicZones(P, Cl, Hy, Cv, Cv.riverNames, Z, fn => OVERLAY_TASKS.push(fn), cfg.atelierNatural);'],
  ]);

  patch('app/main.js', [
    ["  G.Home.init({", `  function createWorld(source) {
    G.Wizard.open(wizardState(), st => {
      freshRules(st);
      st.libs = G.Home.snapshot(); st.rlibs = G.RelLib.snapshot(); st.slibs = G.SpeciesLib.snapshot();
      generate(st);
    }, true, false, source);
  }
  G.Home.init({`],
    ['    createWorld: () => G.Wizard.open(wizardState(), st => { freshRules(st); st.libs = G.Home.snapshot(); st.rlibs = G.RelLib.snapshot(); st.slibs = G.SpeciesLib.snapshot(); generate(st); }, true)', `    createWorld: () => {
      if (window.parent === window) createWorld();
      else window.parent.postMessage({type:'atelier:show-sources'}, location.origin);
    }`],
    ["['terrain', '地形与水系'], ['compo', '综合地图']", "['compo', '手绘地图'], ['terrain', '地形与水系']"],
    ["topics: { geo: 'terrain', human:", "topics: { geo: 'compo', human:"],
    ["if (tab === 'geo' && app.topic() === 'compo') h += compoPanel();", ''],
    ['if (!pendingGeneration || !(pendingGeneration.opts && pendingGeneration.opts.creationBuild)) return;', 'if (!pendingGeneration) return;'],
    ["$('progress').querySelector('.progress-card').classList.add('has-terrain-preview');", "$('progress').querySelector('.progress-card').classList.add('has-terrain-preview');\n      window.dispatchEvent(new Event('atelier:preview'));"],
    ['    map.setData(m);\n    globeSent', `    const camera = creationBuild?.replacesKey && map.W === m.W && map.H === m.H ? {...map.view} : null;
    app.tab = 'geo'; app.topics.geo = 'compo'; app.aux.humA = 0;
    map.setData(m);
    if (camera) { Object.assign(map.view, camera); map.clamp(); map.draw(); map.scheduleFrame(); }
    globeSent`],
    ['genCfg = G.Config.toCfg(st);', "genCfg = {...G.Config.toCfg(st), atelierNatural:true, atelierName:st.worldName || restore?.name || opts?.creationBuild?.name || '新世界'};"],
    ["$('worldStats').textContent = `${s.countries} 个国家${s.looseCountries ? `（含 ${s.looseCountries} 个游牧与部落政体）` : ''} · ${s.provinces} 个省份 · ${s.settlements} 处聚落`;", "$('worldStats').textContent = `自然地图 · ${m.W} × ${m.H}`;"],
    ['<h3>${s.worldName}星</h3>', "<h3>${esc($('worldName').textContent)}</h3>"],
    ['历史已按你的世界重新推演${extra}', '自然地图已按草稿更新${extra}'],
    ['summary: `${s.countries} 国 · ${s.provinces} 省 · ${s.settlements} 聚落 · ${fmtPop(s.population)}人 · ${app.data.W}×${app.data.H}`,', 'summary: `自然地图 · ${app.data.W}×${app.data.H}`, naturalAdapterVersion: 1,'],
    ["} else { G.Home.show(); if(location.hash) toast('世界链接不完整，请导入完整世界文件',7000); }", `} else {
      G.Home.show();
      if (new URLSearchParams(location.search).get('create') === '1') $('homeCreate').click();
      if (location.hash) toast('世界链接不完整，请导入完整世界文件',7000);
    }`],
    ['  if (fromHash) {', `  window.addEventListener('message', async event => {
    if (event.source !== window.parent || event.origin !== location.origin) return;
    const {type, key, source} = event.data || {};
    if (!['atelier:create','atelier:library','atelier:open'].includes(type)) return;
    if (type === 'atelier:create' && !['procedural','upload','blank'].includes(source)) return;
    if (pendingGeneration) { toast('当前地图仍在生成，请等待完成'); return; }
    if (type === 'atelier:open' && app.data && typeof key === 'string' && app.worldKey() === key) {
      G.Wizard.close(); G.Home.hide(); return;
    }
    if (G.Studio.isOpen) {
      if (type === 'atelier:library') return;
      await G.Studio.exit();
      if (G.Studio.isOpen) return;
    }
    if (type === 'atelier:create') createWorld(source);
    if (type === 'atelier:library') { G.Wizard.close(); G.Home.show(); }
    if (type === 'atelier:open' && typeof key === 'string') {
      G.Wizard.close();
      if (!app.openWorldKey(key)) G.Home.show();
    }
  });
  if (window.parent !== window) window.parent.postMessage({type:'atelier:ready'}, location.origin);
  if (fromHash) {`],
  ]);

  patch('app/creation-studio.js', [
    ['exit: () => { if (on && !S.busy) exitEdit(); },', 'exit: () => { if (on && !S.busy) return exitEdit(); },'],
    ['    setupCanvas();\n    window.addEventListener', "    ui.panel.appendChild(ui.bar);\n    setupCanvas();\n    window.addEventListener"],
    ["const MAP_OF = { outline: ['geo', 'terrain'], terrain: ['geo', 'terrain'], water: ['geo', 'terrain'],", "const MAP_OF = { outline: ['geo', 'compo'], terrain: ['geo', 'compo'], water: ['geo', 'compo'],"],
    ["m[0] === 'geo' ? app.topics.geo === 'terrain'", "m[0] === 'geo' ? app.topics.geo === m[1]"],
    ["if (tab === 'geo' && topic !== 'terrain') { S.ro", "if (tab === 'geo' && !['terrain', 'compo'].includes(topic)) { S.ro"],
    ["if (!fol) { ctx.fillStyle = '#0f3439';", "if (!fol) { ctx.fillStyle = '#d7e4dc';"],
    ["open(d, geography ? { step: 'people' } : {});", "open(d, geography ? { step: 'terrain' } : {});"],
    ['async function buildHistory() {', `async function publishNaturalMap() {
    if (!ui.modal.hidden || S.busy) return;
    const editor = S, d = doc();
    busy('正在保存地形草稿…');
    try {
      await flushSave();
      if (editor.saveErr) throw new Error(editor.saveErr);
      const hm = C.heightmap(d, editor.full);
      if (!hm.elev.some(z => z > 0) || !hm.elev.some(z => z <= 0)) throw new Error('地图需要有陆地和海洋。');
      const png = G.PngDecoder.encodeHeightmap(hm.width, hm.height, hm.gray);
      const asset = await G.WorldAssets.put(new File([png], d.name + '·地形.png', {type:'image/png'}));
      const packed = await gzip(C.pack(d, hm.elev, hm.outlineLakes));
      const pack = await G.WorldAssets.put(new File([packed], d.name + '.creation', {type:'application/octet-stream'}));
      const st = baseState(d);
      const oldKey = editor.follow ? (editor.worldKey || curWorldKey()) : null;
      delete st.humanEdit;
      st.terrainInput = C.heightmapManifest(hm, asset);
      st.creation = {version:1, draft:d.id, name:d.name, rev:(editor.follow && app.state?.creation?.rev || 0) + 1, at:Date.now(),
        pack:{hash:pack.hash, name:pack.name, mime:pack.mime, byteLength:pack.byteLength}};
      busy(null);
      close();
      app.startCreationBuild(st, {name:d.name, replacesKey:oldKey,
        onReturn:() => open(d, {step:editor.step, savedAt:editor.savedAt}),
        onDone:async rec => { await saveDraft(d, ''); moveDraft(oldKey, rec.key, d.id); }});
    } catch (error) {
      busy(null);
      toast('自然地图准备失败：' + error.message);
    }
  }
  async function buildHistory() {`],
    ["if (act === 'buildHistory') { buildHistory(); return; }", "if (act === 'buildHistory') { publishNaturalMap(); return; }"],
    ["const applyLabel = !S.follow ? '生成世界' : terrainChanged ? '应用地形修改' : '应用人文修改';", "const applyLabel = S.follow ? '应用地形修改' : '生成自然地图';"],
    ["const applyTitle = !S.follow ? '根据草稿生成世界与历史' : terrainChanged ? '更新当前地形、气候与水系，保留既有历史' : '将人文修改应用到当前地图，保留地形与历史';", "const applyTitle = '根据当前草稿生成地形、气候和水系';"],
    ['if(!S.follow){await buildHistory();return;}', 'if (!S.follow || app.data?.cfg?.atelierNatural) { await publishNaturalMap(); return; }'],
  ]);

  return publicDir;
}
