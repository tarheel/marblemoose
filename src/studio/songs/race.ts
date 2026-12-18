/*
 * The race theme (src/studio/theme.ts) arranged for each scenery. Every version starts straight on the hook,
 * loops after 24 bars, and keeps the same tune and chords, so the theme is recognisable in every world.
 */
import type { Ev, StudioSong } from '../engine';
import { arp, bassNote, comp, drums, mel, shift, up, voicing, type Span } from '../compose';
import { THEME_BAR as BAR, THEME_CHORDS, THEME_COUNTER, THEME_LEN, THEME_TUNE } from '../theme';

type F = (p: Span[]) => Ev[];
const A_LEN = 2 * 8 * BAR;                                     // A and A' together; B follows
export const inA = (ev: Ev[]) => ev.filter(e => e.t < A_LEN);
const inB = (ev: Ev[]) => ev.filter(e => e.t >= A_LEN);
const tune = (v = 0.8, by = 0) => up(mel(THEME_TUNE, 0, v), by);
const counter = (v = 0.6, by = 0) => shift(up(mel(THEME_COUNTER, 0, v), by), A_LEN);
/** Eighth-note bass: root, with the octave on the off-beats. */
export const pump = (lo: number, v = 0.85): F => p => p.flatMap(s => Array.from({ length: s.d / 2 }, (_, i) => ({ t: s.t + 2 * i, d: 2, m: bassNote(s.name, lo) + (i % 2 ? 12 : 0), v: v * (i % 2 ? 0.75 : 1) })));
/** Driving eighths on the root and fifth. */
const drive = (lo: number, v = 0.85): F => p => p.flatMap(s => Array.from({ length: s.d / 2 }, (_, i) => ({ t: s.t + 2 * i, d: 2, m: bassNote(s.name, lo) + ([0, 0, 7, 0][i % 4]), v: v * (i % 4 === 0 ? 1 : 0.8) })));
/** The last bar of each eight gets a fill, the first beat a crash. */
const phrased = (rows: Parameters<typeof drums>[0], fill: Parameters<typeof drums>[0], v = 1): Ev[] => {
  const out: Ev[] = [];
  for (let k = 0; k < THEME_LEN / (8 * BAR); k++) {
    out.push(...drums(rows, 7 * BAR, k * 8 * BAR, v), ...drums(fill, BAR, (k * 8 + 7) * BAR, v), { t: k * 8 * BAR, d: 1, m: 0, v: 0.6 * v, dr: 'crash' });
  }
  return out;
};
/**
 * Surf-guitar technique on a tune: long notes tremolo-picked in sixteenths, a slide into every third note,
 * octave doubles now and then, short notes clipped so the rhythm bounces.
 */
const surfPick = (ev: Ev[]): Ev[] => ev.flatMap((e, i): Ev[] => {
  if (e.d >= 6) return Array.from({ length: e.d }, (_, k) => ({ ...e, t: e.t + k, d: 1, v: e.v * (k % 2 ? 0.62 : 0.8) * (1 - 0.2 * k / e.d), bend: k === 0 ? -2 : undefined }));
  const n: Ev = { ...e, d: e.d >= 4 && i % 2 ? 2 : e.d, bend: i % 3 === 0 ? -1 : e.bend };
  return i % 4 === 1 && n.m - 12 >= 40 ? [n, { ...n, m: n.m - 12, v: n.v * 0.7 }] : [n];
});

/**
 * Moon: the Moon songs' own sounds (the halo and warm pads, the echoing arpeggio, the moog bass) with the
 * tune on a gliding, wavering sine like a theremin, half-time drums with a huge snare, and a falling
 * "shooting star" at the top of each phrase.
 */
const stars = (): Ev[] => Array.from({ length: THEME_LEN / (4 * BAR) }, (_, k) => ({ t: k * 4 * BAR, d: 6, m: 86 - (k % 3) * 5, v: 0.5, bend: 14, bt: 6 }));
export const RACE_MOON: StudioSong = {
  id: 'race-moon', name: 'Marble Run Theme (Moon)', style: 'Race: space synths', bpm: 140, steps: THEME_LEN,
  reverb: { secs: 3.4, bright: 0.5 }, delay: { steps: 3, fb: 0.45 }, level: 0.546,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'linn', vol: 0.45, rev: 0.4,
      notes: phrased({ kick: 'x.....x...x.....', snare: '........x.......', hat: '5.3.5.3.5.3.5.3.', tomLo: '..............3.' }, { kick: 'x.....x.........', snare: '........x...x.x.', tomHi: '..........x.....', tomMid: '............x...', tomLo: '..............xx' }) },
    { name: 'bass', inst: 'moog', vol: 0.7, lp: 1100, notes: drive(26)(THEME_CHORDS) },
    { name: 'sequence', inst: 'arp', vol: 0.28, pan: 0.35, dly: 0.55, rev: 0.3, notes: arp(THEME_CHORDS, [0, 1, 2, 3, 2, 1], 1, n => voicing(n, 66, 4, true), 0.5) },
    { name: 'halo', inst: 'rec:halopad', vol: 0.5, pan: -0.2, rev: 0.5, notes: comp(THEME_CHORDS, 'x-------x-------', n => voicing(n, 60, 3), 0.5) },
    { name: 'warm pad', inst: 'rec:warmpad', vol: 0.9, pan: 0.2, rev: 0.5, notes: inB(comp(THEME_CHORDS, 'x---------------', n => voicing(n, 55, 3), 0.45)) },
    { name: 'theremin', inst: 'sine', vol: 0.075, pan: 0.05, rev: 0.45, dly: 0.35, vib: 38, glide: 0.07, notes: tune(0.85) },
    { name: 'voices', inst: 'rec:choir', vol: 0.6, pan: -0.3, rev: 0.6, notes: counter(0.55, -12) },
    { name: 'stars', inst: 'sine', vol: 0.07, pan: 0.5, rev: 0.6, dly: 0.7, notes: stars() },
  ],
};

/** Island: surf rock, the tune on a reverb-soaked surf guitar. */
export const RACE_ISLAND: StudioSong = {
  id: 'race-island', name: 'Marble Run Theme (Island)', style: 'Race: surf', bpm: 140, steps: THEME_LEN,
  reverb: { secs: 2.2, bright: 0.55 }, level: 0.576,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'acoustic', vol: 0.85, rev: 0.18,
      notes: phrased({ kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', tamb: '..x...x...x...x.' }, { kick: 'x.......', snare: '....x.x.', tomHi: '........x.x.....', tomMid: '..........x.x...', tomLo: '............x.xx' }) },
    { name: 'bass', inst: 'rec:ebass', vol: 0.7, lp: 2000, notes: drive(38)(THEME_CHORDS) },
    { name: 'rhythm', inst: 'rec:cleangtr', vol: 0.45, pan: -0.45, rev: 0.3, notes: comp(THEME_CHORDS, '..x...x...x...x.', n => voicing(n, 60, 4), 0.55).map(e => ({ ...e, d: 1 })) },
    { name: 'organ', inst: 'rec:organ', vol: 0.35, pan: 0.4, rev: 0.25, notes: comp(THEME_CHORDS, 'x-------x-------', n => voicing(n, 62, 3), 0.45) },
    { name: 'surf guitar', inst: 'rec:cleangtr', vol: 0.26, pan: 0.15, rev: 0.6, trem: 6, drive: 0.1, notes: surfPick(tune(0.8, -12)) },
    { name: 'voices', inst: 'rec:oohs', vol: 0.5, pan: -0.1, rev: 0.45, notes: [...counter(0.55, -12), ...inB(comp(THEME_CHORDS, 'x---------------', n => voicing(n, 62, 3), 0.4))] },
  ],
};

export const RACE_SONGS: StudioSong[] = [RACE_MOON, RACE_ISLAND];
