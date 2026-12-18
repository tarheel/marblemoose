/*
 * Vivaldi, "Winter" from The Four Seasons, second movement (Largo), 1725, public domain; notes read from the
 * Mutopia Project's edition (public domain) with tools/music/ly2mel.py. Vivaldi's sonnet for it: quiet days by
 * the fire while the rain falls outside. The violins' plucked notes are the rain.
 *
 * Another way of making a song: a real composer's notes, played by recorded real players (VSCO-2 CE solo violin,
 * plucked violins, violas, cellos, clarinet, harp), with a player's timing, over recordings of winter wind and a
 * crackling fire. Played twice: as written, then with the tune on a clarinet and a harp joining the rain.
 */
import type { Ev, StudioSong } from '../engine';
import { feel, mel, rubato, shift } from '../compose';

const SOLO = 'Eb5/2 Bb5/1 Ab5/1 G5/2 F5/1 Eb5/1 F5/2 Bb4/2 r/2 Bb4/2 Ab5/1 G5/1 F5/1 Eb5/1 D5/2 Ab5/2 Ab5/2 G5/2 r/2 G5/2 F5/2 G5/1 Ab5/1 Bb5/2 C6/1 D6/1 Eb5/2 F5/1 G5/1 Ab5/2 Bb5/1 C6/1 D5/2 Eb5/1 F5/1 G5/2 Ab5/1 Bb5/1 C5/2 D5/1 Eb5/1 F5/2 G5/1 Eb5/1 D5/5 Bb4/1 A4/1 Bb4/1 F5/5 Bb4/1 A4/1 Bb4/1 G5/5 Bb4/1 A4/1 Bb4/1 A5/5 F5/1 Eb5/1 F5/1 Bb5/2 Bb4/2 r/2 Bb5/2 Bb5/1 A5/1 G5/1 F5/1 Eb5/1 D5/1 C5/1 Bb4/1 C5/6 Bb4/2 Bb4/4 r/4 Bb4/2 F5/1 Eb5/1 D5/2 C5/1 Bb4/1 C5/2 F4/2 r/2 F4/2 Eb5/1 D5/1 C5/1 Bb4/1 A4/2 Eb5/2 Eb5/2 D5/2 r/2 Bb4/2 Ab5/1 G5/1 F5/1 Eb5/1 D5/2 Ab5/2 Ab5/2 G5/2 r/2 G5/2 C5/2 D5/1 Eb5/1 F5/2 G5/1 Ab5/1 D5/2 Eb5/1 F5/1 G5/2 Ab5/1 Bb5/1 Eb5/2 F5/1 G5/1 Ab5/2 Bb5/1 C6/1 D5/4 r/2 D5/1 Eb5/1 F5/1 D5/1 C5/1 Bb4/1 G5/1 Ab5/1 Bb5/1 G5/1 F5/2 Bb4/2 r/2 D5/1 Eb5/1 F5/1 D5/1 C5/1 Bb4/1 G5/1 Ab5/1 Bb5/1 G5/1 F5/2 Bb4/2 r/2 F5/1 Bb5/1 G5/2 F5/1 Eb5/1 D5/3 Eb5/1 Eb5/24 Eb5/16';
const VLN1 = 'Eb5/1 G5/1 Bb5/1 G5/1 Eb5/1 G5/1 Bb5/1 G5/1 D5/1 F5/1 Bb5/1 F5/1 D5/1 F5/1 Bb5/1 F5/1 D5/1 F5/1 Ab5/1 F5/1 D5/1 F5/1 Ab5/1 F5/1 Eb5/1 G5/1 Bb5/1 G5/1 Eb5/1 G5/1 Bb5/1 G5/1 F5/1 D5/1 Bb5/1 Ab5/1 G5/1 F5/1 Eb5/1 D5/1 G5/1 C5/1 Ab5/1 G5/1 F5/1 Eb5/1 D5/1 C5/1 F5/1 Bb4/1 G5/1 F5/1 Eb5/1 D5/1 C5/1 Bb4/1 Eb5/1 Ab4/1 F5/1 Eb5/1 D5/1 C5/1 Bb4/1 A4/1 D5/1 F5/1 Bb5/1 F5/1 D5/1 F5/1 Bb5/1 F5/1 D5/1 F5/1 Bb5/1 F5/1 D5/1 F5/1 Bb5/1 F5/1 Eb5/1 G5/1 Bb5/1 G5/1 Eb5/1 G5/1 Bb5/1 G5/1 F5/1 A5/1 C6/1 A5/1 F5/1 A5/1 C6/1 A5/1 D5/1 F5/1 Bb5/1 F5/1 D5/1 F5/1 Bb5/1 F5/1 C5/1 F5/1 Bb5/1 F5/1 C5/1 F5/1 Bb5/1 F5/1 C5/1 F5/1 A5/1 F5/1 C5/1 F5/1 A5/1 C5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 D5/1 F5/1 Bb4/1 A4/1 C5/1 F5/1 C5/1 A4/1 C5/1 F5/1 C5/1 A4/1 C5/1 Eb5/1 C5/1 A4/1 C5/1 Eb5/1 C5/1 D5/1 F5/1 Bb5/1 F5/1 D5/1 F5/1 Bb5/1 F5/1 D5/1 F5/1 Ab5/1 F5/1 D5/1 F5/1 Ab5/1 F5/1 Eb5/1 G5/1 Bb5/1 G5/1 Eb5/1 G5/1 Bb5/1 G5/1 Eb5/1 Ab5/1 Eb5/1 Ab5/1 F5/1 Ab5/1 F5/1 Ab5/1 F5/1 Bb5/1 F5/1 Bb5/1 G5/1 Bb5/1 G5/1 Bb5/1 G5/1 C6/1 G5/1 C6/1 Ab5/1 C6/1 Ab5/1 C6/1 D5/1 F5/1 Bb5/1 F5/1 D5/1 F5/1 Bb5/1 F5/1 D5/1 F5/1 Bb5/1 F5/1 Eb5/1 G5/1 Bb5/1 Eb5/1 D5/1 F5/1 Bb5/1 F5/1 D5/1 F5/1 Bb5/1 F5/1 D5/1 F5/1 Bb5/1 F5/1 Eb5/1 G5/1 Bb5/1 Eb5/1 D5/1 F5/1 Bb5/1 F5/1 D5/1 F5/1 Bb5/1 F5/1 Eb5/1 G5/1 Bb5/1 Eb5/1 D5/1 F5/1 Bb5/1 F5/1 Eb5/1 G5/1 Bb5/1 G5/1 Eb5/1 G5/1 Bb5/1 Eb5/1 Bb4/1 Eb5/1 G5/1 Eb5/1 Bb4/1 Eb5/1 G5/1 Eb5/1 G4/1 Bb4/1 Eb5/1 Bb4/1 G4/1 Bb4/1 Eb5/1 Bb4/1 G4/16';
const VLN2 = 'Bb4/1 Eb5/1 G5/1 Eb5/1 Bb4/1 Eb5/1 G5/1 Bb4/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 Eb5/1 G5/1 Eb5/1 Bb4/1 Eb5/1 G5/1 Bb4/1 D5/1 Ab5/1 G5/1 F5/1 Bb5/1 Ab5/1 G5/1 F5/1 Eb5/1 G5/1 F5/1 Eb5/1 Ab5/1 G5/1 F5/1 Eb5/1 D5/1 F5/1 Eb5/1 D5/1 G5/1 F5/1 Eb5/1 D5/1 C5/1 Eb5/1 D5/1 C5/1 F5/1 Eb5/1 D5/1 C5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 Eb5/1 G5/1 Eb5/1 Bb4/1 Eb5/1 G5/1 Eb5/1 C5/1 F5/1 A5/1 F5/1 C5/1 F5/1 A5/1 C5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 D5/1 F5/1 Bb4/1 Bb4/1 C5/1 F5/1 C5/1 Bb4/1 C5/1 F5/1 C5/1 A4/1 C5/1 F5/1 C5/1 A4/1 C5/1 F5/1 A4/1 F4/1 Bb4/1 D5/1 Bb4/1 F4/1 Bb4/1 D5/1 Bb4/1 F4/1 Bb4/1 D5/1 Bb4/1 F4/1 Bb4/1 D5/1 F4/1 F4/1 A4/1 C5/1 A4/1 F4/1 A4/1 C5/1 A4/1 F4/1 A4/1 C5/1 A4/1 F4/1 A4/1 C5/1 A4/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 Eb5/1 G5/1 Eb5/1 Bb4/1 Eb5/1 G5/1 Eb5/1 C5/1 Eb5/1 C5/1 Eb5/1 C5/1 F5/1 C5/1 F5/1 D5/1 F5/1 D5/1 F5/1 D5/1 G5/1 D5/1 G5/1 Eb5/1 G5/1 Eb5/1 G5/1 Eb5/1 Ab5/1 Eb5/1 Ab5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 Eb5/1 G5/1 Bb4/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 Eb5/1 G5/1 Bb4/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 D5/1 F5/1 Bb4/1 Bb4/1 Eb5/1 G5/1 Bb4/1 Bb4/1 D5/1 F5/1 D5/1 Bb4/1 Eb5/1 G5/1 Eb5/1 Bb4/1 Eb5/1 G5/1 Bb4/1 G4/1 Bb4/1 Eb5/1 Bb4/1 G4/1 Bb4/1 Eb5/1 Bb4/1 Eb4/1 G4/1 Bb4/1 G4/1 Eb4/1 G4/1 Bb4/1 G4/1 Eb4/16';
const VLA = 'Bb4/44 Ab4/8 G4/8 F4/4 F4/12 Bb4/4 Bb4/8 C5/6 A4/2 F4/68 Bb4/4 Bb4/8 C5/8 D5/8 Eb4/8 F4/8 Bb3/80';
const BASS = 'Eb3/2 Eb3/2 Eb3/2 Eb3/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Eb3/2 Eb3/2 Eb3/2 Eb3/2 D3/2 D3/2 D3/2 D3/2 C3/2 C3/2 C3/2 C3/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Ab2/2 Ab2/2 A2/2 A2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Eb3/2 Eb3/2 Eb3/2 Eb3/2 Eb3/2 Eb3/2 Eb3/2 Eb3/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 F2/2 F2/2 F2/2 F2/2 F2/2 F2/2 F2/2 F2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 F2/2 F2/2 F2/2 F2/2 F2/2 F2/2 F2/2 F2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Eb3/2 Eb3/2 Eb3/2 Eb3/2 Ab2/2 Ab2/2 Ab2/2 Ab2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 C3/2 C3/2 C3/2 C3/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Bb2/2 Eb2/2 Eb2/2 Bb2/2 Bb2/2 Eb2/2 Eb2/2 Eb2/2 Eb2/2 Eb2/2 Eb2/2 Eb2/2 Eb2/2 Eb2/2 Eb2/2 Eb2/2 Eb2/2 Eb2/16';
const PASS = 18 * 16, STEPS = 2 * PASS;
const PHRASE = 32;
const played = (ev: Ev[], seed: number, time = 0.1, vel = 0.08) => rubato(feel(ev, { seed, time, vel, arc: 0.18, phrase: PHRASE, lilt: 0.1 }), PHRASE, 0.05);
const both = (s: string, v: number, v2 = v) => [...mel(s, 0, v), ...shift(mel(s, 0, v2), PASS)];

export const WINTER: StudioSong = {
  id: 'winter', name: 'Winter, Largo (Vivaldi)', style: 'Classical, real instruments', bpm: 50, steps: STEPS,
  reverb: { secs: 2.2, bright: 0.45 }, level: 0.97,
  tracks: [
    { name: 'winter wind', inst: 'rec:snowwind', vol: 0.3, pan: -0.2, att: 3, notes: [{ t: 0, d: STEPS - 1, m: 60, v: 0.6 }] },
    { name: 'fire', inst: 'rec:fire', vol: 2.5, pan: 0.3, att: 3, notes: [{ t: 0, d: STEPS - 1, m: 60, v: 0.5 }] },
    { name: 'solo violin', inst: 'rec:vsolovln', vol: 0.6, pan: 0.05, rev: 0.35, att: 0.03, notes: played(mel(SOLO, 0, 0.6), 1, 0.12, 0.1) },
    { name: 'clarinet', inst: 'rec:vclarinet', vol: 0.22, pan: 0.05, rev: 0.35, att: 0.03, notes: played(mel(SOLO, PASS, 0.55), 2, 0.12, 0.1) },
    { name: 'violins 1 (plucked)', inst: 'rec:vpizz', vol: 0.4, pan: -0.4, rev: 0.3, notes: played(both(VLN1, 0.5, 0.4), 3, 0.06) },
    { name: 'violins 2 (plucked)', inst: 'rec:vpizz', vol: 0.35, pan: 0.4, rev: 0.3, notes: played(both(VLN2, 0.45, 0.35), 4, 0.06) },
    { name: 'harp', inst: 'rec:vharp', vol: 0.35, pan: -0.15, rev: 0.4, notes: played(mel(VLN1, PASS, 0.4), 5, 0.06) },
    { name: 'violas', inst: 'rec:vviolas', vol: 0.35, pan: 0.2, rev: 0.45, att: 0.6, notes: played(both(VLA, 0.35), 6, 0.04) },
    { name: 'cellos', inst: 'rec:vcellos', vol: 0.7, pan: 0.1, rev: 0.35, att: 0.05, notes: played(both(BASS, 0.4, 0.35), 7, 0.05) },
  ],
};
