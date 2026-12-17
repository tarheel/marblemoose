import { describe, expect, test } from 'vitest';
import { rapier } from './helpers';
import { Run, DEMO_RUN } from '../src/core/run';
import { Sim } from '../src/core/sim';
import { PIECES } from '../src/core/pieces';
import { FLAT, REACH, CELL, makeTerrain, gridTerrain, gridHeight } from '../src/core/terrain';
import { eyeAt, blocked } from '../src/core/vantage';

const N = 2 * REACH / CELL + 1;
/** A ground made by hand: level at 0 except what `shape` says. */
function handMade(shape: (x: number, z: number) => number) {
  const h = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] = shape(-REACH + i * CELL, -REACH + j * CELL);
  return gridTerrain('flat', 0, 0, -Infinity, h);
}

describe('Flat', () => {
  test('is height 0 everywhere, with no water, and is what a run gets by default', () => {
    expect(makeTerrain('flat', 7)).toBe(FLAT);
    expect(FLAT.height(12, -300)).toBe(0);
    expect(FLAT.water).toBe(-Infinity);
    expect(new Run().terrain).toBe(FLAT);
  });

  test('gives the same verdicts as no terrain at all, for every piece after a spread of runs', () => {
    for (const ids of [['start'], DEMO_RUN.slice(0, 5), ['start', 'chute', 'chute', 'chute', 'chute'], ['start', 'spiral-l', 'spiral-r', 'helix-l']]) {
      const a = new Run(ids), b = new Run(ids, undefined, [], FLAT);
      for (const id of PIECES.map(p => p.id)) expect(b.check(id), `${ids.join(' ')} + ${id}`).toEqual(a.check(id));
    }
  });
});

describe('shaped ground', () => {
  test('height() cuts each cell the way the physics heightfield does', async () => {
    let s = 9;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const t = handMade(() => rnd() * 6 - 3), R = await rapier(), sim = new Sim(R, t);
    sim.world.step();
    let worst = 0;
    for (let k = 0; k < 400; k++) {
      const x = (rnd() - 0.5) * 40, z = (rnd() - 0.5) * 40;
      const hit = sim.world.castRay(new R.Ray({ x, y: 50, z }, { x: 0, y: -1, z: 0 }), 100, true);
      expect(hit).not.toBeNull();
      worst = Math.max(worst, Math.abs(50 - hit!.timeOfImpact - t.height(x, z)));
    }
    expect(worst).toBeLessThan(1e-3);
    // Beyond the grid: level at the outer height, on both sides.
    for (const [x, z] of [[REACH + 5, 0], [0, -REACH - 40], [-REACH - 1, REACH + 1]]) {
      const hit = sim.world.castRay(new R.Ray({ x, y: 50, z }, { x: 0, y: -1, z: 0 }), 100, true);
      expect(50 - hit!.timeOfImpact).toBeCloseTo(0, 3);
    }
  });

  test('height() matches the grid at its points and is level beyond it', () => {
    const t = handMade((x, z) => x * 0.01 + z * 0.02);
    expect(t.height(10, 20)).toBeCloseTo(0.5, 5);
    expect(t.height(11, 21)).toBeCloseTo(0.11 + 0.42, 5);
    expect(t.height(REACH + 1, 0)).toBe(0);
    expect(gridHeight(t.grid!, -2, NaN, 0)).toBe(-2);
  });

  test('a hill in the way is told apart from a run that has come down too low', () => {
    // A ridge across the way ahead, 6 high, 30 out.
    const ridge = handMade(x => Math.max(0, 6 - Math.abs(x - 30) * 0.8));
    const run = new Run(['start', 'long', 'long'], undefined, [], ridge);
    const flat = new Run(['start', 'long', 'long']);
    expect(flat.check('long').ok).toBe(true);
    let ids = [...run.ids], why = '';
    for (let k = 0; k < 12 && !why; k++) { const v = run.check('long'); if (!v.ok) why = v.why; else { run.append('long'); ids = run.ids; } }
    expect(why, ids.join(' ')).toBe('hill');
    // Too low on level ground is still "too low" (the ridge is behind the start this time).
    const behind = handMade(x => Math.max(0, 6 - Math.abs(x + 40) * 0.8));
    const down = (t: typeof FLAT) => { const r = new Run(['start'], undefined, [], t); let v = r.check('chute'); while (v.ok) { r.append('chute'); v = r.check('chute'); } return { ids: r.ids, v }; };
    const onFlat = down(FLAT);
    expect(onFlat.v).toEqual({ ok: false, why: 'low' });
    expect(down(behind)).toEqual(onFlat);
  });

  test('editing in the middle keeps the run on its ground', () => {
    const t = handMade(() => 0.1), run = new Run(['start', 'long', 'curve-l', 'long'], undefined, [], t);
    const r = run.removeAt(2);
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.run.terrain).toBe(t); expect(typeof r.run.check('long').ok).toBe('boolean'); }
  });

  test('the camera stays above the ground and counts a hill as in the way', () => {
    const hill = handMade((x, z) => Math.max(0, 8 - Math.hypot(x - 20, z) * 0.6));
    const at = { x: 40, y: 1, z: 0 };
    const eye = eyeAt(at, { theta: -Math.PI / 2, phi: 1.5 }, 30, hill);     // looking from x = 10, across the hill
    expect(eye.y).toBeGreaterThanOrEqual(hill.height(eye.x, eye.z) + 0.6 - 1e-9);
    const run = new Run(['start']);
    expect(blocked(run.swept, [], eye, at, -100, hill)).toBe(true);
    expect(blocked(run.swept, [], eye, at, -100, FLAT)).toBe(false);
  });
});
