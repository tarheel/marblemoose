/*
 * "Io": trip-hop for Jupiter, built on a real recording: a CC0 acoustic drum loop (Freesound) played at its own
 * 90 beats a minute, so the groove is a person's, not programmed. Over it, a slow space-synth progression in
 * F minor, a recorded upright piano answering, a vibraphone, and a warm bass. Vinyl crackle underneath.
 */
import type { Ev, StudioSong } from '../engine';
import { bass, comp, feel, form, mel, prog, voicing, type Span } from '../compose';

const CH = 'Fm9:32 Dbmaj7:32 Bbm9:32 C7:32';
const { total, part } = form([
  ['intro', prog('Fm9:32 Dbmaj7:32')], ['a1', prog(CH + ' ' + CH)], ['b1', prog('Dbmaj7:32 Eb9sus4:32 Fm9:32 Fm9:32 Dbmaj7:32 Eb9sus4:32 C7:64')],
  ['a2', prog(CH + ' ' + CH)], ['brk', prog('Fm9:64')], ['a3', prog(CH + ' ' + CH)], ['out', prog('Fm9:32 Dbmaj7:32 Fm9:64')],
]);
type F = (p: Span[]) => Ev[];
const len = (p: Span[]) => p.reduce((a, s) => a + s.d, 0);
const beat = (v: number): F => p => Array.from({ length: Math.floor(len(p) / 64) }, (_, k) => ({ t: p[0].t + 64 * k, d: 64, m: 60, v }));
const pads: F = p => comp(p, 'x-------------------------------', n => voicing(n, 62, 4), 0.45);
const low: F = p => bass(p, '1/12 1/4 5/8 1/8', 29, 0.7);
const keys: F = p => comp(p, '....x.......x.........x...x.....', n => voicing(n, 67, 3), 0.4);
const LINE = 'C5/6 Ab4/2 G4/8 r/16 Ab4/4 Bb4/4 C5/8 F5/8 Eb5/8 r/8 Db5/6 C5/2 Bb4/8 r/16 G4/4 Bb4/4 E5/8 C5/8 r/16';
const human = (ev: Ev[], seed: number) => feel(ev, { seed, time: 0.1, vel: 0.1, arc: 0.1, phrase: 64, lilt: 0.1 });

export const IO: StudioSong = {
  id: 'io', name: 'Io', style: 'Trip-hop, recorded drums', bpm: 90, steps: total,
  reverb: { secs: 2.8, bright: 0.45 }, delay: { steps: 3, fb: 0.4 }, level: 1.05,
  tracks: [
    { name: 'vinyl', inst: 'rec:vinyl', vol: 3.0, notes: [{ t: 0, d: total - 1, m: 60, v: 0.5 }] },
    { name: 'drum loop', inst: 'rec:tripbeat', vol: 0.7, rev: 0.1, notes: part({ a1: beat(0.7), b1: beat(0.65), a2: beat(0.7), a3: beat(0.7), out: p => beat(0.6)(p).slice(0, 1) }) },
    { name: 'pads', inst: 'rec:polypad', vol: 0.25, pan: -0.2, rev: 0.5, att: 0.6, notes: part({ intro: pads, a1: pads, b1: pads, a2: pads, brk: pads, a3: pads, out: pads }) },
    { name: 'bass', inst: 'moog', vol: 0.5, lp: 700, notes: part({ a1: low, b1: low, a2: low, a3: low }) },
    { name: 'piano', inst: 'rec:vpiano', vol: 0.55, pan: 0.25, rev: 0.4, dly: 0.2, notes: human(part({ a1: keys, b1: keys, a2: keys, brk: keys, a3: keys }), 1) },
    { name: 'vibes', inst: 'rec:vibes', vol: 0.5, pan: 0.1, rev: 0.5, dly: 0.3, notes: human(part({ a2: () => [...mel(LINE, 0, 0.5), ...mel(LINE, 128, 0.5)], a3: () => mel(LINE, 0, 0.55) }), 2) },
  ],
};
