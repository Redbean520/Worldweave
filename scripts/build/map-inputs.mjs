import {createHash} from 'node:crypto';
import {cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, statSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

export const mapInputsDir = fileURLToPath(new URL('../../.local-deps/', import.meta.url));
const lockPath = new URL('./map-inputs.lock.json', import.meta.url);

export function treeFingerprint(root) {
  const hash = createHash('sha256');
  let files = 0;
  function walk(path, relative = '') {
    const entries = readdirSync(path, {withFileTypes:true});
    entries.sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0);
    for (const entry of entries) {
      const child = join(path, entry.name);
      const name = relative + entry.name;
      if (entry.isDirectory()) walk(child, name + '/');
      else if (entry.isFile()) {
        const digest = createHash('sha256').update(readFileSync(child)).digest('hex');
        hash.update(name + '\0' + digest + '\n');
        files++;
      } else throw new Error('地图输入包含非普通文件：' + child);
    }
  }
  walk(root);
  return {files, sha256:hash.digest('hex')};
}

function verify(path, locked) {
  if (!existsSync(path) || !statSync(path).isDirectory()) throw new Error(
    '缺少地图输入 ' + locked.name + '。使用已获准的原版文件运行 npm run maps:prepare -- <planet-site> <vendor-atlas> <vendor-planet>。'
  );
  const actual = treeFingerprint(path);
  if (actual.sha256 !== locked.sha256 || actual.files !== locked.files) {
    throw new Error('地图输入校验失败：' + locked.name + '，预期 ' + locked.sha256 +
      '，实际 ' + actual.sha256 + '。请保留现有目录并使用已核准的锁定来源。');
  }
}

function main(args) {
  const {inputs} = JSON.parse(readFileSync(lockPath, 'utf8'));
  if (args.length === 1 && args[0] === '--check') {
    for (const entry of inputs) verify(join(mapInputsDir, entry.name), entry);
    return;
  }
  if (args.length !== inputs.length) {
    throw new Error('用法：npm run maps:prepare -- <planet-site> <vendor-atlas> <vendor-planet>');
  }

  const sources = inputs.map((entry, index) => ({entry, source:resolve(args[index]), dest:join(mapInputsDir, entry.name)}));
  for (const {entry, source, dest} of sources) {
    verify(source, entry);
    if (existsSync(dest)) verify(dest, entry);
  }
  mkdirSync(mapInputsDir, {recursive:true});
  for (const {entry, source, dest} of sources) {
    if (existsSync(dest)) continue;
    const pending = mkdtempSync(join(mapInputsDir, '.pending-'));
    cpSync(source, pending, {recursive:true});
    verify(pending, entry);
    renameSync(pending, dest);
  }
  console.log('主地图及两组 JSON 兼容输入已核对版本与 SHA-256。');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
