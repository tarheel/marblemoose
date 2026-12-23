/**
 * Moving a creature's skeleton (docs/handoffs/CREATURES.md). Every bone's turn is worked out in the creature's own axes
 * (forward x, up y, right z) from the root out, so limbs can be aimed at the places the core says hands and feet are.
 */
import * as THREE from 'three';
import type { Rig } from './model';

const { sin, cos, max, min, sqrt, PI } = Math;
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const Q = () => new THREE.Quaternion();
const X = V(1), Y = V(0, 1), Z = V(0, 0, 1);
export const rotX = (a: number) => Q().setFromAxisAngle(X, a), rotY = (a: number) => Q().setFromAxisAngle(Y, a), rotZ = (a: number) => Q().setFromAxisAngle(Z, a);
export const clamp = (v: number, a = 0, b = 1) => max(a, min(b, v));
/** Turned `yaw` to its right and `pitch` up. */
export const facing = (yaw: number, pitch: number) => rotY(-yaw).multiply(rotZ(pitch));
/** The turn whose x axis is `x` and whose y axis is as near `up` as it can be. */
export function frame(x: THREE.Vector3, up: THREE.Vector3): THREE.Quaternion {
  const a = x.clone().normalize(), c = V().crossVectors(a, up); if (c.lengthSq() < 1e-8) c.crossVectors(a, V(0.31, 0.2, 0.93)); c.normalize();
  return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, V().crossVectors(c, a), c));
}
/** Where the middle joint of a two-part limb goes, bent toward `pole`; the end is brought in if it is out of reach. */
export function joint(a: THREE.Vector3, end: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): { mid: THREE.Vector3; end: THREE.Vector3 } {
  const d = V().subVectors(end, a), far = d.length() || 1e-6, L = clamp(far, Math.abs(l1 - l2) * 1.02 + 0.01, (l1 + l2) * 0.998), u = d.divideScalar(far);
  const k = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = sqrt(max(0, l1 * l1 - k * k)), side = pole.clone().addScaledVector(u, -pole.dot(u));
  if (side.lengthSq() < 1e-6) side.set(0, 1, 0).addScaledVector(u, -u.y); side.normalize();
  return { mid: a.clone().addScaledVector(u, k).addScaledVector(side, h), end: a.clone().addScaledVector(u, L) };
}

export class Poser {
  /** Each bone's turn and place in the creature's own axes, once set this frame. */
  readonly w: Record<string, THREE.Quaternion> = {};
  readonly p: Record<string, THREE.Vector3> = {};
  private up: Record<string, string | null> = {};
  constructor(readonly rig: Rig) { for (const [n, parent] of rig.body.bones) { this.up[n] = parent; this.w[n] = Q(); this.p[n] = rig.rest[n].clone(); } }
  rest(n: string) { return this.rig.rest[n]; }
  span(a: string, b: string) { return this.rig.rest[a].distanceTo(this.rig.rest[b]); }
  /** Where a bone's joint is, from its parent's turn. */
  at(n: string): THREE.Vector3 {
    const u = this.up[n]; if (u) this.p[n].subVectors(this.rest(n), this.rest(u)).applyQuaternion(this.w[u]).add(this.p[u]); return this.p[n];
  }
  /** Turns a bone (in the creature's axes); `at` also moves its joint. */
  set(n: string, q: THREE.Quaternion, at?: THREE.Vector3) {
    const b = this.rig.bones[n], u = this.up[n]; this.w[n].copy(q);
    if (at) { this.p[n].copy(at); if (u) b.position.subVectors(at, this.p[u]).applyQuaternion(this.w[u].clone().invert()); else b.position.copy(at); }
    else { this.at(n); if (u) b.position.subVectors(this.rest(n), this.rest(u)); }
    if (u) b.quaternion.copy(this.w[u]).invert().multiply(q); else b.quaternion.copy(q);
  }
  /** Turns a bone with its parent, and by `q` more. */
  with(n: string, q?: THREE.Quaternion) { const w = this.w[this.up[n]!].clone(); if (q) w.multiply(q); this.set(n, w); }
  /** The turn that points the line from bone `a` to the rest place `to` along `dir`, starting from turn `from`. */
  aim(a: string, to: THREE.Vector3, dir: THREE.Vector3, from: THREE.Quaternion): THREE.Quaternion {
    const r = V().subVectors(to, this.rest(a)).applyQuaternion(from).normalize(); return Q().setFromUnitVectors(r, dir.clone().normalize()).multiply(from);
  }
  /** Points a two-part limb (a, b) so that the joint `c` comes to `end`. Returns where it got to. */
  limb(a: string, b: string, c: string, end: THREE.Vector3, pole: THREE.Vector3): THREE.Vector3 {
    const from = this.w[this.up[a]!], s = this.at(a).clone(), j = joint(s, end, this.span(a, b), this.span(b, c), pole);
    this.set(a, this.aim(a, this.rest(b), j.mid.clone().sub(s), from)); this.at(b);
    this.set(b, this.aim(b, this.rest(c), j.end.clone().sub(this.p[b]), this.w[a])); return j.end;
  }
}
export { PI, sin, cos };
