/*
 * "Long Road South": an original bright southern rock instrumental in D, 105 beats a minute, in the spirit of
 * the Allman Brothers' sunny, galloping instrumentals. An acoustic guitar drives a galloping strum, the drums
 * gallop with it, twin electric guitars (plucked, through a driven amp, with bends) play the theme in harmony, a two-handed piano takes the middle sections (rolling left hand, runs and two-note chords in the right), and an
 * organ fills in. The bass stays simple, underneath. Later a jam over new chords: one guitar solos, then both
 * play it in harmony, the piano rides once more, and the theme comes home.
 */
import type { Ev, StudioSong } from '../engine';
import { bass, comp, drums, form, mel, melLen, prog, shift, voicing, type Span } from '../compose';

const BAR = 16;
const THEME = prog('D C G D D C G A');
const RIDE = prog('Bm A G D Em G A A');
const JAM = prog('G D A A G D E7 A');
const { total, part } = form([['intro', prog('D C G A')], ['theme', THEME], ['ride', RIDE], ['theme', THEME], ['ride2', RIDE],
  ['jam', JAM], ['jam2', JAM], ['ride', RIDE], ['theme', THEME], ['outro', prog('D C G D')]]);

const g1 = ['F#5/4 A5/4 B5/2 A5/2 F#5/4^-1', 'E5/4 G5/4 E5/4 C5/4', 'D5/6^-2 B4/2 G4/8', 'A4/4 D5/4 F#5/8^-2',
  'F#5/4 A5/4 B5/2 D6/2 B5/4', 'C6/4 B5/4 G5/4 E5/4', 'D5/4 G5/4 B5/8', 'A5/12 r/4'].join(' ');
const g2 = ['D5/4 F#5/4 G5/2 F#5/2 D5/4^-2', 'C5/4 E5/4 C5/4 G4/4', 'B4/6^-1 G4/2 D4/8', 'F#4/4 A4/4 D5/8^-2',
  'D5/4 F#5/4 G5/2 B5/2 G5/4', 'A5/4 G5/4 E5/4 C5/4', 'B4/4 D5/4 G5/8', 'E5/12 r/4'].join(' ');
// The piano's right hand in the middle sections: bluesy runs with little turns and walk-ups between phrases.
const keys = [
  'r/2 F#5/2 D5/2 B4/2 D5/4 F#5/1 G5/1 F#5/1 D5/1', 'E5/2 C#5/2 A4/4 C#5/2 E5/2 A5/2 G5/1 E5/1',
  'r/2 B4/2 D5/2 G5/2 B5/4 A5/1 G5/1 E5/1 D5/1', 'F#5/2 E5/2 D5/4 A4/4 B4/1 C5/1 C#5/1 D5/1',
  'r/2 G5/2 E5/2 B4/2 E5/4 G5/2 F#5/1 E5/1', 'B5/4 A5/2 G5/2 D5/4 B4/1 D5/1 E5/1 G5/1',
  'C#5/2 E5/2 A5/4 G5/2 F#5/2 E5/2 C5/1 C#5/1', 'E5/1 F#5/1 E5/1 C#5/1 A4/4 r/8',
].join(' ');
const jam = ['B4/4 D5/4 G5/4 A5/2 B5/2', 'A5/6^-2 F#5/2 D5/8', 'E5/4 A5/4 C#6/4 B5/4', 'A5/12 r/4', 'D6/4^-2 B5/4 G5/4 B5/4', 'A5/8 F#5/4 A5/4', 'G#5/4 B5/4 D6/4 B5/4', 'C#6/12 r/4'].join(' ');
if ([g1, g2, keys, jam].some(s => melLen(s) !== 8 * BAR)) throw new Error('southern: lengths');

type F = (p: Span[]) => Ev[];
const len = (p: Span[]) => p.reduce((a, s) => a + s.d, 0);
const gallop: F = p => comp(p, 'x.xxx.xxx.xxx.xx', n => voicing(n, 60, 5, true), 0.5);
const organ: F = p => comp(p, 'x---------------', n => voicing(n, 62, 3), 0.45);
const D_MAJOR = [2, 4, 6, 7, 9, 11, 1];
/** The scale note two steps below (a third under), for two-note chords in the right hand. */
const thirdBelow = (m: number) => { for (let k = 3; k <= 4; k++) if (D_MAJOR.includes((m - k + 120) % 12)) return m - k; return m - 3; };
/** Dresses a right-hand line: two-note chords on held notes, octaves on the first note of each bar, a grace note into some. */
const fancy = (ev: Ev[]): Ev[] => ev.flatMap((e, i) => {
  const out: Ev[] = [e];
  if (e.d >= 4) out.push({ ...e, m: thirdBelow(e.m), v: e.v * 0.8 });
  if (e.t % BAR === 0 || (e.t % BAR === 2 && ev[i - 1]?.t !== e.t - 2)) out.push({ ...e, m: e.m - 12, v: e.v * 0.75 });
  if (e.d >= 4 && i % 3 === 0 && e.t >= 1) out.push({ ...e, t: e.t - 0.5, d: 0.5, m: e.m - 1, v: e.v * 0.55 });
  return out;
});
/** Left hand: a rolling root, fifth, octave, fifth in eighths. */
const rolling: F = p => bass(p, '1/2 5/2 8/2 5/2', 38, 0.5);
/** Under the theme: octave bass on the beats and pushed chords in the right hand. */
const pianoComp: F = p => [...bass(p, '1/4@0.5 r/4 5/4@0.4 r/4', 38, 0.5), ...comp(p, '..x...x.x.x...x.', n => voicing(n, 64, 4), 0.42)];
const simple: F = p => bass(p, '1/8 5/8', 38, 0.75);
const kit: F = p => {
  const n = len(p);
  return [
    ...drums({ kick: 'x.x...x.x.x...x.', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx' }, n - BAR),
    ...shift(drums({ kick: 'x.x.....', snare: '....x.33', tomHi: '........x.x.....', tomLo: '............x.x.' }, BAR), n - BAR),
  ];
};
const crash = (t: number) => ({ t, d: 1, m: 0, v: 0.55, dr: 'crash' as const });

export const SOUTHERN: StudioSong = {
  id: 'southern', name: 'Long Road South', style: 'Southern rock', bpm: 105, steps: total, swing: 0.03, swingUnit: 2,
  reverb: { secs: 1.6, bright: 0.55 }, delay: { steps: 3, fb: 0.2 }, level: 0.641,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'acoustic', vol: 0.75, rev: 0.15, notes: [...part({ intro: kit, theme: kit, ride: kit, ride2: kit, jam: kit, jam2: kit, outro: kit }), crash(0)] },
    { name: 'acoustic', inst: 'rec:steelgtr', vol: 0.45, pan: -0.35, rev: 0.15, notes: part({ intro: gallop, theme: gallop, ride: gallop, ride2: gallop, jam: gallop, jam2: gallop, outro: gallop }) },
    { name: 'bass', inst: 'rec:ebass', vol: 0.8, lp: 1600, notes: part({ intro: simple, theme: simple, ride: simple, ride2: simple, jam: simple, jam2: simple, outro: simple }) },
    { name: 'organ', inst: 'rec:organ', vol: 0.18, pan: 0.35, rev: 0.25, chorus: 0.5, notes: part({ theme: organ, ride2: organ, jam: organ, jam2: organ }) },
    { name: 'piano', inst: 'rec:piano', vol: 0.4, pan: 0.2, rev: 0.2,
      notes: part({ ride: p => [...fancy(mel(keys, 0, 0.62)), ...rolling(p)], ride2: p => [...fancy(mel(keys, 0, 0.68)), ...rolling(p)], theme: pianoComp, jam: pianoComp, jam2: pianoComp, outro: pianoComp }) },
    { name: 'guitar 1', inst: 'rec:cleangtr', vol: 0.028, pan: -0.3, rev: 0.25, drive: 0.55, lp: 5000, vib: 16, notes: part({ theme: () => mel(g1, 0, 0.75), jam: () => mel(jam, 0, 0.75), jam2: () => mel(jam, 0, 0.75) }) },
    { name: 'guitar 2', inst: 'rec:cleangtr', vol: 0.025, pan: 0.35, rev: 0.25, drive: 0.55, lp: 4600, vib: 16, notes: part({ theme: () => mel(g2, 0, 0.72), jam2: () => mel(jam, 0, 0.72).map(e => ({ ...e, m: thirdBelow(e.m) })) }) },
  ],
};
