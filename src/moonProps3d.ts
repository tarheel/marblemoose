import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { KIT, MOON_GROUND } from './moonAssets';

/**
 * The realistic Moon's props (Nice and Best): craters, boulders, small rocks, landers and antennas, built in code. Each
 * kind is one geometry and one material, drawn instanced like the faceted props they replace, at the same kinds' sizes
 * (src/core/scenery.ts and the models in src/scenery3d.ts), so placing, hiding and the disasters' take(id) work as before.
 *
 * - Craters wear the ground's own regolith photo, laid on by where each point is in the world exactly as the ground lays
 *   it, so a crater's outer slope melts into the ground round it with no seam.
 * - Boulders and small rocks are lumpy shapes cut by a few flat planes (lunar boulders are broken, angular rock), with
 *   the rock photo.
 * - The lander and the antenna wear the kit (crumpled gold and dark foil, grey panels, white paint). Generic shapes, no
 *   flags or markings, as the faceted ones.
 */

/** A small seeded random source (mulberry32), so every prop of a kind is the same model on every device. */
function random(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

type Rect = readonly [number, number, number, number];
/** A point in a kit rectangle (fx, fy from its top left, 0 to 1, wrapping) as a texture coordinate, kept 2 pixels inside. */
export function kitUv(r: Rect, fx: number, fy: number): [number, number] {
  const wrap = (f: number) => f - Math.floor(f);
  return [(r[0] + 2 + wrap(fx) * (r[2] - 4)) / KIT.w, 1 - (r[1] + 2 + wrap(fy) * (r[3] - 4)) / KIT.h];
}

/** Collects triangles: position, normal, texture coordinate and a color per corner. */
export class Mesher {
  p: number[] = []; n: number[] = []; uv: number[] = []; c: number[] = []; idx: number[] = [];
  get count() { return this.p.length / 3; }
  vert(p: THREE.Vector3, n: THREE.Vector3, uv: [number, number], shade: number | [number, number, number]) {
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.uv.push(uv[0], uv[1]);
    if (typeof shade === 'number') this.c.push(shade, shade, shade); else this.c.push(...shade);
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }
  /** A flat quad (corners counter-clockwise seen from outside) with one texture rectangle stretched over it `rep` times. */
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, r: Rect, shade: number, rep: [number, number] = [1, 1]) {
    const n = V().subVectors(b, a).cross(V().subVectors(d, a)).normalize(), i = this.count;
    this.vert(a, n, kitUv(r, 0, rep[1] - 1e-4), shade); this.vert(b, n, kitUv(r, rep[0] - 1e-4, rep[1] - 1e-4), shade);
    this.vert(c, n, kitUv(r, rep[0] - 1e-4, 0), shade); this.vert(d, n, kitUv(r, 0, 0), shade);
    this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
  }
  /** A tube from `a` to `b` of radius `ra` to `rb`, `seg` sides, wearing rectangle `r` round it. */
  tube(a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, seg: number, r: Rect, shade: number, caps = false) {
    const t = V().subVectors(b, a).normalize(), u = V().crossVectors(Math.abs(t.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0), t).normalize(), w = V().crossVectors(t, u);
    const i0 = this.count, nn = V(), p = V();
    for (let s = 0; s <= seg; s++) {
      const ang = s / seg * Math.PI * 2;
      nn.copy(u).multiplyScalar(Math.cos(ang)).addScaledVector(w, Math.sin(ang));
      this.vert(p.copy(a).addScaledVector(nn, ra), nn, kitUv(r, s / seg, 0.999), shade);
      this.vert(p.copy(b).addScaledVector(nn, rb), nn, kitUv(r, s / seg, 0), shade);
    }
    for (let s = 0; s < seg; s++) { const k = i0 + s * 2; this.tri(k, k + 2, k + 1); this.tri(k + 1, k + 2, k + 3); }
    if (caps) for (const [c, rr, sgn] of [[a, ra, -1], [b, rb, 1]] as const) {
      const ci = this.count, cn = t.clone().multiplyScalar(sgn);
      this.vert(c, cn, kitUv(r, 0.5, 0.5), shade);
      for (let s = 0; s <= seg; s++) {
        const ang = s / seg * Math.PI * 2;
        nn.copy(u).multiplyScalar(Math.cos(ang)).addScaledVector(w, Math.sin(ang));
        this.vert(p.copy(c).addScaledVector(nn, rr), cn, kitUv(r, 0.5 + Math.cos(ang) * 0.5, 0.5 + Math.sin(ang) * 0.5), shade);
      }
      for (let s = 0; s < seg; s++) sgn > 0 ? this.tri(ci, ci + 1 + s, ci + 2 + s) : this.tri(ci, ci + 2 + s, ci + 1 + s);
    }
  }
  /**
   * A turned profile ([radius, height] points), `seg` around, normals from the profile's slope. Its front is the side
   * that faces out from the axis where the profile rises while narrowing (a bell's outside); `out` -1 shows the other side.
   */
  lathe(profile: [number, number][], seg: number, r: Rect, shade: number, out: 1 | -1 = 1, uvAround = 1) {
    const i0 = this.count, n = V(), p = V();
    profile.forEach(([rad, y], k) => {
      const prev = profile[Math.max(0, k - 1)], next = profile[Math.min(profile.length - 1, k + 1)];
      const dr = next[0] - prev[0], dy = next[1] - prev[1];
      for (let s = 0; s <= seg; s++) {
        const ang = s / seg * Math.PI * 2, cx = Math.cos(ang), cz = Math.sin(ang);
        n.set(dy * cx, -dr, dy * cz).normalize().multiplyScalar(out);
        this.vert(p.set(rad * cx, y, rad * cz), n, kitUv(r, s / seg * uvAround, k / (profile.length - 1)), shade);
      }
    });
    for (let k = 0; k < profile.length - 1; k++) for (let s = 0; s < seg; s++) {
      const a = i0 + k * (seg + 1) + s, b = a + seg + 1;
      if (out > 0) { this.tri(a, b, a + 1); this.tri(a + 1, b, b + 1); } else { this.tri(a, a + 1, b); this.tri(a + 1, b + 1, b); }
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

/**
 * A crater about 6 across (the faceted one's size): its outer slope starts just under the ground at radius 3, rises to a
 * rim about 0.3 high at radius 2, drops down the inner wall to a floor just above the ground. The rim's height and
 * radius wander a little round it. Colors: the ejecta just outside the rim a little lighter, the inner wall a little
 * darker (the ground's photo carries the rest). Texture coordinates are not used: the material lays the regolith photo
 * on by world position.
 */
function crater(seed = 5): THREE.BufferGeometry {
  const rnd = random(seed), m = new Mesher(), seg = 40;
  // Profile: [radius, height, shade]
  const prof: [number, number, number][] = [
    [3.1, -0.1, 1.0], [2.75, 0.0, 1.03], [2.45, 0.1, 1.06], [2.22, 0.23, 1.1], [2.05, 0.36, 1.12], [1.92, 0.4, 1.06],
    [1.78, 0.3, 0.9], [1.55, 0.13, 0.84], [1.3, 0.05, 0.86], [0.95, 0.025, 0.9], [0.45, 0.02, 0.93], [0, 0.02, 0.93],
  ];
  // Wander: low-frequency changes of the rim round the crater.
  const waves = [1, 2, 3, 5].map(f => ({ f, ph: rnd() * Math.PI * 2, a: 0.09 / f }));
  const wander = (ang: number) => waves.reduce((s, w) => s + Math.sin(ang * w.f + w.ph) * w.a, 0);
  const rings: THREE.Vector3[][] = [];
  for (const [r, y, sh] of prof) {
    const ring: THREE.Vector3[] = [];
    for (let s = 0; s <= seg; s++) {
      const ang = (s % seg) / seg * Math.PI * 2, wv = wander(ang);
      const rimness = Math.max(0, 1 - Math.abs(r - 1.95) / 0.8);
      const rr = r * (1 + wv * 0.35), yy = y + (y > 0 ? y * wv * 2.2 * rimness : 0) + (rnd() - 0.5) * 0.012 * rimness;
      ring.push(V(Math.cos(ang) * rr, yy, Math.sin(ang) * rr));
      void sh;
    }
    rings.push(ring);
  }
  // Normals from the grid of points (smooth), colors from the profile.
  const N = (k: number, s: number) => {
    const s0 = (s - 1 + seg) % seg, s1 = (s + 1) % seg, k0 = Math.max(0, k - 1), k1 = Math.min(rings.length - 1, k + 1);
    const du = V().subVectors(rings[k][s1], rings[k][s0]), dv = V().subVectors(rings[k1][s], rings[k0][s]);
    const n = V().crossVectors(du, dv);
    if (n.lengthSq() < 1e-10) return V(0, 1, 0);           // the middle, where a ring is one point
    n.normalize();
    return n.y < 0 ? n.negate() : n;
  };
  rings.forEach((ring, k) => ring.forEach((p, s) => m.vert(p, N(k, s % seg), [0, 0], prof[k][2])));
  for (let k = 0; k < rings.length - 1; k++) for (let s = 0; s < seg; s++) {
    const a = k * (seg + 1) + s, b = a + seg + 1;
    m.tri(a, b, a + 1); m.tri(a + 1, b, b + 1);
  }
  return m.build();
}

/**
 * A lumpy rock cut by a few flat planes (a broken face, sharp edges), `r` round, flattened by `sq`, sitting `at`. Texture
 * coordinates by the side each corner faces (a box projection), so the rock photo is not stretched. `dust` darkens low.
 */
function brokenRock(m: Mesher, rnd: () => number, r: number, sq: number, at: THREE.Vector3, detail: number, cuts: number) {
  const ico = new THREE.IcosahedronGeometry(1, detail);
  ico.deleteAttribute('normal'); ico.deleteAttribute('uv');
  const g = mergeVertices(ico), p = g.getAttribute('position'), v = V();
  ico.dispose();
  const bumps = [0, 1, 2, 3, 4, 5].map(() => ({ d: V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), k: 0.08 + rnd() * 0.16 }));
  const planes = Array.from({ length: cuts }, () => {
    const d = V(rnd() - 0.5, (rnd() - 0.3) * 0.8, rnd() - 0.5).normalize();
    return { d, at: 0.5 + rnd() * 0.22 };
  });
  const verts: THREE.Vector3[] = [], cutBy: number[] = [];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let s = 1;
    for (const b of bumps) s += b.k * Math.max(0, v.dot(b.d)) ** 3 - 0.04;
    const q = v.clone().multiplyScalar(s);
    let cut = -1;
    planes.forEach((pl, k) => { const h = q.dot(pl.d); if (h > pl.at) { q.addScaledVector(pl.d, pl.at - h); cut = k; } });
    q.y *= sq;
    q.y = Math.max(q.y, -0.25);
    verts.push(q.multiplyScalar(r).add(at)); cutBy.push(cut);
  }
  // Smooth normals, but a corner on a cut plane takes the plane's normal (a flat broken face with a sharp edge).
  const idx = g.index!, tmp = new THREE.BufferGeometry();
  tmp.setAttribute('position', new THREE.Float32BufferAttribute(verts.flatMap(q => [q.x, q.y, q.z]), 3)); tmp.setIndex(idx);
  tmp.computeVertexNormals();
  const nn = tmp.getAttribute('normal');
  for (let t = 0; t < idx.count; t += 3) {
    const ids = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
    const fn = V().subVectors(verts[ids[2]], verts[ids[1]]).cross(V().subVectors(verts[ids[0]], verts[ids[1]])).normalize();
    // A face whose three corners lie on the same cut is flat: give it the face normal (with its own corners).
    const flat = cutBy[ids[0]] >= 0 && cutBy[ids[0]] === cutBy[ids[1]] && cutBy[ids[1]] === cutBy[ids[2]];
    const ax = Math.abs(fn.x), ay = Math.abs(fn.y), az = Math.abs(fn.z), i0 = m.count;
    for (const id of ids) {
      const q = verts[id], n = flat ? fn : V().fromBufferAttribute(nn, id);
      const uv: [number, number] = ay >= ax && ay >= az ? [q.x * 0.55, q.z * 0.55] : ax >= az ? [q.z * 0.55, q.y * 0.55] : [q.x * 0.55, q.y * 0.55];
      // Darker low down (dust and the ground's shade), lighter on broken faces (fresher rock).
      m.vert(q, n, uv, (0.7 + 0.3 * Math.min(1, (q.y - at.y + r * sq * 0.3) / (r * sq * 1.2))) * (flat ? 1.08 : 1));
    }
    m.tri(i0, i0 + 1, i0 + 2);
  }
  g.dispose(); tmp.dispose();
}

/** A boulder about 1.3 high and 1.1 round, with a smaller broken piece beside it (the faceted one's size and layout). */
function boulder(seed = 21): THREE.BufferGeometry {
  const rnd = random(seed), m = new Mesher();
  brokenRock(m, rnd, 0.95, 0.8, V(0, 0.48, 0), 2, 6);
  brokenRock(m, rnd, 0.42, 0.75, V(0.82, 0.16, 0.42), 1, 3);
  brokenRock(m, rnd, 0.16, 0.7, V(-0.55, 0.05, 0.62), 1, 1);
  return m.build();
}

/** A scatter of small broken rocks, about 0.8 across (lying, sheared to the slope like the faceted kind). */
function pebbles(seed = 31): THREE.BufferGeometry {
  const rnd = random(seed), m = new Mesher();
  for (const [x, z, r] of [[0, 0, 0.3], [0.5, 0.2, 0.2], [-0.4, 0.35, 0.22], [0.15, -0.5, 0.18], [-0.35, -0.3, 0.12], [0.62, -0.28, 0.1]] as const)
    brokenRock(m, rnd, r * 1.15, 0.65, V(x, r * 0.3, z), r > 0.15 ? 1 : 0, 3);
  return m.build();
}

/**
 * A lander about 2.4 high on four splayed legs: an eight-sided stage wrapped in gold and dark foil, a grey cabin of flat
 * panels on top with two small dark windows, a dish on a short mast, a dark engine bell under it, legs and round
 * footpads. Generic: no flag or markings.
 */
function lander(): THREE.BufferGeometry {
  const m = new Mesher(), K = KIT;
  // The stage: an eight-sided box, faces alternating gold and dark foil.
  const R = 0.78, y0 = 0.85, y1 = 1.55;
  for (let k = 0; k < 8; k++) {
    const a0 = (k + 0.5) / 8 * Math.PI * 2, a1 = (k + 1.5) / 8 * Math.PI * 2;
    const p0 = V(Math.cos(a0) * R, 0, Math.sin(a0) * R), p1 = V(Math.cos(a1) * R, 0, Math.sin(a1) * R);
    m.quad(p1.clone().setY(y0), p0.clone().setY(y0), p0.clone().setY(y1), p1.clone().setY(y1), k % 4 === 1 ? K.dark : K.gold, k % 4 === 1 ? 1 : 0.95, [1, 0.8]);
  }
  for (const [y, up] of [[y0, -1], [y1, 1]] as const) {
    const c = m.count, n = V(0, up, 0);
    m.vert(V(0, y, 0), n, kitUv(K.dark, 0.5, 0.5), 0.8);
    for (let k = 0; k <= 8; k++) { const a = (k + 0.5) / 8 * Math.PI * 2; m.vert(V(Math.cos(a) * R, y, Math.sin(a) * R), n, kitUv(K.dark, 0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5), 0.8); }
    for (let k = 0; k < 8; k++) up > 0 ? m.tri(c, c + 2 + k, c + 1 + k) : m.tri(c, c + 1 + k, c + 2 + k);
  }
  // The cabin: a slanted box of grey panels, two small dark windows at the front.
  const cab = (x: number, y: number, z: number) => V(x, y, z);
  const w = 0.5, d = 0.45, cy0 = y1, cy1 = 2.12;
  const b = [cab(-w, cy0, -d), cab(w, cy0, -d), cab(w, cy0, d), cab(-w, cy0, d)];
  const t = [cab(-w * 0.85, cy1, -d * 0.8), cab(w * 0.85, cy1, -d * 0.8), cab(w * 0.85, cy1, d * 0.7), cab(-w * 0.85, cy1, d * 0.7)];
  for (let k = 0; k < 4; k++) { const k1 = (k + 1) % 4; m.quad(b[k1], b[k], t[k], t[k1], K.panel, 0.92, [1.2, 0.8]); }
  m.quad(t[3], t[2], t[1], t[0], K.panel, 1, [1.2, 1]);
  for (const sx of [-1, 1]) {
    const f = 0.02, cx = sx * 0.2, z = d * 0.75 + f;
    m.quad(V(cx - 0.11, 1.82, z), V(cx + 0.11, 1.82, z), V(cx + 0.1, 1.98, z - 0.03), V(cx - 0.1, 1.98, z - 0.03), K.dark, 0.35);
  }
  // A dish on a short mast, tilted up toward the sky.
  m.tube(V(0.3, cy1, -0.2), V(0.3, 2.35, -0.2), 0.03, 0.03, 6, K.panel, 0.9);
  const dish: [number, number][] = [[0, 0], [0.1, 0.01], [0.2, 0.035], [0.28, 0.07]];
  const g0 = m.count;
  m.lathe(dish, 14, K.white, 1, -1);
  // Turn the dish (its points just added) to face up and away, and move it onto the mast.
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.6, 0.4, 0)), pv = V(), nv = V();
  for (let i = g0; i < m.count; i++) {
    pv.set(m.p[3 * i], m.p[3 * i + 1], m.p[3 * i + 2]).applyQuaternion(q).add(V(0.3, 2.37, -0.2));
    nv.set(m.n[3 * i], m.n[3 * i + 1], m.n[3 * i + 2]).applyQuaternion(q);
    m.p.splice(3 * i, 3, pv.x, pv.y, pv.z); m.n.splice(3 * i, 3, nv.x, nv.y, nv.z);
  }
  // The engine bell under the stage.
  m.lathe([[0.36, 0.42], [0.3, 0.55], [0.2, 0.72], [0.14, y0]], 12, K.dark, 0.55);
  // Legs: a main strut from the stage's corner out and down to a round footpad, and a brace.
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4, cx = Math.cos(a), cz = Math.sin(a);
    const top = V(cx * 0.72, 1.35, cz * 0.72), foot = V(cx * 1.38, 0.12, cz * 1.38), mid = V(cx * 0.78, y0, cz * 0.78);
    m.tube(top, foot, 0.055, 0.045, 6, K.panel, 0.95);
    m.tube(mid, foot.clone().lerp(top, 0.35), 0.03, 0.03, 5, K.panel, 0.9);
    m.lathe([[0, 0.12], [0.18, 0.1], [0.24, 0.05], [0.25, 0.0]], 10, K.panel, 0.85, -1);
    const f0 = m.count - 4 * 11;
    for (let i = f0; i < m.count; i++) { m.p[3 * i] += foot.x; m.p[3 * i + 2] += foot.z; }
  }
  return m.build();
}

/**
 * A dish antenna about 3.2 high: three splayed legs, a mast, a white dish facing up and out with a feed on three struts,
 * and a foil-wrapped box at the foot.
 */
function antenna(): THREE.BufferGeometry {
  const m = new Mesher(), K = KIT;
  for (let k = 0; k < 3; k++) {
    const a = k / 3 * Math.PI * 2 + 0.3;
    m.tube(V(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55), V(0, 1.0, 0), 0.035, 0.03, 5, K.panel, 0.9);
  }
  m.tube(V(0, 0.2, 0), V(0, 2.45, 0), 0.05, 0.045, 7, K.white, 0.95);
  // The box at the foot, wrapped in gold foil, and a dark top.
  const bx = 0.38, bz = 0.2, by = 0.32, cx = 0.15, cz = 0.42;
  const P = (x: number, y: number, z: number) => V(cx + x, y, cz + z);
  m.quad(P(-bx / 2, 0, bz / 2), P(bx / 2, 0, bz / 2), P(bx / 2, by, bz / 2), P(-bx / 2, by, bz / 2), K.gold, 0.95, [0.6, 0.5]);
  m.quad(P(bx / 2, 0, -bz / 2), P(-bx / 2, 0, -bz / 2), P(-bx / 2, by, -bz / 2), P(bx / 2, by, -bz / 2), K.gold, 0.9, [0.6, 0.5]);
  m.quad(P(bx / 2, 0, bz / 2), P(bx / 2, 0, -bz / 2), P(bx / 2, by, -bz / 2), P(bx / 2, by, bz / 2), K.gold, 0.9, [0.4, 0.5]);
  m.quad(P(-bx / 2, 0, -bz / 2), P(-bx / 2, 0, bz / 2), P(-bx / 2, by, bz / 2), P(-bx / 2, by, -bz / 2), K.gold, 0.9, [0.4, 0.5]);
  m.quad(P(-bx / 2, by, bz / 2), P(bx / 2, by, bz / 2), P(bx / 2, by, -bz / 2), P(-bx / 2, by, -bz / 2), K.dark, 0.8, [0.6, 0.4]);
  // The dish: a shallow bowl, both sides (white inside, grey ribs behind), turned to face up and toward +z.
  const prof: [number, number][] = [[0, 0], [0.25, 0.02], [0.5, 0.075], [0.7, 0.15], [0.82, 0.21]];
  const g0 = m.count;
  m.lathe(prof, 20, K.white, 1, -1);                                                     // the white inside, facing up
  m.lathe(prof.map(([r, y]) => [r, y - 0.015] as [number, number]), 20, K.panel, 0.75);  // the grey back, facing down
  // The feed: three struts from the rim to a small cylinder over the middle.
  const feed = V(0, 0.62, 0);
  for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; m.tube(V(Math.cos(a) * 0.78, 0.2, Math.sin(a) * 0.78), feed, 0.012, 0.012, 4, K.panel, 0.9); }
  m.tube(V(0, 0.5, 0), V(0, 0.68, 0), 0.05, 0.035, 6, K.dark, 0.7, true);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.75, 0, 0)), pv = V(), nv = V(), at = V(0, 2.5, 0.1);
  for (let i = g0; i < m.count; i++) {
    pv.set(m.p[3 * i], m.p[3 * i + 1], m.p[3 * i + 2]).applyQuaternion(q).add(at);
    nv.set(m.n[3 * i], m.n[3 * i + 1], m.n[3 * i + 2]).applyQuaternion(q);
    m.p[3 * i] = pv.x; m.p[3 * i + 1] = pv.y; m.p[3 * i + 2] = pv.z; m.n[3 * i] = nv.x; m.n[3 * i + 1] = nv.y; m.n[3 * i + 2] = nv.z;
  }
  return m.build();
}

/** The realistic models of the Moon's kinds, by kind id (src/core/scenery.ts). */
export const MOON_PROPS: Record<string, () => THREE.BufferGeometry> = { crater, boulder, pebbles, lander, antenna };

/** Which photo each kind wears: the ground's regolith (laid on by world position), the rock photo, or the kit. */
export const MOON_PROP_MAP: Record<string, 'ground' | 'rock' | 'kit'> = { crater: 'ground', boulder: 'rock', pebbles: 'rock', lander: 'kit', antenna: 'kit' };

/**
 * The craters' material: the regolith photo laid on from above by world position, at the ground's own size
 * (MOON_GROUND.regolith), so it matches the ground under and round it; the crater's own shape and colors do the rest.
 */
export function craterMaterial(regolith: { value: THREE.Texture | null }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, metalness: 0 });
  m.userData.keep = true;
  m.onBeforeCompile = shader => {
    shader.uniforms.moonRegolith = regolith;
    shader.vertexShader = 'varying vec3 vMoonW;\n' + shader.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
      #ifdef USE_INSTANCING
      vMoonW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      #else
      vMoonW = (modelMatrix * vec4(transformed, 1.0)).xyz;
      #endif`);
    shader.fragmentShader = `uniform sampler2D moonRegolith; varying vec3 vMoonW;\n#define MOON_REG ${(1 / MOON_GROUND.regolith).toFixed(5)}\n` +
      shader.fragmentShader.replace('#include <map_fragment>', `diffuseColor.rgb *= texture2D(moonRegolith, vMoonW.xz * MOON_REG).rgb * ${MOON_GROUND.gain.regolith.toFixed(3)};`);
  };
  m.customProgramCacheKey = () => 'moonCrater';
  return m;
}

/** The materials of the other kinds: the rock photo (boulders, small rocks) or the kit (lander, antenna). */
export function propMaterial(kind: string, map: THREE.Texture | null): THREE.MeshStandardMaterial {
  const which = MOON_PROP_MAP[kind];
  const m = new THREE.MeshStandardMaterial({
    map, vertexColors: true,
    roughness: which === 'kit' ? 0.55 : 0.95, metalness: which === 'kit' ? 0.25 : 0,
  });
  m.userData.keep = true;
  return m;
}
