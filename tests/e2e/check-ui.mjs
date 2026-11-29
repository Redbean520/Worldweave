import {chromium, expect} from '@playwright/test';
import {mkdir, readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {imageWorld, naturalWorld, worldFile} from '../support/legacy-worlds.mjs';
import {legacyButton} from '../support/launcher.mjs';

const results = resolve('test-results', 'legacy-browser');
await mkdir(results, {recursive:true});
const browser = await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage({viewport:{width:1360,height:850}, deviceScaleFactor:1.5, acceptDownloads:true});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url());
  });
  page.on('console', message => {
    if (message.type() === 'error' || message.text().includes('WebGL2 初始化失败')) errors.push(message.text());
  });
  const button = name => page.getByRole('button', {name, exact:true});
  const mapCanvas = page.locator('.map-view canvas');
  const status = page.locator('.ui-world-feedback[role=status]');
  const settled = () => expect(page.locator('.atlas-status')).toBeEmpty({timeout:45_000});
  const pixels = () => mapCanvas.evaluate(canvas => {
    const sample = document.createElement('canvas');
    sample.width = 128; sample.height = 72;
    sample.getContext('2d').drawImage(canvas, 0, 0, 128, 72);
    return sample.toDataURL();
  });
  const changed = before => expect.poll(async () => await pixels() !== before, {timeout:25_000}).toBe(true);

  async function open(file) {
    const opener = await legacyButton(page);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'),opener.click()]);
    await chooser.setFiles(file);
    await expect(status).toHaveText('世界已读取。',{timeout:90_000});
  }
  await page.goto(process.env.WORLDWEAVE_TEST_URL || 'http://127.0.0.1:1420');
  const started = performance.now();
  await open(worldFile(naturalWorld('河山图')));
  await expect(page.getByLabel('星球数值')).toContainText('6,371 km');
  await page.getByText('天文数值',{exact:true}).click();
  await expect(page.locator('.planet-orbit')).toContainText('365.24 个 24 小时日');
  await expect(page.locator('.planet-orbit')).toContainText('23.44°');
  await page.getByText('天文数值',{exact:true}).click();
  console.log('6371 km generation: '+Math.round(performance.now()-started)+' ms');
  await expect(button('手绘')).toHaveAttribute('aria-pressed','true');
  await expect(button('等距圆柱')).toHaveAttribute('aria-pressed','true');
  await expect(mapCanvas).toBeVisible();
  await expect.poll(() => mapCanvas.evaluate(canvas => canvas.width)).toBeGreaterThan(1400);
  const fitted = await pixels();
  await expect(page.locator('.atlas-thumbnail img')).toHaveCount(4,{timeout:35_000});
  await page.screenshot({path:resolve(results,'natural-map.png')});

  for (const base of ['卫星','地理图','白模','生态','高程','板块','气温','降水','气候','洋流','手绘']) {
    const before = await pixels();
    await button(base).click();
    await settled();
    await changed(before);
    await expect(button(base)).toHaveAttribute('aria-pressed','true');
  }
  for (const projection of ['罗宾森','自然地球','摩尔威德','墨卡托','等距圆柱']) {
    const before = await pixels();
    await button(projection).click();
    await settled();
    await expect(mapCanvas).toHaveAccessibleName(projection + '地图，拖动平移，滚轮缩放');
    await changed(before);
  }

  const quick = await pixels();
  await button('卫星').click();
  await button('高程').click();
  await button('白模').click();
  await settled();
  await expect(button('白模')).toHaveAttribute('aria-pressed','true');
  await changed(quick);
  await button('手绘').click();
  await settled();
  await expect.poll(async () => await pixels() === fitted).toBe(true);

  for (const step of ['30°','15°','10°']) {
    const before = await pixels();
    await button(step).click();
    await changed(before);
    await expect(page.getByRole('checkbox',{name:'经纬网'})).toBeChecked();
  }
  for (const contour of ['等高线','等温线','等降水线']) {
    const before = await pixels();
    await button(contour).click();
    await changed(before);
    await expect(page.getByRole('checkbox',{name:'等值线'})).toBeChecked();
  }
  await button('等高线').click();
  await button('15°').click();
  const beforeZoom = await pixels();
  await button('放大地图').click();
  await button('放大地图').click();
  await changed(beforeZoom);

  const mapRect = await mapCanvas.boundingBox();
  const px = mapRect.x + mapRect.width / 2;
  const py = mapRect.y + mapRect.height / 2;
  for (let i = 0; i < 3; i++) {
    await page.mouse.move(px-310,py);
    await page.mouse.down();
    await page.mouse.move(px+310,py,{steps:10});
    await page.mouse.up();
  }
  await expect(mapCanvas).toHaveAttribute('data-quality','viewport',{timeout:25_000});
  await expect.poll(() => mapCanvas.evaluate(canvas => {
    const data=canvas.getContext('2d').getImageData(3,Math.floor(canvas.height/2),canvas.width-6,1).data;
    for(let i=3;i<data.length;i+=4) if(data[i]<250) return false;
    return true;
  })).toBe(true);
  await button('罗宾森').click();
  await settled();
  await expect(mapCanvas).toHaveAccessibleName('罗宾森地图，拖动平移，滚轮缩放');
  await expect(mapCanvas).toHaveAttribute('data-quality','viewport',{timeout:25_000});
  await expect(page.locator('.map-error')).toHaveCount(0);
  await page.screenshot({path:resolve(results,'natural-projection.png')});
  const zoomed = await pixels();
  await button('地球仪').click();
  const sphere = page.locator('.globe canvas');
  await expect(sphere).toBeVisible();
  await expect.poll(() => sphere.evaluate(canvas => canvas.width)).toBeGreaterThan(1400);
  await expect.poll(() => sphere.evaluate(canvas =>
    Number(canvas.dataset.diameter)/Math.min(canvas.clientWidth,canvas.clientHeight))).toBeCloseTo(.9,2);
  await page.screenshot({path:resolve(results,'legacy-globe.png')});
  await button('地形地图').click();
  await expect.poll(async () => await pixels() === zoomed,{timeout:20_000}).toBe(true);

  const [download] = await Promise.all([page.waitForEvent('download'),button('保存当前世界').click()]);
  const savedPath = await download.path();
  const saved = JSON.parse(await readFile(savedPath,'utf8'));
  expect(saved.generator).toBe('world-atelier-natural-1');
  expect(saved.planet.radiusKm).toBe(6371);
  expect(saved.planet.rotationHours).toBe(24);
  expect(download.suggestedFilename()).toBe('河山图.json');
  await open(savedPath);
  await expect(button('手绘')).toHaveAttribute('aria-pressed','true');
  await expect.poll(async () => await pixels() === fitted).toBe(true);

  const bigStart = performance.now();
  await open(worldFile(naturalWorld('八千公里世界', 8000)));
  console.log('8000 km generation: '+Math.round(performance.now()-bigStart)+' ms');
  await expect(page.getByRole('heading',{name:'八千公里世界'})).toBeVisible();
  await expect(page.getByLabel('星球数值')).toContainText('50,265 km');
  await expect(page.getByLabel('星球数值')).toContainText('804.2 百万 km²');
  await expect(page.getByLabel('地图比例尺（视野中心）')).toBeVisible();
  await changed(fitted);
  await page.screenshot({path:resolve(results,'legacy-8000km.png')});

  const oldAtlas = {format:1,generator:'civ-atlas-1.8.0',name:'旧版自然世界',seed:20261127,packs:[],surface:{mode:'random',land:30}};
  await open({name:'old-atlas.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(oldAtlas))});
  await expect(page.getByRole('heading',{name:oldAtlas.name})).toBeVisible();
  await expect(button('手绘')).toHaveAttribute('aria-pressed','true');
  await changed(fitted);
  const combined = {...oldAtlas, generator:'planet-atlas-1', name:'旧版组合世界', seed:24};
  await open(worldFile(combined));
  await expect(page.getByRole('heading',{name:combined.name})).toBeVisible();
  await expect(button('手绘')).toHaveAttribute('aria-pressed','true');
  const [combinedDownload] = await Promise.all([page.waitForEvent('download'),button('保存当前世界').click()]);
  const combinedSaved = JSON.parse(await readFile(await combinedDownload.path(), 'utf8'));
  expect(combinedSaved).toEqual(combined);

  const images = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024; canvas.height = 512;
    const ctx = canvas.getContext('2d');
    function paint(ocean, land, mountain) {
      ctx.fillStyle = ocean; ctx.fillRect(0, 0, 1024, 512);
      ctx.fillStyle = land; ctx.fillRect(120, 120, 420, 260);
      ctx.fillStyle = mountain; ctx.fillRect(220, 180, 100, 100);
      return canvas.toDataURL();
    }
    return {outline:paint('#195178','#629548','#a57556'),heightmap:paint('#323232','#a2a2a2','#eeeeee')};
  });
  for (const mode of ['outline','heightmap','texture']) {
    const input = mode === 'heightmap' ? images.heightmap : images.outline;
    await open(worldFile(imageWorld(mode, input)));
    await expect(mapCanvas).toBeVisible();
    const [imageDownload] = await Promise.all([page.waitForEvent('download'),button('保存当前世界').click()]);
    const imageSaved = JSON.parse(await readFile(await imageDownload.path(), 'utf8'));
    expect(imageSaved.surface).toMatchObject({mode:'image', image:input, interpretation:mode});
    expect(await page.evaluate(async data => {
      const image = new Image();
      image.src = data;
      await image.decode();
      return image.naturalWidth;
    }, imageSaved.surface.image)).toBe(1024);
    if (mode !== 'texture') await expect(button('手绘')).toHaveAttribute('aria-pressed','true');
    if (mode === 'heightmap') {
      await page.setViewportSize({width:390,height:844});
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
      await button('墨卡托').click();
      await settled();
      await expect(mapCanvas).toHaveAccessibleName('墨卡托地图，拖动平移，滚轮缩放');
      await expect(page.locator('.atlas-thumbnail img')).toHaveCount(4,{timeout:35_000});
      await page.screenshot({path:resolve(results,'natural-mobile.png'),fullPage:true});
      await page.setViewportSize({width:1360,height:850});
    }
  }
  await open(resolve('tests/fixtures/world.json'));
  await expect(page.getByRole('heading',{name:'桌面验证世界'})).toBeVisible();
  await expect(page.locator('.globe canvas')).toBeVisible();
  expect(errors).toEqual([]);
  console.log('PASS: two planet sizes, all map controls, wrapped zoom, globe return, deterministic round trip, old saves and three import modes.');
} finally {
  await browser.close();
}
