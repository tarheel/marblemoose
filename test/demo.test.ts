import { describe, expect, test } from 'vitest';
import { Run } from '../src/core/run';
import { makeTerrain } from '../src/core/terrain';
import { isSkinId } from '../src/core/scenery';
import { nextDemo, type DemoRun } from '../src/core/demo';
import LIBRARY from '../src/demoRuns.json';

// Watch mode's library (src/core/demo.ts, made by tools/demo, where each run was raced three times with ten marbles
// and kept only if every race was clean). Here only that each still builds whole on its land, so a rule change that
// refuses a piece in one of them is caught; remake the library (tools/demo/README.md) if it fails.
describe('Watch mode library', () => {
  const lib = LIBRARY as DemoRun[];
  test('has runs', () => { expect(lib.length).toBeGreaterThanOrEqual(20); });
  test('every run builds whole, start to finish, on its own land', () => {
    for (const d of lib) {
      expect(isSkinId(d.skin), d.skin).toBe(true);
      const run = new Run(d.ids, d.start, [], makeTerrain(d.map.id, d.map.seed));
      expect(run.ids, `${d.map.id}/${d.map.seed}: ${d.ids.join(' ')}`).toEqual(d.ids);
      expect(run.ended).toBe(true);
    }
  });
  test('the next run is never one of the last few', () => {
    let s = 7;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const recent = [0, 1, 2, 3];
    for (let k = 0; k < 50; k++) expect(recent).not.toContain(nextDemo(lib, recent, rand));
  });
});
