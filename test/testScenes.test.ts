import { describe, expect, test } from 'vitest';
import { Run } from '../src/core/run';
import { makeTerrain } from '../src/core/terrain';
import { TEST_SCENES, cameraAt, SCENE_SECS, DISASTER_ISLAND, disasterScene, disasterKinds } from '../src/testScenes';
import { offered } from '../src/core/disasters';

describe('test scenes', () => {
  test('each scene builds in full, to a finish, on its own ground', () => {
    for (const sc of TEST_SCENES) {
      const run = new Run(sc.ids, undefined, [], makeTerrain(sc.map));
      expect(run.ids, sc.name).toEqual(sc.ids);
      expect(run.ended, sc.name).toBe(true);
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
