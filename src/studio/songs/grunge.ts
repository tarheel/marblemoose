/*
 * "Static Sky": an original slow, dreamy 90s alternative rock song in D, in a rolling six-eight (bars of twelve
 * sixteenths, about 50 dotted beats a minute), in the spirit of the slower, wave-like songs on Siamese Dream.
 * A chorused clean guitar picks the hook over ringing chords; the choruses swell into a wide wall of fuzz
 * (plain power chords left and right, one ringing, one rocking in eighths) with a singing guitar melody inside
 * it. Drums roll in six-eight with fills; the bass keeps to the roots. A quieter bridge, and the clean hook
 * at the end leads back to the start.
 */
import type { Ev, StudioSong } from '../engine';
import { arp, bass, bassNote, comp, drums, form, mel, melLen, prog, shift, voicing, vol, type Span } from '../compose';

const BAR = 12;
const p12 = (s: string) => prog(s.split(' ').map(c => c + ':12').join(' '));
const HOOK = p12('Dadd9 Bm7 Gmaj7 Gmaj7');
const VERSE = p12('Dadd9 Bm7 Gmaj7 A Dadd9 Bm7 Gmaj7 A');
const BUILD = p12('Em7 Gmaj7 A A');
// The chorus moves twice a bar.
const CHORUS = prog('D:6 A:6 Bm:6 G:6 D:6 A:6 G:6 A:6 D:6 A:6 Bm:6 G:6 Em:6 G:6 A:12');
const BRIDGE = p12('Bm G D A Bm G D A');
const { total, part } = form([
  ['intro', HOOK], ['verse', VERSE], ['build', BUILD], ['chorus', CHORUS], ['hook', HOOK], ['verse', VERSE], ['build', BUILD],
  ['chorus', CHORUS], ['bridge', BRIDGE], ['last', CHORUS], ['outro', HOOK],
]);

const melody = ['F#5/3 A5/3 E5/6', 'D5/2 F#5/2 B5/2 D6/6^-2', 'C#6/3 B5/3 A5/6', 'B5/4 A5/2 G5/3 E5/3', 'F#5/3 A5/3 D6/4 C#6/2', 'B5/6 G5/3 B5/3', 'E5/2 F#5/2 G5/2 B5/6^-2', 'A5/9 r/3'].join(' ');
const quiet = ['r/6 F#5/6', 'G5/12^-2', 'F#5/6 E5/6', 'E5/12', 'r/6 D5/3 E5/3', 'B4/12', 'A4/6 D5/6', 'C#5/12'].join(' ');
if (melLen(melody) !== 8 * BAR || melLen(quiet) !== 8 * BAR) throw new Error('grunge: lengths');

type F = (p: Span[]) => Ev[];
const len = (p: Span[]) => p.reduce((a, s) => a + s.d, 0);
/** The clean hook: the chord picked in rolling eighths, top note singing. */
const picks: F = p => arp(p, [0, 2, 1, 3, 2, 1], 2, n => voicing(n, 62, 4, true), 0.6, 5);
const power = (n: string) => { const r = bassNote(n, 38); return [r, r + 7, r + 12]; };
/** Held power chords that ring on into the next one. */
const ring = (v: number): F => p => comp(p, 'x-----x-----', power, v).map(e => ({ ...e, d: e.d + 3 }));
const rock = (v: number): F => p => comp(p, 'x.xxx.x.x.xx', power, v).map(e => ({ ...e, d: 2 }));
/** The chorus wall: a strum pattern that changes over four bars instead of one hit a bar. */
const surge = (v: number): F => p => comp(p, 'x-----x-x--- x--x--x----- x-----x-x-x- x--x--x--x--', power, v).map(e => ({ ...e, d: e.d + 2 }));
/** Fades over the section, so the fuzz dies away instead of stopping. */
const fade = (f: F): F => p => { const n = len(p); return f(p).map(e => ({ ...e, v: e.v * (1 - 0.75 * e.t / n) })); };
const roots = (pattern: string, v = 0.75): F => p => bass(p, pattern, 33, v);
const ROLL = { kick: 'x.......x...', snare: '......x.....', hat: 'x.x.x.x.x.x.' };
const BIG = { kick: 'x..x..x.x...', snare: '......x.....', ride: 'x.xxx.x.xxx.' };
const fill = drums({ kick: 'x...........', snare: '..3.4.5.6.7.', tomLo: '..........x.' }, BAR);
const withFill = (rows: Record<string, string>, v = 1): F => p => [
  ...drums(rows, len(p) - BAR, 0, v), ...shift(fill, len(p) - BAR), { t: 0, d: 1, m: 0, v: 0.6 * v, dr: 'crash' as const },
];
const build: F = p => drums({ kick: 'x.....x.....', snare: '3.3.3.4.4.4.5.5.5.6.6.6.6.7.7.7.8.8.8.8.9.9.9.9.x.x.x.x.x.x.xxxxxx' }, len(p), 0, 0.9);
const tune = (s: string, v: number): F => () => mel(s, 0, v);

export const GRUNGE: StudioSong = {
  id: 'grunge', name: 'Static Sky', style: '90s guitar rock', bpm: 75, steps: total, swing: 0.02, swingUnit: 2,
  reverb: { secs: 3, bright: 0.45 }, delay: { steps: 4, fb: 0.35 }, level: 0.319,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'rock', vol: 1.6, rev: 0.25,
      notes: part({ verse: withFill(ROLL, 0.8), build, chorus: withFill(BIG), hook: p => drums(ROLL, len(p), 0, 0.7), bridge: withFill(ROLL, 0.7), last: withFill(BIG) }) },
    { name: 'bass', inst: 'rec:ebass', vol: 1.6, lp: 1500,
      notes: part({ verse: roots('1/6 1/6@0.6'), build: roots('1/12'), chorus: roots('1/6 1/6@0.7'), hook: roots('1/12', 0.6), bridge: roots('1/12', 0.65), last: roots('1/6 1/6@0.7') }) },
    { name: 'clean', inst: 'rec:cleangtr', vol: 0.5, pan: 0.25, rev: 0.4, dly: 0.25, chorus: 0.7,
      notes: part({ intro: picks, verse: picks, build: picks, chorus: p => vol(picks(p), 0.55), hook: picks, bridge: picks, last: p => vol(picks(p), 0.55), outro: picks }) },
    { name: 'fuzz left', inst: 'rec:distgtr', vol: 0.15, pan: -0.8, rev: 0.2, drive: 0.4, lp: 4500, rel: 1.5,
      notes: part({ build: ring(0.6), chorus: surge(0.85), hook: fade(ring(0.6)), bridge: fade(ring(0.6)), last: surge(0.9) }) },
    { name: 'fuzz right', inst: 'rec:distgtr', vol: 0.13, pan: 0.8, rev: 0.2, drive: 0.4, lp: 4200, rel: 0.5,
      notes: part({ chorus: rock(0.8), last: rock(0.85) }) },
    { name: 'melody', inst: 'rec:cleangtr', vol: 0.06, pan: 0.05, rev: 0.4, dly: 0.35, drive: 0.5, lp: 5000, vib: 18,
      notes: part({ chorus: tune(melody, 0.75), bridge: tune(quiet, 0.65), last: tune(melody, 0.8) }) },
  ],
};
