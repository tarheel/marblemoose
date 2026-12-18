/**
 * The realistic Meadow (Meadow at the Nice and Best graphics levels): which files it fetches, when, and the numbers that
 * go with them. No three.js here, so tests can check it in Node. The files are made by tools/meadow/build.py from CC0
 * sources (Poly Haven and ambientCG; list and licenses in docs/handoffs/SCENERY.md) and served from public/meadow/.
 *
 * Simple never fetches anything, and no other skin does. The game is playable first: the files are asked for only once
 * the game has drawn for a while, and today's look shows until they have arrived and been handed to the graphics chip.
 */
import type { Quality } from '../perf';
import type { SkinId } from '../core/scenery';

/** Under public/: where the files are. */
export const MEADOW_DIR = 'meadow/';

export interface MeadowFile { file: string; w: number; h: number; bytes: number; from: 'nice' | 'best'; srgb: boolean }

/** Every file, its size in pixels and bytes (checked by test/scenery.test.ts against public/meadow/), and the lowest level that uses it. */
export const MEADOW_FILES = {
  sky: { file: 'sky.webp', w: 1024, h: 512, bytes: 38740, from: 'nice', srgb: true },
  grass: { file: 'grass.webp', w: 1024, h: 1024, bytes: 207362, from: 'nice', srgb: true },
  rock: { file: 'rock.webp', w: 1024, h: 1024, bytes: 307950, from: 'nice', srgb: true },
  sand: { file: 'sand.webp', w: 512, h: 512, bytes: 27142, from: 'nice', srgb: true },
  snow: { file: 'snow.webp', w: 512, h: 512, bytes: 2640, from: 'nice', srgb: true },
  props: { file: 'props.webp', w: 1024, h: 1024, bytes: 283858, from: 'nice', srgb: true },
  grassN: { file: 'grass_n.webp', w: 512, h: 512, bytes: 104304, from: 'best', srgb: false },
  rockN: { file: 'rock_n.webp', w: 512, h: 512, bytes: 73976, from: 'best', srgb: false },
} satisfies Record<string, MeadowFile>;
export type MeadowName = keyof typeof MEADOW_FILES;

/** The most the realistic Meadow may download, compressed (the owner agreed to about 3 MB a skin). */
export const MEADOW_BUDGET = 3 * 1024 * 1024;

/** Whether this skin at this level shows the realistic look (once its files are in). */
export const wantsReal = (skin: SkinId, quality: Quality): boolean => skin === 'meadow' && quality !== 'simple';

/** The files a level needs, in the order they are fetched: the sky and ground first (they cover most of the picture). */
export function filesFor(quality: Quality): MeadowName[] {
  if (quality === 'simple') return [];
  return (Object.keys(MEADOW_FILES) as MeadowName[]).filter(n => quality === 'best' || MEADOW_FILES[n].from === 'nice');
}

/** Frames the game draws before the files are asked for: it is playable first. */
export const FETCH_AFTER_FRAMES = 45;

/**
 * The sky photo (Poly Haven's "Kloofendal 48d Partly Cloudy (Pure Sky)", its upper half): where its sun is (across the
 * picture, 0 to 1, and degrees above the horizon), and how its rows are spaced. Row t (0 at the horizon, 1 at the top)
 * is `90 (a t + (1 - a) t^2)` degrees up, so rows are closest near the horizon, where the camera looks.
 * `lift`: how much steeper it is drawn near the horizon (see photoSkyMaterial). `horizon` is its color low down, which the fog takes so far ground melts into it; `sun` the sunlight's color.
 */
export const SKY_PHOTO = { sunU: 0.5947, sunUp: 48, rows: 0.68, lift: 4, horizon: 0xb9c3cf, sun: 0xfff3e2 };

/**
 * Where each picture is in the props' atlas (pixels, from the top left of the 1024 square): bark strips, leafy twigs,
 * fir branches, a leafy clump for bushes, a grass tuft, flowers, straw, a bale's end and weathered wood. Must match
 * tools/meadow/build.py.
 */
export const ATLAS = {
  size: 1024,
  bark: [0, 0, 128, 1024], pineBark: [128, 0, 128, 1024],
  leaves: [[256, 0, 256, 256], [512, 0, 256, 256], [768, 0, 256, 256], [256, 256, 256, 256]],
  fir: [[512, 256, 256, 256], [768, 256, 256, 256]],
  bush: [256, 512, 256, 256], tuft: [512, 512, 256, 256], flowers: [[768, 512, 128, 256], [896, 512, 128, 256]],
  straw: [256, 768, 256, 256], baleEnd: [512, 768, 256, 256], wood: [768, 768, 256, 256],
} as const;

/**
 * The parts of the realistic Meadow, each of which can be put back to today's for the "Meadow parts" measurement (Test
 * scenes): `real` false is today's look altogether. `sky`: the photo as the backdrop (else today's gradient dome and
 * clouds); `light`: what lights the scene (the sky photo, the built-in room as before the trial, or no surrounding light
 * at all); `ground`: the photo ground; `props`: realistic, today's faceted, or none at all; `shadows`: how tall props
 * cast ('level': solid stand-ins at Nice, leaf by leaf at Best); `cards`: foliage cards cut to each picture's outline,
 * or whole squares as the trial first drew them.
 */
export interface MeadowParts {
  real: boolean; sky: boolean; light: 'sky' | 'room' | 'none'; ground: boolean; props: 'real' | 'old' | 'none';
  shadows: 'level' | 'leafy' | 'solid' | 'none'; cards: 'outline' | 'full';
}
export const ALL_PARTS: Readonly<MeadowParts> = { real: true, sky: true, light: 'sky', ground: true, props: 'real', shadows: 'level', cards: 'outline' };

/** The "Meadow parts" measurement (testScenes.ts): the Small test scene at Nice with each of these changed, each between two plays of the first (all on). */
export const PARTS_RUN: { name: string; parts: Partial<MeadowParts> }[] = [
  { name: 'All on', parts: {} },
  { name: 'Props cast no shadows', parts: { shadows: 'none' } },
  { name: 'Leafy shadows (as Best)', parts: { shadows: 'leafy' } },
  { name: 'Props as merged', parts: { shadows: 'leafy', cards: 'full' } },
  { name: 'No props', parts: { props: 'none' } },
  { name: 'Old ground', parts: { ground: false } },
  { name: 'Old sky, new light', parts: { sky: false } },
  { name: 'No environment light', parts: { light: 'none' } },
  { name: 'Everything old', parts: { real: false } },
];
