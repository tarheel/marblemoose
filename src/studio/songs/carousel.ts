/*
 * "Round and Round": the Ferris wheel's fairground waltz, an original for this game, as a band organ
 * plays it. C major, three beats to the bar. A tune in two halves (A, then A' that climbs higher and
 * comes home), a gentler trio in F where the glockenspiel takes over, then A' again. Pipes (flute, with
 * reeds an octave down) carry the tune, the glockenspiel rings along, a tuba plays the "oom" and the organ
 * the "pah-pah", with a bass drum and cymbal on the one and a snare on the beats.
 */
import type { Ev, StudioSong, Track } from '../engine';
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

/*
 * The same waltz in each scenery's style, so the Ferris wheel sounds like the land it stands in. Meadow keeps
 * the band organ above. The Island terrain gets the island version whatever the scenery.
 */
const tunes = (v = 0.8, k = 1) => part({ a: () => mel(tuneA, 0, v), a2: () => mel(tuneA2, 0, v), trio: () => mel(tuneTrio, 0, v * k), last: () => mel(tuneA2, 0, v) });
const all = (f: F) => part({ a: f, a2: f, trio: f, last: f });
const fitIn = (ev: Ev[], lo: number, hi: number) => ev.map(e => { let m = e.m; while (m < lo) m += 12; while (m > hi) m -= 12; return { ...e, m }; });
const held: F = p => comp(p, 'x-----------', n => voicing(n, 60, 4), 0.45);
const strum: F = p => comp(p, '....x...x...', n => voicing(n, 60, 4, true), 0.55).map(e => ({ ...e, d: 1.5 }));
const beatOne = (dr: 'jingle' | 'shaker' | 'kick', row: string, v = 1): F => p => drums({ [dr]: row }, p.length * BAR, 0, v);
const STYLES: Record<string, { style: string; reverb: StudioSong['reverb']; delay?: StudioSong['delay']; level: number; tracks: () => Track[] }> = {
  desert: { style: 'Mariachi waltz', reverb: { secs: 2.2, bright: 0.45 }, level: 0.739, tracks: () => [
    { name: 'trumpet', inst: 'rec:trumpet', vol: 0.22, pan: -0.1, rev: 0.35, vib: 10, notes: fitIn(tunes(0.8), 60, 82) },
    { name: 'violin', inst: 'rec:vsolovln', vol: 0.45, pan: 0.2, rev: 0.4, att: 0.03, notes: fitIn(tunes(0.7), 67, 91) },
    { name: 'guitar', inst: 'rec:nylon', vol: 0.45, pan: -0.3, rev: 0.25, notes: all(strum) },
    { name: 'bass', inst: 'rec:upright', vol: 0.8, rev: 0.12, notes: all(oom) },
  ] },
  snow: { style: 'Sleigh waltz', reverb: { secs: 2.6, bright: 0.55 }, level: 0.631, tracks: () => [
    { name: 'celesta', inst: 'rec:celesta', vol: 0.2, pan: 0.1, rev: 0.45, notes: tunes(0.8) },
    { name: 'glock', inst: 'rec:glock', vol: 1.0, pan: -0.15, rev: 0.5, notes: vol(tunes(0.6), 0.7) },
    { name: 'pizz', inst: 'rec:vpizz', vol: 0.5, pan: -0.3, rev: 0.3, notes: all(pah) },
    { name: 'horn', inst: 'rec:vhorn', vol: 0.35, pan: 0.3, rev: 0.45, att: 0.08, notes: all(held) },
    { name: 'bass', inst: 'rec:pizzicato', vol: 0.7, rev: 0.2, notes: all(oom) },
    { name: 'sleigh bells', inst: 'drums', kit: 'acoustic', vol: 0.9, pan: 0.2, rev: 0.3, notes: all(beatOne('jingle', '7...4...4...', 0.8)) },
  ] },
  moon: { style: 'Space waltz', reverb: { secs: 3.4, bright: 0.5 }, delay: { steps: 4, fb: 0.4 }, level: 0.719, tracks: () => [
    { name: 'theremin', inst: 'sine', vol: 0.06, pan: 0.05, rev: 0.45, dly: 0.3, vib: 38, glide: 0.07, notes: tunes(0.8) },
    { name: 'vibes', inst: 'rec:vibes', vol: 0.45, pan: -0.25, rev: 0.4, notes: all(pah) },
    { name: 'pad', inst: 'rec:halopad', vol: 0.35, pan: 0.2, rev: 0.5, notes: all(held) },
    { name: 'bass', inst: 'moog', vol: 0.5, lp: 600, notes: all(oom) },
  ] },
  jupiter: { style: 'Storm orchestra waltz', reverb: { secs: 3.2, bright: 0.45 }, level: 0.536, tracks: () => [
    { name: 'horns', inst: 'rec:vhorn', vol: 0.24, pan: 0.05, rev: 0.4, att: 0.03, notes: fitIn(tunes(0.8), 50, 77) },
    { name: 'violins', inst: 'rec:vspic', vol: 0.42, pan: -0.25, rev: 0.4, notes: fitIn(part({ a2: () => mel(tuneA2, 0, 0.7), last: () => mel(tuneA2, 0, 0.75) }), 67, 91) },
    { name: 'strings', inst: 'rec:vviolas', vol: 1.6, pan: 0.25, rev: 0.4, notes: all(pah) },
    { name: 'cellos', inst: 'rec:vcellos', vol: 1.5, rev: 0.35, notes: all(oom) },
    { name: 'timpani', inst: 'rec:timpani', vol: 1.6, rev: 0.4, notes: all(p => p.filter((_, i) => i % 2 === 0).map(s => ({ t: s.t, d: 4, m: bassNote(s.name, 40), v: 0.7 }))) },
  ] },
  candy: { style: 'Toy waltz', reverb: { secs: 1.8, bright: 0.6 }, level: 0.602, tracks: () => [
    { name: 'accordion', inst: 'rec:accordion', vol: 0.25, pan: 0.1, rev: 0.3, notes: tunes(0.75) },
    { name: 'glock', inst: 'rec:glock', vol: 1.2, pan: -0.2, rev: 0.35, notes: vol(tunes(0.6), 0.7) },
    { name: 'marimba', inst: 'rec:vmarimba', vol: 0.35, pan: 0.3, rev: 0.25, notes: all(pah) },
    { name: 'tuba', inst: 'rec:tuba', vol: 0.6, rev: 0.12, notes: all(oom) },
    { name: 'drums', inst: 'drums', kit: 'acoustic', vol: 0.7, rev: 0.2, notes: all(kit) },
  ] },
  island: { style: 'Steel drum waltz', reverb: { secs: 2.0, bright: 0.55 }, level: 0.688, tracks: () => [
    { name: 'steel drums', inst: 'rec:steeldrums', vol: 0.4, pan: 0.1, rev: 0.3, notes: fitIn(tunes(0.8), 52, 88) },
    { name: 'guitar', inst: 'rec:nylon', vol: 0.4, pan: -0.3, rev: 0.25, notes: all(strum) },
    { name: 'marimba', inst: 'rec:vmarimba', vol: 0.45, pan: 0.3, rev: 0.25, notes: all(pah) },
    { name: 'bass', inst: 'rec:upright', vol: 0.8, rev: 0.12, notes: all(oom) },
    { name: 'shaker', inst: 'drums', kit: 'acoustic', vol: 2.0, pan: -0.2, rev: 0.2, notes: all(beatOne('shaker', '7.4.6.4.6.4.', 0.6)) },
  ] },
};
/** The Ferris wheel waltz for each race style key (meadow, desert, snow, moon, jupiter, candy, island). */
export const CAROUSELS: Record<string, StudioSong> = {
  meadow: CAROUSEL,
  ...Object.fromEntries(Object.entries(STYLES).map(([k, st]) => [k, {
    ...CAROUSEL, id: `carousel-${k}`, name: `Round and Round (${k})`, style: st.style, reverb: st.reverb, delay: st.delay, level: st.level, tracks: st.tracks(),
  }])),
};
