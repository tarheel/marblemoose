/*
 * "Gumdrops": bouncy pop for Candy on a real recorded drum loop (CC0, Freesound, at its own 90 beats a minute),
 * with recorded real players: plucked violins and a marimba on the tune (VSCO-2 CE), a glockenspiel sparkle,
 * and a round electric bass. A player's unevenness on every part, the loop's own groove underneath.
 */
import type { Ev, StudioSong } from '../engine';
import { bass, feel, form, mel, prog, voicing, type Span } from '../compose';

const A = 'C:16 Am:16 F:16 G:16 C:16 Am:16 F:16 G:16';
const B = 'Dm7:16 G:16 Em7:16 Am:16 Dm7:16 G:16 C:32';
const { total, part } = form([
  ['intro', prog('C:16 Am:16 F:16 G:16')], ['a1', prog(A)], ['a2', prog(A)], ['b1', prog(B)], ['a3', prog(A)],
  ['brk', prog('F:16 G:16 Em7:16 Am:16')], ['b2', prog(B)], ['a4', prog(A)], ['a5', prog(A)], ['out', prog('F:16 G:16 C:32')],
]);
const TA = 'E5/4 G5/4 C6/4 G5/4 A5/4 C6/4 E5/8 F5/4 A5/4 C6/4 A5/4 G5/4 B5/4 D6/8';
const TB = 'F5/8 D5/8 B4/8 D5/4 G5/4 E5/8 G5/8 A5/8 E5/8 F5/4 A5/4 C6/4 A5/4 B5/8 G5/8 C6/16 r/16';
type F = (p: Span[]) => Ev[];
const len = (p: Span[]) => p.reduce((a, s) => a + s.d, 0);
const loop = (v: number): F => p => Array.from({ length: Math.floor(len(p) / 64) }, (_, k) => ({ t: p[0].t + 64 * k, d: 64, m: 60, v }));
const plucks: F = p => p.flatMap(s => [0, 4, 8, 12].map(o => ({ t: s.t + o + 2, d: 2, m: voicing(s.name, 69, 2)[(o / 4) % 2], v: o % 8 ? 0.4 : 0.5 })));
const bounce: F = p => bass(p, '1/4 1/2 8/2 5/4 1/4', 36, 0.65);
const two = (s: string): F => () => [...mel(s, 0, 0.6), ...mel(s, 64, 0.6)];
const human = (ev: Ev[], seed: number, time = 0.08) => feel(ev, { seed, time, vel: 0.1, arc: 0.1, phrase: 64, lilt: 0.15 });

export const GUMDROPS: StudioSong = {
  id: 'gumdrops', name: 'Gumdrops', style: 'Pop, recorded drums', bpm: 90, steps: total,
  reverb: { secs: 1.6, bright: 0.55 }, delay: { steps: 3, fb: 0.25 }, level: 1.04,
  tracks: [
    { name: 'drum loop', inst: 'rec:loop37', vol: 0.7, rev: 0.1, notes: part({ a1: loop(0.65), a2: loop(0.7), b1: loop(0.7), a3: loop(0.7), b2: loop(0.7), a4: loop(0.7), a5: loop(0.7), out: p => loop(0.6)(p) }) },
    { name: 'bass', inst: 'rec:ebass', vol: 0.5, lp: 1500, notes: human(part({ a1: bounce, a2: bounce, b1: bounce, a3: bounce, b2: bounce, a4: bounce, a5: bounce, out: bounce }), 1, 0.05) },
    { name: 'plucked violins', inst: 'rec:vpizz', vol: 0.8, pan: -0.3, rev: 0.25, notes: human(part({ intro: plucks, a1: plucks, a2: plucks, b1: plucks, a3: plucks, brk: plucks, b2: plucks, a4: plucks, a5: plucks, out: plucks }), 2, 0.05) },
    { name: 'marimba', inst: 'rec:vmarimba', vol: 0.36, pan: 0.2, rev: 0.25, notes: human(part({ a1: two(TA), a3: two(TA), a4: two(TA), a5: two(TA) }), 3) },
    { name: 'clarinet', inst: 'rec:vclarinet', vol: 0.19, pan: -0.1, rev: 0.3, att: 0.03, notes: human(part({ a2: two(TA), b1: () => mel(TB, 0, 0.55), b2: () => mel(TB, 0, 0.55) }), 4) },
    { name: 'glockenspiel', inst: 'rec:glock', vol: 1.0, pan: 0.4, rev: 0.4, notes: human(part({ a4: p => two(TA)(p).map(e => ({ ...e, m: e.m + 12, v: 0.4 })), out: () => mel('C7/16', 32, 0.4) }), 5) },
  ],
};
