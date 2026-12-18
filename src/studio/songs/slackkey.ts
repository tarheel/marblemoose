/*
 * "Slack Key": a Hawaiian guitar duet for the Island over a real recording of waves (CC0, Freesound). A
 * fingerpicked nylon guitar keeps the alternating-bass pattern of slack-key playing while a steel guitar slides
 * into its notes; an upright bass walks underneath. The method here is the playing: every slide, the spread of
 * each pick, the swing and the small timing and loudness differences are modeled on a person's hands.
 */
import type { Ev, StudioSong } from '../engine';
import { feel, form, mel, midi, prog, voicing, type Span } from '../compose';

const A = 'G:16 C:16 G:16 D7:16 G:16 C:16 D7:16 G:16';
const B = 'C:16 G:16 C:16 D:16 C:16 G/B:16 Am7:16 D7:16';
const { total, part } = form([
  ['intro', prog('G:16 D7:16')], ['a1', prog(A)], ['a2', prog(A)], ['b1', prog(B)], ['a3', prog(A)],
  ['brk', prog('C:16 G:16')], ['b2', prog(B)], ['a4', prog(A)], ['out', prog('C:16 G:16')],
]);
const TA = 'B4/6 D5/2 G5/8 E5/6 C5/2 G4/8 D5/4 B4/4 G4/8 A4/12 r/4 B4/6 D5/2 G5/8 G5/4 E5/4 C5/8 A5/4 F#5/4 D5/4 C5/4 B4/12 r/4';
const TB = 'E5/8 G5/8 D5/16 E5/6 G5/2 C6/8 A5/16 G5/6 E5/2 C5/8 D5/16 C5/6 E5/2 A5/8 F#5/8 A5/8';
const LOW: Record<string, string> = { G: 'G2', C: 'C3', D7: 'D3', D: 'D3', 'G/B': 'B2', Am7: 'A2' };
type F = (p: Span[]) => Ev[];
/** Slack-key picking: the thumb alternates root and fifth on every beat; the fingers pick the chord between. */
const pick: F = p => p.flatMap(s => {
  const b = midi(LOW[s.name]) + 12, ch = voicing(s.name, 64, 3, true);
  return [0, 4, 8, 12].flatMap((o, i) => [
    { t: s.t + o, d: 4, m: i % 2 ? (b + 7 > 59 ? b - 5 : b + 7) : b, v: 0.5 },
    { t: s.t + o + 2, d: 2, m: ch[i % ch.length], v: 0.35 },
    ...(i % 2 ? [{ t: s.t + o + 3, d: 1, m: ch[(i + 1) % ch.length], v: 0.28 }] : []),
  ]);
});
/** The steel guitar slides into the first note of each phrase and into every long note. */
const steel = (s: string, v: number): Ev[] => mel(s, 0, v).map((e, i) => (i === 0 || e.d >= 8 ? { ...e, bend: -2, bt: 1.5 } : e));
const walk: F = p => p.flatMap(s => { const r = midi(LOW[s.name]); return [{ t: s.t, d: 6, m: r, v: 0.55 }, { t: s.t + 8, d: 6, m: r + 7 > 55 ? r - 5 : r + 7, v: 0.45 }]; });
const human = (ev: Ev[], seed: number, time = 0.12) => feel(ev, { seed, time, vel: 0.12, arc: 0.15, phrase: 64, lilt: 0.15 });

export const SLACKKEY: StudioSong = {
  id: 'slackkey', name: 'Slack Key', style: 'Hawaiian guitars, real waves', bpm: 76, steps: total, swing: 0.12, swingUnit: 2,
  reverb: { secs: 1.8, bright: 0.5 }, delay: { steps: 3, fb: 0.25 }, level: 1.33,
  tracks: [
    { name: 'waves', inst: 'rec:waves', vol: 0.4, att: 3, notes: [{ t: 0, d: total - 1, m: 60, v: 0.6 }] },
    { name: 'slack-key guitar', inst: 'rec:nylon', vol: 0.55, pan: -0.25, rev: 0.25, notes: human(part({ intro: pick, a1: pick, a2: pick, b1: pick, a3: pick, brk: pick, b2: pick, a4: pick, out: pick }), 1, 0.07) },
    { name: 'bass', inst: 'rec:upright', vol: 1.0, rev: 0.15, notes: human(part({ a2: walk, b1: walk, a3: walk, b2: walk, a4: walk }), 2, 0.06) },
    { name: 'steel guitar', inst: 'rec:cleangtr', vol: 0.34, pan: 0.2, rev: 0.45, dly: 0.2, vib: 18, notes: human(part({ a1: () => steel(TA, 0.55), b1: () => steel(TB, 0.6), a3: () => steel(TA, 0.6), b2: () => steel(TB, 0.6), a4: () => steel(TA, 0.55) }), 3) },
    { name: 'ukulele', inst: 'rec:nylon', vol: 1.0, pan: 0.4, rev: 0.25, notes: human(part({ a2: p => pick(p).filter(e => e.v < 0.4).map(e => ({ ...e, m: e.m + 12 })), a3: p => pick(p).filter(e => e.v < 0.4).map(e => ({ ...e, m: e.m + 12 })) }), 4, 0.05) },
  ],
};
