/*
 * "Harbor Lights": original yacht rock in D, 100 beats a minute. Tight drums with sixteenth hats and
 * ghost notes, a smooth finger bass, electric piano on lush major-seventh chords, a clean chorused guitar
 * chopping the off-beats, a brass section on the chorus accents, a soft pad, and an alto sax singing
 * a short repeated phrase in the choruses, kept down inside the band (mood music, not a vocal line). After
 * two verses and choruses, a bridge in C and B-flat for a soft jazz guitar, a quiet verse, two last choruses
 * (the sax rests in the first), and the intro's chords twice to close.
 */
import type { Ev, StudioSong } from '../engine';
import { bass, comp, drums, form, mel, melLen, prog, progLen, shift, voicing, type Span } from '../compose';

const BAR = 16;
const VERSE = prog('Gmaj7 F#m7 Em9 A9sus4 Gmaj7 F#m7 Em9 A9sus4');
const CHORUS = prog('Bm9 E13 Gmaj7 A13 F#m7 Bm9 Em9 A9sus4');
const INTRO = prog('Gmaj7 F#m7 Em9 A9sus4');

// The sax only answers: a four-bar phrase in D, played twice in each chorus and once late in verse 2.
const riffC = 'r/4 F#5/2 E5/2 D5/4 C#5/4 B4/12 r/4 r/4 A4/2 B4/2 D5/4 E5/4 F#5/8 r/8';
const riffV = 'r/8 F#4/2 A4/2 B4/4 A4/8 r/8 r/8 E4/2 F#4/2 A4/4 E4/12 r/4';
if (melLen(riffC) !== 4 * BAR || melLen(riffV) !== 4 * BAR) throw new Error('yacht: riff lengths');

const keys = (p: Span[]) => comp(p, 'x-----..o-----.. ..x-----o-....x-', n => voicing(n, 62, 4), 0.55);
const chops = (p: Span[]) => comp(p, '....x-......x-..', n => voicing(n, 69, 3), 0.6);
const low = (p: Span[]) => bass(p, '1/3 1/1@0.5 r/2 5/2 8/3 7/1@0.6 5/2 r/2', 28, 0.85);
const pad = (p: Span[]) => comp(p, 'x---------------', n => voicing(n, 67, 3), 0.5);
const hits = (p: Span[]) => comp(p, 'x-.........x-...', n => voicing(n, 69, 4), 0.75);
const beat = (bars: number) => drums({
  kick: 'x......x..x..... x......x.x......', snare: '....x.......x...', ghost: '.......3.3....3.', hat: 'x4x4x4x4x4x4x4x4', shaker: '..5...5...5...5.',
}, bars * BAR);
const crash = (t: number) => ({ t, d: 1, m: 0, v: 0.7, dr: 'crash' as const });

// The bridge: a turn to C and B-flat (borrowed from D minor) before sliding home; a jazz guitar plays it softly.
const BRIDGE = prog('Cmaj7 Bm9 Bbmaj7 A13 Gmaj7 F#m7 Em9 A9sus4');
const bridge = ['E5/6 D5/2 B4/8', 'C#5/6 D5/2 F#5/8', 'F5/6 D5/2 A4/8', 'G4/4 B4/4 C#5/4 E5/4', 'F#5/6 E5/2 D5/8', 'C#5/6 E5/2 A5/8', 'G5/6 F#5/2 E5/4 D5/4', 'E5/16'].join(' ');
if (melLen(bridge) !== 8 * BAR) throw new Error('yacht: bridge length');

const { total, at, part } = form([
  ['intro', INTRO], ['v1', VERSE], ['c1', CHORUS], ['v2', VERSE], ['c2', CHORUS],
  ['bridge', BRIDGE], ['brk', VERSE], ['c3', CHORUS], ['c4', CHORUS], ['out', prog('Gmaj7 F#m7 Em9 A9sus4 Gmaj7 F#m7 Em9 A9sus4')],
]);
type F = (p: Span[]) => Ev[];
const bars = (p: Span[]) => progLen(p) / BAR;
const full: F = p => beat(bars(p));
const soft: F = p => drums({ kick: 'x.......x.......', hat: 'x4x4x4x4x4x4x4x4', shaker: '..5...5...5...5.', rim: '....x.......x...' }, progLen(p), 0, 0.85);
const all = <T extends string>(f: F, ...keys: T[]) => Object.fromEntries(keys.map(k => [k, f])) as Record<T, F>;
const sax = (t: number, v = 0.7) => [...shift(mel(riffC, 0, v), t), ...shift(mel(riffC, 0, v), t + 4 * BAR)];

export const YACHT: StudioSong = {
  id: 'yacht', name: 'Harbor Lights', style: 'Yacht rock', bpm: 100, steps: total, swing: 0.04, swingUnit: 2,
  reverb: { secs: 2, bright: 0.55 }, delay: { steps: 3, fb: 0.25 }, level: 0.599,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'acoustic', vol: 0.75, rev: 0.12, notes: [
      ...part({ intro: p => drums({ hat: 'x4x4x4x4x4x4x4x4', kick: 'x.......x.......' }, progLen(p)), ...all(full, 'v1', 'c1', 'v2', 'c2', 'bridge', 'c3', 'c4'), brk: soft, out: soft }),
      ...(['v1', 'c1', 'v2', 'c2', 'bridge', 'c3', 'c4'] as const).map(k => crash(at[k]))] },
    { name: 'bass', inst: 'rec:ebass', vol: 0.85, notes: part(all(low, 'intro', 'v1', 'c1', 'v2', 'c2', 'bridge', 'brk', 'c3', 'c4', 'out')) },
    { name: 'keys', inst: 'rec:epiano', vol: 0.7, pan: -0.3, rev: 0.25, trem: 4.5, notes: part(all(keys, 'intro', 'v1', 'c1', 'v2', 'c2', 'bridge', 'brk', 'c3', 'c4', 'out')) },
    { name: 'guitar', inst: 'rec:cleangtr', vol: 0.45, pan: 0.45, rev: 0.2, chorus: 0.6, notes: part(all(chops, 'v1', 'c1', 'v2', 'c2', 'c3', 'c4')) },
    { name: 'jazz guitar', inst: 'rec:jazzgtr', vol: 0.32, pan: 0.2, rev: 0.35, dly: 0.2, notes: part({ bridge: () => mel(bridge, 0, 0.7) }) },
    { name: 'pad', inst: 'pad', vol: 0.12, pan: 0, rev: 0.4, chorus: 0.4, bright: 0.3, notes: part(all(pad, 'intro', 'c1', 'c2', 'bridge', 'c3', 'c4', 'out')) },
    { name: 'brass', inst: 'rec:brass', vol: 0.4, pan: -0.15, rev: 0.25, notes: part(all(hits, 'c1', 'c2', 'c3', 'c4')) },
    { name: 'sax', inst: 'rec:altosax', vol: 0.2, pan: 0.25, rev: 0.4, dly: 0.2,
      notes: [...sax(at.c1), ...sax(at.c2), ...sax(at.c4), ...shift(mel(riffV, 0, 0.65), at.v2 + 4 * BAR), ...shift(mel(riffV, 0, 0.6), at.brk + 4 * BAR)] },
  ],
};
