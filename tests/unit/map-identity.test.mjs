import {expect, test} from 'vitest';
import '../../src/map/workspace/map-query.js';

const maps = globalThis.WorldweaveMapQuery;
const spec = maps.grid(1088, 544, 6371);

test('independent worlds and replacement maps have independent IDs', () => {
  const a = maps.nextIdentity(undefined, spec);
  const b = maps.nextIdentity(undefined, spec);
  expect(a.worldId).not.toBe(b.worldId);
  expect(a.mapId).not.toBe(b.mapId);
  expect(maps.nextIdentity(a, spec)).toEqual(a);
  for (const replaced of [
    maps.nextIdentity(a, spec, true),
    maps.nextIdentity(a, maps.grid(544, 272, spec.radiusKm)),
    maps.nextIdentity(a, maps.grid(spec.width, spec.height, 6200)),
  ]) {
    expect(replaced.worldId).toBe(a.worldId);
    expect(replaced.mapId).not.toBe(a.mapId);
  }
  expect(maps.readIdentity(JSON.parse(JSON.stringify(a)))).toEqual(a);
  expect(() => maps.readIdentity({...a, mapId:'broken'})).toThrow();
  expect(() => maps.readIdentity({...a, grid:{...spec, width:0}})).toThrow();
});

test('legacy identity persists across settings serialization and includes actual edit assets', async () => {
  const state = {seed:424242, terrainInput:{asset:{hash:'source'}}, creation:{pack:{hash:'draft'}}};
  const a = await maps.legacyIdentity('1.5.1', 'old catalog key', state, spec);
  expect(a.worldId).not.toEqual(a.mapId);
  expect(maps.readIdentity(a)).toEqual(a);
  expect(await maps.legacyIdentity('1.5.1', 'old catalog key', JSON.parse(JSON.stringify(state)), spec)).toEqual(a);
  const edited = {...state, creation:{pack:{hash:'other draft'}}};
  const b = await maps.legacyIdentity('1.5.1', 'old catalog key', edited, spec);
  expect(b.worldId).not.toBe(a.worldId);
  expect(b.mapId).not.toBe(a.mapId);
});
