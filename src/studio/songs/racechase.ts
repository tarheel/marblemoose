/*
 * Race theme idea: "Comet Chase", an original film-score chase played by recorded real players (VSCO-2 CE):
 * violins and cellos sawing short, fast bowed notes, horns on a heroic tune in D minor, timpani and a snare
 * driving it. Every part has a player's small unevenness. Loops in under a minute with no intro.
 */
import type { Ev, StudioSong } from '../engine';
import { bassNote, drums, feel, form, mel, prog, voicing, type Span } from '../compose';
import { fit } from './racekit';

export const CHASE_A = 'Dm:16 Dm:16 Bb:16 C:16 Dm:16 Dm:16 Gm:16 A:16';
export const CHASE_B = 'Bb:16 C:16 Dm:16 Bb:16 Gm:16 A:16 Dm:16 A:16';
const { total, part } = form([['a1', prog(CHASE_A)], ['b1', prog(CHASE_B)], ['a2', prog(CHASE_A)], ['b2', prog(CHASE_B)]]);
export const CHASE_TA = 'D4/2 A3/2 D4/2 F4/2 A4/4 F4/2 D4/2 E4/2 F4/2 E4/2 D4/2 A3/4 D4/4 D4/2 F4/2 Bb4/2 F4/2 D4/4 F4/2 D4/2 E4/2 G4/2 C5/2 G4/2 E4/4 G4/4 A4/2 A4/2 G4/2 F4/2 A4/4 D5/4 C5/2 A4/2 F4/2 A4/2 D4/8 G4/2 Bb4/2 D5/2 Bb4/2 G4/2 D4/2 Bb3/2 D4/2 C#4/2 E4/2 A4/2 E4/2 C#4/2 E4/2 E4/4';
export const CHASE_TB = 'F4/4 D4/2 F4/2 Bb4/4 A4/2 F4/2 G4/4 E4/2 G4/2 C5/4 Bb4/2 G4/2 A4/2 F4/2 D4/2 F4/2 A4/2 D5/2 C5/2 A4/2 Bb4/2 F4/2 D4/2 F4/2 Bb4/4 D5/4 D5/2 Bb4/2 G4/2 Bb4/2 D5/2 G5/2 F5/2 D5/2 E5/2 C#5/2 A4/2 C#5/2 E5/4 A4/4 F4/2 A4/2 D5/2 A4/2 F4/2 D4/2 F4/2 A4/2 C#5/4 E5/4 A4/4 E4/4';
type F = (p: Span[]) => Ev[];
const len = (p: Span[]) => p.reduce((a, s) => a + s.d, 0);
/** Violins: sixteenths rocking over the chord. */
const saw: F = p => p.flatMap(s => { const c = voicing(s.name, 69, 3, true); return Array.from({ length: s.d }, (_, i) => ({ t: s.t + i, d: 1, m: c[[0, 1, 2, 1][i % 4]], v: i % 4 ? 0.45 : 0.6 })); });
/** Cellos: driving eighths on the root, up the octave on the off-beat of beat four. */
const drive: F = p => p.flatMap(s => Array.from({ length: s.d / 2 }, (_, i) => ({ t: s.t + 2 * i, d: 2, m: bassNote(s.name, 38) + (i === 7 ? 12 : 0), v: i % 2 ? 0.5 : 0.65 })));
const timp: F = p => p.flatMap(s => [{ t: s.t, d: 4, m: Math.max(36, Math.min(57, bassNote(s.name, 38))), v: 0.6 }, { t: s.t + 12, d: 2, m: Math.max(36, Math.min(57, bassNote(s.name, 38))), v: 0.4 }]);
const snare = (v: number): F => p => drums({ snare: '....x.......x...', ghost: '..x...x.x.x...xx', kick: 'x.......x.x.....' }, len(p), p[0].t, v);
const human = (ev: Ev[], seed: number, time = 0.05) => feel(ev, { seed, time, vel: 0.08, arc: 0.08, phrase: 128, lilt: 0.1 });

export const RACE_CHASE: StudioSong = {
  id: 'race-chase', name: 'Race idea: Comet Chase', style: 'Race: real orchestra chase', bpm: 168, steps: total,
  reverb: { secs: 1.8, bright: 0.5 }, level: 0.702,
  tracks: [
    { name: 'violins', inst: 'rec:vspic', vol: 0.55, pan: -0.3, rev: 0.25, notes: human(part({ a1: saw, b1: saw, a2: saw, b2: saw }), 1) },
    { name: 'cellos', inst: 'rec:vcellospic', vol: 0.4, pan: 0.2, rev: 0.2, notes: human(part({ a1: drive, b1: drive, a2: drive, b2: drive }), 2) },
    { name: 'timpani', inst: 'rec:timpani', vol: 1.4, rev: 0.4, notes: human(part({ a1: timp, b1: timp, a2: timp, b2: timp }), 3, 0.03) },
    { name: 'drums', inst: 'drums', kit: 'acoustic', vol: 0.45, rev: 0.25, notes: human(part({ b1: snare(0.55), a2: snare(0.6), b2: snare(0.65) }), 4, 0.03) },
    { name: 'horns', inst: 'rec:vhorn', vol: 0.22, pan: 0.05, rev: 0.35, att: 0.03, notes: human(fit(part({ a1: () => mel(CHASE_TA, 0, 0.6), b1: () => mel(CHASE_TB, 0, 0.65), a2: () => mel(CHASE_TA, 0, 0.65), b2: () => mel(CHASE_TB, 0, 0.7) }), 50, 77), 5) },
    { name: 'violas', inst: 'rec:vviolas', vol: 0.6, pan: 0.35, rev: 0.4, att: 0.1, notes: human(part({ a2: () => mel(CHASE_TA, 0, 0.5).map(e => ({ ...e, m: e.m + 12 })).filter(e => e.m <= 86), b2: () => mel(CHASE_TB, 0, 0.5).map(e => ({ ...e, m: e.m + 12 })).filter(e => e.m <= 86) }), 6) },
  ],
};

