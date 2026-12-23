/**
 * The world disasters: ones that belong to a world (UFO on the Moon, avalanche on a snowy Mountain, sandstorm in the
 * Desert, the Great Red Storm on Jupiter) and the sinkhole, which can open anywhere. This file holds only their list, where
 * they are offered and what they tell the drawing and the sounds: it imports no code, so disasters.ts can read it
 * however the files are loaded. Each disaster is a file beside this one; the drawing is in src/world3d.
 * Notes: docs/handoffs/WORLD-DISASTERS.md.
 */
import type { MapId, Terrain } from '../terrain';

export type WorldKind = 'ufo' | 'avalanche' | 'sandstorm' | 'redstorm' | 'sinkhole';

export const WORLD_DISASTERS: { id: WorldKind; name: string; icon: string; breaks: boolean; aims: boolean }[] = [
  { id: 'ufo', name: 'UFO', icon: '🛸', breaks: true, aims: true },
  { id: 'avalanche', name: 'Avalanche', icon: '🏔️', breaks: true, aims: true },
  { id: 'sandstorm', name: 'Sandstorm', icon: '🏜️', breaks: true, aims: true },
  { id: 'redstorm', name: 'Great Red Storm', icon: '🌀', breaks: true, aims: true },
  { id: 'sinkhole', name: 'Sinkhole', icon: '🕳️', breaks: true, aims: true },
];

export const WORLD_ICONS = Object.fromEntries(WORLD_DISASTERS.map(d => [d.id, d.icon])) as Record<WorldKind, string>;

export const isWorld = (id: string): id is WorldKind => WORLD_DISASTERS.some(d => d.id === id);

/** Where one can happen. An avalanche needs snow and a mountain's slopes (owner, 2026-12-22). */
export function worldOffered(id: WorldKind, terrain: MapId, skin: string): boolean {
  switch (id) {
    case 'ufo': return skin === 'moon';
    case 'avalanche': return skin === 'snow' && (terrain === 'summit' || terrain === 'mountain');
    case 'sandstorm': return skin === 'desert';
    case 'redstorm': return skin === 'jupiter';
    case 'sinkhole': return true;
  }
}

type At = { x: number; y: number; z: number };

/** What a world disaster did, for the drawing (world3d) and the sounds (world3d/sounds.ts). */
export type WorldEvent = { type: 'world' } & (
  | { what: 'arrive'; secs: number }                                      // the saucer flies in
  | { what: 'beam'; secs: number }                                        // its beam comes on
  | { what: 'caught' } & At                                               // a marble goes in at its hatch
  | { what: 'dump' } & At                                                 // it lets go of what it does not want
  | { what: 'depart' }                                                    // and shoots off
  | { what: 'slab'; secs: number; points: { x: number; z: number }[] }    // the snow cracks along these points and breaks away
  | { what: 'settle'; ground: Terrain }                                   // the avalanche has stopped: the ground with its snow on
  | { what: 'dust'; secs: number }                                        // a sandstorm rolls in
  | { what: 'gust' }                                                      // its wind brings something down
  | { what: 'spin'; secs: number }                                        // the Great Red Storm comes over
  | { what: 'ring'; r: number; secs: number } & At                        // a ring cracks open in the ground
  | { what: 'sink'; r: number; depth: number; ground: Terrain } & At      // and what is inside drops away
);
