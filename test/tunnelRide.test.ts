// The ride views in tunnels, and the ground at a portal (docs/handoffs/TUNNELS.md): the eye stays inside the lining and
// moves smoothly through a real race, for plain track and for the lines; the ground, the cut face and the hill at a
// portal are one skin with no gap but the mouth.
import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Coaster, Gate } from '../src/core/machines';
import { WORLDS } from '../src/core/constants';
import { makeTerrain, type Terrain } from '../src/core/terrain';
import { tunnelsOf, BORE, BORES, type Tunnels } from '../src/core/tunnels';
import { tunnelEye, portalPatches, mouthPoint } from '../src/tunnels3d';
import { RidePlace } from '../src/ridePlace';
import { rideEye, rideEyeBuf } from '../src/coasterRide';
import { buildGround } from '../src/terrain3d';
import { SKINS } from '../src/core/scenery';

const RUN7 = 'start chute s-r s-l drop plinko camelback chute uturn-l chute chute straight curve-r s-r curve-r s-l s-l lift finish'.split(' ');
const RAIL = 'start long chute curve-r s-r long straight s-r curve-l station rail-l rail-long rail-l rail-down rail-long rail rail-l rail-up rail-up station-end finish'.split(' ');
const COASTER = 'start straight chute s-l long coaster cst-l cst-l cst-drop cst-r cst-drop cst-l cst-r cst-hill cst-l cst-hill cst-track cst-l cst-track cst-lift cst-lift cst-end finish'.split(' ');

async function lay(ids: string[], start: number, t: Terrain, n: number) {
  const run = new Run(ids, start, [], t), sim = new Sim(await rapier(), t);
  expect(run.ids.length).toBe(ids.length);
  sim.setGravity(WORLDS.earth.g); sim.setTrack(run.swept, run.extras, run.finish, run.machines); sim.setTunnels(tunnelsOf(run));
  sim.machines.find((m): m is Gate => m instanceof Gate)!.race(sim, n);
  return { run, sim, tn: tunnelsOf(run)! };
}
/** How far a point is from the nearest tunnel axis (its lining's middle), and that sample. */
function axis(tn: Tunnels, from: number, to: number, x: number, y: number, z: number) {
  let d = Infinity, at = -1;
  for (let i = from; i < to; i++) {
    if (tn.kind[i] !== BORE) continue;
    const e = Math.hypot(x - tn.P[3 * i], y - tn.P[3 * i + 1] - tn.sizeAt(i).lift, z - tn.P[3 * i + 2]);
    if (e < d) { d = e; at = i; }
  }
  return { d, at };
}

describe('ride views in tunnels', () => {
  test('behind a marble through a tunnel with turns, the eye stays in the bore and glides', async () => {
    const { run, sim, tn } = await lay(RUN7, 20, makeTerrain('summit', 3), 1), place = new RidePlace();
    const out = { eye: new THREE.Vector3(), look: new THREE.Vector3(), up: new THREE.Vector3(), deep: 0 };
    const first = tn.portals[0].at, last = tn.portals[1].at, prev = new THREE.Vector3(), step = new THREE.Vector3(), was = new THREE.Vector3();
    let inBore = 0, worst = 0, jerk = 0, on = 0;
    for (let t = 0; t < 120 && sim.home < 1; t += STEP) {
      sim.step(); sim.events.length = 0;
      const m = sim.marbles[0], s = place.update(run.swept, m.at, m.body.translation(), m.body.linvel(), STEP);
      if (!tunnelEye(tn, run.swept, s, place.v, out)) { on = 0; continue; }
      const e = s - 8;
      if (e > first && e < last) { inBore++; worst = Math.max(worst, axis(tn, 0, tn.n, out.eye.x, out.eye.y, out.eye.z).d); }
      step.subVectors(out.eye, prev);
      if (on > 1) jerk = Math.max(jerk, step.distanceTo(was));
      was.copy(step); prev.copy(out.eye); on++;
    }
    expect(inBore).toBeGreaterThan(200);
    expect(worst).toBeLessThan(BORES.track.ring - 0.3);          // well clear of the lining, the nearest thing drawn 0.1 from the eye
    expect(jerk).toBeLessThan(0.06);                             // whole samples stepped 0.2 at a time
  });

  test('it begins early enough to be down on the track before the hill, and holds through a hop', () => {
    const run = new Run(RUN7, 20, [], makeTerrain('summit', 3)), tn = tunnelsOf(run)!, sw = run.swept, place = new RidePlace();
    const out = { eye: new THREE.Vector3(), look: new THREE.Vector3(), up: new THREE.Vector3(), deep: 0 }, first = tn.portals[0].at;
    expect(tunnelEye(tn, sw, first - 38, 40, out)).toBe(true);      // 8 units a second: a second ahead
    expect(tunnelEye(tn, sw, first - 38, 5, out)).toBe(false);
    const at = first + 30, p = { x: sw.P[3 * at], y: sw.P[3 * at + 1], z: sw.P[3 * at + 2] }, v = { x: 3 * sw.T[3 * at], y: 3 * sw.T[3 * at + 1], z: 3 * sw.T[3 * at + 2] };
    expect(place.update(sw, at, p, v, 1 / 60)).toBeCloseTo(at, 1);
    let s = at;
    for (let t = 0; t < 0.5; t += 1 / 60) { const n = place.update(sw, -1, p, v, 1 / 60); expect(n).toBeGreaterThanOrEqual(s - 0.01); s = n; }
    for (let t = 0; t < 0.3; t += 1 / 60) s = place.update(sw, -1, p, v, 1 / 60);
    expect(s).toBe(-1);
  });

  test('from the coaster\'s front seat, the eye stays inside the lining', async () => {
    const { sim, tn } = await lay(COASTER, 14, makeTerrain('canyon', 9), 4), eye = rideEyeBuf(), c = sim.machines.find((m): m is Coaster => m instanceof Coaster)!;
    let inside = 0, worst = 0;
    for (let t = 0; t < 200 && inside < 400; t += STEP) {
      sim.step(); sim.events.length = 0;
      if (c.phase !== 'out' || !rideEye(c, eye)) continue;
      const a = axis(tn, tn.n, tn.total, eye.eye[0], eye.eye[1], eye.eye[2]);
      // (Between two tunnel samples, not off an end.)
      if (a.at < 0 || a.d > 3 || tn.kind[a.at - 1] !== BORE || tn.kind[a.at + 1] !== BORE) continue;
      inside++; worst = Math.max(worst, a.d);
    }
    expect(inside).toBeGreaterThan(50);
    expect(worst).toBeLessThan(BORES.coaster.ring - 0.3);
  });
});

describe('the ground at a portal', () => {
  test.each([['plain track', RUN7, 20, 'summit', 3], ['a railway', RAIL, 10, 'summit', 3], ['a coaster', COASTER, 14, 'canyon', 9]] as const)('%s: hill, cut face and apron are one skin, open only at the mouth', (_n, ids, start, map, seed) => {
    const t = makeTerrain(map, seed), run = new Run([...ids], start, [], t), tn = tunnelsOf(run)!, land = tn.drawn(t), patch = portalPatches(tn, t, land);
    expect(run.ids.length).toBe(ids.length);
    const ground = (buildGround(land, new THREE.Texture(), SKINS[0].palette, null, null, patch.skip).children[0] as THREE.Mesh).geometry;
    const geo = patch.build(ground, new THREE.MeshBasicMaterial(), new THREE.Color(0x888888))!.geometry, P = geo.getAttribute('position'), idx = geo.getIndex()!, g = land.grid!;
    // Weld points by place; an edge used by one triangle only is a border: of the patch (on the grid's own lines), of a
    // mouth, or on a cut face between points of the hill's edge (a longer side of a face triangle, in the plane).
    const id = new Map<string, number>(), ids2: number[] = [], at: THREE.Vector3[] = [];
    for (let i = 0; i < P.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(P, i), key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
      if (!id.has(key)) { id.set(key, at.length); at.push(v); }
      ids2.push(id.get(key)!);
    }
    const edges = new Map<string, number>();
    for (let i = 0; i < idx.count; i += 3) for (let k = 0; k < 3; k++) {
      const a = ids2[idx.getX(i + k)], b = ids2[idx.getX(i + (k + 1) % 3)];
      if (a !== b) { const key = a < b ? `${a}:${b}` : `${b}:${a}`; edges.set(key, (edges.get(key) ?? 0) + 1); }
    }
    const onGrid = (v: THREE.Vector3) => [(v.x - g.x0) / g.cell, (v.z - g.z0) / g.cell].some(q => Math.abs(q - Math.round(q)) < 1e-3);
    const mouth = (v: THREE.Vector3) => tn.portals.some(p => {
      const u = (v.x - p.x) * p.dx + (v.z - p.z) * p.dz, w = -(v.x - p.x) * p.dz + (v.z - p.z) * p.dx, y = v.y - p.y - p.size.lift;
      if (Math.abs(u) > 0.01) return false;
      for (let k = 0; k < 40; k++) { const a = (k / 40) * Math.PI * 2, [x, h] = p.size.kind === 'track' ? [Math.cos(a) * p.size.ring, Math.sin(a) * p.size.ring] : mouthPoint(p.size, a); if (Math.abs(x - w) < 0.01 && (Math.abs(h - y) < 0.01 || y > h)) return true; }
      return false;
    });
    let border = 0; const bad: string[] = [];
    for (const [key, n] of edges) {
      if (n !== 1) continue;
      border++;
      const [a, b] = key.split(':').map(k => at[+k]);
      if ((onGrid(a) && onGrid(b)) || (mouth(a) && mouth(b))) continue;
      bad.push([a, b].map(v => v.toArray().map(x => x.toFixed(2)).join(',')).join(' - '));
    }
    expect(border).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });
});
