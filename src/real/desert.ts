/**
 * The realistic Desert (Desert at the Nice and Best graphics levels): every number, file and model that is the
 * Desert's. The shared machinery (src/real3d.ts) reads it; see types.ts for what each field means. The files are made
 * by tools/desert/build.py and tools/desert/meshes.mjs from CC0 sources (Poly Haven and ambientCG; list and licenses in
 * docs/handoffs/SCENERY.md, "The realistic Desert") and served from public/desert/. Models: desertProps.ts (props) and
 * desertLife.ts (passers-by and the vulture).
 */
import * as THREE from 'three';
import type { RealSkin, RealProp, RealRigPart } from './types';
import { readDesertMeshes, desertPlants, desertShadows, DESERT_CUT_OUT, DESERT_COLOR } from './desertProps';
import { DESERT_LIFE, DESERT_VULTURE } from './desertLife';

/** Roughness per kind: waxy cactus skin catches a soft sheen; stone, wood and dry leaves are matte. */
const ROUGH: Record<string, number> = { saguaro: 0.62, barrel: 0.6, drybush: 0.88, mesa: 0.92, redrock: 0.92, log: 0.95 };

export const DESERT: RealSkin = {
  dir: 'desert/',
  // Fetched in this order: the sky and ground first (they cover most of the picture).
  files: {
    sky: { file: 'desert/sky.webp', w: 1024, h: 512, bytes: 7020, from: 'nice', kind: 'sky' },
    sand: { file: 'desert/sand.webp', w: 1024, h: 1024, bytes: 222672, from: 'nice', kind: 'tile', anisotropy: 4 },
    rock: { file: 'desert/rock.webp', w: 1024, h: 1024, bytes: 208788, from: 'nice', kind: 'tile', anisotropy: 2 },
    dune: { file: 'desert/dune.webp', w: 512, h: 512, bytes: 14328, from: 'nice', kind: 'tile', anisotropy: 2 },
    gravel: { file: 'desert/gravel.webp', w: 512, h: 512, bytes: 68164, from: 'nice', kind: 'tile', anisotropy: 2 },
    props: { file: 'desert/props.webp', w: 1024, h: 1024, bytes: 201768, from: 'nice', kind: 'atlas', anisotropy: 4 },
    meshes: { file: 'desert/meshes.bin', bytes: 20312, from: 'nice', kind: 'binary' },
    life: { file: 'desert/life.webp', w: 512, h: 512, bytes: 104158, from: 'nice', kind: 'atlas', anisotropy: 2 },
    sandN: { file: 'desert/sand_n.webp', w: 512, h: 512, bytes: 96892, from: 'best', kind: 'tile', srgb: false, anisotropy: 2 },
    rockN: { file: 'desert/rock_n.webp', w: 512, h: 512, bytes: 120194, from: 'best', kind: 'tile', srgb: false, anisotropy: 2 },
  },
  ground: {
    // Fine warm sand everywhere; red sandstone on the slopes and canyon walls; pale rippled sand by the water; stony gravel up high.
    grass: { file: 'sand', size: 6, gain: [3.0, 3.45, 4.0] },
    rock: { file: 'rock', size: 10, gain: [2.5, 2.4, 2.7] },
    sand: { file: 'dune', size: 6, gain: [2.6, 2.9, 3.4] },
    snow: { file: 'gravel', size: 7, gain: [2.6, 2.9, 3.4] },
    grassN: 'sandN', rockN: 'rockN',
    // Some ground paler and dustier, some redder.
    patch: [[0.92, 0.9, 0.88], [1.08, 1.0, 0.9]],
    roughness: 0.98,
    plainLight: true,
    grid: 0.05,
  },
  // Poly Haven's "Syferfontein 18d Clear (Pure Sky)", its upper half: a clear deep-blue sky, pale and hazy low down.
  sky: { file: 'sky', sunU: 0.5996, sunUp: 18.4, rows: 0.68, lift: 4 },
  light: { sun: 0xfff0d8, horizon: 0xd9cfbf, envGain: 1.6, envGround: 0xb08a5a },
  // An oasis: green-teal, a soft sheen rather than a mirror.
  water: { color: 0x3f8a86, roughness: 0.8 },
  props: files => {
    const atlas = files.tex('props'), bin = files.bin('meshes'), out = new Map<string, RealProp>();
    if (!bin) return out;
    const mesh = readDesertMeshes(bin), plants = desertPlants(mesh), shadows = desertShadows(mesh);
    for (const [kind, make] of Object.entries(plants)) {
      const cut = DESERT_CUT_OUT.has(kind);
      const mat = new THREE.MeshStandardMaterial({ map: atlas, vertexColors: true, roughness: ROUGH[kind] ?? 0.9, alphaTest: cut ? 0.42 : 0, side: cut ? THREE.DoubleSide : THREE.FrontSide });
      const c = DESERT_COLOR[kind]; if (c) mat.color.setRGB(c[0], c[1], c[2]);
      if (cut) {
        mat.shadowSide = THREE.DoubleSide;
        // As the Meadow's foliage: both faces keep the card's outward normal, so a shrub is lit as one clump.
        mat.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('normal *= faceDirection;', ''); };
        mat.customProgramCacheKey = () => 'foliage';
      }
      out.set(kind, { geo: make(), mat, standIn: shadows[kind]?.(), tint: (x: number, z: number) => vary(x, z, kind === 'mesa' || kind === 'redrock' ? 0.12 : 0.18) });
    }
    return out;
  },
  rigs: files => {
    const life = files.tex('life'), out: Record<string, RealRigPart[]> = {};
    for (const [id, spec] of Object.entries(DESERT_LIFE)) {
      out[id] = spec.parts.map(make => ({
        geo: make(),
        mat: new THREE.MeshStandardMaterial({ map: life, vertexColors: true, roughness: id === 'tortoise' ? 0.7 : 0.85, alphaTest: spec.cut ? 0.42 : 0, side: THREE.DoubleSide }),
      }));
    }
    return out;
  },
  // Sharks in an oasis keep their gray; a leaping fish is a desert pupfish blue.
  tints: { fish: 0x6f9fc8 },
  extras: {
    // The thin flat clouds give way to the photo's clear sky; the vulture stays, as a real one.
    bird: files => ({ geo: DESERT_VULTURE(), mat: new THREE.MeshStandardMaterial({ map: files.tex('life'), vertexColors: true, roughness: 0.9, alphaTest: 0.42, side: THREE.DoubleSide }) }),
  },
  parts: [
    { name: 'All on', parts: {} },
    { name: 'Props cast no shadows', parts: { shadows: 'none' } },
    { name: 'No props', parts: { props: 'none' } },
    { name: 'Old ground', parts: { ground: false } },
    { name: 'Old sky, new light', parts: { sky: false } },
    { name: 'No environment light', parts: { light: 'none' } },
    { name: 'Everything old', parts: { real: false } },
  ],
};

/** A color near white from a place: lighter or darker and a little warmer or cooler, by up to `k`. */
function vary(x: number, z: number, k: number): number {
  let h = Math.imul(Math.floor(x * 11.3) * 374761393 + Math.floor(z * 6.1) * 668265263, 1274126177); h ^= h >>> 13;
  const a = ((h >>> 0) % 1000) / 1000 - 0.5, b = ((h >>> 10) % 1000) / 1000 - 0.5;
  const l = 1 - k * 0.5 + a * k, w = b * k * 0.5;
  return new THREE.Color().setRGB(Math.min(1, l * (1 + w)), Math.min(1, l), Math.min(1, l * (1 - w * 1.5))).getHex();
}
