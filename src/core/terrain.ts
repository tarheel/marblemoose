/**
 * The ground a run is built on. No rendering in here, so tests can run it in Node.
 *
 * A map is generated once, from its id and a seed, onto a grid of heights (2 units a cell, reaching 180 from the
 * start). `height()` reads that grid, split into triangles exactly the way Rapier's heightfield and the drawn mesh
 * split it, so the rules, the physics and the picture agree. Beyond the grid the ground is level at `outer`, forever.
 *
 * Generation is frozen: a saved run is only valid on the ground it was built on, and test/terrain.test.ts pins a
 * checksum of every map's heights. Changing a map's shape later means a new map id, never editing an old one. For the
 * same reason the generator uses only arithmetic, Math.floor and Math.sqrt (exactly rounded everywhere), never
 * Math.sin, Math.exp or Math.pow, whose last bits differ between browsers.
 */

export type MapId = 'flat' | 'hills' | 'canyon' | 'island' | 'summit' | 'mountain';

/** `hidden`: still loads (old saves, shared runs, test scenes) but is not offered in the Terrain picker. */
export interface MapInfo { id: MapId; name: string; seed: number; hidden?: boolean }
/** The maps, each with the seed it opens on (checked: the demo run and random runs fit). */
export const MAPS: MapInfo[] = [
  { id: 'flat', name: 'Flat', seed: 0 },
  { id: 'hills', name: 'Rolling hills', seed: 0 },
  { id: 'canyon', name: 'Canyon', seed: 9 },
  { id: 'island', name: 'Island', seed: 0 },
  // The Mountain with the start on its summit (2026-12-18).
  { id: 'summit', name: 'Mountain', seed: 3 },
  // The first Mountain, the start on a ledge on its side: kept so runs built on it load on the same ground.
  { id: 'mountain', name: 'Old mountain', seed: 0, hidden: true },
];

/** Heights on a square grid. Point (ix, iz) is at (x0 + ix * cell, z0 + iz * cell); `h` is row by row along x. */
export interface Grid { n: number; cell: number; x0: number; z0: number; h: Float32Array }

export interface Terrain {
  readonly id: MapId;
  readonly seed: number;
  /** The water level, or -Infinity on a map with no water. */
  readonly water: number;
  /** The ground's level beyond the grid. */
  readonly outer: number;
  /** null on Flat, which is height 0 everywhere. */
  readonly grid: Grid | null;
  /** The ground's height here. */
  height(x: number, z: number): number;
  /** The highest the ground gets within `r` of here (cautious: it may overshoot a little, never undershoot by much). */
  highest(x: number, z: number, r: number): number;
  /** Where snow starts (a height; full 3 higher), if the map sets its own. Missing: 12 above the start (SNOW_FROM). */
  readonly snow?: number;
}

/** Half the grid's width, from the start. */
export const REACH = 180;
export const CELL = 2;

const flat: Terrain = Object.freeze({
  id: 'flat' as MapId, seed: 0, water: -Infinity, outer: 0, grid: null,
  height: () => 0,
  highest: () => 0,
});
/** Today's ground: level at height 0 everywhere. Every run without a map is on it. */
export const FLAT: Terrain = flat;

/** The seed a map opens on. */
export const defaultSeed = (id: MapId) => MAPS.find(m => m.id === id)?.seed ?? 0;
export const isMapId = (id: unknown): id is MapId => MAPS.some(m => m.id === id);

/** What a save records about the ground: nothing on Flat (so every older save is a Flat run), else the map and seed. */
export interface SavedMap { id: string; seed: number }
export const mapOf = (t: Terrain): SavedMap | undefined => (t.grid ? { id: t.id, seed: t.seed } : undefined);
/** The ground a save was built on. Missing, or a map this version does not know, is Flat. */
/** Where the ground shows snow on a map that sets none: from this height (above the start), full 3 higher (src/terrain3d.ts). */
export const SNOW_FROM = 12;
/** The height from which a land's ground shows snow. */
export const snowLine = (t: Terrain): number => t.snow ?? SNOW_FROM;

export const terrainOf = (m?: SavedMap | null): Terrain => (m && isMapId(m.id) && Number.isFinite(m.seed) ? makeTerrain(m.id, m.seed) : FLAT);

const cache = new Map<string, Terrain>();
/** The ground for a map and seed. The same arguments always give the same ground (and the same object). Unknown maps are Flat. */
export function makeTerrain(id: MapId | string = 'flat', seed = defaultSeed(id as MapId)): Terrain {
  if (!isMapId(id) || id === 'flat') return FLAT;
  seed = seed >>> 0;
  const key = id + ':' + seed;
  let t = cache.get(key);
  if (!t) {
    if (id === 'hills') t = gridTerrain(id, seed, 0, HILLS.pond, rollingHills(seed));
    else if (id === 'canyon') t = gridTerrain(id, seed, 0, CANYON.river, canyon(seed));
    else if (id === 'island') t = gridTerrain(id, seed, ISLAND.bed, ISLAND.sea, island(seed));
    else if (id === 'summit') t = gridTerrain(id, seed, SUMMIT.valley, SUMMIT.lake, summit(seed), SUMMIT.snow);
    else t = gridTerrain(id, seed, MOUNTAIN.valley, MOUNTAIN.lake, mountain(seed));
    cache.set(key, t);
  }
  return t;
}

/** A terrain from a grid of heights (the maps use it; tests can build their own ground with it). */
export function gridTerrain(id: MapId, seed: number, outer: number, water: number, h: Float32Array, snow?: number): Terrain {
  const n = 2 * REACH / CELL + 1, grid: Grid = { n, cell: CELL, x0: -REACH, z0: -REACH, h };
  const height = (x: number, z: number) => gridHeight(grid, outer, x, z);
  const highest = (x: number, z: number, r: number) => {
    // On triangles the highest point of a disc is at a grid point inside it or on its rim.
    let top = height(x, z);
    for (let k = 0; k < 12; k++) { const a = RIM[k]; top = Math.max(top, height(x + a[0] * r, z + a[1] * r)); }
    const i0 = Math.ceil((x - r - grid.x0) / CELL), i1 = Math.floor((x + r - grid.x0) / CELL);
    const j0 = Math.ceil((z - r - grid.z0) / CELL), j1 = Math.floor((z + r - grid.z0) / CELL);
    for (let j = Math.max(0, j0); j <= Math.min(n - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(n - 1, i1); i++) {
      const dx = grid.x0 + i * CELL - x, dz = grid.z0 + j * CELL - z;
      if (dx * dx + dz * dz <= r * r) top = Math.max(top, h[j * n + i]);
    }
    return top;
  };
  return Object.freeze(snow === undefined ? { id, seed, water, outer, grid, height, highest } : { id, seed, water, outer, grid, height, highest, snow });
}
/** The top of the ground or of the water over it, whichever is higher: what a piece must clear and a marble lands on. */
export const surface = (t: Terrain, x: number, z: number) => Math.max(t.height(x, z), t.water);

/** Is the ground within `r` of here all above the water (looked at in the middle and on two rings)? Always on a map with no water. */
export function dry(t: Terrain, x: number, z: number, r: number): boolean {
  if (t.water === -Infinity) return true;
  if (!(t.height(x, z) > t.water)) return false;
  for (const k of [r, r / 2]) for (const a of RIM) if (!(t.height(x + a[0] * k, z + a[1] * k) > t.water)) return false;
  return true;
}

/** A trench's sizes: at least this wide (so it shows on the grid), never within `pad` of the start (faded in to `padOut`). */
export const TRENCH = { minWidth: 4, pad: 13, padOut: 17 };

/**
 * A new ground with a trench cut along the polyline `points` (an earthquake's fault line, say): `width` across at the
 * top (at least 4, so it shows on the 2-unit grid), `depth` deep at the bottom, U-shaped (a level floor in the middle,
 * sloped sides). The level pad round the start is never cut: the trench fades out from TRENCH.padOut to TRENCH.pad from
 * the start. The ground passed in is not changed; the new one keeps its id, seed, water and outer level, with its own
 * grid (on Flat, a grid of zeros over the usual reach). Drawing only knows it through `View.setGround`, the physics
 * through `Sim.setTerrain`. Nothing frozen changes: map checksums are of the maps' own grids.
 */
export function cutTrench(terrain: Terrain, points: { x: number; z: number }[], width: number, depth: number): Terrain {
  const n = 2 * REACH / CELL + 1, src = terrain.grid;
  const h = src ? Float32Array.from(src.h) : new Float32Array(n * n).fill(terrain.outer);
  const half = Math.max(TRENCH.minWidth, width) / 2, floor = Math.max(1, half * 0.35), T = TRENCH;
  if (!(depth > 0) || points.length === 0) return gridTerrain(terrain.id, terrain.seed, terrain.outer, terrain.water, h, terrain.snow);
  // Only grid points near the line's bounding box are looked at.
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of points) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const i0 = Math.max(0, Math.floor((x0 - half + REACH) / CELL)), i1 = Math.min(n - 1, Math.ceil((x1 + half + REACH) / CELL));
  const j0 = Math.max(0, Math.floor((z0 - half + REACH) / CELL)), j1 = Math.min(n - 1, Math.ceil((z1 + half + REACH) / CELL));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = -REACH + i * CELL, z = -REACH + j * CELL;
    let d2 = Infinity;
    for (let k = 0; k < points.length; k++) {
      const a = points[k], b = points[Math.min(k + 1, points.length - 1)], ex = b.x - a.x, ez = b.z - a.z, L = ex * ex + ez * ez;
      const t = L > 0 ? Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / L)) : 0;
      const dx = x - a.x - ex * t, dz = z - a.z - ez * t;
      d2 = Math.min(d2, dx * dx + dz * dz);
    }
    const d = Math.sqrt(d2);
    if (d >= half) continue;
    const cut = d <= floor ? 1 : 1 - (d - floor) / (half - floor);
    h[j * n + i] -= depth * cut * smooth(T.pad, T.padOut, Math.sqrt(x * x + z * z));
  }
  return gridTerrain(terrain.id, terrain.seed, terrain.outer, terrain.water, h, terrain.snow);
}

/**
 * A new ground with a meteor's crater at (x, z) (added by the disasters thread, 2026-12-22): a bowl `r` across at the
 * top, `depth` deep in the middle, with a raised rim (`rim` high, fading out by 1.6 r). Like cutTrench, never on the
 * start's pad, and the ground passed in is not changed.
 */
export function cutCrater(terrain: Terrain, x: number, z: number, r: number, depth: number, rim: number): Terrain {
  const n = 2 * REACH / CELL + 1, src = terrain.grid, T = TRENCH, out = r * 1.6;
  const h = src ? Float32Array.from(src.h) : new Float32Array(n * n).fill(terrain.outer);
  const i0 = Math.max(0, Math.floor((x - out + REACH) / CELL)), i1 = Math.min(n - 1, Math.ceil((x + out + REACH) / CELL));
  const j0 = Math.max(0, Math.floor((z - out + REACH) / CELL)), j1 = Math.min(n - 1, Math.ceil((z + out + REACH) / CELL));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const gx = -REACH + i * CELL, gz = -REACH + j * CELL, d = Math.hypot(gx - x, gz - z);
    if (d >= out) continue;
    // A bowl inside r (deepest in the middle), a rim just outside it falling away to nothing.
    const dh = d < r ? -depth * (1 - (d / r) ** 2) + rim * (d / r) ** 4 : rim * (1 - smooth(r, out, d));
    h[j * n + i] += dh * smooth(T.pad, T.padOut, Math.sqrt(gx * gx + gz * gz));
  }
  return gridTerrain(terrain.id, terrain.seed, terrain.outer, terrain.water, h, terrain.snow);
}

/** The dice's check (see `roll`): ground ahead of the start this far out, and how high it may rise above the pad. */
export const ROOMY = { reach: 40, rise: 2.5 };

/**
 * A quick check of a land for the dice: the half disc ahead of the start (out to ROOMY.reach, from 4 behind it) has no
 * water and no ground more than ROOMY.rise above the start pad. Measured offline against a random builder (notes in
 * docs/handoffs/TERRAIN.md): on Rolling hills it passes about a quarter of seeds, and those leave the builder without a
 * fitting piece about as often as Flat does. Canyon, Island and both Mountains pass nearly always (the summit Mountain
 * always: nothing is above its pad and its lake is over 100 away). About 1 ms after generating.
 */
export function roomy(t: Terrain): boolean {
  const R = ROOMY.reach;
  for (let x = -4; x <= R; x += 2) for (let z = -R; z <= R; z += 2) {
    if (x * x + z * z > R * R) continue;
    const h = t.height(x, z);
    if (h > ROOMY.rise || h < t.water + 0.3) return false;
  }
  return true;
}

/** Another land of a map for the dice: a random seed other than `not` whose land is roomy (first of up to 60 tries). */
export function roll(id: MapId, not: number, random: () => number = Math.random): Terrain {
  let last: Terrain = FLAT;
  for (let k = 0; k < 60; k++) {
    const seed = Math.floor(random() * 1e6);
    if (seed === not) continue;
    last = makeTerrain(id, seed);
    if (roomy(last)) return last;
  }
  return last.grid ? last : makeTerrain(id, defaultSeed(id));
}

/** Twelve directions round a circle (written out, so every device gets the same verdicts). */
const RIM: [number, number][] = [[1, 0], [0.86603, 0.5], [0.5, 0.86603], [0, 1], [-0.5, 0.86603], [-0.86603, 0.5], [-1, 0], [-0.86603, -0.5], [-0.5, -0.86603], [0, -1], [0.5, -0.86603], [0.86603, -0.5]];

/**
 * The ground's height on a grid, between grid points. Each cell is cut into two triangles along the diagonal from
 * (ix, iz + 1) to (ix + 1, iz), which is how Rapier's heightfield cuts it (measured: test/terrain.test.ts casts rays
 * at the collider). The drawn mesh uses the same diagonal.
 */
export function gridHeight(g: Grid, outer: number, x: number, z: number): number {
  const fx = (x - g.x0) / g.cell, fz = (z - g.z0) / g.cell, last = g.n - 1;
  if (!(fx >= 0 && fz >= 0 && fx <= last && fz <= last)) return outer;
  const ix = Math.min(last - 1, Math.floor(fx)), iz = Math.min(last - 1, Math.floor(fz)), u = fx - ix, v = fz - iz, h = g.h, k = iz * g.n + ix;
  const a = h[k], b = h[k + 1], c = h[k + g.n], d = h[k + g.n + 1];
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

/** A checksum of a map's heights (FNV-1a over their bits), to pin generation down. */
export function checksum(t: Terrain): string {
  if (!t.grid) return 'flat';
  const bits = new Uint32Array(t.grid.h.buffer, t.grid.h.byteOffset, t.grid.h.length);
  let s = 0x811c9dc5;
  for (let i = 0; i < bits.length; i++) { s ^= bits[i]; s = Math.imul(s, 0x01000193) >>> 0; }
  return s.toString(16).padStart(8, '0');
}

/* ---------- Generation. Frozen once merged: see the note at the top. ---------- */

/** A small seeded random number generator (mulberry32). */
function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Gradient noise on a seeded lattice, about -1 to 1, smooth everywhere. */
function noise2(rnd: () => number) {
  const perm = new Uint8Array(512), gx = new Float64Array(256), gz = new Float64Array(256);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  // Sixteen evenly spread directions (written out, so no trigonometry).
  const D = [[1, 0], [0.92388, 0.38268], [0.70711, 0.70711], [0.38268, 0.92388], [0, 1], [-0.38268, 0.92388], [-0.70711, 0.70711], [-0.92388, 0.38268],
    [-1, 0], [-0.92388, -0.38268], [-0.70711, -0.70711], [-0.38268, -0.92388], [0, -1], [0.38268, -0.92388], [0.70711, -0.70711], [0.92388, -0.38268]];
  for (let i = 0; i < 256; i++) { const d = D[i & 15]; gx[i] = d[0]; gz[i] = d[1]; }
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x: number, z: number) => {
    const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, X = xi & 255, Z = zi & 255;
    const dot = (i: number, dx: number, dz: number) => gx[i] * dx + gz[i] * dz;
    const aa = perm[perm[X] + Z], ab = perm[perm[X] + Z + 1], ba = perm[perm[X + 1] + Z], bb = perm[perm[X + 1] + Z + 1];
    const u = fade(xf), v = fade(zf);
    const x1 = dot(aa, xf, zf) + (dot(ba, xf - 1, zf) - dot(aa, xf, zf)) * u;
    const x2 = dot(ab, xf, zf - 1) + (dot(bb, xf - 1, zf - 1) - dot(ab, xf, zf - 1)) * u;
    return (x1 + (x2 - x1) * v) * 1.41421;
  };
}

const smooth = (a: number, b: number, x: number) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };

/** Rolling hills' sizes. */
export const HILLS = {
  /** Highest hill top and deepest hollow, from the start pad's level. */
  top: 5, bottom: -6,
  /** Level within `pad` of the start, the shapes in full from `padOut`. */
  pad: 10, padOut: 26,
  /** The shapes fade out to `outer` between these distances (along x or z) from the start. */
  edge: 150, edgeOut: 176,
  /** The size of the biggest hills (a full wave, hill to hollow to hill, is about this long). */
  wave: 64,
  /** The ponds' level: water lies in the deepest hollows, at most 1.8 deep (step 2 shaped the hollows' floors for it). */
  pond: -4.2,
};

/** Soft hills and hollows, about 5 up and 6 down, level at the start, fading out to the plain at the edge. */
function rollingHills(seed: number): Float32Array {
  const rnd = random(seed ^ 0x48494c4c), n1 = noise2(rnd), n2 = noise2(rnd), n3 = noise2(rnd);
  const off = [rnd() * 200, rnd() * 200, rnd() * 200, rnd() * 200, rnd() * 200, rnd() * 200];
  const n = 2 * REACH / CELL + 1, raw = new Float64Array(n * n), mask = new Float64Array(n * n), H = HILLS, f = 1 / H.wave;
  let lo = 0, hi = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -REACH + i * CELL, z = -REACH + j * CELL, k = j * n + i;
    const v = n1(x * f + off[0], z * f + off[1]) + 0.45 * n2(x * f * 2 + off[2], z * f * 2 + off[3]) + 0.18 * n3(x * f * 4 + off[4], z * f * 4 + off[5]);
    const r = Math.sqrt(x * x + z * z), edge = Math.max(Math.abs(x), Math.abs(z));
    // Grid points out to `pad` plus a cell diagonal are level, so everything between them within `pad` is too.
    const m = smooth(H.pad + 1.5 * CELL, H.padOut, r) * (1 - smooth(H.edge, H.edgeOut, edge));
    raw[k] = v; mask[k] = m;
    if (m > 0.5) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  }
  // Hills scaled so the highest top is `top`; hollows so the deepest is `bottom`. Hollows get rounder, wider floors
  // (where ponds will sit), hills stay soft.
  const h = new Float32Array(n * n);
  for (let k = 0; k < n * n; k++) {
    const v = raw[k];
    let y: number;
    if (v >= 0) { const t = v / (hi || 1); y = H.top * t * (0.6 + 0.4 * t); }
    else { const t = v / (lo || -1); y = H.bottom * t * (1.5 - 0.5 * t); }
    h[k] = y * mask[k];
  }
  return h;
}

/** Canyon's sizes. */
export const CANYON = {
  /** The canyon's middle line crosses the way ahead this far from the start, wandering this much either way. */
  at: 54, wander: 13,
  /** Its width at the rim (about), the share of that which is level floor, and its depth below the plateau. */
  width: 38, floor: 0.58, depth: 19,
  /** The floor rises this much from the river to the foot of the walls. */
  bank: 0.5,
  /** The river: its bed is cut this deep below the floor's lowest and this wide; its water stands here (a height). */
  bed: 1.8, channel: 6, river: -19.4,
  /** The plateau rolls this much either way; past the canyon it rises this high toward the edge of the map. */
  roll: 0.35, rise: 6,
  /** Level within `pad` of the start, the shapes in full from `padOut`; faded out to the plain between edge and edgeOut. */
  pad: 10, padOut: 26, edge: 150, edgeOut: 176,
};

/** A level plateau with a winding canyon across the way ahead, a river on its floor. */
function canyon(seed: number): Float32Array {
  const C = CANYON, rnd = random(seed ^ 0x43414e59), n1 = noise2(rnd), n2 = noise2(rnd), n3 = noise2(rnd), n4 = noise2(rnd);
  const off = [rnd() * 200, rnd() * 200, rnd() * 200, rnd() * 200, rnd() * 200, rnd() * 200];
  const n = 2 * REACH / CELL + 1, h = new Float32Array(n * n), half = C.width / 2;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -REACH + i * CELL, z = -REACH + j * CELL, k = j * n + i;
    const r = Math.sqrt(x * x + z * z), edge = Math.max(Math.abs(x), Math.abs(z));
    const pad = smooth(C.pad + 1.5 * CELL, C.padOut, r), fade = 1 - smooth(C.edge, C.edgeOut, edge);
    // The middle line winds with z (two octaves of noise along it); the width breathes a little.
    const mid = C.at + C.wander * (n1(z / 70 + off[0], off[1]) + 0.35 * n1(z / 23 + off[2], off[3] + 50));
    const w = half * (1 + 0.12 * n2(z / 40 + off[4], off[5])), d = Math.abs(x - mid);
    // The plateau: gentle rolls away from the pad, rising past the canyon to low hills.
    const roll = C.roll * (n3(x / 36 + off[1], z / 36 + off[2]) + 0.4 * n3(x / 14 + off[3], z / 14 + off[0])) * pad;
    const beyond = C.rise * smooth(18, 70, x - mid - w) * (0.55 + 0.45 * n4(x / 50 + off[5], z / 50 + off[4]));
    const plateau = roll + beyond;
    // Across the canyon: a floor in the middle, sloping gently down to the river, and steep walls up to the rim.
    const wall = smooth(w * C.floor, w, d);
    const floor = -C.depth + C.bank * smooth(C.channel * 0.5, w * C.floor, d) - C.bed * (1 - smooth(C.channel * 0.2, C.channel * 0.6, d));
    const y = plateau * wall + floor * (1 - wall);
    h[k] = y * fade;
  }
  return h;
}

/** Island's sizes. */
export const ISLAND = {
  /** The sea (a height: the start is 10 above it) and its bed beyond the shore, never more than 3 below it. */
  sea: -10, bed: -12.5,
  /** The island's radius (from the start, about; its coast wanders this much), and where its slopes begin. */
  radius: 76, coast: 12, shoulder: 0.3,
  /** Low hills on the island, at most this high. */
  hills: 2.2,
  /** Two islets, this far from the start, this wide and this high above the sea. */
  isletAt: [114, 124], isletR: [18, 14], isletUp: [5, 3.5],
  pad: 10, padOut: 26, edge: 150, edgeOut: 176,
};

/** One island about 150 across, the start on its top 10 above the sea, beaches all round, two islets offshore. */
function island(seed: number): Float32Array {
  const I = ISLAND, rnd = random(seed ^ 0x49534c44), n1 = noise2(rnd), n2 = noise2(rnd);
  const off = [rnd() * 200, rnd() * 200, rnd() * 200, rnd() * 200];
  // The islets' directions: two of sixteen, not ahead of the start nor on the same side as each other.
  const D = [[0.92388, 0.38268], [0.70711, 0.70711], [0.38268, 0.92388], [0, 1], [-0.38268, 0.92388], [-0.70711, 0.70711], [-0.92388, 0.38268], [-1, 0],
    [-0.92388, -0.38268], [-0.70711, -0.70711], [-0.38268, -0.92388], [0, -1], [0.38268, -0.92388], [0.70711, -0.70711], [0.92388, -0.38268], [1, 0]];
  const a = Math.floor(rnd() * 16), b = (a + 5 + Math.floor(rnd() * 7)) % 16;
  const islets = [a, b].map((d, k) => ({ x: D[d][0] * I.isletAt[k], z: D[d][1] * I.isletAt[k], r: I.isletR[k], up: I.isletUp[k] }));
  const n = 2 * REACH / CELL + 1, h = new Float32Array(n * n), drop = -I.sea;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -REACH + i * CELL, z = -REACH + j * CELL, k = j * n + i;
    const r = Math.sqrt(x * x + z * z), edge = Math.max(Math.abs(x), Math.abs(z));
    const pad = smooth(I.pad + 1.5 * CELL, I.padOut, r), fade = 1 - smooth(I.edge, I.edgeOut, edge);
    // The coast: the island's radius in this direction, from noise read on a circle (no trigonometry).
    const ux = r > 0 ? x / r : 1, uz = r > 0 ? z / r : 0;
    const R = I.radius + I.coast * (n1(ux * 1.6 + off[0], uz * 1.6 + off[1]) + 0.4 * n1(ux * 4 + off[2], uz * 4 + off[3]));
    const u = r / R;
    // Land: level near the start, sloping down to a beach just above the sea, then the shore drops to the sea bed.
    const land = 1 - smooth(I.shoulder, 0.92, u), shore = 1 - smooth(0.92, 1.12, u);
    let y = I.bed + (I.sea - 0.7 - I.bed) * shore + (drop + 0.7) * land;
    y += I.hills * n2(x / 34 + off[2], z / 34 + off[0]) * pad * land;
    for (const s of islets) {
      const d = Math.sqrt((x - s.x) * (x - s.x) + (z - s.z) * (z - s.z)), v = 1 - smooth(0, 1, d / s.r);
      y = Math.max(y, I.bed + (I.sea + s.up - I.bed) * v * (2 - v));
    }
    h[k] = I.bed + (y - I.bed) * fade;
    if (r <= I.pad + 1.5 * CELL) h[k] = 0;
  }
  return h;
}

/** The first Mountain's sizes (id 'mountain': hidden from the picker since 2026-12-18, still loaded by old saves). */
export const MOUNTAIN = {
  /** The summit: this far behind the start (along -x), this high above it. */
  back: 45, top: 20,
  /** The valley floor (a height, about 30 below the start) and where the slope reaches it (from the summit). */
  valley: -30, foot: 150,
  /** Ridges and gullies on the slopes, at most this much either way. */
  rough: 3.5,
  /** The lake: its middle, radius and depth below the valley floor; its water stands here (a height). */
  lakeX: 96, lakeZ: 34, lakeR: 26, lakeDeep: 3, lake: -30.6,
  pad: 10, padOut: 26, edge: 150, edgeOut: 176,
};

/** The start on a ledge on a mountain's side: the summit behind it, the ground falling about 30 ahead to a valley and a lake. */
function mountain(seed: number): Float32Array {
  const M = MOUNTAIN, rnd = random(seed ^ 0x4d544e53), n1 = noise2(rnd), n2 = noise2(rnd), n3 = noise2(rnd);
  const off = [rnd() * 200, rnd() * 200, rnd() * 200, rnd() * 200, rnd() * 200, rnd() * 200];
  // The lake wanders a little from seed to seed.
  const lx = M.lakeX + (rnd() - 0.5) * 20, lz = (rnd() < 0.5 ? -1 : 1) * (M.lakeZ + (rnd() - 0.5) * 16);
  const n = 2 * REACH / CELL + 1, h = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -REACH + i * CELL, z = -REACH + j * CELL, k = j * n + i;
    const r = Math.sqrt(x * x + z * z), edge = Math.max(Math.abs(x), Math.abs(z));
    const pad = smooth(M.pad + 1.5 * CELL, M.padOut, r), fade = 1 - smooth(M.edge, M.edgeOut, edge);
    const dx = x + M.back, d = Math.sqrt(dx * dx + z * z);
    // The mountain's slope, with ridges and gullies (more of them away from the summit and the ledge).
    // Up from the start's level to the summit, down from it to the valley: both level where they meet, at the start's
    // distance from the summit, so the start sits on a natural shoulder (the ledge) all the way round.
    let y = M.top * (1 - smooth(0, M.back, d)) + M.valley * smooth(M.back, M.foot, d);
    y += M.rough * (n1(x / 40 + off[0], z / 40 + off[1]) + 0.4 * n2(x / 16 + off[2], z / 16 + off[3])) * smooth(8, 40, d) * (1 - smooth(M.foot - 30, M.foot, d));
    // The ledge: level round the start, blending into the slope by padOut.
    y *= pad;
    // The valley floor, a little uneven but never below its level, and the lake's hollow.
    const floor = M.valley + 1.2 * Math.max(0, n3(x / 30 + off[4], z / 30 + off[5]));
    const ld = Math.sqrt((x - lx) * (x - lx) + (z - lz) * (z - lz)) / M.lakeR, lake = M.lakeDeep * (1 - smooth(0.2, 1, ld));
    y = Math.max(y, floor) - lake * (1 - smooth(M.valley + 2, M.valley + 6, y));
    h[k] = M.valley + (y - M.valley) * fade;
  }
  return h;
}

/** The summit Mountain's sizes. */
export const SUMMIT = {
  /** The valley floor (a height: the start is on the summit, this far above it), and how far out the slopes reach it. */
  valley: -46, foot: 132,
  /** Below the top the slopes ease in over `shoulder`, then fall at about 0.54 (rise over run) to about 70 out, then gentler to the foot. */
  shoulder: 10, steep: 1.5,
  /** Ridges and gullies running down the slopes, at most about this much either way; and smaller bumps. */
  ridge: 4.5, bump: 1.2,
  /** The lake: its middle this far from the start (in one of a few directions near ahead), its radius, how far it is dug below the valley floor; its water stands here (a height). */
  lakeAt: 134, lakeR: 24, lakeDeep: 2.9, lake: -46.5,
  /** Snow from here up to the top (a height), full 3 higher. */
  snow: -8,
  pad: 10, padOut: 26, edge: 150, edgeOut: 176,
};

/** The start on the summit of a mountain: the ground falling away on every side, ridges and gullies, to a valley with a lake. */
function summit(seed: number): Float32Array {
  const M = SUMMIT, rnd = random(seed ^ 0x53554d54), n1 = noise2(rnd), n2 = noise2(rnd), n3 = noise2(rnd), n4 = noise2(rnd);
  const off = [rnd() * 200, rnd() * 200, rnd() * 200, rnd() * 200, rnd() * 200, rnd() * 200, rnd() * 200, rnd() * 200];
  // The lake: in the valley, in one of five directions between 11 and 56 degrees off straight ahead, either side.
  const L = [[0.98079, 0.19509], [0.92388, 0.38268], [0.83147, 0.55557], [0.70711, 0.70711], [0.55557, 0.83147]];
  const ld = L[Math.floor(rnd() * 5)], side = rnd() < 0.5 ? -1 : 1, far = M.lakeAt + (rnd() - 0.5) * 12;
  const lx = ld[0] * far, lz = side * ld[1] * far;
  // The slope's shape: how far down (0 at the top, 1 at the foot) at a distance `e` along the slope, where `e` eases in
  // over the shoulder so the ground leaves the level pad without a crease.
  const r0 = M.pad + 1.5 * CELL, W = M.shoulder;
  const along = (r: number) => { if (r >= r0 + W) return r - r0 - W / 2; const t = Math.max(0, (r - r0) / W); return W * t * t * t * (1 - t / 2); };
  const E = along(M.foot), a = M.steep, b = 3 - 2 * a, c = a - 2;
  const n = 2 * REACH / CELL + 1, h = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -REACH + i * CELL, z = -REACH + j * CELL, k = j * n + i;
    const r = Math.sqrt(x * x + z * z), edge = Math.max(Math.abs(x), Math.abs(z));
    const fade = 1 - smooth(M.edge, M.edgeOut, edge);
    // Down from the top: a cubic, steepest a third of the way down, level at the foot.
    const s = Math.min(1, along(r) / E);
    let y = M.valley * s * (a + s * (b + s * c));
    // Ridges and gullies running down the slopes: noise read across the way round the mountain (the direction from the
    // start) and slowly along the way down, folded so the ridges are sharper than the gullies. Nothing on the top, full
    // on the middle slopes, gone at the foot.
    const ux = r > 0 ? x / r : 1, uz = r > 0 ? z / r : 0;
    const v = n1(ux * 2.6 + r / 90 + off[0], uz * 2.6 + off[1]) + 0.5 * n2(ux * 6 + r / 45 + off[2], uz * 6 + off[3]);
    const ridge = M.ridge * (0.55 - Math.abs(v)) * smooth(r0 + 4, 55, r) * (1 - smooth(M.foot - 40, M.foot, r));
    const bump = M.bump * n3(x / 14 + off[4], z / 14 + off[5]) * smooth(r0 + 8, 45, r) * (1 - smooth(M.foot - 25, M.foot, r));
    y += ridge + bump;
    // The valley floor, a little uneven but never below its level, and the lake's hollow in it.
    const floor = M.valley + 1.2 * Math.max(0, n4(x / 30 + off[6], z / 30 + off[7]));
    const lr = Math.sqrt((x - lx) * (x - lx) + (z - lz) * (z - lz)) / M.lakeR, lake = M.lakeDeep * (1 - smooth(0.2, 1, lr));
    y = Math.max(y, floor) - lake * (1 - smooth(M.valley + 2, M.valley + 6, y));
    y = M.valley + (y - M.valley) * fade;
    // Nothing rises above the top: the start pad is the summit.
    h[k] = r <= r0 ? 0 : Math.min(y, 0);
  }
  return h;
}
