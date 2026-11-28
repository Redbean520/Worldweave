import {isTauri} from '@tauri-apps/api/core';
import {open, save} from '@tauri-apps/plugin-dialog';
import {readTextFile, writeTextFile} from '@tauri-apps/plugin-fs';
import {MAX_EMBEDDED_MAP_LENGTH} from '../legacy/world/world';

export const desktop = isTauri();
const MAX_WORLD_FILE_LENGTH = MAX_EMBEDDED_MAP_LENGTH + 32_000;

function pickJson(): Promise<File | null> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.hidden = true;
    function finish(file: File | null) {
      input.remove();
      resolve(file);
    }
    input.addEventListener('change', () => finish(input.files?.[0] ?? null), {once: true});
    input.addEventListener('cancel', () => finish(null), {once: true});
    document.body.append(input);
    input.click();
  });
}

export async function readJson() {
  let text: string;
  if (desktop) {
    const path = await open({multiple:false, filters:[{name:'JSON 文件', extensions:['json']}]});
    if (!path) return null;
    text = await readTextFile(path);
  } else {
    const file = await pickJson();
    if (!file) return null;
    if (file.size > MAX_WORLD_FILE_LENGTH * 3) throw new Error('文件超过世界存档的大小上限');
    text = await file.text();
  }
  if (text.length > MAX_WORLD_FILE_LENGTH) throw new Error('文件超过世界存档的大小上限');
  return text;
}

export async function saveJson(text: string, name = 'world') {
  const filename = (name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '') || 'world') + '.json';
  if (desktop) {
    const path = await save({defaultPath: filename, filters:[{name:'世界存档', extensions:['json']}]});
    if (!path) return false;
    await writeTextFile(path, text);
  } else {
    const url = URL.createObjectURL(new Blob([text], {type:'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return true;
}
