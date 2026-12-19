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
import type { PieceGeom } from './pieces';
import { R, WALL, GROUND_CLEAR } from './constants';
import { Terrain, gridTerrain, gridHeight, REACH, CELL } from './terrain';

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

/**
 * The fitting rule's hook (Run.check): a plain track piece refused by the height rule (`why`, 'hill', or 'low' while
 * the run is already in the ground) fits after all if it can go through the ground: on shaped ground; never below the
 * water level within TUNNEL.water of water, nor near the start, nor deeper than TUNNEL.deepest; its tunnels clear of
 * other tunnels (the usual room rule still follows in Run.check). No entry is refused for its angle: the ground is cut
 * open (a cutting) until there is TUNNEL.cover over the track, and the portal is a square cut face there (see TUNNELS.md).
 */
export function bores(run: Run, id: string, geom: PieceGeom, at: Pose, why: string): boolean {
  const t = run.terrain;
  if (!boring(t) || !TUNNEL_PIECES.has(id) || run.onLine || (why !== 'hill' && why !== 'low')) return false;
  const prev = flagsOf(run), sw = run.swept, n0 = sw.n;
  if (why === 'low' && !(n0 > 0 && prev.under[n0 - 1])) return false;
  // The piece's samples in the world (its first is the joint, already the run's last).
  const c = Math.cos(at.yaw), s = Math.sin(at.yaw), S = geom.samples, m = S.length - 1;
  const P = new Float32Array(3 * m), under = new Uint8Array(m), cover = new Float32Array(m);
  for (let k = 0; k < m; k++) { const p = S[k + 1]; P[3 * k] = at.x + p.x * c - p.z * s; P[3 * k + 1] = at.y + p.y; P[3 * k + 2] = at.z + p.x * s + p.z * c; }
  let any = false;
  for (let k = 0; k < m; k++) {
    const a = S[Math.max(1, k)], b = S[Math.min(m, k + 2)], tx = (b.x - a.x) * c - (b.z - a.z) * s, tz = (b.x - a.x) * s + (b.z - a.z) * c;
    const x = P[3 * k], y = P[3 * k + 1], z = P[3 * k + 2], q = probe(t, x, y, z, tx, tz), bottom = y - RW;
    under[k] = q.under ? 1 : 0; cover[k] = q.cover;
    if (!q.under) { if (bottom < t.water + GROUND_CLEAR) return false; continue; }
    any = true;
    if (q.cover > TUNNEL.deepest) return false;
    if (x * x + z * z < TUNNEL.pad * TUNNEL.pad) return false;
    if (bottom - TUNNEL.floor < t.water && waterNear(t, x, z, TUNNEL.water)) return false;
  }
  if (!any) return false;
  // The stretch of the run in the ground that the piece carries on (from `from`), if any.
  let from = n0;
  while (from > 0 && prev.under[from - 1]) from--;
  // Carrying on in the ground ('low': the ground ahead is not higher than where the piece starts) is a tunnel only while
  // the ground over the piece rises above where the run went in, or if the piece comes out: else it is a run gone too low.
  if (why === 'low' && under[m - 1]) {
    let top = -Infinity;
    for (let k = 0; k < m; k++) top = Math.max(top, t.highest(P[3 * k], P[3 * k + 2], RW));
    if (top <= Math.max(t.height(sw.P[3 * from], sw.P[3 * from + 2]), t.water) + HILL_RISE) return false;
  }
  // Tunnels (and cuttings) clear of the run's others, apart from the stretch right behind the joint.
  for (let k = 0; k < m; k++) {
    if (!under[k]) continue;
    for (let i = 0; i < n0 - 10; i += 2) {
      if (!prev.under[i]) continue;
      const dx = P[3 * k] - sw.P[3 * i], dy = P[3 * k + 1] - sw.P[3 * i + 1], dz = P[3 * k + 2] - sw.P[3 * i + 2];
      if (dx * dx + dy * dy + dz * dz < TUNNEL.apart * TUNNEL.apart) return false;
    }
  }
  return true;
}

/** For tests and the drawing: the height of the ground drawn under a run with these tunnels (cuttings cut), at x, z. */
export function drawnHeight(tn: Tunnels | null, t: Terrain, x: number, z: number): number {
  if (!tn || !t.grid) return t.height(x, z);
  const g = tn.drawn(t).grid!;
  return gridHeight(g, t.outer, x, z);
}
