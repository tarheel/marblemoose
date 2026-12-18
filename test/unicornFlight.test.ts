import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { Wander, type Party } from '../src/core/wander';
import { makeTerrain, FLAT, type Terrain } from '../src/core/terrain';
import { Run, DEMO_RUN } from '../src/core/run';
import { builtPoints } from '../src/core/scenery';
import { AIR, liftOff, newAir, newAirPose, planTakeoff, planLanding, airAt, type AirPose } from '../src/candyFlight';

declare const process: { env: Record<string, string | undefined> };

/**
 * Candy's unicorn takes off and lands (2026-12-18; src/candyFlight.ts plans and poses it, src/core/wander.ts decides
 * when and where, src/life3d.ts draws it). Sampled at 60 a second: every channel of the flight's pose changes only a
 * little a frame; on the drawn figure, the hind hooves stay planted until lift-off and the hooves are back on the
 * ground once it has touched down and settled; it is never under the ground and keeps clear of the run.
 */

const keys: (keyof AirPose)[] = ['pitch', 'roll', 'heave', 'crouch', 'legFront', 'legBack', 'legStagger', 'spread', 'wing', 'fold', 'twist', 'sweep', 'head', 'fly', 'scale'];
/** Largest change in a 60 Hz frame allowed, per channel (radians, units or 0 to 1). Wings beat fast by design. */
const LIMIT: Partial<Record<keyof AirPose, number>> = { pitch: 0.03, roll: 0.03, heave: 0.05, crouch: 0.07, legFront: 0.12, legBack: 0.12, legStagger: 0.02,
  spread: 0.04, wing: 0.26, fold: 0.2, twist: 0.06, sweep: 0.04, head: 0.02, fly: 0.05, scale: 0.05 };

describe('take-off and landing, as numbers', () => {
  const ground = (x: number, z: number) => 0.3 * Math.sin(x * 0.05) + 0.2 * Math.cos(z * 0.07);
  for (let n = 0; n < 12; n++) {
    const up = n % 2 === 0, turn = (n % 4 < 2 ? 1 : -1) * (0.15 + 0.02 * n), yaw = n * 0.7, x = 5 * n, z = -3 * n;
    test(`${up ? 'take-off' : 'landing'} ${n}: nothing jumps between frames, it never goes under the spot, and it starts and ends as it should`, () => {
      const A = newAir(), o = newAirPose(), b = newAirPose();
      if (up) planTakeoff(A, x, ground(x, z), z, yaw, turn); else planLanding(A, x, ground(x, z), z, yaw, turn);
      const most: Record<string, number> = {};
      airAt(A, 0, b);
      for (let t = 1 / 60; t <= A.secs; t += 1 / 60) {
        airAt(A, t, o);
        const d = Math.hypot(o.x - b.x, o.y - b.y, o.z - b.z), yawStep = Math.abs(Math.atan2(Math.sin(o.yaw - b.yaw), Math.cos(o.yaw - b.yaw)));
        most.pos = Math.max(most.pos ?? 0, d); most.yaw = Math.max(most.yaw ?? 0, yawStep);
        for (const k of keys) most[k] = Math.max(most[k] ?? 0, Math.abs((o[k] as number) - (b[k] as number)));
        expect(o.y).toBeGreaterThanOrEqual(A.gy - 1e-4);
        // Before lift-off and after touch-down it stands on its spot.
        if ((up && t < liftOff) || (!up && t > A.at)) { expect(o.aloft).toBe(false); expect(Math.hypot(o.x - A.gx, o.z - A.gz)).toBeLessThan(1e-6); }
        Object.assign(b, o);
      }
      if (process.env.MOTION_REPORT) console.log(up ? 'up' : 'down', n, A.secs.toFixed(1), JSON.stringify(Object.fromEntries(Object.entries(most).map(([k, v]) => [k, +v.toFixed(3)]))));
      expect(most.pos).toBeLessThan((AIR.cruise * 1.15) / 60 + 0.02);
      expect(most.yaw).toBeLessThan(0.02);
      for (const k of keys) expect(most[k], k).toBeLessThan(LIMIT[k]!);
      // It starts (take-off) or ends (landing) standing, wings folded, as the walk has it; and is gone high up at the other end.
      const s = airAt(A, up ? 0 : A.secs, newAirPose()), e = airAt(A, up ? A.secs : 0, newAirPose());
      for (const v of [s.spread, s.crouch, s.pitch, s.legFront, s.legBack, s.heave]) expect(Math.abs(v)).toBeLessThan(1e-9);
      if (!up) expect(s.fly).toBe(0);
      expect(e.scale).toBeLessThan(1e-6);
      expect(e.y - A.gy).toBeGreaterThan(AIR.top - 1);
    });
  }
});

describe('the unicorn takes off and lands among the passers-by', () => {
  const lands: [string, Terrain, number][] = [['Flat', FLAT, 21], ['Rolling hills', makeTerrain('hills', 0), 22], ['Island', makeTerrain('island', 0), 31]];
  for (const [name, land, seed] of lands) {
    test(`${name}: hind hooves planted until lift-off, hooves on the ground after touching down, never under the ground, clear of the run`, async () => {
      const { LifeView } = await import('../src/life3d');
      const life = new LifeView();
      (life as unknown as { wander: Wander }).wander = new Wander(seed);
      life.ground = land;
      const run = new Run(DEMO_RUN, undefined, [], land);
      life.update('candy', run);
      const W = life.wander, keep = builtPoints(run), dt = 1 / 60;
      const kinds = (life as unknown as { kinds: { id: string; meshes: THREE.InstancedMesh[] }[] }).kinds;
      const uni = kinds.find(k => k.id === 'unicorn')!;
      const A = new THREE.Matrix4(), B = new THREE.Matrix4(), v = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), s0 = new THREE.Vector3();
      let ups = 0, downs = 0;
      const touched = new Set<Party>();
      const worst = { planted: 0, hoofUp: 0, under: 0, after: 0, afterUnder: 0, clear: Infinity, pos: 0, rot: 0, wingRot: 0 };
      const seen = new Set<Party>();
      let prev: Float32Array[] | null = null, prevKey = '';
      const hind: Map<Party, THREE.Vector3[]> = new Map();
      for (let f = 0; f < 900 * 60; f++) {
        life.tick(dt);
        // Which unicorn instance belongs to which party: figures are laid out party by party.
        let fig = 0;
        const key = W.parties.map(p => (p.active ? `${p.spec.id}${p.members}${p.age < dt * 1.5 ? 'new' : ''}` : '-')).join('|');
        const now = uni.meshes.map(m => Float32Array.from(m.instanceMatrix.array.subarray(0, m.count * 16)));
        for (const p of W.parties) {
          if (!p.active || p.spec.id !== 'unicorn') continue;
          const fl = (p.state === 'up' && p.airGo) || p.state === 'down';
          if (fl && !seen.has(p)) { seen.add(p); if (p.state === 'up') ups++; else downs++; }
          if (!fl) { seen.delete(p); fig += p.members; continue; }
          const ground = land.height.bind(land);
          // Hooves: the legs' soles (part 2, four copies).
          const hooves: THREE.Vector3[] = [];
          for (let k = 0; k < 4; k++) { uni.meshes[2].getMatrixAt(fig * 4 + k, A); hooves.push(v.set(0, -0.94, 0).applyMatrix4(A).clone()); }
          const lowest = Math.min(...hooves.map(h => h.y - ground(h.x, h.z)));
          worst.under = Math.min(worst.under, lowest);
          if (p.state === 'up' && p.airT < liftOff - 1e-6) {
            const was = hind.get(p);
            for (const k of [2, 3]) {
              worst.hoofUp = Math.max(worst.hoofUp, Math.abs(hooves[k].y - ground(hooves[k].x, hooves[k].z)));
              if (was) worst.planted = Math.max(worst.planted, hooves[k].distanceTo(was[k]));
            }
            hind.set(p, hooves);
          } else hind.delete(p);
          if (p.state === 'down' && p.landed && p.airT > p.air.at + AIR.settle) {
            touched.add(p);
            worst.after = Math.max(worst.after, lowest); worst.afterUnder = Math.min(worst.afterUnder, lowest);
          }
          // Clear of the run while off the ground.
          uni.meshes[0].getMatrixAt(fig, A); v.setFromMatrixPosition(A);
          if (v.y > ground(v.x, v.z) + 0.3) for (const k of keep) {
            const d = Math.hypot(v.x - k.x, v.z - k.z);
            if (v.y < k.y + k.r + 5) worst.clear = Math.min(worst.clear, d - k.r);
          }
          // Frame to frame, every part of this figure.
          if (prev && key === prevKey && !key.includes('new')) {
            uni.meshes.forEach((_m, pi) => {
              const n = [1, 1, 4, 2][pi];
              for (let k = 0; k < n; k++) {
                const i = fig * n + k;
                if (16 * i + 16 > prev![pi].length) continue;
                A.fromArray(prev![pi], 16 * i).decompose(p0, q0, s0); B.fromArray(now[pi], 16 * i).decompose(p1, q1, s0);
                const r = q0.angleTo(q1);
                worst.pos = Math.max(worst.pos, p0.distanceTo(p1));
                if (pi === 3) worst.wingRot = Math.max(worst.wingRot, r); else worst.rot = Math.max(worst.rot, r);
              }
            });
          }
          fig += p.members;
        }
        prev = now; prevKey = key;
      }
      const landed = touched.size, report = { ups, downs, landed, ...Object.fromEntries(Object.entries(worst).map(([k, x]) => [k, +x.toFixed(3)])) };
      if (process.env.MOTION_REPORT) console.log(name, JSON.stringify(report));
      expect(ups + downs, JSON.stringify(report)).toBeGreaterThanOrEqual(1);
      // (On Flat, at least one of each and a landing followed through to the walk.)
      if (land === FLAT) expect(Math.min(ups, downs, landed), JSON.stringify(report)).toBeGreaterThanOrEqual(1);
      expect(worst.planted, 'hind hooves move before lift-off').toBeLessThan(0.01);
      expect(worst.hoofUp, 'hind hooves off the ground before lift-off').toBeLessThan(0.03);
      expect(worst.under, 'a hoof under the ground').toBeGreaterThan(-0.06);
      if (landed) { expect(worst.after, 'no hoof on the ground after touch-down').toBeLessThan(0.06); expect(worst.afterUnder).toBeGreaterThan(-0.06); }
      expect(worst.clear, 'near the run in the air').toBeGreaterThan(3);
      // At most its top air speed (with the beat's heave) a frame; turns a few degrees, wings a little more.
      expect(worst.pos).toBeLessThan((AIR.cruise * 1.15) / 60 + 0.06);
      expect(worst.rot).toBeLessThan(0.25);
      expect(worst.wingRot).toBeLessThan(0.35);
    }, 120_000);
  }
});
