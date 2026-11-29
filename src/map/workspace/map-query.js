/* Shared by the workspace iframe and its existing classic Worker. */
(() => {
  const kind = 'equirectangular-half-v1';
  const maxBatchSize = 1024;
  const timeoutMs = 10_000;
  const revisions = new WeakMap();
  const fields = Object.freeze([
    'elevationM', 'surface', 'lakeDepthM', 'temperatureC', 'precipitationMmPerYear',
    'koppen', 'biome', 'vegetationCover', 'flowM3s', 'basin', 'river',
    'agriculturePotential', 'habitability',
  ]);

  function fail(code, message) {
    throw Object.assign(new Error(message), {code});
  }

  const grid = (width, height, radiusKm) => ({kind, width, height, radiusKm});
  const sameGrid = (a, b) => a.kind === b.kind && a.width === b.width &&
    a.height === b.height && a.radiusKm === b.radiusKm;
  const validId = id => typeof id === 'string' &&
    /^(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|legacy-[0-9a-f]{64})$/.test(id);
  const validGrid = g => g?.kind === kind && Number.isSafeInteger(g.width) && g.width > 0 &&
    Number.isSafeInteger(g.height) && g.height > 0 && Number.isFinite(g.radiusKm) && g.radiusKm > 0;

  function readIdentity(value) {
    if (value === undefined) return undefined;
    if (value?.version !== 1 || !validId(value.worldId) || !validId(value.mapId) || !validGrid(value.grid)) {
      fail('invalid-identity', '世界包的地图身份无效。');
    }
    const {width, height, radiusKm} = value.grid;
    return {version:1, worldId:value.worldId, mapId:value.mapId, grid:grid(width, height, radiusKm)};
  }

  async function digest(bytes) {
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  }
  const hashText = value => digest(new TextEncoder().encode(JSON.stringify(value)));

  async function legacyIdentity(engine, key, state, spec) {
    // Config.encode does not cover imported images or authored geographical edits.
    const recipe = [engine, key, state.terrainInput?.asset?.hash,
      state.terrainInput?.source?.asset?.hash, state.creation?.pack?.hash, state.humanEdit?.pack?.hash, spec];
    const worldId = 'legacy-' + await hashText(['world', recipe]);
    const mapId = 'legacy-' + await hashText(['map', recipe]);
    return {version:1, worldId, mapId, grid:spec};
  }
  function nextIdentity(previous, spec, replaceMap = false) {
    return {
      version:1,
      worldId:previous?.worldId ?? crypto.randomUUID(),
      mapId:previous && !replaceMap && sameGrid(previous.grid, spec) ? previous.mapId : crypto.randomUUID(),
      grid:spec,
    };
  }

  // Use the same world-to-geographic projection for the probe and the spatial API.
  const positionAt = (x, y, width, height) => ({
    longitude:x / width * 360 - 180, latitude:90 - y / height * 180,
  });
  function locate(position, {width, height}) {
    const {longitude, latitude} = position ?? {};
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      fail('invalid-position', '经度须为有限数，纬度须在 -90 至 90 度之间。');
    }
    const lon = longitude % 360;
    const x = (lon < -180 ? lon + 360 : lon >= 180 ? lon - 360 : lon) + 180;
    return [Math.min(width - 1, Math.floor(x / 360 * width)),
      Math.min(height - 1, Math.floor((90 - latitude) / 180 * height))];
  }

  function revisionOf(world, spec) {
    let revision = revisions.get(world);
    if (!revision) {
      revision = (async () => {
        const {P, Cl, Hy, potential} = world;
        const hashes = [];
        for (const field of [P.elev, Cl.Tann, Cl.Pann, Cl.koppen, Cl.biome, Cl.veg, Hy.lake,
          Hy.lakeLv, Hy.dispElev, Hy.q, Hy.basinId, potential.agri, potential.hab, potential.order]) {
          hashes.push(field ? await digest(field) : null);
        }
        // Lake bed shifts affect the existing probe's depth calculation.
        return hashText([1, spec, hashes, Array.from(Hy.lakeBedShift ?? []).sort(([a], [b]) => a - b)]);
      })();
      revisions.set(world, revision);
      revision.catch(() => { if (revisions.get(world) === revision) revisions.delete(world); });
    }
    return revision;
  }

  function snapshotStatus(expected, actual) {
    if (!validId(expected?.worldId) || expected.worldId !== actual.worldId) return 'wrong-world';
    if (!validId(expected.mapId) || expected.mapId !== actual.mapId) return 'wrong-map';
    return expected.revision === actual.revision ? 'valid' : 'stale-revision';
  }
  function cellStatus(cell, snapshot, spec) {
    const match = typeof cell?.cellId === 'string' && /^([0-9]{1,8}):([0-9]{1,8})$/.exec(cell.cellId);
    if (!match || match[1] !== String(+match[1]) || match[2] !== String(+match[2]) ||
        +match[1] >= spec.width || +match[2] >= spec.height) return {status:'invalid-cell'};
    return {status:snapshotStatus(cell, snapshot), x:+match[1], y:+match[2]};
  }

  async function query(world, identity, input, probe, climate) {
    const geography = world.potential;
    const spec = geography && grid(geography.W, geography.H, world.cfg.radius);
    if (!world.cfg.atelierNatural || !spec || !sameGrid(identity.grid, spec)) {
      fail('map-unavailable', '当前地图的自然网格不可用。');
    }
    const {width, height} = spec;
    const {worldId, mapId} = identity;
    const snapshot = {worldId, mapId, revision:await revisionOf(world, spec)};
    const ref = (x, y) => ({...snapshot, cellId:x + ':' + y});
    function resolve(cell) {
      const {status, x, y} = cellStatus(cell, snapshot, spec);
      if (status !== 'valid') fail(status, '地块引用与当前地图修订不匹配或格式无效。');
      return {x, y, i:y * width + x};
    }
    const center = ({x, y}) => positionAt(x + 0.5, y + 0.5, width, height);
    const numberIn = (n, min, max = Infinity) => Number.isFinite(n) && n >= min && n <= max ? n : null;
    function read(cell) {
      const {x, y, i} = resolve(cell);
      const p = probe(x * 2 + 1, y * 2 + 1, 0, world);
      return {
        cell:ref(x, y), position:{longitude:p.lon, latitude:p.lat},
        elevationM:numberIn(p.elev, -Infinity), surface:p.land ? 'land' : p.lake ? 'lake' : 'ocean',
        lakeDepthM:numberIn(p.lakeDepth, 0), temperatureC:numberIn(p.tann, -Infinity),
        precipitationMmPerYear:numberIn(p.pann, 0), koppen:climate.KOPPEN[p.koppen]?.[0] ?? null,
        biome:climate.BIOMES[p.biome]?.[0] ?? null, vegetationCover:numberIn(p.veg, 0, 1),
        flowM3s:p.land ? numberIn(p.flow, 0) : null, basin:p.basin > 0 ? p.basin : null,
        river:geography.order[i] > 0, agriculturePotential:numberIn(p.agri, 0, 1),
        habitability:numberIn(p.hab, 0, 1),
      };
    }
    switch (input?.op) {
      case 'metadata': return {...snapshot, grid:spec, seed:world.cfg.seed};
      case 'capabilities': return {fields, maxBatchSize};
      case 'revision': return snapshotStatus(input.snapshot, snapshot);
      case 'validate': return cellStatus(input.cell, snapshot, spec).status;
      case 'locate': return ref(...locate(input.position, spec));
      case 'position': return center(resolve(input.cell));
      case 'cell': return read(input.cell);
      case 'cells':
        if (!Array.isArray(input.cells) || input.cells.length > maxBatchSize) fail('invalid-batch', '地块批量请求无效或超过上限。');
        return Array.from(input.cells, read);
      case 'neighbors': {
        const {i} = resolve(input.cell);
        return Array.from(geography.NB.subarray(i * 8, i * 8 + 8))
          .filter(j => j >= 0).map(j => ref(j % width, Math.floor(j / width)));
      }
      case 'distance': return geography.gcKm(resolve(input.from).i, resolve(input.to).i);
      case 'spatial': {
        const {x, y} = resolve(input.cell);
        const nw = positionAt(x, y, width, height), se = positionAt(x + 1, y + 1, width, height);
        return {center:center({x, y}), areaKm2:geography.area[y],
          bounds:{west:nw.longitude, north:nw.latitude, east:se.longitude, south:se.latitude}};
      }
      default: fail('invalid-operation', '未知地图查询。');
    }
  }

  globalThis.WorldweaveMapQuery = {
    grid, sameGrid, readIdentity, legacyIdentity, nextIdentity, positionAt, query, fail, timeoutMs,
  };
})();
