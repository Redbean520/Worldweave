import {expect} from '@playwright/test';
import {execFile} from 'node:child_process';
import {mkdir, readFile, realpath, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {promisify} from 'node:util';
import {desktopTestDirectory, launchDesktop} from '../support/desktop.mjs';
import {imageWorld, naturalWorld} from '../support/legacy-worlds.mjs';

const run = promisify(execFile);
const temporaryRoot = await realpath(tmpdir());
const temporary = await realpath(await desktopTestDirectory());
const results = resolve('test-results', 'legacy-native');
await mkdir(results, {recursive:true});
const old = join(temporary,'old-atlas.json');
const exe = process.argv[2] || process.env.ATLAS_DESKTOP_EXE;
if (!exe) throw new Error('用法：npm run test:native-files -- <Worldweave.exe>');
let desktop;
try {
  desktop = await launchDesktop(exe, temporary);
  const {page, pid} = desktop;
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' || message.text().includes('WebGL2 初始化失败')) errors.push(message.text());
  });
  const button = name => page.getByRole('button',{name,exact:true});
  const status = page.locator('footer');
  const map = page.locator('.map-view canvas');

  async function open(file) {
    await button('读取世界').click();
    await pickFile(file);
    await expect(status).toHaveText('世界已读取。',{timeout:90_000});
  }
  async function pickFile(file) {
    await run('pwsh.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File','tests/support/fill-dialog.ps1',
      '-FilePath',file,'-ProcessId',String(pid)],{windowsHide:true});
  }
  async function openWorld(world) {
    await writeFile(old, JSON.stringify(world));
    await open(old);
    await expect(map).toBeVisible();
  }

  await openWorld(naturalWorld('原生旧地图 6371'));
  await expect(page.getByLabel('星球数值')).toContainText('6,371 km');
  await openWorld(naturalWorld('原生旧地图 8000', 8000));
  await expect(page.getByLabel('星球数值')).toContainText('50,265 km');
  await expect(button('手绘')).toHaveAttribute('aria-pressed','true');
  await button('卫星').click();
  await button('自然地球').click();
  await expect(map).toHaveAccessibleName('自然地球地图，拖动平移，滚轮缩放',{timeout:45_000});
  await button('放大地图').click();
  await button('等温线').click();
  await expect(map).toHaveAttribute('data-quality','viewport',{timeout:35_000});
  await expect(page.locator('.map-error')).toHaveCount(0);
  await page.screenshot({path:join(results,'natural-native.png')});
  await button('地球仪').click();
  await expect(page.locator('.globe canvas')).toBeVisible();
  expect(await page.locator('.globe canvas').evaluate(canvas => !!canvas.getContext('webgl2'))).toBe(true);

  const images = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width=1024; canvas.height=512;
    const ctx=canvas.getContext('2d');
    function paint(ocean,land,mountain) {
      ctx.fillStyle=ocean; ctx.fillRect(0,0,1024,512);
      ctx.fillStyle=land; ctx.fillRect(150,105,480,290);
      ctx.fillStyle=mountain; ctx.fillRect(278,196,90,92);
      return canvas.toDataURL();
    }
    return {outline:paint('#204b71','#719856','#977645'), heightmap:paint('#323232','#a2a2a2','#eeeeee')};
  });
  for (const mode of ['outline','heightmap','texture']) {
    await openWorld(imageWorld(mode, images[mode === 'heightmap' ? 'heightmap' : 'outline']));
    if (mode === 'texture') {
      await expect(button('平面地图')).toBeVisible();
    } else await expect(button('手绘')).toHaveAttribute('aria-pressed','true');
  }

  await writeFile(old,JSON.stringify({format:1,generator:'civ-atlas-1.8.0',name:'旧版自然世界',seed:24,packs:[],surface:{mode:'random',land:33}}));
  await open(old);
  await expect(page.getByRole('heading',{name:'旧版自然世界'})).toBeVisible();
  await expect(button('手绘')).toHaveAttribute('aria-pressed','true');
  await writeFile(old,JSON.stringify({format:1,generator:'planet-atlas-1',name:'旧版组合世界',seed:24,packs:[],surface:{mode:'random',land:30}}));
  await open(old);
  await expect(page.getByRole('heading',{name:'旧版组合世界'})).toBeVisible();
  const saved = join(temporary, 'roundtrip.json');
  await button('保存当前世界').click();
  await pickFile(saved);
  await expect(status).toHaveText('世界文件已保存。',{timeout:30_000});
  expect(JSON.parse(await readFile(saved,'utf8')).generator).toBe('planet-atlas-1');
  await open(saved);
  await expect(page.getByRole('heading',{name:'旧版组合世界'})).toBeVisible();
  await open(resolve('tests/fixtures/world.json'));
  await expect(page.getByRole('heading',{name:'桌面验证世界'})).toBeVisible();
  await expect(page.locator('.globe canvas')).toBeVisible();
  expect(errors).toEqual([]);
  console.log('PASS: packaged WebView2, native JSON dialogs, legacy atlas, image modes and saved JSON round trip.');
} finally {
  await desktop?.close();
  if (dirname(temporary) === temporaryRoot) {
    await rm(temporary,{recursive:true,force:true,maxRetries:12,retryDelay:250});
  }
}
