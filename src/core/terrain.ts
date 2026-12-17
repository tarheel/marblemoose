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

export type MapId = 'flat';

export interface MapInfo { id: MapId; name: string; seed: number }
/** The maps a player can pick, each with the seed it opens on (checked: the demo run and random runs fit). */
export const MAPS: MapInfo[] = [
  { id: 'flat', name: 'Flat', seed: 0 },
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

/** The ground for a map and seed. The same arguments always give the same ground (and the same object). Unknown maps are Flat. */
export function makeTerrain(id: MapId | string = 'flat', seed = defaultSeed(id as MapId)): Terrain {
  void id; void seed;
  return FLAT;
}

/** A terrain from a grid of heights (the maps use it; tests can build their own ground with it). */
export function gridTerrain(id: MapId, seed: number, outer: number, water: number, h: Float32Array): Terrain {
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
  return Object.freeze({ id, seed, water, outer, grid, height, highest });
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
