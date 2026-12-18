/*
 * "Rainy Window": original lo-fi hip hop in C, 78 beats a minute, swung sixteenths. A dusty electric
 * piano plays lazy jazz chords, a round bass, soft drums with a side-stick, record crackle and tape wobble
 * over everything. A kalimba repeats one little motif; the second time a piano answers it, and the piano
 * leads the bridge. Later the drums drop away for a rain break where a jazz guitar plays a slow line, the
 * guitar doubles the piano in the second bridge, and a short tag leads back round.
 */
import type { Ev, StudioSong } from '../engine';
import { bass, comp, drums, form, mel, melLen, prog, progLen, shift, voicing, vol, type Span } from '../compose';

const BAR = 16;
const A = prog('Fmaj9 Em7 A7b13 Dm9 G13 Cmaj9 Am9 Dm9:8 G7sus4:8');
const B = prog('Fmaj9 Fm6 Em7 A7b9 Dm9 G13 Cmaj9 Cmaj9');

// Kalimba: one little motif (a pickup, a step up, a fall back), the same shape every two bars, moved to fit the chords.
const tuneA = [
  'r/4 E5/2 G5/2 A5/4 G5/4', 'E5/8 r/8',
  'r/4 E5/2 G5/2 A5/4 G5/4', 'F5/8 r/8',
  'r/4 D5/2 F5/2 A5/4 G5/4', 'E5/8 r/8',
  'r/4 E5/2 G5/2 B5/4 A5/4', 'F5/4 E5/2 D5/2 C5/8',
].join(' ');
// The bridge: the piano walks the same three-note fall down through the chords.
const tuneB = [
  'A5/4 G5/4 E5/8', 'Ab5/4 G5/4 F5/8',
  'G5/4 F#5/4 E5/8', 'G5/4 E5/4 C#5/8',
  'F5/4 E5/4 D5/8', 'F5/4 E5/4 D5/8',
  'E5/4 D5/4 B4/8', 'C5/12 r/4',
].join(' ');
if (melLen(tuneA) !== 8 * BAR || melLen(tuneB) !== 8 * BAR) throw new Error('lofi: tune lengths');

// The keys hit each chord once, late and lazy, sometimes with a pushed second hit.
const keys = (p: Span[]) => comp(p, 'x-----------..o- x--------.o-----', n => voicing(n, 62, 4), 0.55);
const low = (p: Span[]) => bass(p, '1/6 r/2 5/2@0.6 1/4 r/2', 31, 0.75);
const beat = (bars: number) => drums({
  kick: 'x.....x...x..... x......x..x.....', rim: '....x.......x...', snare: '....x.......x...', hat: '5.3.5.3.5.3.5.33', ghost: '..........2....2',
}, bars * BAR);

// The rain break: the drums drop to a side-stick and a jazz guitar plays a slow line over the A chords.
const gtrLine = ['C5/6 E5/2 G5/8', 'G5/6 E5/2 D5/8', 'C#5/6 E5/2 F5/8', 'E5/6 D5/2 A4/8', 'B4/6 D5/2 F5/8', 'E5/6 G5/2 B5/8', 'A5/6 G5/2 E5/8', 'D5/8 C5/8'].join(' ');
const TAG = prog('Fmaj9 Em7 Dm9 G7sus4');
if (melLen(gtrLine) !== 8 * BAR) throw new Error('lofi: guitar length');

// A (kalimba), A (kalimba and piano), B (piano), A, the rain break, B (piano and guitar), A, and a short tag.
const { total, part } = form([['a1', A], ['a2', A], ['b', B], ['a3', A], ['rain', A], ['b2', B], ['a4', A], ['tag', TAG]]);
type F = (p: Span[]) => Ev[];
const bars = (p: Span[]) => progLen(p) / BAR;
const all = <T extends string>(f: F, ...keys: T[]) => Object.fromEntries(keys.map(k => [k, f])) as Record<T, F>;
const kal = (v: number): F => () => mel(tuneA, 0, v);
const answer: F = () => mel('r/16 r/8 B4/2 D5/2 G5/4 r/16 r/8 A4/2 C5/2 F5/4 r/16 r/8 B4/2 D5/2 G5/4 r/16 r/8 C5/2 D5/2 G5/4', 0, 0.45);

export const LOFI: StudioSong = {
  id: 'lofi', name: 'Rainy Window', style: 'Lo-fi', bpm: 78, steps: total, swing: 0.2, swingUnit: 2,
  reverb: { secs: 1.6, bright: 0.3 }, tape: { lp: 6500, wow: 9, crackle: 0.08 }, level: 0.835,
  tracks: [
    { name: 'keys', inst: 'rec:epiano', vol: 0.6, pan: -0.15, rev: 0.2, lp: 3500, trem: 3.2,
      notes: part(all(keys, 'a1', 'a2', 'b', 'a3', 'rain', 'b2', 'a4', 'tag')) },
    { name: 'bass', inst: 'rec:upright', vol: 1.1, lp: 900,
      notes: part({ a1: p => vol(low(p), 0.8), ...all(low, 'a2', 'b', 'a3', 'b2', 'a4'), rain: p => vol(low(p), 0.75), tag: p => vol(low(p), 0.8) }) },
    { name: 'drums', inst: 'drums', kit: 'lofi', vol: 0.55, rev: 0.06, lp: 7000, notes: part({
      a1: p => [...drums({ hat: '5.3.5.3.5.3.5.33', rim: '....x.......x...' }, 4 * BAR), ...shift(beat(4), 4 * BAR)].filter(e => e.t < progLen(p)),
      ...all(p => beat(bars(p)), 'a2', 'b', 'a3', 'b2', 'a4'),
      rain: p => drums({ hat: '3.2.3.2.3.2.3.2.', rim: '....x.......x...' }, progLen(p), 0, 0.8),
      tag: p => drums({ hat: '5.3.5.3.5.3.5.33', rim: '....x.......x...' }, progLen(p)) }) },
    { name: 'kalimba', inst: 'kalimba', vol: 0.33, pan: 0.25, rev: 0.3,
      notes: part({ a1: kal(0.7), a2: kal(0.75), a3: kal(0.7), a4: kal(0.72), tag: () => mel('r/4 E5/2 G5/2 A5/4 G5/4 E5/8 r/8', 0, 0.6) }) },
    { name: 'piano', inst: 'rec:piano', vol: 1.0, pan: 0.1, rev: 0.3, lp: 4000, notes: part({ b: () => mel(tuneB, 0, 0.5), b2: () => mel(tuneB, 0, 0.5) }) },
    { name: 'piano answer', inst: 'rec:piano', vol: 0.8, pan: 0.3, rev: 0.35, lp: 4000, notes: part({ a2: answer, a4: answer }) },
    { name: 'guitar', inst: 'rec:jazzgtr', vol: 0.35, pan: -0.25, rev: 0.3, lp: 3500,
      notes: part({ rain: () => mel(gtrLine, 0, 0.6), b2: () => vol(mel(tuneB, 0, 0.5).map(e => ({ ...e, m: e.m - 12 })), 0.8) }) },
  ],
};
