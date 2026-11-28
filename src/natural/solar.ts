import {clamp, earth, planetaryScale, type PlanetParameters} from './parameters';

const radians = Math.PI / 180;

function dailyInsolation(latitude: number, declination: number, flux: number) {
  const a = Math.sin(latitude) * Math.sin(declination);
  const b = Math.cos(latitude) * Math.cos(declination);
  const daylight = Math.acos(clamp(-a / Math.max(b, 1e-12), -1, 1));
  return flux / Math.PI * Math.max(0, a * daylight + b * Math.sin(daylight));
}

function light(latitude: number, tilt: number, flux: number) {
  let annual = 0;
  let summer = 0;
  for (let month = 0; month < 24; month++) {
    const orbit = 2 * Math.PI * (month + 0.5) / 24;
    const declination = Math.asin(Math.sin(tilt * radians) * Math.sin(orbit));
    const energy = dailyInsolation(latitude * radians, declination, flux);
    annual += energy / 24;
    if ((month < 12) === (latitude >= 0)) summer += energy / 12;
  }
  return {annual, seasonal: Math.max(0, summer - annual)};
}

function interpolate(rows: Float32Array, lat: number) {
  const at = clamp(lat + 90, 0, 180);
  const i = Math.min(179, Math.floor(at));
  return rows[i] + (rows[i + 1] - rows[i]) * (at - i);
}

export function physicalClimate(p: PlanetParameters) {
  const annual = new Float32Array(181);
  const swing = new Float32Array(181);
  for (let lat = -90; lat <= 90; lat++) {
    const here = light(lat, p.tilt, p.irradiance);
    const baseline = light(lat, earth.tilt, earth.irradiance);
    annual[lat + 90] = clamp(278 * (((here.annual + 40) / (baseline.annual + 40)) ** 0.25 - 1), -48, 48);
    swing[lat + 90] = here.seasonal;
  }
  const bands: [number, number] = [
    clamp(30 + (p.rotationHours - 24) * (2 / 3), 18, 42),
    clamp(60 + (p.rotationHours - 24), 44, 74),
  ];
  const thermalResponse = (days: number) => 1 / Math.hypot(1, 2 * Math.PI * days / p.orbitDays);
  const landResponse = thermalResponse(44);
  const seaResponse = thermalResponse(115);
  return {
    kmPerUnit: planetaryScale(p).kmPerUnit,
    windBands: bands as readonly [number, number],
    seasonalShift: 6 * Math.sin(p.tilt * radians) / Math.sin(earth.tilt * radians),
    annualAnomaly: (lat: number) => interpolate(annual, lat),
    seasonalAmplitude: (lat: number, sea: boolean) =>
      interpolate(swing, lat) * (sea ? 0.11 * seaResponse : 0.24 * landResponse),
  };
}
