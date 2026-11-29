import {spawnSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, rmdirSync} from 'node:fs';
import {delimiter, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

if (process.platform !== 'win32') throw new Error('免安装版 EXE 需要在 Windows 上构建。');

const root = fileURLToPath(new URL('../../', import.meta.url));
const buildId = new Date().toISOString().replace(/[-:.]/g, '');
const target = resolve(root, process.env.CARGO_TARGET_DIR || 'src-tauri/target/portable');
const cli = join(root, 'node_modules', '@tauri-apps', 'cli', 'tauri.js');
const localSettings = join(root, 'node_modules', '.cache', 'atelier-native', 'build-env.json');
const local = existsSync(localSettings) ? JSON.parse(readFileSync(localSettings, 'utf8')) : undefined;
const env = {...process.env, ...local?.variables, CARGO_TARGET_DIR:target, VITE_WORLDWEAVE_BUILD_ID:buildId};
if (local?.pathEntries) {
  const pathKey = Object.keys(env).find(key => key.toLowerCase() === 'path') || 'Path';
  env[pathKey] = [...local.pathEntries, env[pathKey]].filter(Boolean).join(delimiter);
}
const result = spawnSync(process.execPath, [cli, 'build', '--no-bundle', '--ci'], {
  cwd:root, stdio:'inherit', env,
});

if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);

const releaseRoot = resolve(root, process.env.WORLDWEAVE_RELEASE_DIR || '../releases');
const folder = join(releaseRoot, 'windows', 'current');
mkdirSync(folder, {recursive:true});
const exe = join(folder, 'Worldweave.exe');
const pending = mkdtempSync(join(folder, '.portable-'));
const staged = join(pending, 'Worldweave.exe');
try {
  copyFileSync(join(target, 'release', 'app.exe'), staged);
  renameSync(staged, exe);
} finally {
  rmSync(staged, {force:true});
  rmdirSync(pending);
}
console.log(`构建号 ${buildId}\n${exe}`);
