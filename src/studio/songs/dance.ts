/*
 * "Glitter Floor": an original mid-80s dance pop instrumental in A minor, 120 beats a minute, in the spirit
 * of early Madonna singles: a drum machine with four on the floor, handclaps and cowbell, a pumping octave
 * synth bass, funky muted guitar, FM piano stabs, synth-brass hits, and a bell-like arpeggio. The hooks are
 * riffs passed between the parts; nothing stands in for a singer. After the break, a section in D minor
 * with long synth-string notes, then the groove and the lift again.
 */
import type { Ev, StudioSong } from '../engine';
import { arp, comp, drums, form, mel, melLen, prog, voicing, vol, type Span } from '../compose';

const BAR = 16;
const GROOVE = prog('Am7 Am7 Fmaj7 G Am7 Am7 Fmaj7 G');
const LIFT = prog('Fmaj7 G Em7 Am7 Fmaj7 G Esus4:8 E:8 E');
// A new section after the break: D minor and B-flat under long synth-string notes.
const SOAR = prog('Dm7 Dm7 Am7 Am7 Bbmaj7 Bbmaj7 Esus4 E');
const soar = 'F5/12 A5/4 C6/16 E5/12 G5/4 A5/16 D5/12 F5/4 A5/16 B5/16 G#5/16';
const { total, part } = form([
  ['intro', prog('Am7 Am7 Fmaj7 G')], ['a', GROOVE], ['b', LIFT], ['a', GROOVE], ['b', LIFT], ['brk', prog('Am7 Am7 Fmaj7 G')],
  ['c', SOAR], ['a', GROOVE], ['b', LIFT], ['brk', prog('Am7 Am7 Fmaj7 G')], ['b', LIFT], ['a', GROOVE],
]);

// The pumping bass: octaves in eighths with a pickup, per chord.
const OCT: Record<string, number> = { Am7: 33, Fmaj7: 29, G: 31, Em7: 28, Esus4: 28, E: 28, Dm7: 26, Bbmaj7: 34 };
const pump: F = p => p.flatMap(s => Array.from({ length: s.d / 2 }, (_, i) => ({ t: s.t + i * 2, d: 2, m: OCT[s.name] + (i % 2 ? 12 : 0), v: i % 2 ? 0.7 : 0.9 })));
const riff = 'A4/2 r/2 C5/2 r/2 E5/2 D5/2 C5/2 A4/2 r/4 G4/2 A4/2 C5/4 D5/2 r/2 E5/2 r/2 G5/4 E5/2 D5/2 r/4';
if (melLen(soar) !== 8 * BAR) throw new Error('dance: soar');
if (melLen(riff) !== 3 * BAR) throw new Error('dance: riff');

type F = (p: Span[]) => Ev[];
const len = (p: Span[]) => p.reduce((a, s) => a + s.d, 0);
const floor: F = p => drums({ kick: 'x...x...x...x...', clap: '....x.......x...', hat: '..x...x...x...x.', hatPedal: 'x.3.x.3.x.3.x.3.', cowbell: '......x.......x.' }, len(p));
const brkBeat: F = p => drums({ kick: 'x...x...x...x...', hat: '3.3.3.3.3.3.3.3.' }, len(p), 0, 0.9);
const chops: F = p => comp(p, '..x...x.x.x...x.', n => voicing(n, 64, 3), 0.6);
const stabs: F = p => comp(p, 'x.....x.....x...', n => voicing(n, 69, 4), 0.6);
const hits: F = p => comp(p, 'x-......x-......', n => voicing(n, 64, 4), 0.7);
const bells: F = p => arp(p, [0, 1, 2, 3, 2, 1], 1, n => voicing(n, 76, 4, true), 0.45);
const riffs: F = p => Array.from({ length: Math.floor(len(p) / (4 * BAR)) }, (_, k) => mel(riff, k * 4 * BAR, 0.75)).flat();

export const DANCE: StudioSong = {
  id: 'dance', name: 'Glitter Floor', style: 'Dance pop', bpm: 120, steps: total,
  reverb: { secs: 1.8, bright: 0.6 }, delay: { steps: 3, fb: 0.3 }, level: 0.736,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'linn', vol: 1.0, rev: 0.1, notes: part({ intro: brkBeat, a: floor, b: floor, brk: brkBeat, c: floor }) },
    { name: 'bass', inst: 'synbass', vol: 0.95, notes: part({ intro: pump, a: pump, b: pump, c: pump, brk: p => pump(p).filter(e => e.t % 4 === 0) }) },
    { name: 'guitar', inst: 'rec:mutegtr', vol: 0.4, pan: 0.4, rev: 0.1, notes: part({ a: chops, b: chops, c: chops }) },
    { name: 'fm piano', inst: 'dxpiano', vol: 0.4, pan: -0.3, rev: 0.25, notes: part({ intro: stabs, a: stabs, brk: stabs }) },
    { name: 'brass', inst: 'rec:brass', vol: 0.3, pan: -0.1, rev: 0.25, notes: part({ b: hits }) },
    { name: 'bells', inst: 'arp', vol: 0.25, pan: 0.3, dly: 0.35, rev: 0.25, notes: part({ b: bells, brk: p => vol(bells(p), 0.8), c: p => vol(bells(p), 0.7) }) },
    { name: 'synth strings', inst: 'rec:synthstrings', vol: 0.35, pan: -0.15, rev: 0.4, notes: part({ c: () => mel(soar, 0, 0.7) }) },
    { name: 'riff', inst: 'rec:epiano', vol: 0.22, pan: 0.15, rev: 0.25, dly: 0.2, notes: part({ a: riffs }) },
  ],
};
