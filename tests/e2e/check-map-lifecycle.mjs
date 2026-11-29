import {chromium, expect} from '@playwright/test';
import {desktopTestDirectory, launchDesktop} from '../support/desktop.mjs';
import {createScreen, openListedWorld} from '../support/launcher.mjs';

const name = '地图修订验收';
const base = process.env.WORLDWEAVE_TEST_URL || 'http://127.0.0.1:1420';
const [mode, exe] = process.argv.slice(2);
const desktop = mode === '--exe' ? await launchDesktop(exe, await desktopTestDirectory()) : undefined;
const browser = desktop ? undefined :
  await chromium.launch({channel:'msedge', headless:true, args:['--enable-unsafe-swiftshader']});
const page = desktop?.page ?? await browser.newPage({viewport:{width:1360, height:850}});
const view = page.frameLocator('iframe[title="星球推演地图工作区"]');
const ui = selector => view.locator(selector);

await page.addInitScript(() => {
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (message, ...args) {
    if (message.type === 'worldweave-map-query' && window.mapFault) {
      const mode = window.mapFault;
      window.mapFault = undefined;
      window.skippedMapRequest = {worker:this, id:message.id};
      if (mode === 'error') {
        queueMicrotask(() => this.dispatchEvent(new ErrorEvent('error', {message:'WF-002 injected failure'})));
      }
      return;
    }
    return post.call(this, message, ...args);
  };
});

const query = command => page.evaluate(command => new Promise((resolve, reject) => {
  const frame = document.querySelector('iframe[title="星球推演地图工作区"]').contentWindow;
  const id = window.nextTestMapId = (window.nextTestMapId ?? 0) - 1;
  const timer = setTimeout(() => {
    window.removeEventListener('message', receive);
    reject(new Error('Test did not receive iframe response'));
  }, 25_000);
  function receive(event) {
    if (event.source !== frame || event.origin !== location.origin ||
        event.data?.type !== 'atelier:result' || event.data.id !== id) return;
    clearTimeout(timer);
    window.removeEventListener('message', receive);
    resolve(event.data);
  }
  window.addEventListener('message', receive);
  frame.postMessage({type:'atelier:map-query', id, query:command}, location.origin);
}), command);

const revision = () => query({op:'metadata'}).then(result => result.value);
const tick = async predicate => {
  let metadata;
  await expect.poll(async () => {
    metadata = await revision();
    return !!metadata && predicate(metadata);
  }, {timeout:120_000}).toBe(true);
  return metadata;
};
const location = {longitude:20, latitude:15};
const locate = () => query({op:'locate', position:location}).then(result => result.value);
const engine = (expression, argument) => ui('#map').evaluate(expression, argument);

try {
  if (!desktop) await page.goto(base);
  await createScreen(page);
  await page.getByRole('button',{name:'自然生成',exact:true}).click();
  await ui('#wizWorldName').fill(name);
  await ui('.seedin').fill('424242');
  await ui('[data-act=atelier-review]').click();
  await ui('#wizNext').click();
  await expect(ui('#worldName')).toHaveText(name, {timeout:120_000});
  const initial = await tick(() => true);
  const cell = await locate();
  const center = await query({op:'position', cell});
  const original = (await query({op:'cell', cell})).value;
  expect(original.cell).toEqual(cell);

  // Hold a request in the Worker transport, switch revisions, then release its late response.
  await engine(() => { window.mapFault = 'drop'; });
  const late = query({op:'cell', cell});
  await expect.poll(() => engine(() => !!window.skippedMapRequest)).toBe(true);
  await engine(() => { app.rerollTopic('koppen'); });
  expect((await query({op:'metadata'})).errorCode).toBe('map-loading');
  await engine(() => {
    const {worker, id} = window.skippedMapRequest;
    worker.dispatchEvent(new MessageEvent('message', {data:{type:'worldweave-map-query', id, data:'late'}}));
    window.skippedMapRequest = undefined;
  });
  expect((await late).errorCode).toBe('map-changed');

  const climate = await tick(metadata => metadata.revision !== initial.revision);
  expect(climate).toMatchObject({worldId:initial.worldId, mapId:initial.mapId, grid:initial.grid});
  expect((await query({op:'validate', cell})).value).toBe('stale-revision');
  expect((await query({op:'cell', cell})).errorCode).toBe('stale-revision');
  const current = await locate();
  expect(current.cellId).toBe(cell.cellId);
  expect((await query({op:'position', cell:current})).value).toEqual(center.value);
  expect((await query({op:'cell', cell:current})).value.temperatureC).not.toBe(original.temperatureC);

  await engine(() => { app.rerollTopic('terrain'); });
  const terrain = await tick(metadata => metadata.mapId !== climate.mapId);
  expect(terrain.worldId).toBe(climate.worldId);
  expect((await query({op:'validate', cell:current})).value).toBe('wrong-map');

  await engine(() => { window.mapFault = 'drop'; });
  expect((await query({op:'metadata'})).errorCode).toBe('timeout');
  await engine(() => {
    const {worker, id} = window.skippedMapRequest;
    worker.dispatchEvent(new MessageEvent('message', {data:{type:'worldweave-map-query', id, data:'timed out'}}));
  });
  expect(await revision()).toEqual(terrain);

  await engine(() => { window.mapFault = 'error'; });
  expect((await query({op:'metadata'})).errorCode).toBe('worker-error');
  expect((await query({op:'metadata'})).errorCode).toBe('worker-error');
  await ui('[data-atlas-action=back]').click();
  await openListedWorld(page, name);
  expect(await tick(() => true)).toEqual(terrain);

  // Publish a real terrain stroke on the current map and keep its grid identity.
  const beforeEdit = await locate();
  await ui('[data-atlas-action=edit]').click();
  const overlay = ui('#edOverlay');
  await expect(overlay).toBeVisible({timeout:60_000});
  await ui('[data-step=terrain]').click();
  await ui('[data-tool=raise]').click();
  const point = await overlay.evaluate(async canvas => {
    const {width, height} = canvas.getBoundingClientRect();
    const samples = [0.25, 0.375, 0.50, 0.625, 0.75];
    for (const sy of samples) {
      for (const sx of samples) {
        const x = Math.floor(width * sx), y = Math.floor(height * sy);
        const [gx, gy] = app.map.toGrid(x, y);
        const {data} = await app.call('probe', {gx, gy, season:0});
        if (data?.land && data.elev > 100) return {x, y};
      }
    }
  });
  expect(point, 'terrain viewport must contain a sample on land').toBeTruthy();
  const draftRevision = await engine(() => Studio._doc().terrainRev);
  await overlay.click({position:point});
  await expect.poll(() => engine(() => Studio._doc().terrainRev)).toBeGreaterThan(draftRevision);
  await ui('[data-act=apply]').click();
  const edited = await tick(metadata => metadata.revision !== terrain.revision);
  expect(edited).toMatchObject({worldId:terrain.worldId, mapId:terrain.mapId, grid:terrain.grid});
  expect((await query({op:'validate', cell:beforeEdit})).value).toBe('stale-revision');
  expect((await locate()).cellId).toBe(beforeEdit.cellId);
  console.log('PASS: climate/terrain revisions, published terrain edit, late reply, Worker faults, and reopen.');
} finally {
  if (desktop) await desktop.close();
  else await browser.close();
}
