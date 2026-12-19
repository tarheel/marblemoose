// @ts-nocheck
// Wide check for the terrain maps (docs/handoffs/TERRAIN.md). Copy into test/ to run, remove afterward. Settings by
// environment: MAPS="hills:0,hills:1,flat:0" RUNS=40 RACE=1 OUT=/tmp/terrain_wide.txt. Map ids are terrain.ts's, hidden ones
// included: the summit Mountain is "summit:3,summit:0,summit:1,summit:77,summit:4242", the first Mountain "mountain:0".
// For each map and seed: random runs built the way a player would (only pieces the rules allow, coaster lines
// included), the share of builder steps where no piece fits (steps before it starts looking for a place to finish), and with RACE=1 a race of ten at Jupiter's gravity on
// each run, counting marbles home, lost to the ground, lost to water and stranded (anything else not home).
import * as fs from 'fs';
import { test } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Gate } from '../src/core/machines';
import { PIECES } from '../src/core/pieces';
import { WORLDS, G0, MR } from '../src/core/constants';
import { makeTerrain } from '../src/core/terrain';
import { noTunnels } from '../src/core/tunnels';

const OUT = process.env.OUT ?? '/tmp/terrain_wide.txt';
const log = (...a) => fs.appendFileSync(OUT, a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ') + '\n');
const middle = PIECES.filter(p => !p.role).map(p => p.id);
const COASTER_LINES = [['coaster', 'cst-lift', 'cst-drop', 'cst-end'], ['coaster', 'cst-lift', 'cst-drop', 'cst-loop', 'cst-end'], ['coaster', 'cst-lift', 'cst-drop', 'cst-hill', 'cst-r', 'cst-end']];
function lcg(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function fits(run, line) { const probe = new Run(run.ids, run.startHeight, [], run.terrain); return probe.ids.length === run.ids.length && line.every(id => probe.append(id).ok); }

/** The random builder of test/pieces.test.ts, on a terrain, counting the steps where nothing fits. */
export function randomRun(seed, length, terrain) {
  const rnd = lcg(seed), run = new Run(['start'], undefined, [], terrain);
  let steps = 0, stuck = 0;
  for (let guard = 0; guard < 80 && !run.ended; guard++) {
    const wantFinish = run.ids.length >= length;
    if (wantFinish && run.append('finish').ok) break;
    const ok = middle.filter(id => run.check(id).ok && (!wantFinish || id === 'lift' || id === 'straight'));
    if (!wantFinish) for (const line of COASTER_LINES) if (fits(run, line)) ok.push(line);
    if (!wantFinish) steps++;
    if (!ok.length) { if (!wantFinish) stuck++; if (!run.append('finish').ok) run.undo(); continue; }
    const pick = ok[Math.floor(rnd() * ok.length)];
    for (const id of typeof pick === 'string' ? [pick] : pick) run.append(id);
  }
  while (!run.ended && !run.append('finish').ok) { if (!run.undo()) break; }
  return { ids: run.ids, steps, stuck, ended: run.ended };
}

async function raceOn(ids, terrain) {
  const R = await rapier(), run = new Run(ids, undefined, [], terrain), sim = new Sim(R, terrain), g = WORLDS.jupiter.g;
  sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  (sim.machines.find(m => m instanceof Gate)).race(sim, 10);
  const metered = run.machines.reduce((k, m) => k + (m.kind === 'toilet' || m.kind === 'gate' || m.kind === 'tornado' || m.kind === 'pegs' ? 0 : m.kind === 'train' || m.kind === 'coaster' ? 3 : 1), 0);
  const scale = Math.sqrt(G0 / g), limit = (30 + run.swept.n * 0.2 * 1.2 + metered * 65) * scale;
  let t = 0;
  for (; t < limit && sim.home < 10; t += STEP) { sim.step(); sim.events.length = 0; }
  let ground = 0, water = 0, stranded = 0;
  for (const m of sim.marbles) {
    if (m.home) continue;
    const p = m.body.translation();
    if (p.y < sim.water + MR) water++;
    else if (m.at < 0 && p.y < terrain.height(p.x, p.z) + 0.6) ground++;
    else stranded++;
  }
  return { home: sim.home, ground, water, stranded, secs: +t.toFixed(1) };
}

const maps = (process.env.MAPS ?? 'flat:0,hills:0').split(',').map(s => { const [id, seed] = s.split(':'); return { id, seed: +seed }; });
const RUNS = +(process.env.RUNS ?? 40), RACE = process.env.RACE === '1';
for (const m of maps) test(`${m.id} ${m.seed}`, async () => {
  const terrain = noTunnels(makeTerrain(m.id, m.seed));        // random runs bore no tunnels yet (TUNNELS.md step 4)
  const sum = { runs: 0, steps: 0, stuck: 0, trapped: 0, home: 0, ground: 0, water: 0, stranded: 0, unfinished: 0 };
  for (let k = 1; k <= RUNS; k++) {
    const b = randomRun(k * 7919, 6 + (k % 9), terrain);
    sum.runs++; sum.steps += b.steps; sum.stuck += b.stuck; if (b.stuck) sum.trapped++;
    if (!b.ended) { sum.unfinished++; continue; }
    if (!RACE) continue;
    const r = await raceOn(b.ids, terrain);
    sum.home += r.home; sum.ground += r.ground; sum.water += r.water; sum.stranded += r.stranded;
    if (r.home < 10) log(`  ${m.id}:${m.seed} run ${k} not all home`, r, b.ids.join(' '));
  }
  log(`${m.id}:${m.seed}`, { ...sum, noFit: +(100 * sum.stuck / sum.steps).toFixed(1), stuckRuns: +(100 * sum.trapped / sum.runs).toFixed(1) });
}, 3_600_000);
