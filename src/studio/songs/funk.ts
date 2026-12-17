/*
 * "Cosmic Roller": original acid-jazz funk in E dorian, 116 beats a minute: disco four-on-the-floor with
 * open hats and tambourine, a busy finger bass, wah clavinet and muted guitar chops, electric piano,
 * string stabs and swells, and a gliding synth lead singing the tune.
 */
import type { StudioSong } from '../engine';
import { bass, comp, drums, mel, melLen, prog, progLen, seq, shift, voicing, up, type Span } from '../compose';

const BAR = 16;
const VERSE = prog('Em9:8 A13:8 Em9:8 A13:8 Em9:8 A13:8 Em9:8 A13:8 Em9:8 A13:8 Em9:8 A13:8 Em9:8 A13:8 Em9:8 A13:8');
const CHORUS = prog('Cmaj7 Bm7 Am9 D13 Gmaj7 F#m7 B7#9 B7#9');
const INTRO = prog('Em9:8 A13:8 Em9:8 A13:8 Em9:8 A13:8 Em9:8 A13:8');

const verse = [
  'r/2 B4/2 D5/2 E5/2 r/2 D5/1 E5/1 G5/4', 'F#5/3 E5/1 D5/2 B4/2 r/8',
  'r/2 B4/2 D5/2 E5/2 r/2 G5/1 A5/1 B5/4', 'A5/3 G5/1 F#5/2 E5/2 r/4 D5/2 E5/2',
  'G5/4 F#5/2 E5/2 D5/4 B4/4', 'C#5/6 D5/2 E5/8',
  'r/2 E5/2 G5/2 A5/2 B5/2 A5/2 G5/2 E5/2', 'F#5/12 r/4',
].join(' ');
const chorus = [
  'E5/4 G5/4 B5/6 A5/2', 'F#5/8 D5/4 B4/4', 'C5/4 E5/4 G5/4 B5/4', 'A5/6 F#5/2 B5/8',
  'B5/4 D6/4 F#5/8', 'A5/6 E5/2 C#5/8', 'D#5/4 F#5/4 A5/4 D6/4', 'B5/8 A5/4 F#5/4',
].join(' ');
if (melLen(verse) !== 8 * BAR || melLen(chorus) !== 8 * BAR) throw new Error('funk: tune lengths');

const vBass = (p: Span[]) => bass(p, '1/2 r/1 8/1@0.6 1/1@0.5 r/1 5/1 b7/1', 28, 0.85);
const cBass = (p: Span[]) => bass(p, '1/2 r/1 8/1@0.6 r/2 1/1@0.5 5/1 7/2 8/2 5/1 3/1 2/1 r/1', 28, 0.85);
const clav = (p: Span[]) => comp(p, 'x.ox.o.xo.x.o.xo', n => voicing(n, 64, 3), 0.6);
const chops = (p: Span[]) => comp(p, '..x...x...x...x.', n => voicing(n, 69, 2), 0.7);
const keys = (p: Span[]) => comp(p, 'x--.......x-.x--', n => voicing(n, 62, 4), 0.5);
const stabs = (p: Span[]) => comp(p, '......x.x.......', n => voicing(n, 72, 3), 0.75);
const swell = (p: Span[]) => comp(p, 'x---------------', n => voicing(n, 67, 3), 0.55);
const beat = (bars: number, ghost = true) => drums({
  kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x5.5x5.5x5.5x5.5', hatOpen: '..x...x...x...x.', tamb: '3.5.3.5.3.5.3.5x',
  ...(ghost ? { ghost: '.......3.3....3.' } : {}),
}, bars * BAR);
const crash = (t: number) => ({ t, d: 1, m: 0, v: 0.8, dr: 'crash' as const });

const L = { intro: progLen(INTRO), verse: progLen(VERSE), chorus: progLen(CHORUS) };
const at = { v1: L.intro, c1: L.intro + L.verse, v2: L.intro + L.verse + L.chorus, c2: L.intro + 2 * L.verse + L.chorus };
const total = at.c2 + L.chorus;
const each = (fi: Ev4, fv: Ev4, fc: Ev4) => seq([fi(INTRO), L.intro], [fv(VERSE), L.verse], [fc(CHORUS), L.chorus], [fv(VERSE), L.verse], [fc(CHORUS), L.chorus]);
type Ev4 = (p: Span[]) => ReturnType<typeof clav>;
const none: Ev4 = () => [];

export const FUNK: StudioSong = {
  id: 'funk', name: 'Cosmic Roller', style: 'Acid jazz funk', bpm: 116, steps: total, swing: 0.05, swingUnit: 2,
  reverb: { secs: 1.6, bright: 0.55 }, delay: { steps: 3, fb: 0.3 }, level: 0.343,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'disco', vol: 0.6, rev: 0.08,
      notes: [...seq([drums({ hat: 'x5.5x5.5x5.5x5.5', kick: 'x...x...x...x...' }, L.intro), L.intro], [beat(8), L.verse], [beat(8), L.chorus], [beat(8), L.verse], [beat(8), L.chorus]), crash(at.v1), crash(at.c1), crash(at.v2), crash(at.c2)] },
    { name: 'bass', inst: 'fingerbass', vol: 0.8, notes: each(vBass, vBass, cBass) },
    { name: 'clav', inst: 'clav', vol: 0.35, pan: -0.35, wah: 8, notes: each(none, clav, none) },
    { name: 'guitar', inst: 'mute', vol: 0.4, pan: 0.45, wah: 4, rev: 0.1, notes: each(chops, chops, chops) },
    { name: 'keys', inst: 'rhodes', vol: 0.4, pan: -0.15, rev: 0.2, trem: 5, notes: each(none, keys, keys) },
    { name: 'strings', inst: 'strings', vol: 0.22, pan: 0.2, rev: 0.4, chorus: 0.3, notes: each(swell, none, swell) },
    { name: 'stabs', inst: 'brass', vol: 0.18, pan: 0.1, rev: 0.25, notes: each(none, none, stabs) },
    { name: 'lead', inst: 'lead', vol: 0.26, glide: 0.035, vib: 15, rev: 0.25, dly: 0.18, bright: 0.35,
      notes: [...shift(mel(verse), at.v1), ...shift(mel(chorus, 0, 0.9), at.c1), ...shift(mel(verse, 0, 0.85), at.v2), ...shift(mel(chorus, 0, 0.9), at.c2)] },
    { name: 'lead octave', inst: 'flute', vol: 0.14, pan: -0.25, rev: 0.35, notes: shift(up(mel(chorus, 0, 0.7), 12).filter(e => e.m <= 98), at.c2) },
  ],
};
