/**
 * The realistic Moon (Moon at the Nice and Best graphics levels): every number, file and model that is the Moon's. The
 * shared machinery (src/real3d.ts) reads it; see types.ts for what each field means. The files are made by
 * tools/moon/build.py from CC0 and public-domain sources (ambientCG, NASA's Apollo 17 Earth photo, the Yale Bright Star
 * Catalogue; list in docs/handoffs/MOON.md) and served from public/moon/.
 *
 * No air: a black sky with the real stars and the Earth, one hard sun, light bouncing up off the grey ground, no haze
 * worth the name. Models: src/moonProps3d.ts (craters, boulders, rocks, lander, antenna), src/moonLife3d.ts (aliens,
 * buggy, astronauts), src/moonSky3d.ts (stars, Earth, the light's source).
 */
import * as THREE from 'three';
import { MOON_PROPS, propMaterial } from '../moonProps3d';
import { moonRigs } from '../moonLife3d';
import { MoonSky, moonEnvScene } from '../moonSky3d';
import { MOON_GROUND as G } from '../moonAssets';
import type { RealSkin, RealProp } from './types';

/** Where the Moon's light comes from (src/sky3d.ts SKY_LOOKS.moon.sunAt). */
const SUN_AT = new THREE.Vector3(22, 60, 26);
const gain = (k: number) => [k, k, k] as const;

export const MOON: RealSkin = {
  dir: 'moon/',
  files: {
    regolith: { file: 'moon/regolith.webp', w: 1024, h: 1024, bytes: 174722, from: 'nice', kind: 'tile', anisotropy: 4 },
    rock: { file: 'moon/rock.webp', w: 1024, h: 1024, bytes: 149164, from: 'nice', kind: 'tile', anisotropy: 2 },
    rubble: { file: 'moon/rubble.webp', w: 512, h: 512, bytes: 78784, from: 'nice', kind: 'tile', anisotropy: 2 },
    kit: { file: 'moon/kit.webp', w: 768, h: 512, bytes: 44414, from: 'nice', kind: 'atlas', anisotropy: 2 },
    earth: { file: 'moon/earth.webp', w: 512, h: 512, bytes: 74534, from: 'nice', kind: 'atlas' },
    stars: { file: 'moon/stars.bin', bytes: 50424, from: 'nice', kind: 'binary' },
    regolithN: { file: 'moon/regolith_n.webp', w: 512, h: 512, bytes: 108138, from: 'best', kind: 'tile', srgb: false, anisotropy: 2 },
    rockN: { file: 'moon/rock_n.webp', w: 512, h: 512, bytes: 53888, from: 'best', kind: 'tile', srgb: false, anisotropy: 2 },
  },
  ground: {
    // The dark plains' regolith everywhere; broken rock on slopes; rubble low down; brighter highland regolith up high.
    grass: { file: 'regolith', size: G.regolith, gain: gain(G.gain.regolith) },
    rock: { file: 'rock', size: G.rock, gain: gain(G.gain.rock) },
    sand: { file: 'rubble', size: G.rubble, gain: gain(G.gain.rubble) },
    snow: { file: 'regolith', size: G.high, gain: gain(G.gain.high) },
    grassN: 'regolithN', rockN: 'rockN',
    patch: [[0.88, 0.88, 0.87], [1.08, 1.08, 1.07]],
    roughness: 0.98,
    plainLight: true,
    grid: 0.05,
  },
  sky: null,
  light: {
    sun: 0xffffff,
    horizon: 0x05070f,
    envGain: 1,
    envGround: 0x8a8986,
    // A black sky gives no light: the surrounding light is the sunlit ground below the horizon.
    source: () => moonEnvScene(SUN_AT, 0.6),
  },
  // No air, so no haze: the ground stays clear far out, then fades into the black sky at the land's far reach.
  fog: { near: 320, far: 900, color: 0x05070f },
  // Water on a map is shown as a sheet of grey-blue ice.
  water: { color: 0xaab6c4, opacity: 0.93, roughness: 0.35 },
  props: files => {
    const out = new Map<string, RealProp>(), rock = files.tex('rock'), kit = files.tex('kit');
    out.set('crater', { geo: MOON_PROPS.crater(), mat: files.groundMaterial() });
    for (const kind of ['boulder', 'pebbles'] as const) out.set(kind, { geo: MOON_PROPS[kind](), mat: propMaterial(kind, rock) });
    for (const kind of ['lander', 'antenna'] as const) out.set(kind, { geo: MOON_PROPS[kind](), mat: propMaterial(kind, kit) });
    return out;
  },
  rigs: files => moonRigs(files.tex('kit')),
  extras: {
    // The Earth photo takes the painted planet's place; the catalogue stars the view's own. Meteors leave no streak
    // without air, so they go; the saucer stays (Louis), a rare visitor.
    keep: { planet: false, meteors: false, ufo: true },
    hideStars: true,
    add: files => {
      const sky = new MoonSky(), stars = files.bin('stars'), earth = files.tex('earth');
      if (stars && earth) sky.set(stars, earth);
      return sky.objects(SUN_AT);
    },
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
