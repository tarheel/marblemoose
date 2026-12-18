/*
 * "Lagoon": exotica for the Island, in the spirit of 1950s lounge records that set vibraphone and flute over
 * hand drums and the sound of the sea. Built over real recordings (gentle waves, distant birds; CC0 Freesound),
 * with recorded real players (VSCO-2 CE marimba and flute, soundfont vibraphone and upright bass) and a
 * player's unevenness on every part.
 */
import type { Ev, StudioSong } from '../engine';
import { arp, bass, drums, feel, form, mel, prog, voicing, type Span } from '../compose';

const A = 'Fmaj7:16 Dm9:16 Gm7:16 C9:16 Am7:16 Dm9:16 Gm7:16 C7:16';
const B = 'Bbmaj7:32 Am7:32 Gm7:32 C7sus4:16 C7:16';
const { total, at, part } = form([
  ['intro', prog('Fmaj7:32 Dm9:32')], ['a1', prog(A)], ['a2', prog(A)], ['b1', prog(B)], ['a3', prog(A)],
  ['brk', prog('Fmaj7:32 Dm9:32')], ['a4', prog(A)], ['b2', prog(B)], ['a5', prog(A)], ['out', prog('Fmaj7:64')],
]);
const TUNE = 'A5/6 G5/2 E5/8 F5/6 E5/2 C5/8 D5/4 F5/4 A5/4 G5/4 E5/12 r/4 C6/6 A5/2 G5/8 F5/6 E5/2 D5/8 D5/4 F5/4 Bb5/4 A5/4 G5/12 r/4';
const BRIDGE = 'D6/12 C6/4 A5/16 C6/12 A5/4 E5/16 D5/8 F5/8 Bb5/16 C6/16 Bb5/16';
type F = (p: Span[]) => Ev[];
const len = (p: Span[]) => p.reduce((a, s) => a + s.d, 0);
const ripple: F = p => arp(p, [0, 1, 2, 3, 2, 1], 2, n => voicing(n, 60, 4, true), 0.45);
const walk: F = p => bass(p, '1/6 5/2 1/4 5/4', 29, 0.6);
const hands: F = p => drums({ congaLo: 'x.....x.........', congaHi: '...x......x..x..', bongo: '.x.x....x.x.x...', shaker: '..x...x...x...x.' }, len(p), p[0].t, 0.5);
const human = (ev: Ev[], seed: number, time = 0.12) => feel(ev, { seed, time, vel: 0.12, arc: 0.12, phrase: 128, lilt: 0.15 });

export const LAGOON: StudioSong = {
  id: 'lagoon', name: 'Lagoon', style: 'Exotica, real recordings', bpm: 84, steps: total, swing: 0.1, swingUnit: 2,
  reverb: { secs: 2.4, bright: 0.5 }, delay: { steps: 3, fb: 0.3 }, level: 1.14,
  tracks: [
    { name: 'waves', inst: 'rec:waves', vol: 0.4, att: 3, notes: [{ t: 0, d: total - 1, m: 60, v: 0.6 }] },
    { name: 'birds', inst: 'rec:birds', vol: 0.25, pan: 0.4, att: 4, notes: [{ t: at.brk, d: at.a5 - at.brk, m: 62, v: 0.5 }] },
    { name: 'marimba', inst: 'rec:vmarimba', vol: 0.45, pan: -0.3, rev: 0.3, notes: human(part({ intro: ripple, a1: ripple, a2: ripple, b1: ripple, a3: ripple, brk: ripple, a4: ripple, b2: ripple, a5: ripple, out: p => ripple(p).filter(e => e.t < at.out + 32) }), 1, 0.08) },
    { name: 'bass', inst: 'rec:upright', vol: 0.8, rev: 0.15, notes: human(part({ a1: walk, a2: walk, b1: walk, a3: walk, a4: walk, b2: walk, a5: walk }), 2, 0.06) },
    { name: 'hand drums', inst: 'drums', kit: 'acoustic', vol: 0.8, pan: 0.25, rev: 0.25, notes: human(part({ a2: hands, b1: hands, a3: hands, a4: hands, b2: hands, a5: hands }), 3, 0.08) },
    { name: 'vibes', inst: 'rec:vibes', vol: 0.4, pan: 0.1, rev: 0.4, dly: 0.15, notes: human(part({ a1: () => mel(TUNE, 0, 0.55), a3: () => mel(TUNE, 0, 0.55), a5: () => mel(TUNE, 0, 0.5) }), 4) },
    { name: 'flute', inst: 'rec:vflute', vol: 0.19, pan: -0.1, rev: 0.45, att: 0.08, notes: human(part({ a2: () => mel(TUNE, 0, 0.5), b1: () => mel(BRIDGE, 0, 0.55), a4: () => mel(TUNE, 0, 0.5), b2: () => mel(BRIDGE, 0, 0.55) }), 5) },
  ],
};
