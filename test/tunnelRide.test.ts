// The ride views in tunnels, and the ground at a portal (docs/handoffs/TUNNELS.md): the eye stays inside the lining and
// moves smoothly through a real race, for plain track and for the lines; the ground, the cut face and the hill at a
// portal are one skin with no gap but the mouth.
import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Coaster, Gate, Trains } from '../src/core/machines';
import { WORLDS } from '../src/core/constants';
import { makeTerrain, type Terrain } from '../src/core/terrain';
import { tunnelsOf, BORE, BORES, type Tunnels } from '../src/core/tunnels';
import { tunnelEye, portalPatches, portalDims, mouthPoint } from '../src/tunnels3d';
import { RidePlace } from '../src/ridePlace';
import { rideEye, rideEyeBuf } from '../src/coasterRide';
import { along, trainAt, trainEye } from '../src/trainRide';
import { buildGround } from '../src/terrain3d';
import { SKINS } from '../src/core/scenery';
import { TEST_SCENES } from '../src/testScenes';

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
  test('level ground by a portal is not rock, and the hill over it is colored as the map has it', () => {
    const t = makeTerrain('summit', 3), run = new Run([...RAIL], 10, [], t), tn = tunnelsOf(run)!, land = tn.drawn(t), patch = portalPatches(tn, t, land), dug = t.grid!.h.map((h, k) => h - land.grid!.h[k]);
    const mesh = (ter: Terrain, skip: Uint8Array | null, d: Float32Array | null) => (buildGround(ter, new THREE.Texture(), SKINS[0].palette, new THREE.MeshBasicMaterial(), null, skip, d).children[0] as THREE.Mesh).geometry;
    const geo = patch.build(mesh(land, patch.skip, dug), new THREE.MeshBasicMaterial(), new THREE.Color(0x888888))!.geometry, own = mesh(t, null, null).getAttribute('splat');
    const P = geo.getAttribute('position'), N = geo.getAttribute('normal'), S = geo.getAttribute('splat'), g = t.grid!;
    let level = 0, rock = 0, hill = 0, off = 0;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), z = P.getZ(i), y = P.getY(i), D = tn.portals.map(p => { const dx = x - p.x, dz = z - p.z, o = portalDims(p); return { u: dx * p.dx + dz * p.dz, v: Math.abs(-dx * p.dz + dz * p.dx), o }; });
      if (!D.some(({ u, v, o }) => Math.min(u + o.back, o.ahead - u, o.across - v) > 3.1)) continue;      // blending into the grid's look by the edge
      if (t.height(x, z) - y > 1 && N.getY(i) > 0.995) { level++; if (S.getX(i) > 0.5) rock++; }
      const fi = (x - g.x0) / g.cell, fj = (z - g.z0) / g.cell;
      if (Math.abs(t.height(x, z) - y) < 0.01 && N.getY(i) > 0.1 && Number.isInteger(fi) && Number.isInteger(fj)) { hill++; if (Math.abs(S.getX(i) - own.getX(fj * g.n + fi)) > 0.02) off++; }
    }
    expect(level).toBeGreaterThan(50); expect(rock / level).toBeLessThan(0.02);
    expect(hill).toBeGreaterThan(10); expect(off).toBe(0);
  });
});

describe('the ground along a cutting', () => {
  const S = TEST_SCENES[3];
  const patchOf = (ids: readonly string[], start: number, map: string, seed: number) => {
    const t = makeTerrain(map, seed), run = new Run([...ids], start, [], t), tn = tunnelsOf(run)!, land = tn.drawn(t), patch = portalPatches(tn, t, land), dug = t.grid!.h.map((h, k) => h - land.grid!.h[k]);
    const ground = (buildGround(land, new THREE.Texture(), SKINS[0].palette, new THREE.MeshBasicMaterial(), null, patch.skip, dug).children[0] as THREE.Mesh).geometry;
    return { t, tn, land, skip: patch.skip, dug, geo: patch.build(ground, new THREE.MeshBasicMaterial(), new THREE.Color(0x888888))!.geometry };
  };
  test.each([['the Tunnels test scene', S.ids, 18, 'summit', 3], ['a coaster', COASTER, 14, 'canyon', 9]] as const)('%s: laid finer wherever it was dug, meeting the ground mesh at its height, with no gap where a portal\'s patch meets it', (_n, ids, start, map, seed) => {
    const { land, skip, dug, geo } = patchOf(ids, start, map, seed), g = land.grid!, n = g.n, P = geo.getAttribute('position'), I = geo.getIndex()!;
    const cell = (x: number, z: number) => skip[Math.floor((z - g.z0) / g.cell) * (n - 1) + Math.floor((x - g.x0) / g.cell)];
    let bare = 0;
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) if (dug[j * n + i] > 0.02) for (const c of [0, 1, n - 1, n]) if (!skip[(j - 1) * (n - 1) + i - 1 + c]) bare++;
    expect(bare).toBe(0);
    // Edges of one triangle only, on a grid line: the patch's own edge has the ground mesh on its other side, at the same height.
    const key = (i: number) => `${P.getX(i).toFixed(3)},${P.getY(i).toFixed(3)},${P.getZ(i).toFixed(3)}`, edges = new Map<string, number[]>();
    for (let i = 0; i < I.count; i += 3) for (let k = 0; k < 3; k++) { const a = I.getX(i + k), b = I.getX(i + (k + 1) % 3), q = [key(a), key(b)].sort(); if (q[0] !== q[1]) edges.set(q.join(' '), [...(edges.get(q.join(' ')) ?? []), a, b]); }
    let border = 0, gap = 0, off = 0;
    for (const e of edges.values()) {
      if (e.length !== 2) continue;
      const [a, b] = e, mx = (P.getX(a) + P.getX(b)) / 2, mz = (P.getZ(a) + P.getZ(b)) / 2;
      const onX = Math.abs((mx - g.x0) / g.cell - Math.round((mx - g.x0) / g.cell)) < 1e-4 && Math.abs(P.getX(a) - P.getX(b)) < 1e-4, onZ = Math.abs((mz - g.z0) / g.cell - Math.round((mz - g.z0) / g.cell)) < 1e-4 && Math.abs(P.getZ(a) - P.getZ(b)) < 1e-4;
      if (!onX && !onZ) continue;              // a mouth's or a cut face's (checked above)
      border++;
      if (onX ? cell(mx - 0.1, mz) && cell(mx + 0.1, mz) : cell(mx, mz - 0.1) && cell(mx, mz + 0.1)) gap++;
      else for (const i of [a, b]) if (Math.abs(P.getY(i) - land.height(P.getX(i), P.getZ(i))) > 0.02) off++;
    }
    expect(border).toBeGreaterThan(100); expect(gap).toBe(0); expect(off).toBe(0);
  });
  test('the hill\'s own snow runs down its sides to where a cut face runs out, with no rock in between; the face at the portal is rock', () => {
    const { tn, geo } = patchOf(S.ids, 18, 'summit', 3), P = geo.getAttribute('position'), W = geo.getAttribute('splat'), N = geo.getAttribute('normal'), p = tn.portals[1];
    let side = 0, rocky = 0, face = 0, bare = 0;
    for (let i = 0; i < P.count; i++) {
      const dx = P.getX(i) - p.x, dz = P.getZ(i) - p.z, u = dx * p.dx + dz * p.dz, v = -dx * p.dz + dz * p.dx;
      if (Math.abs(u) >= 0.001) continue;
      if (v < -4 && v > -5 && N.getY(i) > 0.3) { side++; if (W.getX(i) > 0.5) rocky++; }           // the ridge beside the trench, 1 in 1
      if (Math.abs(v) < 5 && Math.abs(N.getY(i)) < 0.01) { face++; if (W.getX(i) === 1) bare++; }
    }
    expect(side).toBeGreaterThan(5); expect(rocky).toBe(0); expect(face).toBeGreaterThan(20); expect(bare).toBe(face);
  });
  test('asking only the pieces of the route near a place gives the same ground as asking them all', () => {
    for (const [ids, start, map, seed] of [[S.ids, 18, 'summit', 3], [COASTER, 14, 'canyon', 9]] as const) {
      const t = makeTerrain(map, seed), tn = tunnelsOf(new Run([...ids], start, [], t))!, reach = tn.reach(t);
      let changed = 0;
      for (let k = 0; k < tn.total; k += 7) {
        if (!tn.kind[k]) continue;
        const cx = tn.P[3 * k] + 9 * Math.sin(k), cz = tn.P[3 * k + 2] + 9 * Math.cos(k), near = tn.near(cx, cz, 1.5, reach, reach + 3, Infinity);
        for (const [dx, dz] of [[0, 0], [1, 1], [-1, 0.5], [0.3, -1.4]]) {
          const whole = Math.min(t.height(cx + dx, cz + dz), tn.drawnAt(t, cx + dx, cz + dz, reach));
          expect(Math.min(t.height(cx + dx, cz + dz), tn.drawnAt(t, cx + dx, cz + dz, reach, near))).toBe(whole);
          expect(tn.raiseAt(cx + dx, cz + dz, reach, near.lines)).toBe(tn.raiseAt(cx + dx, cz + dz, reach));
          if (whole < t.height(cx + dx, cz + dz)) changed++;
        }
      }
      expect(changed).toBeGreaterThan(20);
    }
  });
});

describe('the ride view on a train', () => {
  test('through both stations, hills and a tunnel the eye stays in the lining, over the wagon, and glides; it ends when the line is broken', async () => {
    const { run, sim, tn } = await lay(RAIL, 10, makeTerrain('summit', 3), 6);
    const tr = sim.machines.find((m): m is Trains => m instanceof Trains)!, o = rideEyeBuf(), a = { x: 0, y: 0, z: 0 };
    // The same places as the loop's own.
    for (let s = -3; s < tr.loop.length + 3; s += 0.37) { const p = tr.loop.at(s); along(tr.loop, s, a); expect(Math.hypot(a.x - p.x, a.y - p.y, a.z - p.z)).toBeLessThan(1e-9); }
    // Once round, on each train: the timetable alone moves it.
    let inBore = 0, worst = 0, jerk = 0, turn = 0, clear = Infinity;
    const prev = new THREE.Vector3(), step = new THREE.Vector3(), was = new THREE.Vector3(), dir = new THREE.Vector3(), old = new THREE.Vector3(), eye = new THREE.Vector3();
    let on = 0;
    for (tr.tau = 0; tr.tau < tr.period; tr.tau += 1 / 60) {
      const c = tr.carAt(0), ok = trainEye(tr, 0, o);
      if (c.station === 0) expect(ok).toBe(false);            // watched from outside while it is loaded under the chute
      if (!ok) { on = 0; continue; }
      eye.fromArray(o.eye);
      const n = axis(tn, tn.n, tn.total, eye.x, eye.y, eye.z);
      if (n.d < BORES.rail.ring + 2 && tn.kind[n.at - 1] === BORE && tn.kind[n.at + 1] === BORE && tn.same(n.at, n.at + 1) && tn.same(n.at, n.at - 1)) { inBore++; worst = Math.max(worst, n.d); }   // between the portals
      step.subVectors(eye, prev); dir.fromArray(o.look).sub(eye).normalize();
      if (on > 0) turn = Math.max(turn, dir.angleTo(old) * 60);
      if (on > 1) jerk = Math.max(jerk, step.distanceTo(was));
      old.copy(dir); was.copy(step); prev.copy(eye); on++;
      // The wagon's corners, tipping or not, stay clear of the eye.
      const car = tr.poses()[0].car, q = new THREE.Quaternion(car.q.x, car.q.y, car.q.z, car.q.w);
      for (const x of [-1, -0.5, 0, 0.5, 1]) for (const z of [-0.5, 0, 0.5]) for (const y of [0.3, 1.02]) clear = Math.min(clear, new THREE.Vector3(x, y, z).applyQuaternion(q).add(new THREE.Vector3(car.x, car.y, car.z)).distanceTo(eye));
    }
    expect(inBore).toBeGreaterThan(200);
    expect(worst).toBeLessThan(BORES.rail.ring - 0.3);
    expect(jerk).toBeLessThan(0.02);
    expect(turn).toBeLessThan(100 * Math.PI / 180);
    expect(clear).toBeGreaterThan(0.4);
    // A real race: a riding marble is found in its own train; a broken line has no train to ride.
    tr.tau = 0;
    let rode = 0;
    for (let t = 0; t < 60 && rode < 300; t += STEP) {
      sim.step(); sim.events.length = 0;
      for (const m of sim.marbles) if (m.riding) {
        const p = m.body.translation(), k = trainAt(tr, p);
        if (k < 0) continue;
        const c = tr.poses()[k].car; rode++;
        expect(Math.hypot(c.x - p.x, c.z - p.z)).toBeLessThan(1.2);
      }
    }
    expect(rode).toBeGreaterThan(100);
    // A disaster breaks part of the line: the trains run off at the gap, and nobody rides after that.
    sim.breakPieces([run.ids.indexOf('rail-long')]);
    for (let t = 0; t < tr.period * 1.2; t += STEP) { sim.step(); sim.events.length = 0; }
    expect(tr.wrecked).toBe(true);
    for (const m of sim.marbles) { expect(m.riding).toBe(false); expect(trainAt(tr, m.body.translation())).toBe(-1); }
  }, 60_000);
});
