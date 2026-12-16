import { describe, expect, test } from 'vitest';
import { SONGS, WALTZ, RANGES, SCALES, DEFAULT_SONG, readMidi, readChords, pitchClass, songSeconds, type Song } from '../src/music';
import { loadSettings, saveSettings, DEFAULT_SETTINGS, SETTINGS_KEY } from '../src/settings';

// Nobody can listen to these tunes before the owner does, so they are checked by rule.
const ALL: Song[] = [...SONGS, WALTZ];
const pc = (m: number) => ((m % 12) + 12) % 12;

describe.each(ALL.map(s => [s.name, s] as const))('%s', (_, song) => {
  const parts = song.parts.map(p => ({ ...p, ...readMidi(p.ev) }));
  const { chords, steps: chordSteps } = readChords(song.chords);
  const steps = parts[0].steps, bars = steps / song.meter;
  const chordAt = (at: number) => chords.find(c => c.at <= at && at < c.at + c.len)!;
  const pitched = parts.filter(p => p.role !== 'perc');

  test('every part, and the chords, are the same whole number of bars', () => {
    for (const p of parts) expect(p.steps, p.voice).toBe(steps);
    expect(chordSteps).toBe(steps);
    expect(Number.isInteger(bars)).toBe(true);
  });

  test('every note is inside its instrument\'s range', () => {
    for (const p of parts) for (const n of p.notes) for (const m of n.midis) {
      const [lo, hi] = RANGES[p.voice];
      expect(m, `${p.voice} at step ${n.at}`).toBeGreaterThanOrEqual(lo);
      expect(m, `${p.voice} at step ${n.at}`).toBeLessThanOrEqual(hi);
    }
  });

  test('every pitched note is in the key, apart from the notes listed as chromatic', () => {
    const tonic = pitchClass(song.key), allowed = new Set([...SCALES[song.scale].map(i => (tonic + i) % 12), ...(song.chromatic ?? []).map(pitchClass)]);
    for (const p of pitched) for (const n of p.notes) for (const m of n.midis) expect(allowed.has(pc(m)), `${p.voice} note ${m} at step ${n.at}`).toBe(true);
    // And each listed chromatic note is actually used (no stale exceptions).
    const used = new Set(pitched.flatMap(p => p.notes.flatMap(n => n.midis.map(pc))));
    for (const c of song.chromatic ?? []) expect(used.has(pitchClass(c)), c).toBe(true);
  });

  test('chord parts play the chord of the moment, and the bass starts each chord on one of its notes', () => {
    for (const p of parts.filter(q => q.role === 'harmony')) for (const n of p.notes) for (const m of n.midis)
      expect(chordAt(n.at).tones, `${p.voice} note ${m} at step ${n.at} over ${chordAt(n.at).name}`).toContain(pc(m));
    for (const p of parts.filter(q => q.role === 'bass')) for (const c of chords) {
      const n = p.notes.find(x => x.at === c.at);
      expect(n, `bass at step ${c.at}`).toBeDefined();
      expect(c.tones, `bass at step ${c.at} over ${c.name}`).toContain(pc(n!.midis[0]));
    }
  });

  test('the tune fits its chords: most melody notes that start with a chord are in it', () => {
    const mel = parts.find(p => p.role === 'melody')!, onChange = mel.notes.filter(n => chords.some(c => c.at === n.at));
    const fit = onChange.filter(n => chordAt(n.at).tones.includes(pc(n.midis[0]))).length;
    expect(fit / onChange.length).toBeGreaterThanOrEqual(0.75);
  });

  test('the harmony moves, and the tune is not one short cell repeated', () => {
    expect(new Set(chords.map(c => c.name)).size).toBeGreaterThanOrEqual(4);
    const mel = parts.find(p => p.role === 'melody')!;
    const barOf = (b: number) => mel.notes.filter(n => n.at >= b * song.meter && n.at < (b + 1) * song.meter).map(n => `${n.at % song.meter}:${n.len}:${n.midis}`).join(' ');
    const sigs = Array.from({ length: bars }, (_, b) => barOf(b));
    expect(new Set(sigs).size).toBeGreaterThanOrEqual(bars * 0.75);
    const half = bars / 2;
    expect(sigs.slice(half).join('|')).not.toBe(sigs.slice(0, half).join('|'));
  });

  test('no part is silent for more than two bars, except where written so', () => {
    for (const p of parts) {
      // Gaps between one note's end and the next note's start, going round the loop.
      let longest = 0;
      p.notes.forEach((n, i) => {
        const next = p.notes[(i + 1) % p.notes.length], start = i + 1 < p.notes.length ? next.at : next.at + steps;
        longest = Math.max(longest, start - (n.at + n.len));
      });
      expect(longest / song.meter, p.voice).toBeLessThanOrEqual(p.quietBars ?? 2);
    }
  });

  test('the last bar leads back to the first: it ends on the home chord or the one that leads to it', () => {
    const last = chords[chords.length - 1], tonic = pitchClass(song.key), fifth = (tonic + 7) % 12;
    expect([tonic, fifth]).toContain(last.root);
    expect(['', '7', 'maj7', 'm', 'm7'].includes(last.quality) && (last.root === tonic || last.quality === '' || last.quality === '7')).toBe(true);
    expect(chords[0].root).toBe(tonic);
  });
});

describe('the ambient tunes', () => {
  test('each lasts 30 to 60 seconds a time round, and they have different names and ids', () => {
    for (const s of SONGS) {
      expect(songSeconds(s), s.name).toBeGreaterThanOrEqual(30);
      expect(songSeconds(s), s.name).toBeLessThanOrEqual(60);
    }
    expect(new Set(SONGS.map(s => s.id)).size).toBe(SONGS.length);
    expect(SONGS.map(s => s.id)).toContain(DEFAULT_SONG);
    expect(SONGS.map(s => s.id)).not.toContain('off');
  });

  test('each has a bass line and a melody, and the four are not one another in disguise', () => {
    for (const s of SONGS) {
      expect(s.parts.some(p => p.role === 'melody'), s.name).toBe(true);
      expect(s.parts.some(p => p.role === 'bass'), s.name).toBe(true);
    }
    const shapes = SONGS.map(s => readMidi(s.parts.find(p => p.role === 'melody')!.ev).notes.slice(0, 8).map((n, i, a) => (i ? n.midis[0] - a[i - 1].midis[0] : 0)).join(','));
    expect(new Set(shapes).size).toBe(SONGS.length);
    expect(new Set(SONGS.map(s => `${s.key}${s.bpm}`)).size).toBe(SONGS.length);
  });
});

describe('settings', () => {
  const memory = (init: Record<string, string> = {}) => {
    const m = new Map(Object.entries(init));
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
  };

  test('a new player gets Meadow at a modest volume, with sound on', () => {
    expect(loadSettings(memory())).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.music).toBe('meadow');
    expect(DEFAULT_SETTINGS.musicVol).toBeLessThan(DEFAULT_SETTINGS.sfxVol);
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  test('settings round-trip, and do not touch the saved runs', () => {
    const store = memory({ 'marblemoose.v2': '{"v":2}' });
    saveSettings({ v: 1, sound: false, music: 'parade', musicVol: 0.25, sfxVol: 0.7 }, store);
    expect(loadSettings(store)).toEqual({ v: 1, sound: false, music: 'parade', musicVol: 0.25, sfxVol: 0.7 });
    expect(store.m.get('marblemoose.v2')).toBe('{"v":2}');
    expect([...store.m.keys()].sort()).toEqual(['marblemoose.v2', SETTINGS_KEY].sort());
  });

  test('the old sound switch is carried over, and junk falls back to the defaults', () => {
    expect(loadSettings(memory({ 'marblemoose.sound': 'off' })).sound).toBe(false);
    expect(loadSettings(memory({ [SETTINGS_KEY]: '{"music":"nope","musicVol":7,"sfxVol":"x"}' }))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(memory({ [SETTINGS_KEY]: '{not json' }))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(memory({ [SETTINGS_KEY]: '{"music":"off"}' })).music).toBe('off');
  });
});
