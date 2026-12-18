/*
 * The race theme (src/studio/theme.ts) arranged for each scenery. Every version starts straight on the hook,
 * loops after 24 bars, and keeps the same tune and chords, so the theme is recognisable in every world.
 */
import type { Ev, StudioSong } from '../engine';
import { arp, bassNote, comp, drums, mel, shift, up, voicing, vol, type Span } from '../compose';
import { THEME_BAR as BAR, THEME_CHORDS, THEME_COUNTER, THEME_LEN, THEME_TUNE } from '../theme';

type F = (p: Span[]) => Ev[];
const A_LEN = 2 * 8 * BAR;                                     // A and A' together; B follows
const inA = (ev: Ev[]) => ev.filter(e => e.t < A_LEN);
const inB = (ev: Ev[]) => ev.filter(e => e.t >= A_LEN);
const tune = (v = 0.8, by = 0) => up(mel(THEME_TUNE, 0, v), by);
const counter = (v = 0.6, by = 0) => shift(up(mel(THEME_COUNTER, 0, v), by), A_LEN);
/** Eighth-note bass: root, with the octave on the off-beats. */
const pump = (lo: number, v = 0.85): F => p => p.flatMap(s => Array.from({ length: s.d / 2 }, (_, i) => ({ t: s.t + 2 * i, d: 2, m: bassNote(s.name, lo) + (i % 2 ? 12 : 0), v: v * (i % 2 ? 0.75 : 1) })));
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

/** Moon: a driving synth version in the spirit of 80s sequencer scores. */
export const RACE_MOON: StudioSong = {
  id: 'race-moon', name: 'Marble Run Theme (Moon)', style: 'Race: synths', bpm: 140, steps: THEME_LEN,
  reverb: { secs: 2.6, bright: 0.55 }, delay: { steps: 3, fb: 0.4 }, level: 0.582,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'linn', vol: 0.4, rev: 0.25,
      notes: phrased({ kick: 'x...x...x...x...', snare: '....x.......x...', hat: '5353535353535353', hatOpen: '..............x.' }, { kick: 'x...x...x...x...', snare: '....x...x.x.xxxx', tomHi: '..........x.....', tomLo: '............x.x.' }) },
    { name: 'bass', inst: 'synbass', vol: 0.8, notes: pump(26)(THEME_CHORDS) },
    { name: 'sequence', inst: 'arp', vol: 0.3, pan: 0.3, dly: 0.4, rev: 0.2, notes: arp(THEME_CHORDS, [0, 1, 2, 3, 2, 1], 1, n => voicing(n, 66, 4, true), 0.5) },
    { name: 'pad', inst: 'rec:polypad', vol: 0.45, pan: -0.2, rev: 0.4, notes: comp(THEME_CHORDS, 'x-------x-------', n => voicing(n, 60, 3), 0.5) },
    { name: 'lead', inst: 'lead', vol: 0.13, pan: 0.05, rev: 0.25, dly: 0.2, vib: 10, glide: 0.02, notes: tune(0.85) },
    { name: 'strings', inst: 'rec:synthstrings', vol: 0.3, pan: -0.3, rev: 0.4, notes: [...counter(0.6), ...inA(vol(up(mel(THEME_TUNE, 0, 0.5), -12), 0.7)).filter(e => e.t >= 8 * BAR)] },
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
