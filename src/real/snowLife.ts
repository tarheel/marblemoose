import * as THREE from 'three';
import { Mesher, random, type Rect } from '../plants3d';
import { SNOW_ATLAS, SNOW_OUTLINES } from './snowProps';

/**
 * The realistic Snow's passers-by (Nice and Best): a shaggy yeti and emperor-like penguins, in place of the faceted
 * figures of life3d.ts. Each part has the same pivot and does the same motion as the faceted rig's part of that index
 * (life3d.ts RIGS: the yeti's body, two arms, two legs; the penguin's body, two flippers and two feet), so wander.ts and the rig's
 * motion are untouched. Textured from Snow's atlas (fur, feathers, skin painted by tools/snow/build.py), smooth shaded.
 */

const A = SNOW_ATLAS;
/** Where the passers-by's pictures are in Snow's atlas. Must match tools/snow/build.py. */
export const LIFE_ATLAS = {
  fur: [512, 768, 256, 256] as Rect, dark: [768, 768, 128, 128] as Rect, white: [896, 768, 128, 128] as Rect,
  yellow: [768, 896, 128, 128] as Rect, skin: [896, 896, 128, 128] as Rect,
};
const L = LIFE_ATLAS;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const mesher = () => new Mesher(A.size, SNOW_OUTLINES);

/**
 * An ellipsoid round `c` with radii `R`, textured from `rect` (around it, then down it; `around` times round). `shag`:
 * fur, as a ragged surface: clumps pushed out and drawn downward, so the outline is tufted, not smooth.
 */
function ellipsoid(m: Mesher, c: THREE.Vector3, R: THREE.Vector3, rect: Rect, o: { seg?: number; rings?: number; shag?: number; seed?: number; shade?: (n: THREE.Vector3) => number; tilt?: number } = {}) {
  const seg = o.seg ?? 12, rings = o.rings ?? 8, start = m.count, v = V(), n = V(), rnd = random(o.seed ?? 1);
  const clumps = Array.from({ length: 18 }, () => ({ d: V(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize(), k: rnd() }));
  for (let i = 0; i <= rings; i++) {
    const th = i / rings * Math.PI;
    for (let s = 0; s <= seg; s++) {
      const ph = s / seg * Math.PI * 2;
      n.set(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph));
      v.set(n.x * R.x, n.y * R.y, n.z * R.z);
      if (o.shag && i > 0 && i < rings) {
        let k = 0; for (const q of clumps) k = Math.max(k, q.k * Math.max(0, n.dot(q.d)) ** 6);
        const jag = ((s * 7 + i * 13) % 5) / 5 - 0.4;
        v.addScaledVector(n, o.shag * (0.5 * k + 0.35 * jag)); v.y -= o.shag * (0.6 * k + 0.3 * Math.max(0, jag)) * Math.sin(th);
      }
      if (o.tilt) v.applyAxisAngle(V(1, 0, 0), o.tilt);
      const nn = V(n.x / R.x, n.y / R.y, n.z / R.z).normalize();
      if (o.tilt) nn.applyAxisAngle(V(1, 0, 0), o.tilt);
      m.vert(v.add(c), nn, m.uvIn(rect, s / seg, i / rings), o.shade ? o.shade(nn) : 0.8 + 0.2 * (nn.y * 0.5 + 0.5));
    }
  }
  for (let i = 0; i < rings; i++) for (let s = 0; s < seg; s++) {
    const a = start + i * (seg + 1) + s, b = a + seg + 1;
    m.tri(a, a + 1, b); m.tri(a + 1, b + 1, b);
  }
  faceOut(m, start);
}

/** Turns every triangle added since `from` to face the way its corners' normals point. */
function faceOut(m: Mesher, from: number) {
  const P = m.p, N = m.n, I = m.idx, a = V(), b = V(), c = V(), f = V(), n = V();
  for (let t = 0; t < I.length; t += 3) {
    if (I[t] < from) continue;
    const [i, j, k] = [I[t], I[t + 1], I[t + 2]];
    a.fromArray(P, 3 * i); b.fromArray(P, 3 * j); c.fromArray(P, 3 * k);
    f.subVectors(b, a).cross(c.clone().sub(a));
    n.fromArray(N, 3 * i).add(V().fromArray(N, 3 * j)).add(V().fromArray(N, 3 * k));
    if (f.dot(n) < 0) { I[t + 1] = k; I[t + 2] = j; }
  }
}

/* ---------- The yeti (about 2.7 high, as the faceted one): body and head, two arms, two legs ---------- */

function yetiBody(): THREE.BufferGeometry {
  const m = mesher();
  // A shaggy barrel of a body with the head sunk into it, fur hanging down.
  ellipsoid(m, V(0, 1.5, -0.02), V(0.82, 1.0, 0.68), L.fur, { seg: 22, rings: 14, shag: 0.16, seed: 3 });
  // Broad hunched shoulders.
  ellipsoid(m, V(0, 2.1, -0.08), V(0.95, 0.42, 0.6), L.fur, { seg: 18, rings: 8, shag: 0.12, seed: 4 });
  // A mane of fur round the face, then the face: dark leathery skin set into it, looking forward.
  ellipsoid(m, V(0, 2.22, 0.22), V(0.46, 0.44, 0.38), L.fur, { seg: 16, rings: 10, shag: 0.1, seed: 5 });
  ellipsoid(m, V(0, 2.12, 0.5), V(0.3, 0.3, 0.2), L.skin, { seg: 12, rings: 8 });
  // A heavy brow of fur over the eyes, small dark eyes, a broad flat nose, a wide mouth.
  ellipsoid(m, V(0, 2.3, 0.6), V(0.3, 0.07, 0.12), L.fur, { seg: 10, rings: 5, shag: 0.04, seed: 7 });
  for (const x of [-0.11, 0.11]) ellipsoid(m, V(x, 2.19, 0.66), V(0.045, 0.04, 0.03), A.coal, { seg: 8, rings: 5, shade: () => 0.6 });
  ellipsoid(m, V(0, 2.08, 0.7), V(0.08, 0.05, 0.05), L.skin, { seg: 8, rings: 5, shade: () => 0.65 });
  ellipsoid(m, V(0, 1.97, 0.66), V(0.12, 0.025, 0.03), A.coal, { seg: 8, rings: 4, shade: () => 0.5 });
  return m.build();
}
function yetiArm(): THREE.BufferGeometry {
  const m = mesher();
  ellipsoid(m, V(0, -0.5, 0), V(0.25, 0.6, 0.24), L.fur, { seg: 12, rings: 9, shag: 0.08, seed: 11 });
  ellipsoid(m, V(0, -1.04, 0.03), V(0.16, 0.2, 0.12), L.skin, { seg: 10, rings: 6 });
  return m.build();
}
function yetiLeg(): THREE.BufferGeometry {
  const m = mesher();
  ellipsoid(m, V(0, -0.3, 0), V(0.3, 0.38, 0.3), L.fur, { seg: 12, rings: 8, shag: 0.08, seed: 13 });
  ellipsoid(m, V(0, -0.62, 0.1), V(0.24, 0.1, 0.38), L.skin, { seg: 10, rings: 6 });
  return m.build();
}

/* ---------- The penguin (about 1 high): body and head, two flippers ---------- */

/**
 * The penguin's body and head as one smooth lathe round the upright axis, its outline a teardrop that narrows to a neck
 * and rounds into the head. Each patch of feathers is a picture of its own (dark back and head, white front, a yellow
 * patch each side of the neck), with seams on the lathe's own lines so the edges are clean.
 */
function penguinBody(): THREE.BufferGeometry {
  const m = mesher();
  // Outline (height, radius), bottom to top.
  const prof: [number, number][] = [[0.02, 0], [0.05, 0.16], [0.15, 0.25], [0.3, 0.29], [0.45, 0.28], [0.58, 0.24], [0.68, 0.19],
    [0.76, 0.15], [0.82, 0.155], [0.9, 0.165], [0.97, 0.14], [1.02, 0.09], [1.05, 0]];
  const depth = 0.88;   // a little flatter front to back
  // Angles round from the front (+z), with the patches' edges among them.
  const angs = [-180, -150, -120, -100, -75, -55, -30, 0, 30, 55, 75, 100, 120, 150, 180].map(d => d * Math.PI / 180);
  const region = (y: number, deg: number): Rect => {
    const a = Math.abs(deg);
    if (y < 0.74 && a < 55) return L.white;
    if (y >= 0.76 && y < 0.9 && a >= 55 && a < 100) return L.yellow;   // the ear patch each side of the head
    return L.dark;
  };
  const p = V(), n = V();
  for (let i = 0; i < prof.length - 1; i++) {
    for (let s = 0; s < angs.length - 1; s++) {
      const midY = (prof[i][0] + prof[i + 1][0]) / 2, midA = (angs[s] + angs[s + 1]) / 2 * 180 / Math.PI, r = region(midY, midA), i0 = m.count;
      for (const [ii, ss] of [[i, s], [i, s + 1], [i + 1, s], [i + 1, s + 1]] as const) {
        const [y, rad] = prof[ii], a = angs[ss];
        // The outline's slope for the normal.
        const lo = prof[Math.max(0, ii - 1)], hi = prof[Math.min(prof.length - 1, ii + 1)];
        const dr = (hi[1] - lo[1]) / Math.max(1e-3, hi[0] - lo[0]);
        p.set(Math.sin(a) * rad, y, Math.cos(a) * rad * depth);
        // The head leans forward a little.
        if (y > 0.78) p.z += (y - 0.78) * 0.25;
        n.set(Math.sin(a), -dr, Math.cos(a) / depth).normalize();
        if (ii === 0) n.set(0, -1, 0); if (ii === prof.length - 1) n.set(0, 1, 0);
        // The yellow ear patch is brightest in its middle and darkens toward its edges, so it melts into the dark head.
        const ear = r === L.yellow ? Math.max(0.3, 1 - 2.4 * Math.max(Math.abs(Math.abs(a * 180 / Math.PI) - 77) / 45, Math.abs(y - 0.83) / 0.14)) : 1;
        m.vert(p, n, m.uvIn(r, (a / Math.PI + 1) * 2 % 1, y / 1.06), (0.75 + 0.25 * Math.min(1, y / 0.4)) * ear);
      }
      m.tri(i0, i0 + 1, i0 + 2); m.tri(i0 + 1, i0 + 3, i0 + 2);
    }
  }
  faceOut(m, 0);
  // The beak: a long dark upper part and an orange lower one, from the face forward and a little down; small dark eyes.
  ellipsoid(m, V(0, 0.92, 0.3), V(0.026, 0.022, 0.11), A.coal, { seg: 8, rings: 5, tilt: 0.25, shade: () => 0.7 });
  ellipsoid(m, V(0, 0.895, 0.28), V(0.022, 0.014, 0.09), A.carrot, { seg: 8, rings: 4, tilt: 0.25, shade: () => 0.9 });
  for (const x of [-0.085, 0.085]) ellipsoid(m, V(x, 0.95, 0.2), V(0.02, 0.022, 0.015), A.coal, { seg: 6, rings: 4, shade: () => 0.5 });
  return m.build();
}
/** A foot (its own part since 2026-12-18, so it can step): dark, flat, toes forward, under its pivot at the ground. */
function penguinFoot(): THREE.BufferGeometry {
  const m = mesher();
  ellipsoid(m, V(0, 0.02, 0.09), V(0.06, 0.02, 0.09), L.dark, { seg: 8, rings: 4 });
  return m.build();
}
function penguinFlipper(): THREE.BufferGeometry {
  const m = mesher();
  ellipsoid(m, V(0, -0.18, 0), V(0.025, 0.2, 0.07), L.dark, { seg: 10, rings: 6 });
  return m.build();
}

/** The realistic models of Snow's passers-by, by kind (wander.ts) and then by the rig part's index (life3d.ts RIGS). */
export const SNOW_LIFE: Record<string, (() => THREE.BufferGeometry)[]> = {
  yeti: [yetiBody, yetiArm, yetiLeg],
  penguin: [penguinBody, penguinFlipper, penguinFoot],
};
