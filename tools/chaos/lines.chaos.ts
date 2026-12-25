// Railways and coasters broken part-way: breaks random pieces of the lines of randomly built runs (one or two lines each)
// while marbles queue and ride, then a second time on the broken line, then mends them the three ways the game does
// (Rebuild, Undo of the last piece, a fresh start) and races again. Not part of `npm test`.
//
//   CHAOS_SEED=1 CHAOS_RUNS=40 npx vitest run --config tools/chaos/vitest.config.ts lines --silent=false
//
// Findings: errors; anything with no position, or lying far under the ground; a marble still held by a train or a queue
// long after every train has gone (the race would never end); bodies left over in the physics world after mending; a race
// afterward that does not bring everyone home. Findings go to /tmp/chaos/lines.txt too.
import { test } from 'vitest';
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { Run } from '../../src/core/run';
import { Sim, STEP } from '../../src/core/sim';
import { Coaster, Gate, Trains } from '../../src/core/machines';
import { G0, WORLDS } from '../../src/core/constants';
import { MAPS, makeTerrain } from '../../src/core/terrain';
import { PIECES, pieceDef } from '../../src/core/pieces';
import { tunnelsOf } from '../../src/core/tunnels';
import { breakable, onLines } from '../../src/core/disasters';

const OUT = process.env.OUT ?? '/tmp/chaos';
fs.mkdirSync(OUT, { recursive: true });
const RUNS = Number(process.env.CHAOS_RUNS ?? 20), SEED0 = Number(process.env.CHAOS_SEED ?? (Date.now() % 1e6));
const mulberry = (seed: number) => { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/** A run with one or two lines in it, each grown piece by piece from whatever fits. */
function build(terrain: ReturnType<typeof makeTerrain>, rnd: () => number): Run {
  const run = new Run(['start'], 14 + Math.floor(rnd() * 8), [], terrain), pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const fits = (f: (id: string) => boolean) => PIECES.map(p => p.id).filter(id => id !== 'finish' && f(id) && run.check(id).ok);
  const plain = (n: number) => { for (let k = 0; k < n; k++) { const c = fits(id => !pieceDef(id)?.line && !pieceDef(id)?.machine); if (c.length) run.append(pick(c)); } };
  for (let line = 0, lines = 1 + Math.floor(rnd() * 2); line < lines; line++) {
    plain(Math.floor(rnd() * 4));
    const first = pick(['station', 'coaster']);
    if (!run.check(first).ok) continue;
    run.append(first);
    for (let k = 0, want = 1 + Math.floor(rnd() * 9); k < 30 && run.onLine; k++) {
      const c = fits(() => true), end = c.find(id => pieceDef(id)?.ends);
      if (!c.length) break;
      run.append(k >= want && end ? end : pick(c.filter(id => !pieceDef(id)?.ends).concat(end && c.length === 1 ? [end] : [])));
    }
  }
  for (let k = 0; k < 25 && !run.ended; k++) { if (run.check('finish').ok) run.append('finish'); else plain(1); }
  return run;
}

test.each(Array.from({ length: RUNS }, (_, k) => SEED0 + k))('lines seed %i', async seed => {
  await RAPIER.init();
  const rnd = mulberry(seed), pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const world = pick(['moon', 'earth', 'jupiter'] as const), g = WORLDS[world].g * WORLDS.jupiter.g / WORLDS.earth.g, slow = Math.sqrt(G0 / g);
  const terrain = makeTerrain(pick(MAPS).id), run = build(terrain, rnd), start = run.startHeight;
  const bad: string[] = [], find = (s: string) => { if (!bad.includes(s)) bad.push(s); }, log: string[] = [];
  if (!run.ended || !run.lines.length) { console.log(`${seed} skipped: ${run.ended ? 'no line fits' : 'no finish'}`); return; }
  const lay = (r: Run, sim: Sim, fresh = false) => { sim.setTrack(r.swept, r.extras, r.finish, r.machines, fresh); sim.setTunnels(tunnelsOf(r)); };
  const sim = new Sim(RAPIER, terrain); sim.setGravity(g); lay(run, sim, true);
  const clean = sim.world.bodies.len();
  const race = (n: number) => { const gate = sim.machines.find(m => m instanceof Gate) as Gate; if (!gate?.ready(sim)) { find('the start is not ready'); return; } sim.home = 0; sim.finished = []; gate.race(sim, n, Gate.randomSpots(gate.spec.spots.length, rnd)); };
  const look = (when: string) => {
    for (const m of sim.marbles) { const p = m.body.translation(); if (!Number.isFinite(p.x + p.y + p.z)) find(`marble with no position ${when}`); }
    for (const m of sim.machines) if (m instanceof Trains || m instanceof Coaster) {
      const ps = m instanceof Trains ? m.poses().flatMap(p => [p.engine, p.car]) : [...m.poses(), ...m.barPoses()];
      for (const p of ps) { if (!Number.isFinite(p.x + p.y + p.z)) find(`vehicle with no position ${when}`); else {
        // (The ground, or a tunnel's floor inside a hill; on the bottom of the sea is fine. Flying back to the line, it may pass through a hill.)
        const land = sim.tunnels ? sim.tunnels.floorAt(terrain, p.x, p.y, p.z) : terrain.height(p.x, p.z);
        if (m.wreck.size && !when.includes('mending') && p.y < land - 3) find(`vehicle ${(land - p.y).toFixed(0)} under the ground ${when}`);
      } }
    }
  };
  const go = (secs: number, when: string, stop?: () => boolean) => { let t = 0; for (let k = 0; t < secs * slow; t += STEP, k++) { sim.step(); sim.events.length = 0; if (k % 30 === 0) { look(when); if (stop?.()) break; } } return t / slow; };
  try {
    for (let round = 0; round < 2; round++) {
      race(1 + Math.floor(rnd() * 8));
      const vehicles = () => sim.machines.filter(m => m instanceof Trains || m instanceof Coaster) as (Trains | Coaster)[];
      const on = [...onLines(run)], ok = breakable(run).filter(i => on.includes(i));
      if (!ok.length) return;
      go(5 + rnd() * 90, 'before the hit');
      const first = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => pick(ok)); sim.breakPieces(first); log.push(`hit ${first.map(i => `${run.ids[i]}#${i}`)}`);
      go(rnd() * 30, 'after the hit');
      const second = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => pick(breakable(run))); sim.breakPieces(second); log.push(`hit again ${second.map(i => `${run.ids[i]}#${i}`)}`);
      // Every train of a broken line must come to the gap; then nobody may still be waiting for one.
      const lines = vehicles().filter(v => v.spec.pieces.some(p => sim.broken.has(p)));
      const waiting = () => sim.marbles.filter(m => !m.home && (m.held || m.riding) && lines.some(v => { const q = v instanceof Trains ? v.spec.loader.queue : v.spec.queue; return m.riding || (m.at >= q[0] && m.at <= q[1]); }));
      // (A coaster nobody boards stays parked in its station, whole: then it is enough that nobody has waited for 40 s.)
      let quiet = 0;
      const secs = go(400, 'on the broken line', () => { quiet = waiting().length ? 0 : quiet + 1; return quiet * 30 * STEP > 40 * slow || (!!quiet && lines.every(v => v.wrecked || !v.station)); });
      if (waiting().length) find(`${waiting().length} marbles still waiting after 400 s; ${lines.map(v => `${v.constructor.name} ${v.wreck.size} off, station ${v.station}`)}`);
      log.push(`cleared in ${secs.toFixed(0)} s`);
      // The three ways to mend it.
      const how = pick(['rebuild', 'undo', 'fresh']);
      sim.clearMarbles(); for (const v of vehicles()) v.wreck.gather(0.5); look('while mending');
      if (how === 'undo') { const back = new Run(run.ids.slice(0, -1), start, [], terrain); lay(back, sim); go(3, 'after undo'); look('after undo'); lay(run, sim); } else lay(run, sim, how === 'fresh');
      log.push(how);
      if (sim.world.bodies.len() !== clean) find(`${sim.world.bodies.len() - clean} bodies left over after ${how}`);
      const n = 1 + Math.floor(rnd() * 6); race(n);
      const t = go(1500, 'in the race after', () => sim.home >= n);
      if (sim.home < n) find(`race after ${how}: ${sim.home} of ${n} home in ${t.toFixed(0)} s; left ${sim.marbles.filter(m => !m.home).map(m => run.ids[sim.pieceOf(m.at >= 0 ? m.at : m.reach)])}`);
      sim.clearMarbles();
    }
  } catch (e) { find('error ' + String((e as Error).stack).split('\n').slice(0, 4).join(' | ')); }
  const line = `${seed} ${world} ${terrain.id} ${log.join('; ')}: ${bad.length ? 'BAD ' + bad.join('; ') + ' :: ' + run.ids.join(' ') : 'clean'}`;
  console.log(line); fs.appendFileSync(`${OUT}/lines.txt`, line + '\n');
}, 600000);
