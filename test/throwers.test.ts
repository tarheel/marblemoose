import { expect, test } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP, type Marble } from '../src/core/sim';
import { Trebuchet } from '../src/core/machines';
import { TREB } from '../src/core/pieces';
import { WORLDS, G0 } from '../src/core/constants';

declare const process: { env: Record<string, string | undefined> };

/**
 * Throws marbles one at a time with the trebuchet and reports where each first came down, relative to the funnel's middle:
 * how far past it (across the track, the way it is thrown), how far along the track, and how far below the rim.
 */
async function throws(g: number, n: number) {
  const R = await rapier(), run = new Run(['start', 'straight', 'trebuchet', 'straight', 'finish'], 16), sim = new Sim(R);
  sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  const tr = sim.machines.find(m => m instanceof Trebuchet) as Trebuchet, f = tr.spec.funnel, c = Math.cos(tr.spec.yaw), s = Math.sin(tr.spec.yaw);
  const landed: { past: number; along: number; below: number }[] = [], flying = new Map<Marble, number>();
  let spawned = 0, was = '';
  for (let t = 0; t < 30 * n * Math.sqrt(G0 / g) && sim.home < n; t += STEP) {
    if (spawned < n && t > spawned * 4 * Math.sqrt(G0 / g) && sim.spawn()) spawned++;
    const cup = tr.phase === 'throw' ? tr.inCup(sim) : [];
    sim.step(); sim.events.length = 0;
    if (was === 'throw' && tr.phase === 'hold') for (const m of cup) flying.set(m, 0);
    was = tr.phase;
    for (const [m, prev] of flying) {
      const v = m.body.linvel(), sp = Math.hypot(v.x, v.y, v.z);
      if (prev > 0 && sp < 0.7 * prev) {
        const p = m.body.translation(), dx = p.x - f.x, dz = p.z - f.z;
        landed.push({ past: -dx * s + dz * c, along: dx * c + dz * s, below: f.y - p.y });
        flying.delete(m);
      } else flying.set(m, sp);
    }
  }
  return { landed, home: sim.home };
}

test('the trebuchet throws every marble the same way, into the funnel, on every world', async () => {
  for (const w of Object.values(WORLDS)) {
    const { landed, home } = await throws(w.g, 3);
    // VITE_CALIBRATE=trebuchet prints where marbles land, for TREB.fit (the funnel is placed by a forecast of the flight).
    if (process.env.VITE_CALIBRATE === 'trebuchet') console.log(w.label, JSON.stringify(landed));
    expect(home, w.label).toBe(3);
    expect(landed.length, w.label).toBe(3);
    for (const l of landed) {
      expect(Math.abs(l.past - TREB.funnel.aim), `${w.label}: ${JSON.stringify(l)}`).toBeLessThan(0.35);
      expect(Math.abs(l.along), `${w.label}: ${JSON.stringify(l)}`).toBeLessThan(0.1);
      expect(Math.abs(l.past - landed[0].past), `${w.label}: throws differ`).toBeLessThan(0.08);
    }
  }
});
