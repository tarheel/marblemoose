import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { Wander } from '../src/core/wander';
import { makeTerrain, FLAT, type Terrain } from '../src/core/terrain';
import { Run, DEMO_RUN } from '../src/core/run';
import type { SkinId } from '../src/core/scenery';

declare const process: { env: Record<string, string | undefined> };

/**
 * The passers-by move smoothly (src/core/wander.ts, src/life3d.ts): every drawn part of every figure, sampled at 60 a
 * second over minutes of walking, pausing, turning back, coming and going, never jumps from one frame to the next; and
 * walkers' planted feet do not skate. MOTION_REPORT=1 prints the largest jumps per species.
 */

/** Which part holds the feet (its pivot height is the leg's length: the sole is that far below the pivot). */
const FEET: Record<string, number> = { yeti: 2, gingerbread: 2, deer: 2, tortoise: 2, alien: 2, astronaut: 2, penguin: 2 };
/** Parts that flap or flick by the clock, fast by design (a butterfly's wings beat about 2.5 times a second). */
const FAST: Record<string, number[]> = { butterfly: [1], shark: [1] };

interface Worst { pos: number; rot: number; scale: number; slip: number[] }

async function film(skin: SkinId, land: Terrain, seed: number, secs: number) {
  const { LifeView, rigOf } = await import('../src/life3d');
  const life = new LifeView();
  (life as unknown as { wander: Wander }).wander = new Wander(seed);
  life.ground = land;
  life.update(skin, new Run(DEMO_RUN, undefined, [], land));
  const W = life.wander, dt = 1 / 60;
  const worst: Record<string, Worst> = {};
  let prev: { key: string; m: Float32Array[] } | null = null;
  const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), s0 = new THREE.Vector3(), s1 = new THREE.Vector3();
  const A = new THREE.Matrix4(), B = new THREE.Matrix4(), foot = new THREE.Vector3(), lastFoot = new Map<string, { k: number; at: THREE.Vector3 }>();
  const meshes = () => life.group.children as THREE.InstancedMesh[];
  for (let f = 0; f < secs * 60; f++) {
    life.tick(dt);
    // Instances are laid out party by party: compare frames only while the same parties are out.
    const key = W.parties.map(p => (p.active ? `${p.spec.id}${p.members}:${p.age < dt * 1.5 ? 'new' : ''}` : '-')).join('|');
    const m = meshes().map(x => Float32Array.from(x.instanceMatrix.array.subarray(0, x.count * 16)));
    if (prev && prev.key === key && !key.includes('new')) {
      // Which species each mesh draws, and which part.
      let mi = 0;
      for (const kind of (life as unknown as { kinds: { id: string; meshes: THREE.InstancedMesh[] }[] }).kinds) {
        const w = (worst[kind.id] ??= { pos: 0, rot: 0, scale: 0, slip: [] });
        kind.meshes.forEach((_mesh, pi) => {
          const a = prev!.m[mi + pi], b = m[mi + pi];
          if (a.length !== b.length || FAST[kind.id]?.includes(pi)) return;
          for (let i = 0; i < b.length / 16; i++) {
            A.fromArray(a, 16 * i).decompose(p0, q0, s0); B.fromArray(b, 16 * i).decompose(p1, q1, s1);
            w.pos = Math.max(w.pos, p0.distanceTo(p1));
            w.rot = Math.max(w.rot, q0.angleTo(q1));
            w.scale = Math.max(w.scale, Math.abs(s0.y - s1.y));
          }
        });
        mi += kind.meshes.length;
      }
      // Planted feet: the lowest sole of each walking figure, while it stays the lowest, moves no more than a little of the
      // figure's own way.
      for (const kind of (life as unknown as { kinds: { id: string; meshes: THREE.InstancedMesh[] }[] }).kinds) {
        const pi = FEET[kind.id];
        if (pi === undefined || !rigOf(kind.id)!.parts[pi]) continue;
        const rig = rigOf(kind.id)!, n = rig.parts[pi].n, mesh = kind.meshes[pi];
        let fig = 0;
        for (const p of W.parties) {
          if (!p.active || p.spec.id !== kind.id) continue;
          for (let mm = 0; mm < p.members; mm++, fig++) {
            let low = Infinity, at = new THREE.Vector3(), which = -1;
            for (let k = 0; k < n; k++) {
              mesh.getMatrixAt(fig * n + k, A);
              foot.set(0, -rig.parts[pi].at[k][1], 0).applyMatrix4(A);
              const h = foot.y;          // (against each other: the figure stands level, the ground may not be)
              if (h < low) { low = h; at = foot.clone(); which = k; }
            }
            // (Only while it is down: a hopper's feet are in the air most of the time.)
            if (at.y - land.height(at.x, at.z) > 0.04) which = -1;
            const id = `${W.parties.indexOf(p)}:${mm}`, last = lastFoot.get(id), was = last && last.k === which ? last.at : null;
            if (was && which >= 0 && p.state === 'walk' && p.size >= 1 && p.speed > p.spec.speed * 0.8 && !p.sliding) w(kind.id).slip.push(Math.hypot(at.x - was.x, at.z - was.z) / (p.speed * dt));
            lastFoot.set(id, { k: which, at });
          }
        }
      }
    } else lastFoot.clear();
    prev = { key, m };
  }
  return worst;
  function w(id: string) { return worst[id]; }
}

describe('passers-by move smoothly', () => {
  const lands: [SkinId, Terrain, number][] = [['meadow', makeTerrain('hills', 0), 3], ['desert', makeTerrain('canyon', 9), 4], ['snow', makeTerrain('mountain', 0), 5], ['moon', FLAT, 6], ['candy', makeTerrain('island', 0), 7]];
  for (const [skin, land, seed] of lands) {
    test(`${skin}: no part of any figure jumps between frames at 60 a second, and planted feet do not skate`, async () => {
      const worst = await film(skin, land, seed, 240);
      const rows: string[] = [], bad: string[] = [];
      for (const [id, w] of Object.entries(worst)) {
        const slip = w.slip.length ? w.slip.reduce((a, b) => a + b, 0) / w.slip.length : NaN;
        rows.push(`${skin} ${id}: move ${w.pos.toFixed(3)}, turn ${w.rot.toFixed(3)} rad, scale ${w.scale.toFixed(3)}, foot slip ${Number.isNaN(slip) ? '-' : (slip * 100).toFixed(0) + '%'} (${w.slip.length} frames)`);
        if (w.pos > 0.1) bad.push(`${id} moved ${w.pos.toFixed(2)} in one frame`);
        if (w.rot > 0.25) bad.push(`${id} turned ${w.rot.toFixed(2)} rad in one frame`);
        if (w.scale > 0.025) bad.push(`${id} grew ${w.scale.toFixed(3)} in one frame`);
        if (w.slip.length > 60 && slip > 0.25) bad.push(`${id}'s planted foot skates at ${(slip * 100).toFixed(0)}% of its speed`);
      }
      if (process.env.MOTION_REPORT) console.log(rows.join('\n'));
      expect(bad).toEqual([]);
    }, 60_000);
  }
});
