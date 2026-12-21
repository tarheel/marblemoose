import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { C, A, F, N, HAND, type Pose } from './core/dances';

/**
 * Drawing the rare dancing creatures (src/core/rare.ts decides what they do, src/core/dances.ts how they move). Unlike
 * the passers-by (src/life3d.ts: instanced rigid parts, many at once) there is at most one of these out, so each is a
 * proper jointed figure: a pelvis, spine, chest, head, arms with elbows and wrists and a choice of hand shapes, legs that
 * bend to put each foot where the move says (two-bone reach), and a tail where it has one. Every bone is one or two
 * meshes (matte, and glossy for eyes, nails and sweets), smooth shaded, colored per vertex. Original designs.
 */

/* ---------- Building blocks ---------- */

type Paint = number | ((p: THREE.Vector3, n: THREE.Vector3) => number);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const tmpC = new THREE.Color(), tmpV = V(), tmpN = V();

/** A cheap repeatable noise from a few sines: about -1..1. */
const wob = (x: number, y: number, z: number, k: number) =>
  (Math.sin(x * 2.1 * k + 1.3) * Math.sin(y * 1.7 * k + 0.4) + Math.sin(z * 2.6 * k + 2.2) * Math.sin(x * 1.3 * k - y * 0.9 * k)) * 0.5;
/** A hash of a point: 0..1, changing quickly (for fur strands and specks). */
const hash = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };

/** Colors a geometry (indexed is kept, so normals stay smooth) by `paint`, and moves it into place. */
function bit(g: THREE.BufferGeometry, paint: Paint, at: number[] = [0, 0, 0], rot: number[] = [0, 0, 0], s: number[] = [1, 1, 1]): THREE.BufferGeometry {
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  g.computeVertexNormals();
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    tmpV.fromBufferAttribute(pos, i); tmpN.fromBufferAttribute(nor, i);
    tmpC.setHex(typeof paint === 'number' ? paint : paint(tmpV, tmpN));
    col[3 * i] = tmpC.r; col[3 * i + 1] = tmpC.g; col[3 * i + 2] = tmpC.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.applyMatrix4(new THREE.Matrix4().compose(V(at[0], at[1], at[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])), V(s[0], s[1], s[2])));
  if (s[0] * s[1] * s[2] < 0 && g.index) { const ix = g.index.array as Uint16Array | Uint32Array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 2]; ix[i + 2] = t; } }
  g.computeVertexNormals();
  return g;
}
function join(parts: (THREE.BufferGeometry | null | undefined)[]): THREE.BufferGeometry | null {
  const list = parts.filter((g): g is THREE.BufferGeometry => !!g).map(g => (g.index ? g : g));
  if (!list.length) return null;
  // All indexed (sphere, capsule, lathe, cylinder and our own are), so normals stay smooth inside each piece.
  const out = mergeGeometries(list.map(g => (g.index ? g : indexed(g))))!;
  list.forEach(g => g.dispose());
  return out;
}
function indexed(g: THREE.BufferGeometry) { const n = g.getAttribute('position').count, ix = []; for (let i = 0; i < n; i++) ix.push(i); g.setIndex(ix); return g; }

/** Pushes every vertex out along its direction from `c` by `f(p, n)` (fur, lumps). */
function push(g: THREE.BufferGeometry, f: (p: THREE.Vector3, n: THREE.Vector3) => number) {
  g.computeVertexNormals();
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), p = V(), n = V();
  for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i); n.fromBufferAttribute(nor, i); const d = f(p, n); pos.setXYZ(i, p.x + n.x * d, p.y + n.y * d, p.z + n.z * d); }
  pos.needsUpdate = true;
  return g;
}
/** Merges duplicate seam vertices of a built-in geometry (so pushing it does not tear it). */
function welded(g: THREE.BufferGeometry) {
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  const pos = g.getAttribute('position'), map = new Map<string, number>(), keep: number[] = [], remap: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    let j = map.get(key);
    if (j === undefined) { j = keep.length; map.set(key, j); keep.push(i); }
    remap.push(j);
  }
  const out = new THREE.BufferGeometry(), arr = new Float32Array(keep.length * 3);
  keep.forEach((i, j) => { arr[3 * j] = pos.getX(i); arr[3 * j + 1] = pos.getY(i); arr[3 * j + 2] = pos.getZ(i); });
  out.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const src = g.index ? Array.from(g.index.array) : remap.map((_, i) => i);
  const ix: number[] = [];
  for (let i = 0; i < src.length; i += 3) { const a = remap[src[i]], b = remap[src[i + 1]], c = remap[src[i + 2]]; if (a !== b && b !== c && a !== c) ix.push(a, b, c); }
  out.setIndex(ix);
  g.dispose();
  return out;
}

/** A sphere (welded, so it can be pushed about), radii rx, ry, rz. */
const orb = (rx: number, ry = rx, rz = rx, w = 18, h = 14) => welded(new THREE.SphereGeometry(1, w, h)).scale(rx, ry, rz);
/**
 * A limb hanging from its joint at the origin down to -len, rounded at both ends, radius r0 at the top and r1 at the
 * bottom; `flat` squashes it front to back (a cookie's limbs).
 */
function limb(r0: number, r1: number, len: number, flat = 1, radial = 14, rings = 1) {
  const g = welded(new THREE.CapsuleGeometry(1, len, 6, radial, rings)), pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (y > len / 2) pos.setXYZ(i, x * r0, (y - len / 2) * r0, z * r0 * flat);
    else if (y < -len / 2) pos.setXYZ(i, x * r1, -len + (y + len / 2) * r1, z * r1 * flat);
    else { const t = (len / 2 - y) / len, r = r0 + (r1 - r0) * t; pos.setXYZ(i, x * r, -t * len, z * r * flat); }
  }
  return g;
}
/** A shape turned about y from a profile of [radius, y] points (bottom to top). */
const lathe = (pts: [number, number][], seg = 18) => welded(new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(Math.max(8, pts.length * 4)), seg));
/** A limb standing up from the origin (antennae, necks). */
const stalk = (r0: number, r1: number, len: number) => limb(r0, r1, len, 1, 8).rotateZ(Math.PI);
/** Moves a joined model up (and forward). */
const up = (g: THREE.BufferGeometry | null, y: number, z = 0) => (g ? g.translate(0, y, z) : null);
const cone = (r: number, h: number, seg = 10) => welded(new THREE.ConeGeometry(r, h, seg, 2));

/** Fur: tufted clumps pushed out, a little shorter where `smooth` says (face, palms). */
const fur = (len: number, seed: number, smooth?: (p: THREE.Vector3) => number) => (p: THREE.Vector3, n: THREE.Vector3) => {
  const k = smooth ? smooth(p) : 1;
  const clump = 0.5 + 0.5 * wob(p.x * 3 + seed, p.y * 3, p.z * 3 - seed, 2.4), strand = hash(p.x + seed, p.y, p.z);
  return len * k * (0.55 * clump + 0.45 * strand) * (0.7 + 0.3 * Math.max(0, -n.y + 0.3));
};
/**
 * Shaggy strands: thin tapering locks sprouting from a furred piece (already colored and placed), leaning out and
 * down, so its outline is tufted instead of smooth. `every`: about one lock per this many of its vertices; `len`: lock
 * length. Locks take the color under them, lighter at the tip.
 */
function locks(g: THREE.BufferGeometry, every: number, len: number, seed: number, tip = 0xffffff, droop = 1.6): THREE.BufferGeometry | null {
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), col = g.getAttribute('color');
  const out: THREE.BufferGeometry[] = [], p = V(), n = V(), d = V(), up = V(0, 1, 0), c = new THREE.Color(), t = new THREE.Color(tip);
  const q = new THREE.Quaternion();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    if (hash(p.x * 7.3 + seed, p.y * 5.1, p.z * 6.7) > 1 / every) continue;
    n.fromBufferAttribute(nor, i);
    const k = 0.6 + 0.8 * hash(p.z + seed, p.x, p.y), L = len * k;
    d.copy(n).addScaledVector(up, -droop).normalize();
    const lock = new THREE.ConeGeometry(L * 0.14, L, 3, 1, true);
    lock.translate(0, L / 2, 0);
    q.setFromUnitVectors(up, d);
    lock.applyQuaternion(q).translate(p.x - n.x * L * 0.15, p.y - n.y * L * 0.15, p.z - n.z * L * 0.15);
    c.setRGB(col.getX(i), col.getY(i), col.getZ(i));
    const base = c.getHex(), tipC = c.clone().lerp(t, 0.18).getHex();
    out.push(bit(lock, (v) => ((v.y - (p.y - n.y * L * 0.15)) * d.y + (v.x - p.x) * d.x + (v.z - p.z) * d.z > L * 0.4 ? tipC : base)));
  }
  return join(out);
}
/** A furred piece with its locks. */
const shaggy = (g: THREE.BufferGeometry, every: number, len: number, seed: number, tip?: number) => join([g, locks(g, every, len, seed, tip)]);

/** A fur color: base, shaded darker in the clumps' roots and lighter on the tips, with specks. */
const furPaint = (base: number, tip: number, seed: number) => {
  const a = new THREE.Color(base), b = new THREE.Color(tip), c = new THREE.Color();
  return (p: THREE.Vector3) => {
    const t = 0.5 + 0.5 * wob(p.x * 4 + seed, p.y * 4, p.z * 4, 2.1), s = hash(p.x * 3, p.y * 3 + seed, p.z * 3);
    return c.copy(a).lerp(b, Math.min(1, t * 0.8 + s * 0.35)).multiplyScalar(0.85 + 0.25 * s).getHex();
  };
};
const mixHex = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();

/* ---------- The skeleton ---------- */

/** Bone names; a bone's model is in its own frame (see `solve`). */
export const BONES = ['pelvis', 'belly', 'chest', 'head', 'jaw', 'uarmL', 'uarmR', 'farmL', 'farmR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR', 'tail', 'handL', 'handR'] as const;
export type Bone = (typeof BONES)[number];
const B = Object.fromEntries(BONES.map((b, i) => [b, i])) as Record<Bone, number>;

/**
 * A creature's measurements (units, at size 1). Legs: `thigh`, `shin`, and `ankle` (the ankle's height over the sole);
 * `hipW` half the distance between the hips; `belly` from the hips to the chest's joint; `chest` from there to the
 * shoulders' line, `shoulderW` half the distance between the shoulders; `neck` from the shoulders' line to the head's
 * pivot; `uarm`, `farm` the arm's two parts; `hand` its length; `tail` at the back of the pelvis (or none).
 */
export interface Build {
  thigh: number; shin: number; ankle: number; hipW: number; belly: number; chest: number; shoulderW: number; shoulderZ?: number; neck: number;
  uarm: number; farm: number; hand: number; foot: number; tail?: [number, number, number];
  /** How tall it stands, for the camera's "zoomed in" test and the sign's size. */
  h: number;
  /** Where its face's bottom is, up from the head's pivot (a held sign's top stays under it). */
  chin: number;
  /** How high its arms come up to hold a sign (src/core/dances.ts holdSign), if not the usual. */
  signRaise?: number;
}
export const legOf = (b: Build) => b.thigh + b.shin;
const standY = (b: Build) => (b.thigh + b.shin) * 0.995 + b.ankle;

const M4 = () => new THREE.Matrix4();
/** Scratch for the solver. */
const S = {
  q: new THREE.Quaternion(), q2: new THREE.Quaternion(), e: new THREE.Euler(0, 0, 0, 'YXZ'), v: V(), w: V(), u: V(), h: V(), t: V(), k: V(), pole: V(),
  x: V(), y: V(), z: V(), m: M4(), m2: M4(), one: V(1, 1, 1), down: V(0, -1, 0), pelvis: M4(), ground: M4(),
};

/** Turn a pose's [pitch, yaw, roll] into a rotation (yaw first, then pitch, then roll; roll positive tips its top to its left). */
const turn = (p: Pose, at: number, q: THREE.Quaternion) => q.setFromEuler(S.e.set(p[at], p[at + 1], -p[at + 2], 'YXZ'));

/**
 * Works out every bone's place in the creature's own frame (it stands at the origin facing +z, feet on y = 0) for
 * pose `p`, into `out` (one matrix per bone, by BONES' order). `ground(x, z)` says how far the ground is above y = 0
 * under a point of that frame (slopes), and the hands' places land in `hands` (for the sign).
 */
export function solve(b: Build, p: Pose, out: THREE.Matrix4[], ground?: (x: number, z: number) => number, hands?: [THREE.Vector3, THREE.Vector3]) {
  const L = legOf(b);
  // The whole figure's travel on the ground, and the pelvis over the feet.
  S.ground.makeTranslation(p[C.gx] * L, 0, p[C.gz] * L);
  const pel = out[B.pelvis];
  pel.compose(S.v.set(p[C.x] * L, standY(b) + p[C.y] * L, p[C.z] * L), turn(p, C.pitch, S.q), S.one).premultiply(S.ground);
  S.pelvis.copy(pel);
  // Spine: belly on the pelvis, chest on the belly, head on the chest.
  out[B.belly].compose(S.v.set(0, 0.02 * L, 0), turn(p, C.spine, S.q), S.one).premultiply(pel);
  out[B.chest].compose(S.v.set(0, b.belly, 0), turn(p, C.chest, S.q), S.one).premultiply(out[B.belly]);
  out[B.head].compose(S.v.set(0, b.chest + b.neck, (b.shoulderZ ?? 0) * 0.5), turn(p, C.head, S.q), S.one).premultiply(out[B.chest]);
  // The jaw opens with the mouth.
  out[B.jaw].compose(S.v.set(0, 0, 0), S.q.setFromAxisAngle(S.x.set(1, 0, 0), 0.45 * Math.max(0, Math.min(1, p[C.mouth]))), S.one).premultiply(out[B.head]);
  if (b.tail) out[B.tail].compose(S.v.set(0, b.tail[0], -b.tail[1]), S.q.setFromEuler(S.e.set(-0.5 + 0.1 * Math.sin(p[C.tail] * 2), p[C.tail] * 0.6, 0, 'YXZ')), S.one).premultiply(pel);
  else out[B.tail].makeScale(0, 0, 0);
  // Arms.
  for (const side of [1, -1]) {
    const at = side > 0 ? C.armL : C.armR, up = side > 0 ? B.uarmL : B.uarmR, fo = side > 0 ? B.farmL : B.farmR, ha = side > 0 ? B.handL : B.handR;
    const raise = p[at + A.raise], aim = p[at + A.aim];
    // Which way the arm points: swung up by `raise` toward `aim` (0 forward, PI/2 out to its side).
    S.w.set(side * Math.sin(raise) * Math.sin(aim), -Math.cos(raise), Math.sin(raise) * Math.cos(aim)).normalize();
    S.q.setFromUnitVectors(S.down, S.w);
    S.q2.setFromAxisAngle(S.down, side * p[at + A.twist]);
    S.q.multiply(S.q2);
    out[up].compose(S.v.set(side * b.shoulderW, b.chest, b.shoulderZ ?? 0), S.q, S.one).premultiply(out[B.chest]);
    out[fo].compose(S.v.set(0, -b.uarm, 0), S.q.setFromAxisAngle(S.x.set(1, 0, 0), -p[at + A.elbow]), S.one).premultiply(out[up]);
    out[ha].compose(S.v.set(0, -b.farm, 0), S.q.setFromAxisAngle(S.x.set(1, 0, 0), -p[at + A.wrist]), S.one).premultiply(out[fo]);
    if (hands) hands[side > 0 ? 0 : 1].set(0, -b.hand * 0.5, 0).applyMatrix4(out[ha]);
  }
  // Legs: each foot where the move puts it (over its own rest place, on the ground), the leg bending to reach.
  for (const side of [1, -1]) {
    const at = side > 0 ? C.legL : C.legR, th = side > 0 ? B.thighL : B.thighR, sh = side > 0 ? B.shinL : B.shinR, ft = side > 0 ? B.footL : B.footR;
    const fx = side * (b.hipW + p[at + F.x] * L), fz = p[at + F.z] * L;
    S.t.set(fx, b.ankle + p[at + F.y] * L, fz).applyMatrix4(S.ground);
    const g = ground ? ground(S.t.x, S.t.z) : 0;
    S.t.y += g;
    // The hip, on the pelvis.
    S.h.set(side * b.hipW, 0, 0).applyMatrix4(pel);
    // Which way the knee goes: forward (the ground frame's), turned out a little, and with the pelvis's yaw.
    const yaw = p[C.yaw] + side * (p[at + F.knee] + 0.08);
    S.pole.set(Math.sin(yaw), 0, Math.cos(yaw)).transformDirection(S.ground);
    twoBone(S.h, S.t, b.thigh, b.shin, S.pole, out[th], out[sh]);
    // The foot: flat (or toes up / pointed), turned out by its yaw, following the ground's slope a little.
    const fyaw = p[C.yaw] * 0.3 + side * p[at + F.yaw];
    S.q.setFromEuler(S.e.set(-p[at + F.toe], fyaw, 0, 'YXZ'));
    out[ft].compose(S.t, S.q, S.one);
  }
}

/** A two-bone reach from `hip` to `target`: writes the thigh's and shin's matrices (each hangs along its -y, knee toward `pole`). */
function twoBone(hip: THREE.Vector3, target: THREE.Vector3, a: number, b: number, pole: THREE.Vector3, thigh: THREE.Matrix4, shin: THREE.Matrix4) {
  const d = S.u.subVectors(target, hip), len = Math.max(0.05 * (a + b), Math.min((a + b) * 0.9995, d.length()));
  d.normalize();
  const cosA = Math.max(-1, Math.min(1, (a * a + len * len - b * b) / (2 * a * len))), sinA = Math.sqrt(1 - cosA * cosA);
  // The knee's side: the pole, less its part along the leg.
  const bend = S.k.copy(pole).addScaledVector(d, -pole.dot(d));
  if (bend.lengthSq() < 1e-8) bend.set(0, 0, 1);
  bend.normalize();
  const knee = S.w.copy(hip).addScaledVector(d, a * cosA).addScaledVector(bend, a * sinA);
  boneTo(hip, knee, bend, thigh);
  // (The shin's own "front" is the same bend side, so the kneecap faces it.)
  const ankle = S.v.copy(hip).addScaledVector(d, len);
  boneTo(knee, ankle, bend, shin);
}
/** A matrix at `from` whose -y points at `to` and whose +z faces `front` (as near as it can). */
function boneTo(from: THREE.Vector3, to: THREE.Vector3, front: THREE.Vector3, out: THREE.Matrix4) {
  const y = S.y.subVectors(from, to).normalize();
  const z = S.z.copy(front).addScaledVector(y, -front.dot(y));
  if (z.lengthSq() < 1e-8) z.set(0, 0, 1);
  z.normalize();
  const x = S.x.crossVectors(y, z);
  out.makeBasis(x, y, z).setPosition(from);
}

/* ---------- The creatures ---------- */

/** A bone's models: matte (fur, skin) and glossy (eyes, nails, sweets), each in the bone's own frame. */
type BoneModel = { matte?: THREE.BufferGeometry | null; gloss?: THREE.BufferGeometry | null };
/** A hand's shapes (by HAND), for one side. */
type HandSet = BoneModel[];
export interface Creature {
  id: string; build: Build;
  bones: Partial<Record<Exclude<Bone, 'handL' | 'handR'>, BoneModel>>;
  hands: (side: 1 | -1) => HandSet;
  /** Material settings: fur is rough; a cookie is a little shiny; an alien's skin smooth. */
  rough: number; sheen?: number;
}

/**
 * Hands: a palm and four fingers (or a mitten), and a thumb; shapes by HAND. Built for one side: the palm faces in
 * (toward the body), the thumb forward, fingers hanging down.
 */
function handSet(side: 1 | -1, o: { palm: [number, number, number]; finger: number; flen: number; color: Paint; nail?: number; fingers?: number; mitten?: boolean; fur?: number }): HandSet {
  const [pw, pl, pd] = o.palm, nf = o.fingers ?? 4;
  const shape = (s: number): BoneModel => {
    const matte: THREE.BufferGeometry[] = [], gloss: THREE.BufferGeometry[] = [];
    // Palm: a flattened rounded block, wide front to back (z), thin side to side (x).
    const palm = orb(pd, pl * 0.55, pw * 0.5, 14, 10);
    if (o.fur) push(palm, fur(o.fur, 3));
    matte.push(bit(palm, o.color, [0, -pl * 0.45, 0]));
    const curlTo = -side;                                    // fingers curl toward the palm (inward)
    const fingerCurl = s === HAND.fist || s === HAND.thumb ? [1.5, 1.6] : s === HAND.claw ? [0.5, 1.0] : s === HAND.open ? [0.05, 0.05] : s === HAND.point ? [1.5, 1.6] : [0.35, 0.45];
    if (o.mitten) {
      // A cookie's mitten: one rounded lobe; a fist is a shorter lobe.
      const short = s === HAND.fist || s === HAND.thumb || s === HAND.point;
      matte.push(bit(limb(pw * 0.42, pw * 0.38, short ? o.flen * 0.3 : o.flen, 0.55), o.color, [0, -pl * 0.85, 0], [0, 0, curlTo * (short ? 0.3 : fingerCurl[0] * 0.3)]));
    } else {
      for (let f = 0; f < nf; f++) {
        const zf = (f / (nf - 1) - 0.5) * pw * 0.78, len = o.flen * (f === 0 || f === nf - 1 ? 0.85 : 1) * (s === HAND.point && f === 0 ? 1.05 : 1);
        const c = s === HAND.point && f === nf - 1 ? [0.05, 0.05] : fingerCurl;
        const spread = (s === HAND.open || s === HAND.claw ? 0.18 : 0.04) * (f / (nf - 1) - 0.5) * 2;
        // Two segments: the first from the knuckle, the second bent further.
        const k = V(0, -pl * 0.95, zf), r = o.finger;
        const m1 = new THREE.Matrix4().compose(k, new THREE.Quaternion().setFromEuler(new THREE.Euler(spread, 0, curlTo * c[0], 'XYZ')), V(1, 1, 1));
        const seg1 = limb(r, r * 0.92, len * 0.5, 1, 8).applyMatrix4(m1);
        const tip = V(0, -len * 0.5, 0).applyMatrix4(m1);
        const m2 = new THREE.Matrix4().compose(tip, new THREE.Quaternion().setFromEuler(new THREE.Euler(spread, 0, curlTo * (c[0] + c[1]), 'XYZ')), V(1, 1, 1));
        matte.push(bit(seg1, o.color));
        matte.push(bit(limb(r * 0.92, r * 0.8, len * 0.45, 1, 8).applyMatrix4(m2), o.color));
        if (o.nail !== undefined) {
          const n = V(0, -len * 0.45, 0).applyMatrix4(m2);
          gloss.push(bit(cone(r * 0.75, r * 2.2, 8).applyMatrix4(new THREE.Matrix4().compose(n, new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI + spread, 0, curlTo * (c[0] + c[1]), 'XYZ')), V(1, 1, 1))), o.nail));
        }
      }
    }
    // Thumb: forward of the palm; up and out for a thumbs-up, tucked over the fingers for a fist, out for open.
    const thumbAng = s === HAND.thumb ? [Math.PI * 0.95, 0] : s === HAND.fist || s === HAND.point ? [0.9, curlTo * 0.9] : s === HAND.open || s === HAND.claw ? [0.7, curlTo * -0.2] : [0.4, curlTo * 0.4];
    const tr = (o.mitten ? pw * 0.22 : o.finger * 1.15), tl = o.flen * (o.mitten ? 0.55 : 0.7);
    const tm = new THREE.Matrix4().compose(V(curlTo * pd * 0.2, -pl * 0.3, pw * 0.45), new THREE.Quaternion().setFromEuler(new THREE.Euler(-thumbAng[0], 0, thumbAng[1], 'XYZ')), V(1, 1, 1));
    matte.push(bit(limb(tr, tr * 0.85, tl, o.mitten ? 0.55 : 1, 8).applyMatrix4(tm), o.color));
    if (o.nail !== undefined && !o.mitten) gloss.push(bit(cone(tr * 0.7, tr * 2, 8).applyMatrix4(tm.clone().multiply(new THREE.Matrix4().compose(V(0, -tl, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0)), V(1, 1, 1)))), o.nail));
    return { matte: join(matte), gloss: join(gloss) };
  };
  return [0, 1, 2, 3, 4, 5].map(shape);
}

/** Eyes on a face at `z` forward: whites (or none), irises, pupils, a glint. */
function eyes(o: { x: number; y: number; z: number; r: number; white?: number; iris: number; pupil?: number; squash?: number; tilt?: number }): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (const s of [1, -1]) {
    const sq = o.squash ?? 1;
    if (o.white !== undefined) out.push(bit(orb(o.r, o.r * sq, o.r * 0.7, 14, 10), o.white, [s * o.x, o.y, o.z], [0, 0, s * (o.tilt ?? 0)]));
    out.push(bit(orb(o.r * 0.62, o.r * 0.62 * sq, o.r * 0.4, 12, 8), o.iris, [s * o.x, o.y, o.z + o.r * 0.42], [0, 0, s * (o.tilt ?? 0)]));
    if (o.pupil !== undefined) out.push(bit(orb(o.r * 0.32, o.r * 0.32 * sq, o.r * 0.2, 10, 6), o.pupil, [s * o.x, o.y, o.z + o.r * 0.62]));
    out.push(bit(orb(o.r * 0.13), 0xffffff, [s * o.x + o.r * 0.22, o.y + o.r * 0.25 * sq, o.z + o.r * 0.72]));
  }
  return out;
}

/** Shaggy apes: Bigfoot and the Yeti share a body plan; colors and faces differ. */
function ape(id: 'bigfoot' | 'yeti'): Creature {
  const yeti = id === 'yeti';
  const H = yeti ? 2.65 : 2.75;
  const b: Build = yeti
    ? { thigh: 0.58, shin: 0.54, ankle: 0.1, hipW: 0.22, belly: 0.38, chest: 0.52, shoulderW: 0.44, shoulderZ: -0.02, neck: 0.04, uarm: 0.56, farm: 0.52, hand: 0.3, foot: 0.44, h: H, chin: 0.03 }
    : { thigh: 0.64, shin: 0.6, ankle: 0.1, hipW: 0.2, belly: 0.36, chest: 0.52, shoulderW: 0.44, shoulderZ: -0.04, neck: 0.03, uarm: 0.64, farm: 0.6, hand: 0.3, foot: 0.46, h: H, chin: 0.03 };
  const furA = yeti ? 0xdfe6ee : 0x33200f, furB = yeti ? 0xffffff : 0x6e4428, skin = yeti ? 0x7d93ad : 0x4a3c33, skinHi = yeti ? 0x9fb4cc : 0x66554a;
  const paint = furPaint(furA, furB, yeti ? 2 : 5), shag = yeti ? 0.09 : 0.07;
  const F = (seed: number, smooth?: (p: THREE.Vector3) => number) => fur(shag, seed, smooth);
  const nail = yeti ? 0x2c3440 : 0x1b1612, tip = yeti ? 0xffffff : 0x9a6a45;
  // Torso: a barrel chest over a pot belly, shoulders humped; fur longer on the shoulders and forearms.
  const chest = push(orb(0.47, 0.42, 0.36, 40, 30), F(1));
  const traps = push(orb(0.36, 0.2, 0.26, 28, 16), F(2));
  const belly = push(orb(0.4, 0.36, yeti ? 0.33 : 0.29, 36, 26), F(3, p => (p.z > 0.2 ? 0.5 : 1)));
  const pelvis = push(orb(0.36, 0.25, 0.3, 32, 20), F(4));
  // Head: a domed skull with a crest (Bigfoot) or round and shaggy (Yeti), a muzzle and brow, the face bare.
  const headR = 0.25, face = (p: THREE.Vector3) => (p.z > 0.12 && p.y < 0.16 && Math.abs(p.x) < 0.2 ? 0.05 : 1);
  const skull = push(orb(headR, headR * (yeti ? 1.05 : 1.15), headR * 1.02, 32, 24).translate(0, yeti ? 0.02 : 0.04, -0.02), F(5, face));
  const crest = yeti ? null : bit(push(orb(0.09, 0.14, 0.2, 12, 10), F(6)), paint, [0, 0.27, -0.06]);
  const faceSkin = bit(orb(0.17, 0.16, 0.08, 18, 12), (p) => mixHex(skin, skinHi, 0.5 + 0.5 * wob(p.x * 9, p.y * 9, 0, 1)), [0, -0.02, 0.19]);
  // (Bigfoot glowers: a heavy brow in two ridges that slope down to a knot over the nose and hood the eyes.)
  const brow = yeti ? bit(orb(0.165, 0.04, 0.075, 16, 8), skin, [0, 0.082, 0.245])
    : join([bit(orb(0.15, 0.04, 0.06, 16, 8), skin, [0, 0.085, 0.235]),
      ...[1, -1].map(s => bit(orb(0.075, 0.03, 0.05, 14, 8), skin, [s * 0.072, 0.058, 0.262], [0.25, 0, s * 0.42])),
      bit(orb(0.035, 0.03, 0.04, 10, 6), skin, [0, 0.045, 0.285])]);
  const muzzle = bit(orb(0.11, 0.075, 0.08, 16, 10), skinHi, [0, -0.07, 0.25]);
  const nose = bit(yeti ? orb(0.045, 0.03, 0.035, 10, 6) : orb(0.06, 0.032, 0.04, 12, 8), yeti ? 0x3f4f63 : 0x221812, [0, -0.025, 0.31]);
  // (Bigfoot: a wide flat nose with nostrils, cheekbones.)
  const nostrils = yeti ? [] : [1, -1].map(s => bit(orb(0.016, 0.012, 0.01, 8, 6), 0x0d0805, [s * 0.028, -0.04, 0.345]));
  const cheeks = yeti ? [] : [1, -1].map(s => bit(orb(0.05, 0.03, 0.03, 12, 8), skin, [s * 0.11, -0.02, 0.235], [0, 0, s * 0.3]));
  const ears = [1, -1].map(s => bit(orb(0.045, 0.06, 0.03, 10, 6), skin, [s * 0.22, 0.02, 0.02], [0, s * 0.4, 0]));
  const headEyes = eyes({ x: 0.068, y: yeti ? 0.03 : 0.025, z: 0.262, r: yeti ? 0.034 : 0.027, white: yeti ? 0xf2efe6 : 0xb89c6c, iris: yeti ? 0x4f8fd8 : 0x5a2e0c, pupil: 0x101010, squash: yeti ? 1 : 0.8 });
  // The jaw: lower lip and chin; the mouth's dark inside and teeth show when it opens.
  const jaw = [bit(orb(0.1, 0.045, 0.07, 14, 8), skinHi, [0, -0.13, 0.22]), bit(orb(0.085, 0.03, 0.04, 12, 6), 0x3a1518, [0, -0.11, 0.24])];
  const teeth = [-1, 1].map(s => bit(cone(0.012, 0.03, 6), 0xfbf6e8, [s * 0.045, -0.105, 0.27], [0, 0, 0]));
  // (Bigfoot: mouth corners turned down, so the closed mouth reads as a scowl, not a grin.)
  const scowl = yeti ? [] : [1, -1].map(s => bit(orb(0.032, 0.008, 0.012, 8, 6), 0x1a0c0a, [s * 0.072, -0.122, 0.27], [0, s * 0.35, -s * 0.5]));
  return {
    id, build: b, rough: 0.92,
    bones: {
      pelvis: { matte: shaggy(bit(pelvis, paint, [0, 0.05, 0]), 3, 0.098, 1, tip) },
      belly: { matte: shaggy(bit(belly, paint, [0, 0.2, 0.03]), 3, 0.083, 2, tip) },
      chest: { matte: join([shaggy(bit(chest, paint, [0, 0.24, 0]), 3, 0.098, 3, tip), shaggy(bit(traps, paint, [0, b.chest - 0.1, -0.08]), 2, 0.112, 4, tip)]) },
      head: { matte: up(join([shaggy(bit(skull, paint), 2, 0.068, 5, tip), crest, faceSkin, brow, muzzle, ...cheeks, ...ears]), 0.19, 0.07), gloss: up(join([nose, ...nostrils, ...headEyes, ...scowl]), 0.19, 0.07) },
      jaw: { matte: up(join([jaw[0]]), 0.19, 0.07), gloss: up(join([jaw[1], ...teeth]), 0.19, 0.07) },
      uarmL: { matte: shaggy(bit(push(limb(0.15, 0.12, b.uarm, 1, 22, 8), F(7)), paint), 2, 0.098, 7, tip) }, uarmR: { matte: shaggy(bit(push(limb(0.15, 0.12, b.uarm, 1, 22, 8), F(8)), paint), 2, 0.098, 8, tip) },
      farmL: { matte: shaggy(bit(push(limb(0.13, 0.1, b.farm, 1, 22, 8), F(9)), paint), 2, 0.105, 9, tip) }, farmR: { matte: shaggy(bit(push(limb(0.13, 0.1, b.farm, 1, 22, 8), F(10)), paint), 2, 0.105, 10, tip) },
      thighL: { matte: shaggy(bit(push(limb(0.19, 0.14, b.thigh, 1, 22, 8), F(11)), paint), 2, 0.098, 11, tip) }, thighR: { matte: shaggy(bit(push(limb(0.19, 0.14, b.thigh, 1, 22, 8), F(12)), paint), 2, 0.098, 12, tip) },
      shinL: { matte: shaggy(bit(push(limb(0.14, 0.11, b.shin, 1, 22, 8), F(13)), paint), 2, 0.098, 13, tip) }, shinR: { matte: shaggy(bit(push(limb(0.14, 0.11, b.shin, 1, 22, 8), F(14)), paint), 2, 0.098, 14, tip) },
      footL: { matte: apeFoot(b, skin, paint), gloss: apeToes(b, nail) }, footR: { matte: apeFoot(b, skin, paint), gloss: apeToes(b, nail) },
    },
    hands: side => handSet(side, { palm: [0.2, 0.17, 0.07], finger: 0.032, flen: 0.15, color: skin, nail }),
  };
}
/** A big flat foot: a furry top over a bare sole, long toes. */
function apeFoot(b: Build, skin: number, paint: Paint) {
  const L = b.foot;
  const top = push(orb(0.12, 0.09, L * 0.48, 14, 10), fur(0.03, 9));
  const sole = orb(0.13, 0.035, L * 0.5, 14, 8);
  const toes = [-1.5, -0.5, 0.5, 1.5].map(k => bit(orb(0.032, 0.03, 0.05, 8, 6), skin, [k * 0.052, -b.ankle + 0.03, L * 0.36 + 0.07 * (1 - Math.abs(k) / 3)]));
  return join([bit(top, paint, [0, -b.ankle + 0.08, L * 0.12]), bit(sole, skin, [0, -b.ankle + 0.03, L * 0.12]), ...toes]);
}
const apeToes = (b: Build, nail: number) => join([-1.5, -0.5, 0.5, 1.5].map(k => bit(orb(0.018, 0.01, 0.02, 6, 4), nail, [k * 0.052, -b.ankle + 0.05, b.foot * 0.36 + 0.07 * (1 - Math.abs(k) / 3) + 0.04])));

/** The classic little green man: big bald head, huge black almond eyes, a slit of a mouth, two antennae; a thin silver suit. */
function greenalien(): Creature {
  const b: Build = { thigh: 0.31, shin: 0.3, ankle: 0.05, hipW: 0.09, belly: 0.17, chest: 0.24, shoulderW: 0.15, neck: 0.08, uarm: 0.27, farm: 0.25, hand: 0.13, foot: 0.17, h: 1.65, chin: 0.02 };
  const skin = 0x79d36b, skinD = 0x4fa646, suit = 0xc8d0d8, suitD = 0x8e99a6;
  const green = (p: THREE.Vector3) => mixHex(skin, skinD, Math.max(0, Math.min(1, 0.5 - p.y * 0.8 + 0.15 * wob(p.x * 8, p.y * 8, p.z * 8, 1))));
  const suitPaint = (p: THREE.Vector3) => mixHex(suit, suitD, 0.3 + 0.3 * wob(p.x * 6, p.y * 6, p.z * 6, 1));
  // The head: an upside-down egg, wide at the brow, narrow at the chin.
  const head = lathe([[0.001, -0.17], [0.07, -0.15], [0.12, -0.08], [0.17, 0.03], [0.2, 0.14], [0.19, 0.24], [0.13, 0.32], [0.001, 0.345]], 28).scale(1, 1, 0.92);
  const eyeL = (s: number) => bit(orb(0.075, 0.042, 0.03, 18, 12), 0x07080a, [s * 0.085, 0.02, 0.155], [0, s * 0.35, s * -0.5]);
  const glint = (s: number) => bit(orb(0.014, 0.01, 0.01, 8, 6), 0xffffff, [s * 0.075 + 0.02, 0.045, 0.188]);
  const antenna = (s: number) => [
    bit(stalk(0.012, 0.009, 0.16), skinD, [s * 0.08, 0.3, 0], [0, 0, s * -0.35]),
    bit(orb(0.03), 0xd8ff7a, [s * 0.08 + s * 0.055, 0.45, 0]),
  ];
  return {
    id: 'greenalien', build: b, rough: 0.45, sheen: 1,
    bones: {
      pelvis: { matte: bit(orb(0.13, 0.1, 0.1, 18, 12), suitPaint, [0, 0.02, 0]) },
      belly: { matte: bit(lathe([[0.1, 0], [0.11, 0.08], [0.115, 0.17]], 20), suitPaint) },
      chest: { matte: join([bit(lathe([[0.115, -0.01], [0.135, 0.1], [0.15, 0.2], [0.09, 0.27]], 22), suitPaint), bit(stalk(0.04, 0.035, 0.12), green, [0, 0.24, 0]), bit(orb(0.035, 0.035, 0.02, 10, 6), 0xe23b3b, [0, 0.16, 0.135])]) },
      head: { matte: up(join([bit(head, green), ...antenna(1).slice(0, 1), ...antenna(-1).slice(0, 1)]), 0.17), gloss: up(join([eyeL(1), eyeL(-1), glint(1), glint(-1), antenna(1)[1], antenna(-1)[1]]), 0.17) },
      jaw: { gloss: up(bit(orb(0.028, 0.007, 0.012, 10, 4), 0x1d3a1a, [0, -0.1, 0.112]), 0.17) },
      uarmL: { matte: bit(limb(0.042, 0.036, b.uarm), suitPaint) }, uarmR: { matte: bit(limb(0.042, 0.036, b.uarm), suitPaint) },
      farmL: { matte: bit(limb(0.034, 0.028, b.farm), green) }, farmR: { matte: bit(limb(0.034, 0.028, b.farm), green) },
      thighL: { matte: bit(limb(0.055, 0.045, b.thigh), suitPaint) }, thighR: { matte: bit(limb(0.055, 0.045, b.thigh), suitPaint) },
      shinL: { matte: bit(limb(0.044, 0.036, b.shin), suitPaint) }, shinR: { matte: bit(limb(0.044, 0.036, b.shin), suitPaint) },
      footL: { matte: bit(orb(0.05, 0.035, 0.1, 14, 8), 0x5a6470, [0, -b.ankle + 0.03, 0.04]) }, footR: { matte: bit(orb(0.05, 0.035, 0.1, 14, 8), 0x5a6470, [0, -b.ankle + 0.03, 0.04]) },
    },
    hands: side => handSet(side, { palm: [0.06, 0.06, 0.022], finger: 0.011, flen: 0.075, color: skin, fingers: 3 }),
  };
}

/** A Jovian: a round, banded fellow (Jupiter's own stripes), one big eye with a swirling red spot for an iris, three feelers. */
function jovian(): Creature {
  const b: Build = { thigh: 0.3, shin: 0.27, ankle: 0.07, hipW: 0.17, belly: 0.3, chest: 0.42, shoulderW: 0.4, neck: 0.0, uarm: 0.4, farm: 0.37, hand: 0.17, foot: 0.26, h: 2.0, chin: -0.28, signRaise: 0.35 };
  const bands = [0xf3e3c3, 0xd9a066, 0xf6ead0, 0xb66a3c, 0xeed6ad, 0xc98a55];
  const band = (y0: number) => (p: THREE.Vector3) => {
    const y = p.y + y0 + 0.02 * Math.sin(p.x * 14 + p.z * 9);
    const i = Math.floor(y / 0.09), t = y / 0.09 - i;
    const c = bands[((i % bands.length) + bands.length) % bands.length], d = bands[(((i + 1) % bands.length) + bands.length) % bands.length];
    return mixHex(c, d, Math.max(0, (t - 0.8) / 0.2));
  };
  const limbC = 0xd9a066, limbP = (p: THREE.Vector3) => mixHex(limbC, 0xc4854c, 0.5 + 0.5 * Math.sin(p.y * 40));
  // A big pear-shaped body: belly and chest are one blob, split at the waist so it can sway.
  const lower = lathe([[0.001, -0.18], [0.2, -0.16], [0.36, -0.05], [0.44, 0.12], [0.45, 0.3]], 30);
  const upper = lathe([[0.45, -0.02], [0.44, 0.14], [0.4, 0.3], [0.32, 0.44], [0.2, 0.55], [0.001, 0.6]], 30);
  // The eye: one great eye in the upper body with the red spot as its iris; lids above.
  const eye = [
    bit(orb(0.2, 0.17, 0.08, 24, 16), 0xfbf3e4, [0, 0.33, 0.35]),
    bit(orb(0.12, 0.09, 0.04, 22, 14), (p) => mixHex(0xc4472c, 0xe8875a, 0.5 + 0.5 * Math.sin(Math.atan2(p.y, p.x) * 3 + Math.hypot(p.x, p.y) * 60)), [0, 0.32, 0.415]),
    bit(orb(0.05, 0.04, 0.02, 14, 8), 0x2a0f08, [0, 0.32, 0.445]),
    bit(orb(0.025, 0.02, 0.01, 8, 6), 0xffffff, [0.04, 0.36, 0.455]),
  ];
  const lid = bit(orb(0.215, 0.09, 0.09, 20, 10), 0xc98a55, [0, 0.45, 0.33], [0.3, 0, 0]);
  const feeler = (x: number, rz: number) => [bit(stalk(0.018, 0.012, 0.22), limbC, [x, 0.5, 0], [0, 0, rz]), bit(orb(0.04), 0xffcf6b, [x - Math.sin(rz) * 0.24, 0.5 + Math.cos(rz) * 0.24, 0])];
  return {
    id: 'jovian', build: b, rough: 0.6, sheen: 1,
    bones: {
      pelvis: { matte: bit(orb(0.3, 0.18, 0.28, 20, 12), band(0)) },
      belly: { matte: bit(lower, band(0.3), [0, 0.18, 0]) },
      chest: { matte: join([bit(upper, band(0.78), [0, 0.02, 0]), lid, ...feeler(0, 0).slice(0, 1), ...feeler(0.12, -0.35).slice(0, 1), ...feeler(-0.12, 0.35).slice(0, 1)]), gloss: join([...eye, feeler(0, 0)[1], feeler(0.12, -0.35)[1], feeler(-0.12, 0.35)[1]]) },
      // Its mouth is under the eye, on the chest; the "head" bone carries nothing and the jaw is the mouth.
      jaw: { gloss: join([bit(orb(0.1, 0.035, 0.04, 16, 8), 0x5a1d14, [0, 0.13 - b.chest, 0.42]), bit(orb(0.06, 0.012, 0.02, 12, 4), 0xf9f0e0, [0, 0.15 - b.chest, 0.44])]) },
      uarmL: { matte: bit(limb(0.08, 0.07, b.uarm), limbP) }, uarmR: { matte: bit(limb(0.08, 0.07, b.uarm), limbP) },
      farmL: { matte: bit(limb(0.07, 0.06, b.farm), limbP) }, farmR: { matte: bit(limb(0.07, 0.06, b.farm), limbP) },
      thighL: { matte: bit(limb(0.11, 0.09, b.thigh), limbP) }, thighR: { matte: bit(limb(0.11, 0.09, b.thigh), limbP) },
      shinL: { matte: bit(limb(0.09, 0.08, b.shin), limbP) }, shinR: { matte: bit(limb(0.09, 0.08, b.shin), limbP) },
      footL: { matte: bit(orb(0.1, 0.06, 0.14, 16, 10), 0xb66a3c, [0, -b.ankle + 0.05, 0.05]) }, footR: { matte: bit(orb(0.1, 0.06, 0.14, 16, 10), 0xb66a3c, [0, -b.ankle + 0.05, 0.05]) },
    },
    hands: side => handSet(side, { palm: [0.1, 0.08, 0.035], finger: 0.02, flen: 0.09, color: 0xd9a066, fingers: 3 }),
  };
}

/** The chupacabra: a lean, hunched, scaly beast on two legs, spines down its back, red eyes, a long snout and fangs, a tail. */
function chupacabra(): Creature {
  const b: Build = { thigh: 0.36, shin: 0.36, ankle: 0.09, hipW: 0.11, belly: 0.22, chest: 0.3, shoulderW: 0.19, shoulderZ: 0.02, neck: 0.1, uarm: 0.28, farm: 0.27, hand: 0.15, foot: 0.24, h: 1.75, tail: [0.02, 0.12, 0], chin: -0.12 };
  const scale = (p: THREE.Vector3) => {
    const s = hash(Math.round(p.x * 40), Math.round(p.y * 40), Math.round(p.z * 40));
    return mixHex(0x6f7b5a, 0x4e5841, 0.35 + 0.4 * s + 0.2 * wob(p.x * 5, p.y * 5, p.z * 5, 1));
  };
  const bellyC = 0xa9a27a, spine = 0x8a2f3a;
  const lumpy = (g: THREE.BufferGeometry, k = 0.012) => push(g, p => k * hash(Math.round(p.x * 50), Math.round(p.y * 50), Math.round(p.z * 50)));
  const spines = (n: number, y0: number, y1: number, z: number, h: number) => Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1), y = y0 + (y1 - y0) * t;
    return bit(cone(0.03, h * (0.7 + 0.5 * Math.sin(Math.PI * t)), 6), spine, [0, y, z], [-1.0, 0, 0]);
  });
  // The head: a long snout forward, a heavy brow, pointed ears back.
  const skull = lumpy(orb(0.13, 0.11, 0.14, 18, 12));
  const snout = lumpy(orb(0.075, 0.06, 0.13, 16, 10));
  const eyes2 = [1, -1].flatMap(s => [bit(orb(0.032, 0.022, 0.02, 12, 8), 0xff2a10, [s * 0.07, 0.04, 0.1], [0, s * 0.5, 0]), bit(orb(0.012, 0.016, 0.006, 8, 6), 0x150000, [s * 0.075, 0.04, 0.118], [0, s * 0.5, 0])]);
  const ears = [1, -1].map(s => bit(cone(0.04, 0.14, 8), scale, [s * 0.09, 0.12, -0.06], [-0.7, 0, s * -0.4]));
  const fangs = [1, -1].map(s => bit(cone(0.012, 0.05, 6), 0xf2ead8, [s * 0.035, -0.06, 0.22], [Math.PI, 0, 0]));
  return {
    id: 'chupacabra', build: b, rough: 0.7,
    bones: {
      pelvis: { matte: bit(lumpy(orb(0.15, 0.12, 0.14, 18, 12)), scale) },
      belly: { matte: join([bit(lumpy(orb(0.13, 0.15, 0.12, 18, 12)), scale, [0, 0.12, 0]), bit(orb(0.1, 0.12, 0.05, 14, 8), bellyC, [0, 0.12, 0.08])]), gloss: join(spines(3, 0.05, 0.22, -0.11, 0.1)) },
      chest: { matte: join([bit(lumpy(orb(0.17, 0.17, 0.15, 20, 14)), scale, [0, 0.16, 0]), bit(orb(0.12, 0.13, 0.06, 14, 8), bellyC, [0, 0.14, 0.1]), bit(stalk(0.07, 0.06, 0.14), scale, [0, 0.28, 0.02], [0.3, 0, 0])]), gloss: join(spines(5, 0.05, 0.36, -0.14, 0.15)) },
      head: { matte: join([bit(skull, scale), bit(snout, scale, [0, -0.02, 0.14]), bit(orb(0.12, 0.035, 0.06, 14, 8), scale, [0, 0.075, 0.07]), ...ears]), gloss: join([...eyes2, bit(orb(0.03, 0.02, 0.02, 8, 6), 0x1c1810, [0, 0.0, 0.265]), ...spines(3, 0.12, -0.02, -0.12, 0.09)]) },
      jaw: { matte: bit(orb(0.065, 0.03, 0.11, 14, 8), scale, [0, -0.07, 0.13]), gloss: join([...fangs, bit(orb(0.05, 0.012, 0.08, 10, 4), 0x6a1a22, [0, -0.045, 0.14])]) },
      uarmL: { matte: bit(lumpy(limb(0.05, 0.04, b.uarm)), scale) }, uarmR: { matte: bit(lumpy(limb(0.05, 0.04, b.uarm)), scale) },
      farmL: { matte: bit(lumpy(limb(0.04, 0.033, b.farm)), scale) }, farmR: { matte: bit(lumpy(limb(0.04, 0.033, b.farm)), scale) },
      thighL: { matte: bit(lumpy(limb(0.085, 0.055, b.thigh)), scale) }, thighR: { matte: bit(lumpy(limb(0.085, 0.055, b.thigh)), scale) },
      shinL: { matte: bit(lumpy(limb(0.05, 0.035, b.shin)), scale) }, shinR: { matte: bit(lumpy(limb(0.05, 0.035, b.shin)), scale) },
      footL: { matte: chupaFoot(b, scale), gloss: chupaClaws(b) }, footR: { matte: chupaFoot(b, scale), gloss: chupaClaws(b) },
      tail: { matte: bit(lumpy(limb(0.05, 0.012, 0.62, 1, 10)), scale), gloss: join(Array.from({ length: 5 }, (_, i) => bit(cone(0.02, 0.07, 6), spine, [0, -0.08 - i * 0.11, -0.035 + i * 0.004], [-2.4, 0, 0]))) },
    },
    hands: side => handSet(side, { palm: [0.07, 0.07, 0.03], finger: 0.012, flen: 0.09, color: scale, nail: 0x22201a, fingers: 3 }),
  };
}
const chupaFoot = (b: Build, paint: Paint) => join([bit(orb(0.06, 0.04, 0.12, 12, 8), paint, [0, -b.ankle + 0.04, 0.06]), ...[-1, 0, 1].map(k => bit(limb(0.018, 0.014, 0.06, 1, 6), paint, [k * 0.035, -b.ankle + 0.025, 0.16], [-Math.PI / 2, 0, 0]))]);
const chupaClaws = (b: Build) => join([-1, 0, 1].map(k => bit(cone(0.012, 0.04, 6), 0x22201a, [k * 0.035, -b.ankle + 0.025, 0.25], [Math.PI / 2, 0, 0])));

/** The gingerbread man: a thick baked cookie, white icing piped on, gumdrop buttons, a cheeky iced smile. */
function gingerbread(): Creature {
  const b: Build = { thigh: 0.26, shin: 0.24, ankle: 0.07, hipW: 0.12, belly: 0.16, chest: 0.22, shoulderW: 0.18, neck: 0.03, uarm: 0.2, farm: 0.18, hand: 0.1, foot: 0.12, h: 1.45, chin: 0.05 };
  const cookie = (p: THREE.Vector3, n: THREE.Vector3) => {
    // Browner at the rims (baked edges), paler on the faces, with crumb specks.
    const edge = 1 - Math.abs(n.z);
    return mixHex(mixHex(0xc6813f, 0x8f4f22, Math.min(1, edge * 1.3)), 0x6e3a17, hash(p.x * 9, p.y * 9, p.z * 9) > 0.93 ? 0.5 : 0);
  };
  const D = 0.6;               // front-to-back squash: a cookie, not a sausage
  const icing = 0xfffaf2;
  const squiggle = (y: number, w: number, z: number, n = 9) => Array.from({ length: n }, (_, i) => bit(orb(0.016, 0.016, 0.012, 8, 6), icing, [(i / (n - 1) - 0.5) * w, y + 0.012 * Math.sin(i * 1.7), z]));
  const head = orb(0.21, 0.2, 0.21 * D, 24, 16);
  const smile = Array.from({ length: 9 }, (_, i) => { const a = (i / 8 - 0.5) * 2.2; return bit(orb(0.014, 0.014, 0.012, 8, 6), icing, [Math.sin(a) * 0.11, -0.04 - Math.cos(a) * 0.05, 0.12]); });
  const gum = (c: number, y: number) => bit(lathe([[0.045, 0], [0.043, 0.02], [0.03, 0.045], [0.001, 0.052]], 14), c, [0, y, 0.12 * D + 0.02], [Math.PI / 2, 0, 0]);
  return {
    id: 'gingerbread', build: b, rough: 0.55, sheen: 1,
    bones: {
      pelvis: { matte: bit(orb(0.2, 0.13, 0.2 * D, 20, 12), cookie, [0, 0.0, 0]) },
      belly: { matte: bit(orb(0.2, 0.14, 0.2 * D, 20, 12), cookie, [0, 0.08, 0]), gloss: join([gum(0x2fbf4a, 0.08)]) },
      chest: { matte: join([bit(orb(0.22, 0.18, 0.22 * D, 22, 14), cookie, [0, 0.12, 0])]), gloss: join([gum(0xe8323c, 0.16), gum(0x2f7be8, 0.03)]) },
      head: { matte: bit(head, cookie, [0, 0.2, 0]), gloss: join([...eyes({ x: 0.075, y: 0.25, z: 0.12, r: 0.03, iris: 0x2a1408 }), ...squiggle(0.33, 0.16, 0.1, 7), ...smile.map(g => g.translate(0, 0.2, 0)), bit(orb(0.025, 0.02, 0.012, 8, 6), 0xff6b7a, [0.12, 0.19, 0.1]), bit(orb(0.025, 0.02, 0.012, 8, 6), 0xff6b7a, [-0.12, 0.19, 0.1])]) },
      jaw: { gloss: bit(orb(0.05, 0.025, 0.01, 12, 6), 0x5a1d14, [0, 0.135, 0.125]) },
      uarmL: { matte: bit(limb(0.085, 0.08, b.uarm, D), cookie) }, uarmR: { matte: bit(limb(0.085, 0.08, b.uarm, D), cookie) },
      farmL: { matte: bit(limb(0.08, 0.075, b.farm, D), cookie), gloss: join(squiggle(-b.farm + 0.02, 0.13, 0.05, 6)) }, farmR: { matte: bit(limb(0.08, 0.075, b.farm, D), cookie), gloss: join(squiggle(-b.farm + 0.02, 0.13, 0.05, 6)) },
      thighL: { matte: bit(limb(0.1, 0.095, b.thigh, D), cookie) }, thighR: { matte: bit(limb(0.1, 0.095, b.thigh, D), cookie) },
      shinL: { matte: bit(limb(0.095, 0.09, b.shin, D), cookie), gloss: join(squiggle(-b.shin + 0.04, 0.16, 0.06, 7)) }, shinR: { matte: bit(limb(0.095, 0.09, b.shin, D), cookie), gloss: join(squiggle(-b.shin + 0.04, 0.16, 0.06, 7)) },
      footL: { matte: bit(orb(0.1, 0.06, 0.1, 16, 10), cookie, [0, -b.ankle + 0.05, 0.02]) }, footR: { matte: bit(orb(0.1, 0.06, 0.1, 16, 10), cookie, [0, -b.ankle + 0.05, 0.02]) },
    },
    hands: side => handSet(side, { palm: [0.1, 0.06, 0.05], finger: 0.03, flen: 0.06, color: cookie, mitten: true }),
  };
}

export const CREATURES: Record<string, () => Creature> = {
  bigfoot: () => ape('bigfoot'), yeti: () => ape('yeti'), greenalien, jovian, chupacabra, gingerbread,
};

/* ---------- The sign ---------- */

/**
 * A hand-lettered cardboard sign: brown board with a corrugated grain and scuffed edges, the words in thick black
 * marker, each letter a little off its line and turned. Drawn on a canvas once per sign.
 */
export function signCanvas(text: string, seed = 1, W = 512, Hh = 384): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
  const g = cv.getContext('2d')!;
  let s = seed >>> 0 || 1;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  // Board.
  g.fillStyle = '#c99a5f'; g.fillRect(0, 0, W, Hh);
  for (let x = 0; x < W; x += 6) { g.fillStyle = `rgba(110,70,30,${0.05 + 0.05 * rnd()})`; g.fillRect(x, 0, 2, Hh); }
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '90,55,20' : '235,205,160'},${0.08 + 0.1 * rnd()})`; g.beginPath(); g.arc(rnd() * W, rnd() * Hh, 2 + rnd() * 10, 0, Math.PI * 2); g.fill(); }
  const grd = g.createRadialGradient(W / 2, Hh / 2, Hh * 0.3, W / 2, Hh / 2, W * 0.62);
  grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(70,40,10,0.35)');
  g.fillStyle = grd; g.fillRect(0, 0, W, Hh);
  // A tape strip at the top.
  g.save(); g.translate(W * 0.5, 8); g.rotate(-0.04); g.fillStyle = 'rgba(235,235,220,0.55)'; g.fillRect(-60, -6, 120, 26); g.restore();
  // Words, wrapped to fit, as big as they go, between the hands that hold
  // the board at either side.
  // (As written: the list is in capitals already, and equations keep their case.)
  const words = text.split(/\s+/).filter(Boolean);
  const fam = '"Marker Felt", "Chalkboard SE", "Comic Sans MS", "Bradley Hand", cursive';
  let size = 96, lines: string[] = [];
  for (; size > 24; size -= 4) {
    g.font = `bold ${size}px ${fam}`;
    lines = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > W * 0.72 && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    if (lines.length * size * 1.08 <= Hh * 0.8 && lines.every(l => g.measureText(l).width <= W * 0.74)) break;
  }
  g.textBaseline = 'middle'; g.lineJoin = 'round';
  const lh = size * 1.08, top = Hh / 2 - (lines.length - 1) * lh / 2 + size * 0.04;
  lines.forEach((line, li) => {
    g.font = `bold ${size}px ${fam}`;
    const width = g.measureText(line).width;
    let x = W / 2 - width / 2 + (rnd() - 0.5) * 10;
    const y = top + li * lh, slope = (rnd() - 0.5) * 0.05;
    for (const ch of line) {
      const cw = g.measureText(ch).width;
      g.save(); g.translate(x + cw / 2, y + (x - W / 2) * slope + (rnd() - 0.5) * size * 0.06); g.rotate((rnd() - 0.5) * 0.12);
      const k = 0.94 + rnd() * 0.12; g.scale(k, k);
      g.fillStyle = '#16120f'; g.fillText(ch, -cw / 2, 0);
      // Marker: a second pass a hair off, so strokes look thick and uneven.
      g.globalAlpha = 0.55; g.fillText(ch, -cw / 2 + 1.5, 1); g.globalAlpha = 1;
      g.restore();
      x += cw * (0.98 + rnd() * 0.06);
    }
  });
  return cv;
}

/* ---------- The view ---------- */

/** One built creature: its meshes per bone (matte and gloss), hand shapes, and its measurements. */
interface Built { c: Creature; meshes: (THREE.Mesh | null)[][]; hands: THREE.Mesh[][]; mats: THREE.Material[] }

/**
 * Draws one rare creature (or none). `show(id)` builds it (once per kind, kept), `place` sets where it stands and how
 * big, `pose` poses it; `sign(text)` gives it a sign to hold (null: none). The group goes in the scene.
 */
export class DancerView {
  readonly group = new THREE.Group();
  private built = new Map<string, Built>();
  private cur: Built | null = null;
  private mats = new Map<string, THREE.Matrix4>();
  private bones = BONES.map(() => M4());
  private hands: [THREE.Vector3, THREE.Vector3] = [V(), V()];
  private signMesh: THREE.Mesh | null = null;
  private signText = '';
  /** World place: feet at `at`, facing `heading` (radians, 0 facing +z), `size` 0 to 1 (growing in, shrinking away). */
  readonly root = new THREE.Group();
  /**
   * The materials: one shader for every creature (roughness is a setting, not a new shader), prepared by the view's
   * shader warm-up (view.ts warm) through a hidden stand-in, so nothing compiles when a creature first comes.
   */
  private warmer: THREE.Mesh;
  constructor() {
    this.group.add(this.root); this.group.visible = false; void this.mats;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(9), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(9), 3));
    this.warmer = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
    this.warmer.castShadow = true; this.warmer.receiveShadow = true; this.warmer.visible = false;
    this.group.add(this.warmer);
    // (And the sign's: a picture on a board.)
    const tex = new THREE.DataTexture(new Uint8Array([200, 160, 100, 255]), 1, 1); tex.needsUpdate = true; tex.colorSpace = THREE.SRGBColorSpace;
    const sw = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ roughness: 0.95, map: tex }));
    sw.castShadow = true; sw.visible = false;
    this.group.add(sw);
  }

  /** Builds creature `id` now if it is not built yet (when the skin changes, so its first coming does not stall a frame). */
  prepare(id: string) { if (CREATURES[id] && !this.built.has(id)) this.built.set(id, this.make(CREATURES[id]())); }

  get build(): Build | null { return this.cur?.c.build ?? null; }

  /** Shows creature `id` (null: nobody). */
  show(id: string | null) {
    if (this.cur && this.cur.c.id === id) { this.group.visible = true; return; }
    if (this.cur) this.root.remove(...this.cur.meshes.flat().filter((m): m is THREE.Mesh => !!m), ...this.cur.hands.flat());
    this.cur = null;
    if (!id || !CREATURES[id]) { this.group.visible = false; return; }
    let b = this.built.get(id);
    if (!b) { b = this.make(CREATURES[id]()); this.built.set(id, b); }
    this.cur = b;
    this.root.add(...b.meshes.flat().filter((m): m is THREE.Mesh => !!m), ...b.hands.flat());
    this.group.visible = true;
  }

  private make(c: Creature): Built {
    const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: c.rough, metalness: 0 });
    const gloss = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0 });
    const mesh = (g: THREE.BufferGeometry | null | undefined, m: THREE.Material) => {
      if (!g) return null;
      const x = new THREE.Mesh(g, m); x.matrixAutoUpdate = false; x.castShadow = true; x.receiveShadow = m === matte; x.frustumCulled = false;
      return x;
    };
    const meshes = BONES.map(name => {
      if (name === 'handL' || name === 'handR') return [];
      const bm = c.bones[name as Exclude<Bone, 'handL' | 'handR'>];
      return [mesh(bm?.matte, matte), mesh(bm?.gloss, gloss)];
    });
    const hands = ([1, -1] as const).map(side => c.hands(side).flatMap(h => [mesh(h.matte, matte), mesh(h.gloss, gloss)]).map(m => m ?? new THREE.Mesh()));
    return { c, meshes, hands, mats: [matte, gloss] };
  }

  /** Where it stands and how it faces; `size` grows it in and out. */
  place(x: number, y: number, z: number, heading: number, size: number) {
    this.root.position.set(x, y, z); this.root.rotation.set(0, heading, 0); this.root.scale.setScalar(Math.max(0.001, size));
    this.root.updateMatrixWorld();
  }

  /**
   * Poses it. `ground(x, z)` is the ground's height in world units under a point of the creature's own frame, minus
   * the height it stands at (so its feet find slopes); omit on level ground.
   */
  pose(p: Pose, ground?: (x: number, z: number) => number) {
    const b = this.cur;
    if (!b) return;
    solve(b.c.build, p, this.bones, ground, this.hands);
    BONES.forEach((name, i) => {
      if (name === 'handL' || name === 'handR') {
        const side = name === 'handL' ? 0 : 1, shape = Math.round(p[(side === 0 ? C.armL : C.armR) + A.hand]);
        b.hands[side].forEach((m, k) => { const on = Math.floor(k / 2) === shape; m.visible = on; if (on) m.matrix.copy(this.bones[i]); });
        return;
      }
      for (const m of b.meshes[i]) if (m) m.matrix.copy(this.bones[i]);
    });
    if (this.signMesh && this.signMesh.visible) this.holdSign();
  }

  /** Gives it a sign with `text` to hold (null: puts it away). */
  sign(text: string | null, seed = 1) {
    if (!text) { if (this.signMesh) this.signMesh.visible = false; return; }
    if (!this.signMesh) {
      const front = new THREE.MeshStandardMaterial({ roughness: 0.95 }), edge = new THREE.MeshStandardMaterial({ color: 0xa87a45, roughness: 1 });
      this.signMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 0.75, 0.025), [edge, edge, edge, edge, front, edge]);
      this.signMesh.castShadow = true; this.signMesh.matrixAutoUpdate = true;
      this.root.add(this.signMesh);
    }
    if (text !== this.signText) {
      this.signText = text;
      const mats = this.signMesh.material as THREE.MeshStandardMaterial[];
      mats[4].map?.dispose();
      const tex = new THREE.CanvasTexture(signCanvas(text, seed)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      mats[4].map = tex; mats[4].needsUpdate = true;
    }
    this.signMesh.visible = true;
  }

  /**
   * Puts the sign between its hands, square to its chest, just behind them (the hands grip its edges), its top kept
   * under the chin so the face shows.
   */
  private holdSign() {
    const m = this.signMesh!, b = this.cur!.c.build, [l, r] = this.hands;
    const w = Math.max(b.h * 0.38, l.distanceTo(r) * 1.02), hgt = w * 0.75;
    m.scale.set(w, w, 1);
    const chest = this.bones[B.chest], fwd = V(0, 0, 1).transformDirection(chest);
    fwd.y = 0; fwd.normalize();
    m.position.copy(l).add(r).multiplyScalar(0.5).addScaledVector(fwd, -b.hand * 0.12);
    const chin = this.bones[B.head].elements[13] + b.chin;
    m.position.y = Math.min(m.position.y + hgt * 0.1, chin - hgt / 2);
    m.rotation.set(-0.06, Math.atan2(fwd.x, fwd.z), 0, 'YXZ');
  }

  /** Where its head is in the world (for the camera's "zoomed in" test). */
  headWorld(out: THREE.Vector3) { return out.setFromMatrixPosition(this.bones[B.head]).applyMatrix4(this.root.matrixWorld); }

  /** Triangles and draw calls while shown (for the notes). */
  stats() {
    let tris = 0, draws = 0;
    this.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.visible && m.geometry.index) { tris += m.geometry.index.count / 3; draws++; } });
    return { tris, draws };
  }

  dispose() {
    for (const b of this.built.values()) { for (const m of [...b.meshes.flat(), ...b.hands.flat()]) m?.geometry.dispose(); b.mats.forEach(m => m.dispose()); }
    this.built.clear();
  }
}

/** For tests: the channel count the solver expects. */
export const POSE_CHANNELS = N;
void HAND;
