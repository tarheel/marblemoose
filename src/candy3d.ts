import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * The realistic Candy trial's sweets (Candy at Nice and Best): lollipops, gumdrops, candy canes, cotton candy and
 * peppermints, modelled smooth and textured from one atlas (tools/candy/build.py), in place of today's faceted ones.
 * Same kinds, sizes and places as today's (src/core/scenery.ts), so placing, hiding and disasters' take(id) work unchanged.
 *
 * The atlas is not a picture but four layers: R how much of the sweet's own color shows (0 white, 1 full color), G its
 * light and shade (0.5 plain), B its shine (1 glassy hard candy, 0 sugary or papery), A the cut-out (cotton candy only).
 * So one model and one material per kind serve every color: a lollipop's swirl, a cane's stripes and a peppermint's
 * pinwheel take the color each sweet is given (per instance), on white. Hard candy is glossy and glows a little where
 * its color is (light through sugar glass); gumdrops are sugared and matte; paper sticks are paper.
 */

/** Where each picture is in the atlas (pixels from the top left of the 1024 square). Must match tools/candy/build.py. */
export const CANDY_ATLAS = {
  size: 1024,
  cane: [0, 0, 256, 1024], swirl: [256, 0, 256, 256], pinwheel: [512, 0, 256, 256], sugar: [768, 0, 256, 256],
  fluff: [[256, 256, 256, 256], [512, 256, 256, 256]], paper: [768, 256, 256, 256],
  gummy: [256, 512, 256, 256], cookie: [512, 512, 256, 256],
} as const;
type Rect = readonly [number, number, number, number];

/** The colors each kind comes in (one per sweet, by its place). Canes are mostly red; the rest every bright candy color. */
export const CANDY_TINTS: Record<string, number[]> = {
  lollipop: [0xff3f8e, 0xff4a4a, 0x9a5cff, 0xff8a2a, 0x2fc7c0, 0xff5fd0],
  gumdrop: [0xff3048, 0xff9a1f, 0xffd92e, 0x3fcf5a, 0x9a55ff, 0x2f9dff],
  cane: [0xe0202c, 0xe0202c, 0xe0202c, 0x1fa64a],
  cotton: [0xffa6d6, 0xa8d4ff, 0xdcb8ff, 0xfff0a0],
  sweets: [0xe8202e, 0xe8202e, 0x18a048],
};

/** The tint of the sweet standing at (x, z): the same choice as today's Candy makes, from its kind's list. */
export function candyTint(kind: string): ((x: number, z: number) => number) | undefined {
  const list = CANDY_TINTS[kind];
  return list ? (x, z) => list[(Math.floor(x * 7.3 + z * 3.1) % list.length + list.length) % list.length] : undefined;
}

/** Kinds drawn with see-through cut-out cards (alpha test, never blending). */
export const CANDY_CUT_OUT = new Set(['cotton']);

/** A point in an atlas rectangle (fx, fy from its top left, 0 to 1) as a texture coordinate, kept 2 pixels inside. */
function uvIn(r: Rect, fx: number, fy: number): [number, number] {
  const S = CANDY_ATLAS.size, x = r[0] + 2 + Math.min(1, Math.max(0, fx)) * (r[2] - 4), y = r[1] + 2 + Math.min(1, Math.max(0, fy)) * (r[3] - 4);
  return [x / S, 1 - y / S];
}

/** Puts a geometry's texture coordinates into an atlas rectangle (its own 0..1 squeezed into the rectangle) and gives every corner a shade. */
export function into(g: THREE.BufferGeometry, r: Rect, shade: number | ((p: THREE.Vector3) => number) = 1, uv?: (p: THREE.Vector3, u: number, v: number) => [number, number]): THREE.BufferGeometry {
  g = g.index ? g.toNonIndexed() : g;
  const pos = g.getAttribute('position'), src = g.getAttribute('uv'), n = pos.count;
  const out = new Float32Array(n * 2), col = new Float32Array(n * 3), p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pos, i);
    const [u, v] = uv ? uv(p, src.getX(i), src.getY(i)) : [src.getX(i), src.getY(i)];
    const t = uvIn(r, u, 1 - v); out[2 * i] = t[0]; out[2 * i + 1] = t[1];
    const s = typeof shade === 'number' ? shade : shade(p); col[3 * i] = col[3 * i + 1] = col[3 * i + 2] = s;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(out, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Ambient shade near the ground: a sweet's foot is a little darker, as the table shades it. */
const foot = (h: number) => (p: THREE.Vector3) => 0.72 + 0.28 * Math.min(1, p.y / h);

/** A lathe from a profile of (radius, height) points, `seg` round. */
const lathe = (pts: number[][], seg: number) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

/** A paper stick: a thin white tube, a round end on top. */
function stick(r: number, h: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, h, 10, 1, false); g.translate(0, h / 2, 0);
  return into(g, CANDY_ATLAS.paper, foot(h));
}

/**
 * A lollipop (3.2 high): a paper stick and a thick round disc of swirled sugar glass, domed a little on both faces,
 * with a rounded rim. The swirl is laid flat across both faces and the rim (the rim takes the swirl's outer ring).
 */
function lollipop(): THREE.BufferGeometry {
  const R = 0.92, T = 0.15, cy = 2.36, rings: number[][] = [];
  // Half the disc's profile, from the middle of the front face round the rim to the middle of the back: (radius, depth).
  for (let k = 0; k <= 6; k++) { const t = k / 6; rings.push([t * (R - T), T * 0.95 + 0.05 * (1 - t * t)]); }
  for (let k = 1; k < 12; k++) { const a = Math.PI / 2 - (k / 12) * Math.PI; rings.push([R - T + Math.cos(a) * T, Math.sin(a) * T]); }
  for (let k = 6; k >= 0; k--) { const t = k / 6; rings.push([t * (R - T), -(T * 0.95 + 0.05 * (1 - t * t))]); }
  // Lathe round the depth axis: profile x is the radius, y the depth; then stood up facing +z and lifted onto the stick.
  const disc = lathe(rings, 40); disc.rotateX(Math.PI / 2);
  const discUv = into(disc, CANDY_ATLAS.swirl, 1, p => [0.5 + (p.x / R) * 0.49, 0.5 + (p.y / R) * 0.49]);
  discUv.translate(0, cy, 0);
  return mergeGeometries([stick(0.055, cy - R * 0.6), discUv])!;
}

/** A gumdrop (0.8 high): a soft dome on a slightly flared foot, sugared all over. */
function gumdrop(): THREE.BufferGeometry {
  const prof = [[0, 0], [0.47, 0], [0.53, 0.03], [0.54, 0.1], [0.5, 0.3], [0.42, 0.5], [0.3, 0.66], [0.16, 0.76], [0, 0.79]];
  const g = lathe(prof, 28);
  return into(g, CANDY_ATLAS.sugar, foot(0.8));
}

/** A candy cane (2.6 high): a striped sugar tube, straight up and over in a hook. The stripes wind round it (from the photo's diagonal stripes). */
function cane(): THREE.BufferGeometry {
  const r = 0.12, H = 2.0, hook = 0.42;
  // Straight up, then a half circle over to the hook's end (many points, so the curve through them is round).
  const pts: THREE.Vector3[] = [];
  for (let k = 0; k <= 8; k++) pts.push(new THREE.Vector3(0, (H * k) / 8, 0));
  for (let k = 1; k <= 16; k++) { const a = (k / 16) * Math.PI * 0.95; pts.push(new THREE.Vector3(-hook + hook * Math.cos(a), H + hook * Math.sin(a), 0)); }
  const path = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const tube = new THREE.TubeGeometry(path, 48, r, 12, false);
  // Along the cane the strip's v (four stripe tiles over the whole length); round it its u.
  const g = into(tube, CANDY_ATLAS.cane, foot(H), (_p, u, v) => [v, u]);
  const cap = new THREE.SphereGeometry(r, 12, 6); cap.translate(pts[pts.length - 1].x, pts[pts.length - 1].y, 0);
  const end = into(cap, CANDY_ATLAS.cane, 1, () => [0.5, 0.02]);
  const base = new THREE.CircleGeometry(r, 12); base.rotateX(Math.PI / 2);
  return mergeGeometries([g, end, into(base, CANDY_ATLAS.cane, 0.7, () => [0.5, 0.02])])!;
}

/**
 * Cotton candy on a stick (3.4 high): a fluffy cloud of spun sugar, a solid core inside and about forty cut-out cards of
 * sugar threads round it, facing out, so the edge is wispy against the sky while nothing shows through the middle.
 */
function cotton(): THREE.BufferGeometry {
  const cy = 2.45, rx = 0.95, ry = 0.82, parts: THREE.BufferGeometry[] = [stick(0.06, cy - 0.5)];
  const core = new THREE.SphereGeometry(1, 20, 14); core.scale(rx * 0.86, ry * 0.86, rx * 0.86); core.translate(0, cy, 0);
  // The core shows the middle of a fluff card (solid there), shaded darker underneath.
  parts.push(into(core, CANDY_ATLAS.fluff[0], p => 0.8 + 0.2 * Math.min(1, Math.max(0, (p.y - cy + ry) / (2 * ry))), () => [0.5, 0.5]));
  let s = 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const N = 42, cards: THREE.BufferGeometry[] = [];
  for (let i = 0; i < N; i++) {
    // Spread evenly over the ellipsoid (a golden-angle spiral), a little jitter.
    const y = 1 - (2 * (i + 0.5)) / N, rr = Math.sqrt(1 - y * y), a = i * 2.39996 + rnd() * 0.4;
    const n = new THREE.Vector3(Math.cos(a) * rr, y * 0.9, Math.sin(a) * rr).normalize();
    const at = new THREE.Vector3(n.x * rx * 0.86, cy + n.y * ry * 0.86, n.z * rx * 0.86);
    const size = 0.75 + rnd() * 0.35;
    const q = new THREE.PlaneGeometry(size, size);
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), n, Math.abs(n.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0));
    m.multiply(new THREE.Matrix4().makeRotationZ(rnd() * Math.PI * 2));
    q.applyMatrix4(m); q.translate(at.x, at.y, at.z);
    const shade = 0.86 + 0.14 * (y * 0.5 + 0.5);
    const g = into(q, CANDY_ATLAS.fluff[i % 2], shade);
    // Every corner's normal is the crown's outward direction, so the cloud is lit as one soft ball (see candyMaterial).
    const nn = g.getAttribute('normal');
    for (let k = 0; k < nn.count; k++) nn.setXYZ(k, n.x, n.y, n.z);
    cards.push(g);
  }
  return mergeGeometries([...parts, ...cards])!;
}

/** Round sweets (0.4 high): three peppermints, pinwheel faces and rounded edges, one lying, one tilted, one leaning on its edge. */
function sweets(): THREE.BufferGeometry {
  const mint = (r: number, h: number) => {
    const prof = [[0, -h / 2], [r * 0.8, -h / 2], [r * 0.96, -h * 0.38], [r, 0], [r * 0.96, h * 0.38], [r * 0.8, h / 2], [0, h / 2]];
    const g = lathe(prof, 32);
    return into(g, CANDY_ATLAS.pinwheel, 1, p => [0.5 + (p.x / r) * 0.49, 0.5 + (p.z / r) * 0.49]);
  };
  const place = (g: THREE.BufferGeometry, at: number[], rot: number[]) => { g.rotateX(rot[0]); g.rotateY(rot[1]); g.rotateZ(rot[2]); g.translate(at[0], at[1], at[2]); return g; };
  return mergeGeometries([
    place(mint(0.3, 0.14), [0, 0.07, 0], [0, 0.3, 0]),
    place(mint(0.26, 0.12), [0.55, 0.075, 0.2], [0.08, 0.4, 0.05]),
    place(mint(0.28, 0.13), [-0.2, 0.3, 0.45], [1.3, 0, 0]),
  ])!;
}

/** The models, by kind id (built once when the look arrives). */
export const CANDY_PROPS: Record<string, () => THREE.BufferGeometry> = { lollipop, gumdrop, cane, cotton, sweets };

/** For tall kinds, a plain solid shape that casts the shadow at Nice (cut-out cards in the shadow map cost too much). */
export const CANDY_STAND_INS: Record<string, () => THREE.BufferGeometry> = {
  cotton: () => {
    const core = new THREE.SphereGeometry(1, 12, 8); core.scale(0.95, 0.8, 0.95); core.translate(0, 2.45, 0);
    const st = new THREE.CylinderGeometry(0.06, 0.06, 2, 6); st.translate(0, 1, 0);
    return mergeGeometries([core.toNonIndexed(), st.toNonIndexed()].map(g => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return g; }))!;
  },
};

/**
 * A kind's material: standard (lit, shadowed, fogged), its color the per-instance tint where the atlas's R says so and
 * white elsewhere, shaded by G, its roughness from B (glassy 0.12 to papery 0.8), and a faint glow of its own color
 * where it is hard candy (light passing through sugar glass, cheaply). Cotton candy is cut out (alpha test) and lit as
 * one ball (both faces of a card keep the card's outward normal).
 */
export function candyMaterial(kind: string, atlas: THREE.Texture | null): THREE.MeshStandardMaterial {
  const cut = CANDY_CUT_OUT.has(kind);
  const glow = kind === 'gumdrop' ? 0.16 : kind === 'cotton' ? 0.16 : kind === 'cookie' ? 0 : 0.1;
  const m = new THREE.MeshStandardMaterial({
    map: atlas, vertexColors: true, roughness: 1, metalness: 0,
    alphaTest: cut ? 0.4 : 0, side: cut ? THREE.DoubleSide : THREE.FrontSide,
  });
  if (cut) m.shadowSide = THREE.DoubleSide;
  m.userData.keep = true;
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_fragment>', `
        vec4 cTex = texture2D(map, vMapUv);
        float cMask = cTex.r, cShade = cTex.g * 2.0, cShine = cTex.b;
        diffuseColor.a *= cTex.a;`)
      .replace('#include <color_fragment>', `
        // The instance's color (instanced), or the material's (a sweet taken out by a disaster carries its tint there);
        // the corner's shade comes separately, so white parts stay white.
        // (USE_INSTANCING_COLOR is defined only in the vertex shader: a negative tint there means not instanced.)
        vec3 cTint = vCandyTint;
        if (cTint.r < 0.0) { cTint = diffuseColor.rgb; diffuseColor.rgb = vec3(1.0); }
        diffuseColor.rgb *= mix(vec3(1.0), cTint, cMask) * cShade * vCandyShade;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(0.8, 0.12, cShine);`)
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += cTint * cMask * ${glow.toFixed(3)} * cShade;`)
      .replace('void main() {', 'varying float vCandyShade; varying vec3 vCandyTint;\nvoid main() {');
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying float vCandyShade; varying vec3 vCandyTint;\nvoid main() {')
      .replace('#include <color_vertex>', `#include <color_vertex>
        vCandyShade = color.r;
        #ifdef USE_INSTANCING_COLOR
          vCandyTint = instanceColor.rgb;
        #else
          vCandyTint = vec3(-1.0);
        #endif`);
    if (cut) shader.fragmentShader = shader.fragmentShader.replace('normal *= faceDirection;', '');
  };
  m.customProgramCacheKey = () => `candy:${cut ? 1 : 0}:${glow}`;
  return m;
}
