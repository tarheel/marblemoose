import { describe, expect, it } from 'vitest';
import { race, shuffle } from './helpers';
import { Run } from '../src/core/run';
import { WORLDS } from '../src/core/constants';

// Every run starts as a race: ten marbles in the pen, the gate lifts, and the finishing order is kept.
const RUNS: string[][] = [
  ['start', 'straight', 'curve-l', 'straight', 'finish'],
  ['start', 'chute', 'drums', 'finish'],
  ['start', 'spiral-r', 'susan', 'finish'],
  ['start', 'straight', 'plinko', 'straight', 'finish'],
  ['start', 'plinko', 'plinko', 'finish'],
  ['start', 'plinko', 'straight', 'finish'],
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
  ['start', 'chute', 'chute', 'dominoes', 'finish'],
  ['start', 'pileup', 'pileup', 'finish'],
  ['start', 'volcano', 'dominoes', 'pileup', 'finish'],
  ['start', 'drop', 'straight', 'finish'],
  ['start', 'drop', 'corkscrew', 'straight', 'finish'],
  ['start', 'chute', 'chute', 'corkscrew', 'finish'],
  ['start', 'camelback', 'straight', 'finish'],
  ['start', 'pileup', 'camelback', 'finish'],
  ['start', 'straight', 'helix-l', 'straight', 'finish'],
  ['start', 'helix-r', 'plinko', 'finish'],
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

// Jams depend on exactly how a pack arrives, so a piece can pass every test above and still strand someone in the next
// layout along. These pieces have, so each gets a full field after many different lead-ins.
describe('a full field gets through, whatever came before', () => {
  const leads = [[], ['straight'], ['curve-l'], ['chute', 'chute'], ['drop'], ['spiral-l'], ['uturn-l'], ['plinko'], ['plinko', 'lift'], ['well'], ['frog'], ['toilet'], ['tornado'], ['pileup']];
  // The corkscrew is not here: the rules only allow it after fast lead-ins, so too few of these apply.
  for (const id of ['plinko', 'pinball', 'pileup', 'dominoes', 'tornado', 'drop', 'camelback', 'helix-l', 'helix-r', 'frog', 'toilet', 'well']) for (const w of [WORLDS.jupiter, WORLDS.earth]) {
    it(`${id} on ${w.label}`, async () => {
      let tried = 0;
      for (const lead of leads) {
        const ids = ['start', ...lead, id, 'straight', 'finish'];
        if (new Run(ids, 22).ids.length !== ids.length) continue;          // the rules refuse it (no room, or too low)
        tried++;
        const out = await race(ids, w.g, 10, 22);
        expect({ ids, home: out.home, strays: out.strays }).toEqual({ ids, home: 10, strays: 0 });
      }
      expect(tried).toBeGreaterThan(8);
    }, 600000);
  }
});

// Marbles arriving fast (after big drops and chutes, from higher up) were lost at the bullfrog, the toilet and the
// wishing well: knocked over the frog's queue or jaw, thrown up out of the toilet's bowl, knocked off the well's way in.
describe('fast arrivals', () => {
  const leads = [['drop'], ['drop', 'drop'], ['chute', 'chute'], ['chute', 'chute', 'chute'], ['chute', 'drop']];
  for (const id of ['frog', 'toilet', 'well']) for (const w of [WORLDS.jupiter, WORLDS.earth]) {
    it(`${id} on ${w.label}`, async () => {
      for (const lead of leads) {
        const ids = ['start', ...lead, id, 'straight', 'finish'];
        const out = await race(ids, w.g, 10, 30);
        expect({ ids, home: out.home, strays: out.strays }).toEqual({ ids, home: 10, strays: 0 });
      }
    }, 600000);
  }
});
