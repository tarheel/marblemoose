/**
 * The realistic looks, by skin: which skins have one, and the numbers every look shares. No three.js here, so tests
 * can check it in Node. Each skin's look is its own file (`src/real/<skin>.ts`, a `RealSkin`, see types.ts), loaded
 * only when that skin is shown at Nice or Best, with its assets under `public/<skin>/`.
 *
 * To add a realistic skin: write its file and assets, and add one line to REAL_SKINS below.
 */
import type { Quality } from '../perf';
import type { SkinId } from '../core/scenery';
import type { RealSkin, RealParts } from './types';

export type { RealSkin, RealParts } from './types';

/** Each skin with a realistic look, and how to load its spec (a dynamic import, so tests in Node do without three.js; the game has them all from the start, see real3d.ts). */
export const REAL_SKINS: Partial<Record<SkinId, () => Promise<RealSkin>>> = {
  meadow: () => import('./meadow').then(m => m.MEADOW),
  desert: () => import('./desert').then(m => m.DESERT),
  snow: () => import('./snow').then(m => m.SNOW),
  moon: () => import('./moon').then(m => m.MOON),
  jupiter: () => import('./jupiter').then(m => m.JUPITER),
  candy: () => import('./candy').then(m => m.CANDY),
};

/** Whether this skin at this level shows a realistic look (once its files are in). */
export const wantsReal = (skin: SkinId, quality: Quality): boolean => !!REAL_SKINS[skin] && quality !== 'simple';

/** The most a skin's realistic look may download, compressed (the owner agreed to about 3 MB a skin). */
export const REAL_BUDGET = 3 * 1024 * 1024;

/** Frames the game draws before the files are asked for: it is playable first. */
export const FETCH_AFTER_FRAMES = 45;

/** The keys of the files a level needs, in the order they are fetched (the order of `spec.files`). */
export function filesFor(spec: Pick<RealSkin, 'files'>, quality: Quality): string[] {
  if (quality === 'simple') return [];
  return Object.keys(spec.files).filter(n => quality === 'best' || spec.files[n].from === 'nice');
}

/** Every part on: the look as it is meant to be. */
export const ALL_PARTS: Readonly<RealParts> = { real: true, sky: true, light: 'sky', ground: true, props: 'real', shadows: 'level', cards: 'outline' };

/** The parts measurement for a skin whose spec gives none or did not load: all on, then everything old. */
export const PARTS_FALLBACK: RealSkin['parts'] = [{ name: 'All on', parts: {} }, { name: 'Everything old', parts: { real: false } }];
