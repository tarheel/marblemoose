/**
 * Where Marblebot stands (bot3d.ts): a spot beside a point of the run with the whole robot clear of every piece, its lift
 * included, and out of the camera's view of the Finish where it can be (owner, 2026-12-24: its head went through the
 * track; the young-player test: after a race it stood in front of the Finish and hid the marbles). Pure, so it is tested
 * (test/botSpot.test.ts).
 *
 * The robot and its lift are taken as an upright column: nothing built may be nearer, sideways, than the column's
 * radius plus the track's half width (or a mechanism's own size), at any height, since track overhead has supports
 * coming down and track underneath would show through the lift.
 */
export interface Pt { x: number; y: number; z: number }
export interface Room {
  /** Points along the run's track, flat: x, y, z, x, y, z... */
  track: ArrayLike<number>;
  /** Mechanisms' and the finish tub's room (the run's blobs). */
  blobs: readonly { x: number; z: number; r: number }[];
}

/** The robot's (and its lift's) radius, with a little to spare; the track's half width, rails and supports included. */
export const BOT_R = 1.5, TRACK_HALF = 1.1;
/** Rings of spots tried round the point: distances and how many spots on each. */
const RINGS = [3.5, 5, 6.5, 8.5, 11, 14, 18], ON_RING = 16;

/** How near (sideways) the closest thing built is to (x, z), less what each thing needs: under 0 means in the way. */
export function clearance(room: Room, x: number, z: number): number {
  let best = Infinity;
  const t = room.track;
  for (let k = 0; k < t.length; k += 3) {
    const d = Math.hypot(t[k] - x, t[k + 2] - z) - TRACK_HALF - BOT_R;
    if (d < best) best = d;
  }
  for (const b of room.blobs) {
    const d = Math.hypot(b.x - x, b.z - z) - b.r - BOT_R;
    if (d < best) best = d;
  }
  return best;
}

/** Is `p` (the robot's middle) within `r` of the line from the camera `eye` to `target`, and between them? */
export function blocksView(p: Pt, eye: Pt, target: Pt, r = 3): boolean {
  const ex = target.x - eye.x, ey = target.y - eye.y, ez = target.z - eye.z, len2 = ex * ex + ey * ey + ez * ez;
  if (len2 < 1e-6) return false;
  const u = ((p.x - eye.x) * ex + (p.y - eye.y) * ey + (p.z - eye.z) * ez) / len2;
  if (u <= 0 || u >= 0.97) return false;
  return Math.hypot(eye.x + ex * u - p.x, eye.y + ey * u - p.y, eye.z + ez * u - p.z) < r;
}

/**
 * The best spot round `at` (a point of the run, `yaw` its way forward): clear of everything built (see `clearance`),
 * nearest first, not nearer the camera than the point, and not between the camera and the Finish. `ground(x, z)` is the
 * ground's height and `lift(g)` how high its lift takes it standing on ground `g` (the robot's middle is about 2.5 above).
 * If no spot round it is clear, the one with the most room.
 */
export function standSpot(room: Room, at: Pt & { yaw: number }, ground: (x: number, z: number) => number, lift: (g: number) => number,
  eye?: Pt, finish?: Pt | null): { x: number; z: number; lift: number; clear: boolean } {
  let best: { x: number; z: number; lift: number; clear: boolean } | null = null, score = -Infinity;
  let roomy = { x: at.x, z: at.z, lift: 0, clear: false }, most = -Infinity;
  const eyeTo = eye ? Math.hypot(eye.x - at.x, eye.z - at.z) : 0;
  for (const d of RINGS) {
    for (let i = 0; i < ON_RING; i++) {
      // Beside the run first (square to its way), then round: the ring's spots start at its sides.
      const a = at.yaw + Math.PI / 2 + (i % 2 ? -1 : 1) * Math.floor((i + 1) / 2) * (2 * Math.PI / ON_RING);
      const x = at.x + Math.cos(a) * d, z = at.z + Math.sin(a) * d;
      const c = clearance(room, x, z), g = ground(x, z), h = lift(g);
      if (c > most) { most = c; roomy = { x, z, lift: h, clear: false }; }
      if (c < 0) continue;
      let s = -d * 0.3 + Math.min(c, 2) * 0.3;
      if (eye && Math.hypot(eye.x - x, eye.z - z) < eyeTo - 1.5) s -= 2.5;
      if (eye && finish && blocksView({ x, y: g + h + 2.5, z }, eye, finish)) s -= 8;
      if (s > score) { score = s; best = { x, z, lift: h, clear: true }; }
    }
  }
  return best ?? roomy;
}
