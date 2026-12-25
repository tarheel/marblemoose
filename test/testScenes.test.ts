import { describe, expect, test } from 'vitest';
import { Run } from '../src/core/run';
import { makeTerrain } from '../src/core/terrain';
import { TEST_SCENES, TUNNEL_COSTS, TUNNEL_BASE, COST_BASE, formatCosts, cameraAt, SCENE_SECS, DISASTER_ISLAND, disasterScene, disasterKinds } from '../src/testScenes';
import { offered } from '../src/core/disasters';
import { tunnelsOf, BORE } from '../src/core/tunnels';
import { passersOf, Wander } from '../src/core/wander';
import { placeProps, type SkinId } from '../src/core/scenery';
import { Sim, STEP } from '../src/core/sim';
import { Gate, Trains } from '../src/core/machines';
import { TOWER } from '../src/towers';
import type { SceneResult, ReportInfo } from '../src/perf';
import { rapier } from './helpers';

describe('test scenes', () => {
  test('each scene builds in full, to a finish, on its own ground', () => {
    for (const sc of TEST_SCENES) {
      const run = new Run(sc.ids, sc.start, [], makeTerrain(sc.map));
      expect(run.ids, sc.name).toEqual(sc.ids);
      expect(run.ended, sc.name).toBe(true);
    }
  });

  test('the cost test\'s other scenes build in full too', () => {
    for (const c of TUNNEL_COSTS) if (c.scene) {
      const sc = c.scene, run = new Run(sc.ids, sc.start, [], makeTerrain(sc.map));
      expect(run.ids, c.name).toEqual(sc.ids);
      expect(run.ended, c.name).toBe(true);
    }
  });

  test('they are small, medium and large: plain track, about ten machines, a long run on the Mountain', () => {
    const [small, medium, large] = TEST_SCENES;
    // Everything that is not plain track, a lift, the start or the finish counts as a mechanism here.
    const plain = new Set(['start', 'finish', 'lift', 'straight', 'long', 'curve-l', 'curve-r', 'chute']);
    const machines = (ids: string[]) => ids.filter(id => !plain.has(id)).length;
    expect(machines(small.ids)).toBe(0);
    expect(machines(medium.ids)).toBe(10);
    expect(medium.map).toBe('flat');
    expect(large.map).toBe('mountain');
    expect(large.ids.length).toBeGreaterThan(40);
    for (const sc of TEST_SCENES) expect(sc.marbles).toBe(10);
  });

  test('the first three are as they were, so their numbers can be set beside older reports', () => {
    expect(TEST_SCENES.map(s => s.name)).toEqual(['Small', 'Medium', 'Large', 'Tunnels']);
    expect(SCENE_SECS).toBe(20);
    for (const sc of TEST_SCENES.slice(0, 3)) { expect(sc.start).toBeUndefined(); expect(sc.passers).toBeUndefined(); }
    expect(TEST_SCENES.slice(0, 3).map(s => s.ids.length)).toEqual([6, 15, 45]);
  });

  test('Tunnels: a tunnel of plain track that marbles are in while it is measured, a railway tunnel, and tall towers', async () => {
    const sc = TEST_SCENES[3], t = makeTerrain(sc.map), run = new Run(sc.ids, sc.start, [], t), tn = tunnelsOf(run)!, sw = run.swept;
    let plain = 0, line = 0, tall = 0;
    for (let i = 0; i < tn.total; i++) if (tn.kind[i] === BORE) i < tn.n ? plain++ : line++;
    expect(plain).toBeGreaterThan(40); expect(line).toBeGreaterThan(40);
    for (let i = 4; i < sw.n; i += 12) if (tn.kind[i] === 0 && sw.P[3 * i + 1] - t.height(sw.P[3 * i], sw.P[3 * i + 2]) > TOWER.from + 1) tall++;
    expect(tall).toBeGreaterThan(4);
    const sim = new Sim(await rapier(), t);
    sim.setGravity(9.81); sim.setTrack(run.swept, run.extras, run.finish, run.machines); sim.setTunnels(tn);
    expect(sim.machines.some(m => m instanceof Trains)).toBe(true);
    sim.machines.find((m): m is Gate => m instanceof Gate)!.race(sim, sc.marbles);
    let inside = 0;
    for (let q = 0; q < 1 + SCENE_SECS; q += STEP) { sim.step(); sim.events.length = 0; inside = Math.max(inside, sim.marbles.filter(m => m.at >= 0 && m.at < tn.n && tn.kind[m.at] === BORE).length); }
    expect(inside).toBeGreaterThanOrEqual(5);
  }, 60_000);

  test('its passers-by: the same ones each time, on every scenery that has some; the unicorn among them on Candy', () => {
    const sc = TEST_SCENES[3], t = makeTerrain(sc.map), run = new Run(sc.ids, sc.start, [], t);
    for (const skin of ['meadow', 'desert', 'snow', 'moon', 'jupiter', 'candy'] as SkinId[]) {
      const come = (before: number) => {
        const w = new Wander(before); w.setLand(skin, t, placeProps(skin, t)); w.setRun(run); w.focus.on = true;
        for (let k = 0; k < before * 30; k++) w.step(1 / 30);            // whoever was out before
        w.stage(sc.passers!);
        return w.parties.filter(p => p.active).map(p => [p.spec.id, p.members, p.seed]);
      };
      const a = come(3);
      expect(a.length, skin).toBeGreaterThan(0);
      expect(come(11), skin).toEqual(a);
      expect(a.every(p => passersOf(skin).some(s => s.id === p[0]))).toBe(true);
      if (skin === 'candy') expect(a.map(p => p[0])).toContain('unicorn');
    }
  });

  test('the cost report sets each thing beside its own scene\'s plain plays', () => {
    const row = (name: string, fps: number) => ({ name, fps, idleMs: 1, calls: 100, tris: 1000 }) as unknown as SceneResult;
    const info = { pixelRatio: 2, drawRatio: 1.5, canvas: { w: 1, h: 1 }, graphics: 'Nice', device: 'd', gpu: 'g', version: 'v', date: 'x', loadMs: 1 } as ReportInfo;
    const text = formatCosts([row(COST_BASE, 40), row('No sky', 45), row(COST_BASE, 40), row(TUNNEL_BASE, 30), row(TUNNEL_COSTS[0].name, 33), row(TUNNEL_BASE, 30)], info);
    expect(text).toMatch(/No sky +45 +40-40 +\+5/);
    expect(text).toMatch(/No tunnel ghosts +33 +30-30 +\+3/);
    expect(text).toContain('Everything on, each time it was played: 40 40');
    expect(text).toContain('Tunnels, all on, each time it was played: 30 30');
  });

  test('the camera path is the same every time, and stays in a sensible range', () => {
    expect(cameraAt(7.3, 40)).toEqual(cameraAt(7.3, 40));
    for (let t = 0; t <= SCENE_SECS; t += 0.5) {
      const c = cameraAt(t, 40);
      expect(c.phi).toBeGreaterThan(0.7); expect(c.phi).toBeLessThan(1.2);
      expect(c.radius).toBeGreaterThan(25); expect(c.radius).toBeLessThan(40);
    }
    expect(cameraAt(SCENE_SECS, 40).theta - cameraAt(0, 40).theta).toBeCloseTo(Math.PI, 6);
  });

  test('the disaster test plays each disaster on a scene that builds in full, on ground where it is offered', () => {
    const island = new Run(DISASTER_ISLAND.ids, undefined, [], makeTerrain('island'));
    expect(island.ids).toEqual(DISASTER_ISLAND.ids);
    expect(island.ended).toBe(true);
    const mountain = new Run(disasterScene('eruption').ids, undefined, [], makeTerrain(disasterScene('eruption').map));
    expect(mountain.ended).toBe(true);
    // On the Meadow every disaster but those of other worlds is offered; on Candy the storm is, and fire is not.
    const meadow = disasterKinds('meadow');
    expect([...meadow.skip].sort()).toEqual(['avalanche', 'candy', 'crater', 'gummy', 'icecrab', 'jelly', 'redstorm', 'sandstorm', 'serpent', 'ufo']);
    for (const [skin, k] of [['moon', 'ufo'], ['snow', 'avalanche'], ['desert', 'sandstorm'], ['jupiter', 'redstorm']] as const) expect(disasterKinds(skin).play, skin).toContain(k);
    expect(meadow.play).toContain('tsunami');
    expect(meadow.play).toContain('eruption');
    expect(meadow.play).not.toContain('flood');
    const candy = disasterKinds('candy');
    expect(candy.play).toContain('candy');
    expect(candy.skip).toContain('wildfire');
    for (const k of meadow.play) expect(offered(k, disasterScene(k).map, 'meadow'), k).toBe(true);
  });
});
