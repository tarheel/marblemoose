import { expect, test } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Gate } from '../src/core/machines';
import { WORLDS } from '../src/core/constants';

test('the start pen shuffles which racer stands where, and the race still gets every racer home', async () => {
  let seed = 5; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const a = Gate.randomSpots(10, rand), b = Gate.randomSpots(10, rand);
  expect([...a].sort((x, y) => x - y)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(a).not.toEqual(b);
  const R = await rapier(), run = new Run(['start', 'straight', 'finish'], 22), sim = new Sim(R), w = WORLDS.jupiter;
  sim.setGravity(w.g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  const marbles = (sim.machines.find(m => m instanceof Gate) as Gate).race(sim, 10, a);
  // Racer k really stands at spot a[k].
  const spots = (sim.machines.find(m => m instanceof Gate) as Gate).spec.spots;
  marbles.forEach((m, k) => { const p = m.body.translation(); expect(Math.hypot(p.x - spots[a[k]].x, p.z - spots[a[k]].z)).toBeLessThan(0.05); });
  for (let t = 0; t < 90 && sim.home < 10; t += STEP) { sim.step(); sim.events.length = 0; }
  expect(sim.home).toBe(10);
}, 120000);
