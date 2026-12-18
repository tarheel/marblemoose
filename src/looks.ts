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

/** What a mesh's material looks like apart from its color: meshes that match here can share one material, colored per vertex. */
function lookKey(m: THREE.Material): string {
  const s = m as THREE.MeshStandardMaterial & { clearcoat?: number };
  return [m.type, s.roughness, s.metalness, s.emissive?.getHex(), s.emissiveIntensity, s.map?.uuid, s.envMap?.uuid, s.envMapIntensity, s.clearcoat,
    m.transparent, m.opacity, m.side, m.depthWrite, m.depthTest, s.flatShading, s.vertexColors].join('|');
}

/**
 * Static meshes under `root` (nothing in it may move afterward) baked into as few meshes as their looks allow: one per
 * material, or, where several materials differ only in color, one per look with the colors written into the shape
 * (vertex colors on a copy of the first material). Meshes that cast a shadow and those that do not, and different
 * render orders, stay apart, so the shadows and the see-through ordering are as before. Each mesh's place (its
 * transforms up to `root`, root's own included) is baked into the shape. Returns a group to put where `root` was (at
 * root's parent's origin). The shapes and any new materials are the piece's own (not kept), so View.setMachines
 * disposes them; kit materials that need no colors are used as they are.
 */
export function bake(root: THREE.Object3D): THREE.Group {
  root.updateMatrixWorld(true);
  const out = new THREE.Group(), base = root.parent ? new THREE.Matrix4().copy(root.parent.matrixWorld).invert() : new THREE.Matrix4();
  const sets = new Map<string, { mats: Set<THREE.Material>; parts: { mesh: THREE.Mesh; color: THREE.Color }[]; cast: boolean; receive: boolean; order: number }>();
  root.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || Array.isArray(mesh.material) || !mesh.visible) return;
    const m = mesh.material, key = `${lookKey(m)}#${mesh.castShadow}${mesh.receiveShadow}${mesh.renderOrder}`;
    let set = sets.get(key);
    if (!set) sets.set(key, set = { mats: new Set(), parts: [], cast: mesh.castShadow, receive: mesh.receiveShadow, order: mesh.renderOrder });
    set.mats.add(m); set.parts.push({ mesh, color: (m as THREE.MeshStandardMaterial).color ?? new THREE.Color(1, 1, 1) });
  });
  const mx = new THREE.Matrix4();
  for (const set of sets.values()) {
    const tint = set.mats.size > 1, first = [...set.mats][0];
    const geos = set.parts.map(({ mesh, color }) => {
      const g = new THREE.BufferGeometry(), own = (mesh.material as THREE.Material).vertexColors && mesh.geometry.getAttribute('color');
      for (const n of ['position', 'normal', 'uv']) { const a = mesh.geometry.getAttribute(n); if (a) g.setAttribute(n, a.clone()); }
      if (own) g.setAttribute('color', own.clone());
      if (mesh.geometry.index) g.setIndex(mesh.geometry.index.clone());
      let flat = g.index ? g.toNonIndexed() : g;
      if (flat !== g) g.dispose();
      mx.multiplyMatrices(base, mesh.matrixWorld);
      flat.applyMatrix4(mx);
      if (mx.determinant() < 0) {     // mirrored: turn the faces back the right way out
        for (const n of ['position', 'normal', 'uv']) {
          const a = flat.getAttribute(n) as THREE.BufferAttribute | undefined; if (!a) continue;
          for (let i = 0; i < a.count; i += 3) for (let c = 0; c < a.itemSize; c++) { const t = a.array[(i + 1) * a.itemSize + c]; a.array[(i + 1) * a.itemSize + c] = a.array[(i + 2) * a.itemSize + c]; a.array[(i + 2) * a.itemSize + c] = t; }
        }
      }
      // The shape's own vertex colors (a material with vertexColors), times the material's color when colors are merged.
      if (tint || first.vertexColors) {
        const n = flat.getAttribute('position').count, c = new Float32Array(n * 3), was = flat.getAttribute('color');
        const k = tint ? color : new THREE.Color(1, 1, 1);
        for (let i = 0; i < n; i++) {
          const r = was ? was.getX(i) : 1, gg = was ? was.getY(i) : 1, b = was ? was.getZ(i) : 1;
          c[3 * i] = r * k.r; c[3 * i + 1] = gg * k.g; c[3 * i + 2] = b * k.b;
        }
        flat.setAttribute('color', new THREE.BufferAttribute(c, 3));
      }
      return flat;
    });
    const has = (n: string) => geos.every(g => g.getAttribute(n));
    for (const g of geos) if (!has('uv')) g.deleteAttribute('uv');
    const geo = mergeGeometries(geos)!;
    for (const g of geos) g.dispose();
    let material = first;
    if (tint) {
      material = first.clone(); material.userData = {};
      (material as THREE.MeshStandardMaterial).color?.set(0xffffff); material.vertexColors = true;
      // A copy of the kit's chrome or steel still follows the environment (setLooksEnv), until it is thrown away.
      if (metals.includes(first as THREE.MeshStandardMaterial)) {
        const m = material as THREE.MeshStandardMaterial; metals.push(m);
        m.addEventListener('dispose', () => { const i = metals.indexOf(m); if (i >= 0) metals.splice(i, 1); });
      }
    }
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = set.cast; mesh.receiveShadow = set.receive; mesh.renderOrder = set.order;
    out.add(mesh);
  }
  return out;
}

/** After bake(root) gave `baked`: frees the old meshes' shapes, and their materials that are not the kit's and not used by `baked`. */
export function dropBaked(root: THREE.Object3D, baked: THREE.Object3D) {
  const used = new Set<THREE.Material>();
  baked.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !Array.isArray(m.material)) used.add(m.material); });
  root.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (!m.geometry.userData.keep) m.geometry.dispose();
    const mt = m.material as THREE.Material;
    if (!Array.isArray(mt) && !mt.userData.keep && !used.has(mt)) mt.dispose();
  });
}

/**
 * bake() for some of the meshes under `root` (at any depth; nothing among them may move relative to root afterward):
 * they, or the groups given, are taken out, and the baked meshes are added to root, in root's own frame. For a moving part
 * whose children all move with it, or for the still parts of a piece among moving ones. Every mesh given must be visible.
 * Call it while building, before anything is drawn (nothing old is disposed: it was never sent to the graphics card).
 */
export function bakeInto(root: THREE.Object3D, parts: Iterable<THREE.Object3D>): THREE.Mesh[] {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), tmp = new THREE.Group(), list = [...parts];
  for (const p of list) p.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh) return;
    const copy = new THREE.Mesh(m.geometry, m.material);
    copy.castShadow = m.castShadow; copy.receiveShadow = m.receiveShadow; copy.renderOrder = m.renderOrder; copy.visible = m.visible;
    copy.matrixAutoUpdate = false; copy.matrix.multiplyMatrices(inv, m.matrixWorld); tmp.add(copy);
  });
  for (const p of list) p.removeFromParent();
  const out = bake(tmp).children as THREE.Mesh[];
  for (const m of [...out]) root.add(m);
  return out;
}
