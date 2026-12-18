/*
 * The race theme (src/studio/theme.ts) arranged for each scenery. Every version starts straight on the hook,
 * loops after 24 bars, and keeps the same tune and chords, so the theme is recognisable in every world.
 */
import type { Ev, StudioSong } from '../engine';
import { arp, bass, bassNote, comp, drums, mel, shift, up, voicing, vol, type Span } from '../compose';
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
  id: 'race-moon', name: 'Marble Run Theme (Moon)', style: 'Race: space synths', bpm: 156, steps: THEME_LEN,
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
  id: 'race-island', name: 'Marble Run Theme (Island)', style: 'Race: surf', bpm: 156, steps: THEME_LEN,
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

/** The tune a third below, in D major (notes outside the key go down a minor third), for a second player. */
const DMAJ = [2, 4, 6, 7, 9, 11, 1];
const third = (ev: Ev[]): Ev[] => ev.map(e => {
  const i = DMAJ.indexOf(((e.m % 12) + 12) % 12);
  if (i < 0) return { ...e, m: e.m - 3 };
  const down = (DMAJ[i] - DMAJ[(i + 5) % 7] + 12) % 12;
  return { ...e, m: e.m - down };
});

/** Desert: a spaghetti-western gallop. Two mariachi trumpets on the tune, a twangy baritone guitar under them, nylon strums. */
export const RACE_DESERT: StudioSong = {
  id: 'race-desert', name: 'Marble Run Theme (Desert)', style: 'Race: western', bpm: 156, steps: THEME_LEN,
  reverb: { secs: 2.4, bright: 0.45 }, level: 0.616,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'acoustic', vol: 0.65, rev: 0.25,
      notes: phrased({ kick: 'x.....x.x.....x.', rim: '....x.......x...', tomLo: '..x.x.....x.x...', shaker: '5353535353535353' }, { kick: 'x.......', tomHi: '....x.x.', tomMid: '........x.x.', tomLo: '............x.xx' }) },
    { name: 'bass', inst: 'rec:upright', vol: 0.82, rev: 0.1, notes: bass(THEME_CHORDS, '1/4 5/4', 38, 0.85) },
    { name: 'guitar', inst: 'rec:nylon', vol: 0.3, pan: -0.3, rev: 0.25, notes: comp(THEME_CHORDS, 'x.4x.4x.x.4x.4x.', n => voicing(n, 60, 5, true), 0.6).map(e => ({ ...e, d: 1 })) },
    { name: 'baritone', inst: 'rec:cleangtr', vol: 0.63, pan: 0.15, rev: 0.5, dly: 0.3, trem: 5,
      notes: [...inA(tune(0.65, -24)).filter(e => e.t >= 8 * BAR), ...counter(0.6, -24)] },
    { name: 'trumpet 1', inst: 'rec:trumpet', vol: 0.3, pan: -0.15, rev: 0.4, vib: 12, notes: tune(0.8, -12) },
    { name: 'trumpet 2', inst: 'rec:trumpet', vol: 0.26, pan: 0.2, rev: 0.4, vib: 12, notes: third(tune(0.7, -12)) },
    { name: 'accordion', inst: 'rec:accordion', vol: 0.4, pan: 0.35, rev: 0.35, notes: inB(comp(THEME_CHORDS, 'x-------x-------', n => voicing(n, 62, 3), 0.45)) },
  ],
};

/** Snow: a sleigh ride for orchestra. Sleigh bells, glockenspiel and celesta on the tune, plucked strings, horns. */
export const RACE_SNOW: StudioSong = {
  id: 'race-snow', name: 'Marble Run Theme (Snow)', style: 'Race: sleigh ride', bpm: 156, steps: THEME_LEN,
  reverb: { secs: 2.4, bright: 0.55 }, level: 0.572,
  tracks: [
    { name: 'sleigh bells', inst: 'drums', kit: 'acoustic', vol: 1.2, pan: 0.2, rev: 0.3,
      notes: phrased({ jingle: '7.4.7.4.7.4.7.4.', kick: 'x.......x.......', clave: '....x.......x...' }, { jingle: '7.4.7.4.7.4.xxxx', kick: 'x.......x.......', clave: '....x...x.x.x...' }, 0.9) },
    { name: 'bass', inst: 'rec:pizzicato', vol: 0.72, rev: 0.2, notes: bass(THEME_CHORDS, '1/4 5/4', 38, 0.85) },
    { name: 'pizz', inst: 'rec:pizzicato', vol: 0.5, pan: -0.3, rev: 0.3, notes: comp(THEME_CHORDS, '..x...x...x...x.', n => voicing(n, 62, 3), 0.55) },
    { name: 'harp', inst: 'rec:harp', vol: 0.45, pan: 0.35, rev: 0.4, notes: arp(THEME_CHORDS, [0, 1, 2, 3], 2, n => voicing(n, 66, 4, true), 0.5) },
    { name: 'strings', inst: 'rec:strings', vol: 0.35, pan: -0.2, rev: 0.45, notes: comp(THEME_CHORDS, 'x-------x-------', n => voicing(n, 58, 3), 0.45) },
    { name: 'glock', inst: 'rec:glock', vol: 0.55, pan: -0.1, rev: 0.5, notes: tune(0.7) },
    { name: 'celesta', inst: 'rec:celesta', vol: 0.19, pan: 0.1, rev: 0.45, notes: tune(0.7) },
    { name: 'horn', inst: 'rec:horn', vol: 0.42, pan: -0.25, rev: 0.45, notes: counter(0.65, -12) },
  ],
};

/** Candy: bouncy ska-pop. Upstroke guitar and organ on the off-beats, a horn section on the tune, sparkly plucks. */
export const RACE_CANDY: StudioSong = {
  id: 'race-candy', name: 'Marble Run Theme (Candy)', style: 'Race: ska-pop', bpm: 156, steps: THEME_LEN,
  reverb: { secs: 1.6, bright: 0.6 }, delay: { steps: 3, fb: 0.3 }, level: 0.511,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'rock', vol: 0.56, rev: 0.12,
      notes: phrased({ kick: 'x.......x.x.....', snare: '....x.......x...', hat: '5.x.5.x.5.x.5.x.', hatOpen: '..............x.' }, { kick: 'x.......', snare: '....x.x.x.xxxxxx', tomHi: '........x.......' }) },
    { name: 'bass', inst: 'rec:ebass', vol: 0.45, lp: 2000, notes: pump(38)(THEME_CHORDS) },
    { name: 'guitar', inst: 'rec:cleangtr', vol: 0.4, pan: 0.4, rev: 0.1, notes: comp(THEME_CHORDS, '..x...x...x...x.', n => voicing(n, 64, 4), 0.6).map(e => ({ ...e, d: 1 })) },
    { name: 'organ', inst: 'rec:organ', vol: 0.4, pan: -0.4, rev: 0.2, notes: comp(THEME_CHORDS, '..x...x...x...x.', n => voicing(n, 60, 3), 0.5).map(e => ({ ...e, d: 1.5 })) },
    { name: 'trumpet', inst: 'rec:trumpet', vol: 0.27, pan: -0.15, rev: 0.25, notes: tune(0.8, -12) },
    { name: 'tenor sax', inst: 'rec:tenorsax', vol: 0.25, pan: 0.15, rev: 0.25, notes: tune(0.75, -12) },
    { name: 'trombone', inst: 'rec:trombone', vol: 0.2, pan: 0.05, rev: 0.25, notes: [...third(inA(tune(0.7, -12))), ...counter(0.7, -12)] },
    { name: 'sparkle', inst: 'pluck', vol: 0.18, pan: 0.3, dly: 0.4, rev: 0.3, notes: vol(arp(THEME_CHORDS, [0, 1, 2, 3], 2, n => voicing(n, 79, 4, true), 0.5), 0.8) },
  ],
};

/** Meadow: a West Coast hip hop version. Half-time boom-bap drums, a gliding synth bass, a piano riff on the chords, the tune on a soft whistle. */
export const RACE_MEADOW: StudioSong = {
  id: 'race-meadow', name: 'Marble Run Theme (Meadow)', style: 'Race: hip hop', bpm: 156, steps: THEME_LEN, swing: 0.08, swingUnit: 2,
  reverb: { secs: 1.4, bright: 0.45 }, delay: { steps: 3, fb: 0.3 }, level: 0.753,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'boom', vol: 1.1, rev: 0.06,
      notes: phrased({ kick: 'x.....x...x..... ......x.x.......', snare: '........x....... ........x.......', clap: '........x....... ........x.......', hat: '7.4.7.4.7.4.7.47' },
        { kick: 'x.....x...x.....', snare: '........x...x.xx', hat: '7.4.7.4.7.4.7.4.' }) },
    { name: 'bass', inst: 'moog', vol: 0.8, glide: 0.04, lp: 900, notes: THEME_CHORDS.flatMap(s => [
      { t: s.t, d: Math.min(6, s.d), m: bassNote(s.name, 28), v: 0.9 }, ...(s.d >= 16 ? [{ t: s.t + 10, d: 2, m: bassNote(s.name, 28) + 12, v: 0.6 }, { t: s.t + 12, d: 4, m: bassNote(s.name, 28, 5), v: 0.7 }] : [])]) },
    { name: 'piano', inst: 'rec:piano', vol: 0.35, pan: 0.15, rev: 0.15, notes: comp(THEME_CHORDS, 'x.....x...x.....', n => voicing(n, 64, 3), 0.6).map(e => ({ ...e, d: 1 })) },
    { name: 'strings', inst: 'rec:strings', vol: 0.3, pan: -0.25, rev: 0.35, notes: [...counter(0.6), ...inB(comp(THEME_CHORDS, 'x---------------', n => voicing(n, 57, 3), 0.45))] },
    { name: 'whistle', inst: 'whistle', vol: 0.045, pan: 0.1, rev: 0.35, dly: 0.25, glide: 0.04, vib: 14, notes: tune(0.8) },
  ],
};


/** Thunder on the downbeat of every fourth bar, and a rolling swell into each section. */
const storm = (): Ev[] => Array.from({ length: THEME_LEN / (4 * BAR) }, (_, k): Ev[] => [
  { t: k * 4 * BAR, d: 8, m: 40, v: 0.9 }, { t: k * 4 * BAR, d: 8, m: 36, v: 0.7 },
  ...Array.from({ length: 12 }, (_, j) => ({ t: (k + 1) * 4 * BAR - 6 + j * 0.5, d: 0.5, m: 40, v: 0.15 + 0.05 * j })),
]).flat();
/** Racing strings: eighth notes rocking between the chord's root and fifth, low. */
const ostinato = (lo: number, v = 0.6): F => p => p.flatMap(s => Array.from({ length: s.d / 2 }, (_, i) => ({ t: s.t + 2 * i, d: 2, m: bassNote(s.name, lo) + [0, 7, 12, 7][i % 4], v: v * (i % 2 ? 0.7 : 1) })));
/** Jupiter: a stormy space-movie orchestra. Horns carry the tune over racing strings, timpani thunder and big toms. */
export const RACE_JUPITER: StudioSong = {
  id: 'race-jupiter', name: 'Marble Run Theme (Jupiter)', style: 'Race: storm orchestra', bpm: 156, steps: THEME_LEN,
  reverb: { secs: 3.2, bright: 0.45 }, level: 0.534,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'acoustic', vol: 0.6, rev: 0.4,
      notes: phrased({ kick: 'x.......x.x.....', snare: '....x.......x...', tomLo: 'x.....x.........', crash: 'x...............' }, { kick: 'x.......', snare: '....x...', tomHi: '........x.x.....', tomMid: '..........x.x...', tomLo: '............x.xx' }) },
    { name: 'low strings', inst: 'rec:cello', vol: 0.8, pan: -0.25, rev: 0.3, notes: ostinato(36)(THEME_CHORDS) },
    { name: 'basses', inst: 'rec:contrabass', vol: 0.6, rev: 0.3, notes: drive(28)(THEME_CHORDS) },
    { name: 'thunder', inst: 'rec:timpani', vol: 1.6, rev: 0.6, notes: storm() },
    { name: 'strings', inst: 'rec:strings', vol: 0.35, pan: 0.25, rev: 0.45, notes: comp(THEME_CHORDS, 'x-------x-------', n => voicing(n, 60, 3), 0.5) },
    { name: 'horns', inst: 'rec:horn', vol: 0.28, pan: 0.05, rev: 0.4, notes: tune(0.8, -12) },
    { name: 'violins', inst: 'rec:violin', vol: 0.4, pan: -0.1, rev: 0.45, notes: inB(tune(0.6)) },
    { name: 'brass swell', inst: 'rec:brass', vol: 0.75, pan: 0.3, rev: 0.5, notes: counter(0.5, -12) },
    { name: 'glock', inst: 'rec:glock', vol: 2.5, pan: 0.5, rev: 0.6, notes: stars().map(e => ({ t: e.t, d: 2, m: e.m - 2, v: 0.4 })) },
  ],
};

export const RACE_SONGS: StudioSong[] = [RACE_MOON, RACE_JUPITER, RACE_ISLAND, RACE_MEADOW, RACE_DESERT, RACE_SNOW, RACE_CANDY];
