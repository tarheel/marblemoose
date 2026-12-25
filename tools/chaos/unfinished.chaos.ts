// Every disaster on short, unfinished runs (what a child has most of the time): aimed at the last piece, the first one,
// or anywhere, with marbles on the track, some lines (railway, coaster) left without their end. Looks for exceptions,
// disasters that never end, marbles with no position, and pieces reported broken that are not there.
//
//   CHAOS_SEED=1 CHAOS_RUNS=20 npx vitest run --config tools/chaos/vitest.config.ts unfinished --silent=false
import { test } from 'vitest';
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { Run } from '../../src/core/run';
import { Sim, STEP } from '../../src/core/sim';
import { Gate } from '../../src/core/machines';
import { PIECES } from '../../src/core/pieces';
import { WORLDS } from '../../src/core/constants';
import { MAPS, makeTerrain, MapId } from '../../src/core/terrain';
import { SKINS } from '../../src/core/scenery';
import { tunnelsOf } from '../../src/core/tunnels';
import { DISASTERS, startDisaster, breakable, offered, rng } from '../../src/core/disasters';

const SEED0 = Number(process.env.CHAOS_SEED ?? 1), RUNS = Number(process.env.CHAOS_RUNS ?? 20);
const IDS = PIECES.filter(p => p.role !== 'start' && p.id !== 'finish').map(p => p.id);
fs.mkdirSync('/tmp/chaos', { recursive: true });

test.each(Array.from({ length: RUNS }, (_, k) => SEED0 + k))('unfinished seed %i', async seed => {
  await RAPIER.init();
  const rnd = rng(seed), pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const map = pick(MAPS).id as MapId, terrain = makeTerrain(map), run = new Run(['start'], undefined, [], terrain);
  for (let k = 0, n = 1 + Math.floor(rnd() * 7); k < n; k++) { const ok = IDS.filter(id => run.check(id).ok); if (!ok.length) break; run.append(pick(ok), null); }
  const bad = new Set<string>();
  let played = 0;
  for (const d of DISASTERS) {
    const skin = SKINS.map(s => s.id).filter(s => offered(d.id, terrain.id, s))[0];
    if (!skin || !breakable(run).length) continue;
    for (const aim of [run.placements.length - 1, 1, -1]) {
      const sim = new Sim(RAPIER, terrain), w = skin === 'moon' ? WORLDS.moon : skin === 'jupiter' ? WORLDS.jupiter : WORLDS.earth;
      sim.setGravity(w.g * WORLDS.jupiter.g / WORLDS.earth.g);
      sim.setTrack(run.swept, run.extras, run.finish, run.machines, true); sim.setTunnels(tunnelsOf(run));
      const what = `${d.id} aim ${aim === -1 ? 'anywhere' : aim === 1 ? 'first' : 'last'}`;
      try {
        (sim.machines.find(m => m instanceof Gate) as Gate).race(sim, 3, [0, 1, 2]);
        for (let i = 0; i < 90; i++) sim.step();
        const dis = startDisaster(d.id, run, Math.floor(rnd() * 2 ** 32), sim.broken, aim);
        let t = 0; for (; t < 90 && !dis.done; t += STEP) { sim.step(); dis.step(sim, STEP); void dis.focus; void dis.shot; dis.events.length = 0; sim.events.length = 0; }
        if (!dis.done) bad.add(`${what}: not over after 90 s`);
        if ([...sim.broken].some(p => p < 1 || p >= run.placements.length)) bad.add(`${what}: broke a piece that is not there`);
        if (sim.marbles.some(m => { const p = m.body.translation(); return !(p.x === p.x); })) bad.add(`${what}: marble with no position`);
        if (d.breaks && aim > 0 && !sim.broken.size) bad.add(`${what}: nothing broke`);
        dis.dispose(sim); played++;
      } catch (e) { bad.add(`${what}: ${(e as Error).stack?.split('\n').slice(0, 4).join(' | ')}`); }
      sim.world.free();
    }
  }
  const line = `${seed} ${map} ${run.ids.join(' ')}: ${played} disasters, ${bad.size ? '\n   ' + [...bad].join('\n   ') : 'clean'}\n`;
  fs.appendFileSync('/tmp/chaos/unfinished.txt', line); console.log(line);
});
