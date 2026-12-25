// Which marbles the game itself would take off the track before they get home (main.ts, the frame loop: still for long,
// off the track and still or down for 3 s, everything still so the race ends), on the Watch library's proved runs. The
// other checks only look at the physics, which never takes a marble off.
//   REPEAT=2 npx vitest run --config tools/chaos/vitest.config.ts removed --silent=false
import { test } from 'vitest';
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { Run } from '../../src/core/run';
import { Sim, STEP } from '../../src/core/sim';
import { Gate } from '../../src/core/machines';
import { G0 } from '../../src/core/constants';
import { makeTerrain } from '../../src/core/terrain';
import { tunnelsOf } from '../../src/core/tunnels';
import { demoGravity } from '../../src/core/demo';
import { rng } from '../../src/core/disasters';

/** How long a marble may sit still on the track (s of Earth time; main.ts STUCK), and a skin to play them all in. */
const STUCK = Number(process.env.STUCK ?? 40), SKIN = process.env.CHAOS_SKIN;
const LIB = JSON.parse(fs.readFileSync('src/demoRuns.json', 'utf8')) as { ids: string[]; map: { id: string; seed?: number }; start: number; skin: string }[];
const REPEAT = Number(process.env.REPEAT ?? 1), OUT = process.env.OUT ?? '/tmp/chaos/removed.txt', SEED = Number(process.env.CHAOS_SEED ?? 1);

test.concurrent.each(LIB.map((_, i) => i))('library run %i', async i => {
  await RAPIER.init();
  const s = LIB[i], terrain = makeTerrain(s.map.id as never, s.map.seed), run = new Run(s.ids, s.start, [], terrain), g = demoGravity((SKIN ?? s.skin) as never), slow = Math.sqrt(G0 / g), rnd = rng(SEED * 1000 + i);
  for (let r = 0; r < REPEAT; r++) {
    const sim = new Sim(RAPIER, terrain);
    sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish, run.machines, true); sim.setTunnels(tunnelsOf(run));
    const gate = sim.machines.find(m => m instanceof Gate) as Gate;
    gate.race(sim, 10, Gate.randomSpots(gate.spec.spots.length, rnd));
    const out: string[] = [], most = new Map<object, { rest: number; where: string }>(); let t = 0;
    for (; t < 400 && sim.marbles.some(m => !m.home); t += STEP) {
      sim.step(); sim.events.length = 0;
      const still = sim.marbles.some(m => !m.home) && sim.marbles.every(m => m.home || (!m.held && !m.riding && m.rest > 2 * slow));
      for (const m of [...sim.marbles]) {
        if (m.home || m.held) continue;
        if (m.rest > (most.get(m)?.rest ?? 5)) most.set(m, { rest: m.rest, where: run.ids[sim.pieceOf(m.at >= 0 ? m.at : m.reach) + 1] });
        const p = m.body.translation(), stray = m.at < 0, why = still ? 'all still' : m.rest > STUCK * slow ? 'still too long' : stray && m.rest > 3 ? 'off the track, still' : stray && m.down > 3 ? 'down on the ground' : m.age > 400 * slow ? 'too old' : '';
        if (!why) continue;
        const pc = sim.pieceOf(m.at >= 0 ? m.at : m.reach);
        out.push(`${why} at ${run.ids[pc]}#${pc} (before ${run.ids[pc + 1]}) t=${t.toFixed(0)} riding=${!!m.riding} above=${(p.y - sim.floor(p.x, p.z)).toFixed(1)}`);
        sim.remove(m);
      }
    }
    const line = `${i} ${s.skin} ${s.map.id} race ${r + 1}: ${sim.home}/10 in ${t.toFixed(0)} s; longest wait ${[...most.values()].sort((a, b) => b.rest - a.rest).slice(0, 1).map(w => `${w.rest.toFixed(1)} s before ${w.where}`)}${out.map(o => '\n    ' + o).join('')}\n`;
    fs.appendFileSync(OUT, line);
    sim.world.free();
  }
});
