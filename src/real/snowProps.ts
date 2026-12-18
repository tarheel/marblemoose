import * as THREE from 'three';
import { Mesher, crown, cardAlong, random, onSphere, solid, type Rect } from '../plants3d';

/**
 * The realistic Snow's props (Nice and Best): snow-laden firs, bare winter trees, a snowman, snow-capped rocks and
 * drifts, built in code and textured from one atlas (public/snow/props.webp, made by tools/snow/build.py). Same kinds,
 * sizes and footprints as the faceted Snow props (src/core/scenery.ts, scenery3d.ts), so placing, hiding and the
 * disasters' take(id) work as before. Built with the realistic Meadow's tools (plants3d.ts): cut-out cards drawn as
 * their pictures' outlines, sorted outer and upper first; solid stand-ins for shadows at Nice.
 */

/** Where each picture is in Snow's atlas (pixels from the top left of the 1024 square). Must match tools/snow/build.py. */
export const SNOW_ATLAS = {
  size: 1024,
  bark: [0, 0, 128, 1024] as Rect, pineBark: [128, 0, 128, 1024] as Rect,
  fir: [[256, 0, 256, 256], [512, 0, 256, 256], [768, 0, 256, 256]] as Rect[],
  twigs: [[256, 256, 256, 256], [512, 256, 256, 256], [768, 256, 256, 256]] as Rect[],
  snow: [256, 512, 256, 256] as Rect, scarf: [512, 512, 256, 256] as Rect, carrot: [768, 512, 128, 128] as Rect, coal: [896, 512, 128, 128] as Rect,
  rock: [256, 768, 256, 256] as Rect,
};
const AT = SNOW_ATLAS;

/** The cut-out pictures' outlines (from the square's top left, 0 to 1), measured by `python3 tools/snow/build.py outlines`. */
export const SNOW_OUTLINES = new Map<Rect, readonly (readonly [number, number])[]>([
  [AT.fir[0], [[0.46, 0.232], [0.805, 0.305], [1, 0.379], [1, 0.762], [0.258, 0.762], [0, 0.573], [0, 0.444]]],
  [AT.fir[1], [[0.696, 0.271], [0.995, 0.401], [1, 0.457], [1, 0.681], [0.322, 0.759], [0, 0.541], [0, 0.222]]],
  [AT.fir[2], [[0.328, 0.203], [0.969, 0.346], [1, 0.478], [1, 0.669], [0.3, 0.724], [0, 0.624], [0, 0.4]]],
  [AT.twigs[0], [[0, 0.0551], [1, 0.0896], [1, 0.532], [0.547, 1], [0.44, 1], [0, 0.762]]],
  [AT.twigs[1], [[0.911, 0], [1, 0.346], [1, 0.751], [0.606, 1], [0.456, 1], [0, 0.408], [0, 0.0775], [0.561, 0]]],
  [AT.twigs[2], [[0.143, 0], [1, 0.156], [1, 0.891], [0.988, 0.945], [0.633, 1], [0.439, 1], [0, 0.828], [0, 0]]],
]);

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const mesher = () => new Mesher(AT.size, SNOW_OUTLINES);

/** A snow-laden fir about 4.6 high and 1.2 round (the faceted snowy pine's size): drooping branches in whorls, snow on them. */
function snowpine(seed = 31): THREE.BufferGeometry {
  const rnd = random(seed), m = mesher(), H = 4.6;
  m.tube([V(0, -0.05, 0), V(0, 1.4, 0), V(0, 3.1, 0), V(0, H - 0.15, 0)], [0.12, 0.09, 0.05, 0.02], 5, AT.pineBark, 0, 0.9, k => 0.4 + 0.15 * k);
  const levels = 11, out = V(), right = V(), up = V(), at = V(), nrm = V(), whorls: (() => void)[] = [];
  for (let l = 0; l < levels; l++) {
    // Whorls closer together toward the top, with more and longer branches there, so the crown is full to its tip.
    const f = l / (levels - 1), y = 0.55 + Math.pow(f, 0.85) * (H - 1.1), len = 1.4 * (1 - f) + 0.44, per = f > 0.65 ? 6 : f > 0.3 ? 5 : 4;
    for (let k = 0; k < per; k++) {
      // Branches weighed down by snow droop more than the Meadow's fir.
      const a = (k + (l % 2) * 0.5) / per * Math.PI * 2 + rnd() * 0.5, droop = 0.35 + 0.2 * rnd() - f * 0.15;
      const ay = y + rnd() * 0.12, shade = 0.6 + 0.4 * f + 0.1 * rnd(), cell = AT.fir[(l + k) % 3];
      whorls.push(() => {
        out.set(Math.cos(a) * Math.cos(droop), -Math.sin(droop), Math.sin(a) * Math.cos(droop));
        at.set(0, ay, 0);
        right.crossVectors(V(0, 1, 0), out).normalize();
        up.crossVectors(out, right).normalize();
        nrm.copy(up).multiplyScalar(0.7).addScaledVector(out, 0.6).normalize();
        cardAlong(m, at, out, right, len, len * (f < 0.85 ? 0.95 : 1.4), cell, nrm, shade);
        // The standing card's image bottom faces up (cardAlong puts the picture's top along -side), where the snow lies.
        // Near the top the branches are short and close together: the lying card alone fills them out.
        if (f < 0.85) cardAlong(m, at, out, up, len * 0.92, len * 0.6, cell, nrm, shade * 0.92);
      });
    }
  }
  for (const a of [0, Math.PI / 2]) {
    out.set(0, 1, 0); right.set(Math.cos(a), 0, Math.sin(a));
    cardAlong(m, V(0, H - 0.75, 0), out, right, 0.8, 0.5, AT.fir[0], V(Math.cos(a + 1.57), 0.5, Math.sin(a + 1.57)).normalize(), 1);
  }
  for (let k = whorls.length - 1; k >= 0; k--) whorls[k]();
  return m.build();
}

/**
 * A bare winter tree about 3 high and 1.8 round: a trunk, five limbs forking once into thinner branches (real
 * geometry, so it reads at any distance), and a few cards of fine twigs at the branch ends, dusted with snow.
 */
function bare(seed = 41): THREE.BufferGeometry {
  const rnd = random(seed), m = mesher();
  const top = V(0.06, 1.55, -0.04);
  const trunk = [V(0, -0.05, 0), V(0.01, 0.6, 0), V(0.04, 1.15, -0.02), top];
  m.tube(trunk, [0.17, 0.13, 0.11, 0.09], 6, AT.bark, 0, 0.5, k => 0.65 + 0.25 * k);
  const ends: { at: THREE.Vector3; dir: THREE.Vector3 }[] = [];
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * Math.PI * 2 + rnd() * 0.7, out = V(Math.cos(a) * 0.55, 0.85, Math.sin(a) * 0.55).normalize();
    const from = trunk[2].clone().lerp(top, 0.2 + 0.7 * rnd());
    const mid = from.clone().addScaledVector(out, 0.55 + 0.2 * rnd()), tip = mid.clone().addScaledVector(out, 0.5).add(V(0, 0.1, 0));
    m.tube([from, mid, tip], [0.065, 0.045, 0.02], 4, AT.bark, 0.5, 0.75, () => 0.72);
    for (let j = 0; j < 2; j++) {
      const side = onSphere(rnd, V()).multiplyScalar(0.55).add(out).add(V(0, 0.25, 0)).normalize();
      const s0 = mid.clone().lerp(tip, 0.2 + 0.5 * rnd()), s1 = s0.clone().addScaledVector(side, 0.45 + 0.2 * rnd());
      m.tube([s0, s1], [0.028, 0.01], 3, AT.bark, 0.75, 0.85, () => 0.75);
      ends.push({ at: s1, dir: side });
    }
    ends.push({ at: tip, dir: out });
  }
  // Twig cards at the branch ends, plus a crown of them round the top so the outline is fine and brushy, not a few sticks.
  const right = V(), up = V();
  for (const e of ends) {
    up.copy(e.dir).add(V(0, 0.4, 0)).normalize();
    right.crossVectors(up, onSphere(rnd, V())).normalize();
    m.card(e.at.clone().addScaledVector(e.dir, -0.15), right, up, 1.0, 1.0, AT.twigs[ends.indexOf(e) % 3], V(e.dir.x, 0.6, e.dir.z).normalize(), 0.85, 0.05, rnd() < 0.5);
  }
  crown(m, rnd, V(0.05, 2.3, -0.03), V(1.0, 0.7, 1.0), 18, 1.05, AT.twigs, -0.2);
  return m.build();
}

/** Turns every triangle added since `from` to face the way its corners' normals point (so the winding cannot be got wrong). */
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

/** A lumpy ball of packed snow (texture from the snow picture: around it, then down it), `r` round at `c`. */
function snowball(m: Mesher, rnd: () => number, c: THREE.Vector3, r: number, squash = 0.92) {
  const seg = 11, rings = 7, start = m.count, v = V(), n = V();
  const bumps = [0, 1, 2, 3].map(() => ({ d: onSphere(rnd, V()), k: 0.04 + rnd() * 0.05 }));
  for (let i = 0; i <= rings; i++) {
    const th = i / rings * Math.PI;
    for (let s = 0; s <= seg; s++) {
      const ph = s / seg * Math.PI * 2;
      n.set(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
      let k = 1; for (const b of bumps) k += b.k * Math.max(0, n.dot(b.d)) ** 2;
      v.set(n.x * r * k, n.y * r * k * squash, n.z * r * k).add(c);
      // Lighter on top, a little darker underneath where it sits in its own shade.
      m.vert(v, n, m.uvIn(AT.snow, s / seg, i / rings), 0.78 + 0.22 * (n.y * 0.5 + 0.5));
    }
  }
  for (let i = 0; i < rings; i++) for (let s = 0; s < seg; s++) {
    const a = start + i * (seg + 1) + s, b = a + seg + 1;
    m.tri(a, b, a + 1); m.tri(a + 1, b, b + 1);
  }
  faceOut(m, start);
}

/** A cone from `base` to `tip`, `r` round at its base, textured from rectangle `rect` (around, then along). */
function cone(m: Mesher, base: THREE.Vector3, tip: THREE.Vector3, r: number, rect: Rect, seg = 7, shade = 1) {
  m.tube([base, base.clone().lerp(tip, 0.5), tip], [r, r * 0.55, 0.004], seg, rect, 0, 1, () => shade, true);
}

/** A snowman about 2.3 high (the faceted one's size): three lumpy balls of packed snow, coal eyes and buttons, a carrot, stick arms, a knitted scarf and a hat. */
function snowman(seed = 51): THREE.BufferGeometry {
  const rnd = random(seed), m = mesher();
  snowball(m, rnd, V(0, 0.5, 0), 0.58, 0.88);
  snowball(m, rnd, V(0.02, 1.22, 0), 0.42);
  snowball(m, rnd, V(0, 1.76, 0.01), 0.3, 0.95);
  // Carrot nose, pointing forward (+z), a little up.
  cone(m, V(0, 1.77, 0.27), V(0.02, 1.8, 0.62), 0.055, AT.carrot, 7, 1);
  // Coal: two eyes, a smile of five, three buttons.
  const coal = (p: THREE.Vector3, r: number) => {
    const g = new THREE.IcosahedronGeometry(r, 0), P = g.getAttribute('position'), N = g.getAttribute('normal'), i0 = m.count, w = V(), nv = V();
    for (let i = 0; i < P.count; i++) { w.fromBufferAttribute(P, i).add(p); nv.fromBufferAttribute(N, i); m.vert(w, nv, m.uvIn(AT.coal, 0.5 + 0.4 * nv.x, 0.5 + 0.4 * nv.y), 1); }
    for (let i = 0; i < P.count; i += 3) m.tri(i0 + i, i0 + i + 1, i0 + i + 2);
    g.dispose();
  };
  for (const x of [-0.1, 0.1]) coal(V(x, 1.86, 0.27), 0.04);
  for (let k = 0; k < 5; k++) { const a = (k - 2) * 0.32; coal(V(Math.sin(a) * 0.17, 1.64 + Math.abs(k - 2) * 0.025, 0.25 + Math.cos(a) * 0.02), 0.025); }
  for (const y of [1.36, 1.2, 1.04]) coal(V(0.02, y, 0.4 - Math.abs(y - 1.2) * 0.35), 0.045);
  // Stick arms: each a branch with a forked tip.
  for (const sx of [1, -1]) {
    const from = V(sx * 0.36, 1.32, 0), mid = V(sx * 0.75, 1.55, 0.05), tip = V(sx * 1.02, 1.8, 0.02);
    m.tube([from, mid, tip], [0.035, 0.026, 0.012], 4, AT.bark, 0.2, 0.3, () => 0.8);
    m.tube([mid.clone().lerp(tip, 0.4), V(sx * 0.98, 1.6, 0.12)], [0.016, 0.006], 3, AT.bark, 0.3, 0.33, () => 0.8);
  }
  // A knitted scarf round the neck and a tail hanging down the front.
  const ring: THREE.Vector3[] = [];
  for (let k = 0; k <= 12; k++) { const a = k / 12 * Math.PI * 2; ring.push(V(Math.sin(a) * 0.3, 1.52 + 0.02 * Math.sin(a * 2), Math.cos(a) * 0.3)); }
  m.tube(ring, ring.map(() => 0.065), 6, AT.scarf, 0, 1, () => 0.9);
  m.tube([V(0.13, 1.5, 0.3), V(0.17, 1.32, 0.39), V(0.2, 1.12, 0.41)], [0.06, 0.055, 0.05], 5, AT.scarf, 0, 0.6, () => 0.85);
  // A black hat: a brim and a crown (the coal's dark color).
  m.tube([V(0, 1.98, 0), V(0, 2.02, 0)], [0.3, 0.3], 14, AT.coal, 0, 1, () => 0.9, true);
  m.tube([V(0, 2.0, 0), V(0, 2.3, 0)], [0.19, 0.2], 14, AT.coal, 0, 1, () => 0.95, true);
  return m.build();
}

/**
 * A rock about 1 high and 1.4 round with a cap of snow on everything that faces up: lumpy, flattened; the sides from
 * the rock picture (projected from the side each faces), the tops from the snow picture (projected from above).
 */
function icerock(seed = 61): THREE.BufferGeometry {
  const rnd = random(seed), m = mesher(), a = V(), b = V(), c = V(), fn = V();
  for (const [r, x, z, sq, detail] of [[0.7, 0, 0, 0.8, 2], [0.38, 0.62, 0.32, 0.85, 1]] as const) {
    const g = new THREE.IcosahedronGeometry(1, detail), p = g.getAttribute('position'), v = V();
    const bumps = [0, 1, 2, 3, 4].map(() => ({ d: onSphere(rnd, V()), k: 0.12 + rnd() * 0.18 }));
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      let s = 1;
      for (const q of bumps) s += q.k * Math.max(0, v.dot(q.d)) ** 3 - 0.05;
      v.multiplyScalar(s * r);
      v.y = Math.max(v.y * sq, -0.08 * r);
      p.setXYZ(i, v.x + x, v.y + r * sq * 0.62, v.z + z);
    }
    const vn = g.clone(); vn.computeVertexNormals(); const nn = vn.getAttribute('normal');
    const idx = g.index, tris = idx ? idx.count / 3 : p.count / 3, get = (k: number) => (idx ? idx.getX(k) : k);
    for (let t = 0; t < tris; t++) {
      a.fromBufferAttribute(p, get(3 * t)); b.fromBufferAttribute(p, get(3 * t + 1)); c.fromBufferAttribute(p, get(3 * t + 2));
      fn.subVectors(c, b).cross(V().subVectors(a, b)).normalize();
      // Snow lies where the face is near level, a ragged line by a little noise on where it stops.
      const mid = V().add(a).add(b).add(c).multiplyScalar(1 / 3);
      const snowy = fn.y > 0.5 + 0.18 * Math.sin(mid.x * 9.1 + mid.z * 7.3);
      const ax = Math.abs(fn.x), az = Math.abs(fn.z), i0 = m.count;
      for (const [q, k] of [[a, 0], [b, 1], [c, 2]] as const) {
        const n = V().fromBufferAttribute(nn, get(3 * t + k));
        const uv = snowy ? m.uvIn(AT.snow, (q.x + 0.8) / 1.9, (q.z + 0.8) / 1.9)
          : m.uvIn(AT.rock, ((ax >= az ? q.z : q.x) + 0.8) / 1.9, 1 - q.y / 1.2);
        m.vert(q, n, uv, snowy ? 1 : 0.62 + 0.38 * Math.min(1, q.y / 0.5));
      }
      m.tri(i0, i0 + 1, i0 + 2);
    }
    vn.dispose(); g.dispose();
  }
  return m.build();
}

/** A snow drift about 0.5 high and 2.6 long, lying along the ground: a wind-shaped mound with a steeper lee side. */
function drift(seed = 71): THREE.BufferGeometry {
  const rnd = random(seed), m = mesher(), rings = 5, seg = 16, start = m.count, v = V(), n = V();
  const ph = [rnd() * 6, rnd() * 6, rnd() * 6];
  const height = (x: number, z: number) => {
    // An elongated mound (1.35 by 0.95), its crest toward the lee (+x), and a smaller lobe beside it.
    const e = Math.max(0, 1 - (((x - 0.1) / 1.35) ** 2 + (z / 0.95) ** 2));
    const lobe = Math.max(0, 1 - (((x - 0.75) / 0.6) ** 2 + ((z - 0.45) / 0.5) ** 2));
    const ripple = 1 + 0.06 * Math.sin(x * 4 + ph[0]) * Math.sin(z * 5 + ph[1]);
    return (0.5 * Math.pow(e, 0.7 + 0.3 * Math.max(0, x)) + 0.2 * lobe * lobe) * ripple - 0.04;
  };
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    for (let s = 0; s <= seg; s++) {
      const a = s / seg * Math.PI * 2, x = Math.cos(a) * 1.45 * (1 - t) + 0.1 * t, z = Math.sin(a) * 1.05 * (1 - t);
      const y = height(x, z), d = 0.05;
      n.set(height(x - d, z) - height(x + d, z), 2 * d, height(x, z - d) - height(x, z + d)).normalize();
      v.set(x, Math.max(-0.06, y), z);
      m.vert(v, n, m.uvIn(AT.snow, (x + 1.5) / 3, (z + 1.5) / 3), 0.88 + 0.12 * n.y);
    }
  }
  for (let i = 0; i < rings; i++) for (let s = 0; s < seg; s++) {
    const a = start + i * (seg + 1) + s, b = a + seg + 1;
    m.tri(a, a + 1, b); m.tri(a + 1, b + 1, b);
  }
  faceOut(m, start);
  return m.build();
}

/** The realistic models of Snow's kinds, by kind id (src/core/scenery.ts). */
export const SNOW_PLANTS: Record<string, () => THREE.BufferGeometry> = { snowpine, bare, snowman, icerock, drift };
/** Snow's kinds whose material cuts the picture out by its alpha. */
export const SNOW_CUT_OUT = new Set(['snowpine', 'bare']);

/** Solid stand-ins for the trees' shadows at Nice (see plants3d.ts): the fir's trunk and a cone; the bare tree's trunk and limbs as a sparse cage. */
export const SNOW_SHADOW_STAND_INS: Record<string, () => THREE.BufferGeometry> = {
  snowpine: () => {
    const trunk = new THREE.CylinderGeometry(0.05, 0.15, 0.8, 6, 1, true); trunk.translate(0, 0.35, 0);
    const cone = new THREE.ConeGeometry(1.35, 4.0, 9, 1, true); cone.translate(0, 0.5 + 2.0, 0);
    return solid([trunk, cone]);
  },
  bare: () => {
    const trunk = new THREE.CylinderGeometry(0.09, 0.17, 1.6, 6, 1, true); trunk.translate(0.03, 0.75, -0.02);
    const limbs: THREE.BufferGeometry[] = [trunk];
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * Math.PI * 2, l = new THREE.CylinderGeometry(0.02, 0.05, 1.1, 4, 1, true);
      l.translate(0, 0.55, 0); l.rotateZ(-0.75); l.rotateY(a); l.translate(0.04, 1.3, -0.02); limbs.push(l);
    }
    return solid(limbs);
  },
};
