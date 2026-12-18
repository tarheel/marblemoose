/*
 * "Great Red Spot": Jupiter's storm, made from a real thunderstorm recording (CC0, Freesound) and process music.
 * Under the storm, slow figures on loops of unrelated lengths (horns, cellos, a halo of synth, a high sine) turn
 * against each other in C minor without a written chord progression, so the music keeps shifting like the
 * storm's bands. Real players (VSCO-2 CE horns, cellos, violas) and timpani thunder now and then.
 */
import type { StudioSong } from '../engine';
import { feel, tapeLoop } from '../compose';

const STEPS = 640;                          // about 3 minutes at 52 beats a minute
const loopAt = (fig: string, period: number, from: number, v: number, seed: number) => feel(tapeLoop(fig, period, from, STEPS - 8, v), { seed, time: 0.1, vel: 0.12, arc: 0, lilt: 0 });

export const REDSPOT: StudioSong = {
  id: 'redspot', name: 'Great Red Spot', style: 'Process music, storm recording', bpm: 52, steps: STEPS,
  reverb: { secs: 5.5, bright: 0.4 }, delay: { steps: 6, fb: 0.4 }, level: 2.13,
  tracks: [
    { name: 'storm', inst: 'rec:storm', vol: 0.6, att: 4, notes: [{ t: 0, d: STEPS - 1, m: 60, v: 0.6 }] },
    { name: 'cellos', inst: 'rec:vcellos', vol: 0.45, pan: -0.15, rev: 0.45, att: 1.5, notes: loopAt('C3/24 G2/20', 60, 0, 0.4, 1) },
    { name: 'horns', inst: 'rec:vhorn', vol: 0.5, pan: 0.2, rev: 0.55, att: 0.8, notes: loopAt('Eb3/12 D3/4 C3/16', 79, 24, 0.4, 2) },
    { name: 'violas', inst: 'rec:vviolas', vol: 0.35, pan: -0.35, rev: 0.6, att: 1.5, notes: loopAt('G4/20 Ab4/16', 67, 48, 0.3, 3) },
    { name: 'halo', inst: 'rec:halopad', vol: 0.3, pan: 0.35, rev: 0.7, att: 2, notes: loopAt('C5+Eb5/24', 89, 72, 0.3, 4) },
    { name: 'high sine', inst: 'sine', vol: 0.025, pan: 0.5, rev: 0.7, dly: 0.5, vib: 14, glide: 0.2, notes: loopAt('Bb5/8 G5/12', 53, 120, 0.4, 5) },
    { name: 'timpani', inst: 'rec:timpani', vol: 1.9, rev: 0.6, notes: loopAt('C2/2 C2/2 G2/8', 113, 96, 0.5, 6) },
  ],
};
