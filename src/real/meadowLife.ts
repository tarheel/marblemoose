/**
 * The realistic Meadow's passers-by and sky birds (Meadow at Nice and Best): deer, rabbits, butterflies, sharks, fish
 * and the flock's birds, as smooth rounded animals in natural colors instead of today's faceted toys. Each species keeps
 * today's rig (src/life3d.ts RIGS): the same parts in the same order, the same pivots and motion, so gait, hops, flaps,
 * grazing and tail flicks are unchanged; only each part's model and material are new.
 *
 * Built procedurally, no downloaded files: bodies, heads, legs, ears and fins are lofts (rings of ellipses along a line,
 * capped at the ends, smooth normals), with a few ellipsoids for haunches, eyes and noses, merged into one geometry per
 * part. Colors are painted per vertex (countershading: darker backs, pale bellies); the butterflies' wings carry a small
 * pattern texture made here (a DataTexture, no canvas). Materials are MeshStandardMaterial, lit by the look's sky light
 * like the realistic props. Triangle counts are in docs/handoffs/SCENERY.md.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Pose } from '../core/wander';
import { rigOf, type Move } from '../life3d';
import type { RealRigPart } from './types';
import { flickable, flicking } from '../flick3d';

type V3 = [number, number, number];
/** A paint: a linear color for a point and the outward direction there (both in the part's own frame). */
type Paint = (p: THREE.Vector3, d: THREE.Vector3) => THREE.Color;
/** One ring of a loft: its center, its half width across (`a`, along the side axis) and half height (`b`). */
interface Ring { at: V3; a: number; b: number }

const v = new THREE.Vector3(), w = new THREE.Vector3();
/** A color from an sRGB hex, in the linear space vertex colors use. */
const C = (hex: number) => new THREE.Color().setHex(hex);
const out = new THREE.Color();
/** Mix of two colors, k from 0 (a) to 1 (b), clamped. Returns a shared color: copy it before mixing again. */
const mix = (a: THREE.Color, b: THREE.Color, k: number) => out.copy(a).lerp(b, Math.max(0, Math.min(1, k)));
const smooth = (e0: number, e1: number, x: number) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/**
 * A loft: rings of ellipses along a line, each ring square to the line, closed at both ends with a rounded tip, smooth
 * normals. `ref` picks the rings' turn: the ring's side axis is ref x tangent (for a body along +z with ref +y, the side
 * is +x and `b` is the height). Faces wind outward, so a single-sided material draws it.
 */
function loft(rings: Ring[], seg: number, ref: V3, paint: Paint): THREE.BufferGeometry {
  const n = rings.length, pos: number[] = [], col: number[] = [], idx: number[] = [];
  const R = new THREE.Vector3(...ref), T: THREE.Vector3[] = [], S: THREE.Vector3[] = [], U: THREE.Vector3[] = [];
  const c = (i: number) => new THREE.Vector3(...rings[i].at);
  for (let i = 0; i < n; i++) {
    const t = c(Math.min(n - 1, i + 1)).sub(c(Math.max(0, i - 1))).normalize();
    let s = new THREE.Vector3().crossVectors(R, t);
    if (s.lengthSq() < 1e-6) s = new THREE.Vector3(1, 0, 0);
    s.normalize();
    T.push(t); S.push(s); U.push(new THREE.Vector3().crossVectors(t, s).normalize());
  }
  const push = (p: THREE.Vector3, d: THREE.Vector3) => { pos.push(p.x, p.y, p.z); const k = paint(p, d); col.push(k.r, k.g, k.b); };
  for (let i = 0; i < n; i++) {
    const r = rings[i], o = c(i);
    for (let k = 0; k < seg; k++) {
      const th = (k / seg) * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
      v.copy(o).addScaledVector(S[i], r.a * cs).addScaledVector(U[i], r.b * sn);
      w.copy(S[i]).multiplyScalar(cs).addScaledVector(U[i], sn).normalize();
      push(v, w);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) {
    const a = i * seg + k, b = i * seg + (k + 1) % seg, d = a + seg, e = b + seg;
    idx.push(a, b, d, b, e, d);
  }
  // Rounded ends: a tip a little beyond each end ring.
  const tip = (i: number, sgn: number) => {
    const r = rings[i], o = c(i).addScaledVector(T[i], sgn * Math.min(r.a, r.b) * 0.7);
    push(o, T[i].clone().multiplyScalar(sgn));
    const p = pos.length / 3 - 1;
    for (let k = 0; k < seg; k++) { const a = i * seg + k, b = i * seg + (k + 1) % seg; if (sgn > 0) idx.push(a, b, p); else idx.push(b, a, p); }
  };
  tip(0, -1); tip(n - 1, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** An ellipsoid of radii `r` at `at`, turned by `rot` (Euler XYZ), painted per vertex. */
function egg(at: V3, r: V3, paint: Paint, w0 = 8, h0 = 6, rot: V3 = [0, 0, 0]): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, w0, h0);
  g.deleteAttribute('uv');
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...r)));
  const p = g.getAttribute('position'), nm = g.getAttribute('normal'), col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = paint(v.set(p.getX(i), p.getY(i), p.getZ(i)), w.set(nm.getX(i), nm.getY(i), nm.getZ(i)));
    col[3 * i] = k.r; col[3 * i + 1] = k.g; col[3 * i + 2] = k.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

const one = (hex: number): Paint => { const c = C(hex); return () => c; };
const join = (gs: THREE.BufferGeometry[]) => { const g = mergeGeometries(gs)!; gs.forEach(x => x.dispose()); return g; };
/** Two copies, one each side (eyes, ears, haunches): `make` gets the side's sign and builds it there. */
function pair(make: (s: number) => THREE.BufferGeometry): THREE.BufferGeometry[] { return [make(1), make(-1)]; }

/** A thin flat blade along a line (an ear, a fin): `width` across the flat side, `thick` through it, per ring. */
function blade(line: V3[], width: number[], thick: number[], ref: V3, paint: Paint, seg = 6) {
  return loft(line.map((at, i) => ({ at, a: thick[i], b: width[i] })), seg, ref, paint);
}

/* ---------- Colors ---------- */

const DEER = { back: C(0x5f4a3a), side: C(0x8e6f55), belly: C(0xe6dccb), white: C(0xf1eee8), leg: C(0x806957), hoof: C(0x2a221d), nose: C(0x1c1716), ear: C(0xd9bfa6), eye: C(0x120e0c), muzzle: C(0x6e5a4a) };
const RABBIT = { back: C(0x7d6a57), side: C(0x9a8670), belly: C(0xe6ddcf), nape: C(0x9c6f48), ear: C(0x8a7764), inner: C(0xc8a597), tail: C(0xf4f1ea), eye: C(0x120e0c), nose: C(0x9c7468) };
const SHARK = { back: C(0x5d6976), belly: C(0xe8ebec), fin: C(0x4f5a66), eye: C(0x0d0f12) };
const FISH = { back: C(0x4f5a35), side: C(0xb9bdb2), band: C(0xc98b80), belly: C(0xf1f0ea), spot: C(0x2c2f22), eye: C(0x0f0f0f), fin: C(0x8a8a6a) };
const INSECT = { body: C(0x2b2520), fuzz: C(0x4a4038) };

/* ---------- Deer ---------- */

/** The deer's coat: dark back, tawny sides, cream belly, white under the tail. */
const coat: Paint = (p, d) => {
  const c = mix(DEER.side, DEER.back, smooth(0.45, 0.95, d.y)).clone();
  // Cream underneath, but not up the chest (the chest is brown; the pale patch is the throat's).
  c.lerp(DEER.belly, smooth(-0.35, -0.75, d.y) * (1 - 0.8 * smooth(0.2, 0.4, p.z)));
  // White rump and under the tail.
  if (p.z < -0.5) c.lerp(DEER.white, smooth(-0.58, -0.72, p.z) * smooth(0.3, -0.2, d.y) * 0.8);
  return out.copy(c);
};

function deerBody() {
  const rings: Ring[] = [
    { at: [0, 1.07, -0.7], a: 0.07, b: 0.09 }, { at: [0, 1.06, -0.65], a: 0.14, b: 0.18 }, { at: [0, 1.05, -0.56], a: 0.19, b: 0.24 },
    { at: [0, 1.03, -0.42], a: 0.205, b: 0.265 }, { at: [0, 1.01, -0.22], a: 0.185, b: 0.245 }, { at: [0, 1.02, 0], a: 0.19, b: 0.255 },
    { at: [0, 1.05, 0.2], a: 0.2, b: 0.285 }, { at: [0, 1.09, 0.36], a: 0.18, b: 0.28 }, { at: [0, 1.16, 0.48], a: 0.14, b: 0.22 },
    { at: [0, 1.24, 0.56], a: 0.09, b: 0.12 },
  ];
  const parts = [
    loft(rings, 14, [0, 1, 0], coat),
    // Haunches and shoulders, so the legs come out of muscle, not a barrel.
    ...pair(s => egg([s * 0.12, 0.93, -0.44], [0.09, 0.21, 0.18], coat, 8, 6)),
    ...pair(s => egg([s * 0.1, 0.99, 0.36], [0.07, 0.16, 0.12], coat, 8, 6)),
  ];
  // The tail: brown on top, white underneath. It wags about its root (flick3d.ts).
  const tail = loft([{ at: [0, 1.2, -0.68], a: 0.045, b: 0.03 }, { at: [0, 1.15, -0.78], a: 0.055, b: 0.035 }, { at: [0, 1.06, -0.84], a: 0.035, b: 0.025 }], 8, [0, 1, 0],
      (_p, d) => mix(DEER.back, DEER.white, smooth(0.2, -0.4, d.y + d.z * 0.5)));
  return flickable([{ geo: join(parts) }, { geo: tail, which: 3, at: [0, 1.19, -0.67] }]);
}

function deerHead() {
  // In the head's own frame: the pivot (the neck's root, inside the shoulders) is the origin.
  // A pale throat patch under the jaw only.
  const neckPaint: Paint = (p, d) => mix(DEER.side, DEER.white, smooth(0.3, 0.9, d.z) * smooth(0.32, 0.48, p.y) * 0.7);
  // (It reaches down from a root low in the chest, where it turns to graze: src/life3d.ts GRAZE; inside the body at rest.)
  const neck = loft([
    { at: [0, -0.27, -0.1], a: 0.08, b: 0.09 }, { at: [0, -0.2, -0.1], a: 0.11, b: 0.14 },
    { at: [0, -0.08, -0.08], a: 0.125, b: 0.17 }, { at: [0, 0.08, 0.0], a: 0.11, b: 0.155 }, { at: [0, 0.26, 0.08], a: 0.088, b: 0.115 },
    { at: [0, 0.42, 0.15], a: 0.074, b: 0.093 }, { at: [0, 0.54, 0.2], a: 0.07, b: 0.082 },
  ], 10, [0, 0, 1], neckPaint);
  const headPaint: Paint = (p, d) => {
    const c = mix(DEER.side, DEER.back, smooth(0.5, 1, d.y) * 0.6).clone();
    // A pale chin and throat, a darker muzzle with a pale band behind the nose.
    c.lerp(DEER.white, smooth(-0.6, -0.9, d.y) * 0.8);
    if (p.z > 0.4) c.lerp(DEER.muzzle, smooth(0.42, 0.5, p.z) * 0.8);
    if (p.z > 0.4 && p.z < 0.45) c.lerp(DEER.white, 0.5);
    return out.copy(c);
  };
  const head = loft([
    { at: [0, 0.64, 0.12], a: 0.055, b: 0.06 }, { at: [0, 0.63, 0.17], a: 0.085, b: 0.09 }, { at: [0, 0.605, 0.245], a: 0.09, b: 0.095 },
    { at: [0, 0.565, 0.33], a: 0.07, b: 0.08 }, { at: [0, 0.525, 0.41], a: 0.052, b: 0.066 }, { at: [0, 0.495, 0.47], a: 0.042, b: 0.056 },
    { at: [0, 0.48, 0.505], a: 0.033, b: 0.044 },
  ], 10, [0, 1, 0], headPaint);
  const nose = egg([0, 0.49, 0.53], [0.03, 0.025, 0.022], one(0x1c1716), 6, 4);
  const eyes = pair(s => egg([s * 0.078, 0.607, 0.27], [0.02, 0.022, 0.024], () => DEER.eye, 6, 4));
  // Big oval ears, facing forward, the inside pale.
  const ears = pair(s => blade(
    [[s * 0.06, 0.67, 0.15], [s * 0.1, 0.72, 0.13], [s * 0.15, 0.77, 0.11], [s * 0.19, 0.82, 0.095], [s * 0.22, 0.86, 0.085], [s * 0.235, 0.88, 0.08]],
    [0.032, 0.058, 0.07, 0.062, 0.04, 0.008], [0.014, 0.012, 0.011, 0.01, 0.008, 0.004], [1, 0, 0],
    (_p, d) => mix(DEER.side, DEER.ear, smooth(0.2, 0.7, d.z)), 6));
  return flickable([{ geo: join([neck, head, nose, ...eyes]) }, { geo: ears[0], which: 1, at: [0.06, 0.67, 0.15] }, { geo: ears[1], which: 2, at: [-0.06, 0.67, 0.15] }]);
}

function deerLeg() {
  const legPaint: Paint = p => {
    const c = mix(DEER.side, DEER.leg, smooth(-0.3, -0.55, p.y)).clone();
    return out.copy(c.lerp(DEER.hoof, smooth(-0.855, -0.87, p.y)));
  };
  return loft([
    { at: [0, 0.02, 0], a: 0.075, b: 0.11 }, { at: [0, -0.15, 0], a: 0.068, b: 0.1 }, { at: [0, -0.3, -0.012], a: 0.044, b: 0.062 },
    { at: [0, -0.43, -0.02], a: 0.033, b: 0.042 }, { at: [0, -0.49, -0.016], a: 0.036, b: 0.046 }, { at: [0, -0.57, -0.004], a: 0.026, b: 0.031 },
    { at: [0, -0.77, 0.008], a: 0.024, b: 0.027 }, { at: [0, -0.83, 0.018], a: 0.028, b: 0.032 }, { at: [0, -0.87, 0.036], a: 0.028, b: 0.038 },
    { at: [0, -0.925, 0.055], a: 0.031, b: 0.045 },
  ], 8, [0, 0, 1], legPaint);
}

/* ---------- Rabbit ---------- */

function rabbit() {
  const fur: Paint = (p, d) => {
    const c = mix(RABBIT.side, RABBIT.back, smooth(0.3, 0.9, d.y)).clone();
    c.lerp(RABBIT.belly, smooth(-0.3, -0.75, d.y));
    if (p.z > 0.08 && p.y > 0.26) c.lerp(RABBIT.nape, 0.45 * smooth(0.0, 0.6, d.y));
    return out.copy(c);
  };
  // A longer, leaner body: round rump over big haunches, a back that slopes down to slimmer shoulders and a neck.
  const body = loft([
    { at: [0, 0.17, -0.3], a: 0.06, b: 0.06 }, { at: [0, 0.18, -0.27], a: 0.12, b: 0.12 }, { at: [0, 0.19, -0.2], a: 0.15, b: 0.155 },
    { at: [0, 0.2, -0.11], a: 0.14, b: 0.15 }, { at: [0, 0.205, -0.02], a: 0.118, b: 0.13 }, { at: [0, 0.22, 0.06], a: 0.1, b: 0.118 },
    { at: [0, 0.255, 0.13], a: 0.085, b: 0.1 }, { at: [0, 0.31, 0.175], a: 0.07, b: 0.08 },
  ], 12, [0, 1, 0], fur);
  const headPaint: Paint = (p, d) => {
    const c = mix(RABBIT.side, RABBIT.back, smooth(0.4, 1, d.y)).clone();
    c.lerp(RABBIT.belly, smooth(-0.3, -0.8, d.y) * 0.8);
    if (p.z > 0.3) c.lerp(RABBIT.nose, smooth(0.3, 0.34, p.z) * 0.7);
    return out.copy(c);
  };
  const head = loft([
    { at: [0, 0.375, 0.12], a: 0.05, b: 0.05 }, { at: [0, 0.375, 0.16], a: 0.08, b: 0.08 }, { at: [0, 0.37, 0.22], a: 0.082, b: 0.077 },
    { at: [0, 0.355, 0.28], a: 0.06, b: 0.058 }, { at: [0, 0.345, 0.315], a: 0.036, b: 0.036 },
  ], 10, [0, 1, 0], headPaint);
  const eyes = pair(s => egg([s * 0.066, 0.385, 0.235], [0.019, 0.021, 0.021], () => RABBIT.eye, 6, 4));
  const ears = pair(s => blade(
    [[s * 0.035, 0.43, 0.15], [s * 0.044, 0.47, 0.14], [s * 0.055, 0.52, 0.127], [s * 0.064, 0.565, 0.115], [s * 0.07, 0.6, 0.105], [s * 0.072, 0.612, 0.102]],
    [0.022, 0.034, 0.038, 0.033, 0.02, 0.004], [0.012, 0.011, 0.01, 0.009, 0.007, 0.003], [1, 0, 0],
    (_p, d) => mix(RABBIT.ear, RABBIT.inner, smooth(0.2, 0.7, d.z)), 6));
  const tail = egg([0, 0.24, -0.31], [0.05, 0.05, 0.045], (_p, d) => mix(RABBIT.side, RABBIT.tail, smooth(0.6, -0.2, d.z)), 8, 6);
  // Haunches: big folded thighs low on the rump; long hind feet flat on the ground under them.
  const haunch = pair(s => egg([s * 0.1, 0.14, -0.17], [0.065, 0.12, 0.15], fur, 8, 6, [0.35, 0, 0]));
  const feet = pair(s => egg([s * 0.095, 0.022, -0.1], [0.034, 0.024, 0.12], (_p, d) => mix(RABBIT.side, RABBIT.belly, smooth(0, -0.6, d.y)), 6, 4));
  const front = pair(s => loft([{ at: [s * 0.055, 0.16, 0.12], a: 0.022, b: 0.026 }, { at: [s * 0.058, 0.07, 0.13], a: 0.018, b: 0.02 }, { at: [s * 0.058, 0.015, 0.15], a: 0.018, b: 0.024 }], 6, [0, 0, 1], () => RABBIT.side));
  return flickable([{ geo: join([body, head, ...eyes, ...haunch, ...feet, ...front]) },
    { geo: ears[0], which: 1, at: [0.035, 0.43, 0.15] }, { geo: ears[1], which: 2, at: [-0.035, 0.43, 0.15] }, { geo: tail, which: 3, at: [0, 0.24, -0.27] }]);
}

/* ---------- Butterfly ---------- */

/** The wing's outline in its own plane (x out from the body, z forward), forewing then hindwing. */
const WING: [number, number][] = [
  [0.02, 0.03], [0.1, 0.09], [0.2, 0.135], [0.3, 0.155], [0.36, 0.14], [0.375, 0.1], [0.345, 0.04], [0.29, -0.015],
  [0.27, -0.05], [0.25, -0.115], [0.2, -0.17], [0.13, -0.2], [0.07, -0.19], [0.03, -0.13], [0.015, -0.04],
];
const WX = 0.4, WZ0 = -0.21, WZ = 0.37;
/** The wing's pattern by place in the wing: white where the species' color shows, dark margins with pale spots, veins. */
function wingTexture(): THREE.DataTexture {
  const N = 256, data = new Uint8Array(N * N * 4);
  const segDist = (px: number, pz: number, a: [number, number], b: [number, number]) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(px - a[0] - t * dx, pz - a[1] - t * dz);
  };
  const inside = (px: number, pz: number) => {
    let c = false;
    for (let i = 0, j = WING.length - 1; i < WING.length; j = i++) {
      const [xi, zi] = WING[i], [xj, zj] = WING[j];
      if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  // Pale spots along the margin, a little inside it.
  const dots: [number, number][] = [];
  for (let i = 1; i < WING.length - 2; i++) {
    const a = WING[i], b = WING[i + 1];
    for (let t = 0.25; t < 1; t += 0.5) dots.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  const veins = [0.95, 0.72, 0.5, 0.3, 0.12, -0.35, -0.62, -0.9, -1.2];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = ((i + 0.5) / N) * WX, z = WZ0 + ((j + 0.5) / N) * WZ;
    let k = 1;
    if (!inside(x, z)) k = 0.08;
    else {
      let d = 1e9;
      for (let e = 1; e < WING.length - 1; e++) d = Math.min(d, segDist(x, z, WING[e], WING[(e + 1) % WING.length]));
      const r = Math.hypot(x - 0.015, z), al = Math.atan2(z, x - 0.015);
      // Soft-edged darkening: `dark(dist, width)` is 1 inside a band `width` wide, fading over a pixel or so.
      const px = WX / N, dark = (dist: number, width: number) => 1 - smooth(width - px, width + px, dist);
      // The dark margin, wider at the forewing's tip.
      const tip = smooth(0.24, 0.34, x) * smooth(0.0, 0.08, z);
      let m = dark(d, 0.028 + tip * 0.035);
      // Veins radiating from the body, and the line between fore and hind wing.
      for (const a of veins) if (r > 0.05) m = Math.max(m, 0.9 * dark(Math.abs(Math.sin(al - a)) * r, 0.0028));
      if (r > 0.03 && r < 0.27) m = Math.max(m, dark(Math.abs(Math.sin(al + 0.1)) * r, 0.0035));
      k = 1 - 0.92 * m;
      // Dusky near the body.
      k = Math.min(k, 0.25 + 0.75 * smooth(0.03, 0.08, r));
      // Pale spots in the margin, and in the forewing's dark tip.
      if (d > 0.009 && d < 0.019) for (const [dx, dz] of dots) { const s2 = Math.hypot(x - dx, z - dz); if (s2 < 0.017) { k = Math.max(k, 0.95 * (1 - smooth(0.014, 0.017, s2))); break; } }
      if (tip > 0.5 && d > 0.014 && d < 0.05) {
        const q = Math.hypot(((x * 60) % 1) - 0.5, ((z * 60 + 0.3) % 1) - 0.5);
        if ((Math.floor(x * 60) + Math.floor(z * 60)) % 3 === 0) k = Math.max(k, 0.95 * (1 - smooth(0.25, 0.35, q)));
      }
    }
    const o = 4 * (j * N + i), c = Math.round(255 * k);
    data[o] = c; data[o + 1] = c; data[o + 2] = c; data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

function wingGeo(): THREE.BufferGeometry {
  // A fan from the wing's root with a ring half way out, cambered: the middle of the wing arched up (a little more
  // along its leading edge), the edges lower, so it catches the light unevenly and flexes like a thin membrane.
  const pos: number[] = [0.015, 0, 0], uv: number[] = [0.015 / WX, (0 - WZ0) / WZ], idx: number[] = [], n = WING.length;
  const lift = (x: number, z: number, edge: number) => (edge ? 0.006 : 0.032 + 0.012 * Math.max(0, z) / 0.15) * Math.sin(Math.min(1, x / 0.36) * Math.PI * (edge ? 1 : 0.9));
  for (const [x, z] of WING) { pos.push(x, lift(x, z, 1), z); uv.push(x / WX, (z - WZ0) / WZ); }
  for (const [x0, z0] of WING) { const x = 0.015 + (x0 - 0.015) * 0.55, z = z0 * 0.55; pos.push(x, lift(x, z, 0), z); uv.push(x / WX, (z - WZ0) / WZ); }
  // (Outline vertices 1..n, middle ring n+1..2n.)
  for (let i = 1; i < n; i++) {
    const a = i, b = i + 1, ma = n + i, mb = n + i + 1;
    idx.push(0, mb, ma, ma, mb, b, ma, b, a);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function butterflyGeo() {
  const fuzz: Paint = p => mix(INSECT.body, INSECT.fuzz, smooth(-0.05, 0.05, p.z) * smooth(0.11, 0.04, p.z));
  const body = loft([
    { at: [0, 0, -0.12], a: 0.005, b: 0.005 }, { at: [0, 0, -0.09], a: 0.01, b: 0.011 }, { at: [0, 0, -0.02], a: 0.012, b: 0.013 },
    { at: [0, 0, 0.03], a: 0.016, b: 0.017 }, { at: [0, 0, 0.07], a: 0.015, b: 0.016 }, { at: [0, 0.002, 0.095], a: 0.012, b: 0.012 },
  ], 7, [0, 1, 0], fuzz);
  const head = egg([0, 0.004, 0.108], [0.012, 0.011, 0.011], () => INSECT.body, 6, 4);
  const antennae = pair(s => loft([{ at: [s * 0.005, 0.008, 0.112], a: 0.002, b: 0.002 }, { at: [s * 0.025, 0.04, 0.18], a: 0.0018, b: 0.0018 }, { at: [s * 0.032, 0.05, 0.198], a: 0.0045, b: 0.0045 }], 4, [0, 1, 0], () => INSECT.body));
  return join([body, head, ...antennae]);
}

/** Butterfly colors (a wing's color per figure): orange, sulfur yellow, blue, white. */
const WING_TINTS = [0xe8822e, 0xf1d65c, 0x86a8ea, 0xf3f0e4];

/* ---------- Shark and fish ---------- */

function sharkGeo() {
  const skin: Paint = (_p, d) => mix(SHARK.belly, SHARK.back, smooth(-0.45, -0.05, d.y));
  const body = loft([
    { at: [0, -0.6, 1.16], a: 0.05, b: 0.04 }, { at: [0, -0.6, 1.07], a: 0.15, b: 0.11 }, { at: [0, -0.585, 0.88], a: 0.26, b: 0.2 },
    { at: [0, -0.57, 0.55], a: 0.36, b: 0.28 }, { at: [0, -0.56, 0.15], a: 0.39, b: 0.305 }, { at: [0, -0.56, -0.3], a: 0.35, b: 0.275 },
    { at: [0, -0.55, -0.8], a: 0.24, b: 0.195 }, { at: [0, -0.535, -1.25], a: 0.125, b: 0.115 }, { at: [0, -0.525, -1.56], a: 0.065, b: 0.08 },
    { at: [0, -0.525, -1.7], a: 0.05, b: 0.07 },
  ], 14, [0, 1, 0], skin);
  const finPaint: Paint = () => SHARK.fin;
  // The dorsal fin: tall, swept back, its trailing edge curved.
  const dorsal = blade([[0, -0.3, 0.02], [0, -0.02, -0.07], [0, 0.28, -0.2], [0, 0.52, -0.34], [0, 0.66, -0.46], [0, 0.7, -0.5]],
    [0.3, 0.24, 0.17, 0.11, 0.05, 0.01], [0.055, 0.045, 0.034, 0.022, 0.012, 0.005], [0, 0, 1], finPaint, 8);
  const pecs = pair(s => blade([[s * 0.28, -0.72, 0.5], [s * 0.5, -0.82, 0.36], [s * 0.72, -0.92, 0.18], [s * 0.86, -0.98, 0.05]],
    [0.17, 0.13, 0.08, 0.02], [0.035, 0.026, 0.016, 0.006], [1, 0, 0], (_p, d) => mix(SHARK.belly, SHARK.fin, smooth(-0.4, 0.2, d.y)), 6));
  const eyes = pair(s => egg([s * 0.165, -0.5, 0.84], [0.025, 0.025, 0.025], () => SHARK.eye, 6, 4));
  return join([body, dorsal, ...pecs, ...eyes]);
}

function sharkTail() {
  // In the tail's own frame (its pivot at the end of the body, which today's motion lowers by 0.1 and wags).
  const fin: Paint = () => SHARK.fin;
  const stalk = loft([{ at: [0, -0.42, 0.1], a: 0.05, b: 0.07 }, { at: [0, -0.42, -0.04], a: 0.04, b: 0.07 }], 8, [0, 1, 0], fin);
  const upper = blade([[0, -0.44, 0.02], [0, -0.3, -0.12], [0, -0.1, -0.28], [0, 0.1, -0.42], [0, 0.24, -0.52]],
    [0.12, 0.1, 0.07, 0.04, 0.01], [0.03, 0.024, 0.016, 0.01, 0.004], [0, 0, 1], fin, 6);
  const lower = blade([[0, -0.44, 0.0], [0, -0.58, -0.1], [0, -0.72, -0.22], [0, -0.82, -0.32]],
    [0.11, 0.08, 0.05, 0.01], [0.028, 0.02, 0.012, 0.004], [0, 0, 1], fin, 6);
  return join([stalk, upper, lower]);
}

function fishBody() {
  const scale: Paint = (p, d) => {
    const c = mix(FISH.side, FISH.back, smooth(0.15, 0.75, d.y)).clone();
    c.lerp(FISH.belly, smooth(-0.25, -0.7, d.y));
    // A rosy band along the side, and dark speckles on the back and upper sides.
    c.lerp(FISH.band, (1 - smooth(0.05, 0.3, Math.abs(d.y - 0.05))) * 0.6);
    const h = Math.sin(p.z * 211 + p.y * 97) * Math.sin(p.z * 157 - p.y * 131 + Math.abs(p.x) * 50);
    if (d.y > 0.1 && h > 0.55) c.lerp(FISH.spot, 0.7);
    return out.copy(c);
  };
  const body = loft([
    { at: [0, -0.005, 0.29], a: 0.015, b: 0.015 }, { at: [0, 0, 0.26], a: 0.036, b: 0.046 }, { at: [0, 0.005, 0.18], a: 0.064, b: 0.088 },
    { at: [0, 0.01, 0.06], a: 0.074, b: 0.108 }, { at: [0, 0.008, -0.06], a: 0.064, b: 0.094 }, { at: [0, 0.005, -0.17], a: 0.04, b: 0.06 },
    { at: [0, 0, -0.25], a: 0.018, b: 0.034 },
  ], 12, [0, 1, 0], scale);
  const finP: Paint = () => FISH.fin;
  // The tail: a flat upright fan, a little forked.
  const tail = blade([[0, 0, -0.24], [0, 0, -0.3], [0, 0, -0.36], [0, 0, -0.39]], [0.035, 0.07, 0.105, 0.11], [0.008, 0.006, 0.005, 0.003], [0, 1, 0], finP, 6);
  const dorsal = blade([[0, 0.1, 0.06], [0, 0.14, 0.02], [0, 0.165, -0.01]], [0.05, 0.035, 0.012], [0.006, 0.005, 0.003], [0, 0, 1], finP, 5);
  const eyes = pair(s => egg([s * 0.05, 0.03, 0.2], [0.013, 0.015, 0.015], () => FISH.eye, 6, 4));
  return join([body, tail, dorsal, ...eyes]);
}

/* ---------- Birds in the sky ---------- */

/**
 * A bird seen far off against the sky: swept wings with a wrist bend and pointed tips, a slim body and a fanned tail,
 * as one flat V facing +z (today's flap scales its height). About 20 triangles.
 */
export function meadowBird(): { geo: THREE.BufferGeometry; mat: THREE.Material } {
  const p: number[] = [];
  const tri = (a: V3, b: V3, c: V3) => p.push(...a, ...b, ...c);
  for (const s of [1, -1]) {
    const W: V3[] = [[0, 0, 0.12], [s * 0.4, 0.15, 0.13], [s * 0.66, 0.24, 0.06], [s * 1.02, 0.36, -0.16], [s * 0.78, 0.27, -0.18], [s * 0.45, 0.15, -0.15], [0, 0, -0.1]];
    for (let i = 1; i < W.length - 1; i++) tri(W[0], W[i], W[i + 1]);
    tri([0, 0, -0.1], [s * 0.45, 0.15, -0.15], [s * 0.2, 0.07, -0.05]);
  }
  // Body (a slim diamond with a head), and a fanned tail.
  tri([0, 0, 0.34], [0.05, 0, 0.1], [-0.05, 0, 0.1]); tri([0.05, 0, 0.1], [0, 0, -0.25], [-0.05, 0, 0.1]);
  tri([0, 0, -0.2], [0.11, 0, -0.42], [-0.11, 0, -0.42]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return { geo: g, mat: new THREE.MeshStandardMaterial({ color: 0x2f2a27, roughness: 0.9, side: THREE.DoubleSide }) };
}

/* ---------- Motion (2026-12-18: the realistic look's own; today's look keeps today's) ---------- */

/** The swimmers' clock (seconds), for the body wave in their vertex shader. */
const SWIM = { value: 0 };
/**
 * A swimmer's material: its body bends side to side in a wave that runs from behind the head to the tail (growing
 * toward the tail), in the vertex shader, so no part is added. `from`, `len`: where the bend starts (z) and how far it
 * grows; `amp` its size at the tail; `k`, `w` the wave's number (rad a unit) and rate (rad a second). Each figure's
 * place shifts its phase.
 */
function swimming(amp: number, k: number, w: number, from: number, len: number, roughness: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness });
  m.onBeforeCompile = sh => {
    sh.uniforms.uSwim = SWIM;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uSwim;').replace('#include <begin_vertex>', `#include <begin_vertex>
      float swPh = 0.0;
      #ifdef USE_INSTANCING
        swPh = (instanceMatrix[3].x + instanceMatrix[3].z) * 0.7;
      #endif
      float swE = clamp((${from.toFixed(3)} - transformed.z) / ${len.toFixed(3)}, 0.0, 1.0);
      transformed.x += ${amp.toFixed(3)} * swE * swE * sin(transformed.z * ${k.toFixed(3)} + uSwim * ${w.toFixed(3)} + swPh);`);
  };
  m.customProgramCacheKey = () => `swim${amp}`;
  return m;
}
const SHARK_WAVE = { amp: 0.16, k: 2.2, w: 3.0, from: 0.6, len: 2.3, tail: -1.7 }, FISH_WAVE = { amp: 0.035, k: 14, w: 18, from: 0.15, len: 0.45 };
const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
/** A shark: today's motion, the wave's clock kept. */
const sharkBody = (p: Pose, o: Move) => { rigOf('shark')!.body!(p, o); SWIM.value = clock() % 1000; };
/** The shark's tail carries on the body's wave: moved with the body's end, turned along the wave there. */
function sharkTailMove(k: number, p: Pose, o: Move) {
  rigOf('shark')!.parts[1].move!(k, p, o);
  const W = SHARK_WAVE, ph = W.k * W.tail + SWIM.value * W.w + (p.x + p.z) * 0.7;
  o.x = W.amp * Math.sin(ph); o.ry = W.amp * W.k * Math.cos(ph) + 0.1 * Math.sin(p.age * 3 + p.seed);
}
const fishBodyMove = (p: Pose, o: Move) => { rigOf('fish')!.body!(p, o); SWIM.value = clock() % 1000; };
/**
 * The rabbit: today's hops, and when it rests it sits up on its haunches (tipped back about its hind feet), looking
 * round now and then.
 */
function rabbitBody(p: Pose, o: Move) {
  rigOf('rabbit')!.body!(p, o);
  const h = p.pause === 'rest' ? p.hold : 0;
  if (h <= 0) return;
  const a = -0.62 * h, c = Math.cos(a), sn = Math.sin(a), y = 0.03, z = -0.17;
  o.rx += a; o.y += y - (y * c - z * sn); o.z += z - (y * sn + z * c);
  o.ry += h * 0.4 * Math.sin(p.age * 0.7 + p.seed) * Math.sin(p.age * 0.23 + 1);
}
/** A butterfly's fluttering, wandering way: bobbing, swerving and rolling at several rates at once (by its own clock). */
function butterflyBody(p: Pose, o: Move) {
  const a = p.age + p.seed * 7;
  o.y = 0.9 + 0.28 * Math.sin(a * 2.1) + 0.1 * Math.sin(a * 5.7 + 1) + 0.04 * Math.sin(a * 11.3);
  o.x = 0.18 * Math.sin(a * 1.6) + 0.07 * Math.sin(a * 4.3 + 2);
  o.ry = 0.4 * Math.sin(a * 1.2) + 0.15 * Math.sin(a * 3.7);
  o.rz = 0.15 * Math.sin(a * 1.7) + 0.08 * Math.sin(a * 6.1); o.rx = -0.12 + 0.1 * Math.sin(a * 2.9);
}
/** Its wings: quick strokes at an uneven rate, now and then held up a moment. */
function butterflyWing(k: number, p: Pose, o: Move) {
  const a = p.age + p.seed * 7, ph = a * 15 + 2.5 * Math.sin(a * 1.9), hold = Math.max(0, Math.sin(a * 0.9)) ** 8;
  const s = k ? -1 : 1;
  o.sx = s; o.rz = s * (0.3 + (1 - hold) * 0.95 * Math.sin(ph) + hold * 0.9);
}

/* ---------- The rigs ---------- */

/**
 * Meadow's passers-by, by species: one entry per part of today's rig in src/life3d.ts (deer: body, head and neck, leg;
 * rabbit: body; butterfly: body, wing; shark: body with fins, tail; fish: body). Fur is matte, sharks and fish a little
 * wet; the wings carry their pattern and take each butterfly's color.
 */
export function meadowRigs(): Record<string, RealRigPart[]> {
  const fur = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
  const flickFur = flicking(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }));      // for the models with ears or a tail that flick
  const wet = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 });
  const W = SHARK_WAVE, F = FISH_WAVE;
  const sharkSkin = swimming(W.amp, W.k, W.w, W.from, W.len, 0.45), fishSkin = swimming(F.amp, F.k, F.w, F.from, F.len, 0.45);
  const insect = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const wing = new THREE.MeshStandardMaterial({ map: wingTexture(), roughness: 0.75, side: THREE.DoubleSide });
  return {
    deer: [{ geo: deerBody(), mat: flickFur }, { geo: deerHead(), mat: flickFur }, { geo: deerLeg(), mat: fur }],
    rabbit: [{ geo: rabbit(), mat: flickFur, body: rabbitBody }],
    butterfly: [{ geo: butterflyGeo(), mat: insect, body: butterflyBody }, { geo: wingGeo(), mat: wing, tint: (_k: number, p: Pose) => WING_TINTS[Math.floor(p.seed * 7) % 4], move: butterflyWing }],
    shark: [{ geo: sharkGeo(), mat: sharkSkin, body: sharkBody }, { geo: sharkTail(), mat: wet, move: sharkTailMove }],
    fish: [{ geo: fishBody(), mat: fishSkin, body: fishBodyMove }],
  };
}
