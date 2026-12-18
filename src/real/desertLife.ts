import * as THREE from 'three';

/**
 * The realistic Desert's passers-by and its vulture (Nice and Best): the same figures, parts, pivots and motion as
 * life3d.ts and sky3d.ts draw today (a tumbleweed rolling, a lizard scurrying, a tortoise with a head and four legs, a
 * vulture gliding), modelled more truly and textured from one small atlas of painted pictures (tools/desert/build.py,
 * public/desert/life.webp). Each builder returns one part's geometry in the part's own frame (the figure faces +z),
 * with position, normal, uv and color (a gray shade, multiplied in). `cut` parts need a material with an alpha test.
 */

/** Must match tools/desert/layout.json's "life" (tested). */
export const DESERT_LIFE_ATLAS = {
  size: 512,
  tumble: [0, 0, 256, 256], shell: [256, 0, 256, 256], lizard: [0, 256, 256, 128], skin: [0, 384, 256, 128],
  wing: [256, 256, 256, 128], feathers: [256, 384, 256, 128],
} as const;

type Rect = readonly [number, number, number, number];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
function uvIn(r: Rect, fx: number, fy: number): [number, number] {
  const S = DESERT_LIFE_ATLAS.size, x = r[0] + 1.5 + fx * (r[2] - 3), y = r[1] + 1.5 + fy * (r[3] - 3);
  return [x / S, 1 - y / S];
}

class Mesher {
  p: number[] = []; n: number[] = []; uv: number[] = []; c: number[] = []; idx: number[] = [];
  get count() { return this.p.length / 3; }
  vert(p: THREE.Vector3, n: THREE.Vector3, uv: [number, number], shade = 1) {
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.uv.push(uv[0], uv[1]); this.c.push(shade, shade, shade);
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }
  /**
   * A tube along z from `z0` to `z1` with an elliptical section (`rx(t)`, `ry(t)` at t 0 to 1, `cy(t)` its center's
   * height), `seg` sides; the picture `r` is wrapped with its x along the tube (t, or 1 - t if `flip`) and its y round
   * it (0.5 on top). Its ends are closed by its radii going to zero, as the caller gives them. With `ta`, `tb` only
   * that stretch of it is made (t from ta to tb), and an open end there is closed by a flat cap.
   */
  tube(z0: number, z1: number, n: number, seg: number, rx: (t: number) => number, ry: (t: number) => number, cy: (t: number) => number, r: Rect, flip = false, shade = (_t: number, _up: number) => 1, x0 = 0, ta = 0, tb = 1) {
    const start = this.count, v = V(), nn = V();
    for (let i = 0; i <= n; i++) {
      const t = ta + (tb - ta) * i / n, z = z0 + (z1 - z0) * t, a = rx(t), b = ry(t), c = cy(t);
      for (let s = 0; s <= seg; s++) {
        const th = s / seg * Math.PI * 2, sx = Math.sin(th), sy = Math.cos(th);   // s 0: the top
        v.set(x0 + sx * a, c + sy * b, z); nn.set(sx * b, sy * a, 0);
        if (nn.lengthSq() < 1e-8) nn.set(0, 0.3, Math.sign(z1 - z0) * (t < 0.5 ? -1 : 1)); nn.normalize();
        this.vert(v, nn, uvIn(r, flip ? 1 - t : t, (s / seg + 0.5) % 1), shade(t, sy));
      }
    }
    for (let i = 0; i < n; i++) for (let s = 0; s < seg; s++) {
      const a = start + i * (seg + 1) + s, b = a + seg + 1;
      this.tri(a, b, a + 1); this.tri(a + 1, b, b + 1);
    }
    // Caps where a stretch ends inside the tube (a fan round the middle, facing out along it).
    for (const [t, i, out] of [[ta, 0, -1], [tb, n, 1]] as const) {
      if ((out < 0 && ta <= 0) || (out > 0 && tb >= 1)) continue;
      const z = z0 + (z1 - z0) * t, c = this.count, dir = Math.sign(z1 - z0) * out;
      this.vert(V(x0, cy(t), z), V(0, 0, dir), uvIn(r, flip ? 1 - t : t, 0.5), shade(t, 1));
      for (let s = 0; s < seg; s++) {
        const a = start + i * (seg + 1) + s;
        dir > 0 === Math.sign(z1 - z0) > 0 ? this.tri(c, a, a + 1) : this.tri(c, a + 1, a);
      }
    }
  }
  /** A flat polygon (`pts` in the plane of `right` and `up` round `at`) showing atlas rectangle `r` stretched over [-w/2, w/2] by [-h/2, h/2]; normals from `normal(p)`. */
  card(at: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3, w: number, h: number, pts: readonly (readonly [number, number])[], r: Rect, normal: (p: THREE.Vector3) => THREE.Vector3, shade = 1) {
    const i0 = this.count, v = V();
    for (const [fx, fy] of pts) {
      v.copy(at).addScaledVector(right, (fx - 0.5) * w).addScaledVector(up, (0.5 - fy) * h);
      this.vert(v, normal(v), uvIn(r, fx, fy), shade);
    }
    for (let k = 1; k < pts.length - 1; k++) this.tri(i0, i0 + k, i0 + k + 1);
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

const OCTAGON = Array.from({ length: 8 }, (_, k) => { const a = (k + 0.5) / 8 * Math.PI * 2; return [0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5] as const; });

/** A tumbleweed about 1.2 across: seven round cards of tangled stems through its middle, turned every way, each lit as part of a ball. */
function tumbleweed(): THREE.BufferGeometry {
  const m = new Mesher(), dirs = [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1), V(1, 1, 1), V(-1, 1, 1), V(1, -1, 1), V(1, 1, -1)];
  for (const [k, d] of dirs.entries()) {
    d.normalize();
    const right = V().crossVectors(Math.abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0), d).normalize(), up = V().crossVectors(d, right);
    right.applyAxisAngle(d, k * 0.7); up.applyAxisAngle(d, k * 0.7);
    m.card(V(), right, up, 1.22, 1.22, OCTAGON, DESERT_LIFE_ATLAS.tumble, p => p.clone().normalize().addScaledVector(V(0, 1, 0), 0.2).normalize());
  }
  return m.build();
}

/**
 * A desert lizard about 1.3 long nose to tail tip (as today's): a flattened body, a wedge head, a long tapering tail,
 * the hide picture wrapped along it (back up, cream belly below). Three parts, as life3d.ts's rig: the front half
 * (snout to mid trunk) and the rear half (mid trunk to tail tip), each about the trunk's joint (z 0.04, they overlap
 * there), and a leg.
 */
const LIZ_W = [[0, 0.0], [0.03, 0.035], [0.09, 0.06], [0.16, 0.055], [0.24, 0.1], [0.4, 0.12], [0.55, 0.1], [0.62, 0.06], [0.78, 0.03], [1, 0.004]];
const LIZ_H = [[0, 0.0], [0.03, 0.025], [0.09, 0.04], [0.16, 0.04], [0.24, 0.06], [0.4, 0.07], [0.55, 0.06], [0.62, 0.04], [0.78, 0.02], [1, 0.004]];
const LIZ_JOINT = 0.04;
function lizardHalf(ta: number, tb: number, n: number): THREE.BufferGeometry {
  const m = new Mesher(), r = DESERT_LIFE_ATLAS.lizard;
  const at = (tab: number[][], t: number) => { for (let i = 1; i < tab.length; i++) if (t <= tab[i][0]) { const f = (t - tab[i - 1][0]) / (tab[i][0] - tab[i - 1][0]); return tab[i - 1][1] + (tab[i][1] - tab[i - 1][1]) * f; } return tab[tab.length - 1][1]; };
  // From the snout (z 0.46) to the tail tip (z -0.85): widths and heights along it.
  m.tube(0.46, -0.85, n, 8, t => at(LIZ_W, t), t => at(LIZ_H, t), t => 0.07 - 0.03 * Math.max(0, t - 0.6), r, false, (_t, up) => 0.82 + 0.18 * (up * 0.5 + 0.5), 0, ta, tb);
  const g = m.build(); g.translate(0, 0, -LIZ_JOINT);
  return g;
}
/** The front half: snout, head and chest (to t 0.4, z -0.06). */
const lizardFront = () => lizardHalf(0, 0.4, 10);
/** The rear half: hips and tail (from t 0.3, z 0.07). */
const lizardRear = () => lizardHalf(0.3, 1, 16);
/**
 * A lizard leg for the left side (the rig mirrors it for the right), from its hip at the origin: out sideways and a
 * little up to the knee, down to the foot (sole at x 0.17, y -0.07, as the rig's), and a long-toed foot.
 */
function lizardLeg(): THREE.BufferGeometry {
  const m = new Mesher(), s = DESERT_LIFE_ATLAS.skin;
  const pts = [[V(0, 0, 0), V(0.1, 0.03, 0), 0.024], [V(0.1, 0.03, 0), V(0.165, -0.06, 0), 0.02], [V(0.155, -0.064, -0.02), V(0.19, -0.064, 0.05), 0.016]] as const;
  for (const [p, q, rad] of pts) {
    const d = V().subVectors(q, p), len = d.length(), mid = V().addVectors(p, q).multiplyScalar(0.5);
    const g = new Mesher(); g.tube(-len / 2, len / 2, 1, 5, () => rad, () => rad * 0.85, () => 0, s);
    const q4 = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), d.normalize());
    const mat = new THREE.Matrix4().compose(mid, q4, V(1, 1, 1)), nm = new THREE.Matrix3().getNormalMatrix(mat), base = m.count;
    for (let i = 0; i < g.count; i++) {
      m.vert(V(g.p[3 * i], g.p[3 * i + 1], g.p[3 * i + 2]).applyMatrix4(mat), V(g.n[3 * i], g.n[3 * i + 1], g.n[3 * i + 2]).applyMatrix3(nm).normalize(), [g.uv[2 * i], g.uv[2 * i + 1]], 0.85);
    }
    for (const k of g.idx) m.idx.push(base + k);
  }
  return m.build();
}

/** The tortoise's shell (about 1 wide and 1.2 long, as today's): a high dome of scutes seen from above, a skin-colored underside rim. */
function tortoiseShell(): THREE.BufferGeometry {
  const m = new Mesher(), sh = DESERT_LIFE_ATLAS.shell, sk = DESERT_LIFE_ATLAS.skin, rings = 7, seg = 18, start = m.count;
  const R = V(0.5, 0.44, 0.6), y0 = 0.1;
  for (let i = 0; i <= rings; i++) {
    const phi = i / rings * Math.PI / 2;                          // 0 at the rim, pi/2 on top
    // A domed shell, flatter on top than a half ball, its rim flaring a little.
    const rr = Math.cos(phi) * (1 + 0.06 * (1 - i / rings)), yy = Math.sin(phi) ** 0.8;
    for (let s = 0; s <= seg; s++) {
      const th = s / seg * Math.PI * 2, x = Math.sin(th) * rr * R.x, z = Math.cos(th) * rr * R.z, y = y0 + yy * R.y;
      const n = V(x / (R.x * R.x), (y - y0) / (R.y * R.y) + 0.3, z / (R.z * R.z)).normalize();
      // Seen from above: the picture's disc fills its square.
      m.vert(V(x, y, z), n, uvIn(sh, 0.5 + x / (R.x * 2.04), 0.5 - z / (R.z * 2.04)), 0.8 + 0.2 * (i / rings));
    }
  }
  for (let i = 0; i < rings; i++) for (let s = 0; s < seg; s++) {
    const a = start + i * (seg + 1) + s, b = a + seg + 1;
    m.tri(a, a + 1, b); m.tri(a + 1, b + 1, b);
  }
  // The underside: a flat plate just below the rim, skin colored, facing down.
  const c = m.count, down = V(0, -1, 0);
  m.vert(V(0, y0 - 0.03, 0), down, uvIn(sk, 0.5, 0.5), 0.6);
  for (let s = 0; s < seg; s++) { const th = s / seg * Math.PI * 2; m.vert(V(Math.sin(th) * R.x * 1.02, y0 - 0.02, Math.cos(th) * R.z * 1.02), down, uvIn(sk, 0.5 + Math.sin(th) * 0.45, 0.5 + Math.cos(th) * 0.45), 0.6); }
  for (let s = 0; s < seg; s++) m.tri(c, c + 1 + s, c + 1 + ((s + 1) % seg));
  return m.build();
}

/** The tortoise's head (pivot at the shell's front): a blunt scaly head on a short neck reaching forward. */
function tortoiseHead(): THREE.BufferGeometry {
  const m = new Mesher();
  m.tube(-0.12, 0.3, 8, 7, t => 0.1 * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.55) / 0.45) ** 2)) + 0.002, t => 0.095 * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.55) / 0.45) ** 2)) + 0.002,
    t => -0.02 + 0.03 * t, DESERT_LIFE_ATLAS.skin, false, (t, up) => (0.75 + 0.25 * (up * 0.5 + 0.5)) * (t > 0.85 ? 0.9 : 1));
  return m.build();
}

/** A tortoise leg (pivot at its top, hanging down 0.2): a thick scaly column, a little bent, a rounded foot. */
function tortoiseLeg(): THREE.BufferGeometry {
  const m = new Mesher(), g = new Mesher();
  g.tube(0, 0.21, 3, 6, t => 0.12 - 0.01 * t + (t > 0.85 ? 0.02 : 0), t => 0.11 - 0.01 * t, () => 0, DESERT_LIFE_ATLAS.skin, false, t => 0.8 - 0.15 * t);
  // Turned to hang down (its z along -y).
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), V(0, -1, 0.15).normalize()), mat = new THREE.Matrix4().makeRotationFromQuaternion(q);
  for (let i = 0; i < g.count; i++) m.vert(V(g.p[3 * i], g.p[3 * i + 1], g.p[3 * i + 2]).applyMatrix4(mat), V(g.n[3 * i], g.n[3 * i + 1], g.n[3 * i + 2]).applyMatrix4(mat).normalize(), [g.uv[2 * i], g.uv[2 * i + 1]], g.c[3 * i]);
  m.idx = g.idx;
  return m.build();
}

/**
 * The vulture as the sky draws it (one shape, its wings' height scaled to flap, about 1 half-span before the sky's
 * size of 2.8): two broad wings held up in a shallow V with fingered tips (a cut-out picture), a dark body, a short
 * fan of a tail and a small bare red head, flying toward +z.
 */
function vulture(): THREE.BufferGeometry {
  const m = new Mesher(), w = DESERT_LIFE_ATLAS.wing, f = DESERT_LIFE_ATLAS.feathers;
  // The wing picture's outline (from its top left): leading edge at the top, the fingers at the right.
  const outline = [[0, 0.1], [0.74, 0.15], [0.86, 0.12], [1, 0.3], [1, 0.75], [0.9, 0.95], [0.7, 0.82], [0, 0.9]] as const;
  for (const side of [-1, 1]) {
    // From the body (x 0) out to the tip (x side), rising 0.35; chord along z, 0.5 deep, leading edge forward.
    const i0 = m.count;
    for (const [fx, fy] of outline) {
      const x = side * (0.06 + fx * 0.94), y = 0.35 * fx, z = 0.28 - fy * 0.56 + (fx > 0.7 ? -(fx - 0.7) * 0.15 : 0);
      m.vert(V(x, y, z), V(-side * 0.3, 1, 0).normalize(), uvIn(w, fx, fy), 1);
    }
    for (let k = 1; k < outline.length - 1; k++) side > 0 ? m.tri(i0, i0 + k, i0 + k + 1) : m.tri(i0, i0 + k + 1, i0 + k);
  }
  // Body, neck and head along z (feathers dark; the picture's red end on the head).
  m.tube(0.42, -0.36, 8, 6, t => t < 0.12 ? 0.03 + 0.2 * t : t < 0.25 ? 0.045 + 0.3 * (t - 0.12) : 0.085 * Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.48) ** 2)) + 0.003,
    t => (t < 0.12 ? 0.03 + 0.2 * t : t < 0.25 ? 0.045 + 0.3 * (t - 0.12) : 0.075 * Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.48) ** 2)) + 0.003), () => 0, f, true);
  // Tail: a short fan behind.
  const i0 = m.count;
  for (const [x, z] of [[0, -0.3], [0.12, -0.56], [0.04, -0.6], [-0.04, -0.6], [-0.12, -0.56]] as const) m.vert(V(x, 0.01, z), V(0, 1, 0), uvIn(f, 0.2 + (x + 0.12), 0.5 + z * 0.5), 0.85);
  for (let k = 1; k < 4; k++) m.tri(i0, i0 + k + 1, i0 + k);
  return m.build();
}

/** The Desert's passers-by, part by part, in life3d.ts's RIGS order (tumbleweed: 1 part; lizard: front, rear, legs; tortoise: shell, head, legs). */
export const DESERT_LIFE: Record<string, { parts: (() => THREE.BufferGeometry)[]; cut?: boolean }> = {
  tumbleweed: { parts: [tumbleweed], cut: true },
  lizard: { parts: [lizardFront, lizardRear, lizardLeg] },
  tortoise: { parts: [tortoiseShell, tortoiseHead, tortoiseLeg] },
};
/** The sky's vulture (cut out: its fingered wing tips). */
export const DESERT_VULTURE = vulture;
