import { describe, it, expect } from 'vitest';
import { BUF_INSTS, BUF_SPEC, makeNote, makeDrum, hz, zoneOf, ZONE, type DrumName, type Kit } from '../src/studio/instruments';
import { FX_SONGS, STUDIO_SONGS } from '../src/studio/songs';
import { chord, voicing, mel, bassNote } from '../src/studio/compose';
import { studioSeconds, type SynthInst } from '../src/studio/engine';
import { REC, isRec, recName } from '../src/studio/samples';
import { readFileSync, existsSync } from 'node:fs';

const SR = 44100;

/** The period of `x` (from 0.05 s on) by autocorrelation, near the expected one. */
function period(x: Float32Array, expect: number) {
  const from = Math.round(0.05 * SR), n = Math.min(4096, x.length - from - 2 * expect - 4);
  let best = 0, bp = 0;
  for (let p = Math.floor(expect * 0.9); p <= Math.ceil(expect * 1.1); p++) {
    let s = 0; for (let i = 0; i < n; i++) s += x[from + i] * x[from + i + p];
    if (s > best) { best = s; bp = p; }
  }
  // Parabolic refinement around the best lag.
  const at = (p: number) => { let s = 0; for (let i = 0; i < n; i++) s += x[from + i] * x[from + i + p]; return s; };
  const a = at(bp - 1), b = at(bp), c = at(bp + 1);
  return bp + (a - c) / (2 * (a - 2 * b + c));
}

describe('studio instruments', () => {
  for (const inst of BUF_INSTS) it(`${inst}: in tune, clean, not silent`, () => {
    const [lo, hi] = BUF_SPEC[inst].range;
    for (let z = zoneOf(lo); z <= hi; z += ZONE * 3) {
      const m = makeNote(inst, z, 0, SR);
      let peak = 0, bad = 0;
      for (const v of m.data) { if (!Number.isFinite(v)) bad++; peak = Math.max(peak, Math.abs(v)); }
      expect(bad, `${inst} ${z}`).toBe(0);
      expect(peak, `${inst} ${z}`).toBeGreaterThan(0.1);
      expect(peak, `${inst} ${z}`).toBeLessThanOrEqual(1);
      // The recorded pitch is what it says (within 1%) and within a quarter tone of the zone's.
      const want = hz(z);
      expect(Math.abs(Math.log2(m.f0 / want) * 12), `${inst} ${z} f0`).toBeLessThan(0.5);
      if (['vibes', 'marimba', 'glock', 'tubular', 'kalimba', 'clav', 'mute', 'synbass', 'moog'].includes(inst) || SR / m.f0 < 20) continue;
      const p = period(m.data, SR / m.f0);
      expect(Math.abs(p / (SR / m.f0) - 1), `${inst} ${z} period`).toBeLessThan(0.01);
    }
  });
  const KITS: Kit[] = ['acoustic', 'rock', 'linn', 'boom', 'lofi', 'brush', 'disco'];
  const DRUMS: DrumName[] = ['kick', 'snare', 'ghost', 'rim', 'clap', 'snap', 'hat', 'hatOpen', 'hatPedal', 'ride', 'bell', 'crash', 'shaker', 'tamb', 'cowbell', 'congaHi', 'congaLo', 'bongo', 'tomHi', 'tomMid', 'tomLo', 'brush', 'clave', 'crackle'];
  it('every drum in every kit is clean and not silent', () => {
    for (const k of KITS) for (const d of DRUMS) {
      const m = makeDrum(k, d, 22050);
      let peak = 0; for (const v of m.data) { expect(Number.isFinite(v)).toBe(true); peak = Math.max(peak, Math.abs(v)); }
      expect(peak, `${k} ${d}`).toBeGreaterThan(0.02); expect(peak, `${k} ${d}`).toBeLessThanOrEqual(1);
    }
  });
});

describe('studio helpers', () => {
  it('reads chords and voices them', () => {
    expect(chord('F#m7b5').iv).toEqual([0, 3, 6, 10]);
    expect(chord('C/E').bass).toBe(4);
    const v = voicing('Cmaj7', 64, 4);
    expect(v.map(m => m % 12).sort((a, b) => a - b)).toEqual([0, 4, 7, 11]);
    expect(voicing('Dm9', 64, 4).map(m => m % 12).sort((a, b) => a - b)).toEqual([0, 4, 5, 9]);
    expect(Math.max(...v) - Math.min(...v)).toBeLessThanOrEqual(12);
    expect(bassNote('A7', 28)).toBe(33);
    expect(bassNote('C/E', 28)).toBe(40);
    expect(mel('C4/4 r/4 E4+G4/8@0.5')).toEqual([{ t: 0, d: 4, m: 60, v: 0.8 }, { t: 8, d: 8, m: 64, v: 0.5 }, { t: 8, d: 8, m: 67, v: 0.5 }]);
  });
});

/** Where synth instruments still sound like themselves (MIDI). */
const SYNTH_RANGE: Record<SynthInst, [number, number]> = {
  saw: [36, 96], lead: [43, 96], square: [36, 96], whistle: [60, 100], sine: [24, 100], sub: [21, 52],
  pad: [36, 84], strings: [36, 96], brass: [40, 84], organ: [36, 96], flute: [59, 98], choir: [43, 84], gtr: [36, 88],
};

describe('studio songs', () => {
  it('have unique ids', () => expect(new Set(STUDIO_SONGS.map(s => s.id)).size).toBe(STUDIO_SONGS.length));
  for (const s of [...STUDIO_SONGS, ...FX_SONGS]) it(`${s.id}: notes in range, inside the loop, 30 s to 3 min`, () => {
    if (!FX_SONGS.includes(s)) {
      expect(studioSeconds(s)).toBeGreaterThanOrEqual(30);
      expect(studioSeconds(s)).toBeLessThanOrEqual(240);
    }
    expect(s.level).toBeGreaterThan(0);
    for (const tr of s.tracks) for (const e of tr.notes) {
      expect(e.t, `${tr.name} at ${e.t}`).toBeGreaterThanOrEqual(0);
      expect(e.t, `${tr.name} at ${e.t}`).toBeLessThan(s.steps);
      expect(e.d, `${tr.name} at ${e.t}`).toBeGreaterThan(0);
      expect(e.v, `${tr.name} at ${e.t}`).toBeGreaterThan(0);
      expect(e.v, `${tr.name} at ${e.t}`).toBeLessThanOrEqual(1);
      if (tr.inst === 'drums') { expect(e.dr, tr.name).toBeTruthy(); continue; }
      const [lo, hi] = isRec(tr.inst) ? REC[recName(tr.inst)].range : tr.inst in BUF_SPEC ? BUF_SPEC[tr.inst as keyof typeof BUF_SPEC].range : SYNTH_RANGE[tr.inst as SynthInst];
      expect(e.m, `${s.id} ${tr.name} at ${e.t}`).toBeGreaterThanOrEqual(lo);
      expect(e.m, `${s.id} ${tr.name} at ${e.t}`).toBeLessThanOrEqual(hi);
    }
  });
});

describe('recorded instruments', () => {
  const manifest = JSON.parse(readFileSync('public/samples/manifest.json', 'utf8'));
  it('every one listed in samples.ts is built, every zone file is there', () => {
    for (const name of Object.keys(REC)) {
      expect(manifest[name], name).toBeTruthy();
      for (const midi of Object.keys(manifest[name].zones)) expect(existsSync(`public/samples/${name}/${midi}.mp3`), `${name} ${midi}`).toBe(true);
    }
  });
  it('songs use only built ones', () => {
    for (const s of [...STUDIO_SONGS, ...FX_SONGS]) for (const tr of s.tracks) if (isRec(tr.inst)) expect(manifest[recName(tr.inst)], `${s.id} ${tr.name}`).toBeTruthy();
  });
});

describe('land playlists', () => {
  it('every playlist names real songs, and every land has one', async () => {
    const { PLAYLISTS, ISLAND_SONGS, RACE_THEMES, landPlaylist, raceThemes, STUDIO_SONGS: all } = await import('../src/studio/songs');
    for (const id of [...Object.values(PLAYLISTS).flat(), ...ISLAND_SONGS, ...Object.values(RACE_THEMES).flat()]) expect(all.some(s => s.id === id), id).toBe(true);
    for (const skin of ['meadow', 'desert', 'snow', 'moon', 'candy']) {
      expect(landPlaylist(skin, 'flat').length).toBeGreaterThan(1);
      expect(landPlaylist(skin, 'island').slice(0, ISLAND_SONGS.length)).toEqual(ISLAND_SONGS);
      expect(raceThemes(skin, 'hills')).toHaveLength(4);
      for (const id of raceThemes(skin, 'hills')) expect(all.some(s => s.id === id), id).toBe(true);
    }
    const { NIGHT_PLAYLISTS, ISLAND_NIGHT_SONGS } = await import('../src/studio/songs');
    for (const id of [...Object.values(NIGHT_PLAYLISTS).flat(), ...ISLAND_NIGHT_SONGS]) expect(all.some(s => s.id === id), id).toBe(true);
    for (const skin of Object.keys(PLAYLISTS)) expect(landPlaylist(skin, 'flat', true).length, skin).toBeGreaterThan(0);
    // A new player starts on Meadow: the first song anyone hears.
    expect(landPlaylist('meadow', 'flat')[0]).toBe('lofi');
  });
});
