import { describe, expect, it } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Gate } from '../src/core/machines';
import { WORLDS } from '../src/core/constants';
import { makeTerrain } from '../src/core/terrain';
import { CreatureAttack, exposed, openPointsOf, startDisaster } from '../src/core/disasters';
import type { Part } from '../src/core/creatures/creature';
import { CREATURES } from '../src/core/creatures';

const RUNS: { ids: string[]; land: string; start: number }[] = [
  { ids: ['start', 'chute', 'curve-l', 'straight', 'spiral-l', 'curve-r', 'finish'], land: 'flat', start: 18 },
  { ids: ['start', 'chute', 'curve-l', 'straight', 'spiral-l', 'curve-r', 'chute', 'finish'], land: 'mountain', start: 18 },
  { ids: ['start', 'chute', 'curve-l', 'straight', 'spiral-l', 'curve-r', 'finish'], land: 'island', start: 18 },
  { ids: ['start', 'straight', 'curve-l', 'finish'], land: 'hills', start: 8 },
];

/** Plays a creature's whole attack during a race of ten, and looks after it at every step. */
async function attack(kind: string, k: number, aim: number, seed: number) {
  const R = await rapier(), run = new Run(RUNS[k].ids, RUNS[k].start, [], makeTerrain(RUNS[k].land)), sim = new Sim(R);
  if (run.ids.length !== RUNS[k].ids.length) throw new Error(`run ${k} rejected at ${RUNS[k].ids[run.ids.length]}`);
  sim.setTerrain(run.terrain); sim.setGravity(WORLDS.earth.g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  (sim.machines.find(m => m instanceof Gate) as Gate).race(sim, 10);
  const before = JSON.stringify(run.placements.map(p => p.at)), others = () => sim.world.bodies.len() - sim.marbles.length;
  for (let t = 0; t < 2; t += STEP) { sim.step(); sim.events.length = 0; }
  const bodies = others(), d = startDisaster(kind as never, run, seed, sim.broken, aim) as CreatureAttack; let t = 0, first = Infinity, worst = 0, slow = '', ghost = ''; const did = new Set<string>(), log: string[] = [];
  for (; !d.done && t < 60; t += STEP) {
    sim.step(); const a = performance.now(); d.step(sim, STEP); const took = performance.now() - a; if (took > worst) { worst = took; slow = `${d.creature.act}@${t.toFixed(1)}`; } sim.events.length = 0;
    for (const e of d.events) { if (e.type === 'creature') did.add(e.what); if (e.type === 'break') { first = Math.min(first, t); log.push(`${t.toFixed(1)}:${sim.broken.size}`); } } d.events.length = 0;
    const c = d.creature; for (const p of [c, ...c.hands, ...c.feet]) if (![p.x, p.y, p.z].every(Number.isFinite)) throw new Error(`${kind} went NaN in ${c.act}`);
    // Its body never stands inside track that is still whole (the piece its head or a hand is busy with may be touched by those).
    if (c.visible && Math.round(t / STEP) % 6 === 0) {
      const solid = (c as unknown as { parts(): Part[] }).parts().filter(p => !p.soft);
      for (const i of exposed(run, sim.broken)) for (const q of openPointsOf(run, i)) for (const p of solid) if (Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < p.r) ghost ||= `piece ${i} in ${c.act} at ${t.toFixed(1)}`;
    }
    for (const m of sim.marbles) { const p = m.body.translation(); if (!(p.x === p.x)) throw new Error('a marble went NaN'); }
  }
  return { run, sim, d, t, first, worst, slow, ghost, did, log, left: others() - bodies, same: JSON.stringify(run.placements.map(p => p.at)) === before };
}

/** Set to console.log to see how each attack went. */
const SHOW = null as ((...a: unknown[]) => void) | null;

describe('giant creatures', () => {
  for (const { id } of CREATURES) it(`${id} breaks the piece it is sent to, ends in good time, and cleans up`, async () => {
    for (const [k, r] of RUNS.entries()) for (const aim of [1, r.ids.length - 2]) {
      const a = await attack(id, k, aim, 3 + k), where = `${id} on ${r.land}, piece ${aim}`;
      (SHOW as ((...a: unknown[]) => void) | null)?.(where, a.t.toFixed(1), 'first', a.first.toFixed(1), 'worst ms', a.worst.toFixed(1), a.slow, [...a.did].join(' '), a.log.join(' '));
      expect(a.d.hit, where).toContain(aim); expect(a.t, where).toBeLessThan(40); expect(a.worst, `${where}: slowest step (${a.slow})`).toBeLessThan(1500); expect(a.first, where).toBeLessThan(22);
      expect(a.ghost, `${where}: went through track`).toBe('');
      expect(a.sim.broken.has(0) || a.sim.broken.has(r.ids.length - 1), where).toBe(false);
      expect(a.left, `${where}: bodies left`).toBe(0); expect(a.same, where).toBe(true); expect(a.d.held.size === 0 || [...a.d.held.values()].every(h => h.v), `${where}: every piece let go`).toBe(true);
      a.d.dispose(a.sim);
    }
  }, 240000);
});
