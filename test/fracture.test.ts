import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Trains } from '../src/core/machines';
import { bit, breakApart, comeApart, cut, leavesOf, solidsOf, spill, type Bit } from '../src/fracture3d';
import { makeTerrain } from '../src/core/terrain';
import { sunk, SINKHOLE } from '../src/core/world/sinkhole';
import { MOST_PARTS, Wreckage } from '../src/wreckage3d';

/** Pieces break into their own parts, which fall, lie on the ground, and go back on Rebuild (owner, 2026-12-25). Drawing only. */
const dice = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const area = (b: Bit) => {
  let sum = 0; const p = b.solid.pos, u = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < p.length; i += 9) sum += u.set(p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]).cross(v.set(p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2])).length() / 2;
  return sum;
};
const thing = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x3366cc })); m.position.set(3, 10, -2); return m; };
/** Every corner a number, every normal of length 1 and on the same side as its triangle's winding. */
const sound = (b: Bit) => {
  for (const s of [b.solid, b.clear]) {
    expect(s.pos.length).toBe(s.nor.length); expect(s.pos.length / 3).toBe(s.col.length / 4);
    expect([...s.pos, ...s.nor, ...s.col].every(Number.isFinite)).toBe(true);
    const a = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(); let wrong = 0;
    for (let i = 0; i < s.pos.length; i += 9) {
      a.set(s.pos[i + 3] - s.pos[i], s.pos[i + 4] - s.pos[i + 1], s.pos[i + 5] - s.pos[i + 2]); c.set(s.pos[i + 6] - s.pos[i], s.pos[i + 7] - s.pos[i + 1], s.pos[i + 8] - s.pos[i + 2]);
      n.set(s.nor[i] + s.nor[i + 3] + s.nor[i + 6], s.nor[i + 1] + s.nor[i + 4] + s.nor[i + 7], s.nor[i + 2] + s.nor[i + 5] + s.nor[i + 8]);
      if (a.cross(c).dot(n) < -1e-6) wrong++;
    }
    expect(wrong).toBe(0);
  }
};

describe('breaking a shape', () => {
  it('cuts a box into parts that together still cover all of it', () => {
    const m = thing(new THREE.BoxGeometry(3, 2, 1)), parts = breakApart(leavesOf(m), 5, dice());
    expect(parts.length).toBe(5);
    parts.forEach(sound);
    // The outside of the box (22), and more: the walls' thickness at the breaks.
    const all = parts.reduce((s, b) => s + area(b), 0);
    expect(all).toBeGreaterThan(21.9); expect(all).toBeLessThan(30);
    for (const b of parts) for (let i = 0; i < b.solid.pos.length; i += 3) {
      expect(Math.abs(b.solid.pos[i] - 3)).toBeLessThan(1.51); expect(Math.abs(b.solid.pos[i + 1] - 10)).toBeLessThan(1.01); expect(Math.abs(b.solid.pos[i + 2] + 2)).toBeLessThan(0.51);
    }
  });

  it('a picture stays on what it was on', () => {
    const m = thing(new THREE.PlaneGeometry(4, 4)); (m.material as THREE.MeshStandardMaterial).map = new THREE.Texture();
    const l = leavesOf(m)[0], parts = [bit(), bit()];
    cut(l, [new THREE.Vector3(2, 10, -2), new THREE.Vector3(4, 10, -2)], parts);
    for (const b of parts) { expect(b.meshes.length).toBe(1); expect(b.meshes[0].material).toBe(m.material); const uv = b.meshes[0].geometry.getAttribute('uv').array; expect(Math.min(...uv)).toBeGreaterThan(-1e-6); expect(Math.max(...uv)).toBeLessThan(1 + 1e-6); }
  });

  it('takes a merged shape apart into its solids, small ones staying on the nearest', () => {
    const a = new THREE.BoxGeometry(1, 1, 1), b = new THREE.SphereGeometry(0.5, 12, 8), c = new THREE.BoxGeometry(0.05, 0.05, 0.05);
    b.translate(3, 0, 0); c.translate(3.6, 0, 0);
    const g = new THREE.BufferGeometry(), pos: number[] = [], nor: number[] = [];
    for (const q of [a, b, c]) { const n = q.toNonIndexed(); pos.push(...n.getAttribute('position').array); nor.push(...n.getAttribute('normal').array); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const solids = solidsOf(leavesOf(thing(g))[0]);
    expect(solids.length).toBe(3);
    const out = comeApart(solids, 0.1, 9, dice(), () => 'metal');
    expect(out.length).toBe(2); expect(out.map(b2 => b2.solid.pos.length).reduce((s, n) => s + n)).toBe(pos.length);
    out.forEach(sound);
  });

  it('what lies loose inside spills out one by one', () => {
    const g = new THREE.SphereGeometry(0.3, 10, 8), l = leavesOf(thing(g))[0], into = [bit('soft'), bit('soft')];
    expect(spill(l, [{ at: new THREE.Vector3(3, 10, -2), r: 0.5 }, { at: new THREE.Vector3(9, 10, -2), r: 0.5 }], into)).toBe(null);
    expect(area(into[0])).toBeGreaterThan(1); expect(into[1].solid.pos.length).toBe(0);
  });
});

describe('wreckage', () => {
  let run: Run;
  beforeAll(async () => { await RAPIER.init(); run = new Run(['start', 'straight', 'finish'], 12); });

  it('falls, comes to rest on the ground, goes home on Rebuild, and leaves nothing behind', () => {
    const w = new Wreckage(), spare = w.group.children.length, rnd = dice(5);
    w.setGround(run.terrain); w.setTrack(run.swept, new Set([1]));
    const parts = breakApart(leavesOf(thing(new THREE.BoxGeometry(3, 2, 1))), 7, rnd).map(b => w.make(b)!);
    let hit = 0;
    w.together(parts, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0.5, 0, 0), 2.5, () => { hit++; });
    for (let t = 0; t < 14; t += 1 / 60) w.step(1 / 60);
    expect(hit).toBe(1); expect(w.moving).toBe(false);
    for (const p of parts) { const o = p.obj.position, g = run.terrain.height(o.x, o.z); expect(o.y).toBeGreaterThan(g - 0.3); expect(o.y).toBeLessThan(g + 2.5); }
    expect(Math.max(...parts.map(p => p.obj.position.distanceTo(p.home.p)))).toBeGreaterThan(5);
    w.gather(0); w.gather(0.5); w.gather(1);
    for (const p of parts) expect(p.obj.position.distanceTo(p.home.p)).toBeLessThan(1e-6);
    w.clear3d();
    expect(w.parts.length).toBe(0); expect(w.group.children.length).toBe(spare);
    expect(MOST_PARTS).toBeLessThan(400);
  });

  it('a heap of it settles on the ground, flat or fallen in, and does not sink through once it has lain a while', () => {
    const S = SINKHOLE, flat = makeTerrain('flat');
    for (const land of [flat, sunk(flat, flat, 30, 0, S.r, S.deep, S.wall)]) {
      const w = new Wreckage(), rnd = dice(3), box = thing(new THREE.BoxGeometry(3, 2, 1));
      w.setGround(land);
      for (let k = 0; k < 10; k++) {
        box.position.set(30 + (rnd() - 0.5) * 10, 8, (rnd() - 0.5) * 10); box.updateMatrixWorld(true);
        w.together(breakApart(leavesOf(box), 7, rnd).map(b => w.make(b)!), new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 2.5);
      }
      for (let t = 0; t < 16; t += 1 / 60) w.step(1 / 60);
      expect(w.moving).toBe(false);
      for (const p of w.parts) { const o = p.obj.position; expect(o.y).toBeGreaterThan(land.height(o.x, o.z) - 0.4); }
      w.clear3d();
    }
  });
});

describe('a train that runs off a broken line', () => {
  it('is smashed where it hits the ground, once, and is no longer in anyone\'s way', async () => {
    await RAPIER.init();
    const r = new Run(['start', 'station', 'rail', 'rail', 'rail-l', 'rail', 'station-end', 'straight', 'finish'], 16), sim = new Sim(RAPIER as never);
    sim.setTrack(r.swept, r.extras, r.finish, r.machines); sim.setTunnels(null);
    const tr = sim.machines.find(m => m instanceof Trains) as Trains, seen: number[] = [];
    sim.breakPieces([3]);
    for (let t = 0; t < tr.period * 1.2 + 4; t += STEP) {
      sim.step(); sim.events.length = 0;
      for (const h of tr.wreck.takeHits()) { seen.push(h.k); expect(h.at.y).toBeLessThan(sim.terrain.height(h.at.x, h.at.z) + 1.7); expect(Math.hypot(h.v.x, h.v.y, h.v.z)).toBeGreaterThan(3); }
    }
    expect(tr.wrecked).toBe(true);
    expect(new Set(seen).size).toBe(seen.length); expect(seen.length).toBe(2 * tr.count);
    expect(tr.wreck.smashed.size).toBe(seen.length);
    for (const k of seen) { const h = tr.homeOf(k); expect(h.y).toBeGreaterThan(8); }
  }, 60000);
});
