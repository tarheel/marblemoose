/**
 * One sculpted cat, many builds: takes the shared body (tools/creatures/cat.py) and gives it other proportions, joints and
 * all, so every coat can be its own cat without a body of its own to download. Lengths are times the body as sculpted.
 */
import * as THREE from 'three';
import type { Body } from './model';

export interface Shape {
  /** The whole cat; then its trunk's length, depth, and width. */
  size?: number; long?: number; deep?: number; wide?: number;
  /** How long its legs are, how big its paws, and how much thicker its legs are all round (units; less than 0: thinner). */
  legs?: number; paws?: number; limbs?: number;
  /** Its neck's length and how much thicker it is all round (units), its head, how broad its face is and how long from nose to nape, and its ears. */
  neck?: number; throat?: number; head?: number; face?: number; snub?: number; ears?: number;
  /** Its tail's length, and how much thicker it is all round (units). */
  tail?: number; brush?: number;
  /** How far its belly hangs (units). */
  belly?: number;
  /** How much stouter it is where its fur is long (units), all but its face. */
  fluff?: number;
  /** The loose flap of belly before its hind legs: how far it hangs (units). It is a bone of its own, so that it swings. */
  pouch?: number;
  /** Its face, over the shared one: how big its eyes are, how far they stand apart (skull units, about 0.47 each) and slant up outward (radians); its muzzle's length, width, and depth; its nose's size; how full its cheeks are (skull units). */
  eyes?: number; apart?: number; slant?: number; muzzle?: [number, number, number]; nose?: number; cheeks?: number;
  /** How far the corners of its mouth turn up (skull units). */
  smile?: number;
  /** Its lower face, under the eyes: how broad and how long. */
  jaw?: [number, number];
}
type V3 = [number, number, number];

/** The head as tools/creatures/cat.py draws it: its units, and the place it is swollen about. */
const HEAD = 0.42 * 1.12, NAPE: V3 = [23.5, 29.6, 0], ramp = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Moves a place on the shared head to where it is on this one's (in place). */
function mold(p: number[], s: Shape) {
  let x = (p[0] - NAPE[0] * 0.42) / HEAD + NAPE[0], y = (p[1] - NAPE[1] * 0.42) / HEAD + NAPE[1], z = p[2] / HEAD; const side = Math.tanh(z * 3), az = Math.abs(z);
  { // Cheeks: fuller or flatter, most at the jaw's corner.
    const w = Math.exp(-(((x - 26.6) / 2.6) ** 2) - ((y - 29.2) / 2.4) ** 2) * ramp(0.6, 3, az) * (s.cheeks ?? 0); z += side * w; y -= w * 0.15; }
  { // The lower face narrows or broadens toward the chin, and is long or short.
    const [broad, long] = s.jaw ?? [1, 1], w = ramp(22.5, 25.5, x), d = 31.2 - y; if (d > 0) { z *= 1 + (broad - 1) * ramp(0, 3.4, d) * w; y -= d * (long - 1) * w; } }
  { // The muzzle, from its root before the eyes; the nose, at its end.
    const m = s.muzzle ?? [1, 1, 1], w = ramp(28.4, 30.4, x) * ramp(31.4, 30.2, y), n = (s.nose ?? 1) - 1, wn = Math.exp(-(((x - 31.75) / 0.8) ** 2) - ((y - 29.75) / 0.6) ** 2 - (z / 0.8) ** 2) * n;
    const dx = x - 28.6, dy = y - 29.0, dz = z; x += dx * (m[0] - 1) * w + (x - 31.6) * wn; y += dy * (m[2] - 1) * w + (y - 29.75) * wn * 0.8; z += dz * (m[1] - 1) * w + dz * wn; }
  { // The corners of its mouth.
    y += (s.smile ?? 0) * Math.exp(-(((az - 1.7) / 0.75) ** 2) - ((y - 28.0) / 0.75) ** 2) * ramp(27.4, 28.8, x); }
  { // The eyes, with the lids round them.
    const cx = 28.62, cy = 31.9, cz = 1.7, dx = x - cx, dy = y - cy, dz = Math.abs(z) - cz, d = Math.hypot(dx * 0.6, dy, dz), w = ramp(2.3, 1.05, d) * ramp(0, 0.5, Math.abs(z)), k = (s.eyes ?? 1) - 1, a = (s.slant ?? 0) * w;
    if (w) { const ey = dy + dz * a, ez = dz - dy * a; y = cy + ey * (1 + k * w); z = Math.sign(z) * (cz + ez * (1 + k * w) + (s.apart ?? 0) * w); x += k * w * 0.35; } }
  p[0] = (x - NAPE[0]) * HEAD + NAPE[0] * 0.42; p[1] = (y - NAPE[1]) * HEAD + NAPE[1] * 0.42; p[2] = z * HEAD;
}

/** Molds a place on the skin, and turns its normal with the skin about it. */
function molded(at: number[], n: number[], s: Shape) {
  const l = Math.hypot(n[0], n[1], n[2]) || 1, u = Math.abs(n[1]) < 0.7 * l ? [n[2], 0, -n[0]] : [0, -n[2], n[1]], ul = Math.hypot(u[0], u[1], u[2]) || 1, a = u.map(v => v / ul), c = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]].map(v => v / l), e = 0.01;
  const pa = at.map((v, j) => v + a[j] * e), pc = at.map((v, j) => v + c[j] * e); mold(at, s); mold(pa, s); mold(pc, s);
  for (let j = 0; j < 3; j++) { a[j] = pa[j] - at[j]; c[j] = pc[j] - at[j]; }
  n[0] = a[1] * c[2] - a[2] * c[1]; n[1] = a[2] * c[0] - a[0] * c[2]; n[2] = a[0] * c[1] - a[1] * c[0]; const m = Math.hypot(n[0], n[1], n[2]) || 1; for (let j = 0; j < 3; j++) n[j] /= m;
}

/** The body in another build: its paws still on the ground, its middle where it was. */
export function shaped(b: Body, s: Shape): Body {
  const k = s.size ?? 1, trunk: V3 = [k * (s.long ?? 1), k * (s.deep ?? 1), k * (s.wide ?? 1)], paw = k * (s.paws ?? 1), head = k * (s.head ?? 1), neck = k * (s.neck ?? 1), ear = head * (s.ears ?? 1), tail = k * (s.tail ?? 1), fore = k * (s.legs ?? 1);
  const old = Object.fromEntries(b.bones.map(([n, , at]) => [n, at])), dy = (from: string, to: string) => old[from][1] - old[to][1];
  // The front legs say how high it stands; the hind legs are as long as that takes, so that all four paws meet the ground.
  const chest = paw * old.armCL[1] + fore * dy('armAL', 'armCL') + trunk[1] * dy('chest', 'armAL'), hips = chest - trunk[1] * dy('chest', 'hips');
  const hind = (hips - trunk[1] * dy('hips', 'legAL') - paw * old.legDL[1]) / dy('legAL', 'legDL');
  const scale = (n: string): V3 => /^(hips|spine|chest)$/.test(n) ? trunk : n === 'neck' ? [neck, neck, k * ((s.wide ?? 1) + 1) / 2] : n === 'head' || n === 'jaw' ? [head * (s.snub ?? 1), head, head * (s.face ?? 1)] : n.startsWith('ear') ? [ear, ear, ear] : /^(armC|legD)/.test(n) ? [paw, paw, paw] : n.startsWith('arm') ? [k, fore, k] : n.startsWith('leg') ? [k, hind, k] : [tail, tail, tail];
  const by = b.bones.map(([n]) => scale(n)), at: Record<string, V3> = {}, num: Record<string, number> = {};
  b.bones.forEach(([n, up, o], i) => { num[n] = i; at[n] = up ? o.map((v, j) => at[up][j] + by[num[up]][j] * (v - old[up][j])) as V3 : [o[0], hips, o[2]]; });
  const mid = (r: Record<string, V3>) => (r.armCL[0] + r.legDL[0]) / 2, on = mid(old) - mid(at); for (const n in at) at[n][0] += on;
  const more = b.bones.map(([n]) => /^(arm[AB]|leg[ABC])/.test(n) ? s.limbs ?? 0 : n === 'neck' ? s.throat ?? 0 : n.startsWith('tail') ? s.brush ?? 0 : 0), soft = b.bones.map(([n]) => /^(hips|spine|chest)$/.test(n) ? s.belly ?? 0 : 0), waist = (old.spine[0] + old.hips[0]) / 2;

  const heads = new Set(b.bones.map(([n], i) => (/^(head|jaw|ear)/.test(n) ? i : -1))), skull = (i: number) => { for (let q = 0; q < 4; q++) if (w.getComponent(i, q) && heads.has(ix.getComponent(i, q))) return true; return false; };
  const free = b.geo.getAttribute('aFree');
  const p = b.geo.getAttribute('position'), n = b.geo.getAttribute('normal'), ix = b.geo.getAttribute('skinIndex'), w = b.geo.getAttribute('skinWeight'), pos = new Float32Array(p.count * 3), nor = new Int8Array(p.count * 4), from = [0, 0, 0], out = [0, 0, 0], face = [0, 0, 0], to = [0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    from[0] = p.getX(i); from[1] = p.getY(i); from[2] = p.getZ(i); face[0] = n.getX(i); face[1] = n.getY(i); face[2] = n.getZ(i);
    if (skull(i)) molded(from, face, s); out.fill(0); to.fill(0); let all = 0, fat = 0, sag = 0, face0 = 0, tailed = 0;
    for (let q = 0; q < 4; q++) {
      const much = w.getComponent(i, q); if (!much) continue; const o = ix.getComponent(i, q), name = b.bones[o][0]; all += much; fat += much * more[o]; if (name.startsWith('tail')) tailed += much; if (heads.has(o)) face0 += much; sag += much * soft[o];
      for (let j = 0; j < 3; j++) { out[j] += much * (at[name][j] + by[o][j] * (from[j] - old[name][j])); to[j] += much * face[j] / by[o][j]; }
    }
    fat += (all - face0 - 0.75 * tailed) * (1 - 0.7 * ramp(8.2, 9.6, from[0]) * ramp(9, 9.8, from[1])) * (s.fluff ?? 0) * free.getX(i) ** 2 * (1 - 0.85 * ramp(4.4, 6.4, from[0]) * ramp(9.6, 7.6, from[1]));   // less at the front of the chest, which would stick out when it sits
    const long = Math.hypot(to[0], to[1], to[2]) || 1; sag *= Math.exp(-(((from[0] - waist) / 3.4) ** 2)) * Math.max(0, 0.25 - face[1]);
    for (let j = 0; j < 3; j++) { pos[3 * i + j] = out[j] / all + (to[j] / long) * (fat / all) + (j === 1 ? -sag : j === 2 ? face[2] * sag * 0.6 : 0); nor[4 * i + j] = Math.round((to[j] / long) * 127); }
  }
  const extra: Record<string, THREE.BufferAttribute> = {}, bones = b.bones.map(([name, up]) => [name, up, at[name]] as Body['bones'][number]);
  if (s.pouch) {
    const wide = 1.15, mx = -7.2 * 0.42, id = new Uint8Array(p.count * 4), much = new Float32Array(p.count * 4); let low = 9;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i) - mx) < 0.4 && Math.abs(p.getZ(i)) < 0.4) low = Math.min(low, p.getY(i));
    for (let i = 0; i < p.count; i++) {
      let trunky = 0, least = 0; for (let q = 0; q < 4; q++) { const o = ix.getComponent(i, q), v = w.getComponent(i, q); id[4 * i + q] = o; much[4 * i + q] = v; if (/^(hips|spine|chest)$/.test(b.bones[o][0])) trunky += v; if (v < w.getComponent(i, least)) least = q; }
      const k = trunky * Math.exp(-(((p.getX(i) - mx) / 1.75) ** 2) - (p.getZ(i) / wide) ** 2) * ramp(low + 1.9, low + 0.3, p.getY(i)); if (k < 0.01) continue;
      pos[3 * i + 1] -= k * s.pouch; much[4 * i + least] = 0; let all = 0; for (let q = 0; q < 4; q++) all += much[4 * i + q]; for (let q = 0; q < 4; q++) much[4 * i + q] *= (1 - k) / all; id[4 * i + least] = b.bones.length; much[4 * i + least] = k;
    }
    bones.push(['pouch', 'hips', [mx * trunk[0] + on, at.hips[1] - 0.6, 0]]); extra.skinIndex = new THREE.BufferAttribute(id, 4); extra.skinWeight = new THREE.BufferAttribute(much, 4);
  }
  const a = new THREE.BufferAttribute(pos, 3), c = new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nor, 4), 3, 0, true);
  const dress = (g: THREE.BufferGeometry) => { const o = new THREE.BufferGeometry(); for (const [name, v] of Object.entries(g.attributes)) o.setAttribute(name, v); o.setIndex(g.index); o.setAttribute('position', a); o.setAttribute('normal', c); o.setAttribute('aRaw', b.geo.getAttribute('position')); o.setAttribute('aRawN', b.geo.getAttribute('normal')); for (const [name, v] of Object.entries(extra)) o.setAttribute(name, v); return o; };
  const marks = Object.fromEntries(Object.entries(b.marks).map(([name, m]) => { const o = by[num[m.bone]], q = [...m.at]; if (heads.has(num[m.bone])) mold(q, s); if (name.startsWith('eye')) q[0] += (1 - (s.eyes ?? 1)) * m.r * 1.6; /* a small eye still fills its lids */ return [name, { bone: m.bone, at: q.map((v, j) => at[m.bone][j] + o[j] * (v - old[m.bone][j])) as V3, r: m.r * o[1] * (name.startsWith('eye') ? s.eyes ?? 1 : 1) }]; }));
  return { ...b, geo: dress(b.geo), fur: dress(b.fur), bones, marks, from: { by: Object.fromEntries(b.bones.map(([n], i) => [n, by[i]])), marks: b.marks } };
}
