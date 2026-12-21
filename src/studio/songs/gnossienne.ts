/*
 * Two of Satie's Gnossiennes (1890, public domain), as Satie wrote them (notes read from the Mutopia Project's
 * editions, by Frédéric Duperray and others, CC BY-SA 4.0), on a recorded real upright piano (VSCO-2 CE) with a
 * player's free, breathing time; Satie wrote them without bar lines. Grace notes are played on the beat.
 *   No. 1 for the Snow after dark: the piano, then a celesta an octave up and soft violas, over a night wind.
 *   No. 3 for the Moon after dark: the piano, then a soft gliding sine doubling the tune, and low strings.
 */
import type { Ev, StudioSong } from '../engine';
import { feel, mel, midi, rubato, up } from '../compose';

const BAR = 16;
const played = (ev: Ev[], seed: number, time = 0.15) => rubato(feel(ev, { seed, time, vel: 0.1, arc: 0.2, phrase: 2 * BAR, lilt: 0.1 }), 2 * BAR, 0.08);
/** Satie's left hand: the bass on the beat, the chord on beats 2 (held) and 4. */
const lh = (bars: [string, string][]): Ev[] => bars.flatMap(([b, c], i) => {
  const t = i * BAR, cs = c.split('+').map(midi);
  return [{ t, d: BAR, m: midi(b), v: 0.42 }, ...cs.map(m => ({ t: t + 4, d: 8, m, v: 0.3 })), ...cs.map(m => ({ t: t + 12, d: 4, m, v: 0.28 }))];
});
const FM: [string, string] = ['F2', 'Ab3+C4+F4'], BBM: [string, string] = ['Bb1', 'F3+Bb3+Db4'], CM: [string, string] = ['C3', 'Eb3+G3+C4'];

// No. 1, theme by theme: the tune and each bar's harmony.
const T1 = { tune: 'r/4 C5/2 Eb5/2 D5/4 C5/4 C5/0.5 B4/7.5 C5/0.5 B4/7.5 r/4 C5/2 Eb5/2 D5/4 C5/4 E5/0.5 F5/7.5 E5/0.5 F5/7.5 '
  + 'r/4 C5/2 Eb5/2 D5/4 C5/4 C5/0.5 B4/7.5 Ab4/0.5 G4/7.5 F4/0.5 G4/3.5 F4/0.5 G4/9.5 r/2 Ab4/0.5 G4/3.5 G4/0.5 F4/27.5',
  bars: [FM, FM, FM, FM, FM, FM, CM, FM, FM] };
const T2 = { tune: 'Ab4/0.5 Bb4/7.5 Ab4/0.5 G4/7.5 Ab4/0.5 Bb4/7.5 Ab4/0.5 G4/7.5 Ab4/0.5 G4/3.5 G4/0.5 F4/27.5', bars: [BBM, BBM, FM, FM] };
const T3 = { tune: 'r/2 C5/2 D5/2 E5/2 F5/2 G5/2 B5/2 G5/2 F5/4 G5/0.5 F5/11.5 G5/0.5 F5/7.5 F5/0.5 E5/7.5 Db5/0.5 C5/7.5 C5/0.5 B4/7.5 '
  + 'Ab4/0.5 G4/3.5 G4/0.5 F4/27.5', bars: [FM, FM, FM, FM, FM, FM] };
const T4 = { tune: 'r/4 C5/2 Eb5/2 D5/4 C5/4 C5/0.5 B4/15.5 r/4 C5/2 Eb5/2 D5/4 C5/4 E5/0.5 F5/15.5', bars: [FM, FM, FM, FM] };
const G1_FORM = [T1, T1, T2, T2, T3, T3, T2, T2, T4, T2];
const g1At = G1_FORM.reduce<number[]>((a, _th, i) => [...a, i ? a[i - 1] + G1_FORM[i - 1].bars.length * BAR : 0], []);
const G1_LEN = g1At[g1At.length - 1] + G1_FORM[G1_FORM.length - 1].bars.length * BAR;
const g1Tune = (from: number, to: number) => G1_FORM.flatMap((th, i) => (i >= from && i < to ? mel(th.tune, g1At[i], 0.55) : []));
const g1Left = G1_FORM.flatMap((th, i) => lh(th.bars).map(e => ({ ...e, t: e.t + g1At[i] })));
const g1Pad = G1_FORM.flatMap((th, i) => (i >= 4 && i < 8 ? th.bars.flatMap(([, c], k) => c.split('+').map(m => ({ t: g1At[i] + k * BAR, d: BAR, m: midi(m), v: 0.3 }))) : []));

export const GNOSSIENNE1: StudioSong = {
  id: 'gnossienne1', name: 'Gnossienne No. 1 (Satie)', style: 'Classical, real instruments', bpm: 63, steps: G1_LEN + 2 * BAR,
  reverb: { secs: 2.8, bright: 0.45 }, level: 0.816,
  tracks: [
    { name: 'night wind', inst: 'rec:snowwind', vol: 0.5, att: 4, notes: [{ t: 0, d: G1_LEN + 2 * BAR - 1, m: 60, v: 0.5 }] },
    { name: 'piano', inst: 'rec:vpiano', vol: 0.9, rev: 0.3, notes: played([...g1Tune(0, G1_FORM.length), ...g1Left], 1) },
    { name: 'celesta', inst: 'rec:celesta', vol: 0.3, pan: 0.25, rev: 0.5, notes: played(up(g1Tune(4, 8), 12), 2, 0.1) },
    { name: 'violas', inst: 'rec:vviolas', vol: 0.7, pan: -0.25, rev: 0.5, att: 0.6, notes: played(g1Pad, 3, 0.05) },
  ],
};

// No. 3, whole: the tune, the middle voices (treble and bass staves) and the bass, as written.
const G3 = { high: 'A5/2 A5/2 Eb5/2 Eb5/2 Gb5/2 Gb5/6 r/4 E5/2 E5/2 Eb5/2 Eb5/2 C5/2 C5/2 B4/2 B4/6 r/8 r/16 A5/2 A5/2 Eb5/2 Eb5/2 Gb5/2 Gb5/6 r/4 E5/2 E5/2 Eb5/2 Eb5/2 C5/2 C5/2 B4/2 B4/6 r/8 D5/4 B4/2 B4/2 C5/2 C5/6 B4/2 B4/6 r/8 D5/20 B4/2 B4/2 D5/2 D5/2 B4/2 B4/2 Ab4/2 A4/2 B4/2 D5/2 B4/2 A4/2 Ab4/2 A4/2 B4/2 D5/2 B4/2 A4/2 Ab4/2 A4/2 B4/2 D5/2 F5/2 F5/2 A4/2 A4/6 r/4 r/16 E5/2 E5/2 Bb4/2 Bb4/2 Db5/2 Db5/6 r/4 B4/2 B4/2 Bb4/2 Bb4/2 G4/2 G4/2 Gb4/2 Gb4/6 r/8 r/16 E5/2 E5/2 Bb4/2 Bb4/2 Db5/2 Db5/6 r/4 B4/2 B4/2 Bb4/2 Bb4/2 G4/2 G4/2 Gb4/2 Gb4/6 r/8 A4/16 E4/2 Gb4/2 G4/2 Bb4/2 B4/2 Db5/2 E5/2 Db5/2 B4/2 Bb4/2 G4/2 Gb4/2 E4/2 Gb4/2 G4/2 Bb4/2 B4/2 Db5/2 E5/2 Db5/2 B4/2 Bb4/2 G4/2 Gb4/2 E4/2 Gb4/2 G4/2 Bb4/2 B4/2 Db5/2 E5/2 Db5/2 D5/2 D5/6 r/8 r/16 E4/2 Gb4/2 G4/2 Bb4/2 B4/2 Db5/2 E5/2 Db5/2 B4/2 Bb4/2 G4/2 Gb4/2 E4/2 Gb4/2 G4/2 Bb4/2 B4/2 Db5/2 E5/2 Db5/2 B4/2 Bb4/2 G4/2 Gb4/2 E4/2 Gb4/2 G4/2 Bb4/2 B4/2 Db5/2 E5/2 Db5/2 D5/2 D5/6 r/8 A4/24 r/8 Ab4/24 r/8 Ab4/2 B4/2 C5/2 Eb5/2 D5/2 C5/2 B4/2 Ab4/2 C5/2 C5/6 r/8 D5/24 r/8 Ab4/2 B4/2 C5/2 Eb5/2 D5/2 C5/2 B4/2 Ab4/2 C5/2 C5/6 r/8 D5/16 A5/2 A5/2 Eb5/2 Eb5/2 Gb5/2 Gb5/6 r/4 E5/2 E5/2 Eb5/2 Eb5/2 C5/2 C5/2 B4/2 B4/6 r/8 r/16 A5/2 A5/2 Eb5/2 Eb5/2 Gb5/2 Gb5/6 r/4 E5/2 E5/2 Eb5/2 Eb5/2 C5/2 C5/2 B4/2 B4/6 r/4 B4/2 B4/2 E5/2 E5/6 r/8 r/16', midHigh: 'r/4 C4+E4+A4/8 C4+E4+A4/4 r/4 C4+E4+A4/8 C4+E4+A4/4 r/4 E4/8 E4/4 r/4 E4/8 E4/4 r/4 C4+E4+A4/8 C4+E4+A4/4 r/4 C4+E4+A4/8 C4+E4+A4/4 r/4 E4/8 E4/4 r/4 D4+F4/8 D4+F4/4 r/4 E4/8 E4/4 r/4 D4+F4/8 D4+F4/4 r/4 D4+F4/8 D4+F4/4 r/4 D4+F4/8 D4+F4/4 r/4 D4+F4/8 D4+F4/4 r/4 E4/8 C4+E4/4 r/4 C4+E4/8 C4+E4/4 r/4 E4/8 E4/4 r/4 E4/8 E4/4 r/4 D4/8 D4/4 r/4 D4/8 D4/4 r/4 E4/8 E4/4 r/4 E4/8 E4/4 r/4 D4/8 D4/4 r/4 Db4+Gb4/8 Db4+Gb4/4 r/4 E4/8 E4/4 r/4 E4/8 E4/4 r/4 E4/8 E4/4 r/4 E4/8 E4/4 r/4 D4/8 D4/4 r/4 D4/8 D4/4 r/4 E4/8 E4/4 r/4 E4/8 E4/4 r/4 E4/8 E4/4 r/4 E4/8 E4/4 r/4 D4/8 D4/4 r/4 C4+E4/8 C4+E4/4 r/4 C4+E4/8 C4+E4/4 r/4 C4+F4/8 C4+F4/4 r/4 C4+F4/8 C4+F4/4 r/4 C4+F4/8 C4+F4/4 r/4 C4+F4/8 C4+F4/4 r/4 D4+F4/8 D4+F4/4 r/4 D4+F4/8 D4+F4/4 r/4 C4+F4/8 C4+F4/4 r/4 C4+F4/8 C4+F4/4 r/4 D4+F4/8 D4+F4/4 r/4 C4+E4+A4/8 C4+E4+A4/4 r/4 C4+E4+A4/8 C4+E4+A4/4 r/4 E4/8 E4/4 r/4 E4/8 E4/4 r/4 C4+E4+A4/8 C4+E4+A4/4 r/4 C4+E4+A4/8 C4+E4+A4/4 r/4 E4/8 E4/4 r/4 E4/8 E4/4 r/4 E4/8 E4/4', midLow: 'r/16 r/16 r/4 G3+B3/8 G3+B3/4 r/4 G3+B3/8 G3+B3/4 r/16 r/16 r/4 G3+B3/8 G3+B3/4 r/4 A3/8 A3/4 r/4 Ab3+B3/8 Ab3+B3/4 r/4 A3/8 A3/4 r/4 A3/8 A3/4 r/4 A3/8 A3/4 r/4 A3/8 A3/4 r/4 A3+C4/8 A3/4 r/4 A3/8 A3/4 r/4 G3+B3/8 G3+B3/4 r/4 G3+B3/8 G3+B3/4 r/4 Gb3+B3/8 Gb3+B3/4 r/4 Gb3+B3/8 Gb3+B3/4 r/4 G3+B3/8 G3+B3/4 r/4 G3+B3/8 G3+B3/4 r/4 Gb3+B3/8 Gb3+B3/4 r/4 A3/8 A3/4 r/4 G3+B3/8 G3+B3/4 r/4 G3+B3/8 G3+B3/4 r/4 G3+B3/8 G3+B3/4 r/4 G3+B3/8 G3+B3/4 r/4 Gb3+B3/8 Gb3+B3/4 r/4 Gb3+B3/8 Gb3+B3/4 r/4 G3+B3/8 G3+B3/4 r/4 G3+B3/8 G3+B3/4 r/4 G3+B3/8 G3+B3/4 r/4 G3+B3/8 G3+B3/4 r/4 Gb3+B3/8 Gb3+B3/4 r/4 A3/8 A3/4 r/4 A3/8 A3/4 r/4 Ab3/8 Ab3/4 r/4 Ab3/8 Ab3/4 r/4 Ab3/8 Ab3/4 r/4 Ab3/8 Ab3/4 r/4 A3/8 A3/4 r/4 A3/8 A3/4 r/4 Ab3/8 Ab3/4 r/4 Ab3/8 Ab3/4 r/4 A3/8 A3/4 r/16 r/16 r/4 G3+B3/8 G3+B3/4 r/4 G3+B3/8 G3+B3/4 r/16 r/16 r/4 G3+B3/8 G3+B3/4 r/4 A3+C4/8 A3+C4/4 r/4 A3+C4/8 A3+C4/4', low: 'A2/16 A2/16 E2/16 E2/16 A2/16 A2/16 E2/16 D3/16 E2/16 D2/16 D2/16 D2/16 D2/16 A1/16 A2/16 E2/16 E2/16 B1/16 B1/16 E2/16 E2/16 B1/16 Gb1/16 E2/16 E2/16 E2/16 E2/16 B1/16 B1/16 E2/16 E2/16 E2/16 E2/16 B1/16 A1/16 A2/16 F2/16 F2/16 F2/16 F2/16 D2/16 D2/16 F2/16 F2/16 D2/16 A2/16 A2/16 E2/16 E2/16 A2/16 A2/16 E2/16 A1/16 A2/16' };
const G3_LEN = 54 * BAR, HALF = 28 * BAR;
const g3 = (s: string, v: number) => mel(s, 0, v);
const g3Tune = g3(G3.high, 0.55);

export const GNOSSIENNE3: StudioSong = {
  id: 'gnossienne3', name: 'Gnossienne No. 3 (Satie)', style: 'Classical, real instruments', bpm: 63, steps: G3_LEN + BAR,
  reverb: { secs: 3.4, bright: 0.45 }, delay: { steps: 6, fb: 0.3 }, level: 0.677,
  tracks: [
    { name: 'piano', inst: 'rec:vpiano', vol: 0.9, rev: 0.35, notes: played([...g3Tune, ...g3(G3.midHigh, 0.3), ...g3(G3.midLow, 0.3), ...g3(G3.low, 0.42)], 4) },
    { name: 'glide', inst: 'sine', vol: 0.06, pan: 0.1, rev: 0.5, dly: 0.3, vib: 30, glide: 0.1, notes: played(g3Tune.filter(e => e.t >= HALF && e.m > 0).map(e => ({ ...e, d: Math.max(e.d, 2) })), 5, 0.08) },
    { name: 'low strings', inst: 'rec:vcellos', vol: 1.2, pan: -0.2, rev: 0.5, att: 0.8, notes: played(g3(G3.low, 0.3).filter(e => e.t >= HALF).map(e => ({ ...e, m: e.m < 36 ? e.m + 12 : e.m })), 6, 0.05) },
  ],
};

