// Makes candidate runs for Watch mode (src/demo.ts): random runs built the way a keen builder would (lots of
// different thrills, toys and lifts, now and then a railway or coaster line) on a random land, each raced three
// times with ten marbles at its scenery's gravity. A candidate is kept only if every race is clean (all ten home,
// none off the track) and not too slow; it is scored for variety, lead changes and a close finish.
//
//   DEMO_SEED=1 DEMO_RUNS=200 npx vitest run --config tools/demo/vitest.config.ts make
//   then: npx vitest run --config tools/demo/vitest.config.ts pick     (writes src/demoRuns.json)
//
// Candidates go to /tmp/demo/cand-<seed>.json.
import { test } from 'vitest';
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { Run } from '../../src/core/run';
import { Sim, STEP } from '../../src/core/sim';
import { Gate } from '../../src/core/machines';
import { PIECES, pieceDef } from '../../src/core/pieces';
import { WORLDS, G0, NEW_START_HEIGHT } from '../../src/core/constants';
import { makeTerrain, roll, MapId } from '../../src/core/terrain';
import { tunnelsOf } from '../../src/core/tunnels';
import { DEMO_SKINS, demoGravity, type DemoRun } from '../../src/core/demo';

const OUT = '/tmp/demo';
fs.mkdirSync(OUT, { recursive: true });
const RUNS = Number(process.env.DEMO_RUNS ?? 40);
const SEED0 = Number(process.env.DEMO_SEED ?? 1);

function mulberry(seed: number) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const MIDDLE = PIECES.filter(p => !p.role).map(p => p.id);
const PLAIN = new Set(['straight', 'long', 'curve-l', 'curve-r', 'uturn-l', 'uturn-r', 's-l', 's-r', 'chute']);
/** How much a keen builder likes each kind of piece. */
const weight = (id: string) => PLAIN.has(id) ? 1 : pieceDef(id)?.cat === 'thrills' ? 4 : 3;
/** Toys and lifts let marbles through one at a time, which strings a race out: at most this many in a run. */
const TOYS = 4;
const toyish = (id: string) => pieceDef(id)?.cat === 'toys' || pieceDef(id)?.cat === 'lifts';
const MAPS_USED: MapId[] = ['flat', 'hills', 'canyon', 'island', 'summit'];

test.each(Array.from({ length: RUNS }, (_, k) => SEED0 + k))('demo seed %i', async seed => {
  await RAPIER.init();
  const rnd = mulberry(seed * 7919 + 13), pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)], chance = (p: number) => rnd() < p;
  const weighted = (ids: string[]) => { const tot = ids.reduce((s, id) => s + weight(id), 0); let r = rnd() * tot; for (const id of ids) { r -= weight(id); if (r <= 0) return id; } return ids[ids.length - 1]; };
  const map = pick(MAPS_USED), rolled = map !== 'flat' && chance(0.4);
  const seedOf = rolled ? Math.floor(rnd() * 1e6) : undefined;
  const terrain = rolled ? roll(map, -1, mulberry(seedOf!)) : makeTerrain(map);
  const skin = pick(DEMO_SKINS);
  const start = pick([NEW_START_HEIGHT, NEW_START_HEIGHT + 4, NEW_START_HEIGHT + 8]);
  const run = new Run(['start'], start, [], terrain);
  const want = 8 + Math.floor(rnd() * 7);
  const used = new Set<string>();
  let lines = 0;
  for (let k = 0; k < want * 4 && !run.ended; k++) {
    const ok = [...MIDDLE, 'station', 'coaster', 'finish', ...PIECES.filter(p => p.role === 'rail').map(p => p.id)].filter(id => run.check(id).ok);
    if (!ok.length) break;
    if (run.onLine) {
      // On a line: a few pieces, then its end station.
      const ends = ok.filter(id => pieceDef(id)?.ends), more = ok.filter(id => !pieceDef(id)?.ends);
      const id = ends.length && (run.ids.length - run.ids.lastIndexOf(run.onLine === 'rail' ? 'station' : 'coaster') > 3 + rnd() * 3 || !more.length) ? ends[0] : pick(more);
      run.append(id); continue;
    }
    if (run.ids.length >= want && ok.includes('finish')) { run.append('finish'); break; }
    const e = run.end, high = e.y - terrain.height(e.x, e.z);
    const toys = run.ids.filter(toyish).length;
    let cand = ok.filter(id => MIDDLE.includes(id) && (PLAIN.has(id) || !used.has(id)) && (!toyish(id) || toys < TOYS));
    if (lines < 1 && run.ids.length > 2 && run.ids.length < want - 3 && chance(0.12)) cand.push(...ok.filter(id => id === 'station' || id === 'coaster'));
    if (high < 5) { const lifts = ok.filter(id => pieceDef(id)?.cat === 'lifts' && !used.has(id)); if (lifts.length && chance(0.7)) cand = lifts; }
    if (false) { const lifts = cand.filter(id => pieceDef(id)?.cat === 'lifts'); if (lifts.length && chance(0.7)) cand = lifts; }
    if (!cand.length) cand = ok.filter(id => id !== 'finish');
    if (!cand.length) break;
    const id = weighted(cand);
    if (id === 'station' || id === 'coaster') lines++;
    if (run.append(id).ok) used.add(id);
  }
  for (let k = 0; k < 20 && !run.ended && run.ids.length < want + 8; k++) {
    const ok = [...MIDDLE, 'finish', ...PIECES.filter(p => p.role === 'rail').map(p => p.id)].filter(id => run.check(id).ok);
    if (ok.includes('finish')) { run.append('finish'); break; }
    const ends = ok.filter(id => pieceDef(id)?.ends);
    if (ends.length) { run.append(ends[0]); continue; }
    if (!ok.length) { if (!run.undo()) break; continue; }
    run.append(ok.includes('straight') ? 'straight' : pick(ok));
  }
  const tn = tunnelsOf(run), bores = tn ? tn.portals.length / 2 : 0;
  const base = { seed, ids: run.ids, map: { id: terrain.id, seed: terrain.seed }, start, skin };
  const fancy = new Set(run.ids.filter(id => !PLAIN.has(id) && id !== 'start' && id !== 'finish' && !pieceDef(id)?.role));
  if (!run.ended || fancy.size < 4 || bores > 2) { fs.writeFileSync(`${OUT}/cand-${seed}.json`, JSON.stringify({ ...base, kept: false, why: !run.ended ? 'no finish' : bores > 2 ? 'tunnels' : 'plain' })); return; }

  // --- Race it three times, ten marbles from the pen, as the demo will ---
  const g = demoGravity(skin), scale = Math.sqrt(G0 / g);
  const races: { winner: number; last: number; leads: number; gap: number }[] = [];
  let why = '';
  for (let r = 0; r < 3 && !why; r++) {
    const sim = new Sim(RAPIER, terrain);
    sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish, run.machines, true); sim.setTunnels(tn);
    const gate = sim.machines.find(m => m instanceof Gate) as Gate;
    gate.race(sim, 10, Gate.randomSpots(gate.spec.spots.length, rnd));
    let t = 0, leader = -1, leads = -1, winner = -1, stuckFor = 0, best = 0;
    const strays = new Set<object>();
    const home: number[] = [];
    while (t < 200 && sim.home < 10) {
      sim.step(); t += STEP; sim.events.length = 0;
      while (home.length < sim.finished.length) home.push(t);
      if (winner < 0 && sim.home > 0) winner = t;
      let lead = -1, far = -Infinity, prog = sim.home * 1e4;
      for (const m of sim.marbles) {
        const p = m.body.translation();
        if (!(p.x === p.x)) { why = 'NaN'; break; }
        if (!m.home && m.at < 0 && m.lost > 1 && p.y < sim.floor(p.x, p.z) + 0.4) strays.add(m);
        if (!m.home && m.reach > far) { far = m.reach; lead = m.racer; }
        prog += Math.max(0, m.reach);
      }
      // Lead changes once the pen has emptied (the leader counted every quarter second).
      if (t > 4 && sim.home === 0 && Math.round(t / STEP) % Math.round(0.25 / STEP) === 0 && lead >= 0 && lead !== leader) { leader = lead; leads++; }
      if (prog > best + 1) { best = prog; stuckFor = 0; } else stuckFor += STEP;
      if (stuckFor > 40) { why = 'stuck'; break; }
    }
    if (!why && sim.home < 10) why = `only ${sim.home} home`;
    if (!why && strays.size) why = `${strays.size} off the track`;
    if (!why) races.push({ winner: +winner.toFixed(1), last: +t.toFixed(1), leads: Math.max(0, leads), gap: +(home[1] - home[0]).toFixed(2) });
    void scale;
  }
  if (!why && races.some(r => r.last > 110 || r.winner < 15)) why = 'too slow or too short';
  const leads = races.reduce((s, r) => s + r.leads, 0) / Math.max(1, races.length);
  const gap = races.reduce((s, r) => s + r.gap, 0) / Math.max(1, races.length);
  const score = fancy.size * 2 + Math.min(leads, 12) + (gap < 0.5 ? 2 : gap < 1.5 ? 1 : 0) + (bores ? 2 : 0) + (lines ? 2 : 0) - Math.max(0, (races[0]?.last ?? 0) - 100) / 10;
  const out: DemoRun & Record<string, unknown> = { ...base, kept: !why, why, races, leads: +leads.toFixed(1), score: +score.toFixed(1), fancy: fancy.size, bores, lines };
  fs.writeFileSync(`${OUT}/cand-${seed}.json`, JSON.stringify(out));
});
