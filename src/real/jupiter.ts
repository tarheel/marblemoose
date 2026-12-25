/**
 * The realistic Jupiter (Jupiter at the Nice and Best graphics levels): every number, file and model that is
 * Jupiter's. The shared machinery (src/real3d.ts) reads it; see types.ts for what each field means. The files are made by
 * tools/jupiter/build.py from NASA's Cassini map of Jupiter (public domain; record in docs/handoffs/JUPITER.md) and
 * served from public/jupiter/.
 *
 * The run stands on the cloud tops: cream zone clouds, rusty belt clouds low down and on steep sides, white ammonia
 * cloud on the tallest, storm ovals lying on the deck, cloud towers; a dark blue sky over tan haze, a small far sun, Io
 * and Europa. Models: src/jupiter3d.ts.
 */
import * as THREE from 'three';
import { JUPITER_PROPS, cloudMaterial, ovalMaterial, jupiterRigs, jupiterMoons, jupiterEnvScene } from '../jupiter3d';
import type { RealSkin, RealProp } from './types';

/** Where Jupiter's light comes from (src/sky3d.ts SKY_LOOKS.jupiter.sunAt). */
const SUN_AT = new THREE.Vector3(36, 52, 30);
const gain = (r: number, g: number, b: number) => [r, g, b] as const;

export const JUPITER: RealSkin = {
  dir: 'jupiter/',
  files: {
    zone: { file: 'jupiter/zone.webp', w: 1024, h: 1024, bytes: 25760, from: 'nice', kind: 'tile', anisotropy: 4 },
    belt: { file: 'jupiter/belt.webp', w: 1024, h: 1024, bytes: 26214, from: 'nice', kind: 'tile', anisotropy: 2 },
    ice: { file: 'jupiter/ice.webp', w: 512, h: 512, bytes: 6228, from: 'nice', kind: 'tile', anisotropy: 2 },
    oval: { file: 'jupiter/oval.webp', w: 512, h: 512, bytes: 19430, from: 'nice', kind: 'atlas', anisotropy: 2 },
    white: { file: 'jupiter/white.webp', w: 256, h: 256, bytes: 5104, from: 'nice', kind: 'atlas' },
    moons: { file: 'jupiter/moons.webp', w: 512, h: 256, bytes: 12634, from: 'nice', kind: 'atlas' },
    zoneN: { file: 'jupiter/zone_n.webp', w: 512, h: 512, bytes: 26262, from: 'best', kind: 'tile', srgb: false, anisotropy: 2 },
  },
  ground: {
    // Zone clouds everywhere; belt clouds on steep sides and low down; the white equatorial cloud up high.
    grass: { file: 'zone', size: 34, gain: gain(1.22, 1.12, 1.0) },
    rock: { file: 'belt', size: 22, gain: gain(1, 1, 1) },
    sand: { file: 'belt', size: 30, gain: gain(1.1, 1.08, 1.05) },
    snow: { file: 'ice', size: 18, gain: gain(1.05, 1.05, 1.05) },
    grassN: 'zoneN',
    patch: [[0.9, 0.88, 0.86], [1.08, 1.07, 1.06]],
    roughness: 0.97,
    plainLight: true,
    grid: 0.05,
  },
  sky: null,
  light: {
    sun: 0xfff1dc,
    horizon: 0xc9a27a,
    envGain: 1,
    envGround: 0xd8b896,
    source: () => jupiterEnvScene(SUN_AT),
  },
  // Thick haze: the cloud deck fades to tan well before the land's edge.
  fog: { near: 140, far: 620, color: 0xc9a27a },
  // A gap in the clouds: the dark brown deep below.
  water: { color: 0x3a2a24, opacity: 0.97, roughness: 0.9 },
  props: files => {
    const out = new Map<string, RealProp>(), clouds = cloudMaterial();
    // A slight color per cloud (cream, whiter, a touch of rust), so heaps and towers do not all look alike.
    const tints = [0xffffff, 0xfff4e6, 0xf2e2cc, 0xffeedd, 0xe8d2b8, 0xfffaf2];
    out.set('thunderhead', { geo: JUPITER_PROPS.thunderhead(), mat: clouds, tint: tints });
    out.set('puff', { geo: JUPITER_PROPS.puff(), mat: clouds, tint: tints });
    out.set('oval', { geo: JUPITER_PROPS.oval(), mat: ovalMaterial(files.tex('oval')) });
    out.set('eddy', { geo: JUPITER_PROPS.eddy(), mat: ovalMaterial(files.tex('white')) });
    return out;
  },
  rigs: () => jupiterRigs(),
  extras: {
    // The painted far clouds stay (thin haze bands); Io and Europa are added; nothing else.
    keep: { clouds: true },
    add: files => { const m = files.tex('moons'); return m ? jupiterMoons(m, SUN_AT) : []; },
  },
  parts: [
    { name: 'All on', parts: {} },
    { name: 'Props cast no shadows', parts: { shadows: 'none' } },
    { name: 'No props', parts: { props: 'none' } },
    { name: 'Old ground', parts: { ground: false } },
    { name: 'Room light', parts: { light: 'room' } },
    { name: 'No environment light', parts: { light: 'none' } },
    { name: 'Everything old', parts: { real: false } },
  ],
};
