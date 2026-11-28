import {clamp, mapHeight, mapWidth} from './parameters';

export const projectionNames = {
  equirect: '等距圆柱', robinson: '罗宾森', naturalEarth: '自然地球', mollweide: '摩尔威德', mercator: '墨卡托',
} as const;
export type ProjectionId = keyof typeof projectionNames;
export const projectionIds = Object.keys(projectionNames) as ProjectionId[];

const pi = Math.PI;
const half = pi / 2;
const rad = pi / 180;
const robWidths = [1, .9986, .9954, .99, .9822, .973, .96, .9427, .9216, .8962, .8679, .835, .7986, .7597, .7186, .6732, .6213, .5722, .5322];
const robHeights = [0, .062, .124, .186, .248, .31, .372, .434, .4958, .5571, .6176, .6769, .7346, .7903, .8435, .8936, .9394, .9761, 1];

function interpolate(values: ArrayLike<number>, at: number) {
  const i = Math.min(Math.floor(at), values.length - 2);
  return values[i] + (values[i + 1] - values[i]) * (at - i);
}

function shape(id: ProjectionId, lat: number): [number, number] {
  switch (id) {
    case 'equirect': return [1, lat];
    case 'mercator': return [1, Math.asinh(Math.tan(lat))];
    case 'robinson': {
      const at = lat / (5 * rad);
      return [0.8487 * interpolate(robWidths, at), 1.3523 * interpolate(robHeights, at)];
    }
    case 'naturalEarth': {
      const t = lat * lat;
      return [.8707 + t * (-.131979 + t * (-.013791 + t ** 3 * (.003971 - .001529 * t))),
        lat * (1.007226 + t * (.015085 + t ** 2 * (-.044475 + t * (.028874 - .005916 * t))))];
    }
    case 'mollweide': {
      let lo = 0;
      let hi = half;
      const target = pi * Math.sin(lat);
      for (let i = 0; i < 32; i++) {
        const value = (lo + hi) / 2;
        if (2 * value + Math.sin(2 * value) > target) hi = value;
        else lo = value;
      }
      const theta = lat === half ? half : (lo + hi) / 2;
      return [2 * Math.SQRT2 * Math.cos(theta) / pi, Math.SQRT2 * Math.sin(theta)];
    }
  }
}

export interface Projection {
  id: ProjectionId;
  latitudeLimit: number;
  row(y: number): {v: number; left: number; span: number} | undefined;
  point(u: number, v: number): [number, number];
  inverse(x: number, y: number, repeat?: boolean): [number, number] | undefined;
}

function projection(id: ProjectionId): Projection {
  const max = id === 'mercator' ? 80 * rad : half;
  const count = 720;
  const widths = new Float64Array(count + 1);
  const heights = new Float64Array(count + 1);
  for (let i = 0; i <= count; i++) [widths[i], heights[i]] = shape(id, i / count * max);
  const shrink = id === 'equirect' ? 1 : .96;
  const scale = shrink * Math.min(mapWidth / (2 * pi * widths[0]), mapHeight / (2 * heights[count]));
  const centerX = mapWidth / 2;
  const centerY = mapHeight / 2;
  const latitudeLimit = (1 - max / half) / 2;
  function row(y: number) {
    const height = (centerY - y) / scale;
    const target = Math.abs(height);
    if (target > heights[count] + 1e-9) return;
    let lo = 0;
    let hi = count;
    while (hi - lo > 1) {
      const mid = (hi + lo) >> 1;
      if (heights[mid] < target) lo = mid;
      else hi = mid;
    }
    const fraction = clamp((target - heights[lo]) / (heights[hi] - heights[lo]), 0, 1);
    const v = .5 - Math.sign(height) * (lo + fraction) / count * max / pi;
    const span = 2 * pi * scale * (widths[lo] + (widths[hi] - widths[lo]) * fraction);
    return {v, left: centerX - span / 2, span};
  }
  return {
    id, latitudeLimit, row,
    point(u, v) {
      const lat = clamp((.5 - v) * pi, -max, max);
      const at = Math.abs(lat) / max * count;
      return [centerX + (u - .5) * 2 * pi * scale * interpolate(widths, at),
        centerY - Math.sign(lat) * scale * interpolate(heights, at)];
    },
    inverse(x, y, repeat = false) {
      const r = row(y);
      if (!r || r.span < 1e-8) return;
      const u = (x - r.left) / r.span;
      if (repeat && id === 'equirect') return [((u % 1) + 1) % 1, r.v];
      if (u >= 0 && u <= 1) return [u, r.v];
    },
  };
}

export const projections = Object.fromEntries(projectionIds.map(id => [id, projection(id)])) as Record<ProjectionId, Projection>;

export function greatCircle(a: readonly [number, number], b: readonly [number, number], radiusKm: number) {
  const latA = (.5 - a[1]) * pi;
  const latB = (.5 - b[1]) * pi;
  const h = Math.sin((latB - latA) / 2) ** 2 + Math.cos(latA) * Math.cos(latB) * Math.sin(pi * (a[0] - b[0])) ** 2;
  return 2 * radiusKm * Math.asin(Math.sqrt(clamp(h, 0, 1)));
}
