/*
 * "Round and Round": the Ferris wheel's fairground waltz, an original for this game, as a band organ
 * plays it. C major, three beats to the bar. A tune in two halves (A, then A' that climbs higher and
 * comes home), a gentler trio in F where the glockenspiel takes over, then A' again. Pipes (flute, with
 * reeds an octave down) carry the tune, the glockenspiel rings along, a tuba plays the "oom" and the organ
 * the "pah-pah", with a bass drum and cymbal on the one and a snare on the beats.
 */
import type { Ev, StudioSong } from '../engine';
import { bassNote, comp, drums, form, mel, melLen, prog, up, voicing, vol, type Span } from '../compose';

const BAR = 12;
const p3 = (s: string) => prog(s.split(' ').map(c => c.includes(':') ? c : c + ':12').join(' '));
const A = p3('C C C G7 G7 G7 G7 C F F C C D7 D7 G7 G7');
const A2 = p3('C C C G7 G7 G7 G7 C F Fm C A7 Dm7 G7 C C');
const TRIO = p3('F F C7 C7 C7 C7 F F Bb Bb F D7 Gm7 C7 F G7');

const tuneA = [
  'G4/4 C5/4 E5/4', 'G5/8 E5/4', 'E5/4 G5/4 E5/4', 'G5/8 F5/4',
  'D5/4 F5/4 B5/4', 'B5/6 A5/2 G5/4', 'F5/4 E5/4 D5/4', 'E5/8 r/4',
  'A5/4 C6/4 A5/4', 'A5/6 G5/2 F5/4', 'G5/4 E5/4 C5/4', 'E5/8 G5/4',
  'F#5/4 A5/4 C6/4', 'C6/6 B5/2 A5/4', 'G5/4 F5/4 D5/4', 'B4/8 D5/4',
].join(' ');
const tuneA2 = [
  'G4/4 C5/4 E5/4', 'G5/8 E5/4', 'E5/4 G5/4 E5/4', 'G5/8 F5/4',
  'D5/4 F5/4 B5/4', 'B5/6 A5/2 G5/4', 'F5/4 E5/4 D5/4', 'E5/8 r/4',
  'A5/4 C6/4 F6/4', 'F6/6 C6/2 Ab5/4', 'G5/4 E5/4 G5/4', 'C#6/8 A5/4',
  'D6/4 F5/4 A5/4', 'G5/4 F5/4 D5/4', 'E5/4 G5/4 C6/4', 'C6/8 r/4',
].join(' ');
const tuneTrio = [
  'C5/4 F5/4 A5/4', 'A5/8 G5/4', 'G5/4 Bb5/4 C6/4', 'E5/8 G5/4',
  'Bb4/4 C5/4 E5/4', 'G5/6 F5/2 E5/4', 'F5/4 A5/4 C6/4', 'A5/8 r/4',
  'D6/4 Bb5/4 F5/4', 'D5/8 F5/4', 'C6/4 A5/4 F5/4', 'F#5/8 A5/4',
  'Bb5/4 G5/4 D5/4', 'E5/6 G5/2 Bb5/4', 'A5/8 C5/4', 'B4/4 D5/4 F5/4',
].join(' ');
for (const t of [tuneA, tuneA2, tuneTrio]) if (melLen(t) !== 16 * BAR) throw new Error('carousel: tune length');

const { total, part } = form([['a', A], ['a2', A2], ['trio', TRIO], ['last', A2]]);
type F = (p: Span[]) => Ev[];
const oom: F = p => p.map(s => ({ t: s.t, d: 4, m: bassNote(s.name, 36, (s.t / BAR) % 2 ? 5 : 1), v: 0.8 }));
const pah: F = p => comp(p, '....x...x...', n => voicing(n, 62, 3), 0.55).map(e => ({ ...e, d: 2.5 }));
const kit: F = p => {
  const n = p.length, out = drums({ kick: 'x...........', snare: '....5...5...' }, n * BAR);
  for (let b = 0; b < n; b += 4) out.push({ t: b * BAR, d: 1, m: 0, v: 0.35, dr: 'crash' });
  return out;
};

export const CAROUSEL: StudioSong = {
  id: 'carousel', name: 'Round and Round', style: 'Fairground waltz', bpm: 168, steps: total,
  reverb: { secs: 1.6, bright: 0.55 }, level: 0.491,
  tracks: [
    { name: 'pipes', inst: 'rec:flute', vol: 0.35, pan: 0, rev: 0.25, notes: part({ a: () => mel(tuneA, 0, 0.8), a2: () => mel(tuneA2, 0, 0.8), last: () => mel(tuneA2, 0, 0.85) }) },
    { name: 'reeds', inst: 'rec:clarinet', vol: 0.18, pan: 0.1, rev: 0.25, notes: part({ a2: () => up(mel(tuneA2, 0, 0.7), -12), last: () => up(mel(tuneA2, 0, 0.7), -12) }) },
    { name: 'glock', inst: 'rec:glock', vol: 0.75, pan: -0.2, rev: 0.35, notes: part({
      a: () => vol(mel(tuneA, 0, 0.6), 0.6), trio: () => mel(tuneTrio, 0, 0.75), last: () => vol(mel(tuneA2, 0, 0.6), 0.6) }) },
    { name: 'trio pipes', inst: 'rec:clarinet', vol: 0.4, pan: 0.2, rev: 0.3, notes: part({ trio: () => up(mel(tuneTrio, 0, 0.6), -12) }) },
    { name: 'tuba', inst: 'rec:tuba', vol: 0.7, rev: 0.12, notes: part({ a: oom, a2: oom, trio: oom, last: oom }) },
    { name: 'organ', inst: 'rec:organ', vol: 0.4, pan: 0.25, rev: 0.2, notes: part({ a: pah, a2: pah, trio: pah, last: pah }) },
    { name: 'drums', inst: 'drums', kit: 'acoustic', vol: 0.8, rev: 0.2, notes: part({ a: kit, a2: kit, trio: kit, last: kit }) },
  ],
};
