/*
 * Satie, Gymnopédie No. 1 (1888, public domain), from the Mutopia Project's edition (public domain).
 * A new way of making a song for the game: a real composer's own notes and voicings, played on
 * recorded real instruments (VSCO-2 CE upright piano, harp, oboe, strings), with a player's timing and
 * breathing tempo, over a recording of birdsong. First time as written for piano; the second time
 * orchestrated in the spirit of Debussy's version: harp and soft strings under an oboe.
 */
import type { Ev, StudioSong } from '../engine';
import { feel, mel, midi, rubato } from '../compose';

const BAR = 12;                         // 3/4, in sixteenths
type Bar = [string, string[]];          // bass, the chord on beats 2 and 3
const G: Bar = ['G2', ['B3', 'D4', 'F#4']], D: Bar = ['D2', ['A3', 'C#4', 'F#4']];
const BODY: Bar[] = [
  G, D, G, D, G, D, G, D, G, D, G, D, G, D, G, D,
  ['F#2', ['A3', 'C#4', 'F#4']], ['B1', ['B3', 'D4', 'F#4']], ['E2', ['G3', 'B3']], ['E2', ['B3', 'D4', 'G4']], ['D2', ['F3', 'A3', 'D4']],
  ['A1', ['A3', 'C4', 'E4']], ['D2', ['G3', 'B3', 'E4']], ['D2', ['D3', 'G3', 'B3', 'E4']], ['D2', ['C3', 'E3', 'A3', 'D4']], ['D2', ['C3', 'F#3', 'A3', 'D4']],
  ['D2', ['A3', 'C4', 'F4']], ['D2', ['A3', 'C4', 'E4']], ['D2', ['D3', 'G3', 'B3', 'E4']], ['D2', ['C3', 'E3', 'A3', 'D4']], ['D2', ['C3', 'F#3', 'A3', 'D4']],
];
const END1: Bar[] = [['E2', ['B3', 'E4', 'G4']], ['F#2', ['A3', 'C#4', 'F#4']], ['B1', ['B3', 'D4', 'F#4']], ['E2', ['C#4', 'E4', 'A4']], ['E2', ['A3', 'C#4', 'F#4', 'A4']]];
const END2: Bar[] = [['E2', ['B3', 'E4', 'G4']], ['E2', ['A3', 'D4', 'F4', 'A4']], ['E2', ['A3', 'C4', 'F4']], ['E2', ['C4', 'E4', 'A4']], ['E2', ['A3', 'C4', 'F4', 'A4']]];
const TUNE = 'r/48 r/4 F#5/4 A5/4 G5/4 F#5/4 C#5/4 B4/4 C#5/4 D5/4 A4/12 F#4/48 '
  + 'r/4 F#5/4 A5/4 G5/4 F#5/4 C#5/4 B4/4 C#5/4 D5/4 A4/12 C#5/12 F#5/12 E4/36 '
  + 'A4/4 B4/4 C5/4 E5/4 D5/4 B4/4 D5/4 C5/4 B4/4 D5/20 D5/4 E5/4 F5/4 G5/4 A5/4 C5/4 D5/4 E5/4 D5/4 B4/4 D5/20 D5/4 ';
const TAIL1 = 'G5/12 F#5/12 B4/4 A4/4 B4/4 C#5/4 D5/4 E5/4 C#5/4 D5/4 E5/4 F#4/12';
const TAIL2 = 'G5/12 F5/12 B4/4 C5/4 F5/4 E5/4 D5/4 C5/4 E5/4 D5/4 C5/4 F4/12';
const PASS = 39 * BAR, STEPS = 2 * PASS;

/** The last three bars of each pass: beat-2 and beat-3 chords, then the two closing chords (with their bass). */
const close = (at: number, minor: boolean): { bass: Ev[]; chords: Ev[]; top: Ev[] } => {
  const b = at + 36 * BAR, n = (s: string[], t: number, d: number, v: number) => s.map(x => ({ t, d, m: midi(x), v }));
  return {
    bass: [...n(['E2'], b, 12, 0.5), ...n(['A2', 'G3'], b + 12, 12, 0.45), ...n(['D2', 'A2', 'D3'], b + 24, 24, 0.45)],
    chords: [...n(['A3', 'D4'], b + 4, 4, 0.35), ...n(['B3', 'D4', 'G4'], b + 8, 4, 0.35)],
    top: [...n(['C4', 'E4', 'A4', 'C5'], b + 12, 12, 0.4), ...n(minor ? ['D4', 'F4', 'A4', 'D5'] : ['D4', 'F#4', 'A4', 'D5'], b + 24, 24, 0.38)],
  };
};
const bars = (at: number, end: Bar[]) => [...BODY, ...end].map((x, i) => ({ t: at + i * BAR, bass: midi(x[0]), chord: x[1].map(midi) }));
const passes = [{ at: 0, end: END1, tail: TAIL1, minor: false }, { at: PASS, end: END2, tail: TAIL2, minor: true }];

/** Piano: bass held with the pedal through the bar, the chord on beat 2, the tune on top. */
function piano(at: number, end: Bar[], tail: string, minor: boolean, solo: boolean): Ev[] {
  const c = close(at, minor), out: Ev[] = [];
  for (const b of bars(at, end)) {
    out.push({ t: b.t, d: BAR, m: b.bass, v: solo ? 0.5 : 0.35 });
    for (const m of b.chord) out.push({ t: b.t + 4, d: 8, m, v: solo ? 0.32 : 0.22 });
  }
  if (solo) out.push(...mel(TUNE + tail, at, 0.5));
  return [...out, ...c.bass, ...c.chords, ...c.top];
}
/** Harp: the same bars, each chord rolled upward. */
function harp(at: number, end: Bar[]): Ev[] {
  return bars(at, end).flatMap(b => [{ t: b.t, d: BAR, m: b.bass + 12, v: 0.45 }, ...b.chord.map((m, k) => ({ t: b.t + 4 + k * 0.35, d: 8, m, v: 0.4 }))]);
}
/** Soft strings: the chord held across the bar, violas on top, cellos on the bass. */
const violas = (at: number, end: Bar[]): Ev[] => bars(at, end).flatMap(b => b.chord.filter(m => m >= 48).map(m => ({ t: b.t, d: BAR, m, v: 0.35 })));
const cellos = (at: number, end: Bar[]): Ev[] => bars(at, end).map(b => ({ t: b.t, d: BAR, m: Math.max(36, b.bass + 12), v: 0.35 }));

const PHRASE = 4 * BAR;
const played = (ev: Ev[], seed: number, time = 0.15) => rubato(feel(ev, { seed, time, vel: 0.1, arc: 0.2, phrase: PHRASE, lilt: 0.15 }), PHRASE, 0.07);
const p1 = passes[0], p2 = passes[1];

export const GYMNOPEDIE: StudioSong = {
  id: 'gymnopedie', name: 'Gymnopédie No. 1 (Satie)', style: 'Classical, real instruments', bpm: 72, steps: STEPS,
  reverb: { secs: 2.4, bright: 0.45 }, level: 0.994,
  tracks: [
    { name: 'birdsong', inst: 'rec:birds', vol: 0.3, pan: 0, att: 3, notes: [{ t: 0, d: STEPS - 1, m: 60, v: 0.6 }] },
    { name: 'piano', inst: 'rec:vpiano', vol: 0.9, rev: 0.3, notes: played([...piano(p1.at, p1.end, p1.tail, p1.minor, true), ...piano(p2.at, p2.end, p2.tail, p2.minor, false)], 1) },
    { name: 'harp', inst: 'rec:vharp', vol: 0.7, pan: -0.35, rev: 0.4, notes: played(harp(p2.at, p2.end), 2, 0.08) },
    { name: 'violas', inst: 'rec:vviolas', vol: 0.45, pan: 0.3, rev: 0.45, att: 0.5, notes: played(violas(p2.at, p2.end), 3, 0.05) },
    { name: 'cellos', inst: 'rec:vcellos', vol: 0.55, pan: 0.15, rev: 0.45, att: 0.5, notes: played(cellos(p2.at, p2.end), 4, 0.05) },
    { name: 'oboe', inst: 'rec:voboe', vol: 0.25, pan: 0.05, rev: 0.4, att: 0.08, notes: played(mel(TUNE + p2.tail, p2.at, 0.55), 5, 0.1) },
  ],
};
