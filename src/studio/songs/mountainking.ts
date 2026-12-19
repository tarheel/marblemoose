/*
 * "In the Hall of the Mountain King" (Edvard Grieg, 1875; public domain), arranged for a symphony
 * orchestra of recorded instruments. The theme goes round six times, louder and faster as it goes, as in
 * the original (rounds 1 and 2 each come twice):
 *   1. bassoons creep in low over pizzicato basses and a soft horn pedal;
 *   2. oboe and clarinet take the tune, pizzicato strings double it, bowed strings hold the harmony;
 *   3. the whole string section bows it (violins high, cellos low), horns and trombones punch the
 *      off-beats, timpani on the beat;
 *   4. everyone: trumpets, piccolo and flute on top, trombones and tuba below, timpani rolls, cymbals,
 *      the bass drum, and the final crashing chords.
 * The accelerando is written into the note times (see `warp`).
 */
import type { Ev, StudioSong, Track } from '../engine';
import { drums, mel, melLen, seq, up, vol } from '../compose';

const BAR = 16;
// The theme, in eighths (2 sixteenths): two phrases in B minor, two that climb on F sharp, and B minor again.
const bm = 'B3/2 C#4/2 D4/2 E4/2 F#4/2 D4/2 F#4/4 E#4/2 C#4/2 E#4/4 E4/2 C4/2 E4/4 B3/2 C#4/2 D4/2 E4/2 F#4/2 D4/2 F#4/2 B4/2 A4/2 F#4/2 D4/2 F#4/2 A4/8';
const fs = 'F#4/2 G#4/2 A#4/2 B4/2 C#5/2 A#4/2 C#5/4 D5/2 A#4/2 D5/4 C#5/2 A#4/2 C#5/4 F#4/2 G#4/2 A#4/2 B4/2 C#5/2 A#4/2 C#5/4 D5/2 A#4/2 D5/4 C#5/8';
export const THEME = [bm, bm, fs, bm].join(' ');
if (melLen(THEME) !== 16 * BAR) throw new Error('mountain king: theme length');
const T = 16 * BAR;
const tune = (v = 0.85) => mel(THEME, 0, v);

/** Each bar's harmony as open fifths: B for the B minor bars, F sharp for the climbing ones. */
const ROOTS = [...Array(8).fill('B'), ...Array(4).fill('F#'), ...Array(4).fill('B')] as string[];
const FIFTH: Record<string, string> = { B: 'F#', 'F#': 'C#' };
const perBar = (f: (root: string, fifth: string) => string) => ROOTS.map(r => f(r, FIFTH[r])).join(' ');
// Pizzicato basses on every beat, an octave jump each bar.
const PIZZ_BASS = perBar(r => `${r}2/2 r/2 ${r}3/2 r/2 ${r}2/2 r/2 ${r}3/2 r/2`);
const TUBA = perBar(r => `${r}1/2 r/2 ${r}2/2 r/2 ${r}1/2 r/2 ${r}2/2 r/2`);
// Held open fifths (horn pedal, string pad), one a bar.
const held = (oct: number) => perBar((r, f) => `${r}${oct}+${f}${oct + 1}/16`);
// Off-beat chords (horns, trombones, pizzicato), B minor and F sharp major.
const OFFS = perBar(r => { const c = r === 'B' ? 'D4+F#4+B4' : 'C#4+F#4+A#4'; return `r/2 ${c}/2 r/2 ${c}/2 r/2 ${c}/2 r/2 ${c}/2`; });
const LOW_OFFS = perBar(r => { const c = r === 'B' ? 'B2+F#3+D4' : 'F#2+C#3+A#3'; return `r/2 ${c}/2 r/2 ${c}/2 r/2 ${c}/2 r/2 ${c}/2`; });
// Timpani: the root on the beat (round 3), then every eighth (round 4).
const TIMP3 = perBar(r => `${r === 'B' ? 'B2' : 'F#2'}/4@0.8 r/4 ${r === 'B' ? 'F#2' : 'C#3'}/4@0.6 r/4`);
const TIMP4 = perBar(r => { const a = r === 'B' ? 'B2' : 'F#2', b = r === 'B' ? 'F#2' : 'C#3'; return `${a}/2 ${a}/2@0.6 ${b}/2 ${b}/2@0.6 ${a}/2 ${a}/2@0.6 ${b}/2 ${b}/2@0.6`; });

const ENDING = (c: string) => `${c}/4 r/4 ${c}/4 r/4 ${c}/16 r/16`;     // crash, crash, and the last long one
// Six times round: the quiet first two kinds of round each come twice (a little louder the second time), as
// Grieg lets the theme creep on for a long while before it breaks loose.
const ROLE = [0, 0, 1, 1, 2, 3], GROW = [1, 1.3, 1, 1.2, 1, 1];
const endAt = ROLE.length * T, total = endAt + 4 * BAR;

/** Speeds up evenly from 1x to `top`x by the start of the ending, then holds: maps a note's written time to its played time. */
function warp(ev: Ev[], top = 1.9): Ev[] {
  const a = top - 1, M = endAt;
  const r = (m: number) => (m <= M ? (M / a) * Math.log(1 + (a * m) / M) : (M / a) * Math.log(top) + (m - M) / top);
  return ev.map(e => ({ ...e, t: r(e.t), d: r(e.t + e.d) - r(e.t) }));
}
const playedLength = Math.ceil((endAt / 0.9) * Math.log(1.9) + (total - endAt) / 1.9);

/** A part over the four rounds (`per(k)` for round k, or nothing), then its ending. */
const fullRounds = (per: (k: number) => Ev[] | null, ending: Ev[] = []) =>
  warp([...seq(...ROLE.map((k, i) => [vol(per(k) ?? [], GROW[i]), T] as [Ev[], number]), [[], 4 * BAR]), ...ending.map(e => ({ ...e, t: e.t + endAt }))]);
const L = [0.4, 0.55, 0.75, 1];                     // louder each round
const only = (ks: number[], f: (k: number) => Ev[]) => (k: number) => (ks.includes(k) ? vol(f(k), L[k]) : null);

type Rounds = (per: (k: number) => Ev[] | null, ending?: Ev[]) => Ev[];
/** The orchestra's parts, over whichever rounds `rounds` lays out. */
const parts = (rounds: Rounds): Track[] => [
    // Woodwinds
    { name: 'bassoons', inst: 'rec:bassoon', vol: 0.9, pan: 0.2, rev: 0.3, notes: rounds(only([0, 1], () => up(tune(), -12))) },
    { name: 'oboe', inst: 'rec:oboe', vol: 0.45, pan: 0.15, rev: 0.3, notes: rounds(only([1, 3], () => tune(0.8))) },
    { name: 'clarinet', inst: 'rec:clarinet', vol: 0.55, pan: -0.15, rev: 0.3, notes: rounds(only([1, 2], () => tune(0.8))) },
    { name: 'flute', inst: 'rec:flute', vol: 0.5, pan: 0.25, rev: 0.3, notes: rounds(only([3], () => up(tune(), 12))) },
    { name: 'piccolo', inst: 'rec:piccolo', vol: 0.4, pan: 0.3, rev: 0.3, notes: rounds(only([3], () => up(tune(), 24))) },
    // Brass
    { name: 'horns', inst: 'rec:horn', vol: 0.55, pan: -0.3, rev: 0.4,
      notes: rounds(k => vol(k < 2 ? mel(held(2), 0, 0.5) : mel(OFFS, 0, 0.75), L[k]), mel(ENDING('B2+F#3+B3+D4'), 0, 1)) },
    { name: 'trumpets', inst: 'rec:trumpet', vol: 0.6, pan: 0.1, rev: 0.3, notes: rounds(only([3], () => tune(0.9)), mel(ENDING('D4+F#4+B4'), 0, 1)) },
    { name: 'trombones', inst: 'rec:trombone', vol: 0.55, pan: -0.1, rev: 0.3,
      notes: rounds(k => (k === 2 ? vol(mel(LOW_OFFS, 0, 0.7), L[k]) : k === 3 ? up(tune(0.85), -12) : null), mel(ENDING('B2+F#3+B3'), 0, 1)) },
    { name: 'tuba', inst: 'rec:tuba', vol: 0.6, pan: 0, rev: 0.25, notes: rounds(only([3], () => mel(TUBA, 0, 0.85)), mel(ENDING('B1'), 0, 1)) },
    // Strings
    { name: 'pizzicato', inst: 'rec:pizzicato', vol: 0.7, pan: -0.25, rev: 0.3,
      notes: rounds(k => (k === 1 ? vol(tune(0.8), L[k]) : k === 2 ? vol(mel(OFFS, 0, 0.7), L[k]) : null)) },
    { name: 'basses', inst: 'rec:pizzicato', vol: 0.8, pan: 0.15, rev: 0.25, notes: rounds(only([0, 1, 2], () => mel(PIZZ_BASS, 0, 0.85))) },
    { name: 'contrabass', inst: 'rec:contrabass', vol: 0.7, pan: 0.2, rev: 0.25, notes: rounds(only([3], () => mel(TUBA, 0, 0.85)), mel(ENDING('B2'), 0, 1)) },
    { name: 'string pad', inst: 'rec:strings', vol: 0.8, pan: 0.05, rev: 0.4, notes: rounds(only([1], () => mel(held(3), 0, 0.55))) },
    { name: 'violins', inst: 'rec:violin', vol: 0.55, pan: -0.35, rev: 0.35, notes: rounds(only([2, 3], () => up(tune(0.85), 12)), mel(ENDING('F#4+B4+D5+F#5'), 0, 1)) },
    { name: 'cellos', inst: 'rec:cello', vol: 0.6, pan: 0.35, rev: 0.35, notes: rounds(only([2, 3], () => up(tune(0.85), -12)), mel(ENDING('B2+F#3+B3'), 0, 1)) },
    { name: 'strings', inst: 'rec:strings', vol: 0.6, pan: 0, rev: 0.4, notes: rounds(only([3], () => tune(0.8)), mel(ENDING('B2+F#3+B3+D4+F#4+B4'), 0, 0.9)) },
    // Percussion
    { name: 'timpani', inst: 'rec:timpani', vol: 1.1, pan: 0, rev: 0.4,
      notes: rounds(k => (k === 2 ? vol(mel(TIMP3, 0, 0.8), L[k]) : k === 3 ? mel(TIMP4, 0, 0.9) : null), mel('B2/1 F#2/1 B2/1 F#2/1 r/4 B2/1 F#2/1 B2/1 F#2/1 r/4 ' + 'B2/1@0.7 F#2/1@0.7 '.repeat(8) + 'B2/16', 0, 1)) },
    { name: 'cymbals and bass drum', inst: 'drums', kit: 'rock', vol: 0.9, rev: 0.4,
      notes: rounds(k => (k === 3 ? drums({ kick: 'x...x...x...x...', crash: 'x' + '.'.repeat(63) }, T) : null),
        drums({ crash: 'x.......x.......x...............', kick: 'x.......x.......x...............' }, 32)) },
];

export const MOUNTAIN_KING: StudioSong = {
  id: 'mountainking', name: 'In the Hall of the Mountain King', style: 'Mountain King', bpm: 104, steps: playedLength,
  reverb: { secs: 2.8, bright: 0.45 }, level: 0.448,
  tracks: parts(fullRounds),
};

/** Race version: only the two loud rounds (whole string section, then everyone), at one steady race tempo,
 *  with no slow start and no ending, so it loops straight back to the strings. */
const raceRounds: Rounds = per => seq(...[2, 3].map(k => [per(k) ?? [], T] as [Ev[], number]));
export const RACE_MOUNTAIN_KING: StudioSong = {
  id: 'race-mountainking', name: 'In the Hall of the Mountain King (race)', style: 'Race: symphony orchestra', bpm: 168, steps: 2 * T,
  reverb: { secs: 2.4, bright: 0.45 }, level: 0.302,
  tracks: parts(raceRounds),
};
