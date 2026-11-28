import {chromium, expect} from '@playwright/test';
import {spawn} from 'node:child_process';
import {copyFile, mkdtemp} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {basename, dirname, join, resolve} from 'node:path';

const [mode, value, extra] = process.argv.slice(2);
if (!value || !['--exe', '--browser'].includes(mode)) {
  throw new Error('用法：node scripts/check-foundation.mjs --exe <WorldAtelier.exe> [--world] 或 --browser <URL>');
}

async function exercise(page) {
  await page.getByRole('button', {name:'组件样例', exact:true}).click();
  await expect(page.getByRole('heading', {name:'桌面界面组件'})).toBeFocused();
  await expect(page.getByRole('button', {name:'暂不可用'})).toBeDisabled();
  await page.getByRole('button', {name:'应用设置'}).click();
  const name = page.getByRole('textbox', {name:'世界名称'});
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await name.fill('青岚洲');
  await page.getByRole('combobox', {name:'地图来源'}).selectOption('import');
  await page.getByRole('button', {name:'应用设置'}).click();
  await expect(page.getByText('世界名称为 青岚洲。')).toBeVisible();
  const selectedTab = page.getByRole('tab', {selected:true});
  await selectedTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(selectedTab).toHaveText('加载');
  await page.keyboard.press('ArrowRight');
  await expect(selectedTab).toHaveText('空白');
  await page.keyboard.press('End');
  await expect(page.getByRole('alert')).toContainText('无法读取地图');
  const trigger = page.getByRole('button', {name:'打开确认窗口'});
  await trigger.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByRole('button', {name:'确认', exact:true}).click();
  await expect(page.getByText('已确认', {exact:true})).toBeVisible();
}

let desktop;
let browser;
const external = [];
try {
  let page;
  if (mode === '--exe') {
    const exe = resolve(value);
    const cwd = await mkdtemp(join(tmpdir(), 'atelier-portable-check-'));
    const copy = join(cwd, basename(exe));
    await copyFile(exe, copy);
    const server = createServer();
    await new Promise(ready => server.listen(0, '127.0.0.1', ready));
    const {port} = server.address();
    await new Promise(done => server.close(done));
    const endpoint = `http://127.0.0.1:${port}`;
    desktop = spawn(copy, [], {cwd, windowsHide:true, stdio:'ignore', env:{...process.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port}`,
      WEBVIEW2_USER_DATA_FOLDER:join(cwd, 'profile'),
    }});
    const started = new Promise((resolve, reject) => {
      desktop.once('spawn', resolve);
      desktop.once('error', reject);
    });
    await started;
    await expect.poll(async () => {
      try { return (await fetch(`${endpoint}/json/version`)).ok; } catch { return false; }
    }, {timeout:25_000}).toBe(true);
    browser = await chromium.connectOverCDP(endpoint);
    const context = browser.contexts()[0];
    page = context.pages()[0] ?? await context.waitForEvent('page');
    await page.waitForLoadState();
    expect(new URL(page.url()).hostname).toBe('tauri.localhost');
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if ((url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== 'tauri.localhost' && url.hostname !== 'ipc.localhost') {
        external.push(url.href);
        return route.abort();
      }
      return route.continue();
    });
    await exercise(page);
    await expect(page.locator('[data-build-id]')).toHaveText(basename(dirname(exe)));
  } else {
    browser = await chromium.launch({channel:'msedge', headless:true, args:['--enable-unsafe-swiftshader']});
    page = await browser.newPage({viewport:{width:1360,height:850}});
    await page.goto(value);
    await exercise(page);
  }
  if (process.env.ATELIER_FOUNDATION_SCREENSHOT) await page.screenshot({path:process.env.ATELIER_FOUNDATION_SCREENSHOT});
  await page.getByRole('button', {name:'返回世界工作台'}).click();
  await expect(page.getByRole('button', {name:'读取世界'})).toBeVisible();
  await page.getByRole('button', {name:'创建世界', exact:true}).click();
  const frame = page.frameLocator('.planet-workspace iframe');
  const sources = page.getByRole('heading', {name:'选择地图来源'});
  await expect(sources).toBeFocused();
  for (const [name, title] of [
    ['导入图片', '上传世界地图'], ['空白手绘', '选择世界大小'],
  ]) {
    await page.getByRole('button', {name, exact:true}).click();
    await expect(frame.locator('#wizTitle')).toHaveText(title);
    await expect(frame.locator('#wizTitle')).toBeVisible();
    await frame.locator('#wizPrev').click();
    await expect(sources).toBeFocused();
  }
  if (extra === '--world') {
    const world = '桌面打包验收';
    await page.getByRole('button', {name:'程序生成', exact:true}).click();
    await frame.locator('#wizWorldName').fill(world);
    await expect(frame.locator('#wizTitle')).toHaveText('星球与恒星');
    for (let step = 0; step < 4; step++) await frame.locator('#wizNext').click();
    await frame.locator('.seedin').fill('424242');
    await frame.locator('#wizNext').click();
    await expect(frame.locator('#atlasTitle')).toHaveText(world, {timeout:120_000});
    await frame.locator('[data-atlas-action=back]').click();
    const saved = page.getByRole('button', {name:`打开地图：${world}`, exact:true});
    await expect(saved).toBeVisible();
    if (process.env.ATELIER_WORLD_HOME_SCREENSHOT) await page.screenshot({path:process.env.ATELIER_WORLD_HOME_SCREENSHOT});
    await saved.click();
    await expect(frame.locator('#atlasTitle')).toHaveText(world);
    await page.reload();
    await saved.click();
    await expect(frame.locator('#atlasTitle')).toHaveText(world, {timeout:120_000});
    await expect(frame.locator('[data-topic=compo].on')).toBeVisible();
    console.log('世界目录、保存刷新及重开已通过。');
  }
  expect(external).toEqual([]);
  console.log(`组件样例验收通过（${mode === '--exe' ? '打包 EXE' : '浏览器'}）`);
} finally {
  await browser?.close();
  desktop?.kill();
}
