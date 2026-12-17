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
  ['start', 'chute', 'hole', 'finish'],
  ['start', 'chute', 'lanes', 'finish'],
  ['start', 'straight', 'frog', 'straight', 'finish'],
  ['start', 'chute', 'pinball', 'finish'],
  ['start', 'straight', 'rough', 'curve-r', 'finish'],
  ['start', 'straight', 'volcano', 'straight', 'finish'],
  ['start', 'chute', 'volcano', 'finish'],
  ['start', 'straight', 'trebuchet', 'straight', 'finish'],
  ['start', 'drop', 'trebuchet', 'finish'],
  ['start', 'straight', 'jack', 'straight', 'finish'],
  ['start', 'drop', 'jack', 'finish'],
  ['start', 'straight', 'pinball', 'straight', 'finish'],
  ['start', 'straight', 'rocket', 'straight', 'finish'],
  ['start', 'chute', 'claw', 'rocket', 'finish'],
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
  ['start', 'straight', 'gondola', 'straight', 'finish'],
  ['start', 'chute', 'duck', 'finish'],
  ['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-loop', 'cst-end', 'straight', 'finish'],
  ['start', 'chute', 'coaster', 'cst-lift', 'cst-drop', 'cst-r', 'cst-end', 'pileup', 'finish'],
  // A crowd at a railway station's gate used to overfill a car: the heap stood up into the chute, and the marbles on top
  // were left behind when the train pulled out.
  ['start', 'station', 'rail', 'station-end', 'straight', 'finish'],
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
  // A coaster line counts as one piece here: a Coaster station, a lift hill, a drop, a right turn and an End station.
  // A railway line counts as one piece too: a Station, a left curve, a Hill up and the far Station.
  const COASTER_LINE = ['coaster', 'cst-lift', 'cst-drop', 'cst-r', 'cst-end'], RAIL_LINE = ['station', 'rail-l', 'rail-up', 'station-end'];
  const LINES: Record<string, string[]> = { 'coaster line': COASTER_LINE, 'railway line': RAIL_LINE };
  for (const id of ['plinko', 'pinball', 'rough', 'pileup', 'dominoes', 'tornado', 'drop', 'camelback', 'helix-l', 'helix-r', 'frog', 'toilet', 'well', 'hole', 'trebuchet', 'jack', 'rocket', 'claw', 'coaster line', 'railway line']) for (const w of [WORLDS.jupiter, WORLDS.earth]) {
    it(`${id} on ${w.label}`, async () => {
      let tried = 0;
      for (const lead of leads) {
        const ids = ['start', ...lead, ...(LINES[id] ?? [id]), 'straight', 'finish'];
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
// The trebuchet's feeder and the jack-in-the-box have the frog's air brake on their way in.
describe('fast arrivals', () => {
  const leads = [['drop'], ['drop', 'drop'], ['chute', 'chute'], ['chute', 'chute', 'chute'], ['chute', 'drop']];
  for (const id of ['frog', 'toilet', 'well', 'hole', 'rough', 'trebuchet', 'jack', 'rocket', 'claw']) for (const w of [WORLDS.jupiter, WORLDS.earth]) {
    it(`${id} on ${w.label}`, async () => {
      for (const lead of leads) {
        const ids = ['start', ...lead, id, 'straight', 'finish'];
        const out = await race(ids, w.g, 10, 30);
        expect({ ids, home: out.home, strays: out.strays }).toEqual({ ids, home: 10, strays: 0 });
      }
    }, 600000);
  }
});

// After a big drop marbles are fast (q about 5 to 6), and in a pack one that runs into another can be thrown up. Racers
// flew out of the open trough in curves, U-turns, S-bends and spirals after a drop, and off the foot of a chute after a drop
// and a chute; and one went out through the narrow slot of a full cover, which the engine did not hold. Now the trough is
// covered wherever marbles are fast, and a slot too narrow for a marble is shut in the collider.
describe('open pieces after big drops', () => {
  const leads = [['drop'], ['drop', 'drop'], ['drop', 'chute']];
  const next = ['curve-l', 'uturn-l', 's-l', 'spiral-l', 'helix-r', 'wave', 'chute', 'straight'];
  for (const w of [WORLDS.jupiter, WORLDS.earth]) {
    it(`on ${w.label}`, async () => {
      let tried = 0;
      for (const lead of leads) for (const [k, id] of next.entries()) {
        const start = [20, 25, 32][k % 3], ids = ['start', ...lead, id, 'straight', 'finish'];
        if (new Run(ids, start).ids.length !== ids.length) continue;
        tried++;
        const out = await race(ids, w.g, 10, start);
        expect({ ids, start, home: out.home, strays: out.strays }).toEqual({ ids, start, home: 10, strays: 0 });
      }
      expect(tried).toBeGreaterThan(15);
    }, 600000);
  }
});

// A slow racer could stop for good on the level, flat apron between the volcano's moat and the track out, beside the
// middle line, against the rising edge of the trough. The way out now falls and curves into the trough's shape.
describe('after a volcano', () => {
  for (const w of [WORLDS.jupiter, WORLDS.earth]) {
    it(`a full field gets out on ${w.label}`, async () => {
      for (const lead of [[], ['curve-l']]) for (const id of ['frog', 'straight', 'chute', 'pileup', 'toilet']) {
        const ids = ['start', ...lead, 'volcano', id, 'straight', 'finish'];
        const out = await race(ids, w.g, 10, 22);
        expect({ ids, home: out.home, strays: out.strays }).toEqual({ ids, home: 10, strays: 0 });
      }
    }, 600000);
  }
});

// Ten racers squeezing into the start pen's narrowing could arch across it, three abreast, and stay there: the gate opened
// and nobody ever reached the track. It depended on tiny differences (it happened from 32 up at Jupiter's gravity, and now
// and then anywhere). The pen's walls are now slick, so an arch's ends slip.
describe('the start pen never jams', () => {
  it('from heights that used to jam, at Jupiter\'s gravity', async () => {
    for (const start of [15.5, 32, 33, 36.5, 39]) {
      const out = await race(['start', 'straight', 'finish'], WORLDS.jupiter.g, 10, start);
      expect({ start, home: out.home }).toEqual({ start, home: 10 });
    }
  }, 240000);
});

// Rare faults found by racing hundreds of fields, each pinned here by a layout that showed it (all but the second failed
// on the older code; the second failed once banking was fixed, before the volcano was). Volcano: a marble knocked out over the crater's back rim was still pushed by the steam and thrown over the clear
// screen; and a fast one thrown off the cone slipped out through the corner where the moat's wall meets the way out.
// Bullfrog: a marble sitting where the barrier comes down, behind a full mouth, held the frog (and everyone) for good; and
// a marble left the pond where its V-shaped floor met the round trough. Wave slide: a slow last racer stopped in a dip.
describe('rare faults', () => {
  const cases: [string[], number, keyof typeof WORLDS][] = [
    [['start', 'drop', 'volcano', 'straight', 'finish'], 23, 'jupiter'],
    [['start', 'chute', 'chute', 'volcano', 'straight', 'finish'], 34, 'earth'],
    [['start', 'dominoes', 'pileup', 'frog', 'frog', 'finish'], 32, 'jupiter'],
    [['start', 'straight', 'toilet', 'frog', 'toilet', 'finish'], 26, 'jupiter'],
    [['start', 'drop', 'drop', 'camelback', 'straight', 'finish'], 26, 'earth'],
    // Volcano, found with the trebuchet after it: a marble thrown onto the flat top of the solid block behind the crater's
    // lip stayed there for good. That top now slopes away outward.
    [['start', 'volcano', 'trebuchet', 'pileup', 'finish'], 22, 'earth'],
  ];
  for (const [ids, start, world] of cases) {
    it(`${ids.join(' → ')} from ${start} on ${WORLDS[world].label}`, async () => {
      const out = await race(ids, WORLDS[world].g, 10, start);
      expect({ home: out.home, strays: out.strays }).toEqual({ home: 10, strays: 0 });
    }, 240000);
  }
});
