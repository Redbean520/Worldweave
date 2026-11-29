import {chromium, expect} from '@playwright/test';
import {basename, dirname, resolve} from 'node:path';
import {desktopTestDirectory, launchDesktop} from '../support/desktop.mjs';
import {createScreen, enterMenu, openListedWorld, worldsScreen} from '../support/launcher.mjs';

const [mode, value, extra] = process.argv.slice(2);
if (!value || !['--exe', '--browser'].includes(mode)) {
  throw new Error('用法：npm run test:desktop -- --exe <Worldweave.exe> [--world] 或 --browser <URL>');
}

async function exercise(page) {
  await enterMenu(page);
  await page.getByRole('button', {name:'制作信息', exact:true}).click();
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
    expect(basename(exe)).toBe('Worldweave.exe');
    desktop = await launchDesktop(exe, await desktopTestDirectory());
    const {context} = desktop;
    page = desktop.page;
    expect(new URL(page.url()).hostname).toBe('tauri.localhost');
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if ((url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== 'tauri.localhost' && url.hostname !== 'ipc.localhost') {
        external.push(url.href);
        return route.abort();
      }
      return route.continue();
    });
    await expect(page).toHaveTitle('Worldweave · 世衍');
    await exercise(page);
    await expect(page.locator('[data-build-id]')).toHaveText(basename(dirname(exe)));
  } else {
    browser = await chromium.launch({channel:'msedge', headless:true, args:['--enable-unsafe-swiftshader']});
    page = await browser.newPage({viewport:{width:1360,height:850}});
    await page.goto(value);
    await exercise(page);
  }
  if (process.env.ATELIER_FOUNDATION_SCREENSHOT) await page.screenshot({path:process.env.ATELIER_FOUNDATION_SCREENSHOT});
  await page.getByRole('button', {name:'返回 Worldweave'}).click();
  await expect(page.getByRole('heading', {name:'制作信息',exact:true})).toBeVisible();
  await page.getByRole('button', {name:'返回',exact:true}).click();
  await createScreen(page);
  const frame = page.frameLocator('.planet-workspace iframe');
  const sources = page.getByRole('heading', {name:'选择地图来源'});
  await expect(sources).toBeFocused();
  for (const [name, title] of [
    ['图片导入', '上传世界地图'], ['空白手绘', '选择世界大小'],
  ]) {
    await page.getByRole('button', {name, exact:true}).click();
    await expect(frame.locator('#wizTitle')).toHaveText(title);
    await expect(frame.locator('#wizTitle')).toBeVisible();
    await frame.locator('#wizPrev').click();
    await expect(sources).toBeFocused();
  }
  if (extra === '--world') {
    const world = '桌面打包验收';
    await page.getByRole('button', {name:'自然生成', exact:true}).click();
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
    await worldsScreen(page);
    await openListedWorld(page, world);
    await expect(frame.locator('#atlasTitle')).toHaveText(world, {timeout:120_000});
    await expect(frame.locator('[data-topic=compo].on')).toBeVisible();
    console.log('世界目录、保存刷新及重开已通过。');
  }
  expect(external).toEqual([]);
  console.log(`组件样例验收通过（${mode === '--exe' ? '打包 EXE' : '浏览器'}）`);
} finally {
  await browser?.close();
  await desktop?.close();
}
