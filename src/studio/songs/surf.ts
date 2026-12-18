/*
 * "Sunny Breakers": an original mid-60s California pop instrumental in E, 109 beats a minute, in the spirit of
 * the Beach Boys' studio records: wordless 'ooh' and 'ba-ba' backing voices, a reverb-drenched surf guitar
 * carrying the tune, a harpsichord comping, tambourine, an organ, and
 * a simple bass underneath. Later the harpsichord takes the verse tune over soft voices, the surf guitar has
 * one more verse, and a last chorus leads to the intro's chords.
 */
import type { Ev, StudioSong } from '../engine';
import { arp, bass, comp, drums, form, mel, melLen, prog, voicing, vol, type Span } from '../compose';

const BAR = 16;
const VERSE = prog('E C#m7 A B7 E C#m7 F#m7 B7');
const CHORUS = prog('A B E C#m7 A B E:8 B7:8 E');
const BRIDGE = prog('C#m7 F#7 Bmaj7 G#m7 C#m7 F#7 A B7');
const { total, part } = form([['intro', prog('E A E B7')], ['verse', VERSE], ['chorus', CHORUS], ['verse', VERSE], ['chorus', CHORUS], ['bridge', BRIDGE], ['chorus', CHORUS],
  ['hverse', VERSE], ['verse', VERSE], ['chorus', CHORUS], ['intro', prog('E A E B7')]]);

const tune = ['G#4/6 B4/2 C#5/8', 'E5/6 C#5/2 B4/8', 'A4/4 C#5/4 E5/4 C#5/4', 'B4/12 r/4',
  'G#4/6 B4/2 E5/8', 'G#5/6 E5/2 C#5/8', 'C#5/4 E5/4 A5/4 F#5/4', 'D#5/12 r/4'].join(' ');
const hook = ['C#5/4 E5/4 A5/8', 'F#5/4 A5/4 B5/8', 'G#5/8 E5/8', 'E5/4 C#5/4 G#4/8',
  'A4/4 C#5/4 E5/8', 'F#5/4 D#5/4 B4/8', 'E5/8 F#5/8', 'E5/16'].join(' ');
if (melLen(tune) !== 8 * BAR || melLen(hook) !== 8 * BAR) throw new Error('surf: lengths');

type F = (p: Span[]) => Ev[];
// Wordless backing voices: sustained 'ooh' under the verse, bouncing 'ba-ba' rhythm in the chorus.
const harmonies: F = p => comp(p, 'x-------x-------', n => voicing(n, 64, 4), 0.55);
const baba: F = p => comp(p, 'x-.x-...x-.x-.x.', n => voicing(n, 66, 4), 0.55);
const organ: F = p => comp(p, '..x-..x-..x-..x-', n => voicing(n, 57, 3), 0.5);
const walk: F = p => bass(p, '1/8 5/8', 28, 0.8);
/**
 * Plays a tune the way a surf guitarist would: long notes tremolo-picked in fast sixteenths, a slide up into
 * every third note, some notes doubled an octave down, and short notes clipped so the rhythm bounces.
 */
const surf = (s: string, v: number): F => () => mel(s, 0, v).flatMap((e, i): Ev[] => {
  if (e.d >= 8) return Array.from({ length: e.d }, (_, k) => ({ ...e, t: e.t + k, d: 1, v: e.v * (k % 2 ? 0.62 : 0.8) * (1 - 0.25 * k / e.d), bend: k === 0 ? -2 : undefined }));
  const n: Ev = { ...e, d: e.d >= 4 && i % 2 ? 2 : e.d, bend: i % 3 === 0 ? -2 : e.bend };
  return i % 4 === 1 && n.m - 12 >= 40 ? [n, { ...n, m: n.m - 12, v: n.v * 0.7 }] : [n];
});
const len = (p: Span[]) => p.reduce((a, s) => a + s.d, 0);
const beat: F = p => drums({ kick: 'x.....x.x.......', snare: '....x.......x...', tamb: 'x.x.x.x.x.x.x.x.' }, len(p));
const soft: F = p => drums({ kick: 'x.......x.......', tamb: '....x.......x...' }, len(p), 0, 0.8);

export const SURF: StudioSong = {
  id: 'surf', name: 'Sunny Breakers', style: 'California pop', bpm: 109, steps: total, swing: 0.04, swingUnit: 2,
  reverb: { secs: 2.2, bright: 0.55 }, level: 0.766,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'acoustic', vol: 0.75, rev: 0.2, notes: part({ intro: soft, verse: beat, chorus: beat, bridge: soft, hverse: soft }) },
    { name: 'bass', inst: 'rec:ebass', vol: 0.85, lp: 1800, notes: part({ intro: walk, verse: walk, chorus: walk, bridge: walk, hverse: walk }) },
    { name: 'organ', inst: 'rec:organ', vol: 0.4, pan: -0.4, rev: 0.25, notes: part({ verse: organ, chorus: organ, bridge: organ, hverse: p => vol(organ(p), 0.7) }) },
    { name: 'voices', inst: 'rec:oohs', vol: 0.4, pan: 0.15, rev: 0.4, notes: part({ intro: harmonies, verse: p => vol(harmonies(p), 0.7), chorus: baba, bridge: harmonies, hverse: harmonies }) },
    // The lead is a surf guitar: tremolo picking, slides and octaves, soaked in spring reverb.
    { name: 'surf guitar', inst: 'rec:cleangtr', vol: 0.22, pan: 0.3, rev: 0.6, trem: 6, drive: 0.12,
      notes: part({ verse: surf(tune, 0.75), chorus: surf(hook, 0.75), bridge: p => arp(p, [0, 1, 2, 3], 2, n => voicing(n, 62, 4, true), 0.55) }) },
    { name: 'harpsichord', inst: 'rec:harpsichord', vol: 0.35, pan: -0.25, rev: 0.3, notes: part({ chorus: p => comp(p, '..x...x...x...x.', n => voicing(n, 69, 3), 0.4), verse: p => comp(p, '..x...x...x...x.', n => voicing(n, 69, 3), 0.4), hverse: () => mel(tune, 0, 0.7) }) },
  ],
};
