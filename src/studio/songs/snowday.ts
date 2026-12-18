/*
 * "Snow Day": an original cool jazz piano trio in F, 118 beats a minute with a swing, the wintry, warm kind of
 * trio record that plays while it snows. The piano's left hand rocks a two-chord figure, the right hand plays
 * a simple tune in thirds; upright bass walks, a soft ride cymbal keeps time, and sleigh bells join softly in the last chorus.
 * Between: two piano solo choruses, a bridge leaning toward C, and a chorus for the bass.
 */
import type { Ev, StudioSong } from '../engine';
import { bass, comp, drums, form, mel, melLen, prog, voicing, vol, type Span } from '../compose';

const BAR = 16;
const VAMP = prog('Fmaj7:8 Gm7:8 Fmaj7:8 Gm7:8 Fmaj7:8 Gm7:8 Am7:8 D7:8');
const TUNE = prog('Bbmaj7 Am7 Gm7 C7 Fmaj7 D7 Gm7 C7');
// A bridge that leans toward C, then back home by B-flat minor.
const BRIDGE = prog('Dm9 G13 Cmaj9 Cmaj9 Bbmaj7 Bbm6 Gm7 C7');
const { total, part } = form([
  ['vamp', VAMP], ['tune', TUNE], ['vamp', VAMP], ['tune', TUNE], ['solo', TUNE], ['solo2', TUNE], ['vamp', VAMP],
  ['bridge', BRIDGE], ['bass', TUNE], ['vamp', VAMP], ['tune', TUNE], ['last', TUNE], ['vamp', VAMP],
]);

const right = ['D5/6 F5/2 A5/8', 'C5/6 E5/2 G5/8', 'Bb4/4 D5/4 F5/4 D5/4', 'E5/12 r/4', 'A4/6 C5/2 E5/8', 'F#5/6 D5/2 A4/8', 'Bb4/4 C5/4 D5/4 F5/4', 'E5/12 r/4'].join(' ');
const third = ['Bb4/6 D5/2 F5/8', 'A4/6 C5/2 E5/8', 'G4/4 Bb4/4 D5/4 Bb4/4', 'C5/12 r/4', 'F4/6 A4/2 C5/8', 'D5/6 A4/2 F#4/8', 'G4/4 A4/4 Bb4/4 D5/4', 'C5/12 r/4'].join(' ');
// A few bars of right-hand noodling for the solo chorus, sparse.
const solo = ['r/4 F5/2 G5/2 A5/4 C6/4', 'A5/8 G5/4 E5/4', 'r/4 D5/2 F5/2 Bb5/8', 'G5/4 E5/4 C5/8', 'r/4 A4/2 C5/2 E5/4 A5/4', 'F#5/8 D5/8', 'r/4 Bb4/4 D5/4 G5/4', 'E5/16'].join(' ');
const solo2 = ['D6/4 C6/2 A5/2 F5/4 D5/4', 'E5/6 G5/2 C6/8', 'Bb5/4 A5/2 G5/2 F5/4 D5/4', 'E5/4 G5/4 Bb5/8', 'A5/4 G5/2 F5/2 E5/4 C5/4', 'F#5/6 A5/2 C6/8', 'Bb5/4 G5/4 D5/4 F5/4', 'E5/12 r/4'].join(' ');
const bridge = ['A5/6 F5/2 E5/8', 'F5/6 E5/2 B4/8', 'E5/6 D5/2 G5/8', 'B4/12 r/4', 'D5/6 F5/2 A5/8', 'G5/6 F5/2 Db5/8', 'Bb4/4 D5/4 F5/4 G5/4', 'E5/12 r/4'].join(' ');
if ([right, third, solo, solo2, bridge].some(s => melLen(s) !== 8 * BAR)) throw new Error('snowday: lengths');

type F = (p: Span[]) => Ev[];
const len = (p: Span[]) => p.reduce((a, s) => a + s.d, 0);
const rock: F = p => comp(p, 'x-.x-.x-', n => voicing(n, 55, 3), 0.55);
const comping: F = p => comp(p, '..x-....x.......', n => voicing(n, 57, 4), 0.5);
const walk: F = p => bass(p, '1/4 3/4 5/4 6/4', 29, 0.85);
const two: F = p => bass(p, '1/8 5/8', 29, 0.85);
const kit: F = p => drums({ ride: 'x...x.3.x...x.3.', hatPedal: '....x.......x...' }, len(p));
// The bass takes a chorus: a busier walk in eighths, the piano only touching the chords.
const bassSolo: F = p => vol(bass(p, '1/2 2/2 3/2 5/2 6/2 5/2 3/2 2/2', 33, 0.85), 1.15);
const sparse: F = p => comp(p, '..x-............', n => voicing(n, 57, 4), 0.4);
const tune: F = () => [...mel(right, 0, 0.7), ...mel(third, 0, 0.55)];

export const SNOWDAY: StudioSong = {
  id: 'snowday', name: 'Snow Day', style: 'Winter jazz trio', bpm: 118, steps: total, swing: 0.3, swingUnit: 2,
  reverb: { secs: 1.8, bright: 0.45 }, level: 0.803,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'brush', vol: 0.6, rev: 0.15, notes: part({ vamp: kit, tune: kit, solo: kit, solo2: kit, bridge: kit, bass: p => vol(kit(p), 0.8), last: kit }) },
    { name: 'bells', inst: 'drums', kit: 'brush', vol: 1.0, pan: 0.3, rev: 0.3, notes: part({ last: p => drums({ jingle: '....x.......x...' }, len(p)) }) },
    { name: 'bass', inst: 'rec:upright', vol: 1.0, rev: 0.08, notes: part({ vamp: two, tune: walk, solo: walk, solo2: walk, bridge: walk, bass: bassSolo, last: walk }) },
    { name: 'left hand', inst: 'rec:piano', vol: 0.55, pan: -0.15, rev: 0.2, notes: part({ vamp: rock, tune: comping, solo: comping, solo2: comping, bridge: comping, bass: sparse, last: comping }) },
    { name: 'right hand', inst: 'rec:piano', vol: 0.5, pan: 0.1, rev: 0.2, notes: part({ tune: tune, solo: () => mel(solo, 0, 0.6), solo2: () => mel(solo2, 0, 0.6), bridge: () => mel(bridge, 0, 0.65), last: p => vol(tune(p), 1.05) }) },
  ],
};
