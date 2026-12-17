/*
 * "Static Sky": original 90s alternative guitar rock in E flat, 132 beats a minute, in the spirit of the
 * Smashing Pumpkins: quiet verses of clean arpeggios, then a wall of fuzz (two distorted guitars, one each
 * side) for the chorus, a singing overdriven lead guitar carrying the tune, pounding drums with crashes, and
 * a fuzz riff to open and close.
 */
import type { Ev, StudioSong } from '../engine';
import { arp, bassNote, drums, mel, melLen, prog, progLen, seq, shift, voicing, vol, type Span } from '../compose';

const BAR = 16;
const RIFF = prog('Eb5 Bb5 C5 Ab5');
const VERSE = prog('Eb Bb/D Cm Ab Eb Bb/D Cm Ab');
const CHORUS = prog('Ab5 Bb5 C5 Bb5 Ab5 Bb5 Eb5 Eb5');

const riff = [
  'Eb4/2 Bb3/2 Eb4/2 F4/2 G4/4 F4/2 Eb4/2', 'D4/2 Bb3/2 D4/2 F4/2 Bb4/4 Ab4/2 F4/2',
  'C4/2 G3/2 C4/2 Eb4/2 G4/4 F4/2 Eb4/2', 'Ab3/2 C4/2 Eb4/2 F4/2 G4/8',
].join(' ');
const verse = [
  'G4/6 F4/2 Eb4/4 Bb3/4', 'D4/6 Eb4/2 F4/8', 'G4/6 Ab4/2 G4/4 Eb4/4', 'C4/12 r/4',
  'G4/6 Bb4/2 C5/4 Bb4/4', 'F4/6 G4/2 Bb4/8', 'Eb5/4 D5/4 C5/4 G4/4', 'Ab4/8 G4/4 F4/4',
].join(' ');
const chorus = [
  'Eb5/4 C5/4 Eb5/4 F5/4', 'D5/8 Bb4/8^-2', 'G5/6 F5/2 Eb5/4 C5/4', 'D5/12 r/4',
  'Eb5/4 C5/4 Eb5/4 Ab5/4^-2', 'G5/4 F5/4 D5/8', 'Eb5/16', 'r/16',
].join(' ');
if (melLen(riff) !== 4 * BAR || melLen(verse) !== 8 * BAR || melLen(chorus) !== 8 * BAR) throw new Error('grunge: tune lengths');

/** Power chords: root, fifth and octave, low on the neck, re-picked in eighths. */
const power = (p: Span[], pattern = 'x-x-x-x-x-x-x-x-', v = 0.85): Ev[] => {
  const out: Ev[] = [];
  for (const s of p) {
    const r = bassNote(s.name, 39);
    for (let i = 0; i < s.d; i++) if (pattern[i % pattern.length] === 'x') for (const m of [r, r + 7, r + 12]) out.push({ t: s.t + i, d: 2, m, v: v * (i % 4 === 0 ? 1 : 0.85) });
  }
  return out;
};
const clean = (p: Span[]) => arp(p, [0, 1, 2, 3, 2, 1, 2, 3], 2, n => voicing(n, 64, 4, true), 0.6, 3);
const roots = (p: Span[], step: number, v = 0.85): Ev[] => p.flatMap(s => Array.from({ length: s.d / step }, (_, i) => ({ t: s.t + i * step, d: step, m: bassNote(s.name, 28), v: v * (i % 2 ? 0.8 : 1) })));
const verseBeat = (bars: number) => drums({ kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x.5.x.5.x.5.x.5.' }, bars * BAR, 0, 0.75);
const loudBeat = (bars: number) => [
  ...drums({ kick: 'x.x...x.x.x...x.', snare: '....x.......x...', hatOpen: '..x...x...x...x.', hat: 'x...x...x...x...', crash: 'x' + '.'.repeat(31) }, (bars - 1) * BAR),
  ...shift(drums({ kick: 'x...............', snare: '....x.x.xxxxxxxx', tomHi: '........x.x.....', tomLo: '............x.x.' }, BAR), (bars - 1) * BAR),
];

const L = { riff: progLen(RIFF), verse: progLen(VERSE), chorus: progLen(CHORUS) };
const at = { v1: L.riff, c1: L.riff + L.verse, v2: L.riff + L.verse + L.chorus, c2: L.riff + 2 * L.verse + L.chorus, out: L.riff + 2 * L.verse + 2 * L.chorus };
const total = at.out + L.riff;
type F = (p: Span[]) => Ev[];
const each = (fr: F, fv: F, fc: F) => seq([fr(RIFF), L.riff], [fv(VERSE), L.verse], [fc(CHORUS), L.chorus], [fv(VERSE), L.verse], [fc(CHORUS), L.chorus], [fr(RIFF), L.riff]);
const none: F = () => [];

export const GRUNGE: StudioSong = {
  id: 'grunge', name: 'Static Sky', style: '90s guitar rock', bpm: 132, steps: total,
  reverb: { secs: 1.6, bright: 0.5 }, level: 0.412,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'rock', vol: 0.6, rev: 0.15,
      notes: seq([loudBeat(4), L.riff], [verseBeat(8), L.verse], [loudBeat(8), L.chorus], [verseBeat(8), L.verse], [loudBeat(8), L.chorus], [loudBeat(4), L.riff]) },
    { name: 'bass', inst: 'rec:ebass', vol: 1.0, lp: 2500, notes: each(p => roots(p, 2), p => roots(p, 8, 0.75), p => roots(p, 2)) },
    { name: 'fuzz left', inst: 'rec:distgtr', vol: 0.28, pan: -0.7, rev: 0.12, notes: each(p => power(p), none, p => power(p)) },
    { name: 'fuzz right', inst: 'rec:distgtr', vol: 0.28, pan: 0.7, rev: 0.12, notes: each(p => vol(power(p), 0.95), none, p => vol(power(p, 'x-x-x-x-x-x-xxx-'), 0.95)) },
    { name: 'clean', inst: 'rec:cleangtr', vol: 0.5, pan: 0.35, rev: 0.3, chorus: 0.5, dly: 0.2, notes: each(none, clean, none) },
    { name: 'lead', inst: 'rec:drivegtr', vol: 0.6, pan: 0, rev: 0.3, dly: 0.25, vib: 18,
      notes: [...mel(riff, 0, 0.85), ...shift(mel(verse, 0, 0.6), at.v1), ...shift(mel(chorus, 0, 0.9), at.c1), ...shift(mel(verse, 0, 0.65), at.v2), ...shift(mel(chorus, 0, 0.95), at.c2), ...shift(mel(riff, 0, 0.85), at.out)] },
  ],
};
