/*
 * "Slow Orbit": original 70s psychedelic rock in D minor, 64 beats a minute, in the spirit of peak Pink
 * Floyd: a synth sequence pulsing through a long echo, a drawbar organ, a clean guitar's arpeggios, a
 * wordless choir singing long notes, a slow heavy beat in a big room, and a soaring overdriven guitar solo
 * with bends and vibrato. Intro, verse, solo, and back down.
 */
import type { StudioSong } from '../engine';
import { arp, bass, comp, drums, mel, melLen, prog, progLen, seq, shift, voicing, vol, type Span } from '../compose';

const BAR = 16;
const VAMP = prog('Dm9 G/D Dm9 G/D Dm9 G/D Dm9 G/D');
const SOLO = prog('Dm C Bb Am Gm Am Bb C');
const INTRO = prog('Dm9 Dm9 G/D G/D');
const OUTRO = prog('Dm9 G/D Dm9 Dm9');

const choir = 'A4/16 B4/8 D5/8 C5/16 B4/16 A4/16 G4/8 B4/8 A4/16 r/16';
const solo = [
  'r/4 A4/2 C5/2 D5/8^-2', 'E5/4^-2 D5/2 C5/2 G4/8', 'F5/6^-1 D5/2 C5/2 Bb4/2 A4/4', 'C5/4 A4/4 E5/8^-2',
  'G5/4^-2 F5/2 D5/2 Bb4/4 D5/4', 'E5/6 C5/2 A4/8', 'F5/2 G5/2 A5/4^-2 G5/2 F5/2 D5/4', 'E5/12^-1 r/4',
].join(' ');
if (melLen(choir) !== 8 * BAR || melLen(solo) !== 8 * BAR) throw new Error('psych: tune lengths');

const seqr = (p: Span[]) => arp(p, [0, 2, 1, 3, 2, 4, 3, 1], 1, n => voicing(n, 62, 4, true), 0.5);
const organ = (p: Span[]) => comp(p, 'x---------------', n => voicing(n, 60, 4), 0.55);
const picks = (p: Span[]) => arp(p, [0, 1, 2, 3, 2, 1], 2, n => voicing(n, 64, 4, true), 0.6, 4);
const low = (p: Span[]) => bass(p, '1/8 5/4 8/2 b7/2', 28, 0.8);
const soloBass = (p: Span[]) => bass(p, '1/6 1/2@0.6 5/4 8/4', 28, 0.85);
const beat = (bars: number) => drums({ kick: 'x.......x.x.....', snare: '....x.......x...', hat: '5.3.5.3.5.3.5.3.' }, bars * BAR);
const crash = (t: number) => ({ t, d: 1, m: 0, v: 0.7, dr: 'crash' as const });

const L = { intro: progLen(INTRO), vamp: progLen(VAMP), solo: progLen(SOLO), outro: progLen(OUTRO) };
const at = { v: L.intro, s: L.intro + L.vamp, o: L.intro + L.vamp + L.solo };
const total = at.o + L.outro;
type F = (p: Span[]) => ReturnType<typeof organ>;
const each = (fi: F, fv: F, fs: F, fo: F) => seq([fi(INTRO), L.intro], [fv(VAMP), L.vamp], [fs(SOLO), L.solo], [fo(OUTRO), L.outro]);
const none: F = () => [];

export const PSYCH: StudioSong = {
  id: 'psych', name: 'Slow Orbit', style: 'Psychedelic', bpm: 64, steps: total,
  reverb: { secs: 3.5, bright: 0.45 }, delay: { steps: 3, fb: 0.45 }, level: 0.46,
  tracks: [
    { name: 'sequence', inst: 'arp', vol: 0.25, pan: 0.3, dly: 0.5, rev: 0.3, notes: each(seqr, p => vol(seqr(p), 0.7), none, seqr) },
    { name: 'organ', inst: 'rec:organ', vol: 0.28, pan: -0.25, rev: 0.35, chorus: 0.7, notes: each(organ, organ, organ, organ) },
    { name: 'guitar', inst: 'rec:cleangtr', vol: 0.32, pan: 0.4, rev: 0.35, dly: 0.35, chorus: 0.5, notes: each(none, picks, picks, picks) },
    { name: 'choir', inst: 'rec:choir', vol: 0.7, pan: 0, rev: 0.5, notes: shift(mel(choir, 0, 0.7), at.v) },
    { name: 'choir pad', inst: 'rec:choir', vol: 0.3, pan: 0.1, rev: 0.5, notes: each(none, none, p => comp(p, 'x---------------', n => voicing(n, 60, 3), 0.5), p => comp(p, 'x---------------', n => voicing(n, 62, 3), 0.5)) },
    { name: 'bass', inst: 'rec:ebass', vol: 1.0, notes: each(none, low, soloBass, low) },
    { name: 'drums', inst: 'drums', kit: 'rock', vol: 0.5, rev: 0.4,
      notes: [...seq([[], L.intro], [beat(8), L.vamp], [beat(8), L.solo], [drums({ kick: 'x...............' }, 2 * BAR), L.outro]), crash(at.v), crash(at.s), crash(at.o)] },
    { name: 'lead guitar', inst: 'rec:drivegtr', vol: 0.55, pan: 0.05, rev: 0.4, dly: 0.4, vib: 22, notes: shift(mel(solo, 0, 0.85), at.s) },
  ],
};
