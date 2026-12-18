import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { Wander } from '../src/core/wander';
import { makeTerrain, FLAT, type Terrain } from '../src/core/terrain';
import { Run, DEMO_RUN } from '../src/core/run';
import type { SkinId } from '../src/core/scenery';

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
      for (const kind of kinds()) {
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
