// Throwaway driver for the rare-faults work. Env: KIND (volcano|frog|wave|mirror|list), WORLD, N, SEED, SIDE (l|r for mirror), LOG.
import { test } from 'vitest';
// @ts-ignore
declare const process: any;
// @ts-ignore
import * as fs from 'fs';
import { Run } from '../src/core/run';
import { WORLDS } from '../src/core/constants';
import { diagRace, lcg, log } from './zz_rf_diag';

const pick = <T,>(r: () => number, a: T[]) => a[Math.floor(r() * a.length)];
const FAST = [['drop'], ['drop', 'drop'], ['chute', 'chute'], ['chute', 'chute', 'chute'], ['drop', 'chute'], ['chute', 'drop'], ['drop', 'drop', 'chute'], ['straight', 'drop']];
const AFTER = [['straight'], ['curve-l'], ['curve-r'], ['chute'], ['frog'], ['pileup'], ['toilet'], ['plinko'], ['straight', 'straight']];
const CST = [['coaster', 'cst-lift', 'cst-drop', 'cst-end'], ['coaster', 'cst-lift', 'cst-drop', 'cst-r', 'cst-end'], ['coaster', 'cst-track', 'cst-end'], ['coaster', 'cst-lift', 'cst-drop', 'cst-loop', 'cst-end'], ['coaster', 'cst-l', 'cst-end']];
const CLUMP = [...CST, ...CST, ['dominoes'], ['pileup'], ['toilet'], ['frog'], ['chute', 'dominoes'], ['drop', 'pileup'], ['chute', 'chute', 'frog'], ['drop', 'toilet'], ['dominoes', 'pileup'], ['chute', ...CST[0]], ['drop', ...CST[1]]];

function layout(kind: string, r: () => number, side: string): { ids: string[]; h: number } {
  if (kind === 'one') return { ids: JSON.parse(process.env.IDS), h: +process.env.H };
  const h = 14 + Math.floor(r() * 25);
  if (kind === 'volcano') return { ids: ['start', ...pick(r, FAST), 'volcano', ...pick(r, AFTER), 'finish'], h };
  if (kind === 'frog') return { ids: ['start', ...pick(r, [[], ['chute'], ['drop'], ['straight']]), ...pick(r, CLUMP), 'frog', ...pick(r, AFTER), 'finish'], h };
  if (kind === 'wave') return { ids: ['start', ...pick(r, [['drop', 'drop'], ['drop'], ['drop', 'chute'], ['chute', 'chute'], ['drop', 'drop', 'chute'], ['chute', 'drop'], ['drop', 'drop', 'drop']]), 'camelback', ...pick(r, AFTER), 'finish'], h };
  if (kind === 'mirror') {
    const base = pick(r, ['curve', 's', 'uturn', 'spiral', 'helix']);
    const lead = pick(r, [['drop'], ['drop', 'drop'], ['drop', 'chute'], ['chute', 'chute'], ['chute', 'chute', 'chute']]);
    return { ids: ['start', ...lead, base + '-' + side, 'straight', 'finish'], h };
  }
  throw new Error(kind);
}

test('rf', async () => {
  const kind = process.env.KIND ?? 'volcano', wname = process.env.WORLD ?? 'jupiter', N = +(process.env.N ?? 5), seed = +(process.env.SEED ?? 1), side = process.env.SIDE ?? 'l';
  const world = (WORLDS as any)[wname];
  const LOG = process.env.LOG ?? `/tmp/rf/${kind}_${wname}${kind === 'mirror' ? '_' + side : ''}_${seed}.log`;
  fs.writeFileSync(LOG, '');
  const r = lcg(seed * 7919 + 13);
  let done = 0, bad = 0, lost = 0, stuck = 0, tries = 0;
  const t0 = Date.now();
  while (done < N && tries < N * 30) {
    tries++;
    const b = layout(kind, r, side);
    if (new Run(b.ids, b.h).ids.length !== b.ids.length) continue;
    const out = await diagRace(b.ids, world.g, b.h);
    done++;
    const isBad = out.lost || out.stuck;
    if (isBad) bad++;
    lost += out.lost; stuck += out.stuck;
    log(LOG, `${done} ${isBad ? 'BAD' : 'ok'} home ${out.home} lost ${out.lost} stuck ${out.stuck} t ${out.seconds.toFixed(0)} h ${b.h} ${JSON.stringify(b.ids)}`);
    for (const nn of out.notes) log(LOG, nn);
  }
  log(LOG, `TOTAL races ${done} bad ${bad} lost ${lost} stuck ${stuck} wall ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}, 7200000);
