/**
 * Helpers for writing studio songs: note strings for tunes, chord symbols voiced into notes, comping and
 * bass patterns over a progression, and drum grids. Everything is in sixteenths.
 */
import type { Ev } from './engine';
import type { DrumName } from './instruments';

const SEMIS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "F#4" to MIDI (C4 = 60). */
export function midi(name: string): number {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error('Bad note: ' + name);
  return 12 * (+m[3] + 1) + SEMIS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

/**
 * A tune as a note string: "E4/2 G4/2@0.6 r/4 C4+E4/4 A4/4^-2". Lengths in sixteenths, "r" a rest,
 * "+" a chord, "@" loudness (default `v`), "^n" starts n semitones off and slides onto the note.
 */
export function mel(s: string, at = 0, v = 0.8): Ev[] {
  const out: Ev[] = [];
  for (const w of s.trim().split(/\s+/)) {
    if (!w) continue;
    const m = /^([^/]+)\/([\d.]+)(?:@([\d.]+))?(?:\^(-?[\d.]+))?$/.exec(w);
    if (!m) throw new Error('Bad note word: ' + w);
    const d = +m[2];
    if (m[1] !== 'r') for (const n of m[1].split('+')) {
      const e: Ev = { t: at, d, m: midi(n), v: m[3] ? +m[3] : v };
      if (m[4]) e.bend = +m[4];
      out.push(e);
    }
    at += d;
  }
  return out;
}
/** Length of a note string, in sixteenths. */
export const melLen = (s: string) => s.trim().split(/\s+/).reduce((a, w) => a + +w.split('/')[1].split(/[@^]/)[0], 0);

/* ---------- Chords ---------- */

const Q: Record<string, number[]> = {
  '': [0, 4, 7], m: [0, 3, 7], '5': [0, 7], '6': [0, 4, 7, 9], m6: [0, 3, 7, 9], '7': [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10],
  mmaj7: [0, 3, 7, 11], '9': [0, 4, 7, 10, 14], maj9: [0, 4, 7, 11, 14], m9: [0, 3, 7, 10, 14], '11': [0, 7, 10, 14, 17], m11: [0, 3, 7, 10, 14, 17],
  '13': [0, 4, 10, 14, 21], maj13: [0, 4, 11, 14, 21], m13: [0, 3, 10, 14, 21], sus2: [0, 2, 7], sus4: [0, 5, 7], '7sus4': [0, 5, 7, 10], '9sus4': [0, 5, 7, 10, 14],
  dim: [0, 3, 6], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], aug: [0, 4, 8], '7b9': [0, 4, 7, 10, 13], '7#9': [0, 4, 7, 10, 15], '7#11': [0, 4, 7, 10, 18],
  add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], '69': [0, 4, 7, 9, 14], m69: [0, 3, 7, 9, 14], '7b13': [0, 4, 10, 20], maj7s11: [0, 4, 7, 11, 18],
};

export interface Chord { name: string; root: number; bass: number; iv: number[] }

/** "Ebmaj9", "F#m7b5", "C/E": root and bass as pitch classes, intervals above the root. */
export function chord(name: string): Chord {
  const m = /^([A-G](?:#|b)?)([^/]*)(?:\/([A-G](?:#|b)?))?$/.exec(name);
  if (!m || !(m[2] in Q)) throw new Error('Bad chord: ' + name);
  const pc = (n: string) => (SEMIS[n[0]] + (n[1] === '#' ? 1 : n[1] === 'b' ? -1 : 0) + 12) % 12;
  const root = pc(m[1]);
  return { name, root, bass: m[3] ? pc(m[3]) : root, iv: Q[m[2]] };
}

/**
 * Voices a chord as `n` notes near `center` (MIDI): the colour tones first (thirds, sevenths, ninths),
 * then fifth and root, each put in the octave closest to the center. Without the root by default, as a
 * keyboard player leaves it to the bass.
 */
export function voicing(name: string, center: number, n = 4, root = false): number[] {
  const c = chord(name), tones = c.iv.map(i => (c.root + i) % 12);
  const third = c.iv.find(i => i === 3 || i === 4 || i === 5 || i === 2);
  const rank = (i: number) => (i === third ? 0 : i === 10 || i === 11 || i === 9 ? 1 : i >= 13 ? 2 : i === 6 || i === 8 ? 2 : i === 7 ? 3 : 4);
  let pick = c.iv.map((i, k) => ({ i, pc: tones[k] })).sort((a, b) => rank(a.i) - rank(b.i));
  if (!root && pick.length > n) pick = pick.filter(p => p.i !== 0);
  if (!root && pick.length > n) pick = pick.filter(p => p.i !== 7);
  pick = pick.slice(0, n);
  while (pick.length < n) pick.push(pick[pick.length % pick.length]);
  const used = new Set<number>(), out: number[] = [];
  for (const p of pick) {
    let best = 0, bd = 1e9;
    for (let o = -2; o <= 2; o++) {
      const m = Math.floor(center / 12) * 12 + p.pc + o * 12, dd = Math.abs(m - center);
      if (!used.has(m) && dd < bd) { bd = dd; best = m; }
    }
    used.add(best); out.push(best);
  }
  return out.sort((a, b) => a - b);
}

/** The chord's bass note (or `deg` above its root: 1, 3, 5, 7, 8, b7...) placed from `lo` up an octave. */
export function bassNote(name: string, lo: number, deg: string | number = 1): number {
  const c = chord(name);
  const map: Record<string, number> = { '1': c.bass === c.root ? 0 : (c.bass - c.root + 12) % 12, '2': 2, b3: 3, '3': c.iv.includes(3) ? 3 : 4, '4': 5, b5: 6, '5': c.iv.includes(6) ? 6 : c.iv.includes(8) ? 8 : 7, '6': 9, b7: 10, '7': c.iv.includes(11) ? 11 : 10, '8': 12, '9': 14, '-5': -5, '-1': -12, '-2': -10, '-b7': -2 };
  const iv = map[String(deg)];
  if (iv === undefined) throw new Error('Bad degree: ' + deg);
  const r = lo + ((c.root - lo) % 12 + 12) % 12;
  return r + iv;
}

/** "Cmaj9:16 A7b9:8 Dm9" (default 16 each) as spans. */
export interface Span { name: string; t: number; d: number }
export function prog(s: string, at = 0): Span[] {
  const out: Span[] = [];
  for (const w of s.trim().split(/\s+/)) { const [name, d = '16'] = w.split(':'); chord(name); out.push({ name, t: at, d: +d }); at += +d; }
  return out;
}
export const progLen = (p: Span[]) => p.reduce((a, s) => a + s.d, 0);

/**
 * A rhythm, one character a sixteenth, repeated along: "x" a hit, "o" a soft hit, "1".."9" a hit at that
 * many tenths, "-" holds the last hit, anything else is silence. Returns hits with start, length, loudness.
 */
export function hits(pattern: string, from: number, len: number) {
  const out: { t: number; d: number; v: number }[] = [], p = pattern.replace(/\s/g, '');
  for (let i = 0; i < len; i++) {
    const ch = p[(from + i) % p.length];
    const v = ch === 'x' ? 0.9 : ch === 'o' ? 0.55 : ch >= '1' && ch <= '9' ? +ch / 10 : 0;
    if (v) out.push({ t: i, d: 1, v });
    else if (ch === '-' && out.length) out[out.length - 1].d++;
  }
  return out;
}

/** Comping: the pattern played over each chord of `p`, voiced by `voice(chordName)`. */
export function comp(p: Span[], pattern: string, voice: (name: string) => number[], v = 1): Ev[] {
  const out: Ev[] = [];
  for (const s of p) for (const h of hits(pattern, s.t, s.d)) for (const m of voice(s.name)) out.push({ t: s.t + h.t, d: h.d, m, v: h.v * v });
  return out;
}

/**
 * A bass line over `p`: a pattern of "degree/length" words per chord span, repeated to fill it
 * ("1/6 5/2 1/4 5/4"); degrees as in `bassNote`, "r" a rest, "@" loudness.
 */
export function bass(p: Span[], pattern: string, lo: number, v = 0.85): Ev[] {
  const out: Ev[] = [], words = pattern.trim().split(/\s+/);
  for (const s of p) {
    let at = 0, k = 0;
    while (at < s.d) {
      const w = words[k++ % words.length], m = /^([^/]+)\/([\d.]+)(?:@([\d.]+))?$/.exec(w);
      if (!m) throw new Error('Bad bass word: ' + w);
      const d = Math.min(+m[2], s.d - at);
      if (m[1] !== 'r') out.push({ t: s.t + at, d, m: bassNote(s.name, lo, m[1]), v: m[3] ? +m[3] : v });
      at += d;
    }
  }
  return out;
}

/** An arpeggio over `p`: the chord's voicing (from `voice`) walked by index pattern, one note each `step` sixteenths. */
export function arp(p: Span[], order: number[], step: number, voice: (name: string) => number[], v = 0.75, len = step): Ev[] {
  const out: Ev[] = [];
  let k = 0;
  for (const s of p) {
    const notes = voice(s.name);
    for (let t = 0; t < s.d; t += step) { const i = order[k++ % order.length]; out.push({ t: s.t + t, d: len, m: notes[i % notes.length] + 12 * Math.floor(i / notes.length), v: v * (t % 4 === 0 ? 1 : 0.8) }); }
  }
  return out;
}

/* ---------- Drums ---------- */

/** Drum grid: each drum's row as in `hits` (one character a sixteenth, repeated), over `len` sixteenths from `at`. */
export function drums(rows: Partial<Record<DrumName, string>>, len: number, at = 0, v = 1): Ev[] {
  const out: Ev[] = [];
  for (const [dr, row] of Object.entries(rows) as [DrumName, string][]) for (const h of hits(row, 0, len)) out.push({ t: at + h.t, d: 1, m: 0, v: h.v * v, dr });
  return out;
}

/* ---------- Arranging ---------- */

export const shift = (ev: Ev[], by: number) => ev.map(e => ({ ...e, t: e.t + by }));
/** Repeats `ev` (a block `len` long) `n` times. */
export const loop = (ev: Ev[], len: number, n: number) => Array.from({ length: n }, (_, i) => shift(ev, i * len)).flat();
/** Places blocks one after another: [[events, length], ...]. */
export function seq(...blocks: [Ev[], number][]): Ev[] {
  let at = 0; const out: Ev[] = [];
  for (const [ev, len] of blocks) { out.push(...shift(ev, at)); at += len; }
  return out;
}
/** Transposes notes. */
export const up = (ev: Ev[], semis: number) => ev.map(e => ({ ...e, m: e.m + semis }));
/** Scales loudness. */
export const vol = (ev: Ev[], k: number) => ev.map(e => ({ ...e, v: e.v * k }));
/** Keeps only notes starting in [from, to). */
export const cut = (ev: Ev[], from: number, to: number) => ev.filter(e => e.t >= from && e.t < to);

/**
 * A song's form: its sections in order, each a name and its chords. `at` gives where each section starts,
 * `total` the length, and `part` lays out one track from a function per section (sections left out are silent).
 * A function gets the section's chords (their times from 0) and its name.
 */
export function form<S extends string>(order: [S, Span[]][]) {
  const at = {} as Record<S, number>;
  let total = 0;
  for (const [k, p] of order) { at[k] ??= total; total += progLen(p); }
  const part = (fs: Partial<Record<S, (p: Span[], name: S) => Ev[]>>) => {
    const out: Ev[] = []; let t = 0;
    for (const [k, p] of order) { const f = fs[k]; if (f) out.push(...shift(f(p, k), t)); t += progLen(p); }
    return out;
  };
  return { at, total, part };
}

/* ---------- Played-in feel ---------- */

/** A small seeded random source, so a song's "played" wobble is the same every time it loads. */
export function rand(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/**
 * Played, not programmed: every note a little early or late (`time`, in sixteenths), a little louder or
 * softer (`vel`), phrases that swell toward their middle and relax at their end (`arc`, over `phrase`
 * sixteenths), and offbeats a touch softer than downbeats (`lilt`).
 */
export function feel(ev: Ev[], o: { seed: number; time?: number; vel?: number; arc?: number; phrase?: number; lilt?: number }): Ev[] {
  const r = rand(o.seed), time = o.time ?? 0.12, vel = o.vel ?? 0.08, arc = o.arc ?? 0.15, P = o.phrase ?? 64, lilt = o.lilt ?? 0.08;
  return ev.map(e => {
    const g = () => (r() + r() + r() - 1.5) / 1.5;     // roughly bell-shaped, -1..1
    const ph = (e.t % P) / P, swell = 1 + arc * (Math.sin(Math.PI * ph) - 0.5);
    const off = e.t % 4 === 0 ? 1 : e.t % 2 === 0 ? 1 - lilt / 2 : 1 - lilt;
    return { ...e, t: Math.max(0, e.t + g() * time), v: Math.min(1, Math.max(0.03, e.v * swell * off * (1 + g() * vel))) };
  });
}
/**
 * Breathing tempo (rubato) for a whole song: each phrase of `phrase` sixteenths pushes on through its middle and
 * broadens at its ends, by up to `amount` (0.1 = 10%). Apply the same warp to every track. The loop length is kept.
 */
export function rubato(ev: Ev[], phrase: number, amount = 0.08): Ev[] {
  const w = (t: number) => t - amount * phrase / (2 * Math.PI) * Math.sin(2 * Math.PI * t / phrase) * -1;
  return ev.map(e => { const a = w(e.t), b = w(e.t + e.d); return { ...e, t: a, d: Math.max(0.05, b - a) }; });
}

/* ---------- Process music ---------- */

/**
 * A figure repeated every `period` sixteenths from `from` until `total` (a tape loop). Several loops of different,
 * unrelated lengths drift against each other, so the music keeps meeting new combinations without a written
 * chord progression (the way Brian Eno's Music for Airports was made). Notes that would run past the end are dropped.
 */
export function tapeLoop(figure: string, period: number, from: number, total: number, v = 0.6): Ev[] {
  const one = mel(figure, 0, v), out: Ev[] = [];
  for (let at = from; at < total; at += period) for (const e of one) if (at + e.t < total) out.push({ ...e, t: at + e.t, d: Math.min(e.d, total - at - e.t) });
  return out;
}

/** An ambience (crickets) that comes and goes under a whole song: about `on` steps heard, then about `off` steps of rest. */
export function spells(total: number, on: number, off: number, v: number): Ev[] {
  const out: Ev[] = [];
  for (let t = 0, k = 0; t + on < total - 1; k++) {
    const d = Math.round(on * [1, 0.7, 0.9, 0.6][k % 4]);
    out.push({ t, d, m: 60, v });
    t += d + Math.round(off * [0.9, 1.2, 0.8, 1.1, 1][k % 5]);
  }
  return out;
}
