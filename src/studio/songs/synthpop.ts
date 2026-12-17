/*
 * "Neon Run": original 80s synth pop in A minor, 118 beats a minute, written as an instrumental the way
 * 80s synth instrumentals were: short punchy hooks instead of a sung line. A drum machine with a gated
 * snare, a pulsing eighth-note synth bass, a sixteenth arpeggio through a ping-pong delay, a wide pad,
 * big brass-section chord stabs (the riff), a bright FM piano that calls and the brass that answers, and
 * in the chorus a staccato square lead doubled an octave up.
 */
import type { StudioSong } from '../engine';
import { arp, bass, comp, drums, mel, melLen, prog, progLen, seq, shift, voicing, vol, up, type Span } from '../compose';

const BAR = 16;
const RIFF = prog('Am F C G');
const VERSE = prog('Am F C G Am F C G');
const CHORUS = prog('F G C Am F G E7sus4 E7');

// The verse: the FM piano calls in one bar, the brass answers in the next.
const call = [
  'E5/2 A5/2 B5/2 C6/4 B5/2 A5/2 E5/2', 'r/16', 'E5/2 G5/2 A5/2 B5/4 A5/2 G5/2 D5/2', 'r/16',
  'E5/2 A5/2 B5/2 C6/4 B5/2 A5/2 E5/2', 'r/16', 'E5/2 G5/2 C6/2 D6/4 C6/2 B5/2 G5/2', 'r/16',
].join(' ');
const answer = (p: Span[]) => comp(p, '................ ..x..x.x-.......', n => voicing(n, 70, 3), 0.75);
// The chorus hook: short repeated figures, each ending with a leap.
const hook = [
  'A5/2 r/1 A5/1 G5/2 A5/2 r/2 C6/2 A5/4', 'G5/2 r/1 G5/1 F5/2 G5/2 r/2 D6/2 B5/4',
  'E5/2 r/1 E5/1 D5/2 E5/2 r/2 G5/2 C6/4', 'C6/3 B5/3 A5/2 E5/4 r/4',
  'A5/2 r/1 A5/1 G5/2 A5/2 r/2 C6/2 A5/4', 'G5/2 r/1 G5/1 F5/2 G5/2 r/2 D6/2 B5/4',
  'A5/2 r/1 A5/1 B5/2 A5/2 r/2 E6/2 D6/4', 'B5/3 G#5/3 E5/2 B4/4 r/4',
].join(' ');
if (melLen(call) !== 128 || melLen(hook) !== 128) throw new Error('synthpop: tune lengths');

// The riff: brass chords on the syncopated "and"s, the shape every section comes back to.
const riff = (p: Span[]) => comp(p, 'x-.x-.x-.x-.x-x.', n => voicing(n, 69, 4), 0.85);
const pad = (p: Span[]) => comp(p, 'x---------------', n => voicing(n, 62, 4), 0.6);
const pulse = (p: Span[]) => bass(p, '1/2 8/2@0.6 1/2 1/2@0.7 8/2@0.6 1/2 1/2@0.7 8/2@0.6', 33, 0.85);
const arps = (p: Span[]) => arp(p, [0, 1, 2, 3, 2, 1, 3, 4], 1, n => voicing(n, 69, 4, true), 0.55);
const beat = (bars: number, fill = true) => {
  const main = drums({ kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x3x3x3x3x3x3x3x3', clap: '....x.......x...' }, (bars - (fill ? 1 : 0)) * BAR);
  if (!fill) return main;
  return [...main, ...shift(drums({ kick: 'x.......', snare: '....x...x.x.xxxx', tomHi: '....x.x.', tomLo: '......x.x.x.' }, BAR), (bars - 1) * BAR)];
};
const crash = (at: number) => [{ t: at, d: 1, m: 0, v: 0.8, dr: 'crash' as const }];

const L = { riff: progLen(RIFF), verse: progLen(VERSE), chorus: progLen(CHORUS) };
// Riff 4, verse 8, chorus 8, riff 4, verse 8, chorus 8, riff 4.
const at = { v1: L.riff, c1: L.riff + L.verse, r2: L.riff + L.verse + L.chorus, v2: 2 * L.riff + L.verse + L.chorus, c2: 2 * L.riff + 2 * L.verse + L.chorus, r3: 2 * L.riff + 2 * L.verse + 2 * L.chorus };
const total = at.r3 + L.riff;
type F = (p: Span[]) => ReturnType<typeof pad>;
const all = (fr: F, fv: F, fc: F) => seq([fr(RIFF), L.riff], [fv(VERSE), L.verse], [fc(CHORUS), L.chorus], [fr(RIFF), L.riff], [fv(VERSE), L.verse], [fc(CHORUS), L.chorus], [fr(RIFF), L.riff]);
const none: F = () => [];

export const SYNTHPOP: StudioSong = {
  id: 'synthpop', name: 'Neon Run', style: '80s synth pop', bpm: 118, steps: total,
  reverb: { secs: 2.4, bright: 0.6 }, delay: { steps: 3, fb: 0.35 }, level: 0.395,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'linn', vol: 0.6, rev: 0.15,
      notes: [...all(() => beat(4), () => beat(8), () => beat(8)), ...[at.v1, at.c1, at.r2, at.v2, at.c2, at.r3].flatMap(crash)] },
    { name: 'bass', inst: 'synbass', vol: 0.6, notes: all(pulse, pulse, pulse) },
    { name: 'arp', inst: 'arp', vol: 0.25, pan: 0.35, dly: 0.35, rev: 0.2, notes: all(arps, p => vol(arps(p), 0.8), arps) },
    { name: 'pad', inst: 'pad', vol: 0.15, pan: -0.1, rev: 0.45, notes: all(pad, pad, pad) },
    { name: 'brass', inst: 'rec:brass', vol: 0.45, pan: -0.15, rev: 0.3, notes: all(riff, answer, none) },
    { name: 'fm piano', inst: 'dxpiano', vol: 0.55, pan: 0.3, rev: 0.25, dly: 0.2,
      notes: [...shift(mel(call, 0, 0.8), at.v1), ...shift(mel(call, 0, 0.85), at.v2), ...shift(vol(comp(CHORUS, '..x...x...x...x.', n => voicing(n, 71, 3)), 0.45), at.c2)] },
    { name: 'hook', inst: 'square', vol: 0.24, pan: 0.1, rev: 0.25, dly: 0.25,
      notes: [...shift(mel(hook, 0, 0.9), at.c1), ...shift(mel(hook, 0, 0.9), at.c2)] },
    { name: 'hook octave', inst: 'saw', vol: 0.11, pan: -0.25, rev: 0.3, bright: 0.35,
      notes: [...shift(up(mel(hook, 0, 0.8), 12).filter(e => e.m <= 96), at.c1), ...shift(up(mel(hook, 0, 0.8), 12).filter(e => e.m <= 96), at.c2)] },
  ],
};
