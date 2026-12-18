import * as THREE from 'three';
import { Mesher, kitUv } from './moonProps3d';
import { KIT } from './moonAssets';
import type { RealRigPart } from './real/types';

/**
 * The realistic Moon's passers-by (Nice and Best), as replacement parts for today's rigs (src/life3d.ts RIGS: same
 * parts, pivots, copies and motion; src/real/types.ts RealRigPart): realistic grey-green aliens in the aliens' places
 * and a six-wheeled moon buggy with wire-mesh wheels in the rover's. Astronauts in white suits with gold visors are
 * built too, part for part like the aliens, for a Moon astronaut species. Every part wears the Moon's kit picture.
 * Models face +z, stand on y = 0, at the species' size. Generic: no flags, names or markings.
 */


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

/** A tapering limb from `a` to `b` with a joint ball halfway, into `m`. */
function limbInto(m: Mesher, a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, rect: readonly [number, number, number, number], shade: number) {
  const mid = a.clone().lerp(b, 0.5), rm = (r0 + r1) / 2;
  m.tube(a, mid, r0, rm, 8, rect, shade);
  ball(m, M4([mid.x, mid.y, mid.z], [0, 0, 0], [rm * 1.08, rm * 1.08, rm * 1.08]), rect, shade * 0.93, 8, 4);
  m.tube(mid, b, rm, r1, 8, rect, shade);
}

/**
 * A realistic alien's figure but its eyes, legs and feet, about 1.2 tall: a slight grey-green body, long arms hanging
 * with three long fingers, a long neck and a big smooth head.
 */
function alienFigure(): THREE.BufferGeometry {
  const m = new Mesher(), K = KIT;
  ball(m, M4([0, 0.68, 0], [0, 0, 0], [0.14, 0.2, 0.1]), K.skin, 1, 12, 8);                    // chest
  ball(m, M4([0, 0.47, 0], [0, 0, 0], [0.12, 0.08, 0.09]), K.skin, 0.9, 10, 5);                 // hips
  m.tube(V(0, 0.84, 0), V(0, 0.96, 0.01), 0.035, 0.03, 7, K.skin, 0.9);                         // neck
  ball(m, M4([0, 1.08, 0.02], [0.15, 0, 0], [0.2, 0.17, 0.19]), K.skin, 1, 16, 10);            // cranium
  ball(m, M4([0, 0.99, 0.08], [0.2, 0, 0], [0.09, 0.08, 0.1]), K.skin, 0.95, 12, 7);            // jaw, narrowing to the chin
  for (const s of [-1, 1]) {
    limbInto(m, V(s * 0.13, 0.82, 0), V(s * 0.19, 0.42, 0.04), 0.032, 0.022, K.skin, 0.95);    // arm
    for (const a of [-0.35, 0, 0.35]) m.tube(V(s * 0.19, 0.42, 0.04), V(s * (0.19 + Math.sin(a) * 0.05), 0.33, 0.06 + Math.cos(a) * 0.02), 0.012, 0.007, 4, K.skin, 0.9);
  }
  return m.build();
}
/**
 * An alien's thin leg (its own part since 2026-12-18, so it can step), from its hip pivot (0.46 up, 0.15 out) straight
 * down to just above the foot's pivot.
 */
function alienLeg(): THREE.BufferGeometry {
  const m = new Mesher();
  limbInto(m, V(0, 0.02, 0), V(0, -0.3, 0), 0.042, 0.028, KIT.skin, 0.95);
  return m.build();
}
/** The alien's eyes: big, slanted, dark and glossy (their own material). */
function alienEyes(): THREE.BufferGeometry {
  const m = new Mesher();
  for (const sx of [-1, 1]) ball(m, M4([sx * 0.08, 1.05, 0.17], [0, sx * 0.35, sx * -0.45], [0.07, 0.035, 0.035]), KIT.dark, 0.3, 10, 6);
  return m.build();
}
/** An alien's foot, under its pivot (0.13 up, 0.15 out): long and narrow. */
function alienFoot(): THREE.BufferGeometry {
  const m = new Mesher();
  ball(m, M4([0, -0.1, 0.06], [0, 0, 0], [0.045, 0.03, 0.1]), KIT.skin, 0.88, 8, 5);
  m.tube(V(0, 0.03, 0), V(0, -0.09, 0.02), 0.028, 0.03, 6, KIT.skin, 0.9);
  return m.build();
}

/** An astronaut's suit: torso, back pack, chest box, arms hanging a little out, legs down to the boots' pivots. */
function astronautSuit(): THREE.BufferGeometry {
  const m = new Mesher(), K = KIT;
  ball(m, M4([0, 0.74, 0], [0, 0, 0], [0.22, 0.26, 0.17]), K.white, 1, 12, 8);
  box(m, M4([0, 0.62, 0.15]), 0.2, 0.1, 0.06, K.panel, 0.85);
  box(m, M4([0, 0.78, -0.2]), 0.34, 0.42, 0.18, K.white, 0.9);
  box(m, M4([0, 1.02, -0.2]), 0.3, 0.06, 0.16, K.panel, 0.8);
  ball(m, M4([0, 0.5, 0], [0, 0, 0], [0.18, 0.09, 0.14]), K.white, 0.85, 10, 5);
  for (const s of [-1, 1]) {
    limbInto(m, V(s * 0.22, 0.9, 0), V(s * 0.27, 0.56, 0.08), 0.068, 0.058, K.white, 0.95);
    ball(m, M4([s * 0.27, 0.52, 0.09], [0, 0, 0], [0.055, 0.065, 0.05]), K.panel, 0.75, 8, 5);   // glove
    limbInto(m, V(s * 0.1, 0.48, 0), V(s * 0.16, 0.18, 0), 0.085, 0.07, K.white, 0.95);
  }
  return m.build();
}
/** The astronaut's helmet: a white shell with a gold visor bulging out the front. */
function astronautHelmet(): THREE.BufferGeometry {
  const m = new Mesher();
  ball(m, M4([0, 1.07, 0.01], [0, 0, 0], [0.16, 0.17, 0.16]), KIT.white, 1, 14, 10);
  ball(m, M4([0, 1.07, 0.055], [-0.1, 0, 0], [0.13, 0.115, 0.125]), KIT.gold, 1.2, 14, 8);
  return m.build();
}
/** A moon boot under its pivot (0.13 up): grey, chunky. */
function astronautBoot(): THREE.BufferGeometry {
  const m = new Mesher();
  m.tube(V(0, 0.06, 0), V(0, -0.06, 0), 0.075, 0.08, 8, KIT.panel, 0.8);
  box(m, M4([0, -0.1, 0.04]), 0.15, 0.06, 0.26, KIT.panel, 0.7);
  return m.build();
}

/** A wire-mesh wheel of the buggy: dark open mesh round a hub, with chevron treads; turns about its x axis. */
function wheel(): THREE.BufferGeometry {
  const m = new Mesher(), K = KIT, R = 0.28, W = 0.2, seg = 18;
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
  for (const x of [-0.52, 0.52]) m.tube(V(x, y, -1.0), V(x, y, 1.0), 0.03, 0.03, 6, K.panel, 0.9);
  for (const z of [-1.0, -0.72, 0, 0.72, 1.0]) m.tube(V(-0.62, y, z), V(0.62, y, z), 0.025, 0.025, 6, K.panel, 0.9);
  // Floor pan and foil-wrapped equipment boxes front and back.
  box(m, M4([0, y + 0.02, 0]), 0.82, 0.03, 1.1, K.panel, 0.75);
  box(m, M4([0, y + 0.12, 0.78]), 0.7, 0.2, 0.3, K.gold, 1.05);
  box(m, M4([0, y + 0.14, -0.8]), 0.74, 0.24, 0.32, K.dark, 0.9);
  // Two seats: a frame of tubes with a dark pad.
  for (const x of [-0.2, 0.2]) {
    box(m, M4([x, y + 0.12, 0.0]), 0.28, 0.04, 0.3, K.dark, 0.8);
    box(m, M4([x, y + 0.3, -0.16], [-0.25, 0, 0]), 0.28, 0.34, 0.04, K.dark, 0.8);
  }
  // Fenders over the six wheels (today's rover's wheel places): half shells over the tops, grey.
  for (const [x, z] of [[0.72, 0.72], [-0.72, 0.72], [0.72, 0], [-0.72, 0], [0.72, -0.72], [-0.72, -0.72]] as const) {
    const R = 0.36, seg = 8, i0 = m.count;
    for (let k = 0; k <= seg; k++) {
      const a = k / seg * Math.PI, n = V(0, Math.sin(a), Math.cos(a));
      for (const dx of [-0.13, 0.13]) m.vert(V(x + dx, 0.28 + Math.sin(a) * R, z + Math.cos(a) * R), n, kitUv(K.panel, dx > 0 ? 0.4 : 0, k / seg * 0.5), 0.95);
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

/**
 * The realistic Moon's replacement rigs, by species id: one { geo, mat } per part of today's rig in src/life3d.ts
 * (alien: body, face, two feet, two legs; rover: body, six wheels; astronaut: suit, helmet, two boots). `kit` is the kit picture.
 */
export function moonRigs(kit: THREE.Texture | null): Record<string, RealRigPart[]> {
  const mat = moonLifeMaterial(kit);
  const eyes = new THREE.MeshStandardMaterial({ map: kit, vertexColors: true, roughness: 0.12, metalness: 0.1 });
  eyes.userData.keep = true;
  const visor = new THREE.MeshStandardMaterial({ map: kit, vertexColors: true, roughness: 0.18, metalness: 0.6 });
  visor.userData.keep = true;
  return {
    alien: [{ geo: alienFigure(), mat }, { geo: alienEyes(), mat: eyes }, { geo: alienFoot(), mat }, { geo: alienLeg(), mat }],
    rover: [{ geo: buggy(), mat }, { geo: wheel(), mat }],
    astronaut: [{ geo: astronautSuit(), mat }, { geo: astronautHelmet(), mat: visor }, { geo: astronautBoot(), mat }],
  };
}

/**
 * The material the Moon's passers-by wear: the kit picture times the parts' own shades. Today's rigs tint each figure
 * (the aliens green, purple or teal); here only a third of that tint shows, so the aliens differ a little but keep
 * their skin's grey-green.
 */
export function moonLifeMaterial(kit: THREE.Texture | null): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: kit, vertexColors: true, roughness: 0.7, metalness: 0.05 });
  m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', THREE.ShaderChunk.color_vertex.replace('vColor.rgb *= instanceColor.rgb;', 'vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, 0.33);')); };
  m.customProgramCacheKey = () => 'moonLife';
  m.userData.keep = true;
  return m;
}
