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
};

/** The pieces that may go underground: plain track, no mechanism, no lift, no line (the design's table). */
export const TUNNEL_PIECES = new Set(['straight', 'long', 'curve-l', 'curve-r', 'uturn-l', 'uturn-r', 's-l', 's-r', 'chute', 'drop']);

/** What each track sample is: open, a cutting, or a tunnel. */
export const OPEN = 0, CUT = 1, BORE = 2;

const RW = R + WALL;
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

/** Where a tunnel begins or ends: on the track at sample `at`, `dir` pointing into the tunnel (level part, unit), the piece's index. */
export interface Portal { at: number; x: number; y: number; z: number; dx: number; dy: number; dz: number; piece: number; entry: boolean }
/** A stretch of track in the ground: samples `from` to `to` (both included), each a cutting or a tunnel. */
export interface Stretch { from: number; to: number }

/**
 * The run's tunnels and cuttings. Made by `tunnelsOf(run)` (null when there are none, so a run with none is drawn and
 * simulated exactly as before).
 */
export class Tunnels {
  /** Per track sample of the run: OPEN, CUT or BORE; and the ground over its top (negative: below it), for samples in the ground. */
  readonly kind: Uint8Array;
  readonly cover: Float32Array;
  readonly stretches: Stretch[] = [];
  readonly portals: Portal[] = [];
  /** Changes whenever anything that shapes the ground changes (for the physics, which lays its ground again only then). */
  readonly key: string;
  private physics = new WeakMap<Terrain, Terrain>();
  private shown = new WeakMap<Terrain, Terrain>();

  constructor(readonly n: number, readonly P: Float32Array, readonly T: Float32Array, readonly piece: ArrayLike<number>, kind: Uint8Array, cover: Float32Array) {
    this.kind = kind; this.cover = cover;
    let key = '';
    for (let i = 0; i < n; i++) {
      if (!kind[i]) continue;
      let j = i;
      while (j + 1 < n && kind[j + 1]) j++;
      this.stretches.push({ from: i, to: j });
      key += `${i}:${j}:${P[3 * i].toFixed(2)},${P[3 * i + 2].toFixed(2)};`;
      i = j;
    }
    for (let i = 0; i < n; i++) {
      if (kind[i] === BORE && (i === 0 || kind[i - 1] !== BORE)) this.portals.push(this.portal(i, 1));
      if (kind[i] === BORE && i + 1 < n && kind[i + 1] !== BORE) this.portals.push(this.portal(i, -1));
      if (kind[i]) key += kind[i];
    }
    this.key = key;
  }
  private portal(i: number, way: 1 | -1): Portal {
    const c = 3 * i, l = Math.hypot(this.T[c], this.T[c + 2]) || 1;
    return { at: i, x: this.P[c], y: this.P[c + 1], z: this.P[c + 2], dx: (way * this.T[c]) / l, dy: 0, dz: (way * this.T[c + 2]) / l, piece: this.piece[i], entry: way > 0 };
  }
  /** Is this track sample inside a tunnel (not a cutting)? */
  bored(i: number): boolean { return i >= 0 && i < this.n && this.kind[i] === BORE; }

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
   * from above): the distance across, the trench floor's height there, the trough's top, and whether it is a tunnel's
   * (a segment touching a tunnel sample is a tunnel's). A cutting's segment that ends at a tunnel does not reach past that
   * end: the cutting stops square at the portal instead of biting into the hill.
   */
  around(x: number, z: number, reach: number, f: (d: number, floor: number, top: number, bored: boolean, over: boolean) => void) {
    const P = this.P, kind = this.kind;
    for (const s of this.stretches) {
      for (let i = s.from; i <= s.to; i++) {
        const j = Math.min(i + 1, s.to), a = 3 * i, b = 3 * j, ex = P[b] - P[a], ez = P[b + 2] - P[a + 2], L = ex * ex + ez * ez;
        const raw = L > 0 ? ((x - P[a]) * ex + (z - P[a + 2]) * ez) / L : 0, u = Math.max(0, Math.min(1, raw));
        const dx = x - P[a] - ex * u, dz = z - P[a + 2] - ez * u, d2 = dx * dx + dz * dz;
        if (d2 > reach * reach) continue;
        const bored = kind[i] === BORE || kind[j] === BORE;
        if (!bored && ((raw < 0 && i > 0 && kind[i - 1] === BORE) || (raw > 1 && j + 1 < this.n && kind[j + 1] === BORE))) continue;
        const y = P[a + 1] + (P[b + 1] - P[a + 1]) * u;
        f(Math.sqrt(d2), y - RW - TUNNEL.floor, y + RW, bored, kind[i] === BORE && kind[j] === BORE && (raw > -0.01 || this.wedge(x, z, i, i - 1)) && (raw < 1.01 || this.wedge(x, z, j, j + 1)));
      }
    }
  }

  /**
   * Is (x, z), beyond the end `k` of a tunnel's segment, also beyond the neighboring segment from `k` to `o` (on the
   * outside of a bend, between the two)? Not if `o` is not in the tunnel, or (x, z) is alongside that segment instead.
   */
  private wedge(x: number, z: number, k: number, o: number): boolean {
    if (o < 0 || o >= this.n || this.kind[o] !== BORE) return false;
    const P = this.P, a = 3 * k, b = 3 * o;
    return (x - P[a]) * (P[a] - P[b]) + (z - P[a + 2]) * (P[a + 2] - P[b + 2]) >= 0;
  }

  /** The height the trench brings the ground down to at (x, z) (Infinity where it does not reach): `all` with the tunnels' (the physics), else the cuttings' only. */
  trench(x: number, z: number, all: boolean, reach: number): number {
    let low = Infinity;
    this.around(x, z, reach, (d, floor, _top, bored) => {
      if (bored) { if (all && d <= TUNNEL.wide) low = Math.min(low, floor); }
      else low = Math.min(low, floor + Math.max(0, d - TUNNEL.wide) * TUNNEL.side);
    });
    return low;
  }

  /**
   * The drawn ground's height at (x, z) where the trench changes it (else Infinity): the cuttings' trench, except that
   * over a tunnel the hill is kept at least TUNNEL.keep over the trough's top, so a cutting nearby (a run doubling back
   * down a slope) never cuts the hill off a tunnel.
   */
  drawnAt(orig: Terrain, x: number, z: number, reach: number): number {
    let low = Infinity, keep = -Infinity;
    this.around(x, z, reach, (d, floor, top, bored, over) => {
      if (!bored) low = Math.min(low, floor + Math.max(0, d - TUNNEL.wide) * TUNNEL.side);
      else if (over) keep = Math.max(keep, top + TUNNEL.keep - Math.max(0, d - TUNNEL.lining - 0.4) * TUNNEL.side);   // sloped as a cutting's sides
    });
    return low === Infinity ? low : Math.max(low, Math.min(orig.height(x, z), keep));
  }

  /** How far out from the route the trench can reach on this ground (its level floor and a cutting's sides). */
  reach(t: Terrain): number {
    let deep = 0;
    for (let i = 0; i < this.n; i++) if (this.kind[i] === CUT) deep = Math.max(deep, t.height(this.P[3 * i], this.P[3 * i + 2]) - (this.P[3 * i + 1] - RW - TUNNEL.floor));
    return TUNNEL.wide + Math.max(0, deep) / TUNNEL.side + CELL;
  }

  /** `t` with the trench cut: under tunnels too for the physics (`all`), only under cuttings for the drawing. */
  private cut(t: Terrain, all: boolean): Terrain {
    const n = 2 * REACH / CELL + 1, src = t.grid;
    const h = src ? Float32Array.from(src.h) : new Float32Array(n * n).fill(t.outer);
    const reach = this.reach(t);
    this.points(reach, (k, x, z) => { h[k] = Math.min(h[k], all ? this.trench(x, z, true, reach) : this.drawnAt(t, x, z, reach)); });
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
      this.around(x, z, TUNNEL.wide + 2 * CELL, (_d, _floor, top, bored) => { if (!bored || y < top + 0.6) ok = false; });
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

/** The run's tunnels and cuttings, or null if it has none (always on Flat). */
export function tunnelsOf(run: Run): Tunnels | null {
  if (!run.terrain.grid) return null;
  const sw = run.swept;
  if (made.has(sw)) return made.get(sw)!;
  const f = flagsOf(run);
  let out: Tunnels | null = null;
  if (f.under.some(u => u)) out = new Tunnels(sw.n, sw.P, sw.T, sw.piece, classify(sw.n, sw.P, f.under, f.cover, !run.ended), f.cover);
  made.set(sw, out);
  return out;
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
function dig(t: Terrain, geom: PieceGeom, at: Pose): Dug | null {
  const c = Math.cos(at.yaw), s = Math.sin(at.yaw), S = geom.samples, m = S.length - 1;
  const P = new Float32Array(3 * m), under = new Uint8Array(m), cover = new Float32Array(m);
  for (let k = 0; k < m; k++) { const p = S[k + 1]; P[3 * k] = at.x + p.x * c - p.z * s; P[3 * k + 1] = at.y + p.y; P[3 * k + 2] = at.z + p.x * s + p.z * c; }
  // The highest ground (or water) under the piece, as Run.groundUnder has it for plain track (no room balls): the joint's too.
  let any = false, floor = Math.max(t.water, t.highest(at.x, at.z, RW));
  for (let k = 0; k < m; k++) {
    const x = P[3 * k], y = P[3 * k + 1], z = P[3 * k + 2], hi = t.highest(x, z, RW), bottom = y - RW;
    if (hi > floor) floor = hi;
    if (!(hi + GROUND_CLEAR > bottom)) { if (bottom < t.water + GROUND_CLEAR) return null; continue; }
    // In the ground: the ground over its top, the middle and a little to each side.
    const a = S[Math.max(1, k)], b = S[Math.min(m, k + 2)], tx = (b.x - a.x) * c - (b.z - a.z) * s, tz = (b.x - a.x) * s + (b.z - a.z) * c;
    const l = Math.hypot(tx, tz) || 1, sx = (-tz / l) * TUNNEL.probe, sz = (tx / l) * TUNNEL.probe;
    const cv = Math.min(t.height(x, z), t.height(x + sx, z + sz), t.height(x - sx, z - sz)) - (y + RW);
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
function digged(t: Terrain, geom: PieceGeom, at: Pose): Dug | null {
  let m = digs.get(t);
  if (!m) digs.set(t, m = new Map());
  const key = `${geom.def.id}:${at.x},${at.y},${at.z},${at.yaw}`;   // exactly: the same spot reached the same way
  let d = m.get(key);
  if (d === undefined) { if (m.size >= DIG_KEEP) m.clear(); d = dig(t, geom, at); m.set(key, d); }
  return d;
}

/** Carrying on in the ground ('low') is a tunnel only while the ground over the piece rises above where the run went in (`wentIn`), or if the piece comes out. */
function lowOk(t: Terrain, d: Dug, wentIn: number): boolean {
  if (!d.under[d.m - 1]) return true;
  let top = -Infinity;
  for (let k = 0; k < d.m; k++) top = Math.max(top, t.highest(d.P[3 * k], d.P[3 * k + 2], RW));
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
function toDaylight(t: Terrain, x: number, y: number, z: number, yaw: number, range: number): number {
  const g = t.grid!, n = g.n, top = y - RW - GROUND_CLEAR, r = range + 3, w = t.water, fx = Math.cos(yaw), fz = Math.sin(yaw);
  const i0 = Math.max(0, Math.ceil((x - r - g.x0) / g.cell)), i1 = Math.min(n - 1, Math.floor((x + r - g.x0) / g.cell));
  const j0 = Math.max(0, Math.ceil((z - r - g.z0) / g.cell)), j1 = Math.min(n - 1, Math.floor((z + r - g.z0) / g.cell));
  let best = Infinity, order = Infinity;
  // Beyond the grid the ground is level at `outer`: as far as the grid's nearest edge.
  const e = g.x0 + (n - 1) * g.cell, f = g.z0 + (n - 1) * g.cell;
  const edge = Math.max(0, Math.min(x - g.x0, e - x, z - g.z0, f - z) - 3);
  if (edge <= range && Math.max(t.outer, w) < top - FALL * edge) best = order = edge;
  for (let j = j0; j <= j1; j++) {
    const dz = g.z0 + j * g.cell - z;
    for (let i = i0; i <= i1; i++) {
      const dx = g.x0 + i * g.cell - x, dd = Math.sqrt(dx * dx + dz * dz), d = Math.max(0, dd - 3);
      if ((d >= best && dd >= order) || d > range) continue;
      // Track in the ground never comes within TUNNEL.pad of the start, so neither does a way out of it (less the 3).
      const px = g.x0 + i * g.cell, pz = g.z0 + j * g.cell;
      if (px * px + pz * pz < PAD_OUT * PAD_OUT) continue;
      const h = g.h[j * n + i], low = h > w ? h : w;
      if (low >= top - FALL * d) continue;
      if (d < best) best = d;
      // For the order only: low ground behind costs a turn first (about TURN for a U-turn), and the track falls on the way.
      const o = dd + (dd > 1e-6 ? TURN * 0.5 * (1 - (dx * fx + dz * fz) / dd) : 0);
      if (o < order && low < top - FALL * o) order = o;
    }
  }
  return best === Infinity ? Infinity : order === Infinity ? best + 2 * TURN : order;
}

/** What the look-ahead keeps per run (its track as now): the track's samples and those in the ground, every other one, hashed by 2-unit cell; and its room balls. */
interface Room { all: Map<number, number[]>; under: Map<number, number[]>; blobs: { x: number; y: number; z: number; r: number }[] }
const rooms = new WeakMap<object, Room>();
const cellKey = (x: number, z: number) => (Math.floor(x / 2) + 4096) * 8192 + (Math.floor(z / 2) + 4096);
function roomOf(run: Run): Room {
  const sw = run.swept;
  let r = rooms.get(sw);
  if (r) return r;
  const f = flagsOf(run), all = new Map<number, number[]>(), under = new Map<number, number[]>();
  const put = (m: Map<number, number[]>, i: number) => { const k = cellKey(sw.P[3 * i], sw.P[3 * i + 2]); let a = m.get(k); if (!a) m.set(k, a = []); a.push(sw.P[3 * i], sw.P[3 * i + 1], sw.P[3 * i + 2]); };
  for (let i = 0; i < sw.n; i += 2) { put(all, i); if (f.under[i]) put(under, i); }
  r = { all, under, blobs: run.occluders };
  rooms.set(sw, r);
  return r;
}
/** Is any point of `m` within `r` of (x, y, z)? */
function nearIn(m: Map<number, number[]>, x: number, y: number, z: number, r: number): boolean {
  const cx = Math.floor(x / 2), cz = Math.floor(z / 2), rr = r * r;
  for (let a = cx - 1; a <= cx + 1; a++) for (let b = cz - 1; b <= cz + 1; b++) {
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

/** For tests and the drawing: the height of the ground drawn under a run with these tunnels (cuttings cut), at x, z. */
export function drawnHeight(tn: Tunnels | null, t: Terrain, x: number, z: number): number {
  if (!tn || !t.grid) return t.height(x, z);
  const g = tn.drawn(t).grid!;
  return gridHeight(g, t.outer, x, z);
}
