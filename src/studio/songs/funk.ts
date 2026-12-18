/*
 * "Cosmic Roller": original acid-jazz funk in E dorian, 116 beats a minute: disco four-on-the-floor with
 * open hats and tambourine, a finger bass locked to the kick, muted guitar chops, electric piano, string
 * swells and brass stabs in the chorus, and a horn section (trumpet and tenor sax) playing the tune. After two
 * verses and choruses, a breakdown for the rhythm section and an electric piano riff, a bridge the strings sing
 * in A minor, two more choruses around a quiet verse on the electric piano, and the intro's groove to close.
 */
import type { Ev, StudioSong } from '../engine';
import { bass, comp, drums, form, mel, melLen, prog, progLen, voicing, up, vol, type Span } from '../compose';

const BAR = 16;
const VERSE = prog('Em9:8 A13:8 Em9:8 A13:8 Em9:8 A13:8 Em9:8 A13:8 Em9:8 A13:8 Em9:8 A13:8 Em9:8 A13:8 Em9:8 A13:8');
const CHORUS = prog('Cmaj7 Bm7 Am9 D13 Gmaj7 F#m7 B7#9 B7#9');
const INTRO = prog('Em9:8 A13:8 Em9:8 A13:8 Em9:8 A13:8 Em9:8 A13:8');

const verse = [
  'r/2 B4/2 D5/2 E5/2 r/2 D5/1 E5/1 G5/4', 'F#5/3 E5/1 D5/2 B4/2 r/8',
  'r/2 B4/2 D5/2 E5/2 r/2 G5/1 A5/1 B5/4', 'A5/3 G5/1 F#5/2 E5/2 r/4 D5/2 E5/2',
  'G5/4 F#5/2 E5/2 D5/4 B4/4', 'C#5/6 D5/2 E5/8',
  'r/2 E5/2 G5/2 A5/2 B5/2 A5/2 G5/2 E5/2', 'F#5/12 r/4',
].join(' ');
const chorus = [
  'E5/4 G5/4 B5/6 A5/2', 'F#5/8 D5/4 B4/4', 'C5/4 E5/4 G5/4 B5/4', 'A5/6 F#5/2 B5/8',
  'B5/4 D6/4 F#5/8', 'A5/6 E5/2 C#5/8', 'D#5/4 F#5/4 A5/4 D6/4', 'B5/8 A5/4 F#5/4',
].join(' ');
if (melLen(verse) !== 8 * BAR || melLen(chorus) !== 8 * BAR) throw new Error('funk: tune lengths');

const vBass = (p: Span[]) => bass(p, '1/3 1/1@0.6 r/1 8/1 5/1 b7/1', 28, 0.9);
const cBass = (p: Span[]) => bass(p, '1/3 1/1@0.6 r/2 8/2 r/2 5/2 7/2 8/2', 28, 0.9);
const chops = (p: Span[]) => comp(p, '..x...x...x...x.', n => voicing(n, 66, 3), 0.7);
const keys = (p: Span[]) => comp(p, 'x--.......x-.x--', n => voicing(n, 62, 4), 0.55);
const stabs = (p: Span[]) => comp(p, '......x.x.......', n => voicing(n, 69, 3), 0.8);
const swell = (p: Span[]) => comp(p, 'x---------------', n => voicing(n, 67, 3), 0.55);
const beat = (bars: number, ghost = true) => drums({
  kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x5.5x5.5x5.5x5.5', hatOpen: '..x...x...x...x.', tamb: '3.5.3.5.3.5.3.5x',
  ...(ghost ? { ghost: '.......3.3....3.' } : {}),
}, bars * BAR);
const crash = (t: number) => ({ t, d: 1, m: 0, v: 0.8, dr: 'crash' as const });

// A bridge away from E: up to A minor, round by G and C, and back through the B7#9 to the groove.
const BRIDGE = prog('Am9 D13 Gmaj7 Cmaj7 F#m7b5 B7#9 Em9 Em9');
const bridge = ['E5/6 G5/2 B5/8', 'C6/6 B5/2 F#5/8', 'D5/6 F#5/2 B5/8', 'B5/6 G5/2 E5/8', 'A5/6 C6/2 E6/8', 'D#6/8 A5/8', 'G5/6 F#5/2 E5/8', 'B4/16'].join(' ');
// The electric piano's riff in the breakdown.
const riff = 'r/2 E5/1 G5/1 A5/2 B5/2 r/2 C#6/2 B5/2 A5/2 r/2 B4/2 D5/2 E5/2 r/2 F#5/2 E5/2 C#5/2';
if (melLen(bridge) !== 8 * BAR) throw new Error('funk: bridge length');

const { total, at, part } = form([
  ['intro', INTRO], ['v1', VERSE], ['c1', CHORUS], ['v2', VERSE], ['c2', CHORUS],
  ['brk', VERSE], ['bridge', BRIDGE], ['c3', CHORUS], ['v3', VERSE], ['c4', CHORUS], ['out', prog('Em9:8 A13:8 Em9:8 A13:8')],
]);
type P = (p: Span[]) => Ev[];
const bars = (p: Span[]) => progLen(p) / BAR;
const horns = (v: number): P => () => up(mel(v === 1 ? chorus : verse, 0, 0.9), -12);
const verseH: P = () => up(mel(verse), -12), chorusH: P = () => up(mel(chorus, 0, 0.9), -12);

export const FUNK: StudioSong = {
  id: 'funk', name: 'Cosmic Roller', style: 'Acid jazz funk', bpm: 116, steps: total, swing: 0.05, swingUnit: 2,
  reverb: { secs: 1.6, bright: 0.55 }, delay: { steps: 3, fb: 0.3 }, level: 0.545,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'disco', vol: 1.0, rev: 0.08, notes: [
      ...part({
        intro: p => drums({ hat: 'x5.5x5.5x5.5x5.5', kick: 'x...x...x...x...' }, progLen(p)),
        v1: p => beat(bars(p)), c1: p => beat(bars(p)), v2: p => beat(bars(p)), c2: p => beat(bars(p)),
        brk: p => [...drums({ kick: 'x...x...x...x...', hat: 'x5.5x5.5x5.5x5.5', ghost: '.......3.3....3.' }, 4 * BAR), ...beat(bars(p) - 4).map(e => ({ ...e, t: e.t + 4 * BAR }))],
        bridge: p => beat(bars(p), false), c3: p => beat(bars(p)), v3: p => beat(bars(p)), c4: p => beat(bars(p)),
        out: p => drums({ hat: 'x5.5x5.5x5.5x5.5', kick: 'x...x...x...x...', tamb: '3.5.3.5.3.5.3.5x' }, progLen(p)),
      }),
      ...(['v1', 'c1', 'v2', 'c2', 'bridge', 'c3', 'v3', 'c4'] as const).map(k => crash(at[k]))] },
    { name: 'bass', inst: 'rec:ebass', vol: 0.8, notes: part({ intro: vBass, v1: vBass, c1: cBass, v2: vBass, c2: cBass, brk: vBass, bridge: cBass, c3: cBass, v3: vBass, c4: cBass, out: vBass }) },
    { name: 'guitar', inst: 'rec:mutegtr', vol: 0.55, pan: 0.45, rev: 0.1, notes: part({ intro: chops, v1: chops, c1: chops, v2: chops, c2: chops, brk: chops, bridge: chops, c3: chops, v3: chops, c4: chops, out: chops }) },
    { name: 'keys', inst: 'rec:epiano', vol: 0.6, pan: -0.35, rev: 0.2, trem: 5, notes: part({
      intro: keys, v1: keys, c1: keys, v2: keys, c2: keys, brk: p => [...mel(riff + ' ' + riff, 0, 0.6), ...mel(riff + ' ' + riff, 4 * BAR, 0.65)].filter(e => e.t < progLen(p)),
      bridge: keys, c3: keys, v3: () => mel(verse, 0, 0.55), c4: keys, out: keys }) },
    { name: 'strings', inst: 'rec:strings', vol: 0.35, pan: 0.2, rev: 0.4, notes: part({ intro: swell, c1: swell, c2: swell, bridge: () => mel(bridge, 0, 0.7), c3: swell, c4: swell }) },
    { name: 'brass stabs', inst: 'rec:brass', vol: 0.6, pan: -0.1, rev: 0.25, notes: part({ c1: stabs, c2: stabs, c3: stabs, c4: stabs }) },
    // The horn section sings the tune: trumpet and tenor sax in unison (resting in the breakdown, the bridge and the last verse).
    { name: 'trumpet', inst: 'rec:trumpet', vol: 0.17, pan: 0.15, rev: 0.25, notes: part({ v1: verseH, c1: chorusH, v2: () => vol(verseH([]), 0.85), c2: chorusH, c3: chorusH, c4: horns(1) }) },
    { name: 'tenor sax', inst: 'rec:tenorsax', vol: 0.15, pan: -0.15, rev: 0.25, notes: part({ v1: verseH, c1: chorusH, v2: () => vol(verseH([]), 0.85), c2: chorusH, c3: chorusH, c4: horns(1) }) },
  ],
};
