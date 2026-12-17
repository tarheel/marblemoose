// @ts-nocheck
// Wide check for train hills: random railway lines with hills after varied lead-ins, ten marbles each,
// plus streams of 1 and 25. Copy into test/ to run (set HILLS_WORLD to jupiter, earth or moon, HILLS_N to the count);
// it logs to /tmp/hills.txt.
import * as fs from 'fs';
import { test } from 'vitest';
import { play, clean } from './helpers';
import { Run } from '../src/core/run';
import { WORLDS } from '../src/core/constants';
const log = (...a) => fs.appendFileSync('/tmp/hills.txt', a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ') + '\n');
const W = WORLDS[process.env.HILLS_WORLD ?? 'jupiter'], N = +(process.env.HILLS_N ?? 100);
let seed = W.g * 1000 | 0;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const pick = a => a[Math.floor(rnd() * a.length)];
const LEADS = [[], ['straight'], ['long'], ['curve-l'], ['curve-r'], ['chute'], ['chute', 'chute'], ['spiral-l'], ['s-r'], ['wave'], ['uturn-l'], ['plinko'], ['lanes'], ['well'], ['pinball'], ['lift'], ['frog'], ['volcano'], ['dominoes'], ['pileup'], ['lift', 'curve-l'], ['camelback'], ['loop'], ['toilet'], ['wheel']];
const RAILS = ['rail', 'rail-long', 'rail-l', 'rail-r', 'rail-up', 'rail-up', 'rail-down', 'rail-down'];
const TAILS = [['finish'], ['straight', 'finish'], ['curve-l', 'finish'], ['chute', 'finish'], ['plinko', 'finish']];
function line() {
  for (;;) {
    const lead = pick(LEADS), rails = Array.from({ length: 1 + Math.floor(rnd() * 5) }, () => pick(RAILS));
    if (!rails.some(r => r.startsWith('rail-up') || r === 'rail-down')) rails.push(pick(['rail-up', 'rail-down']));
    const ids = ['start', ...lead, 'station', ...rails, 'station-end', ...pick(TAILS)];
    const run = new Run(ids, 22);
    if (run.ids.length === ids.length) return ids;
  }
}
test('hills ' + W.label, async () => {
  let ok = 0, lost = 0;
  for (let i = 0; i < N; i++) {
    const ids = line(), n = i % 20 === 18 ? 1 : i % 20 === 19 ? 25 : 10, out = await play(ids, W.g, n, 22), c = clean(out);
    if (c.home === n && !c.strays && !c.bad) ok++; else { lost++; log('BAD', W.label, n, ids.join(' '), JSON.stringify(out)); }
  }
  log('DONE', W.label, 'races', N, 'clean', ok, 'not clean', lost);
}, 7_200_000);
