/**
 * The flying unicorn's flight (drawn by src/candySky3d.ts), as plain numbers so it can be tested in Node: where it is,
 * which way it faces, how it banks and pitches, and what its wings, legs, head and tail do at each moment of a flight.
 *
 * A flight is planned once, when it starts, from where the camera is and where it looks: a gently curved path across
 * the view, some way in front of the camera, from beyond one edge of the picture to beyond the other (so it never pops
 * in or out where it can be seen; it also grows from nothing over its first and last moments, in case the camera
 * turns). Along the path its speed eases up and down; it banks into the curve and pitches with the climb. Its wings
 * beat with a quick downstroke and a slower upstroke on which they fold and sweep back a little; the body heaves up on
 * each downstroke; now and then it glides a few beats with its wings held out, losing a little height. The legs are
 * tucked in a flying gallop that moves with the beat, the tail streams behind and swings with the heave, the head
 * nods a little. Nothing here allocates per frame.
 */

export interface V3 { x: number; y: number; z: number }

/** Flight settings: size, speed (units a second), wing beats a second, how far past the picture's edge it starts and ends. */
export const FLIGHT = {
  scale: 1.6, speed: 9, beat: 1.25, margin: 1.2, pad: 9, grow: 0.7, minSecs: 10, maxSecs: 22,
  /** Wing stroke: share of a beat spent going down, mid angle, half the sweep, and the fold on the way up. */
  down: 0.4, mid: 0.18, amp: 0.72, fold: 0.3, sweep: 0.45,
  /** Body heave over a beat (world units), most bank (rad). */
  heave: 0.32, bank: 0.5,
};

/** A planned flight: a curve in a frame round `m` (side `sx, sz` across the view, forward `fx, fz` away from the camera). */
export interface Flight {
  mx: number; my: number; mz: number; sx: number; sz: number; fx: number; fz: number;
  /** Half the span across, which way it goes (+1 to the camera's right), bow toward (-) or away from (+) the camera, drift in depth, climb, hump. */
  half: number; way: number; bow: number; drift: number; climb: number; hump: number;
  /** Seconds it lasts; speed easing (amount, phase); the glide (start, length in seconds, 0 for none) and the height it loses in it. */
  secs: number; ease: number; phase: number; glideAt: number; glideLen: number; glideDrop: number;
}

/** What the drawing needs at one moment. Angles in radians; `wing` is the wings' lift (up +), `fold` 0 to 1. */
export interface FlightPose {
  x: number; y: number; z: number; yaw: number; pitch: number; roll: number; scale: number;
  wing: number; fold: number; twist: number; flap: number; beat: number;
  legFront: number; legBack: number; legStagger: number; head: number; tail: number; tailSway: number;
}
export const newFlightPose = (): FlightPose => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 0, wing: 0, fold: 0, twist: 0, flap: 1, beat: 0, legFront: 0, legBack: 0, legStagger: 0, head: 0, tail: 0, tailSway: 0 });

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/**
 * Plans a flight seen from `eye` looking along `dir` (unit), with vertical field of view `fovY` (radians) and picture
 * width over height `aspect`. `rnd` gives numbers in [0, 1). `look` is where the line of sight shows on the picture
 * (-1 to 1 each way; the game's camera is shifted so it shows above the middle, clear of the piece strip).
 */
export function planFlight(eye: V3, dir: V3, fovY: number, aspect: number, rnd: () => number, look = { x: 0, y: 0 }): Flight {
  let fx = dir.x, fz = dir.z;
  const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
  if (!Number.isFinite(fx) || fl < 1e-6) { fx = 0; fz = -1; }
  // The camera's right, level.
  const sx = -fz, sz = fx;
  // A third of the way or so along the line of sight toward the ground it looks at: the run is round where it looks,
  // usually nearer half way (it stands above the ground), so the flight passes well in front of it.
  const toGround = dir.y < -0.05 ? Math.min(400, Math.max(40, eye.y / -dir.y)) : 70;
  const along = toGround * (0.32 + 0.08 * rnd()), vh = along * Math.tan(fovY / 2);
  // Across the upper half of the picture (vh: half the picture's height at that distance).
  const mx = eye.x + dir.x * along, mz = eye.z + dir.z * along, my = eye.y + dir.y * along + vh * (0.1 + 0.25 * rnd() - look.y);
  const way = rnd() < 0.5 ? 1 : -1, bow = (rnd() < 0.5 ? -1 : 1) * along * (0.12 + 0.1 * rnd()), drift = along * (rnd() - 0.5) * 0.4;
  // Depth of the mid point along the line of sight, and of the ends (drift moves them nearer or further).
  const depth = (mx - eye.x) * dir.x + (my - eye.y) * dir.y + (mz - eye.z) * dir.z;
  const endDepth = depth + Math.abs(drift) / 2 + 4;
  const half = endDepth * Math.tan(fovY / 2) * aspect * (FLIGHT.margin + Math.abs(look.x)) + FLIGHT.pad;
  const secs = Math.max(FLIGHT.minSecs, Math.min(FLIGHT.maxSecs, (2 * half * 1.08) / FLIGHT.speed));
  // A glide in most flights: a whole number of beats, starting at the same point of a beat it comes back to.
  let glideAt = 0, glideLen = 0;
  if (rnd() < 0.8) {
    glideLen = (2 + Math.floor(rnd() * 2)) / FLIGHT.beat;
    const t0 = secs * (0.3 + 0.3 * rnd());
    glideAt = (Math.ceil(t0 * FLIGHT.beat) + 0.15) / FLIGHT.beat;
  }
  return { mx, my, mz, sx, sz, fx, fz, half, way, bow, drift, climb: (rnd() - 0.5) * vh * 0.4, hump: vh * (0.06 + 0.08 * rnd()), secs,
    ease: 0.1 + 0.06 * rnd(), phase: rnd() * 6.283, glideAt, glideLen, glideDrop: glideLen * 0.5 };
}

/** How far along (0 to 1) at time `t`: speed eases up and down about its mean, never stopping. */
function progress(F: Flight, t: number) {
  const w = 3 * Math.PI / F.secs, a = F.ease / w;
  const s = (x: number) => x - a * (Math.cos(w * x + F.phase) - Math.cos(F.phase));
  return s(t) / s(F.secs);
}

/** How much it flaps (1) or glides (0) at `t`, eased in and out over 0.45 s. */
function flapping(F: Flight, t: number) {
  if (F.glideLen <= 0) return 1;
  const r = 0.45, a = F.glideAt, b = F.glideAt + F.glideLen;
  return 1 - ease((t - a) / r) * (1 - ease((t - b) / r));
}

/** Where on the path (no heave) at time `t`, into `o`. */
function pathAt(F: Flight, t: number, o: V3) {
  const u = progress(F, t), c = u - 0.5;
  const across = F.way * 2 * F.half * c, depth = F.bow * Math.sin(Math.PI * u) + F.drift * c;
  o.x = F.mx + F.sx * across + F.fx * depth; o.z = F.mz + F.sz * across + F.fz * depth;
  o.y = F.my + F.climb * c + F.hump * Math.sin(Math.PI * u);
  // Height lost in the glide (eased in over it, kept after).
  if (F.glideLen > 0) o.y -= F.glideDrop * ease((t - F.glideAt) / (F.glideLen + 0.45));
  return o;
}

/** The wings' lift over a beat (w 0 to 1): quick down (top to bottom in `down` of it), slower up. -1 to 1. */
function stroke(w: number) {
  const D = FLIGHT.down;
  return w < D ? Math.cos(Math.PI * w / D) : -Math.cos(Math.PI * (w - D) / (1 - D));
}

const A: V3 = { x: 0, y: 0, z: 0 }, B: V3 = { x: 0, y: 0, z: 0 }, C: V3 = { x: 0, y: 0, z: 0 };
const yawAt = (F: Flight, t: number) => { pathAt(F, t - 0.04, A); pathAt(F, t + 0.04, B); return Math.atan2(B.x - A.x, B.z - A.z); };

/** The pose at time `t` (seconds since the flight started) into `o`. */
export function flightAt(F: Flight, t: number, o: FlightPose): FlightPose {
  const h = 0.04;
  pathAt(F, t, C);
  pathAt(F, t - h, A); pathAt(F, t + h, B);
  const vx = (B.x - A.x) / (2 * h), vy = (B.y - A.y) / (2 * h), vz = (B.z - A.z) / (2 * h), vh = Math.hypot(vx, vz);
  const yaw = Math.atan2(vx, vz);
  // Turn rate from the heading a little before and after; it banks into the turn (left wing down turning left).
  let dyaw = yawAt(F, t + 0.15) - yawAt(F, t - 0.15);
  dyaw -= Math.round(dyaw / (2 * Math.PI)) * 2 * Math.PI;
  const turn = dyaw / 0.3;
  const g = flapping(F, t);
  let w = t * FLIGHT.beat; w -= Math.floor(w);
  const s = stroke(w);
  // Upstroke share (0 while going down): the wing folds, sweeps back and feathers.
  const up = w < FLIGHT.down ? 0 : Math.sin(Math.PI * (w - FLIGHT.down) / (1 - FLIGHT.down)) ** 2;
  const downPush = w < FLIGHT.down ? Math.sin(Math.PI * w / FLIGHT.down) : 0;
  // Heave: lowest as the downstroke starts, highest as it ends (rising on the downstroke).
  const heave = -FLIGHT.heave * s * g;
  o.x = C.x; o.y = C.y + heave; o.z = C.z;
  o.yaw = yaw;
  o.pitch = -Math.atan2(vy, vh) * 0.8 - 0.05 * s * g;
  o.roll = Math.max(-FLIGHT.bank, Math.min(FLIGHT.bank, -turn * vh * 0.3));
  o.scale = FLIGHT.scale * ease(t / FLIGHT.grow) * ease((F.secs - t) / FLIGHT.grow);
  // Wings: blended toward held out (a little above level) while gliding.
  o.wing = (1 - g) * (FLIGHT.mid - 0.06) + g * (FLIGHT.mid + FLIGHT.amp * s);
  o.fold = g * up; o.twist = g * (0.18 * downPush - 0.22 * up);
  o.flap = g; o.beat = w;
  // Legs: a flying gallop, front legs folded forward, hind legs trailing, swinging with the beat (stretched out in a glide).
  const c = Math.cos(2 * Math.PI * w);
  o.legFront = -0.95 + g * 0.3 * c - (1 - g) * 0.1;
  o.legBack = 0.75 - g * 0.25 * c + (1 - g) * 0.2;
  o.legStagger = 0.12 * g;
  // Head steadies against the heave; the tail streams behind and swings a quarter beat after it.
  o.head = -0.12 + 0.06 * s * g;
  o.tail = 0.95 + 0.12 * Math.sin(2 * Math.PI * w) * g;
  o.tailSway = 0.12 * Math.sin(2 * Math.PI * (w - 0.25)) * g + 0.05 * Math.sin(t * 1.3);
  return o;
}

/** Where the flight's middle of the body is at its very start and end (for checks): `o` gets the pose. */
export const flightEnds = (F: Flight, a: FlightPose, b: FlightPose) => { flightAt(F, 0, a); flightAt(F, F.secs, b); };
