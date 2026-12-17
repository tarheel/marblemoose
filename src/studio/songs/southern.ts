/*
 * "Long Road South": an original southern rock jam in A, 104 beats a minute, in the spirit of the early-70s
 * Allman Brothers: twin electric guitars playing the theme in harmony (thirds), a Hammond-style organ, a
 * melodic finger bass, two drummers' worth of kit and congas, and a slide guitar answering in the jam.
 */
import type { Ev, StudioSong } from '../engine';
import { bass, comp, drums, form, mel, melLen, prog, shift, voicing, vol, type Span } from '../compose';

const BAR = 16;
const RIFF = prog('A7 G:8 D/F#:8 A7 G:8 D/F#:8');
const THEME = prog('A7 A7 G G D D A7 A7');
const JAM = prog('D D A7 A7 D G A7 A7');
const { total, part } = form([['intro', RIFF], ['theme', THEME], ['jam', JAM], ['theme2', THEME], ['jam2', JAM], ['outro', RIFF]]);

const g1 = ['E5/4 C#5/4 E5/4 F#5/4', 'E5/8 C#5/4 A4/4', 'D5/4 B4/4 D5/4 E5/4', 'D5/8 B4/4 G4/4',
  'F#4/4 A4/4 D5/4 F#5/4', 'E5/8 D5/4 A4/4', 'C#5/4 E5/4 A5/8', 'A5/12 r/4'].join(' ');
const g2 = ['C#5/4 A4/4 C#5/4 D5/4', 'C#5/8 A4/4 F#4/4', 'B4/4 G4/4 B4/4 C#5/4', 'B4/8 G4/4 E4/4',
  'D4/4 F#4/4 B4/4 D5/4', 'C#5/8 B4/4 F#4/4', 'A4/4 C#5/4 F#5/8', 'F#5/12 r/4'].join(' ');
// The slide answers between the organ's phrases: long glides, plenty of space.
const slide = ['r/8 F#5/8', 'A5/12 r/4', 'r/8 E5/4 C#5/4', 'E5/16', 'r/8 D5/4 F#5/4', 'B5/8 A5/8', 'r/4 G5/4 E5/8', 'A5/16'].join(' ');
if (melLen(g1) !== 8 * BAR || melLen(g2) !== 8 * BAR || melLen(slide) !== 8 * BAR) throw new Error('southern: lengths');

type F = (p: Span[]) => Ev[];
const walk: F = p => bass(p, '1/4 3/2 5/2 6/4 5/2 3/2', 33, 0.9);
const riffBass: F = p => bass(p, '1/6 1/2@0.6 8/2 b7/2 5/2 3/2', 33, 0.9);
const organ: F = p => comp(p, 'x-----x-..x-x---', n => voicing(n, 60, 4), 0.55);
const chops: F = p => comp(p, '..x...x...x...xx', n => voicing(n, 64, 3), 0.55);
const bars = (p: Span[]) => p.reduce((a, s) => a + s.d, 0) / BAR;
const kit: F = p => [
  ...drums({ kick: 'x.....x.x.......', snare: '....x.......x..3', hat: 'x.x.x.x.x.x.x.x.' }, (bars(p) - 1) * BAR),
  ...shift(drums({ kick: 'x.......', snare: '....x.3.x3x3xxxx', tomLo: '............x.x.' }, BAR), (bars(p) - 1) * BAR),
];
const congas: F = p => drums({ congaHi: '..x...xx..x...x.', congaLo: 'x.......x..x....' }, bars(p) * BAR, 0, 0.7);
const crash = (t: number) => ({ t, d: 1, m: 0, v: 0.6, dr: 'crash' as const });

export const SOUTHERN: StudioSong = {
  id: 'southern', name: 'Long Road South', style: 'Southern rock', bpm: 104, steps: total, swing: 0.06, swingUnit: 2,
  reverb: { secs: 1.8, bright: 0.5 }, delay: { steps: 3, fb: 0.25 }, level: 0.499,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'acoustic', vol: 0.85, rev: 0.15,
      notes: [...part({ intro: kit, theme: kit, jam: kit, theme2: kit, jam2: kit, outro: kit }), crash(0)] },
    { name: 'congas', inst: 'drums', kit: 'acoustic', vol: 0.9, pan: 0.4, rev: 0.2, notes: part({ jam: congas, jam2: congas }) },
    { name: 'bass', inst: 'rec:ebass', vol: 1.3, lp: 2200, notes: part({ intro: riffBass, theme: walk, jam: walk, theme2: walk, jam2: walk, outro: riffBass }) },
    { name: 'organ', inst: 'rec:organ', vol: 0.3, pan: -0.35, rev: 0.25, chorus: 0.6, notes: part({ intro: organ, theme: organ, jam: organ, theme2: organ, jam2: organ, outro: organ }) },
    { name: 'rhythm', inst: 'rec:cleangtr', vol: 0.35, pan: 0.45, rev: 0.15, drive: 0.25, notes: part({ intro: chops, jam: chops, jam2: chops, outro: chops }) },
    { name: 'guitar 1', inst: 'rec:drivegtr', vol: 0.3, pan: -0.2, rev: 0.25, vib: 14, notes: part({ theme: () => mel(g1, 0, 0.75), theme2: () => mel(g1, 0, 0.8) }) },
    { name: 'guitar 2', inst: 'rec:drivegtr', vol: 0.27, pan: 0.25, rev: 0.25, vib: 14, notes: part({ theme: () => mel(g2, 0, 0.75), theme2: () => mel(g2, 0, 0.8) }) },
    { name: 'slide', inst: 'rec:drivegtr', vol: 0.22, pan: 0.1, rev: 0.4, dly: 0.3, glide: 0.12, vib: 20,
      notes: part({ jam: () => mel(slide, 0, 0.7), jam2: () => vol(mel(slide, 0, 0.75), 1) }) },
  ],
};
