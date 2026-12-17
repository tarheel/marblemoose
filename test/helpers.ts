import RAPIER from '@dimforge/rapier3d-compat';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { G0, START_HEIGHT, RACERS, MARBLE_KINDS } from '../src/core/constants';
import { Gate } from '../src/core/machines';

let ready: Promise<void> | null = null;
export const rapier = async () => { await (ready ??= RAPIER.init()); return RAPIER; };

export interface Outcome { home: number; of: number; seconds: number; maxSpeed: number; strays: number; bad: boolean; /** How often each mechanism event happened (drum hits are counted per pad, as drum0, drum1, ...). */ events: Record<string, number> }

/** Builds the run, drops marbles, and reports how many reached the finish tub. */
export async function play(ids: string[], g: number, marbles = 6, startHeight = 20): Promise<Outcome> {
  const R = await rapier();
  const run = new Run(ids, startHeight);
  if (run.ids.length !== ids.length) throw new Error(`Run rejected at piece ${run.ids.length}: ${ids[run.ids.length]} (${JSON.stringify(run.check(ids[run.ids.length]))})`);
  const sim = new Sim(R);
  sim.setGravity(g);
  sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  // Feeders let marbles through one at a time, so each one adds to the time a run needs.
  // Trains carry five marbles a trip and come round every half minute or more, so count them as several feeders.
  const metered = run.machines.reduce((n, m) => n + (m.kind === 'toilet' ? 0 : m.kind === 'train' || m.kind === 'coaster' ? 3 : 1), 0);
  const scale = Math.sqrt(G0 / g), gap = 0.5 * scale, limit = (30 + run.swept.n * 0.2 * 1.2 + metered * (25 + marbles * 4)) * scale;
  let t = 0, spawned = 0, maxSpeed = 0, bad = false, strays = 0;
  const seen = new Set<object>(), events: Record<string, number> = {};
  while (t < limit && sim.home < marbles) {
    // Marbles of every kind, in the racers' order (so steel, glass and bubble ones), waiting while the top of the track is occupied.
    if (spawned < marbles && t >= spawned * gap && sim.spawn(MARBLE_KINDS[RACERS[spawned % RACERS.length].kind].heft)) spawned++;
    sim.step(); t += STEP;
    for (const e of sim.events) { const k = e.type + (e.type === 'drum' || e.type === 'boing' ? e.which : ''); events[k] = (events[k] ?? 0) + 1; }
    sim.events.length = 0;
    for (const m of sim.marbles) {
      const p = m.body.translation(), v = m.body.linvel(), sp = Math.hypot(v.x, v.y, v.z);
      if (!(p.x === p.x) || !(sp === sp)) bad = true;
      if (sp > maxSpeed) maxSpeed = sp;
      if (!m.home && m.at < 0 && m.lost > 1 && p.y < 0.4 && !seen.has(m)) { seen.add(m); strays++; }
    }
  }
  return { home: sim.home, of: marbles, seconds: +t.toFixed(1), maxSpeed: +maxSpeed.toFixed(1), strays, bad, events };
}

/** What a clean run looks like: every marble got home, none fell off, nothing blew up. */
export function clean(out: Outcome) { return { home: out.home, strays: out.strays, bad: out.bad }; }
export const CLEAN = (of: number) => ({ home: of, strays: 0, bad: false });

/**
 * How fast a feeder works through a burst of marbles: the average and the longest gap between
 * marbles going through its trapdoor, in seconds as they would be on Earth.
 */
export async function pace(ids: string[], g: number, marbles: number) {
  const R = await rapier(), run = new Run(ids, 26), sim = new Sim(R);
  if (run.ids.length !== ids.length) throw new Error('Run rejected: ' + ids.join(' '));
  sim.setGravity(g);
  sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  const scale = Math.sqrt(G0 / g), drops: number[] = [];
  const feed = (sim.machines.find(m => 'feed' in m) as unknown as { feed: { open: boolean } }).feed;
  let spawned = 0, t = 0, was = false;
  while (t < (40 + marbles * 8) * scale && sim.home < marbles) {
    if (spawned < marbles && t >= spawned * 0.5 * scale && sim.spawn()) spawned++;
    sim.step(); t += STEP; sim.events.length = 0;
    if (feed.open && !was) drops.push(t / scale);
    was = feed.open;
  }
  const gaps = drops.slice(1).map((d, i) => d - drops[i]);
  return { home: sim.home, mean: +(gaps.reduce((a, b) => a + b, 0) / Math.max(1, gaps.length)).toFixed(2), worst: +Math.max(0, ...gaps).toFixed(2) };
}

/**
 * Runs a race: n racers lined up in the start's pen, released together by the gate. Reports, as
 * play() does, plus the order they finished in (racer numbers; 0 is the one at the front left).
 */
export async function race(ids: string[], g: number, n: number, start = START_HEIGHT) {
  const R = await rapier(), run = new Run(ids, start);
  if (run.ids.length !== ids.length) throw new Error(`Run rejected at piece ${run.ids.length}: ${ids[run.ids.length]} (${JSON.stringify(run.check(ids[run.ids.length]))})`);
  const sim = new Sim(R);
  sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  const gate = sim.machines.find(m => m instanceof Gate) as Gate;
  gate.race(sim, n);
  const metered = run.machines.reduce((k, m) => k + (m.kind === 'toilet' || m.kind === 'gate' || m.kind === 'tornado' || m.kind === 'pegs' ? 0 : m.kind === 'train' || m.kind === 'coaster' ? 3 : 1), 0);
  const scale = Math.sqrt(G0 / g), limit = (30 + run.swept.n * 0.2 * 1.2 + metered * (25 + n * 4)) * scale;
  let t = 0, maxSpeed = 0, bad = false, strays = 0;
  const seen = new Set<object>();
  while (t < limit && sim.home < n) {
    sim.step(); t += STEP; sim.events.length = 0;
    // The gate opens 1.5 s in and the pen empties in a few more. If nobody has reached the track well after that, say so
    // rather than run out the clock as if the race had merely been slow.
    if (t > 20 * scale && t - STEP <= 20 * scale && !sim.marbles.some(m => m.reach > 5)) throw new Error(`No racer left the start pen in 20 s (${ids.join(' ')}, start ${start}, g ${g})`);
    for (const m of sim.marbles) {
      const p = m.body.translation(), v = m.body.linvel(), sp = Math.hypot(v.x, v.y, v.z);
      if (!(p.x === p.x) || !(sp === sp)) bad = true;
      if (sp > maxSpeed) maxSpeed = sp;
      if (!m.home && m.at < 0 && m.lost > 1 && p.y < 0.4 && !seen.has(m)) { seen.add(m); strays++; }
    }
  }
  return { home: sim.home, of: n, seconds: +t.toFixed(1), maxSpeed: +maxSpeed.toFixed(1), strays, bad, order: sim.finished.map(m => m.racer) };
}

/** How shuffled a finishing order is: the share of pairs of racers that swapped places from the start line (0 none, 1 all). */
export function shuffle(order: number[]): number {
  let swapped = 0, pairs = 0;
  for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) { pairs++; if (order[i] > order[j]) swapped++; }
  return pairs ? swapped / pairs : 0;
}
