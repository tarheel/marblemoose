/** What the world disasters' drawing shares with the other disasters' (disasters3d.ts makes one), and a few shapes they use. */
import * as THREE from 'three';
import type { Particles, Puff } from '../fx3d';
import type { View } from '../view';
import type { Terrain } from '../core/terrain';
import type { Disaster } from '../core/disasters';
import type { WorldEvent } from '../core/world/list';

export interface Stage {
  readonly view: View;
  readonly group: THREE.Group;
  /** Soft puffs: smoke, dust, snow and cloud; and fire and glow. */
  readonly smoke: Particles;
  readonly fire: Particles;
  /** The disasters' one point light (a new one would recompile every material). It fades by itself: set it every frame. */
  readonly light: THREE.PointLight;
  dust(x: number, y: number, z: number, color: number, size: number, grow: number, v: THREE.Vector3, life: number, alpha: number, late?: number, more?: Partial<Puff>): void;
  clod(x: number, y: number, z: number, color: number, speed?: number): void;
  /** Knocks a scenery prop over, or takes it away. */
  knock(id: number, dir: THREE.Vector3, wave: number, push: number): void;
  vanish(id: number): void;
  /** One jolt of the camera, dying away. */
  jolt(k: number): void;
  /** A dark crack racing across the ground from the middle of these points. */
  crack(points: { x: number; z: number }[], wide?: number): void;
  /** Takes the cracks away again (their ground has gone). */
  uncrack(): void;
  /** This is the ground now, until Rebuild. */
  ground(g: Terrain): void;
  /** The ground's height as drawn now. */
  height(x: number, z: number): number;
  /** How far a Rebuild has played the wreckage backward, 0 to 1 (0 when none is). */
  undo(): number;
  /** How lit the scene is, for things with their own shader. */
  lit(): number;
}

export interface WorldView {
  handle?(e: WorldEvent, d: Disaster | null): void;
  update(dt: number, d: Disaster | null): void;
  clear(): void;
  /** How dark it makes the sky and how hard the camera shakes, now. */
  dark?: number;
  shake?: number;
}

/** Value noise in three dimensions with octaves, for the shaders. */
export const NOISE = /* glsl */`
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm3(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 1.7; a *= 0.5; } return s / 0.9375; }
`;

export const day = (s: Stage) => 1 - 0.85 * (s.view.day?.night ?? 0);

/** A flat grid of `nu` by `nv` squares whose points are set every frame (or once), with room for a colour and alpha each. */
export function sheet(nu: number, nv: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, nu, nv), n = g.getAttribute('position').count;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4).fill(1), 4));
  return g;
}
