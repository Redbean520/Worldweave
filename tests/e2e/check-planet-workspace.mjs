import {chromium, expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {createScreen, legacyButton, openListedWorld, worldsScreen} from '../support/launcher.mjs';

const browser = await chromium.launch({channel:'msedge', headless:true, args:['--enable-unsafe-swiftshader']});
const page = await browser.newPage({viewport:{width:1360, height:850}});
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') console.info(message.text()); });
page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`); });
const base = process.env.WORLDWEAVE_TEST_URL || process.env.PLANET_WORKSPACE_URL || 'http://127.0.0.1:1420';
const frameView = page.frameLocator('iframe[title="星球推演地图工作区"]');
const ui = selector => frameView.locator(selector);
const frame = () => ui('#map').elementHandle().then(element => element.ownerFrame());
const sources = page.getByRole('heading', {name:'选择地图来源'});

async function chooseSource(name, title) {
  await page.getByRole('button', {name, exact:true}).click();
  await expect(ui('#wizTitle')).toHaveText(title);
  await expect(ui('#wizTitle')).toBeVisible();
  await assertDock('#wizard');
}

async function assertDock(sidebar) {
  const stage = await ui('#stage').boundingBox();
  const dock = await ui(sidebar).boundingBox();
  expect(stage.x + stage.width).toBeLessThan(dock.x);
  expect(stage.y).toBeCloseTo(dock.y, 0);
}

async function start() {
  await page.goto(base);
  await createScreen(page);
  await expect(sources).toBeFocused();
}

async function generateFromWizard(seed) {
  for (const title of ['运转与卫星', '地质与大陆', '气候、水体与新大陆', '世界总结']) {
    await ui('#wizNext').click();
    await expect(ui('#wizTitle')).toHaveText(title);
    await expect(ui('#wizSteps [aria-current=step]')).toHaveAttribute('aria-label', title);
  }
  await expect(ui('#wizNext')).toHaveText('生成自然地图');
  await expect(ui('#wizSteps')).not.toContainText('文明与军事');
  await ui('.seedin').fill(String(seed));
  await ui('#wizNext').click();
}

async function reopen(name) {
  await page.reload();
  await worldsScreen(page);
  await openListedWorld(page, name);
  return assertMap(name);
}

async function prepareUpload(name, outline) {
  await start();
  await chooseSource('图片导入', '上传世界地图');
  await ui('#wizWorldName').fill(name);
  const encoded = await page.evaluate(outline => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = outline ? '#32629d' : '#343434';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = outline ? '#8aa151' : '#acacac';
    ctx.fillRect(65, 37, 89, 61);
    ctx.fillRect(167, 62, 15, 14);
    ctx.fillStyle = outline ? '#bda279' : '#dddddd';
    ctx.fillRect(82, 47, 40, 20);
    return canvas.toDataURL().split(',')[1];
  }, outline);
  await ui('[data-map-file]').setInputFiles({name:'map.png', mimeType:'image/png', buffer:Buffer.from(encoded, 'base64')});
  await expect(ui('[data-map-ready]')).toBeVisible({timeout:30_000});
  await expect(ui('#atlasPreviewCanvas')).toBeVisible();
}

async function upload(name, outline, seed) {
  await prepareUpload(name, outline);
  await ui('#wizNext').click();
  await expect(ui('#atlasPreviewCanvas')).toBeVisible();
  await generateFromWizard(seed);
  const first = await assertMap(name);
  expect(await reopen(name)).toEqual(first);
  console.log('Uploaded map saved and reopened', name);
}

async function assertMap(name) {
  await expect(ui('#worldName')).toHaveText(name, {timeout:120_000});
  await expect(ui('#worldStats')).toContainText('自然地图');
  await expect(ui('[data-topic=compo]')).toHaveClass(/\bon\b/);
  await assertDock('#layerPanel');
  const workspace = await frame();
  await expect.poll(() => workspace.evaluate(name => WorldStore.list().some(record => record.name === name), name)).toBe(true);
  const data = await workspace.evaluate(() => ({
    rivers:app.data.rivers.offs.length - 1,
    countries:app.data.countries.length,
    hasHistory:app.data.info.hasHistory,
  }));
  expect(data.countries).toBe(0);
  expect(data.hasHistory).toBe(false);
  return data;
}

try {
  if (!process.argv.includes('--hand-drawn')) {
    await start();
    await expect(page.locator('.planet-workspace')).toBeHidden();
    for (const [name, title] of [
      ['自然生成', '星球与恒星'], ['图片导入', '上传世界地图'], ['空白手绘', '选择世界大小'],
    ]) {
      await chooseSource(name, title);
      await ui('#wizPrev').click();
      await expect(sources).toBeFocused();
      await expect(page.locator('.planet-workspace')).toBeHidden();
    }
    await page.getByRole('button', {name:'返回', exact:true}).click();
    await expect(page.getByRole('heading', {name:'开始游戏', exact:true})).toBeFocused();
    await page.getByRole('button', {name:'返回', exact:true}).click();
    await worldsScreen(page);
    await page.getByRole('button', {name:'星球地图与绘图草稿'}).click();
    await ui('#homeCreate').click();
    await expect(sources).toBeFocused();
    await chooseSource('自然生成', '星球与恒星');
    await ui('#wizWorldName').fill('原版生成验收');
    await generateFromWizard(424242);
    const first = await assertMap('原版生成验收');
    expect(first.rivers).toBe(1872);
    console.log('Procedural map saved', first);
    await ui('[data-atlas-action=back]').click();
    await openListedWorld(page, '原版生成验收');
    expect(await assertMap('原版生成验收')).toEqual(first);
    expect(await reopen('原版生成验收')).toEqual(first);
    console.log('Procedural map reopened with the same river count');

    await upload('彩色轮廓验收', true, 424243);
    await upload('灰度高度验收', false, 424244);
    await prepareUpload('导入后直接编辑', true);
    await ui('[data-geography-only]').check();
    await expect(ui('#wizNext')).toHaveText('查看生成确认');
    await ui('#wizNext').click();
    await expect(ui('#wizTitle')).toHaveText('生成确认');
    await expect(ui('#wizNext')).toHaveText('进入编辑');
    await ui('#wizNext').click();
    await expect(ui('#edOverlay')).toBeVisible({timeout:120_000});
    await expect(ui('#stName')).toHaveValue('导入后直接编辑');
  }

  await start();
  await chooseSource('空白手绘', '选择世界大小');
  await ui('#wizWorldName').fill('手绘地图验收');
  await ui('#wizNext').click();
  await expect(ui('#wizTitle')).toHaveText('生成确认');
  await ui('#wizNext').click();
  await expect(ui('[data-act=apply]')).toHaveText('生成自然地图');
  await assertDock('#edPanel');
  const canvas = await ui('#edOverlay').boundingBox();
  const x = canvas.x + canvas.width * 0.43;
  const y = canvas.y + canvas.height * 0.44;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 120, y + 16, {steps:25});
  await page.mouse.move(x + 99, y + 46, {steps:12});
  await page.mouse.move(x + 8, y + 31, {steps:20});
  await page.mouse.up();
  await page.mouse.click(x + 170, y + 60);
  const workspace = await frame();
  const terrain = () => workspace.evaluate(() => Studio._doc().terrain.reduce((count, z) => count + (z > 0), 0));
  expect(await terrain()).toBeGreaterThan(50);
  await ui('[data-atlas-action=save]').click();
  await expect(ui('#toast')).toContainText('草稿已保存');
  await ui('[data-step=terrain]').click();
  await ui('[data-act=terrainFromOutline]').click();
  await expect.poll(() => workspace.evaluate(() => !!Studio._doc()?.generatedElevation), {timeout:120_000}).toBe(true);
  const drawnLand = await terrain();
  await ui('[data-act=apply]').click();
  await assertMap('手绘地图验收');
  await reopen('手绘地图验收');
  await ui('#zin').click();
  const viewing = await frame();
  await expect.poll(() => viewing.evaluate(() => app.map.motion)).toBe(0);
  const view = await viewing.evaluate(() => ({...app.map.view}));
  await ui('[data-atlas-action=edit]').click();
  await expect(ui('#edOverlay')).toBeVisible({timeout:60_000});
  const reopened = await frame();
  expect(await reopened.evaluate(() => Studio._doc().terrain.reduce((count, z) => count + (z > 0), 0))).toBe(drawnLand);
  expect(await reopened.evaluate(() => ({...app.map.view}))).toEqual(view);
  console.log('Hand-drawn map reopened for editing');

  await page.goto(base);
  const oldEntry = await legacyButton(page);
  const chooser = page.waitForEvent('filechooser');
  await oldEntry.click();
  await (await chooser).setFiles(fileURLToPath(new URL('../fixtures/world.json', import.meta.url)));
  await expect(page.getByRole('heading', {name:'桌面验证世界'})).toBeVisible();
  console.log('Legacy JSON save reopened');
  expect(errors).toEqual([]);
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
}
