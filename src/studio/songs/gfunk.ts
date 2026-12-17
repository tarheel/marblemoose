/*
 * "Westside Roll": original West Coast G-funk in C minor, 92 beats a minute, lightly swung sixteenths.
 * A deep sliding synth bass, a laid-back kit with the clap on the snare, a high whistling sine lead that
 * glides between notes, an electric piano, and strings in the bridge.
 */
import type { StudioSong } from '../engine';
import { bass, comp, drums, mel, melLen, prog, progLen, seq, shift, voicing, vol, type Span } from '../compose';

const BAR = 16;
const A = prog('Cm9 Fm9 Abmaj7 G7#9 Cm9 Fm9 Abmaj7 G7#9');
const B = prog('Abmaj7 Bb13 Gm7 G7#9 Abmaj7 Bb13 Gm7 G7#9');
const INTRO = prog('Cm9 Fm9 Abmaj7 G7#9');

const whistleA = [
  'G5/8 Bb5/4 C6/4', 'Ab5/6 G5/2 F5/4 Eb5/4', 'G5/12 Eb5/4', 'F5/8 D5/4 B4/4',
  'C6/6 D6/2 Eb6/8', 'D6/4 C6/4 Ab5/4 G5/4', 'G5/4 Bb5/4 C6/4 Eb6/4', 'D6/12 r/4',
].join(' ');
const whistleB = [
  'C6/16', 'D6/8 G5/8', 'Bb5/12 F5/4', 'B5/8 Bb5/8',
  'C6/8 Eb6/8', 'D6/8 F6/8', 'D6/8 Bb5/8', 'B5/16',
].join(' ');
if (melLen(whistleA) !== 8 * BAR || melLen(whistleB) !== 8 * BAR) throw new Error('gfunk: tune lengths');

const groove = (p: Span[]) => bass(p, '1/4 r/2 1/2@0.6 8/2 5/2 7/2 8/2', 28, 0.9);
const keys = (p: Span[]) => comp(p, 'x-----..o-------', n => voicing(n, 63, 4), 0.55);
const strings = (p: Span[]) => comp(p, 'x---------------', n => voicing(n, 67, 3), 0.6);
const beat = (bars: number) => drums({
  kick: 'x.....x..x...... x.....x...x.x...', snare: '....x.......x...', clap: '....x.......x...',
  hat: '7.5.7.5.7.5.7.55', hatOpen: '..............3.', shaker: '..3...3...3...3.',
}, bars * BAR);

const L = { intro: progLen(INTRO), a: progLen(A), b: progLen(B) };
const at = { a1: L.intro, b: L.intro + L.a, a2: L.intro + L.a + L.b };
const total = at.a2 + L.a;

export const GFUNK: StudioSong = {
  id: 'gfunk', name: 'Westside Roll', style: 'G-funk', bpm: 92, steps: total, swing: 0.12, swingUnit: 2,
  reverb: { secs: 1.8, bright: 0.4 }, delay: { steps: 3, fb: 0.25 }, level: 0.337,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'boom', vol: 0.65, rev: 0.06,
      notes: seq([drums({ hat: '7.5.7.5.7.5.7.55' }, L.intro), L.intro], [beat(8), L.a], [beat(8), L.b], [beat(8), L.a]) },
    { name: 'bass', inst: 'moog', vol: 0.6, glide: 0.06, lp: 1200,
      notes: seq([[], L.intro], [groove(A), L.a], [groove(B), L.b], [groove(A), L.a]) },
    { name: 'keys', inst: 'rhodes', vol: 0.45, pan: -0.25, rev: 0.25, trem: 4,
      notes: seq([keys(INTRO), L.intro], [keys(A), L.a], [vol(keys(B), 0.8), L.b], [keys(A), L.a]) },
    { name: 'whistle', inst: 'whistle', vol: 0.22, pan: 0.15, glide: 0.09, vib: 28, rev: 0.3, dly: 0.2,
      notes: [...shift(mel('r/32 G5/16 F5/8 D5/8'), 0), ...shift(mel(whistleA, 0, 0.8), at.a1), ...shift(mel(whistleB, 0, 0.75), at.b), ...shift(mel(whistleA, 0, 0.85), at.a2)] },
    { name: 'strings', inst: 'strings', vol: 0.2, pan: 0.3, rev: 0.4, chorus: 0.3, notes: shift(strings(B), at.b) },
  ],
};
