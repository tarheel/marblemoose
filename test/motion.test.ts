import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { Wander } from '../src/core/wander';
import { makeTerrain, FLAT, type Terrain } from '../src/core/terrain';
import { Run, DEMO_RUN } from '../src/core/run';
import type { SkinId } from '../src/core/scenery';
import { planFlight, flightAt, newFlightPose, FLIGHT } from '../src/candyFlight';

declare const process: { env: Record<string, string | undefined> };

/**
 * The passers-by move smoothly (src/core/wander.ts, src/life3d.ts): every drawn part of every figure, sampled at 60 a
 * second over minutes of walking, pausing, turning back, coming and going, never jumps from one frame to the next;
 * walkers' planted feet do not skate; on hilly ground (2026-12-18) walkers lean with the slope smoothly and keep their
 * planted feet on the ground (none floats or sinks). MOTION_REPORT=1 prints the largest jumps per species. The flying
 * unicorn (src/candyFlight.ts) is checked the same way, and starts and ends out of the picture.
 */

/** Which part holds the feet (its sole: the part's `foot.at`, or that far below its pivot as its pivot is high). */
const FEET: Record<string, number> = { yeti: 2, gingerbread: 2, deer: 2, tortoise: 2, alien: 2, astronaut: 2, penguin: 2, lizard: 2, unicorn: 2 };
/** Parts that flap or flick by the clock, fast by design (a butterfly's wings beat about 2.5 times a second). */
const FAST: Record<string, number[]> = { butterfly: [1], shark: [1] };

interface Worst { movePart?: string; pos: number; rot: number; scale: number; stretch: number; lean: number; slip: number[]; float: number; sink: number; ground: number; part: string }

async function film(skin: SkinId, land: Terrain, seed: number, secs: number) {
  const { LifeView, rigOf } = await import('../src/life3d');
  const life = new LifeView();
  (life as unknown as { wander: Wander }).wander = new Wander(seed);
  life.ground = land;
  life.update(skin, new Run(DEMO_RUN, undefined, [], land));
  const W = life.wander, dt = 1 / 60, lean = (life as unknown as { lean: Float32Array }).lean;
  const worst: Record<string, Worst> = {};
  let prev: { key: string; m: Float32Array[]; lean: Float32Array } | null = null;
  const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), s0 = new THREE.Vector3(), s1 = new THREE.Vector3();
  const A = new THREE.Matrix4(), B = new THREE.Matrix4(), foot = new THREE.Vector3(), lastFoot = new Map<string, { k: number; at: THREE.Vector3 }>();
  const meshes = () => life.group.children as THREE.InstancedMesh[];
  const kinds = () => (life as unknown as { kinds: { id: string; meshes: THREE.InstancedMesh[] }[] }).kinds;
  for (let f = 0; f < secs * 60; f++) {
    life.tick(dt);
    // Instances are laid out party by party: compare frames only while the same parties are out.
    const key = W.parties.map(p => (p.active ? `${p.spec.id}${p.members}:${p.age < dt * 1.5 ? 'new' : ''}` : '-')).join('|');
    const m = meshes().map(x => Float32Array.from(x.instanceMatrix.array.subarray(0, x.count * 16)));
    if (prev && prev.key === key && !key.includes('new')) {
      // Which species each mesh draws, and which part.
      let mi = 0;
      // (A unicorn taking off or landing moves at flying speed, wings beating: test/unicornFlight.test.ts checks it, by its own limits.)
      const flying = W.parties.some(p => p.active && (p.state === 'up' && p.airGo || p.state === 'down'));
      for (const kind of kinds()) {
        if (flying && kind.id === 'unicorn') { mi += kind.meshes.length; continue; }
        const w = (worst[kind.id] ??= { pos: 0, rot: 0, scale: 0, stretch: 0, lean: 0, slip: [], float: 0, sink: 0, ground: 0, part: '' });
        const rig = rigOf(kind.id)!;
        kind.meshes.forEach((_mesh, pi) => {
          const a = prev!.m[mi + pi], b = m[mi + pi];
          if (a.length !== b.length || FAST[kind.id]?.includes(pi)) return;
          for (let i = 0; i < b.length / 16; i++) {
            A.fromArray(a, 16 * i).decompose(p0, q0, s0); B.fromArray(b, 16 * i).decompose(p1, q1, s1);
            const d = p0.distanceTo(p1), r = q0.angleTo(q1);
            if (d > w.pos) { w.pos = d; w.movePart = `part ${pi}`; }
            if (r > w.rot) { w.rot = r; w.part = `part ${pi}`; }
            // Growing and shrinking (all three ways alike), and legs lengthened to reach the ground (along one way only).
            w.scale = Math.max(w.scale, Math.abs(s0.z - s1.z));
            if (rig.parts[pi].foot) w.stretch = Math.max(w.stretch, Math.abs(s0.y - s1.y));
          }
        });
        mi += kind.meshes.length;
      }
      // Leaning with the ground: no faster than a little a frame.
      for (let i = 0; i < lean.length; i += 3) {
        if (!(lean[i + 2] > prev.lean[i + 2]) || !(prev.lean[i + 2] > 0)) continue;
        const p = W.parties[Math.floor(i / 12)];
        if (!p.active) continue;
        const w = worst[p.spec.id];
        if (w) w.lean = Math.max(w.lean, Math.abs(lean[i] - prev.lean[i]), Math.abs(lean[i + 1] - prev.lean[i + 1]));
      }
      // Planted feet: the sole nearest the ground under it, while it stays the nearest, moves no more than a little of
      // the figure's own way. On a walk at full size it is on the ground (within `float`), and no sole is under it.
      for (const kind of kinds()) {
        const pi = FEET[kind.id];
        if (pi === undefined || !rigOf(kind.id)!.parts[pi]) continue;
        const rig = rigOf(kind.id)!, part = rig.parts[pi], n = part.n, mesh = kind.meshes[pi], w = worst[kind.id];
        let fig = 0;
        for (const p of W.parties) {
          if (!p.active || p.spec.id !== kind.id) continue;
          for (let mm = 0; mm < p.members; mm++, fig++) {
            let low = Infinity, at = new THREE.Vector3(), which = -1, under = Infinity;
            for (let k = 0; k < n; k++) {
              mesh.getMatrixAt(fig * n + k, A);
              const s = part.foot?.at ?? [0, -part.at[k][1], 0];
              foot.set(s[0], s[1], s[2]).applyMatrix4(A);
              const h = foot.y - land.height(foot.x, foot.z);
              under = Math.min(under, h);
              if (h < low) { low = h; at = foot.clone(); which = k; }
            }
            const walking = p.state === 'walk' && p.size >= 1 && p.speed > p.spec.speed * 0.8 && !p.sliding && p.slide <= 0;
            if (walking && p.hold <= 0 && kind.id !== 'astronaut') {
              w.ground++;
              w.float = Math.max(w.float, low); w.sink = Math.max(w.sink, -under);
            }
            // (Only while it is down: a hopper's feet are in the air most of the time. Feet are put on the ground, so a
            // foot even a little over it is on its way up or down.)
            if (low > 0.02) which = -1;
            const id = `${W.parties.indexOf(p)}:${mm}`, last = lastFoot.get(id), was = last && last.k === which ? last.at : null;
            if (was && which >= 0 && walking) w.slip.push(Math.hypot(at.x - was.x, at.z - was.z) / (p.speed * dt));
            lastFoot.set(id, { k: which, at });
          }
        }
      }
    } else lastFoot.clear();
    prev = { key, m, lean: Float32Array.from(lean) };
  }
  return worst;
}

describe('passers-by move smoothly', () => {
  const lands: [SkinId, Terrain, number][] = [
    ['meadow', makeTerrain('hills', 0), 3], ['desert', makeTerrain('canyon', 9), 4], ['snow', makeTerrain('mountain', 0), 5], ['moon', FLAT, 6], ['candy', makeTerrain('island', 0), 7],
    // On slopes (2026-12-18): every land walker on Rolling hills and the Mountain (the start on its summit).
    ['desert', makeTerrain('hills', 0), 8], ['snow', makeTerrain('hills', 0), 9], ['moon', makeTerrain('summit', 3), 10], ['candy', makeTerrain('hills', 0), 11], ['meadow', makeTerrain('summit', 3), 12],
  ];
  for (const [skin, land, seed] of lands) {
    test(`${skin} on ${land.id}: no part of any figure jumps between frames at 60 a second, planted feet do not skate, and feet stay on the ground`, async () => {
      const worst = await film(skin, land, seed, 240);
      const rows: string[] = [], bad: string[] = [];
      for (const [id, w] of Object.entries(worst)) {
        const slip = w.slip.length ? w.slip.reduce((a, b) => a + b, 0) / w.slip.length : NaN;
        rows.push(`${skin} ${land.id} ${id}: move ${w.pos.toFixed(3)} (${w.movePart}), turn ${w.rot.toFixed(3)} rad (${w.part}), scale ${w.scale.toFixed(3)}, stretch ${w.stretch.toFixed(3)}, lean ${w.lean.toFixed(4)} rad, foot slip ${Number.isNaN(slip) ? '-' : (slip * 100).toFixed(0) + '%'} (${w.slip.length} frames), lowest foot up to ${w.float.toFixed(3)} over the ground, any foot up to ${w.sink.toFixed(3)} in it (${w.ground} frames)`);
        if (w.pos > 0.1) bad.push(`${id} moved ${w.pos.toFixed(2)} in one frame`);
        if (w.rot > 0.25) bad.push(`${id} turned ${w.rot.toFixed(2)} rad in one frame (${w.part})`);
        if (w.scale > 0.025) bad.push(`${id} grew ${w.scale.toFixed(3)} in one frame`);
        if (w.stretch > 0.08) bad.push(`${id}'s leg stretched ${w.stretch.toFixed(3)} in one frame`);
        if (w.lean > 0.03) bad.push(`${id} leaned ${w.lean.toFixed(3)} rad in one frame`);
        if (w.slip.length > 60 && slip > 0.25) bad.push(`${id}'s planted foot skates at ${(slip * 100).toFixed(0)}% of its speed`);
        if (w.ground > 60 && w.float > 0.06) bad.push(`${id}'s lowest foot floated ${w.float.toFixed(3)} over the ground`);
        if (w.ground > 60 && w.sink > 0.06) bad.push(`${id}'s foot sank ${w.sink.toFixed(3)} into the ground`);
      }
      if (process.env.MOTION_REPORT) console.log(rows.join('\n'));
      expect(bad).toEqual([]);
    }, 60_000);
  }
});

describe('the flying unicorn', () => {
  /** A camera: where it is, which way it looks, its field of view and the picture's shape. */
  /** Cameras: eye, line of sight, field of view, picture's shape, where the line of sight shows (the game's is shifted up). */
  const cams: [string, { x: number; y: number; z: number }, { x: number; y: number; z: number }, number, number, number][] = [
    ['usual view', { x: 30.6, y: 14.5, z: 26.2 }, { x: -0.59, y: -0.22, z: -0.78 }, 42, 1.6, 0.3],
    ['close and low', { x: 3, y: 4, z: 6 }, { x: -0.3, y: -0.2, z: -0.9 }, 50, 1.33, 0.2],
    ['far off, wide', { x: 80, y: 90, z: 80 }, { x: -0.55, y: -0.6, z: -0.55 }, 50, 2.1, 0.1],
    ['looking up, tall picture', { x: 0, y: 2, z: 10 }, { x: 0, y: 0.3, z: -1 }, 60, 0.75, 0],
  ];
  for (const [name, eye, look, fov, aspect, shift] of cams) {
    test(`${name}: it starts and ends outside the picture (or too small to see), and nothing jumps between frames at 60 a second`, () => {
      const L = Math.hypot(look.x, look.y, look.z), d = { x: look.x / L, y: look.y / L, z: look.z / L };
      const fy = (fov * Math.PI) / 180;
      // Where a point shows on the picture: -1 to 1 across is inside it (and in front of the camera).
      const rx = -d.z, rz = d.x, rl = Math.hypot(rx, rz);
      const across = (p: { x: number; y: number; z: number }) => {
        const vx = p.x - eye.x, vy = p.y - eye.y, vz = p.z - eye.z, depth = vx * d.x + vy * d.y + vz * d.z;
        return depth <= 0 ? Infinity : ((vx * rx + vz * rz) / rl) / (depth * Math.tan(fy / 2) * aspect);
      };
      let x = 11;
      for (let n = 0; n < 40; n++) {
        const rnd = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; };
        const F = planFlight(eye, d, fy, aspect, rnd, { x: 0, y: shift });
        const a = newFlightPose(), b = newFlightPose();
        for (const t of [0, F.secs]) {
          flightAt(F, t, a);
          // Outside the picture by more than the unicorn's size (about 3.6 long at its scale), or no size at all.
          const edge = Math.abs(across(a)), size = 3.6 * a.scale;
          const vx = a.x - eye.x, vy = a.y - eye.y, vz = a.z - eye.z, depth = vx * d.x + vy * d.y + vz * d.z;
          const half = depth > 0 ? size / (depth * Math.tan(fy / 2) * aspect) : 0;
          expect(a.scale < 0.02 || edge - half > 1, `${name}, flight ${n} at ${t}: ${edge.toFixed(2)} across, ${a.scale.toFixed(3)} scale`).toBe(true);
          // And it grows from nothing and shrinks to nothing besides.
          expect(a.scale).toBeLessThan(1e-6);
        }
        expect(F.secs).toBeGreaterThanOrEqual(FLIGHT.minSecs);
        // Frame to frame: position, turn, wings, legs, tail and size all change only a little.
        let most = { pos: 0, yaw: 0, pitch: 0, roll: 0, wing: 0, fold: 0, twist: 0, leg: 0, tail: 0, head: 0, scale: 0 };
        flightAt(F, 0, b);
        for (let t = 1 / 60; t <= F.secs; t += 1 / 60) {
          flightAt(F, t, a);
          const turn = (u: number, v: number) => Math.abs(Math.atan2(Math.sin(u - v), Math.cos(u - v)));
          most = {
            pos: Math.max(most.pos, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)), yaw: Math.max(most.yaw, turn(a.yaw, b.yaw)),
            pitch: Math.max(most.pitch, Math.abs(a.pitch - b.pitch)), roll: Math.max(most.roll, Math.abs(a.roll - b.roll)),
            wing: Math.max(most.wing, Math.abs(a.wing - b.wing)), fold: Math.max(most.fold, Math.abs(a.fold - b.fold)), twist: Math.max(most.twist, Math.abs(a.twist - b.twist)),
            leg: Math.max(most.leg, Math.abs(a.legFront - b.legFront), Math.abs(a.legBack - b.legBack)), tail: Math.max(most.tail, Math.abs(a.tail - b.tail), Math.abs(a.tailSway - b.tailSway)),
            head: Math.max(most.head, Math.abs(a.head - b.head)), scale: Math.max(most.scale, Math.abs(a.scale - b.scale)),
          };
          Object.assign(b, a);
        }
        if (process.env.MOTION_REPORT && n < 3) console.log(name, n, F.secs.toFixed(1), JSON.stringify(Object.fromEntries(Object.entries(most).map(([k, v]) => [k, +v.toFixed(3)]))));
        // At most about 1.5 times its usual speed of travel a frame; turns and wing strokes a few degrees a frame.
        expect(most.pos, name).toBeLessThan((FLIGHT.speed * 1.6) / 60 + 0.05);
        expect(Math.max(most.yaw, most.pitch, most.roll), name).toBeLessThan(0.03);
        expect(Math.max(most.wing, most.twist, most.leg, most.tail, most.head), name).toBeLessThan(0.2);
        expect(most.fold, name).toBeLessThan(0.12);
        expect(most.scale, name).toBeLessThan(0.08);
      }
    });
  }
});

describe('grazing reaches the grass', () => {
  for (const land of [FLAT, makeTerrain('hills', 0)]) {
    test(`on ${land.id}: a grazing deer's muzzle comes down to the ground (both looks' muzzle points)`, async () => {
      const { LifeView } = await import('../src/life3d');
      const life = new LifeView();
      (life as unknown as { wander: Wander }).wander = new Wander(5);
      life.ground = land;
      life.update('meadow', new Run(DEMO_RUN, undefined, [], land));
      const W = life.wander, kinds = (life as unknown as { kinds: { id: string; meshes: THREE.InstancedMesh[] }[] }).kinds;
      const head = kinds.find(k => k.id === 'deer')!.meshes[1], A = new THREE.Matrix4(), v = new THREE.Vector3();
      let seen = 0, low = Infinity, high = -Infinity;
      for (let f = 0; f < 600 * 60 && seen < 400; f++) {
        life.tick(1 / 60);
        let fig = 0;
        for (const p of W.parties) {
          if (!p.active) continue;
          if (p.spec.id === 'deer' && p.pauseKind === 'graze' && p.hold >= 1) for (let m = 0; m < p.members; m++) {
            head.getMatrixAt(fig + m, A);
            // The nose: today's (a small ball) and the realistic deer's.
            for (const nose of [[0, 0.47 - 0.06, 0.47], [0, 0.49 - 0.025, 0.53]]) {
              v.set(nose[0], nose[1], nose[2]).applyMatrix4(A);
              const h = v.y - land.height(v.x, v.z);
              low = Math.min(low, h); high = Math.max(high, h); seen++;
            }
          }
          if (p.spec.id === 'deer') fig += p.members;
        }
      }
      if (process.env.MOTION_REPORT) console.log(land.id, seen, low.toFixed(3), high.toFixed(3));
      expect(seen).toBeGreaterThan(20);
      expect(high, 'muzzle above the grass').toBeLessThan(0.15);
      expect(low, 'muzzle in the ground').toBeGreaterThan(-0.06);
    });
  }
});

describe('grazing deer keep their hooves planted; ears and tails flick', () => {
  for (const land of [FLAT, makeTerrain('hills', 0)]) {
    test(`on ${land.id}: from standing, through going down to graze and back up, no hoof slides`, async () => {
      const { LifeView, rigOf } = await import('../src/life3d');
      const life = new LifeView();
      (life as unknown as { wander: Wander }).wander = new Wander(5);
      life.ground = land;
      life.update('meadow', new Run(DEMO_RUN, undefined, [], land));
      const W = life.wander, legs = (life as unknown as { kinds: { id: string; meshes: THREE.InstancedMesh[] }[] }).kinds.find(k => k.id === 'deer')!.meshes[2];
      const sole = rigOf('deer')!.parts[2].foot!.at, A = new THREE.Matrix4(), v = new THREE.Vector3(), at = new Map<string, { x: number; z: number; heading: number }>();
      let worst = 0, over = 0, held = 0;
      for (let f = 0; f < 600 * 60 && held < 8000; f++) {
        life.tick(1 / 60);
        let fig = 0;
        W.parties.forEach((p, pi) => {
          if (!p.active || p.spec.id !== 'deer') return;
          for (let m = 0; m < p.members; m++, fig++) {
            // Standing (the walk's own swing has died away), somewhere between up and down.
            const on = p.pauseKind === 'graze' && p.hold > 0 && p.speed < 0.01 && p.size >= 1;
            for (let k = 0; k < 4; k++) {
              const key = `${pi}:${m}:${k}`;
              if (!on) { at.delete(key); continue; }
              legs.getMatrixAt(4 * fig + k, A); v.set(sole[0], sole[1], sole[2]).applyMatrix4(A);
              const was = at.get(key);
              if (!was || Math.abs(was.heading - p.head[m]) > 0.02) at.set(key, { x: v.x, z: v.z, heading: p.head[m] });
              else { held++; worst = Math.max(worst, Math.hypot(v.x - was.x, v.z - was.z)); over = Math.max(over, Math.abs(v.y - land.height(v.x, v.z))); }
            }
          }
        });
      }
      if (process.env.MOTION_REPORT) console.log(land.id, held, worst.toFixed(4), over.toFixed(4));
      expect(held).toBeGreaterThan(1000);
      expect(worst, 'a hoof slid (it was 0.13 before they were planted)').toBeLessThan(0.03);
      expect(over, 'a hoof off the ground').toBeLessThan(0.03);
    });
  }

  test('ears and tails flick only while standing, now and then, eased, and never two animals alike', async () => {
    const { flicks } = await import('../src/flick3d'), { newPose } = await import('../src/core/wander');
    const p = { ...newPose(), pause: 'graze' as const, hold: 1 }, out = new Float32Array(3), prev = new Float32Array(3);
    const busy: number[][] = [];
    for (const seed of [0.21, 0.58, 0.95]) {
      const frames = [0, 0, 0], row: number[] = [];
      prev.fill(0);
      for (let f = 0; f < 120 * 60; f++) {
        p.seed = seed; p.age = f / 60; flicks(p, out);
        for (let k = 0; k < 3; k++) { if (out[k]) frames[k]++; if (f) expect(Math.abs(out[k] - prev[k])).toBeLessThan(0.25); }
        row.push(out[0] ? 1 : 0); prev.set(out);
      }
      // Each part moves some of the time and is still most of it.
      for (const n of frames) { expect(n).toBeGreaterThan(60); expect(n).toBeLessThan(0.3 * 7200); }
      busy.push(row);
    }
    const both = busy[0].filter((x, i) => x && busy[1][i]).length, one = busy[0].filter(x => x).length;
    expect(both).toBeLessThan(one / 2);
    p.pause = null as never; p.hold = 0; flicks(p, out);
    expect([...out]).toEqual([0, 0, 0]);
  });
});
