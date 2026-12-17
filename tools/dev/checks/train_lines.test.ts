// @ts-nocheck
// Wide check for railway lines: random lines (flat, or with hills) after varied lead-ins, ten marbles each, and where
// any lost marble was last held (the first station, the far station, elsewhere). Copy into test/ as zz_cmp_<kind>_<world>.test.ts
// with KIND and WN filled in; logs to /tmp/cmp_<kind>_<world>.txt.
import * as fs from 'fs';
import { test } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Trains } from '../src/core/machines';
import { WORLDS, G0 } from '../src/core/constants';
const KIND = '__K__', WN = '__W__', W = WORLDS[WN], N = __N__, OUT = `/tmp/cmp_${KIND}_${WN}.txt`;
const log = (...a) => fs.appendFileSync(OUT, a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n');
let seed = __SEED__;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const pick = a => a[Math.floor(rnd() * a.length)];
const LEADS = [[], ['straight'], ['long'], ['curve-l'], ['curve-r'], ['chute'], ['chute', 'chute'], ['spiral-l'], ['s-r'], ['wave'], ['uturn-l'], ['plinko'], ['lanes'], ['well'], ['pinball'], ['lift'], ['frog'], ['volcano'], ['dominoes'], ['pileup'], ['lift', 'curve-l'], ['camelback'], ['toilet'], ['wheel']];
const TAILS = [['finish'], ['straight', 'finish'], ['curve-l', 'finish'], ['chute', 'finish'], ['plinko', 'finish']];
const FLAT = ['rail', 'rail-long', 'rail-l', 'rail-r'];
function line() {
  for (;;) {
    const lead = pick(LEADS), n = 1 + Math.floor(rnd() * 4), rails = Array.from({ length: n }, () => pick(FLAT)), hills = Array.from({ length: n }, () => pick(['rail-up', 'rail-down']));
    const ids = ['start', ...lead, 'station', ...(KIND === 'flat' ? rails : rails.map((r, i) => i % 2 ? r : hills[i])), 'station-end', ...pick(TAILS)];
    if (new Run(ids, 22).ids.length === ids.length) return ids;
  }
}
test('cmp', async () => {
  let clean = 0, lostTotal = 0; const where = {};
  for (let i = 0; i < N; i++) {
    const marbles = i % 20 === 18 ? 1 : i % 20 === 19 ? 25 : 10;
    const ids = line(), R = await rapier(), run = new Run(ids, 22), sim = new Sim(R); sim.setGravity(W.g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
    const tr = sim.machines.find(m => m instanceof Trains), A = tr.loop.at(tr.loop.cum[tr.spec.stops[0]]), B = tr.loop.at(tr.loop.cum[tr.spec.stops[1]]);
    const scale = Math.sqrt(G0 / W.g); let spawned = 0, strays = 0; const last = new Map(), seen = new Set(), notes = [];
    for (let t = 0; t < (200 + 20 * marbles) * scale && sim.home < marbles; t += STEP) {
      if (spawned < marbles && t >= spawned * 0.5 * scale && sim.spawn()) spawned++;
      sim.step();
      for (const m of sim.marbles) {
        const p = m.body.translation();
        if (m.at >= 0 || m.held) last.set(m, { x: p.x, y: p.y, z: p.z, at: m.at, t: +(t / scale).toFixed(1) });
        if (!m.home && m.at < 0 && m.lost > 1 && p.y < 0.4 && !seen.has(m)) {
          seen.add(m); strays++; const l = last.get(m);
          const tag = !l ? 'never' : Math.hypot(l.x - B.x, l.z - B.z) < 4.5 && Math.abs(l.y - B.y) < 2 ? 'farStation' : Math.hypot(l.x - A.x, l.z - A.z) < 4 && Math.abs(l.y - A.y) < 4 ? 'firstStation' : l.at >= 0 ? 'track' : 'heldElsewhere';
          where[tag] = (where[tag] ?? 0) + 1; notes.push(tag + (l ? ` y-rails=${(l.y - (tag === 'farStation' ? B.y : A.y)).toFixed(2)} t=${l.t}` : ''));
        }
      }
    }
    lostTotal += marbles - sim.home;
    if (sim.home === marbles && !strays) clean++; else log('BAD', marbles, ids.join(' '), 'home', sim.home, 'strays', strays, notes);
  }
  log('DONE', KIND, W.label, 'races', N, 'clean', clean, 'marbles not home', lostTotal, JSON.stringify(where));
}, 7_200_000);
