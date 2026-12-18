/*
 * "Jupiter": the hymn tune from the middle of "Jupiter, the Bringer of Jollity" in Holst's The Planets,
 * as he set it in 1921 ("Thaxted"; public domain; melody and harmony from the CC0 Mutopia edition of the
 * 1933 Methodist Hymnbook), arranged for space: slow, floating and dreamy rather than a full orchestra.
 * Three-four time, C major. A storm rumbles far below (a low drone and soft timpani thunder), halo pads
 * glow, an arpeggio drifts through a long echo. A theremin sings the tune the first time; the second time
 * synth strings and a soft choir carry it, the theremin floating an octave above. A psychedelic interlude
 * between, and a slow close on F, F minor and C that leads back to the start.
 */
import type { Ev, StudioSong } from '../engine';
import { arp, bassNote, form, mel, melLen, prog, up, voicing, vol, type Span } from '../compose';

// The tune, phrase by phrase: each starts on its pickup beat and runs four bars' worth (48 sixteenths).
const P1 = 'E4/2 G4/2 A4/6 C5/2 B4/3 G4/1 C5/2 D5/2 C5/4 B4/4 A4/2 B4/2 A4/4 G4/4 E4/8';
const P2 = 'E4/2 G4/2 A4/6 C5/2 B4/3 G4/1 C5/2 D5/2 E5/4 E5/4 E5/2 D5/2 C5/4 D5/4 C5/8';
const P3 = 'G4/2 E4/2 D4/6 D4/2 C4/2 E4/2 D4/4 G4/4 G4/2 E4/2 D4/6 D4/2 E4/2 G4/2 A4/8';
const P4 = 'A4/2 B4/2 C5/3 C5/1 B4/4 A4/4 G4/4 C5/4 E4/4 D4/2 C4/2 D4/4 E4/4 G4/8';
const TUNE = [P1, P2, P3, P4, P1, P2].join(' ');
// Holst's harmony, a chord a beat, phrase by phrase.
const BEATS = [
  'C F F Dm C C C F F G Am Am', 'G F F Dm C C C F F F C C', 'C/E G G Am G/B G/B C/E G G C F F/E',
  'Dm Am C/G F C/E Dm7 C F Dm Am/C G/B Am7', 'G F F G7/B C/E C Em F F G Am Am', 'G F F G7/D C/E C C F F Dm/F C C',
].join(' ').split(' ');
if (melLen(TUNE) !== BEATS.length * 4) throw new Error('jupiter: tune and harmony lengths');
/** The beat chords as spans, repeated chords joined. */
const HYMN: Span[] = BEATS.reduce<Span[]>((a, c, i) => {
  const last = a[a.length - 1];
  if (last && last.name === c) last.d += 4; else a.push({ name: c, t: i * 4, d: 4 });
  return a;
}, []);
const p3 = (s: string) => prog(s.split(' ').map(c => c + ':12').join(' '));

const { total, part } = form([
  ['intro', p3('C F Am G C F Am G')], ['hymn', HYMN], ['drift', p3('Am F C G Am F Dm7 G')], ['hymn2', HYMN], ['close', prog('F:12 Fm:12 C:48')],
]);

type F = (p: Span[]) => Ev[];
const len = (p: Span[]) => p.reduce((a, s) => a + s.d, 0);
const glow: F = p => p.flatMap(s => voicing(s.name, 62, 3).map(m => ({ t: s.t, d: s.d, m, v: 0.5 })));
const deep: F = p => p.flatMap(s => voicing(s.name, 52, 3).map(m => ({ t: s.t, d: s.d, m, v: 0.45 })));
/** The storm far below: a low root that swells under each chord. */
const drone: F = p => p.map(s => ({ t: s.t, d: s.d, m: bassNote(s.name, 24), v: 0.7 }));
const drift: F = p => arp(p, [0, 1, 2, 3, 2, 1], 2, n => voicing(n, 67, 4, true), 0.45);
/** Thunder: a soft timpani roll now and then, far away. */
const thunder = (at: number[], n: number): Ev[] => at.flatMap(t => Array.from({ length: n }, (_, k) => ({ t: t + k * 0.5, d: 0.5, m: 36 + (k % 2) * 7, v: 0.25 + 0.35 * Math.sin(Math.PI * k / n) })));
const tune = (v: number, by = 0) => up(mel(TUNE, 0, v), by);

export const JUPITER: StudioSong = {
  id: 'jupiter', name: 'Jupiter (Holst)', style: 'Holst, in space', bpm: 66, steps: total, swing: 0, swingUnit: 2,
  reverb: { secs: 5, bright: 0.5 }, delay: { steps: 3, fb: 0.5 }, level: 0.864,
  tracks: [
    { name: 'drone', inst: 'moog', vol: 0.9, lp: 260, notes: part({ intro: drone, hymn: drone, drift: drone, hymn2: drone, close: drone }) },
    { name: 'halo', inst: 'rec:halopad', vol: 0.17, pan: -0.15, rev: 0.6, chorus: 0.4, notes: part({ intro: glow, hymn: glow, drift: glow, hymn2: p => vol(glow(p), 0.8), close: glow }) },
    { name: 'warm pad', inst: 'rec:warmpad', vol: 0.7, pan: 0.15, rev: 0.5, notes: part({ hymn: deep, hymn2: deep, close: deep }) },
    { name: 'drift', inst: 'arp', vol: 0.4, pan: 0.35, dly: 0.6, rev: 0.4, notes: part({ intro: p => vol(drift(p), 0.7), drift, hymn2: p => vol(drift(p), 0.6) }) },
    { name: 'theremin', inst: 'sine', vol: 0.05, pan: 0.05, rev: 0.55, dly: 0.3, vib: 36, glide: 0.09, notes: part({ hymn: () => tune(0.8, 12), hymn2: () => tune(0.55, 12), close: () => mel('C6/48 r/12', 12, 0.5) }) },
    { name: 'synth strings', inst: 'rec:synthstrings', vol: 0.2, pan: -0.2, rev: 0.5, notes: part({ hymn2: () => tune(0.75) }) },
    { name: 'choir', inst: 'rec:oohs', vol: 0.45, pan: 0.2, rev: 0.6, notes: part({ drift: p => vol(deep(p), 0.8).map(e => (e.m < 48 ? { ...e, m: e.m + 12 } : e)), hymn2: () => tune(0.6) }) },
    { name: 'thunder', inst: 'rec:timpani', vol: 1.4, pan: 0, rev: 0.7, notes: part({
      intro: () => thunder([0, 48], 12), hymn: p => thunder([len(p) - 16], 10), drift: () => thunder([0, 48], 14), hymn2: () => thunder([0, 96, 192], 10), close: () => thunder([24], 16) }) },
  ],
};
