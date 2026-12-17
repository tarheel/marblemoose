/*
 * "Dust Mission": an original desert-noir waltz in A minor, in the spirit of Calexico. Three-four time at
 * 150 beats a minute (bars of twelve sixteenths). An upright bass on the downbeats, a nylon guitar strumming
 * beats two and three, brushes, a low twangy baritone guitar with tremolo and a long room for the tune,
 * mariachi trumpets in thirds for the second theme, and an accordion holding the chords underneath.
 */
import type { Ev, StudioSong } from '../engine';
import { bass, comp, drums, form, mel, melLen, prog, voicing, vol, type Span } from '../compose';

const BAR = 12;
const A = prog('Am:12 Am:12 G:12 G:12 F:12 F:12 E7:12 E7:12 Am:12 Am:12 G:12 G:12 F:12 F:12 E7:12 E7:12');
const B = prog('Dm:12 Dm:12 Am:12 Am:12 E7:12 E7:12 Am:12 Am:12 Dm:12 Dm:12 Am:12 Am:12 E7:12 E7:12 Am:12 Am:12');
const INTRO = prog('Am:12 Am:12 E7:12 E7:12 Am:12 Am:12 E7:12 E7:12');
const { total, part } = form([['intro', INTRO], ['a', A], ['b', B], ['a2', A], ['b2', B], ['outro', INTRO]]);

const twang = [
  'A3/8 C4/4', 'E4/12', 'D4/8 B3/4', 'G3/12', 'A3/4 C4/4 F4/4', 'E4/8 D4/4', 'E4/12', 'B3/8 G#3/4',
  'A3/8 C4/4', 'E4/8 A4/4', 'G4/8 F4/4', 'D4/12', 'C4/4 D4/4 F4/4', 'A4/8 G#4/4', 'E4/12', 'r/12',
].join(' ');
const tr1 = ['F5/8 E5/4', 'D5/12', 'E5/8 C5/4', 'A4/12', 'B4/4 C5/4 D5/4', 'E5/8 G#4/4', 'A4/12', 'r/12'].join(' ');
const tr2 = ['D5/8 C5/4', 'A4/12', 'C5/8 A4/4', 'E4/12', 'G#4/4 A4/4 B4/4', 'B4/8 E4/4', 'E4/12', 'r/12'].join(' ');
if (melLen(twang) !== 16 * BAR || melLen(tr1) !== 8 * BAR || melLen(tr2) !== 8 * BAR) throw new Error('desert: lengths');

type F = (p: Span[]) => Ev[];
const oom: F = p => bass(p, '1/4 r/4 5/4 1/4 r/4 5/4@0.6', 33, 0.9);
const pahpah: F = p => comp(p, '....x-..x-..', n => voicing(n, 58, 4), 0.6);
const squeeze: F = p => comp(p, 'x-----------', n => voicing(n, 64, 3), 0.5);
const kit: F = p => drums({ kick: 'x...........', brush: '....1.......', rim: '........3...', shaker: '1.1.1.1.1.1.' }, p.reduce((a, s) => a + s.d, 0));
const tune = (s: string, v: number): F => () => mel(s, 0, v);
const twice = (s: string, v: number): F => () => [...mel(s, 0, v), ...mel(s, 8 * BAR, v * 0.95)];

export const DESERT: StudioSong = {
  id: 'desert', name: 'Dust Mission', style: 'Desert waltz', bpm: 150, steps: total, swing: 0.03, swingUnit: 2,
  reverb: { secs: 2.8, bright: 0.4 }, delay: { steps: 3, fb: 0.3 }, level: 0.774,
  tracks: [
    { name: 'bass', inst: 'rec:upright', vol: 1.4, rev: 0.1, notes: part({ intro: oom, a: oom, b: oom, a2: oom, b2: oom, outro: oom }) },
    { name: 'guitar', inst: 'rec:nylon', vol: 0.45, pan: -0.3, rev: 0.25, notes: part({ intro: pahpah, a: pahpah, b: pahpah, a2: pahpah, b2: pahpah, outro: pahpah }) },
    { name: 'drums', inst: 'drums', kit: 'brush', vol: 0.6, rev: 0.2, notes: part({ a: kit, b: kit, a2: kit, b2: kit }) },
    { name: 'accordion', inst: 'rec:accordion', vol: 0.25, pan: 0.35, rev: 0.35, notes: part({ b: squeeze, a2: p => vol(squeeze(p), 0.8), b2: squeeze }) },
    { name: 'baritone', inst: 'rec:cleangtr', vol: 0.4, pan: 0.15, rev: 0.45, dly: 0.25, trem: 5, notes: part({ a: tune(twang, 0.75), a2: tune(twang, 0.75) }) },
    { name: 'trumpet 1', inst: 'rec:trumpet', vol: 0.2, pan: -0.15, rev: 0.4, vib: 12, notes: part({ b: twice(tr1, 0.7), b2: twice(tr1, 0.75) }) },
    { name: 'trumpet 2', inst: 'rec:trumpet', vol: 0.17, pan: 0.2, rev: 0.4, vib: 12, notes: part({ b: twice(tr2, 0.65), b2: twice(tr2, 0.7) }) },
  ],
};
