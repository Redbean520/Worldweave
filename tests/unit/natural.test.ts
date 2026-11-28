import {afterAll, beforeAll, describe, expect, it, vi} from 'vitest';
import {earth, NATURAL_GENERATOR, planetaryScale} from '../../src/legacy/map/natural/parameters';
import {physicalClimate} from '../../src/legacy/map/natural/solar';
import {greatCircle, projectionIds, projections} from '../../src/legacy/map/natural/projection';
import {World, parseWorld} from '../../src/legacy/world/world';
import type {NaturalWorld} from '../../src/legacy/map/natural/worldEngine';

describe('新版星球模型', () => {
  it('把真实半径接到周长、面积、地质分辨率与地块目标', () => {
    const a = planetaryScale(earth);
    const b = planetaryScale({...earth,radiusKm:8000});
    expect(a.cells).toBe(36000);
    expect(a.geologyWidth).toBe(2176);
    expect(b.geologyWidth).toBe(2720);
    expect(b.cells).toBe(57000);
    expect(b.circumference).toBeCloseTo(50265.482,2);
    expect(b.area/1e6).toBeCloseTo(804.2477,3);
    expect(greatCircle([0,.5],[.25,.5],8000)).toBeCloseTo(b.circumference/4,5);
    expect(planetaryScale({...earth,rotationHours:12}).yearWorldDays).toBeCloseTo(730.48);
  });

  it('各项天文输入进入不同的气候计算', () => {
    const defaultClimate = physicalClimate(earth);
    expect(defaultClimate.annualAnomaly(30)).toBe(0);
    expect(physicalClimate({...earth,irradiance:1650}).annualAnomaly(30)).toBeGreaterThan(8);
    expect(physicalClimate({...earth,tilt:0}).seasonalAmplitude(60,false)).toBeCloseTo(0,4);
    expect(defaultClimate.seasonalAmplitude(65,false)).toBeGreaterThan(defaultClimate.seasonalAmplitude(65,true));
    expect(physicalClimate({...earth,orbitDays:700}).seasonalAmplitude(65,false)).toBeGreaterThan(defaultClimate.seasonalAmplitude(65,false));
    expect(physicalClimate({...earth,rotationHours:14}).windBands[0]).toBeLessThan(defaultClimate.windBands[0]);
    expect(physicalClimate({...earth,radiusKm:8000}).kmPerUnit).toBeGreaterThan(defaultClimate.kmPerUnit);
  });

  it('全部平面投影正反变换一致，并处理反经线和极区', () => {
    for (const id of projectionIds) {
      const p = projections[id];
      const target: [number,number] = [.83,.24];
      const result = p.inverse(...p.point(...target))!;
      expect(result[0]).toBeCloseTo(target[0],6);
      expect(result[1]).toBeCloseTo(target[1],6);
    }
    expect(projections.equirect.inverse(2049,512,true)?.[0]).toBeCloseTo(1/2048,7);
    expect(projections.mercator.inverse(1024,5)).toBeUndefined();
  });

  it('新版存档要求完整物理参数并逐项重读', () => {
    const values = {format:1,generator:NATURAL_GENERATOR,name:'山海',seed:22,packs:[],surface:{mode:'random',land:30}};
    expect(World.safeParse(values).success).toBe(false);
    const world = World.parse({...values,planet:{...earth,orbitDays:410.5,radiusKm:8000}});
    expect(parseWorld(JSON.stringify(world))).toEqual(world);
    expect(World.safeParse({...world,planet:{...earth,radiusKm:0}}).success).toBe(false);
  });
});

describe('混合自然生成路径', () => {
  beforeAll(()=>vi.stubGlobal('self',globalThis));
  afterAll(()=>vi.unstubAllGlobals());

  it('采样同一地质，保留湖盆，生成无循环河网并复现种子', async () => {
    const {generateNaturalWorld, gridIndex} = await import('../../src/legacy/map/natural/worldEngine');
    const saved = World.parse({format:1,generator:NATURAL_GENERATOR,name:'地质样例',seed:20261127,packs:[],
      surface:{mode:'random',land:30}, planet:{...earth,radiusKm:3000,cells:12000}});
    const report: string[] = [];
    const world = await generateNaturalWorld(saved,stage=>report.push(stage));
    expect(report).toContain('累积径流并描出生态');
    expect(report).not.toContain('造山与侵蚀');
    expect(world.terrain.width).toBe(1088);
    expect(world.water.includes(2)).toBe(true);
    expect(world.rivers.length).toBeGreaterThan(5);
    const plateGrid = world.terrain.plates!;
    let sampledLakes = 0;
    for (let i = 0; i < world.mesh.n; i++) {
      const u=world.mesh.x[i]/world.mesh.width;
      const v=world.mesh.y[i]/world.mesh.height;
      expect(world.plate[i]).toBe(plateGrid.ids[gridIndex(u,v,plateGrid.width,plateGrid.height)]);
      const key = gridIndex(u,v,world.terrain.width,world.terrain.height);
      if (world.terrain.lakes?.[key]) {
        sampledLakes++;
        expect(world.water[i]).toBe(2);
      }
      if (world.water[i] === 1) expect(world.terrain.samples[key]).toBeLessThanOrEqual(0);
      let next=i;
      let count=0;
      while (next>=0 && count<=world.mesh.n) { next=world.receiver[next]; count++; }
      if (next >= 0) throw new Error('排水路径出现环路');
    }
    expect(sampledLakes).toBeGreaterThan(0);
    const reopened: NaturalWorld = await generateNaturalWorld(parseWorld(JSON.stringify(saved)),()=>{});
    expect(reopened.elevation).toEqual(world.elevation);
    expect(reopened.temperature).toEqual(world.temperature);
    expect(reopened.receiver).toEqual(world.receiver);
  },30000);
});
