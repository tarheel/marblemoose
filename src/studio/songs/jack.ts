/*
 * The jack-in-the-box's music box: the traditional "Pop Goes the Weasel" (public domain, the notes in
 * src/music.ts WEASEL) on a steel comb, with the low tines on the beats and, on the way to "Pop!", the
 * tune doubled an octave up. Played once, `pace` times as fast as on Earth, so "Pop!" lands on time.
 * Each scenery has its own instruments (`style`, a race style key), so the box sounds like the land.
 */
import type { StudioSong, Track } from '../engine';
import { mel, up, vol } from '../compose';
import { WEASEL } from '../../music';

/** Instruments per style: the tune, the doubled lift before "Pop!", the low notes on the beats; and a loudness trim. */
const JACK: Record<string, { tune: Partial<Track>; lift?: Partial<Track>; liftShift?: number; low: Partial<Track>; level: number; label: string }> = {
  meadow: { label: 'Music box', tune: { inst: 'musicbox', vol: 0.5 }, low: { inst: 'musicbox', vol: 0.35 }, level: 0.6 },
  desert: { label: 'Guitar', tune: { inst: 'rec:nylon', vol: 0.55 }, lift: { inst: 'rec:vsolovln', vol: 0.5, att: 0.02 }, low: { inst: 'rec:nylon', vol: 0.4 }, level: 0.99 },
  snow: { label: 'Celesta and sleigh bells', tune: { inst: 'rec:celesta', vol: 0.3 }, lift: { inst: 'rec:glock', vol: 0.5 }, low: { inst: 'rec:vpizz', vol: 0.5 }, level: 0.92 },
  moon: { label: 'Theremin and vibes', tune: { inst: 'rec:vibes', vol: 0.55 }, lift: { inst: 'sine', vol: 0.12, vib: 38, glide: 0.05 }, low: { inst: 'rec:vibes', vol: 0.35 }, level: 0.45 },
  jupiter: { label: 'Orchestra', tune: { inst: 'rec:vpizz', vol: 0.6 }, lift: { inst: 'rec:vhorn', vol: 0.35, att: 0.03 }, liftShift: -24, low: { inst: 'rec:timpani', vol: 0.6 }, level: 0.8 },
  candy: { label: 'Toy glockenspiel', tune: { inst: 'rec:glock', vol: 0.55 }, lift: { inst: 'rec:accordion', vol: 0.25 }, liftShift: -12, low: { inst: 'rec:vmarimba', vol: 0.45 }, level: 1.15 },
  island: { label: 'Steel drums', tune: { inst: 'rec:steeldrums', vol: 0.45 }, lift: { inst: 'rec:steeldrums', vol: 0.3 }, liftShift: -24, low: { inst: 'rec:vmarimba', vol: 0.5 }, level: 0.97 },
};
export const JACK_STYLES = Object.keys(JACK);

export function jackSong(pace = 1, style = 'meadow'): StudioSong {
  const j = JACK[style] ?? JACK.meadow;
  const tune = mel(WEASEL.ev, 0, 0.8), low = mel(WEASEL.low, 0, 0.5);
  const lift = vol(up(tune.filter(e => e.t >= 4 * WEASEL.meter), 12), 0.35);
  const lowDown = style === 'jupiter' ? up(low, -24) : low;
  const tracks: Track[] = j.lift
    ? [{ name: 'tune', rev: 0.25, ...j.tune, notes: tune } as Track, { name: 'lift', rev: 0.3, ...j.lift, notes: vol(up(lift, j.liftShift ?? 0), 2) } as Track]
    : [{ name: 'tune', rev: 0.25, ...j.tune, notes: [...tune, ...lift] } as Track];
  tracks.push({ name: 'low', rev: 0.25, ...j.low, notes: lowDown } as Track);
  return {
    id: style === 'meadow' ? 'jack' : `jack-${style}`, name: 'Pop Goes the Weasel', style: j.label, bpm: WEASEL.bpm * pace, steps: 8 * WEASEL.meter,
    reverb: { secs: 1.2, bright: 0.6 }, level: j.level,
    tracks,
  };
}
