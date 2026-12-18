/**
 * The realistic Candy trial (Candy at the Nice and Best graphics levels): "a real table of sweets". A pastel sunset sky,
 * mint icing for the ground with sprinkles, chocolate on the slopes, brown sugar by the water, powdered sugar up high,
 * smooth glossy sweets (src/candy3d.ts) and gummy and gingerbread passers-by (src/candyLife3d.ts). The files are made
 * by tools/candy/build.py from CC0 sources (Poly Haven and ambientCG; list in docs/handoffs/CANDY.md), served from
 * public/candy/. Today's stylized Candy shows at Simple, while the files load, and whenever this line is taken out of
 * REAL_SKINS (src/real/index.ts).
 */
import { CANDY_PROPS, CANDY_STAND_INS, CANDY_TINTS, candyMaterial } from '../candy3d';
import { CANDY_LIFE, candyLifeMaterial } from '../candyLife3d';
import { candySky } from '../candySky3d';
import type { RealSkin, RealProp, RealRigPart } from './types';

export const CANDY: RealSkin = {
  dir: 'candy/',
  files: {
    sky: { file: 'candy/sky.webp', w: 1024, h: 512, bytes: 17034, from: 'nice', kind: 'sky' },
    grass: { file: 'candy/grass.webp', w: 1024, h: 1024, bytes: 101528, from: 'nice', kind: 'tile', anisotropy: 4 },
    rock: { file: 'candy/rock.webp', w: 1024, h: 1024, bytes: 31990, from: 'nice', kind: 'tile', anisotropy: 2 },
    sand: { file: 'candy/sand.webp', w: 512, h: 512, bytes: 1952, from: 'nice', kind: 'tile', anisotropy: 2 },
    snow: { file: 'candy/snow.webp', w: 512, h: 512, bytes: 730, from: 'nice', kind: 'tile', anisotropy: 2 },
    props: { file: 'candy/props.webp', w: 1024, h: 1024, bytes: 149810, from: 'nice', kind: 'atlas', srgb: false, anisotropy: 4 },
    grassN: { file: 'candy/grass_n.webp', w: 512, h: 512, bytes: 60470, from: 'best', kind: 'tile', srgb: false, anisotropy: 2 },
    rockN: { file: 'meadow/rock_n.webp', w: 512, h: 512, bytes: 73976, from: 'best', kind: 'tile', srgb: false, anisotropy: 2 },
  },
  ground: {
    grass: { file: 'grass', size: 6, gain: [1.14, 1.3, 1.06] },
    rock: { file: 'rock', size: 9 },
    sand: { file: 'sand', size: 5 },
    snow: { file: 'snow', size: 7 },
    grassN: 'grassN', rockN: 'rockN',
    // Icing a little pinker here, a little greener there: hides the repeats without muddying the pastel.
    patch: [[0.97, 0.99, 0.98], [1.03, 1.0, 1.02]],
    roughness: 0.75,
    grid: 0.05,
  },
  // Poly Haven's "Belfast Sunset (Pure Sky)", graded a touch pinker: its sun is low, so the light is warm.
  sky: { file: 'sky', sunU: 0.6045, sunUp: 2, rows: 0.68, lift: 4 },
  light: { sun: 0xfff0ea, horizon: 0xffd6d8, envGain: 2.1, envGround: 0xc8eedc },
  // A raspberry syrup: deep, with a soft sheen rather than a mirrored sun.
  water: { color: 0xf27aa6, opacity: 0.86, roughness: 0.55 },
  props: files => {
    const atlas = files.tex('props'), out = new Map<string, RealProp>();
    for (const [kind, make] of Object.entries(CANDY_PROPS)) {
      out.set(kind, { geo: make(), mat: candyMaterial(kind, atlas), tint: CANDY_TINTS[kind], standIn: CANDY_STAND_INS[kind]?.() });
    }
    return out;
  },
  rigs: files => {
    const atlas = files.tex('props'), out: Record<string, RealRigPart[]> = {};
    for (const [species, parts] of Object.entries(CANDY_LIFE)) {
      const mat = candyLifeMaterial(species, atlas);
      out[species] = parts.map(make => ({ geo: make(), mat }));
    }
    return out;
  },
  tints: { shark: 0x3fa8ff, fish: 0xff4f6d },
  // The puffy cotton candy clouds stay over the photo (the owner missed them); today's rainbow gives way to one whose
  // feet stand on the far land, and winged unicorns fly past now and then (src/candySky3d.ts).
  extras: { keep: { clouds: true, rainbow: false }, add: files => candySky(files.tex('props')) },
  parts: [
    { name: 'All on', parts: {} },
    { name: 'Sweets cast no shadows', parts: { shadows: 'none' } },
    { name: 'Fluffy shadows (as Best)', parts: { shadows: 'leafy' } },
    { name: 'No sweets', parts: { props: 'none' } },
    { name: 'Old ground', parts: { ground: false } },
    { name: 'Old sky, new light', parts: { sky: false } },
    { name: 'No environment light', parts: { light: 'none' } },
    { name: 'Everything old', parts: { real: false } },
  ],
};
