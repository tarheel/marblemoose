import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Quality } from './perf';

/**
 * The toy looks kit: materials and shapes for drawing pieces as polished toys. Drawing only; nothing here touches the
 * physics. Rules for anyone redrawing a piece with it are in docs/handoffs/LOOKS.md.
 *
 * Materials are shared: the same kind and color always gives the same material, so the renderer keeps one set of draw
 * state for all of them. Shapes are shared the same way when their sizes repeat. Both are marked `keep`, and
 * View.setMachines leaves them alone when it clears the old mechanisms. Never change a shared material or shape after
 * getting it (paint it a different color by asking for that color instead).
 *
 * The graphics level (View.setQuality calls setLooksLevel) decides a few things: painted metal has a clear lacquer coat
 * only at 'best'. Chrome and steel reflect an environment at full strength, as the steel marbles do: the built-in room
 * at 'simple' (where there is no environment light, and metal would look black), the environment in use at the other
 * levels (View.setEnv passes it on), where the scene's own environment light is turned down for everything else.
 */

let level: Quality = 'simple';
let room: THREE.Texture | null = null;
let env: THREE.Texture | null = null;
const mats = new Map<string, THREE.Material>();
const metals: THREE.MeshStandardMaterial[] = [];
const geos = new Map<string, THREE.BufferGeometry>();

/** Called by View.setQuality. A change of level drops the shared materials; mechanisms drawn after it get new ones. */
export function setLooksLevel(q: Quality, reflect: THREE.Texture, environment: THREE.Texture) {
  room = reflect; env = environment;
  if (q === level) return;
  level = q;
  for (const m of mats.values()) m.dispose();
  mats.clear(); metals.length = 0;
}

/** Called by View.setEnv: chrome and steel reflect this environment at 'nice' and 'best'. */
export function setLooksEnv(environment: THREE.Texture) {
  env = environment;
  if (level === 'simple') return;
  for (const m of metals) if (m.envMap !== env) { m.envMap = env; m.needsUpdate = true; }
}

const makers = new Map<string, () => THREE.Material>();
function shared<T extends THREE.Material>(key: string, make: () => T): T {
  let m = mats.get(key) as T | undefined;
  if (!m) { m = make(); m.userData.keep = true; m.userData.look = key; mats.set(key, m); makers.set(key, make); }
  return m;
}

/**
 * The kit's material of the same kind and color as `m`, made for the current graphics level; `m` itself if it is not
 * one of the kit's. View.setQuality hands the track's meshes (fixed parts, supports) through this after a change of
 * level, so they match it without the run being built again.
 */
export function relook(m: THREE.Material): THREE.Material {
  const key = m.userData.look as string | undefined, make = key ? makers.get(key) : undefined;
  return key && make ? shared(key, make) : m;
}

/** Shiny molded plastic, like a toy's body. */
export const plastic = (color: number) => shared('plastic:' + color, () => new THREE.MeshStandardMaterial({ color, roughness: 0.26, metalness: 0 }));

/** Painted metal: a glossy colored finish over metal. A clear lacquer coat at 'best' only (it costs a second highlight). */
export const paint = (color: number) => shared('paint:' + color, () => level === 'best'
  ? new THREE.MeshPhysicalMaterial({ color, roughness: 0.38, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.06 })
  : new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.15 }));

/** Metal: it reflects the room at 'simple' and the environment in use at the other levels, at full strength. */
function metal(color: number, roughness: number) {
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness: 1, envMap: level === 'simple' ? room : env, envMapIntensity: 1.1 });
  metals.push(m);
  return m;
}

/** Mirror-bright chrome. The color is a faint tint (white is plain chrome). */
export const chrome = (color = 0xf4f6fa) => shared('chrome:' + color, () => metal(color, 0.08));

/** Brushed steel: duller and softer than chrome. */
export const steel = (color = 0xc9ced6) => shared('steel:' + color, () => metal(color, 0.36));

/** Soft matte rubber, for feet, tires and grips. */
export const rubber = (color = 0x2a2d36) => shared('rubber:' + color, () => new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0 }));

/**
 * Clear glass or plastic, see-through. It writes no depth, so whatever uses it keeps (or sets) a render order that draws
 * it after the solid things behind it, as the trough and the globes already do. `both`: drawn from both sides, for a
 * single sheet with no thickness (a wall).
 */
export const clear = (color = 0xdff3ff, opacity = 0.22, both = false) => shared(`clear:${color}:${opacity}:${both}`, () =>
  new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.04, metalness: 0, depthWrite: false, side: both ? THREE.DoubleSide : THREE.FrontSide }));

let grain: THREE.Texture | null = null;
/** A small wood grain drawn once on a canvas (no image file): light streaks and a few darker lines, along the texture's v. */
function woodGrain(): THREE.Texture {
  if (grain) return grain;
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#d9d9d9'; x.fillRect(0, 0, 64, 256);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26; i++) {
    const at = rnd() * 64, w = 0.6 + rnd() * 2.4, shade = 150 + Math.floor(rnd() * 90);
    x.strokeStyle = `rgba(${shade},${shade},${shade},0.55)`; x.lineWidth = w;
    x.beginPath(); x.moveTo(at, 0);
    for (let y = 0; y <= 256; y += 16) x.lineTo(at + Math.sin(y / 40 + i) * 2.5, y);
    x.stroke();
  }
  grain = new THREE.CanvasTexture(c);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.colorSpace = THREE.SRGBColorSpace;
  return grain;
}

/** Varnished wood in a color (a warm tan by default), with a fine grain. */
export const wood = (color = 0xc8925a) => shared('wood:' + color, () => new THREE.MeshStandardMaterial({ color, map: woodGrain(), roughness: 0.55, metalness: 0 }));

/* Shapes */

const k3 = (n: number) => Math.round(n * 1000);
function shape<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geos.get(key) as T | undefined;
  if (!g) { g = make(); g.userData.keep = true; geos.set(key, g); }
  return g;
}

/** A box with rounded edges and corners, centered on the origin. `radius` is held under half the smallest side. */
export function roundedBox(w: number, h: number, d: number, radius: number, segments = 3): THREE.BufferGeometry {
  const r = Math.min(radius, 0.49 * Math.min(w, h, d));
  return shape(`rbox:${k3(w)}:${k3(h)}:${k3(d)}:${k3(r)}:${segments}`, () => new RoundedBoxGeometry(w, h, d, segments, r));
}

/**
 * A shape turned on a lathe round the Y axis, from a profile of [radius, height] pairs listed bottom to top. Start and
 * end the profile at radius 0 to close it.
 */
export function lathe(profile: [number, number][], segments = 32): THREE.BufferGeometry {
  return shape(`lathe:${segments}:${profile.map(([r, y]) => k3(r) + ',' + k3(y)).join(';')}`,
    () => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments));
}

/** A half sphere, flat side down, standing on the origin. */
export function dome(radius: number, segments = 32): THREE.BufferGeometry {
  return shape(`dome:${k3(radius)}:${segments}`, () => new THREE.SphereGeometry(radius, segments, Math.max(6, segments >> 2), 0, Math.PI * 2, 0, Math.PI / 2));
}

/** A ball. */
export function ball(radius: number, segments = 24): THREE.BufferGeometry {
  return shape(`ball:${k3(radius)}:${segments}`, () => new THREE.SphereGeometry(radius, segments, Math.max(6, segments >> 1)));
}

/** A short round post (a cylinder) standing on the origin's middle, of radius r and height h. */
export function post(r: number, h: number, segments = 24): THREE.BufferGeometry {
  return shape(`post:${k3(r)}:${k3(h)}:${segments}`, () => new THREE.CylinderGeometry(r, r, h, segments));
}

const UP = new THREE.Vector3(0, 1, 0);
/** A rod with rounded ends from a to b (a capsule), as a new mesh in place. Its shape is shared with rods of the same size. */
export function rod(a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material): THREE.Mesh {
  const len = a.distanceTo(b);
  const g = shape(`rod:${k3(radius)}:${k3(len)}`, () => new THREE.CapsuleGeometry(radius, len, 4, 12));
  const m = new THREE.Mesh(g, material);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  if (len > 0) m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  m.castShadow = true;
  return m;
}

/**
 * Any other shape made once and kept (marked `keep`, like the kit's own): `key` names it, `make` builds it the first time.
 * For a piece's own fixed-size shapes (an extruded outline, say), so redrawing the piece does not build them again.
 */
export function kept<T extends THREE.BufferGeometry>(key: string, make: () => T): T { return shape('kept:' + key, make); }

/** One part of a merged shape: a shape, moved to `at`, turned by `turn` (Euler angles, XYZ) and scaled by `size`. */
export interface Piece { geo: THREE.BufferGeometry; at?: [number, number, number]; turn?: [number, number, number]; size?: [number, number, number] }
const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3();
/**
 * Several small parts that share a material, merged into one shape (one draw call), made once under `key` and kept. Use
 * it for repeated small static parts: screws, feet, slats, rims. Only position, normal and uv are kept. No mirroring
 * (a negative size turns the faces inside out).
 */
export function merged(key: string, parts: () => Piece[]): THREE.BufferGeometry {
  return shape('merged:' + key, () => {
    const list = parts().map(p => {
      const g = new THREE.BufferGeometry();
      for (const n of ['position', 'normal', 'uv']) { const a = p.geo.getAttribute(n); if (a) g.setAttribute(n, a.clone()); }
      if (p.geo.index) g.setIndex(p.geo.index.clone());
      m4.compose(v4.set(...(p.at ?? [0, 0, 0])), q4.setFromEuler(e4.set(...(p.turn ?? [0, 0, 0]))), s4.set(...(p.size ?? [1, 1, 1])));
      return g.applyMatrix4(m4);
    });
    const mixed = list.some(g => !g.index) && list.some(g => g.index);
    const out = mergeGeometries(mixed ? list.map(g => (g.index ? g.toNonIndexed() : g)) : list)!;
    for (const g of list) g.dispose();
    return out;
  });
}

/** A mesh that casts a shadow, placed at (x, y, z). */
export function part(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z); m.castShadow = true;
  return m;
}
