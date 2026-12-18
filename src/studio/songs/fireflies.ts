/*
 * "Fireflies": a summer-evening waltz for the Meadow, played by recorded real players (VSCO-2 CE solo violin,
 * clarinet, harp and cellos) as a small chamber group, with breathing tempo and a player's unevenness, over a
 * real recording of crickets at dusk (CC0, Freesound).
 */
import type { Ev, StudioSong } from '../engine';
import { feel, form, mel, midi, prog, rubato, voicing, type Span } from '../compose';

const A = 'G:12 D/F#:12 Em:12 C:12 G:12 Am7:12 D7:24';
const B = 'C:12 D:12 Bm7:12 Em:12 Am7:12 D:12 G:24';
const { total, part } = form([
  ['intro', prog('G:12 C:12 G:12 D:12')], ['a1', prog(A)], ['a2', prog(A)], ['b1', prog(B)], ['a3', prog(A)],
  ['brk', prog('Em:12 C:12 G:12 D:12')], ['b2', prog(B)], ['a4', prog(A)], ['a5', prog(A)], ['out', prog('C:12 G:36')],
]);
const TA = 'D5/8 B4/4 A4/8 D5/4 E5/4 G5/4 B4/4 C5/12 D5/8 B4/4 A4/4 C5/4 E5/4 D5/12 A4/12';
const TB = 'E5/8 G5/4 F#5/8 A5/4 D5/4 F#5/4 B5/4 G5/8 E5/4 C5/4 E5/4 A5/4 F#5/8 D5/4 G5/12 D5/12';
const LOW = (n: string) => midi({ G: 'G2', 'D/F#': 'F#2', Em: 'E2', C: 'C3', Am7: 'A2', D7: 'D3', D: 'D3', Bm7: 'B2' }[n] ?? 'G2');
type F = (p: Span[]) => Ev[];
/** Harp: bass on one, the chord rolled up across two and three. */
const harp: F = p => p.flatMap(s => Array.from({ length: s.d / 12 }, (_, k): Ev[] => [
  { t: s.t + 12 * k, d: 12, m: LOW(s.name) + 12, v: 0.45 },
  ...voicing(s.name, 64, 3, true).map((m, j) => ({ t: s.t + 12 * k + 4 + j * 1.3, d: 8, m, v: 0.35 })),
]).flat());
const cello: F = p => p.map(s => ({ t: s.t, d: s.d, m: Math.max(36, LOW(s.name)), v: 0.4 }));
/** The clarinet's answer: the tune's chord tones a sixth below, held. */
const under: F = p => p.map(s => ({ t: s.t, d: s.d, m: voicing(s.name, 62, 1)[0], v: 0.35 }));
const PHRASE = 48;
const played = (ev: Ev[], seed: number, time = 0.12) => rubato(feel(ev, { seed, time, vel: 0.1, arc: 0.2, phrase: PHRASE, lilt: 0.15 }), PHRASE, 0.06);

export const FIREFLIES: StudioSong = {
  id: 'fireflies', name: 'Fireflies', style: 'Chamber waltz, real players', bpm: 66, steps: total,
  reverb: { secs: 2.2, bright: 0.5 }, level: 1.17,
  tracks: [
    { name: 'crickets', inst: 'rec:crickets', vol: 0.3, att: 4, notes: [{ t: 0, d: total - 1, m: 60, v: 0.6 }] },
    { name: 'harp', inst: 'rec:vharp', vol: 0.75, pan: -0.3, rev: 0.35, notes: played(part({ intro: harp, a1: harp, a2: harp, b1: harp, a3: harp, brk: harp, b2: harp, a4: harp, a5: harp, out: harp }), 1, 0.06) },
    { name: 'cellos', inst: 'rec:vcellos', vol: 0.6, pan: 0.2, rev: 0.4, att: 0.4, notes: played(part({ a2: cello, b1: cello, a3: cello, b2: cello, a4: cello, a5: cello, out: cello }), 2, 0.05) },
    { name: 'violin', inst: 'rec:vsolovln', vol: 0.32, pan: 0.1, rev: 0.4, att: 0.05, notes: played(part({ a1: () => mel(TA, 0, 0.55), b1: () => mel(TB, 0, 0.6), a3: () => mel(TA, 0, 0.6), b2: () => mel(TB, 0, 0.6), a5: () => mel(TA, 0, 0.55) }), 3) },
    { name: 'clarinet', inst: 'rec:vclarinet', vol: 0.25, pan: -0.1, rev: 0.4, att: 0.06, notes: played(part({ a2: () => mel(TA, 0, 0.55), a3: under, a4: () => mel(TA, 0, 0.55), a5: under }), 4) },
  ],
};
