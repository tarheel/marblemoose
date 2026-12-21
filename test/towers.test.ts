import { describe, expect, test } from 'vitest';
import { TOWER, planSupports, thickness, towerBeams, legAt, type Support } from '../src/towers';
import { Run } from '../src/core/run';
import { makeTerrain } from '../src/core/terrain';

const flat = () => 0, slope = (x: number) => -0.5 * x;
const at = (x: number, z: number, top: number, ground = 0): Support => ({ x, z, top, ground, ax: 1, az: 0 });
const free = () => false;

describe('support towers (drawing only)', () => {
  test('short posts stay plain, medium ones thicken, tall ones are towers', () => {
    const plans = planSupports([at(0, 0, 3), at(20, 0, 11), at(40, 0, 30)], flat, free);
    expect(plans[0]).toEqual({ kind: 'post', thick: 1 });
    expect(plans[1].kind).toBe('post');
    expect(thickness(9)).toBe(1); expect(thickness(11)).toBeGreaterThan(1); expect(thickness(11)).toBeLessThan(TOWER.thick);
    expect(plans[2].kind).toBe('tower');
  });

  test('the foot grows with height, up to a cap', () => {
    const half = (h: number) => { const p = planSupports([at(0, 0, h)], flat, free)[0]; return p.kind === 'tower' ? p.tower.half : 0; };
    expect(half(15)).toBeCloseTo(TOWER.lean * 15);
    expect(half(25)).toBeCloseTo(TOWER.lean * 25);
    expect(half(25)).toBeGreaterThan(half(15));
    expect(half(80)).toBe(TOWER.most);
  });

  test('neighbors keep their feet apart', () => {
    const plans = planSupports([at(0, 0, 30), at(8, 0, 30)], flat, free);
    for (const p of plans) { expect(p.kind).toBe('tower'); if (p.kind === 'tower') expect(p.tower.half * Math.SQRT2).toBeLessThanOrEqual(TOWER.apart * 8 + 1e-9); }
  });

  test('in a bunch only the tallest is a tower; the rest are thick posts outside its foot', () => {
    const list = [at(0, 0, 28), at(2, 0, 30), at(4, 1, 29), at(1, 3, 27), at(20, 0, 30)];
    const plans = planSupports(list, flat, free);
    expect(plans.map(p => p.kind)).toEqual(['post', 'tower', 'post', 'post', 'tower']);
    expect(plans[0]).toEqual({ kind: 'post', thick: TOWER.thick });
    const t = plans[1]; if (t.kind !== 'tower') throw new Error('no tower');
    for (const k of [0, 2, 3]) expect(Math.max(Math.abs(list[k].x - 2), Math.abs(list[k].z))).toBeGreaterThanOrEqual(t.tower.half + TOWER.air);
  });

  test('each foot stands on the ground under it, on a slope too, and rings stay above the highest foot', () => {
    const p = planSupports([{ ...at(10, 0, 25, -5) }], slope, free)[0];
    expect(p.kind).toBe('tower');
    if (p.kind !== 'tower') return;
    const t = p.tower;
    for (const f of t.feet) expect(f[1]).toBeCloseTo(slope(f[0]));
    expect(new Set(t.feet.map(f => f[1].toFixed(3))).size).toBeGreaterThan(1);
    const high = Math.max(...t.feet.map(f => f[1]));
    expect(t.rings.length).toBeGreaterThan(3);
    expect(t.rings[0]).toBeGreaterThan(high);
    expect(t.rings[t.rings.length - 1]).toBeLessThan(t.legTop);
    // Legs run from the top square to the feet; braces join points on the legs.
    const { legs, braces } = towerBeams(t);
    expect(legs).toHaveLength(4);
    const k = 2, mid = legAt(t, k, (t.legTop + t.feet[k][1]) / 2);
    expect(mid[0]).toBeCloseTo((t.tops[k][0] + t.feet[k][0]) / 2);
    expect(braces.length).toBeGreaterThan(4 * t.rings.length);
  });

  test('narrower, or a thick post, where something lower down is in the way', () => {
    // Something 2 high, 2 out from the axis: a full-size tower (half 1.8) would reach it.
    const nearThing = (_k: number, x: number, z: number, below: number) => below - 0.3 > 2 && Math.hypot(x - 2, z) < 0.7;
    const p = planSupports([at(0, 0, 30)], flat, nearThing)[0];
    expect(p.kind).toBe('tower');
    if (p.kind === 'tower') { expect(p.tower.half).toBeLessThan(TOWER.most); expect(p.tower.half).toBeGreaterThan(0.9); }
    const blockedAll = (_k: number, x: number, z: number) => Math.hypot(x, z) > 0.2;
    expect(planSupports([at(0, 0, 30)], flat, blockedAll)[0]).toEqual({ kind: 'post', thick: TOWER.thick });
  });

  test('on a real Mountain run, no tower reaches the run lower down', () => {
    const terrain = makeTerrain('summit', 3);
    const run = new Run(['start', 'hole', 'gondola', 'gumball', 's-r', 'tornado', 'gumball', 'helix-l', 'uturn-r', 'straight', 'helix-r', 'well', 'trebuchet', 'finish'], undefined, [], terrain);
    const sw = run.swept, list: Support[] = [], own: number[] = [];
    for (let i = 4; i < sw.n; i += 12) {
      const c = 3 * i;
      if (sw.tube[i] || Math.abs(sw.T[c + 1]) > 0.5 || sw.roll[i]) continue;
      const h = sw.P[c + 1] - 0.57, g = terrain.height(sw.P[c], sw.P[c + 2]);
      if (h - g < 0.3 || run.postBlocked(sw.P[c], sw.P[c + 2], h, i)) continue;
      const al = Math.hypot(sw.T[c], sw.T[c + 2]);
      list.push({ x: sw.P[c], z: sw.P[c + 2], top: h, ground: g, ax: sw.T[c] / al, az: sw.T[c + 2] / al }); own.push(i);
    }
    const plans = planSupports(list, (x, z) => terrain.height(x, z), (k, x, z, below) => run.postBlocked(x, z, below, own[k]));
    expect(plans.filter(p => p.kind === 'tower').length).toBeGreaterThanOrEqual(2);
    // Every leg and brace, sampled along its length, keeps clear of the run's other track by the post's own margin.
    plans.forEach((p, k) => {
      if (p.kind !== 'tower') return;
      const { legs, braces } = towerBeams(p.tower);
      for (const [a, b] of [...legs, ...braces]) for (let u = 0; u <= 1; u += 0.1) {
        const x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u, z = a[2] + (b[2] - a[2]) * u;
        expect(run.postBlocked(x, z, y, own[k])).toBe(false);
      }
    });
  });
});
