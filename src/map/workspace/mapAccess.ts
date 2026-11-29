export interface MapSnapshot {
  readonly worldId: string;
  readonly mapId: string;
  readonly revision: string;
}

export interface GridSpecification {
  readonly kind: 'equirectangular-half-v1';
  readonly width: number;
  readonly height: number;
  readonly radiusKm: number;
}

export interface MapMetadata extends MapSnapshot {
  readonly grid: GridSpecification;
  readonly seed: number;
}

export interface CellRef extends MapSnapshot {
  readonly cellId: string;
}

export interface GeographicPosition {
  readonly longitude: number;
  readonly latitude: number;
}

export interface CellGeography {
  readonly cell: CellRef;
  readonly position: GeographicPosition;
  readonly elevationM: number | null;
  readonly surface: 'land' | 'lake' | 'ocean';
  readonly lakeDepthM: number | null;
  readonly temperatureC: number | null;
  readonly precipitationMmPerYear: number | null;
  readonly koppen: string | null;
  readonly biome: string | null;
  readonly vegetationCover: number | null;
  readonly flowM3s: number | null;
  readonly basin: number | null;
  readonly river: boolean;
  readonly agriculturePotential: number | null;
  readonly habitability: number | null;
}

export interface CellSpatialInfo {
  readonly center: GeographicPosition;
  readonly bounds: {readonly west: number; readonly north: number; readonly east: number; readonly south: number};
  readonly areaKm2: number;
}

export interface MapCapabilities {
  readonly fields: readonly Exclude<keyof CellGeography, 'cell' | 'position'>[];
  readonly maxBatchSize: number;
}

export type RevisionStatus = 'valid' | 'wrong-world' | 'wrong-map' | 'stale-revision';
export type CellStatus = RevisionStatus | 'invalid-cell';

type Operations = {
  metadata: [unknown, MapMetadata];
  locate: [{position: GeographicPosition}, CellRef];
  position: [{cell: CellRef}, GeographicPosition];
  cell: [{cell: CellRef}, CellGeography];
  cells: [{cells: readonly CellRef[]}, readonly CellGeography[]];
  neighbors: [{cell: CellRef}, readonly CellRef[]];
  distance: [{from: CellRef; to: CellRef}, number];
  spatial: [{cell: CellRef}, CellSpatialInfo];
  validate: [{cell: CellRef}, CellStatus];
  revision: [{snapshot: MapSnapshot}, RevisionStatus];
  capabilities: [unknown, MapCapabilities];
};

export type MapQuery = {[K in keyof Operations]: {op: K} & Operations[K][0]}[keyof Operations];
export type MapCommand = {type: 'atelier:map-query'; query: MapQuery};

export class MapAccessError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'MapAccessError';
  }
}

export function createMapAccess(request: <T>(command: MapCommand) => Promise<T>) {
  const run = <Q extends MapQuery>(query: Q) =>
    request<Operations[Q['op']][1]>({type: 'atelier:map-query', query});
  return {
    getMetadata: () => run({op: 'metadata'}),
    locate: (position: GeographicPosition) => run({op: 'locate', position}),
    getPosition: (cell: CellRef) => run({op: 'position', cell}),
    getCell: (cell: CellRef) => run({op: 'cell', cell}),
    getCells: (cells: readonly CellRef[]) => run({op: 'cells', cells}),
    getNeighbors: (cell: CellRef) => run({op: 'neighbors', cell}),
    getDistanceKm: (from: CellRef, to: CellRef) => run({op: 'distance', from, to}),
    getSpatialInfo: (cell: CellRef) => run({op: 'spatial', cell}),
    validateCell: (cell: CellRef) => run({op: 'validate', cell}),
    getRevisionStatus: (snapshot: MapSnapshot) => run({op: 'revision', snapshot}),
    getCapabilities: () => run({op: 'capabilities'}),
  };
}

export type MapAccess = ReturnType<typeof createMapAccess>;
