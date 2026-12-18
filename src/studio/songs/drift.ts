/*
 * "Long Way Out": an original late-60s space-folk instrumental in G, 76 beats a minute, in the spirit of
 * Space Oddity's sound (not its tune or chords): a strummed twelve-string acoustic, a buzzy little
 * stylophone-like synth carrying a lonely tune, soft drums and a simple bass. A countdown build where the
 * bass walks down under strings that climb, a weightless section where a flute-like tone floats over
 * major-seventh chords, and an outro on a rising riff with handclaps, before the guitar alone again.
 */
import type { Ev, StudioSong } from '../engine';
import { bass, comp, drums, form, mel, melLen, prog, voicing, vol, type Span } from '../compose';

const BAR = 16;
const INTRO = prog('Cmaj7 Bm7 Cmaj7 Bm7');
const VERSE = prog('G Gmaj7 Em Em A7 A7 Cmaj7 D');
const BUILD = prog('Am7 Am7/G D/F# F C/E Eb D D');
const FLOAT = prog('Cmaj7 Bm7 Cmaj7 Bm7 Am7 Bm7 Cmaj7 D');
const RIFF = prog('Eb F G G Eb F G G');
const { total, at, part } = form([['intro', INTRO], ['v1', VERSE], ['v2', VERSE], ['build', BUILD], ['float', FLOAT], ['v3', VERSE], ['riff', RIFF], ['out', INTRO]]);

const v1 = ['D5/4 D5/4 B4/4 D5/4', 'F#5/8 E5/4 D5/4', 'E5/4 G5/4 B4/8', 'r/8 G4/4 B4/4', 'C#5/6 E5/2 A5/8', 'G5/4 E5/4 C#5/8', 'E5/6 D5/2 C5/4 B4/4', 'A4/12 r/4'];
const verse1 = v1.join(' '), verse2 = [...v1.slice(0, 6), 'E5/4 G5/4 B5/4 A5/4', 'F#5/12 r/4'].join(' ');
const floatTune = ['B5/16', 'A5/8 F#5/8', 'G5/8 E5/8', 'D5/16', 'C5/8 E5/8', 'D5/8 F#5/8', 'G5/8 B5/8', 'A5/16'].join(' ');
// The riff: the chords' thirds climbing, twice.
const riffLine = 'G5/16 A5/16 B5/32 G5/16 A5/16 B5/32';
if ([verse1, verse2, floatTune, riffLine].some(t => melLen(t) !== 8 * BAR)) throw new Error('drift: lengths');

type F = (p: Span[]) => Ev[];
const len = (p: Span[]) => p.reduce((a, s) => a + s.d, 0);
/**
 * A twelve-string strum: each stroke spread across the strings (down on the beat, up between), and the top
 * strings doubled an octave up, softer, for the twelve-string shimmer.
 */
const strum = (v: number): F => p => comp(p, 'x.x.x-xxx.x.x-xx', n => voicing(n, 59, 5, true), v).reduce<Ev[]>((out, e, _i, all) => {
  const chord = all.filter(x => x.t === e.t).sort((a, b) => a.m - b.m), k = chord.indexOf(e), down = e.t % 2 === 0;
  const off = (down ? k : chord.length - 1 - k) * 0.04;
  out.push({ ...e, t: e.t + off, v: e.v * (down ? 1 : 0.7) });
  if (k >= chord.length - 3 && e.m + 12 <= 86) out.push({ ...e, t: e.t + off + 0.01, m: e.m + 12, v: e.v * 0.35 });
  return out;
}, []);
const low: F = p => bass(p, '1/8 5/8', 31, 0.75);
const climb: F = p => p.flatMap((s, i) => voicing(s.name, 58 + 2 * i, 4).map(m => ({ t: s.t, d: s.d, m, v: 0.35 + 0.06 * i })));
const pad: F = p => p.flatMap(s => voicing(s.name, 64, 3).map(m => ({ t: s.t, d: s.d, m, v: 0.45 })));
const soft: F = p => drums({ kick: 'x.......x.......', rim: '....x.......x...', hat: '3.3.3.3.3.3.3.3.' }, len(p), 0, 0.8);
const fuller: F = p => drums({ kick: 'x.......x.x.....', snare: '....x.......x...', hat: '5.3.5.3.5.3.5.3.' }, len(p), 0, 0.85);
const claps: F = p => drums({ kick: 'x...x...x...x...', clap: '....x.......x...', tamb: '..x...x...x...x.' }, len(p));
const roll = (from: number, n: number): Ev[] => Array.from({ length: n }, (_, k) => ({ t: from + k * 0.5, d: 0.5, m: 38, v: 0.15 + 0.6 * k / n }));

export const DRIFT: StudioSong = {
  id: 'drift', name: 'Long Way Out', style: 'Space folk', bpm: 76, steps: total, swing: 0.04, swingUnit: 2,
  reverb: { secs: 2.6, bright: 0.5 }, delay: { steps: 3, fb: 0.35 }, level: 0.78,
  tracks: [
    { name: '12-string', inst: 'rec:steelgtr', vol: 0.4, pan: -0.25, rev: 0.25, notes: part({
      intro: strum(0.55), v1: strum(0.6), v2: strum(0.6), build: strum(0.55), float: strum(0.45), v3: strum(0.6), riff: strum(0.65), out: strum(0.5) }) },
    { name: 'bass', inst: 'rec:ebass', vol: 0.55, lp: 1200, notes: part({ v1: low, v2: low, build: low, float: low, v3: low, riff: low }) },
    { name: 'drums', inst: 'drums', kit: 'acoustic', vol: 0.55, rev: 0.25, notes: [...part({ v2: soft, build: soft, float: soft, v3: fuller, riff: claps }), { t: at.riff, d: 1, m: 0, v: 0.6, dr: 'crash' }] },
    { name: 'stylophone', inst: 'square', vol: 0.09, pan: 0.15, rev: 0.4, dly: 0.25, vib: 10, bright: 0.25, notes: part({
      v1: () => mel(verse1, 0, 0.7), v2: () => mel(verse2, 0, 0.75), v3: () => mel(verse1, 0, 0.75) }) },
    { name: 'strings', inst: 'rec:strings', vol: 0.4, pan: 0.2, rev: 0.5, notes: part({ v2: p => vol(pad(p), 0.6), build: climb, float: pad, v3: p => vol(pad(p), 0.7), riff: () => mel(riffLine, 0, 0.6) }) },
    { name: 'mellotron flute', inst: 'rec:flute', vol: 0.3, pan: -0.1, rev: 0.5, dly: 0.2, notes: part({ float: () => mel(floatTune, 0, 0.6) }) },
    { name: 'timpani', inst: 'rec:timpani', vol: 0.9, rev: 0.5, notes: part({ build: p => roll(len(p) - 2 * BAR, 64) }) },
  ],
};
