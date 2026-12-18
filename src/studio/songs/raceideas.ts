/*
 * The two race theme candidates Louis picked (2026-12-18), arranged in every scene's race style (racekit.ts).
 */
import type { Ev } from '../engine';
import { mel, prog, seq } from '../compose';
import { arrangements, heldLine, type Theme } from './racekit';
import { A as TA, A2 as TA2, B as TB } from './raceturca';
import { CHASE_A, CHASE_B, CHASE_TA, CHASE_TB } from './racechase';

const top = (ev: Ev[]) => { const by = new Map<number, Ev>(); for (const e of ev) { const o = by.get(e.t); if (!o || e.m > o.m) by.set(e.t, e); } return [...by.values()]; };
// Rondo alla Turca: each section is 64 sixteenths starting on its pickup; the round is A A' B A', played twice.
const CA = 'E:4 Am:32 E:24 Am:4', CA2 = 'E:4 Am:24 F:8 Am:4 Dm:4 Am:4 Bdim:4 E:8 Am:4', CB = 'C:12 G:8 C:8 G:8 Am:8 E:8 Am:8 E:4';
const turcaChords = prog([CA, CA2, CB, CA2, CA, CA2, CB, CA2].join(' '));
const turcaTune = top(seq(...[TA, TA2, TB, TA2, TA, TA2, TB, TA2].map((s): [Ev[], number] => [mel(s, 0, 0.8), 64])));
export const TURCA: Theme = { key: 'turca', title: 'Rondo alla Turca', steps: 512, chords: turcaChords, tune: turcaTune, counter: heldLine(turcaChords, 67) };

const chaseChords = prog([CHASE_A, CHASE_B, CHASE_A, CHASE_B].join(' '));
const chaseTune = seq(...[CHASE_TA, CHASE_TB, CHASE_TA, CHASE_TB].map((s): [Ev[], number] => [mel(s, 0, 0.8), 128]));
export const CHASE: Theme = { key: 'chase', title: 'Comet Chase', steps: 512, chords: chaseChords, tune: chaseTune, counter: heldLine(chaseChords, 67), drive: true };

export const RACE_IDEAS = [
  ...arrangements(TURCA, { meadow: 0.724, desert: 0.686, snow: 0.538, moon: 0.452, jupiter: 0.464, candy: 0.522, island: 0.563 }),
  ...arrangements(CHASE, { meadow: 0.636, desert: 0.716, snow: 0.545, moon: 0.438, jupiter: 0.434, candy: 0.531, island: 0.586 }, 168),
];
