import * as THREE from 'three';
import { Mesher, kitUv } from './moonProps3d';
import { KIT } from './moonAssets';
import type { Pose } from './core/wander';

/**
 * The realistic Moon's passers-by (Nice and Best): a four-wheeled moon buggy with wire-mesh wheels, and astronauts in
 * white suits with gold visors who bound along in slow low-gravity hops. Same rig shape as src/life3d.ts (parts posed
 * every frame, each part one InstancedMesh for every figure of its kind), but each part wears the Moon's kit picture.
 * Models face +z, stand on y = 0, at the species' size (src/core/wander.ts: the buggy stands in for the rover, the
 * astronauts for the aliens, at their sizes). Generic: no flags, names or markings.
 */

export interface MoonMove { x: number; y: number; z: number; rx: number; ry: number; rz: number; sx: number; s: number }
export interface MoonRigPart {
  geo: () => THREE.BufferGeometry;
  n: number; at: [number, number, number][];
  move?: (k: number, p: Pose, o: MoonMove) => void;
  shadow?: boolean;
}
export interface MoonRig { parts: MoonRigPart[]; body?: (p: Pose, o: MoonMove) => void }

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Moves the corners added to `m` since `from` by `mat` (normals turned with it). */
function xform(m: Mesher, from: number, mat: THREE.Matrix4) {
  const nm = new THREE.Matrix3().getNormalMatrix(mat), p = V(), n = V();
  for (let i = from; i < m.count; i++) {
    p.set(m.p[3 * i], m.p[3 * i + 1], m.p[3 * i + 2]).applyMatrix4(mat);
    n.set(m.n[3 * i], m.n[3 * i + 1], m.n[3 * i + 2]).applyMatrix3(nm).normalize();
    m.p[3 * i] = p.x; m.p[3 * i + 1] = p.y; m.p[3 * i + 2] = p.z; m.n[3 * i] = n.x; m.n[3 * i + 1] = n.y; m.n[3 * i + 2] = n.z;
  }
}
const M4 = (at: [number, number, number], rot: [number, number, number] = [0, 0, 0], s: [number, number, number] = [1, 1, 1]) =>
  new THREE.Matrix4().compose(V(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V(...s));

/** A ball (or, scaled, an ellipsoid) of radius 1 moved by `mat`, wearing rectangle `r`. */
function ball(m: Mesher, mat: THREE.Matrix4, r: readonly [number, number, number, number], shade: number, seg = 12, rings = 8) {
  const prof: [number, number][] = [];
  for (let k = 0; k <= rings; k++) { const a = -Math.PI / 2 + k / rings * Math.PI; prof.push([Math.max(1e-4, Math.cos(a)), Math.sin(a)]); }
  const i0 = m.count;
  m.lathe(prof, seg, r, shade, -1);
  xform(m, i0, mat);
}
/** A box of size (x, y, z) moved by `mat`, each face wearing rectangle `r`. */
function box(m: Mesher, mat: THREE.Matrix4, sx: number, sy: number, sz: number, r: readonly [number, number, number, number], shade: number) {
  const i0 = m.count, h = V(sx / 2, sy / 2, sz / 2);
  const c = (x: number, y: number, z: number) => V(x * h.x, y * h.y, z * h.z);
  m.quad(c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1), r, shade, [0.5, 0.5]);
  m.quad(c(1, -1, -1), c(-1, -1, -1), c(-1, 1, -1), c(1, 1, -1), r, shade, [0.5, 0.5]);
  m.quad(c(1, -1, 1), c(1, -1, -1), c(1, 1, -1), c(1, 1, 1), r, shade, [0.5, 0.5]);
  m.quad(c(-1, -1, -1), c(-1, -1, 1), c(-1, 1, 1), c(-1, 1, -1), r, shade, [0.5, 0.5]);
  m.quad(c(-1, 1, 1), c(1, 1, 1), c(1, 1, -1), c(-1, 1, -1), r, shade, [0.5, 0.5]);
  m.quad(c(-1, -1, -1), c(1, -1, -1), c(1, -1, 1), c(-1, -1, 1), r, shade * 0.8, [0.5, 0.5]);
  xform(m, i0, mat);
}

/** A white suit's limb hanging from its pivot: upper and lower part with a fold at the joint, a boot or glove at the end. */
function limb(len: number, r: number, end: 'boot' | 'glove'): THREE.BufferGeometry {
  const m = new Mesher(), K = KIT;
  m.tube(V(0, 0, 0), V(0, -len * 0.5, 0.0), r, r * 0.92, 8, K.white, 0.95);
  ball(m, M4([0, -len * 0.5, 0], [0, 0, 0], [r * 1.05, r * 0.7, r * 1.05]), K.white, 0.88, 8, 4);
  m.tube(V(0, -len * 0.5, 0), V(0, -len, 0.0), r * 0.92, r * 0.85, 8, K.white, 0.92);
  if (end === 'boot') box(m, M4([0, -len - r * 0.35, r * 0.4]), r * 2.1, r * 0.8, r * 3.2, K.panel, 0.7);
  else ball(m, M4([0, -len - r * 0.4, 0], [0, 0, 0], [r * 0.95, r * 1.1, r * 0.8]), K.panel, 0.75, 8, 5);
  return m.build();
}

/** The astronaut's body: suit torso, life-support pack on the back, helmet with a gold visor; about 1.2 tall standing. */
function astronautBody(): THREE.BufferGeometry {
  const m = new Mesher(), K = KIT;
  ball(m, M4([0, 0.74, 0], [0, 0, 0], [0.22, 0.26, 0.17]), K.white, 1, 12, 8);               // torso
  box(m, M4([0, 0.6, 0.12]), 0.2, 0.1, 0.06, K.panel, 0.85);                                  // chest control box
  box(m, M4([0, 0.78, -0.2]), 0.34, 0.42, 0.18, K.white, 0.9);                                // back pack
  box(m, M4([0, 1.02, -0.2]), 0.3, 0.06, 0.16, K.panel, 0.8);
  ball(m, M4([0, 1.07, 0.01], [0, 0, 0], [0.16, 0.17, 0.16]), K.white, 1, 14, 10);           // helmet
  ball(m, M4([0, 1.07, 0.055], [-0.1, 0, 0], [0.13, 0.115, 0.125]), K.gold, 1.2, 14, 8);       // visor, bulging out the front
  ball(m, M4([0, 0.5, 0], [0, 0, 0], [0.17, 0.08, 0.13]), K.white, 0.85, 10, 5);             // hips
  return m.build();
}

/** A wire-mesh wheel of the buggy: dark open mesh round a hub, with chevron treads; turns about its x axis. */
function wheel(): THREE.BufferGeometry {
  const m = new Mesher(), K = KIT, R = 0.27, W = 0.2, seg = 18;
  const i0 = m.count;
  m.lathe([[R, -W / 2], [R * 1.02, -W / 4], [R * 1.02, W / 4], [R, W / 2]], seg, K.mesh, 1, 1);
  // Outward-facing tread: the lathe's axis is y; turn it so the wheel's axis is x.
  xform(m, i0, M4([0, 0, 0], [0, 0, Math.PI / 2]));
  for (const s of [-1, 1]) {
    const c = m.count, n = V(s, 0, 0);
    m.vert(V(s * W / 2, 0, 0), n, [0.5, 0.5], 0.5);
    for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2; m.vert(V(s * W / 2 * 0.95, Math.cos(a) * R * 0.98, Math.sin(a) * R * 0.98), n, [0.5, 0.5], 0.35); }
    for (let k = 0; k < seg; k++) s > 0 ? m.tri(c, c + 1 + k, c + 2 + k) : m.tri(c, c + 2 + k, c + 1 + k);
  }
  // Treads: small grey bars across the tire.
  for (let k = 0; k < 12; k++) {
    const a = k / 12 * Math.PI * 2;
    box(m, M4([0, Math.cos(a) * R * 1.03, Math.sin(a) * R * 1.03], [a, 0, 0]), W * 0.95, 0.015, 0.05, K.panel, 0.75);
  }
  return m.build();
}

/** The buggy's frame: an open grey chassis, gold-foil boxes, two seats, fenders over the wheels, a dish on a mast. */
function buggy(): THREE.BufferGeometry {
  const m = new Mesher(), K = KIT, y = 0.42;
  // Chassis rails and cross members.
  for (const x of [-0.42, 0.42]) m.tube(V(x, y, -0.95), V(x, y, 0.95), 0.03, 0.03, 6, K.panel, 0.9);
  for (const z of [-0.95, -0.3, 0.3, 0.95]) m.tube(V(-0.42, y, z), V(0.42, y, z), 0.025, 0.025, 6, K.panel, 0.9);
  // Floor pan and foil-wrapped equipment boxes front and back.
  box(m, M4([0, y + 0.02, 0]), 0.82, 0.03, 1.1, K.panel, 0.75);
  box(m, M4([0, y + 0.12, 0.78]), 0.7, 0.2, 0.3, K.gold, 1.05);
  box(m, M4([0, y + 0.14, -0.8]), 0.74, 0.24, 0.32, K.dark, 0.9);
  // Two seats: a frame of tubes with a dark pad.
  for (const x of [-0.2, 0.2]) {
    box(m, M4([x, y + 0.12, 0.0]), 0.28, 0.04, 0.3, K.dark, 0.8);
    box(m, M4([x, y + 0.3, -0.16], [-0.25, 0, 0]), 0.28, 0.34, 0.04, K.dark, 0.8);
  }
  // Fenders over the four wheels: half shells over the tops, grey.
  for (const [x, z] of [[0.62, 0.7], [-0.62, 0.7], [0.62, -0.7], [-0.62, -0.7]] as const) {
    const R = 0.35, seg = 8, i0 = m.count;
    for (let k = 0; k <= seg; k++) {
      const a = k / seg * Math.PI, n = V(0, Math.sin(a), Math.cos(a));
      for (const dx of [-0.13, 0.13]) m.vert(V(x + dx, 0.27 + Math.sin(a) * R, z + Math.cos(a) * R), n, kitUv(K.panel, dx > 0 ? 0.4 : 0, k / seg * 0.5), 0.95);
    }
    for (let k = 0; k < seg; k++) { const i = i0 + 2 * k; m.tri(i, i + 1, i + 2); m.tri(i + 1, i + 3, i + 2); }
  }
  // The dish on a mast at the front, tilted up.
  m.tube(V(0.25, y + 0.2, 0.85), V(0.25, y + 0.95, 0.85), 0.018, 0.018, 5, K.panel, 0.9);
  const d0 = m.count;
  m.lathe([[0, 0], [0.12, 0.012], [0.24, 0.05], [0.3, 0.09]], 16, K.white, 1, -1);
  m.lathe([[0, -0.012], [0.12, 0.0], [0.24, 0.038], [0.3, 0.078]], 16, K.panel, 0.8, 1);
  xform(m, d0, M4([0.25, y + 1.0, 0.85], [-0.9, 0, 0]));
  // A camera on a short post between the seats, and a hand grip.
  m.tube(V(-0.05, y + 0.2, 0.55), V(-0.05, y + 0.62, 0.55), 0.015, 0.015, 5, K.panel, 0.9);
  box(m, M4([-0.05, y + 0.68, 0.55]), 0.12, 0.09, 0.12, K.gold, 1.0);
  return m.build();
}

/** The buggy's wheels' places (x, axle height, z), as the rig's pivots. */
const WHEELS: [number, number, number][] = [[0.62, 0.27, 0.7], [-0.62, 0.27, 0.7], [0.62, 0.27, -0.7], [-0.62, 0.27, -0.7]];

/**
 * The hop: on the Moon walkers bound, both feet pushing together, and float up slowly (a sixth of Earth's pull). A
 * hop every 0.9 units walked, up to 0.22 high, a long flat arc; legs bend as they land and push off.
 */
const hop = (p: Pose) => (p.moving ? Math.abs(Math.sin(p.walked * Math.PI / 0.9)) : 0);

/** An alien's limb: thin and long, skin all the way, three long fingers or a narrow foot at the end. */
function alienLimb(len: number, r: number, end: 'hand' | 'foot'): THREE.BufferGeometry {
  const m = new Mesher(), K = KIT;
  m.tube(V(0, 0, 0), V(0, -len * 0.5, 0), r, r * 0.8, 7, K.skin, 0.95);
  ball(m, M4([0, -len * 0.5, 0], [0, 0, 0], [r * 0.95, r * 0.95, r * 0.95]), K.skin, 0.9, 7, 4);
  m.tube(V(0, -len * 0.5, 0), V(0, -len, 0), r * 0.8, r * 0.6, 7, K.skin, 0.92);
  if (end === 'foot') ball(m, M4([0, -len - r * 0.3, r * 0.8], [0, 0, 0], [r * 1.2, r * 0.5, r * 2.4]), K.skin, 0.85, 8, 5);
  else for (const a of [-0.35, 0, 0.35]) m.tube(V(0, -len, 0), V(Math.sin(a) * r * 3, -len - r * 3.2, r * 0.6), r * 0.35, r * 0.2, 4, K.skin, 0.9);
  return m.build();
}

/** A realistic alien's body, about 1.2 tall: a slight grey-green body, a long neck, a big smooth head with large dark eyes. */
function alienBody(): THREE.BufferGeometry {
  const m = new Mesher(), K = KIT;
  ball(m, M4([0, 0.66, 0], [0, 0, 0], [0.13, 0.2, 0.09]), K.skin, 1, 12, 8);                  // chest
  ball(m, M4([0, 0.46, 0], [0, 0, 0], [0.1, 0.08, 0.08]), K.skin, 0.9, 10, 5);                 // hips
  m.tube(V(0, 0.82, 0), V(0, 0.95, 0.01), 0.035, 0.03, 7, K.skin, 0.9);                       // neck
  ball(m, M4([0, 1.08, 0.02], [0.15, 0, 0], [0.2, 0.17, 0.19]), K.skin, 1, 16, 10);          // cranium
  ball(m, M4([0, 0.98, 0.08], [0.2, 0, 0], [0.09, 0.08, 0.1]), K.skin, 0.95, 12, 7);          // jaw, narrowing to the chin
  for (const sx of [-1, 1])                                                                     // the eyes: big, slanted, dark and glossy
    ball(m, M4([sx * 0.08, 1.05, 0.17], [0, sx * 0.35, sx * -0.45], [0.07, 0.035, 0.035]), K.dark, 0.25, 10, 6);
  return m.build();
}

export const MOON_RIGS: Record<string, MoonRig> = {
  /** Realistic aliens, in the aliens' places in wander.ts: slow, lanky strides; they stop and stare at the run. */
  alien: {
    parts: [
      { geo: alienBody, n: 1, at: [[0, 0, 0]], shadow: true },
      { geo: () => alienLimb(0.36, 0.03, 'hand'), n: 2, at: [[0.15, 0.8, 0], [-0.15, 0.8, 0]],
        move: (k, p, o) => { o.rx = p.moving ? Math.sin(p.walked * 3.2 + (k ? 0 : Math.PI)) * 0.4 : 0; o.rz = (k ? -1 : 1) * 0.12; } },
      { geo: () => alienLimb(0.42, 0.04, 'foot'), n: 2, at: [[0.06, 0.44, 0], [-0.06, 0.44, 0]],
        move: (k, p, o) => { o.rx = p.moving ? Math.sin(p.walked * 3.2 + (k ? Math.PI : 0)) * 0.45 : 0; } },
    ],
    body: (p, o) => { o.y = p.moving ? Math.abs(Math.cos(p.walked * 3.2)) * 0.03 : 0; o.rx = p.pause === 'look' ? -0.1 : 0.04; },
  },
  /** Astronauts (a Moon-only species): bounding hops. */
  astronaut: {
    parts: [
      { geo: astronautBody, n: 1, at: [[0, 0, 0]], shadow: true },
      { geo: () => limb(0.3, 0.068, 'glove'), n: 2, at: [[0.23, 0.9, 0], [-0.23, 0.9, 0]],
        move: (k, p, o) => { const h = hop(p); o.rx = -0.2 - h * 0.3; o.rz = (k ? -1 : 1) * (0.1 + h * 0.12); } },
      { geo: () => limb(0.4, 0.085, 'boot'), n: 2, at: [[0.1, 0.48, 0], [-0.1, 0.48, 0]],
        move: (k, p, o) => { const h = hop(p); o.rx = p.moving ? 0.15 - h * 0.45 : 0; o.rz = (k ? -1 : 1) * 0.06; } },
    ],
    body: (p, o) => {
      const h = hop(p);
      o.y = h * 0.22;
      o.rx = p.moving ? 0.18 : (p.pause === 'look' ? -0.12 : 0);     // leaning into the hop; looking up when stopped
    },
  },
  /** The rover's places in wander.ts, as a four-wheeled buggy. */
  rover: {
    parts: [
      { geo: buggy, n: 1, at: [[0, 0, 0]], shadow: true },
      { geo: wheel, n: 4, at: WHEELS, move: (_k, p, o) => { o.rx = p.walked / 0.27; } },
    ],
    body: (p, o) => { o.y = p.moving ? Math.abs(Math.sin(p.walked * 2.3)) * 0.03 : 0; },
  },
};

/** The material every Moon passer-by part wears: the kit picture times the parts' own shades. */
export function moonLifeMaterial(kit: THREE.Texture | null): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: kit, vertexColors: true, roughness: 0.7, metalness: 0.05 });
  m.userData.keep = true;
  return m;
}
