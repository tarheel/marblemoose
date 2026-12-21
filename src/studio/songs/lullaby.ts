/*
 * Brahms, "Wiegenlied" (Cradle Song), Op. 49 No. 4 (1868, public domain), from the Mutopia Project's piano
 * edition (placed in the public domain by its typesetter). For Candy after dark: a music box plays the song over a
 * real harp (VSCO-2 CE); then a celesta, soft strings and a glockenspiel take turns, and the music box ends it alone.
 */
import type { Ev, StudioSong } from '../engine';
import { feel, mel, rubato, up, vol } from '../compose';

const BAR = 12, LEN = 18 * BAR;
const TUNE = 'r/12 r/4 r/4 G5/2 G5/2 Bb5/6 G5/2 G5/4 Bb5/4 r/4 G5/2 Bb5/2 Eb6/4 D6/6 C6/2 C6/4 Bb5/4 F5/2 G5/2 Ab5/4 F5/4 F5/2 G5/2 Ab5/4 r/4 F5/2 Ab5/2 D6/2 C6/2 Bb5/4 D6/4 Eb6/4 r/4 Eb5/2 Eb5/2 Eb6/8 C6/2 Ab5/2 Bb5/8 G5/2 Eb5/2 Ab5/4 Bb5/4 C6/4 Bb5/8 Eb5/2 Eb5/2 Eb6/8 C6/2 Ab5/2 Bb5/8 G5/2 Eb5/2 Ab5/4 G5/4 F5/4 Eb5/8 r/2 r/2';
const UPPER = 'G5+Bb5/4 Eb5+G5/2 G5+Bb5/6 G5+Bb5/4 Eb5+G5/2 G5+Bb5/6 G5+Bb5/4 Eb5+G5/4 Bb4/4 G5+Bb5/4 Eb5+G5/4 Bb4/4 G5+Bb5/4 Eb6+G6/4 Eb6+G6/4 Eb6+G6/4 D6+Ab6/4 Ab5+D6/4 G5+Bb5/4 Ab5+F5/4 F5+Bb4/4 Ab5+C6/4 Ab5+F5/4 F5+Bb4/4 Ab5+C6/4 Ab5+F5/4 Ab5+D6/4 Ab5+F6/4 G5+Eb6/4 G5+Bb5/4 Eb6+Db6+Eb5/4 C6+Ab5/2 Eb6+C6/6 C6+Ab5/2 Bb5+G5/2 G5+Eb5/2 Bb5+G5/6 G5+Eb5/2 F5+D5/2 D5+Bb4/2 F5+D5/2 C5+Ab4/2 F5+D5/2 Bb4+G4/2 G5+Eb5/8 r/2 Eb6+Db6+Eb5/4 C6+Ab5/2 Eb6+C6/6 C6+Ab5/2 Bb5+G5/2 G5+Eb5/2 Bb5+G5/6 G5+Eb5/2 F5+D5/2 Bb5/2 G5+Eb5/2 C6/2 Ab5+F5/2 D6/2 Eb6+Bb5+G5/8 r/2';
const LOWER = 'Eb2/4 G3/4 Bb2/4 Eb2/4 G3/4 Bb2/4 Eb2/4 G3/4 Bb2/4 Eb2/4 G3/4 Bb2/4 Eb2/4 Bb3/4 Bb2/4 Eb2/4 F3/4 Bb2/4 Eb2/4 F3/4 Bb2/4 Eb2/4 F3/4 Bb2/4 Eb2/4 Bb3/4 Bb2/4 Eb2/4 Bb3/4 Eb3/4 Eb2/4 Ab3/4 Ab2/4 Eb2/4 G3/4 Bb2/4 Eb2/4 F3/4 Bb2/4 Eb2/4 G3/4 Bb2/4 Eb2/4 Ab3/4 Ab2/4 Eb2/4 G3/4 Bb2/4 Eb2/4 Bb3/4 Bb2/4 Eb2/4 Bb2+Eb3+G3/4 r/2 r/2';
const at = (s: string, k: number, v: number) => mel(s, k * LEN, v);
const played = (ev: Ev[], seed: number, time = 0.1) => rubato(feel(ev, { seed, time, vel: 0.08, arc: 0.15, phrase: 4 * BAR, lilt: 0.1 }), 4 * BAR, 0.06);
/** The last pass slows down over its last four bars. */
const slowEnd = (ev: Ev[]): Ev[] => {
  const from = 4 * LEN - 4 * BAR, w = (t: number) => (t <= from ? t : from + (t - from) * (1 + 0.25 * ((t - from) / (4 * BAR))));
  return ev.map(e => { const a = w(e.t), b = w(e.t + e.d); return { ...e, t: a, d: b - a }; });
};
const STEPS = 4 * LEN + 3 * BAR;

export const LULLABY: StudioSong = {
  id: 'lullaby', name: "Brahms' Lullaby", style: 'Music box and harp', bpm: 72, steps: STEPS,
  reverb: { secs: 2.4, bright: 0.55 }, level: 0.873,
  tracks: [
    { name: 'music box', inst: 'musicbox', vol: 0.4, rev: 0.3, notes: slowEnd(played([...at(TUNE, 0, 0.7), ...at(TUNE, 2, 0.6), ...at(TUNE, 3, 0.65)], 4, 0.04)) },
    { name: 'celesta', inst: 'rec:celesta', vol: 0.25, pan: 0.2, rev: 0.4, notes: slowEnd(played([...at(TUNE, 1, 0.6), ...vol(up(at(TUNE, 2, 0.5), 12), 0.7)], 1)) },
    { name: 'harp', inst: 'rec:vharp', vol: 0.6, pan: -0.25, rev: 0.35, notes: slowEnd(played([0, 1, 2].flatMap(k => [...at(LOWER, k, 0.4), ...at(UPPER, k, 0.3)].map(e => ({ ...e, m: e.m > 84 ? e.m - 12 : e.m }))), 2, 0.06)) },
    { name: 'strings', inst: 'rec:vviolas', vol: 1.6, pan: 0.25, rev: 0.5, att: 0.5, notes: played(at(LOWER, 1, 0.3).map(e => ({ ...e, m: e.m < 48 ? e.m + 12 : e.m, d: 4 })), 3, 0.05) },
    { name: 'glock', inst: 'rec:glock', vol: 0.8, pan: 0.3, rev: 0.5, notes: slowEnd(played(up(at(TUNE, 2, 0.4), 12).filter(e => e.m <= 108), 5, 0.04)) },
  ],
};
