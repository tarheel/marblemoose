/*
 * "Static Sky": original heavy 90s alternative guitar rock in drop D, 120 beats a minute, in the spirit of
 * the heavier Smashing Pumpkins: two fuzz guitars (one each side, pushed through an extra amp drive) chugging
 * palm-muted low D riffs, opening into a wall of sustained power chords for the chorus. The bass locks to the
 * guitars, the drums pound, and a quiet overdriven guitar drones a few long notes inside the wall. No sung-style
 * melody: the riff is the song.
 */
import type { Ev, StudioSong } from '../engine';
import { drums, mel, melLen, seq, shift, vol } from '../compose';

const BAR = 16;
/** Power chord roots, low on drop-D strings. Lower case letters in a riff are palm-muted chugs. */
const ROOT: Record<string, number> = { d: 38, f: 41, g: 43, a: 45, b: 34, c: 36, e: 40 };

/**
 * A riff on a sixteenth grid: a lower case letter is a short palm-muted chug on that root, an upper case
 * letter an open power chord that rings through the '-' after it, and '.' is silence.
 */
const riff = (s: string, v = 0.85, single = false): Ev[] => {
  const g = s.replace(/\s/g, '');
  const out: Ev[] = [];
  for (let i = 0; i < g.length; i++) {
    const ch = g[i];
    if (ch === '-' || ch === '.') continue;
    const r = ROOT[ch.toLowerCase()];
    if (r === undefined) throw new Error('grunge: riff char ' + ch);
    const open = ch !== ch.toLowerCase();
    let d = 1;
    if (open) while (i + d < g.length && g[i + d] === '-') d++;
    const vv = v * (open ? 1 : i % 4 === 0 ? 0.8 : 0.62);
    for (const m of single ? [r] : [r, r + 7, r + 12]) out.push({ t: i, d: open ? d : 1, m, v: vv });
  }
  return out;
};
const len = (s: string) => s.replace(/\s/g, '').length;

const MAIN = 'dddD--ddF-G-dddd dddD--ddC---b-B-';
const VERSE = ['d.ddd.ddd.ddd.dd', 'd.ddd.dddd.dd.dd', 'b.bbb.bbb.bbb.bb', 'c.ccc.cccc.cc.c.'].join('').repeat(2);
const CHORUS = 'B-B-B-B-B-B-BBB- C-C-C-C-C-C-CCC- D-D-D-D-D-D-DDD- D-D-D-D-C-C-B-B- ' +
  'G-G-G-G-G-G-GGG- B-B-B-B-B-B-BBB- C-C-C-C-C-C-CCC- D---------------';
const drone = 'A4/12 G4/4 A4/16 F4/12 E4/4 D4/16';
if (len(MAIN) !== 2 * BAR || len(VERSE) !== 8 * BAR || len(CHORUS) !== 8 * BAR || melLen(drone) !== 4 * BAR) throw new Error('grunge: lengths');

const verseBeat = (bars: number) => drums({ kick: 'x.x.....x.x.x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' }, bars * BAR, 0, 0.8);
const loudBeat = (bars: number) => [
  ...drums({ kick: 'x.x...x.x.x...x.', snare: '....x.......x...', ride: 'x...x...x...x...', hatOpen: '..x...x...x...x.', crash: 'x' + '.'.repeat(31) }, (bars - 1) * BAR),
  ...shift(drums({ kick: 'x...............', snare: '....x.x.xxxxxxxx', tomHi: '........x.x.....', tomLo: '............x.x.' }, BAR), (bars - 1) * BAR),
];

// Intro riff 8 bars, verse, chorus, riff 4, verse, chorus, riff 8 to end.
const at = { v1: 8 * BAR, c1: 16 * BAR, r2: 24 * BAR, v2: 28 * BAR, c2: 36 * BAR, out: 44 * BAR };
const total = 52 * BAR;
const mains = (bars: number, v?: number, single?: boolean) => Array.from({ length: bars / 2 }, (_, k) => shift(riff(MAIN, v, single), k * 2 * BAR)).flat();
const part = (f: (s: string, v?: number, single?: boolean) => Ev[], v = 0.85, single = false) => seq(
  [mains(8, v, single), 8 * BAR], [f(VERSE, v * 0.9, single), 8 * BAR], [f(CHORUS, v, single), 8 * BAR],
  [mains(4, v, single), 4 * BAR], [f(VERSE, v * 0.9, single), 8 * BAR], [f(CHORUS, v, single), 8 * BAR], [mains(8, v, single), 8 * BAR]);

export const GRUNGE: StudioSong = {
  id: 'grunge', name: 'Static Sky', style: '90s guitar rock', bpm: 120, steps: total,
  reverb: { secs: 1.4, bright: 0.45 }, level: 0.241,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'rock', vol: 0.9, rev: 0.12,
      notes: seq([loudBeat(8), 8 * BAR], [verseBeat(8), 8 * BAR], [loudBeat(8), 8 * BAR], [loudBeat(4), 4 * BAR], [verseBeat(8), 8 * BAR], [loudBeat(8), 8 * BAR], [loudBeat(8), 8 * BAR]) },
    { name: 'bass', inst: 'rec:ebass', vol: 1.2, lp: 1800, drive: 0.3, notes: part(riff, 0.9, true) },
    { name: 'fuzz left', inst: 'rec:distgtr', vol: 0.2, pan: -0.75, rev: 0.08, drive: 0.5, lp: 5200, notes: part(riff) },
    { name: 'fuzz right', inst: 'rec:distgtr', vol: 0.2, pan: 0.75, rev: 0.08, drive: 0.5, lp: 4800,
      notes: seq([mains(8, 0.8), 8 * BAR], [[], 8 * BAR], [riff(CHORUS, 0.8), 8 * BAR], [mains(4, 0.8), 4 * BAR], [[], 8 * BAR], [riff(CHORUS, 0.8), 8 * BAR], [mains(8, 0.8), 8 * BAR]) },
    { name: 'drone', inst: 'rec:drivegtr', vol: 0.28, pan: 0.15, rev: 0.35, dly: 0.25, vib: 14,
      notes: [at.c1, at.c1 + 4 * BAR, at.c2, at.c2 + 4 * BAR].flatMap(t => shift(vol(mel(drone, 0, 0.7), 1), t)) },
  ],
};
