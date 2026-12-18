/*
 * Race theme candidates arranged in every scene's race style (meadow hip hop, desert western, snow sleigh ride,
 * moon theremin, Jupiter storm orchestra, candy ska-pop, island surf), the same way race.ts arranges the
 * current theme. A theme is its chords, its tune and a held counter-line; each style is a function of those.
 * The tunes: Mozart's Rondo alla Turca (raceturca.ts) and Comet Chase (racechase.ts).
 */
import type { Ev, StudioSong, Track } from '../engine';
import { arp, bass, bassNote, comp, drums, feel, mel, prog, seq, voicing, type Span } from '../compose';

/** `drive`: the Meadow hip hop version plays a straight, double-time beat (backbeat on 2 and 4, sixteenth hats, eighth-note bass). */
export interface Theme { key: string; title: string; steps: number; chords: Span[]; tune: Ev[]; counter: Ev[]; drive?: boolean }
type Rows = Parameters<typeof drums>[0];
const BAR = 16;

/** The line moved by octaves to sit inside [lo, hi]; notes still outside are folded in by octaves. */
export function fit(ev: Ev[], lo: number, hi: number): Ev[] {
  if (!ev.length) return ev;
  const ms = ev.map(e => e.m), mid = (Math.min(...ms) + Math.max(...ms)) / 2, k = Math.round(((lo + hi) / 2 - mid) / 12) * 12;
  return ev.map(e => { let m = e.m + k; while (m < lo) m += 12; while (m > hi) m -= 12; return { ...e, m }; });
}
const phrased = (steps: number, rows: Rows, fill: Rows, v = 1): Ev[] => {
  const out: Ev[] = [];
  for (let k = 0; k < steps / (8 * BAR); k++) out.push(...drums(rows, 7 * BAR, k * 8 * BAR, v), ...drums(fill, BAR, (k * 8 + 7) * BAR, v), { t: k * 8 * BAR, d: 1, m: 0, v: 0.6 * v, dr: 'crash' });
  return out;
};
const pump = (p: Span[], lo: number, v = 0.85) => p.flatMap(s => Array.from({ length: Math.max(1, Math.floor(s.d / 2)) }, (_, i) => ({ t: s.t + 2 * i, d: 2, m: bassNote(s.name, lo) + (i % 2 ? 12 : 0), v: v * (i % 2 ? 0.75 : 1) })));
const drive = (p: Span[], lo: number, v = 0.85) => p.flatMap(s => Array.from({ length: Math.max(1, Math.floor(s.d / 2)) }, (_, i) => ({ t: s.t + 2 * i, d: 2, m: bassNote(s.name, lo) + [0, 0, 7, 0][i % 4], v: v * (i % 4 === 0 ? 1 : 0.8) })));
const ostinato = (p: Span[], lo: number, v = 0.6) => p.flatMap(s => Array.from({ length: Math.max(1, Math.floor(s.d / 2)) }, (_, i) => ({ t: s.t + 2 * i, d: 2, m: bassNote(s.name, lo) + [0, 7, 12, 7][i % 4], v: v * (i % 2 ? 0.7 : 1) })));
const half2 = (th: Theme, ev: Ev[]) => ev.filter(e => e.t >= th.steps / 2);
const surfPick = (ev: Ev[]): Ev[] => ev.flatMap((e, i): Ev[] => {
  if (e.d >= 6) return Array.from({ length: Math.floor(e.d) }, (_, k) => ({ ...e, t: e.t + k, d: 1, v: e.v * (k % 2 ? 0.62 : 0.8) * (1 - 0.2 * k / e.d), bend: k === 0 ? -2 : undefined }));
  return [{ ...e, d: e.d >= 4 && i % 2 ? 2 : e.d, bend: i % 3 === 0 ? -1 : e.bend }];
});
const human = (ev: Ev[], seed: number) => feel(ev, { seed, time: 0.04, vel: 0.06, arc: 0, lilt: 0.08 });

type Style = { id: string; label: string; style: string; reverb: StudioSong['reverb']; delay?: StudioSong['delay']; swing?: number; tracks: (t: Theme) => Track[] };
const STYLES: Style[] = [
  { id: 'meadow', label: 'Meadow', style: 'hip hop', reverb: { secs: 1.4, bright: 0.45 }, delay: { steps: 3, fb: 0.3 }, swing: 0.08, tracks: t => [
    t.drive
      ? { name: 'drums', inst: 'drums', kit: 'boom', vol: 1.0, rev: 0.06, notes: phrased(t.steps, { kick: 'x..x..x...x..x..', snare: '....x.......x...', clap: '....x.......x...', hat: '7474747474747474' }, { kick: 'x..x..x...x.....', snare: '....x...x.x.xxxx', hat: '7474747474747474' }) }
      : { name: 'drums', inst: 'drums', kit: 'boom', vol: 1.1, rev: 0.06, notes: phrased(t.steps, { kick: 'x.....x...x.....', snare: '........x.......', clap: '........x.......', hat: '7.4.7.4.7.4.7.47' }, { kick: 'x.....x...x.....', snare: '........x...x.xx', hat: '7.4.7.4.7.4.7.4.' }) },
    t.drive
      ? { name: 'bass', inst: 'moog', vol: 0.62, glide: 0.03, lp: 900, notes: drive(t.chords, 28, 0.8) }
      : { name: 'bass', inst: 'moog', vol: 0.8, glide: 0.04, lp: 900, notes: t.chords.flatMap(s => [{ t: s.t, d: Math.min(6, s.d), m: bassNote(s.name, 28), v: 0.9 }, ...(s.d >= 16 ? [{ t: s.t + 10, d: 2, m: bassNote(s.name, 28) + 12, v: 0.6 }] : [])]) },
    { name: 'piano', inst: 'rec:vpiano', vol: 0.5, pan: 0.15, rev: 0.15, notes: human(comp(t.chords, t.drive ? '..x...x...x...x.' : 'x.....x...x.....', n => voicing(n, 64, 3), 0.6).map(e => ({ ...e, d: 1 })), 1) },
    { name: 'strings', inst: 'rec:vviolins', vol: 1.0, pan: -0.25, rev: 0.35, att: 0.2, notes: fit(half2(t, t.counter), 60, 84) },
    { name: 'whistle', inst: 'whistle', vol: 0.036, pan: 0.1, rev: 0.35, dly: 0.25, glide: 0.04, vib: 14, notes: fit(t.tune, 72, 96) },
  ] },
  { id: 'desert', label: 'Desert', style: 'western', reverb: { secs: 2.4, bright: 0.45 }, tracks: t => [
    { name: 'drums', inst: 'drums', kit: 'acoustic', vol: 0.65, rev: 0.25, notes: phrased(t.steps, { kick: 'x.....x.x.....x.', rim: '....x.......x...', tomLo: '..x.x.....x.x...', shaker: '5353535353535353' }, { kick: 'x.......', tomHi: '....x.x.', tomMid: '........x.x.', tomLo: '............x.xx' }) },
    { name: 'bass', inst: 'rec:upright', vol: 0.82, rev: 0.1, notes: bass(t.chords, '1/4 5/4', 38, 0.85) },
    { name: 'guitar', inst: 'rec:nylon', vol: 0.3, pan: -0.3, rev: 0.25, notes: comp(t.chords, 'x.4x.4x.x.4x.4x.', n => voicing(n, 60, 5, true), 0.6).map(e => ({ ...e, d: 1 })) },
    { name: 'baritone', inst: 'rec:cleangtr', vol: 0.85, pan: 0.15, rev: 0.5, dly: 0.3, trem: 5, notes: fit(half2(t, t.counter), 45, 62) },
    { name: 'trumpet 1', inst: 'rec:trumpet', vol: 0.21, pan: -0.15, rev: 0.4, vib: 12, notes: fit(t.tune, 60, 82) },
    { name: 'fiddle', inst: 'rec:vsolovln', vol: 0.55, pan: 0.25, rev: 0.4, att: 0.03, notes: human(fit(half2(t, t.tune), 67, 91), 2) },
  ] },
  { id: 'snow', label: 'Snow', style: 'sleigh ride', reverb: { secs: 2.4, bright: 0.55 }, tracks: t => [
    { name: 'sleigh bells', inst: 'drums', kit: 'acoustic', vol: 1.2, pan: 0.2, rev: 0.3, notes: phrased(t.steps, { jingle: '7.4.7.4.7.4.7.4.', kick: 'x.......x.......', clave: '....x.......x...' }, { jingle: '7.4.7.4.7.4.xxxx', kick: 'x.......x.......', clave: '....x...x.x.x...' }, 0.9) },
    { name: 'bass', inst: 'rec:pizzicato', vol: 0.72, rev: 0.2, notes: bass(t.chords, '1/4 5/4', 38, 0.85) },
    { name: 'pizz', inst: 'rec:vpizz', vol: 0.55, pan: -0.3, rev: 0.3, notes: human(comp(t.chords, '..x...x...x...x.', n => voicing(n, 67, 3), 0.55), 3) },
    { name: 'harp', inst: 'rec:vharp', vol: 0.5, pan: 0.35, rev: 0.4, notes: human(arp(t.chords, [0, 1, 2, 3], 2, n => voicing(n, 66, 4, true), 0.5), 4) },
    { name: 'glock', inst: 'rec:glock', vol: 0.31, pan: -0.1, rev: 0.5, notes: fit(t.tune, 72, 100) },
    { name: 'celesta', inst: 'rec:celesta', vol: 0.11, pan: 0.1, rev: 0.45, notes: fit(t.tune, 72, 100) },
    { name: 'horn', inst: 'rec:vhorn', vol: 0.6, pan: -0.25, rev: 0.45, att: 0.05, notes: fit(half2(t, t.counter), 48, 72) },
  ] },
  { id: 'moon', label: 'Moon', style: 'theremin', reverb: { secs: 3.4, bright: 0.5 }, delay: { steps: 3, fb: 0.45 }, tracks: t => [
    { name: 'drums', inst: 'drums', kit: 'linn', vol: 0.45, rev: 0.4, notes: phrased(t.steps, { kick: 'x.....x...x.....', snare: '........x.......', hat: '5.3.5.3.5.3.5.3.', tomLo: '..............3.' }, { kick: 'x.....x.........', snare: '........x...x.x.', tomHi: '..........x.....', tomMid: '............x...', tomLo: '..............xx' }) },
    { name: 'bass', inst: 'moog', vol: 0.7, lp: 1100, notes: drive(t.chords, 26) },
    { name: 'sequence', inst: 'arp', vol: 0.28, pan: 0.35, dly: 0.55, rev: 0.3, notes: arp(t.chords, [0, 1, 2, 3, 2, 1], 1, n => voicing(n, 66, 4, true), 0.5) },
    { name: 'halo', inst: 'rec:halopad', vol: 0.5, pan: -0.2, rev: 0.5, notes: comp(t.chords, 'x-------x-------', n => voicing(n, 60, 3), 0.5) },
    { name: 'theremin', inst: 'sine', vol: 0.13, pan: 0.05, rev: 0.45, dly: 0.35, vib: 38, glide: 0.07, notes: fit(t.tune, 69, 93) },
    { name: 'voices', inst: 'rec:choir', vol: 0.6, pan: -0.3, rev: 0.6, notes: fit(half2(t, t.counter), 55, 76) },
  ] },
  { id: 'jupiter', label: 'Jupiter', style: 'storm orchestra', reverb: { secs: 3.2, bright: 0.45 }, tracks: t => [
    { name: 'drums', inst: 'drums', kit: 'acoustic', vol: 0.6, rev: 0.4, notes: phrased(t.steps, { kick: 'x.......x.x.....', snare: '....x.......x...', tomLo: 'x.....x.........' }, { kick: 'x.......', snare: '....x...', tomHi: '........x.x.....', tomMid: '..........x.x...', tomLo: '............x.xx' }) },
    { name: 'low strings', inst: 'rec:vcellospic', vol: 0.6, pan: -0.25, rev: 0.3, notes: human(ostinato(t.chords, 38), 5) },
    { name: 'basses', inst: 'rec:contrabass', vol: 0.6, rev: 0.3, notes: drive(t.chords, 28) },
    { name: 'thunder', inst: 'rec:timpani', vol: 1.6, rev: 0.6, notes: Array.from({ length: t.steps / (4 * BAR) }, (_, k) => [{ t: k * 4 * BAR, d: 8, m: 40, v: 0.9 }, { t: k * 4 * BAR, d: 8, m: 36, v: 0.7 }]).flat() },
    { name: 'strings', inst: 'rec:vviolas', vol: 1.0, pan: 0.25, rev: 0.45, att: 0.15, notes: comp(t.chords, 'x-------x-------', n => voicing(n, 62, 3), 0.5) },
    { name: 'horns', inst: 'rec:vhorn', vol: 0.34, pan: 0.05, rev: 0.4, att: 0.03, notes: human(fit(t.tune, 50, 77), 6) },
    { name: 'violins', inst: 'rec:vspic', vol: 0.42, pan: -0.1, rev: 0.45, notes: human(fit(half2(t, t.tune), 67, 91), 7) },
  ] },
  { id: 'candy', label: 'Candy', style: 'ska-pop', reverb: { secs: 1.6, bright: 0.6 }, delay: { steps: 3, fb: 0.3 }, tracks: t => [
    { name: 'drums', inst: 'drums', kit: 'rock', vol: 0.56, rev: 0.12, notes: phrased(t.steps, { kick: 'x.......x.x.....', snare: '....x.......x...', hat: '5.x.5.x.5.x.5.x.', hatOpen: '..............x.' }, { kick: 'x.......', snare: '....x.x.x.xxxxxx', tomHi: '........x.......' }) },
    { name: 'bass', inst: 'rec:ebass', vol: 0.45, lp: 2000, notes: pump(t.chords, 38) },
    { name: 'guitar', inst: 'rec:cleangtr', vol: 0.4, pan: 0.4, rev: 0.1, notes: comp(t.chords, '..x...x...x...x.', n => voicing(n, 64, 4), 0.6).map(e => ({ ...e, d: 1 })) },
    { name: 'organ', inst: 'rec:organ', vol: 0.4, pan: -0.4, rev: 0.2, notes: comp(t.chords, '..x...x...x...x.', n => voicing(n, 60, 3), 0.5).map(e => ({ ...e, d: 1.5 })) },
    { name: 'trumpet', inst: 'rec:trumpet', vol: 0.21, pan: -0.15, rev: 0.25, notes: fit(t.tune, 60, 82) },
    { name: 'tenor sax', inst: 'rec:tenorsax', vol: 0.2, pan: 0.15, rev: 0.25, notes: fit(t.tune, 50, 74) },
    { name: 'marimba', inst: 'rec:vmarimba', vol: 0.35, pan: 0.3, rev: 0.3, notes: human(arp(t.chords, [0, 1, 2, 3], 2, n => voicing(n, 79, 4, true), 0.5), 8) },
  ] },
  { id: 'island', label: 'Island', style: 'surf', reverb: { secs: 2.2, bright: 0.55 }, tracks: t => [
    { name: 'drums', inst: 'drums', kit: 'acoustic', vol: 0.85, rev: 0.18, notes: phrased(t.steps, { kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', tamb: '..x...x...x...x.' }, { kick: 'x.......', snare: '....x.x.', tomHi: '........x.x.....', tomMid: '..........x.x...', tomLo: '............x.xx' }) },
    { name: 'bass', inst: 'rec:ebass', vol: 0.7, lp: 2000, notes: drive(t.chords, 38) },
    { name: 'rhythm', inst: 'rec:cleangtr', vol: 0.45, pan: -0.45, rev: 0.3, notes: comp(t.chords, '..x...x...x...x.', n => voicing(n, 60, 4), 0.55).map(e => ({ ...e, d: 1 })) },
    { name: 'organ', inst: 'rec:organ', vol: 0.35, pan: 0.4, rev: 0.25, notes: comp(t.chords, 'x-------x-------', n => voicing(n, 62, 3), 0.45) },
    { name: 'surf guitar', inst: 'rec:cleangtr', vol: 0.21, pan: 0.15, rev: 0.6, trem: 6, drive: 0.1, notes: surfPick(fit(t.tune, 55, 80)) },
    { name: 'voices', inst: 'rec:oohs', vol: 0.7, pan: -0.1, rev: 0.45, notes: fit(half2(t, t.counter), 55, 76) },
  ] },
];

/** A held line: one chord tone per chord, near `center` (the counter-line every style can use). */
export const heldLine = (p: Span[], center: number, v = 0.55): Ev[] => p.map(s => ({ t: s.t, d: s.d, m: voicing(s.name, center, 1)[0], v }));

export function arrangements(t: Theme, levels: Record<string, number>, bpm = 156): StudioSong[] {
  return STYLES.map(s => ({
    id: `${t.key}-${s.id}`, name: `${t.title} (${s.label})`, style: `Race idea: ${s.style}`, bpm, steps: t.steps, swing: t.drive && s.id === 'meadow' ? 0 : s.swing, swingUnit: 2,
    reverb: s.reverb, delay: s.delay, level: levels[s.id] ?? 0.6, tracks: s.tracks(t),
  }));
}
export { mel, prog, seq };
