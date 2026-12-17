/*
 * "Rainy Window": original lo-fi hip hop in C, 78 beats a minute, swung sixteenths. A dusty electric
 * piano plays lazy jazz chords, a round bass, soft drums with a side-stick, record crackle and tape wobble
 * over everything. A kalimba plays the little tune; the second time a piano answers it.
 */
import type { StudioSong } from '../engine';
import { bass, comp, drums, mel, melLen, prog, progLen, seq, shift, voicing, vol, type Span } from '../compose';

const BAR = 16;
const A = prog('Fmaj9 Em7 A7b13 Dm9 G13 Cmaj9 Am9 Dm9:8 G7sus4:8');
const B = prog('Fmaj9 Fm6 Em7 A7b9 Dm9 G13 Cmaj9 Cmaj9');

// Kalimba: short phrases with space between them.
const tuneA = [
  'r/4 E5/2 G5/2 A5/4 G5/4', 'E5/6 D5/2 r/8',
  'r/4 C#5/2 E5/2 G5/4 F5/2 E5/2', 'F5/6 E5/2 D5/4 C5/4',
  'r/4 D5/2 F5/2 A5/4 G5/4', 'E5/6 G5/2 r/8',
  'r/4 E5/2 G5/2 C6/4 B5/4', 'A5/8 G5/4 F5/4',
].join(' ');
const tuneB = [
  'r/4 A5/2 G5/2 E5/4 C5/4', 'Ab4/6 C5/2 F5/8',
  'r/4 G5/2 E5/2 B4/4 D5/4', 'C#5/6 E5/2 G5/4 Bb5/4',
  'A5/6 F5/2 E5/4 C5/4', 'D5/4 B4/4 F5/8',
  'E5/12 D5/2 B4/2', 'C5/12 r/4',
].join(' ');
if (melLen(tuneA) !== 8 * BAR || melLen(tuneB) !== 8 * BAR) throw new Error('lofi: tune lengths');

// The keys hit each chord once, late and lazy, sometimes with a pushed second hit.
const keys = (p: Span[]) => comp(p, 'x-----------..o- x--------.o-----', n => voicing(n, 62, 4), 0.55);
const low = (p: Span[]) => bass(p, '1/6 r/2 5/2@0.6 1/4 r/2', 31, 0.75);
const beat = (bars: number) => drums({
  kick: 'x.....x...x..... x......x..x.....', rim: '....x.......x...', snare: '....x.......x...', hat: '5.3.5.3.5.3.5.33', ghost: '..........2....2',
}, bars * BAR);

const L = { a: progLen(A), b: progLen(B) };
const total = 2 * L.a + L.b + L.a;   // A (kalimba), A (kalimba and piano), B, A

export const LOFI: StudioSong = {
  id: 'lofi', name: 'Rainy Window', style: 'Lo-fi', bpm: 78, steps: total, swing: 0.2, swingUnit: 2,
  reverb: { secs: 1.6, bright: 0.3 }, tape: { lp: 6500, wow: 9, crackle: 0.08 }, level: 0.697,
  tracks: [
    { name: 'keys', inst: 'rhodes', vol: 0.6, pan: -0.15, rev: 0.2, lp: 3500, trem: 3.2,
      notes: seq([keys(A), L.a], [keys(A), L.a], [keys(B), L.b], [keys(A), L.a]) },
    { name: 'bass', inst: 'fingerbass', vol: 0.75, lp: 900,
      notes: seq([vol(low(A), 0.8), L.a], [low(A), L.a], [low(B), L.b], [low(A), L.a]) },
    { name: 'drums', inst: 'drums', kit: 'lofi', vol: 0.55, rev: 0.06, lp: 7000,
      notes: seq([drums({ hat: '5.3.5.3.5.3.5.33', rim: '....x.......x...' }, 4 * BAR), 4 * BAR], [beat(4), 4 * BAR], [beat(8), L.a], [beat(8), L.b], [beat(8), L.a]) },
    { name: 'kalimba', inst: 'kalimba', vol: 0.45, pan: 0.25, rev: 0.3,
      notes: [...mel(tuneA, 0, 0.7), ...shift(mel(tuneA, 0, 0.75), L.a), ...shift(mel(tuneA, 0, 0.7), 2 * L.a + L.b)] },
    { name: 'piano', inst: 'piano', vol: 0.4, pan: 0.1, rev: 0.3, lp: 4000,
      notes: shift(mel(tuneB, 0, 0.5), 2 * L.a) },
    { name: 'piano answer', inst: 'piano', vol: 0.28, pan: 0.3, rev: 0.35, lp: 4000,
      notes: shift(mel('r/8 C5/2 E5/2 G5/4 r/16 r/8 A4/2 C#5/2 F5/4 r/16 r/8 B4/2 D5/2 G5/4 r/16 r/8 C5/2 E5/2 B5/4 r/16', 0, 0.45), L.a) },
  ],
};
