import * as THREE from 'three';

/**
 * The realistic Meadow's props (Nice and Best): trees, pines, bushes, flower patches, rocks, hay bales and fences built
 * in code, textured from one atlas of CC0 photos (tools/meadow/build.py) or, for rocks, the ground's rock photo. Each
 * kind is one geometry (here) and one material (src/real/meadow.ts), drawn instanced like the faceted props it replaces, and
 * sized to the same kind's height and footprint (src/core/scenery.ts), so placing and hiding work as before.
 *
 * Foliage is cards (flat quads) with a picture of a leafy twig, cut out by alpha test (never blended): a crown is about a
 * hundred cards round an ellipsoid. Their normals point out from the crown's middle, so a crown is lit like one soft
 * ball, not card by card; the material keeps that normal on both faces (src/real/meadow.ts). A darker color toward a crown's
 * inside and underside stands in for the shade within it.
 */

/**
 * Where each picture is in the props' atlas (pixels, from the top left of the 1024 square, public/meadow/props.webp):
 * bark strips, leafy twigs, fir branches, a leafy clump for bushes, a grass tuft, flowers, straw, a bale's end and
 * weathered wood. Must match tools/meadow/build.py.
 */
export const ATLAS = {
  size: 1024,
  bark: [0, 0, 128, 1024], pineBark: [128, 0, 128, 1024],
  leaves: [[256, 0, 256, 256], [512, 0, 256, 256], [768, 0, 256, 256], [256, 256, 256, 256]],
  fir: [[512, 256, 256, 256], [768, 256, 256, 256]],
  bush: [256, 512, 256, 256], tuft: [512, 512, 256, 256], flowers: [[768, 512, 128, 256], [896, 512, 128, 256]],
  straw: [256, 768, 256, 256], baleEnd: [512, 768, 256, 256], wood: [768, 768, 256, 256],
} as const;

/** A small seeded random source (mulberry32), so every tree of a kind is the same model on every device. */
export function random(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export type Rect = readonly [number, number, number, number];
/** A point in an atlas rectangle (fx, fy from its top left, 0 to 1) as a texture coordinate, kept 2 pixels inside. */
function uvIn(r: Rect, fx: number, fy: number): [number, number] {
  const S = ATLAS.size, x = r[0] + 2 + fx * (r[2] - 4), y = r[1] + 2 + fy * (r[3] - 4);
  return [x / S, 1 - y / S];
}

/** A whole atlas square, corner by corner from its top left. */
const SQUARE = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;
/**
 * Each foliage picture's outline in its atlas square (from the top left, 0 to 1): a convex polygon of at most 8 corners
 * round every pixel the alpha test keeps, 5 pixels out (so the blurrier small mipmaps are not cut), clipped to the
 * square. Measured from public/meadow/props.webp by tools/meadow/outlines.py. A card is drawn as this polygon, not the
 * whole square: the pictures fill only a quarter to a third of their squares, and the graphics chip runs the material
 * for every pixel a card covers, kept or cut out (in the main picture and in the shadow map). The leaf and branch
 * polygons cover 0.39 to 0.51 of the square (flowers and the tuft 0.58 to 0.8), so a leafy card costs under half what
 * it did, with the same picture.
 */
const HULL = {
  leaves0: [[0.849, 0.395], [0.907, 0.644], [0.728, 0.947], [0.541, 1], [0.402, 1], [0.141, 0.857], [0, 0.64], [0, 0.438]],
  leaves1: [[0.0781, 0.465], [0.996, 0.293], [0.996, 0.899], [0.545, 1], [0.398, 1], [0, 0.638], [0, 0.567]],
  leaves2: [[0.724, 0.337], [0.89, 0.646], [0.901, 0.726], [0.676, 1], [0.459, 1], [0.206, 0.929], [0, 0.723], [0, 0.534]],
  leaves3: [[0.459, 0.311], [0.82, 0.422], [1, 0.53], [1, 0.707], [0.707, 1], [0.194, 1], [0.0879, 0.682]],
  fir0: [[0.46, 0.232], [0.805, 0.305], [1, 0.379], [1, 0.762], [0.258, 0.762], [0, 0.544], [0, 0.444]],
  fir1: [[0.221, 0.238], [0.696, 0.271], [0.995, 0.401], [1, 0.457], [1, 0.681], [0.372, 0.753], [0, 0.556], [0, 0.454]],
  bush: [[0.145, 0.414], [0.425, 0.352], [1, 0.598], [1, 0.814], [0.582, 1], [0.377, 1], [0.0622, 0.768]],
  tuft: [[0.844, 0.0175], [0.844, 0.207], [0.664, 1], [0.319, 1], [0.0265, 0.0403]],
  flowers0: [[1, 0.566], [0.886, 1], [0.151, 1], [0, 0.432], [0, 0], [0.168, 0], [1, 0.321]],
  flowers1: [[0.133, 0.302], [1, 0.189], [1, 0.71], [0.94, 1], [0.133, 1]],
} as const;
export const OUTLINES = new Map<Rect, readonly (readonly [number, number])[]>([
  [ATLAS.leaves[0], HULL.leaves0], [ATLAS.leaves[1], HULL.leaves1], [ATLAS.leaves[2], HULL.leaves2], [ATLAS.leaves[3], HULL.leaves3],
  [ATLAS.fir[0], HULL.fir0], [ATLAS.fir[1], HULL.fir1], [ATLAS.bush, HULL.bush], [ATLAS.tuft, HULL.tuft],
  [ATLAS.flowers[0], HULL.flowers0], [ATLAS.flowers[1], HULL.flowers1],
]);

/** Collects triangles: position, normal, texture coordinate and a shade (gray) per corner. */
export class Mesher {
  /** `size` and `outlines`: the atlas the cards and tubes are textured from (the Meadow's by default). */
  constructor(private size: number = ATLAS.size, private outlines: ReadonlyMap<Rect, readonly (readonly [number, number])[]> = OUTLINES) {}
  /** A point in an atlas rectangle (fx, fy from its top left, 0 to 1) as a texture coordinate, kept 2 pixels inside. */
  uvIn(r: Rect, fx: number, fy: number): [number, number] {
    const S = this.size, x = r[0] + 2 + fx * (r[2] - 4), y = r[1] + 2 + fy * (r[3] - 4);
    return [x / S, 1 - y / S];
  }
  p: number[] = []; n: number[] = []; uv: number[] = []; c: number[] = [];
  vert(p: THREE.Vector3, n: THREE.Vector3, uv: [number, number], shade: number) {
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.uv.push(uv[0], uv[1]); this.c.push(shade, shade, shade);
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }
  idx: number[] = [];
  get count() { return this.p.length / 3; }
  /**
   * A card: a quad centered at `at`, `w` wide along `right` and `h` high along `up`, showing atlas rectangle `r` (its top
   * edge along +up). `base` moves the card so the rectangle's bottom (0) or middle (0.5) is at `at`.
   */
  card(at: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3, w: number, h: number, r: Rect, normal: THREE.Vector3, shade: number, base = 0.5, flipU = false) {
    const i = this.count, v = new THREE.Vector3(), outline = this.outline(r);
    for (const [hx, hy] of outline) {
      const fx = hx, fy = 1 - hy;
      v.copy(at).addScaledVector(right, (fx - 0.5) * w).addScaledVector(up, (fy - base) * h);
      this.vert(v, normal, this.uvIn(r, flipU ? 1 - fx : fx, 1 - fy), shade * (0.82 + 0.18 * fy));
    }
    for (let k = 1; k < outline.length - 1; k++) this.tri(i, i + k, i + k + 1);
  }
  /** Full cards (the whole atlas square, as the trial first had them) instead of each picture's outline: for the Scenery parts measurement only. */
  full = fullCards;
  /** The card's corners, from the top left of its atlas rectangle (0 to 1): the picture's outline, or the whole square. */
  outline(r: Rect): readonly (readonly [number, number])[] { return (!this.full && this.outlines.get(r)) || SQUARE; }
  /** A tube along `path` with a radius at each point, `seg` sides, its bark from atlas rectangle `r` (around: across it; along: `v0` to `v1` down it). */
  tube(path: THREE.Vector3[], radius: number[], seg: number, r: Rect, v0: number, v1: number, shade: (k: number) => number, cap = false) {
    const start = this.count, t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), nn = new THREE.Vector3();
    let len = 0; const at = [0];
    for (let k = 1; k < path.length; k++) { len += path[k].distanceTo(path[k - 1]); at.push(len); }
    for (let k = 0; k < path.length; k++) {
      t.subVectors(path[Math.min(path.length - 1, k + 1)], path[Math.max(0, k - 1)]).normalize();
      a.crossVectors(Math.abs(t.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up, t).normalize(); b.crossVectors(t, a);
      for (let s = 0; s <= seg; s++) {
        const ang = s / seg * Math.PI * 2;
        nn.copy(a).multiplyScalar(Math.cos(ang)).addScaledVector(b, Math.sin(ang));
        v.copy(path[k]).addScaledVector(nn, radius[k]);
        this.vert(v, nn, this.uvIn(r, s / seg, v0 + (v1 - v0) * (at[k] / len)), shade(at[k] / len));
      }
    }
    for (let k = 0; k < path.length - 1; k++) for (let s = 0; s < seg; s++) {
      const i0 = start + k * (seg + 1) + s, i1 = i0 + seg + 1;
      this.tri(i0, i0 + 1, i1); this.tri(i0 + 1, i1 + 1, i1);
    }
    if (cap) {
      const end = path[path.length - 1], c = this.count;
      this.vert(end, t, this.uvIn(r, 0.5, v1), shade(1));
      const last = start + (path.length - 1) * (seg + 1);
      for (let s = 0; s < seg; s++) this.tri(last + s, last + s + 1, c);
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** A random direction on the unit sphere. */
export function onSphere(rnd: () => number, out = V()) {
  const z = rnd() * 2 - 1, a = rnd() * Math.PI * 2, s = Math.sqrt(1 - z * z);
  return out.set(Math.cos(a) * s, z, Math.sin(a) * s);
}
/** Two unit vectors at right angles to `n` and to each other. */
function frame(n: THREE.Vector3, roll: number) {
  const a = V().crossVectors(Math.abs(n.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0), n).normalize(), b = V().crossVectors(n, a);
  return [a.clone().multiplyScalar(Math.cos(roll)).addScaledVector(b, Math.sin(roll)), b.multiplyScalar(Math.cos(roll)).addScaledVector(a, -Math.sin(roll))];
}

/**
 * A crown of leafy cards round an ellipsoid (center `c`, radii `R`): `n` cards of about `size`, from the atlas `cells`.
 * Cards stand with their twig toward the crown's middle, turned every way; shading darker inside and below.
 */
export function crown(m: Mesher, rnd: () => number, c: THREE.Vector3, R: THREE.Vector3, n: number, size: number, cells: readonly Rect[], lowest = -0.75) {
  const cards: { at: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3; s: number; cell: Rect; nrm: THREE.Vector3; shade: number; flip: boolean; first: number }[] = [];
  for (let k = 0; k < n; k++) {
    const d = onSphere(rnd, V());
    if (d.y < lowest) d.y = lowest + (d.y - lowest) * 0.2;
    d.normalize();
    const rf = 0.55 + 0.45 * Math.sqrt(rnd());
    const at = V(c.x + d.x * R.x * rf, c.y + d.y * R.y * rf, c.z + d.z * R.z * rf);
    // The card's up leans outward (its twig toward the middle), its face turned at random about that.
    const up = d.clone().multiplyScalar(0.75).add(onSphere(rnd, V()).multiplyScalar(0.55)).add(V(0, 0.35, 0)).normalize();
    const [right] = frame(up, rnd() * Math.PI * 2);
    const nrm = V(d.x, d.y * 0.8 + 0.25, d.z).normalize();
    const s = size * (0.8 + 0.4 * rnd()), shade = 0.5 + 0.38 * rf + 0.17 * (d.y * 0.5 + 0.5);
    cards.push({ at, right, up, s, cell: cells[k % cells.length], nrm, shade: Math.min(1, shade), flip: rnd() < 0.5, first: d.y + rf });
  }
  // Outer and upper cards first: the camera (and the sun) look down on crowns, so the cards drawn first are mostly the
  // ones in front, and the graphics chip can skip much of what lies behind them. The picture is the same.
  cards.sort((a, b) => b.first - a.first);
  for (const q of cards) m.card(q.at, q.right, q.up, q.s, q.s, q.cell, q.nrm, q.shade, 0.35, q.flip);
}

/** A broadleaf tree about 3.6 high, crown about 1.3 round: a leaning trunk, four or five limbs, about 100 leafy cards. */
function tree(seed = 11): THREE.BufferGeometry {
  const rnd = random(seed), m = new Mesher();
  const lean = V(0.08, 0, -0.05), top = V(0, 1.75, 0).add(lean);
  const trunk = [V(0, -0.05, 0), V(0.01, 0.5, 0), lean.clone().multiplyScalar(0.5).setY(1.1), top];
  m.tube(trunk, [0.2, 0.16, 0.14, 0.11], 7, ATLAS.bark, 0, 0.55, k => 0.7 + 0.25 * k);
  const c = V(0.05, 2.5, -0.03), R = V(1.3, 1.02, 1.3);
  // Limbs from the top of the trunk out into the crown.
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * Math.PI * 2 + rnd() * 0.6, out = V(Math.cos(a), 0.55 + rnd() * 0.5, Math.sin(a)).normalize();
    const from = trunk[2].clone().lerp(top, 0.3 + 0.5 * rnd()), mid = from.clone().addScaledVector(out, 0.55).add(V(0, 0.15, 0)), end = c.clone().add(V(out.x * R.x * 0.8, (out.y - 0.4) * R.y, out.z * R.z * 0.8));
    m.tube([from, mid, end], [0.075, 0.05, 0.02], 4, ATLAS.bark, 0.55, 0.8, () => 0.75);
  }
  crown(m, rnd, c, R, 104, 1.05, ATLAS.leaves, -0.55);
  return m.build();
}

/** A fir about 4.4 high and 1.1 round: a thin trunk to the tip and drooping branches in whorls, smaller up the tree. */
function pine(seed = 23): THREE.BufferGeometry {
  const rnd = random(seed), m = new Mesher(), H = 4.4;
  m.tube([V(0, -0.05, 0), V(0, 1.4, 0), V(0, 3, 0), V(0, H - 0.15, 0)], [0.15, 0.11, 0.07, 0.02], 6, ATLAS.pineBark, 0, 0.9, k => 0.6 + 0.3 * k);
  const levels = 9, out = V(), right = V(), up = V(), at = V(), nrm = V(), whorls: (() => void)[] = [];
  for (let l = 0; l < levels; l++) {
    const f = l / (levels - 1), y = 0.6 + f * (H - 1.05), len = 1.22 * (1 - f) + 0.28, per = l > levels - 3 ? 4 : 6;
    for (let k = 0; k < per; k++) {
      const a = (k + (l % 2) * 0.5) / per * Math.PI * 2 + rnd() * 0.5, droop = 0.25 + 0.2 * rnd() - f * 0.15;
      const ay = y + rnd() * 0.12, shade = 0.55 + 0.45 * f + 0.1 * rnd(), cell = ATLAS.fir[(l + k) % 2];
      // Kept to draw top whorls first (see crown): the same branches, drawn from the top down.
      whorls.push(() => {
        out.set(Math.cos(a) * Math.cos(droop), -Math.sin(droop), Math.sin(a) * Math.cos(droop));
        at.set(0, ay, 0);
        // Lying flat: the card's width across the branch, roughly level. Standing: the same branch seen from the side.
        right.crossVectors(V(0, 1, 0), out).normalize();
        up.crossVectors(out, right).normalize();
        nrm.copy(up).multiplyScalar(0.7).addScaledVector(out, 0.6).normalize();
        cardAlong(m, at, out, right, len, len * 0.62, cell, nrm, shade);
        cardAlong(m, at, out, up, len * 0.92, len * 0.42, cell, nrm, shade * 0.92);
      });
    }
  }
  // The tip: two crossed small branches standing up; then the whorls, top first.
  for (const a of [0, Math.PI / 2]) {
    out.set(0, 1, 0); right.set(Math.cos(a), 0, Math.sin(a));
    cardAlong(m, V(0, H - 0.55, 0), out, right, 0.6, 0.38, ATLAS.fir[0], V(Math.cos(a + 1.57), 0.5, Math.sin(a + 1.57)).normalize(), 1);
  }
  for (let k = whorls.length - 1; k >= 0; k--) whorls[k]();
  return m.build();
}
/** A card whose left edge (the atlas rectangle's left, a branch's trunk end) is at `at`, reaching `len` along `along`, `w` wide along `side`. */
export function cardAlong(m: Mesher, at: THREE.Vector3, along: THREE.Vector3, side: THREE.Vector3, len: number, w: number, r: Rect, normal: THREE.Vector3, shade: number) {
  const i = m.count, v = V(), outline = m.outline(r);
  for (const [fx, fy] of outline) {
    v.copy(at).addScaledVector(along, fx * len).addScaledVector(side, (fy - 0.5) * w);
    m.vert(v, normal, m.uvIn(r, fx, fy), shade * (0.8 + 0.2 * fx));
  }
  for (let k = 1; k < outline.length - 1; k++) m.tri(i, i + k, i + k + 1);
}

/** A bush about 0.9 high and 0.8 round: a mound of leafy cards. */
function bush(seed = 5): THREE.BufferGeometry {
  const rnd = random(seed), m = new Mesher();
  crown(m, rnd, V(0, 0.42, 0), V(0.78, 0.5, 0.78), 30, 0.72, [ATLAS.bush], -0.3);
  return m.build();
}

/** A patch of grass tufts and wild flowers, about 0.45 high and 0.9 round (it lies along the ground). */
function flowers(seed = 9): THREE.BufferGeometry {
  const rnd = random(seed), m = new Mesher(), at = V(), right = V(), up = V(0, 1, 0), n = V(0, 1, 0);
  for (let k = 0; k < 20; k++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 0.75, yaw = rnd() * Math.PI;
    at.set(Math.cos(a) * d, -0.02, Math.sin(a) * d); right.set(Math.cos(yaw), 0, Math.sin(yaw));
    const flower = k % 3 !== 0, h = flower ? 0.42 + rnd() * 0.14 : 0.26 + rnd() * 0.14;
    m.card(at, right, up, flower ? h * 0.75 : h * 1.1, h, flower ? ATLAS.flowers[k % 2] : ATLAS.tuft, n, 0.75 + 0.25 * rnd(), 0);
  }
  return m.build();
}

/** A rock about 0.8 high and 0.8 round, and a smaller one beside it: lumpy, flattened, its texture from the ground's rock photo. */
function rock(seed = 3): THREE.BufferGeometry {
  const rnd = random(seed), parts: THREE.BufferGeometry[] = [];
  for (const [r, x, z, sq, detail] of [[0.62, 0, 0, 0.72, 2], [0.32, 0.62, 0.28, 0.8, 1]] as const) {
    const g = new THREE.IcosahedronGeometry(1, detail), p = g.getAttribute('position'), v = V();
    const bumps = [0, 1, 2, 3, 4].map(() => ({ d: onSphere(rnd, V()), k: 0.12 + rnd() * 0.18 }));
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      let s = 1;
      for (const b of bumps) s += b.k * Math.max(0, v.dot(b.d)) ** 3 - 0.05;
      s += (rnd() - 0.5) * 0.04;
      v.multiplyScalar(s * r);
      v.y = Math.max(v.y * sq, -0.08 * r);
      p.setXYZ(i, v.x + x, v.y + r * sq * 0.62, v.z + z);
    }
    parts.push(g);
  }
  // Each triangle textured from the side it faces most (a box projection), shaded darker low down.
  const m = new Mesher(), a = V(), b = V(), c = V(), fn = V();
  for (const g of parts) {
    const p = g.getAttribute('position'), idx = g.index;
    const tris = idx ? idx.count / 3 : p.count / 3, get = (k: number) => (idx ? idx.getX(k) : k);
    const vn = g.clone(); vn.computeVertexNormals(); const nn = vn.getAttribute('normal');
    for (let t = 0; t < tris; t++) {
      a.fromBufferAttribute(p, get(3 * t)); b.fromBufferAttribute(p, get(3 * t + 1)); c.fromBufferAttribute(p, get(3 * t + 2));
      fn.subVectors(c, b).cross(V().subVectors(a, b)).normalize();
      const ax = Math.abs(fn.x), ay = Math.abs(fn.y), az = Math.abs(fn.z);
      const i0 = m.count;
      for (const [q, k] of [[a, 0], [b, 1], [c, 2]] as const) {
        const uv: [number, number] = ay >= ax && ay >= az ? [q.x * 0.7, q.z * 0.7] : ax >= az ? [q.z * 0.7, q.y * 0.7] : [q.x * 0.7, q.y * 0.7];
        const n = V().fromBufferAttribute(nn, get(3 * t + k));
        m.vert(q, n, uv, 0.62 + 0.38 * Math.min(1, q.y / 0.5));
      }
      m.tri(i0, i0 + 1, i0 + 2);
    }
    vn.dispose(); g.dispose();
  }
  return m.build();
}

/** A round hay bale lying on its side, about 1 high and 1.15 long, wrapped straw with spiral ends. */
function hay(): THREE.BufferGeometry {
  const m = new Mesher(), seg = 18, r = 0.5, L = 1.15, v = V(), n = V();
  for (let s = 0; s <= seg; s++) {
    const a = s / seg * Math.PI * 2, cy = Math.cos(a), cz = Math.sin(a);
    for (const [fx, x] of [[0, -L / 2], [0.5, 0], [1, L / 2]] as const) {
      const bulge = fx === 0.5 ? 1.03 : 0.97;
      v.set(x, 0.5 + cy * r * bulge, cz * r * bulge); n.set(0, cy, cz);
      m.vert(v, n, uvIn(ATLAS.straw, s / seg, fx), 0.75 + 0.25 * (cy * 0.5 + 0.5));
    }
  }
  for (let s = 0; s < seg; s++) for (let k = 0; k < 2; k++) {
    const i = s * 3 + k, j = i + 3;
    m.tri(i, j, i + 1); m.tri(i + 1, j, j + 1);
  }
  for (const side of [-1, 1]) {
    const c = m.count;
    m.vert(V(side * L / 2 * 0.98, 0.5, 0), V(side, 0, 0), uvIn(ATLAS.baleEnd, 0.5, 0.5), 0.85);
    for (let s = 0; s <= seg; s++) {
      const a = s / seg * Math.PI * 2;
      m.vert(V(side * L / 2 * 0.97, 0.5 + Math.cos(a) * r * 0.97, Math.sin(a) * r * 0.97), V(side, 0, 0), uvIn(ATLAS.baleEnd, 0.5 + Math.sin(a) * 0.5, 0.5 - Math.cos(a) * 0.5), 0.8);
    }
    for (let s = 0; s < seg; s++) side > 0 ? m.tri(c, c + 1 + s, c + 2 + s) : m.tri(c, c + 2 + s, c + 1 + s);
  }
  return m.build();
}

/** A stretch of old wooden fence, about 4.3 long: three posts and two rails, each a box of weathered wood. */
function fence(seed = 2): THREE.BufferGeometry {
  const rnd = random(seed), m = new Mesher();
  const box = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, tilt: number) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, tilt)), v = V(), size = V(sx, sy, sz), half = size.clone().multiplyScalar(0.5);
    const faces: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [
      [V(1, 0, 0), V(0, 0, -1), V(0, 1, 0)], [V(-1, 0, 0), V(0, 0, 1), V(0, 1, 0)], [V(0, 1, 0), V(1, 0, 0), V(0, 0, -1)],
      [V(0, -1, 0), V(1, 0, 0), V(0, 0, 1)], [V(0, 0, 1), V(1, 0, 0), V(0, 1, 0)], [V(0, 0, -1), V(-1, 0, 0), V(0, 1, 0)]];
    for (const [f, r, u] of faces) {
      const i = m.count, nn = f.clone().applyQuaternion(q), rs = V().multiplyVectors(r, size), us = V().multiplyVectors(u, size);
      // The grain runs along the face's longer side; the picture's strip is a fifth of the wood rectangle across it.
      const grainUp = us.length() >= rs.length(), off = rnd() * 0.8;
      for (const [fx, fy] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
        v.multiplyVectors(f, half).addScaledVector(rs, fx - 0.5).addScaledVector(us, fy - 0.5).applyQuaternion(q).add(V(cx, cy, cz));
        m.vert(v, nn, uvIn(ATLAS.wood, off + (grainUp ? fx : fy) * 0.2, grainUp ? fy : fx), 0.75 + 0.25 * Math.max(0, nn.y));
      }
      m.tri(i, i + 1, i + 2); m.tri(i, i + 2, i + 3);
    }
  };
  for (const x of [-2, 0, 2]) box(x + (rnd() - 0.5) * 0.08, 0.44, 0, 0.13, 1.0, 0.13, (rnd() - 0.5) * 0.08);
  box(0, 0.42, 0.09, 4.4, 0.12, 0.06, 0.01);
  box(0, 0.76, 0.09, 4.4, 0.12, 0.06, -0.012);
  return m.build();
}

/** The realistic models of Meadow's kinds, by kind id (src/core/scenery.ts). */
export const PLANTS: Record<string, () => THREE.BufferGeometry> = { tree, pine, bush, flowers, rock, hay, fence };

let fullCards = false;
/** A kind's model with whole square cards, as the trial first drew them (only for the Scenery parts measurement, to show what the outlines save). */
export function fullCardPlant(kind: string): THREE.BufferGeometry {
  fullCards = true;
  try { return PLANTS[kind](); } finally { fullCards = false; }
}

/**
 * Solid stand-ins for the trees' shadows at Nice (scenery3d.ts draws them only into the shadow map): the broadleaf's
 * trunk and a lumpy ball where its crown is, the fir's trunk and a cone. Their shadows are soft blobs, as today's
 * faceted trees cast, in place of the leaf-by-leaf shadow (kept at Best), which costs a cut-out test per pixel in the
 * shadow map for every card of every tree.
 */
export const SHADOW_STAND_INS: Record<string, () => THREE.BufferGeometry> = {
  tree: () => {
    const trunk = new THREE.CylinderGeometry(0.11, 0.18, 1.9, 6, 1, true); trunk.translate(0.04, 0.9, -0.02);
    const crown = new THREE.IcosahedronGeometry(1, 1); crown.scale(1.3, 1.05, 1.3); crown.translate(0.05, 2.5, -0.03);
    return solid([trunk, crown]);
  },
  pine: () => {
    const trunk = new THREE.CylinderGeometry(0.05, 0.14, 0.8, 6, 1, true); trunk.translate(0, 0.35, 0);
    const cone = new THREE.ConeGeometry(1.25, 3.9, 9, 1, true); cone.translate(0, 0.55 + 1.95, 0);
    return solid([trunk, cone]);
  },
};
/** Merges shapes into one (positions and normals). */
export function solid(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const p: number[] = [], idx: number[] = [];
  for (const g of parts) {
    const pos = g.getAttribute('position'), base = p.length / 3;
    for (let i = 0; i < pos.count; i++) p.push(pos.getX(i), pos.getY(i), pos.getZ(i));
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i));
    else for (let i = 0; i < pos.count; i++) idx.push(base + i);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); out.setIndex(idx); out.computeBoundingSphere();
  // Normals too, though the shadow map does not use them: the same depth shader as today's faceted trees then serves (no new shader at the swap).
  out.computeVertexNormals();
  return out;
}
/** Kinds whose material cuts the picture out by its alpha (foliage), as opposed to solid bark, straw, wood or stone. */
export const CUT_OUT = new Set(['tree', 'pine', 'bush', 'flowers']);
