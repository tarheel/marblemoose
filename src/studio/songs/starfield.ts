/*
 * "Starfield": an original slow space-rock instrumental in E minor, 92 beats a minute, in the spirit of 70s
 * sequencer records: a deep synth bass pulsing in sixteenths, a shimmering arpeggio through a long echo,
 * pads that change colour from section to section (halo, warm analog, synth strings, a choir once), plucked notes falling into the delay, and a heartbeat kick that
 * grows into a steady beat and falls away again, so the end leads back to the start. Late on, a deep-space
 * section in A minor where a wavering theremin sings over the halo pad.
 */
import type { Ev, StudioSong } from '../engine';
import { arp, comp, drums, form, mel, melLen, prog, voicing, vol, type Span } from '../compose';

const BAR = 16;
const DRIFT = prog('Em9 Em9 Cmaj7 Cmaj7 Am9 Am9 Bm7 Bm7');
const RISE = prog('Cmaj7 D Em9 Em9 Cmaj7 D Bsus4 B7');
// Deep space: down to A minor and F, the sequencer at half speed, and a wavering theremin line.
const SPACE = prog('Am9 Am9 Fmaj7 Fmaj7 Em9 Em9 Cmaj7 B7');
const { total, part } = form([['open', prog('Em9 Em9 Cmaj7 Cmaj7')], ['drift', DRIFT], ['rise', RISE], ['drift2', DRIFT], ['rise', RISE],
  ['space', SPACE], ['space2', SPACE], ['drift', DRIFT], ['close', prog('Em9 Em9 Cmaj7 Cmaj7')]]);
const theremin = 'E5/16 C5/8 B4/8 A5/16 G5/8 E5/8 G5/16 F#5/8 B5/8 E5/16 D#5/16';

const falling = ['B5/4 r/12', 'r/16', 'G5/4 E5/4 r/8', 'r/16', 'E5/4 r/12', 'C5/4 r/12', 'D5/4 F#5/4 r/8', 'r/16'].join(' ');
if (melLen(theremin) !== 8 * BAR) throw new Error('starfield: theremin');
if (melLen(falling) !== 8 * BAR) throw new Error('starfield: lengths');

type F = (p: Span[]) => Ev[];
const len = (p: Span[]) => p.reduce((a, s) => a + s.d, 0);
const ROOT: Record<string, number> = { Em9: 28, Cmaj7: 36, Am9: 33, Bm7: 35, D: 38, Bsus4: 35, B7: 35, Fmaj7: 29 };
const slow: F = p => pulse(p).filter(e => e.t % 2 === 0).map(e => ({ ...e, d: 2 }));
/** The sequencer bass: root, root, octave, fifth in sixteenths, accents moving. */
const pulse: F = p => p.flatMap(s => Array.from({ length: s.d }, (_, i) => ({ t: s.t + i, d: 1, m: ROOT[s.name] + [0, 0, 12, 7][i % 4], v: [0.95, 0.55, 0.7, 0.6][i % 4] })));
const shimmer: F = p => arp(p, [0, 2, 1, 3, 2, 4, 3, 1], 1, n => voicing(n, 67, 4, true), 0.45);
const choir: F = p => comp(p, 'x-------------------------------', n => voicing(n, 60, 3), 0.5);
const strings: F = p => comp(p, 'x---------------', n => voicing(n, 52, 3), 0.5);
const heart: F = p => drums({ kick: 'x..x............' }, len(p), 0, 0.7);
const beat: F = p => drums({ kick: 'x.......x.......', snare: '........x.......', hat: '..3...3...3...3.' }, len(p), 0, 0.85);

export const STARFIELD: StudioSong = {
  id: 'starfield', name: 'Starfield', style: 'Space synths', bpm: 92, steps: total,
  reverb: { secs: 4, bright: 0.5 }, delay: { steps: 3, fb: 0.5 }, level: 0.944,
  tracks: [
    { name: 'bass', inst: 'moog', vol: 0.45, lp: 900, notes: part({ drift: pulse, rise: pulse, drift2: pulse, space: slow, space2: pulse }) },
    { name: 'sequence', inst: 'arp', vol: 0.3, pan: -0.3, dly: 0.5, rev: 0.35, notes: part({ open: shimmer, drift: p => vol(shimmer(p), 0.8), rise: shimmer, drift2: p => vol(shimmer(p), 0.8), space: p => vol(shimmer(p), 0.6), space2: p => vol(shimmer(p), 0.8), close: shimmer }) },
    // Each section gets its own pad, so the colour keeps changing: a halo pad opens and closes, a warm analog pad
    // under the drifts, synth strings for the rise, and the choir only once, in the second drift.
    { name: 'halo', inst: 'rec:halopad', vol: 0.6, pan: 0.1, rev: 0.5, notes: part({ open: choir, space: choir, space2: choir, close: choir }) },
    { name: 'warm pad', inst: 'rec:warmpad', vol: 0.6, pan: -0.1, rev: 0.45, notes: part({ drift: choir }) },
    { name: 'synth strings', inst: 'rec:synthstrings', vol: 0.3, pan: -0.15, rev: 0.45, notes: part({ rise: strings }) },
    { name: 'choir', inst: 'rec:choir', vol: 0.35, pan: 0.15, rev: 0.6, notes: part({ drift2: choir }) },
    { name: 'theremin', inst: 'sine', vol: 0.03, pan: 0.05, rev: 0.5, dly: 0.35, vib: 38, glide: 0.08, notes: part({ space: () => mel(theremin, 0, 0.75), space2: () => mel(theremin, 0, 0.8) }) },
    { name: 'drops', inst: 'pluck', vol: 0.3, pan: 0.35, dly: 0.6, rev: 0.4, notes: part({ drift: () => mel(falling, 0, 0.6), drift2: () => mel(falling, 0, 0.65) }) },
    { name: 'drums', inst: 'drums', kit: 'rock', vol: 0.9, rev: 0.45, notes: part({ open: heart, drift: heart, rise: beat, drift2: beat, space: heart, space2: beat, close: heart }) },
  ],
};
