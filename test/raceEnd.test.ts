import { describe, expect, test } from 'vitest';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Gate } from '../src/core/machines';
import { Hole } from '../src/core/hole';
import { WORLDS } from '../src/core/constants';
import { blocked, eyeAt, followVantage, FOLLOW } from '../src/core/vantage';
import { DEMO_RUN } from '../src/core/run';
import { rapier } from './helpers';

async function lineUp(ids: string[], g: number, start = 20) {
  const run = new Run(ids, start), sim = new Sim(await rapier());
  expect(run.ids).toEqual(ids);
  sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  (sim.machines.find(m => m instanceof Gate) as Gate).race(sim, 10);
  return { run, sim };
}

describe('marbles down on the ground', () => {
  // Owner, 2026-12-21: an unfinished run on the Moon, everyone off the end and rolling on slowly for minutes.
  test('off the end of an unfinished run on the Moon: every one is counted as down soon after it lands, though still rolling', async () => {
    const { sim } = await lineUp(['start', 'straight', 'straight'], WORLDS.moon.g);
    let t = 0, rolling = 0;
    while (t < 60 && !sim.marbles.every(m => m.down > 3)) {
      sim.step(); t += STEP;
      for (const m of sim.marbles) { const v = m.body.linvel(); if (m.down > 3 && Math.hypot(v.x, v.y, v.z) > 0.2) rolling++; }
    }
    expect(sim.marbles.every(m => m.down > 3)).toBe(true);
    expect(rolling).toBeGreaterThan(0);
    expect(t).toBeLessThan(45);
  }, 60000);

  test('a marble still in play is never counted as down, in mechanisms or on the way to the Finish', async () => {
    for (const ids of [['start', 'chute', 'hole', 'finish'], ['start', 'straight', 'frog', 'volcano', 'finish'], ['start', 'station', 'rail', 'station-end', 'straight', 'finish']]) {
      const { sim } = await lineUp(ids, WORLDS.jupiter.g);
      let worst = 0;
      for (let t = 0; t < 120 && sim.home < 10; t += STEP) { sim.step(); sim.events.length = 0; for (const m of sim.marbles) worst = Math.max(worst, m.down); }
      expect({ ids, home: sim.home, worst }).toEqual({ ids, home: 10, worst: 0 });
    }
  }, 120000);
});

test('the black hole: each marble fades out here, fades in there, and only then rolls off, one at a time', async () => {
  const { sim } = await lineUp(['start', 'chute', 'hole', 'straight', 'finish'], WORLDS.earth.g);
  const hole = sim.machines.find(m => m instanceof Hole) as Hole, s = hole.spec, order: string[] = [];
  expect(Math.hypot(s.exit.x - s.c.x, s.exit.z - s.c.z)).toBeGreaterThan(8);
  for (let t = 0; t < 90 && sim.home < 10; t += STEP) {
    sim.step();
    for (const e of sim.events) if (e.type === 'beamout' || e.type === 'beamin' || e.type === 'warp') order.push(e.type);
    sim.events.length = 0;
    const beams = sim.marbles.filter(m => m.beam);
    expect(beams.filter(m => m.beam!.way < 0).length).toBeLessThanOrEqual(1);
    expect(beams.filter(m => m.beam!.way > 0).length).toBeLessThanOrEqual(1);
    for (const m of beams) expect(m.held).toBe(true);
  }
  expect(sim.home).toBe(10);
  for (const k of ['beamout', 'beamin', 'warp']) expect(order.filter(o => o === k).length, k).toBe(10);
  expect(order.slice(0, 1)).toEqual(['beamout']);
}, 60000);

test('Follow starts from one place: a clear view of the marble from beside and a little behind it', () => {
  const run = new Run(DEMO_RUN), P = run.swept.P;
  for (const i of [0, 60, 200]) {
    const at = { x: P[3 * i], y: P[3 * i + 1], z: P[3 * i + 2] }, a = followVantage(run.swept, run.occluders, at, i);
    expect(followVantage(run.swept, run.occluders, at, i)).toEqual(a);
    if (i) expect(blocked(run.swept, run.occluders, eyeAt(at, a, FOLLOW.radius), at, i)).toBe(false);
  }
});
