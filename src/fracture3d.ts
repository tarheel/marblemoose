import * as THREE from 'three';
import { WALL_ARC } from './core/constants';
import type { Swept } from './core/sweep';

/**
 * How things come apart (owner, 2026-12-25: "every piece should break in a realistic way", no colorful little lumps).
 * This file cuts drawn shapes into broken parts; src/wreckage3d.ts lets them fall. Drawing only, nothing here is random
 * but where the cracks run, and nothing here needs a browser (tests run it in Node).
 *
 * - Track (`trackBits`): lengths of the trough itself with ragged ends, and near a hit a length split along its floor
 *   into two curved shells. The wall's thickness shows at a break, pale, as molded plastic goes where it tears.
 * - Everything else (`breakApart`): cut into cells round a few seeds. A big shell (a cabinet, a tray, a wheel's rim) is
 *   cut along rough planes between the cells; a small part goes whole with the cell it is in.
 */

/** What a broken part is made of, for how it bounces and slides. */
export type Stuff = 'plastic' | 'glass' | 'metal' | 'wood' | 'soft';

/** Triangles, three corners each, in world space: positions, normals, colors with an opacity (4 a corner). */
export interface Soup { pos: number[]; nor: number[]; col: number[] }
export const soup = (): Soup => ({ pos: [], nor: [], col: [] });

/** One broken part, drawn where it was: its solid and see-through triangles, and any meshes that came off whole. */
export interface Bit { solid: Soup; clear: Soup; meshes: THREE.Mesh[]; stuff: Stuff }
export const bit = (stuff: Stuff = 'plastic'): Bit => ({ solid: soup(), clear: soup(), meshes: [], stuff });
export const empty = (b: Bit) => !b.solid.pos.length && !b.clear.pos.length && !b.meshes.length;

type V = [number, number, number];
type RGBA = [number, number, number, number];
type UV = [number, number];
/** How pale a broken edge is. */
const PALE = 0.6;
const pale = (c: RGBA): RGBA => [c[0] + (1 - c[0]) * PALE, c[1] + (1 - c[1]) * PALE, c[2] + (1 - c[2]) * PALE, Math.max(c[3], 0.85)];

function tri(s: Soup, a: V, b: V, c: V, na: V, nb: V, nc: V, ca: RGBA, cb: RGBA = ca, cc: RGBA = ca) {
  // Wound to face the way its normals point (the light on a two-sided face goes by its winding).
  // Written out number by number: a break makes some ten thousand of these in one frame.
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  if ((uy * vz - uz * vy) * (na[0] + nb[0] + nc[0]) + (uz * vx - ux * vz) * (na[1] + nb[1] + nc[1]) + (ux * vy - uy * vx) * (na[2] + nb[2] + nc[2]) < 0) {
    const p = b, n = nb, k = cb; b = c; nb = nc; cb = cc; c = p; nc = n; cc = k;
  }
  s.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); s.nor.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]);
  s.col.push(ca[0], ca[1], ca[2], ca[3], cb[0], cb[1], cb[2], cb[3], cc[0], cc[1], cc[2], cc[3]);
}
function faceNormal(a: V, b: V, c: V): V {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}
const quad = (s: Soup, a: V, b: V, c: V, d: V, col: RGBA) => { const n = faceNormal(a, b, c); tri(s, a, b, c, n, n, n, col); tri(s, a, c, d, n, n, n, col); };

/* ---- Track ---- */

/** The drawn track's grid (troughMesh and coverMesh, sweep.ts): rows of corners along the run, its colors, and the shape's settings. */
export interface TrackGrid { sw: Swept; trough: ArrayLike<number>; color: ArrayLike<number>; K: number; cover: ArrayLike<number> | null; KC: number; opacity: number; coverOpacity: number }

/** A crack across the track: how far along (in samples, may be between two) at each of `TEETH` angles round it. */
const TEETH = 22;
interface Crack { at: number; teeth: number[] }

/**
 * A piece of track in broken lengths. `from`..`to`: its samples. `lengths`: about how many. `hit`: where it was struck
 * (a point), if anywhere: a crack runs through there, and the length beside it is split along the floor.
 */
export function trackBits(g: TrackGrid, from: number, to: number, lengths: number, hit: THREE.Vector3 | null, random: () => number, split = !!hit): { bit: Bit; a: number; b: number }[] {
  const { sw } = g, out: { bit: Bit; a: number; b: number }[] = [], first = Math.max(0, from - 1), last = Math.min(sw.n - 1, to);
  const run = (a: number, b: number) => {                 // one unbroken stretch, sample a to sample b
    if (b - a < 1) return;
    const cum = [0];
    for (let i = a; i < b; i++) cum.push(cum[i - a] + Math.hypot(sw.P[3 * i + 3] - sw.P[3 * i], sw.P[3 * i + 4] - sw.P[3 * i + 1], sw.P[3 * i + 5] - sw.P[3 * i + 2]));
    const L = cum[b - a]; if (L < 0.05) return;
    const at = (s: number) => { let i = 0; while (i < b - a - 1 && cum[i + 1] < s) i++; return a + i + Math.min(1, Math.max(0, (s - cum[i]) / (cum[i + 1] - cum[i] || 1))); };
    const step = L / (b - a);
    let struck = -1;
    if (hit) { let bd = Infinity; for (let i = a; i <= b; i++) { const d = (sw.P[3 * i] - hit.x) ** 2 + (sw.P[3 * i + 1] - hit.y) ** 2 + (sw.P[3 * i + 2] - hit.z) ** 2; if (d < bd) { bd = d; struck = cum[i - a]; } } if (bd > 9) struck = -1; }
    const n = Math.max(1, Math.min(lengths, Math.floor(L / 0.7))), cuts: number[] = [];
    for (let k = 1; k < n; k++) cuts.push(L * (k + (random() - 0.5) * 0.55) / n);
    if (struck >= 0 && L > 1.6) {
      // Two cracks close either side of the blow, in place of any others near it.
      const w = 0.45 + random() * 0.35, lo = struck - w, hi = struck + w;
      const kept = cuts.filter(c => c < lo - 0.6 || c > hi + 0.6);
      cuts.length = 0; cuts.push(...kept, ...[lo, hi].filter(c => c > 0.3 && c < L - 0.3)); cuts.sort((x, y) => x - y);
    }
    const crack = (s: number, rough: number): Crack => {
      const lean = (random() - 0.5) * rough * 1.6, turn = random() * 6.28, teeth: number[] = [];
      for (let k = 0; k < TEETH; k++) teeth.push((Math.cos((k / TEETH) * 6.28 + turn) * lean + (random() - 0.5) * rough) / step);
      return { at: at(s), teeth };
    };
    const ends = [crack(0, 0.1), ...cuts.map(c => crack(c, 0.42)), crack(L, 0.1)];
    for (let k = 0; k + 1 < ends.length; k++) {
      const mid = k ? cuts[k - 1] + ((cuts[k] ?? L) - cuts[k - 1]) / 2 : (cuts[0] ?? L) / 2;
      const halves = split && struck >= 0 && Math.abs(mid - struck) < 0.85 ? [-1, 1] : [0], seam = Array.from({ length: 8 }, () => (random() - 0.5) * 3);
      for (const half of halves) {
        const b1 = bit('plastic'); patch(g, b1, a, b, ends[k], ends[k + 1], half, seam);
        if (!empty(b1)) out.push({ bit: b1, a: ends[k].at, b: ends[k + 1].at });
      }
    }
  };
  let a = first;
  for (let i = first; i < last; i++) if (sw.brk[i + 1]) { run(a, i); a = i + 1; }
  run(a, last);
  return out;
}

/** The part of the trough and its cover between two cracks (`half`: only the left, -1, or right, 1, of it, split along `seam`). */
function patch(g: TrackGrid, out: Bit, lo: number, hi: number, A: Crack, B: Crack, half: number, seam: number[]) {
  const { sw, K } = g, PN = 2 * (K + 1);
  const tooth = (c: Crack, phi: number) => { const u = ((phi / (2 * Math.PI)) + 1) % 1 * TEETH, i = Math.floor(u), f = u - i; return Math.min(hi, Math.max(lo, c.at + c.teeth[i % TEETH] * (1 - f) + c.teeth[(i + 1) % TEETH] * f)); };
  // The corner at row u (between samples) and column j of a grid.
  const corner = (P: ArrayLike<number>, w: number, u: number, j: number): V => {
    const i = Math.min(hi - 1, Math.max(lo, Math.floor(u))), f = u - i, p = 3 * (i * w + j), q = p + 3 * w;
    return [P[p] + (P[q] - P[p]) * f, P[p + 1] + (P[q + 1] - P[p + 1]) * f, P[p + 2] + (P[q + 2] - P[p + 2]) * f];
  };
  const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const normalAt = (u: number, phi: number, sign: number): V => {
    const i = Math.min(hi, Math.max(lo, Math.round(u))), c = 3 * i, s = sign * Math.sin(phi), n = -sign * Math.cos(phi);
    return [s * sw.S[c] + n * sw.N[c], s * sw.S[c + 1] + n * sw.N[c + 1], s * sw.S[c + 2] + n * sw.N[c + 2]];
  };
  const r0 = Math.max(lo, Math.floor(Math.min(...A.teeth) + A.at)), r1 = Math.min(hi, Math.ceil(Math.max(...B.teeth) + B.at));
  // The trough: inner and outer walls, the rims along its top (or along the seam), and the torn ends.
  const phi = (j: number) => -WALL_ARC + (2 * WALL_ARC * j) / K, m = K / 2;
  const seamAt = (u: number) => { const x = u * 0.35, i = Math.floor(x), f = x - i; return m + Math.max(-1.8, Math.min(1.8, seam[i & 7] * (1 - f) + seam[(i + 1) & 7] * f)); };
  const cols: number[] = []; for (let j = half > 0 ? m - 2 : 0; j <= (half < 0 ? m + 2 : K); j++) cols.push(j);
  const limit = (j: number, u: number) => (half < 0 ? Math.min(j, seamAt(u)) : half > 0 ? Math.max(j, seamAt(u)) : j);
  const wall = (u: number, j: number, outer: boolean): V => {
    const x = limit(j, u), i = Math.min(K - 1, Math.floor(x)), f = x - i, col = (k: number) => (outer ? PN - 1 - k : k);
    return mix(corner(g.trough, PN, u, col(i)), corner(g.trough, PN, u, col(i + 1)), f);
  };
  const tint = (u: number): RGBA => { const i = 3 * PN * Math.min(hi, Math.max(lo, Math.round(u))); return [g.color[i], g.color[i + 1], g.color[i + 2], g.opacity]; };
  const own = tint((A.at + B.at) / 2), edge = pale(own);
  const S = out.clear;
  const solidAt = (i: number) => !(sw.tube[i] && sw.tube[i + 1]);
  for (let i = r0; i < r1; i++) {
    if (!solidAt(i)) continue;
    for (let q = 0; q + 1 < cols.length; q++) {
      const j = cols[q], k = cols[q + 1], pj = phi(j), pk = phi(k);
      const uj0 = Math.min(Math.max(i, tooth(A, pj)), tooth(B, pj)), uj1 = Math.max(Math.min(i + 1, tooth(B, pj)), tooth(A, pj)), uk0 = Math.min(Math.max(i, tooth(A, pk)), tooth(B, pk)), uk1 = Math.max(Math.min(i + 1, tooth(B, pk)), tooth(A, pk));
      if (uj1 - uj0 < 1e-4 && uk1 - uk0 < 1e-4) continue;
      for (const outer of [false, true]) {
        const a = wall(uj0, j, outer), b = wall(uk0, k, outer), c = wall(uk1, k, outer), d = wall(uj1, j, outer), s = outer ? 1 : -1;
        if (Math.abs(limit(j, i) - limit(k, i)) < 1e-6 && Math.abs(limit(j, i + 1) - limit(k, i + 1)) < 1e-6) continue;
        const na = normalAt(uj0, pj, s), nb = normalAt(uk0, pk, s), nc = normalAt(uk1, pk, s), nd = normalAt(uj1, pj, s);
        tri(S, a, b, c, na, nb, nc, own); tri(S, a, c, d, na, nc, nd, own);
      }
    }
    // Rims: the trough's own (in its color), or pale along the seam.
    for (const j of [cols[0], cols[cols.length - 1]]) {
      const p = phi(j), u0 = Math.max(i, tooth(A, p)), u1 = Math.min(i + 1, tooth(B, p));
      if (u1 - u0 < 1e-4) continue;
      quad(S, wall(u0, j, false), wall(u1, j, false), wall(u1, j, true), wall(u0, j, true), j === 0 || j === K ? own : edge);
    }
  }
  for (const c of [A, B]) {
    if (!solidAt(Math.min(hi - 1, Math.max(lo, Math.floor(c.at - 1e-3))))) continue;
    for (let q = 0; q + 1 < cols.length; q++) {
      const j = cols[q], k = cols[q + 1], uj = tooth(c, phi(j)), uk = tooth(c, phi(k));
      if (Math.abs(limit(j, uj) - limit(k, uk)) < 1e-6) continue;
      quad(S, wall(uj, j, false), wall(uk, k, false), wall(uk, k, true), wall(uj, j, true), edge);
    }
  }
  // The clear cover or tube: one thin sheet a side.
  if (!g.cover) return;
  const KC = g.KC, PC = 2 * (KC + 1), glass: RGBA = [0.8, 0.93, 1, g.coverOpacity], rim = pale(glass);
  for (let side = 0; side < 2; side++) {
    if (half && (half < 0) !== (side === 0)) continue;
    const s = side ? 1 : -1;
    for (let i = r0; i < r1; i++) {
      const f0 = sw.tube[i] ? 0 : WALL_ARC, f1 = sw.tube[i + 1] ? 0 : WALL_ARC, t0 = Math.PI - sw.open[i], t1 = Math.PI - sw.open[i + 1];
      if (t0 - f0 < 1e-3 && t1 - f1 < 1e-3) continue;
      for (let k = 0; k < KC; k++) {
        const p0 = s * (f0 + ((t0 - f0) * k) / KC), p1 = s * (f0 + ((t0 - f0) * (k + 1)) / KC), j = side * (KC + 1) + k;
        const a0 = Math.max(i, tooth(A, p0)), a1 = Math.min(i + 1, tooth(B, p0)), b0 = Math.max(i, tooth(A, p1)), b1 = Math.min(i + 1, tooth(B, p1));
        if (a1 <= a0 && b1 <= b0) continue;
        const a = corner(g.cover, PC, Math.min(a0, a1), j), b = corner(g.cover, PC, Math.min(b0, b1), j + 1), c = corner(g.cover, PC, b1, j + 1), d = corner(g.cover, PC, a1, j);
        const na = normalAt(i, p0, 1), nb = normalAt(i, p1, 1);
        // A torn edge is a little paler, so a clear tube's break can be seen.
        const ca = a0 > i ? rim : glass, cd = a1 < i + 1 ? rim : glass, cb = b0 > i ? rim : glass, cc = b1 < i + 1 ? rim : glass;
        tri(S, a, b, c, na, nb, nb, ca, cb, cc); tri(S, a, c, d, na, nb, na, ca, cc, cd);
      }
    }
  }
}

/* ---- Everything else ---- */

/** A drawn mesh (or one copy of an instanced one), where it stands. */
export interface Leaf { mesh: THREE.Mesh; at: THREE.Matrix4; middle: THREE.Vector3; r: number; tris: number; tint: THREE.Color | null; copies: number; /** Always handed on as plain triangles. */ plain?: boolean }

const triangles = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
const material = (m: THREE.Mesh) => (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;

/** Everything solid drawn under `root` as it stands now: not what is hidden, shrunk to nothing, glowing air, steam or smoke. */
export function leavesOf(root: THREE.Object3D, skip?: (o: THREE.Object3D) => boolean): Leaf[] {
  const out: Leaf[] = [], one = new THREE.Matrix4();
  root.updateWorldMatrix(true, true);
  const walk = (o: THREE.Object3D) => {
    if (o !== root && (!o.visible || skip?.(o))) return;
    const m = o as THREE.Mesh, im = o as THREE.InstancedMesh;
    if (m.isMesh && m.geometry.getAttribute('position')) {
      const mt = material(m), airy = mt.blending !== THREE.NormalBlending || (mt as THREE.Material).type === 'ShaderMaterial' || (mt.transparent && mt.opacity < 0.06) || m.userData.air;
      if (!airy) {
        const g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
        const copies = im.isInstancedMesh ? im.count : 1;
        for (let k = 0; k < copies; k++) {
          if (im.isInstancedMesh) { im.getMatrixAt(k, one); one.premultiply(m.matrixWorld); } else one.copy(m.matrixWorld);
          const s = one.getMaxScaleOnAxis(); if (s < 0.02) continue;
          let tint: THREE.Color | null = null;
          if (im.isInstancedMesh && im.instanceColor) { tint = new THREE.Color(); im.getColorAt(k, tint); }
          out.push({ mesh: m, at: one.clone(), middle: g.boundingSphere!.center.clone().applyMatrix4(one), r: g.boundingSphere!.radius * s, tris: triangles(g), tint, copies });
        }
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  return out;
}

/** How a picture on a material tints it on the whole (white if it cannot be read): for parts drawn without the picture. */
const tints = new WeakMap<THREE.Texture, THREE.Color>();
function tintOf(map: THREE.Texture | null): THREE.Color | null {
  if (!map?.image || typeof document === 'undefined') return null;
  let t = tints.get(map);
  if (!t) {
    t = new THREE.Color(1, 1, 1); tints.set(map, t);
    try {
      const c = document.createElement('canvas'); c.width = c.height = 4; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(map.image as CanvasImageSource, 0, 0, 4, 4);
      const d = g.getImageData(0, 0, 4, 4).data; let r = 0, gr = 0, b = 0; for (let i = 0; i < 64; i += 4) { r += d[i]; gr += d[i + 1]; b += d[i + 2]; }
      t.setRGB(r / 4080, gr / 4080, b / 4080, THREE.SRGBColorSpace);
    } catch { /* a picture that cannot be read: left untinted */ }
  }
  return t;
}
/** A leaf's own color, its picture's tint included. */
function colorOf(l: Leaf): THREE.Color { const m = material(l.mesh), c = (m.color ?? new THREE.Color(1, 1, 1)).clone(), t = tintOf(m.map ?? null); if (l.tint) c.multiply(l.tint); return t ? c.multiply(t) : c; }

/** The triangles of a leaf, handed out one by one: corners, normals, the color of each corner, and its place on the picture. */
function eachTriangle(l: Leaf, f: (p: [V, V, V], n: [V, V, V], c: [RGBA, RGBA, RGBA], t: [UV, UV, UV]) => void) {
  const g = l.mesh.geometry, pos = g.getAttribute('position'), nor = g.getAttribute('normal'), col = g.getAttribute('color'), idx = g.index, mt = material(l.mesh);
  const nm = new THREE.Matrix3().getNormalMatrix(l.at), v = new THREE.Vector3(), base = colorOf(l), uv = g.getAttribute('uv');
  const alpha = mt.transparent ? mt.opacity : 1, own = !!mt.vertexColors && !!col, flip = l.at.determinant() < 0;
  const n = idx ? idx.count : pos.count;
  for (let i = 0; i + 2 < n; i += 3) {
    const p: V[] = [], q: V[] = [], c: RGBA[] = [], t: UV[] = [];
    for (const k of flip ? [0, 2, 1] : [0, 1, 2]) {
      const j = idx ? idx.getX(i + k) : i + k;
      v.fromBufferAttribute(pos, j).applyMatrix4(l.at); p.push([v.x, v.y, v.z]); t.push(uv ? [uv.getX(j), uv.getY(j)] : [0, 0]);
      if (nor) { v.fromBufferAttribute(nor, j).applyMatrix3(nm).normalize(); q.push([v.x, v.y, v.z]); }
      c.push(own ? [base.r * col.getX(j), base.g * col.getY(j), base.b * col.getZ(j), alpha] : [base.r, base.g, base.b, alpha]);
    }
    if (!nor) { const fn = faceNormal(p[0], p[1], p[2]); q.push(fn, fn, fn); }
    f(p as [V, V, V], q as [V, V, V], c as [RGBA, RGBA, RGBA], t as [UV, UV, UV]);
  }
}

/** Whether a leaf keeps its own material (metal that reflects, or a picture on it) when it comes off whole. */
const fancy = (l: Leaf) => { const m = material(l.mesh); return !!m.map || (m.metalness ?? 0) > 0.8; };

/** Puts a leaf whole into a bit: small plain ones as triangles (they draw as one with the rest), others as a mesh sharing the leaf's shape. */
export function addWhole(b: Bit, l: Leaf) {
  if (!l.plain && (l.tris > 700 || (fancy(l) && l.copies <= 2))) {
    let mt: THREE.Material = material(l.mesh);
    if (l.tint) { mt = mt.clone(); mt.userData = { cloned: true }; (mt as THREE.MeshStandardMaterial).color.multiply(l.tint); }
    const m = new THREE.Mesh(l.mesh.geometry, mt); m.castShadow = l.mesh.castShadow; m.receiveShadow = l.mesh.receiveShadow; m.renderOrder = l.mesh.renderOrder;
    l.at.decompose(m.position, m.quaternion, m.scale); b.meshes.push(m); return;
  }
  const s = material(l.mesh).transparent ? b.clear : b.solid;
  // As eachTriangle and tri, in one tight loop: most of what breaks goes through here.
  const g = l.mesh.geometry, pos = g.getAttribute('position'), nor = g.getAttribute('normal'), col = g.getAttribute('color'), idx = g.index, mt = material(l.mesh);
  if (!nor) { eachTriangle(l, (p, n, c) => tri(s, p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2])); return; }
  const m = l.at.elements, k = new THREE.Matrix3().getNormalMatrix(l.at).elements, base = colorOf(l), a = mt.transparent ? mt.opacity : 1, own = !!mt.vertexColors && !!col;
  const P = new Float64Array(9), N = new Float64Array(9), J = [0, 0, 0], n = idx ? idx.count : pos.count;
  for (let i = 0; i + 2 < n; i += 3) {
    for (let q = 0; q < 3; q++) {
      const j = idx ? idx.getX(i + q) : i + q, x = pos.getX(j), y = pos.getY(j), z = pos.getZ(j), u = nor.getX(j), v = nor.getY(j), w = nor.getZ(j);
      J[q] = j; P[3 * q] = m[0] * x + m[4] * y + m[8] * z + m[12]; P[3 * q + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; P[3 * q + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      const nx = k[0] * u + k[3] * v + k[6] * w, ny = k[1] * u + k[4] * v + k[7] * w, nz = k[2] * u + k[5] * v + k[8] * w, L = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      N[3 * q] = nx / L; N[3 * q + 1] = ny / L; N[3 * q + 2] = nz / L;
    }
    const ux = P[3] - P[0], uy = P[4] - P[1], uz = P[5] - P[2], vx = P[6] - P[0], vy = P[7] - P[1], vz = P[8] - P[2];
    const back = (uy * vz - uz * vy) * (N[0] + N[3] + N[6]) + (uz * vx - ux * vz) * (N[1] + N[4] + N[7]) + (ux * vy - uy * vx) * (N[2] + N[5] + N[8]) < 0;
    for (let h = 0; h < 3; h++) {
      const q = back && h ? 3 - h : h, j = J[q], o = 3 * q;
      s.pos.push(P[o], P[o + 1], P[o + 2]); s.nor.push(N[o], N[o + 1], N[o + 2]);
      if (own) s.col.push(base.r * col.getX(j), base.g * col.getY(j), base.b * col.getZ(j), a); else s.col.push(base.r, base.g, base.b, a);
    }
  }
}

/** The most `rough` comes to. */
const ROUGH = 0.144;
/** A rough field, the same at the same place: what makes the cut between two cells ragged. */
const rough = (x: number, y: number, z: number, k: number) =>
  (Math.sin(x * 7.1 + y * 4.3 + k) * Math.sin(y * 6.7 - z * 5.1 + 2 * k) + 0.6 * Math.sin(z * 11.3 + x * 9.1 + 3 * k)) * 0.09;

/** Cuts a leaf along rough planes into the cells round `seeds`; each part goes to `into[cell]`. A solid one gets a wall's thickness at the cuts. */
export function cut(l: Leaf, seeds: THREE.Vector3[], into: Bit[], thick = 0.05) {
  const see = material(l.mesh).transparent, n = seeds.length;
  // The plane midway between each two seeds: its normal (toward the first) and how far along that it lies.
  const plane = new Float64Array(4 * n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const a = seeds[i], b = seeds[j], dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z, L = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    plane.set([dx / L, dy / L, dz / L, ((a.x + b.x) * dx + (a.y + b.y) * dy + (a.z + b.z) * dz) / 2 / L], 4 * (i * n + j));
  }
  const flat = (x: number, y: number, z: number, i: number, j: number) => { const o = 4 * (i * n + j); return x * plane[o] + y * plane[o + 1] + z * plane[o + 2] - plane[o + 3]; };
  /** How far p is on seed i's side of the ragged break between i and j. */
  const side = (p: V, i: number, j: number) => flat(p[0], p[1], p[2], i, j) + (i < j ? 1 : -1) * rough(p[0], p[1], p[2], Math.min(i, j) * 7 + Math.max(i, j));
  // A leaf with a picture on it keeps it: those faces go to a mesh of their own with the leaf's material, one for each cell.
  const seen = !see && !l.plain && material(l.mesh).map && l.mesh.geometry.getAttribute('uv') ? seeds.map(() => ({ pos: [] as number[], nor: [] as number[], uv: [] as number[] })) : null;
  const face = (i: number, a: C, b: C, d: C) => {
    if (!seen) { tri(see ? into[i].clear : into[i].solid, a.p, b.p, d.p, a.n, b.n, d.n, a.c, b.c, d.c); return; }
    const k = seen[i]; k.pos.push(...a.p, ...b.p, ...d.p); k.nor.push(...a.n, ...b.n, ...d.n); k.uv.push(...a.t, ...b.t, ...d.t);
  };
  interface C { p: V; n: V; c: RGBA; t: UV; cut: boolean }   // `cut`: the side from this corner to the next is a break
  const lerp = (a: C, b: C, t: number, cutHere: boolean): C => ({
    p: [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t, a.p[2] + (b.p[2] - a.p[2]) * t],
    n: [a.n[0] + (b.n[0] - a.n[0]) * t, a.n[1] + (b.n[1] - a.n[1]) * t, a.n[2] + (b.n[2] - a.n[2]) * t],
    c: [a.c[0] + (b.c[0] - a.c[0]) * t, a.c[1] + (b.c[1] - a.c[1]) * t, a.c[2] + (b.c[2] - a.c[2]) * t, a.c[3]], t: [a.t[0] + (b.t[0] - a.t[0]) * t, a.t[1] + (b.t[1] - a.t[1]) * t], cut: cutHere });
  const give = (poly: C[], i: number) => {
    const s = see ? into[i].clear : into[i].solid;
    for (let k = 1; k + 1 < poly.length; k++) face(i, poly[0], poly[k], poly[k + 1]);
    poly.forEach((a, k) => {
      if (!a.cut) return;
      const b = poly[(k + 1) % poly.length], back = (q: C): V => [q.p[0] - q.n[0] * thick, q.p[1] - q.n[1] * thick, q.p[2] - q.n[2] * thick];
      quad(s, a.p, b.p, back(b), back(a), pale(a.c));
    });
  };
  const place = (p: V[], nn: V[], c: RGBA[], t: UV[], deep: number) => {
    const mx = (p[0][0] + p[1][0] + p[2][0]) / 3, my = (p[0][1] + p[1][1] + p[2][1]) / 3, mz = (p[0][2] + p[1][2] + p[2][2]) / 3;
    const dist = (a: V, b: V) => { const x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]; return Math.sqrt(x * x + y * y + z * z); };
    const e = [dist(p[0], p[1]), dist(p[1], p[2]), dist(p[2], p[0])], long = Math.max(...e), reach = long * 0.67 + 0.16;
    let best = 0, bd = Infinity;
    for (let i = 0; i < n; i++) { const d = (seeds[i].x - mx) ** 2 + (seeds[i].y - my) ** 2 + (seeds[i].z - mz) ** 2; if (d < bd) { bd = d; best = i; } }
    const near: number[] = [];
    for (let j = 0; j < n; j++) if (j !== best && flat(mx, my, mz, best, j) < reach + ROUGH) near.push(j);
    const corner = (k: number): C => ({ p: p[k], n: nn[k], c: c[k], t: t[k], cut: false });
    if (!near.length) { face(best, corner(0), corner(1), corner(2)); return; }
    if (long > 0.45 && deep < 6) {                       // a large face: halve its longest side, so the break is ragged across it
      const k = e.indexOf(long), a = k, b = (k + 1) % 3, o = (k + 2) % 3, half = (x: number[], y: number[]) => x.map((v, i) => (v + y[i]) / 2);
      const mp = half(p[a], p[b]) as V, mn = half(nn[a], nn[b]) as V, mc = half(c[a], c[b]) as RGBA, mt = half(t[a], t[b]) as UV;
      place([p[a], mp, p[o]], [nn[a], mn, nn[o]], [c[a], mc, c[o]], [t[a], mt, t[o]], deep + 1); place([mp, p[b], p[o]], [mn, nn[b], nn[o]], [mc, c[b], c[o]], [mt, t[b], t[o]], deep + 1);
      return;
    }
    for (const i of [best, ...near]) {
      let poly: C[] = [corner(0), corner(1), corner(2)];
      for (const j of [best, ...near]) {
        if (j === i || poly.length < 3) continue;
        const d = poly.map(q => side(q.p, i, j)), next: C[] = [];
        poly.forEach((a, k) => {
          const h = (k + 1) % poly.length, b = poly[h];
          if (d[k] >= 0) next.push(d[h] >= 0 ? a : { ...a });
          if ((d[k] >= 0) !== (d[h] >= 0)) next.push(lerp(a, b, d[k] / (d[k] - d[h]), d[k] >= 0 ? true : a.cut));
        });
        poly = next;
      }
      if (poly.length >= 3) give(poly, i);
    }
  };
  eachTriangle(l, (p, nn, c, t) => place(p, nn, c, t, 0));
  seen?.forEach((k, i) => {
    if (!k.pos.length) return;
    const g = new THREE.BufferGeometry(); g.userData.torn = true;
    g.setAttribute('position', new THREE.Float32BufferAttribute(k.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(k.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(k.uv, 2));
    const m = new THREE.Mesh(g, material(l.mesh)); m.castShadow = l.mesh.castShadow; m.receiveShadow = l.mesh.receiveShadow; into[i].meshes.push(m);
  });
}

/** Seeds spread out over these points: each next one the farthest from those already chosen, nudged a little. */
export function spread(points: THREE.Vector3[], count: number, random: () => number, near: THREE.Vector3 | null = null): THREE.Vector3[] {
  if (!points.length) return [];
  const start = near ? points.reduce((a, p) => (p.distanceToSquared(near) < a.distanceToSquared(near) ? p : a)) : points[Math.floor(random() * points.length)];
  const out = [start.clone()], d = points.map(p => p.distanceToSquared(start));
  while (out.length < Math.min(count, points.length)) {
    let k = 0; for (let i = 1; i < points.length; i++) if (d[i] > d[k]) k = i;
    if (d[k] < 0.01) break;
    out.push(points[k].clone().add(new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(0.25)));
    points.forEach((p, i) => { d[i] = Math.min(d[i], p.distanceToSquared(points[k])); });
  }
  return out;
}

/** Some points of a leaf, at most about `most`. */
export function dots(l: Leaf, most = 40): THREE.Vector3[] {
  const pos = l.mesh.geometry.getAttribute('position'), step = Math.max(1, Math.floor(pos.count / most)), out: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i += step) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(l.at));
  return out;
}

/** Leaves at least this far across are cut; smaller ones come off whole. More triangles than this are never cut. */
const CUT_R = 0.95, CUT_MOST = 6500;
const isGlass = (l: Leaf) => { const m = material(l.mesh); return m.transparent && l.r > 0.9 && l.tris >= 200; };

/**
 * A thing made of `leaves` falls apart into about `count` parts (`seeds` given: into the cells round those), with
 * - parts that repeat (buckets, cabins, dominoes) each coming off by itself,
 * - curved glass (a globe, a bowl) in its own shards.
 */
export function breakApart(leaves: Leaf[], count: number, random: () => number, near: THREE.Vector3 | null = null, seeds: THREE.Vector3[] | null = null, stuff: Stuff = 'plastic'): Bit[] {
  const loose: { b: Bit; at: THREE.Vector3; r: number }[] = [], rest: Leaf[] = [], glass: Leaf[] = [];
  const many = seeds ? [] : leaves.filter(l => l.copies > 2 && l.r >= 0.2 && l.r < CUT_R).sort((a, b) => b.r - a.r);
  for (const l of many) { if (loose.length < 34 && !loose.some(o => o.at.distanceTo(l.middle) < o.r * 0.7)) loose.push({ b: bit(stuff), at: l.middle, r: l.r }); }
  for (const l of leaves) {
    if (loose.length && l.copies > 2 && l.r < CUT_R) {
      let best = loose[0], bd = Infinity; for (const o of loose) { const d = o.at.distanceTo(l.middle); if (d < bd) { bd = d; best = o; } }
      if (bd < best.r * 1.5) { addWhole(best.b, l); continue; }
    }
    (isGlass(l) ? glass : rest).push(l);
  }
  const out = loose.map(o => o.b);
  const big = rest.filter(l => l.r > CUT_R && l.tris <= CUT_MOST);
  const cells = seeds ?? spread((big.length ? big : rest).flatMap(l => dots(l)), count, random, near);
  if (cells.length && rest.length) {
    const parts = cells.map(() => bit(stuff));
    for (const l of rest) {
      if (l.r > CUT_R && l.tris <= CUT_MOST && cells.length > 1) { cut(l, cells, parts); continue; }
      let k = 0; for (let i = 1; i < cells.length; i++) if (cells[i].distanceToSquared(l.middle) < cells[k].distanceToSquared(l.middle)) k = i;
      addWhole(parts[k], l);
    }
    out.push(...parts);
  }
  for (const l of glass) {
    const shards = spread(dots(l, 160), Math.min(14, Math.max(4, Math.round(l.r * 6))), random, near), parts = shards.map(() => bit('glass'));
    cut(l, shards, parts, 0.03); out.push(...parts);
  }
  return out.filter(b => !empty(b));
}

/** The separate solids a merged shape is made of (an engine's boiler, cab, each wheel): each a leaf of its own, in plain color. */
export function solidsOf(l: Leaf): Leaf[] {
  const g = l.mesh.geometry, pos = g.getAttribute('position'), idx = g.index, n = idx ? idx.count : pos.count, up = Array.from({ length: pos.count }, (_, i) => i), at = new Map<string, number>();
  const root = (i: number): number => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`, o = at.get(key);
    if (o === undefined) at.set(key, i); else up[root(i)] = root(o);
  }
  const v = (i: number) => (idx ? idx.getX(i) : i), sets = new Map<number, number[]>();
  for (let i = 0; i + 2 < n; i += 3) { up[root(v(i))] = root(v(i + 1)); up[root(v(i + 1))] = root(v(i + 2)); }
  for (let i = 0; i + 2 < n; i += 3) { const r = root(v(i)); let s = sets.get(r); if (!s) sets.set(r, s = []); s.push(v(i), v(i + 1), v(i + 2)); }
  return [...sets.values()].map(s => {
    const own = new THREE.BufferGeometry(), box = new THREE.Box3(), p = new THREE.Vector3();
    for (const k of ['position', 'normal', 'color']) { const a = g.getAttribute(k); if (a) own.setAttribute(k, a); }
    own.setIndex(s);
    for (const i of s) box.expandByPoint(p.fromBufferAttribute(pos, i));
    return { ...l, mesh: new THREE.Mesh(own, l.mesh.material), middle: box.getCenter(new THREE.Vector3()).applyMatrix4(l.at), r: box.getSize(p).length() / 2 * l.at.getMaxScaleOnAxis(), tris: s.length / 3, plain: true };
  });
}

/** Things lying loose in a leaf's shape (the claw machine's prizes: `at` the middle of each, `r` its reach): each one's triangles to `into`, and what is left. */
export function spill(l: Leaf, things: { at: THREE.Vector3; r: number }[], into: Bit[]): Leaf | null {
  const g = l.mesh.geometry, pos = g.getAttribute('position'), idx = g.index, n = idx ? idx.count : pos.count, sets: number[][] = things.map(() => []), left: number[] = [];
  const inside = l.at.clone().invert(), k = l.at.getMaxScaleOnAxis(), at = Float64Array.from(things.flatMap(t => { const p = t.at.clone().applyMatrix4(inside); return [p.x, p.y, p.z, (k * k) / (t.r * t.r)]; }));
  let best = -1;
  for (let i = 0; i + 2 < n; i += 3) {
    const a = idx ? idx.getX(i) : i, px = pos.getX(a), py = pos.getY(a), pz = pos.getZ(a);
    // (One thing's triangles mostly follow each other, so the last one's is tried first.)
    let bd = Infinity;
    if (best >= 0) { const o = 4 * best, x = at[o] - px, y = at[o + 1] - py, z = at[o + 2] - pz; bd = (x * x + y * y + z * z) * at[o + 3]; }
    if (bd > 0.45) for (let o = 0; o < at.length; o += 4) { const x = at[o] - px, y = at[o + 1] - py, z = at[o + 2] - pz, d = (x * x + y * y + z * z) * at[o + 3]; if (d < bd) { bd = d; best = o / 4; } }
    (bd < 1 ? sets[best] : left).push(a, idx ? idx.getX(i + 1) : i + 1, idx ? idx.getX(i + 2) : i + 2);
  }
  const some = (s: number[]): Leaf => { const own = new THREE.BufferGeometry(); for (const a of Object.keys(g.attributes)) own.setAttribute(a, g.getAttribute(a)); own.setIndex(s); return { ...l, mesh: new THREE.Mesh(own, l.mesh.material), tris: s.length / 3, plain: true }; };
  sets.forEach((s, q) => { if (s.length) addWhole(into[q], some(s)); });
  return left.length ? some(left) : null;
}

/** Something put together from solids comes apart into them: those under `small` stay on what they are nearest to, those over `snap` break in two. */
export function comeApart(solids: Leaf[], small: number, snap: number, random: () => number, stuff: (l: Leaf) => Stuff): Bit[] {
  const main = solids.filter(l => l.r >= small), out: Bit[] = [];
  const own = main.map(l => {
    if (l.r < snap) { const b = bit(stuff(l)); addWhole(b, l); out.push(b); return [{ b, at: l.middle }]; }
    const pts = solidDots(l), a = pts.reduce((x, p) => (p.distanceToSquared(l.middle) > x.distanceToSquared(l.middle) ? p : x)), z = pts.reduce((x, p) => (p.distanceToSquared(a) > x.distanceToSquared(a) ? p : x));
    const t = 0.25 + random() * 0.15, seeds = [a.clone().lerp(z, t), z.clone().lerp(a, t * 0.8)], bits = seeds.map(() => bit(stuff(l)));
    cut(l, seeds, bits, 0.05); out.push(...bits); return bits.map((b, k) => ({ b, at: seeds[k] }));
  }).flat();
  for (const l of solids) if (l.r < small && own.length) addWhole(own.reduce((x, o) => (o.at.distanceToSquared(l.middle) < x.at.distanceToSquared(l.middle) ? o : x)).b, l);
  return out.filter(b => !empty(b));
}
const solidDots = (l: Leaf) => { const i = l.mesh.geometry.index!, p = l.mesh.geometry.getAttribute('position'); return Array.from({ length: i.count }, (_, k) => new THREE.Vector3().fromBufferAttribute(p, i.getX(k)).applyMatrix4(l.at)); };

/** One bit of all of these, unbroken. */
export function keepWhole(leaves: Leaf[], stuff: Stuff): Bit { const b = bit(stuff); for (const l of leaves) addWhole(b, l); return b; }

/** A round post from `y0` to `y1` at (x, z), its ends flat or snapped (ragged, pale). */
export function snapped(x: number, z: number, y0: number, y1: number, r: number, color: THREE.Color, brokenLow: number[] | null, brokenHigh: number[] | null): Bit {
  const b = bit('plastic'), s = b.solid, n = 10, own: RGBA = [color.r, color.g, color.b, 1], edge = pale(own);
  const at = (k: number, y: number): V => [x + Math.cos((k / n) * 6.2832) * r, y, z + Math.sin((k / n) * 6.2832) * r], out = (k: number): V => [Math.cos((k / n) * 6.2832), 0, Math.sin((k / n) * 6.2832)];
  const lo = (k: number) => y0 + (brokenLow?.[k % n] ?? 0), hi = (k: number) => y1 + (brokenHigh?.[k % n] ?? 0);
  for (let k = 0; k < n; k++) {
    const a = at(k, lo(k)), c = at(k + 1, lo(k + 1)), d = at(k + 1, hi(k + 1)), e = at(k, hi(k)), na = out(k), nc = out(k + 1);
    tri(s, a, d, c, na, nc, nc, own); tri(s, a, e, d, na, na, nc, own);
    // The ends dip in toward the middle where it snapped, like a broken stick.
    const top: V = [x, y1 - (brokenHigh ? 0.05 : 0), z], low: V = [x, y0 + (brokenLow ? 0.05 : 0), z], nt = faceNormal(top, d, e), nl = faceNormal(low, a, c);
    tri(s, top, d, e, nt, nt, nt, brokenHigh ? edge : own); tri(s, low, a, c, nl, nl, nl, brokenLow ? edge : own);
  }
  return b;
}
/** The ragged heights of a snapped post, for `snapped`: both sides of one break use the same. */
export const teeth = (random: () => number, rough = 0.22): number[] => { const lean = (random() - 0.5) * 2 * rough; return Array.from({ length: 10 }, (_, k) => Math.cos((k / 10) * 6.2832) * lean + (random() - 0.5) * rough); };

/** Bends a part (steel rails do not snap, they bend): along `axis` from `mid`, its ends drop by `k` times the distance squared, toward `down`. */
export function bend(b: Bit, mid: THREE.Vector3, axis: THREE.Vector3, down: THREE.Vector3, k: number) {
  for (const s of [b.solid, b.clear]) for (let i = 0; i < s.pos.length; i += 3) {
    const t = (s.pos[i] - mid.x) * axis.x + (s.pos[i + 1] - mid.y) * axis.y + (s.pos[i + 2] - mid.z) * axis.z, d = k * t * t;
    s.pos[i] += down.x * d; s.pos[i + 1] += down.y * d; s.pos[i + 2] += down.z * d;
  }
  for (const m of b.meshes) { const t = m.position.clone().sub(mid).dot(axis); m.position.addScaledVector(down, k * t * t); }
}

/** Darkens a part near `at` (a lightning strike, a blast): black there, its own color from `r` out. */
export function scorch(b: Bit, at: THREE.Vector3, r: number) {
  for (const s of [b.solid, b.clear]) for (let i = 0, c = 0; i < s.pos.length; i += 3, c += 4) {
    const d = Math.hypot(s.pos[i] - at.x, s.pos[i + 1] - at.y, s.pos[i + 2] - at.z) / r;
    if (d >= 1) continue;
    const k = 0.12 + 0.88 * d * d; s.col[c] *= k; s.col[c + 1] *= k; s.col[c + 2] *= k; s.col[c + 3] = s.col[c + 3] + (1 - s.col[c + 3]) * (1 - d) * 0.6;
  }
}
