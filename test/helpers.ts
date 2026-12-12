import RAPIER from '@dimforge/rapier3d-compat';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { G0 } from '../src/core/constants';

let ready: Promise<void> | null = null;
export const rapier = async () => { await (ready ??= RAPIER.init()); return RAPIER; };

export interface Outcome { home: number; of: number; seconds: number; maxSpeed: number; strays: number; bad: boolean }

/** Builds the run, drops marbles, and reports how many reached the finish tub. */
export async function play(ids: string[], g: number, marbles = 4, startHeight = 20): Promise<Outcome> {
  const R = await rapier();
  const run = new Run(ids, startHeight);
  if (run.ids.length !== ids.length) throw new Error(`Run rejected at piece ${run.ids.length}: ${ids[run.ids.length]} (${JSON.stringify(run.check(ids[run.ids.length]))})`);
  const sim = new Sim(R);
  sim.setGravity(g);
  sim.setTrack(run.swept, run.extras, run.finish);
  const scale = Math.sqrt(G0 / g), gap = 0.5 * scale, limit = (30 + run.swept.n * 0.2 * 1.2) * scale;
  let t = 0, spawned = 0, maxSpeed = 0, bad = false, strays = 0;
  const seen = new Set<object>();
  while (t < limit && sim.home < marbles) {
    if (spawned < marbles && t >= spawned * gap) { sim.spawn(); spawned++; }
    sim.step(); t += STEP;
    for (const m of sim.marbles) {
      const p = m.body.translation(), v = m.body.linvel(), sp = Math.hypot(v.x, v.y, v.z);
      if (!(p.x === p.x) || !(sp === sp)) bad = true;
      if (sp > maxSpeed) maxSpeed = sp;
      if (!m.home && m.at < 0 && m.lost > 1 && p.y < 0.4 && !seen.has(m)) { seen.add(m); strays++; }
    }
  }
  return { home: sim.home, of: marbles, seconds: +t.toFixed(1), maxSpeed: +maxSpeed.toFixed(1), strays, bad };
}
