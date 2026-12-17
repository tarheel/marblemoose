import { describe, expect, test } from 'vitest';
import { Wander, MAX, PASSERS, SWIMMERS, passersOf, type Pose } from '../src/core/wander';
import { placeProps, builtPoints, SKINS, type SkinId } from '../src/core/scenery';
import { FLAT, makeTerrain, type Terrain } from '../src/core/terrain';
import { Run, DEMO_RUN } from '../src/core/run';

const pose = (): Pose => ({ x: 0, y: 0, z: 0, heading: 0, size: 0, moving: false, walked: 0, age: 0, pause: null, sliding: false, member: 0, seed: 0 });

/** Runs a wanderer for `secs`, checking every figure every step with `check`. */
function watch(w: Wander, secs: number, check: (p: Pose, id: string) => void, dt = 0.1) {
  const out = pose();
  let most = 0, mostParties = 0;
  const seen = new Set<string>();
  for (let t = 0; t < secs; t += dt) {
    w.step(dt);
    let n = 0, parties = 0;
    for (const p of w.parties) {
      if (!p.active) continue;
      parties++; n += p.members; seen.add(p.spec.id);
      for (let m = 0; m < p.members; m++) check(w.pose(p, m, out), p.spec.id);
    }
    most = Math.max(most, n); mostParties = Math.max(mostParties, parties);
  }
  return { most, mostParties, seen };
}

/** Distance from a point to the nearest keep-out point's edge (negative inside). */
function room(run: Run, x: number, z: number) {
  let best = Infinity;
  for (const q of builtPoints(run)) best = Math.min(best, Math.hypot(x - q.x, z - q.z) - q.r);
  return best;
}

describe('passers-by', () => {
  const lands: [SkinId, Terrain][] = [['meadow', makeTerrain('hills', 0)], ['desert', makeTerrain('canyon', 9)], ['snow', makeTerrain('mountain', 0)], ['moon', FLAT], ['candy', makeTerrain('island', 0)]];
  for (const [skin, land] of lands) {
    test(`${skin} on ${land.id}: they come, stay out of the run's way and off water (land kinds) or in deep water (swimmers), a few at a time`, () => {
      const run = new Run(DEMO_RUN, undefined, [], land), w = new Wander(7);
      w.setLand(skin, land, placeProps(skin, land));
      w.setRun(run);
      const bad: string[] = [];
      const { most, mostParties, seen } = watch(w, 400, (p, id) => {
        if (p.size <= 0) return;
        const swim = SWIMMERS.some(s => s.id === id), r = [...passersOf(skin)].find(s => s.id === id)!.r;
        if (room(run, p.x, p.z) < r + 1.5) bad.push(`${id} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} is ${room(run, p.x, p.z).toFixed(2)} from the keep-out`);
        const h = land.height(p.x, p.z);
        if (swim && land.water - h < 0.9) bad.push(`${id} in shallow water`);
        if (!swim && id !== 'butterfly' && h < land.water + 0.25) bad.push(`${id} in water`);
        if (!Number.isFinite(p.x + p.y + p.z + p.heading)) bad.push(`${id} not a number`);
      });
      expect(bad.slice(0, 5)).toEqual([]);
      expect(most).toBeLessThanOrEqual(MAX.walkers);
      expect(mostParties).toBeLessThanOrEqual(MAX.parties);
      // Most of the skin's kinds came in that time.
      expect(seen.size, [...seen].join(' ')).toBeGreaterThanOrEqual(Math.min(2, PASSERS[skin].length));
      if (skin === 'moon') for (const s of SWIMMERS) expect(seen.has(s.id)).toBe(false);
    });
  }

  test('sharks come where the water is deep (the Island), and fish leap', () => {
    const land = makeTerrain('island', 0), w = new Wander(3);
    w.setLand('meadow', land, placeProps('meadow', land));
    w.setRun(new Run(['start'], undefined, [], land));
    const { seen } = watch(w, 600, () => {});
    expect(seen.has('shark')).toBe(true);
    expect(seen.has('fish')).toBe(true);
  });

  test('when the run is built across a path, walkers turn back; built where they stand, they leave', () => {
    const land = makeTerrain('hills', 0), out = pose();
    /** A "run" that is a straight wall of track samples from a to b (all the keep-out needs). */
    const wall = (ax: number, az: number, bx: number, bz: number) => {
      const n = 60, P = new Float32Array(3 * n);
      for (let k = 0; k < n; k++) { P[3 * k] = ax + (bx - ax) * k / (n - 1); P[3 * k + 1] = land.height(P[3 * k], P[3 * k + 2] = az + (bz - az) * k / (n - 1)) + 1; }
      return { swept: { n, P }, occluders: [], lines: [] };
    };
    let turned = 0, left = 0, tried = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const w = new Wander(seed);
      w.setLand('meadow', land, placeProps('meadow', land));
      w.setRun(new Run(['start'], undefined, [], land));
      watch(w, 12, () => {});
      const p = w.parties.find(q => q.active && q.state !== 'leave' && !q.spec.loop && !q.spec.jump && q.s > 3);
      if (!p) continue;
      tried++;
      // A wall across its way 8 ahead.
      const a = w.pose(p, 0, out), hx = a.x, hz = a.z, h = a.heading, fx = Math.sin(h), fz = Math.cos(h), cx = hx + fx * 8, cz = hz + fz * 8;
      const dir = p.dir;
      w.setRun(wall(cx - fz * 30, cz + fx * 30, cx + fz * 30, cz - fx * 30));
      if (p.state === 'leave') left++;
      else { expect(p.dir).toBe(-dir); turned++; }
      // Then walking on, it never reaches the wall.
      // (Distance to the wall: across it, unless past one of its ends.)
      watch(w, 20, (q, id) => {
        if (id !== p.spec.id) return;
        const across = Math.abs((q.x - cx) * fx + (q.z - cz) * fz), along = Math.abs((q.x - cx) * fz - (q.z - cz) * fx);
        expect(along > 30 ? Math.hypot(across, along - 30) : across).toBeGreaterThan(1.5);
      });
      // A wall right where it stands: it leaves.
      const w2 = new Wander(seed);
      w2.setLand('meadow', land, placeProps('meadow', land));
      w2.setRun(new Run(['start'], undefined, [], land));
      watch(w2, 8, () => {});
      const p2 = w2.parties.find(q => q.active && q.state !== 'leave' && !q.spec.jump);
      if (!p2) continue;
      const b = w2.pose(p2, 0, out);
      w2.setRun(wall(b.x - 5, b.z, b.x + 5, b.z));
      expect(p2.state).toBe('leave');
      watch(w2, 2, () => {});
      expect(!p2.active || p2.age < 2).toBe(true);           // gone (its slot may hold a newcomer)
    }
    expect(tried).toBeGreaterThan(5);
    expect(turned).toBeGreaterThan(tried / 2);
    expect(turned + left).toBe(tried);
  });

  test('a shark circles a floating marble at a distance and never comes within 3 of it', () => {
    const land = makeTerrain('island', 0), w = new Wander(5);
    w.setLand('meadow', land, []);
    w.setRun(new Run(['start'], undefined, [], land));
    let shark = null as null | (typeof w.parties)[number];
    for (let t = 0; t < 600 && !shark; t += 0.1) { w.step(0.1); shark = w.parties.find(p => p.active && p.spec.id === 'shark' && p.size >= 1) ?? null; }
    expect(shark).not.toBeNull();
    const out = pose(), here = w.pose(shark!, 0, out);
    // A marble floating 12 away, in the sea in the direction away from the island.
    const d = Math.hypot(here.x, here.z), mx = here.x + (here.x / d) * 12, mz = here.z + (here.z / d) * 12;
    expect(land.water - land.height(mx, mz)).toBeGreaterThan(1.1);
    let closest = Infinity, nearMarble = 0;
    for (let t = 0; t < 30 && shark!.active; t += 0.1) {
      w.notice(mx, mz); w.step(0.1);
      const p = w.pose(shark!, 0, out), dm = Math.hypot(p.x - mx, p.z - mz);
      closest = Math.min(closest, dm);
      if (dm < 6) nearMarble++;
    }
    expect(closest).toBeGreaterThan(3);
    expect(nearMarble).toBeGreaterThan(20);                 // it came over and circled
  });

  test('every skin has passers-by, none moves when no time passes, and the same seed gives the same walk', () => {
    for (const s of SKINS) expect(PASSERS[s.id].length).toBeGreaterThan(0);
    const land = makeTerrain('hills', 0), a = new Wander(11), b = new Wander(11);
    for (const w of [a, b]) { w.setLand('meadow', land, placeProps('meadow', land)); w.setRun(new Run(DEMO_RUN, undefined, [], land)); }
    watch(a, 50, () => {}); watch(b, 50, () => {});
    const snap = (w: Wander) => w.parties.map(p => [p.active, p.spec.id, p.s.toFixed(4)]).join('|');
    expect(snap(a)).toBe(snap(b));
    const before = snap(a);
    a.step(0);
    expect(snap(a)).toBe(before);
  });
});
