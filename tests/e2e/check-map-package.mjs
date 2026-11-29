import {chromium, expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createScreen, worldsScreen} from '../support/launcher.mjs';

const base = process.env.WORLDWEAVE_TEST_URL || 'http://127.0.0.1:1420';
const name = '世界包回归';
const output = resolve('test-results/world-packages');
const baselinePackage = process.env.WORLDWEAVE_BASELINE_PLANET_ZIP;
const errors = [];
await mkdir(output, {recursive:true});
const browser = await chromium.launch({channel:'msedge', headless:true, args:['--enable-unsafe-swiftshader']});

async function newPage() {
  const context = await browser.newContext({viewport:{width:1360,height:850}});
  // Exercise the browser download fallback. Native file pickers have their own acceptance path.
  await context.addInitScript(() => {
    Object.defineProperty(window, 'showSaveFilePicker', {value:undefined, configurable:true});
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.status() >= 400) errors.push(response.status() + ' ' + response.url()); });
  await page.goto(base);
  const workspace = page.frameLocator('iframe[title="星球推演地图工作区"]');
  return {page, workspace, ui:selector => workspace.locator(selector)};
}

async function fingerprint(ui) {
  return ui('#map').evaluate(async () => {
    const {data, state} = window.app;
    const parts = await Promise.all(Object.keys(data.rivers).sort().map(async name => {
      const value = data.rivers[name];
      if (!ArrayBuffer.isView(value)) return [name, value];
      const digest = await crypto.subtle.digest('SHA-256', value);
      return [name, Array.from(new Uint8Array(digest))];
    }));
    return {
      dimensions:[data.W, data.H], seed:state.seed, riverCount:data.rivers.offs.length - 1,
      countries:data.countries.length, history:data.info.hasHistory, parts,
    };
  });
}

async function importPackage(path, worldName) {
  const {page, ui} = await newPage();
  try {
    await worldsScreen(page);
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button',{name:'导入世界包'}).click();
    await (await chooser).setFiles(path);
    await expect(ui('#worldName')).toHaveText(worldName,{timeout:120_000});
    return await fingerprint(ui);
  } finally {
    await page.context().close();
  }
}

try {
  const {page, ui, workspace} = await newPage();
  await createScreen(page);
  await page.getByRole('button',{name:'自然生成',exact:true}).click();
  await expect(ui('#wizTitle')).toHaveText('星球与恒星');
  await ui('#wizWorldName').fill(name);
  for (const title of ['运转与卫星','地质与大陆','气候、水体与新大陆','世界总结']) {
    await ui('#wizNext').click();
    await expect(ui('#wizTitle')).toHaveText(title);
  }
  await ui('.seedin').fill('424242');
  await ui('#wizNext').click();
  await expect(ui('#worldName')).toHaveText(name,{timeout:120_000});
  await expect(ui('[data-topic=compo]')).toHaveClass(/\bon\b/);
  const original = await fingerprint(ui);
  expect(original).toMatchObject({dimensions:[2176,1088], seed:424242, riverCount:1872, countries:0, history:false});

  for (const topic of ['terrain','koppen','biome','basin','agri','habit','veg','compo']) {
    const before = await ui('#map').evaluate(canvas => canvas.toDataURL());
    await ui('[data-topic=' + topic + ']').click();
    await expect(ui('[data-topic=' + topic + ']')).toHaveClass(/\bon\b/);
    await expect.poll(() => ui('#map').evaluate(() => window.app.topic())).toBe(topic);
    await expect.poll(async () => await ui('#map').evaluate(canvas => canvas.toDataURL()) !== before,
      {timeout:20_000, message:'等待地理专题返回不同的画布内容：' + topic}).toBe(true);
  }
  expect(await fingerprint(ui)).toEqual(original);
  await ui('[data-atlas-action=globe]').click();
  await expect(ui('#globeWrap')).toBeVisible();
  await expect(workspace.frameLocator('#globeFrame').locator('canvas').first()).toBeVisible({timeout:45_000});
  await ui('[data-atlas-action=globe]').click();
  await expect(ui('#globeWrap')).not.toBeVisible();
  await expect(ui('#map')).toBeVisible();

  const ready = page.waitForEvent('download',{timeout:45_000});
  await ui('[data-atlas-action=save]').click();
  const download = await ready;
  expect(download.suggestedFilename()).toBe(name + '.planet.zip');
  const fixture = resolve(output, 'worldweave-roundtrip.planet.zip');
  await download.saveAs(fixture);
  await page.context().close();

  expect(await importPackage(fixture, name)).toEqual(original);
  if (baselinePackage) {
    expect(await importPackage(resolve(baselinePackage), 'WF-001A 兼容基线')).toEqual(original);
    console.log('PASS: WF-001A pre-restructure .planet.zip and river fingerprints.');
  } else {
    console.log('Not run: historical-package check requires WORLDWEAVE_BASELINE_PLANET_ZIP.');
  }
  expect(errors).toEqual([]);
  console.log('PASS: natural layers, globe, isolated .planet.zip round trip and river fingerprints.');
} finally {
  await browser.close();
}
