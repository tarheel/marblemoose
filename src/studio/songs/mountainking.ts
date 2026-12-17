/*
 * "In the Hall of the Mountain King" (Edvard Grieg, 1875; public domain), arranged for this game. The
 * theme goes round four times, louder and faster each time, as in the original: pizzicato strings creep
 * in alone, then bowed strings take it up, then brass and timpani, then everything with piccolo, glockenspiel and
 * cymbals, and the final crashing chords. The accelerando is written into the note times (see `warp`).
 */
import type { Ev, StudioSong } from '../engine';
import { drums, mel, melLen, seq, up, vol } from '../compose';

const BAR = 16;
// The theme, in eighths (2 sixteenths): two phrases in B minor, two that climb on F sharp, and B minor again.
const bm = 'B3/2 C#4/2 D4/2 E4/2 F#4/2 D4/2 F#4/4 E#4/2 C#4/2 E#4/4 E4/2 C4/2 E4/4 B3/2 C#4/2 D4/2 E4/2 F#4/2 D4/2 F#4/2 B4/2 A4/2 F#4/2 D4/2 F#4/2 A4/8';
const fs = 'F#4/2 G#4/2 A#4/2 B4/2 C#5/2 A#4/2 C#5/4 D5/2 A#4/2 D5/4 C#5/2 A#4/2 C#5/4 F#4/2 G#4/2 A#4/2 B4/2 C#5/2 A#4/2 C#5/4 D5/2 A#4/2 D5/4 C#5/8';
const THEME = [bm, bm, fs, bm].join(' ');
if (melLen(THEME) !== 16 * BAR) throw new Error('mountain king: theme length');
const T = 16 * BAR;

// Pizzicato bass on every beat: B for the B minor bars, F sharp for the climbing ones, an octave jump each bar.
const pedal = (root: string) => `${root}2/2 r/2 ${root}3/2 r/2 ${root}2/2 r/2 ${root}3/2 r/2`;
const BASS = [...Array(8).fill(pedal('B')), ...Array(4).fill(pedal('F#')), ...Array(4).fill(pedal('B'))].join(' ');
// Off-beat chords: B minor and F sharp major.
const offs = (c: string) => `r/2 ${c}/2 r/2 ${c}/2 r/2 ${c}/2 r/2 ${c}/2`;
const CHORDS = [...Array(8).fill(offs('D4+F#4')), ...Array(4).fill(offs('C#4+F#4+A#4')), ...Array(4).fill(offs('D4+F#4'))].join(' ');

const ENDING = 'B2+F#3+B3+D4/4 r/4 B2+F#3+B3+D4/4 r/4 B2+F#3+B3+D4/16 r/16';     // crash, crash, and the last long one
const endAt = 4 * T, total = endAt + 4 * BAR;

/** Speeds up evenly from 1x to `top`x by the start of the ending, then holds: maps a note's written time to its played time. */
function warp(ev: Ev[], top = 1.9): Ev[] {
  const a = top - 1, M = endAt;
  const r = (m: number) => (m <= M ? (M / a) * Math.log(1 + (a * m) / M) : (M / a) * Math.log(top) + (m - M) / top);
  return ev.map(e => ({ ...e, t: r(e.t), d: r(e.t + e.d) - r(e.t) }));
}
const playedLength = Math.ceil((endAt / 0.9) * Math.log(1.9) + (total - endAt) / 1.9);

const rounds = (per: (k: number) => Ev[]) => seq(...[0, 1, 2, 3].map(k => [per(k), T] as [Ev[], number]), [[], 4 * BAR]);
const louder = [0.45, 0.6, 0.8, 1];

export const MOUNTAIN_KING: StudioSong = {
  id: 'mountainking', name: 'In the Hall of the Mountain King', style: 'Mountain King', bpm: 104, steps: playedLength,
  reverb: { secs: 2.6, bright: 0.45 }, level: 0.497,
  tracks: [
    { name: 'pizzicato', inst: 'pizz', vol: 0.7, pan: -0.2, rev: 0.3,
      notes: warp(rounds(k => vol(mel(THEME, 0, 0.9), louder[k]))) },
    { name: 'basses', inst: 'pizz', vol: 0.75, pan: 0.15, rev: 0.25,
      notes: warp([...rounds(k => vol(mel(BASS, 0, 0.85), louder[k])), ...mel(ENDING.replace(/\+[^/]+/g, ''), endAt, 1)]) },
    { name: 'strings', inst: 'strings', vol: 0.3, pan: 0.25, rev: 0.4,
      notes: warp([...rounds(k => (k === 0 ? [] : vol(up(mel(THEME, 0, 0.8), 12), louder[k]))), ...mel(ENDING, endAt, 0.9)]) },
    { name: 'piccolo', inst: 'flute', vol: 0.16, pan: -0.3, rev: 0.4,
      notes: warp(rounds(k => (k < 3 ? [] : up(mel(THEME, 0, 0.9), 24)))) },
    { name: 'chords', inst: 'pizz', vol: 0.35, pan: 0.35, rev: 0.3,
      notes: warp(rounds(k => (k === 0 ? [] : vol(mel(CHORDS, 0, 0.7), louder[k])))) },
    { name: 'brass', inst: 'brass', vol: 0.22, pan: 0, rev: 0.35, bright: 0.4,
      notes: warp([...rounds(k => (k < 2 ? [] : vol(mel(THEME, 0, 0.85), louder[k]))), ...mel(ENDING, endAt, 1)]) },
    { name: 'glockenspiel', inst: 'glock', vol: 0.22, pan: 0.4, rev: 0.4,
      notes: warp(rounds(k => (k < 3 ? [] : up(mel(THEME, 0, 0.7), 24)))) },
    { name: 'timpani and cymbals', inst: 'drums', kit: 'rock', vol: 0.55, rev: 0.35,
      notes: warp([
        ...rounds(k => (k < 2 ? [] : drums({ tomLo: k === 2 ? 'x.......x.......' : 'x...x...x...x...', ...(k === 3 ? { crash: 'x' + '.'.repeat(63) } : {}) }, T, 0, louder[k]))),
        ...drums({ tomLo: 'x.......x.......xxxxxxxxxxxxxxxx', crash: 'x.......x.......x...............' }, 32, endAt),
      ]) },
  ],
};
