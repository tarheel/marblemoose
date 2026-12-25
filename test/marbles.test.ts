import { afterEach, describe, expect, test } from 'vitest';
import { rapier } from './helpers';
import { Sim } from '../src/core/sim';
import { LEVELS } from '../src/core/challenge';
import { RACERS, MARBLE_KINDS } from '../src/core/constants';
import { COLORS, DESIGNS, MATERIALS, DEFAULT_LINEUP, racerName, fullLineup, earnedPrizes, winnable, prizes, withPrize, prizeSpec, setLineup, lineup, saveLineup, loadLineup, type Spec } from '../src/core/marbles';

const TODAY = ['Red', 'Blue', 'Yellow', 'Green', 'Pink', 'Silver', 'Purple', 'Orange', 'Black', 'Teal'];

describe('marble catalog and lineup', () => {
  afterEach(() => { setLineup([]); });

  test('ids are unique and every material has a weight inside the range the pieces were checked for', () => {
    for (const list of [COLORS, DESIGNS, MATERIALS]) expect(new Set(list.map(x => x.id)).size).toBe(list.length);
    for (const m of MATERIALS) {
      expect(MARBLE_KINDS[m.id].heft).toBeGreaterThanOrEqual(0.65);
      expect(MARBLE_KINDS[m.id].heft).toBeLessThanOrEqual(1.2);
    }
    expect(DESIGNS.length).toBe(37 + 12);      // 37 to start, 12 prizes
    expect(DESIGNS.filter(d => !d.prize).every(d => d.own !== undefined || !!d.pick)).toBe(true);
  });

  test('the default lineup is today\'s ten racers, names, colors and weights unchanged', () => {
    expect(RACERS.map(r => r.name)).toEqual(TODAY);
    const before = RACERS.map(r => ({ ...r }));
    setLineup([]);
    expect(RACERS.map(r => r.name)).toEqual(TODAY);
    expect(RACERS.map(r => r.kind)).toEqual(before.map(r => r.kind));
    expect(RACERS.filter(r => r.name !== 'Silver').map(r => r.color)).toEqual(before.filter(r => r.name !== 'Silver').map(r => r.color));
  });

  test('names: a swirl is its color, a design over a color says both, a design with its own colors says only itself', () => {
    expect(racerName({ design: 'swirl', color: 'red', material: 'glass' })).toBe('Red');
    expect(racerName({ design: 'cat', color: 'orange', material: 'steel' })).toBe('Orange Cat');
    expect(racerName({ design: 'poop', color: 'blue', material: 'wood' })).toBe('Poop');
  });

  test('a lineup is always ten different racers, the player\'s first, then defaults', () => {
    const mine: Spec[] = [
      { design: 'cat', color: 'black', material: 'stone' }, { design: 'poop', color: 'red', material: 'mud' },
      { design: 'poop', color: 'blue', material: 'glass' },              // a second Poop: dropped
      { design: 'nope', color: 'red', material: 'glass' },               // unknown: dropped
      { design: 'swirl', color: 'red', material: 'steel' },
    ];
    const full = setLineup(mine);
    expect(full.length).toBe(10);
    expect(RACERS.length).toBe(10);
    expect(RACERS.slice(0, 3).map(r => r.name)).toEqual(['Black Cat', 'Poop', 'Red']);
    expect(new Set(RACERS.map(r => r.name)).size).toBe(10);
    expect(RACERS[0].kind).toBe('stone');
    expect(fullLineup(Array(20).fill({ design: 'smiley', color: 'yellow', material: 'glass' })).length).toBe(10);
  });

  test('the lineup is saved and comes back', () => {
    const box = new Map<string, string>(), store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); } };
    setLineup([{ design: 'frog', color: 'red', material: 'wood' }, { design: 'stars', color: 'purple', material: 'bubble' }]);
    const saved = lineup();
    saveLineup(store);
    setLineup([]);
    expect(RACERS[0].name).toBe('Red');
    loadLineup(store);
    expect(lineup()).toEqual(saved);
    expect(RACERS[0].name).toBe('Frog');
    box.set('marblemoose.lineup', '{broken');
    loadLineup(store);
    expect(RACERS.map(r => r.name)).toEqual(TODAY);
    expect(DEFAULT_LINEUP.length).toBe(10);
  });

  test('a racer\'s material sets its weight in the race', async () => {
    const R = await rapier(), sim = new Sim(R);
    setLineup([{ design: 'cat', color: 'orange', material: 'stone' }, { design: 'smiley', color: 'yellow', material: 'wood' }, { design: 'swirl', color: 'blue', material: 'steel' }]);
    const hefts = [0, 1, 2].map(i => sim.spawnAt({ x: i * 3, y: 5, z: 0 }, i).heft);
    expect(hefts).toEqual([MARBLE_KINDS.stone.heft, MARBLE_KINDS.wood.heft, MARBLE_KINDS.steel.heft]);
  });

  test('challenge progress earns prizes', () => {
    const levels = [{ id: '1-1', chapter: 1 }, { id: '1-2', chapter: 1 }, { id: '2-1', chapter: 2 }];
    expect(earnedPrizes({}, levels)).toEqual([]);
    expect(earnedPrizes({ '1-1': 1 }, levels)).toEqual([]);
    expect(earnedPrizes({ '1-1': 1, '1-2': 2 }, levels)).toEqual(['earth']);
    expect(earnedPrizes({ '1-1': 3, '1-2': 3 }, levels).sort()).toEqual(['diamond', 'earth']);
    // Every level at three stars: chapters 1 and 2, their star prizes, and Mini Marblebot. Silver wants five, there are three.
    expect(earnedPrizes({ '1-1': 3, '1-2': 3, '2-1': 3 }, levels).sort()).toEqual(['comet', 'diamond', 'earth', 'glow', 'marblebot']);
    // A chapter with no levels yet earns nothing.
    expect(earnedPrizes({ '1-1': 3 }, [{ id: '1-1', chapter: 1 }])).not.toContain('lava');
  });

  test('only prizes that can be won with the levels there are are offered', () => {
    const shown = prizes().filter(p => winnable(p.prize, LEVELS)).map(p => p.id), chapters = new Set(LEVELS.map(l => l.chapter));
    for (const p of prizes()) if ('chapter' in p.prize) expect(shown.includes(p.id), p.id).toBe(chapters.has(p.prize.chapter));
    // Three stars everywhere earns every prize offered, but for the secrets won in free play.
    const best = Object.fromEntries(LEVELS.map(l => [l.id, 3]));
    const secrets = prizes().filter(p => 'secret' in p.prize).map(p => p.id);
    expect(earnedPrizes(best, LEVELS).filter(id => !secrets.includes(id)).sort()).toEqual(shown.filter(id => !secrets.includes(id)).sort());
  });

  test('a prize goes on a racer', () => {
    const red: Spec = { design: 'cat', color: 'red', material: 'glass' };
    expect(withPrize(red, 'earth')).toEqual({ ...red, design: 'earth' });
    expect(withPrize(red, 'silver')).toEqual({ ...red, color: 'silver' });
    expect(withPrize({ ...red, design: 'poop' }, 'silver')).toEqual({ design: 'swirl', color: 'silver', material: 'glass' });
    expect(withPrize(red, 'diamond')).toEqual({ ...red, material: 'diamond' });
    expect(racerName(prizeSpec('earth'))).toBe('Earth');
    expect(prizeSpec('ice').material).toBe('ice');
  });
});
