import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {WorldSource} from '../../ui/WorldSources';
import {createMapAccess, MapAccessError, type MapCommand} from './mapAccess';

export interface PlanetCatalogEntry {
  key: string;
  name: string;
  updated?: number;
  created?: number;
  visited?: number;
  seed?: number;
  source?: 'procedural' | 'upload' | 'blank' | 'package' | 'edited';
  description?: string;
  dimensions?: [number, number];
  thumb?: string;
  available: boolean;
}

export type PlanetCommand =
  | {type:'atelier:catalog' | 'atelier:library' | 'atelier:can-leave'}
  | {type:'atelier:create'; source:WorldSource}
  | {type:'atelier:import'; file:File}
  | {type:'atelier:open' | 'atelier:delete' | 'atelier:export'; key:string}
  | {type:'atelier:rename'; key:string; name:string};

export function usePlanetWorkspace({onCatalogChange, onBack, onSources}: {
  onCatalogChange: () => void; onBack: () => void; onSources: () => void;
}) {
  const [started, setStarted] = useState(false);
  const iframe = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  const nextId = useRef(0);
  const requests = useRef(new Map<number, {
    command: PlanetCommand | MapCommand; resolve: (value: unknown) => void; reject: (error: Error) => void; timer: number;
  }>());

  useEffect(() => {
    const origin = location.origin;
    const outstanding = requests.current;
    function receive(event: MessageEvent) {
      const frame = iframe.current?.contentWindow;
      if (!frame || event.source !== frame || event.origin !== origin) return;
      const packet = event.data;
      if (packet?.type === 'atelier:ready') {
        if (ready.current) {
          for (const [id, request] of outstanding) {
            outstanding.delete(id);
            window.clearTimeout(request.timer);
            request.reject(new MapAccessError('workspace-reloaded', '地图工作区已重新加载。'));
          }
        }
        ready.current = true;
        for (const [id, {command}] of outstanding) frame.postMessage({...command,id}, origin);
      } else if (packet?.type === 'atelier:map-changed') {
        for (const [id, request] of outstanding) {
          if (request.command.type !== 'atelier:map-query') continue;
          outstanding.delete(id);
          window.clearTimeout(request.timer);
          request.reject(new MapAccessError('map-changed', '地图已切换。'));
        }
      } else if (packet?.type === 'atelier:result') {
        const request = outstanding.get(packet.id);
        if (!request) return;
        outstanding.delete(packet.id);
        window.clearTimeout(request.timer);
        if (packet.error) request.reject(request.command.type === 'atelier:map-query'
          ? new MapAccessError(packet.errorCode || 'workspace-error', packet.error)
          : new Error(packet.error));
        else request.resolve(packet.value);
      } else if (packet?.type === 'atelier:catalog-changed') onCatalogChange();
      else if (packet?.type === 'atelier:back') onBack();
      else if (packet?.type === 'atelier:show-sources') onSources();
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [onBack, onCatalogChange, onSources]);

  useEffect(() => {
    const outstanding = requests.current;
    return () => {
      for (const {timer,reject,command} of outstanding.values()) {
        window.clearTimeout(timer);
        reject(command.type === 'atelier:map-query'
          ? new MapAccessError('workspace-closed', '地图工作区已关闭。')
          : new Error('地图工作区已关闭。'));
      }
      outstanding.clear();
    };
  }, []);

  const request = useCallback(<T = void,>(command: PlanetCommand | MapCommand) => new Promise<T>((resolve, reject) => {
    const id = ++nextId.current;
    const timer = window.setTimeout(() => {
      requests.current.delete(id);
      const message = '地图工作区响应超时，请稍后重试。';
      reject(command.type === 'atelier:map-query' ? new MapAccessError('timeout', message) : new Error(message));
    }, command.type === 'atelier:import' ? 120_000 : command.type === 'atelier:map-query' ? 15_000 : 30_000);
    requests.current.set(id, {command, resolve:value => resolve(value as T), reject, timer});
    if (ready.current) iframe.current?.contentWindow?.postMessage({...command,id}, location.origin);
    else setStarted(true);
  }), []);

  const map = useMemo(() => createMapAccess(request), [request]);
  return {iframe, started, request, map};
}
