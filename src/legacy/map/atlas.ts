import type {WorldState} from '../world/world';
import type {MapRequest} from './mapTypes';

export interface AtlasPreview {
  globe: ImageBitmap;
  map: ImageBitmap;
  longitude: number;
  worldWidth: number;
  cells?: number;
  renderMap(request: MapRequest): Promise<ImageBitmap>;
  dispose(): void;
}

export interface GenerationProgress {
  stage: string;
  progress: number;
}

export function generateAtlas(world: WorldState, onProgress: (update: GenerationProgress) => void) {
  return new Promise<AtlasPreview>((resolve, reject) => {
    const worker = new Worker(new URL('./atlas.worker.ts', import.meta.url), {type: 'module'});
    const pending = new Map<number, {resolve: (bitmap: ImageBitmap) => void; reject: (error: Error) => void}>();
    let nextId = 0;
    let terminal: Error | undefined;
    function fail(message: string) {
      if (terminal) return;
      terminal = new Error(message);
      worker.terminate();
      for (const task of pending.values()) task.reject(terminal);
      pending.clear();
      reject(terminal);
    }

    worker.onerror = event => fail(event.message || '星球生成线程启动失败');
    worker.onmessageerror = () => fail('无法读取星球生成结果');
    worker.onmessage = ({data}) => {
      if (typeof data.id === 'number') {
        const task = pending.get(data.id);
        pending.delete(data.id);
        if (!task) data.bitmap?.close();
        else if (data.error) task.reject(new Error(data.error));
        else task.resolve(data.bitmap);
        return;
      }
      if (data.stage) {
        onProgress(data);
        return;
      }
      if (data.error) {
        fail(data.error);
        return;
      }
      try {
        resolve({
          globe: data.globe,
          map: data.map,
          longitude: data.longitude,
          worldWidth: data.worldWidth,
          cells: data.cells,
          renderMap(request) {
            return new Promise((resolveMap, rejectMap) => {
              if (terminal) {
                rejectMap(terminal);
                return;
              }
              const id = ++nextId;
              pending.set(id, {resolve: resolveMap, reject: rejectMap});
              worker.postMessage({id, request});
            });
          },
          dispose() {
            fail('地图已经关闭。');
            data.map.close();
            data.globe.close();
          },
        });
      } catch (error) {
        data.map?.close();
        data.globe?.close();
        fail(String(error));
      }
    };
    worker.postMessage({world});
  });
}
