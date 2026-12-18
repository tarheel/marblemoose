/*
 * "First Snow": an original wintry waltz in C, 96 beats a minute in three (bars of twelve sixteenths).
 * Wintry without being a carol: a celesta and glockenspiel sparkle over warm strings, a harp turns the
 * chords over, pizzicato bass on the downbeats, sleigh bells shaking softly, and a French horn holding
 * long notes in the middle section. After the tune comes back, a clarinet sings a section in A minor, and
 * the tune returns once more.
 */
import type { Ev, StudioSong } from '../engine';
import { arp, bass, comp, drums, form, mel, melLen, prog, up, voicing, vol, type Span } from '../compose';

const BAR = 12;
const p12 = (s: string) => prog(s.split(' ').map(c => c + ':12').join(' '));
const A = p12('Cmaj7 Am7 Dm7 G7 Em7 A7 Dm7 G7 Cmaj7 Am7 Fmaj7 E7 Am7 D7 Dm7 G7');
const B = p12('Fmaj7 Fmaj7 Em7 Em7 Dm7 G7 Cmaj7 Cmaj7 Fmaj7 Fm6 Em7 A7 Dm7 G7 C C');
// A middle section in A minor, the tune on a clarinet, before the last time through A.
const C = p12('Am Am Dm Dm G7 G7 Cmaj7 E7 Am Am Dm Dm Fmaj7 E7 Dm7 G7');
const { total, part } = form([['intro', p12('Cmaj7 Am7 Dm7 G7')], ['a', A], ['b', B], ['a', A], ['c', C], ['a', A], ['outro', p12('Cmaj7 Fmaj7 Cmaj7 Cmaj7')]]);

const tune = ['E5/8 G5/4', 'C6/12', 'A5/8 F5/4', 'D5/12', 'G5/8 E5/4', 'C#5/12', 'F5/4 E5/4 D5/4', 'B4/12',
  'E5/8 G5/4', 'C6/8 B5/4', 'A5/4 C6/4 A5/4', 'G#5/12', 'A5/8 F#5/4', 'C5/12', 'D5/4 E5/4 F5/4', 'D5/12'].join(' ');
const horn = ['A3/24', 'G3/24', 'F3/12 G3/12', 'E3/24', 'A3/24', 'Ab3/24', 'G3/12 A3/12', 'G3/12 E3/12'].join(' ');
const minor = ['E5/8 A5/4', 'C6/12', 'F5/8 A5/4', 'D6/12', 'B5/8 G5/4', 'F5/4 D5/4 B4/4', 'C5/8 E5/4', 'G#5/12', 'A5/8 C6/4', 'E6/12', 'D6/8 A5/4', 'F5/12', 'E5/8 C5/4', 'B4/8 G#4/4', 'A4/4 C5/4 F5/4', 'D5/12'].join(' ');
if (melLen(minor) !== 16 * BAR || melLen(tune) !== 16 * BAR || melLen(horn) !== 16 * BAR) throw new Error('snow: lengths');

type F = (p: Span[]) => Ev[];
const len = (p: Span[]) => p.reduce((a, s) => a + s.d, 0);
const strings: F = p => comp(p, 'x-----------', n => voicing(n, 60, 4), 0.55);
const harp: F = p => arp(p, [0, 1, 2, 3, 2, 1], 2, n => voicing(n, 60, 4, true), 0.5, 6);
const pizz: F = p => bass(p, '1/4 r/4 5/4', 36, 0.8);
const bells: F = p => drums({ jingle: '5...3...3...' }, len(p));
const sparkle: F = p => arp(p, [3, 2, 1, 0], 3, n => voicing(n, 84, 4), 0.35, 3).filter((_, i) => i % 4 < 2);
const twinkle = (v: number): F => () => mel(tune, 0, v);

export const SNOW: StudioSong = {
  id: 'snow', name: 'First Snow', style: 'Winter waltz', bpm: 96, steps: total,
  reverb: { secs: 3.2, bright: 0.6 }, level: 0.628,
  tracks: [
    { name: 'strings', inst: 'rec:strings', vol: 0.5, pan: -0.2, rev: 0.45, notes: part({ intro: strings, a: strings, b: strings, c: p => vol(strings(p), 0.9), outro: strings }) },
    { name: 'harp', inst: 'rec:harp', vol: 0.6, pan: 0.3, rev: 0.4, notes: part({ intro: harp, a: harp, b: p => vol(harp(p), 0.8), c: harp, outro: harp }) },
    { name: 'bass', inst: 'rec:pizzicato', vol: 1.1, rev: 0.2, notes: part({ a: pizz, b: pizz, c: pizz, outro: pizz }) },
    { name: 'sleigh bells', inst: 'drums', kit: 'acoustic', vol: 1.2, pan: 0.2, rev: 0.3, notes: part({ a: bells, b: bells, c: p => vol(bells(p), 0.7) }) },
    { name: 'celesta', inst: 'rec:celesta', vol: 0.32, pan: 0.1, rev: 0.45, notes: part({ a: twinkle(0.7), outro: p => sparkle(p) }) },
    { name: 'glock', inst: 'rec:glock', vol: 0.4, pan: -0.1, rev: 0.5, notes: part({ a: () => up(mel(tune, 0, 0.5), 12).filter((_, i) => i % 3 === 0), b: sparkle, c: p => vol(sparkle(p), 0.8) }) },
    { name: 'clarinet', inst: 'rec:clarinet', vol: 0.22, pan: 0.15, rev: 0.45, notes: part({ c: () => mel(minor, 0, 0.65) }) },
    { name: 'horn', inst: 'rec:horn', vol: 0.3, pan: -0.25, rev: 0.45, notes: part({ b: () => up(mel(horn, 0, 0.6), 12) }) },
  ],
};
