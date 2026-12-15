import { describe, expect, test } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Gate, Pileup, Dominoes } from '../src/core/machines';
import { WORLDS } from '../src/core/constants';

async function build(ids: string[], g: number) {
  const R = await rapier(), run = new Run(ids, 22), sim = new Sim(R);
  expect(run.ids, 'the rules allow this run').toEqual(ids);
  const lay = () => sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  sim.setGravity(g); lay();
  return { run, sim, lay, scale: Math.sqrt(g / 9.81) };
}
const start = (sim: Sim) => sim.machines.find(m => m instanceof Gate) as Gate;

describe('the pile-up gate', () => {
  // A frog brings the field in batches of four, a long way apart: the gate has to wait for all of them.
  for (const lead of [['straight'], ['chute', 'chute'], ['frog'], []]) for (const w of Object.values(WORLDS)) {
    test(`waits for all ten after ${lead.join(', ') || 'the start'} on ${w.label}, then lets them go together`, async () => {
      const { sim, scale } = await build(['start', ...lead, 'pileup', 'straight', 'finish'], w.g);
      const gate = () => sim.machines.find(m => m instanceof Pileup) as Pileup;
      start(sim).race(sim, 10);
      let releases = 0, inside = 0;
      for (let t = 0; t < 150 / scale && sim.home < 10; t += STEP) {
        sim.step();
        for (const e of sim.events) if (e.type === 'release') { releases++; inside = gate().gate.inside(sim).length; }
        sim.events.length = 0;
      }
      expect({ home: sim.home, releases, inside }).toEqual({ home: 10, releases: 1, inside: 10 });
    }, 240000);
  }

  test('does not wait for a marble that is stuck or has fallen off', async () => {
    const { sim } = await build(['start', 'long', 'pileup', 'straight', 'finish'], WORLDS.jupiter.g);
    start(sim).race(sim, 3);
    let t = 0, pinned = false;
    for (; t < 60 && sim.home < 2; t += STEP) {
      const m = sim.marbles[2];
      if (!pinned && m.at > 25) { pinned = true; m.body.setBodyType(sim.RAPIER.RigidBodyType.Fixed, true); m.body.setTranslation({ x: 0, y: 30, z: 20 }, true); }   // hung up somewhere
      sim.step(); sim.events.length = 0;
    }
    expect({ pinned, home: sim.home }).toEqual({ pinned: true, home: 2 });
  }, 120000);
});

describe('dominoes', () => {
  // Where the row stands in the world nudges the arithmetic, and an earlier layout (tight turns) stalled in some places and not others.
  const leads = [[], ['straight'], ['long'], ['curve-l'], ['curve-r'], ['chute'], ['s-l'], ['s-r'], ['wave'], ['uturn-l'], ['uturn-r'], ['spiral-l'], ['curve-l', 'chute'], ['curve-r', 'long'], ['s-l', 'long'], ['s-r', 'chute']];
  for (const w of Object.values(WORLDS)) test(`one marble brings the whole row down, wherever it stands, on ${w.label}`, async () => {
    for (const lead of leads) {
      const { sim, scale } = await build(['start', ...lead, 'dominoes'], w.g), d = sim.machines.find(m => m instanceof Dominoes) as Dominoes;
      sim.spawn();
      const fell: number[] = [];
      let began = -1, t = 0;
      for (; t < 60 / scale && d.phase !== 'open'; t += STEP) {
        sim.step();
        if (began < 0 && d.phase === 'falling') began = t;
        for (const e of sim.events) if (e.type === 'domino') fell.push(e.which!);
        sim.events.length = 0;
      }
      const about = `${lead.join(' ')}: ${fell.join(',')}`, took = (t - began) * scale;
      expect(d.stalls, about).toBe(0);
      expect(fell, about).toEqual(d.tiles.map((_, k) => k));                 // every one, in order
      expect(took, about).toBeGreaterThan(4); expect(took, about).toBeLessThan(6.5);
    }
  }, 600000);

  for (const w of [WORLDS.jupiter, WORLDS.earth]) test(`they stand up again, and a second race sets them off again, on ${w.label}`, async () => {
    const { sim, scale } = await build(['start', 'straight', 'dominoes', 'straight', 'finish'], w.g), d = sim.machines.find(m => m instanceof Dominoes) as Dominoes;
    for (let round = 1; round <= 2; round++) {
      start(sim).race(sim, 10);
      let held = 0;
      for (let t = 0; t < 90 / scale && !(sim.home === 10 * round && d.phase === 'ready'); t += STEP) {
        sim.step();
        for (const e of sim.events) if (e.type === 'release') held = d.gate.inside(sim).length;
        sim.events.length = 0;
      }
      expect({ round, home: sim.home, held, phase: d.phase, stalls: d.stalls }).toEqual({ round, home: 10 * round, held: 10, phase: 'ready', stalls: 0 });
      for (let k = 0; k < 1 / STEP; k++) sim.step();
      expect(d.gate.open, 'shut and ready for the next lot').toBe(false);
    }
  }, 240000);

  test('building on while they are falling does not stop them', async () => {
    const { run, sim, lay } = await build(['start', 'straight', 'dominoes', 'straight'], WORLDS.jupiter.g);
    const d = () => sim.machines.find(m => m instanceof Dominoes) as Dominoes;
    start(sim).race(sim, 5);
    let fell = 0, built = false;
    for (let t = 0; t < 60 && sim.home < 5; t += STEP) {
      sim.step();
      for (const e of sim.events) if (e.type === 'domino') fell++;
      sim.events.length = 0;
      if (!built && fell === 12) { built = true; expect(run.append('finish').ok).toBe(true); lay(); }
    }
    expect({ home: sim.home, fell, stalls: d().stalls }).toEqual({ home: 5, fell: d().tiles.length, stalls: 0 });
  }, 120000);
});
