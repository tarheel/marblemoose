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
  /** Its neck's length and how much thicker it is all round (units), its head, how broad its face is, and its ears. */
  neck?: number; throat?: number; head?: number; face?: number; ears?: number;
  /** Its tail's length, and how much thicker it is all round (units). */
  tail?: number; brush?: number;
  /** How far its belly hangs (units). */
  belly?: number;
}
type V3 = [number, number, number];

/** The body in another build: its paws still on the ground, its middle where it was. */
export function shaped(b: Body, s: Shape): Body {
  const k = s.size ?? 1, trunk: V3 = [k * (s.long ?? 1), k * (s.deep ?? 1), k * (s.wide ?? 1)], paw = k * (s.paws ?? 1), head = k * (s.head ?? 1), neck = k * (s.neck ?? 1), ear = head * (s.ears ?? 1), tail = k * (s.tail ?? 1), fore = k * (s.legs ?? 1);
  const old = Object.fromEntries(b.bones.map(([n, , at]) => [n, at])), dy = (from: string, to: string) => old[from][1] - old[to][1];
  // The front legs say how high it stands; the hind legs are as long as that takes, so that all four paws meet the ground.
  const chest = paw * old.armCL[1] + fore * dy('armAL', 'armCL') + trunk[1] * dy('chest', 'armAL'), hips = chest - trunk[1] * dy('chest', 'hips');
  const hind = (hips - trunk[1] * dy('hips', 'legAL') - paw * old.legDL[1]) / dy('legAL', 'legDL');
  const scale = (n: string): V3 => /^(hips|spine|chest)$/.test(n) ? trunk : n === 'neck' ? [neck, neck, k * ((s.wide ?? 1) + 1) / 2] : n === 'head' || n === 'jaw' ? [head, head, head * (s.face ?? 1)] : n.startsWith('ear') ? [ear, ear, ear] : /^(armC|legD)/.test(n) ? [paw, paw, paw] : n.startsWith('arm') ? [k, fore, k] : n.startsWith('leg') ? [k, hind, k] : [tail, tail, tail];
  const by = b.bones.map(([n]) => scale(n)), at: Record<string, V3> = {}, num: Record<string, number> = {};
  b.bones.forEach(([n, up, o], i) => { num[n] = i; at[n] = up ? o.map((v, j) => at[up][j] + by[num[up]][j] * (v - old[up][j])) as V3 : [o[0], hips, o[2]]; });
  const mid = (r: Record<string, V3>) => (r.armCL[0] + r.legDL[0]) / 2, on = mid(old) - mid(at); for (const n in at) at[n][0] += on;
  const more = b.bones.map(([n]) => /^(arm[AB]|leg[ABC])/.test(n) ? s.limbs ?? 0 : n === 'neck' ? s.throat ?? 0 : n.startsWith('tail') ? s.brush ?? 0 : 0), soft = b.bones.map(([n]) => /^(hips|spine|chest)$/.test(n) ? s.belly ?? 0 : 0), waist = (old.spine[0] + old.hips[0]) / 2;

  const p = b.geo.getAttribute('position'), n = b.geo.getAttribute('normal'), ix = b.geo.getAttribute('skinIndex'), w = b.geo.getAttribute('skinWeight'), pos = new Float32Array(p.count * 3), nor = new Int8Array(p.count * 4), from = [0, 0, 0], out = [0, 0, 0], face = [0, 0, 0], to = [0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    from[0] = p.getX(i); from[1] = p.getY(i); from[2] = p.getZ(i); face[0] = n.getX(i); face[1] = n.getY(i); face[2] = n.getZ(i); out.fill(0); to.fill(0); let all = 0, fat = 0, sag = 0;
    for (let q = 0; q < 4; q++) {
      const much = w.getComponent(i, q); if (!much) continue; const o = ix.getComponent(i, q), name = b.bones[o][0]; all += much; fat += much * more[o]; sag += much * soft[o];
      for (let j = 0; j < 3; j++) { out[j] += much * (at[name][j] + by[o][j] * (from[j] - old[name][j])); to[j] += much * face[j] / by[o][j]; }
    }
    const long = Math.hypot(to[0], to[1], to[2]) || 1; sag *= Math.exp(-(((from[0] - waist) / 3.4) ** 2)) * Math.max(0, 0.25 - face[1]);
    for (let j = 0; j < 3; j++) { pos[3 * i + j] = out[j] / all + (to[j] / long) * (fat / all) + (j === 1 ? -sag : j === 2 ? face[2] * sag * 0.6 : 0); nor[4 * i + j] = Math.round((to[j] / long) * 127); }
  }
  const a = new THREE.BufferAttribute(pos, 3), c = new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nor, 4), 3, 0, true);
  const dress = (g: THREE.BufferGeometry) => { const o = new THREE.BufferGeometry(); for (const [name, v] of Object.entries(g.attributes)) o.setAttribute(name, v); o.setIndex(g.index); o.setAttribute('position', a); o.setAttribute('normal', c); return o; };
  const marks = Object.fromEntries(Object.entries(b.marks).map(([name, m]) => { const o = by[num[m.bone]]; return [name, { bone: m.bone, at: m.at.map((v, j) => at[m.bone][j] + o[j] * (v - old[m.bone][j])) as V3, r: m.r * o[1] }]; }));
  return { ...b, geo: dress(b.geo), fur: dress(b.fur), bones: b.bones.map(([name, up]) => [name, up, at[name]]), marks };
}
