import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NIGHT_GLOW } from './night3d';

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
  sweets: [0xe8202e, 0xe8202e, 0x18a048],
};

/** The tint of the sweet standing at (x, z): the same choice as today's Candy makes, from its kind's list. */
export function candyTint(kind: string): ((x: number, z: number) => number) | undefined {
  const list = CANDY_TINTS[kind];
  return list ? (x, z) => list[(Math.floor(x * 7.3 + z * 3.1) % list.length + list.length) % list.length] : undefined;
}

/** Kinds drawn with see-through cut-out cards (alpha test, never blending). */
export const CANDY_CUT_OUT = new Set<string>();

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
  // Its own color: white, the instance's tint (see hue).
  g.setAttribute('ctint', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  return g;
}

/** Ambient shade near the ground: a sweet's foot is a little darker, as the table shades it. */
const foot = (h: number) => (p: THREE.Vector3) => 0.72 + 0.28 * Math.min(1, p.y / h);

/** A lathe from a profile of (radius, height) points, `seg` round. */
const lathe = (pts: number[][], seg: number) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

/** A seeded random source, so every copy of a kind is the same model on every device. */
function seeded(seed: number) { let x = seed >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; }

/**
 * Gives a piece its own color (the `ctint` attribute), shown instead of the instance's tint where the atlas says color
 * shows (white: the instance's tint): so one model can hold sweets of several colors (a heap of gumdrops), each sweet still white where it is white.
 */
function hue(g: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const n = g.getAttribute('position').count, c = new THREE.Color(color), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[3 * i] = c.r; a[3 * i + 1] = c.g; a[3 * i + 2] = c.b; }
  g.setAttribute('ctint', new THREE.BufferAttribute(a, 3));
  return g;
}
/** Every piece needs `ctint` before merging: white (the instance's own tint, unchanged) where none was given. */
const merged = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map(g => (g.getAttribute('ctint') ? g : hue(g, 0xffffff))))!;
const place = (g: THREE.BufferGeometry, at: number[], rot: number[] = [0, 0, 0], sc = 1) => { g.scale(sc, sc, sc); g.rotateX(rot[0]); g.rotateY(rot[1]); g.rotateZ(rot[2]); g.translate(at[0], at[1], at[2]); return g; };

/** The bright candy colors the heaps and bouquets mix. */
const BRIGHT = [0xff3048, 0xff9a1f, 0xffd92e, 0x3fcf5a, 0x9a55ff, 0x2f9dff, 0xff4fb0, 0x2fc7c0];

/** A paper stick: a thin white tube. */
function stick(r: number, h: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, h, 6, 1, true); g.translate(0, h / 2, 0);
  return into(g, CANDY_ATLAS.paper, foot(h));
}

/**
 * One swirl lollipop: a paper stick and a thick round disc of swirled sugar glass, domed a little on both faces, with a
 * rounded rim; the swirl laid flat across both faces and the rim. `R` the disc's radius, `cy` its centre's height.
 */
function pop(R: number, cy: number, seg: number): THREE.BufferGeometry {
  const T = R * 0.16, rings: number[][] = [];
  for (let k = 0; k <= 1; k++) rings.push([k * (R - T), T * 0.95 + R * 0.05 * (1 - k)]);
  for (let k = 1; k < 4; k++) { const a = Math.PI / 2 - (k / 4) * Math.PI; rings.push([R - T + Math.cos(a) * T, Math.sin(a) * T]); }
  for (let k = 1; k >= 0; k--) rings.push([k * (R - T), -(T * 0.95 + R * 0.05 * (1 - k))]);
  const disc = lathe(rings, seg); disc.rotateX(Math.PI / 2);
  const d = into(disc, CANDY_ATLAS.swirl, 1, p => [0.5 + (p.x / R) * 0.49, 0.5 + (p.y / R) * 0.49]);
  d.translate(0, cy, 0);
  return merged([stick(0.05 * Math.max(1, R), cy - R * 0.6), d]);
}

/** A lollipop (3.2 high): one big swirl, and a small one leaning beside it. */
function lollipop(): THREE.BufferGeometry {
  return merged([pop(0.92, 2.36, 14), place(pop(0.42, 1.2, 9), [0.55, 0, 0.25], [0.2, 0.6, -0.25])]);
}

/** A gumdrop of height 0.8 (scaled by `s`): a soft dome on a slightly flared foot, sugared all over. */
function drop(s: number, seg: number): THREE.BufferGeometry {
  const prof = [[0, 0], [0.47, 0], [0.54, 0.08], [0.48, 0.34], [0.32, 0.64], [0, 0.79]];
  const g = lathe(prof, seg); g.scale(s, s, s);
  return into(g, CANDY_ATLAS.sugar, foot(0.8 * s));
}
/** Gumdrops (0.8 high): a heap of five in different colors, one big in the middle. */
function gumdrop(): THREE.BufferGeometry {
  const r = seeded(3), parts = [hue(drop(1, 10), 0xffffff)];
  for (let k = 0; k < 4; k++) {
    const a = k * 1.7 + r(), d = 0.5 + r() * 0.12, s = 0.5 + r() * 0.2;
    parts.push(hue(place(drop(s, 7), [Math.cos(a) * d, 0, Math.sin(a) * d], [0, 0, (r() - 0.5) * 0.3]), BRIGHT[(k * 3 + 1) % BRIGHT.length]));
  }
  return merged(parts);
}

/** A candy cane about `H` + 0.4 high: a striped sugar tube, straight up and over in a hook. */
function caneOne(H: number, tubeSeg: number, radSeg: number): THREE.BufferGeometry {
  const r = 0.12, hook = 0.42;
  const pts: THREE.Vector3[] = [];
  for (let k = 0; k <= 4; k++) pts.push(new THREE.Vector3(0, (H * k) / 4, 0));
  for (let k = 1; k <= 10; k++) { const a = (k / 10) * Math.PI * 0.95; pts.push(new THREE.Vector3(-hook + hook * Math.cos(a), H + hook * Math.sin(a), 0)); }
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), tubeSeg, r, radSeg, false);
  const g = into(tube, CANDY_ATLAS.cane, foot(H), (_p, u, v) => [v, u]);
  const cap = new THREE.SphereGeometry(r, radSeg, 4); cap.translate(pts[pts.length - 1].x, pts[pts.length - 1].y, 0);
  return merged([g, into(cap, CANDY_ATLAS.cane, 1, () => [0.5, 0.02])]);
}
/** Candy canes (2.6 high): a tall one and a shorter one crossed in front of it. */
function cane(): THREE.BufferGeometry {
  return merged([caneOne(2.0, 16, 6), place(caneOne(1.3, 12, 5), [0.3, 0, 0.25], [0, 2.2, 0.12])]);
}

/**
 * A lollipop bouquet (3.4 high; the kind was cotton candy, which read as fuzzy balls on sticks): five swirl lollipops
 * of different sizes and colors fanned out from one spot, the biggest in the middle.
 */
function cotton(): THREE.BufferGeometry {
  const parts = [hue(pop(1.0, 2.5, 12), 0xff4fb0)];
  const side = [[0.75, 1.75, 0.6, 0.35], [0.55, 1.45, -0.9, 0.4], [0.6, 2.0, 2.4, 0.3], [0.45, 1.1, 3.6, 0.45]];
  side.forEach(([R, cy, a, tilt], k) => {
    const g = pop(R, cy, 8);
    g.rotateZ(-tilt); g.rotateY(a);
    parts.push(hue(g, [0x2f9dff, 0xffd92e, 0x9a55ff, 0x3fcf5a][k]));
  });
  return merged(parts);
}

/** A peppermint `r` across, `h` thick: pinwheel faces, rounded edges. */
function mint(r: number, h: number, seg: number) {
  const prof = [[0, -h / 2], [r * 0.85, -h / 2], [r, 0], [r * 0.85, h / 2], [0, h / 2]];
  return into(lathe(prof, seg), CANDY_ATLAS.pinwheel, 1, p => [0.5 + (p.x / r) * 0.49, 0.5 + (p.z / r) * 0.49]);
}
/** Round sweets (0.4 high): a little heap of peppermints, red, green and white, some lying, some on edge. */
function sweets(): THREE.BufferGeometry {
  const r = seeded(9), parts: THREE.BufferGeometry[] = [];
  const spots = [[0, 0.07, 0, 0], [0.5, 0.07, 0.15, 0], [-0.35, 0.07, 0.4, 0], [0.1, 0.07, -0.5, 0], [-0.45, 0.07, -0.25, 0], [0.15, 0.2, 0.1, 0.5], [0.3, 0.26, 0.5, 1.3]];
  spots.forEach(([x, y, z, tilt], k) => {
    parts.push(hue(place(mint(0.24 + r() * 0.06, 0.13, 8), [x, y, z], [tilt + (r() - 0.5) * 0.15, r() * 3, 0]), [0xffffff, 0x30c060, 0xffffff, 0x2f9dff][k % 4]));
  });
  return merged(parts);
}

/** The models, by kind id (built once when the look arrives). */
export const CANDY_PROPS: Record<string, () => THREE.BufferGeometry> = { lollipop, gumdrop, cane, cotton, sweets };

/** For tall kinds, a plain solid shape that casts the shadow at Nice. None needed now: every sweet is solid. */
export const CANDY_STAND_INS: Record<string, () => THREE.BufferGeometry> = {};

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
        // A piece with its own color (a gumdrop in a heap, a lollipop in a bouquet) shows that color instead.
        if (any(lessThan(vCandyPiece, vec3(0.99)))) cTint = vCandyPiece;
        diffuseColor.rgb *= mix(vec3(1.0), cTint, cMask) * cShade * vCandyShade;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(0.8, 0.12, cShine);`)
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += cTint * cMask * (${glow.toFixed(3)} + 0.45 * nightGlow) * cShade;`)
      .replace('void main() {', 'uniform float nightGlow; varying float vCandyShade; varying vec3 vCandyTint; varying vec3 vCandyPiece;\nvoid main() {');
    // Sugar glass glows brighter at night (day and night, src/daylight.ts).
    shader.uniforms.nightGlow = NIGHT_GLOW;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'attribute vec3 ctint; varying float vCandyShade; varying vec3 vCandyTint; varying vec3 vCandyPiece;\nvoid main() {')
      .replace('#include <color_vertex>', `#include <color_vertex>
        vCandyShade = color.r; vCandyPiece = ctint;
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
