import type { Move } from '../life3d';
import type * as THREE from 'three';
import type { Pose } from '../core/wander';

/**
 * The contract a skin's realistic look is written against (Nice and Best only; Simple never changes). One file per
 * skin, `src/real/<skin>.ts`, exports a `RealSkin`; its assets live under `public/<skin>/`; one line in
 * `src/real/index.ts` registers it. The shared machinery (src/real3d.ts and the view) reads only this: it fetches the
 * files once the game is playable, hands them to the graphics chip one a frame, builds what the builders below return,
 * prepares every shader, and only then swaps sky, light, ground, water, props, passers-by and sky extras in one go.
 * Today's look shows until then, and stays if a file fails. See docs/handoffs/SCENERY.md, "How to add a realistic skin".
 */

/** One file the look fetches. */
export interface RealFile {
  /**
   * Path under public/, with its folder: 'meadow/grass.webp'. Usually the skin's own folder; another skin's folder is
   * fine (Snow may use 'meadow/rock.webp'): a file that two skins list with the same settings is fetched and uploaded once.
   */
  file: string;
  /** Size in bytes, checked against the file by test/real.test.ts; all the files of a skin together stay under REAL_BUDGET. */
  bytes: number;
  /** The lowest level that uses it: 'nice' files are fetched at Nice and Best, 'best' ones only at Best. */
  from: 'nice' | 'best';
  /**
   * What it is and how its texture is set up:
   * 'sky': the sky photo (repeats round the compass, clamped top and bottom, no mipmaps: it is magnified);
   * 'tile': a picture that repeats both ways (ground photos, normal maps; also usable by props);
   * 'atlas': a picture of parts, not repeated (the props' atlas);
   * 'binary': raw bytes (an ArrayBuffer, such as decimated meshes), handed to the builders as is, never uploaded.
   */
  kind: 'sky' | 'tile' | 'atlas' | 'binary';
  /** Pixel size, checked against the file for WebP pictures (not for 'binary'). */
  w?: number; h?: number;
  /** Colors in sRGB (photos: true) or raw data (normal maps: false). Default true. Pictures only. */
  srgb?: boolean;
  /** Anisotropic filtering, for pictures seen at a slant (the ground). Default: three's (1). Pictures only. */
  anisotropy?: number;
}

/** What the builders get: the skin's files by their key in `RealSkin.files`, once they are on the graphics chip. */
export interface RealFiles {
  /** A picture by key; null if the level does not fetch it (a 'best' file at Nice) or the key is unknown. */
  tex(key: string): THREE.Texture | null;
  /** A 'binary' file's bytes by key, or null. */
  bin(key: string): ArrayBuffer | null;
  /**
   * A material that draws as the skin's ground does at Nice (same grass-slot photo, size, gain, patchiness and
   * roughness), projected from above by world position, for a prop that must blend into the ground with no seam (a
   * Moon crater). Grass slot only (no rock, sand or snow weights, no normal maps at Best), no building grid; works on
   * instanced meshes. Shared and kept: do not dispose it.
   */
  groundMaterial(): THREE.MeshStandardMaterial;
}

/** One of the ground's four photo slots. */
export interface RealGroundSlot {
  /** Key of a picture in `files` ('tile'). Two slots may name the same key (Moon: snow reuses the regolith). */
  file: string;
  /** Units of ground across one repeat of the picture. */
  size: number;
  /** Multiplies the picture's color, per channel: a gain and a tint in one. Default [1, 1, 1] (no change). */
  gain?: readonly [number, number, number];
}

/**
 * The photo ground. The weights that pick the slots are the same as the stylized ground's (src/terrain3d.ts:
 * rock on steep slopes, sand by the water, snow up high); only the pictures and these numbers are the skin's.
 * At most four color samples a pixel at Nice; the normal maps only at Best.
 */
export interface RealGround {
  /** Everywhere, under the others (Meadow: grass; Moon: mare regolith). Also the flat ground and the level land beyond the maps. */
  grass: RealGroundSlot;
  /** On steep slopes, laid on from the two sides (so cliffs do not stretch it). */
  rock: RealGroundSlot;
  /** By the water's edge. */
  sand: RealGroundSlot;
  /** High up. */
  snow: RealGroundSlot;
  /** Best only: keys of normal maps ('tile', srgb false) for the grass and rock slots, drawn with the same sizes. Omit for none. */
  grassN?: string; rockN?: string;
  /** The gentle large-scale patchiness that hides repeats: the ground's color is multiplied by a mix of these two (RGB multipliers). `null`, or both the same, for even ground: the noise is then left out of the shader, which is cheaper on every pixel of ground. */
  patch: readonly [readonly [number, number, number], readonly [number, number, number]] | null;
  /**
   * Optional (2026-12-25): read the patchiness from a small picture made once in code (one sample a pixel) instead of
   * working it out in the shader (eight sin-hashes a pixel). The same two sizes of patches in other places, repeating
   * every 400 units. No file. Default false: worked out in the shader, as before. No effect when `patch` is null.
   */
  patchBaked?: boolean;
  /** The ground material's roughness (Meadow 0.97; icing about 0.6). */
  roughness: number;
  /**
   * At Nice, light the ground with plain diffuse light (a Lambert material) and not the standard material's: for matte
   * ground, which looks the same either way (about 0.3 of 255 different on Meadow) and costs a slow graphics chip much
   * less (2026-12-25, the owner's iPad at Nice: ten machines on the Mountain 43 frames a second, 55 with this). Best
   * keeps the standard light. Leave it off for ground with a sheen (roughness well under 0.9).
   */
  plainLight?: boolean;
  /** How dark the faint building grid is near the camera (Meadow 0.05; 0 for none, which leaves the grid out of the shader). */
  grid: number;
}

/** The sky photo: an equirectangular picture's upper half, its rows packed toward the horizon (see tools/meadow/build.py). */
export interface RealSkyPhoto {
  /** Key of the picture in `files` (kind 'sky'). */
  file: string;
  /** Where the photo's sun is: across the picture (0 to 1) and degrees above the horizon. The photo is turned so its sun stands where the skin's light comes from. */
  sunU: number; sunUp: number;
  /** Row spacing: row t (0 at the horizon, 1 at the top) is `90 (a t + (1 - a) t^2)` degrees up, a = rows. */
  rows: number;
  /** How much steeper the photo is drawn near the horizon, so its clouds show from the usual camera (Meadow 4). */
  lift: number;
}

/** The light that surrounds the scene and the sun's color, with or without a photo. */
export interface RealLight {
  /** The sunlight's color while the look is on. */
  sun: number;
  /** The color low on the horizon: the photo's foot melts into it and the fog takes it, so far ground melts into the sky. */
  horizon: number;
  /** How bright the surrounding light is made against the picture (Meadow 1.6: keeps the toys about as bright as under the built-in room). */
  envGain: number;
  /** The color below the horizon in the surrounding light (Meadow a dim meadow green; Snow white, Desert sand). */
  envGround: number;
  /**
   * Optional: the surrounding light's own source, in place of the sky photo (needed when `sky` is null, since a black
   * sky gives no light). A THREE.Scene is rendered into the light (as the photo is), an equirectangular texture is
   * converted. Called once, after the files are in. Without it and without a photo, the built-in room lights the scene.
   */
  source?: (files: RealFiles) => THREE.Scene | THREE.Texture;
}

/** The water sheet while the look is on (one flat see-through sheet; its height still moves). Omitted fields keep today's. */
export interface RealWater {
  /** Color (today's: the skin's palette water color). */
  color?: number;
  /** Opacity (today's 0.78). */
  opacity?: number;
  /** Roughness (today's 0.2 mirrors the sun; Meadow's realistic water 0.8 spreads it into a soft sheen). */
  roughness?: number;
}

/** One realistic prop kind: one geometry and one material, drawn instanced at today's places (disasters take them by id). */
export interface RealProp {
  /** The model (shared by every instance; kept, never disposed). Same footprint and height as the kind in src/core/scenery.ts. */
  geo: THREE.BufferGeometry;
  /**
   * Its material. Its own numbers per kind (roughness, metalness...). For cut-out foliage: alphaTest above 0 and
   * double-sided (never alpha blending); it is then drawn after solid things, and its shadow-map shader is prepared too.
   */
  mat: THREE.Material;
  /**
   * A color per instance, multiplied over the material's: a function of where it stands, or a list picked by place
   * (as today's TINTS: gumdrop colors). Omit for none.
   */
  tint?: ((x: number, z: number) => number) | readonly number[];
  /**
   * Optional: a plain solid shape cast into the shadow map at Nice in place of the model (a ball on a trunk for a
   * leafy tree). Best casts leaf by leaf. Only kinds tall enough to cast at all (src/scenery3d.ts SHADOW_FROM) use it.
   */
  standIn?: THREE.BufferGeometry;
  /** Optional, for the parts measurement ('cards: full'): the model with whole-square cards, built only when asked. */
  full?: () => THREE.BufferGeometry;
}

/**
 * A passer-by species' realistic rig: one entry per part of today's rig (src/life3d.ts RIGS, in the same order and
 * number); pivots, copies, motion and per-copy tints stay today's. Each part gets a new geometry (same pivot, facing
 * +z, the same size) and a material (it may use a texture from `files`; keep vertex colors white where a tint should show).
 */
export interface RealRigPart {
  geo: THREE.BufferGeometry; mat: THREE.Material;
  /**
   * Optional (added 2026-12-18 for Meadow's butterflies): the color per copy and figure, in place of today's part's
   * `tint`. Used only on a part whose rig in src/life3d.ts already has a tint (the instance colors exist only there);
   * ignored elsewhere. Same arguments as today's: the copy (0 to n - 1) and the figure's pose.
   */
  tint?: (k: number, p: Pose) => number;
  /**
   * Optional (added 2026-12-18, the realistic Meadow's animals move better): this part's motion in place of today's
   * part's `move` while the look is on (same arguments), and, on a species' first part only, the whole figure's motion
   * in place of today's rig's `body`. Today's look keeps today's motion.
   */
  move?: (k: number, p: Pose, o: Move) => void;
  body?: (p: Pose, o: Move) => void;
}

/** Today's sky extras (src/sky3d.ts) that the look may keep or hide. */
export type SkyExtra = 'clouds' | 'birds' | 'planet' | 'meteors' | 'ufo' | 'rainbow' | 'snow';

/** The sky's extras while the look is on. */
export interface RealSkyExtras {
  /** Which of the skin's own extras stay. Default: the puffy clouds hidden when a sky photo shows, everything else kept. */
  keep?: Partial<Record<SkyExtra, boolean>>;
  /**
   * The skin's own sky objects (catalog stars as one Points, an Earth photo...), added to the sky group, which is
   * carried with the camera: keep them within 2000 units (the dome), and give them `renderOrder` and `fog: false` as
   * the sky's own things have. Built once; shown while the look is on, with their shaders prepared before the swap.
   */
  add?: (files: RealFiles) => THREE.Object3D[];
  /** A replacement bird: a V of two wings facing +z, flapped by scaling its height (as today's). */
  bird?: (files: RealFiles) => { geo: THREE.BufferGeometry; mat: THREE.Material };
  /** Hide the view's own star field (src/view.ts `stars`) while the look is on. */
  hideStars?: boolean;
}

/**
 * The parts of a realistic look, each of which can be put back to today's for the "Scenery parts" measurement (Test
 * scenes): `real` false is today's look altogether. `sky`: the photo as the backdrop (else today's gradient dome and
 * clouds); `light`: what lights the scene (the look's light, the built-in room as before, or no surrounding light at
 * all); `ground`: the photo ground (and water); `props`: realistic, today's faceted, or none at all; `shadows`: how tall
 * props cast ('level': solid stand-ins at Nice, the models themselves at Best); `cards`: foliage cards cut to each
 * picture's outline, or whole squares ('full', for kinds with `full`).
 */
export interface RealParts {
  real: boolean; sky: boolean; light: 'sky' | 'room' | 'none'; ground: boolean; props: 'real' | 'old' | 'none';
  shadows: 'level' | 'leafy' | 'solid' | 'none'; cards: 'outline' | 'full';
}

/** A skin's realistic look: everything about it, read by the shared machinery. */
export interface RealSkin {
  /** The skin's own folder under public/ ('meadow/'): test/real.test.ts checks nothing unlisted is in it. */
  dir: string;
  /** Every file, by a key the rest of the spec uses. Fetched in this order (put the sky and ground first: they cover most of the picture). */
  files: Record<string, RealFile>;
  /** The photo ground. */
  ground: RealGround;
  /** The sky photo, or null for none (Moon): today's gradient dome stays (black on Moon). */
  sky: RealSkyPhoto | null;
  /** Light and sun colors, and where the surrounding light comes from. */
  light: RealLight;
  /** Optional: fog while the look is on (today's: 140 to 560, colored by `light.horizon`). */
  fog?: { near: number; far: number; color?: number };
  /** Optional: the water sheet. Omit to keep today's. */
  water?: RealWater;
  /** Builds the realistic props: kind id (src/core/scenery.ts) to model. A kind left out draws today's model. Called once, when the files are in. */
  props: (files: RealFiles) => Map<string, RealProp>;
  /** Optional: replacement rigs for passers-by, by species id (src/core/wander.ts), swapped in with the props. Called once. */
  rigs?: (files: RealFiles) => Record<string, RealRigPart[]>;
  /** Optional: colors for the sharks' fins and the fish while the look is on (today's: per skin in src/life3d.ts). */
  tints?: { shark?: number; fish?: number };
  /** Optional: which sky extras stay, the skin's own sky objects, a replacement bird, the view's stars hidden. */
  extras?: RealSkyExtras;
  /** The "Scenery parts" measurement: each play's changed parts, 'All on' ({}) first. 24 characters a name at most. */
  parts: { name: string; parts: Partial<RealParts> }[];
}
