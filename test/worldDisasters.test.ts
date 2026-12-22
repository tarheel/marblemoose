import { describe, expect, it } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Gate } from '../src/core/machines';
import { WORLDS } from '../src/core/constants';
import { FLAT, makeTerrain, type Terrain } from '../src/core/terrain';
import { breakable, offered, pointsOf, startDisaster, type Disaster } from '../src/core/disasters';
import { WORLD_DISASTERS, type WorldKind } from '../src/core/world/list';
import { SINKHOLE, type Sinkhole } from '../src/core/world/sinkhole';
import type { Avalanche } from '../src/core/world/avalanche';
import type { Ufo } from '../src/core/world/ufo';

const RUNS: string[][] = [
  ['start', 'straight', 'curve-l', 'straight', 'frog', 'chute', 'straight', 'finish'],
  ['start', 'chute', 'drums', 'lift', 'spiral-l', 'finish'],
  ['start', 'station', 'rail-l', 'rail', 'rail-r', 'station-end', 'curve-r', 'finish'],
];

async function laid(ids: string[], land: Terrain = FLAT, g: number = WORLDS.jupiter.g) {
  const run = new Run(ids, 16, [], land), sim = new Sim(await rapier(), land);
  sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  return { run, sim };
}
/** On the mountain: the run goes on down the slope as far as it can. */
async function mountain() {
  const land = makeTerrain('summit', 3), run = new Run(['start'], 16, [], land);
  for (let k = 0; k < 24 && run.append(k % 3 === 2 ? 'chute' : 'long').ok; k++);
  run.append('finish');
  const sim = new Sim(await rapier(), land);
  sim.setGravity(WORLDS.earth.g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  return { run, sim };
}
const race = (sim: Sim, secs: number) => {
  (sim.machines.find(m => m instanceof Gate) as Gate).race(sim, 10);
  for (let t = 0; t < secs; t += STEP) { sim.step(); sim.events.length = 0; }
};
/** Runs it to its end; `each` looks at every step. */
function play(sim: Sim, d: Disaster, each: () => void = () => {}) {
  for (let t = 0; !d.done; t += STEP) {
    if (t > 60) throw new Error(`${d.kind} never ended`);
    sim.step(); d.step(sim, STEP); sim.events.length = 0; each();
    for (const m of sim.marbles) { const p = m.body.translation(); if (!(p.x === p.x)) throw new Error('a marble went NaN'); }
  }
  d.dispose(sim);
}

describe('world disasters', () => {
  it('each is offered in its own world', () => {
    const where = (id: WorldKind) => ['meadow', 'desert', 'snow', 'moon', 'candy', 'jupiter'].filter(s => offered(id, 'summit', s));
    expect(where('ufo')).toEqual(['moon']);
    expect(where('avalanche')).toEqual(['snow']);
    expect(offered('avalanche', 'hills', 'snow')).toBe(false);
    expect(where('sandstorm')).toEqual(['desert']);
    expect(where('redstorm')).toEqual(['jupiter']);
    expect(where('sinkhole').length).toBe(6);
  });

  for (const { id } of WORLD_DISASTERS) it(`${id}: mid-race it hits the aimed piece, spares start and finish, and Rebuild mends it all`, async () => {
    const lands = id === 'avalanche' ? [await mountain(), await mountain()] : [await laid(RUNS[0]), await laid(RUNS[1]), await laid(RUNS[2])];
    for (const [k, { run, sim }] of lands.entries()) {
      const saved = JSON.stringify({ ids: run.ids, colors: run.colors }), aim = k % 2 ? 2 : -1;
      race(sim, 3);
      const d = startDisaster(id, run, 5 + k, sim.broken, aim);
      play(sim, d);
      expect(d.hit.length, `run ${k}`).toBeGreaterThan(0);
      if (aim >= 0) expect(d.hit).toContain(aim);
      expect(d.hit.every(p => breakable(run).includes(p))).toBe(true);
      expect(JSON.stringify({ ids: run.ids, colors: run.colors })).toBe(saved);
      for (const h of d.held.values()) expect(h.v, 'a piece never let go').toBeDefined();
      if (sim.terrain !== run.terrain) sim.setTerrain(run.terrain);
      sim.rebuild();
      expect(sim.broken.size).toBe(0);
      expect(sim.machines.map(m => m.kind)).toEqual(run.machines.map(m => m.kind));
    }
  }, 240000);

  it('the UFO lifts marbles out of the run, keeps one and lets the others fall', async () => {
    const { run, sim } = await laid(RUNS[0], FLAT, WORLDS.moon.g);
    // Ten marbles standing on the ground under the beam: it takes some up.
    const d = startDisaster('ufo', run, 3, undefined, 3) as Ufo;
    for (let i = 0; i < 10; i++) sim.spawnAt({ x: d.ship.x * 0 + d.focus!.x + Math.cos(i) * 2, y: d.foot + 0.3, z: d.focus!.z + Math.sin(i) * 2 }, i);
    let most = 0, high = 0;
    play(sim, d, () => { most = Math.max(most, d.aboard.length); if (d.aboard.length) high = Math.max(high, d.aboard[0].body.translation().y); });
    expect(most).toBeGreaterThan(1);
    expect(d.keepsPiece).toBe(false);
    expect(high).toBeGreaterThan(20);
    const far = sim.marbles.filter(m => { const p = m.body.translation(); return Math.hypot(p.x - pointsOf(run, 3)[0].x, p.z - pointsOf(run, 3)[0].z) > 60; });
    expect(far.length).toBe(1);
    expect(sim.marbles.length).toBe(10);
  }, 60000);

  it('the sinkhole is real ground, clear of the start and the finish, and nothing is left standing over it', async () => {
    for (const seed of [1, 2, 3]) {
      const { run, sim } = await laid(RUNS[0]), d = startDisaster('sinkhole', run, seed) as Sinkhole;
      play(sim, d);
      expect(sim.terrain.height(d.at.x, d.at.z)).toBeLessThan(d.at.y - SINKHOLE.deep * 0.7);
      expect(sim.terrain.height(0, 0)).toBe(run.terrain.height(0, 0));
      expect(sim.terrain.height(run.end.x, run.end.z)).toBe(run.terrain.height(run.end.x, run.end.z));
      for (const p of breakable(run, sim.broken)) for (const q of pointsOf(run, p)) expect(Math.hypot(q.x - d.at.x, q.z - d.at.z)).toBeGreaterThan(SINKHOLE.r * 0.7);
    }
  }, 60000);

  it('the avalanche runs downhill, carries a marble with it, and leaves its snow on the ground', async () => {
    const { run, sim } = await mountain(), d = startDisaster('avalanche', run, 2) as Avalanche;
    expect(d.path.length).toBeGreaterThan(40);
    expect(d.path[d.path.length - 1].y).toBeLessThan(d.path[0].y - 8);
    const s = d.path[Math.floor(d.path.length * 0.4)], m = sim.spawnAt({ x: s.x, y: s.y + 0.3, z: s.z }, 0);
    m.body.setLinearDamping(5);
    play(sim, d);
    const p = m.body.translation();
    expect(Math.hypot(p.x - s.x, p.z - s.z)).toBeGreaterThan(8);
    expect(p.y).toBeGreaterThan(sim.terrain.height(p.x, p.z) - 0.1);
    const low = d.path[Math.floor(d.path.length * 0.8)];
    expect(sim.terrain.height(low.x, low.z)).toBeGreaterThan(run.terrain.height(low.x, low.z) + 0.3);
  }, 60000);

  it('the sandstorm and the Great Red Storm take marbles off open track', async () => {
    for (const [kind, g] of [['sandstorm', WORLDS.earth.g], ['redstorm', WORLDS.jupiter.g]] as const) {
      const { run, sim } = await laid(['start', 'straight', 'straight', 'curve-l', 'straight', 'straight', 'curve-r', 'straight', 'finish'], FLAT, g);
      const d = startDisaster(kind, run, 4);
      race(sim, 2);
      let away = 0;
      play(sim, d, () => { away = Math.max(away, sim.marbles.filter(m => m.at < 0 && !m.home).length); });
      expect(away, kind).toBeGreaterThan(2);
    }
  }, 60000);
});
