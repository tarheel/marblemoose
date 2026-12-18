/*
 * "Copacabana Marbles": an original bossa nova in D, 132 beats a minute. Nylon guitar comps the
 * syncopated bossa pattern, upright bass plays the surdo's root-and-fifth, brushes and a rim click
 * keep the clave, a shaker runs sixteenths. A piano plays the tune (A, B), then vibes take the A and
 * the piano comes back for B in octaves. A bridge in B minor brings soft strings; then a quiet chorus for
 * guitar and bass alone, and a last A and B with the strings, ending on the intro's chords.
 */
import type { StudioSong } from '../engine';
import { bass, comp, drums, form, mel, melLen, prog, progLen, up, voicing, vol, type Span } from '../compose';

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

// The bridge: away to B minor and C9, home by the ii-V. Soft strings join here and stay.
const C = prog('Bm9 E13 Am9 D7b9 Gmaj7 C9 F#m7:8 B7b9:8 Em9:8 A13:8');
const tuneC = [
  'F#5/6 E5/2 D5/4 C#5/4', 'D5/8 r/4 G#4/2 B4/2', 'E5/6 D5/2 C5/4 B4/4', 'A4/8 r/4 F#4/2 A4/2',
  'B4/6 D5/2 F#5/8', 'E5/6 D5/2 Bb4/8', 'A4/4 C#5/4 D#5/4 C5/4', 'B4/6 G4/2 C#5/8',
].join(' ');
const tuneC2 = tuneC.replace('A4/4 C#5/4 D#5/4 C5/4 B4/6 G4/2 C#5/8', 'A4/4 C#5/4 F#5/4 D#5/4 D5/8 C#5/8');
if (melLen(tuneC) !== 8 * BAR || melLen(tuneC2) !== 8 * BAR) throw new Error('bossa: bridge lengths');

const { total, part } = form([
  ['intro', INTRO], ['a1', A], ['b1', B], ['a2', A], ['b2', B], ['c1', C], ['c2', C],
  ['a3', A], ['b3', B], ['a4', A], ['b4', B], ['out', prog('Dmaj9 Em9 Dmaj9 Em9:8 A13:8 Dmaj9 Em9 Dmaj9 Em9:8 A13:8')],
]);
const strings = (p: Span[], v: number) => p.flatMap(s => voicing(s.name, 66, 3).map(m => ({ t: s.t, d: s.d, m, v })));
const softKit = (p: Span[]) => drums({ shaker: '5232523252325232', rim: 'x..x..x...x..x.. ..x..x...x..x...' }, progLen(p), 0, 0.8);

export const BOSSA: StudioSong = {
  id: 'bossa', name: 'Copacabana Marbles', style: 'Bossa nova', bpm: 132, steps: total,
  swing: 0.06, swingUnit: 2, reverb: { secs: 1.8, bright: 0.45 }, level: 0.518,
  tracks: [
    { name: 'guitar', inst: 'rec:nylon', vol: 0.45, pan: -0.25, rev: 0.25, notes: part({
      intro: gtr, a1: gtr, b1: gtr, a2: gtr, b2: gtr, c1: gtr, c2: gtr, a3: gtr, b3: gtr, a4: gtr, b4: gtr, out: p => vol(gtr(p), 0.85) }) },
    { name: 'bass', inst: 'rec:upright', vol: 1.2, pan: 0.05, rev: 0.08, notes: part({
      intro: p => vol(thumb(p), 0.8), a1: thumb, b1: thumb, a2: thumb, b2: thumb, c1: thumb, c2: thumb,
      a3: p => vol(thumb(p), 0.85), b3: p => vol(thumb(p), 0.85), a4: thumb, b4: thumb, out: p => vol(thumb(p), 0.8) }) },
    { name: 'piano', inst: 'rec:piano', vol: 0.8, pan: 0.15, rev: 0.3, notes: part({
      a1: () => mel(tuneA, 0, 0.6), b1: () => mel(tuneB, 0, 0.62),
      b2: () => [...mel(tuneB, 0, 0.66), ...up(mel(tuneB, 0, 0.5), -12)],
      c1: () => mel(tuneC, 0, 0.6),
      c2: p => comp(p, '......x.......x.', n => voicing(n, 62, 3), 0.3),
      a3: p => comp(p, '..x.......x.....', n => voicing(n, 64, 3), 0.25),
      b3: p => comp(p, '..x.......x.....', n => voicing(n, 64, 3), 0.25),
      a4: () => [...mel(tuneA, 0, 0.6), ...up(mel(tuneA, 0, 0.42), -12)],
      b4: () => mel(tuneB, 0, 0.6),
      out: () => mel('r/16 r/16 r/16 r/8 A4/2 C#5/2 E5/4 F#5/12 r/16 r/16 r/16 r/16', 0, 0.45) }) },
    { name: 'vibes', inst: 'rec:vibes', vol: 0.6, pan: 0.3, rev: 0.4, trem: 5.5, notes: part({
      b1: p => comp(p, '..x.......x.....', n => voicing(n, 74, 3), 0.35),
      a2: () => mel(tuneA, 0, 0.8),
      b2: p => comp(p, '..x.......x.....', n => voicing(n, 74, 3), 0.3),
      c1: p => comp(p, '..x.......x.....', n => voicing(n, 74, 3), 0.25),
      c2: () => mel(tuneC2, 0, 0.8),
      b3: () => vol(mel(tuneB, 0, 0.7), 0.8),
      out: p => comp(p, '..x.......x.....', n => voicing(n, 74, 3), 0.25) }) },
    { name: 'strings', inst: 'rec:strings', vol: 0.35, pan: -0.1, rev: 0.5, notes: part({
      c1: p => strings(p, 0.5), c2: p => strings(p, 0.6), a4: p => strings(p, 0.4), b4: p => strings(p, 0.5) }) },
    { name: 'drums', inst: 'drums', kit: 'brush', vol: 0.55, rev: 0.12, notes: part({
      intro: softKit, a1: p => kit(progLen(p) / BAR), b1: p => kit(progLen(p) / BAR), a2: p => kit(progLen(p) / BAR), b2: p => kit(progLen(p) / BAR),
      c1: p => kit(progLen(p) / BAR), c2: p => kit(progLen(p) / BAR), a3: softKit, b3: softKit,
      a4: p => kit(progLen(p) / BAR), b4: p => kit(progLen(p) / BAR), out: softKit }) },
  ],
};
