import {chromium, expect} from '@playwright/test';
import {execFile, spawn} from 'node:child_process';
import {once} from 'node:events';
import {constants, copyFile, mkdtemp, rm} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {basename, join, resolve} from 'node:path';
import {promisify} from 'node:util';

export async function chooseNativeFile(pid, filename) {
  await promisify(execFile)('pwsh.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File','tests/support/fill-dialog.ps1',
    '-FilePath',filename,'-ProcessId',String(pid)],{windowsHide:true});
}

export function desktopTestDirectory() {
  return mkdtemp(join(tmpdir(), 'worldweave-desktop-check-'));
}

export async function launchDesktop(exe, cwd, profile = join(cwd, 'profile')) {
  const source = resolve(exe);
  const copy = join(cwd, basename(source));
  const listener = createServer();
  await new Promise(ready => listener.listen(0, '127.0.0.1', ready));
  const {port} = listener.address();
  await new Promise(done => listener.close(done));
  const endpoint = 'http://127.0.0.1:' + port;
  await copyFile(source, copy, constants.COPYFILE_EXCL);
  const processHandle = spawn(copy, [], {cwd, windowsHide:true, stdio:'ignore', env:{
    ...process.env,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port=' + port,
    WEBVIEW2_USER_DATA_FOLDER:profile,
  }});
  let browser;
  let closed = false;
  async function close() {
    if (closed) return;
    closed = true;
    try {
      await browser?.close();
    } finally {
      if (processHandle.exitCode === null && processHandle.pid && processHandle.signalCode === null) {
        const closedProcess = once(processHandle, 'exit');
        processHandle.kill();
        await closedProcess;
      }
      await rm(copy, {force:true});
    }
  }
  try {
    await once(processHandle, 'spawn');
    await expect.poll(async () => {
      try { return (await fetch(endpoint + '/json/version')).ok; } catch { return false; }
    }, {timeout:25_000}).toBe(true);
    browser = await chromium.connectOverCDP(endpoint);
    const context = browser.contexts()[0];
    const isApp = page => new URL(page.url()).hostname === 'tauri.localhost';
    await expect.poll(() => context.pages().some(isApp), {timeout:25_000}).toBe(true);
    const page = context.pages().find(isApp);
    await page.waitForLoadState('domcontentloaded');
    await expect(page.getByRole('button', {name:/^(读取世界|进入游戏|开始游戏)$/}).first()).toBeVisible();
    const exited = () => processHandle.exitCode !== null || processHandle.signalCode !== null;
    return {page, context, pid:processHandle.pid, close, exited};
  } catch (error) {
    await close();
    throw error;
  }
}
