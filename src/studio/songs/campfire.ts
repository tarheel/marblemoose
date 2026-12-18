/*
 * "Campfire": a cowboy lullaby for the Desert at night, over real recordings of a crackling fire and crickets
 * (CC0, Freesound). A harmonica carries the tune, a fiddle (VSCO-2 CE solo violin) answers, a nylon guitar picks
 * the chords with a player's spread and unevenness, and cellos hold the bass.
 */
import type { Ev, StudioSong } from '../engine';
import { feel, form, mel, midi, prog, voicing, type Span } from '../compose';

const A = 'D:16 G:16 D:16 A7:16 D:16 G:16 A7:16 D:16';
const B = 'G:16 D:16 G:16 A:16 G:16 D/F#:16 Em7:16 A7:16';
const { total, part } = form([
  ['intro', prog('D:16 A7:16')], ['a1', prog(A)], ['a2', prog(A)], ['b1', prog(B)], ['a3', prog(A)], ['b2', prog(B)], ['a4', prog(A)], ['out', prog('G:16 D:16')],
]);
const TA = 'A4/6 F#4/2 A4/8 B4/6 D5/2 B4/8 A4/4 F#4/4 D4/8 E4/12 r/4 A4/6 F#4/2 A4/8 B4/4 D5/4 G5/8 G5/4 E5/4 C#5/4 A4/4 D5/12 r/4';
const TB = 'B5/8 D6/8 A5/16 B5/6 A5/2 G5/8 E5/16 D5/6 E5/2 G5/8 F#5/16 E5/6 D5/2 B4/8 C#5/8 E5/8';
const LOW: Record<string, string> = { D: 'D2', G: 'G2', A7: 'A2', A: 'A2', 'D/F#': 'F#2', Em7: 'E2' };
type F = (p: Span[]) => Ev[];
/** Fingerpicked guitar: bass on one and three, the chord's notes rolled between. */
const pick: F = p => p.flatMap(s => {
  const ch = voicing(s.name, 60, 3, true), b = midi(LOW[s.name]) + 12;
  return [0, 8].flatMap(h => [{ t: s.t + h, d: 8, m: h ? b + 7 > 64 ? b - 5 : b + 7 : b, v: 0.5 }, ...ch.map((m, j) => ({ t: s.t + h + 2 + j * 2, d: 6 - j, m, v: 0.35 }))]);
});
const cello: F = p => p.map(s => ({ t: s.t, d: s.d, m: Math.max(36, midi(LOW[s.name])), v: 0.4 }));
const human = (ev: Ev[], seed: number, time = 0.14) => feel(ev, { seed, time, vel: 0.12, arc: 0.15, phrase: 64, lilt: 0.12 });

export const CAMPFIRE: StudioSong = {
  id: 'campfire', name: 'Campfire', style: 'Cowboy lullaby, real recordings', bpm: 70, steps: total, swing: 0.12, swingUnit: 2,
  reverb: { secs: 1.8, bright: 0.45 }, level: 1.26,
  tracks: [
    { name: 'fire', inst: 'rec:fire', vol: 0.9, lp: 1500, pan: -0.2, att: 2, notes: [{ t: 0, d: total - 1, m: 60, v: 0.5 }] },
    { name: 'crickets', inst: 'rec:crickets', vol: 0.28, pan: 0.3, att: 4, notes: [{ t: 0, d: total - 1, m: 60, v: 0.5 }] },
    { name: 'guitar', inst: 'rec:nylon', vol: 0.55, pan: -0.25, rev: 0.25, notes: human(part({ intro: pick, a1: pick, a2: pick, b1: pick, a3: pick, b2: pick, a4: pick, out: pick }), 1, 0.08) },
    { name: 'cellos', inst: 'rec:vcellos', vol: 0.6, pan: 0.15, rev: 0.35, att: 0.5, notes: human(part({ a2: cello, b1: cello, a3: cello, b2: cello, a4: cello }), 2, 0.05) },
    { name: 'harmonica', inst: 'rec:harmonica', vol: 0.24, pan: 0.1, rev: 0.35, vib: 15, notes: human(part({ a1: () => mel(TA, 0, 0.55), a2: () => mel(TA, 0, 0.5), a3: () => mel(TA, 0, 0.55), a4: () => mel(TA, 0, 0.5) }), 3) },
    { name: 'fiddle', inst: 'rec:vsolovln', vol: 0.4, pan: 0.3, rev: 0.4, att: 0.06, notes: human(part({ b1: () => mel(TB, 0, 0.55), b2: () => mel(TB, 0, 0.6) }), 4) },
  ],
};
