/*
 * "Slow Orbit": original 70s psychedelic rock in D minor, 64 beats a minute, in the spirit of peak Pink
 * Floyd: a synth sequence pulsing through a long echo, a drawbar organ, a clean guitar's arpeggios, a
 * wordless choir singing long notes, a slow heavy beat in a big room, and a soaring overdriven guitar solo
 * with bends and vibrato. A full song of about three and a half minutes: intro, verse, bridge, solo, a
 * spacey break with a heartbeat kick, verse, a higher second solo, and an outro that leads straight back
 * into the intro so the song loops without a seam.
 */
import type { StudioSong } from '../engine';
import { arp, bass, comp, drums, mel, melLen, prog, progLen, seq, shift, voicing, vol, type Span } from '../compose';

const BAR = 16;
const VAMP = prog('Dm9 G/D Dm9 G/D Dm9 G/D Dm9 G/D');
const SOLO = prog('Dm C Bb Am Gm Am Bb C');
const BRIDGE = prog('Bbmaj7 C Dm Dm Bbmaj7 C Asus4 A');
const INTRO = prog('Dm9 Dm9 G/D G/D');

const choir = 'A4/16 B4/8 D5/8 C5/16 B4/16 A4/16 G4/8 B4/8 A4/16 r/16';
const choir2 = 'D5/16 C5/8 A4/8 D5/16 E5/16 F5/16 E5/8 C5/8 E5/16 C#5/16';
const solo = [
  'r/4 A4/2 C5/2 D5/8^-2', 'E5/4^-2 D5/2 C5/2 G4/8', 'F5/6^-1 D5/2 C5/2 Bb4/2 A4/4', 'C5/4 A4/4 E5/8^-2',
  'G5/4^-2 F5/2 D5/2 Bb4/4 D5/4', 'E5/6 C5/2 A4/8', 'F5/2 G5/2 A5/4^-2 G5/2 F5/2 D5/4', 'E5/12^-1 r/4',
].join(' ');
const solo2 = [
  'D5/4 F5/2 A5/2 D6/8^-2', 'C6/4 A5/2 G5/2 E5/8', 'D6/6^-1 C6/2 A5/4 F5/4', 'E5/8 A5/8^-2',
  'G5/4^-2 F5/2 D5/2 Bb4/8', 'C5/4 E5/4 A5/8', 'Bb5/4 A5/2 F5/2 D5/4 F5/4', 'G5/12^-2 r/4',
].join(' ');
if ([choir, choir2, solo, solo2].some(m => melLen(m) !== 8 * BAR)) throw new Error('psych: tune lengths');

const seqr = (p: Span[]) => arp(p, [0, 2, 1, 3, 2, 4, 3, 1], 1, n => voicing(n, 62, 4, true), 0.5);
const organ = (p: Span[]) => comp(p, 'x---------------', n => voicing(n, 60, 4), 0.55);
const picks = (p: Span[]) => arp(p, [0, 1, 2, 3, 2, 1], 2, n => voicing(n, 64, 4, true), 0.6, 4);
const low = (p: Span[]) => bass(p, '1/8 5/4 8/2 b7/2', 28, 0.8);
const long = (p: Span[]) => bass(p, '1/16', 28, 0.7);
const soloBass = (p: Span[]) => bass(p, '1/6 1/2@0.6 5/4 8/4', 28, 0.85);
const pad = (c: number) => (p: Span[]) => comp(p, 'x---------------', n => voicing(n, c, 3), 0.5);
const beat = (bars: number) => drums({ kick: 'x.......x.x.....', snare: '....x.......x...', hat: '5.3.5.3.5.3.5.3.' }, bars * BAR);
const heart = (bars: number) => drums({ kick: 'x..x............' }, bars * BAR, 0, 0.55);
const crash = (t: number) => ({ t, d: 1, m: 0, v: 0.7, dr: 'crash' as const });

// Sections in order. The outro is the intro's chords again, so the end runs straight back into the start.
type Sec = 'intro' | 'v1' | 'bridge' | 's1' | 'break' | 'v2' | 's2' | 'outro';
const ORDER: [Sec, Span[]][] = [['intro', INTRO], ['v1', VAMP], ['bridge', BRIDGE], ['s1', SOLO], ['break', VAMP], ['v2', VAMP], ['s2', SOLO], ['outro', INTRO]];
const at = {} as Record<Sec, number>;
let total = 0;
for (const [k, p] of ORDER) { at[k] = total; total += progLen(p); }
type F = (p: Span[]) => ReturnType<typeof organ>;
const none: F = () => [];
/** One function per section; sections left out are silent. */
const part = (fs: Partial<Record<Sec, F>>) => seq(...ORDER.map(([k, p]) => [(fs[k] ?? none)(p), progLen(p)] as [ReturnType<F>, number]));

export const PSYCH: StudioSong = {
  id: 'psych', name: 'Slow Orbit', style: 'Psychedelic', bpm: 64, steps: total,
  reverb: { secs: 3.5, bright: 0.45 }, delay: { steps: 3, fb: 0.45 }, level: 0.449,
  tracks: [
    { name: 'sequence', inst: 'arp', vol: 0.25, pan: 0.3, dly: 0.5, rev: 0.3,
      notes: part({ intro: seqr, v1: p => vol(seqr(p), 0.7), break: seqr, v2: p => vol(seqr(p), 0.7), outro: seqr }) },
    { name: 'organ', inst: 'rec:organ', vol: 0.28, pan: -0.25, rev: 0.35, chorus: 0.7,
      notes: part({ intro: organ, v1: organ, bridge: organ, s1: organ, break: p => vol(organ(p), 0.8), v2: organ, s2: organ, outro: organ }) },
    { name: 'guitar', inst: 'rec:cleangtr', vol: 0.32, pan: 0.4, rev: 0.35, dly: 0.35, chorus: 0.5,
      notes: part({ v1: picks, bridge: picks, s1: picks, break: p => vol(picks(p), 0.6), v2: picks, s2: picks }) },
    { name: 'choir', inst: 'rec:choir', vol: 0.7, pan: 0, rev: 0.5,
      notes: [...shift(mel(choir, 0, 0.7), at.v1), ...shift(mel(choir2, 0, 0.65), at.bridge), ...shift(mel(choir, 0, 0.75), at.v2)] },
    { name: 'choir pad', inst: 'rec:choir', vol: 0.3, pan: 0.1, rev: 0.5, notes: part({ s1: pad(60), break: pad(62), s2: pad(60), outro: pad(62) }) },
    { name: 'bass', inst: 'rec:ebass', vol: 1.0, notes: part({ v1: low, bridge: low, s1: soloBass, break: long, v2: low, s2: soloBass, outro: long }) },
    { name: 'drums', inst: 'drums', kit: 'rock', vol: 0.5, rev: 0.4,
      notes: [...part({ v1: p => beat(progLen(p) / BAR), bridge: p => beat(progLen(p) / BAR), s1: p => beat(progLen(p) / BAR), break: p => heart(progLen(p) / BAR),
        v2: p => beat(progLen(p) / BAR), s2: p => beat(progLen(p) / BAR), outro: p => heart(progLen(p) / BAR) }), crash(at.v1), crash(at.s1), crash(at.v2), crash(at.s2)] },
    { name: 'lead guitar', inst: 'rec:drivegtr', vol: 0.55, pan: 0.05, rev: 0.4, dly: 0.4, vib: 22,
      notes: [...shift(mel(solo, 0, 0.85), at.s1), ...shift(mel(solo2, 0, 0.9), at.s2)] },
  ],
};
