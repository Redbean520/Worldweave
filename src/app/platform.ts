import {isTauri} from '@tauri-apps/api/core';
import {open, save} from '@tauri-apps/plugin-dialog';
import {readFile, readTextFile, writeFile, writeTextFile} from '@tauri-apps/plugin-fs';
import {MAX_EMBEDDED_MAP_LENGTH} from '../legacy/world/world';

export const desktop = isTauri();
const MAX_WORLD_FILE_LENGTH = MAX_EMBEDDED_MAP_LENGTH + 32_000;
const jsonFilter = {name:'JSON 世界文件', extensions:['json']};
const planetFilter = {name:'星球世界包', extensions:['zip']};

function pickFile(accept: string): Promise<File | null> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.hidden = true;
    function finish(file: File | null) {
      input.remove();
      resolve(file);
    }
    input.addEventListener('change', () => finish(input.files?.[0] ?? null), {once:true});
    input.addEventListener('cancel', () => finish(null), {once:true});
    document.body.append(input);
    input.click();
  });
}

export async function readJson() {
  let text: string;
  if (desktop) {
    const path = await open({multiple:false, filters:[jsonFilter]});
    if (!path) return null;
    text = await readTextFile(path);
  } else {
    const file = await pickFile('.json,application/json');
    if (!file) return null;
    if (file.size > MAX_WORLD_FILE_LENGTH * 3) throw new Error('文件超过世界存档的大小上限');
    text = await file.text();
  }
  if (text.length > MAX_WORLD_FILE_LENGTH) throw new Error('文件超过世界存档的大小上限');
  return text;
}

export async function readPlanetPackage() {
  if (!desktop) return pickFile('.planet.zip,.zip,application/zip');
  const path = await open({multiple:false, filters:[planetFilter]});
  if (!path) return null;
  const filename = path.split(/[\\/]/).at(-1) || 'world.planet.zip';
  // Pass the same bytes and file type that enter the engine's browser import.
  const bytes = Uint8Array.from(await readFile(path));
  return new File([bytes], filename, {type:'application/zip'});
}

function safeFilename(name: string) {
  return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '') || 'world';
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function saveJson(text: string, name = 'world') {
  const filename = safeFilename(name) + '.json';
  if (desktop) {
    const path = await save({defaultPath:filename, filters:[jsonFilter]});
    if (!path) return false;
    await writeTextFile(path, text);
  } else download(new Blob([text], {type:'application/json'}), filename);
  return true;
}

export async function savePlanetPackage(blob: Blob, name: string) {
  const filename = safeFilename(name) + '.planet.zip';
  if (desktop) {
    const path = await save({defaultPath:filename, filters:[planetFilter]});
    if (!path) return false;
    await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
  } else download(blob, filename);
  return true;
}
