/*
 * The jack-in-the-box's music box: the traditional "Pop Goes the Weasel" (public domain, the notes in
 * src/music.ts WEASEL) on a steel comb, with the low tines on the beats and, on the way to "Pop!", the
 * tune doubled an octave up. Played once, `pace` times as fast as on Earth, so "Pop!" lands on time.
 */
import type { StudioSong } from '../engine';
import { mel, up, vol } from '../compose';
import { WEASEL } from '../../music';

export function jackSong(pace = 1): StudioSong {
  const tune = mel(WEASEL.ev, 0, 0.8), low = mel(WEASEL.low, 0, 0.5);
  const lift = vol(up(tune.filter(e => e.t >= 4 * WEASEL.meter), 12), 0.35);
  return {
    id: 'jack', name: 'Pop Goes the Weasel', style: 'Music box', bpm: WEASEL.bpm * pace, steps: 8 * WEASEL.meter,
    reverb: { secs: 1.2, bright: 0.6 }, level: 0.6,
    tracks: [
      { name: 'comb', inst: 'musicbox', vol: 0.5, rev: 0.25, notes: [...tune, ...lift] },
      { name: 'low tines', inst: 'musicbox', vol: 0.35, rev: 0.25, notes: low },
    ],
  };
}
