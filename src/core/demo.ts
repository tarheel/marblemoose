/**
 * Watch mode (owner, 2026-12-20: "sometimes kids just want to watch marbles race"): the game picks a run from a
 * library of interesting runs, gives a quick tour of it, races ten marbles down it, and then does it all again with
 * another. The library (src/demoRuns.json) is made offline by tools/demo (random runs, each raced three times and kept
 * only if every race was clean, scored for variety and lead changes). The game side is src/demo.ts.
 */
import { WORLDS } from './constants';
import type { SkinId } from './scenery';
import type { MapId } from './terrain';

export interface DemoRun {
  ids: string[];
  /** The land it is built on (a map and its seed). */
  map: { id: MapId; seed: number };
  /** The start's height. */
  start: number;
  /** The scenery it is shown in; it races at that scenery's gravity. */
  skin: SkinId;
}

/** Sceneries a demo may be shown in (Meadow twice as often). Not the Moon: its slow races leave marbles behind too often (tools/demo). */
export const DEMO_SKINS: SkinId[] = ['meadow', 'meadow', 'desert', 'snow', 'candy', 'jupiter'];

/** The gravity a scenery plays at: the same rule as main.ts's gravityOf (each world's own, sped up to Jupiter's pace on Earth). */
export function demoGravity(skin: SkinId): number {
  const world = skin === 'moon' ? 'moon' : skin === 'jupiter' ? 'jupiter' : 'earth';
  return WORLDS[world].g * (WORLDS.jupiter.g / WORLDS.earth.g);
}

/** Picks the next demo: at random, never one of the last few shown. */
export function nextDemo<T>(all: T[], recent: number[], random: () => number = Math.random): number {
  if (!all.length) return -1;
  const fresh = all.map((_, i) => i).filter(i => !recent.includes(i));
  const from = fresh.length ? fresh : all.map((_, i) => i);
  return from[Math.floor(random() * from.length)];
}
