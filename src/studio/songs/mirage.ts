/*
 * "Mirage": a desert caravan tune built on a real recording, not programmed drums: a CC0 Middle Eastern
 * hand-percussion loop (Freesound) at its own 90 beats a minute, over a recording of desert wind. The melody is
 * in the Hijaz mode (D Eb F# G A Bb C), the sound of the Arabic desert, on a recorded clarinet standing in for
 * a reed flute and a recorded solo violin; a nylon guitar plays an oud-like figure; cellos hold the drone.
 * Played with a player's unevenness throughout.
 */
import type { Ev, StudioSong } from '../engine';
import { feel, form, mel, midi, prog, type Span } from '../compose';

const BAR = 16;
const { total, at, part } = form([
  ['intro', prog('D:64')], ['a1', prog('D:128')], ['a2', prog('D:128')], ['b1', prog('Gm:32 Cm:32 Eb:32 D:32')],
  ['brk', prog('D:64')], ['a3', prog('D:128')], ['a4', prog('D:128')], ['b2', prog('Gm:32 Cm:32 Eb:32 D:32')], ['out', prog('D:128')],
]);
const A = ['D5/6 Eb5/2 F#5/8', 'G5/4 F#5/4 Eb5/4 D5/4', 'Eb5/6 F#5/2 G5/4 A5/4', 'A5/12 r/4', 'Bb5/4 A5/4 G5/4 F#5/4', 'G5/6 F#5/2 Eb5/8', 'F#5/4 Eb5/4 D5/4 C5/4', 'D5/12 r/4'].join(' ');
const B = ['D6/8 C6/4 Bb5/4', 'A5/8 G5/8', 'Eb6/8 D6/4 C6/4', 'Bb5/8 A5/4 G5/4', 'D6/4 C6/4 Bb5/4 G5/4', 'Bb5/8 G5/8', 'A5/6 G5/2 F#5/4 Eb5/4', 'D5/16'].join(' ');

type F = (p: Span[]) => Ev[];
const len = (p: Span[]) => p.reduce((a, s) => a + s.d, 0);
/** The recorded percussion loop, started every four bars so it stays locked to the song. */
const perc = (v: number): F => p => Array.from({ length: len(p) / 64 }, (_, k) => ({ t: p[0].t + 64 * k, d: 64, m: 60, v }));
/** An oud-like figure on the nylon guitar: the drone note picked, then a turn through the mode. */
const OUD: Record<string, string> = {
  D: 'D3/2 D3/2 Eb3/2 D3/2 F#3/2 D3/2 G3/2 F#3/2', Gm: 'G2/2 G2/2 A2/2 G2/2 Bb2/2 G2/2 D3/2 Bb2/2',
  Cm: 'C3/2 C3/2 D3/2 C3/2 Eb3/2 C3/2 G3/2 Eb3/2', Eb: 'Eb3/2 Eb3/2 F3/2 Eb3/2 G3/2 Eb3/2 Bb3/2 G3/2',
};
const oud = (v: number): F => p => p.flatMap(s => Array.from({ length: s.d / BAR }, (_, k) => mel(OUD[s.name], s.t + k * BAR, v)).flat());
const drone: F = p => p.flatMap(s => [{ t: s.t, d: s.d, m: midi(s.name === 'D' ? 'D2' : { Gm: 'G2', Cm: 'C3', Eb: 'Eb2' }[s.name]!), v: 0.4 }, ...(s.name === 'D' ? [{ t: s.t, d: s.d, m: midi('A2'), v: 0.3 }] : [])]);
const human = (ev: Ev[], seed: number, time = 0.12) => feel(ev, { seed, time, vel: 0.1, arc: 0.12, phrase: 8 * BAR, lilt: 0.12 });

export const MIRAGE: StudioSong = {
  id: 'mirage', name: 'Mirage', style: 'Desert, recorded percussion', bpm: 90, steps: total,
  reverb: { secs: 2.6, bright: 0.5 }, delay: { steps: 3, fb: 0.3 }, level: 1.02,
  tracks: [
    { name: 'desert wind', inst: 'rec:desertwind', vol: 0.3, att: 3, notes: [{ t: 0, d: total - 1, m: 60, v: 0.6 }] },
    { name: 'hand drums', inst: 'rec:arabperc', vol: 1.7, pan: 0.05, rev: 0.15, notes: part({ a1: perc(0.55), a2: perc(0.65), b1: perc(0.65), brk: perc(0.7), a3: perc(0.65), a4: perc(0.7), b2: perc(0.65), out: p => perc(0.5)(p.slice(0, 1)).filter(e => e.t < at.out + 64) }) },
    { name: 'cellos', inst: 'rec:vcellos', vol: 0.55, pan: -0.1, rev: 0.4, att: 0.8, notes: part({ intro: drone, a1: drone, a2: drone, b1: drone, a3: drone, a4: drone, b2: drone, out: drone }) },
    { name: 'oud guitar', inst: 'rec:nylon', vol: 0.5, pan: -0.35, rev: 0.25, notes: human(part({ a1: oud(0.5), a2: oud(0.55), b1: oud(0.55), a3: oud(0.55), a4: oud(0.6), b2: oud(0.55), out: p => oud(0.45)(p).filter(e => e.t < at.out + 4 * BAR) }), 1, 0.08) },
    { name: 'reed', inst: 'rec:vclarinet', vol: 0.25, pan: 0.15, rev: 0.4, dly: 0.15, att: 0.06, notes: human(part({ a1: () => mel(A, 0, 0.55), a3: () => mel(A, 0, 0.6) }), 2) },
    { name: 'violin', inst: 'rec:vsolovln', vol: 0.5, pan: 0.25, rev: 0.4, att: 0.06, notes: human(part({ a2: () => mel(A, 0, 0.55), b1: () => mel(B, 0, 0.6), a4: () => mel(A, 0, 0.6), b2: () => mel(B, 0, 0.6) }), 3) },
  ],
};
