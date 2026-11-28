export interface PlanetCatalogEntry {
  key: string;
  name: string;
  updated: number;
  summary?: string;
  thumb?: string;
}

declare global {
  interface Window {
    WorldStore?: {catalog(): Promise<PlanetCatalogEntry[]>};
  }
}

export async function readPlanetCatalog() {
  if (!window.WorldStore) {
    const script = new URL('./planet/engine/app/world-store.js', document.baseURI).href;
    await import(/* @vite-ignore */ script);
  }
  if (!window.WorldStore) throw new Error('世界目录未能加载。');
  return window.WorldStore.catalog();
}
