/**
 * The game's music, written as note strings, the way the white-elephant game writes its songs
 * (a reimplementation, not shared code). Each part is a string of notes, "pitch/length", where
 * length counts sixteenth notes; "r" is a rest; "+" joins notes played together; an optional "@"
 * gives loudness 0..1. So "E4/4 G4+C5/8 r/4".
 *
 * Every tune here is original, written for this game. Each also states its key, its chords (in the
 * same "name/length" form, one or more per bar) and which notes outside the key it uses on purpose,
 * so test/music.test.ts can check it by rule: nobody can hear a tune before the owner does.
 *
 * Songs made from MIDI files (tools/midi2song.py) live in songs.imported.json, in the white-elephant
 * game's own form (instruments, drums, volume curves); see the end of this file.
 */

import IMPORTED_FILE from './songs.imported.json';

/** How a note is sounded (see `note` in audio.ts). */
export type Voice = 'pipe' | 'chord' | 'bass' | 'flute' | 'pad' | 'bell' | 'pluck' | 'tick';
/** The sensible range of each voice, as MIDI notes (60 is middle C). For the tick, the pitch picks how bright the click is. */
export const RANGES: Record<Voice, [number, number]> = {
  pipe: [60, 96], chord: [52, 84], bass: [28, 55], flute: [60, 86], pad: [45, 74], bell: [60, 96], pluck: [55, 91], tick: [72, 108],
};
/** What a part does in the tune. The tests check each role by its own rules; 'perc' parts are unpitched. */
export type Role = 'melody' | 'counter' | 'harmony' | 'bass' | 'perc';

export interface Part {
  voice: Voice; role: Role;
  /** Loudness of the part, 0..1, before the song's `level`. */
  vol: number;
  ev: string;
  /** Longest silence the part is meant to have, in bars (default 2). Set only where silence is by design. */
  quietBars?: number;
}

/**
 * The white-elephant game's instruments, for songs made from MIDI files (tools/midi2song.py). Their
 * sounds are ported from that game's player (see `instNote` in audio.ts), so a song sounds the same in both.
 */
export type Inst = 'sax' | 'bell' | 'ep' | 'organ' | 'harp' | 'marimba' | 'sq' | 'bass' | 'pad' | 'sitar';
export const INSTS: Inst[] = ['sax', 'bell', 'ep', 'organ', 'harp', 'marimba', 'sq', 'bass', 'pad', 'sitar'];
/** Where each instrument still sounds like itself, as MIDI notes. tools/midi2song.py folds notes outside it by octaves (keep the two in step). */
export const INST_RANGES: Record<Inst, [number, number]> = {
  sax: [36, 96], bell: [48, 108], ep: [28, 103], organ: [24, 103], harp: [28, 103], marimba: [36, 108], sq: [24, 103], bass: [21, 72], pad: [24, 96], sitar: [36, 96],
};
/** The drum kit: kick, snare, click, hi-hat, ride (a long hiss), and a pop. */
export type DrumSound = 'k' | 's' | 'c' | 'h' | 'r' | 'p';
export const DRUM_SOUNDS: DrumSound[] = ['k', 's', 'c', 'h', 'r', 'p'];

/** A part in the white-elephant form: an instrument, a loudness, an optional volume curve, and notes. */
export interface InstPart {
  inst: Inst;
  vol: number;
  ev: string;
  /** Volume over time: [[step, level], ...], steps in sixteenths (fractions allowed), level 0..1, held until the next point. */
  cc?: [number, number][];
}
/** Drum patterns, one character a sixteenth: "x" a full hit, "1".."9" a softer one (tenths), anything else a rest. Each row loops on its own length. */
export type Drums = Partial<Record<DrumSound, string>> & { vol: number };

export interface Song {
  id: string; name: string; bpm: number;
  /** Sixteenths in a bar: 16 for four beats, 12 for three. */
  meter: number;
  /** The key: its home note ("F", "Bb") and scale. Only hand-written tunes state it (and their chords); songs made from MIDI files do not. */
  key?: string; scale?: 'major' | 'minor';
  /** The chords, "name/length" in sixteenths, e.g. "F/16 Csus4/8 C/8". Names: C, Cm, C7, Cmaj7, Cm7, Csus4, Csus2, C6. */
  chords?: string;
  /** Notes outside the key the tune uses on purpose, as note names without octave ("F#", "Bb"). */
  chromatic?: string[];
  /** Overall loudness trim, set from offline measurement so all the ambient tunes sit at the same level. */
  level: number;
  parts: (Part | InstPart)[];
  /** White-elephant songs: the song's own loudness (applied before `level`), drums, swing (0..1, delays every other eighth) and a low-pass filter (Hz). */
  vol?: number; drums?: Drums; swing?: number; lp?: number;
}

/** A hand-written tune: states its key and chords, and uses this game's own voices, so the tests can check it by rule. */
export interface Composed extends Song { key: string; scale: 'major' | 'minor'; chords: string; parts: Part[] }
export const isComposed = (s: Song): s is Composed => s.key !== undefined && s.scale !== undefined && s.chords !== undefined && s.parts.every(p => 'voice' in p);
export const isInstPart = (p: Part | InstPart): p is InstPart => 'inst' in p;

/* ---------- Reading the note strings ---------- */

const SEMIS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "F#4" to a MIDI note number (middle C, C4, is 60). */
export function midiOf(name: string): number {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error('Bad note: ' + name);
  return 12 * (+m[3] + 1) + SEMIS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

/** "F#" or "Bb" (no octave) to a pitch class, 0..11. */
export function pitchClass(name: string): number {
  const m = /^([A-G])(#|b)?$/.exec(name);
  if (!m) throw new Error('Bad note name: ' + name);
  return (SEMIS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
}

export interface MidiNote { at: number; len: number; midis: number[]; vel: number }

/** A part's note string as MIDI notes with start times, counted in sixteenths. */
export function readMidi(ev: string): { notes: MidiNote[]; steps: number } {
  const notes: MidiNote[] = [];
  let at = 0;
  for (const word of ev.trim().split(/\s+/)) {
    const [what, rest = '4'] = word.split('/'), [len, vel = '1'] = rest.split('@');
    if (!(+len > 0)) throw new Error('Bad length: ' + word);
    if (what !== 'r') notes.push({ at, len: +len, midis: what.split('+').map(midiOf), vel: +vel });
    at += +len;
  }
  return { notes, steps: at };
}

export interface Note { at: number; len: number; freqs: number[]; vel: number }

/** Turns a part's note string into notes with start times (sixteenths) and frequencies (Hz). */
export function readPart(ev: string): { notes: Note[]; steps: number } {
  const { notes, steps } = readMidi(ev);
  return { steps, notes: notes.map(n => ({ at: n.at, len: n.len, freqs: n.midis.map(m => 440 * 2 ** ((m - 69) / 12)), vel: n.vel })) };
}

/* ---------- Keys and chords ---------- */

export const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };
const QUALITY: Record<string, number[]> = { '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], sus4: [0, 5, 7], sus2: [0, 2, 7], '6': [0, 4, 7, 9] };

export interface Chord { at: number; len: number; name: string; root: number; tones: number[]; quality: string }

/** A song's chord string, as chords with start times (sixteenths), root and tones as pitch classes. */
export function readChords(s: string): { chords: Chord[]; steps: number } {
  const chords: Chord[] = [];
  let at = 0;
  for (const word of s.trim().split(/\s+/)) {
    const [name, len = '16'] = word.split('/');
    const m = /^([A-G](?:#|b)?)(maj7|m7|m|7|sus4|sus2|6|)$/.exec(name);
    if (!m || !(+len > 0)) throw new Error('Bad chord: ' + word);
    const root = pitchClass(m[1]);
    chords.push({ at, len: +len, name, root, quality: m[2], tones: QUALITY[m[2]].map(i => (root + i) % 12) });
    at += +len;
  }
  return { chords, steps: at };
}

/** Seconds in one pass of a song at its own tempo. */
export const songSeconds = (s: Song) => (readMidi(s.parts[0].ev).steps * 60) / s.bpm / 4;

/* ---------- The tunes ---------- */

const bars = (...b: string[]) => b.join(' ');

/*
 * The Ferris wheel's tune: an original carousel waltz in C, three beats to the bar (twelve
 * sixteenths), twenty-four bars, written for this game. Oom in the bass, pah-pah in the chords.
 */
const oom = (...roots: string[]) => roots.map(r => `${r}/4 r/8`).join(' ');
const pah = (...chords: string[]) => chords.map(c => `r/4 ${c}/3 r/1 ${c}/3 r/1`).join(' ');
const wC = 'E4+G4', wG7 = 'D4+F4', wF = 'F4+A4', wD7 = 'F#4+A4', wG = 'D4+G4';
export const WALTZ: Composed = {
  id: 'waltz', name: 'Carousel waltz', bpm: 168, meter: 12, key: 'C', scale: 'major', chromatic: ['F#'], level: 1,
  chords: ['C', 'C', 'G7', 'G7', 'G7', 'G7', 'C', 'C', 'F', 'F', 'C', 'C', 'D7', 'D7', 'G', 'G7', 'C', 'C', 'F', 'F', 'C', 'G7', 'C', 'C'].map(c => c + '/12').join(' '),
  parts: [
    { voice: 'pipe', role: 'melody', vol: 0.5, ev: bars(
      'E5/4 G5/4 C6/4', 'C6/2 B5/2 A5/2 G5/2 E5/4', 'D5/4 F5/4 B5/4', 'B5/2 A5/2 G5/2 F5/2 D5/4',
      'F5/4 A5/4 G5/4', 'F5/2 E5/2 D5/2 B4/2 D5/4', 'E5/8 G5/4', 'C6/8 r/4',
      'A5/4 C6/4 F6/4', 'F6/2 E6/2 D6/2 C6/2 A5/4', 'G5/4 C6/4 E6/4', 'E6/2 D6/2 C6/2 G5/2 E5/4',
      'F#5/4 A5/4 D6/4', 'D6/2 C6/2 A5/2 F#5/2 A5/4', 'G5/8 B5/4', 'D6/4 B5/4 G5/4',
      'E5/4 G5/4 C6/4', 'C6/2 B5/2 A5/2 G5/2 E5/4', 'F5/4 A5/4 C6/4', 'D6/2 C6/2 A5/2 F5/2 A5/4',
      'G5/4 E6/4 C6/4', 'B5/2 D6/2 F6/2 D6/2 B5/4', 'C6/4 G5/4 E5/4', 'C6/8 r/4') },
    { voice: 'chord', role: 'harmony', vol: 0.22, ev: pah(wC, wC, wG7, wG7, wG7, wG7, wC, wC, wF, wF, wC, wC, wD7, wD7, wG, wG7, wC, wC, wF, wF, wC, wG7, wC, wC) },
    { voice: 'bass', role: 'bass', vol: 0.5, ev: oom('C3', 'G2', 'G2', 'D3', 'G2', 'D3', 'C3', 'G2', 'F2', 'C3', 'C3', 'G2', 'D3', 'A2', 'G2', 'D3', 'C3', 'G2', 'F2', 'C3', 'C3', 'G2', 'C3', 'C3') },
  ],
};

/*
 * "Meadow": calm and warm. F major, 76 beats a minute, sixteen bars of four (about 50 s).
 * A flute sings two eight-bar halves (the first ends open on C, the second climbs higher and
 * settles back on C to lead round again); a soft pad holds the chords, the bass walks in halves,
 * and a bell answers at the end of each four-bar phrase.
 */
export const MEADOW: Composed = {
  id: 'meadow', name: 'Meadow', bpm: 76, meter: 16, key: 'F', scale: 'major', level: 0.33,
  chords: 'F C Dm Bb F Bb Gm7 C Bb F Dm Am Bb F Gm7 Csus4/8 C/8',
  parts: [
    { voice: 'flute', role: 'melody', vol: 0.34, ev: bars(
      'A4/8 C5/4 A4/4', 'G4/6 F4/2 E4/4 G4/4', 'F4/8 A4/4 D5/4', 'D5/8 C5/4 Bb4/4',
      'A4/4 C5/4 F5/6 E5/2', 'D5/8 F5/4 D5/4', 'Bb4/6 A4/2 G4/4 Bb4/4', 'C5/12 r/4',
      'F5/8 D5/4 Bb4/4', 'C5/6 A4/2 F4/8', 'A4/4 D5/4 F5/4 E5/4', 'E5/8 C5/4 A4/4',
      'D5/4 F5/4 G5/6 F5/2', 'A5/8 F5/4 C5/4', 'D5/6 Bb4/2 G4/4 A4/4', 'G4/12 r/4') },
    { voice: 'pad', role: 'harmony', vol: 0.12, ev: bars(
      'F3+A3+C4/16', 'E3+G3+C4/16', 'F3+A3+D4/16', 'F3+Bb3+D4/16',
      'F3+A3+C4/16', 'F3+Bb3+D4/16', 'F3+Bb3+D4/16', 'E3+G3+C4/16',
      'F3+Bb3+D4/16', 'F3+A3+C4/16', 'F3+A3+D4/16', 'E3+A3+C4/16',
      'F3+Bb3+D4/16', 'F3+A3+C4/16', 'G3+Bb3+D4/16', 'F3+G3+C4/8 E3+G3+C4/8') },
    { voice: 'bass', role: 'bass', vol: 0.3, ev: bars(
      'F2/8 C3/8', 'C3/8 G2/8', 'D2/8 A2/8', 'Bb1/8 F2/8',
      'F2/8 A2/8', 'Bb1/8 D2/8', 'G2/8 F2/8', 'C2/8 C3/8',
      'Bb1/8 F2/8', 'A2/8 F2/8', 'D2/8 F2/8', 'A1/8 E2/8',
      'Bb1/8 D2/8', 'F2/8 C2/8', 'G2/8 Bb2/8', 'C2/8 G2/8') },
    { voice: 'bell', role: 'counter', vol: 0.14, quietBars: 4, ev: bars(
      'r/16', 'r/16', 'r/16', 'r/8 F5/4 D5/4',
      'r/16', 'r/16', 'r/16', 'r/8 E5/4 G5/4',
      'r/16', 'r/16', 'r/16', 'r/8 A5/4 E5/4',
      'r/16', 'r/16', 'r/16', 'r/8 C6/4 G5/4') },
  ],
};

/*
 * "Bounce": cheerful and bouncy. G major, 112 beats a minute, sixteen bars of four (about 34 s).
 * A plucked tune hops in short notes over chords on the off-beats, a bass that jumps between root
 * and fifth, and a light tick. The second half stretches the tune into longer notes before it
 * hops again; the eighth and last bars have a little drum fill.
 */
const offbeat = (c: string) => `r/2 ${c}/2 r/2 ${c}/2 r/2 ${c}/2 r/2 ${c}/2`;
const offbeat2 = (a: string, b: string) => `r/2 ${a}/2 r/2 ${a}/2 r/2 ${b}/2 r/2 ${b}/2`;
const hop = (root: string, fifth: string) => `${root}/3 r/1 ${fifth}/2 r/2 ${root}/3 r/1 ${fifth}/2 r/2`;
const TICK = 'C5/1@0.6 r/3 C7/1 r/3 C5/1@0.6 r/1 C5/1@0.4 r/1 C7/1 r/3';
const FILL = 'C7/1 r/1 C7/1@0.7 r/1 C7/1 r/1 C7/1@0.7 r/1 C6/1 r/1 C6/1 r/1 C5/2 C5/2';
const bG = 'G3+B3+D4', bEm = 'G3+B3+E4', bC = 'G3+C4+E4', bD = 'F#3+A3+D4', bAm = 'A3+C4+E4', bD7 = 'F#3+A3+C4';
export const BOUNCE: Composed = {
  id: 'bounce', name: 'Bounce', bpm: 112, meter: 16, key: 'G', scale: 'major', level: 0.8,
  chords: 'G Em C D G Em Am D7 C G Am Em C D C/8 Am/8 D',
  parts: [
    { voice: 'pluck', role: 'melody', vol: 0.6, ev: bars(
      'G4/2 B4/2 D5/3 r/1 B4/2 D5/2 G5/4', 'E5/2 r/2 D5/2 B4/2 G4/4 r/4', 'C5/2 E5/2 G5/3 r/1 E5/2 C5/2 E5/4', 'F#5/2 r/2 E5/2 D5/2 A4/4 r/4',
      'B4/2 D5/2 G5/3 r/1 A5/2 G5/2 D5/4', 'E5/2 G5/2 B5/3 r/1 G5/2 E5/2 B4/4', 'C5/2 r/2 E5/2 A5/2 G5/2 E5/2 C5/4', 'D5/4 F#4/2 A4/2 D5/4 r/4',
      'E5/6 G5/2 E5/4 C5/4', 'D5/6 B4/2 G4/4 r/4', 'A4/2 C5/2 E5/2 A5/2 G5/4 E5/4', 'G5/6 F#5/2 E5/4 B4/4',
      'C5/2 r/2 C5/2 E5/2 G5/4 A5/4', 'A5/2 r/2 F#5/2 D5/2 A4/4 r/4', 'G5/3 r/1 E5/2 C5/2 A4/2 C5/2 E5/4', 'F#5/2 E5/2 D5/2 C5/2 A4/4 r/4') },
    { voice: 'chord', role: 'harmony', vol: 0.16, ev: bars(
      offbeat(bG), offbeat(bEm), offbeat(bC), offbeat(bD), offbeat(bG), offbeat(bEm), offbeat(bAm), offbeat(bD7),
      offbeat(bC), offbeat(bG), offbeat(bAm), offbeat(bEm), offbeat(bC), offbeat(bD), offbeat2(bC, bAm), offbeat(bD)) },
    { voice: 'bass', role: 'bass', vol: 0.26, ev: bars(
      hop('G2', 'D3'), hop('E2', 'B2'), hop('C3', 'G2'), hop('D3', 'A2'), hop('G2', 'D3'), hop('E2', 'B2'), hop('A2', 'E3'), hop('D3', 'A2'),
      hop('C3', 'G2'), hop('G2', 'D3'), hop('A2', 'E3'), hop('E2', 'B2'), hop('C3', 'G2'), hop('D3', 'A2'),
      'C3/3 r/1 G2/2 r/2 A2/3 r/1 E3/2 r/2', hop('D3', 'A2')) },
    { voice: 'tick', role: 'perc', vol: 0.24, ev: bars(TICK, TICK, TICK, TICK, TICK, TICK, TICK, FILL, TICK, TICK, TICK, TICK, TICK, TICK, TICK, FILL) },
  ],
};

/*
 * "Starlight": spacey and floating. D major, 72 beats a minute, sixteen bars of four (about 53 s).
 * A bell rises and falls through each chord, with a gap in every bar; a pad hangs underneath and
 * the bass changes once a bar. The flute sings a few long notes. Near the end one borrowed chord
 * (G minor, with its B flat) darkens the sky for a bar before the turn home.
 */
const rise = ([a, b, c, d]: string[]) => `${a}/2 ${b}/2 ${c}/2 ${d}/4 r/2 ${c}/2 ${b}/2`;
const fall = ([a, b, c, d]: string[]) => `${d}/2 ${c}/2 ${b}/2 ${a}/4 r/2 ${b}/2 ${c}/2`;
const sD = ['D4', 'F#4', 'A4', 'C#5'], sG = ['D4', 'F#4', 'G4', 'B4'], sBm7 = ['D4', 'F#4', 'A4', 'B4'], sA = ['E4', 'A4', 'C#5', 'E5'];
const sEm7 = ['D4', 'E4', 'G4', 'B4'], sBm = ['D4', 'F#4', 'B4', 'D5'], sGm = ['D4', 'G4', 'Bb4', 'D5'], sD2 = ['F#4', 'A4', 'D5', 'F#5'];
export const STARLIGHT: Composed = {
  id: 'starlight', name: 'Starlight', bpm: 72, meter: 16, key: 'D', scale: 'major', chromatic: ['Bb'], level: 0.34,
  chords: 'Dmaj7 Gmaj7 Bm7 A Dmaj7 Gmaj7 Em7 A Bm Gmaj7 D A Em7 Gmaj7 Gm A',
  parts: [
    { voice: 'flute', role: 'melody', vol: 0.3, ev: bars(
      'F#5/12 E5/4', 'D5/12 r/4', 'B4/4 D5/4 F#5/8', 'E5/12 r/4',
      'A5/8 F#5/4 E5/4', 'D5/8 B4/4 D5/4', 'E5/8 D5/4 B4/4', 'C#5/12 r/4',
      'D5/4 F#5/4 B5/8', 'A5/6 G5/2 F#5/8', 'F#5/4 E5/4 D5/8', 'E5/16',
      'G5/8 E5/4 D5/4', 'B4/8 D5/4 F#5/4', 'Bb4/8 D5/8', 'C#5/8 r/8') },
    { voice: 'bell', role: 'harmony', vol: 0.12, ev: bars(
      rise(sD), rise(sG), rise(sBm7), rise(sA), rise(sD), rise(sG), rise(sEm7), rise(sA),
      fall(sBm), fall(sG), fall(sD2), fall(sA), fall(sEm7), fall(sG), fall(sGm), rise(sA)) },
    { voice: 'pad', role: 'harmony', vol: 0.1, ev: bars(
      'F#3+A3+D4/16', 'G3+B3+F#4/16', 'F#3+A3+D4/16', 'E3+A3+C#4/16', 'F#3+A3+D4/16', 'G3+B3+F#4/16', 'E3+G3+D4/16', 'E3+A3+C#4/16',
      'F#3+B3+D4/16', 'G3+B3+F#4/16', 'F#3+A3+D4/16', 'E3+A3+C#4/16', 'E3+G3+D4/16', 'G3+B3+F#4/16', 'G3+Bb3+D4/16', 'E3+A3+C#4/16') },
    { voice: 'bass', role: 'bass', vol: 0.26, ev: bars(
      'D2/16', 'G2/16', 'B1/16', 'A1/16', 'D2/16', 'G2/16', 'E2/16', 'A1/16',
      'B1/16', 'G2/16', 'F#2/16', 'A1/16', 'E2/16', 'G2/16', 'G2/16', 'A1/16') },
  ],
};

/*
 * "Parade": a toy march. C major, 104 beats a minute, sixteen bars of four (about 37 s).
 * A bright pipe plays a dotted march tune; oom on beats one and three, pah on two and four; a
 * snare-like tick with a roll at the end of each half. A glockenspiel answers the ends of
 * phrases, then doubles the tune an octave up in the middle section for a change of color.
 */
const march = (a: string, b: string) => `${a}/3 r/5 ${b}/3 r/5`;
const pahs = (c: string, d = c) => `r/4 ${c}/3 r/1 r/4 ${d}/3 r/1`;
const SNARE = 'C7/1 r/3 C6/1@0.6 r/1 C6/1@0.6 r/1 C7/1 r/3 C6/1@0.6 r/1 C6/1@0.5 r/1';
const ROLL = 'C6/1@0.5 r/1 C6/1@0.6 r/1 C6/1@0.7 r/1 C6/1@0.8 r/1 C6/1@0.9 r/1 C6/1 r/1 C7/1 r/1 C7/1 r/1';
const pC = 'E3+G3+C4', pF = 'F3+A3+C4', pG = 'G3+B3+D4', pD7 = 'F#3+A3+C4', pAm = 'E3+A3+C4', pEm = 'E3+G3+B3', pG7 = 'F3+G3+B3';
export const PARADE: Composed = {
  id: 'parade', name: 'Parade', bpm: 104, meter: 16, key: 'C', scale: 'major', chromatic: ['F#'], level: 0.66,
  chords: 'C F G C C F D7 G Am Em F C F G C/8 Am/8 D7/8 G7/8',
  parts: [
    { voice: 'pipe', role: 'melody', vol: 0.22, ev: bars(
      'G4/3 C5/1 C5/4 E5/4 G5/4', 'A5/6 G5/2 F5/4 C5/4', 'D5/3 E5/1 F5/4 G5/4 B4/4', 'C5/4 E5/4 C5/4 r/4',
      'G4/3 C5/1 E5/3 G5/1 C6/4 G5/4', 'A5/3 G5/1 F5/4 A5/4 C6/4', 'F#5/3 E5/1 D5/4 C5/4 A4/4', 'B4/4 D5/4 G5/4 r/4',
      'E5/4 E5/3 D5/1 C5/4 A4/4', 'B4/4 B4/3 C5/1 D5/4 E5/4', 'F5/4 A5/4 G5/3 F5/1 E5/4', 'E5/6 D5/2 C5/4 r/4',
      'C5/3 F5/1 F5/4 A5/4 C6/4', 'B5/3 A5/1 G5/4 D5/4 B4/4', 'C5/4 E5/4 A5/4 E5/4', 'D5/3 F#5/1 A5/4 G5/4 F5/2 D5/2') },
    { voice: 'bell', role: 'counter', vol: 0.1, quietBars: 4, ev: bars(
      'r/16', 'r/16', 'r/16', 'r/12 G5/2 E5/2',
      'r/16', 'r/16', 'r/16', 'r/12 D6/2 B5/2',
      'E6/4 E6/3 D6/1 C6/4 A5/4', 'B5/4 B5/3 C6/1 D6/4 E6/4', 'F6/4 A6/4 G6/3 F6/1 E6/4', 'E6/6 D6/2 C6/4 r/4',
      'r/16', 'r/12 D6/2 B5/2', 'r/16', 'r/12 B5/2 D6/2') },
    { voice: 'chord', role: 'harmony', vol: 0.13, ev: bars(
      pahs(pC), pahs(pF), pahs(pG), pahs(pC), pahs(pC), pahs(pF), pahs(pD7), pahs(pG),
      pahs(pAm), pahs(pEm), pahs(pF), pahs(pC), pahs(pF), pahs(pG), pahs(pC, pAm), pahs(pD7, pG7)) },
    { voice: 'bass', role: 'bass', vol: 0.3, ev: bars(
      march('C3', 'G2'), march('F2', 'C3'), march('G2', 'D3'), march('C3', 'G2'), march('C3', 'G2'), march('F2', 'C3'), march('D3', 'A2'), march('G2', 'D3'),
      march('A2', 'E2'), march('E2', 'B2'), march('F2', 'C3'), march('C3', 'G2'), march('F2', 'C3'), march('G2', 'D3'), march('C3', 'A2'), march('D3', 'G2')) },
    { voice: 'tick', role: 'perc', vol: 0.2, ev: bars(SNARE, SNARE, SNARE, SNARE, SNARE, SNARE, SNARE, ROLL, SNARE, SNARE, SNARE, SNARE, SNARE, SNARE, SNARE, ROLL) },
  ],
};

/* ---------- Songs made from MIDI files ---------- */

/**
 * The file tools/midi2song.py writes: songs by name, in the white-elephant form, each with the
 * loudness trim (`level`) and the measurements `npm run levels` adds. The game's own tunes stay in
 * this file; nothing here is written by hand.
 */
/** What `npm run levels` measured: the render's peak and A-weighted loudness (dB, at the default music volume), the most oscillators at once, notes dropped by the cap, and a hash of the song it measured. */
export interface Measured { hash: string; peakDb: number; rmsADb: number; mostOsc: number; dropped: number }
export interface ImportedEntry { bpm: number; vol?: number; parts: InstPart[]; drums?: Drums; swing?: number; lp?: number; level?: number; measured?: Measured }
/** Used until `npm run levels` has measured a song: quiet, so a fresh import cannot blast. */
export const UNMEASURED_LEVEL = 0.3;

/** The song as `npm run levels` measured it: everything that changes its sound, keys sorted, so the hash says whether a measurement is stale. */
export function songHash(e: ImportedEntry): string {
  const canon = (x: unknown): string => Array.isArray(x) ? '[' + x.map(canon).join(',') + ']'
    : x && typeof x === 'object' ? '{' + Object.keys(x).sort().map(k => JSON.stringify(k) + ':' + canon((x as Record<string, unknown>)[k])).join(',') + '}' : JSON.stringify(x);
  const text = canon({ bpm: e.bpm, vol: e.vol, parts: e.parts, drums: e.drums, swing: e.swing, lp: e.lp });
  let h = 0x811c9dc5;                                  // FNV-1a, 32 bits
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

export const IMPORTED_ENTRIES = IMPORTED_FILE as unknown as Record<string, ImportedEntry>;
/** Songs made from MIDI files, in the order the file lists them. Ids are 'midi:' and the name. */
export const IMPORTED: Song[] = Object.entries(IMPORTED_ENTRIES).map(([name, e]) => ({
  id: 'midi:' + name, name, bpm: e.bpm, meter: 16, level: e.level ?? UNMEASURED_LEVEL, vol: e.vol ?? 1,
  parts: e.parts, drums: e.drums, swing: e.swing, lp: e.lp,
}));

/** The ambient tunes, in the order the settings list them: the game's own, then the ones made from MIDI files. */
/*
 * The jack-in-the-box's tune, played once on a music box while the crank turns: the traditional "Pop Goes the Weasel"
 * (public domain), in C, six-eight time (twelve sixteenths a bar). The lid flies open on "Pop!" (`pop`, in sixteenths
 * from the start); the rest plays while the clown bobs. `bpm` is quarter notes a minute on Earth: Jack.TUNE seconds to "Pop!".
 */
export const WEASEL = {
  bpm: 200, meter: 12, key: 'C', pop: 72,
  ev: bars(
    'C5/4 C5/2 D5/4 D5/2', 'E5/2 G5/2 E5/2 C5/6', 'C5/4 C5/2 D5/4 D5/2', 'E5/6 C5/6',
    'C5/4 C5/2 D5/4 D5/2', 'E5/2 G5/2 E5/2 C5/6', 'A5/6 D5/4 F5/2', 'E5/6 C5/6'),
  // A low note on each beat, as a music box's comb plays them.
  low: bars('C4/6 G4/6', 'C4/6 G4/6', 'C4/6 G4/6', 'G4/6 C4/6', 'C4/6 G4/6', 'C4/6 G4/6', 'F4/6 D4/6', 'G4/6 C4/6'),
};

export const TUNES: Composed[] = [MEADOW, BOUNCE, STARLIGHT, PARADE];
export const SONGS: Song[] = [...TUNES, ...IMPORTED];
export const DEFAULT_SONG = 'meadow';
