// @ts-nocheck
// Shared railway check (2026-12-17): random lines of 1 to 4 rail pieces (flat and hills) after about 30 lead-ins including big drops,
// start heights 16 to 33; mostly races of ten from the start pen, plus streams of 25 and of 1. Same lines and seeds on any tree.
// Copy into test/ as zz_rc_<world>.test.ts with __W__ (world), __N__ (lines), __TAG__ and __SEED__ (4242 and 9001 were used) filled in;
// logs to /tmp/rc_<tag>_<world>.txt, with a DONE line of counts at the end.
import * as fs from 'fs';
import { test } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { WORLDS, G0 } from '../src/core/constants';
const WN = '__W__', W = WORLDS[WN], N = __N__, OUT = `/tmp/rc___TAG___${WN}.txt`;
const log = (...a) => fs.appendFileSync(OUT, a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n');
let seed = __SEED__ + Math.round(W.g * 100);
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const pick = a => a[Math.floor(rnd() * a.length)];
const LEADS = [[], ['straight'], ['long'], ['curve-l'], ['curve-r'], ['chute'], ['chute', 'chute'], ['drop'], ['drop', 'straight'], ['spiral-l'], ['s-r'], ['wave'], ['uturn-l'], ['plinko'], ['lanes'], ['well'], ['pinball'], ['lift'], ['frog'], ['volcano'], ['dominoes'], ['pileup'], ['lift', 'curve-l'], ['camelback'], ['toilet'], ['wheel'], ['corkscrew'], ['helix-l'], ['rough'], ['loop'], ['tornado'], ['drop', 'chute']];
const RAILS = ['rail', 'rail-long', 'rail-l', 'rail-r', 'rail-up', 'rail-down'];
const TAILS = [['finish'], ['straight', 'finish'], ['curve-l', 'finish'], ['chute', 'finish'], ['plinko', 'finish']];
function line() {
  for (;;) {
    const h = 16 + Math.floor(rnd() * 18), ids = ['start', ...pick(LEADS), 'station', ...Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => pick(RAILS)), 'station-end', ...pick(TAILS)];
    if (new Run(ids, h).ids.length === ids.length) return { ids, h };
  }
}
test('rail check ' + WN, async () => {
  let clean = 0, secs = 0; const kinds = { race: [0, 0], s25: [0, 0], s1: [0, 0] };
  for (let i = 0; i < N; i++) {
    const { ids, h } = line(), kind = i % 10 === 8 ? 's25' : i % 20 === 9 ? 's1' : 'race', n = kind === 's25' ? 25 : kind === 's1' ? 1 : 10;
    const R = await rapier(), run = new Run(ids, h), sim = new Sim(R); sim.setGravity(W.g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
    const scale = Math.sqrt(G0 / W.g); let spawned = 0;
    if (kind === 'race') sim.machines[0].race(sim, 10);
    const seen = new Set(); let lost = 0;
    let t_end = 0;
    for (let t = 0; t < (150 + 8 * n) * scale && sim.home < n; t += STEP) {
      t_end = t;
      if (kind !== 'race' && spawned < n && t >= spawned * 0.5 * scale && sim.spawn()) spawned++;
      sim.step();
      for (const m of sim.marbles) { const p = m.body.translation(); if (!m.home && m.at < 0 && m.lost > 1 && p.y < 0.4 && !seen.has(m)) { seen.add(m); lost++; } }
    }
    kinds[kind][1]++; if (kind === 'race') secs += t_end / scale;
    if (sim.home === n && !lost) { clean++; kinds[kind][0]++; } else log('BAD', kind, 'h', h, ids.join(' '), 'home', sim.home, 'of', n, 'lost', lost);
  }
  log('DONE', W.label, 'races', N, 'clean', clean, JSON.stringify(kinds), 'mean race secs (Earth time)', (secs / kinds.race[1]).toFixed(1));
}, 7_200_000);
