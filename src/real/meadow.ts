/**
 * The realistic Meadow (Meadow at the Nice and Best graphics levels): every number, file and model that is Meadow's.
 * The shared machinery (src/real3d.ts) reads it; see types.ts for what each field means. The files are made by
 * tools/meadow/build.py from CC0 sources (Poly Haven and ambientCG; list and licenses in docs/handoffs/SCENERY.md) and
 * served from public/meadow/.
 */
import * as THREE from 'three';
import { PLANTS, CUT_OUT, SHADOW_STAND_INS, fullCardPlant } from '../plants3d';
import { meadowRigs, meadowBird } from './meadowLife';
import type { RealSkin, RealProp } from './types';

export const MEADOW: RealSkin = {
  dir: 'meadow/',
  // Fetched in this order: the sky and ground first (they cover most of the picture).
  files: {
    sky: { file: 'meadow/sky.webp', w: 1024, h: 512, bytes: 38740, from: 'nice', kind: 'sky' },
    grass: { file: 'meadow/grass.webp', w: 1024, h: 1024, bytes: 207362, from: 'nice', kind: 'tile', anisotropy: 4 },
    rock: { file: 'meadow/rock.webp', w: 1024, h: 1024, bytes: 307950, from: 'nice', kind: 'tile', anisotropy: 2 },
    sand: { file: 'meadow/sand.webp', w: 512, h: 512, bytes: 27142, from: 'nice', kind: 'tile', anisotropy: 2 },
    snow: { file: 'meadow/snow.webp', w: 512, h: 512, bytes: 2640, from: 'nice', kind: 'tile', anisotropy: 2 },
    props: { file: 'meadow/props.webp', w: 1024, h: 1024, bytes: 283858, from: 'nice', kind: 'atlas', anisotropy: 4 },
    grassN: { file: 'meadow/grass_n.webp', w: 512, h: 512, bytes: 104304, from: 'best', kind: 'tile', srgb: false, anisotropy: 2 },
    rockN: { file: 'meadow/rock_n.webp', w: 512, h: 512, bytes: 73976, from: 'best', kind: 'tile', srgb: false, anisotropy: 2 },
  },
  ground: {
    // Brighter grass: sunlit grass from the usual camera about RGB (76, 113, 31), as in the reference mock-up.
    grass: { file: 'grass', size: 4.5, gain: [2.05, 2.25, 2.5] },
    rock: { file: 'rock', size: 9 },
    sand: { file: 'sand', size: 5 },
    snow: { file: 'snow', size: 7 },
    grassN: 'grassN', rockN: 'rockN',
    // Some ground drier and lighter, some lusher and darker.
    patch: [[0.86, 0.93, 0.84], [1.12, 1.08, 0.9]], patchBaked: true,
    roughness: 0.97,
    plainLight: true,
    grid: 0.05,
  },
  // Poly Haven's "Kloofendal 48d Partly Cloudy (Pure Sky)", its upper half.
  sky: { file: 'sky', sunU: 0.5947, sunUp: 48, rows: 0.68, lift: 4 },
  light: { sun: 0xfff3e2, horizon: 0xb9c3cf, envGain: 1.6, envGround: 0x56603f },
  // Under the photographed sky a glossy sheet mirrored one spot of sky (a pond flashed as the camera turned past the sun's reflection).
  water: { roughness: 0.8 },
  props: files => {
    const atlas = files.tex('props'), rock = files.tex('rock'), out = new Map<string, RealProp>();
    for (const [kind, make] of Object.entries(PLANTS)) {
      const geo = make();
      const cut = CUT_OUT.has(kind);
      const mat = new THREE.MeshStandardMaterial({
        map: kind === 'rock' ? rock : atlas, vertexColors: true, roughness: cut ? 0.8 : 0.92,
        alphaTest: cut ? 0.42 : 0, side: cut ? THREE.DoubleSide : THREE.FrontSide,
      });
      // The straw photo is a dry brown; bales are a sunny gold, as they were.
      if (kind === 'hay') mat.color.setRGB(1.4, 1.22, 0.82);
      if (cut) {
        mat.shadowSide = THREE.DoubleSide;
        // Foliage: both faces of a card keep the card's normal (pointing out of the crown), so a crown is lit as one ball.
        mat.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('normal *= faceDirection;', ''); };
        mat.customProgramCacheKey = () => 'foliage';
      }
      // Trees, bushes and flowers a little different each: lighter or darker, yellower or bluer, by where they stand.
      const tint = cut ? (x: number, z: number) => vary(x, z, kind === 'pine' ? 0.1 : 0.16) : undefined;
      out.set(kind, { geo, mat, tint, standIn: SHADOW_STAND_INS[kind]?.(), full: cut ? () => fullCardPlant(kind) : undefined });
    }
    return out;
  },
  // Passers-by: smooth, naturally colored deer, rabbits, butterflies, sharks and fish on today's rigs (src/real/meadowLife.ts).
  rigs: () => meadowRigs(),
  // The sharks and fish carry their own colors (gray with a pale belly; olive, silver and rose): no tint over them.
  tints: { shark: 0xffffff, fish: 0xffffff },
  // The flock's birds get swept wings and a tail; the clouds give way to the photo's own (the default), everything else stays.
  extras: { bird: () => meadowBird() },
  parts: [
    { name: 'All on', parts: {} },
    { name: 'Props cast no shadows', parts: { shadows: 'none' } },
    { name: 'Leafy shadows (as Best)', parts: { shadows: 'leafy' } },
    { name: 'Props as merged', parts: { shadows: 'leafy', cards: 'full' } },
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
  const c = new THREE.Color().setRGB(Math.min(1, l * (1 + w)), Math.min(1, l), Math.min(1, l * (1 - w * 1.5)));
  return c.getHex();
}
