/*
 * Race theme idea: "Slipstream", liquid drum and bass on a real recorded drum loop (CC0, Freesound, at its own
 * 160 beats a minute), so the groove is a drummer's. A recorded real piano (VSCO-2 CE) plays the tune, real
 * violin sections hold the chords and then stab short notes, and a deep synth bass moves at half speed under
 * the fast drums. Loops in under a minute with no intro.
 */
import type { Ev, StudioSong } from '../engine';
import { bassNote, comp, feel, form, mel, prog, voicing, type Span } from '../compose';

const A = 'Fm9:32 Dbmaj7:32 Abmaj7:32 C7:32';
const B = 'Dbmaj7:32 Eb9sus4:32 Fm9:32 C7:32';
const { total, part } = form([['a1', prog(A)], ['b1', prog(B)], ['a2', prog(A)], ['b2', prog(B)]]);
const TA = 'C6/4 Ab5/4 G5/8 r/8 F5/4 G5/4 Ab5/8 F5/8 C6/12 r/4 Eb6/4 C6/4 G5/8 r/8 Ab5/4 Bb5/4 C6/8 E5/8 G5/12 r/4';
const TB = 'F5/8 Ab5/8 C6/16 Bb5/8 Ab5/8 F5/16 G5/8 Ab5/8 C6/16 Bb5/8 G5/8 E5/16';
type F = (p: Span[]) => Ev[];
const len = (p: Span[]) => p.reduce((a, s) => a + s.d, 0);
const loop = (v: number): F => p => Array.from({ length: len(p) / 64 }, (_, k) => ({ t: p[0].t + 64 * k, d: 64, m: 60, v }));
const sub: F = p => p.flatMap(s => [{ t: s.t, d: 10, m: bassNote(s.name, 29), v: 0.75 }, { t: s.t + 22, d: 8, m: bassNote(s.name, 29), v: 0.6 }]);
const hold: F = p => comp(p, 'x-------------------------------', n => voicing(n, 67, 4), 0.4);
const stabs: F = p => comp(p, '..x.....x.x...x...x.....x.x.....', n => voicing(n, 72, 3), 0.45).map(e => ({ ...e, d: 1 }));
const human = (ev: Ev[], seed: number, time = 0.05) => feel(ev, { seed, time, vel: 0.08, arc: 0.1, phrase: 128, lilt: 0.1 });

export const RACE_LIQUID: StudioSong = {
  id: 'race-liquid', name: 'Race idea: Slipstream', style: 'Race: drum and bass, real drums', bpm: 160, steps: total,
  reverb: { secs: 2.4, bright: 0.5 }, delay: { steps: 3, fb: 0.35 }, level: 0.83,
  tracks: [
    { name: 'drum loop', inst: 'rec:dnbloop', vol: 0.7, rev: 0.08, notes: part({ a1: loop(0.65), b1: loop(0.7), a2: loop(0.7), b2: loop(0.7) }) },
    { name: 'sub bass', inst: 'moog', vol: 0.85, lp: 500, notes: part({ a1: sub, b1: sub, a2: sub, b2: sub }) },
    { name: 'violins', inst: 'rec:vviolins', vol: 0.5, pan: -0.25, rev: 0.5, att: 0.4, notes: human(part({ a1: hold, b1: hold, a2: hold }), 1, 0.03) },
    { name: 'stabs', inst: 'rec:vspic', vol: 0.55, pan: 0.3, rev: 0.35, dly: 0.2, notes: human(part({ b1: stabs, a2: stabs, b2: stabs }), 2, 0.03) },
    { name: 'piano', inst: 'rec:vpiano', vol: 0.5, pan: 0.1, rev: 0.35, dly: 0.25, notes: human(part({ a1: () => mel(TA, 0, 0.6), b1: () => mel(TB, 0, 0.6), a2: () => mel(TA, 0, 0.65), b2: () => mel(TB, 0, 0.65) }), 3) },
  ],
};

/** Slipstream as a full building song for the Jupiter playlist (about 2:25): a quiet start on piano and
 *  violins, the drums come in, a drumless middle, the full groove again, and a quiet ending. */
const S = ['in', 'a1', 'b1', 'a2', 'b2', 'mid', 'c1', 'a3', 'b3', 'a4', 'b4', 'out'] as const;
const song = form(S.map(n => [n, prog(n === 'b1' || n === 'b2' || n === 'c1' || n === 'b3' || n === 'b4' ? B : A)] as [string, Span[]]));
const every = (f: F, skip: string[] = []) => Object.fromEntries(S.filter(n => !skip.includes(n)).map(n => [n, f]));
const tuneOf = (n: string, v: number): F => () => mel(n.startsWith('b') || n === 'c1' ? TB : TA, 0, v);
export const SLIPSTREAM: StudioSong = {
  id: 'slipstream', name: 'Slipstream', style: 'Drum and bass, real drums', bpm: 160, steps: song.total,
  reverb: { secs: 2.4, bright: 0.5 }, delay: { steps: 3, fb: 0.35 }, level: 0.9,
  tracks: [
    { name: 'drum loop', inst: 'rec:dnbloop', vol: 0.7, rev: 0.08, notes: song.part(every(loop(0.7), ['in', 'mid', 'out'])) },
    { name: 'sub bass', inst: 'moog', vol: 0.85, lp: 500, notes: song.part(every(sub, ['in', 'out'])) },
    { name: 'violins', inst: 'rec:vviolins', vol: 0.5, pan: -0.25, rev: 0.5, att: 0.4, notes: human(song.part(every(hold, ['b2', 'b4'])), 1, 0.03) },
    { name: 'stabs', inst: 'rec:vspic', vol: 0.55, pan: 0.3, rev: 0.35, dly: 0.2, notes: human(song.part(every(stabs, ['in', 'a1', 'mid', 'out'])), 2, 0.03) },
    { name: 'piano', inst: 'rec:vpiano', vol: 0.5, pan: 0.1, rev: 0.35, dly: 0.25, notes: human(song.part(Object.fromEntries(S.filter(n => n !== 'mid').map(n => [n, tuneOf(n, n === 'in' || n === 'out' ? 0.5 : 0.62)]))), 3) },
  ],
};
