import { describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Coaster, Trains } from '../src/core/machines';

/** Railways and coasters a disaster breaks part of (owner, 2026-12-25): the rest stands, and trains run off at the gap. */
const RAIL = ['start', 'station', 'rail', 'rail', 'rail-l', 'rail', 'station-end', 'straight', 'finish'];
const COAST = ['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-r', 'cst-end', 'finish'];

async function laid(ids: string[]) {
  await RAPIER.init();
  const run = new Run(ids, 16);
  expect(run.ids).toEqual(ids);
  const sim = new Sim(RAPIER as never);
  sim.setTrack(run.swept, run.extras, run.finish, run.machines); sim.setTunnels(null);
  return { run, sim };
}
const go = (sim: Sim, secs: number, each?: () => void) => { for (let t = 0; t < secs; t += STEP) { sim.step(); each?.(); sim.events.length = 0; } };
const drop = (sim: Sim, n: number) => { let left = n; go(sim, n * 2, () => { if (left && sim.spawn()) left--; }); return n - left; };
const finite = (p: { x: number; y: number; z: number }) => Number.isFinite(p.x + p.y + p.z);

describe('a railway with a gap', () => {
  it('keeps its trains until each comes to the gap; then it falls, and lies on the ground', async () => {
    const { run, sim } = await laid(RAIL), tr = sim.machines.find(m => m instanceof Trains) as Trains;
    go(sim, 1);
    const high = tr.poses()[0].car.y;
    sim.breakPieces([3]);
    expect([...sim.broken]).toEqual([3]);
    expect(sim.machines).toContain(tr);
    let fell = 0;
    go(sim, tr.period * 1.2, () => { for (const e of sim.events) if (e.type === 'derail') fell++; });
    expect(fell).toBeGreaterThan(1);
    expect(tr.wrecked).toBe(true);
    go(sim, 4);
    for (const p of tr.poses()) for (const v of [p.engine, p.car]) { expect(finite(v)).toBe(true); expect(v.y).toBeLessThan(high - 3); expect(v.y).toBeGreaterThan(-1); }
    // Played backward on Rebuild they come back to the line.
    tr.wreck.gather(0); const lie = tr.poses()[0].car.y; tr.wreck.gather(1);
    expect(lie).toBeLessThan(high - 3); expect(tr.poses()[0].car.y).toBeGreaterThan(high - 1.5);
    void run;
  }, 60000);

  it('lets everyone off: nobody is left waiting for a train, whichever piece broke', async () => {
    for (const piece of [1, 3, 6]) {
      const { sim } = await laid(RAIL), tr = sim.machines.find(m => m instanceof Trains) as Trains;
      expect(drop(sim, 8)).toBeGreaterThan(5);
      go(sim, 6);
      sim.breakPieces([piece]);
      go(sim, tr.period * 1.3 + 12);
      expect(tr.wrecked, `piece ${piece}`).toBe(true);
      for (const m of sim.marbles) { expect(m.held && !m.home, `held, piece ${piece}`).toBe(false); expect(m.riding).toBe(false); expect(finite(m.body.translation())).toBe(true); }
      const bodies = sim.world.bodies.len();
      sim.rebuild(); void bodies;
      const next = sim.machines.find(m => m instanceof Trains) as Trains;
      expect(next.wreck.size).toBe(0); expect(next.station).toBe(true);
    }
  }, 120000);

  it('trains nowhere near the gap still run while the rest falls', async () => {
    const { sim } = await laid(RAIL), tr = sim.machines.find(m => m instanceof Trains) as Trains;
    sim.breakPieces([4]);
    go(sim, 0.5);
    expect(tr.wreck.size).toBeLessThan(2 * tr.count);
  });
});

describe('a coaster with a gap', () => {
  it('its cars fly off at the gap and spill their riders; nobody waits for the next ride', async () => {
    for (const piece of [1, 3, 4, 5]) {
      const { sim } = await laid(COAST), c = sim.machines.find(m => m instanceof Coaster) as Coaster;
      expect(drop(sim, 6)).toBeGreaterThan(3);
      let rode = 0;
      go(sim, 60, () => { if (c.phase === 'out') { if (!rode) sim.breakPieces([piece]); rode = Math.max(rode, c.riders); } });
      expect(rode, `piece ${piece}`).toBeGreaterThan(0);
      expect(c.wrecked, `piece ${piece}`).toBe(true);
      for (const p of c.poses()) { expect(finite(p)).toBe(true); expect(p.y).toBeLessThan(6); }
      for (const p of c.barPoses()) expect(finite(p)).toBe(true);
      for (const m of sim.marbles) expect(m.held && !m.home, `held, piece ${piece}`).toBe(false);
      sim.rebuild();
      expect((sim.machines.find(m => m instanceof Coaster) as Coaster).wreck.size).toBe(0);
    }
  }, 120000);
});
