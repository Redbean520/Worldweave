import {expect} from '@playwright/test';
import {desktopTestDirectory, launchDesktop} from '../support/desktop.mjs';
import {createScreen, openListedWorld, worldsScreen} from '../support/launcher.mjs';

const [previousExe, newExe] = process.argv.slice(2);
if (!previousExe || !newExe) throw new Error('用法：npm run test:profile -- <WorldAtelier.exe> <Worldweave.exe>');
const directory = await desktopTestDirectory();
const worldName = '跨版本原生存档';
const draftName = '跨版本原生草稿';
let desktop;
let oldSummary;

function workspace(page) {
  return page.frameLocator('iframe[title="星球推演地图工作区"]');
}

async function launch(exe) {
  await desktop?.close();
  desktop = await launchDesktop(exe, directory);
  return desktop.page;
}

async function createSource(page, name) {
  await createScreen(page);
  await page.getByRole('button',{name:name === '程序生成' ? /^(程序生成|自然生成)$/ : name,exact:true}).click();
  return workspace(page);
}

async function summary(frame) {
  return frame.locator('#map').evaluate(() => ({
    size:[app.data.W,app.data.H], rivers:app.data.rivers.offs.length - 1, seed:app.state.seed,
    worldKey:app.worldKey(), history:app.data.info.hasHistory,
  }));
}

async function openExisting(page) {
  await worldsScreen(page);
  await openListedWorld(page, worldName);
  const frame = workspace(page);
  await expect(frame.locator('#worldName')).toHaveText(worldName,{timeout:120_000});
  expect(await summary(frame)).toEqual(oldSummary);
  return frame;
}

try {
  let page = await launch(previousExe);
  let frame = await createSource(page, '程序生成');
  await frame.locator('#wizWorldName').fill(worldName);
  for (let step=0; step<4; step++) await frame.locator('#wizNext').click();
  await frame.locator('.seedin').fill('424242');
  await frame.locator('#wizNext').click();
  await expect(frame.locator('#worldName')).toHaveText(worldName,{timeout:120_000});
  oldSummary = await summary(frame);
  expect(oldSummary).toMatchObject({size:[2176,1088], seed:424242, rivers:1872, history:false});
  await frame.locator('[data-atlas-action=back]').click();

  frame = await createSource(page, '空白手绘');
  await frame.locator('#wizWorldName').fill(draftName);
  await frame.locator('#wizNext').click();
  await expect(frame.locator('#edOverlay')).toBeVisible();
  const area = await frame.locator('#edOverlay').boundingBox();
  await page.mouse.click(area.x + area.width * .4, area.y + area.height * .4);
  await frame.locator('[data-atlas-action=save]').click();
  await expect(frame.locator('#toast')).toContainText('草稿已保存');

  page = await launch(newExe);
  await expect(page).toHaveTitle('Worldweave · 世衍');
  frame = await openExisting(page);
  expect(await frame.locator('#map').evaluate(() => Studio.hasDrafts)).toBe(true);
  await frame.locator('[data-atlas-action=back]').click();
  frame = await createSource(page, '空白手绘');
  await frame.locator('#wizWorldName').fill('新版新增草稿');
  await frame.locator('#wizNext').click();
  await expect(frame.locator('#wizTitle')).toHaveText('生成确认');
  await frame.locator('#wizNext').click();
  await expect(frame.locator('#edOverlay')).toBeVisible();
  await frame.locator('[data-atlas-action=save]').click();
  await expect(frame.locator('#toast')).toContainText('草稿已保存');

  page = await launch(previousExe);
  frame = await openExisting(page);
  const drafts = await frame.locator('#map').evaluate(async () => {
    const listing = await indexedDB.databases();
    const database = listing.find(({name}) => name === 'planet-creation-1');
    if (!database) return [];
    const entries = JSON.parse(localStorage.getItem('planet-creation-list-v1') || '[]');
    const blobs = await new Promise((resolve,reject) => {
      const request = indexedDB.open(database.name, database.version);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction('drafts','readonly');
        const reads = entries.map(({id}) => transaction.objectStore('drafts').get(id));
        transaction.oncomplete = () => { db.close(); resolve(reads.map(read => read.result)); };
        transaction.onerror = () => { db.close(); reject(transaction.error); };
      };
    });
    return Promise.all(blobs.map(async blob => {
      if (!(blob instanceof Blob)) throw new Error('Stored draft is missing');
      let bytes = new Uint8Array(await blob.arrayBuffer());
      if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
        const stream = blob.stream().pipeThrough(new DecompressionStream('gzip'));
        bytes = new Uint8Array(await new Response(stream).arrayBuffer());
      }
      return Creation.validate(Creation.unpack(bytes)).name;
    }));
  });
  expect(drafts).toContain(draftName);
  expect(drafts).toContain('新版新增草稿');
  console.log('PASS: previous / Worldweave / previous with one isolated WebView2 profile, same world and cross-version drafts.');
  if (process.env.WORLDWEAVE_GENERATED_PLANET_ZIP) {
    await frame.locator('#importFile').setInputFiles(process.env.WORLDWEAVE_GENERATED_PLANET_ZIP);
    await expect(frame.locator('#worldName')).toHaveText('世界包回归',{timeout:120_000});
    expect(await summary(frame)).toMatchObject({size:[2176,1088], seed:424242, rivers:1872, history:false});
    console.log('PASS: the previous portable executable imports a Worldweave .planet.zip.');
  }
} finally {
  await desktop?.close();
}
