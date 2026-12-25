import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MAX, type Pose } from './core/wander';

/**
 * Ear flicks and tail twitches for the passers-by (docs/handoffs/SCENERY.md): while an animal stands (grazing, resting,
 * looking), now and then an ear flicks or the tail wags. The ears and the tail stay in the model they are part of, so no
 * draw call is added: their points carry a mark (`flickAt`: the root they turn about, and which of the three they are)
 * and the vertex shader turns them by this frame's three angles, one set per figure (`flickNow`). When each goes is
 * worked out from the figure's own clock and seed, so no two animals flick together and nothing is remembered.
 */

/** Left ear, right ear, tail: how each is turned (axis; the angle at the height of a flick, rad), how often it gets the chance (seconds), how often it takes it, how long it lasts and how many beats. */
const PARTS = [
  { axis: [0.55, 0.25, -0.8], angle: 0.75, every: 2.3, odds: 0.55, secs: 0.34, beats: 2 },
  { axis: [0.55, -0.25, 0.8], angle: 0.75, every: 2.9, odds: 0.55, secs: 0.34, beats: 2 },
  { axis: [-0.35, 0.94, 0], angle: 0.6, every: 3.7, odds: 0.7, secs: 0.75, beats: 3 },
] as const;
/** A number from 0 to 1 for two others, always the same. */
const hash = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/**
 * The three angles now (radians), written into `out` at `at`: mostly 0. Eased (a sine under a sine), as much as the
 * figure has settled into its pause. No allocations.
 */
export function flicks(p: Pose, out: Float32Array, at = 0): void {
  const still = p.pause ? p.hold : 0;
  for (let k = 0; k < 3; k++) {
    out[at + k] = 0;
    if (still <= 0) continue;
    const F = PARTS[k], t = p.age / F.every + hash(p.seed, k + 1), cell = Math.floor(t);
    if (hash(cell + p.seed * 13.7, k + 5) > F.odds) continue;
    const u = ((t - cell) * F.every - hash(cell + p.seed * 7.3, k + 9) * (F.every - F.secs)) / F.secs;
    if (u <= 0 || u >= 1) continue;
    // The ears beat one way and back, the tail from side to side; both begin and end still.
    const env = Math.sin(Math.PI * u), beat = k < 2 ? Math.sin(Math.PI * F.beats * u) ** 2 : Math.sin(2 * Math.PI * F.beats * u) * env;
    out[at + k] = F.angle * still * env * beat;
  }
}

/** Joins a model's pieces, some of them marked to flick: `ear` 1 (left, +x), 2 (right) or `tail` 3, about the root `at`. */
export function flickable(pieces: { geo: THREE.BufferGeometry; which?: 1 | 2 | 3; at?: readonly [number, number, number] }[]): THREE.BufferGeometry {
  for (const q of pieces) {
    const n = q.geo.getAttribute('position').count, a = new Float32Array(4 * n);
    if (q.which && q.at) for (let i = 0; i < n; i++) { a[4 * i] = q.at[0]; a[4 * i + 1] = q.at[1]; a[4 * i + 2] = q.at[2]; a[4 * i + 3] = q.which; }
    q.geo.setAttribute('flickAt', new THREE.BufferAttribute(a, 4));
  }
  const g = mergeGeometries(pieces.map(q => q.geo))!;
  pieces.forEach(q => q.geo.dispose());
  const now = new THREE.InstancedBufferAttribute(new Float32Array(3 * MAX.walkers), 3);
  now.setUsage(THREE.DynamicDrawUsage); g.setAttribute('flickNow', now);
  return g;
}

const glsl = (k: number) => { const a = PARTS[k].axis, l = Math.hypot(...a); return `vec3(${a.map(x => (x / l).toFixed(4)).join(', ')})`; };
/** Makes a material turn a flickable model's ears and tail (for no other model: the marks must be there). */
export function flicking<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 flickAt; attribute vec3 flickNow;
      vec3 flickTurn(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      vec3 flAxis = flickAt.w < 1.5 ? ${glsl(0)} : flickAt.w < 2.5 ? ${glsl(1)} : ${glsl(2)};
      float flTurn = flickAt.w < 0.5 ? 0.0 : flickAt.w < 1.5 ? flickNow.x : flickAt.w < 2.5 ? flickNow.y : flickNow.z;
      objectNormal = flickTurn(objectNormal, flAxis, flTurn);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed = flickAt.xyz + flickTurn(transformed - flickAt.xyz, flAxis, flTurn);`);
  };
  m.customProgramCacheKey = () => 'flick';
  return m;
}
