const defaultPlanet = {
  radiusKm:6371, rotationHours:24, orbitDays:365.24, tilt:23.44, irradiance:1361,
  plates:14, continents:0, activity:1, coast:1, temperature:0, rainfall:1, cells:0,
};

export function naturalWorld(name, radiusKm = defaultPlanet.radiusKm) {
  return {
    format:1, generator:'world-atelier-natural-1', name, seed:20261127, packs:[],
    planet:{...defaultPlanet, radiusKm}, surface:{mode:'random', land:30},
  };
}

export function imageWorld(mode, image) {
  const world = naturalWorld('旧版图片 · ' + mode);
  if (mode === 'texture') {
    const {planet, ...base} = world;
    return {...base, generator:'surface-preview-1', surface:{mode:'image', image, interpretation:mode}};
  }
  return {...world, surface:{mode:'image', image, interpretation:mode, seaLevel:128}};
}

export function worldFile(world) {
  return {name:'legacy.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(world))};
}
