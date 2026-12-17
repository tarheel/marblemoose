/*
 * "Harbor Lights": original yacht rock in D, 100 beats a minute. Tight drums with sixteenth hats and
 * ghost notes, a smooth finger bass, electric piano on lush major-seventh chords, a clean chorused guitar
 * chopping the off-beats, a brass section on the chorus accents, a soft pad, and an alto sax singing
 * a short repeated phrase in the choruses, kept down inside the band (mood music, not a vocal line).
 */
import type { StudioSong } from '../engine';
import { bass, comp, drums, mel, melLen, prog, progLen, seq, shift, voicing, type Span } from '../compose';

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

const L = { intro: progLen(INTRO), verse: progLen(VERSE), chorus: progLen(CHORUS) };
const at = { v1: L.intro, c1: L.intro + L.verse, v2: L.intro + L.verse + L.chorus, c2: L.intro + 2 * L.verse + L.chorus };
const total = at.c2 + L.chorus;
type F = (p: Span[]) => ReturnType<typeof keys>;
const each = (fi: F, fv: F, fc: F) => seq([fi(INTRO), L.intro], [fv(VERSE), L.verse], [fc(CHORUS), L.chorus], [fv(VERSE), L.verse], [fc(CHORUS), L.chorus]);
const none: F = () => [];

export const YACHT: StudioSong = {
  id: 'yacht', name: 'Harbor Lights', style: 'Yacht rock', bpm: 100, steps: total, swing: 0.04, swingUnit: 2,
  reverb: { secs: 2, bright: 0.55 }, delay: { steps: 3, fb: 0.25 }, level: 0.584,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'acoustic', vol: 0.75, rev: 0.12,
      notes: [...seq([drums({ hat: 'x4x4x4x4x4x4x4x4', kick: 'x.......x.......' }, L.intro), L.intro], [beat(8), L.verse], [beat(8), L.chorus], [beat(8), L.verse], [beat(8), L.chorus]), crash(at.v1), crash(at.c1), crash(at.v2), crash(at.c2)] },
    { name: 'bass', inst: 'rec:ebass', vol: 1.1, notes: each(low, low, low) },
    { name: 'keys', inst: 'rec:epiano', vol: 0.7, pan: -0.3, rev: 0.25, trem: 4.5, notes: each(keys, keys, keys) },
    { name: 'guitar', inst: 'rec:cleangtr', vol: 0.45, pan: 0.45, rev: 0.2, chorus: 0.6, notes: each(none, chops, chops) },
    { name: 'pad', inst: 'pad', vol: 0.12, pan: 0, rev: 0.4, chorus: 0.4, bright: 0.3, notes: each(pad, none, pad) },
    { name: 'brass', inst: 'rec:brass', vol: 0.4, pan: -0.15, rev: 0.25, notes: each(none, none, hits) },
    { name: 'sax', inst: 'rec:altosax', vol: 0.2, pan: 0.25, rev: 0.4, dly: 0.2,
      notes: [at.c1, at.c1 + 4 * BAR, at.c2, at.c2 + 4 * BAR].flatMap(t => shift(mel(riffC, 0, 0.7), t)).concat(shift(mel(riffV, 0, 0.65), at.v2 + 4 * BAR)) },
  ],
};
