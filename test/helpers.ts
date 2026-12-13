import RAPIER from '@dimforge/rapier3d-compat';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { G0 } from '../src/core/constants';

let ready: Promise<void> | null = null;
export const rapier = async () => { await (ready ??= RAPIER.init()); return RAPIER; };

/**
 * `waiting` counts marbles sitting in a toilet that has fewer than it needs to flush. That is the
 * piece working as designed, so a run is clean when home + waiting accounts for every marble.
 */
export interface Outcome { home: number; waiting: number; of: number; seconds: number; maxSpeed: number; strays: number; bad: boolean }

/** Builds the run, drops marbles, and reports how many reached the finish tub. */
export async function play(ids: string[], g: number, marbles = 6, startHeight = 20): Promise<Outcome> {
  const R = await rapier();
  const run = new Run(ids, startHeight);
  if (run.ids.length !== ids.length) throw new Error(`Run rejected at piece ${run.ids.length}: ${ids[run.ids.length]} (${JSON.stringify(run.check(ids[run.ids.length]))})`);
  const sim = new Sim(R);
  sim.setGravity(g);
  sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  // Wheels turn at a fixed rate whatever the gravity, so they get their own allowance.
  const wheels = run.machines.filter(m => m.kind === 'wheel').length;
  const scale = Math.sqrt(G0 / g), gap = 0.5 * scale, limit = (30 + run.swept.n * 0.2 * 1.2) * scale + wheels * (12 + marbles * 2);
  let t = 0, spawned = 0, maxSpeed = 0, bad = false, strays = 0, waiting = 0, settled = 0;
  const seen = new Set<object>();
  const need = Math.min(...run.machines.map(m => (m.kind === 'toilet' ? m.need : Infinity)), Infinity);
  while (t < limit && sim.home < marbles && settled < 4 * scale) {
    waiting = sim.marbles.filter(m => m.held).length;
    settled = spawned === marbles && sim.home + waiting === marbles && waiting < need ? settled + STEP : 0;
    if (spawned < marbles && t >= spawned * gap) { sim.spawn(); spawned++; }
    sim.step(); t += STEP;
    for (const m of sim.marbles) {
      const p = m.body.translation(), v = m.body.linvel(), sp = Math.hypot(v.x, v.y, v.z);
      if (!(p.x === p.x) || !(sp === sp)) bad = true;
      if (sp > maxSpeed) maxSpeed = sp;
      if (!m.home && m.at < 0 && m.lost > 1 && p.y < 0.4 && !seen.has(m)) { seen.add(m); strays++; }
    }
  }
  waiting = sim.marbles.filter(m => m.held).length;
  return { home: sim.home, waiting, of: marbles, seconds: +t.toFixed(1), maxSpeed: +maxSpeed.toFixed(1), strays, bad };
}

/** What a clean run looks like: every marble got home or is waiting in a toilet that is not yet full. */
export function clean(out: Outcome) {
  return { accounted: out.home + out.waiting, strays: out.strays, bad: out.bad, overfull: out.waiting >= 3 };
}
export const CLEAN = (of: number) => ({ accounted: of, strays: 0, bad: false, overfull: false });
