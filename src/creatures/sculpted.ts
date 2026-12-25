/** What every sculpted creature's puppet shares: its place in the world, where its head turns, and values that follow with a little lag. */
import * as THREE from 'three';
import type { Creature, P3 } from '../core/creatures/creature';
import type { Rig } from './model';
import { Poser, V, clamp } from './pose';

const { hypot, atan2, max, exp } = Math;

/** A creature as drawn. `eyeAt` is where the camera is (a cat stares at it). */
export interface Puppet { group: THREE.Group; update(c: Creature, dt: number, eyeAt: THREE.Vector3): void; dispose(): void }

/** A value that follows another with a little lag. */
export class Soft { v: number; constructor(v = 0) { this.v = v; } to(w: number, dt: number, rate = 8) { this.v += (w - this.v) * (1 - exp(-dt * rate)); return this.v; } }

export abstract class Sculpted implements Puppet {
  readonly group = new THREE.Group();
  protected p: Poser;
  protected yaw = new Soft(); protected pitch = new Soft();
  constructor(readonly rig: Rig) { this.group.add(rig.group); this.p = new Poser(rig); }
  /** From the world to the creature's own axes. */
  protected local(q: P3) { return this.group.worldToLocal(V(q.x, q.y, q.z)); }
  protected place(c: Creature, stretch = V(1, 1, 1)) {
    this.group.position.set(c.x, c.y - c.sunk + c.air, c.z); this.group.rotation.y = -c.heading; this.group.scale.copy(stretch); this.group.updateMatrixWorld(true);
  }
  /** Which way the head turns to look at something, from a place in its own axes, no further than it can. */
  protected gaze(at: P3, from: THREE.Vector3, dt: number, yaw = 1.1, up = 0.7, down = 0.9, rate = 5) {
    const d = this.local(at).sub(from), h = hypot(d.x, d.z); this.yaw.to(clamp(atan2(d.z, max(0.01, d.x + (h < 1 ? 1 : 0))), -yaw, yaw), dt, rate); this.pitch.to(clamp(atan2(d.y, max(1, h)), -down, up), dt, rate);
  }
  abstract update(c: Creature, dt: number, eyeAt: THREE.Vector3): void;
  dispose() { this.rig.dispose(); for (const s of this.rig.skins) (s.material as THREE.Material).dispose(); this.rig.group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !this.rig.skins.includes(m as THREE.SkinnedMesh)) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); }
}
