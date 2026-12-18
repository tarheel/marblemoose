/*
 * Scott Joplin, "The Entertainer" (1902, public domain). Notes read from the Mutopia Project's edition (public
 * domain) with tools/music/ly2mel.py: the intro, the first strain (A) twice, the second (B) twice, A again.
 *
 * Arranged as a toy box for the Candy land: a recorded real upright piano (VSCO-2 CE) plays it as written the first
 * time, then the tune passes to a real marimba with a glockenspiel sparkle, a clarinet, and finally a celesta music
 * box, over plucked strings playing the left hand's oom-pah. Played with a pianist's swing and unevenness.
 */
import type { Ev, StudioSong } from '../engine';
import { feel, mel, seq } from '../compose';

// Right hand (R_) and left hand (L_), by section; A1/A2 and B1/B2 are the first and second endings.
const R_INTRO = 'D6/1 E6/1 C6/1 A5/2 B5/1 G5/2 D5/1 E5/1 C5/1 A4/2 B4/1 G4/2 D4/1 E4/1 C4/1 A3/2 B3/1 A3/1 Ab3/1 G3/2 r/2 G5+D5+B4+G4/2 D4/1 Eb4/1';
const R_A = 'E4/1 C5/2 E4/1 C5/2 E4/1 C5/6 C6+E5+C5/1 D6+F5+D5/1 Eb6+Gb5+Eb5/1 E6+G5+E5/1 C6+E5+C5/1 D6+F5+D5/1 E6+G5+E5/2 B5+D5+B4/1 D6+F5+D5/2 C6+E5+C5/6 D4/1 Eb4/1 E4/1 C5/2 E4/1 C5/2 E4/1 C5/7 A5+C5+A4/1 G5+C5+G4/1 Gb5+C5+Gb4/1 A5+A4/1 C6+C5/1 E6+E5/2 D6+D5/1 C6+C5/1 A5+A4/1 D6+F5+D5/6 D4/1 Eb4/1 E4/1 C5/2 E4/1 C5/2 E4/1 C5/6 C6+E5+C5/1 D6+F5+D5/1 Eb6+Gb5+Eb5/1 E6+G5+E5/1 C6+E5+C5/1 D6+F5+D5/1 E6+G5+E5/2 B5+D5+B4/1 D6+F5+D5/2 C6+E5+C5/6 C6+C5/1 D6+D5/1 E6+E5/1 C6+C5/1 D6+D5/1 E6+E5/2 C6+C5/1 D6+D5/1 C6+C5/1 E6+E5/1 C6+C5/1 D6+D5/1 E6+E5/2 C6+C5/1 D6+D5/1 C6+C5/1 E6+G5+E5/1 C6+E5+C5/1 D6+F5+D5/1 E6+G5+E5/2 B5+D5+B4/1 D6+F5+D5/2';
const R_A1 = 'C6+E5+C5/6 D4/1 Eb4/1';
const R_A2 = 'C6+E5+C5/5 E5+C5+E4/1 F5+D5+F4/1 Gb5+Eb5+Gb4/1';
const R_B = 'G5+E5+G4/2 A5+E5+A4/1 G5+E5+G4/2 E5+C5+E4/1 F5+D5+F4/1 Gb5+Eb5+Gb4/1 G5+E5+G4/2 A5+E5+A4/1 G5+E5+G4/2 E5/1 C5/1 G4/1 A4/1 B4/1 C5/1 D5/1 E5/1 D5/1 C5/1 D5/1 G4/1 E5/1 F5/1 G5/1 A5/1 G5/1 E5/1 F5/1 G5+E5+G4/2 A5+E5+A4/1 G5+E5+G4/2 E5+C5+E4/1 F5+D5+F4/1 Gb5+Eb5+Gb4/1 G5+E5+G4/2 A5+E5+A4/1 G5+E5+G4/2 G5/1 A5/1 Bb5/1 B5+G5+D5/1 B5+G5+D5/2 B5+Gb5+C5/2 A5/1 Gb5+C5/1 D5/1 G5+B4/5 E5+C5+E4/1 F5+D5+F4/1 Gb5+Eb5+Gb4/1 G5+E5+G4/2 A5+E5+A4/1 G5+E5+G4/2 E5+C5+E4/1 F5+D5+F4/1 Gb5+Eb5+Gb4/1 G5+E5+G4/2 A5+E5+A4/1 G5+E5+G4/2 E5/1 C5/1 G4/1 A4/1 B4/1 C5/1 D5/1 E5/1 D5/1 C5/1 D5/1 C5/5 G4/1 Gb4/1 G4/1 C5/2 A4/1 C5/2 A4/1 C5/1 A4/1 G4/1 C5/1 E5/1 G5/2 E5/1 C5/1 G4/1 A4+Gb4/2 C5+Gb4/2 E5+F4/1 D5+F4/2 C5+E4/1';
const R_B1 = 'r/5 E6+C6+E5/1 F6+D6+F5/1 Gb6+Eb6+Gb5/1';
const R_B2 = 'C5+E4/6 D4/1 Eb4/1';
const R_AF = 'E4/1 C5/2 E4/1 C5/2 E4/1 C5/6 C6+E5+C5/1 D6+F5+D5/1 Eb6+Gb5+Eb5/1 E6+G5+E5/1 C6+E5+C5/1 D6+F5+D5/1 E6+G5+E5/2 B5+D5+B4/1 D6+F5+D5/2 C6+E5+C5/6 D4/1 Eb4/1 E4/1 C5/2 E4/1 C5/2 E4/1 C5/7 A5+C5+A4/1 G5+C5+G4/1 Gb5+C5+Gb4/1 A5+A4/1 C6+C5/1 E6+E5/2 D6+D5/1 C6+C5/1 A5+A4/1 D6+F5+D5/6 D4/1 Eb4/1 E4/1 C5/2 E4/1 C5/2 E4/1 C5/6 C6+E5+C5/1 D6+F5+D5/1 Eb6+Gb5+Eb5/1 E6+G5+E5/1 C6+E5+C5/1 D6+F5+D5/1 E6+G5+E5/2 B5+D5+B4/1 D6+F5+D5/2 C6+E5+C5/6 C6+C5/1 D6+D5/1 E6+E5/1 C6+C5/1 D6+D5/1 E6+E5/2 C6+C5/1 D6+D5/1 C6+C5/1 E6+E5/1 C6+C5/1 D6+D5/1 E6+E5/2 C6+C5/1 D6+D5/1 C6+C5/1 E6+G5+E5/1 C6+E5+C5/1 D6+F5+D5/1 E6+G5+E5/2 B5+D5+B4/1 D6+F5+D5/2 C6+E5+C5/4 C6+E5+C5/2 r/2';
const L_INTRO = 'D5/1 E5/1 C5/1 A4/2 B4/1 G4/2 D4/1 E4/1 C4/1 A3/2 B3/1 G3/2 D3/1 E3/1 C3/1 A2/2 B2/1 A2/1 Ab2/1 G2/2 r/2 G2+G1/2 B3+G3/2';
const L_A = 'C3/2 C4+G3+E3/2 G3+G2/2 C4+Bb3+G3/2 F3+F2/2 C4+A3/2 E3+E2/2 C4+G3/2 G2/2 C4+G3+E3/2 G2/2 B3+G3+F3/2 C3/2 C4+G3+E3/2 C4+G3+E3/2 B3+G3/2 C3/2 C4+G3+E3/2 G3+G2/2 C4+Bb3+G3/2 F3+F2/2 C4+A3/2 E3+E2/2 Eb3+Eb2/2 D3+D2/2 C4+A3+Gb3+D3/2 D3/2 C4+A3+Gb3/2 B3+G3/2 G3+G2/2 A3+A2/2 B3+B2/2 C3/2 C4+G3+E3/2 G3+G2/2 C4+Bb3+G3/2 F3+F2/2 C4+A3/2 E3+E2/2 C4+G3/2 G2/2 C4+G3+E3/2 G2/2 B3+G3+F3/2 C3/2 C4+G3+E3/2 E4+C4+G3/2 r/2 C4+C3/2 E4+C4+G3/2 Bb3+Bb2/2 E4+C4+G3/2 A3+A2/2 F4+C4+A3/2 Ab3+Ab2/2 F4+C4+Ab3/2 G3+G2/2 E4+C4+G3/2 G2/2 B3+G3/2';
const L_A1 = 'C4+G3+C3/2 G3+G2/2 A3+A2/2 B3+B2/2';
const L_A2 = 'C4+G3+C3/2 G3+G2/2 C3+C2/2 r/2';
const L_B = 'C3+C2/2 E4+C4+G3/2 G2/2 E4+C4+G3/2 C3/2 E4+C4+G3/2 G2/2 E4+C4+G3/2 F2/2 F4+C4+A3/2 F3/2 F4+C4+Ab3/2 E3/2 E4+C4+G3/2 G2/2 E4+C4+G3/2 C3/2 E4+C4+G3/2 G2/2 E4+C4+G3/2 C3/2 E4+C4+G3/2 E3/2 Eb3/2 D3/2 D4+B3+G3/2 D3/2 D4+C4+A3/2 D4+B3+G3/2 F3+F2/2 E3+E2/2 D3+D2/2 C3+C2/2 E4+C4+G3/2 G2/2 E4+C4+G3/2 C3/2 E4+C4+G3/2 G2/2 E4+C4+G3/2 F2/2 F4+C4+A3/2 F3/2 F4+C4+Ab3/2 E3/2 E4+C4+G3/2 C3/2 E4+C4+Bb3/2 F4+C4+A3+F3/2 F4+C4+A3+F3/2 Eb4+C4+A3+Gb3/2 Eb4+C4+A3+Gb3/2 E4+C4+G3/2 E4+C4+G3/2 E4+C4+G3/2 E4+C4+G3/2 C4+D3/2 A3+D3/2 B3+G3/2 B3+G3/2';
const L_B1 = 'C4+C3/2 G3+G2/2 E3+E2/2 D3+D2/2';
const L_B2 = 'C4+C3/2 G3+G2/2 C3+C2/2 r/2';
const L_AF = 'C3/2 C4+G3+E3/2 G3+G2/2 C4+Bb3+G3/2 F3+F2/2 C4+A3/2 E3+E2/2 C4+G3/2 G2/2 C4+G3+E3/2 G2/2 B3+G3+F3/2 C3/2 C4+G3+E3/2 C4+G3+E3/2 B3+G3/2 C3/2 C4+G3+E3/2 G3+G2/2 C4+Bb3+G3/2 F3+F2/2 C4+A3/2 E3+E2/2 Eb3+Eb2/2 D3+D2/2 C4+A3+Gb3+D3/2 D3/2 C4+A3+Gb3/2 B3+G3/2 G3+G2/2 A3+A2/2 B3+B2/2 C3/2 C4+G3+E3/2 G3+G2/2 C4+Bb3+G3/2 F3+F2/2 C4+A3/2 E3+E2/2 C4+G3/2 G2/2 C4+G3+E3/2 G2/2 B3+G3+F3/2 C3/2 C4+G3+E3/2 E4+C4+G3/2 r/2 C4+C3/2 E4+C4+G3/2 Bb3+Bb2/2 E4+C4+G3/2 A3+A2/2 F4+C4+A3/2 Ab3+Ab2/2 F4+C4+Ab3/2 G3+G2/2 E4+C4+G3/2 G2/2 B3+G3/2 C4+G3+C3/2 G3+G2/2 C3+C2/2 r/2';
const BAR = 8;                               // 2/4, in sixteenths
/** The order of the sections and where each starts. */
const ORDER: [string, string, number][] = [['INTRO', '', 4], ['A', 'A1', 16], ['A', 'A2', 16], ['B', 'B1', 16], ['B', 'B2', 16], ['AF', '', 16], ['A', 'A2', 16]];
const T = (hand: 'R' | 'L', k: string) => ({ R_INTRO, R_A, R_A1, R_A2, R_B, R_B1, R_B2, R_AF, L_INTRO, L_A, L_A1, L_A2, L_B, L_B1, L_B2, L_AF } as Record<string, string>)[`${hand}_${k}`];
const starts: number[] = [];
let STEPS = 0;
for (const [, , bars] of ORDER) { starts.push(STEPS); STEPS += bars * BAR; }
STEPS += 2 * BAR;                            // room for the last chord to ring
/** One hand in chosen sections (by index in ORDER), at a loudness. */
const hand = (h: 'R' | 'L', which: number[], v: number): Ev[] => which.flatMap(i => {
  const [body, end] = ORDER[i];
  return seq([mel(T(h, body), 0, v), (ORDER[i][2] === 4 ? 4 : 15) * BAR], ...(end ? [[mel(T(h, end), 0, v), BAR] as [Ev[], number]] : [])).map(e => ({ ...e, t: e.t + starts[i] }));
});
/** The top note of each chord: the tune alone. */
const tune = (ev: Ev[]): Ev[] => { const by = new Map<number, Ev>(); for (const e of ev) { const o = by.get(e.t); if (!o || e.m > o.m) by.set(e.t, e); } return [...by.values()]; };
/** The bottom note of each chord: the oom of the oom-pah. */
const low = (ev: Ev[]): Ev[] => { const by = new Map<number, Ev>(); for (const e of ev) { const o = by.get(e.t); if (!o || e.m < o.m) by.set(e.t, e); } return [...by.values()]; };
const played = (ev: Ev[], seed: number) => feel(ev, { seed, time: 0.08, vel: 0.08, arc: 0.1, phrase: 4 * BAR, lilt: 0.15 });
const up = (ev: Ev[], k: number, lo: number, hi: number) => ev.map(e => ({ ...e, m: e.m + k })).filter(e => e.m >= lo && e.m <= hi);

export const ENTERTAINER: StudioSong = {
  id: 'entertainer', name: 'The Entertainer (Joplin)', style: 'Ragtime, toy box', bpm: 76, steps: STEPS, swing: 0.08, swingUnit: 2,
  reverb: { secs: 1.6, bright: 0.55 }, level: 0.553,
  tracks: [
    { name: 'piano', inst: 'rec:vpiano', vol: 0.9, rev: 0.2, notes: played([...hand('R', [0, 1, 3, 5], 0.55), ...hand('L', [0, 1, 3, 5], 0.45), ...hand('L', [2, 4, 6], 0.3)], 1) },
    { name: 'marimba', inst: 'rec:vmarimba', vol: 0.6, pan: -0.25, rev: 0.25, notes: played(tune(hand('R', [2, 5], 0.6)), 2) },
    { name: 'glockenspiel', inst: 'rec:glock', vol: 0.6, pan: 0.35, rev: 0.35, notes: played(up(tune(hand('R', [2], 0.4)), 12, 67, 108), 3) },
    { name: 'clarinet', inst: 'rec:vclarinet', vol: 0.5, pan: 0.2, rev: 0.3, att: 0.03, notes: played(up(tune(hand('R', [4], 0.55)), 0, 50, 91), 4) },
    { name: 'music box', inst: 'rec:celesta', vol: 0.4, pan: 0.1, rev: 0.4, notes: played(up(tune(hand('R', [6], 0.6)), 0, 60, 108), 5) },
    { name: 'plucked strings', inst: 'rec:pizzicato', vol: 0.9, pan: -0.15, rev: 0.25, notes: played(low(hand('L', [2, 4, 5, 6], 0.55)), 6) },
  ],
};
