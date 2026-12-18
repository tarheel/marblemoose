/*
 * "Neon Run": original 80s synth pop in A minor, 118 beats a minute, written as an instrumental the way
 * 80s synth instrumentals were: short punchy hooks instead of a sung line. A drum machine with a gated
 * snare, a pulsing eighth-note synth bass, a sixteenth arpeggio through a ping-pong delay, a wide pad,
 * big brass-section chord stabs (the riff), a bright FM piano that calls and the brass that answers, and
 * in the chorus a staccato square lead doubled an octave up. After two verses and choruses: a half-time
 * bridge with a long synth-strings line, a breakdown that builds back up, a third verse, two last choruses
 * and the riff to close.
 */
import type { Ev, StudioSong } from '../engine';
import { arp, bass, comp, drums, form, mel, melLen, prog, progLen, shift, voicing, vol, up, type Span } from '../compose';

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

// The bridge: slower-moving chords under a long synth-strings line, the drums at half time.
const BRIDGE = prog('Dm9 Am7 Fmaj7 Cmaj7 Dm9 Am7 E7sus4 E7');
const bridge = ['F5/8 E5/4 D5/4', 'E5/12 C5/4', 'A5/8 C6/4 A5/4', 'G5/12 E5/4', 'F5/8 A5/4 C6/4', 'E6/8 C6/8', 'B5/8 A5/8', 'G#5/16'].join(' ');
if (melLen(bridge) !== 128) throw new Error('synthpop: bridge length');

const { total, at, part } = form([
  ['r1', RIFF], ['v1', VERSE], ['c1', CHORUS], ['r2', RIFF], ['v2', VERSE], ['c2', CHORUS],
  ['bridge', BRIDGE], ['brk', VERSE], ['v3', VERSE], ['c3', CHORUS], ['c4', CHORUS], ['r3', RIFF],
]);
type F = (p: Span[]) => Ev[];
const bars = (p: Span[]) => progLen(p) / BAR;
const all = <T extends string>(f: F, ...keys: T[]) => Object.fromEntries(keys.map(k => [k, f])) as Record<T, F>;
const full: F = p => beat(bars(p));
const half: F = p => drums({ kick: 'x...............', snare: '........x.......', hat: 'x.x.x.x.x.x.x.x.' }, progLen(p));
const build: F = p => [...drums({ kick: 'x...x...x...x...', hat: 'x3x3x3x3x3x3x3x3' }, 4 * BAR), ...shift(beat(4), 4 * BAR)].filter(e => e.t < progLen(p));
const hookOn = (v: number, oct = false): F => () => oct ? up(mel(hook, 0, v), 12).filter(e => e.m <= 96) : mel(hook, 0, v);

export const SYNTHPOP: StudioSong = {
  id: 'synthpop', name: 'Neon Run', style: '80s synth pop', bpm: 118, steps: total,
  reverb: { secs: 2.4, bright: 0.6 }, delay: { steps: 3, fb: 0.35 }, level: 0.459,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'linn', vol: 0.5, rev: 0.15, notes: [
      ...part({ ...all(p => beat(bars(p)), 'r1', 'r2', 'r3'), ...all(full, 'v1', 'c1', 'v2', 'c2', 'v3', 'c3', 'c4'), bridge: half, brk: build }),
      ...(['v1', 'c1', 'r2', 'v2', 'c2', 'bridge', 'brk', 'v3', 'c3', 'c4', 'r3'] as const).flatMap(k => crash(at[k]))] },
    { name: 'bass', inst: 'synbass', vol: 0.6, notes: part({ ...all(pulse, 'r1', 'v1', 'c1', 'r2', 'v2', 'c2', 'brk', 'v3', 'c3', 'c4', 'r3'), bridge: p => bass(p, '1/8 5/8', 33, 0.8) }) },
    { name: 'arp', inst: 'arp', vol: 0.25, pan: 0.35, dly: 0.35, rev: 0.2, notes: part({
      ...all(arps, 'r1', 'c1', 'r2', 'c2', 'brk', 'c3', 'c4', 'r3'), ...all(p => vol(arps(p), 0.8), 'v1', 'v2', 'v3'), bridge: p => vol(arps(p), 0.6) }) },
    { name: 'pad', inst: 'pad', vol: 0.15, pan: -0.1, rev: 0.45, notes: part(all(pad, 'r1', 'v1', 'c1', 'r2', 'v2', 'c2', 'bridge', 'v3', 'c3', 'c4', 'r3')) },
    { name: 'brass', inst: 'rec:brass', vol: 0.45, pan: -0.15, rev: 0.3, notes: part({
      ...all(riff, 'r1', 'r2', 'r3'), ...all(answer, 'v1', 'v2', 'v3'), brk: p => riff(p).filter(e => e.t >= 4 * BAR) }) },
    { name: 'synth strings', inst: 'rec:synthstrings', vol: 0.35, pan: 0.15, rev: 0.45, notes: part({ bridge: () => mel(bridge, 0, 0.7) }) },
    { name: 'fm piano', inst: 'dxpiano', vol: 0.55, pan: 0.3, rev: 0.25, dly: 0.2, notes: part({
      v1: () => mel(call, 0, 0.8), v2: () => mel(call, 0, 0.85), v3: () => mel(call, 0, 0.8),
      c2: p => vol(comp(p, '..x...x...x...x.', n => voicing(n, 71, 3)), 0.45), c4: p => vol(comp(p, '..x...x...x...x.', n => voicing(n, 71, 3)), 0.45) }) },
    { name: 'hook', inst: 'square', vol: 0.16, pan: 0.1, rev: 0.25, dly: 0.25, notes: part({ c1: hookOn(0.9), c2: hookOn(0.9), c3: hookOn(0.85), c4: hookOn(0.9) }) },
    { name: 'hook octave', inst: 'saw', vol: 0.07, pan: -0.25, rev: 0.3, bright: 0.35, notes: part({ c1: hookOn(0.8, true), c2: hookOn(0.8, true), c4: hookOn(0.8, true) }) },
  ],
};
