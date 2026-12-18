/*
 * Race theme idea: Mozart's "Rondo alla Turca" (1783, public domain), from the Mutopia Project's edition.
 * Mozart was imitating the Turkish Janissary bands, so it is arranged as one: a recorded real piano and plucked
 * strings the first time round, then the whole band (flutes, violins, clarinets, horns) with bass drum,
 * cymbals and tambourine. Played with a player's unevenness; loops in under a minute with no intro.
 */
import type { Ev, StudioSong } from '../engine';
import { drums, feel, mel, seq } from '../compose';

export const A = 'B4/1 A4/1 G#4/1 A4/1 C5/2 r/2 D5/1 C5/1 B4/1 C5/1 E5/2 r/2 F5/1 E5/1 D#5/1 E5/1 B5/1 A5/1 G#5/1 A5/1 B5/1 A5/1 G#5/1 A5/1 '
  + 'C6/4 A5/2 C6/2 B5/2 F#5+A5/2 E5+G5/2 F#5+A5/2 B5/2 F#5+A5/2 E5+G5/2 F#5+A5/2 B5/2 F#5+A5/2 E5+G5/2 D#5+F#5/2 E5/4';
export const A2 = 'B4/1 A4/1 G#4/1 A4/1 C5/2 r/2 D5/1 C5/1 B4/1 C5/1 E5/2 r/2 F5/1 E5/1 D#5/1 E5/1 B5/1 A5/1 G#5/1 A5/1 B5/1 A5/1 G#5/1 A5/1 '
  + 'C6/2 r/2 A5/2 B5/2 C6/2 B5/2 A5/2 G#5/2 A5/2 E5/2 F5/2 D5/2 C5/4 B4/3 A4/0.5 B4/0.5 A4/4';
export const B = 'C5+E5/2 D5+F5/2 E5+G5/2 E5+G5/2 A5/1 G5/1 F5/1 E5/1 B4+D5/4 C5+E5/2 D5+F5/2 E5+G5/2 E5+G5/2 A5/1 G5/1 F5/1 E5/1 '
  + 'B4+D5/4 A4+C5/2 B4+D5/2 C5+E5/2 C5+E5/2 F5/1 E5/1 D5/1 C5/1 G#4+B4/4 A4+C5/2 B4+D5/2 C5+E5/2 C5+E5/2 F5/1 E5/1 D5/1 C5/1 G#4+B4/4';
const CE = 'C4+E4/2', BE = 'B3+E4/2';
const LA = `r/4 A3/2 ${CE} ${CE} ${CE} A3/2 ${CE} ${CE} ${CE} A3/2 ${CE} A3/2 ${CE} A3/2 ${CE} ${CE} ${CE} E3/2 ${BE} ${BE} ${BE} E3/2 ${BE} ${BE} ${BE} E3/2 ${BE} B2/2 B3/2 E3/4`;
const LA2 = `r/4 A3/2 ${CE} ${CE} ${CE} A3/2 ${CE} ${CE} ${CE} A3/2 ${CE} A3/2 ${CE} F3/2 A3+D#4/2 A3+D#4/2 A3+D#4/2 E3/2 A3+E4/2 D3/2 F3+B3/2 C3/2 E3+A3/2 D3/2 F3+B3/2 E3+A3/2 E3+A3/2 E3+G#3/2 E3+G#3/2 A2+A3/4`;
const LB = 'r/4 C3/2 C4/2 E3/2 E4/2 G3/4 r/4 C3/2 C4/2 E3/2 E4/2 G3/4 r/4 A2/2 A3/2 C3/2 C4/2 E3/4 r/4 A2/2 A3/2 C3/2 C4/2 E3/4';
const SEC = 64, ROUND = 4 * SEC, STEPS = 2 * ROUND;
const round = (r: string, a: string, a2: string, b: string, v: number): Ev[] => seq([mel(a, 0, v), SEC], [mel(a2, 0, v), SEC], [mel(b, 0, v), SEC], [mel(a2, 0, v), SEC]).map(e => ({ ...e, t: e.t + (r === '2' ? ROUND : 0) }));
const top = (ev: Ev[]) => { const by = new Map<number, Ev>(); for (const e of ev) { const o = by.get(e.t); if (!o || e.m > o.m) by.set(e.t, e); } return [...by.values()]; };
const low = (ev: Ev[]) => { const by = new Map<number, Ev>(); for (const e of ev) { const o = by.get(e.t); if (!o || e.m < o.m) by.set(e.t, e); } return [...by.values()]; };
const human = (ev: Ev[], seed: number, time = 0.06) => feel(ev, { seed, time, vel: 0.08, arc: 0.08, phrase: SEC, lilt: 0.12 });
const RH1 = round('1', A, A2, B, 0.6), LH1 = round('1', LA, LA2, LB, 0.5), RH2 = round('2', A, A2, B, 0.6), LH2 = round('2', LA, LA2, LB, 0.5);
/** The Janissary band's percussion: bass drum on every beat, cymbal and tambourine on the off-beats, a crash every phrase. */
const band = (from: number, v: number): Ev[] => Array.from({ length: ROUND / 16 }, (_, k) => drums({ kick: 'x...x...x...x...', tamb: '..x...x...x...x.', ...(k % 4 === 0 ? { crash: 'x...............' } : {}) }, 16, from + 16 * k, v)).flat();

export const RACE_TURCA: StudioSong = {
  id: 'race-turca', name: 'Race idea: Rondo alla Turca (Mozart)', style: 'Race: Janissary band', bpm: 140, steps: STEPS,
  reverb: { secs: 1.6, bright: 0.55 }, level: 0.6,
  tracks: [
    { name: 'piano', inst: 'rec:vpiano', vol: 0.6, rev: 0.2, notes: human([...RH1, ...LH1, ...LH2.map(e => ({ ...e, v: e.v * 0.6 }))], 1) },
    { name: 'plucked strings', inst: 'rec:pizzicato', vol: 0.65, pan: -0.2, rev: 0.2, notes: human(low([...LH1, ...LH2]), 2) },
    { name: 'flutes', inst: 'rec:vflute', vol: 0.3, pan: 0.2, rev: 0.3, att: 0.02, rel: 0.08, notes: human(top(RH2).map(e => ({ ...e, d: Math.min(e.d, 2) })), 3) },
    { name: 'violins', inst: 'rec:vspic', vol: 0.35, pan: -0.3, rev: 0.3, notes: human(top(RH2), 4) },
    { name: 'clarinets', inst: 'rec:vclarinet', vol: 0.25, pan: 0.35, rev: 0.3, att: 0.02, notes: human(RH2.filter(e => !top(RH2).includes(e)).concat(top(RH2).map(e => ({ ...e, m: e.m - 12 }))).filter(e => e.m >= 50), 5) },
    { name: 'horns', inst: 'rec:vhorn', vol: 0.42, pan: 0.1, rev: 0.35, att: 0.02, notes: human(low(LH2).filter(e => e.m >= 34), 6) },
    { name: 'band drums', inst: 'drums', kit: 'acoustic', vol: 1.05, rev: 0.25, notes: human([...band(0, 0.45), ...band(ROUND, 0.7)], 7, 0.03) },
  ],
};
