import {expect} from '@playwright/test';

const button = (page, name) => page.getByRole('button', {name,exact:true});

export async function enterMenu(page) {
  const enter = button(page,'进入游戏');
  const menu = button(page,'开始游戏');
  const former = button(page,'创建世界');
  await expect(enter.or(menu).or(former).first()).toBeVisible();
  if (await enter.isVisible()) await enter.click();
  return await menu.isVisible();
}

export async function startScreen(page) {
  if (await button(page,'开始游戏').isVisible()) await button(page,'开始游戏').click();
}

export async function createScreen(page) {
  if (await button(page,'新建世界').isVisible()) return button(page,'新建世界').click();
  const modern = await enterMenu(page);
  if (!modern) return button(page,'创建世界').click();
  await startScreen(page);
  await button(page,'新建世界').click();
}

export async function worldsScreen(page) {
  if (await page.getByRole('heading',{name:'世界管理',exact:true}).isVisible()) return;
  if (await enterMenu(page)) await button(page,'世界管理').click();
}

export async function openListedWorld(page, name) {
  const open = button(page,'打开地图：' + name);
  const list = page.getByRole('list',{name:'本机世界'});
  if (await list.isVisible()) await list.getByRole('button').filter({hasText:name}).click();
  await open.click();
}

export async function legacyButton(page) {
  const direct = button(page,'读取世界');
  if (await page.getByRole('heading',{name:'旧版世界',exact:true}).isVisible()) return direct;
  if (await enterMenu(page)) {
    await startScreen(page);
    return button(page,'导入旧世界');
  }
  return direct;
}
