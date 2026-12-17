import { test } from 'vitest';
// @ts-ignore
import * as fs from 'fs';
// @ts-ignore
declare const process: any;
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Coaster, Gate } from '../src/core/machines';
import { rapier } from './helpers';
import { WORLDS, G0 } from '../src/core/constants';

function lcg(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const LEADS = [[], ['straight'], ['chute'], ['chute', 'chute'], ['drop'], ['straight', 'lift'], ['curve-l'], ['spiral-r'], ['plinko'], ['pileup'], ['well'], ['uturn-l'], ['drop', 'chute']];
const AFTER = [['straight'], ['pileup'], ['dominoes'], ['curve-r'], ['chute'], ['plinko'], ['toilet'], ['frog'], ['well'], ['straight', 'pileup']];
const LINE = ['cst-track', 'cst-lift', 'cst-drop', 'cst-hill', 'cst-l', 'cst-r', 'cst-loop'];

function build(rnd: () => number): { ids: string[]; h: number } | null {
  const h = 10 + Math.floor(rnd() * 16), lead = LEADS[Math.floor(rnd() * LEADS.length)], after = AFTER[Math.floor(rnd() * AFTER.length)];
  const run = new Run(['start', ...lead], h);
  if (run.ids.length !== lead.length + 1 || !run.append('coaster').ok) return null;
  const want = 2 + Math.floor(rnd() * 5);
  for (let k = 0, guard = 0; k < want && guard < 40; guard++) {
    const ok = LINE.filter(id => run.check(id).ok);
    if (!ok.length) break;
    // Prefer interesting pieces.
    run.append(ok[Math.floor(rnd() * ok.length)]); k++;
  }
  if (!run.append('cst-end').ok) return null;
  for (const id of after) if (!run.append(id).ok) return null;
  if (!run.append('finish').ok) return null;
  return { ids: run.ids, h };
}

test('wide', async () => {
  const world = (WORLDS as any)[process.env.WORLD ?? 'jupiter'], N = +(process.env.N ?? 10), seed0 = +(process.env.SEED ?? 1);
  const LOG = `/tmp/zz/wide_${process.env.WORLD ?? 'jupiter'}${process.env.STREAM ? '_s' + process.env.STREAM : ''}_${seed0}.log`;
  fs.writeFileSync(LOG, '');
  const R = await rapier(), rnd = lcg(seed0 * 7919);
  let done = 0, lost = 0, stranded = 0, aboard = 0, badRaces = 0, tries = 0;
  while (done < N && tries < N * 20) {
    tries++;
    const b = build(rnd);
    if (!b) continue;
    const run = new Run(b.ids, b.h), sim = new Sim(R);
    sim.setGravity(world.g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
    const co = sim.machines.find(m => m instanceof Coaster) as Coaster;
    const NS = +(process.env.STREAM ?? 0), total = NS || 10; let spawned = 0;
    if (!NS) (sim.machines.find(m => m instanceof Gate) as Gate).race(sim, 10);
    const scale = Math.sqrt(G0 / world.g), limit = (60 + run.swept.n * 0.25 + 150) * scale;
    let t = 0;
    const gone = new Set<object>();
    while (t < limit * (NS ? 2.5 : 1) && sim.home < total) {
      if (NS && spawned < NS && t >= spawned * 0.5 * scale && sim.spawn()) spawned++;
      sim.step(); t += STEP; sim.events.length = 0;
      for (const m of sim.marbles) if (!m.home && m.at < 0 && m.lost > 1 && m.body.translation().y < 0.4) gone.add(m);
    }
    const ab = co.aboard(sim).size, l = gone.size, st = total - sim.home - l - ab;
    done++; lost += l; stranded += st; aboard += ab;
    const bad = l || st || ab;
    if (bad) badRaces++;
    fs.appendFileSync(LOG, `${done} ${bad ? 'BAD' : 'ok'} home ${sim.home} lost ${l} stranded ${st} aboard ${ab} t ${(t / scale).toFixed(0)} h ${b.h} ${JSON.stringify(b.ids)}\n`);
  }
  fs.appendFileSync(LOG, `TOTAL races ${done} badRaces ${badRaces} lost ${lost} stranded ${stranded} aboard ${aboard}\n`);
}, 7200000);
