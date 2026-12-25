/*
 * Railways. The player builds one path: a Station, rail pieces, and a second station. That path
 * is the middle of the line. The game lays two tracks along it, one each side, and joins them at
 * each station with a turnaround loop, so trains go round and round: out on the right-hand
 * track, round the loop in the far station, back on the other track, round the loop in the
 * first station.
 *
 * Inside a station the tracks spread apart to the width of its turnaround loop. Each loop's far
 * end (its apex) is where trains stop: under the hopper in the first station, and over the tray
 * in the far one.
 */

/** Sizes of the railway, in board units. */
export const RAIL = {
  gauge: 0.5,      // between the two rails of one track
  apart: 0.8,      // from the middle of the line to each track, out on the line
  turn: 1.6,       // radius of a station's turnaround loop (so also how far apart the tracks spread there)
  spread: 2.6,     // how long the tracks take to spread from `apart` to `turn`; long enough to keep every curve above radius 1.4
  curve: 2.8,      // radius of the middle of the line on a rail curve (the inside track is then 2.0)
  base: 0.35,      // from the tops of the rails down to the bottom of the ties
  dropA: 2.75,     // the first station's rails run this far below the marble track coming in: room for an engine under the chute
  hopper: 1.75,    // from the start of the first station to its loop's apex: HOPPER.run + HOPPER.ahead (where the chute is), less 0.15, because a
                   // stopped car sits on the chord between its wheels, 0.15 inside the loop's curve, and must be centered under the chute
  dropB: 1.3,      // the marble track leaves the far station this far below its rails
  exitAhead: 2.4,  // and starts again this far beyond the far station's apex: a long, gentle tray, so marbles poured in arrive calmly
  /**
   * A Hill up or Hill down piece: `rise` up or down at no more than `grade` (1 in 4), easing in and out of it over
   * `ease`, with a little level track at each end. Rise = grade * (ease + straight).
   */
  hill: { grade: 0.25, ease: 2, straight: 4, flat: 0.3, rise: 1.5 },
  /** Room a line takes up for the no-overlap rule: both tracks and a train on either, and its height. */
  room: 1.5, lift: 0.5,
};

/**
 * The first station's loading: marbles queue single file in the track against a gate at its end
 * (a single file cannot jam, where a heap in a hopper can). The last `tube` of the `run` into the
 * station is a clear tube, as feeders' queues are, so marbles arriving fast cannot bounce out.
 * When the gate opens they roll off into a chute just ahead, which drops them into the car. The
 * gate, the chute and the door in it are the coaster station's (`SlideGate`, `ChuteDoor`, `stationChute`):
 * a straight-sided tube (radius `r`, its middle `ahead` beyond the track's end, `long` deep, its wall
 * `stop` high), wider than two marbles so none can arch across it. It was 0.3 across before
 * 2026-12-16: then marbles dropped straight onto each other and stood in a column, held up by its walls.
 */
export const HOPPER = { run: 1.6, tube: 1.3, ahead: 0.3, r: 0.5, long: 0.9, stop: 1.4, below: 0.05 };

/**
 * A station's buildings, beside its turnaround loop on the left: a platform along the loop and a
 * station house behind it. In the station's own frame: `u` forward from the middle of the loop,
 * `v` to the right, heights from the rails. The far station is the same, turned so its apex is ahead.
 */
export const STATION = { platform: { v0: -2.15, v1: -3.15, u0: -1.9, u1: 2.6, top: 0.25 }, house: { v0: -3.15, v1: -4.35, u0: -1.3, u1: 1.9, walls: 1.1 } };

export interface P3 { x: number; y: number; z: number }

/**
 * A line: the pieces it spans, and its middle, sampled. `to` is -1 until the far station is built.
 * `kind` says whether it is a railway or the coaster; `flags` (coaster lines) are FLAG_CHAIN and FLAG_LOOP per sample.
 */
export interface Line { kind: 'rail' | 'coaster'; from: number; to: number; center: number[]; piece: number[]; flags: number[] }

/** How far a track is from the middle of the line, `s` along a line of length `len`. */
export function halfWidth(s: number, len: number, closed: boolean): number {
  const f = (u: number) => (u < RAIL.spread ? (1 + Math.cos((Math.PI * Math.max(0, u)) / RAIL.spread)) / 2 : 0);
  return RAIL.apart + (RAIL.turn - RAIL.apart) * (f(s) + (closed ? f(len - s) : 0));
}

/** A track to draw or to run trains on: points, and the piece each point belongs to. */
export interface Track { pts: number[]; piece: number[]; closed: boolean }

/**
 * Lays the tracks of a line. A finished line is one closed loop. A line still being built has
 * the first station's turnaround and two tracks that stop where the building has got to.
 * `stops` (finished lines only) are the apexes of the two loops, as indexes into the points.
 */
export function layTracks(line: Line): { tracks: Track[]; stops: number[] } {
  const c = line.center, n = c.length / 3, closed = line.to >= 0;
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(c[3 * i] - c[3 * i - 3], c[3 * i + 2] - c[3 * i - 1]));
  const len = cum[n - 1];
  // The way the line heads at each sample, and its right-hand side, in plan.
  const T: number[] = [], Rt: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let tx = c[3 * b] - c[3 * a], tz = c[3 * b + 2] - c[3 * a + 2];
    const m = Math.hypot(tx, tz) || 1; tx /= m; tz /= m;
    T.push(tx, tz); Rt.push(-tz, tx);
  }
  const side = (i: number, sign: number): P3 => {
    const w = sign * halfWidth(cum[i], len, closed);
    return { x: c[3 * i] + Rt[2 * i] * w, y: c[3 * i + 1], z: c[3 * i + 2] + Rt[2 * i + 1] * w };
  };
  /**
   * A half circle round the end of the line at sample i, bulging `dir` (-1 behind, +1 ahead), from the
   * left-hand track to the right-hand one (`from` 1) or the other way (`from` -1). 23 points; the apex is the 12th.
   */
  const loop = (i: number, dir: number, from: number): P3[] => {
    const out: P3[] = [], r = RAIL.turn, K = 24;
    for (let k = 1; k < K; k++) {
      const phi = (Math.PI * k) / K, a = -from * r * Math.cos(phi), b = dir * r * Math.sin(phi);
      out.push({ x: c[3 * i] + Rt[2 * i] * a + T[2 * i] * b, y: c[3 * i + 1], z: c[3 * i + 2] + Rt[2 * i + 1] * a + T[2 * i + 1] * b });
    }
    return out;
  };
  const pts: number[] = [], piece: number[] = [], stops: number[] = [];
  const put = (p: P3, pc: number) => { pts.push(p.x, p.y, p.z); piece.push(pc); };
  // Round the first station's loop (left track to right track, behind), out along the right-hand track,
  for (const p of loop(0, -1, 1)) put(p, line.from);
  stops.push(11);
  for (let i = 0; i < n; i++) put(side(i, 1), line.piece[i]);
  if (!closed) {
    // ...and, while the line is unfinished, back from where it has got to on the other track.
    const back: number[] = [], backPiece: number[] = [];
    for (let i = n - 1; i >= 0; i--) { const p = side(i, -1); back.push(p.x, p.y, p.z); backPiece.push(line.piece[i]); }
    // The first station's loop joins the back track's end to the out track's start: draw it as part of the out track.
    const lead = { pts: [] as number[], piece: [] as number[] };
    const p0 = side(0, -1); lead.pts.push(p0.x, p0.y, p0.z); lead.piece.push(line.from);
    return { tracks: [{ pts: [...lead.pts, ...pts], piece: [...lead.piece, ...piece], closed: false }, { pts: back, piece: backPiece, closed: false }], stops: [] };
  }
  // ...round the far station's loop (ahead), and back along the left-hand track.
  const mid = pts.length / 3;
  for (const p of loop(n - 1, 1, -1)) put(p, line.to);
  stops.push(mid + 11);
  for (let i = n - 1; i >= 0; i--) put(side(i, -1), line.piece[i]);
  return { tracks: [{ pts, piece, closed: true }], stops };
}

/** A closed track measured for trains: where each point is along it, and how to find a place on it. */
export class Loop {
  readonly cum: Float64Array;
  readonly length: number;
  constructor(readonly pts: number[]) {
    const n = pts.length / 3;
    this.cum = new Float64Array(n + 1);
    for (let i = 1; i <= n; i++) {
      const a = 3 * (i - 1), b = 3 * (i % n);
      this.cum[i] = this.cum[i - 1] + Math.hypot(pts[b] - pts[a], pts[b + 1] - pts[a + 1], pts[b + 2] - pts[a + 2]);
    }
    this.length = this.cum[n];
  }
  /** The last of its points at or before `s` along the loop (any s; it wraps round). */
  index(s: number): number {
    const L = this.length;
    s = ((s % L) + L) % L;
    let lo = 0, hi = this.pts.length / 3;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.cum[m] <= s) lo = m; else hi = m; }
    return lo;
  }
  /** The point `s` along the loop (any s; it wraps round). */
  at(s: number): P3 {
    const L = this.length, n = this.pts.length / 3;
    s = ((s % L) + L) % L;
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.cum[m] <= s) lo = m; else hi = m; }
    const a = 3 * lo, b = 3 * ((lo + 1) % n), w = (s - this.cum[lo]) / (this.cum[lo + 1] - this.cum[lo] || 1), p = this.pts;
    return { x: p[a] + (p[b] - p[a]) * w, y: p[a + 1] + (p[b + 1] - p[a + 1]) * w, z: p[a + 2] + (p[b + 2] - p[a + 2]) * w };
  }
  /** The tightest bend anywhere on the loop, as a radius, measured over `span` either side. */
  tightest(span = 0.5): number {
    let worst = Infinity;
    for (let s = 0; s < this.length; s += 0.1) {
      const a = this.at(s - span), b = this.at(s), c = this.at(s + span);
      // Radius of the circle through three points.
      const ab = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), bc = Math.hypot(c.x - b.x, c.y - b.y, c.z - b.z), ca = Math.hypot(a.x - c.x, a.y - c.y, a.z - c.z);
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
      const cross = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      if (cross > 1e-9) worst = Math.min(worst, (ab * bc * ca) / (2 * cross));
    }
    return worst;
  }
}
