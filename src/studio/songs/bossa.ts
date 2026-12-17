/*
 * "Copacabana Marbles": an original bossa nova in D, 132 beats a minute. Nylon guitar comps the
 * syncopated bossa pattern, upright bass plays the surdo's root-and-fifth, brushes and a rim click
 * keep the clave, a shaker runs sixteenths. A piano plays the tune (A, B), then vibes take the A and
 * the piano comes back for B in octaves.
 */
import type { StudioSong } from '../engine';
import { bass, comp, drums, mel, melLen, prog, progLen, seq, up, voicing, vol } from '../compose';

const A = prog('Dmaj9 Dmaj9 Em9 A13 F#m7 B7b9 Em9 A7sus4:8 A7b9:8');
const B = prog('Gmaj7 Gm6 F#m7 B7#9 Em9 A13 Dmaj9 Em9:8 A13:8');
const INTRO = prog('Dmaj9 Em9 Dmaj9 Em9:8 A13:8');
const BAR = 16;

const tuneA = [
  'r/2 E5/2 F#5/2 E5/4 C#5/2 A4/4', 'B4/6 C#5/2 A4/8',
  'r/2 F#5/2 G5/2 F#5/4 D5/2 B4/4', 'C#5/6 B4/2 r/2 F#4/2 G4/2 A4/2',
  'C#5/4 E5/4 A5/6 G#5/2', 'A5/4 F#5/2 D#5/2 C5/4 B4/4',
  'r/2 B4/2 D5/2 F#5/4 E5/2 D5/4', 'E5/6 D5/2 C#5/2 Bb4/2 A4/4',
].join(' ');
const tuneB = [
  'r/2 B4/2 D5/2 F#5/6 A5/4', 'G5/4 E5/4 D5/2 Bb4/6',
  'A4/6 C#5/2 E5/4 G#5/2 A5/2', 'A5/6 F#5/2 D5/4 D#5/4',
  'F#5/8 E5/4 D5/4', 'C#5/4 B4/2 A4/2 F#5/8',
  'A4/4 C#5/4 E5/8', 'D5/8 r/8',
].join(' ');
if (melLen(tuneA) !== 8 * BAR || melLen(tuneB) !== 8 * BAR) throw new Error('bossa: tune lengths');

// The guitar's two-bar pattern (fingers), and the thumb on the bass strings: root on one, fifth on three, each anticipated.
const GTR = 'x-.x-.x-..x-.x-. ..x-.x-...x-.x--';
const gtr = (p: ReturnType<typeof prog>) => comp(p, GTR, n => voicing(n, 63, 4), 0.7);
const thumb = (p: ReturnType<typeof prog>) => bass(p, '1/6 1/2@0.6 5/6 5/2@0.6', 38, 0.8);
const kit = (bars: number) => drums({
  kick: 'x.....5.x.....5.', rim: 'x..x..x...x..x.. ..x..x...x..x...', shaker: '7353735373537353', brush: 'x.......o.......',
}, bars * BAR);

const LEN = { intro: progLen(INTRO), a: progLen(A), b: progLen(B) };
const total = LEN.intro + 2 * (LEN.a + LEN.b);

export const BOSSA: StudioSong = {
  id: 'bossa', name: 'Copacabana Marbles', style: 'Bossa nova', bpm: 132, steps: total,
  swing: 0.06, swingUnit: 2, reverb: { secs: 1.8, bright: 0.45 }, level: 0.494,
  tracks: [
    { name: 'guitar', inst: 'rec:nylon', vol: 0.45, pan: -0.25, rev: 0.25,
      notes: seq([gtr(INTRO), LEN.intro], [gtr(A), LEN.a], [gtr(B), LEN.b], [gtr(A), LEN.a], [gtr(B), LEN.b]) },
    { name: 'bass', inst: 'rec:upright', vol: 1.2, pan: 0.05, rev: 0.08,
      notes: seq([vol(thumb(INTRO), 0.8), LEN.intro], [thumb(A), LEN.a], [thumb(B), LEN.b], [thumb(A), LEN.a], [thumb(B), LEN.b]) },
    { name: 'piano', inst: 'rec:piano', vol: 0.8, pan: 0.15, rev: 0.3,
      notes: seq([[], LEN.intro], [mel(tuneA, 0, 0.6), LEN.a], [mel(tuneB, 0, 0.62), LEN.b], [[], LEN.a], [[...mel(tuneB, 0, 0.66), ...up(mel(tuneB, 0, 0.5), -12)], LEN.b]) },
    { name: 'vibes', inst: 'rec:vibes', vol: 0.6, pan: 0.3, rev: 0.4, trem: 5.5,
      notes: seq([[], LEN.intro], [[], LEN.a], [comp(B, '..x.......x.....', n => voicing(n, 74, 3), 0.35), LEN.b], [mel(tuneA, 0, 0.8), LEN.a], [comp(B, '..x.......x.....', n => voicing(n, 74, 3), 0.3), LEN.b]) },
    { name: 'drums', inst: 'drums', kit: 'brush', vol: 0.55, rev: 0.12,
      notes: seq([drums({ shaker: '7353735373537353', rim: 'x..x..x...x..x.. ..x..x...x..x...' }, LEN.intro), LEN.intro], [kit(8), LEN.a], [kit(8), LEN.b], [kit(8), LEN.a], [kit(8), LEN.b]) },
  ],
};
