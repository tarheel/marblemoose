// Disasters on runs with tunnels (docs/handoffs/TUNNELS.md, design step 5): what the sky and the surface reach, what
// the ground and water reach, and Rebuild after them.
import { describe, expect, test } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Gate } from '../src/core/machines';
import { WORLDS } from '../src/core/constants';
import { REACH, CELL, gridTerrain } from '../src/core/terrain';
import { tunnelsOf, BORE } from '../src/core/tunnels';
import { breakable, exposed, openPointsOf, pointsOf, inTunnel, startDisaster, Earthquake, Flood, Meteor, type DisasterKind } from '../src/core/disasters';

const N = 2 * REACH / CELL + 1;
const h = new Float32Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = -REACH + i * CELL; h[j * N + i] = Math.max(0, Math.min(14, 30 - Math.abs(x - 60))); }
/** A plateau 14 high from x = 44 to 76, its sides 1 in 1, across the way. */
const plateau = gridTerrain('hills', 0, 0, -Infinity, h);

/** Long pieces from 18 high straight through the plateau, and the finish beyond it: pieces 6 to 8 are wholly in the tunnel. */
function tunnelRun(): Run {
  const run = new Run(['start'], 18, [], plateau);
  for (let k = 0; k < 30; k++) {
    if (run.placements[run.placements.length - 1].at.x > 80 && run.check('finish').ok) break;
    if (!run.append('long').ok) break;
  }
  run.append('finish');
  return run;
}
const BURIED = [6, 7, 8];

async function laid(run: Run) {
  const sim = new Sim(await rapier(), plateau);
  sim.setGravity(WORLDS.earth.g); sim.setTrack(run.swept, run.extras, run.finish, run.machines); sim.setTunnels(tunnelsOf(run));
  return sim;
}
function play(sim: Sim, run: Run, kind: DisasterKind, seed: number, aim = -1) {
  const d = startDisaster(kind, run, seed, undefined, aim);
  for (let t = 0; !d.done; t += STEP) {
    if (t > 60) throw new Error(`${kind} never ended`);
    sim.step(); d.step(sim, STEP); sim.events.length = 0;
  }
  d.dispose(sim);
  return d;
}

describe('disasters and tunnels', () => {
  const run = tunnelRun();
  test('the run: a tunnel with three pieces wholly in it', () => {
    expect(run.ended).toBe(true);
    const tn = tunnelsOf(run)!;
    expect(tn.portals.map(p => p.piece)).toEqual([5, 9]);
    for (const i of BURIED) expect(openPointsOf(run, i)).toEqual([]);
    for (const i of [5, 9]) { expect(openPointsOf(run, i).length).toBeGreaterThan(0); expect(openPointsOf(run, i).length).toBeLessThan(pointsOf(run, i).length); }
    expect(exposed(run)).toEqual(breakable(run).filter(i => !BURIED.includes(i)));
    const mid = run.placements[7].at;
    expect(inTunnel(run, mid.x, mid.y, mid.z)).toBe(true);
    expect(inTunnel(run, mid.x, 14.5, mid.z)).toBe(false);                      // on the hill over it
    const open = run.placements[2].at;
    expect(inTunnel(run, open.x, open.y, open.z)).toBe(false);
    // With no tunnel, nothing changes: every point is open.
    const flat = new Run(['start', 'straight', 'curve-l', 'straight', 'finish'], 16);
    for (const i of breakable(flat)) expect(openPointsOf(flat, i)).toEqual(pointsOf(flat, i));
    expect(exposed(flat)).toEqual(breakable(flat));
  });

  test.each(['meteor', 'lightning', 'tornado', 'wildfire', 'eruption', 'beavers', 'candy', 'hail'] as DisasterKind[])('the %s never breaks track wholly in a tunnel', async kind => {
    for (let seed = 1; seed <= 6; seed++) {
      const sim = await laid(run);
      play(sim, run, kind, seed * 977);
      for (const i of BURIED) expect(sim.broken.has(i), `${kind} seed ${seed} piece ${i}`).toBe(false);
    }
  }, 120_000);

  test('a meteor aimed at track in a tunnel lands on the hill over it and leaves the tunnel whole', async () => {
    const sim = await laid(run);
    const d = new Meteor(run, (() => { let s = 5; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })(), undefined, 7);
    expect(d.target).toBe(7);
    expect(d.at.y).toBeCloseTo(plateau.height(d.at.x, d.at.z), 3);
    for (let t = 0; !d.done; t += STEP) { sim.step(); d.step(sim, STEP); }
    expect([...sim.broken]).toEqual([]);
    expect(d.events.some(e => e.type === 'impact')).toBe(true);
  });

  test('the earthquake shakes but does not bring down track in a tunnel; a crack across the tunnel breaks it there', async () => {
    for (let seed = 1; seed <= 8; seed++) {
      const q = startDisaster('earthquake', run, seed) as Earthquake;
      for (const wave of q.doomed) for (const i of BURIED) expect(wave.includes(i)).toBe(false);
    }
    const sim = await laid(run), tn = tunnelsOf(run)!;
    const q = new Earthquake(run, (() => { let s = 11; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })(), undefined, 7);
    expect(q.fault).not.toBeNull();
    for (let t = 0; !q.done; t += STEP) { sim.step(); q.step(sim, STEP); }
    expect(sim.broken.has(7)).toBe(true);
    expect(sim.terrain).not.toBe(plateau);                                       // cracked
    // The crack's trench and the tunnel's compose: the physics ground under the tunnel is never above either.
    const cracked = tn.ground(sim.terrain), whole = tn.ground(plateau);
    for (let i = 0; i < tn.total; i++) {
      if (tn.kind[i] !== BORE) continue;
      const x = tn.P[3 * i], z = tn.P[3 * i + 2];
      expect(cracked.height(x, z)).toBeLessThanOrEqual(Math.min(whole.height(x, z), sim.terrain.height(x, z)) + 1e-3);
    }
    // Rebuild: the ground back, everything mended, and a race of ten all home.
    sim.setTerrain(plateau); sim.rebuild();
    expect(sim.broken.size).toBe(0);
    const n = (sim.machines.find(m => m instanceof Gate) as Gate).race(sim, 10).length;
    for (let t = 0; t < 200 && sim.home < n; t += STEP) { sim.step(); sim.events.length = 0; }
    expect(sim.home).toBe(n);
  }, 120_000);

  test('a flood fills a tunnel below its level and washes out the track there; it rises from the tunnel floor, not the hilltop', async () => {
    let buriedHit = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const f = startDisaster('flood', run, seed) as Flood;
      expect(f.line).toBeLessThan(12);                                         // never the hilltop's 14 and more
      const sim = await laid(run);
      for (let t = 0; !f.done; t += STEP) { sim.step(); f.step(sim, STEP); sim.events.length = 0; }
      for (const i of breakable(run)) {
        const low = Math.min(...pointsOf(run, i).map(q => q.y));
        if (low < f.line - 0.05) expect(sim.broken.has(i), `seed ${seed} piece ${i}`).toBe(true);
      }
      if (BURIED.some(i => sim.broken.has(i))) buriedHit++;
    }
    expect(buriedHit).toBeGreaterThan(0);
  }, 120_000);
});
