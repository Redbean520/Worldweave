import {z} from 'zod';

export const NATURAL_GENERATOR = 'world-atelier-natural-1';
export const planetFields = {
  radiusKm: {label: '星球半径', unit: 'km', min: 3000, max: 10000, step: 1, initial: 6371},
  rotationHours: {label: '自转周期', unit: '小时', min: 6, max: 96, step: 0.01, initial: 24},
  orbitDays: {label: '公转周期', unit: '24 小时日', min: 60, max: 1200, step: 0.01, initial: 365.24},
  tilt: {label: '轴倾角', unit: '°', min: 0, max: 90, step: 0.01, initial: 23.44},
  irradiance: {label: '恒星辐照', unit: 'W/m²', min: 800, max: 1800, step: 0.1, initial: 1361},
  plates: {label: '板块数量', unit: '块', min: 8, max: 60, step: 1, initial: 14},
  continents: {label: '大陆核心', unit: '个', min: 3, max: 12, step: 1, initial: 0},
  activity: {label: '构造活动', unit: '×', min: 0.55, max: 1.85, step: 0.05, initial: 1},
  coast: {label: '海岸破碎度', unit: '', min: 0, max: 2, step: 1, initial: 1},
  temperature: {label: '气温偏移', unit: '°C', min: -12, max: 12, step: 1, initial: 0},
  rainfall: {label: '降水倍率', unit: '×', min: 0.4, max: 1.8, step: 0.05, initial: 1},
  cells: {label: '地块精度', unit: '块', min: 12000, max: 200000, step: 1000, initial: 0},
} as const;
type Field = keyof typeof planetFields;
const field = (key: Field) => {
  const {min, max, step} = planetFields[key];
  const number = step >= 1 ? z.number().int() : z.number();
  return number.min(min).max(max);
};

export const PlanetParameters = z.object({
  radiusKm: field('radiusKm'), rotationHours: field('rotationHours'), orbitDays: field('orbitDays'),
  tilt: field('tilt'), irradiance: field('irradiance'), plates: field('plates'),
  continents: z.union([z.literal(0), field('continents')]), activity: field('activity'),
  coast: field('coast'), temperature: field('temperature'), rainfall: field('rainfall'),
  cells: z.union([z.literal(0), field('cells')]),
}).strict();
export type PlanetParameters = z.infer<typeof PlanetParameters>;
export const earth = Object.fromEntries(Object.entries(planetFields).map(([key, value]) => [key, value.initial])) as PlanetParameters;
export const mapWidth = 2048;
export const mapHeight = 1024;
export function clamp(value: number, low: number, high: number) { return Math.max(low, Math.min(high, value)); }

export function planetaryScale(p: PlanetParameters) {
  const circumference = 2 * Math.PI * p.radiusKm;
  return {
    circumference,
    area: 4 * Math.PI * p.radiusKm ** 2,
    yearWorldDays: p.orbitDays * 24 / p.rotationHours,
    cells: p.cells || Math.round(36 * (p.radiusKm / earth.radiusKm) ** 2) * 1000,
    geologyWidth: 544 * clamp(Math.round(circumference / 18.48 / 544), 2, 5),
    kmPerUnit: circumference / mapWidth,
  };
}

export function fieldSeed(seed: number, stage: number) {
  let n = (seed ^ Math.imul(stage, 0x9e3779b1)) >>> 0;
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
}
