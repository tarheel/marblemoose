import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CANDY_ATLAS, into, candyMaterial } from './candy3d';
import { unicornBody, unicornHead, unicornLeg, unicornWing, unicornMaterial } from './candyUnicorn3d';

/**
 * The realistic Candy trial's passers-by: the same figures as today's (src/life3d.ts RIGS: gummy snake, gingerbread
 * walker, gummy shark, gummy fish), the same parts in the same order, poses and motion, but smooth and textured from
 * the Candy atlas: gummies glassy and glowing a little, the gingerbread baked with white piped icing. Each species gives
 * one geometry per rig part, built at the rig's own size and pivots. The parts that today take a per-copy tint (the
 * snake's segments, sharks, fish) still take it; the rest are white or the material's color (gingerbread brown).
 */

const smooth = (r: number, w = 18, h = 12) => new THREE.SphereGeometry(r, w, h);
const at = (g: THREE.BufferGeometry, p: number[], rot: number[] = [0, 0, 0], s: number[] = [1, 1, 1]) => {
  g.scale(s[0], s[1], s[2]); g.rotateX(rot[0]); g.rotateY(rot[1]); g.rotateZ(rot[2]); g.translate(p[0], p[1], p[2]); return g;
};
/** Plain (untinted, mask 0) white or dark pieces: icing, eyes. `shade` darkens (0.08 is a black pupil). */
const plain = (g: THREE.BufferGeometry, shade: number) => into(g, CANDY_ATLAS.paper, shade);

/** Two eyes: white sugar and a dark centre, as today's but smooth. */
function eyes(x: number, y: number, z: number, r: number): THREE.BufferGeometry[] {
  return [-1, 1].flatMap(s => [
    plain(at(smooth(r * 1.8, 10, 8), [s * x, y, z]), 1),
    plain(at(smooth(r, 8, 6), [s * x, y, z + r * 1.2]), 0.08),
  ]);
}

/** A flat cookie piece with a rounded rim: a disc `r` across, `t` thick, facing +z. */
function cookieDisc(r: number, t: number, sy = 1): THREE.BufferGeometry {
  const prof: number[][] = [[0, -t / 2]];
  for (let k = 0; k <= 6; k++) { const a = -Math.PI / 2 + (k / 6) * Math.PI; prof.push([r - t / 2 + Math.cos(a) * t / 2, Math.sin(a) * t / 2]); }
  prof.push([0, t / 2]);
  const g = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 28);
  g.rotateX(Math.PI / 2); g.scale(1, sy, 1);
  return into(g, CANDY_ATLAS.cookie, 1, p => [0.5 + p.x / (2 * r), 0.5 + p.y / (2 * r)]);
}
/** A rounded cookie limb hanging from its pivot (top at the origin), flattened front to back. */
function cookieLimb(r: number, len: number): THREE.BufferGeometry {
  const g = new THREE.CapsuleGeometry(r, len - 2 * r, 6, 12); g.translate(0, -len / 2, 0); g.scale(1, 1, 0.7);
  return into(g, CANDY_ATLAS.cookie, 1, p => [0.5 + p.x, 0.5 + p.y * 0.5]);
}
/** A piped icing line through points (a thin tube). */
function piping(pts: number[][], r = 0.018): THREE.BufferGeometry {
  const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])));
  return plain(new THREE.TubeGeometry(c, Math.max(6, pts.length * 4), r, 5, false), 1);
}

/** Per species, one geometry maker per rig part (same order as RIGS in life3d.ts). */
export const CANDY_LIFE: Record<string, (() => THREE.BufferGeometry)[]> = {
  gummysnake: [
    // A segment: a soft gummy bead, a little squashed.
    () => into(at(smooth(0.2), [0, 0, 0], [0, 0, 0], [1, 0.9, 1.1]), CANDY_ATLAS.gummy, 1),
    () => mergeGeometries(eyes(0.08, 0.1, 0.12, 0.035))!,
  ],
  gingerbread: [
    () => mergeGeometries([
      at(cookieDisc(0.3, 0.13), [0, 1.08, 0]),
      at(cookieDisc(0.3, 0.13, 1.25), [0, 0.66, 0]),
      ...[0.78, 0.64, 0.5].map(y => plain(at(smooth(0.04, 8, 6), [0, y, 0.07], [0, 0, 0], [1, 1, 0.6]), 1)),
      ...[-1, 1].map(s => plain(at(smooth(0.035, 8, 6), [s * 0.1, 1.14, 0.07], [0, 0, 0], [1, 1, 0.6]), 0.12)),
      // A piped smile and a zigzag of icing round the waist.
      piping(Array.from({ length: 7 }, (_, k) => { const a = Math.PI * (1.15 + 0.7 * k / 6); return [Math.cos(a) * 0.11, 1.06 + Math.sin(a) * 0.08, 0.072]; })),
    ])!,
    () => mergeGeometries([cookieLimb(0.09, 0.36), piping([[-0.07, -0.29, 0.05], [-0.035, -0.31, 0.05], [0, -0.29, 0.05], [0.035, -0.31, 0.05], [0.07, -0.29, 0.05]])])!,
    () => mergeGeometries([cookieLimb(0.1, 0.42), piping([[-0.08, -0.34, 0.06], [-0.04, -0.36, 0.06], [0, -0.34, 0.06], [0.04, -0.36, 0.06], [0.08, -0.34, 0.06]])])!,
  ],
  shark: [
    () => {
      // A gummy shark: a smooth dorsal fin above the water and the body below it, all one gummy.
      const fin = new THREE.Shape(); fin.moveTo(-0.3, 0); fin.quadraticCurveTo(0.05, 0.25, 0.25, 0.75); fin.quadraticCurveTo(0.18, 0.3, 0.32, 0); fin.lineTo(-0.3, 0);
      const fg = new THREE.ExtrudeGeometry(fin, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 3, curveSegments: 10 });
      fg.translate(0, 0, -0.03); fg.rotateY(Math.PI / 2); fg.translate(0, -0.02, 0);
      return mergeGeometries([
        into(fg, CANDY_ATLAS.gummy, 1, p => [0.5 + p.z * 0.5, 0.5 + p.y * 0.5]),
        into(at(smooth(1, 20, 12), [0, -0.6, -0.4], [0, 0, 0], [0.42, 0.3, 1.5]), CANDY_ATLAS.gummy, 0.7),
      ])!;
    },
    () => {
      const tail = new THREE.Shape(); tail.moveTo(0, 0); tail.quadraticCurveTo(0.12, 0.25, 0.32, 0.5); tail.quadraticCurveTo(0.12, 0.15, 0.2, 0); tail.lineTo(0, 0);
      const g = new THREE.ExtrudeGeometry(tail, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 8 });
      g.translate(0, 0, -0.02); g.rotateY(-Math.PI / 2);
      return into(g, CANDY_ATLAS.gummy, 1, p => [0.5 + p.z, 0.5 + p.y]);
    },
  ],
  // The unicorn is already smooth (src/candyUnicorn3d.ts); the realistic look only gives it its pearly material.
  unicorn: [() => unicornBody(), unicornHead, unicornLeg, () => unicornWing(6, 4)],
  fish: [
    () => {
      const tail = new THREE.Shape(); tail.moveTo(0, 0); tail.lineTo(-0.12, 0.12); tail.quadraticCurveTo(-0.08, 0, -0.12, -0.12); tail.lineTo(0, 0);
      const tg = new THREE.ExtrudeGeometry(tail, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2, curveSegments: 6 });
      tg.translate(0, 0, -0.01); tg.rotateY(Math.PI / 2); tg.translate(0, 0, -0.24);
      return mergeGeometries([
        into(at(smooth(1, 16, 10), [0, 0, 0], [0, 0, 0], [0.09, 0.13, 0.28]), CANDY_ATLAS.gummy, 1),
        into(tg, CANDY_ATLAS.gummy, 1, p => [0.5 + p.z, 0.5 + p.y]),
        ...eyes(0.07, 0.04, 0.18, 0.02),
      ])!;
    },
  ],
};

/** The material for a species' figures: gummies glassy and glowing a little, gingerbread baked (its color the cookie's brown). */
export function candyLifeMaterial(species: string, atlas: THREE.Texture | null): THREE.MeshStandardMaterial {
  if (species === 'unicorn') return unicornMaterial();
  const m = candyMaterial(species === 'gingerbread' ? 'cookie' : 'gumdrop', atlas);
  if (species === 'gingerbread') m.color.setHex(0xc27a3e);
  return m;
}
