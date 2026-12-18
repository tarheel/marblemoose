/*
 * Debussy, "Clair de lune" from the Suite bergamasque (1905, public domain). Notes of the first eighteen bars read
 * from the Mutopia Project's edition (public domain) with tools/music/ly2mel.py.
 *
 * A real composer's voicings on a recorded upright piano (VSCO-2 CE), played with a pianist's timing and
 * breathing tempo, in a big soft room. The second time through, muted violins float the top line and a faint
 * halo of synth hangs over it, for the Moon's dreamy, spacey feel. Ends on the rising Db major arpeggio.
 */
import type { Ev, StudioSong } from '../engine';
import { feel, mel, rubato, shift } from '../compose';

// The four staves of the score (right hand upper and lower, left hand upper and lower), bars 1-18 in 9/8.
const V0 = 'r/2 F4+Ab4/2 F5+Ab5/8 Db5+F5/6 Db5+F5/2 C5+Eb5/2 Db5+F5/2 C5+Eb5/12 C5+Eb5/2 Bb4+Db5/2 C5+Eb5/2 Db5/3 F5/6 Db5/3 Db5/2 Ab4+C5/2 Bb4+Db5/2 Ab4+C5/12 C5/2 Bb4/2 C5/2 Bb4/2 Eb5/2 Bb4/2 Ab4/2 Bb4/2 Ab4/2 Ab4/2 Gb4/2 Ab4/2 Gb4/6 F4/6 F4/2 F4/2 Gb4/2 F4/2 Bb4/2 F4/2 Eb4/2 F4/2 Eb4/2 Eb4/2 Db4/2 Eb4/2 Db4/6 C4/6 r/2 F3+Ab3/4 F5+Ab5/6 Db5+F5/6 Db5+F5/2 Eb5/2 F5/2 Eb5/12 Eb5/2 Db5+Db4/2 Eb5+Eb4/2 Ab5+Db5+Ab4/6 F5+Db5+F4/6 F5/2 Eb5/2 F5/2 Eb5/6 Db5/6 Db5/2 Db5+Db4/2 Eb5+Eb4/2 Bb5+Bb4/3 Ab5+Ab4/6 F5+F4/3 F5/2 Eb5/2 F5/2 Eb5/3 Db5/6 Bb4/3 r/3 F5+Bb5+F6/5 Eb5+Bb5+Eb6/2 Eb5+Bb5+Eb6/2 Eb5+Bb5+Eb6/2 Db5+Bb5+Db6/2 Db5+Bb5+Db6/2 Db5+Bb5+Db6/2 C5+Gb5+Bb5+C6/2 C5+Gb5+Bb5+C6/2 C5+Gb5+Bb5+C6/3 Db5+Bb5+Db6/3 Bb4+Gb5+Bb5/6 r/3 F5+Bb5+F6/5 Gb5+Bb5+Gb6/2 F5+Bb5+F6/2 Eb5+Bb5+Eb6/2 F5+Bb5+F6/2 Eb5+Bb5+Eb6/2 Db5+Bb5+Db6/2 Eb5+Bb5+Eb6/2 Db5+Bb5+Db6/2 C5+Bb5+C6/3 Eb6/3 Db5+Bb5+Db6/3 Bb4+Gb5+Bb5/6';
const V1 = 'r/18 r/18 r/6 Bb4/12 Bb4/2 r/16 Gb4/12 Gb4/6 Eb4/12 Eb4/6 Db4/18 Bb3/12 Ab3/6 r/18 r/2 Gb4+Bb4/16 r/2 Ab4/4 r/12 r/2 Gb4+Bb4/16 r/2 Ab4/4 F5/12 r/2 F4+Bb4/16 r/18 r/18 Bb2/12 r/6 r/18';
const V2 = 'r/2 F4+Ab4/16 Gb4+A4/18 F4+Ab4/18 Eb4+Gb4/18 Eb4/12 Eb4/6 Db4/12 C4/6 Bb3/18 Ab3/12 Gb3/6 r/18 r/2 Db3+Gb3+Bb3+Db4/16 r/2 F3+Ab3/4 Db4+F4/6 Ab3+Db4/6 r/2 Db3+Gb3+Bb3+Db4/16 r/2 F3+B3/4 B3+Db4+F4/8 r/2 r/2 r/2 Eb4/7 Db4/9 r/3 F4+Gb4+Bb4/5 Eb4+Gb4+Bb4/2 Eb4+Gb4+Bb4/2 Eb4+Gb4+Bb4/2 Db4+Gb4+Bb4/2 Db4+Gb4+Bb4/2 Db4+Gb4+Bb4/2 C4+Gb4+Bb4/2 C4+Gb4+Bb4/2 C4+Gb4+Bb4/3 Db4+Gb4+Bb4/3 Bb3+Db4+Gb4/6 r/3 F4+Gb4+Bb4/5 Gb4+Bb4+Eb5/2 F4+Gb4+Bb4/2 Eb4+Gb4+Bb4/2 F4+Gb4+Bb4/2 Eb4+Gb4+Bb4/2 Db4+Gb4+Bb4/2 Eb4+Gb4+Bb4/2 Db4+Gb4+Bb4/2 C4+Gb4+Bb4/3 Db4+Gb4+Bb4/3 Bb3+Eb4+Gb4/6';
const V3 = 'r/18 r/18 r/18 r/18 Db4/12 C4/6 Bb3/12 A3/6 Ab3/12 Gb3/6 F3/12 Eb3/3 Ab2/3 Db2+Ab2/2 F3+Ab3/2 F4+Ab4/14 Gb2+Db3/12 r/6 F2+Db3/12 r/6 Gb2+Db3/12 r/6 Ab2/18 Bb2/12 Eb2+Eb1/12 r/6 r/18 Eb2+Eb1/12 r/6 r/18';
const ARP = 'Db4/1 Ab4/1 Db5/1 F5/1 Ab5/1 Db6/1 F4/1 C5/1 F5/1 Ab5/1 C6/1 F6/1 Ab4/1 E5/1 Ab5/1 B5/1 E6/1 Ab6/1';
const BAR = 18, PASS = 18 * BAR, STEPS = 2 * PASS + 2 * BAR;
const PHRASE = 2 * BAR;
const piano = (at: number, v: number): Ev[] => [V0, V1, V2, V3].flatMap(x => mel(x, at, v));
/** The top note of every chord in the upper staff: the tune, for the violins. */
const top = (at: number, v: number): Ev[] => {
  const all = mel(V0, at, v), by = new Map<number, Ev>();
  for (const e of all) { const o = by.get(e.t); if (!o || e.m > o.m) by.set(e.t, e); }
  return [...by.values()].filter(e => e.m >= 60);
};
const played = (ev: Ev[], seed: number, time = 0.12) => rubato(feel(ev, { seed, time, vel: 0.1, arc: 0.22, phrase: PHRASE, lilt: 0.12 }), PHRASE, 0.09);
const ending: Ev[] = [...mel(ARP, 2 * PASS, 0.4), ...mel('Db2+Ab2+Db3/36', 2 * PASS, 0.4)];

export const CLAIR: StudioSong = {
  id: 'clair', name: 'Clair de lune (Debussy)', style: 'Classical, real piano', bpm: 52, steps: STEPS,
  reverb: { secs: 4.2, bright: 0.4 }, delay: { steps: 6, fb: 0.3 }, level: 0.86,
  tracks: [
    { name: 'piano', inst: 'rec:vpiano', vol: 0.9, rev: 0.45, notes: played([...piano(0, 0.45), ...piano(PASS, 0.38), ...ending], 1) },
    { name: 'muted violins', inst: 'rec:vviolins', vol: 1.0, pan: 0.2, rev: 0.6, att: 0.25, notes: played(top(PASS, 0.4), 2, 0.05) },
    { name: 'halo', inst: 'rec:halopad', vol: 0.4, pan: -0.2, rev: 0.7, dly: 0.3, att: 2, notes: played(shift(mel('Db4+Ab4+F5/' + PASS, 0, 0.3), PASS), 3, 0) },
  ],
};
