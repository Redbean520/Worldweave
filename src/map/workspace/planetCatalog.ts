import {useCallback, useEffect, useRef, useState} from 'react';
import type {WorldSource} from '../../ui/WorldSources';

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
    command: PlanetCommand; resolve: (value: unknown) => void; reject: (error: Error) => void; timer: number;
  }>());

  useEffect(() => {
    const origin = location.origin;
    const outstanding = requests.current;
    function receive(event: MessageEvent) {
      const frame = iframe.current?.contentWindow;
      if (!frame || event.source !== frame || event.origin !== origin) return;
      const packet = event.data;
      if (packet?.type === 'atelier:ready') {
        ready.current = true;
        for (const [id, {command}] of outstanding) frame.postMessage({...command,id}, origin);
      } else if (packet?.type === 'atelier:result') {
        const request = outstanding.get(packet.id);
        if (!request) return;
        outstanding.delete(packet.id);
        window.clearTimeout(request.timer);
        if (packet.error) request.reject(new Error(packet.error));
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
      for (const {timer,reject} of outstanding.values()) {
        window.clearTimeout(timer);
        reject(new Error('地图工作区已关闭。'));
      }
      outstanding.clear();
    };
  }, []);

  const request = useCallback(<T = void,>(command: PlanetCommand) => new Promise<T>((resolve, reject) => {
    const id = ++nextId.current;
    const timer = window.setTimeout(() => {
      requests.current.delete(id);
      reject(new Error('地图工作区响应超时，请稍后重试。'));
    }, command.type === 'atelier:import' ? 120_000 : 30_000);
    requests.current.set(id, {command, resolve:value => resolve(value as T), reject, timer});
    if (ready.current) iframe.current?.contentWindow?.postMessage({...command,id}, location.origin);
    else setStarted(true);
  }), []);

  return {iframe, started, request};
}
