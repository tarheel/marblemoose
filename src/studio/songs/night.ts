/*
 * Night songs: originals for each scenery after dark, made like the second batch (recorded real players from
 * VSCO-2 CE and the soundfont, a player's timing and breathing tempo, a recording of the night underneath).
 * Slow, quiet and spacious; the tune comes and goes so the ambience carries the rest.
 */
import type { Ev, StudioSong, Track } from '../engine';
import { arp, bassNote, comp, feel, form, mel, prog, rubato, up, voicing, type Span } from '../compose';

type F = (p: Span[]) => Ev[];
const human = (ev: Ev[], seed: number, time = 0.1, phrase = 64) => rubato(feel(ev, { seed, time, vel: 0.08, arc: 0.2, phrase, lilt: 0.1 }), phrase, 0.05);
const hold = (center: number, n = 4, v = 0.35): F => p => p.flatMap(s => voicing(s.name, center, n).map(m => ({ t: s.t, d: s.d, m, v })));
const roots = (lo: number, v = 0.5, len?: number): F => p => p.map(s => ({ t: s.t, d: len ?? s.d, m: bassNote(s.name, lo), v }));
const picks = (center: number, order: number[], step: number, v = 0.45): F => p => arp(p, order, step, n => voicing(n, center, 4, true), v, step * 2);
const tune = (s: string, v = 0.6, shift = 0): F => () => up(mel(s, 0, v), shift);
const bed = (inst: Track['inst'], vol: number, steps: number): Track => ({ name: 'night', inst, vol, att: 4, notes: [{ t: 0, d: steps - 1, m: 60, v: 0.5 }] });
type Sec = [string, Span[]];

/* ---------- Meadow: "Porch Light", fingerpicked guitar, a flute, later a clarinet and soft violins ---------- */
const PL_A = prog('G:16 Cmaj7:16 Em7:16 D:16');
const PL_B = prog('Am7:16 D7:16 Gmaj7:16 Cmaj7:16 Am7:16 Bm7:16 Cmaj7:16 D9sus4:16');
const PL_TA = 'B4/6 A4/2 G4/8 E5/6 D5/2 B4/8 G4/6 A4/2 B4/4 D5/4 A4/12 r/4';
const PL_TA2 = 'B4/6 A4/2 G4/8 E5/6 G5/2 E5/8 D5/6 B4/2 G4/4 E4/4 F#4/4 G4/4 A4/8';
const PL_TB = 'C5/6 B4/2 A4/8 C5/4 D5/4 F#5/8 G5/6 F#5/2 D5/8 E5/12 r/4 C5/6 B4/2 A4/8 D5/6 B4/2 F#4/8 G4/8 E4/8 D4/16';
const pl = form<string>([['in', PL_A], ['a1', PL_A], ['a2', PL_A], ['b1', PL_B], ['a3', PL_A], ['a4', PL_A], ['b2', PL_B], ['a5', PL_A], ['end', prog('G:32')]] as Sec[]);
const plAll = (f: F) => pl.part(Object.fromEntries(['in', 'a1', 'a2', 'b1', 'a3', 'a4', 'b2', 'a5', 'end'].map(k => [k, f])));
export const PORCH_LIGHT: StudioSong = {
  id: 'porchlight', name: 'Porch Light', style: 'Night: fingerpicked guitar', bpm: 68, steps: pl.total,
  reverb: { secs: 2.2, bright: 0.45 }, level: 0.917,
  tracks: [
    bed('rec:crickets', 0.28, pl.total),
    { name: 'guitar', inst: 'rec:steelgtr', vol: 0.9, pan: -0.2, rev: 0.3, notes: human(plAll(picks(55, [0, 2, 1, 3, 2, 1, 3, 2], 2, 0.42)), 1, 0.08) },
    { name: 'bass', inst: 'rec:upright', vol: 1.1, rev: 0.15, notes: human(pl.part({ a1: roots(36, 0.5, 8), a2: roots(36, 0.5, 8), b1: roots(36, 0.5, 8), a3: roots(36, 0.5, 8), a4: roots(36, 0.5, 8), b2: roots(36, 0.5, 8), a5: roots(36, 0.5, 8), end: roots(36, 0.45) }), 2, 0.05) },
    { name: 'flute', inst: 'rec:vflute', vol: 0.24, pan: 0.15, rev: 0.4, att: 0.05, notes: human(pl.part({ a1: tune(PL_TA), a2: tune(PL_TA2), b1: tune(PL_TB), a5: tune(PL_TA, 0.5) }), 3) },
    { name: 'clarinet', inst: 'rec:vclarinet', vol: 0.24, pan: 0.1, rev: 0.4, att: 0.05, notes: human(pl.part({ a3: tune(PL_TA, 0.55), a4: tune(PL_TA2, 0.55), b2: tune(PL_TB, 0.55) }), 4) },
    { name: 'violins', inst: 'rec:vviolins', vol: 0.5, pan: 0.3, rev: 0.5, att: 0.8, notes: human(pl.part({ a4: hold(67, 3, 0.3), b2: hold(67, 3, 0.32), end: hold(67, 3, 0.28) }), 5, 0.04) },
  ],
};

/* ---------- Desert: "Coyote Moon", nylon guitar, a twangy guitar, then a harmonica ---------- */
const CM_A = prog('Am:16 G:16 F:16 E7:16'), CM_B = prog('Dm:16 Am:16 Dm:16 E7:16 F:16 C:16 Dm:16 E7:16');
const CM_TA = 'E5/8 C5/4 B4/4 D5/8 B4/4 G4/4 A4/8 C5/4 F5/4 E5/12 G#4/4';
const CM_TA2 = 'A4/4 C5/4 E5/8 D5/4 B4/4 G4/8 F4/4 A4/4 C5/8 B4/8 E4/8';
const CM_TB = 'F4/4 A4/4 D5/8 C5/4 A4/4 E4/8 F4/4 A4/4 D5/4 F5/4 E5/16 C5/4 A4/4 F4/8 E4/4 G4/4 C5/8 D5/4 F5/4 A4/8 G#4/16';
const cm = form<string>([['in', CM_A], ['a1', CM_A], ['a2', CM_A], ['b1', CM_B], ['a3', CM_A], ['a4', CM_A], ['b2', CM_B], ['a5', CM_A], ['end', prog('Am:32')]] as Sec[]);
const cmAll = (f: F) => cm.part(Object.fromEntries(['in', 'a1', 'a2', 'b1', 'a3', 'a4', 'b2', 'a5', 'end'].map(k => [k, f])));
export const COYOTE_MOON: StudioSong = {
  id: 'coyotemoon', name: 'Coyote Moon', style: 'Night: nylon guitar and harmonica', bpm: 64, steps: cm.total,
  reverb: { secs: 2.8, bright: 0.45 }, delay: { steps: 6, fb: 0.3 }, level: 1.824,
  tracks: [
    bed('rec:desertwind', 0.25, cm.total),
    { name: 'guitar', inst: 'rec:nylon', vol: 0.5, pan: -0.2, rev: 0.3, notes: human(cmAll(picks(55, [0, 1, 2, 3, 2, 1, 2, 1], 2, 0.42)), 1, 0.08) },
    { name: 'bass', inst: 'rec:upright', vol: 0.9, rev: 0.15, notes: human(cm.part({ a1: roots(33, 0.5, 8), a2: roots(33, 0.5, 8), b1: roots(33, 0.5, 8), a3: roots(33, 0.5, 8), a4: roots(33, 0.5, 8), b2: roots(33, 0.5, 8), a5: roots(33, 0.5, 8), end: roots(33, 0.45) }), 2, 0.05) },
    { name: 'twang', inst: 'rec:cleangtr', vol: 0.3, pan: 0.2, rev: 0.5, dly: 0.35, trem: 4, notes: human(cm.part({ a1: tune(CM_TA, 0.55, -12), a2: tune(CM_TA2, 0.55, -12), b1: tune(CM_TB, 0.55), a5: tune(CM_TA, 0.5, -12) }), 3) },
    { name: 'harmonica', inst: 'rec:harmonica', vol: 0.16, pan: 0.1, rev: 0.5, dly: 0.25, att: 0.06, notes: human(cm.part({ a3: tune(CM_TA, 0.5), a4: tune(CM_TA2, 0.5, 12), b2: tune(CM_TB, 0.5, 12) }).filter(e => e.m >= 60 && e.m <= 84), 4) },
  ],
};

/* ---------- Desert: "Starlit Mesa", a lonely trumpet over strummed nylon, harp and low strings ---------- */
const SM_A = prog('Dm7:32 Bbmaj7:32 Gm7:32 A7:32'), SM_B = prog('Fmaj7:32 C:32 Bbmaj7:32 A7sus4:16 A7:16');
const SM_TA = 'A4/8 D5/8 F5/12 E5/4 D5/16 r/16 G4/8 Bb4/8 D5/8 F5/8 A5/12 G5/4 E5/16';
const SM_TB = 'C5/8 E5/8 A5/16 G5/8 E5/8 C5/16 F5/8 D5/8 A4/16 D5/12 E5/4 C#5/16';
const sm = form<string>([['in', SM_A], ['a1', SM_A], ['b1', SM_B], ['a2', SM_A], ['b2', SM_B], ['a3', SM_A], ['end', prog('Dm9:32')]] as Sec[]);
const smAll = (f: F) => sm.part(Object.fromEntries(['in', 'a1', 'b1', 'a2', 'b2', 'a3', 'end'].map(k => [k, f])));
export const STARLIT_MESA: StudioSong = {
  id: 'starlitmesa', name: 'Starlit Mesa', style: 'Night: lonely trumpet', bpm: 60, steps: sm.total,
  reverb: { secs: 3.4, bright: 0.4 }, delay: { steps: 6, fb: 0.35 }, level: 1.691,
  tracks: [
    bed('rec:crickets', 0.2, sm.total),
    { name: 'guitar', inst: 'rec:nylon', vol: 0.4, pan: -0.25, rev: 0.35, notes: human(smAll(p => comp(p, 'x.......x.......x.......x.......', n => voicing(n, 57, 5, true), 0.4).map(e => ({ ...e, d: 8 })).map((e, i) => ({ ...e, t: e.t + (i % 5) * 0.12 }))), 1, 0.06) },
    { name: 'cellos', inst: 'rec:vcellos', vol: 0.6, pan: 0.1, rev: 0.45, att: 0.8, notes: human(smAll(roots(38, 0.35)), 2, 0.04) },
    { name: 'harp', inst: 'rec:vharp', vol: 0.45, pan: 0.3, rev: 0.45, notes: human(sm.part({ b1: picks(62, [0, 1, 2, 3, 2, 1], 2, 0.35), b2: picks(62, [0, 1, 2, 3, 2, 1], 2, 0.35), end: picks(62, [0, 1, 2, 3], 4, 0.3) }), 3, 0.06) },
    { name: 'trumpet', inst: 'rec:trumpet', vol: 0.16, pan: 0.05, rev: 0.55, dly: 0.3, vib: 10, att: 0.08, notes: human(sm.part({ a1: tune(SM_TA, 0.5), b1: tune(SM_TB, 0.5), a2: tune(SM_TA, 0.55), a3: tune(SM_TA, 0.45) }), 4) },
    { name: 'violas', inst: 'rec:vviolas', vol: 0.45, pan: -0.3, rev: 0.5, att: 1, notes: human(sm.part({ b2: tune(SM_TB, 0.45, -12), a3: hold(62, 3, 0.25) }).filter(e => e.m >= 48), 5, 0.04) },
  ],
};

/* ---------- Snow: "Northern Lights", twinkling celesta and harp, slow swells of strings, a soft flute ---------- */
const NL_A = prog('Cmaj7:32 D:32 Em7:32 Cmaj7:32'), NL_B = prog('Am7:32 Fmaj7:32 Cmaj7:32 G:32');
const NL_TA = 'E5/16 G5/8 B5/8 A5/16 F#5/8 D5/8 B4/16 D5/8 E5/8 G4/24 r/8';
const NL_TB = 'C5/16 E5/8 A5/8 A5/16 F5/8 C5/8 E5/16 G5/8 C6/8 B5/16 D5/16';
const nl = form<string>([['in', NL_A], ['a1', NL_A], ['b1', NL_B], ['a2', NL_A], ['b2', NL_B], ['a3', NL_A], ['end', prog('Cmaj7:32')]] as Sec[]);
const nlAll = (f: F) => nl.part(Object.fromEntries(['in', 'a1', 'b1', 'a2', 'b2', 'a3', 'end'].map(k => [k, f])));
export const NORTHERN_LIGHTS: StudioSong = {
  id: 'northernlights', name: 'Northern Lights', style: 'Night: celesta and strings', bpm: 56, steps: nl.total,
  reverb: { secs: 3.6, bright: 0.55 }, delay: { steps: 6, fb: 0.4 }, level: 1.113,
  tracks: [
    bed('rec:snowwind', 0.3, nl.total),
    { name: 'celesta', inst: 'rec:celesta', vol: 0.28, pan: 0.25, rev: 0.5, dly: 0.35, notes: human(nlAll(picks(76, [0, 2, 1, 3, 2, 3, 1, 2], 4, 0.4)), 1, 0.06) },
    { name: 'harp', inst: 'rec:vharp', vol: 0.8, pan: -0.3, rev: 0.45, notes: human(nlAll(picks(55, [0, 1, 2, 3], 8, 0.32)), 2, 0.06) },
    { name: 'violins', inst: 'rec:vviolins', vol: 0.55, pan: -0.15, rev: 0.55, att: 1.5, notes: human(nl.part({ a1: hold(67, 3, 0.28), b1: hold(67, 3, 0.3), a2: hold(67, 3, 0.3), b2: hold(67, 3, 0.32), a3: hold(67, 3, 0.28), end: hold(67, 3, 0.25) }), 3, 0.04) },
    { name: 'cellos', inst: 'rec:vcellos', vol: 0.7, pan: 0.15, rev: 0.5, att: 1.2, notes: human(nlAll(roots(36, 0.32)), 4, 0.04) },
    { name: 'flute', inst: 'rec:vflute', vol: 0.2, pan: 0.1, rev: 0.5, att: 0.1, notes: human(nl.part({ a1: tune(NL_TA, 0.5), b1: tune(NL_TB, 0.5), b2: tune(NL_TB, 0.5), a3: tune(NL_TA, 0.45) }), 5) },
  ],
};

/* ---------- Moon: "Earthrise", a slow piece for strings and harp under a faint shimmer ---------- */
const ER_A = prog('Dmaj7:32 Bm7:32 Gmaj7:32 A7sus4:32'), ER_B = prog('Em7:32 F#m7:32 Gmaj7:32 A7sus4:16 A:16');
const ER_TA = 'F#5/16 A5/8 E5/8 D5/16 F#5/8 B4/8 D5/16 G5/8 B5/8 A5/24 r/8';
const ER_TB = 'G5/16 E5/8 B4/8 C#5/16 E5/8 A5/8 B5/16 D6/8 F#5/8 E5/16 C#5/16';
const er = form<string>([['in', ER_A], ['a1', ER_A], ['b1', ER_B], ['a2', ER_A], ['b2', ER_B], ['a3', ER_A], ['end', prog('Dmaj9:32')]] as Sec[]);
const erAll = (f: F) => er.part(Object.fromEntries(['in', 'a1', 'b1', 'a2', 'b2', 'a3', 'end'].map(k => [k, f])));
export const EARTHRISE: StudioSong = {
  id: 'earthrise', name: 'Earthrise', style: 'Night: strings and harp', bpm: 52, steps: er.total,
  reverb: { secs: 4, bright: 0.45 }, delay: { steps: 8, fb: 0.35 }, level: 0.879,
  tracks: [
    { name: 'shimmer', inst: 'rec:halopad', vol: 0.25, pan: 0, rev: 0.6, att: 2, notes: human(erAll(hold(72, 3, 0.25)), 1, 0.03) },
    { name: 'violas', inst: 'rec:vviolas', vol: 0.8, pan: -0.25, rev: 0.55, att: 1.2, notes: human(erAll(hold(60, 3, 0.3)), 2, 0.04) },
    { name: 'cellos', inst: 'rec:vcellos', vol: 0.85, pan: 0.2, rev: 0.5, att: 1, notes: human(erAll(roots(38, 0.33)), 3, 0.04) },
    { name: 'harp', inst: 'rec:vharp', vol: 0.8, pan: 0.3, rev: 0.5, notes: human(er.part({ a1: picks(62, [0, 1, 2, 3], 4, 0.32), b1: picks(62, [0, 1, 2, 3], 4, 0.32), b2: picks(62, [0, 1, 2, 3], 4, 0.32), a3: picks(62, [0, 1, 2, 3], 4, 0.3), end: picks(62, [0, 1, 2, 3], 8, 0.28) }), 4, 0.06) },
    { name: 'violins', inst: 'rec:vviolins', vol: 0.5, pan: 0.05, rev: 0.55, att: 0.4, notes: human(er.part({ a1: tune(ER_TA, 0.5), b1: tune(ER_TB, 0.5), a2: tune(ER_TA, 0.55), b2: tune(ER_TB, 0.55), a3: tune(ER_TA, 0.45) }), 5, 0.06) },
  ],
};

/* ---------- Jupiter: "Great Red Night", far horns over a low string drone, harp, distant thunder ---------- */
const GR_A = prog('Fm:32 Dbmaj7:32 Bbm7:32 C7sus4:32'), GR_B = prog('Dbmaj7:32 Abmaj7:32 Bbm7:32 C7:32');
const GR_TA = 'C5/16 Ab4/8 F4/8 F4/16 Ab4/8 C5/8 Db5/16 F5/8 Bb4/8 C5/32';
const GR_TB = 'Ab4/16 F4/8 Db4/8 Eb4/16 G4/8 C5/8 Db5/16 Bb4/8 F4/8 E4/16 G4/16';
const gr = form<string>([['in', GR_A], ['a1', GR_A], ['b1', GR_B], ['a2', GR_A], ['b2', GR_B], ['a3', GR_A], ['end', prog('Fm:32')]] as Sec[]);
const grAll = (f: F) => gr.part(Object.fromEntries(['in', 'a1', 'b1', 'a2', 'b2', 'a3', 'end'].map(k => [k, f])));
export const GREAT_RED_NIGHT: StudioSong = {
  id: 'greatrednight', name: 'Great Red Night', style: 'Night: far horns and strings', bpm: 52, steps: gr.total,
  reverb: { secs: 4.2, bright: 0.4 }, level: 1.264,
  tracks: [
    bed('rec:storm', 0.4, gr.total),
    { name: 'basses', inst: 'rec:vcellos', vol: 0.7, rev: 0.45, att: 1.5, notes: human(grAll(roots(36, 0.35)), 1, 0.03) },
    { name: 'violas', inst: 'rec:vviolas', vol: 0.55, pan: -0.25, rev: 0.55, att: 1.5, notes: human(grAll(hold(58, 3, 0.28)), 2, 0.03) },
    { name: 'harp', inst: 'rec:vharp', vol: 0.8, pan: 0.3, rev: 0.5, notes: human(gr.part({ b1: picks(60, [0, 1, 2, 3], 4, 0.3), a2: picks(60, [0, 2, 1, 3], 4, 0.3), b2: picks(60, [0, 1, 2, 3], 4, 0.3) }), 3, 0.06) },
    { name: 'horns', inst: 'rec:vhorn', vol: 0.3, pan: 0.1, rev: 0.6, att: 0.15, notes: human(gr.part({ a1: tune(GR_TA, 0.45), b1: tune(GR_TB, 0.45), a2: tune(GR_TA, 0.5), a3: tune(GR_TA, 0.4) }), 4) },
    { name: 'violins', inst: 'rec:vviolins', vol: 0.5, pan: -0.1, rev: 0.6, att: 0.6, notes: human(gr.part({ b2: tune(GR_TB, 0.45, 12), end: hold(68, 3, 0.25) }), 5, 0.04) },
  ],
};

/* ---------- Jupiter: "Ganymede", a low clarinet, vibraphone echoes and a soft synth halo ---------- */
const GA_A = prog('Em7:32 Cmaj7:32 Am7:32 Bm7:32'), GA_B = prog('Cmaj7:32 D:32 Em7:32 Em7:32');
const GA_TA = 'B4/16 G4/8 E4/8 E4/16 G4/8 B4/8 C5/16 A4/8 E4/8 D4/16 F#4/16';
const GA_TB = 'E4/16 G4/8 B4/8 A4/16 F#4/8 D4/8 G4/16 B4/8 E5/8 D5/16 B4/16';
const ga = form<string>([['in', GA_A], ['a1', GA_A], ['b1', GA_B], ['a2', GA_A], ['b2', GA_B], ['a3', GA_A], ['end', prog('Em9:32')]] as Sec[]);
const gaAll = (f: F) => ga.part(Object.fromEntries(['in', 'a1', 'b1', 'a2', 'b2', 'a3', 'end'].map(k => [k, f])));
export const GANYMEDE: StudioSong = {
  id: 'ganymede', name: 'Ganymede', style: 'Night: clarinet and vibraphone', bpm: 56, steps: ga.total,
  reverb: { secs: 3.8, bright: 0.5 }, delay: { steps: 6, fb: 0.45 }, level: 1.38,
  tracks: [
    { name: 'halo', inst: 'rec:halopad', vol: 0.42, rev: 0.6, att: 2, notes: human(gaAll(hold(64, 4, 0.25)), 1, 0.03) },
    { name: 'vibes', inst: 'rec:vibes', vol: 0.7, pan: 0.3, rev: 0.5, dly: 0.4, notes: human(gaAll(picks(67, [0, 2, 1, 3], 8, 0.35)), 2, 0.06) },
    { name: 'bass', inst: 'rec:upright', vol: 1.6, rev: 0.2, notes: human(gaAll(roots(33, 0.4, 12)), 3, 0.04) },
    { name: 'clarinet', inst: 'rec:vclarinet', vol: 0.16, pan: -0.1, rev: 0.5, dly: 0.25, att: 0.08, notes: human(ga.part({ a1: tune(GA_TA, 0.5), b1: tune(GA_TB, 0.5), a2: tune(GA_TA, 0.55), b2: tune(GA_TB, 0.55), a3: tune(GA_TA, 0.45) }), 4) },
  ],
};

/* ---------- Candy: "Sugar Dreams", a music-box waltz lullaby with celesta and harp ---------- */
const SD_A = prog('F:12 Am:12 Bb:12 C7:12 F:12 Dm:12 Gm7:12 C7:12'), SD_B = prog('Bb:12 C:12 Am:12 Dm:12 Gm7:12 C7:12 F:24');
const SD_TA = 'A5/8 C6/4 E5/8 A5/4 D5/8 F5/4 G5/4 E5/4 C5/4 A5/8 C6/4 D6/8 A5/4 G5/4 Bb5/4 D5/4 C5/12';
const SD_TB = 'D5/8 F5/4 E5/8 G5/4 C5/8 E5/4 D5/8 F5/4 Bb4/4 D5/4 G5/4 E5/4 C5/4 Bb4/4 A4/24';
const sd = form<string>([['in', SD_A], ['a1', SD_A], ['b1', SD_B], ['a2', SD_A], ['b2', SD_B], ['a3', SD_A], ['b3', SD_B], ['a4', SD_A], ['end', prog('F:24')]] as Sec[]);
const sdAll = (f: F) => sd.part(Object.fromEntries(['in', 'a1', 'b1', 'a2', 'b2', 'a3', 'b3', 'a4', 'end'].map(k => [k, f])));
const waltz: F = p => p.flatMap(s => Array.from({ length: s.d / 12 }, (_, k) => [
  { t: s.t + 12 * k, d: 4, m: bassNote(s.name, 41), v: 0.4 },
  ...voicing(s.name, 62, 3).flatMap(m => [{ t: s.t + 12 * k + 4, d: 3, m, v: 0.26 }, { t: s.t + 12 * k + 8, d: 3, m, v: 0.24 }]),
]).flat());
export const SUGAR_DREAMS: StudioSong = {
  id: 'sugardreams', name: 'Sugar Dreams', style: 'Night: music-box waltz', bpm: 80, steps: sd.total,
  reverb: { secs: 2.6, bright: 0.55 }, level: 1.433,
  tracks: [
    { name: 'harp', inst: 'rec:vharp', vol: 0.7, pan: -0.2, rev: 0.35, notes: human(sdAll(waltz), 1, 0.06, 48) },
    { name: 'music box', inst: 'musicbox', vol: 0.27, rev: 0.3, notes: human(sd.part({ a1: tune(SD_TA, 0.6), b1: tune(SD_TB, 0.6), a4: tune(SD_TA, 0.55) }), 2, 0.05, 48) },
    { name: 'celesta', inst: 'rec:celesta', vol: 0.22, pan: 0.2, rev: 0.4, notes: human(sd.part({ a2: tune(SD_TA, 0.55), b2: tune(SD_TB, 0.55), a3: tune(SD_TA, 0.5, 12), b3: tune(SD_TB, 0.5) }), 3, 0.06, 48) },
    { name: 'strings', inst: 'rec:vviolas', vol: 0.65, pan: 0.25, rev: 0.5, att: 0.8, notes: human(sd.part({ b2: hold(60, 3, 0.25), a3: hold(60, 3, 0.25), b3: hold(60, 3, 0.25), end: hold(60, 3, 0.22) }), 4, 0.04, 48) },
  ],
};

/* ---------- Island: "Moon over the Reef", slow slack-key guitar, a soft flute, the waves ---------- */
const MR_A = prog('G:16 C:16 G:16 D7:16 G:16 C:16 D7:16 G:16'), MR_B = prog('C:16 G:16 Am7:16 D7:16 C:16 G:16 D7:16 G:16');
const MR_TA = 'D5/4 B4/4 G4/8 E5/4 C5/4 G4/8 B4/4 D5/4 G5/8 F#5/8 A5/4 C5/4 B4/12 D5/4 E5/4 G5/4 E5/8 D5/4 C5/4 A4/8 G4/16';
const MR_TB = 'E5/8 G5/8 D5/8 B4/8 C5/8 A4/8 F#4/8 A4/8 G4/4 C5/4 E5/8 D5/12 B4/4 A4/4 C5/4 F#5/8 G5/16';
const mr = form<string>([['in', MR_A], ['a1', MR_A], ['b1', MR_B], ['a2', MR_A], ['b2', MR_B], ['a3', MR_A], ['end', prog('G:32')]] as Sec[]);
const mrAll = (f: F) => mr.part(Object.fromEntries(['in', 'a1', 'b1', 'a2', 'b2', 'a3', 'end'].map(k => [k, f])));
/** Slack key: the thumb alternating root and fifth on the beats, fingers picking the chord's top in between. */
const slack: F = p => p.flatMap(s => Array.from({ length: s.d / 4 }, (_, k) => {
  const top = voicing(s.name, 64, 3, true), t = s.t + 4 * k;
  return [{ t, d: 4, m: bassNote(s.name, 40) + (k % 2 ? 7 : 0), v: 0.42 }, { t: t + 2, d: 2, m: top[(k + 1) % 3], v: 0.32 }, ...(k % 2 ? [{ t: t + 3, d: 1, m: top[(k + 2) % 3], v: 0.28 }] : [])];
}).flat());
export const MOON_REEF: StudioSong = {
  id: 'moonreef', name: 'Moon over the Reef', style: 'Night: slack-key guitar', bpm: 64, steps: mr.total,
  reverb: { secs: 2.4, bright: 0.5 }, level: 1.602,
  tracks: [
    bed('rec:waves', 0.3, mr.total),
    { name: 'slack key', inst: 'rec:steelgtr', vol: 0.7, pan: -0.15, rev: 0.3, notes: human(mrAll(slack), 1, 0.07) },
    { name: 'bass', inst: 'rec:upright', vol: 1.6, rev: 0.15, notes: human(mr.part({ b1: roots(31, 0.4, 8), a2: roots(31, 0.4, 8), b2: roots(31, 0.4, 8) }), 2, 0.05) },
    { name: 'flute', inst: 'rec:vflute', vol: 0.16, pan: 0.15, rev: 0.45, att: 0.06, notes: human(mr.part({ a1: tune(MR_TA, 0.5), b1: tune(MR_TB, 0.5), a2: tune(MR_TA, 0.5), b2: tune(MR_TB, 0.5), a3: tune(MR_TA, 0.45) }), 3) },
  ],
};

/* ---------- Island: "Night Bossa", a slow bossa on nylon guitar with a mellow vibraphone tune ---------- */
const NB_A = prog('Dmaj7:16 Em7:16 F#m7:16 B7:16 Em7:16 A7:16 Dmaj7:16 Dmaj7:16'), NB_B = prog('Gmaj7:16 F#m7:16 Em7:16 A7:16 Gmaj7:16 F#m7:16 Em7:16 A7sus4:16');
const NB_TA = 'F#5/6 E5/2 C#5/8 D5/6 B4/2 G4/8 A4/6 C#5/2 E5/8 D#5/8 F#5/8 G5/6 E5/2 B4/8 C#5/6 E5/2 G5/8 F#5/16 r/16';
const NB_TB = 'B4/6 D5/2 F#5/8 A5/6 F#5/2 C#5/8 D5/6 B4/2 G4/8 C#5/8 E5/8 D5/6 F#5/2 A5/8 C#6/6 A5/2 F#5/8 G5/6 E5/2 B4/8 A4/16';
const nb = form<string>([['in', NB_A], ['a1', NB_A], ['b1', NB_B], ['a2', NB_A], ['b2', NB_B], ['a3', NB_A], ['end', prog('Dmaj9:32')]] as Sec[]);
const nbAll = (f: F) => nb.part(Object.fromEntries(['in', 'a1', 'b1', 'a2', 'b2', 'a3', 'end'].map(k => [k, f])));
const bossa: F = p => comp(p, 'x..x..x...x..x..', n => voicing(n, 60, 4), 0.32).map(e => ({ ...e, d: 2 }));
export const NIGHT_BOSSA: StudioSong = {
  id: 'nightbossa', name: 'Night Bossa', style: 'Night: slow bossa nova', bpm: 64, steps: nb.total,
  reverb: { secs: 2.2, bright: 0.5 }, level: 1.593,
  tracks: [
    bed('rec:waves', 0.22, nb.total),
    { name: 'guitar', inst: 'rec:nylon', vol: 0.62, pan: -0.2, rev: 0.25, notes: human(nbAll(bossa), 1, 0.06) },
    { name: 'bass', inst: 'rec:upright', vol: 0.9, rev: 0.12, notes: human(nbAll(p => p.flatMap(s => [{ t: s.t, d: 6, m: bassNote(s.name, 33), v: 0.42 }, { t: s.t + 6, d: 2, m: bassNote(s.name, 33) + 7, v: 0.32 }, { t: s.t + 8, d: 8, m: bassNote(s.name, 33) + 7, v: 0.36 }])), 2, 0.05) },
    { name: 'vibes', inst: 'rec:vibes', vol: 0.3, pan: 0.2, rev: 0.4, notes: human(nb.part({ a1: tune(NB_TA, 0.5), b1: tune(NB_TB, 0.5), a2: tune(NB_TA, 0.55), b2: tune(NB_TB, 0.55), a3: tune(NB_TA, 0.45) }), 3) },
    { name: 'flute', inst: 'rec:vflute', vol: 0.2, pan: -0.1, rev: 0.45, att: 0.08, notes: human(nb.part({ b2: tune(NB_TB, 0.45, -12) }).filter(e => e.m >= 60), 4) },
  ],
};

export const NIGHT_SONGS = [PORCH_LIGHT, COYOTE_MOON, STARLIT_MESA, NORTHERN_LIGHTS, EARTHRISE, GREAT_RED_NIGHT, GANYMEDE, SUGAR_DREAMS, MOON_REEF, NIGHT_BOSSA];
