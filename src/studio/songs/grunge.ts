/*
 * "Static Sky": original 90s alternative rock in E, 116 beats a minute, in the spirit of the dreamy, layered
 * fuzz of the early-90s Smashing Pumpkins records. Every chord keeps the open B and E strings ringing on top,
 * so the harmony shimmers. A chorused clean guitar opens with the riff, then a wall of fuzz guitars (left,
 * right and an octave layer) takes it over. Busy, rolling drums; a driven bass; a melodic overdriven guitar
 * line inside the wall in the choruses; a slow half-time bridge before the last chorus.
 */
import type { Ev, StudioSong } from '../engine';
import { arp, bass, comp, drums, form, mel, melLen, prog, shift, vol, type Span } from '../compose';

const BAR = 16;
/** Guitar voicings with the open B3 and E4 droning on top. */
const V: Record<string, number[]> = {
  Eadd9: [40, 47, 52, 56, 59, 64], 'C#m11': [37, 44, 49, 52, 59, 64], Aadd9: [45, 52, 57, 59, 64],
  Bsus4: [47, 54, 59, 64], 'G#m7': [44, 51, 56, 59, 64], 'F#m11': [42, 49, 54, 57, 59, 64],
  Dadd9: [38, 45, 50, 57, 59, 64], Cmaj7: [36, 43, 48, 55, 59, 64],
};
const voice = (n: string) => V[n];
const top = (n: string) => V[n].slice(-4);

// Chords move every half bar in places, with borrowed D and C chords under the ringing strings.
const RIFF = prog('Eadd9:8 Dadd9:8 Aadd9 Eadd9:8 Dadd9:8 Cmaj7:8 Bsus4:8');
const VERSE = prog('Eadd9:8 Dadd9:8 Aadd9 Eadd9:8 Dadd9:8 C#m11 G#m7:8 Aadd9:8 Eadd9 F#m11:8 Aadd9:8 Bsus4');
const CHORUS = prog('Aadd9 Bsus4:8 C#m11:8 Cmaj7 Dadd9:8 Eadd9:8 Aadd9 Bsus4:8 G#m7:8 C#m11:8 Bsus4:8 Eadd9');
const BRIDGE = prog('C#m11 Cmaj7 Aadd9 Aadd9 F#m11 Dadd9 Bsus4 Bsus4');
const { total, part } = form([
  ['intro', RIFF], ['riff', RIFF], ['verse', VERSE], ['chorus', CHORUS], ['riff', RIFF], ['verse', VERSE], ['chorus', CHORUS],
  ['bridge', BRIDGE], ['last', CHORUS], ['outro', RIFF],
]);

const line = ['E5/6 F#5/2 G#5/8', 'F#5/8 E5/8', 'E5/6 D5/2 B4/8', 'D5/8 E5/8', 'E5/6 F#5/2 A5/8', 'B5/8 G#5/8', 'G#5/4 E5/4 F#5/8', 'E5/12 r/4'].join(' ');
if (melLen(line) !== 8 * BAR) throw new Error('grunge: line length');

type F = (p: Span[]) => Ev[];
const strum = (pattern: string, v = 0.8): F => p => comp(p, pattern, voice, v);
const wall = strum('x-.x-.x-x-.x-.xo');
const ring = strum('x---------------', 0.7);
const picks: F = p => arp(p, [0, 2, 3, 4, 5, 4, 3, 2], 2, n => V[n].slice(1), 0.6, 4);
const octave: F = p => comp(p, 'x-x-x-x-x-x-x-x-', n => top(n).map(m => m + 12), 0.55);
const roots = (pattern: string, v = 0.85): F => p => bass(p, pattern, 28, v);
const bars = (p: Span[]) => p.reduce((a, s) => a + s.d, 0) / BAR;
const groove: F = p => [
  ...drums({ kick: 'x.....x.x.x...x. x.x...x...x..x..', snare: '....x.......x... ....x..3....x.3.', hat: 'x.x.x.x.x.x.x.x.', hatOpen: '..............x.' }, (bars(p) - 1) * BAR),
  ...shift(drums({ kick: 'x.......', snare: '....x.33', tomHi: '........x.x.....', tomMid: '..........x.x...', tomLo: '............x.xx' }, BAR), (bars(p) - 1) * BAR),
];
const loud: F = p => [
  ...drums({ kick: 'x.x...x.x.x...x.', snare: '....x.......x...', ride: 'x.x.x.x.x.x.x.x.', crash: 'x' + '.'.repeat(63) }, (bars(p) - 1) * BAR),
  ...shift(drums({ kick: 'x...............', snare: '....x.x.x3x3xxxx', tomHi: '........x.......', tomLo: '............x.x.' }, BAR), (bars(p) - 1) * BAR),
];
const half: F = p => drums({ kick: 'x.......x.......', snare: '........x.......', tomLo: '..3...3...3...3.', ride: 'x...x...x...x...' }, bars(p) * BAR, 0, 0.85);
const lead: F = () => mel(line, 0, 0.75);

export const GRUNGE: StudioSong = {
  id: 'grunge', name: 'Static Sky', style: '90s guitar rock', bpm: 116, steps: total,
  reverb: { secs: 2.2, bright: 0.45 }, delay: { steps: 3, fb: 0.3 }, level: 0.259,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'rock', vol: 1.3, rev: 0.15, notes: part({ riff: loud, verse: groove, chorus: loud, bridge: half, last: loud, outro: loud }) },
    { name: 'bass', inst: 'rec:ebass', vol: 1.6, lp: 1800, drive: 0.3,
      notes: part({ riff: roots('1/2'), verse: roots('1/6 1/2@0.6 1/4 5/4'), chorus: roots('1/2'), bridge: roots('1/32', 0.7), last: roots('1/2'), outro: roots('1/2') }) },
    { name: 'clean', inst: 'rec:cleangtr', vol: 0.45, pan: 0.3, rev: 0.35, chorus: 0.6, trem: 6, notes: part({ intro: picks, verse: picks, bridge: p => vol(picks(p), 0.9) }) },
    { name: 'fuzz left', inst: 'rec:distgtr', vol: 0.15, pan: -0.75, rev: 0.12, drive: 0.5, lp: 5200,
      notes: part({ riff: wall, verse: ring, chorus: wall, bridge: ring, last: wall, outro: wall }) },
    { name: 'fuzz right', inst: 'rec:distgtr', vol: 0.15, pan: 0.75, rev: 0.12, drive: 0.5, lp: 4800,
      notes: part({ riff: p => vol(wall(p), 0.95), chorus: p => vol(wall(p), 0.95), bridge: p => vol(ring(p), 0.9), last: p => vol(wall(p), 0.95), outro: p => vol(wall(p), 0.95) }) },
    { name: 'fuzz octave', inst: 'rec:distgtr', vol: 0.09, pan: 0, rev: 0.2, drive: 0.3, lp: 6000, notes: part({ chorus: octave, last: octave }) },
    { name: 'lead', inst: 'rec:drivegtr', vol: 0.3, pan: 0.1, rev: 0.35, dly: 0.3, vib: 16, notes: part({ chorus: lead, last: lead }) },
  ],
};
