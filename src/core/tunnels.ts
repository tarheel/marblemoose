/**
 * Tunnels and cuttings (docs/handoffs/TUNNELS.md). No rendering in here, so tests can run it in Node.
 *
 * Plain track that would run into a hill goes through it. Nothing new is saved: where the track is under the ground
 * follows from the pieces and the terrain. Each track sample of a plain track piece is one of:
 * - open: clear of the ground as the height rule asks (GROUND_CLEAR under its trough);
 * - a cutting: in the ground, with less than TUNNEL.cover of ground over the trough's top (judged at the middle and a
 *   little to each side), so the ground is cut open in a sloped trench and the marbles stay in plain sight;
 * - a tunnel: deeper than that, for at least TUNNEL.min along the track (a shorter deep stretch is cut open too).
 * A portal is where a tunnel begins or ends.
 *
 * The run's own terrain never changes. Derived grounds are made from it, and from whatever ground a disaster puts in
 * its place, so the two compose:
 * - `ground(t)`: the physics ground: a trench under the whole route (tunnels and cuttings), its floor just under the
 *   trough, wide enough that no triangle of the 2-unit grid reaches the track; `lids(t)` closes it over tunnels with
 *   the original ground's own triangles, so a marble landing on the hill above a tunnel rests on the hill.
 * - `drawn(t)`: the drawn ground: cuttings cut, tunnels not (the hill stays over them).
 */
import type { Run, Pose } from './run';
import { pieceGeom, type PieceGeom } from './pieces';
import { R, WALL, GROUND_CLEAR } from './constants';
import { RAIL, type Line } from './rails';
import { COASTER } from './coaster';
import { Terrain, gridTerrain, gridHeight, surface, REACH, CELL } from './terrain';

/** The sizes the rules and the trench use. */
export const TUNNEL = {
  /** Less ground than this over the trough's top (the middle and `probe` to each side): a cutting, else a tunnel. */
  cover: 1.5, probe: R + WALL + 0.4,
  /** A deep stretch shorter than this (along the track) is cut open as a cutting rather than bored. */
  min: 2,
  /** No track deeper than this below the ground over it (its trough's top). */
  deepest: 40,
  /** No tunnel or cutting whose trench goes below the water level within this of water. */
  water: 6,
  /** No tunnel or cutting within this of the start (the level pad, 13, plus a cutting's widest reach). */
  pad: 20,
  /** The trench's floor is this far under the trough's underside, and level this far each side of the route (so no triangle of the 2-unit grid comes near the track). */
  floor: 0.15, wide: 3.7,
  /** A cutting's sides rise this much for each unit further out. */
  side: 1,
  /** Two tunnels' routes no nearer than this (their linings, TUNNEL.lining each, must not touch). */
  apart: 1.8, lining: 0.85,
  /** The drawn hill over a tunnel stays at least this much over the trough's top where a cutting nearby would cut it away. */
  keep: 0.9,
  /** The same over a line's tunnel (design step 6): its lining is big, and stands 0.78 over what passes. */
  lineKeep: 1.4,
};

/** The pieces that may go underground: plain track, no mechanism, no lift, no line (the design's table). */
export const TUNNEL_PIECES = new Set(['straight', 'long', 'curve-l', 'curve-r', 'uturn-l', 'uturn-r', 's-l', 's-r', 'chute', 'drop']);
/**
 * The line pieces that may go underground (design step 6): a railway's rail pieces, and the coaster's track, turns,
 * hills, drops and lift hills. Never a station, the coaster's loop (a loop would need a cavern) or the end stations.
 */
export const LINE_TUNNEL_PIECES: Record<'rail' | 'coaster', Set<string>> = {
  rail: new Set(['rail', 'rail-long', 'rail-l', 'rail-r', 'rail-up', 'rail-down']),
  coaster: new Set(['cst-track', 'cst-l', 'cst-r', 'cst-hill', 'cst-drop', 'cst-lift']),
};

/** What each track sample is: open, a cutting, or a tunnel. */
export const OPEN = 0, CUT = 1, BORE = 2;
/** Pieces of the route, by their first samples, best first: `bound` is the best each can give anywhere near (`Tunnels.near`). */
export interface Pieces { i: number; bound: number }
export interface Near { cuts: Pieces[]; bores: Pieces[]; outer: Pieces[]; over: Pieces[]; lines: Pieces[] }

const RW = R + WALL;

/**
 * What passes through a tunnel, per kind of route: plain track (a marble's trough), a railway (both tracks, a train on
 * each and the marbles in its car) or the coaster (its two cars and their riders). Measured from the route's middle (the
 * trough's middle; a line's middle at its rails' tops): `base` down to the bottom of what is built, `top` up to the top of
 * what passes (the cover is measured over it), `half` across to each side (the height rule's reach), `probe` how far to
 * each side the cover is judged, `wide` the trench's level floor to each side (physics), `ring` the lining's radius and
 * `lift` its middle over the route's middle (drawing), `apart` the room a lining needs (two linings keep the sum apart).
 * A line's `top` is the lining's top less 0.78, as plain track's is, so 1.5 of cover leaves the same 0.72 over the lining.
 */
export interface BoreSize { kind: 'track' | 'rail' | 'coaster'; base: number; top: number; half: number; probe: number; wide: number; ring: number; lift: number; apart: number }
export const BORES: Record<'track' | 'rail' | 'coaster', BoreSize> = {
  track: { kind: 'track', base: RW, top: RW, half: RW, probe: TUNNEL.probe, wide: TUNNEL.wide, ring: 0.95, lift: 0.1, apart: TUNNEL.apart / 2 },
  // Tracks 0.8 each side of the middle, a car 0.45 each side of its track, marbles in it up to about 1.1 over the rails.
  rail: { kind: 'rail', base: RAIL.base, top: 1.67, half: RAIL.apart + 0.7, probe: 2.1, wide: 5, ring: 1.9, lift: 0.55, apart: 1.95 },
  // A car 0.8 each side, 1.3 over the rails with its riders; it leans into the turns (its room, COASTER.room, allows for it).
  coaster: { kind: 'coaster', base: COASTER.base, top: 1.87, half: COASTER.room.r, probe: 2.1, wide: 5, ring: 1.9, lift: 0.75, apart: 1.95 },
};
/** As in Run.check: ground this much higher than where a piece starts is a hill. */
const HILL_RISE = 0.5;
/** As in Run.check: the room a track sample takes up. */
const TRACK_BLOB = 0.75;

/** A ground on which tunnels are never bored (random builders, until the design's step 4). Same heights, same everything else. */
export function noTunnels(t: Terrain): Terrain {
  let w = off.get(t);
  if (!w) { w = Object.freeze({ ...t, bore: false }) as Terrain; off.set(t, w); }
  return w;
}
const off = new WeakMap<Terrain, Terrain>();
const boring = (t: Terrain) => !!t.grid && (t as { bore?: boolean }).bore !== false;

/** Is this spot of track in the ground (its trough nearer the ground under it than the height rule allows), and how much ground is over its top. */
function probe(t: Terrain, x: number, y: number, z: number, tx: number, tz: number) {
  const under = t.highest(x, z, RW) + GROUND_CLEAR > y - RW;
  const l = Math.hypot(tx, tz) || 1, sx = (-tz / l) * TUNNEL.probe, sz = (tx / l) * TUNNEL.probe;
  const cover = Math.min(t.height(x, z), t.height(x + sx, z + sz), t.height(x - sx, z - sz)) - (y + RW);
  return { under, cover };
}

/** Kinds from the samples' flags: open, or in the ground (a cutting, or a tunnel where deep for long enough). `openEnd`: the last stretch may still go on (the run's end). */
function classify(n: number, P: ArrayLike<number>, under: Uint8Array, cover: Float32Array, openEnd: boolean): Uint8Array {
  const kind = new Uint8Array(n);
  for (let i = 0; i < n; i++) kind[i] = under[i] ? CUT : OPEN;
  for (let i = 0; i < n; i++) {
    if (!under[i] || cover[i] < TUNNEL.cover) continue;
    let j = i, len = 0;
    while (j + 1 < n && under[j + 1] && cover[j + 1] >= TUNNEL.cover) { len += Math.hypot(P[3 * j + 3] - P[3 * j], P[3 * j + 4] - P[3 * j + 1], P[3 * j + 5] - P[3 * j + 2]); j++; }
    if (len >= TUNNEL.min || (openEnd && j === n - 1)) for (let k = i; k <= j; k++) kind[k] = BORE;
    i = j;
  }
  return kind;
}

/**
 * Where a tunnel begins or ends: on the route at sample `at`, `dir` pointing into the tunnel (level part, unit), the
 * piece's index; `route` (0 the marble track, k the run's k-th line), the size of what passes through (`size`).
 */
export interface Portal { at: number; x: number; y: number; z: number; dx: number; dy: number; dz: number; piece: number; entry: boolean; route: number; size: BoreSize }
/** A stretch of a route in the ground: samples `from` to `to` (both included), each a cutting or a tunnel. */
export interface Stretch { from: number; to: number }

/**
 * The run's tunnels and cuttings. Made by `tunnelsOf(run)` (null when there are none, so a run with none is drawn and
 * simulated exactly as before). Its samples are the marble track's (the first `n`, as the run's swept track has them)
 * and, after them, each line's middle in the ground's way (design step 6), each sample's route in `route` and the size
 * of what passes through each route in `sizes`.
 */
export class Tunnels {
  /** Per sample: OPEN, CUT or BORE; and the ground over its top (negative: below it), for samples in the ground. */
  readonly kind: Uint8Array;
  readonly cover: Float32Array;
  readonly stretches: Stretch[] = [];
  readonly portals: Portal[] = [];
  /** Changes whenever anything that shapes the ground changes (for the physics, which lays its ground again only then). */
  readonly key: string;
  /** Every sample, the marble track's and the lines'. */
  readonly total: number;
  /** Per sample, its route (0 the marble track); per route, the size of what passes through it, and its first sample. */
  readonly route: Uint8Array;
  readonly sizes: BoreSize[];
  readonly starts: number[];
  /** Per sample, the top of what passes over the piece of the route from it on (0 until asked for). */
  private tops: Float64Array;
  private physics = new WeakMap<Terrain, Terrain>();
  private shown = new WeakMap<Terrain, Terrain>();

  /** `n`: the marble track's samples (the first n of P). `route`, `sizes`, `starts`: the routes, if there are lines (else all plain track). */
  constructor(readonly n: number, readonly P: Float32Array, readonly T: Float32Array, readonly piece: ArrayLike<number>, kind: Uint8Array, cover: Float32Array,
    route?: Uint8Array, sizes: BoreSize[] = [BORES.track], starts: number[] = [0]) {
    this.kind = kind; this.cover = cover;
    const all = this.total = kind.length;
    this.tops = new Float64Array(all);
    this.route = route ?? new Uint8Array(all); this.sizes = sizes; this.starts = starts;
    const rt = this.route;
    let key = '';
    for (let i = 0; i < all; i++) {
      if (!kind[i]) continue;
      let j = i;
      while (j + 1 < all && kind[j + 1] && rt[j + 1] === rt[i]) j++;
      this.stretches.push({ from: i, to: j });
      key += `${i}:${j}:${P[3 * i].toFixed(2)},${P[3 * i + 2].toFixed(2)};`;
      i = j;
    }
    for (let i = 0; i < all; i++) {
      if (kind[i] === BORE && (i === 0 || kind[i - 1] !== BORE || rt[i - 1] !== rt[i])) this.portals.push(this.portal(i, 1));
      if (kind[i] === BORE && i + 1 < all && rt[i + 1] === rt[i] && kind[i + 1] !== BORE) this.portals.push(this.portal(i, -1));
      if (kind[i]) key += kind[i];
    }
    this.key = key;
  }
  private portal(i: number, way: 1 | -1): Portal {
    const c = 3 * i, l = Math.hypot(this.T[c], this.T[c + 2]) || 1;
    return { at: i, x: this.P[c], y: this.P[c + 1], z: this.P[c + 2], dx: (way * this.T[c]) / l, dy: 0, dz: (way * this.T[c + 2]) / l, piece: this.piece[i], entry: way > 0, route: this.route[i], size: this.sizes[this.route[i]] };
  }
  /** The size of what passes through at sample i. */
  sizeAt(i: number): BoreSize { return this.sizes[this.route[i]]; }
  /** The samples of route r: [first, last + 1). */
  span(r: number): [number, number] { return [this.starts[r], r + 1 < this.starts.length ? this.starts[r + 1] : this.total]; }
  /** Are both samples on the same route? */
  same(i: number, j: number): boolean { return j >= 0 && j < this.total && this.route[i] === this.route[j]; }
  /**
   * What a marble at (x, y, z) would land on: under the original ground's surface (in a tunnel or cutting, riding a train
   * through it, say) the trench's floor, else that surface. `t` is the ground the run is built on (or a disaster's).
   */
  floorAt(t: Terrain, x: number, y: number, z: number): number {
    const h = t.height(x, z);
    return y < h - 0.05 ? this.ground(t).height(x, z) : h;
  }
  /** Is this track sample inside a tunnel (not a cutting)? */
  bored(i: number): boolean { return i >= 0 && i < this.total && this.kind[i] === BORE; }
  /**
   * Is (x, y, z) inside a tunnel (under the hill, not in a cutting, not out past a portal): alongside a stretch between
   * two tunnel samples, within its lining across (`size.half` and `pad`), and between the trench floor and the top of
   * what passes (and `pad`)? The disasters' rule for what the sky and the surface cannot reach (disasters.ts).
   */
  inside(x: number, y: number, z: number, pad = 0.4): boolean {
    let hit = false;
    this.around(x, z, this.wide + pad, (d, floor, top, _bored, over, size) => { if (!hit && over && d <= size.half + pad && y >= floor - pad && y <= top + pad) hit = true; });
    return hit;
  }
  /** The widest lining's half width (how far `inside` looks across). */
  private get wide(): number { let w = 0; for (const s of this.sizes) w = Math.max(w, s.half); return w; }

  /** The physics ground: `t` with a trench under every tunnel and cutting (see the top of this file). Same object for the same `t`. */
  ground(t: Terrain): Terrain {
    let g = this.physics.get(t);
    if (!g) { g = this.cut(t, true); this.physics.set(t, g); }
    return g;
  }
  /** The drawn ground: `t` with the cuttings cut open; tunnels leave the hill over them as it is. */
  drawn(t: Terrain): Terrain {
    let g = this.shown.get(t);
    if (!g) { g = this.cut(t, false); this.shown.set(t, g); }
    return g;
  }

  /**
   * Calls `f` for each piece of the route in the ground (from sample i to i + 1) passing within `reach` of (x, z) (seen
   * from above): the distance across, the trench floor's height there, the top of what passes, whether it is a tunnel's
   * (a segment touching a tunnel sample is a tunnel's), and the size of what passes. A cutting's segment that ends at a
   * tunnel does not reach past that end: the cutting stops square at the portal instead of biting into the hill.
   * `only`: look at the pieces from these samples alone (`near`), not at the whole route,
   * and stop when `done` says that nothing from this bound on can matter.
   */
  around(x: number, z: number, reach: number, f: (d: number, floor: number, top: number, bored: boolean, over: boolean, size: BoreSize) => void, only: readonly Pieces[] | null = null, done: ((bound: number) => boolean) | null = null) {
    if (only) { for (let k = 0; k < only.length; k++) { const { i, bound } = only[k]; if (done?.(bound)) return; this.part(x, z, reach, i, this.kind[i + 1] && this.same(i, i + 1) ? i + 1 : i, f); } }
    else for (const s of this.stretches) for (let i = s.from; i <= s.to; i++) this.part(x, z, reach, i, Math.min(i + 1, s.to), f);
  }
  /** `around` for the one piece of the route from sample i to j. */
  private part(x: number, z: number, reach: number, i: number, j: number, f: (d: number, floor: number, top: number, bored: boolean, over: boolean, size: BoreSize) => void) {
    const P = this.P, kind = this.kind, a = 3 * i, b = 3 * j, ex = P[b] - P[a], ez = P[b + 2] - P[a + 2], L = ex * ex + ez * ez;
    const raw = L > 0 ? ((x - P[a]) * ex + (z - P[a + 2]) * ez) / L : 0, u = Math.max(0, Math.min(1, raw));
    const dx = x - P[a] - ex * u, dz = z - P[a + 2] - ez * u, d2 = dx * dx + dz * dz;
    if (d2 > reach * reach) return;
    const bored = kind[i] === BORE || kind[j] === BORE;
    if (!bored && ((raw < 0 && i > 0 && kind[i - 1] === BORE && this.same(i, i - 1)) || (raw > 1 && j + 1 < this.total && kind[j + 1] === BORE && this.same(j, j + 1)))) return;
    const size = this.sizes[this.route[i]], y = P[a + 1] + (P[b + 1] - P[a + 1]) * u;
    let top = this.tops[i];
    if (!top) top = this.tops[i] = size === BORES.track || L === 0 ? size.top : pitchedTop(size, (P[b + 1] - P[a + 1]) / Math.sqrt(L));
    f(Math.sqrt(d2), y - size.base - TUNNEL.floor, y + top, bored, kind[i] === BORE && kind[j] === BORE && (raw > -0.01 || this.wedge(x, z, i, i - 1)) && (raw < 1.01 || this.wedge(x, z, j, j + 1)), size);
  }

  /**
   * The pieces of the route (by their first samples) that can matter to the drawn ground anywhere within `r` of (x, z):
   * for many points close together, to hand to `drawnAt` and `around`. A piece is left out only where it cannot change the
   * answer within that circle, so the answers are the same as with the whole route. `cuts` (cuttings, the lowest first) and
   * `bores` (tunnels, those that can keep the hill highest first) are for `drawnAt`. `outer`: the cuttings that can be from
   * `reach` to `far` away and there, carried on up, come below `top` (the highest the ground is in the circle), the lowest
   * first. `over`: every tunnel's piece in `reach`, the nearest first; `lines`: those of `over` that are a line's.
   */
  near(x: number, z: number, r: number, reach: number, far: number, top: number): Near {
    const P = this.P, kind = this.kind, all: Pieces[] = [], bores: (Pieces & { d: number })[] = [], outer: Pieces[] = [], over: Pieces[] = [], HAIR = 1e-3;
    let least = Infinity, most = Infinity;          // the trench's floor is between these all over the circle
    for (const s of this.stretches) for (let i = s.from; i <= s.to; i++) {
      const j = Math.min(i + 1, s.to), a = 3 * i, b = 3 * j, ex = P[b] - P[a], ez = P[b + 2] - P[a + 2], L = ex * ex + ez * ez;
      const u = L > 0 ? Math.max(0, Math.min(1, ((x - P[a]) * ex + (z - P[a + 2]) * ez) / L)) : 0, d = Math.hypot(x - P[a] - ex * u, z - P[a + 2] - ez * u);
      if (d - r > far) continue;
      const size = this.sizeAt(i), hi = Math.max(P[a + 1], P[b + 1]);
      if (kind[i] === BORE || kind[j] === BORE) {
        if (d - r > reach) continue;
        over.push({ i, bound: d - r });
        bores.push({ i, d, bound: size === BORES.track ? hi + size.top + TUNNEL.keep - Math.max(0, d - r - TUNNEL.lining - 0.4) * TUNNEL.side + HAIR : Infinity });
        continue;
      }
      const lo = Math.min(P[a + 1], P[b + 1]) - size.base - TUNNEL.floor - HAIR, high = hi - size.base - TUNNEL.floor, rim = lo + reach - size.wide;
      if (d + r > reach && rim < top) outer.push({ i, bound: rim });
      if (d - r > reach) continue;
      const bound = lo + Math.max(0, d - r - size.wide) * TUNNEL.side;
      all.push({ i, bound }); least = Math.min(least, bound);
      // (One at a tunnel's end does not reach past it, so it may not count everywhere.)
      if (d + r <= reach && !(i > 0 && kind[i - 1] === BORE) && !(j + 1 < this.total && kind[j + 1] === BORE)) most = Math.min(most, high + Math.max(0, d + r - size.wide) * TUNNEL.side);
    }
    const up = (a: Pieces, b: Pieces) => a.bound - b.bound;
    over.sort(up);
    return { cuts: all.filter(c => c.bound <= most).sort(up), bores: bores.filter(c => c.bound >= least).sort((a, b) => (a.bound === b.bound ? a.d - b.d : b.bound - a.bound)), outer: outer.sort(up), over, lines: over.filter(c => this.sizeAt(c.i) !== BORES.track) };
  }

  /**
   * Is (x, z), beyond the end `k` of a tunnel's segment, also beyond the neighboring segment from `k` to `o` (on the
   * outside of a bend, between the two)? Not if `o` is not in the tunnel, or (x, z) is alongside that segment instead.
   */
  private wedge(x: number, z: number, k: number, o: number): boolean {
    if (!this.same(k, o) || this.kind[o] !== BORE) return false;
    const P = this.P, a = 3 * k, b = 3 * o;
    return (x - P[a]) * (P[a] - P[b]) + (z - P[a + 2]) * (P[a + 2] - P[b + 2]) >= 0;
  }

  /** The height the trench brings the ground down to at (x, z) (Infinity where it does not reach): `all` with the tunnels' (the physics), else the cuttings' only. */
  trench(x: number, z: number, all: boolean, reach: number): number {
    let low = Infinity;
    this.around(x, z, reach, (d, floor, _top, bored, _over, size) => {
      if (bored) { if (all && d <= size.wide) low = Math.min(low, floor); }
      else low = Math.min(low, floor + Math.max(0, d - size.wide) * TUNNEL.side);
    });
    return low;
  }

  /**
   * The drawn ground's height at (x, z) where the trench changes it (else Infinity): the cuttings' trench, except that
   * over a tunnel the hill is kept at least TUNNEL.keep over the trough's top, so a cutting nearby (a run doubling back
   * down a slope) never cuts the hill off a tunnel.
   */
  drawnAt(orig: Terrain, x: number, z: number, reach: number, near: Near | null = null): number {
    let low = Infinity, keep = -Infinity;
    const at = (d: number, floor: number, top: number, bored: boolean, over: boolean, size: BoreSize) => {
      if (!bored) low = Math.min(low, floor + Math.max(0, d - size.wide) * TUNNEL.side);
      // Over a line's tunnel the hill is never cut down (its cuttings' wider sides would reach far over it): only raised (raiseAt).
      else if (over) keep = Math.max(keep, size === BORES.track ? top + TUNNEL.keep - Math.max(0, d - TUNNEL.lining - 0.4) * TUNNEL.side : Infinity);   // sloped as a cutting's sides
    };
    this.around(x, z, reach, at, near && near.cuts, bound => bound >= low);
    if (low === Infinity) return low;
    const own = orig.height(x, z);
    if (near && low < own) this.around(x, z, reach, at, near.bores, bound => keep >= own || bound <= keep);
    return Math.max(low, Math.min(own, keep));
  }
  /**
   * Over a line's tunnel the drawn hill is never lower than its lining's top and a little more (TUNNEL.keep over what
   * passes, sloped down beyond the lining as a cutting's sides): a big lining under a hill that falls away to one side
   * would show through it between the grid's points. -Infinity where no line's tunnel is near. Plain track's tunnels
   * are not raised (their 1.5 of cover over a trough is plenty).
   */
  raiseAt(x: number, z: number, reach: number, only: readonly Pieces[] | null = null): number {
    let raise = -Infinity;
    this.around(x, z, reach, (d, _floor, top, bored, over, size) => {
      if (bored && over && size !== BORES.track) raise = Math.max(raise, lineKeep(d, top, size));
    }, only);
    return raise;
  }

  /** How far out from the route the trench can reach on this ground (its level floor and a cutting's sides). */
  reach(t: Terrain): number {
    let deep = 0, wide = TUNNEL.wide;
    for (let i = 0; i < this.total; i++) if (this.kind[i] === CUT) deep = Math.max(deep, t.height(this.P[3 * i], this.P[3 * i + 2]) - (this.P[3 * i + 1] - this.sizeAt(i).base - TUNNEL.floor));
    for (const s of this.stretches) wide = Math.max(wide, this.sizeAt(s.from).wide);
    return wide + Math.max(0, deep) / TUNNEL.side + CELL;
  }

  /** `t` with the trench cut: under tunnels too for the physics (`all`), only under cuttings for the drawing. */
  private cut(t: Terrain, all: boolean): Terrain {
    const n = 2 * REACH / CELL + 1, src = t.grid;
    const h = src ? Float32Array.from(src.h) : new Float32Array(n * n).fill(t.outer);
    const reach = this.reach(t);
    this.points(reach, (k, x, z) => { h[k] = Math.min(h[k], all ? this.trench(x, z, true, reach) : this.drawnAt(t, x, z, reach)); });
    if (!all && this.total > this.n) this.points(reach, (k, x, z) => { h[k] = Math.max(h[k], this.raiseAt(x, z, reach)); });   // over lines' tunnels
    return gridTerrain(t.id, t.seed, t.outer, t.water, h, t.snow);
  }

  /** Calls `f` for every grid point within `reach` of a stretch's samples' box. */
  points(reach: number, f: (k: number, x: number, z: number) => void) {
    const n = 2 * REACH / CELL + 1, seen = new Uint8Array(n * n), P = this.P;
    for (const s of this.stretches) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = s.from; i <= s.to; i++) { x0 = Math.min(x0, P[3 * i]); x1 = Math.max(x1, P[3 * i]); z0 = Math.min(z0, P[3 * i + 2]); z1 = Math.max(z1, P[3 * i + 2]); }
      const i0 = Math.max(0, Math.floor((x0 - reach + REACH) / CELL)), i1 = Math.min(n - 1, Math.ceil((x1 + reach + REACH) / CELL));
      const j0 = Math.max(0, Math.floor((z0 - reach + REACH) / CELL)), j1 = Math.min(n - 1, Math.ceil((z1 + reach + REACH) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * n + i; if (seen[k]) continue; seen[k] = 1; f(k, -REACH + i * CELL, -REACH + j * CELL); }
    }
  }

  /**
   * Lids over the tunnels for the physics: the original ground's own triangles (`t`'s) over every grid cell the tunnels'
   * trench lowered, kept only where all three corners stand at least 0.6 above the trough's top under them (so near a
   * portal, where the hill comes down to the track, the trench stays open). World coordinates.
   */
  lids(t: Terrain): { verts: Float32Array; idx: Uint32Array } | null {
    const g = t.grid;
    if (!g) return null;
    const cut = this.ground(t).grid!, n = g.n, low = new Uint8Array(n * n);
    let wide = TUNNEL.wide;
    for (const s of this.stretches) wide = Math.max(wide, this.sizeAt(s.from).wide);
    let any = false;
    for (let k = 0; k < n * n; k++) if (cut.h[k] < g.h[k] - 1e-4) { low[k] = 1; any = true; }
    if (!any) return null;
    const verts: number[] = [], idx: number[] = [], ix = new Map<number, number>();
    const vert = (i: number, j: number) => {
      const k = j * n + i;
      let v = ix.get(k);
      if (v === undefined) { v = verts.length / 3; ix.set(k, v); verts.push(g.x0 + i * g.cell, g.h[k], g.z0 + j * g.cell); }
      return v;
    };
    const high = (i: number, j: number) => {
      const x = g.x0 + i * g.cell, z = g.z0 + j * g.cell, y = g.h[j * n + i];
      let ok = true;
      this.around(x, z, wide + 2 * CELL, (_d, _floor, top, bored) => { if (!bored || y < top + 0.6) ok = false; });
      return ok;
    };
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      if (!low[a] && !low[a + 1] && !low[a + n] && !low[a + n + 1]) continue;
      // The two triangles of the cell, split along (i, j + 1)-(i + 1, j) as the heightfield is; wound to face up.
      const tris: [number, number][][] = [[[i, j], [i, j + 1], [i + 1, j]], [[i + 1, j], [i, j + 1], [i + 1, j + 1]]];
      for (const tri of tris) {
        if (!tri.every(([p, q]) => high(p, q))) continue;
        for (const [p, q] of tri) idx.push(vert(p, q));
      }
    }
    return idx.length ? { verts: Float32Array.from(verts), idx: Uint32Array.from(idx) } : null;
  }
}

/** Per swept (a run's track as it is now): its tunnels, or null. */
const made = new WeakMap<object, Tunnels | null>();

/**
 * The least height of the drawn hill `d` across from a line's tunnel whose top (what passes) is `top`: its lining's top
 * (0.78 over `top`) and 0.62 more, level out to a grid cell beyond the lining, then sloped as a cutting's sides.
 */
const lineKeep = (d: number, top: number, size: BoreSize) => top + TUNNEL.lineKeep - Math.max(0, d - size.ring - CELL) * TUNNEL.side;

/** The run's tunnels and cuttings, or null if it has none (always on Flat). */
export function tunnelsOf(run: Run): Tunnels | null {
  if (!run.terrain.grid) return null;
  const sw = run.swept;
  if (made.has(sw)) return made.get(sw)!;
  const f = flagsOf(run), lines = linesOf(run).filter(l => l.any);
  let out: Tunnels | null = null;
  if (!lines.length) {
    if (f.under.some(u => u)) out = new Tunnels(sw.n, sw.P, sw.T, sw.piece, classify(sw.n, sw.P, f.under, f.cover, !run.ended), f.cover);
  } else {
    // The marble track's samples, then each line's in the ground's way, each classified on its own.
    let total = sw.n;
    for (const l of lines) total += l.n;
    const P = new Float32Array(3 * total), T = new Float32Array(3 * total), piece = new Int32Array(total), kind = new Uint8Array(total), cover = new Float32Array(total), route = new Uint8Array(total);
    P.set(sw.P.subarray(0, 3 * sw.n)); T.set(sw.T.subarray(0, 3 * sw.n)); piece.set(Array.from(sw.piece).slice(0, sw.n));
    kind.set(classify(sw.n, sw.P, f.under, f.cover, !run.ended)); cover.set(f.cover.subarray(0, sw.n));
    const sizes = [BORES.track], starts = [0];
    let at = sw.n;
    lines.forEach((l, k) => {
      P.set(l.P, 3 * at); T.set(l.T, 3 * at); piece.set(l.line.piece, at); cover.set(l.cover, at);
      kind.set(classify(l.n, l.P, l.under, l.cover, l.line.to < 0), at);
      route.fill(k + 1, at, at + l.n); sizes.push(l.size); starts.push(at);
      at += l.n;
    });
    out = new Tunnels(sw.n, P, T, piece, kind, cover, route, sizes, starts);
  }
  made.set(sw, out);
  return out;
}

/** A line's samples in the world, with what the tunnels need to know of each: in the ground, and the ground over its top. */
interface LineFlags { line: Line; size: BoreSize; n: number; P: Float32Array; T: Float32Array; under: Uint8Array; cover: Float32Array; any: boolean }
const lineFlags = new WeakMap<object, LineFlags[]>();
/**
 * The run's lines and, for each sample of their middles, whether it is in the ground. Only the samples of a piece the
 * height rule refuses (a line piece that went through the ground under the tunnel rules) can be, so a line the old rules
 * took is never dug into. Per swept (the run as it is now).
 */
export function linesOf(run: Run): LineFlags[] {
  const sw = run.swept;
  let out = lineFlags.get(sw);
  if (out) return out;
  out = [];
  const t = run.terrain, dug = new Map<number, boolean>();
  for (const line of run.lines) {
    const size = BORES[line.kind], c = line.center, n = c.length / 3, P = Float32Array.from(c), T = new Float32Array(3 * n), under = new Uint8Array(n), cover = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = 3 * Math.max(0, i - 1), b = 3 * Math.min(n - 1, i + 1), tx = c[b] - c[a], ty = c[b + 1] - c[a + 1], tz = c[b + 2] - c[a + 2], l = Math.hypot(tx, ty, tz) || 1;
      T[3 * i] = tx / l; T[3 * i + 1] = ty / l; T[3 * i + 2] = tz / l;
    }
    let any = false;
    if (t.grid && boring(t)) for (let i = 0; i < n; i++) {
      const ix = line.piece[i];
      let d = dug.get(ix);
      if (d === undefined) {
        const p = run.placements[ix];
        d = LINE_TUNNEL_PIECES[line.kind].has(run.ids[ix]) && p.at.y + p.geom.lowest < GROUND_CLEAR + run.groundUnder(p.geom, p.at);
        dug.set(ix, d);
      }
      if (!d) continue;
      const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], pr = probeAs(t, size, x, y, z, T[3 * i], T[3 * i + 1], T[3 * i + 2]);
      under[i] = pr.under ? 1 : 0; cover[i] = pr.cover; any ||= pr.under;
    }
    out.push({ line, size, n, P, T, under, cover, any });
  }
  lineFlags.set(sw, out);
  return out;
}

/** probe() for what passes through a line (`tx, ty, tz` the way it goes). */
function probeAs(t: Terrain, size: BoreSize, x: number, y: number, z: number, tx: number, ty: number, tz: number) {
  return { under: t.highest(x, z, size.half) + GROUND_CLEAR > y - size.base, cover: lineCover(t, size, x, y, z, tx, ty, tz) };
}
/**
 * The ground over a line's top here: the middle and `probe` to each side, over `top`, raised where the line climbs or
 * falls: the lining stands square to the track, its middle `lift` over the track's, so straight over the track it
 * reaches its radius over the cosine of the pitch (see pitchedTop).
 */
function lineCover(t: Terrain, size: BoreSize, x: number, y: number, z: number, tx: number, ty: number, tz: number): number {
  const l = Math.hypot(tx, tz) || 1, sx = -tz / l, sz = tx / l, pr = size.probe;
  return Math.min(t.height(x, z), t.height(x + sx * pr, z + sz * pr), t.height(x - sx * pr, z - sz * pr)) - (y + pitchedTop(size, ty / l));
}
/** What passes through a line's tunnel reaches this high over the line's middle where it climbs or falls at `slope`. */
export function pitchedTop(size: BoreSize, slope: number): number {
  return size.top + size.ring * (Math.sqrt(1 + slope * slope) - 1);
}

/** For each track sample: whether it is in the ground (plain track pieces only), and the ground over its top. */
function flagsOf(run: Run): { under: Uint8Array; cover: Float32Array } {
  const sw = run.swept;
  let f = flags.get(sw);
  if (f) return f;
  const n = sw.n, under = new Uint8Array(n), cover = new Float32Array(n), t = run.terrain;
  if (t.grid) for (let i = 0; i < n; i++) {
    if (!TUNNEL_PIECES.has(run.ids[sw.piece[i]])) continue;
    const c = 3 * i, p = probe(t, sw.P[c], sw.P[c + 1], sw.P[c + 2], sw.T[c], sw.T[c + 2]);
    under[i] = p.under ? 1 : 0; cover[i] = p.cover;
  }
  f = { under, cover };
  flags.set(sw, f);
  return f;
}
const flags = new WeakMap<object, { under: Uint8Array; cover: Float32Array }>();

/** Is there water lower than `level` within `r` of here (the middle and rings every 1.5 out to r, twelve directions)? */
function waterNear(t: Terrain, x: number, z: number, r: number): boolean {
  if (t.water === -Infinity) return false;
  if (t.height(x, z) < t.water) return true;
  for (let k = 1.5; k <= r + 1e-9; k += 1.5) for (let a = 0; a < 12; a++) {
    const c = DIRS[a];
    if (t.height(x + c[0] * k, z + c[1] * k) < t.water) return true;
  }
  return false;
}
const DIRS: [number, number][] = [[1, 0], [0.86603, 0.5], [0.5, 0.86603], [0, 1], [-0.5, 0.86603], [-0.86603, 0.5], [-1, 0], [-0.86603, -0.5], [-0.5, -0.86603], [0, -1], [0.5, -0.86603], [0.86603, -0.5]];

/** The piece's samples in the world (its first, the joint, left out), and for each whether it is in the ground and the cover over it. */
interface Dug { P: Float32Array; under: Uint8Array; cover: Float32Array; m: number; any: boolean; floor: number; box: number[] }

/**
 * Lays a plain piece at `at` against the ground: its samples, which are in the ground, and the rules each sample must
 * keep (open ones clear the water as before; in the ground: no deeper than TUNNEL.deepest, not near the start, never
 * below the water level near water). Null if a rule is broken.
 */
function dig(t: Terrain, geom: PieceGeom, at: Pose, size: BoreSize = BORES.track): Dug | null {
  const RW = size.base, HALF = size.half, PROBE = size.probe, TOP = size.top;
  const c = Math.cos(at.yaw), s = Math.sin(at.yaw), S = geom.samples, m = S.length - 1;
  const P = new Float32Array(3 * m), under = new Uint8Array(m), cover = new Float32Array(m);
  for (let k = 0; k < m; k++) { const p = S[k + 1]; P[3 * k] = at.x + p.x * c - p.z * s; P[3 * k + 1] = at.y + p.y; P[3 * k + 2] = at.z + p.x * s + p.z * c; }
  // The highest ground (or water) under the piece, as Run.groundUnder has it for plain track (no room balls): the joint's too.
  let any = false, floor = Math.max(t.water, t.highest(at.x, at.z, HALF));
  for (let k = 0; k < m; k++) {
    const x = P[3 * k], y = P[3 * k + 1], z = P[3 * k + 2], hi = t.highest(x, z, HALF), bottom = y - RW;
    if (hi > floor) floor = hi;
    if (!(hi + GROUND_CLEAR > bottom)) { if (bottom < t.water + GROUND_CLEAR) return null; continue; }
    // In the ground: the ground over its top, the middle and a little to each side.
    const a = S[Math.max(1, k)], b = S[Math.min(m, k + 2)], tx = (b.x - a.x) * c - (b.z - a.z) * s, tz = (b.x - a.x) * s + (b.z - a.z) * c;
    const l = Math.hypot(tx, tz) || 1, sx = (-tz / l) * PROBE, sz = (tx / l) * PROBE;
    const cv = size === BORES.track ? Math.min(t.height(x, z), t.height(x + sx, z + sz), t.height(x - sx, z - sz)) - (y + TOP) : lineCover(t, size, x, y, z, tx, b.y - a.y, tz);
    under[k] = 1; cover[k] = cv; any = true;
    if (cv > TUNNEL.deepest) return null;
    if (x * x + z * z < TUNNEL.pad * TUNNEL.pad) return null;
    if (bottom - TUNNEL.floor < t.water && waterNear(t, x, z, TUNNEL.water)) return null;
  }
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let k = 0; k < m; k++) { const x = P[3 * k], z = P[3 * k + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return { P, under, cover, m, any, floor, box: [x0, x1, z0, z1] };
}

/**
 * dig() for the look-ahead, remembered per ground (pieces laid at the same spot come up again and again: in the
 * searches for each piece of the menu, and again after the next piece goes on). It depends on nothing else, so the
 * verdicts do not depend on what was asked before. Forgets everything past DIG_KEEP.
 */
const digs = new WeakMap<Terrain, Map<string, Dug | null>>();
const DIG_KEEP = 40000;
function digged(t: Terrain, geom: PieceGeom, at: Pose, size: BoreSize = BORES.track): Dug | null {
  let m = digs.get(t);
  if (!m) digs.set(t, m = new Map());
  const key = `${geom.def.id}:${at.x},${at.y},${at.z},${at.yaw}`;   // exactly: the same spot reached the same way
  let d = m.get(key);
  if (d === undefined) { if (m.size >= DIG_KEEP) m.clear(); d = dig(t, geom, at, size); m.set(key, d); }
  return d;
}

/** Carrying on in the ground ('low') is a tunnel only while the ground over the piece rises above where the run went in (`wentIn`), or if the piece comes out. */
function lowOk(t: Terrain, d: Dug, wentIn: number, half = RW): boolean {
  if (!d.under[d.m - 1]) return true;
  let top = -Infinity;
  for (let k = 0; k < d.m; k++) top = Math.max(top, t.highest(d.P[3 * k], d.P[3 * k + 2], half));
  return top > wentIn + HILL_RISE;
}

/**
 * The fitting rule's hook (Run.check): a plain track piece refused by the height rule (`why`, 'hill', or 'low' while
 * the run is already in the ground) fits after all if it can go through the ground: on shaped ground; never below the
 * water level within TUNNEL.water of water, nor near the start, nor deeper than TUNNEL.deepest; its tunnels clear of
 * other tunnels (the usual room rule still follows in Run.check); and, if it ends in the ground, only if plain track can
 * come out of the ground again from its end (`daylight`): a piece that leads into a dead end underground is refused, as
 * the hill was before tunnels. No entry is refused for its angle: the ground is cut open (a cutting) until there is
 * TUNNEL.cover over the track, and the portal is a square cut face there (see TUNNELS.md).
 */
export function bores(run: Run, id: string, geom: PieceGeom, at: Pose, why: string): boolean {
  const line = run.onLine;
  if (line) return lineBores(run, line, id, geom, at, why);
  const r = boreRules(run, id, geom, at, why);
  if (!r) return false;
  if (r === OUT) return true;
  // It ends in the ground. For the piece on the run's end (Run.check), all such pieces are looked ahead from together.
  const e = run.end;
  if (at.x === e.x && at.y === e.y && at.z === e.z && at.yaw === e.yaw) return aheadAll(run).get(id) === true;
  return daylight(run, id, r.d, r.end, r.went);
}

/** boreRules' answer for a piece that comes out of the ground (no look-ahead needed). */
const OUT = 'out';
/**
 * The fitting rule without the look-ahead: null if the piece may not go through the ground here, OUT if it may and
 * ends out of it, else its samples, where it ends and where its stretch in the ground went in.
 */
function boreRules(run: Run, id: string, geom: PieceGeom, at: Pose, why: string): { d: Dug; end: Pose; went: number } | typeof OUT | null {
  const t = run.terrain;
  if (!boring(t) || !TUNNEL_PIECES.has(id) || run.onLine || (why !== 'hill' && why !== 'low')) return null;
  const prev = flagsOf(run), sw = run.swept, n0 = sw.n;
  if (why === 'low' && !(n0 > 0 && prev.under[n0 - 1])) return null;
  const d = dig(t, geom, at);
  if (!d || !d.any) return null;
  const { P, under, m } = d;
  // The stretch of the run in the ground that the piece carries on (from `from`), if any.
  let from = n0;
  while (from > 0 && prev.under[from - 1]) from--;
  if (why === 'low' && !lowOk(t, d, Math.max(t.height(sw.P[3 * from], sw.P[3 * from + 2]), t.water))) return null;
  // Tunnels (and cuttings) clear of the run's others, apart from the stretch right behind the joint.
  for (let k = 0; k < m; k++) {
    if (!under[k]) continue;
    for (let i = 0; i < n0 - 10; i += 2) {
      if (!prev.under[i]) continue;
      const dx = P[3 * k] - sw.P[3 * i], dy = P[3 * k + 1] - sw.P[3 * i + 1], dz = P[3 * k + 2] - sw.P[3 * i + 2];
      if (dx * dx + dy * dy + dz * dz < TUNNEL.apart * TUNNEL.apart) return null;
    }
  }
  if (!apartFromLines(run, d, BORES.track, null)) return null;
  if (!under[m - 1]) return OUT;
  // It ends in the ground: where did this stretch go in (the run's, or this piece's own first sample in the ground)?
  let went: number;
  let k0 = m - 1;
  while (k0 > 0 && under[k0 - 1]) k0--;
  if (k0 === 0 && from < n0) went = Math.max(t.height(sw.P[3 * from], sw.P[3 * from + 2]), t.water);
  else went = Math.max(t.height(P[3 * k0], P[3 * k0 + 2]), t.water);
  const e = geom.exit, c = Math.cos(at.yaw), s = Math.sin(at.yaw);
  const end: Pose = { x: at.x + e.x * c - e.z * s, y: at.y + e.y, z: at.z + e.x * s + e.z * c, yaw: at.yaw + e.yaw };
  return { d, end, went };
}

/**
 * The look-ahead for every plain piece that could go on the run's end into the ground, done once per run (its track
 * as it is now): which of them leave a way out. One search from all of them together (see daylight), each piece's own
 * paths kept apart, with AHEAD.tries for each and AHEAD.all for them all; a piece is settled as soon as one of its
 * paths comes out. The verdicts depend only on the run, never on which piece was asked about first.
 */
const aheads = new WeakMap<object, Map<string, boolean>>();
function aheadAll(run: Run): Map<string, boolean> {
  const sw = run.swept;
  let out = aheads.get(sw);
  if (out) return out;
  out = new Map();
  aheads.set(sw, out);
  const t = run.terrain, at = run.end, roots: { id: string; d: Dug; end: Pose; went: number }[] = [];
  for (const id of TUNNEL_PIECES) {
    const geom = pieceGeom(id), floor = run.groundUnder(geom, at);
    if (at.y + geom.lowest >= GROUND_CLEAR + floor) continue;                 // clear of the ground: not the look-ahead's business
    const why = floor > surface(t, at.x, at.z) + HILL_RISE ? 'hill' : 'low';   // as Run.check has it
    const r = boreRules(run, id, geom, at, why);
    if (r && r !== OUT) roots.push({ id, ...r });
  }
  const found = search(run, roots.map(r => ({ d: r.d, end: r.end, went: r.went })));
  roots.forEach((r, i) => out!.set(r.id, found[i]));
  return out;
}

/** The look-ahead's limits: how far (along the track) plain track may go on underground to come out; how many pieces it lays at most for one piece in question, and for all of them; how strongly it heads for low ground (see search). */
export const AHEAD = { reach: 60, tries: 150, all: 400, weight: 2 };
/** The pieces the look-ahead lays. Chute and drop are left out: they only go deeper (every plain piece falls at least 0.15 a unit, these faster). Long is two straights. */
const AHEAD_PIECES = ['straight', 'curve-l', 'curve-r', 's-l', 's-r', 'uturn-l', 'uturn-r'];
/** A piece's length along the track, seen from above. */
const lengths = new WeakMap<PieceGeom, number>();
function lengthOf(geom: PieceGeom): number {
  let L = lengths.get(geom);
  if (L === undefined) { L = 0; const S = geom.samples; for (let i = 1; i < S.length; i++) L += Math.hypot(S[i].x - S[i - 1].x, S[i].z - S[i - 1].z); lengths.set(geom, L); }
  return L;
}
/** No way out of the ground nearer the start than this (see toDaylight). */
const PAD_OUT = TUNNEL.pad - 3.5;
/** About what turning round costs along the track (a U-turn, 8.9 long, ends no further on). For the look-ahead's order only. */
const TURN = 9;
/** Every plain piece falls at least this much for each unit along. */
const FALL = 0.15;

/**
 * A lower bound on how far (along the track) plain track from (x, y, z) must go before it can be out of the ground
 * (its trough GROUND_CLEAR over the ground or the water), or Infinity if it cannot within `range`: no point of the
 * ground within reach is low enough. The ground is flat triangles between grid points, so the lowest ground near any
 * spot is at a grid point within 3 of it; and track falls at least FALL a unit along, so it can only be as high as
 * that over a spot as far away as the spot is. Track in the ground keeps TUNNEL.pad from the start, so no way out is
 * looked for nearer it.
 */
function toDaylight(t: Terrain, x: number, y: number, z: number, yaw: number, range: number, base = RW, slope = -FALL): number {
  const g = t.grid!, n = g.n, top = y - base - GROUND_CLEAR, r = range + 3, w = t.water, fx = Math.cos(yaw), fz = Math.sin(yaw);
  const i0 = Math.max(0, Math.ceil((x - r - g.x0) / g.cell)), i1 = Math.min(n - 1, Math.floor((x + r - g.x0) / g.cell));
  const j0 = Math.max(0, Math.ceil((z - r - g.z0) / g.cell)), j1 = Math.min(n - 1, Math.floor((z + r - g.z0) / g.cell));
  let best = Infinity, order = Infinity;
  // Beyond the grid the ground is level at `outer`: as far as the grid's nearest edge.
  const e = g.x0 + (n - 1) * g.cell, f = g.z0 + (n - 1) * g.cell;
  const edge = Math.max(0, Math.min(x - g.x0, e - x, z - g.z0, f - z) - 3);
  if (edge <= range && Math.max(t.outer, w) < top + slope * edge) best = order = edge;
  for (let j = j0; j <= j1; j++) {
    const dz = g.z0 + j * g.cell - z;
    for (let i = i0; i <= i1; i++) {
      const dx = g.x0 + i * g.cell - x, dd = Math.sqrt(dx * dx + dz * dz), d = Math.max(0, dd - 3);
      if ((d >= best && dd >= order) || d > range) continue;
      // Track in the ground never comes within TUNNEL.pad of the start, so neither does a way out of it (less the 3).
      const px = g.x0 + i * g.cell, pz = g.z0 + j * g.cell;
      if (px * px + pz * pz < PAD_OUT * PAD_OUT) continue;
      const h = g.h[j * n + i], low = h > w ? h : w;
      if (low >= top + slope * d) continue;
      if (d < best) best = d;
      // For the order only: low ground behind costs a turn first (about TURN for a U-turn), and the track falls on the way.
      const o = dd + (dd > 1e-6 ? TURN * 0.5 * (1 - (dx * fx + dz * fz) / dd) : 0);
      if (o < order && low < top + slope * o) order = o;
    }
  }
  return best === Infinity ? Infinity : order === Infinity ? best + 2 * TURN : order;
}

/** What the look-ahead keeps per run (its track as now): the track's samples and those in the ground, every other one, hashed by 2-unit cell; and its room balls. */
interface Room { all: Map<number, number[]>; under: Map<number, number[]>; blobs: { x: number; y: number; z: number; r: number }[]; lines: Map<number, number[]> }
const rooms = new WeakMap<object, Room>();
const cellKey = (x: number, z: number) => (Math.floor(x / 2) + 4096) * 8192 + (Math.floor(z / 2) + 4096);
function roomOf(run: Run): Room {
  const sw = run.swept;
  let r = rooms.get(sw);
  if (r) return r;
  const f = flagsOf(run), all = new Map<number, number[]>(), under = new Map<number, number[]>();
  const put = (m: Map<number, number[]>, i: number) => { const k = cellKey(sw.P[3 * i], sw.P[3 * i + 2]); let a = m.get(k); if (!a) m.set(k, a = []); a.push(sw.P[3 * i], sw.P[3 * i + 1], sw.P[3 * i + 2]); };
  for (let i = 0; i < sw.n; i += 2) { put(all, i); if (f.under[i]) put(under, i); }
  // The lines' samples in the ground (their linings are wider: see apartFromLines), every other one.
  const lines = new Map<number, number[]>();
  for (const l of linesOf(run)) if (l.any) for (let i = 0; i < l.n; i += 2) if (l.under[i]) { const k = cellKey(l.P[3 * i], l.P[3 * i + 2]); let a = lines.get(k); if (!a) lines.set(k, a = []); a.push(l.P[3 * i], l.P[3 * i + 1], l.P[3 * i + 2]); }
  r = { all, under, blobs: run.occluders, lines };
  rooms.set(sw, r);
  return r;
}
/** Is any point of `m` within `r` of (x, y, z)? */
function nearIn(m: Map<number, number[]>, x: number, y: number, z: number, r: number): boolean {
  const cx = Math.floor(x / 2), cz = Math.floor(z / 2), rr = r * r, w = Math.ceil(r / 2);
  for (let a = cx - w; a <= cx + w; a++) for (let b = cz - w; b <= cz + w; b++) {
    const p = m.get((a + 4096) * 8192 + (b + 4096));
    if (!p) continue;
    for (let k = 0; k < p.length; k += 3) { const dx = x - p[k], dy = y - p[k + 1], dz = z - p[k + 2]; if (dx * dx + dy * dy + dz * dz < rr) return true; }
  }
  return false;
}

/** A step of the look-ahead: a piece laid (or the piece being checked, at the root), the path so far, where it ends. */
interface Step { d: Dug | null; geom: PieceGeom | null; at: Pose; parent: Step | null; end: Pose; len: number; went: number; f: number; root: number }
/** The look-ahead's verdicts, per run (its track as now): the piece and where it ends. */
const seen = new WeakMap<object, Map<string, boolean>>();
/** How many pieces the last look-ahead tried (for tests and the wide check). */
export const lookStats = { tries: 0, searches: 0, cached: 0 };

/**
 * Can plain track come out of the ground again from the end (`end`) of piece `id` (`d`, laid in the ground)? A
 * bounded search over real pieces (A*, by length along the track plus toDaylight's bound from where each piece ends),
 * each laid by the same rules as Run.check and bores (the height rule, the ground's rules, room against the run and
 * the path so far, tunnels apart), until one comes out (its end clear of the ground), within AHEAD.reach along the
 * track and AHEAD.tries pieces. toDaylight alone refuses most dead ends at once (no ground low enough within reach).
 */
function daylight(run: Run, id: string, d: Dug, end: Pose, went: number): boolean {
  let memo = seen.get(run.swept);
  if (!memo) seen.set(run.swept, memo = new Map());
  const key = `${id}:${end.x},${end.y},${end.z},${end.yaw}`;
  let ok = memo.get(key);
  if (ok === undefined) { ok = search(run, [{ d, end, went }])[0]; memo.set(key, ok); }
  return ok;
}

/**
 * Can plain track come out of the ground again from the end of each of `roots` (pieces laid in the ground)? A bounded
 * best-first search over real pieces, each laid by the same rules as Run.check and bores (the height rule, the
 * ground's rules, room against the run and the path so far, tunnels apart), until one comes out (its end clear of the
 * ground), within AHEAD.reach along the track; AHEAD.tries pieces at most for each root, AHEAD.all for all of them.
 * Ordered by length so far plus AHEAD.weight times toDaylight's bound (a dive toward the nearest low ground: any way
 * out will do), which also refuses most dead ends at once (no ground low enough within reach). Lazy: a piece is pushed
 * with its bound guessed from the piece before (the ground low enough for it is at least as far as for the piece
 * before, less the way between them), and is laid (the costly part) and its bound worked out only when it comes up.
 */
function search(run: Run, roots: { d: Dug; end: Pose; went: number }[]): boolean[] {
  const t = run.terrain, W = AHEAD.weight, ok = roots.map(() => false);
  if (!roots.length) return ok;
  lookStats.searches++;
  const room = roomOf(run), visited = roots.map(() => new Set<string>()), tries = roots.map(() => 0), open: Step[] = [];
  roots.forEach((r, i) => {
    const h0 = toDaylight(t, r.end.x, r.end.y, r.end.z, r.end.yaw, AHEAD.reach);
    if (h0 !== Infinity) open.push({ d: r.d, geom: null, at: r.end, parent: null, end: r.end, len: 0, went: r.went, f: W * h0, root: i });
  });
  let all = 0;
  while (open.length && all < AHEAD.all) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const node = open[bi]; open[bi] = open[open.length - 1]; open.pop();
    const r = node.root;
    if (ok[r] || tries[r] >= AHEAD.tries) continue;
    if (!node.d) {
      tries[r]++; all++;
      const out = layAhead(run, room, node.parent!, node.geom!, node.at);
      if (out === true) { ok[r] = true; continue; }
      if (!out) continue;
      const h = toDaylight(t, node.end.x, node.end.y, node.end.z, node.end.yaw, AHEAD.reach - node.len);
      if (h === Infinity) continue;
      node.d = out.d; node.went = out.went; node.f = node.len + W * h;
      open.push(node);
      continue;
    }
    const vk = `${Math.round(node.end.x * 2)},${Math.round(node.end.z * 2)},${((Math.round(node.end.yaw / (Math.PI / 4)) % 8) + 8) % 8}`;
    if (visited[r].has(vk)) continue;
    visited[r].add(vk);
    for (const pid of AHEAD_PIECES) {
      const geom = pieceGeom(pid), at = node.end, len = node.len + lengthOf(geom);
      if (len > AHEAD.reach) continue;
      const e = geom.exit, c = Math.cos(at.yaw), s = Math.sin(at.yaw);
      const pe: Pose = { x: at.x + e.x * c - e.z * s, y: at.y + e.y, z: at.z + e.x * s + e.z * c, yaw: at.yaw + e.yaw };
      open.push({ d: null, geom, at, parent: node, end: pe, len, went: 0, f: len + Math.max(0, node.f - node.len - W * Math.hypot(pe.x - at.x, pe.z - at.z)), root: r });
    }
  }
  lookStats.tries += all;
  return ok;
}

/**
 * Lays piece `geom` at `at` after the look-ahead's path `node`, by Run.check's and bores' rules: true if it comes out
 * of the ground (its end clear), its samples and the height the stretch went in at if it fits and stays in the ground,
 * null if it does not fit.
 */
function layAhead(run: Run, room: Room, node: Step, geom: PieceGeom, at: Pose): { d: Dug; went: number } | true | null {
  const t = run.terrain;
  // The height rule as Run.check has it: clear of the ground everywhere under it, or else in the ground ('hill' or 'low').
  const d = digged(t, geom, at);
  if (!d) return null;
  const floor = d.floor, inGround = at.y + geom.lowest < GROUND_CLEAR + floor;
  if (inGround) {
    if (!d.any) return null;
    const why = floor > surface(t, at.x, at.z) + HILL_RISE ? 'hill' : 'low';
    if (why === 'low' && !lowOk(t, d, node.went)) return null;
  }
  // Room (Run.check): every other sample from the ninth on against the run's track, the path's (not the last 8 behind
  // the joint) and the run's room balls; tunnels apart from the run's and the path's (not the last 10 behind the joint).
  const P = d.P, rr = 2 * TRACK_BLOB, ap = TUNNEL.apart, B = d.box;
  // The path's pieces near enough to this one to matter (by their boxes seen from above).
  const near: Step[] = [];
  for (let s: Step | null = node; s; s = s.parent) { const b = s.d!.box; if (b[0] - ap <= B[1] && b[1] + ap >= B[0] && b[2] - ap <= B[3] && b[3] + ap >= B[2]) near.push(s); }
  for (let k = 0; k < d.m; k++) {
    const x = P[3 * k], y = P[3 * k + 1], z = P[3 * k + 2];
    if (k >= 7 && k % 2 === 1) {
      if (nearIn(room.all, x, y, z, rr)) return null;
      for (const b of room.blobs) { const dx = x - b.x, dy = y - b.y, dz = z - b.z, r = b.r + TRACK_BLOB; if (dx * dx + dy * dy + dz * dz < r * r) return null; }
      for (const s of near) {
        const Q = s.d!.P, lim = s === node ? s.d!.m - 8 : s.d!.m;
        for (let i = 0; i < lim; i += 2) { const dx = x - Q[3 * i], dy = y - Q[3 * i + 1], dz = z - Q[3 * i + 2]; if (dx * dx + dy * dy + dz * dz < rr * rr) return null; }
      }
    }
    if (d.under[k]) {
      if (nearIn(room.under, x, y, z, ap)) return null;
      if (room.lines.size && nearIn(room.lines, x, y, z, BORES.track.apart + BORES.rail.apart)) return null;
      for (const s of near) {
        const Q = s.d!.P, U = s.d!.under, lim = s === node ? s.d!.m - 10 : s.d!.m;
        for (let i = 0; i < lim; i += 2) { if (!U[i]) continue; const dx = x - Q[3 * i], dy = y - Q[3 * i + 1], dz = z - Q[3 * i + 2]; if (dx * dx + dy * dy + dz * dz < ap * ap) return null; }
      }
    }
  }
  if (!inGround || !d.under[d.m - 1]) return true;
  // Still in the ground: where its stretch went in (as bores has it).
  let k0 = d.m - 1;
  while (k0 > 0 && d.under[k0 - 1]) k0--;
  return { d, went: k0 === 0 ? node.went : Math.max(t.height(P[3 * k0], P[3 * k0 + 2]), t.water) };
}

/**
 * Tunnels apart, with lines (design step 6): the samples of `d` (a piece laid, of size `size`) in the ground keep the
 * room of both linings (BoreSize.apart each) from every line's samples in the ground, and from the marble track's for a
 * line's piece. `own` is the line being built (its last stretch, behind the joint, is the piece's own tunnel going on).
 */
function apartFromLines(run: Run, d: Dug, size: BoreSize, own: LineFlags | null): boolean {
  const lines = linesOf(run), sw = run.swept;
  const close = (x: number, y: number, z: number, Q: ArrayLike<number>, U: Uint8Array, from: number, to: number, r: number) => {
    for (let i = from; i < to; i += 2) { if (!U[i]) continue; const dx = x - Q[3 * i], dy = y - Q[3 * i + 1], dz = z - Q[3 * i + 2]; if (dx * dx + dy * dy + dz * dz < r * r) return true; }
    return false;
  };
  const f = own ? flagsOf(run) : null;
  for (let k = 0; k < d.m; k++) {
    if (!d.under[k]) continue;
    const x = d.P[3 * k], y = d.P[3 * k + 1], z = d.P[3 * k + 2];
    for (const l of lines) {
      if (!l.any) continue;
      // The line's own last stretch, as far back along it as two linings, is where this piece carries its tunnel on.
      let to = l.n;
      if (l === own) { let len = 0; while (to > 1 && len < 2 * size.apart + 1) { to--; len += Math.hypot(l.P[3 * to] - l.P[3 * to - 3], l.P[3 * to + 2] - l.P[3 * to - 1]); } }
      if (close(x, y, z, l.P, l.under, 0, to, size.apart + l.size.apart)) return false;
    }
    if (f && close(x, y, z, sw.P, f.under, 0, sw.n, size.apart + BORES.track.apart)) return false;
  }
  return true;
}

/** A line piece's look-ahead root: laid in the ground, where it ends, where its stretch went in, and (the coaster) its speed there. */
interface LineRoot { d: Dug; end: Pose; went: number; q: number; blobs: number[] }
/**
 * The fitting rule for a line piece (design step 6): as for plain track (shaped ground, never near the start, not too
 * deep, never below the water level near water, tunnels apart), for a railway's rail pieces and the coaster's track,
 * turns, hills, drops and lift hills; and if it ends in the ground, only if that line's own pieces can come out of the
 * ground again (lineSearch). Stations and the coaster's loop never go into the ground.
 */
function lineRules(run: Run, kind: 'rail' | 'coaster', id: string, geom: PieceGeom, at: Pose, why: string): LineRoot | typeof OUT | null {
  const t = run.terrain, size = BORES[kind];
  if (!boring(t) || !LINE_TUNNEL_PIECES[kind].has(id) || (why !== 'hill' && why !== 'low')) return null;
  const lines = linesOf(run), lf = lines[lines.length - 1], n0 = lf.n;   // the line being built is the run's last
  if (why === 'low' && !(n0 > 0 && lf.under[n0 - 1])) return null;
  const d = dig(t, geom, at, size);
  if (!d || !d.any) return null;
  let from = n0;
  while (from > 0 && lf.under[from - 1]) from--;
  if (why === 'low' && !lowOk(t, d, Math.max(t.height(lf.P[3 * from], lf.P[3 * from + 2]), t.water), size.half)) return null;
  if (!apartFromLines(run, d, size, lf)) return null;
  // The coaster's speed where the piece ends (the forecast); too slow is the speed rule's to refuse, not this one's.
  let q = Infinity;
  if (kind === 'coaster') { const tr = run.coasterWith(id); if (!tr.ok) return OUT; q = tr.q[tr.n - 1]; }
  if (!d.under[d.m - 1]) return OUT;
  let k0 = d.m - 1;
  while (k0 > 0 && d.under[k0 - 1]) k0--;
  const went = k0 === 0 && from < n0 ? Math.max(t.height(lf.P[3 * from], lf.P[3 * from + 2]), t.water) : Math.max(t.height(d.P[3 * k0], d.P[3 * k0 + 2]), t.water);
  const c = Math.cos(at.yaw), s = Math.sin(at.yaw), blobs: number[] = [];
  for (const b of geom.blobs) blobs.push(at.x + b.x * c - b.z * s, at.y + b.y, at.z + b.x * s + b.z * c, b.r);
  return { d, end: endOf(geom, at), went, q, blobs };
}
const endOf = (geom: PieceGeom, at: Pose): Pose => {
  const e = geom.exit, c = Math.cos(at.yaw), s = Math.sin(at.yaw);
  return { x: at.x + e.x * c - e.z * s, y: at.y + e.y, z: at.z + e.x * s + e.z * c, yaw: at.yaw + e.yaw };
};

/** The line look-ahead's verdicts, per run (its track as now): the piece and where it goes. */
const lineSeen = new WeakMap<object, Map<string, boolean>>();
function lineBores(run: Run, kind: 'rail' | 'coaster', id: string, geom: PieceGeom, at: Pose, why: string): boolean {
  const r = lineRules(run, kind, id, geom, at, why);
  if (!r) return false;
  if (r === OUT) return true;
  let memo = lineSeen.get(run.swept);
  if (!memo) lineSeen.set(run.swept, memo = new Map());
  const key = `${id}:${at.x},${at.y},${at.z},${at.yaw}`;
  let ok = memo.get(key);
  if (ok === undefined) { ok = lineSearch(run, kind, r); memo.set(key, ok); }
  return ok;
}

/**
 * Each line's look-ahead: the pieces it lays, and how steeply the line can climb at most (for toDaylight's bound). A
 * railway climbs with Hill up (1 in 4 at most); the coaster with a lift hill (about 1 in 1 at its steepest).
 */
export const LINE_AHEAD = {
  rail: { pieces: ['rail', 'rail-l', 'rail-r', 'rail-up', 'rail-down'], climb: RAIL.hill.grade },
  coaster: { pieces: ['cst-track', 'cst-l', 'cst-r', 'cst-lift', 'cst-drop', 'cst-hill'], climb: 1.05 },
};
/**
 * The coaster's speed (q = v*v/g) after piece `id` of length `len` from speed q, roughly as the forecast has it, or null
 * if it would be too slow: rolling loss on the level (more in the banked turns, the drop and the hill); a drop gains its
 * fall; a hill needs the speed to crest it; a lift hill's chain carries the train over at the chain's speed.
 */
function coasterQ(id: string, q: number, len: number): number | null {
  const C = COASTER, loss = 2 * C.mu * len;
  let out: number;
  if (id === 'cst-lift') out = C.chain;
  else if (id === 'cst-drop') out = Math.min(C.cap, q + C.drop.fall - 1.5 * loss);
  else if (id === 'cst-hill') out = q < C.hill.rise + C.qMin + 0.3 ? -1 : q - 1.5 * loss;
  else out = q - (id === 'cst-track' ? 1 : 1.3) * loss;
  return out >= C.qMin + 0.1 ? out : null;
}

/** A step of a line's look-ahead: as Step, with the coaster's speed at its end and its room balls in the world. */
interface LineStep { d: Dug | null; geom: PieceGeom | null; at: Pose; parent: LineStep | null; end: Pose; len: number; went: number; f: number; q: number; blobs: number[] }
/** How many pieces the line look-aheads tried (for tests and the wide check). */
export const lineStats = { tries: 0, searches: 0 };

/**
 * Can the line's own pieces bring it out of the ground again from the end of `root`? The plain track look-ahead (see
 * search), with the line's pieces (LINE_AHEAD), each laid by Run.check's rules (the height rule as it measures it, room
 * for the line's room balls against the run and the path, the coaster's speed roughly) and the line tunnel rules;
 * toDaylight's bound lets the line climb. Within AHEAD.reach along the line and AHEAD.tries pieces.
 */
function lineSearch(run: Run, kind: 'rail' | 'coaster', root: LineRoot): boolean {
  const t = run.terrain, W = AHEAD.weight, size = BORES[kind], A = LINE_AHEAD[kind];
  lineStats.searches++;
  const h0 = toDaylight(t, root.end.x, root.end.y, root.end.z, root.end.yaw, AHEAD.reach, size.base, A.climb);
  if (h0 === Infinity) return false;
  const visited = new Set<string>(), open: LineStep[] = [{ d: root.d, geom: null, at: root.end, parent: null, end: root.end, len: 0, went: root.went, f: W * h0, q: root.q, blobs: root.blobs }];
  let tries = 0;
  while (open.length && tries < AHEAD.tries) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const node = open[bi]; open[bi] = open[open.length - 1]; open.pop();
    if (!node.d) {
      tries++;
      const out = layLine(run, kind, node);
      if (out === true) { lineStats.tries += tries; return true; }
      if (!out) continue;
      const h = toDaylight(t, node.end.x, node.end.y, node.end.z, node.end.yaw, AHEAD.reach - node.len, size.base, A.climb);
      if (h === Infinity) continue;
      node.d = out.d; node.went = out.went; node.f = node.len + W * h;
      open.push(node);
      continue;
    }
    const vk = `${Math.round(node.end.x * 2)},${Math.round(node.end.y * 2)},${Math.round(node.end.z * 2)},${((Math.round(node.end.yaw / (Math.PI / 4)) % 8) + 8) % 8}`;
    if (visited.has(vk)) continue;
    visited.add(vk);
    for (const pid of A.pieces) {
      const geom = pieceGeom(pid), at = node.end, len = node.len + lengthOf(geom);
      if (len > AHEAD.reach) continue;
      const q = kind === 'coaster' ? coasterQ(pid, node.q, lengthOf(geom)) : Infinity;
      if (q === null) continue;
      const pe = endOf(geom, at);
      open.push({ d: null, geom, at, parent: node, end: pe, len, went: 0, f: len + Math.max(0, node.f - node.len - W * Math.hypot(pe.x - at.x, pe.z - at.z)), q, blobs: [] });
    }
  }
  lineStats.tries += tries;
  return false;
}

/**
 * Lays a line piece for the look-ahead after the path `node.parent`, by Run.check's rules for a line piece and the
 * tunnel rules: true if it comes out of the ground (its end clear), its samples and where its stretch went in if it
 * fits and stays in the ground, null if it does not fit.
 */
function layLine(run: Run, kind: 'rail' | 'coaster', node: LineStep): { d: Dug; went: number } | true | null {
  const t = run.terrain, size = BORES[kind], geom = node.geom!, at = node.at, parent = node.parent!;
  const d = digged(t, geom, at, size);
  if (!d) return null;
  const floor = run.groundUnder(geom, at), inGround = at.y + geom.lowest < GROUND_CLEAR + floor;
  if (inGround) {
    if (!d.any) return null;
    const why = floor > surface(t, at.x, at.z) + HILL_RISE ? 'hill' : 'low';
    if (why === 'low' && !lowOk(t, d, parent.went, size.half)) return null;
  }
  // Room (Run.check): the piece's room balls against the run's track and room balls, and the path's room balls but
  // the piece before's (two line pieces in a row join up).
  const c = Math.cos(at.yaw), s = Math.sin(at.yaw), B = node.blobs, room = roomOf(run);
  for (const b of geom.blobs) B.push(at.x + b.x * c - b.z * s, at.y + b.y, at.z + b.x * s + b.z * c, b.r);
  for (let k = 0; k < B.length; k += 4) {
    const x = B[k], y = B[k + 1], z = B[k + 2], r = B[k + 3];
    if (nearIn(room.all, x, y, z, r + TRACK_BLOB)) return null;
    for (const o of room.blobs) { const dx = x - o.x, dy = y - o.y, dz = z - o.z, rr = r + o.r; if (dx * dx + dy * dy + dz * dz < rr * rr) return null; }
    for (let p = parent.parent; p; p = p.parent) {
      const Q = p.blobs;
      for (let j = 0; j < Q.length; j += 4) { const dx = x - Q[j], dy = y - Q[j + 1], dz = z - Q[j + 2], rr = r + Q[j + 3]; if (dx * dx + dy * dy + dz * dz < rr * rr) return null; }
    }
  }
  // Tunnels apart: from the run's (the line's own last stretch aside), and from the path's (all but the piece before).
  if (d.any) {
    const lines = linesOf(run);
    if (!apartFromLines(run, d, size, lines[lines.length - 1])) return null;
    const ap = 2 * size.apart;
    for (let k = 0; k < d.m; k += 2) {
      if (!d.under[k]) continue;
      const x = d.P[3 * k], y = d.P[3 * k + 1], z = d.P[3 * k + 2];
      for (let p = parent.parent; p; p = p.parent) {
        const Q = p.d!.P, U = p.d!.under;
        for (let i = 0; i < p.d!.m; i += 2) { if (!U[i]) continue; const dx = x - Q[3 * i], dy = y - Q[3 * i + 1], dz = z - Q[3 * i + 2]; if (dx * dx + dy * dy + dz * dz < ap * ap) return null; }
      }
    }
  }
  if (!inGround || !d.under[d.m - 1]) return true;
  let k0 = d.m - 1;
  while (k0 > 0 && d.under[k0 - 1]) k0--;
  return { d, went: k0 === 0 ? parent.went : Math.max(t.height(d.P[3 * k0], d.P[3 * k0 + 2]), t.water) };
}

/** For tests and the drawing: the height of the ground drawn under a run with these tunnels (cuttings cut), at x, z. */
export function drawnHeight(tn: Tunnels | null, t: Terrain, x: number, z: number): number {
  if (!tn || !t.grid) return t.height(x, z);
  const g = tn.drawn(t).grid!;
  return gridHeight(g, t.outer, x, z);
}
