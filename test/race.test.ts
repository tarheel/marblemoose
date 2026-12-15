import { describe, expect, it } from 'vitest';
import { race, shuffle } from './helpers';
import { WORLDS } from '../src/core/constants';

// Every run starts as a race: ten marbles in the pen, the gate lifts, and the finishing order is kept.
const RUNS: string[][] = [
  ['start', 'straight', 'curve-l', 'straight', 'finish'],
  ['start', 'chute', 'drums', 'finish'],
  ['start', 'spiral-r', 'susan', 'finish'],
  ['start', 'straight', 'plinko', 'straight', 'finish'],
  ['start', 'plinko', 'plinko', 'finish'],
  ['start', 'plinko', 'lift', 'chute', 'plinko', 'finish'],
  ['start', 'chute', 'well', 'finish'],
  ['start', 'well', 'plinko', 'finish'],
  ['start', 'chute', 'lanes', 'finish'],
  ['start', 'straight', 'frog', 'straight', 'finish'],
  ['start', 'chute', 'pinball', 'finish'],
  ['start', 'straight', 'volcano', 'straight', 'finish'],
  ['start', 'chute', 'volcano', 'finish'],
  ['start', 'straight', 'pinball', 'straight', 'finish'],
  ['start', 'straight', 'lanes', 'straight', 'well', 'finish'],
];

describe('races', () => {
  for (const ids of RUNS) for (const w of [WORLDS.jupiter, WORLDS.earth]) {
    it(`${ids.join(' → ')} on ${w.label}: all ten home, none lost, order kept`, async () => {
      const out = await race(ids, w.g, 10, 16);
      expect({ home: out.home, strays: out.strays, bad: out.bad }).toEqual({ home: 10, strays: 0, bad: false });
      expect(new Set(out.order).size).toBe(10);
    }, 240000);
  }

  it('The wishing well shuffles the field', async () => {
    const out = await race(['start', 'straight', 'well', 'straight', 'finish'], WORLDS.jupiter.g, 10, 16);
    expect(shuffle(out.order)).toBeGreaterThan(0.3);
  }, 240000);

  it('Plinko boards shuffle the field', async () => {
    const out = await race(['start', 'plinko', 'plinko', 'finish'], WORLDS.jupiter.g, 10, 16);
    expect(shuffle(out.order)).toBeGreaterThan(0.15);
  }, 240000);
});
