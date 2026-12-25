import * as THREE from 'three';
import type { VehicleGhost } from './tunnels3d';
import type { Crash } from './machines3d';
import type { LinePart } from './rails3d';
import type { Run } from './core/run';
import { COASTER, CHUTE, PLATFORM, FLAG_CHAIN, coasterTrack, CoasterTrack } from './core/coaster';
import { Coaster } from './core/machines';
import { carBody, carScreen, chassis, bogie, link, riders, flap, shade, vertexMat, SEAT, ARMS, HAIR } from './coasterCar';
import { railFrame, frame, RideNotes, carS, type Frame } from './coasterRide';

/*
 * The ridden coaster (docs/COASTER.md): two round rails and a spine under them in the piece's paint (a strong red
 * unless painted), cross ties, white lattice supports down to the ground, a catwalk with a handrail up each lift
 * hill, and a platform with a roof at each station. The rails lean with the car, so turns show their banking and
 * the loop its twist. The train (coasterView) is two dressed cars with riders, on wheel sets that follow the rails.
 *
 * Everything fixed is merged into a few meshes (a long line is still a handful of draw calls on an iPad).
 */

/** Colors used when the player has not painted: rails, and the cars. */
export const COASTER_PAINT = { rails: 0xe8343a, cars: 0x2b6fff };

const mat = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, ...extra });
const RAIL_R = 0.055, SPINE_R = 0.09, SPINE_DOWN = 0.2;

/** A tube along a path of points, each with its own color; its rings lie across the path's tangent, turned with the given up. */
function tube(pts: THREE.Vector3[], ups: THREE.Vector3[], tangents: THREE.Vector3[], radius: number, colors: THREE.Color[], has: (i: number) => boolean, sides = 8): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], right = new THREE.Vector3(), v = new THREE.Vector3();
  pts.forEach((p, i) => {
    right.crossVectors(tangents[i], ups[i]).normalize();
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      v.copy(ups[i]).multiplyScalar(Math.cos(a) * radius).addScaledVector(right, Math.sin(a) * radius).add(p);
      pos.push(v.x, v.y, v.z); col.push(colors[i].r, colors[i].g, colors[i].b);
    }
  });
  for (let i = 0; i + 1 < pts.length; i++) if (has(i)) for (let k = 0; k < sides; k++) {
    const a = i * sides + k, b = i * sides + ((k + 1) % sides), c = a + sides, d = b + sides;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Everything drawn for the coaster lines in a run: rails, spine, ties and posts. With `only`, just those pieces' stretches of it. */
export function buildCoaster(run: Run, postBlocked: (x: number, z: number, below: number) => boolean, ground: (x: number, z: number) => number = () => 0, only: LinePart = { has: () => true }): THREE.Group {
  const group = new THREE.Group();
  for (const line of run.lines) {
    if (line.kind !== 'coaster') continue;
    const tr = coasterTrack(line.center, line.flags, line.to >= 0);
    drawTrack(group, tr, i => run.colors[line.piece[tr.src[i]]] ?? COASTER_PAINT.rails, postBlocked, ground, line, only);
  }
  return group;
}

function drawTrack(group: THREE.Group, tr: CoasterTrack, paint: (i: number) => number, postBlocked: (x: number, z: number, below: number) => boolean, ground: (x: number, z: number) => number, line: { from: number; to: number; piece: number[] }, only: LinePart) {
  const has = (i: number) => only.has(line.piece[tr.src[i]]);
  // The track's points are its heartline (where the marbles ride); the rails run `heart` below it along the car's up.
  const n = tr.n, H = tr.T, U = tr.U, half = COASTER.gauge / 2, P = new Float64Array(3 * n), T = H;
  for (let i = 0; i < n; i++) { const r = tr.railAt(i * tr.ds); P[3 * i] = r.x; P[3 * i + 1] = r.y; P[3 * i + 2] = r.z; }
  // Where each piece's rails and stations are, for the chosen piece's outline (View.outline).
  (group.userData.tracks ??= []).push({ pts: P, piece: Array.from({ length: n }, (_, i) => line.piece[tr.src[i]]) });
  const left: THREE.Vector3[] = [], right: THREE.Vector3[] = [], spine: THREE.Vector3[] = [], ups: THREE.Vector3[] = [], tans: THREE.Vector3[] = [], colors: THREE.Color[] = [];
  const r = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const p = new THREE.Vector3(P[3 * i], P[3 * i + 1], P[3 * i + 2]), u = new THREE.Vector3(U[3 * i], U[3 * i + 1], U[3 * i + 2]), t = new THREE.Vector3(T[3 * i], T[3 * i + 1], T[3 * i + 2]);
    r.crossVectors(t, u).normalize();
    left.push(p.clone().addScaledVector(r, -half)); right.push(p.clone().addScaledVector(r, half)); spine.push(p.clone().addScaledVector(u, -SPINE_DOWN));
    ups.push(u); tans.push(t); colors.push(new THREE.Color(paint(i)));
  }
  const material = mat(0xffffff, { vertexColors: true, metalness: 0.25 });
  for (const [path, radius] of [[left, RAIL_R], [right, RAIL_R], [spine, SPINE_R]] as const) {
    const m = new THREE.Mesh(tube(path, ups, tans, radius, colors, has), material); m.castShadow = true; m.receiveShadow = true; group.add(m);
  }
  // Ties: a bar from rail to rail and a post down to the spine, every so often.
  const dummy = new THREE.Object3D(), ties: THREE.Matrix4[] = [], tieColor: number[] = [];
  const basis = new THREE.Matrix4(), every = Math.max(1, Math.round(0.45 / tr.ds));
  for (let i = 0; i < n; i += every) {
    if (!has(i)) continue;
    r.crossVectors(tans[i], ups[i]).normalize();
    basis.makeBasis(tans[i], ups[i], r);
    dummy.position.set(P[3 * i], P[3 * i + 1], P[3 * i + 2]).addScaledVector(ups[i], -SPINE_DOWN / 2);
    dummy.quaternion.setFromRotationMatrix(basis); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    ties.push(dummy.matrix.clone()); tieColor.push(paint(i));
  }
  const tieMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, SPINE_DOWN + 0.04, COASTER.gauge), mat(0xffffff, { metalness: 0.25 }), ties.length);
  const col = new THREE.Color();
  ties.forEach((m, k) => { tieMesh.setMatrixAt(k, m); tieMesh.setColorAt(k, col.setHex(tieColor[k])); });
  tieMesh.castShadow = true; group.add(tieMesh);
  // Supports, the catwalks and the stations: one merged mesh, colored per vertex, glossy like the looks kit's plastic.
  const b = new Beams();
  supports(b, tr, P, U, T, postBlocked, ground, has, only.piers);
  catwalks(b, tr, P, U, T, ground, has);
  const parts = stations(b, group, tr, postBlocked, ground, first => only.has(first ? line.from : line.to)).map(s => ({ piece: s.first ? line.from : line.to, from: s.from, to: s.to }));
  if (b.count) { const m = new THREE.Mesh(b.geometry(), vertexMat({ roughness: 0.32, metalness: 0.05 })); m.castShadow = true; m.receiveShadow = true; m.userData.parts = parts; group.add(m); }
}

/** Square beams between points, and flat panels, all in one geometry with a color per vertex. Four sides per beam, no ends. */
class Beams {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = [];
  private c = new THREE.Color();
  count = 0;
  /** Corners so far. */
  get corners() { return this.pos.length / 3; }
  /** A beam `size` across from a to b; `side` (any direction across it) turns its faces. */
  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, size: number, color: number, sx = 0, sy = 1, sz = 0) {
    let dx = bx - ax, dy = by - ay, dz = bz - az;
    const l = Math.hypot(dx, dy, dz); if (l < 1e-6) return;
    dx /= l; dy /= l; dz /= l;
    // e1: `side` with the part along the beam taken out; if that is nothing, any direction across.
    let d = sx * dx + sy * dy + sz * dz, e1x = sx - d * dx, e1y = sy - d * dy, e1z = sz - d * dz, el = Math.hypot(e1x, e1y, e1z);
    if (el < 1e-3) { d = dy; e1x = -d * dx; e1y = 1 - d * dy; e1z = -d * dz; el = Math.hypot(e1x, e1y, e1z); if (el < 1e-3) { e1x = 1; e1y = 0; e1z = 0; el = 1; } }
    e1x /= el; e1y /= el; e1z /= el;
    const e2x = dy * e1z - dz * e1y, e2y = dz * e1x - dx * e1z, e2z = dx * e1y - dy * e1x, h = size / 2;
    this.c.setHex(color);
    const corner = (k: number) => [[1, 1], [-1, 1], [-1, -1], [1, -1]][k & 3];
    for (let k = 0; k < 4; k++) {
      const [a1, a2] = corner(k), [b1, b2] = corner(k + 1);
      const nx = (a1 + b1) * e1x + (a2 + b2) * e2x, ny = (a1 + b1) * e1y + (a2 + b2) * e2y, nz = (a1 + b1) * e1z + (a2 + b2) * e2z, nl = Math.hypot(nx, ny, nz);
      const q = [[ax, ay, az, a1, a2], [ax, ay, az, b1, b2], [bx, by, bz, b1, b2], [bx, by, bz, a1, a2]].map(([x, y, z, u, v]) => [x + h * (u * e1x + v * e2x), y + h * (u * e1y + v * e2y), z + h * (u * e1z + v * e2z)]);
      this.quad(q[0], q[1], q[2], q[3], nx / nl, ny / nl, nz / nl);
    }
    this.count++;
  }
  /** A flat four-sided panel, both faces, in one color. */
  panel(a: number[], b: number[], c: number[], d: number[], color: number) {
    this.c.setHex(color);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    this.quad(a, b, c, d, nx, ny, nz); this.quad(d, c, b, a, -nx, -ny, -nz);
    this.count++;
  }
  /** A box given by a middle, its half sizes along the track's forward (f), across it (r) and up, the track lying level. */
  slab(x: number, y: number, z: number, fx: number, fz: number, hf: number, hr: number, hy: number, color: number) {
    const rx = -fz, rz = fx, pt = (a: number, b: number, c: number) => [x + a * hf * fx + b * hr * rx, y + c * hy, z + a * hf * fz + b * hr * rz];
    // Six faces, each a panel's front side only.
    this.c.setHex(color);
    const face = (p: number[][], n: number[]) => this.quad(p[0], p[1], p[2], p[3], n[0], n[1], n[2]);
    face([pt(-1, -1, 1), pt(-1, 1, 1), pt(1, 1, 1), pt(1, -1, 1)], [0, 1, 0]);
    face([pt(-1, -1, -1), pt(1, -1, -1), pt(1, 1, -1), pt(-1, 1, -1)], [0, -1, 0]);
    face([pt(1, -1, -1), pt(1, -1, 1), pt(1, 1, 1), pt(1, 1, -1)], [fx, 0, fz]);
    face([pt(-1, -1, -1), pt(-1, 1, -1), pt(-1, 1, 1), pt(-1, -1, 1)], [-fx, 0, -fz]);
    face([pt(-1, 1, -1), pt(1, 1, -1), pt(1, 1, 1), pt(-1, 1, 1)], [rx, 0, rz]);
    face([pt(-1, -1, -1), pt(-1, -1, 1), pt(1, -1, 1), pt(1, -1, -1)], [-rx, 0, -rz]);
    this.count++;
  }
  private quad(a: number[], b: number[], c: number[], d: number[], nx: number, ny: number, nz: number) {
    // Wound so that the face looks along n.
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const flip = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz < 0;
    for (const p of flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d]) { this.pos.push(p[0], p[1], p[2]); this.nor.push(nx, ny, nz); this.col.push(this.c.r, this.c.g, this.c.b); }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

const LATTICE = 0xf4f2ec, GRATE = 0x6d7380, RAIL_GRAY = 0xd8dbe0, FOOTING = 0xd9d3c6;

/**
 * White lattice supports: every 2 or so along the track, wherever it is the right way up and nothing built lower down
 * (other coaster track included) is in the way, a pair of legs across the track from the ground to a cap beam under the
 * spine, with rungs and crossed braces between them. Where one leg would be in the way, a single leg.
 */
function supports(all: Beams, tr: CoasterTrack, P: Float64Array, U: Float64Array, T: Float64Array, postBlocked: (x: number, z: number, below: number) => boolean, ground: (x: number, z: number) => number, has: (i: number) => boolean, apart?: THREE.Object3D[]) {
  const n = tr.n, spread = 0.36, W = 0.075, rung = 0.9;
  const clearOf = (x: number, z: number, top: number, i: number, r: number) => {
    if (postBlocked(x, z, top)) return false;
    for (let j = 0; j < n; j += 2) {
      if (Math.abs(j - i) * tr.ds < 1.5) continue;
      const dx = P[3 * j] - x, dz = P[3 * j + 2] - z;
      if (P[3 * j + 1] < top - 0.2 && dx * dx + dz * dz < r * r) return false;
    }
    return true;
  };
  let since = 1.2;
  for (let i = 0; i < n; i++) {
    since += tr.ds;
    if (since < 2.0 || U[3 * i + 1] < 0.6) continue;
    const down = SPINE_DOWN + SPINE_R, x = P[3 * i] - U[3 * i] * down, z = P[3 * i + 2] - U[3 * i + 2] * down, top = P[3 * i + 1] - U[3 * i + 1] * down;
    if (top - ground(x, z) < 0.3) continue;
    // Across the track, level.
    let rx = -T[3 * i + 2], rz = T[3 * i]; const rl = Math.hypot(rx, rz);
    if (rl < 0.3) continue;
    rx /= rl; rz /= rl;
    if (!has(i)) { since = 0; continue; }
    const b = apart ? new Beams() : all;                 // each support as its own shape, to topple by itself
    const lx = x - rx * spread, lz = z - rz * spread, qx = x + rx * spread, qz = z + rz * spread, legTop = top - 0.12;
    // Each leg stands on the ground under it; the rungs and braces start where the higher of the two stands.
    const gl = ground(lx, lz), gq = ground(qx, qz), base = Math.max(gl, gq);
    if (legTop - base > 0.5 && clearOf(lx, lz, top, i, 0.75) && clearOf(qx, qz, top, i, 0.75)) {
      since = 0;
      b.beam(lx, gl, lz, lx, legTop, lz, W, LATTICE, rx, 0, rz); b.beam(qx, gq, qz, qx, legTop, qz, W, LATTICE, rx, 0, rz);
      b.slab(lx, gl + 0.03, lz, rz, -rx, 0.1, 0.1, 0.04, FOOTING); b.slab(qx, gq + 0.03, qz, rz, -rx, 0.1, 0.1, 0.04, FOOTING);   // a footing under each leg
      b.beam(lx - rx * 0.05, legTop, lz - rz * 0.05, qx + rx * 0.05, legTop, qz + rz * 0.05, W * 1.2, LATTICE);    // the cap beam
      b.beam(x, legTop, z, x, top + 0.05, z, W, LATTICE, rx, 0, rz);                                                   // up to the spine
      const steps = Math.max(1, Math.round((legTop - base) / rung)), hgt = (legTop - base) / steps;
      for (let k = 0; k < steps; k++) {
        const y0 = base + k * hgt, y1 = base + (k + 1) * hgt;
        if (k > 0) b.beam(lx, y0, lz, qx, y0, qz, W * 0.6, LATTICE);
        if (k % 2) b.beam(lx, y0, lz, qx, y1, qz, W * 0.5, LATTICE); else b.beam(qx, y0, qz, lx, y1, lz, W * 0.5, LATTICE);
      }
    } else if (clearOf(x, z, top, i, 0.7)) {
      since = 0;
      b.beam(x, ground(x, z), z, x, top + 0.05, z, W * 1.4, LATTICE, rx, 0, rz);
      b.slab(x, ground(x, z) + 0.03, z, rz, -rx, 0.12, 0.12, 0.04, FOOTING);
    }
    if (apart && b.count) { const m = new THREE.Mesh(b.geometry(), vertexMat({ roughness: 0.32, metalness: 0.05 })); m.castShadow = true; apart.push(m); }
  }
}

/** Up every lift hill: a grated catwalk beside the track on its left, with a handrail, and the chain between the rails. */
function catwalks(b: Beams, tr: CoasterTrack, P: Float64Array, U: Float64Array, T: Float64Array, ground: (x: number, z: number) => number, has: (i: number) => boolean) {
  const n = tr.n, half = COASTER.gauge / 2, out = half + 0.42, wide = 0.17, rail = 0.62;
  let lastPost = -Infinity;
  for (let i = 0; i + 1 < n; i++) {
    if (!has(i) || !(tr.flags[i] & FLAG_CHAIN) || !(tr.flags[i + 1] & FLAG_CHAIN)) continue;
    if (ground(P[3 * i], P[3 * i + 2]) > P[3 * i + 1] + 0.3) continue;      // in a tunnel (the drawn hill over it): no catwalk there
    const at = (j: number, side: number, lift: number) => {
      const tx = T[3 * j], ty = T[3 * j + 1], tz = T[3 * j + 2], ux = U[3 * j], uy = U[3 * j + 1], uz = U[3 * j + 2];
      const rx = ty * uz - tz * uy, ry = tz * ux - tx * uz, rz = tx * uy - ty * ux;
      return [P[3 * j] - rx * side + ux * lift, P[3 * j + 1] - ry * side + uy * lift, P[3 * j + 2] - rz * side + uz * lift];
    };
    // The walkway: a grated plank, and the edge of it.
    b.panel(at(i, out - wide, -0.1), at(i, out + wide, -0.1), at(i + 1, out + wide, -0.1), at(i + 1, out - wide, -0.1), GRATE);
    // The chain: a dark band between the rails.
    b.panel(at(i, -0.05, -0.04), at(i, 0.05, -0.04), at(i + 1, 0.05, -0.04), at(i + 1, -0.05, -0.04), 0x2a2d33);
    // Brackets out to the walkway, and the handrail on its posts.
    if ((i - lastPost) * tr.ds >= 0.7) {
      lastPost = i;
      const a = at(i, half, -0.15), c = at(i, out + wide, -0.13), p0 = at(i, out + wide, -0.1), p1 = at(i, out + wide, rail);
      b.beam(a[0], a[1], a[2], c[0], c[1], c[2], 0.05, LATTICE);
      b.beam(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], 0.04, RAIL_GRAY);
    }
    for (const h of [rail, rail / 2]) { const p = at(i, out + wide, h), q = at(i + 1, out + wide, h); b.beam(p[0], p[1], p[2], q[0], q[1], q[2], h === rail ? 0.045 : 0.03, RAIL_GRAY); }
  }
}

/**
 * Each station gets a platform on its left (the cars tip to the right at the End station; the chute and the marble track
 * in are over the middle at the Coaster station), with a roof on posts and legs down to the ground. The Coaster station
 * has a sign on its roof. All clear of the train, its open harnesses, the chute and the tray.
 */
function stations(b: Beams, group: THREE.Group, tr: CoasterTrack, postBlocked: (x: number, z: number, below: number) => boolean, ground: (x: number, z: number) => number, stands: (first: boolean) => boolean): { first: boolean; from: number; to: number }[] {
  const made: { first: boolean; from: number; to: number }[] = [];      // each station's corners in `b`
  const first = PLATFORM.span(true), last = PLATFORM.span(false);
  const where: [number, number, boolean][] = [[tr.s0 + first[0], tr.s0 + first[1], true]];
  if (tr.finished) where.push([tr.s1 + last[0], tr.s1 + last[1], false]);
  const F = frame();
  for (const [a, z, first] of where) {
    if (!stands(first)) continue;
    const start = b.corners;
    const mid = (a + z) / 2, half = (z - a) / 2;
    railFrame(tr, mid, F);
    let fx = F.fx, fz = F.fz; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
    const rx = -fz, rz = fx, side = -(PLATFORM.inner + PLATFORM.outer) / 2, wide = (PLATFORM.outer - PLATFORM.inner) / 2;
    const cx = F.x + rx * side, cz = F.z + rz * side, y = F.y;
    // The platform, with a yellow edge line, its deck's lower edge in the station's color, and its legs in that color on
    // footings. (The station's color: red at the Coaster station, blue at the End.)
    const roofColor = first ? 0xe8343a : 0x2b6fff;
    b.slab(cx, y + PLATFORM.top - 0.025, cz, fx, fz, half, wide, 0.025, 0xebe3d1);
    b.slab(cx, y + PLATFORM.top - 0.085, cz, fx, fz, half, wide, 0.035, roofColor);      // within the old deck's thickness
    b.slab(cx + rx * (wide - 0.06), y + PLATFORM.top + 0.003, cz + rz * (wide - 0.06), fx, fz, half, 0.05, 0.004, 0xf4c430);
    for (const u of [-1, 0, 1]) for (const v of [-1, 1]) {
      const px = cx + fx * u * (half - 0.15) + rx * v * (wide - 0.15), pz = cz + fz * u * (half - 0.15) + rz * v * (wide - 0.15);
      const foot = ground(px, pz);
      if (y - foot > 0.4 && !postBlocked(px, pz, y)) {
        b.beam(px, foot, pz, px, y + PLATFORM.top - 0.12, pz, 0.12, roofColor);
        b.slab(px, foot + 0.03, pz, fx, fz, 0.13, 0.13, 0.04, FOOTING);
      }
    }
    // The roof: on posts along the back of the platform, sloping down toward the track, with a white fascia.
    const back = -PLATFORM.back, eave = -PLATFORM.eave, hy = y + PLATFORM.roof;
    for (const u of [-1, 0, 1]) {
      const px = F.x + rx * (back + 0.12) + fx * u * (half - 0.2), pz = F.z + rz * (back + 0.12) + fz * u * (half - 0.2);
      b.beam(px, y + PLATFORM.top, pz, px, hy + 0.25, pz, 0.1, roofColor);
    }
    const corner = (s: number, along: number, up: number) => [F.x + rx * s + fx * along * (half + 0.2), up, F.z + rz * s + fz * along * (half + 0.2)];
    const hiY = hy + PLATFORM.pitch, loY = hy;
    b.panel(corner(back, -1, hiY), corner(back, 1, hiY), corner(eave, 1, loY), corner(eave, -1, loY), roofColor);
    b.panel(corner(back, -1, hiY + 0.06), corner(back, 1, hiY + 0.06), corner(eave, 1, loY + 0.06), corner(eave, -1, loY + 0.06), roofColor);
    b.panel(corner(eave, -1, loY - 0.12), corner(eave, 1, loY - 0.12), corner(eave, 1, loY + 0.06), corner(eave, -1, loY + 0.06), 0xffffff);
    // A bench on the platform.
    b.slab(cx + rx * 0.35, y + PLATFORM.top + 0.22, cz + rz * 0.35, fx, fz, Math.min(1.2, half * 0.5), 0.14, 0.03, 0x9b6b43);
    if (first) group.add(sign(F.x - rx * PLATFORM.sign.out, y + PLATFORM.roof + PLATFORM.sign.up, F.z - rz * PLATFORM.sign.out, fx, fz));
    made.push({ first, from: start, to: b.corners });
  }
  return made;
}

let signLook: THREE.MeshStandardMaterial | null = null;
/** The sign's picture. Painted once and kept: the station is drawn again at every edit and every break. */
function signPaint(): THREE.MeshStandardMaterial {
  if (signLook) return signLook;
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1d3a8a'; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#f4c430'; g.lineWidth = 10; g.strokeRect(5, 5, 502, 118);
  g.font = 'bold 84px "Lilita One", "Arial Rounded MT Bold", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const word = 'COASTER', colors = ['#ff5a5f', '#ffb400', '#43d17a', '#4fc3ff', '#c78bff', '#ff8a3d', '#ffffff'];
  let w = 0; for (const ch of word) w += g.measureText(ch).width + 4;
  let px = 256 - w / 2;
  for (let k = 0; k < word.length; k++) { const cw = g.measureText(word[k]).width; g.fillStyle = colors[k]; g.fillText(word[k], px + cw / 2, 68); px += cw + 4; }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
  if (document.fonts?.check('84px "Lilita One"')) { m.userData.keep = true; signLook = m; }   // (until its lettering has loaded, one that will not be kept)
  return m;
}
/** The Coaster station's sign: a board on the roof, readable from both sides. */
function sign(x: number, y: number, z: number, fx: number, fz: number): THREE.Mesh {
  const front = new THREE.PlaneGeometry(PLATFORM.sign.wide, PLATFORM.sign.high), backFace = new THREE.PlaneGeometry(PLATFORM.sign.wide, PLATFORM.sign.high); backFace.rotateY(Math.PI);
  const geo = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv'] as const) {
    const a = front.getAttribute(name), bb = backFace.getAttribute(name), arr = new Float32Array(a.array.length * 2);
    arr.set(a.array as Float32Array); arr.set(bb.array as Float32Array, a.array.length);
    geo.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
  }
  const fi = front.index!.array, bi = backFace.index!.array, nv = front.getAttribute('position').count;
  geo.setIndex([...fi, ...Array.from(bi, v => v + nv)]);
  const m = new THREE.Mesh(geo, signPaint());
  m.position.set(x, y, z); m.lookAt(x + fz, y, z - fx);          // facing out over the platform, across the track
  m.castShadow = true;
  return m;
}

/** The frame of a car that is off the rails: where the car's own rails would be under it, `ahead` along it. */
function poseFrame(p: { x: number; y: number; z: number; q: { x: number; y: number; z: number; w: number } }, ahead: number, o: Frame): Frame {
  const { x, y, z, w } = p.q;
  o.fx = 1 - 2 * (y * y + z * z); o.fy = 2 * (x * y + w * z); o.fz = 2 * (x * z - w * y);
  o.ux = 2 * (x * y - w * z); o.uy = 1 - 2 * (x * x + z * z); o.uz = 2 * (y * z + w * x);
  o.rx = 2 * (x * z + w * y); o.ry = 2 * (y * z - w * x); o.rz = 1 - 2 * (x * x + y * y);
  o.x = p.x + o.fx * ahead; o.y = p.y + o.fy * ahead; o.z = p.z + o.fz * ahead;
  return o;
}

/** The flaps' clear plates. */
const CLEAR = () => new THREE.MeshStandardMaterial({ color: 0xcfeaff, transparent: true, opacity: 0.3, roughness: 0.1, depthWrite: false });

/**
 * The coaster's train and its station gate, moved to where the physics has them. Each car's body (and its riders) takes
 * the physics' pose, tipping included; its frame underneath stays with the rails and its wheel sets ride the rails
 * themselves, joined to the frame by links that stretch where the car rolls about its heartline.
 */
export function coasterView(m: Coaster, color: number): { group: THREE.Group; update(clock?: number): void; vehicles: VehicleGhost[]; crashes(): Crash[] } {
  const group = new THREE.Group(), bodyMat = vertexMat({ roughness: 0.38, metalness: 0.15 }), steel = vertexMat({ roughness: 0.4, metalness: 0.45 }), people = vertexMat({ roughness: 0.75, metalness: 0 });
  const chassisGeo = chassis(), bogieGeo = bogie(shade(color, 0.55)), linkGeo = link(), clear = CLEAR(), screenGeo = carScreen(), screen = CLEAR();
  // Parts that repeat (both cars' frames, the four wheel sets and links, both screens, the four lap bars) are instanced
  // shapes; each is placed through a stand-in object as its mesh was, and the stand-in's matrix written to its instance.
  const frames = new THREE.InstancedMesh(chassisGeo, steel, 2), bogies = new THREE.InstancedMesh(bogieGeo, steel, 4), linkSet = new THREE.InstancedMesh(linkGeo, steel, 4);
  const screens = new THREE.InstancedMesh(screenGeo, screen, 2);
  frames.castShadow = bogies.castShadow = true;
  const cars = [0, 1].map(k => {
    const body = new THREE.Mesh(carBody(color, k === 0), bodyMat); body.castShadow = true; body.receiveShadow = true;
    const r = riders(k), seat = new THREE.Group(); seat.position.set(SEAT.x, SEAT.y, 0); body.add(seat);
    const folk = new THREE.Mesh(r.body, people), arms = new THREE.Mesh(r.arms, people), hair = new THREE.Mesh(r.hair, people), scream = new THREE.Mesh(r.scream, people);
    scream.visible = false; seat.add(scream);
    arms.position.y = ARMS.y; hair.position.set(HAIR.x, HAIR.y, 0);
    for (const o of [folk, arms, hair]) { o.castShadow = true; seat.add(o); }
    const frameMesh = new THREE.Object3D(), wheels = [new THREE.Object3D(), new THREE.Object3D()], links = [new THREE.Object3D(), new THREE.Object3D()];
    group.add(body);
    return { body, seat, arms, hair, scream, frameMesh, wheels, links, cheer: 0, lean: 0 };
  });
  // The harness on each car: two flaps, dressed as padded lap bars, clear so the marbles under them show.
  const fl = flap(color), bars = [0, 1, 2, 3].map(() => new THREE.Object3D());
  const pads = new THREE.InstancedMesh(fl.frame, bodyMat, 4), plates = new THREE.InstancedMesh(fl.clear, clear, 4); pads.castShadow = true;
  const sets = [frames, bogies, linkSet, screens, pads, plates], hid = new THREE.Matrix4(), none = new THREE.Vector3(0, 0, 0);
  group.add(frames, bogies, linkSet, pads, plates, screens);
  group.userData.coaster = true;                    // for finding it from a browser script while developing
  // The gate: a red plate across the end of the marble track in, under a housing.
  const g = m.spec.gate, ux = Math.cos(m.spec.yaw), uz = Math.sin(m.spec.yaw);
  const gate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.2, 0.9), mat(0xc0392b)); gate.rotation.y = -m.spec.yaw; gate.position.set(g.x + ux * 0.05, g.y, g.z + uz * 0.05);
  const stand = new THREE.Group(); stand.visible = m.station; stand.add(gate); group.add(stand);
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 1.0), mat(0x3a3f4a)); housing.position.set(g.x + ux * 0.05, g.y + 0.95, g.z + uz * 0.05); housing.rotation.y = -m.spec.yaw; stand.add(housing);
  // The chute's door: a clear plate under the chute's rim that slides out sideways.
  const D = Coaster.DOOR, c = m.spec.chute, door = new THREE.Mesh(new THREE.CylinderGeometry(CHUTE.r - 0.02, CHUTE.r - 0.02, D.thick, 32), mat(0xcfeaff, { transparent: true, opacity: 0.45 }));
  door.rotation.y = -m.spec.yaw; stand.add(door);
  // Reused every frame.
  const F = frame(), W = frame(), basis = new THREE.Matrix4(), va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const place = (o: THREE.Object3D, f: Frame) => { o.position.set(f.x, f.y, f.z); basis.set(f.fx, f.ux, f.rx, 0, f.fy, f.uy, f.ry, 0, f.fz, f.uz, f.rz, 0, 0, 0, 0, 1); o.quaternion.setFromRotationMatrix(basis); };
  const B = COASTER.car.bogie, pivot = COASTER.car.floor - COASTER.car.thick - 0.12;
  let last = NaN, lastS = NaN, speed = 0;
  const update = (clock = 0) => {
    const dt = Number.isFinite(last) ? Math.min(0.1, Math.max(0, clock - last)) : 0;
    last = clock;
    const d = m.door * D.slide;
    door.position.set(c.x - Math.sin(m.spec.yaw) * d, c.y - D.below - D.thick / 2, c.z + Math.cos(m.spec.yaw) * d);
    const ps = m.poses(), tr = m.ride, s = m.s(), notes = RideNotes.of(tr);
    if (dt > 0 && Number.isFinite(lastS)) speed += (Math.abs(s - lastS) / dt - speed) * Math.min(1, dt * 8);
    lastS = s;
    const k1 = 1 - Math.exp(-dt * 6), out = m.phase === 'out';
    ps.forEach((p, k) => {
      const car = cars[k], cs = carS(s, k);
      car.body.position.set(p.x, p.y, p.z); car.body.quaternion.set(p.q.x, p.q.y, p.q.z, p.q.w);
      // The frame stays level with the rails (the tub tips off it at the End station); the wheel sets sit on the rails.
      const off = m.wreck.has(k);
      place(car.frameMesh, off ? poseFrame(p, 0, F) : railFrame(tr, cs, F));
      for (let e = 0; e < 2; e++) {
        const sign = e === 0 ? 1 : -1;
        place(car.wheels[e], off ? poseFrame(p, sign * B, W) : railFrame(tr, cs + sign * B, W));
        va.set(F.x + F.fx * sign * B + F.ux * pivot, F.y + F.fy * sign * B + F.uy * pivot, F.z + F.fz * sign * B + F.uz * pivot);   // the frame's pivot
        vb.set(W.x + W.ux * 0.06, W.y + W.uy * 0.06, W.z + W.uz * 0.06);                                                         // the top of the wheel set
        vc.subVectors(va, vb); const len = vc.length(), link = car.links[e];
        link.visible = len > 0.03;
        if (link.visible) { link.position.copy(vb); link.quaternion.setFromUnitVectors(Y, vc.divideScalar(len)); link.scale.set(1, len, 1); }
      }
      // Riders: arms up over drops and in loops, leaning into turns, ponytails blowing back with speed.
      const cheer = out && notes.thrill(cs) >= 0 ? 1 : 0, lean = out ? Math.max(-0.3, Math.min(0.3, notes.sideAt(cs) * 0.8)) : 0;
      car.cheer += (cheer - car.cheer) * k1; car.lean += (lean - car.lean) * k1;
      const up = car.cheer * car.cheer * (3 - 2 * car.cheer);
      car.arms.rotation.z = ARMS.down + (ARMS.up - ARMS.down) * up + Math.sin(clock * 9 + k * 1.7) * 0.1 * up;
      car.scream.visible = car.cheer > 0.35;
      car.seat.rotation.x = car.lean;
      const blow = Math.min(1, speed / 9);
      car.hair.rotation.z = HAIR.rest + (HAIR.blown - HAIR.rest) * blow + Math.sin(clock * 21 + k) * 0.15 * blow;
    });
    m.barPoses(ps).forEach((p, k) => { bars[k].position.set(p.x, p.y, p.z); bars[k].quaternion.set(p.q.x, p.q.y, p.q.z, p.q.w); });
    // The instanced parts take their stand-ins' places (a hidden link shrinks to nothing where it is).
    cars.forEach((car, k) => {
      car.body.updateMatrix(); screens.setMatrixAt(k, car.body.matrix);
      car.frameMesh.updateMatrix(); frames.setMatrixAt(k, car.frameMesh.matrix);
      for (let e = 0; e < 2; e++) {
        car.wheels[e].updateMatrix(); bogies.setMatrixAt(2 * k + e, car.wheels[e].matrix);
        car.links[e].updateMatrix(); linkSet.setMatrixAt(2 * k + e, car.links[e].visible ? car.links[e].matrix : hid.copy(car.links[e].matrix).scale(none));
      }
    });
    bars.forEach((b, k) => { b.updateMatrix(); pads.setMatrixAt(k, b.matrix); plates.setMatrixAt(k, b.matrix); });
    for (const set of sets) { set.instanceMatrix.needsUpdate = true; set.computeBoundingSphere(); }
    gate.position.y = g.y + m.edge + 0.6;
  };
  update();
  // For their ghosts in a tunnel (tunnels3d.ts): each car, the box it fills with its riders.
  const C = COASTER.car, ghostColor = new THREE.Color(color);
  const vehicles: VehicleGhost[] = cars.map(c => ({ obj: c.body, x: (C.tub.x0 - C.thick + C.seat.x1) / 2, y: 0.65, len: C.seat.x1 - C.tub.x0 + C.thick, high: 1.3, wide: 2 * (C.tub.halfWide + C.thick), color: ghostColor }));
  const crashes = (): Crash[] => m.wreck.takeHits().map(h => ({ obj: cars[h.k].body, kind: 'car', at: h.at, v: h.v, home: () => h.at }));
  return { group, update, vehicles, crashes };
}
