/*
 * "Westside Roll": original late-90s West Coast hip hop instrumental in A minor, 94 beats a minute, in the
 * spirit of the sparse, hard productions of that era. Very few parts: a booming kit with a clap on the snare
 * and steady sixteenth hats, a deep sliding synth bass that mostly sits on the root, and a staccato piano riff
 * in octaves that repeats all the way through. Strings only come in under the breakdown and the last section.
 */
import type { Ev, StudioSong } from '../engine';
import { comp, drums, mel, melLen, prog, seq, shift, up, voicing, vol } from '../compose';

const BAR = 16;
const LOOP = prog('Am Am Dm E7');

const piano = [
  'A4/2 r/2 A4/1 r/1 C5/2 r/2 B4/1 r/1 A4/2 E4/2', 'A4/2 r/2 A4/1 r/1 C5/2 r/2 E5/1 r/1 D5/2 C5/2',
  'D5/2 r/2 D5/1 r/1 F5/2 r/2 E5/1 r/1 D5/2 A4/2', 'G#4/2 r/2 G#4/1 r/1 B4/2 r/2 D5/1 r/1 E5/4',
].join(' ');
const bassLine = ['A1/6 r/2 A1/2 r/2 E2/2 G2/2', 'A1/8 r/4 C2/2 B1/2', 'D2/6 r/2 D2/2 r/2 A1/2 C2/2', 'E2/6 r/2 E1/4 G#1/2 B1/2'].join(' ');
if (melLen(piano) !== 4 * BAR || melLen(bassLine) !== 4 * BAR) throw new Error('gfunk: lengths');

const L4 = 4 * BAR;
/** Repeat a four-bar part n times. */
const rep = (ev: Ev[], n: number) => Array.from({ length: n }, (_, k) => shift(ev, k * L4)).flat();
const riff = (v: number) => [...mel(piano, 0, v), ...up(mel(piano, 0, v * 0.6), 12)];
const strings = comp(LOOP, 'x---------------', n => voicing(n, 57, 4), 0.55);
const beat = drums({
  kick: 'x.......x.x..... x.x.....x.....x.', snare: '....x.......x...', clap: '....x.......x...',
  hat: '7.4.7.4.7.4.7.47',
}, L4);
const thin = drums({ kick: 'x...............', hat: '6.3.6.3.6.3.6.3.' }, L4);

// Intro: piano alone (4 bars). Then 16 bars full, 8 bars breakdown (no bass, no snare), 16 bars full.
const at = { full1: L4, brk: 5 * L4, full2: 7 * L4 };
const total = 11 * L4;

export const GFUNK: StudioSong = {
  id: 'gfunk', name: 'Westside Roll', style: 'G-funk', bpm: 94, steps: total, swing: 0.06, swingUnit: 2,
  reverb: { secs: 1.4, bright: 0.4 }, level: 0.759,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'boom', vol: 1.2, rev: 0.05, notes: seq([[], L4], [rep(beat, 4), 4 * L4], [rep(thin, 2), 2 * L4], [rep(beat, 4), 4 * L4]) },
    { name: 'bass', inst: 'moog', vol: 1.0, glide: 0.05, lp: 900, notes: seq([[], L4], [rep(mel(bassLine, 0, 0.9), 4), 4 * L4], [[], 2 * L4], [rep(mel(bassLine, 0, 0.9), 4), 4 * L4]) },
    { name: 'piano', inst: 'rec:piano', vol: 0.3, pan: 0.1, rev: 0.15,
      notes: seq([riff(0.7), L4], [rep(riff(0.8), 4), 4 * L4], [rep(vol(riff(0.8), 0.9), 2), 2 * L4], [rep(riff(0.8), 4), 4 * L4]) },
    { name: 'strings', inst: 'rec:strings', vol: 0.3, pan: -0.25, rev: 0.35, notes: [...shift(rep(strings, 2), at.brk), ...shift(rep(vol(strings, 0.8), 4), at.full2)] },
  ],
};
