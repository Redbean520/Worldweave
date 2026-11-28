import type {ProjectionId} from './natural/projection';

export const mapStyles = [
  {id: 'fantasy', name: '手绘', color: '#b6c4ad'},
  {id: 'satellite', name: '卫星', color: '#28495c'},
  {id: 'geography', name: '地理图', color: '#91b9b9'},
  {id: 'white', name: '白模', color: '#c7dce7'},
] as const;

export const dataLayers = {
  biomes: '生态', elevation: '高程', plates: '板块', temperature: '气温',
  precipitation: '降水', climate: '气候', currents: '洋流',
} as const;

export const contourNames = {elev: '等高线', temp: '等温线', precip: '等降水线'} as const;
export type ContourKind = keyof typeof contourNames;
export type MapBase = typeof mapStyles[number]['id'] | keyof typeof dataLayers;
export type MapGrid = 0 | 10 | 15 | 30;
export interface MapSelection {
  base: MapBase;
  projection: ProjectionId;
}
export interface MapFrame extends MapSelection {
  width: number;
  height: number;
  dpr: number;
  zoom: number;
  x: number;
  y: number;
  scale: number;
  grid: MapGrid;
  contour: ContourKind | null;
}
export type MapRequest =
  | {kind: 'base'; selection: MapSelection}
  | {kind: 'frame'; frame: MapFrame}
  | {kind: 'thumb'; base: MapBase};
