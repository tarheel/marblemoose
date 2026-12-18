/*
 * "Lunar Drift": process music for the Moon. Six figures on loops of unrelated lengths drift against each other
 * over a slow low drone, all in D Lydian (D E F# G# A C#, the floating "space" mode), so the combinations never
 * repeat and never clash. Vibraphone, harp harmonics, a slow sine with long echoes, a halo pad, and a deep pulse.
 */
import type { StudioSong } from '../engine';
import { feel, tapeLoop } from '../compose';

const STEPS = 704;                          // about 3 minutes at 58 beats a minute
const loopAt = (fig: string, period: number, from: number, v: number, seed: number) => feel(tapeLoop(fig, period, from, STEPS - 8, v), { seed, time: 0.1, vel: 0.12, arc: 0, lilt: 0 });

export const LUNAR: StudioSong = {
  id: 'lunar', name: 'Lunar Drift', style: 'Process music, space synths', bpm: 58, steps: STEPS,
  reverb: { secs: 6, bright: 0.45 }, delay: { steps: 6, fb: 0.5 }, level: 1.73,
  tracks: [
    { name: 'drone', inst: 'rec:warmpad', vol: 0.5, att: 4, rev: 0.4, notes: tapeLoop('D2+A2/88', 88, 0, STEPS - 4, 0.45) },
    { name: 'pulse', inst: 'sine', vol: 0.4, rev: 0.3, notes: loopAt('D3/2 r/14 A2/2', 67, 0, 0.5, 1) },
    { name: 'vibes', inst: 'rec:vibes', vol: 0.4, pan: -0.3, rev: 0.55, dly: 0.35, notes: loopAt('F#4/4 A4/4 C#5/8', 43, 16, 0.4, 2) },
    { name: 'harp', inst: 'rec:vharp', vol: 0.5, pan: 0.4, rev: 0.6, dly: 0.4, notes: loopAt('E5/2 G#5/2 B5/8', 37, 40, 0.35, 3) },
    { name: 'sine', inst: 'sine', vol: 0.04, pan: 0.2, rev: 0.6, dly: 0.6, vib: 12, glide: 0.15, notes: loopAt('C#6/6 A5/10', 53, 72, 0.4, 4) },
    { name: 'halo', inst: 'rec:halopad', vol: 0.3, pan: -0.15, rev: 0.7, att: 2, notes: loopAt('G#4+E5/28', 71, 96, 0.35, 5) },
    { name: 'glass', inst: 'rec:celesta', vol: 0.35, pan: 0.55, rev: 0.7, dly: 0.5, notes: loopAt('B6/2 F#6/4', 31, 150, 0.3, 6) },
  ],
};
