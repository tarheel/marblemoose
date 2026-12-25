import { describe, it, expect } from 'vitest';
import { NightAnimals } from '../src/nightSounds';
import { CAMPFIRE } from '../src/studio/songs/campfire';
import { FIREFLIES } from '../src/studio/songs/fireflies';

describe('night animals', () => {
  it('crickets rest more than they sing, and other animals call only every few minutes', () => {
    let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const n = new NightAnimals(rand), dt = 0.1, hours = 5;
    let sung = 0, longest = 0, run = 0, last = -1, gap = Infinity; const calls: number[] = [];
    for (let t = 0; t < hours * 3600; t += dt) {
      if (n.step(dt)) { calls.push(t); if (last >= 0) gap = Math.min(gap, t - last); last = t; }
      if (n.crickets) { sung += dt; run += dt; longest = Math.max(longest, run); } else run = 0;
    }
    const share = sung / (hours * 3600);
    expect(share).toBeGreaterThan(0.2); expect(share).toBeLessThan(0.4);
    expect(longest).toBeLessThan(23);
    expect(calls[0]).toBeGreaterThan(59);
    expect(gap).toBeGreaterThan(179);
    expect(calls.length / hours).toBeGreaterThan(8); expect(calls.length / hours).toBeLessThan(20);
  });

  it('crickets in songs come and go too', () => {
    for (const s of [CAMPFIRE, FIREFLIES]) {
      const notes = s.tracks.find(t => t.name === 'crickets')!.notes;
      expect(notes.length, s.id).toBeGreaterThan(2);
      expect(notes.reduce((a, e) => a + e.d, 0) / s.steps, s.id).toBeLessThan(0.45);
      expect(Math.max(...notes.map(e => e.t + e.d)), s.id).toBeLessThan(s.steps);
    }
  });
});
