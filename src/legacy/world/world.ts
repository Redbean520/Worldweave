import { z } from 'zod';
import {NATURAL_GENERATOR, PlanetParameters} from '../map/natural/parameters';
export const Pack = z.object({format:z.literal(1),id:z.string().regex(/^[a-z0-9.-]+$/),version:z.string().regex(/^\d+\.\d+\.\d+$/),name:z.string().min(1).max(80),kind:z.literal('visual-theme'),oceanColor:z.string().regex(/^#[0-9a-fA-F]{6}$/)}).strict();
export const MAX_EMBEDDED_MAP_LENGTH = 16_000_100;
const raster = z.string().max(MAX_EMBEDDED_MAP_LENGTH).regex(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/);
const naturalOptions = {
  plates: z.number().int().min(8).max(60).optional(),
  temperature: z.number().int().min(-12).max(12).optional(),
  rainfall: z.number().min(0.4).max(1.8).optional(),
};
export const Surface = z.discriminatedUnion('mode', [
  z.object({mode:z.literal('blank')}).strict(),
  z.object({mode:z.literal('random'),land:z.number().int().min(15).max(65), ...naturalOptions}).strict(),
  z.object({mode:z.literal('image'),image:raster,
    interpretation: z.enum(['texture','outline','heightmap']).optional(),
    seaLevel: z.number().int().min(1).max(254).optional(),
    ...naturalOptions,
  }).strict(),
]);
export const World = z.object({
  format: z.literal(1),
  generator: z.enum(['display-probe-1','surface-preview-1','civ-atlas-1.8.0','planet-atlas-1',NATURAL_GENERATOR]),
  name: z.string().trim().min(1).max(80), seed: z.number().int().min(0).max(4294967295),
  packs: z.array(Pack).max(20), surface: Surface.optional(), planet: PlanetParameters.optional(),
}).strict().superRefine((w,c) => {
  if (new Set(w.packs.map(p=>p.id)).size !== w.packs.length) c.addIssue({code:'custom',message:'内容包 ID 重复'});
  if (w.generator === NATURAL_GENERATOR && (!w.planet || !w.surface || w.surface.mode === 'blank' ||
    (w.surface.mode === 'image' && w.surface.interpretation !== 'heightmap' && w.surface.interpretation !== 'outline'))) {
    c.addIssue({code:'custom',message:'新版自然世界需要完整的星球参数与地形来源'});
  }
});
export type WorldState = z.infer<typeof World>;
export const initialWorld:WorldState={format:1,generator:'display-probe-1',name:'尚未书写的世界',seed:20261127,packs:[]};
export function parseWorld(text:string){return World.parse(JSON.parse(text));}
export function parsePack(text:string){return Pack.parse(JSON.parse(text));}
export function applyPack(world:WorldState, text:string):WorldState {const p=parsePack(text);return World.parse({...world,packs:[...world.packs.filter(x=>x.id!==p.id),p]});}


