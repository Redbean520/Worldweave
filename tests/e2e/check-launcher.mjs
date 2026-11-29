import {chromium, expect} from '@playwright/test';
import {mkdir, readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chooseNativeFile, desktopTestDirectory, launchDesktop} from '../support/desktop.mjs';
import {enterMenu, startScreen, worldsScreen} from '../support/launcher.mjs';

const base = process.env.WORLDWEAVE_TEST_URL || 'http://127.0.0.1:1420';
const out = resolve('test-results/launcher');
const [mode, exe] = process.argv.slice(2);
const name = '苍岚洲验收';
const renamed = name + ' · 新名';
const intro = '北部山脉以南是一片沿海平原。';
const baseline = process.env.WORLDWEAVE_BASELINE_PLANET_ZIP;
const errors = [];
let browser, desktop, page;
await mkdir(out,{recursive:true});

try {
  if (mode === '--exe') {
    desktop = await launchDesktop(exe,await desktopTestDirectory());
    page = desktop.page;
  } else {
    browser = await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader']});
    page = await browser.newPage({viewport:{width:1360,height:850}});
    await page.goto(base);
  }
  page.on('pageerror', error => errors.push(error.message));
  const button = name => page.getByRole('button',{name,exact:true});
  const heading = name => page.getByRole('heading',{name,exact:true});
  const workspace = page.frameLocator('iframe[title="星球推演地图工作区"]');
  const wizard = selector => workspace.locator(selector);

  await expect(page).toHaveTitle('Worldweave · 世衍');
  await expect(heading('WORLDWEAVE')).toBeVisible();
  await expect(page.getByText('世界自生，历史自成。',{exact:true})).toBeVisible();
  await expect(page.getByText('Every life a thread. Every age a tapestry.',{exact:true})).toBeVisible();
  await page.screenshot({path:resolve(out, desktop ? 'title-native.png' : 'title.png')});
  await enterMenu(page);
  for (const label of ['继续游戏','开始游戏','世界管理','设置','制作信息','退出游戏']) await expect(button(label)).toBeVisible();
  await expect(page.locator('#ww-recent')).toHaveText('暂无可继续的世界');
  await button('继续游戏').click();
  await expect(page.getByText('没有可继续的世界。请先新建世界或导入现有世界包。')).toBeVisible();
  await page.screenshot({path:resolve(out, desktop ? 'menu-native.png' : 'menu.png')});

  await button('设置').click();
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveCount(6);
  await expect(page.getByRole('tab',{name:'音频',exact:true})).toHaveCount(0);
  await expect(page.locator('.ww-settings')).not.toContainText('尚未接通');
  await page.getByRole('checkbox',{name:'提高菜单对比度'}).check();
  await expect(page.locator('.ww-launcher')).toHaveAttribute('data-contrast','high');
  await page.getByRole('checkbox',{name:'减少菜单动态效果'}).check();
  await expect(page.locator('.ww-launcher')).toHaveAttribute('data-motion','reduced');
  await page.getByRole('tab',{name:'显示',exact:true}).focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('tab',{name:'图形',exact:true})).toBeFocused();
  await page.getByRole('checkbox',{name:'显示菜单地形背景'}).uncheck();
  await expect(page.locator('.ww-launcher')).toHaveAttribute('data-relief','false');
  await page.getByRole('tab',{name:'游戏',exact:true}).click();
  await page.getByRole('checkbox',{name:'启动时直接进入主菜单'}).check();
  await page.reload();
  await expect(button('开始游戏')).toBeVisible();
  await expect(page.locator('.ww-launcher')).toHaveAttribute('data-relief','false');
  await expect(page.locator('.ww-launcher')).toHaveAttribute('data-contrast','high');
  await expect(page.locator('.ww-launcher')).toHaveAttribute('data-motion','reduced');
  await button('设置').click();
  await page.getByRole('tab',{name:'图形',exact:true}).click();
  await page.getByRole('checkbox',{name:'显示菜单地形背景'}).check();
  await page.getByRole('tab',{name:'游戏',exact:true}).click();
  await page.getByRole('checkbox',{name:'启动时直接进入主菜单'}).uncheck();
  await button('返回').click();

  await button('制作信息').click();
  await expect(heading('制作信息')).toBeVisible();
  await expect(heading('第三方许可')).toBeVisible();
  await expect(page.locator('[data-build-id]')).not.toBeEmpty();
  await button('返回').click();

  if (!desktop) {
    await startScreen(page);
    await expect(button('导入旧世界')).toBeVisible();
    await button('读取世界').click();
    await expect(heading('世界管理')).toBeVisible();
    await button('返回').click();
    await startScreen(page);
    await button('新建世界').click();
    await expect(heading('选择地图来源')).toBeFocused();
    for (const source of ['自然生成','图片导入','空白手绘']) await expect(button(source)).toBeVisible();
    await button('自然生成').click();
    await expect(wizard('#wizTitle')).toHaveText('星球与恒星');
    await wizard('#wizWorldName').fill(name);
    await wizard('.seedin').fill('424242');
    await wizard('#atelier-intro').fill(intro);
    await expect(wizard('#wizNext')).toHaveText('高级设置');
    await wizard('[data-act=atelier-review]').click();
    await expect(wizard('.atlas-review')).toContainText(intro);
    await expect(wizard('li[aria-current=step]')).toHaveText('生成确认');
    await wizard('#wizNext').click();
    await expect(wizard('#worldName')).toHaveText(name,{timeout:120_000});
    await wizard('[data-atlas-action=back]').click();
    await expect(heading('世界管理')).toBeVisible();
    await expect(page.locator('.ww-world-facts')).toContainText('424242');
    await expect(page.locator('.ww-world-facts')).toContainText('2176 × 1088');
    await expect(page.locator('.ww-world-facts')).toContainText('自然生成');
    await expect(page.locator('.ww-world-description')).toHaveText(intro);
    await expect(page.locator('.ui-panel .ww-thumbnail img')).toBeVisible({timeout:25_000});
    await button('重命名').click();
    await page.getByRole('dialog').getByLabel('世界名称').fill(renamed);
    await button('保存名称').click();
    await expect(heading(renamed)).toBeVisible();
    await page.screenshot({path:resolve(out,'worlds.png')});

    const exported = page.waitForEvent('download');
    await button('导出').click();
    const file = await exported;
    expect(file.suggestedFilename()).toBe(renamed + '.planet.zip');
    const saved = resolve(out,'management.planet.zip');
    await file.saveAs(saved);
    const copied = page.waitForEvent('download');
    await button('复制为世界包').click();
    expect((await copied).suggestedFilename()).toBe(renamed + '（副本）.planet.zip');

    await page.reload();
    await enterMenu(page);
    await expect(page.locator('#ww-recent')).toHaveText(renamed);
    await button('继续游戏').click();
    await expect(wizard('#worldName')).toHaveText(renamed,{timeout:120_000});
    await wizard('[data-atlas-action=back]').click();
    await worldsScreen(page);
    await button('删除').click();
    await button('取消').click();
    await expect(heading(renamed)).toBeVisible();
    await button('删除').click();
    await button('确认删除').click();
    await expect(page.getByText('还没有世界',{exact:true})).toBeVisible();
    const chooser = page.waitForEvent('filechooser');
    await button('导入世界包').click();
    await (await chooser).setFiles(saved);
    await expect(wizard('#worldName')).toHaveText(renamed,{timeout:120_000});
    await expect(wizard('#progress')).toBeHidden({timeout:120_000});
    await wizard('[data-atlas-action=back]').click();
    await expect(page.locator('.ww-world-facts')).toContainText('世界包导入');
    await button('返回').click();

    await page.setViewportSize({width:390,height:844});
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.screenshot({path:resolve(out,'menu-mobile.png')});
    await page.setViewportSize({width:1360,height:850});
    await startScreen(page);
    const legacy = page.waitForEvent('filechooser');
    await button('导入旧世界').click();
    await (await legacy).setFiles(resolve('tests/fixtures/world.json'));
    await expect(heading('桌面验证世界')).toBeVisible();
    await page.getByText('本地内容包',{exact:true}).click();
    await button('停用').click();
    await button('返回主界面').click();
    await button('返回').click();
  } else if (baseline) {
    await worldsScreen(page);
    await button('导入世界包').click();
    await chooseNativeFile(desktop.pid,resolve(baseline));
    await expect(wizard('#worldName')).toHaveText('WF-001A 兼容基线',{timeout:120_000});
    await expect(wizard('#progress')).toBeHidden({timeout:120_000});
    await wizard('[data-atlas-action=back]').click();
    await expect(heading('世界管理')).toBeVisible();
    await button('导出').click();
    const saved = resolve(await desktopTestDirectory(),'native-world.planet.zip');
    await chooseNativeFile(desktop.pid,saved);
    await expect(page.getByText('世界包已导出。',{exact:true})).toBeVisible();
    expect((await readFile(saved)).subarray(0,2).toString()).toBe('PK');
    await button('返回').click();
    console.log('PASS: real Tauri .planet.zip file dialogs and archive output.');
  }

  await button('退出游戏').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  if (!desktop) await expect(page.getByRole('dialog')).toContainText('旧版世界有未保存的配色包变更');
  await button('取消').click();
  await expect(button('退出游戏')).toBeVisible();
  await button('退出游戏').click();
  await button(desktop ? '确认退出' : '确认返回').click();
  if (desktop) await expect.poll(desktop.exited,{timeout:20_000}).toBe(true);
  else await expect(button('进入游戏')).toBeVisible();
  expect(errors).toEqual([]);
  console.log(desktop ? 'PASS: native title, settings persistence, credits, confirmed Tauri process exit.' :
    'PASS: title, menus, honest persisted settings, natural wizard, real catalogue CRUD, package copy/import, and browser exit fallback.');
} finally {
  await desktop?.close();
  await browser?.close();
}
