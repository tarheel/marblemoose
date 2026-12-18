/*
 * "Snowfall": process music. No tune and no chord changes are written; instead seven short figures, each on its
 * own loop of a different length (23 to 61 sixteenths), drift against each other over a recording of winter wind,
 * the way flakes land in a pattern that never quite repeats. Every note belongs to one soft chord (Ab major with
 * its sixth and ninth), so any meeting of the loops sounds at peace. Real players (VSCO-2 CE piano, harp,
 * clarinet, violas) and a celesta, with a player's unevenness.
 */
import type { StudioSong } from '../engine';
import { feel, tapeLoop } from '../compose';

const STEPS = 720;                          // 3 minutes at 60 beats a minute
const loopAt = (fig: string, period: number, from: number, v: number, seed: number) => feel(tapeLoop(fig, period, from, STEPS - 8, v), { seed, time: 0.15, vel: 0.15, arc: 0, lilt: 0 });

export const SNOWFALL: StudioSong = {
  id: 'snowfall', name: 'Snowfall', style: 'Process music, real instruments', bpm: 60, steps: STEPS,
  reverb: { secs: 4.5, bright: 0.5 }, delay: { steps: 6, fb: 0.4 }, level: 1.9,
  tracks: [
    { name: 'winter wind', inst: 'rec:snowwind', vol: 0.3, att: 4, notes: [{ t: 0, d: STEPS - 1, m: 60, v: 0.6 }] },
    { name: 'piano low', inst: 'rec:vpiano', vol: 0.85, pan: -0.2, rev: 0.5, notes: loopAt('Ab2+Eb3/16', 61, 0, 0.4, 1) },
    { name: 'piano', inst: 'rec:vpiano', vol: 0.7, pan: 0.15, rev: 0.5, notes: loopAt('C5/4 Eb5/4 F5/8', 47, 8, 0.35, 2) },
    { name: 'harp', inst: 'rec:vharp', vol: 0.6, pan: -0.45, rev: 0.55, dly: 0.2, notes: loopAt('Bb4/2 Eb5/2 Ab5/8', 37, 20, 0.4, 3) },
    { name: 'celesta', inst: 'rec:celesta', vol: 0.3, pan: 0.5, rev: 0.6, dly: 0.35, notes: loopAt('G6/2 Eb6/6', 29, 44, 0.35, 4) },
    { name: 'clarinet', inst: 'rec:vclarinet', vol: 0.42, pan: 0.25, rev: 0.6, att: 1.2, notes: loopAt('Eb4/20', 53, 64, 0.35, 5) },
    { name: 'violas', inst: 'rec:vviolas', vol: 0.42, pan: -0.1, rev: 0.6, att: 1.5, notes: loopAt('C4+Ab4/24', 59, 100, 0.3, 6) },
    { name: 'harp high', inst: 'rec:vharp', vol: 0.65, pan: 0.4, rev: 0.6, dly: 0.3, notes: loopAt('F6/2 C6/4', 23, 130, 0.3, 7) },
  ],
};
