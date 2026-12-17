/*
 * "Neon Run": original 80s synth pop in A minor, 118 beats a minute. Drum machine with a gated snare,
 * a pulsing eighth-note synth bass, a sixteenth arpeggio through a ping-pong delay, a wide pad, a bright
 * FM piano, and a singing saw lead. Intro, verse, chorus, a break for the hook, verse, chorus.
 */
import type { StudioSong } from '../engine';
import { arp, bass, comp, drums, mel, melLen, prog, progLen, seq, shift, voicing, vol, up, type Span } from '../compose';

const BAR = 16;
const INTRO = prog('Am F C G');
const VERSE = prog('Am F C G Am F C G');
const CHORUS = prog('F G C Am F G E7sus4 E7');

const verse = [
  'E5/3 E5/3 D5/2 C5/4 A4/4', 'C5/3 C5/3 D5/2 E5/8',
  'G5/3 E5/3 D5/2 C5/4 E5/4', 'D5/12 r/4',
  'E5/3 E5/3 D5/2 C5/4 A4/4', 'C5/3 C5/3 D5/2 E5/4 F5/4',
  'G5/3 A5/3 G5/2 E5/4 C5/4', 'D5/8 B4/4 r/4',
].join(' ');
const chorus = [
  'A5/6 G5/2 F5/4 C5/4', 'B4/6 C5/2 D5/8',
  'E5/6 D5/2 C5/4 G5/4', 'A5/12 r/4',
  'A5/6 G5/2 F5/4 A5/4', 'B5/6 A5/2 G5/4 D5/4',
  'A5/8 B5/4 A5/4', 'G#5/12 r/4',
].join(' ');
// The hook the arp-synth sings in the intro and the break.
const hook = 'A5/2 E5/2 C6/2 B5/2 A5/2 E5/2 G5/4 F5/2 C5/2 A5/2 G5/2 F5/2 E5/2 C5/4 G5/2 E5/2 C6/2 B5/2 G5/2 E5/2 D5/4 B4/2 D5/2 G5/2 B5/2 D6/4 B5/4';
if (melLen(verse) !== 128 || melLen(chorus) !== 128 || melLen(hook) !== 64) throw new Error('synthpop: tune lengths');

const pad = (p: Span[]) => comp(p, 'x---------------', n => voicing(n, 62, 4), 0.6);
const pulse = (p: Span[]) => bass(p, '1/2 8/2@0.6 1/2 1/2@0.7 8/2@0.6 1/2 1/2@0.7 8/2@0.6', 33, 0.85);
const arps = (p: Span[]) => arp(p, [0, 1, 2, 3, 2, 1, 3, 4], 1, n => voicing(n, 69, 4, true), 0.55);
const stabs = (p: Span[]) => comp(p, '..x...x...x...x.', n => voicing(n, 71, 3), 0.55);
const beat = (bars: number, fill = true) => {
  const main = drums({ kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x3x3x3x3x3x3x3x3', clap: '....x.......x...' }, (bars - (fill ? 1 : 0)) * BAR);
  if (!fill) return main;
  return [...main, ...shift(drums({ kick: 'x.......', snare: '....x...x.x.xxxx', tomHi: '....x.x.', tomLo: '......x.x.x.' }, BAR), (bars - 1) * BAR)];
};
const crash = (at: number) => [{ t: at, d: 1, m: 0, v: 0.8, dr: 'crash' as const }];

const L = { intro: progLen(INTRO), verse: progLen(VERSE), chorus: progLen(CHORUS) };
// Intro 4, verse 8, chorus 8, break 4, verse 8, chorus 8.
const at = { verse1: L.intro, chorus1: L.intro + L.verse, brk: L.intro + L.verse + L.chorus };
const at2 = { verse2: at.brk + L.intro, chorus2: at.brk + L.intro + L.verse };
const total = at2.chorus2 + L.chorus;
const all = (f: (p: Span[]) => ReturnType<typeof pad>) => seq([f(INTRO), L.intro], [f(VERSE), L.verse], [f(CHORUS), L.chorus], [f(INTRO), L.intro], [f(VERSE), L.verse], [f(CHORUS), L.chorus]);

export const SYNTHPOP: StudioSong = {
  id: 'synthpop', name: 'Neon Run', style: '80s synth pop', bpm: 118, steps: total,
  reverb: { secs: 2.4, bright: 0.6 }, delay: { steps: 3, fb: 0.35 }, level: 0.363,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'linn', vol: 0.6, rev: 0.15,
      notes: [...seq([beat(4), L.intro], [beat(8), L.verse], [beat(8), L.chorus], [beat(4), L.intro], [beat(8), L.verse], [beat(8), L.chorus]), ...crash(at.verse1), ...crash(at.chorus1), ...crash(at.brk), ...crash(at2.chorus2)] },
    { name: 'bass', inst: 'synbass', vol: 0.5, bright: 0.45, notes: all(pulse) },
    { name: 'arp', inst: 'arp', vol: 0.16, pan: 0.35, dly: 0.35, rev: 0.2, bright: 0.4,
      notes: seq([arps(INTRO), L.intro], [vol(arps(VERSE), 0.7), L.verse], [arps(CHORUS), L.chorus], [arps(INTRO), L.intro], [vol(arps(VERSE), 0.7), L.verse], [arps(CHORUS), L.chorus]) },
    { name: 'pad', inst: 'pad', vol: 0.22, chorus: 0.6, rev: 0.4, notes: all(pad) },
    { name: 'fm piano', inst: 'dxpiano', vol: 0.35, pan: -0.35, rev: 0.25,
      notes: seq([[], L.intro], [[], L.verse], [stabs(CHORUS), L.chorus], [[], L.intro], [vol(stabs(VERSE), 0.8), L.verse], [stabs(CHORUS), L.chorus]) },
    { name: 'lead', inst: 'lead', vol: 0.3, vib: 12, rev: 0.3, dly: 0.25, bright: 0.45,
      notes: [...shift(mel(verse), at.verse1), ...shift(mel(chorus, 0, 0.9), at.chorus1), ...shift(mel(verse), at2.verse2), ...shift(mel(chorus, 0, 0.9), at2.chorus2)] },
    { name: 'lead low', inst: 'lead', vol: 0.14, pan: -0.3, rev: 0.3, bright: 0.3, notes: shift(up(mel(chorus, 0, 0.8), -12), at2.chorus2) },
    { name: 'hook', inst: 'square', vol: 0.2, pan: 0.2, dly: 0.4, rev: 0.3, notes: [...mel(hook), ...shift(mel(hook), at.brk)] },
  ],
};
