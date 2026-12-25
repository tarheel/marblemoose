/**
 * The realistic Snow (Snow at the Nice and Best graphics levels): every number, file and model that is Snow's. The
 * shared machinery (src/real3d.ts) reads it; see types.ts for what each field means. The files are made by
 * tools/snow/build.py from CC0 sources (Poly Haven and ambientCG; list and licenses in docs/handoffs/SCENERY.md, "The
 * realistic Snow") and served from public/snow/. Models: snowProps.ts (props), snowLife.ts (yeti and penguins).
 */
import * as THREE from 'three';
import { SNOW_PLANTS, SNOW_CUT_OUT, SNOW_SHADOW_STAND_INS } from './snowProps';
import { SNOW_LIFE } from './snowLife';
import type { RealSkin, RealProp, RealRigPart } from './types';

export const SNOW: RealSkin = {
  dir: 'snow/',
  files: {
    sky: { file: 'snow/sky.webp', w: 1024, h: 512, bytes: 10366, from: 'nice', kind: 'sky' },
    // Anisotropy 2, not Meadow's 4: snow is nearly even, so the sharper slanted filtering shows nothing and costs on the
    // base iPad, where the ground was the Snow look's biggest cost (Louis's Snow parts run, 2026-12-18).
    snow: { file: 'snow/snow.webp', w: 1024, h: 1024, bytes: 10488, from: 'nice', kind: 'tile', anisotropy: 2 },
    rock: { file: 'snow/rock.webp', w: 1024, h: 1024, bytes: 142780, from: 'nice', kind: 'tile', anisotropy: 2 },
    thaw: { file: 'snow/thaw.webp', w: 512, h: 512, bytes: 65954, from: 'nice', kind: 'tile', anisotropy: 2 },
    deep: { file: 'snow/deep.webp', w: 512, h: 512, bytes: 2184, from: 'nice', kind: 'tile', anisotropy: 2 },
    props: { file: 'snow/props.webp', w: 1024, h: 1024, bytes: 250524, from: 'nice', kind: 'atlas', anisotropy: 4 },
    snowN: { file: 'snow/snow_n.webp', w: 512, h: 512, bytes: 27992, from: 'best', kind: 'tile', srgb: false, anisotropy: 2 },
    rockN: { file: 'snow/rock_n.webp', w: 512, h: 512, bytes: 57888, from: 'best', kind: 'tile', srgb: false, anisotropy: 2 },
  },
  ground: {
    // Snow photographed from above (its specks softened), brought up to sunlit white without blowing out: about RGB
    // (225, 228, 235) in the sun from the usual camera, blue-gray in shade.
    grass: { file: 'snow', size: 6, gain: [2.0, 2.0, 1.95] },
    // Cool gray creased rock on cliffs and steep slopes.
    rock: { file: 'rock', size: 9 },
    // By the water: thawing snow over dark earth.
    sand: { file: 'thaw', size: 5 },
    // High up: clean wind-smoothed snow.
    snow: { file: 'deep', size: 7, gain: [1.02, 1.02, 1.02] },
    grassN: 'snowN', rockN: 'rockN',
    // No patchiness: snow is even, and on the base iPad the ground (whose patchiness noise runs on every pixel) was the
    // Snow look's biggest cost at Nice (Louis's Snow parts run, 2026-12-18). The faint building grid stays: it helps judge distances.
    patch: null,
    roughness: 0.9,
    plainLight: true,
    grid: 0.05,
  },
  // Poly Haven's "Snow Field (Pure Sky)": a low winter sun through thin cloud, a patch of blue.
  sky: { file: 'sky', sunU: 0.6201, sunUp: 16.6, rows: 0.68, lift: 4 },
  light: { sun: 0xfff0dc, horizon: 0xc6c6c2, envGain: 1.85, envGround: 0xf0f3f6 },
  // Cold dark water: a deeper, grayer blue than today's, a soft sheen rather than a mirror of the sun.
  water: { color: 0x3f7f9c, opacity: 0.86, roughness: 0.7 },
  props: files => {
    const atlas = files.tex('props'), out = new Map<string, RealProp>();
    for (const [kind, make] of Object.entries(SNOW_PLANTS)) {
      const cut = SNOW_CUT_OUT.has(kind);
      const mat = new THREE.MeshStandardMaterial({
        map: atlas, vertexColors: true, roughness: cut ? 0.85 : kind === 'snowman' ? 0.75 : 0.9,
        alphaTest: cut ? 0.42 : 0, side: cut ? THREE.DoubleSide : THREE.FrontSide,
      });
      if (cut) {
        mat.shadowSide = THREE.DoubleSide;
        // As the Meadow's foliage: both faces of a card keep the card's outward normal, so a fir is lit as one shape.
        mat.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('normal *= faceDirection;', ''); };
        mat.customProgramCacheKey = () => 'foliage';
      }
      const tint = cut ? (x: number, z: number) => vary(x, z, kind === 'snowpine' ? 0.12 : 0.18) : undefined;
      out.set(kind, { geo: make(), mat, tint, standIn: SNOW_SHADOW_STAND_INS[kind]?.() });
    }
    return out;
  },
  // A shaggy yeti and emperor-like penguins on the faceted rigs' pivots and motion.
  rigs: files => {
    const atlas = files.tex('props'), out: Record<string, RealRigPart[]> = {};
    const fur = new THREE.MeshStandardMaterial({ map: atlas, vertexColors: true, roughness: 0.95 });
    const feathers = new THREE.MeshStandardMaterial({ map: atlas, vertexColors: true, roughness: 0.55 });
    for (const [species, parts] of Object.entries(SNOW_LIFE)) out[species] = parts.map(make => ({ geo: make(), mat: species === 'yeti' ? fur : feathers }));
    return out;
  },
  // The falling snow stays (the default keeps every extra but the puffy clouds, which the photo replaces).
  parts: [
    { name: 'All on', parts: {} },
    { name: 'Props cast no shadows', parts: { shadows: 'none' } },
    { name: 'Leafy shadows (as Best)', parts: { shadows: 'leafy' } },
    { name: 'No props', parts: { props: 'none' } },
    { name: 'Old ground', parts: { ground: false } },
    { name: 'Old sky, new light', parts: { sky: false } },
    { name: 'No environment light', parts: { light: 'none' } },
    { name: 'Everything old', parts: { real: false } },
  ],
};

/** A color near white from a place: lighter or darker and a little warmer or cooler, by up to `k`. */
function vary(x: number, z: number, k: number): number {
  let h = Math.imul(Math.floor(x * 13.7) * 374761393 + Math.floor(z * 7.3) * 668265263, 1274126177); h ^= h >>> 13;
  const a = ((h >>> 0) % 1000) / 1000 - 0.5, b = ((h >>> 10) % 1000) / 1000 - 0.5;
  const l = 1 - k * 0.5 + a * k, w = b * k * 0.5;
  return new THREE.Color().setRGB(Math.min(1, l * (1 + w)), Math.min(1, l), Math.min(1, l * (1 - w * 1.5))).getHex();
}
