// Typed access to catalogue.json: the scenes of the kit with their camera shots, dials, things and movers.
// catalogue.json is the one place where these names live: threed/check.py validates scripts against it and the
// scene components read their shots and defaults from it.
import data from './catalogue.json';

export type Vec3 = [number, number, number];
export type Shot = {pos: Vec3; look: Vec3; fov: number; about: string};
export type Dial = {default: number; min: number; max: number; about: string};
export type SceneInfo = {
  about: string;
  shot: string; // the shot a scene starts with when a beat names none
  shots: Record<string, Shot>;
  dials: Record<string, Dial>;
  things: Record<string, {shown: boolean; about: string}>;
  movers: Record<string, string>;
};

export const CATALOGUE = data as unknown as Record<string, SceneInfo>;

/**
 * The starting value of a dial key of a scene: "water" (a dial), "show:bear" (1 = shown), "go:people" (how far a
 * mover has gone along its path, 0 at the start).
 */
export function initialOf(scene: string, key: string): number {
  const info = CATALOGUE[scene];
  if (!info) return 0;
  if (key.startsWith('show:')) return info.things[key.slice(5)]?.shown === false ? 0 : 1;
  if (key.startsWith('go:')) return 0;
  return info.dials[key]?.default ?? 0;
}
