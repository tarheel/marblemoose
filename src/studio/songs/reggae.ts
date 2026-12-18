/*
 * "Low Tide": an original roots reggae instrumental in G minor, 90 beats a minute. A steppers beat (kick on
 * every beat, rim on three), a round bass line underneath, a bright clipped guitar skank on two and four, an organ
 * bubble, and a soft accordion (standing in for a melodica) answering now and then. A dub break in the
 * middle drops most of the band and throws the skank into the echo; then a small horn section plays a lazy
 * riff, the bridge comes round again, and the vamp leads home.
 */
import type { Ev, StudioSong } from '../engine';
import { comp, drums, form, mel, melLen, prog, voicing, vol, type Span } from '../compose';

const BAR = 16;
const VAMP = prog('Gm7 Cm7 Gm7 Cm7 Gm7 Cm7 Ebmaj7 D7');
const BRIDGE = prog('Ebmaj7 F Gm7 Gm7 Ebmaj7 F D7 D7');
const INTRO = prog('Gm7 Cm7 Gm7 Cm7');
const { total, part } = form([['intro', INTRO], ['a', VAMP], ['a', VAMP], ['b', BRIDGE], ['dub', VAMP], ['horns', VAMP], ['b', BRIDGE], ['a', VAMP], ['outro', INTRO]]);

// The bass line, two bars (Gm7, Cm7), and the turnaround.
const line = 'G1/6 r/2 G1/2 Bb1/2 D2/2 F2/2 C2/6 r/2 C2/2 Eb2/2 G2/2 Bb1/2';
const turn = 'Eb2/6 r/2 Eb2/2 G2/2 Bb2/2 G2/2 D2/6 r/2 D2/2 F#2/2 A2/2 C3/2';
const bridgeLine = 'Eb2/6 r/2 Bb1/2 Eb2/2 G2/4 F2/6 r/2 C2/2 F2/2 A2/4 G1/6 r/2 G1/2 Bb1/2 D2/4 G2/4 D2/4 Bb1/4 G1/4 ' +
  'Eb2/6 r/2 Bb1/2 Eb2/2 G2/4 F2/6 r/2 C2/2 F2/2 A2/4 D2/6 r/2 D2/2 F#2/2 A2/4 D2/4 C2/4 A1/4 F#1/4';
const melodica = 'r/16 r/8 Bb4/4 C5/4 D5/12 r/4 r/16 r/8 G4/4 Bb4/4 C5/8 Bb4/4 A4/4 G4/16 r/16';
// After the dub break a small horn section (trumpet and trombone an octave apart) plays a lazy two-bar riff.
const hornRiff = ['r/4 D5/4 F5/4 G5/4 Eb5/8 D5/4 C5/4', 'r/4 D5/4 F5/4 G5/4 Eb5/8 D5/4 C5/4', 'r/4 D5/4 F5/4 G5/4 Eb5/8 D5/4 C5/4', 'Bb4/8 G4/8 A4/8 F#4/8'].join(' ');
if (melLen(hornRiff) !== 8 * BAR) throw new Error('reggae: horns');
if (melLen(line) !== 2 * BAR || melLen(turn) !== 2 * BAR || melLen(bridgeLine) !== 8 * BAR || melLen(melodica) !== 8 * BAR) throw new Error('reggae: lengths');

type F = (p: Span[]) => Ev[];
const bassA: F = () => [...mel(line, 0, 0.9), ...mel(line, 2 * BAR, 0.9), ...mel(line, 4 * BAR, 0.9), ...mel(turn, 6 * BAR, 0.9)];
// The classic skank: a bright chord on two and four (a quick double on four), high on the neck, played as a fast
// downstroke (the strings a few milliseconds apart, high to low) and choked off by the hand, a little different each time.
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const strum = (ev: Ev[]): Ev[] => {
  const byHit = new Map<number, Ev[]>();
  for (const e of ev) byHit.set(e.t, [...(byHit.get(e.t) ?? []), e]);
  const out: Ev[] = [];
  for (const [t, hit] of byHit) {
    const late = (rnd() - 0.5) * 0.08, loud = 0.85 + rnd() * 0.25;
    hit.sort((x, y) => y.m - x.m).forEach((e, k) => out.push({ ...e, t: t + late + k * 0.045, d: 0.7, v: e.v * loud * (1 - k * 0.08) }));
  }
  return out;
};
const skank: F = p => strum(comp(p, '....x.......x.x.', n => voicing(n, 72, 4), 0.7));
const bubble: F = p => comp(p, '..o.x.o...o.x.o.', n => voicing(n, 55, 3), 0.5);
const bars = (p: Span[]) => p.reduce((a, s) => a + s.d, 0);
const drop: F = p => drums({ kick: 'x...x...x...x...', rim: '........x.......', hat: 'x.x.x.x.x.x.x.x.', hatOpen: '..............3.' }, bars(p));
const sparse: F = p => drums({ kick: 'x.......x.......', hat: '3...3...3...3...' }, bars(p));

export const REGGAE: StudioSong = {
  id: 'reggae', name: 'Low Tide', style: 'Reggae', bpm: 90, steps: total, swing: 0.16, swingUnit: 2,
  reverb: { secs: 1.6, bright: 0.4 }, delay: { steps: 3, fb: 0.5 }, level: 1.06,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'acoustic', vol: 2.0, rev: 0.12, notes: part({ intro: sparse, a: drop, b: drop, dub: sparse, horns: drop, outro: drop }) },
    { name: 'bass', inst: 'rec:ebass', vol: 0.5, lp: 550, notes: part({ a: bassA, b: () => mel(bridgeLine, 0, 0.9), dub: bassA, horns: bassA, outro: () => mel(line + ' ' + line, 0, 0.9) }) },
    { name: 'skank', inst: 'rec:cleangtr', vol: 0.25, pan: 0.35, rev: 0.35, lp: 6000, notes: part({ intro: skank, a: skank, b: skank, horns: skank, outro: skank }) },
    // The same strokes on a palm-muted guitar underneath, for the percussive 'chk' of the hand stopping the strings.
    { name: 'skank choke', inst: 'rec:mutegtr', vol: 0.3, pan: 0.3, rev: 0.15, notes: part({ intro: skank, a: skank, b: skank, horns: skank, outro: skank }) },
    { name: 'dub skank', inst: 'rec:cleangtr', vol: 0.3, pan: -0.2, rev: 0.4, dly: 0.7, notes: part({ dub: p => skank(p).filter(e => e.t % (4 * BAR) < BAR) }) },
    { name: 'organ', inst: 'rec:organ', vol: 0.6, pan: -0.35, rev: 0.2, notes: part({ a: bubble, b: bubble, horns: bubble, outro: bubble }) },
    { name: 'melodica', inst: 'rec:accordion', vol: 0.16, pan: 0.15, rev: 0.35, dly: 0.3, notes: part({ a: () => mel(melodica, 0, 0.7), b: () => vol(mel(melodica, 0, 0.6), 1) }) },
    { name: 'trumpet', inst: 'rec:trumpet', vol: 0.12, pan: -0.2, rev: 0.35, dly: 0.2, notes: part({ horns: () => mel(hornRiff, 0, 0.7) }) },
    { name: 'trombone', inst: 'rec:trombone', vol: 0.15, pan: 0.2, rev: 0.35, notes: part({ horns: () => mel(hornRiff, 0, 0.7).map(e => ({ ...e, m: e.m - 12 })) }) },
  ],
};
