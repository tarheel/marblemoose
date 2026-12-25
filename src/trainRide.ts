/*
 * The ride view on a railway train: just above and behind the back of the wagon the followed marble rides in, looking
 * ahead along the rails over the marbles, the wagon's front edge and the engine. Placed from the rails, not from the
 * wagon, so it does not shake or tip with it. Read only (nothing here touches the physics) and no three.js, so it can be
 * tested in Node. The coaster's is `rideEye` (coasterRide.ts).
 */
import { TRAIN, type Trains } from './core/machines';
import type { Loop } from './core/rails';
import type { RideEye } from './coasterRide';

/**
 * `above` the rails, `behind` the wagon's middle; it looks at the rails `ahead` of the wagon's middle, `aim` above them (below: the view tips down a little),
 * and partly (`straight`) straight along the wagon, so a turnaround loop does not swing it round at once. It rises by
 * `lift` over the last `rise` units before the far station's stop, so the wagon tips clear under it, and comes down over
 * as much after it. It begins once the train is `out` of the first station's stop, clear of the chute.
 */
export const TRAIN_RIDE = { above: 1.7, behind: 1.0, ahead: 7, aim: -0.8, straight: 1, lift: 0.9, rise: 3, out: 1.6 };

type P = { x: number; y: number; z: number };
const A: P = { x: 0, y: 0, z: 0 }, B: P = { x: 0, y: 0, z: 0 }, C: P = { x: 0, y: 0, z: 0 }, D: P = { x: 0, y: 0, z: 0 };
/** `loop.at(s)` without making a new object. */
export function along(loop: Loop, s: number, o: P): P {
  const L = loop.length, n = loop.pts.length / 3, p = loop.pts, cum = loop.cum;
  s = ((s % L) + L) % L;
  let lo = 0, hi = n;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
  const a = 3 * lo, b = 3 * ((lo + 1) % n), w = (s - cum[lo]) / (cum[lo + 1] - cum[lo] || 1);
  o.x = p[a] + (p[b] - p[a]) * w; o.y = p[a + 1] + (p[b + 1] - p[a + 1]) * w; o.z = p[a + 2] + (p[b + 2] - p[a + 2]) * w;
  return o;
}

/** Which train's wagon the point (a riding marble) is in, or -1. */
export function trainAt(tr: Trains, p: P): number {
  let best = -1, bd = 1.5;                  // half a wagon and its height; the other track is 1.6 away
  for (let k = 0; k < tr.count; k++) {
    if (tr.wreck.has(2 * k + 1)) continue;         // off the line
    along(tr.loop, tr.carAt(k).s, A);
    const d = Math.hypot(A.x - p.x, A.y + 0.6 - p.y, A.z - p.z);
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}

/** The ride view on train `k`. False until it has pulled out from under the first station's chute (watched from outside, as marbles drop in), or if it cannot be worked out. */
export function trainEye(tr: Trains, k: number, o: RideEye): boolean {
  const T = TRAIN_RIDE, loop = tr.loop, L = loop.length, s = tr.carAt(k).s, h = TRAIN.car / 2 - TRAIN.wheelbase;
  if ((((s - loop.cum[tr.spec.stops[0]]) % L) + L) % L < T.out) return false;
  // How far to the far station's stop, the shorter way round.
  let d = Math.abs(s - loop.cum[tr.spec.stops[1]]) % L; d = Math.min(d, L - d);
  const u = Math.max(0, 1 - d / T.rise), up = T.above + T.lift * u * u * (3 - 2 * u);
  // Between the rails under two wheels, as the wagon sits: smooth over the track's points.
  along(loop, s - T.behind + h, A); along(loop, s - T.behind - h, B);
  o.eye[0] = (A.x + B.x) / 2; o.eye[1] = (A.y + B.y) / 2 + up; o.eye[2] = (A.z + B.z) / 2;
  along(loop, s + T.ahead + h, C); along(loop, s + T.ahead - h, D);
  let ax = (C.x + D.x) / 2 - o.eye[0], ay = (C.y + D.y) / 2 + T.aim - o.eye[1], az = (C.z + D.z) / 2 - o.eye[2];
  const al = Math.hypot(ax, ay, az) || 1;
  const fx = A.x - B.x, fy = A.y - B.y, fz = A.z - B.z, fl = Math.hypot(fx, fy, fz) || 1;
  ax = ax / al + (fx / fl) * T.straight; ay = ay / al + (fy / fl) * T.straight; az = az / al + (fz / fl) * T.straight;
  o.look[0] = o.eye[0] + ax * 5; o.look[1] = o.eye[1] + ay * 5; o.look[2] = o.eye[2] + az * 5;
  o.up[0] = 0; o.up[1] = 1; o.up[2] = 0;    // a train does not lean: level all the way
  return Number.isFinite(o.eye[0] + o.eye[1] + o.eye[2] + ax + ay + az);
}
