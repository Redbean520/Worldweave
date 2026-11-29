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
  writeFileSync(resolve(target, 'engine/atelier-command.js'), ui('workspace-command.js'));
  cpSync(fileURLToPath(new URL('../../src/map/workspace/map-query.js', import.meta.url)),
    resolve(target, 'engine/atelier-map-query.js'));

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
    ['<script src="app/main.js?build=151-20261121"></script>', '<script src="atelier-command.js"></script>\n  <script src="atelier-map-query.js"></script>\n  <script src="app/main.js?build=151-20261121"></script>'],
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
    ['let blankState, geographyOnly = false;', "let blankState, geographyOnly = false, sourceInWorkbench = false, quickReview = false, intro = '';"],
    ['function open(state, done, closable, resume) {', 'function open(state, done, closable, resume, source) {'],
    ["    $('wizard').hidden = false;\n    draw();", `    $('wizard').hidden = false;
    sourceInWorkbench = !!source;
    quickReview = false;
    intro = '';
    if (source) chooseSource(source);
    else draw();`],
    ['  function optBtn(st, q, o, i) {', `  function chooseSource(source) {
    quickReview = false;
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

  function meta(source) { return {source, description:intro.trim()}; }
  function seedField(state) {
    return '<label>种子 <input class="seedin" type="number" data-f="seed" required min="-2147483648" max="2147483647" step="1" value="' + state.seed + '"></label>';
  }
  function introField() {
    return '<div class="atlas-intro"><label for="atelier-intro">世界简介</label><textarea id="atelier-intro" maxlength="400" aria-describedby="atelier-intro-help">' + esc(intro) + '</textarea><small id="atelier-intro-help">仅保存在本机目录与草稿关联中。</small></div>';
  }
  function recap(state, source) {
    const grid = G.Config.gridOf(state);
    const scale = state.custom?.radius?.on ? state.custom.radius.v.radiusKm : state.a.radius;
    return '<dl class="atlas-review"><dt>名称</dt><dd>' + esc(chosenName() || '按世界默认命名') +
      '</dd><dt>来源</dt><dd>' + source + '</dd><dt>规模</dt><dd>' + esc(String(scale)) + ' km · ' + grid.W + ' × ' + grid.H +
      ' 格</dd>' + (quickReview ? '<dt>种子</dt><dd>' + state.seed + '</dd>' : '') +
      (intro.trim() ? '<dt>简介</dt><dd>' + esc(intro.trim()) + '</dd>' : '') + '</dl>';
  }
  function startDraft(settings, name, geography, source) {
    G.Studio.blank(settings, name, geography);
    const doc = G.Studio._doc();
    if (doc) G.AtelierWorkspace.annotate('draft:' + doc.id, meta(source));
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
      if (quickReview) { quickReview = false; draw(); return; }
      const previous = page > 0 ? page - 1 : page === 0 && mapMode ? -1 : -2;
      if (previous === -2 && returnToSources()) return;
      page = previous; draw(); $('wizBody').scrollTop = 0;
    });`],
    ["$('wizClose').addEventListener('click', () => { close();", "$('wizClose').addEventListener('click', () => { if (returnToSources()) return; close();"],
    ['G.Wizard = { open, close, editCivilization };', 'G.Wizard = { open, close, editCivilization, returnToSources };'],
    ["    const sourceStep = page < 0;", `    const sourceStep = page < 0;
    $('wizard').dataset.source = page === BLANK_SIZE ? 'blank' : mapMode ? 'upload' : page === -2 ? 'choice' : 'procedural';
    const stage = quickReview || PAGES[page]?.final ? 'confirm' : 'parameters';
    for (const step of $('wizard').querySelectorAll('[data-creation-step]')) {
      if (step.dataset.creationStep === stage) step.setAttribute('aria-current','step');
      else step.removeAttribute('aria-current');
    }
    if (quickReview) {
      $('wizTitle').textContent = '生成确认';
      $('wizSub').textContent = '确认世界设置后进入地形编辑';
      $('wizSteps').innerHTML = '';
      $('wizBody').innerHTML = recap(page === BLANK_SIZE ? blankState : st, page === BLANK_SIZE ? '空白手绘' : '图片导入 · 直接编辑') + '<p data-map-message role="status"></p>';
      $('wizPrev').textContent = '返回修改';
      $('wizNext').textContent = page === BLANK_SIZE ? '开始绘制' : '进入编辑';
      return;
    }`],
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
    ['进入空世界', '查看生成确认'],
    ["      $('wizNext').textContent = geographyOnly ? '进入编辑' : '继续设置世界';\n      return;\n    }\n    const P", "      $('wizNext').textContent = geographyOnly ? '查看生成确认' : '继续设置世界';\n      return;\n    }\n    const P"],
    ["        geographyOnly = e.target.checked;\n        $('wizNext').textContent = geographyOnly ? '进入编辑' : '继续设置世界';", "        geographyOnly = e.target.checked;\n        $('wizNext').textContent = geographyOnly ? '查看生成确认' : '继续设置世界';"],
    ["      $('wizBody').innerHTML = nameBlock() +", "      $('wizBody').innerHTML = nameBlock() + seedField(blankState) + introField() +"],
    [': nameBlock() + `<div class="extra"><label><input type="checkbox"', ': nameBlock() + seedField(st) + introField() + `<div class="extra"><label><input type="checkbox"'],
    ["    let html = (page === 0 && !mapMode ? nameBlock() : '') + questions(st, P);", `    let html = (page === 0 ? nameBlock() + seedField(st) + introField() : '') + questions(st, P);
    if (page === 0) html += '<button type="button" class="btn ghost" data-act="atelier-review">查看生成确认</button>';
    if (P.final) html = recap(st, mapMode ? '图片导入' : '自然生成') + html;`],
    ["    $('wizBody').addEventListener('input', e => { if (e.target.matches('[data-wname]')) st.worldName = e.target.value; });", `    $('wizBody').addEventListener('input', e => {
      if (e.target.matches('[data-wname]')) st.worldName = e.target.value;
      if (e.target.id === 'atelier-intro') intro = e.target.value;
    });`],
    ["      const jump = e.target.closest('.summary [data-p]');", `      if (e.target.closest('[data-act=atelier-review]')) {
        const seed = $('wizBody').querySelector('.seedin');
        if (seed && !seed.reportValidity()) return;
        page = PAGES.length - 1; draw(); $('wizBody').scrollTop = 0; return;
      }
      const jump = e.target.closest('.summary [data-p]');`],
    ["      if (page === BLANK_SIZE) { const name = chosenName(); close(); G.Studio.blank(blankState, name); return; }", `      const seed = $('wizBody').querySelector('.seedin');
      if (seed && !seed.reportValidity()) return;
      if (page === BLANK_SIZE) {
        if (!quickReview) { quickReview = true; draw(); return; }
        const name = chosenName(); close(); startDraft(blankState, name, undefined, 'blank'); return;
      }`],
    ["        if (geographyOnly) {\n          const current", "        if (geographyOnly) {\n          if (!quickReview) { quickReview = true; draw(); return; }\n          const current"],
    ["            G.Studio.blank(settings, name, data);", "            startDraft(settings, name, data, 'upload');"],
    ["close(); onDone && onDone(current);", "close(); onDone && onDone(current, meta(mapMode ? 'upload' : 'procedural'));"],
    ['按生成设置推演海陆与地形', '按生成设置计算海陆与地形'],
    ['<em>⚙</em>推演参数', '生成参数'],
    ['<label>种子 <input class="seedin" style="width:130px" data-f="seed" value="${st.seed}"></label>', '${seedField(st)}'],
    ["P.final ? '开始推演' : page === PAGES.length - 2", "P.final ? '开始推演' : page === 0 ? '高级设置' : page === PAGES.length - 2"],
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
    ['  G.WorldStore = { init, list, save };', `  async function catalog(project) {
    await init();
    return new Promise((resolve, reject) => {
      if (!db) { reject(new Error('世界存储连接已关闭')); return; }
      const tx = db.transaction('state', 'readonly');
      const get = tx.objectStore('state').get('worlds');
      tx.oncomplete = () => resolve((Array.isArray(get.result) ? get.result : [])
        .filter(record => typeof record?.key === 'string' && typeof record.name === 'string')
        .map(project));
      tx.onerror = () => reject(tx.error || new Error('无法读取世界目录'));
      tx.onabort = () => reject(tx.error || new Error('读取世界目录中断'));
    });
  }
  G.WorldStore = { init, list, save, catalog, flush: () => writes.catch(() => {}) };`],
  ]);

  patch('core/render.js', [
    ["paper: '#ebe1c8',", "paper: '#eee3c8',"],
    ["sea: lut([[-7000, '#93adb3'], [-3500, '#a2bbbd'], [-1200, '#b2c8c6'], [-200, '#c3d5cf'], [0, '#d1dfd6']], -7000, 0),", "sea: lut([[-7000, '#87aeb8'], [-3500, '#9ebfc4'], [-1200, '#b4cdd0'], [-200, '#c9ddda'], [0, '#d9e7de']], -7000, 0),"],
    ["lake: '#aec7c4', coast: '#5a4a32', wave: '#5b7c80', shore: '#e6eadf', lift: '#f3eee2'", "lake: '#a9c9cf', coast: '#42594e', wave: '#547982', shore: '#e3eee5', lift: '#f3eee2'"],
  ]);

  patch('core/society.js', [
    ['{W,H,N,R,cellKm,NB,cosL,era,admin:AD}', '{W,H,N,R,cellKm,NB,cosL,era,admin:AD,gcKm}'],
  ]);

  patch('core/worker.js', [
    ['  const G = self;', `  const G = self;
  if (inWorker) importScripts('../atelier-map-query.js');
  const mapQuery = G.WorldweaveMapQuery;`],
    ['function generate(cfg, post, terrainRaster, creation, current, creationFull) {',
      'function generate(cfg, post, terrainRaster, creation, current, creationFull, mapSession) {'],
    ["publishWorld(nextWorld, post, 'ready');", "nextWorld.mapSession = mapSession;\n    publishWorld(nextWorld, post, 'ready');"],
    ['    const economy=human?.economy;', `    const economy=human?.economy;
    const {latitude:lat, longitude:lon} = mapQuery.positionAt(gx, gy, W, H);`],
    ['      lat: 90 - gy / H * 180, lon: gx / W * 360 - 180, elev:', '      lat, lon, elev:'],
    ['if (m.type === \'generate\') generate(m.cfg, post, m.terrainRaster, m.creation, m.current, m.creationFull);', `if (m.type === 'generate') generate(m.cfg, post, m.terrainRaster, m.creation, m.current, m.creationFull, m.mapSession);
      else if (m.type === 'worldweave-map-query') {
        const current = world;
        if (!current || current.mapSession !== m.session) {
          post({type:m.type, id:m.id, errorCode:'map-changed', error:'地图已切换。'});
          return;
        }
        mapQuery.query(current, m.identity, m.query, probe, G.Climate).then(data => {
          if (current !== world) post({type:m.type, id:m.id, errorCode:'map-changed', error:'地图已切换。'});
          else post({type:m.type, id:m.id, data});
        }).catch(error => post({type:m.type, id:m.id, errorCode:error.code || 'worker-error', error:error.message}));
      }`],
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
    ['  let worker = null, seq = 0;', `  let worker = null, seq = 0, workerUnavailable = false;
  const mapQuery = G.WorldweaveMapQuery;
  let mapEpoch = 0, mapSession, mapIdentity, mapVisible = false;
  function mapChanged() {
    mapEpoch++;
    if (G.parent !== G) G.parent.postMessage({type:'atelier:map-changed'}, location.origin);
  }
  function hideMap() {
    mapVisible = false;
    mapChanged();
  }
  async function queryMap({query}) {
    if (workerUnavailable) mapQuery.fail('worker-error', '地图 Worker 不可用，请重新打开世界。');
    if (pendingGeneration) mapQuery.fail('map-loading', '地图自然数据正在计算。');
    if (!mapVisible || !mapIdentity) mapQuery.fail('no-map', '当前没有打开的自然地图。');
    const epoch = mapEpoch;
    const response = await call('worldweave-map-query', {session:mapSession, identity:mapIdentity, query}, mapQuery.timeoutMs);
    if (epoch !== mapEpoch) mapQuery.fail('map-changed', '地图已切换。');
    if (response.error) mapQuery.fail(response.errorCode, response.error);
    return response.data;
  }`],
    ['    worker.onmessage = e => onMsg(e.data);', `    workerUnavailable = false;
    worker.onmessage = e => onMsg(e.data);`],
    ["    worker.onerror = e => {\n      const error = new Error('推演线程失败：' + e.message);", `    worker.onerror = worker.onmessageerror = e => {
      workerUnavailable = true;
      const error = Object.assign(new Error('推演线程失败：' + (e.message || '消息无法解码')), {code:'worker-error'});`],
    ['  function call(type, payload) {', '  function call(type, payload, timeoutMs) {'],
    ['    const promise = new Promise((resolve, reject) => { pending.set(id, { resolve, reject, type }); try { post({ type, id, ...payload }); } catch (error) { pending.delete(id); reject(error); } });', `    const promise = new Promise((resolve, reject) => {
      const timer = timeoutMs === undefined ? undefined : setTimeout(() => {
        pending.delete(id);
        reject(Object.assign(new Error('地图 Worker 查询超时。'), {code:'timeout'}));
      }, timeoutMs);
      const finish = callback => value => { clearTimeout(timer); callback(value); };
      pending.set(id, {resolve:finish(resolve), reject:finish(reject), type});
      try { post({ type, id, ...payload }); }
      catch (error) { pending.delete(id); clearTimeout(timer); reject(error); }
    });`],
    ['    pendingGeneration = { state:st, restore, preparedTerrain, opts };', `    if (workerUnavailable) { worker.terminate(); startWorker(); }
    mapChanged();
    const job = { state:st, restore, preparedTerrain, opts, mapSession:mapEpoch };
    pendingGeneration = job;`],
    ['    pendingGeneration.cfg = genCfg;', `    const spec = mapQuery.grid(genCfg.W / 2, genCfg.H / 2, genCfg.radius);
    const sourceKey = opts?.creationBuild?.replacesKey || opts?.reroll?.oldKey;
    const record = restore ? recordOf(G.Config.encode(st)) : sourceKey ? recordOf(sourceKey) : undefined;
    let prior = sourceKey && app.state && app.worldKey() === sourceKey ? mapIdentity : undefined;
    if (!prior && record) {
      prior = mapQuery.readIdentity(record.mapIdentity);
      if (!prior) {
        const cfg = G.Config.toCfg(stateOf(record));
        prior = await mapQuery.legacyIdentity(record.engineVersion, record.key, record.state,
          mapQuery.grid(cfg.W / 2, cfg.H / 2, cfg.radius));
      }
    }
    job.mapIdentity = restore && prior && mapQuery.sameGrid(prior.grid, spec) ? prior :
      restore && !prior ? await mapQuery.legacyIdentity(st.engine || VER, G.Config.encode(st), st, spec) :
      mapQuery.nextIdentity(prior, spec, opts?.reroll?.group === 't');
    if (pendingGeneration !== job) return;
    job.cfg = genCfg;`],
    ["post({ type: 'generate', cfg: genCfg, terrainRaster, creation, creationFull, current });",
      "post({ type: 'generate', cfg: genCfg, terrainRaster, creation, creationFull, current, mapSession:job.mapSession });"],
    ['    app.state = pendingGeneration.state; genCfg = pendingGeneration.cfg; pendingGeneration = null;', `    const job = pendingGeneration;
    app.state = job.state; genCfg = job.cfg; pendingGeneration = null;
    mapIdentity = job.mapIdentity;
    mapSession = job.mapSession;
    mapVisible = true;
    mapChanged();`],
    ["    if (act === 'home') G.Home.show();", "    if (act === 'home') { hideMap(); G.Home.show(); }"],
    ["  G.Home.init({", `  function createWorld(source) {
    G.Wizard.open(wizardState(), (st, workspaceMeta) => {
      freshRules(st);
      st.libs = G.Home.snapshot(); st.rlibs = G.RelLib.snapshot(); st.slibs = G.SpeciesLib.snapshot();
      generate(st, null, null, {workspaceMeta});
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
    ['summary: `${s.countries} 国 · ${s.provinces} 省 · ${s.settlements} 聚落 · ${fmtPop(s.population)}人 · ${app.data.W}×${app.data.H}`,', 'summary: `自然地图 · ${app.data.W}×${app.data.H}`, naturalAdapterVersion: 1, mapIdentity,'],
    ["} else { G.Home.show(); if(location.hash) toast('世界链接不完整，请导入完整世界文件',7000); }", `} else {
      G.Home.show();
      if (new URLSearchParams(location.search).get('create') === '1') $('homeCreate').click();
      if (location.hash) toast('世界链接不完整，请导入完整世界文件',7000);
    }`],
    ['const {reroll, creationBuild, editAfterLoad} = pendingGeneration.opts || {};', 'const {reroll, creationBuild, editAfterLoad, workspaceMeta} = pendingGeneration.opts || {};'],
    ['    const savedRec = await saveWorld(true, creationBuild?.replacesKey);', `    removedCurrentKey = undefined;
    const savedRec = await saveWorld(true, creationBuild?.replacesKey);
    if (savedRec && app._lastSaveSucceeded) {
      if (!savedRec.thumb) ensurePlanet();
      const previousMeta = G.AtelierWorkspace.read(creationBuild?.replacesKey || reroll?.oldKey);
      G.AtelierWorkspace.annotate(newKey, {...previousMeta, ...workspaceMeta, visited:Date.now()});
    }`],
    ['if (rec && rec.thumbV !== PLANET_THUMB_V)', 'if (rec && (!rec.thumb || rec.thumbV !== PLANET_THUMB_V))'],
    ['  async function saveWorld(silent = true, replacesKey) {\n    if (!app.data || !app.state) return;', `  let removedCurrentKey;
  async function saveWorld(silent = true, replacesKey) {
    if (!app.data || !app.state || removedCurrentKey === G.Config.encode(app.state)) return;`],
    ['    record.name = name;\n    record.names', '    record.name = name;\n    record.updated = Date.now();\n    record.names'],
    ['  async function renameSavedWorld(w, name) {', `  async function deleteSavedWorld(record) {
    const list = loadSaved().filter(item => item.key !== record.key || item.engineVersion !== record.engineVersion);
    const prior = removedCurrentKey;
    if (app.state && app.worldKey() === record.key) removedCurrentKey = record.key;
    if (!await storeSaved(list)) { removedCurrentKey = prior; return false; }
    if (!list.some(item => item.key === record.key)) {
      await files.del(record.key);
      G.AtelierWorkspace.remove(record.key);
    }
    return true;
  }
  async function renameSavedWorld(w, name) {`],
    ['{ storeSaved(list.filter((_, k) => k !== i)); files.del(w.key); renderSaved(); }', '{ if (await deleteSavedWorld(w)) renderSaved(); }'],
    ['deleteWorld: w => { files.del(w.key); storeSaved(loadSaved().filter(x => x.key !== w.key)); },', 'deleteWorld: deleteSavedWorld,'],
    ['  async function importWorld(fileObj, handle) {', '  async function importWorld(fileObj, handle, strict = false) {'],
    ['    const file = Object.assign({ engineVersion: rec.engineVersion,',
      '    const file = Object.assign({ mapIdentity: rec.mapIdentity, engineVersion: rec.engineVersion,'],
    ['      const st = G.Config.validateState(f.state), key = G.Config.encode(st), name = f.name || \'导入的世界\';', `      const st = G.Config.validateState(f.state), key = G.Config.encode(st), name = f.name || '导入的世界';
      const mapIdentity = mapQuery.readIdentity(f.mapIdentity);
      if (mapIdentity) {
        const cfg = G.Config.toCfg(st);
        if (!mapQuery.sameGrid(mapIdentity.grid, mapQuery.grid(cfg.W / 2, cfg.H / 2, cfg.radius))) {
          mapQuery.fail('invalid-identity', '世界包的地图身份与地图规格不匹配。');
        }
      }`],
    ['storeSaved([{ key, engineVersion: f.engineVersion,', 'storeSaved([{ key, mapIdentity, engineVersion: f.engineVersion,'],
    ["      if (handle) await files.set(key, handle);\n      $('savedPanel').hidden = true; G.Wizard.close();\n      await generate(st, { name, ms: f.ms }, terrainRaster);\n    } catch (e) { toast('导入失败：' + e.message,8000); }",
      `      if (handle) await files.set(key, handle);
      $('savedPanel').hidden = true; G.Wizard.close();
      await generate(st, { name, ms: f.ms }, terrainRaster, { workspaceMeta:{source:'package'} });
      return true;
    } catch (e) { if (strict) throw e; toast('导入失败：' + e.message,8000); }`],
    ['  if (fromHash) {', `  const host = G.AtelierWorkspace;
  async function canLeave() {
    if (pendingGeneration) throw new Error('地图正在生成，请等完成后再离开。');
    if (G.Studio.isOpen) await G.Studio.exit();
    if (G.Studio.isOpen) throw new Error('草稿尚未安全保存，请在地图工作区重试。');
    await G.WorldStore.flush();
  }
  app.returnToLauncher = async () => {
    try { await canLeave(); hideMap(); window.parent.postMessage({type:'atelier:back'}, location.origin); }
    catch (error) { toast(error.message); }
  };
  const findRecord = key => {
    const world = recordOf(key) || loadSaved().find(record => record.key === key);
    if (!world) throw new Error('该世界已不在本机目录。');
    return world;
  };
  host.install({
    'atelier:map-query': queryMap,
    'atelier:catalog': async () => {
      const entries = await G.WorldStore.catalog(record => {
        let available;
        try { stateOf(record); available = true; } catch { available = false; }
        return host.project(record, available);
      });
      const unique = new Map();
      for (const entry of entries) if (!unique.has(entry.key) || entry.available) unique.set(entry.key,entry);
      return [...unique.values()];
    },
    'atelier:can-leave': canLeave,
    'atelier:create': async ({source}) => {
      if (!['procedural','upload','blank'].includes(source)) throw new Error('未知地图来源。');
      await canLeave(); hideMap(); createWorld(source);
    },
    'atelier:library': async () => { await canLeave(); hideMap(); G.Wizard.close(); G.Home.show(); },
    'atelier:open': async ({key}) => {
      await canLeave();
      requireCurrent(findRecord(key));
      G.Wizard.close();
      if (app.data && app.worldKey() === key && removedCurrentKey !== key && !workerUnavailable) {
        mapVisible = true;
        mapChanged();
        host.annotate(key,{visited:Date.now()});
        G.Home.hide(); return;
      }
      if (workerUnavailable) { worker.terminate(); startWorker(); hideMap(); }
      if (!app.openWorldKey(key)) throw new Error('世界未能打开，请检查存档和素材。');
    },
    'atelier:rename': async ({key,name}) => {
      const value = typeof name === 'string' ? name.trim().slice(0,80) : '';
      if (!value || !await renameSavedWorld(findRecord(key),value)) throw new Error('世界未能重命名。');
    },
    'atelier:delete': async ({key}) => {
      if (!await deleteSavedWorld(findRecord(key))) throw new Error('世界目录未能保存。');
      if (app.state && app.worldKey() === key) hideMap();
    },
    'atelier:export': async ({key}) => (await worldFile(findRecord(key))).blob,
    'atelier:import': async ({file}) => {
      await canLeave();
      if (!(file instanceof File) || !await importWorld(file, null, true)) throw new Error('世界包未能导入。');
    }
  });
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
         onDone:async rec => {
           const draftMeta = G.AtelierWorkspace.read('draft:' + d.id);
           G.AtelierWorkspace.annotate(rec.key, draftMeta, oldKey);
           await saveDraft(d, ''); moveDraft(oldKey, rec.key, d.id);
           if (window.parent !== window) window.parent.postMessage({type:'atelier:catalog-changed'}, location.origin);
         }});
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
