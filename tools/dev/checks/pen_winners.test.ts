// @ts-nocheck
import * as fs from 'fs';
import { test } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Gate } from '../src/core/machines';
import { WORLDS, G0 } from '../src/core/constants';
const log = (...a) => fs.appendFileSync('/tmp/pen.txt', a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n');
const mul = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
async function winner(ids, start, g, order) {
  const R = await rapier(), run = new Run(ids, start); if (run.ids.length !== ids.length) return null;
  const sim = new Sim(R); sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  const gate = sim.machines.find(m => m instanceof Gate); gate.race(sim, 10, order);
  const scale = Math.sqrt(G0 / g); let t = 0;
  while (t < 150 * scale && sim.home < 10) { sim.step(); t += STEP; sim.events.length = 0; }
  return { w: sim.finished[0]?.racer ?? -1, home: sim.home };
}
const LAYOUTS = { plain: ['start', 'straight', 'long', 'finish'], curves: ['start', 'curve-l', 'straight', 'curve-r', 'finish'], wave: ['start', 'wave', 'finish'] };
for (const [name, ids] of Object.entries(LAYOUTS)) test(name, async () => {
  const g = 24.79, heights = [16, 19, 22, 25, 28, 31, 33, 20, 23, 26, 29, 18];
  for (const mode of ['fixed', 'random']) {
    const rand = mul(7), wins = new Array(10).fill(0); let n = 0, short = 0;
    for (const h of heights) for (let rep = 0; rep < (mode === 'random' ? 3 : 1); rep++) {
      const order = mode === 'random' ? Gate.randomSpots(10, rand) : undefined;
      const r = await winner(ids, h, g, order); if (!r) continue; n++; if (r.home < 10) short++; if (r.w >= 0) wins[r.w]++;
    }
    const top = Math.max(...wins), distinct = wins.filter(x => x).length;
    log(name, mode, 'races', n, 'wins by racer', wins.join(','), 'distinct winners', distinct, 'top share', (top / n).toFixed(2), 'not all home', short);
  }
}, 1200000);
