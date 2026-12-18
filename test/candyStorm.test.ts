import { describe, expect, it } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Gate } from '../src/core/machines';
import { WORLDS } from '../src/core/constants';
import { offered, rng, startDisaster } from '../src/core/disasters';
import { candyStorm, CANDY_STORM } from '../src/core/candyStorm';

describe('candy storm', () => {
  it('is offered in the Candy scene only, and starts from the picker', () => {
    expect(offered('candy', 'hills', 'candy')).toBe(true);
    expect(offered('candy', 'hills', 'meadow')).toBe(false);
    expect(startDisaster('candy', new Run(['start', 'chute', 'chute', 'finish'], 16), 3, undefined, 1).kind).toBe('candy');
  });

  it('rains sweets, the giant jawbreaker breaks the aimed piece, and nothing is left behind', async () => {
    const R = await rapier(), run = new Run(['start', 'chute', 'drums', 'lift', 'spiral-l', 'finish'], 16), sim = new Sim(R);
    sim.setGravity(WORLDS.jupiter.g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
    (sim.machines.find(m => m instanceof Gate) as Gate).race(sim, 10);
    for (let t = 0; t < 2; t += STEP) { sim.step(); sim.events.length = 0; }
    const bodies = sim.world.bodies.len() - sim.marbles.length;
    const d = candyStorm(run, rng(7), undefined, 2);
    let most = 0;
    for (let t = 0; !d.done; t += STEP) {
      if (t > 60) throw new Error('never ended');
      sim.step(); d.step(sim, STEP); sim.events.length = 0;
      most = Math.max(most, d.sweets.length);
      for (const m of sim.marbles) { const p = m.body.translation(); if (!(p.x === p.x)) throw new Error('a marble went NaN'); }
    }
    expect(d.kind).toBe('candy');
    expect(d.hit).toContain(2);
    expect(d.sweets.length).toBe(0);
    expect(most).toBeGreaterThan(60);
    expect(most).toBeLessThanOrEqual(CANDY_STORM.most);
    expect(d.events.filter(e => e.type === 'hailstone').length).toBeGreaterThan(10);
    expect(d.events.some(e => e.type === 'impact')).toBe(true);
    expect(sim.world.bodies.len() - sim.marbles.length).toBeLessThanOrEqual(bodies);   // less: a broken machine's own bodies go too
  }, 120000);
});
