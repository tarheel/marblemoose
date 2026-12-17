/*
 * The ridden rollercoaster (see docs/COASTER.md, Part B). The player builds one line: a Coaster
 * station, coaster pieces, and an End station. That path is the coaster's single track. One train
 * of two cars rides it out from the station to the end station, stops, tips its cars, and is
 * hauled back backward, empty and fast, along the same track.
 *
 * Nothing about the train's motion is simulated. Its speed comes from height (a forecast, worked
 * out once when the line is built), and the cars are kinematic bodies placed from a table of
 * distance against time. Each car's floor faces apparent gravity: "up" for the car is the
 * direction of speed squared times curvature (toward the center of the bend) plus gravity
 * (upward), less the part along the track. That one rule banks the turns and turns the car over in
 * the loop.
 *
 * Speeds are q = v*v/g, as in the marble forecast, so the same numbers hold on every world. Times
 * are Earth seconds; every world scales them by the square root of gravity.
 */
import { STD_SLOPE, R, WALL, G0 } from './constants';

/** Per-sample flags a coaster line carries. */
export const FLAG_CHAIN = 1, FLAG_LOOP = 2;

/** Sizes, speeds and timing of the coaster. Lengths in board units; speeds as q = v*v/g; times in Earth seconds. */
export const COASTER = {
  /** Sample spacing of coaster pieces, and of the worked-out track. */
  ds: 0.1,
  gauge: 0.5,          // between the two rails
  base: 0.35,          // from the rails down to the bottom of the spine under them
  /** Room the train takes up for the no-overlap rule: blobs this far along the car's "up" from the rails, of this radius. */
  room: { up: 0.7, r: 1.27 },
  /**
   * One car: the origin is on the rails under the middle of its tub (the car turns about its tub, so marbles are not thrown to
   * one end in a loop). +X forward, +Z right. A tub (five marbles fit on its floor, two, one and two), a seat block in front of it. `len` is the car's length for
   * spacing; it reaches from `tub.x0 - thick` to `seat.x1`. Walls and floor are thick solid boxes: under several g, marbles
   * pressed into a thin wall went through it. Walls taper to `rim` at the top, so no wall top is a shelf; the end walls stand `ends` above the side walls (a marble that
   * bounced forward while loading rolled over the front wall). Over the seat a cowl slopes up from the top of the tub's front wall by `cowl`
   * to the nose, so a marble that bounces over the front wall while loading rolls back into the tub.
   */
  car: { len: 1.7, bogie: 0.6, floor: 0.35, wall: 0.95, thick: 0.2, tub: { x0: -0.5, x1: 0.5, halfWide: 0.6 }, seat: { x1: 1.15, high: 0.4 }, rim: 0.06, ends: 0.3, cowl: 0.15 },
  gap: 0.25,           // between the two cars
  /**
   * The harness: two padded flaps over each tub, hinged along the outer top edges of its side walls. Open, they stand up
   * and out (`open` radians), clear of the station's chute; shut, they meet across the top of the tub. They come down
   * slowly (`down` radians a second on Earth) and stop just above the highest marble (`gap`), so they never squeeze one.
   * At the End station the right-hand flap swings on by `flare` to hang down the outside of the car while it tips.
   */
  bar: { open: 1.75, down: 1.4, up: 3.0, thick: 0.08, gap: 0.03, flare: 2.8 },
  /** The heartline: the car rolls about a line this far above its rails, about where the marbles ride. */
  heart: 0.65,
  /** Station: marble track in (`run`, the last `tube` a clear tube) to a gate; a chute just beyond it (CHUTE); the car's top passes `under` below the chute. */
  station: { run: 3.2, tube: 2.8, under: 0.35, behind: 0.3, after: 2.5 },
  /** End station: brake run before the stop, track past it, and the tray beside it on the right. */
  end: { brakeRun: 5.0, after: 0.4, trayAside: 0.9, trayHalf: 1.6, trayBelow: 1.1, outBelow: 1.4, trayBack: 0.25, trayAhead: 2.4, trayTaper: 2.2, screen: 2.4 },
  /** Pieces. */
  lift: { rise: 6, pitch: 0.8, foot: 2.5, crest: 2.5 },
  drop: { fall: 5, pitch: 0.75, q: 1.0, press: 0.5, pull: 2.5 },
  hill: { rise: 2.5, pitch: 0.7, q: 1.2, press: 0.5, foot: 2.5 },
  turn: 2.2,
  turnRamp: 2.0,       // the bend (and so the banking) comes in and goes out over this distance
  loop: { r: 2.2, drift: 1.8 },
  track: 4,
  /** The forecast. */
  push: { q: 0.9, len: 1.5 },      // a short push out of the station, from a standstill to this q over this distance
  chain: 0.6,                      // the lift hill's chain carries the train at this q
  cap: 10,                         // global speed cap (trim brakes)
  qMin: 0.4,                       // the least q coasting anywhere: crests are passed with this margin
  floor: 0.35,                     // the least apparent gravity (in g) anywhere the train coasts
  floorCap: 0.45,                  // trim brakes keep it above this, a margin over `floor`
  loopTop: 1.5,                    // over a loop's top, v*v/r is at least this many g
  mu: 0.012,                       // rolling loss: q falls by 2 * mu * (apparent gravity) per unit
  trim: 0.8, brake: 0.4,           // braking (in g): trim brakes anywhere, the gentle brakes into the end station
  /** The cycle. */
  wait: 2.5,                       // seconds the train takes to creep one car length in the station (an empty train, run by tests, leaves after just that)
  stop: 0.5,                       // seconds stopped at the end station before tipping
  tip: { from: 0, up: 1.6, hold: 1.0, down: 1.0, angle: 2.3 },
  back: { speed: 14, ramp: 0.9 },  // hauled back at this speed, eased in and out over this many seconds
};

/**
 * The station's chute: a straight-sided clear tube (radius `r`, its middle `ahead` beyond the end of the marble track in,
 * `long` deep, its rim `below` the bottom of the track, with a wall `stop` high above the rim all round except where the
 * track comes in: taller than the clear tube at the end of the track, so a fast marble cannot fly over it). As wide as the track:
 * a crowd pushed up the sides of the track rolls off its end off the middle line, and the railway's narrower chute
 * (HOPPER) let those fall beside it. Straight sides, so nothing can arch across it.
 */
export const CHUTE = { r: 0.5, ahead: 0.45, long: 0.9, stop: 1.4, below: 0.05 };

/** Half the train's length, and the distance between the two cars' middles. */
export const PITCH = COASTER.car.len + COASTER.gap;
export const HALF_TRAIN = PITCH / 2 + Math.max(COASTER.car.seat.x1, COASTER.car.thick - COASTER.car.tub.x0);

/**
 * Each station's platform, on the left of the track (lengths across from the middle of the rails, heights above the
 * rails): its deck from `inner` to `outer` out, `top` high, on legs to the ground; a roof on posts along the back
 * (`back` out), sloping from `roof` at the `eave` up 0.35 to the back; the Coaster station has a sign on its roof.
 * `span(first)` is how far the platform reaches behind and ahead of where the train's middle stands (the Coaster station's
 * dispatch place, or the End station's stop). Drawn in coaster3d.ts; `stationRoom` in pieces.ts gives it room.
 */
export const PLATFORM = {
  inner: 1.0, outer: 2.5, top: 0.28, roof: 2.95, eave: 1.5, back: 2.7, pitch: 0.35, sign: { up: 0.97, out: 2.2, wide: 2.6, high: 0.65 },
  span: (first: boolean): [number, number] => (first ? [-PITCH - HALF_TRAIN - 0.25, HALF_TRAIN + 0.25] : [-HALF_TRAIN - 0.3, HALF_TRAIN + 0.3]),
};

/** The station, worked out in its own frame (+X along the line, entry at the origin). */
export function stationLayout() {
  const S = COASTER.station, C = COASTER.car, H = CHUTE;
  const gateX = S.run, gateY = -STD_SLOPE * S.run;
  const load = gateX + H.ahead;                                     // the middle of the chute: where a tub is filled
  const chuteBottom = gateY - (R + WALL) - H.below - H.long;
  const railY = chuteBottom - S.under - (C.floor + C.wall);
  const tubMid = (C.tub.x0 + C.tub.x1) / 2;
  const dispatch = load - tubMid + PITCH / 2;                      // train's middle when the rear car's tub is under the chute
  const railStart = dispatch - PITCH - HALF_TRAIN - S.behind;      // room for step 3: first the front car is filled, then the train creeps one car
  const railEnd = dispatch + COASTER.push.len + S.after;
  return { gateX, gateY, load, chuteBottom, railY, dispatch, railStart, railEnd, sDispatch: dispatch - railStart };
}

/** The end station in its own frame: rails from x = 0; where the train's middle stops; where the tray and the marble track out are. */
export function endLayout() {
  const E = COASTER.end;
  const stop = E.brakeRun, railEnd = stop + HALF_TRAIN + E.after;
  const tray0 = stop - HALF_TRAIN - E.trayBack, tray1 = stop + HALF_TRAIN + E.trayAhead;
  return { stop, railEnd, tray0, tray1, aside: E.trayAside, fromEnd: railEnd - stop };
}

type V = { x: number; y: number; z: number };
type Q = { x: number; y: number; z: number; w: number };

/** A turn as a quaternion, from the vehicle's forward (+X), up (+Y) and right (+Z) directions. */
export function basisQuat(f: V, u: V, r: V): Q {
  const m00 = f.x, m10 = f.y, m20 = f.z, m01 = u.x, m11 = u.y, m21 = u.z, m02 = r.x, m12 = r.y, m22 = r.z;
  const tr = m00 + m11 + m22;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); return { w: 0.25 / s, x: (m21 - m12) * s, y: (m02 - m20) * s, z: (m10 - m01) * s }; }
  if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); return { w: (m21 - m12) / s, x: 0.25 * s, y: (m01 + m10) / s, z: (m02 + m20) / s }; }
  if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); return { w: (m02 - m20) / s, x: (m01 + m10) / s, y: 0.25 * s, z: (m12 + m21) / s }; }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11); return { w: (m10 - m01) / s, x: (m02 + m20) / s, y: (m12 + m21) / s, z: 0.25 * s };
}

/** What a forecast found wrong with a line, if anything. */
export interface Problem { what: 'stall' | 'slow' | 'light' | 'loop'; s: number; value: number }

/** Points resampled evenly by distance, about `ds` apart; each new point's flags, and the index of the nearest old point. */
function resample(pts: ArrayLike<number>, flags: ArrayLike<number>, ds: number) {
  const m = pts.length / 3, cum = [0];
  for (let i = 1; i < m; i++) cum.push(cum[i - 1] + Math.hypot(pts[3 * i] - pts[3 * i - 3], pts[3 * i + 1] - pts[3 * i - 2], pts[3 * i + 2] - pts[3 * i - 1]));
  const L = cum[m - 1], n = Math.max(2, Math.round(L / ds) + 1);
  const P = new Float64Array(3 * n), F = new Uint8Array(n), src = new Int32Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = Math.min(L, (i * L) / (n - 1));
    while (j < m - 2 && cum[j + 1] < s) j++;
    const w = cum[j + 1] > cum[j] ? (s - cum[j]) / (cum[j + 1] - cum[j]) : 0;
    for (let k = 0; k < 3; k++) P[3 * i + k] = pts[3 * j + k] + (pts[3 * j + 3 + k] - pts[3 * j + k]) * w;
    src[i] = Math.min(m - 1, w > 0.5 ? j + 1 : j); F[i] = flags[src[i]] ?? 0;
  }
  return { P, F, src, n, ds: L / (n - 1) };
}

/** Tangents and curvature along evenly spaced points, from points two samples either side. */
function frames(P: Float64Array, n: number, ds: number) {
  const T = new Float64Array(3 * n), K = new Float64Array(3 * n), cl = (i: number) => Math.min(n - 1, Math.max(0, i));
  for (let i = 0; i < n; i++) {
    const a = cl(i - 2), b = cl(i + 2);
    let tx = P[3 * b] - P[3 * a], ty = P[3 * b + 1] - P[3 * a + 1], tz = P[3 * b + 2] - P[3 * a + 2];
    const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
    T[3 * i] = tx; T[3 * i + 1] = ty; T[3 * i + 2] = tz;
  }
  for (let i = 0; i < n; i++) {
    const a = cl(i - 2), b = cl(i + 2), span = (b - a) * ds || 1;
    let kx = (T[3 * b] - T[3 * a]) / span, ky = (T[3 * b + 1] - T[3 * a + 1]) / span, kz = (T[3 * b + 2] - T[3 * a + 2]) / span;
    const along = kx * T[3 * i] + ky * T[3 * i + 1] + kz * T[3 * i + 2];
    kx -= along * T[3 * i]; ky -= along * T[3 * i + 1]; kz -= along * T[3 * i + 2];
    K[3 * i] = kx; K[3 * i + 1] = ky; K[3 * i + 2] = kz;
  }
  return { T, K };
}

/**
 * A coaster line worked out: the track resampled evenly, its frames, the speed forecast, the
 * car's "up" everywhere, and (for a finished line) the timetable from leaving the station to
 * stopping at the end station.
 */
export class CoasterTrack {
  readonly ds: number = COASTER.ds;
  readonly n: number;
  readonly length: number;
  /** Where the train's middle waits in the station, and where it stops at the end station (the end of an unfinished line). */
  readonly s0: number;
  readonly s1: number;
  readonly finished: boolean;
  readonly P: Float64Array;
  readonly T: Float64Array;
  readonly K: Float64Array;
  /** The car's up, smoothed. */
  readonly U: Float64Array;
  readonly flags: Uint8Array;
  /** For each sample, the index of the nearest of the points the track was made from (so the piece it belongs to can be found). */
  readonly src: Int32Array;
  /** Forecast speed (q), the trim-brake limit on it, and apparent gravity (g) felt in the car. */
  readonly q: Float64Array;
  readonly qmax: Float64Array;
  readonly felt: Float64Array;
  /** Earth seconds from leaving the station, at each sample from s0 to s1 (NaN elsewhere). */
  readonly time: Float64Array;
  /** Seconds from leaving the station to stopping at the end. */
  readonly duration: number;
  readonly problems: Problem[] = [];

  constructor(pts: number[], flags: number[], finished: boolean, sDispatch: number, stopFromEnd: number) {
    const C = COASTER;
    // The rails as drawn, resampled evenly by distance, with their tangents and curvature.
    const drawn = resample(pts, flags, this.ds), f0 = frames(drawn.P, drawn.n, drawn.ds);
    // The heartline: where the marbles ride, `heart` above the rails as drawn, measured across the track and upward (in a
    // loop, toward its middle). Everything below (the forecast, the car's up, the timetable) is worked out along it, and the
    // car rolls about it, so marbles are not swung sideways as the car banks. The rails then sit `heart` below it, along the
    // car's own up: on level, straight track exactly where they were drawn; in a banked turn they swing out under it.
    const H: number[] = [];
    for (let i = 0; i < drawn.n; i++) {
      const T0 = f0.T, K0 = f0.K, ty = T0[3 * i + 1], kl = Math.hypot(K0[3 * i], K0[3 * i + 1], K0[3 * i + 2]);
      let x = -ty * T0[3 * i], y = 1 - ty * ty, z = -ty * T0[3 * i + 2];
      if (drawn.F[i] & FLAG_LOOP && kl > 0.2) { x = K0[3 * i]; y = K0[3 * i + 1]; z = K0[3 * i + 2]; }
      const l = Math.hypot(x, y, z) || 1;
      H.push(drawn.P[3 * i] + (C.heart * x) / l, drawn.P[3 * i + 1] + (C.heart * y) / l, drawn.P[3 * i + 2] + (C.heart * z) / l);
    }
    const hl = resample(H, Array.from(drawn.F), this.ds), n = hl.n, realDs = hl.ds;
    this.n = n; this.length = (n - 1) * realDs; this.finished = finished; this.ds = realDs;
    const P = (this.P = hl.P), F = (this.flags = hl.F), src = (this.src = new Int32Array(n));
    for (let i = 0; i < n; i++) src[i] = drawn.src[hl.src[i]];
    const { T, K } = frames(P, n, realDs);
    this.T = T; this.K = K;
    const cl = (i: number) => Math.min(n - 1, Math.max(0, i));
    // Gravity's part across the track (as "up", in g), and apparent gravity for a speed q.
    const gp = (i: number) => { const ty = T[3 * i + 1]; return { x: -ty * T[3 * i], y: 1 - ty * ty, z: -ty * T[3 * i + 2] }; };
    const feel = (i: number, q: number) => { const g = gp(i); return Math.hypot(q * K[3 * i] + g.x, q * K[3 * i + 1] + g.y, q * K[3 * i + 2] + g.z); };

    this.s0 = Math.min(sDispatch, this.length);
    this.s1 = finished ? Math.max(this.s0, this.length - stopFromEnd) : this.length;
    const i0 = Math.round(this.s0 / realDs), i1 = Math.round(this.s1 / realDs);

    // The limit on speed: the global cap, and over each crest the most that keeps apparent gravity above `floorCap`.
    const qmax = (this.qmax = new Float64Array(n).fill(C.cap));
    for (let i = 0; i < n; i++) {
      if (F[i] & FLAG_LOOP) continue;         // in a loop, faster is always firmer
      const g = gp(i), a = K[3 * i] ** 2 + K[3 * i + 1] ** 2 + K[3 * i + 2] ** 2, b = 2 * (K[3 * i] * g.x + K[3 * i + 1] * g.y + K[3 * i + 2] * g.z);
      const c = g.x * g.x + g.y * g.y + g.z * g.z - C.floorCap * C.floorCap;
      if (b >= 0 || a < 1e-9) continue;
      const disc = b * b - 4 * a * c;
      if (disc < 0) continue;
      qmax[i] = Math.min(qmax[i], Math.max(0, (-b - Math.sqrt(disc)) / (2 * a)));
    }
    if (finished) for (let i = i1; i < n; i++) qmax[i] = 0;
    // Brakes need room: work the limit backward, allowing for gravity on the way.
    const brakeFrom = this.s1 - COASTER.end.brakeRun;
    for (let i = n - 2; i >= 0; i--) {
      const B = finished && i * realDs >= brakeFrom ? C.brake : C.trim;
      qmax[i] = Math.max(0, Math.min(qmax[i], qmax[i + 1] + 2 * (P[3 * i + 4] - P[3 * i + 1]) + 2 * B * realDs));
    }
    // Forward: energy, with rolling loss; the push out of the station; the chain; the brakes.
    const q = (this.q = new Float64Array(n)), felt = (this.felt = new Float64Array(n));
    for (let i = 0; i < n; i++) felt[i] = feel(i, 0);
    let stalled = false;
    for (let i = i0; i < (finished ? i1 : n - 1); i++) {
      felt[i] = feel(i, q[i]);
      let next = q[i] - 2 * (P[3 * i + 4] - P[3 * i + 1]) - 2 * C.mu * felt[i] * realDs;
      const s = (i + 1) * realDs - this.s0;
      if (s <= C.push.len + 1e-9) next = Math.max(next, (C.push.q * s) / C.push.len);
      if (F[i + 1] & FLAG_CHAIN) next = Math.max(next, C.chain);
      next = Math.min(next, qmax[i + 1]);
      if (next <= 0 && !(finished && i + 1 >= i1)) { stalled = true; this.problems.push({ what: 'stall', s: (i + 1) * realDs, value: next }); break; }
      q[i + 1] = Math.max(0, next);
    }
    if (finished && i1 < n) felt[i1] = feel(i1, 0);
    // What the rules check.
    if (!stalled) {
      const from = i0 + Math.ceil(C.push.len / realDs), to = finished ? i1 : n - 1;
      for (let i = from; i <= to; i++) {
        if (q[i] < C.qMin && qmax[i] >= C.qMin) { this.problems.push({ what: 'slow', s: i * realDs, value: q[i] }); break; }
      }
      for (let i = i0; i <= to; i++) if (felt[i] < C.floor) { this.problems.push({ what: 'light', s: i * realDs, value: felt[i] }); break; }
      // Over the top of each loop, v*v/r must be at least `loopTop` g.
      for (let i = 0; i < n; i++) {
        if (!(F[i] & FLAG_LOOP) || (i > 0 && F[i - 1] & FLAG_LOOP)) continue;
        let e = i, top = i;
        while (e + 1 < n && F[e + 1] & FLAG_LOOP) { e++; if (P[3 * e + 1] > P[3 * top + 1]) top = e; }
        if (top > to) continue;
        const k = Math.hypot(K[3 * top], K[3 * top + 1], K[3 * top + 2]);
        if (q[top] * k < C.loopTop) this.problems.push({ what: 'loop', s: top * realDs, value: q[top] * k });
        i = e;
      }
    }
    // The car's up: apparent gravity's direction, smoothed along the track.
    const raw = new Float64Array(3 * n), U = (this.U = new Float64Array(3 * n));
    let px = 0, py = 1, pz = 0;
    for (let i = 0; i < n; i++) {
      const g = gp(i), qq = q[i];
      let x = qq * K[3 * i] + g.x, y = qq * K[3 * i + 1] + g.y, z = qq * K[3 * i + 2] + g.z;
      const l = Math.hypot(x, y, z);
      if (l < 1e-3) { x = px; y = py; z = pz; } else { x /= l; y /= l; z /= l; }
      raw[3 * i] = px = x; raw[3 * i + 1] = py = y; raw[3 * i + 2] = pz = z;
    }
    const W = Math.max(1, Math.round(0.4 / realDs));
    for (let i = 0; i < n; i++) {
      let x = 0, y = 0, z = 0;
      for (let k = -W; k <= W; k++) { const j2 = cl(i + k), w = 1 - Math.abs(k) / (W + 1); x += raw[3 * j2] * w; y += raw[3 * j2 + 1] * w; z += raw[3 * j2 + 2] * w; }
      const along = x * T[3 * i] + y * T[3 * i + 1] + z * T[3 * i + 2];
      x -= along * T[3 * i]; y -= along * T[3 * i + 1]; z -= along * T[3 * i + 2];
      const l = Math.hypot(x, y, z) || 1;
      U[3 * i] = x / l; U[3 * i + 1] = y / l; U[3 * i + 2] = z / l;
    }
    // The timetable.
    const time = (this.time = new Float64Array(n).fill(NaN));
    let dur = 0;
    if (finished && !stalled) {
      time[i0] = 0;
      for (let i = i0; i < i1; i++) {
        const va = Math.sqrt(q[i] * G0), vb = Math.sqrt(q[i + 1] * G0);
        time[i + 1] = time[i] + (2 * realDs) / Math.max(1e-6, va + vb);
      }
      dur = time[i1];
    }
    this.duration = dur;
  }

  /** The line can be ridden as forecast. */
  get ok(): boolean { return this.problems.length === 0; }

  private idx(s: number): [number, number] {
    const f = Math.min(this.n - 1, Math.max(0, s / this.ds)), i = Math.min(this.n - 2, Math.floor(f));
    return [i, f - i];
  }
  /** The middle of the rails at `s`: where a car whose middle is there sits (`heart` below the heartline, along the car's up). */
  railAt(s: number): V { const p = this.carPose(s); return { x: p.x, y: p.y, z: p.z }; }
  /** A point `s` along the heartline. */
  at(s: number): V {
    const [i, w] = this.idx(s), P = this.P;
    return { x: P[3 * i] + (P[3 * i + 3] - P[3 * i]) * w, y: P[3 * i + 1] + (P[3 * i + 4] - P[3 * i + 1]) * w, z: P[3 * i + 2] + (P[3 * i + 5] - P[3 * i + 2]) * w };
  }
  /** The car's up at `s`. */
  upAt(s: number): V {
    const [i, w] = this.idx(s), U = this.U;
    const x = U[3 * i] + (U[3 * i + 3] - U[3 * i]) * w, y = U[3 * i + 1] + (U[3 * i + 4] - U[3 * i + 1]) * w, z = U[3 * i + 2] + (U[3 * i + 5] - U[3 * i + 2]) * w;
    const l = Math.hypot(x, y, z) || 1;
    return { x: x / l, y: y / l, z: z / l };
  }
  /** Forecast q at `s`. */
  qAt(s: number): number { const [i, w] = this.idx(s); return this.q[i] + (this.q[i + 1] - this.q[i]) * w; }
  /** Where the train's middle is `t` Earth seconds after leaving the station. */
  sAt(t: number): number {
    if (!this.finished || this.duration <= 0) return this.s0;
    if (t <= 0) return this.s0;
    if (t >= this.duration) return this.s1;
    const i0 = Math.round(this.s0 / this.ds), i1 = Math.round(this.s1 / this.ds), tm = this.time;
    let lo = i0, hi = i1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tm[m] <= t) lo = m; else hi = m; }
    // Within a sample the speed changes evenly with time (constant acceleration), so speed has no steps.
    const va = Math.sqrt(this.q[lo] * G0), vb = Math.sqrt(this.q[hi] * G0), span = tm[hi] - tm[lo] || 1, u = t - tm[lo];
    const d = va * u + ((vb - va) / span) * u * u / 2;
    return lo * this.ds + Math.min(this.ds, Math.max(0, d));
  }
  /** Where a car whose middle is `s` along sits: its middle on the rails, and its turn. */
  carPose(s: number): { x: number; y: number; z: number; q: Q; up: V; fwd: V } {
    const b = COASTER.car.bogie, A = this.at(s + b), B = this.at(s - b), h = COASTER.heart;
    let f = { x: A.x - B.x, y: A.y - B.y, z: A.z - B.z };
    const fl = Math.hypot(f.x, f.y, f.z) || 1; f = { x: f.x / fl, y: f.y / fl, z: f.z / fl };
    let u = this.upAt(s);
    const d = u.x * f.x + u.y * f.y + u.z * f.z;
    u = { x: u.x - d * f.x, y: u.y - d * f.y, z: u.z - d * f.z };
    const ul = Math.hypot(u.x, u.y, u.z) || 1; u = { x: u.x / ul, y: u.y / ul, z: u.z / ul };
    const r = { x: f.y * u.z - f.z * u.y, y: f.z * u.x - f.x * u.z, z: f.x * u.y - f.y * u.x };
    return { x: (A.x + B.x) / 2 - h * u.x, y: (A.y + B.y) / 2 - h * u.y, z: (A.z + B.z) / 2 - h * u.z, q: basisQuat(f, u, r), up: u, fwd: f };
  }
}

/** A coaster line's track worked out from its points: where the train waits and stops come from the stations' layouts. */
export function coasterTrack(pts: number[], flags: number[], finished: boolean): CoasterTrack {
  return new CoasterTrack(pts, flags, finished, stationLayout().sDispatch, endLayout().fromEnd);
}
