// @ts-nocheck
// Wide check for the pinball table (copy into test/ as zz_wide_pinball_<world>.test.ts): the crane/rocket check plus a count of flips and bumper shakes.
// Wide check for a piece that hands marbles on one at a time (written for the rocket and the claw crane). Copy into test/
// as zz_wide_<piece>_<world>.test.ts (the piece and world are read from the file name), run it, and remove it afterward.
// Races of ten after many lead-ins, start heights and followers; then streams of 1 and 25 marbles. Logs to /tmp/wide.txt.
import * as fs from 'fs';
import { test } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Gate } from '../src/core/machines';
import { WORLDS } from '../src/core/constants';
import { Pinball } from '../src/core/pinball';
const stats = { flips: 0, shakes: 0, races: 0 };
const [, id, world] = /zz_wide_(\w+)_(\w+)\.test/.exec(import.meta.url)!;
const w = WORLDS[world];
const log = (...a) => fs.appendFileSync('/tmp/wide.txt', [id, w.label, ...a].map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n');
const LEADS = [[], ['straight'], ['long'], ['curve-l'], ['curve-r'], ['chute'], ['chute', 'chute'], ['drop'], ['drop', 'drop'], ['chute', 'drop'], ['spiral-l'], ['s-r'], ['wave'], ['uturn-l'],
  ['plinko'], ['lanes'], ['well'], ['pinball'], ['lift'], ['frog'], ['volcano'], ['pileup'], ['camelback'], ['helix-r'], ['toilet'], ['tornado'], ['drums'], ['wheel']];
const STARTS = w.label === 'Moon' ? [18, 26] : [16, 19, 22, 25, 28, 31], NEXT = ['straight', 'curve-r'];

/** One race (or stream) through `ids`: how many got home, fell off, and were left behind (stranded on the track, or held in a mechanism). */
async function go(ids: string[], start: number, n: number, stream: boolean) {
  const R = await rapier(), run = new Run(ids, start);
  if (run.ids.length !== ids.length) return null;
  const sim = new Sim(R); sim.setGravity(w.g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  if (!stream) (sim.machines.find(m => m instanceof Gate) as Gate).race(sim, n);
  const scale = Math.sqrt(9.81 / w.g), limit = (60 + n * 12) * scale;
  let t = 0, spawned = 0; const fell = new Set();
  for (; t < limit && sim.home < n; t += STEP) {
    if (stream && spawned < n && t >= spawned * 0.5 * scale && sim.spawn()) spawned++;
    sim.step(); sim.events.length = 0;
    for (const m of sim.marbles) { const p = m.body.translation(); if (!m.home && m.at < 0 && m.lost > 1 && p.y < 0.4) fell.add(m); }
  }
  for (const m of sim.machines) if (m instanceof Pinball) { stats.flips += m.flipped; stats.shakes += m.shakes; } stats.races++;
  const left = sim.marbles.filter(m => !m.home && !fell.has(m));
  return { home: sim.home, fell: fell.size, held: left.filter(m => m.held).length, stranded: left.filter(m => !m.held).length, t: +(t / scale).toFixed(0),
    where: left.slice(0, 3).map(m => { const p = m.body.translation(); return [m.at, +p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]; }) };
}

test(`${id} on ${world}`, async () => {
  let races = 0, clean = 0, bad = [];
  for (const lead of LEADS) for (const start of STARTS) for (const next of NEXT) {
    const ids = ['start', ...lead, id, next, 'finish'], out = await go(ids, start, 10, false);
    if (!out) continue;
    races++;
    if (out.home === 10) clean++; else { bad.push({ ids: ids.join(' '), start, ...out }); log('BAD', ids.join(' '), start, out); }
  }
  log('races', races, 'clean', clean, 'refused-or-skipped', LEADS.length * STARTS.length * NEXT.length - races);
  for (const n of [1, 25]) for (const lead of [[], ['chute', 'chute'], ['drop'], ['drop', 'drop'], ['plinko'], ['lift'], ['spiral-l'], ['well']]) {
    const ids = ['start', ...lead, id, 'straight', 'finish'], out = await go(ids, 22, n, true);
    log('stream', n, ids.join(' '), out);
  }
  log('stats', stats);
}, 7200000);
