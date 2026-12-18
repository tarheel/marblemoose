/*
 * "Westside Roll": original late-90s West Coast hip hop instrumental in A minor, 94 beats a minute, in the
 * spirit of the sparse, hard productions of that era. Very few parts: a booming kit with a clap on the snare
 * and steady sixteenth hats, a deep sliding synth bass that mostly sits on the root, and a staccato piano riff
 * in octaves that repeats all the way through. Strings only come in under the breakdown and the last section;
 * a soft, gliding whistled line floats over the later part.
 */
import type { Ev, StudioSong } from '../engine';
import { comp, drums, form, mel, melLen, prog, progLen, shift, up, voicing, vol, type Span } from '../compose';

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

// A high whistled line (soft, gliding) for the second half: one phrase over the four bars, mostly space.
const whistle = 'E6/8 r/4 C6/2 B5/2 A5/16 r/8 F6/4 D6/4 B5/12 r/4';
if (melLen(whistle) !== L4) throw new Error('gfunk: whistle length');
const rim = drums({ kick: 'x.......x.......', rim: '....x.......x...', hat: '6.3.6.3.6.3.6.3.' }, L4);

// Intro: piano alone (4 bars). 16 bars full, 8 bars breakdown (no bass, no snare), 16 bars full, 8 bars with
// the whistle over a side-stick, 16 bars full with the whistle now and then, the piano alone to close.
const { total, part } = form([['intro', LOOP], ['full', prog('Am Am Dm E7 Am Am Dm E7 Am Am Dm E7 Am Am Dm E7')], ['brk', prog('Am Am Dm E7 Am Am Dm E7')],
  ['full', prog('Am Am Dm E7 Am Am Dm E7 Am Am Dm E7 Am Am Dm E7')], ['air', prog('Am Am Dm E7 Am Am Dm E7')],
  ['full3', prog('Am Am Dm E7 Am Am Dm E7 Am Am Dm E7 Am Am Dm E7')], ['out', LOOP]]);
const n4 = (p: Span[]) => progLen(p) / L4;
const bassRep = (p: Span[]) => rep(mel(bassLine, 0, 0.9), n4(p));

export const GFUNK: StudioSong = {
  id: 'gfunk', name: 'Westside Roll', style: 'G-funk', bpm: 94, steps: total, swing: 0.06, swingUnit: 2,
  reverb: { secs: 1.4, bright: 0.4 }, delay: { steps: 3, fb: 0.3 }, level: 0.774,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'boom', vol: 1.2, rev: 0.05, notes: part({
      full: p => rep(beat, n4(p)), brk: p => rep(thin, n4(p)), air: p => rep(rim, n4(p)), full3: p => rep(beat, n4(p)) }) },
    { name: 'bass', inst: 'moog', vol: 1.0, glide: 0.05, lp: 900, notes: part({ full: bassRep, air: p => vol(bassRep(p), 0.8), full3: bassRep }) },
    { name: 'piano', inst: 'rec:piano', vol: 0.3, pan: 0.1, rev: 0.15, notes: part({
      intro: () => riff(0.7), full: p => rep(riff(0.8), n4(p)), brk: p => rep(vol(riff(0.8), 0.9), n4(p)), air: p => rep(vol(riff(0.8), 0.75), n4(p)),
      full3: p => rep(riff(0.8), n4(p)), out: () => riff(0.65) }) },
    { name: 'strings', inst: 'rec:strings', vol: 0.3, pan: -0.25, rev: 0.35, notes: part({
      brk: p => rep(strings, n4(p)), full3: p => rep(vol(strings, 0.8), n4(p)), out: () => vol(strings, 0.7) }) },
    { name: 'whistle', inst: 'whistle', vol: 0.035, pan: 0.2, rev: 0.4, dly: 0.3, glide: 0.06, vib: 12, notes: part({
      air: p => rep(mel(whistle, 0, 0.7), n4(p)), full3: () => [...mel(whistle, 2 * L4, 0.6), ...mel(whistle, 3 * L4, 0.6)] }) },
  ],
};
