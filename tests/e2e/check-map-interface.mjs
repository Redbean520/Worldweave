import {chromium, expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createScreen, openListedWorld, worldsScreen} from '../support/launcher.mjs';

// WF-002：用真实界面生成种子 424242、保存世界包并在隔离 context 重新导入，验收只读地图接口
// （atelier:map-query）的元数据、经纬定位、地块字段、邻接、距离、空间范围、修订状态、批量顺序，
// 并用同源 iframe 的 Worker probe 与 app.call 对照真实数据。性能只记录并做宽松的合理性检查。
const base = process.env.WORLDWEAVE_TEST_URL || 'http://127.0.0.1:1420';
const name = '地图接口验收';
const switchName = '地图接口切换验收';
const seed = 424242;
const switchSeed = 424243;
const output = resolve('test-results/map-interface');
const fixture = resolve(output, 'worldweave-map-interface.planet.zip');
const GRID = {kind:'equirectangular-half-v1', width:1088, height:544};
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const REVISION = /^[0-9a-f]{64}$/;
const OTHER_WORLD = '00000000-0000-4000-8000-000000000001';
const OTHER_MAP = '00000000-0000-4000-8000-000000000002';
const CELL_FIELDS = [
  'cell', 'position', 'elevationM', 'surface', 'lakeDepthM', 'temperatureC', 'precipitationMmPerYear', 'koppen', 'biome',
  'vegetationCover', 'flowM3s', 'basin', 'river', 'agriculturePotential', 'habitability',
];
// 失败包为 {type:'atelier:result', id, error, errorCode}；errorCode 是接口契约的一部分。
const errors = [];
let sequence = 0;

await mkdir(output, {recursive:true});
const browser = await chromium.launch({channel:'msedge', headless:true, args:['--enable-unsafe-swiftshader']});

async function newPage() {
  const context = await browser.newContext({viewport:{width:1360, height:850}});
  // 与 check-map-package.mjs 相同：走浏览器下载回退，原生文件选择器另有验收路径。
  await context.addInitScript(() => {
    Object.defineProperty(window, 'showSaveFilePicker', {value:undefined, configurable:true});
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.status() >= 400) errors.push(response.status() + ' ' + response.url()); });
  await page.goto(base);
  const workspace = page.frameLocator('iframe[title="星球推演地图工作区"]');
  return {context, page, workspace, ui:selector => workspace.locator(selector)};
}

const describe = payload => payload.op + ' ' + JSON.stringify(payload);

async function query(page, payload) {
  const id = 900000 + ++sequence; // 与 React 宿主自己的请求编号区间分离
  try {
    return await page.evaluate(async ({id, payload}) => {
      const frame = document.querySelector('iframe[title="星球推演地图工作区"]');
      const workspace = frame?.contentWindow;
      if (!workspace) throw new Error('地图工作区尚未加载。');
      return await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          window.removeEventListener('message', receive);
          reject(new Error('地图查询响应超时。'));
        }, 30_000);
        function receive(event) {
          if (event.source !== workspace || event.origin !== location.origin) return;
          const packet = event.data;
          if (packet?.type !== 'atelier:result' || packet.id !== id) return;
          window.removeEventListener('message', receive);
          clearTimeout(timer);
          resolve({value:packet.value, error:packet.error, errorCode:packet.errorCode});
        }
        window.addEventListener('message', receive);
        workspace.postMessage({type:'atelier:map-query', id, query:payload}, location.origin);
      });
    }, {id, payload});
  } catch (error) {
    return {error:error.message, errorCode:'harness'};
  }
}

async function value(page, payload) {
  const response = await query(page, payload);
  expect(response.error, '地图接口 ' + describe(payload) + ' 失败：' + response.error).toBeUndefined();
  return response.value;
}

async function failure(page, payload, code) {
  const response = await query(page, payload);
  expect(response.error, '预期地图接口拒绝 ' + code + '：' + describe(payload)).toBeTruthy();
  expect(typeof response.error, describe(payload)).toBe('string');
  expect(response.errorCode, '失败包应带状态码：' + describe(payload)).toBe(code);
  return response;
}

async function waitForMetadata(page) {
  let last;
  for (let attempt = 0; attempt < 160; attempt++) {
    const response = await query(page, {op:'metadata'});
    if (!response.error) return response.value;
    last = response.error;
    await page.waitForTimeout(500);
  }
  throw new Error('等待地图 metadata 可用超时：' + last);
}

async function generate(page, ui, worldName, worldSeed) {
  await createScreen(page);
  await page.getByRole('button', {name:'自然生成', exact:true}).click();
  await expect(ui('#wizTitle')).toHaveText('星球与恒星');
  await ui('#wizWorldName').fill(worldName);
  for (const title of ['运转与卫星', '地质与大陆', '气候、水体与新大陆', '世界总结']) {
    await ui('#wizNext').click();
    await expect(ui('#wizTitle')).toHaveText(title);
  }
  await ui('.seedin').fill(String(worldSeed));
  await ui('#wizNext').click();
  await expect(ui('#worldName')).toHaveText(worldName, {timeout:180_000});
  await expect(ui('#worldStats')).toContainText('自然地图');
  await expect(ui('[data-topic=compo]')).toHaveClass(/\bon\b/);
}

async function savePackage(page, ui, worldName) {
  const ready = page.waitForEvent('download', {timeout:60_000});
  await ui('[data-atlas-action=save]').click();
  const download = await ready;
  expect(download.suggestedFilename()).toBe(worldName + '.planet.zip');
  await download.saveAs(fixture);
}

async function importPackage(page, ui, file, worldName) {
  await worldsScreen(page);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', {name:'导入世界包'}).click();
  await (await chooser).setFiles(file);
  await expect(ui('#worldName')).toHaveText(worldName, {timeout:180_000});
}

async function reopen(page, ui, worldName) {
  await page.reload();
  await worldsScreen(page);
  await openListedWorld(page, worldName);
  await expect(ui('#worldName')).toHaveText(worldName, {timeout:180_000});
}

function worldSummary(ui) {
  return ui('#map').evaluate(() => ({
    key:app.worldKey(), seed:app.state.seed, dimensions:[app.data.W, app.data.H],
    radius:app.data.cfg.radius, countries:app.data.countries.length,
    rivers:app.data.rivers.offs.length - 1,
  }));
}

// 直接调用同源 iframe 的 Worker probe：格心 = 全网格 [2*column+1, 2*row+1]，
// 并额外探测四个子格，用半网格的真实规则（lc>=2 且非湖、qmax>=qth）独立推算 river。
function probeCells(ui, refs) {
  return ui('#map').evaluate(async (canvas, refs) => {
    const read = p => p ? {
      longitude:p.lon, latitude:p.lat, elevationM:p.elev, land:p.land, lake:p.lake, lakeDepthM:p.lakeDepth,
      temperatureC:p.tann, precipitationMmPerYear:p.pann, vegetationCover:p.veg,
      flowM3s:p.flow, basin:p.basin, agriculturePotential:p.agri, habitability:p.hab,
      koppen:app.zoneText('koppen', {c:p.koppen})[1] ?? null,
      biome:app.zoneText('biome', {c:p.biome})[0] ?? null,
    } : null;
    const calls = refs.map(ref => {
      const [column, row] = ref.cellId.split(':').map(Number);
      return [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) =>
        app.call('probe', {gx:column * 2 + dx, gy:row * 2 + dy, season:0}));
    });
    const qth = app.data.qth;
    const results = [];
    for (const pending of calls) {
      const sub = (await Promise.all(pending)).map(message => message?.data ?? null).map(read);
      if (sub.some(field => !field)) { results.push(null); continue; }
      const center = sub[3];
      const lake = sub.some(field => field.lake);
      // 湖面 probe 返回湖水位而非河床，且接近海平面时取整会改变陆海判定：这两种情况不推算 river。
      const eligible = !lake && sub.every(field => Math.abs(field.elevationM) > 1);
      const flows = sub.filter(field => field.land).map(field => field.flowM3s);
      const qmax = flows.length ? Math.max(...flows) : 0;
      results.push({
        center,
        river:{eligible:eligible && Math.abs(qmax - qth) > qth * 0.02, expected:sub.filter(field => field.elevationM > 0).length >= 2 && qmax >= qth, qmax, qth},
      });
    }
    return results;
  }, refs);
}

// 与 map-query 的 numberIn 一致：越界或非有限值以 null 表示不可用。
const bounded = (value, min, max = Infinity) => Number.isFinite(value) && value >= min && value <= max ? value : null;

function greatCircle(a, b, radiusKm) {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad, dLon = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * radiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

function median(values) {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function expectCellShape(read, label) {
  expect(Object.keys(read), label + ' 字段').toEqual(expect.arrayContaining(CELL_FIELDS));
  expect(Number.isInteger(read.elevationM), label + ' elevationM').toBe(true);
  expect(['land', 'ocean', 'lake'], label + ' surface').toContain(read.surface);
  expect(Number.isFinite(read.temperatureC), label + ' temperatureC').toBe(true);
  // 引擎个别寒区格会出现负的年降水，接口以 null 表示不可用。
  expect(read.precipitationMmPerYear === null ||
    (Number.isFinite(read.precipitationMmPerYear) && read.precipitationMmPerYear >= 0), label + ' precipitationMmPerYear').toBe(true);
  expect(read.lakeDepthM === null || (Number.isInteger(read.lakeDepthM) && read.lakeDepthM >= 0), label + ' lakeDepthM').toBe(true);
  expect(typeof read.koppen === 'string' || read.koppen === null, label + ' koppen').toBe(true);
  expect(typeof read.biome === 'string' || read.biome === null, label + ' biome').toBe(true);
  expect(typeof read.river, label + ' river').toBe('boolean');
  for (const field of ['vegetationCover', 'agriculturePotential', 'habitability']) {
    expect(read[field] === null || (read[field] >= 0 && read[field] <= 1), label + ' ' + field).toBe(true);
  }
  expect(read.flowM3s === null || read.flowM3s >= 0, label + ' flowM3s').toBe(true);
  expect(read.basin === null || (Number.isInteger(read.basin) && read.basin > 0), label + ' basin').toBe(true);
  expect(read.position.longitude, label + ' 经度').toBeGreaterThanOrEqual(-180);
  expect(read.position.longitude, label + ' 经度').toBeLessThanOrEqual(180);
  expect(read.position.latitude, label + ' 纬度').toBeGreaterThanOrEqual(-90);
  expect(read.position.latitude, label + ' 纬度').toBeLessThanOrEqual(90);
  if (read.surface === 'ocean') {
    expect(read.elevationM, label + ' 海面高程').toBeLessThanOrEqual(0);
    expect(read.flowM3s, label + ' 海洋流量').toBeNull();
    expect(read.vegetationCover, label + ' 海洋植被').toBeNull();
    expect(read.lakeDepthM, label + ' 海洋湖深').toBeNull();
  } else if (read.surface === 'land') {
    expect(read.elevationM, label + ' 陆地高程').toBeGreaterThan(0);
    expect(read.flowM3s, label + ' 陆地流量').not.toBeNull();
    expect(read.vegetationCover, label + ' 陆地植被').not.toBeNull();
    expect(read.lakeDepthM, label + ' 陆地湖深').toBeNull();
  } else {
    expect(read.elevationM, label + ' 湖面高程').toBeGreaterThanOrEqual(0);
    expect(read.flowM3s, label + ' 湖泊流量').toBeNull();
    expect(read.vegetationCover, label + ' 湖泊植被').toBeNull();
    expect(read.lakeDepthM, label + ' 湖泊深度').not.toBeNull();
  }
}

function compareCell(read, source, label) {
  expect(source, label + ' 的 Worker probe 无数据').toBeTruthy();
  const center = source.center;
  expect(read.position.longitude, label + ' 格心经度').toBeCloseTo(center.longitude, 9);
  expect(read.position.latitude, label + ' 格心纬度').toBeCloseTo(center.latitude, 9);
  expect(read.elevationM, label + ' 高程').toBe(bounded(center.elevationM, -Infinity));
  expect(read.surface, label + ' 陆海湖').toBe(center.land ? 'land' : center.lake ? 'lake' : 'ocean');
  expect(read.temperatureC, label + ' 年均气温').toBe(bounded(center.temperatureC, -Infinity));
  expect(read.precipitationMmPerYear, label + ' 年降水').toBe(bounded(center.precipitationMmPerYear, 0));
  expect(read.lakeDepthM, label + ' 湖深').toBe(center.lake ? bounded(center.lakeDepthM, 0) : null);
  expect(read.koppen, label + ' 柯本').toBe(center.koppen);
  expect(read.biome, label + ' 群系').toBe(center.biome);
  expect(read.vegetationCover, label + ' 植被').toBe(bounded(center.vegetationCover, 0, 1));
  expect(read.flowM3s, label + ' 流量').toBe(center.land ? bounded(center.flowM3s, 0) : null);
  expect(read.basin, label + ' 流域').toBe(center.basin > 0 ? center.basin : null);
  expect(read.agriculturePotential, label + ' 农业潜力').toBe(bounded(center.agriculturePotential, 0, 1));
  expect(read.habitability, label + ' 宜居度').toBe(bounded(center.habitability, 0, 1));
  if (source.river?.eligible) {
    expect(read.river, label + ' river 应与半网格流量推算一致（qmax=' + source.river.qmax + ', qth=' + source.river.qth + '）')
      .toBe(source.river.expected);
  }
}

try {
  // ---------- 真实界面生成 424242 → 保存世界包 ----------
  const first = await newPage();
  await generate(first.page, first.ui, name, seed);
  const before = await worldSummary(first.ui);
  expect(before).toMatchObject({seed, dimensions:[2176, 1088], countries:0, rivers:1872});
  await savePackage(first.page, first.ui, name);
  console.log('Saved package for seed', seed);

  // ---------- metadata / capabilities ----------
  const meta = await waitForMetadata(first.page);
  expect(Object.keys(meta)).toEqual(expect.arrayContaining(['worldId', 'mapId', 'revision', 'grid', 'seed']));
  expect(meta.worldId, 'worldId').toMatch(UUID);
  expect(meta.mapId, 'mapId').toMatch(UUID);
  expect(meta.revision, 'revision').toMatch(REVISION);
  expect(Object.keys(meta.grid).sort()).toEqual(['height', 'kind', 'radiusKm', 'width']);
  expect(meta.grid).toMatchObject(GRID);
  expect(meta.grid.radiusKm).toBe(before.radius);
  expect(meta.seed).toBe(seed);

  const caps = await value(first.page, {op:'capabilities'});
  for (const field of CELL_FIELDS.filter(field => field !== 'cell' && field !== 'position')) {
    expect(caps.fields, 'capabilities.fields 缺少 ' + field).toContain(field);
  }
  expect(Number.isSafeInteger(caps.maxBatchSize), 'maxBatchSize').toBe(true);
  expect(caps.maxBatchSize, '最大批量尺寸').toBe(1024);

  const ref = (column, row) => ({worldId:meta.worldId, mapId:meta.mapId, revision:meta.revision, cellId:column + ':' + row});
  const center = ref(544, 272);

  // ---------- locate：格心、反经线、极区与越界 ----------
  const locate = position => value(first.page, {op:'locate', position});
  expect(await locate({longitude:0, latitude:0})).toEqual(center);
  for (const longitude of [180, -180, 540, -540]) {
    expect(await locate({longitude, latitude:0}), '经度 ' + longitude + ' 应与 -180 同格').toEqual(ref(0, 272));
  }
  expect((await locate({longitude:-179.999, latitude:0})).cellId).toBe('0:272');
  expect((await locate({longitude:179.9, latitude:0})).cellId).toBe('1087:272');
  // 有限经度环绕至 [-180,180)：359° 与 -1°、181° 与 -179°、-359° 与 1° 同格。
  for (const [longitude, canonical] of [[359, -1], [181, -179], [-359, 1], [-181, 179]]) {
    expect(await locate({longitude, latitude:0}), '经度环绕 ' + longitude).toEqual(await locate({longitude:canonical, latitude:0}));
  }
  expect((await locate({longitude:-90, latitude:90})).cellId, '北极边界').toBe('272:0');
  expect((await locate({longitude:-90, latitude:-90})).cellId, '南极边界').toBe('272:543');
  for (const position of [
    {longitude:0, latitude:90.001}, {longitude:0, latitude:-90.001}, {longitude:0, latitude:91},
    {longitude:null, latitude:0}, {longitude:0, latitude:'30'},
  ]) {
    await failure(first.page, {op:'locate', position}, 'invalid-position');
  }
  await failure(first.page, {op:'locate'}, 'invalid-position');

  // ---------- cells：128 点代表性批量 + 字段与真实 probe 对照 ----------
  const cells = [];
  for (let row = 0; row < 8; row++) for (let column = 0; column < 16; column++) {
    cells.push(ref(34 + column * 68, 34 + row * 68));
  }
  expect(cells).toHaveLength(128);
  const batch = await value(first.page, {op:'cells', cells});
  expect(batch.map(read => read.cell.cellId)).toEqual(cells.map(cell => cell.cellId));
  const sources = await probeCells(first.ui, cells);
  let riverPredictions = 0, riverHits = 0;
  batch.forEach((read, index) => {
    const label = 'cells[' + index + '] ' + cells[index].cellId;
    expect(read.cell, label + ' 引用').toEqual(cells[index]);
    expectCellShape(read, label);
    compareCell(read, sources[index], label);
    if (sources[index].river.eligible) {
      riverPredictions++;
      if (sources[index].river.expected) riverHits++;
    }
  });
  expect(riverPredictions, 'river 可推算样本数').toBeGreaterThan(10);
  expect(riverHits, 'river 为真的样本数').toBeGreaterThan(0);
  expect(new Set(batch.map(read => read.surface)).size, '陆地与海洋都应出现在样本中').toBeGreaterThan(1);
  console.log('Verified 128 representative cells against Worker probe');

  // ---------- position：格心往返 ----------
  const position = cell => value(first.page, {op:'position', cell});
  const middlePosition = await position(center);
  expect(Object.keys(middlePosition).sort()).toEqual(['latitude', 'longitude']);
  const sample = cells.filter((_, index) => index % 5 === 0);
  for (const cell of sample) {
    expect(await locate(await position(cell)), '定位往返 ' + cell.cellId).toEqual(cell);
  }

  // ---------- cell：边缘与极区地块 ----------
  const edges = [ref(0, 0), ref(1087, 0), ref(0, 543), ref(1087, 543), ref(0, 272), ref(1087, 272), center, ref(544, 543)];
  const edgeSources = await probeCells(first.ui, edges);
  const edgeReads = [];
  for (const [index, cell] of edges.entries()) {
    const label = '地块 ' + cell.cellId;
    const read = await value(first.page, {op:'cell', cell});
    expect(read.cell, label + ' 引用').toEqual(cell);
    expectCellShape(read, label);
    compareCell(read, edgeSources[index], label);
    expect(await position(cell), label + ' position 与 cell.position 一致').toEqual(read.position);
    edgeReads.push(read);
  }
  expect(await value(first.page, {op:'cell', cell:center})).toEqual(edgeReads[6]);

  // ---------- neighbors：八邻接、反经线环绕、极区行边界与互反 ----------
  const snapshot = {worldId:meta.worldId, mapId:meta.mapId, revision:meta.revision};
  const around = await value(first.page, {op:'neighbors', cell:center});
  const aroundIds = around.map(read => read.cellId);
  expect(around).toHaveLength(8);
  expect(new Set(aroundIds).size).toBe(8);
  expect(aroundIds).not.toContain('544:272');
  expect([...aroundIds].sort()).toEqual([
    '543:271', '543:272', '543:273', '544:271', '544:273', '545:271', '545:272', '545:273',
  ]);
  for (const read of around) {
    expect(read).toMatchObject(snapshot);
    expect((await value(first.page, {op:'neighbors', cell:read})).map(entry => entry.cellId), '邻接互反 ' + read.cellId)
      .toContain('544:272');
  }
  const seamIds = (await value(first.page, {op:'neighbors', cell:ref(0, 272)})).map(read => read.cellId);
  expect(seamIds, '反经线西侧环绕').toContain('1087:272');
  expect(seamIds, '反经线东侧').toContain('1:272');
  expect(seamIds, '反经线斜向环绕').toContain('1087:271');
  expect(seamIds).toHaveLength(8);
  const northIds = (await value(first.page, {op:'neighbors', cell:ref(544, 0)})).map(read => read.cellId);
  const southIds = (await value(first.page, {op:'neighbors', cell:ref(544, 543)})).map(read => read.cellId);
  expect(northIds, '北极行没有更北的邻接').toHaveLength(5);
  expect(northIds.every(id => Number(id.split(':')[1]) <= 1)).toBe(true);
  expect(southIds, '南极行没有更南的邻接').toHaveLength(5);
  expect(southIds.every(id => Number(id.split(':')[1]) >= 542)).toBe(true);

  // ---------- distance：单位、对称与大圆对照 ----------
  const distance = (from, to) => value(first.page, {op:'distance', from, to});
  expect(await distance(center, center)).toBe(0);
  const east = ref(545, 272);
  const adjacent = await distance(center, east);
  expect(await distance(east, center)).toBe(adjacent);
  const centerPosition = await position(center), eastPosition = await position(east);
  expect(Math.abs(adjacent - greatCircle(centerPosition, eastPosition, meta.grid.radiusKm)) / adjacent)
    .toBeLessThan(1e-5);
  expect(adjacent).toBeGreaterThan(0);
  expect(adjacent).toBeLessThan(2 * Math.PI * meta.grid.radiusKm / GRID.width * 1.01);
  for (const [from, to] of [[ref(0, 272), ref(1087, 272)], [ref(0, 0), ref(1087, 543)], [center, ref(544, 0)]]) {
    const km = await distance(from, to);
    const expected = greatCircle(await position(from), await position(to), meta.grid.radiusKm);
    expect(km, '大圆距离 ' + from.cellId + ' → ' + to.cellId).toBeGreaterThan(0);
    expect(Math.abs(km - expected) / expected, '大圆距离 ' + from.cellId + ' → ' + to.cellId).toBeLessThan(1e-5);
  }

  // ---------- spatial：格心、经纬边界、球面面积 ----------
  const spatial = await value(first.page, {op:'spatial', cell:center});
  expect(spatial.center).toEqual(middlePosition);
  expect(Object.keys(spatial).sort()).toEqual(['areaKm2', 'bounds', 'center']);
  expect(Object.keys(spatial.bounds).sort()).toEqual(['east', 'north', 'south', 'west']);
  const width = meta.grid.width, height = meta.grid.height, radiusKm = meta.grid.radiusKm;
  const radians = Math.PI / 180;
  expect(spatial.bounds.west).toBeCloseTo(544 / width * 360 - 180, 12);
  expect(spatial.bounds.east).toBeCloseTo(545 / width * 360 - 180, 12);
  expect(spatial.bounds.north).toBeCloseTo(90 - 272 / height * 180, 12);
  expect(spatial.bounds.south).toBeCloseTo(90 - 273 / height * 180, 12);
  const area = radiusKm ** 2 * (2 * Math.PI / width) *
    Math.abs(Math.sin((90 - 272 / height * 180) * radians) - Math.sin((90 - 273 / height * 180) * radians));
  expect(Math.abs(spatial.areaKm2 - area) / area, '球面面积').toBeLessThan(1e-6);
  const polar = await value(first.page, {op:'spatial', cell:ref(544, 0)});
  expect(polar.bounds.north, '极区北界').toBe(90);
  expect(polar.areaKm2, '极区格面积应远小于赤道格').toBeLessThan(spatial.areaKm2 * 0.05);
  expect(polar.center).toEqual(await position(ref(544, 0)));

  // ---------- validate / revision：状态与错误路径 ----------
  expect(await value(first.page, {op:'validate', cell:center})).toBe('valid');
  for (const cellId of ['1088:0', '0:544', '-1:0', '0544:272', '544', '544:272:0', '', '1.5:2']) {
    expect(await value(first.page, {op:'validate', cell:{...center, cellId}}), '无效地块 ' + cellId).toBe('invalid-cell');
  }
  expect(await value(first.page, {op:'validate'})).toBe('invalid-cell');
  expect(await value(first.page, {op:'validate', cell:{...center, worldId:OTHER_WORLD}})).toBe('wrong-world');
  expect(await value(first.page, {op:'validate', cell:{...center, mapId:OTHER_MAP}})).toBe('wrong-map');
  expect(await value(first.page, {op:'validate', cell:{...center, revision:'0'.repeat(64)}})).toBe('stale-revision');
  expect(await value(first.page, {op:'validate', cell:{...center, worldId:OTHER_WORLD, mapId:OTHER_MAP, revision:'0'.repeat(64)}}))
    .toBe('wrong-world');

  expect(await value(first.page, {op:'revision', snapshot})).toBe('valid');
  expect(await value(first.page, {op:'revision', snapshot:{...snapshot, worldId:OTHER_WORLD}})).toBe('wrong-world');
  expect(await value(first.page, {op:'revision', snapshot:{...snapshot, mapId:OTHER_MAP}})).toBe('wrong-map');
  expect(await value(first.page, {op:'revision', snapshot:{...snapshot, revision:'0'.repeat(64)}})).toBe('stale-revision');
  expect(await value(first.page, {op:'revision', snapshot:{}})).toBe('wrong-world');

  for (const [payload, code] of [
    [{op:'cell', cell:{...center, revision:'0'.repeat(64)}}, 'stale-revision'],
    [{op:'cell', cell:{...center, cellId:'1088:0'}}, 'invalid-cell'],
    [{op:'cell', cell:{...center, worldId:OTHER_WORLD}}, 'wrong-world'],
    [{op:'cells', cells:[{...center, mapId:OTHER_MAP}]}, 'wrong-map'],
    // 任一输入无效时整批拒绝。
    [{op:'cells', cells:[center, {...center, cellId:'1088:0'}]}, 'invalid-cell'],
    [{op:'cells', cells:'544:272'}, 'invalid-batch'],
    [{op:'unknown'}, 'invalid-operation'],
  ]) {
    await failure(first.page, payload, code);
  }

  // ---------- 湖泊字段：湖深只在湖格有值 ----------
  const spread = [];
  for (let row = 0; row < 32; row++) for (let column = 0; column < 32; column++) {
    spread.push(ref(column * 34, row * 17));
  }
  const spreadReads = await value(first.page, {op:'cells', cells:spread});
  const lakes = spreadReads.filter(read => read.surface === 'lake');
  console.log('Lake cells in the 1024-cell spread:', lakes.length);
  expect(lakes.length, '固定种子样本必须覆盖湖格').toBeGreaterThan(0);
  const lake = lakes[0];
  const lakeLabel = '湖格 ' + lake.cell.cellId;
  expectCellShape(lake, lakeLabel);
  compareCell(lake, (await probeCells(first.ui, [lake.cell]))[0], lakeLabel);
  expect(lake.lakeDepthM, lakeLabel + ' 湖深').not.toBeNull();

  // ---------- 批量上限 ----------
  expect(await value(first.page, {op:'cells', cells:[]})).toEqual([]);
  const full = await value(first.page, {op:'cells', cells:new Array(caps.maxBatchSize).fill(center)});
  expect(full).toHaveLength(caps.maxBatchSize);
  expect(full.every(read => read.cell.cellId === '544:272')).toBe(true);
  await failure(first.page, {op:'cells', cells:new Array(caps.maxBatchSize + 1).fill(center)}, 'invalid-batch');

  // ---------- 性能：单点、128 点批量与 Worker 单跳参考 ----------
  const timings = await first.page.evaluate(async ({sample, batch}) => {
    const workspace = document.querySelector('iframe[title="星球推演地图工作区"]').contentWindow;
    const origin = location.origin;
    let count = 0;
    function send(query) {
      const id = 800000 + ++count;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          window.removeEventListener('message', receive);
          reject(new Error('地图查询响应超时。'));
        }, 30_000);
        function receive(event) {
          if (event.source !== workspace || event.origin !== origin) return;
          const packet = event.data;
          if (packet?.type !== 'atelier:result' || packet.id !== id) return;
          window.removeEventListener('message', receive);
          clearTimeout(timer);
          if (packet.error) reject(new Error(packet.error)); else resolve(packet.value);
        }
        window.addEventListener('message', receive);
        workspace.postMessage({type:'atelier:map-query', id, query}, origin);
      });
    }
    const measure = async query => {
      const start = performance.now();
      await send(query);
      return performance.now() - start;
    };
    for (let index = 0; index < 4; index++) await measure({op:'cell', cell:sample[index % sample.length]});
    const single = [];
    for (const cell of sample) single.push(await measure({op:'cell', cell}));
    const batched = [];
    for (let round = 0; round < 7; round++) batched.push(await measure({op:'cells', cells:batch}));
    return {single, batch:batched};
  }, {sample, batch:cells});
  const workerTimes = await first.ui('#map').evaluate(async (canvas, cells) => {
    const times = [];
    for (const cell of cells) {
      const [column, row] = cell.cellId.split(':').map(Number);
      const start = performance.now();
      await app.call('probe', {gx:column * 2 + 1, gy:row * 2 + 1, season:0});
      times.push(performance.now() - start);
    }
    return times;
  }, sample);
  const singleMedian = median(timings.single);
  const batchMedian = median(timings.batch);
  const workerMedian = median(workerTimes);
  console.log(`Timing medians: cell ${singleMedian.toFixed(3)} ms · cells(128) ${batchMedian.toFixed(3)} ms ` +
    `(${(batchMedian / cells.length).toFixed(3)} ms/cell) · Worker probe ${workerMedian.toFixed(3)} ms · ` +
    `samples ${timings.single.length}/${timings.batch.length}`);
  expect(singleMedian).toBeGreaterThan(0);
  expect(workerMedian).toBeGreaterThan(0);
  expect(batchMedian / cells.length, '单点批量应优于逐点往返').toBeLessThan(singleMedian);
  expect(batchMedian, '128 点批量应显著优于 128 次单点往返').toBeLessThan(singleMedian * cells.length);

  // ---------- 只读性：查询不改变世界状态 ----------
  expect(await worldSummary(first.ui)).toEqual(before);
  expect(await waitForMetadata(first.page)).toEqual(meta);
  expect(await value(first.page, {op:'cell', cell:center})).toEqual(edgeReads[6]);

  // ---------- UI 切换到另一世界：旧引用失效 ----------
  await first.ui('[data-atlas-action=back]').click();
  await expect(first.page.locator('.planet-workspace')).toBeHidden();
  await generate(first.page, first.ui, switchName, switchSeed);
  const switched = await waitForMetadata(first.page);
  expect(switched.seed).toBe(switchSeed);
  expect(switched.worldId, '新世界应有新的世界身份').not.toBe(meta.worldId);
  expect(switched.mapId, '新世界应有新的地图身份').not.toBe(meta.mapId);
  expect(switched.revision, '新世界应有新的修订').not.toBe(meta.revision);
  expect(await value(first.page, {op:'validate', cell:center}), '旧 CellRef 应因世界变化失效').toBe('wrong-world');
  await failure(first.page, {op:'cell', cell:center}, 'wrong-world');
  expect(await value(first.page, {op:'validate', cell:{...center, worldId:switched.worldId}})).toBe('wrong-map');
  expect(await value(first.page, {op:'validate', cell:{...center, worldId:switched.worldId, mapId:switched.mapId}}))
    .toBe('stale-revision');
  const fresh = await value(first.page, {op:'cell', cell:{worldId:switched.worldId, mapId:switched.mapId, revision:switched.revision, cellId:'544:272'}});
  expectCellShape(fresh, '新世界地块 544:272');
  console.log('Switched world through the UI and rejected the previous references');
  await first.context.close();

  // ---------- 隔离 context 重新导入世界包 ----------
  const second = await newPage();
  await worldsScreen(second.page);
  await second.page.getByRole('button', {name:'星球地图与绘图草稿'}).click();
  await expect(second.page.locator('.planet-workspace')).toBeVisible();
  await expect(second.ui('#appbar')).toBeVisible({timeout:60_000});
  expect(await second.ui('#appbar').evaluate(() => Boolean(window.AtelierWorkspace))).toBe(true);
  await failure(second.page, {op:'metadata'}, 'no-map');
  await second.ui('[data-atlas-action=back]').click();
  await expect(second.page.locator('.planet-workspace')).toBeHidden();

  await importPackage(second.page, second.ui, fixture, name);
  const imported = await waitForMetadata(second.page);
  expect(imported, '导入后世界身份与修订应完全一致').toEqual(meta);
  expect(await value(second.page, {op:'cells', cells}), '导入后 128 点数据应完全一致').toEqual(batch);
  expect(await value(second.page, {op:'cells', cells:edges}), '导入后边缘地块数据应完全一致').toEqual(edgeReads);
  console.log('Imported the saved package in an isolated context');

  // ---------- 重开已保存世界 ----------
  await reopen(second.page, second.ui, name);
  expect(await waitForMetadata(second.page), '重开后世界身份与修订应完全一致').toEqual(meta);
  expect(await value(second.page, {op:'cells', cells:edges}), '重开后边缘地块数据应完全一致').toEqual(edgeReads);
  expect(await value(second.page, {op:'neighbors', cell:center})).toEqual(around);
  expect(await value(second.page, {op:'distance', from:center, to:east})).toBe(adjacent);
  expect(await value(second.page, {op:'spatial', cell:center})).toEqual(spatial);

  expect(errors).toEqual([]);
  console.log('PASS: atelier:map-query metadata, coordinates, cell fields, neighbors, distance, spatial, revision states, batch order, isolated import/reopen and world switch.');
} finally {
  await browser.close();
}
