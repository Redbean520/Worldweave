import {chromium, expect} from '@playwright/test';
import {execFile, spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, realpath, rm, writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {promisify} from 'node:util';

const run = promisify(execFile);
const temporaryRoot = await realpath(tmpdir());
const temporary = await realpath(await mkdtemp(join(temporaryRoot,'natural-map-native-')));
const old = join(temporary,'old-atlas.json');
const listener = createServer();
await new Promise(ready => listener.listen(0, '127.0.0.1', ready));
const {port} = listener.address();
await new Promise(done => listener.close(done));
const endpoint = 'http://127.0.0.1:' + port;
const app = spawn(resolve(process.env.ATLAS_DESKTOP_EXE ?? 'src-tauri/target/debug/app.exe'), [], {windowsHide:true, env:{
  ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port=' + port,
  WEBVIEW2_USER_DATA_FOLDER:join(temporary,'webview'),
}});
let browser;
try {
  await expect.poll(async () => {
    try { return (await fetch(endpoint + '/json/version')).ok; } catch { return false; }
  }, {timeout:15_000}).toBe(true);
  browser = await chromium.connectOverCDP(endpoint);
  const context = browser.contexts()[0];
  const page = context.pages()[0] ?? await context.waitForEvent('page');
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
    await run('pwsh.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/fill-dialog.ps1',
      '-FilePath',file,'-ProcessId',String(app.pid)],{windowsHide:true});
    await expect(status).toHaveText('世界已读取。',{timeout:90_000});
  }
  async function create() {
    await button('创建世界草稿').click();
    await expect(status).toHaveText('世界草稿已创建，可保存到文件。',{timeout:90_000});
    await expect(map).toBeVisible();
    await expect(button('手绘')).toHaveAttribute('aria-pressed','true');
  }

  await page.getByRole('button',{name:/^随机生成/}).click();
  await expect(page.getByLabel('星球半径（km）')).toHaveValue('6371');
  await page.getByLabel('星球半径（km）').fill('8000');
  await create();
  await expect(page.getByLabel('星球数值')).toContainText('50,265 km');
  await button('卫星').click();
  await button('自然地球').click();
  await expect(map).toHaveAccessibleName('自然地球地图，拖动平移，滚轮缩放',{timeout:45_000});
  await button('放大地图').click();
  await button('等温线').click();
  await expect(map).toHaveAttribute('data-quality','viewport',{timeout:35_000});
  await expect(page.locator('.map-error')).toHaveCount(0);
  await page.screenshot({path:'evidence/natural-native.png'});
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
      return canvas.toDataURL().split(',')[1];
    }
    return {outline:paint('#204b71','#719856','#977645'), heightmap:paint('#323232','#a2a2a2','#eeeeee')};
  });
  for (const mode of ['outline','heightmap','texture']) {
    await page.getByRole('button',{name:/^导入地图/}).click();
    await page.getByLabel('导入方式').selectOption(mode);
    await page.getByLabel('地图图片').setInputFiles({name:'map.png',mimeType:'image/png',buffer:Buffer.from(images[mode === 'heightmap' ? 'heightmap' : 'outline'],'base64')});
    if (mode === 'texture') {
      await button('创建世界草稿').click();
      await expect(status).toHaveText('世界草稿已创建，可保存到文件。',{timeout:90_000});
      await expect(button('平面地图')).toBeVisible();
    } else await create();
  }

  await writeFile(old,JSON.stringify({format:1,generator:'civ-atlas-1.8.0',name:'旧版自然世界',seed:24,packs:[],surface:{mode:'random',land:33}}));
  await open(old);
  await expect(page.getByRole('heading',{name:'旧版自然世界'})).toBeVisible();
  await expect(button('手绘')).toHaveAttribute('aria-pressed','true');
  await writeFile(old,JSON.stringify({format:1,generator:'planet-atlas-1',name:'旧版组合世界',seed:24,packs:[],surface:{mode:'random',land:30}}));
  await open(old);
  await expect(page.getByRole('heading',{name:'旧版组合世界'})).toBeVisible();
  await open(resolve('examples/world.json'));
  await expect(page.getByRole('heading',{name:'桌面验证世界'})).toBeVisible();
  await expect(page.locator('.globe canvas')).toBeVisible();
  expect(errors).toEqual([]);
  console.log('PASS: packaged WebView2, project world generator, rewritten rendering, all import modes and old saves.');
} finally {
  await browser?.close();
  if (app.exitCode === null && app.pid) {
    const done = once(app,'exit');
    app.kill();
    await done;
  }
  if (dirname(temporary) === temporaryRoot) {
    await rm(temporary,{recursive:true,force:true,maxRetries:12,retryDelay:250});
  }
}
