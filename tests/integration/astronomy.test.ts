import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest';
import {earth, NATURAL_GENERATOR, type PlanetParameters} from '../../src/legacy/map/natural/parameters';
import {World} from '../../src/legacy/world/world';
import type {NaturalWorld} from '../../src/legacy/map/natural/worldEngine';

const seed = 20261127;

/** 固定地理底子:半径 3000 km、12000 地块,其余全部默认。 */
const baselinePlanet: PlanetParameters = {...earth, radiusKm: 3000, cells: 12000};

function mean(values: Float32Array) {
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  return sum / values.length;
}

function peak(values: Float32Array) {
  let max = -Infinity;
  for (let i = 0; i < values.length; i++) if (values[i] > max) max = values[i];
  return max;
}

function meanAbsDiff(a: Float32Array, b: Float32Array) {
  expect(b.length).toBe(a.length);
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

function differingCells(a: Float32Array, b: Float32Array) {
  expect(b.length).toBe(a.length);
  let count = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) count++;
  return count;
}

describe('天文参数端到端集成(真实 generateNaturalWorld)', () => {
  beforeAll(() => vi.stubGlobal('self', globalThis));
  afterAll(() => vi.unstubAllGlobals());

  it('同一地质下逐项改辐照、轴倾、自转、公转,气候字段响应而海陆板块不动', async () => {
    const {generateNaturalWorld} = await import('../../src/legacy/map/natural/worldEngine');
    const generate = (planet: PlanetParameters) => generateNaturalWorld(World.parse({
      format: 1, generator: NATURAL_GENERATOR, name: '天文对照', seed, packs: [],
      surface: {mode: 'random', land: 30}, planet,
    }), () => {}) as Promise<NaturalWorld>;

    const baseline = await generate(baselinePlanet);
    const baseTemperature = mean(baseline.temperature);
    const baseSeasonal = mean(baseline.seasonalRange);

    /** 只改天文输入时,地质采样、海陆、湖盆、板块都必须逐点相同。 */
    const expectSameGeometry = (world: NaturalWorld, label: string) => {
      expect(world.terrain.width, `${label}:地质宽度`).toBe(baseline.terrain.width);
      expect(world.terrain.height, `${label}:地质高度`).toBe(baseline.terrain.height);
      expect(world.terrain.samples, `${label}:地质高程`).toEqual(baseline.terrain.samples);
      expect(world.terrain.plates!.ids, `${label}:板块栅格`).toEqual(baseline.terrain.plates!.ids);
      expect(world.water, `${label}:海陆湖`).toEqual(baseline.water);
      expect(world.plate, `${label}:地块板块`).toEqual(baseline.plate);
      expect(world.elevation, `${label}:地块高程`).toEqual(baseline.elevation);
    };

    const logs: string[] = [`基线: 温度 ${baseTemperature.toFixed(3)}°C, 季节振幅 ${baseSeasonal.toFixed(3)}`];

    // 1. 辐照 1650 W/m²:只抬高温度场(风、降水、地形都还在,故看真实最终温度)。
    const brighter = await generate({...baselinePlanet, irradiance: 1650});
    expectSameGeometry(brighter, '辐照 1650');
    const brightTemperature = mean(brighter.temperature);
    expect(brightTemperature, '辐照升高必须抬升最终温度场均值').toBeGreaterThan(baseTemperature);
    expect(brightTemperature - baseTemperature).toBeGreaterThan(0.5);
    logs.push(`辐照 1650: 温度 ${brightTemperature.toFixed(3)}°C (+${(brightTemperature - baseTemperature).toFixed(3)})`);

    // 2. 轴倾角 0°:季节振幅应归零(年均温度仍按零倾角的年日照重算,不在这里断言)。
    const untilted = await generate({...baselinePlanet, tilt: 0});
    expectSameGeometry(untilted, '轴倾 0');
    const flatSeasonal = mean(untilted.seasonalRange);
    expect(peak(untilted.seasonalRange), '零倾角不应有季节振幅峰值').toBeLessThan(1e-6);
    expect(flatSeasonal, '零倾角季节振幅必须显著低于基线').toBeLessThan(baseSeasonal * 0.01);
    logs.push(`轴倾 0: 季节振幅 ${flatSeasonal.toFixed(3)} (峰值 ${peak(untilted.seasonalRange).toExponential(2)})`);

    // 3. 公转 700 天:热惯性更大,季节振幅应升高。
    const slowOrbit = await generate({...baselinePlanet, orbitDays: 700});
    expectSameGeometry(slowOrbit, '公转 700');
    const slowSeasonal = mean(slowOrbit.seasonalRange);
    expect(slowSeasonal, '长公转周期必须抬高季节振幅').toBeGreaterThan(baseSeasonal);
    expect(slowSeasonal).toBeGreaterThan(baseSeasonal * 1.05);
    logs.push(`公转 700: 季节振幅 ${slowSeasonal.toFixed(3)} (+${((slowSeasonal / baseSeasonal - 1) * 100).toFixed(1)}%)`);

    // 4. 自转 14 小时:风带位置移动,最终风场必须变;海陆仍不动。
    const fastSpin = await generate({...baselinePlanet, rotationHours: 14});
    expectSameGeometry(fastSpin, '自转 14');
    const spinDiff = meanAbsDiff(fastSpin.windX, baseline.windX);
    expect(differingCells(fastSpin.windX, baseline.windX), '自转缩短必须改变风场').toBeGreaterThan(0);
    expect(spinDiff, '风场变化不能只是数值噪声').toBeGreaterThan(0.05);
    logs.push(`自转 14: 风场 |ΔwindX| 均值 ${spinDiff.toFixed(3)}, 变化地块 ${differingCells(fastSpin.windX, baseline.windX)}/${baseline.windX.length}`);

    console.info(`[astronomy.integration] ${logs.join(' | ')}`);
  }, 50000);
});
