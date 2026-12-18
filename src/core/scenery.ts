/**
 * Scenery skins: a look for the world. Drawing only: no physics, never in the way of building. No rendering in here,
 * so tests can run it in Node; the models are drawn by src/scenery3d.ts.
 *
 * A skin is a palette (sky, fog, lights, and the ground's colors) and a set of prop kinds (trees, rocks, cacti...).
 * `placeProps` scatters props over a land once, from the skin, the map and its seed, so the same land always gets the
 * same props. `hiddenBy` says which of them a run hides: anything near what is built, or tall enough to stand between
 * the usual camera and the run close by. The player adds pieces one at a time, so only that is worked out again.
 */
import { snowLine, type Terrain } from './terrain';
import type { Blob } from './pieces';
import type { Line } from './rails';
import { R, WALL } from './constants';

export type SkinId = 'meadow' | 'desert' | 'snow' | 'moon' | 'candy' | 'jupiter';

/** Colors as 0xRRGGBB. */
export interface Palette {
  sky: number; fog: number;
  /** The sky light, the light bounced up from the ground, and the sun. */
  hemi: number; bounce: number; sun: number;
  /** The flat map's ground. */
  flat: number;
  /** Shaped ground: grass at the level of the plain, in hollows and on tops; rock on steep slopes; sand by water; snow up high; water. */
  grass: number; grassLow: number; grassHigh: number; rock: number; sand: number; snow: number; water: number;
  /** Stars in the sky. */
  stars: boolean;
}

/**
 * A kind of prop. Sizes at scale 1: `h` high, standing on a disc `r` across its middle. `weight` is how often it is
 * picked; `group` how many stand together (a grove, a patch); `max` caps how many there are on a land. Props are kept off
 * slopes steeper than `slope` (rise over run). `near` kinds may stand in the busy ring round the start; the rest only
 * from `from` out. A kind that `lie`s (a crater, a flower patch, a fence) tilts with the ground; the rest stand upright.
 */
export interface PropKind { id: string; name: string; h: number; r: number; weight: number; group: [number, number]; spread: number; slope: number; max?: number; from?: number; lie?: boolean }

export interface Skin { id: SkinId; name: string; palette: Palette; kinds: PropKind[] }

const kind = (id: string, name: string, h: number, r: number, weight: number, group: [number, number], spread: number, o: Partial<PropKind> = {}): PropKind =>
  ({ id, name, h, r, weight, group, spread, slope: 0.45, ...o });

export const SKINS: Skin[] = [
  {
    // Today's look. The sky and lights are the Earth look in view.ts (which Meadow keeps using), and the ground colors
    // are the ones the shaped ground was first drawn with.
    id: 'meadow', name: 'Meadow',
    palette: { sky: 0x8fd0ff, fog: 0x8fd0ff, hemi: 0xffffff, bounce: 0x9fd8ae, sun: 0xffffff, flat: 0x58b973,
      grass: 0x5cbf70, grassLow: 0x2e8f64, grassHigh: 0xb4dc66, rock: 0xaaa59a, sand: 0xe8d9a0, snow: 0xf4f8ff, water: 0x4aa8e0, stars: false },
    kinds: [
      kind('tree', 'Round tree', 3.6, 1.3, 5, [2, 5], 5),
      kind('pine', 'Pointed tree', 4.4, 1.1, 4, [3, 6], 5),
      kind('bush', 'Bush', 0.9, 0.8, 5, [1, 3], 3),
      kind('flowers', 'Flowers', 0.45, 0.9, 6, [1, 3], 3, { lie: true }),
      kind('rock', 'Rock', 0.8, 0.8, 3, [1, 2], 3, { slope: 0.8 }),
      kind('hay', 'Hay bale', 1.0, 0.75, 1.2, [2, 3], 2.5, { slope: 0.12, max: 18 }),
      kind('fence', 'Fence', 0.9, 2.1, 1, [1, 1], 0, { slope: 0.1, max: 10, from: 22, lie: true }),
    ],
  },
  {
    id: 'desert', name: 'Desert',
    palette: { sky: 0xffd9a8, fog: 0xf6d3a6, hemi: 0xfff1dc, bounce: 0xe2b27c, sun: 0xfff0d8, flat: 0xeacb94,
      grass: 0xe6c38a, grassLow: 0xd9a66e, grassHigh: 0xf1d6a0, rock: 0xc0643f, sand: 0xf2dcae, snow: 0xfff6ea, water: 0x3fa3c4, stars: false },
    kinds: [
      kind('saguaro', 'Tall cactus', 3.4, 0.9, 4, [1, 3], 6),
      kind('barrel', 'Round cactus', 0.7, 0.55, 4, [2, 4], 2.5),
      kind('mesa', 'Rock stack', 4.6, 1.8, 2, [1, 3], 6, { slope: 0.8, from: 26 }),
      kind('drybush', 'Dry bush', 0.7, 0.7, 5, [1, 3], 4),
      kind('log', 'Old log', 0.45, 1.5, 1, [1, 1], 0, { slope: 0.15, max: 12, lie: true }),
      kind('redrock', 'Red rock', 0.8, 0.8, 3, [1, 3], 3, { slope: 0.8 }),
    ],
  },
  {
    id: 'snow', name: 'Snow',
    palette: { sky: 0xcfe3f4, fog: 0xdbe8f3, hemi: 0xf4f8ff, bounce: 0xc9d8ea, sun: 0xfff8f0, flat: 0xeef3f8,
      grass: 0xeef3f8, grassLow: 0xd6e3f0, grassHigh: 0xffffff, rock: 0x8f9aa8, sand: 0xe4e8ec, snow: 0xffffff, water: 0x6fb2d8, stars: false },
    kinds: [
      kind('snowpine', 'Snowy pine', 4.6, 1.2, 6, [3, 7], 6),
      kind('snowman', 'Snowman', 1.9, 0.6, 1, [1, 1], 0, { slope: 0.2, max: 8 }),
      kind('icerock', 'Ice rock', 1.0, 0.9, 3, [1, 3], 3, { slope: 0.8 }),
      kind('drift', 'Snow drift', 0.5, 1.3, 4, [1, 3], 4, { lie: true }),
      kind('bare', 'Bare tree', 3.0, 0.9, 2, [1, 3], 5),
    ],
  },
  {
    id: 'moon', name: 'Moon',
    palette: { sky: 0x05070f, fog: 0x05070f, hemi: 0xd5dcff, bounce: 0x555b6a, sun: 0xffffff, flat: 0x9097a6,
      grass: 0x9a9ea8, grassLow: 0x7d828e, grassHigh: 0xb4b7bf, rock: 0x6f727a, sand: 0xa8a9ad, snow: 0xd8dae0, water: 0x3a4660, stars: true },
    kinds: [
      kind('crater', 'Crater', 0.25, 2.6, 3, [1, 2], 8, { slope: 0.25, lie: true }),
      kind('boulder', 'Boulder', 1.3, 1.1, 4, [1, 3], 4, { slope: 0.8 }),
      kind('pebbles', 'Small rocks', 0.35, 0.8, 5, [1, 3], 4, { slope: 0.8, lie: true }),
      kind('lander', 'Lander', 2.4, 1.6, 1, [1, 1], 0, { slope: 0.12, max: 2, from: 20 }),
      kind('antenna', 'Antenna', 3.2, 0.9, 1, [1, 1], 0, { slope: 0.15, max: 4, from: 20 }),
    ],
  },
  {
    // Jupiter has no ground: the run stands on the cloud tops. Cream zones, rusty belts low down, brown on the steep sides
    // of cloud banks, white ammonia ice on the tallest; a gap in the clouds shows the dark deep below (the map's water).
    id: 'jupiter', name: 'Jupiter',
    palette: { sky: 0x2a3150, fog: 0xc9a27a, hemi: 0xffe7c8, bounce: 0xc98a58, sun: 0xfff1dc, flat: 0xe4cfaa,
      grass: 0xe6d3b0, grassLow: 0xc68a5c, grassHigh: 0xf3ecdc, rock: 0xa8613a, sand: 0xd8b088, snow: 0xfbf8f0, water: 0x4a3a35, stars: false },
    kinds: [
      kind('thunderhead', 'Storm cloud', 12, 4.7, 1.2, [1, 2], 14, { slope: 0.8, from: 32, max: 14 }),
      kind('puff', 'Cloud puff', 0.9, 1.6, 3, [1, 3], 5, { slope: 0.8 }),
      kind('oval', 'Storm oval', 0.2, 2.6, 2, [1, 1], 0, { slope: 0.25, lie: true }),
      kind('eddy', 'Swirl', 0.15, 1.2, 1.5, [1, 2], 5, { slope: 0.35, lie: true }),
    ],
  },
  {
    id: 'candy', name: 'Candy',
    palette: { sky: 0xffd6ec, fog: 0xffe0f0, hemi: 0xffffff, bounce: 0xffc8e4, sun: 0xfff4fa, flat: 0xaeeccb,
      grass: 0xaeeccb, grassLow: 0x8edbbd, grassHigh: 0xd2f5c4, rock: 0xd9a8e6, sand: 0xfff0c8, snow: 0xffffff, water: 0x8fd8f0, stars: false },
    kinds: [
      kind('lollipop', 'Lollipop', 3.2, 1.0, 4, [1, 3], 5),
      kind('gumdrop', 'Gumdrop', 0.8, 0.6, 6, [2, 5], 3),
      kind('cane', 'Candy cane', 2.6, 0.7, 3, [1, 3], 4),
      kind('cotton', 'Cotton candy tree', 3.4, 1.3, 3, [2, 4], 5),
      kind('sweets', 'Round sweets', 0.4, 0.7, 4, [1, 3], 3),
    ],
  },
];

/** What a prop is, for disasters (a tornado lifts trees, a fire burns plants): every kind's group. */
export type PropGroup = 'tree' | 'plant' | 'rock' | 'other';
export const PROP_GROUP: Record<string, PropGroup> = {
  tree: 'tree', pine: 'tree', bush: 'plant', flowers: 'plant', rock: 'rock', hay: 'other', fence: 'other',
  saguaro: 'plant', barrel: 'plant', mesa: 'rock', drybush: 'plant', log: 'tree', redrock: 'rock',
  snowpine: 'tree', snowman: 'other', icerock: 'rock', drift: 'other', bare: 'tree',
  crater: 'other', boulder: 'rock', pebbles: 'rock', lander: 'other', antenna: 'other',
  lollipop: 'tree', gumdrop: 'plant', cane: 'tree', cotton: 'tree', sweets: 'other',
  thunderhead: 'other', puff: 'other', oval: 'other', eddy: 'other',
};
/** A prop as disasters see it: its id (stable for a skin and land), its kind's id, its group, where its base is, its height and footprint radius. */
export interface ShownProp { id: number; kind: string; group: PropGroup; x: number; y: number; z: number; h: number; r: number }

/**
 * Which props are shown: not hidden by the run (`hidden`, from hiddenBy) and not taken or hidden by a disaster (`gone`).
 * A prop's id is its place in placeProps' list, so it is the same for the same skin and land.
 */
export function shownProps(props: Prop[], skinId: string, hidden: Uint8Array, gone: ReadonlySet<number>): ShownProp[] {
  const skin = skinOf(skinId), out: ShownProp[] = [];
  props.forEach((p, id) => {
    if (hidden[id] || gone.has(id)) return;
    const k = skin.kinds[p.kind];
    out.push({ id, kind: k.id, group: PROP_GROUP[k.id] ?? 'other', x: p.x, y: p.y, z: p.z, h: k.h * p.size, r: k.r * p.size });
  });
  return out;
}

export const DEFAULT_SKIN: SkinId = 'meadow';
export const isSkinId = (id: unknown): id is SkinId => SKINS.some(s => s.id === id);
/** The skin with this id (Meadow if unknown). */
export const skinOf = (id: string): Skin => SKINS.find(s => s.id === id) ?? SKINS[0];

/**
 * One prop: which of its skin's kinds, where its base stands, its turn about the upright, and its scale. `gx` and `gz`
 * are the slope of the ground it lies on (0 for kinds that stand upright): its base is the plane y + gx dx + gz dz.
 */
export interface Prop { kind: number; x: number; y: number; z: number; turn: number; size: number; gx: number; gz: number }

/** Sizes of the scatter. */
export const SCATTER = {
  /** No more props than this on a land, of all kinds together. */
  cap: 320,
  /** Nothing within this of the start. */
  clear: 10,
  /** Props stand out to this far from the start, thinning out past `rich`. */
  reach: 150, rich: 45,
  /** Places tried. */
  tries: 900,
};

/**
 * Kinds that never stand where the ground shows snow (src/terrain3d.ts: from `terrain.snow`, or 12 above the start on a
 * map that sets none), besides every kind in the 'tree' group: Meadow's bushes, flowers and hay, Desert's cacti and dry
 * bushes. Rocks, fences and the Snow, Moon and Candy kinds that are not trees are fine on snow. A refusal draws no fewer random
 * numbers, so the props placed after it are the same.
 */
const NO_SNOW = new Set(['bush', 'flowers', 'hay', 'saguaro', 'barrel', 'drybush']);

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
/** A number from a string (FNV-1a). */
function hash(s: string) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; }

/** How far a prop's base is sunk below the lowest ground found under it. */
const SINK = 0.03;
/** Sixteen directions round a footprint's rim, for its slope and for keeping it on the ground (written out, so every device agrees). */
const RIM: [number, number][] = [[1, 0], [0.92388, 0.38268], [0.70711, 0.70711], [0.38268, 0.92388], [0, 1], [-0.38268, 0.92388], [-0.70711, 0.70711], [-0.92388, 0.38268],
  [-1, 0], [-0.92388, -0.38268], [-0.70711, -0.70711], [-0.38268, -0.92388], [0, -1], [0.38268, -0.92388], [0.70711, -0.70711], [0.92388, -0.38268]];

/**
 * Scatters a skin's props over a land. The same skin, map and seed always give the same props. Groups (groves, patches)
 * are dropped at random, more of them near the start than far out; within a group they keep apart. Nothing goes under
 * water, on slopes too steep for its kind, or near the start.
 */
export function placeProps(skinId: string, terrain: Terrain): Prop[] {
  const skin = skinOf(skinId), rnd = random(hash(`${skin.id}:${terrain.id}:${terrain.seed}`)), S = SCATTER;
  const props: Prop[] = [], counts = skin.kinds.map(() => 0);
  const total = skin.kinds.reduce((a, k) => a + k.weight, 0);
  const snowAt = snowLine(terrain);
  const fits = (x: number, z: number, r: number, k: PropKind) => {
    const d = Math.hypot(x, z);
    if (d < S.clear + r || d < (k.from ?? 0) || d > S.reach) return null;
    // The ground under the footprint, at its middle, round its rim, and at every grid point inside it.
    const under: [number, number][] = [[0, 0], ...RIM.map(([a, b]) => [a * r, b * r] as [number, number])], g = terrain.grid;
    if (g) {
      for (let j = Math.ceil((z - r - g.z0) / g.cell); g.z0 + j * g.cell <= z + r; j++) for (let i = Math.ceil((x - r - g.x0) / g.cell); g.x0 + i * g.cell <= x + r; i++) {
        const dx = g.x0 + i * g.cell - x, dz = g.z0 + j * g.cell - z;
        if (dx * dx + dz * dz < r * r) under.push([dx, dz]);
      }
    }
    let lo = Infinity, hi = -Infinity;
    for (const [dx, dz] of under) { const h = terrain.height(x + dx, z + dz); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    if (lo < terrain.water + 0.3) return null;                      // in or at the edge of water
    if (hi - lo > 2 * r * k.slope) return null;                     // too steep here
    if (hi > snowAt && (PROP_GROUP[k.id] === 'tree' || NO_SNOW.has(k.id))) return null;   // no trees, bushes, flowers, cacti or hay on the snow
    for (const p of props) {
      const q = skin.kinds[p.kind], dx = p.x - x, dz = p.z - z, room = q.r * p.size + r * 0.85;
      if (dx * dx + dz * dz < room * room) return null;
    }
    // Stand on the lowest point under it (a little lower, for the ground between the points looked at), so no edge floats.
    if (!k.lie) return { y: lo - SINK, gx: 0, gz: 0 };
    // Lie along the ground: its slope across the footprint, and low enough that no part of it is above the ground.
    const gx = (terrain.height(x + r, z) - terrain.height(x - r, z)) / (2 * r), gz = (terrain.height(x, z + r) - terrain.height(x, z - r)) / (2 * r);
    let y = Infinity;
    for (const [dx, dz] of under) y = Math.min(y, terrain.height(x + dx, z + dz) - gx * dx - gz * dz);
    return { y: y - SINK, gx, gz };
  };
  for (let t = 0; t < S.tries && props.length < S.cap; t++) {
    // Where the group is: most within `rich` of the start, thinning out beyond.
    const a = rnd() * Math.PI * 2, u = rnd(), d = S.clear + (S.reach - S.clear) * u * u;
    if (d > S.rich && rnd() > (S.rich / d) ** 1.5) continue;
    const cx = Math.cos(a) * d, cz = Math.sin(a) * d;
    let pick = rnd() * total, ki = 0;
    while (ki < skin.kinds.length - 1 && (pick -= skin.kinds[ki].weight) > 0) ki++;
    const k = skin.kinds[ki];
    const n = k.group[0] + Math.floor(rnd() * (k.group[1] - k.group[0] + 1));
    for (let m = 0; m < n && props.length < S.cap; m++) {
      if (k.max !== undefined && counts[ki] >= k.max) break;
      const ga = rnd() * Math.PI * 2, gd = m === 0 ? 0 : k.spread * Math.sqrt(rnd());
      const x = cx + Math.cos(ga) * gd, z = cz + Math.sin(ga) * gd, size = 0.8 + 0.45 * rnd(), turn = rnd() * Math.PI * 2;
      const at = fits(x, z, k.r * size, k);
      if (!at) continue;
      props.push({ kind: ki, x, z, turn, size, ...at });
      counts[ki]++;
    }
  }
  return props;
}

/** Room round what is built, besides the prop's own size. */
export const KEEP = {
  /** Beyond the track's outside (R + WALL) and a blob's radius. */
  margin: 1.0,
  /** From the middle of a railway or coaster line (both tracks, ties, the coaster's lattice). */
  line: 2.6,
  /** Round a station's samples, for the buildings and platforms beside it. */
  station: 2.5,
  /**
   * Sight: a prop is hidden if its top reaches above a cone rising this steeply (rise over run) from anything built
   * within `sightReach`. The usual camera looks down at about 34 degrees (a rise of 0.66), so props under a gentler
   * cone never come between it and the run, from any side.
   */
  sight: 0.5, sightReach: 40,
};

/** What a run is made of, for the keep-out: `Run` has all of these. */
export interface Built { swept: { n: number; P: Float32Array }; occluders: Blob[]; lines: Line[] }

/** Points that stand for what is built: where, how high, and how much room each needs. */
export function builtPoints(run: Built): { x: number; y: number; z: number; r: number }[] {
  const pts: { x: number; y: number; z: number; r: number }[] = [], sw = run.swept, P = sw.P;
  let lx = Infinity, ly = Infinity, lz = Infinity;
  for (let i = 0; i < sw.n; i++) {
    const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2];
    // Every 0.5 or so along the track (samples are closer than that).
    if (i < sw.n - 1 && (x - lx) ** 2 + (y - ly) ** 2 + (z - lz) ** 2 < 0.25) continue;
    pts.push({ x, y, z, r: R + WALL + KEEP.margin }); lx = x; ly = y; lz = z;
  }
  for (const b of run.occluders) pts.push({ x: b.x, y: b.y + b.r, z: b.z, r: b.r + KEEP.margin });
  for (const l of run.lines) {
    for (let k = 0; k < l.piece.length; k++) {
      const station = l.piece[k] === l.from || l.piece[k] === l.to;
      if (!station && k % 2) continue;
      pts.push({ x: l.center[3 * k], y: l.center[3 * k + 1], z: l.center[3 * k + 2], r: KEEP.line + KEEP.margin + (station ? KEEP.station : 0) });
    }
  }
  return pts;
}

/**
 * Which props a run hides (1) and shows (0): those standing in the room round anything built (track, supports below
 * it, mechanisms, railways, coasters, the start pen), and tall ones that would stand between the usual camera and the
 * run close by. Cheap enough to work out again whenever the run changes.
 */
export function hiddenBy(props: Prop[], skinId: string, run: Built): Uint8Array {
  const skin = skinOf(skinId), out = new Uint8Array(props.length), pts = builtPoints(run);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x - p.r); x1 = Math.max(x1, p.x + p.r); z0 = Math.min(z0, p.z - p.r); z1 = Math.max(z1, p.z + p.r); }
  const reach = Math.max(KEEP.sightReach, 8);
  props.forEach((p, i) => {
    if (p.x < x0 - reach || p.x > x1 + reach || p.z < z0 - reach || p.z > z1 + reach) return;
    const k = skin.kinds[p.kind], r = k.r * p.size, top = p.y + k.h * p.size;
    for (const q of pts) {
      const dx = p.x - q.x, dz = p.z - q.z, d2 = dx * dx + dz * dz, room = q.r + r;
      if (d2 < room * room) { out[i] = 1; return; }
      if (d2 > KEEP.sightReach * KEEP.sightReach) continue;
      // Measured from the prop's near edge, as the camera sees its side.
      const d = Math.max(0, Math.sqrt(d2) - r);
      if (top > q.y + d * KEEP.sight) { out[i] = 1; return; }
    }
  });
  return out;
}
