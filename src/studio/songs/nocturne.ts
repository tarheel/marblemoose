/*
 * Chopin, Nocturne in E-flat, Op. 9 No. 2 (1832, public domain), its first sixteen bars as Chopin wrote them (notes
 * read from the Mutopia Project's edition, by Renato Biolcati Rinaldi), played twice: first on a real upright piano
 * (VSCO-2 CE) with a player's breathing tempo, then with a solo violin singing the tune over the piano, as in the
 * famous violin arrangements. A field of crickets far off. For the Meadow after dark.
 */
import type { Ev, StudioSong } from '../engine';
import { feel, mel, midi, rubato, up } from '../compose';

const BAR = 24;                          // 12/8, in sixteenths
// The tune, bar by bar (ornaments written out, grace notes left out); the first bar starts after a pickup B-flat.
const TUNE = [
  'G5/8 F5/2 G5/2 F5/6 Eb5/4 Bb4/2', 'G5/4 C5/2 C6/4 G5/2 Bb5/6 Ab5/4 G5/2', 'F5/6 G5/4 D5/2 Eb5/6 C5/6',
  'Bb4/2 D6/2 C6/2 Bb5/1 Ab5/1 G5/1 Ab5/1 C5/1 D5/1 Eb5/6 r/4 Bb4/2',
  'G5/6 F5/1 G5/1 F5/1 E5/1 F5/1 G5/1 F5/2 Eb5/5 F5/1 Eb5/1 D5/1 Eb5/1 F5/1',
  'G5/1 B4/1 C5/1 Db5/1 C5/1 F5/1 E5/1 Ab5/1 G5/1 Db6/1 C6/1 G5/1 Bb5/6 Ab5/4 G5/2', 'F5/6 G5/2 G5/2 D5/2 Eb5/6 C5/6',
  'Bb4/2 D6/2 C6/2 Bb5/1 Ab5/1 G5/1 Ab5/1 C5/1 D5/1 Eb5/8 D5/2 Eb5/2',
  'F5/6 G5/4 F5/2 F5/6 C5/6', 'Eb5/2 Eb5/2 Eb5/2 Eb5/2 D5/1 Eb5/1 F5/1.5 Eb5/0.5 Eb5/6 Bb4/6',
  'Bb5/6 A5/4 G5/2 A4+F5/6 Bb4+D5/6', 'G4+Eb5/6 A4+D5/2 A4+C5/2 A4+D5/2 F4+Bb4/2 F#4+B4/2 E4+B4/2 E4+C5/2 F4+C5/2 Ab4+D5/2',
  'G5/4 A4/1 Bb4/1 Cb5/1 Bb4/1 C#5/1 D5/1 G5/1.5 F5/0.5 F5/4 Eb5/3 F5/1 Eb5/1 D5/1 Eb5/1 F5/1',
  'G5/1 B4/1 C5/1 Db5/1 C5/1 F5/1 E5/1 Ab5/1 G5/1 Db6/1 C6/1 G5/1 Bb5/6 Ab5/4 G5/2', 'F5/6 G5/2 G5/2 D5/2 Eb5/6 C5/6',
  'Bb4/2 D6/2 C#6/2 C6/0.5 B5/0.5 Bb5/0.5 A5/0.5 Ab5/0.5 F5/0.5 D5/0.5 Cb5/0.5 Bb4/0.5 D5/0.5 G5/0.5 F5/0.25 Eb5/0.25 Eb5/8 D5/2',
];
// The left hand: a bass note, then two chords, four times a bar.
const LEFT = [
  'Eb2/2 G3+Eb4/2 Bb3+Eb4+G4/2 Eb3/2 Ab3+D4/2 B3+D4+Ab4/2 Eb2/2 G3+Eb4/2 Bb3+Eb4+G4/2 D2/2 G3+Eb4/2 Bb3+Eb4+G4/2',
  'C2/2 G3+E4/2 Bb3+E4+G4/2 C3/2 G3+E4/2 C4+E4+Bb4/2 F2/2 F3+Db4/2 Bb3+Db4+E4/2 F2/2 F3+C4/2 Ab3+C4+F4/2',
  'Bb2/2 F3+D4/2 Bb3+D4+Ab4/2 B2/2 G3+F4/2 D4+F4+G4/2 C3/2 G3+Eb4/2 C4+Eb4+G4/2 A2/2 Gb3+Eb4/2 C4+Eb4+Gb4/2',
  'Bb2/2 F3+Eb4/2 Bb3+Eb4+Ab4/2 Bb1/2 F3+D4/2 Bb3+Ab4/2 Eb2/2 G3+Eb4/2 Bb3+Eb4+G4/2 Eb3/2 G3+Eb4/2 Bb3+Eb4+G4/2',
  'Eb3/2 G3+Eb4/2 Bb3+Eb4+G4/2 Eb3/2 Ab3+D4/2 B3+D4+Ab4/2 Eb3/2 G3+Eb4/2 Bb3+Eb4+G4/2 D3/2 G3+Eb4/2 Bb3+Eb4+G4/2',
  'C3/2 G3+E4/2 Bb3+E4+G4/2 C3/2 G3+E4/2 C4+E4+Bb4/2 F2/2 F3+Db4/2 Bb3+Db4+E4/2 F2/2 F3+C4/2 Ab3+C4+F4/2',
  'Bb2/2 F3+D4/2 Bb3+D4+Ab4/2 B2/2 G3+F4/2 D4+F4+G4/2 C3/2 G3+Eb4/2 C4+Eb4+G4/2 A2/2 Gb3+Eb4/2 C4+Eb4+Gb4/2',
  'Bb2/2 F3+Eb4/2 Bb3+Eb4+Ab4/2 Bb1/2 F3+D4/2 Bb3+Ab4/2 Eb2/2 G3+Eb4/2 Bb3+Eb4+G4/2 Eb3/2 G3+Eb4/2 Bb3+Eb4+G4/2',
  'Bb2/2 F3+D4/2 Bb3+D4+F4/2 Bb2/2 F3+D4/2 Bb3+D4+F4/2 A2/2 F3+C4/2 C4+F4/2 A2/2 F3+C4/2 C4+F4/2',
  'Ab2/2 Eb3+C4/2 Ab3+C4+Eb4/2 Ab1/2 Eb3+B3/2 Ab3+B3+Eb4/2 Eb2/2 G3+Eb4/2 Bb3+Eb4+G4/2 Eb3/2 G3+Eb4/2 Bb3+Eb4+G4/2',
  'E2/2 E3+Db4/2 Bb3+Db4+G4/2 E2/2 E3+C4/2 Bb3+C4+G4/2 F2/2 F3+Eb4/2 C4+Eb4+F4/2 G2/2 G3+D4/2 Bb3+D4+G4/2',
  'C2/2 G3+Eb4/2 C4+Eb4+G4/2 F2/2 F3+Eb4/2 C4+Eb4+F4/2 Bb3+D4/2 A3+Eb4/2 Ab3/2 G3/2 F3+C4+Eb4/2 Bb3+F4/2',
  'Eb2/2 G3+Eb4/2 Bb3+Eb4+G4/2 Eb3/2 Ab3+D4/2 Bb3+D4+Ab4/2 Eb3/2 G3+Eb4/2 Bb3+G4/2 D3/2 G3+Eb4/2 Bb3+Eb4+G4/2',
  'C3/2 G3+E4/2 Bb3+E4+G4/2 C3/2 G3+E4/2 C4+E4+Bb4/2 F2/2 F3+Db4/2 Bb3+Db4+E4/2 F2/2 F3+C4/2 Ab3+C4+F4/2',
  'Bb2/2 F3+D4/2 Bb3+D4+Ab4/2 B2/2 G3+F4/2 D4+F4+G4/2 C3/2 G3+Eb4/2 C4+Eb4+G4/2 A2/2 Gb3+Eb4/2 C4+Eb4+Gb4/2',
  'Bb2/2 F3+Eb4/2 Bb3+Eb4+Ab4/2 Bb1/2 F3+D4/2 Bb3+D4+Ab4/2 Eb2/2 G3+Eb4/2 Bb3+G4/2 Eb3/2 G3+Eb4/2 Bb3+G4/2',
];
const PICK = 2, PASS = 16 * BAR, STEPS = PICK + 2 * PASS + 2 * BAR;
const tune = (at: number, last: string) => mel('Bb4/2 ' + TUNE.join(' ') + ' ' + last, at - PICK, 0.6);
const left = (at: number) => mel(LEFT.join(' '), at, 0.42);
const end = PICK + 2 * PASS;
const finalChord = (ms: string[], v: number): Ev[] => ms.map(m => ({ t: end, d: 2 * BAR - 4, m: midi(m), v }));
const PHRASE = 2 * BAR;
const played = (ev: Ev[], seed: number, time = 0.12) => rubato(feel(ev, { seed, time, vel: 0.1, arc: 0.2, phrase: PHRASE, lilt: 0.12 }), PHRASE, 0.06);
const lowOf = (ev: Ev[]) => ev.filter(e => e.m < 52 && e.d >= 2).map(e => ({ ...e, d: 6, v: 0.3 }));

export const NOCTURNE: StudioSong = {
  id: 'nocturne', name: 'Nocturne, Op. 9 No. 2 (Chopin)', style: 'Classical, real instruments', bpm: 66, steps: STEPS,
  reverb: { secs: 2.6, bright: 0.42 }, level: 0.57,
  tracks: [
    { name: 'crickets', inst: 'rec:crickets', vol: 0.36, pan: 0.3, att: 4, notes: [{ t: 0, d: STEPS - 1, m: 60, v: 0.5 }] },
    { name: 'piano', inst: 'rec:vpiano', vol: 0.9, rev: 0.3, notes: played([
      ...tune(PICK, 'Bb4/2'), ...left(PICK), ...left(PICK + PASS),
      ...finalChord(['Eb2', 'Bb2', 'G3', 'Eb4'], 0.4), ...finalChord(['G4', 'Bb4', 'Eb5'], 0.3)], 1) },
    { name: 'violin', inst: 'rec:vsolovln', vol: 0.8, pan: 0.1, rev: 0.4, att: 0.06, notes: played([...tune(PICK + PASS, 'Eb5/2'), ...finalChord(['Eb5'], 0.4)], 2, 0.08) },
    { name: 'cellos', inst: 'rec:vcellos', vol: 0.8, pan: -0.2, rev: 0.45, att: 0.3, notes: played(up(lowOf(left(PICK + PASS)), 12).filter(e => e.m >= 36), 3, 0.05) },
  ],
};
