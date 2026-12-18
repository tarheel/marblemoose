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
  scale: 1, speed: 9, beat: 1.25, margin: 1.2, pad: 9, grow: 0.7, minSecs: 10, maxSecs: 22,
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

/*
 * Take-off and landing (2026-12-18): a walking unicorn (src/core/wander.ts, drawn by src/life3d.ts at the walker's
 * size, the same as the flyer's since then) stops, unfolds its wings, crouches, pushes off with a few strong beats
 * and climbs away on a banked curve until it is far above the picture; or one comes down from high up, glides in on
 * a banked curve, flares (body pitched up, wings braking, legs reaching), touches down hind feet first, trots a few
 * steps to shed speed on its ground path and folds its wings. One creature throughout: the same rig, the same size.
 *
 * Planned once (`planTakeoff`, `planLanding`) into a table of where it is and which way it faces in the air, every
 * AIR.dt seconds; `airAt` gives everything the drawing needs at a moment. Pure numbers, no three.js: the tests sample
 * it at 60 a second. The planner allocates nothing: the tables are the caller's (`newAir`).
 */

/** Take-off and landing settings (seconds, units, radians). */
export const AIR = {
  /** Before lift-off: wings unfold, then it crouches, then pushes off (it leaves the ground at the end of the push). */
  unfold: 1.1, crouch: 0.55, push: 0.4,
  /** How far it crouches (the body drops this much and the legs shorten), and how far its nose comes up on the push. */
  depth: 0.16, rear: 0.32,
  /** Its speed in the air (units a second), climbing; on landing, its speed and sink as its feet touch. */
  cruise: 7, climb: 3.6, touch: 3.4, sink: 0.7,
  /** It leaves the picture this high over the spot (then shrinks away, as the flyer does); comes in from as high. */
  top: 40, maxSecs: 18, grow: 0.7,
  /** Wing beats a second: strong at first (take-off, flare), then the flyer's. */
  strong: 1.8, beat: 1.25,
  /** Landing: the flare's length before touch-down, the time the front comes down, when the wings fold and for how long. */
  flare: 1.3, settle: 0.4, foldAt: 0.6, fold: 1.3,
  /** Table step (seconds) and room (entries). */
  dt: 1 / 30, room: 600,
  /** The hind hips (y, z), about which the body pitches so planted hind hooves stay put. */
  hipY: 0.95, hipZ: -0.45,
};

/** A planned take-off (`up`) or landing, with its own tables. Times from the start of its clock. */
export interface Air {
  up: boolean; n: number;
  x: Float32Array; y: Float32Array; z: Float32Array; yaw: Float32Array; ph: Float32Array; vy: Float32Array; vh: Float32Array;
  /** When the table starts (lift-off, or the first moment of a landing), when it ends; touch-down (landing) or lift-off (take-off). */
  t0: number; t1: number; at: number;
  /** Where it stands on the ground (take-off spot or touch-down point), its height there and heading. */
  gx: number; gy: number; gz: number; gyaw: number;
  /** Turn rate it banks round at (rad a second, + to its left). */
  turn: number;
  /** Total time: take-off ends gone; landing ends with wings folded (it walks on from then). */
  secs: number;
}

/** What the drawing needs at one moment of a take-off or landing. Leg angles are the body's own (+ swings the foot back). */
export interface AirPose {
  x: number; y: number; z: number; yaw: number; aloft: boolean; scale: number;
  /** 1: legs, body and wings follow this; 0: the walk's own gait (the landing hands over to it). */
  fly: number;
  /** 1: its hooves are fitted to the ground under them (as a walker's are on slopes); 0 off the ground. Eased. */
  ground: number;
  pitch: number; roll: number; heave: number; crouch: number;
  legFront: number; legBack: number; legStagger: number;
  spread: number; wing: number; fold: number; twist: number; sweep: number; head: number;
}
export const newAirPose = (): AirPose => ({ x: 0, y: 0, z: 0, yaw: 0, aloft: false, scale: 1, fly: 0, ground: 1, pitch: 0, roll: 0, heave: 0, crouch: 0,
  legFront: 0, legBack: 0, legStagger: 0, spread: 0, wing: 0, fold: 0, twist: 0, sweep: 0, head: 0 });
export const newAir = (): Air => {
  const f = () => new Float32Array(AIR.room);
  return { up: true, n: 0, x: f(), y: f(), z: f(), yaw: f(), ph: f(), vy: f(), vh: f(), t0: 0, t1: 0, at: 0, gx: 0, gy: 0, gz: 0, gyaw: 0, turn: 0, secs: 0 };
};

/** Lift-off, from the start of a take-off's clock. */
export const liftOff = AIR.unfold + AIR.crouch + AIR.push;

/**
 * Plans a take-off from (x, z) on ground of height y, facing `yaw`, turning `turn` rad a second once it climbs (either
 * way; about 0.15 to 0.35). Into `A`. Returns A.
 */
export function planTakeoff(A: Air, x: number, y: number, z: number, yaw: number, turn: number): Air {
  A.up = true; A.gx = x; A.gy = y; A.gz = z; A.gyaw = yaw; A.turn = turn; A.at = liftOff; A.t0 = liftOff;
  const dt = AIR.dt;
  let px = x, py = y, pz = z, h = yaw, ph = 0, i = 0;
  for (; i < AIR.room; i++) {
    const t = i * dt;
    // Speeds: it leaves the ground rising (the push's own speed) and going on slowly, then gathers speed and climbs.
    const vh = 0.6 + (AIR.cruise - 0.6) * ease(t / 3.2);
    const vy = (0.9 + (AIR.climb - 0.9) * ease(t / 0.9)) * (1 - 0.3 * ease((t - 3) / 4));
    A.x[i] = px; A.y[i] = py; A.z[i] = pz; A.yaw[i] = h; A.ph[i] = ph; A.vy[i] = vy; A.vh[i] = vh;
    if (py - y > AIR.top || t > AIR.maxSecs - 1) break;
    const w = turn * ease((t - 1.2) / 2);
    h += w * dt; px += Math.sin(h) * vh * dt; pz += Math.cos(h) * vh * dt; py += vy * dt;
    ph += beatRate(liftOff + t, liftOff - AIR.push) * dt;
  }
  A.n = Math.min(i + 1, AIR.room); A.t1 = A.t0 + (A.n - 1) * dt; A.secs = A.t1;
  return A;
}

/**
 * Plans a landing that touches down at (x, z) on ground of height y, running on along `yaw` (the ground path's way);
 * coming round a banked curve turning `turn` rad a second. Into `A`. Worked out backward from the touch-down, then
 * turned round. Returns A.
 */
export function planLanding(A: Air, x: number, y: number, z: number, yaw: number, turn: number): Air {
  A.up = false; A.gx = x; A.gy = y; A.gz = z; A.gyaw = yaw; A.turn = turn;
  const dt = AIR.dt;
  let px = x, py = y, pz = z, h = yaw, i = 0;
  // Backward in time from the touch-down (s seconds before it).
  for (; i < AIR.room; i++) {
    const s = i * dt;
    const vh = AIR.touch + (AIR.cruise - AIR.touch) * ease((s - 0.4) / 2.6);
    const vy = -(AIR.sink + (2.6 - AIR.sink) * ease((s - 0.2) / 1.6));
    A.x[i] = px; A.y[i] = py; A.z[i] = pz; A.yaw[i] = h; A.vy[i] = vy; A.vh[i] = vh;
    if (py - y > AIR.top || s > AIR.maxSecs - 1) break;
    const w = turn * ease((s - 2.2) / 2);
    px -= Math.sin(h) * vh * dt; pz -= Math.cos(h) * vh * dt; py -= vy * dt; h -= w * dt;
  }
  const n = Math.min(i + 1, AIR.room);
  // Turn the tables round: index 0 is the start, high up.
  for (const a of [A.x, A.y, A.z, A.yaw, A.vy, A.vh]) a.subarray(0, n).reverse();
  A.n = n; A.t0 = 0; A.t1 = (n - 1) * dt; A.at = A.t1; A.secs = A.at + AIR.foldAt + AIR.fold;
  // Wing phase forward from the start.
  let ph = 0;
  for (let k = 0; k < n; k++) { A.ph[k] = ph; ph += beatRate(k * dt, -1, A.at - k * dt) * dt; }
  return A;
}

/** Wing beats a second: strong for the first beats after `push` (take-off) or in the flare (`toTouch` under AIR.flare), else the flyer's. */
function beatRate(t: number, push: number, toTouch = Infinity) {
  const strong = push >= 0 ? 1 - ease((t - push - 1.6) / 1.4) : ease((AIR.flare + 0.6 - toTouch) / 0.6);
  return AIR.beat + (AIR.strong - AIR.beat) * strong;
}

/** Table lookup at time t (clamped), linear. */
function look(A: Air, a: Float32Array, t: number) {
  const f = Math.max(0, Math.min(A.n - 1, (t - A.t0) / AIR.dt)), i = Math.min(A.n - 2, Math.floor(f)), u = f - i;
  return A.n < 2 ? a[0] : a[i] + (a[i + 1] - a[i]) * u;
}
function lookYaw(A: Air, t: number) {
  const f = Math.max(0, Math.min(A.n - 1, (t - A.t0) / AIR.dt)), i = Math.min(A.n - 2, Math.floor(f)), u = f - i;
  if (A.n < 2) return A.yaw[0];
  let d = A.yaw[i + 1] - A.yaw[i]; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
  return A.yaw[i] + d * u;
}

/** The pose at time t of a take-off or landing's clock, into `o`. */
export function airAt(A: Air, t: number, o: AirPose): AirPose {
  return A.up ? takeoffAt(A, t, o) : landingAt(A, t, o);
}

/** Wings beating at phase `ph` (beats), `g` how much (0 held out), `amp` the stroke: lift, fold, twist into `o`. */
function beating(o: AirPose, ph: number, g: number, amp: number) {
  let w = ph - Math.floor(ph);
  const s = stroke(w);
  const up = w < FLIGHT.down ? 0 : Math.sin(Math.PI * (w - FLIGHT.down) / (1 - FLIGHT.down)) ** 2;
  const down = w < FLIGHT.down ? Math.sin(Math.PI * w / FLIGHT.down) : 0;
  o.wing = (1 - g) * (FLIGHT.mid - 0.06) + g * (FLIGHT.mid + amp * s);
  o.fold = g * up; o.twist = g * (0.18 * down - 0.22 * up);
  return s;
}

function takeoffAt(A: Air, t: number, o: AirPose): AirPose {
  const L = liftOff, P = L - AIR.push, C = P - AIR.crouch;
  o.fly = 1; o.roll = 0; o.legStagger = 0; o.sweep = 0; o.head = 0; o.scale = 1; o.ground = 1;
  // Wings: out and up from folded, held raised for the first downstroke.
  o.spread = ease(t / AIR.unfold);
  const amp = FLIGHT.amp + 0.25 * (1 - ease((t - P - 1.6) / 1.4));
  if (t < P) {
    o.x = A.gx; o.y = A.gy; o.z = A.gz; o.yaw = A.gyaw; o.aloft = false;
    const raise = ease((t - 0.3) / (AIR.unfold - 0.1));
    o.wing = mix(FLIGHT.mid - 0.06, FLIGHT.mid + amp, raise); o.fold = 0; o.twist = 0;
    o.crouch = ease((t - C) / AIR.crouch); o.heave = 0;
    // Crouching, the nose dips a little; legs stay upright (hooves planted).
    o.pitch = 0.06 * o.crouch; o.legFront = -o.pitch; o.legBack = -o.pitch;
    return o;
  }
  if (t < L) {
    // The push: the first downstroke, the nose comes up (about the hind hips), the crouch springs open, front legs fold up.
    o.x = A.gx; o.y = A.gy; o.z = A.gz; o.yaw = A.gyaw; o.aloft = false;
    const u = (t - P) / AIR.push;
    beating(o, (t - P) * beatRate(t, P), 1, amp);
    o.crouch = 1 - ease(u); o.heave = 0;
    o.pitch = mix(0.06, -AIR.rear, ease(u));
    o.legBack = -o.pitch; o.legFront = -o.pitch - 0.6 * ease(u);
    return o;
  }
  // In the air.
  const ta = t - L, vh = look(A, A.vh, t), vy = look(A, A.vy, t);
  o.ground = 1 - ease(ta / 0.3);
  o.x = look(A, A.x, t); o.y = look(A, A.y, t); o.z = look(A, A.z, t); o.yaw = lookYaw(A, t); o.aloft = true; o.crouch = 0;
  const ph = AIR.push * beatRate(L, P) + look(A, A.ph, t);
  const s = beating(o, ph, 1, amp);
  // Pitch from the climb, eased in from the push's; bank into the turn; a little heave with the beat.
  const climbPitch = -Math.atan2(vy, vh) * 0.75;
  o.pitch = mix(-AIR.rear, climbPitch, ease(ta / 1.2)) - 0.05 * s;
  const w = A.turn * ease((ta - 1.2) / 2);
  o.roll = Math.max(-FLIGHT.bank, Math.min(FLIGHT.bank, -w * vh * 0.3));
  o.heave = -0.18 * s * ease(ta / 0.6);
  // Legs: front folded, hind trailing, swinging with the beat (from where the push left them).
  const c = Math.cos(2 * Math.PI * ph), k = ease(ta / 0.6);
  o.legFront = mix(AIR.rear - 0.6, -0.95 + 0.3 * c, k); o.legBack = mix(AIR.rear, 0.75 - 0.25 * c, k); o.legStagger = 0.12 * k;
  o.head = -0.1 * k;
  o.scale = ease((A.secs - t) / AIR.grow);
  return o;
}

function landingAt(A: Air, t: number, o: AirPose): AirPose {
  const T = A.at, toT = T - t;
  o.legStagger = 0; o.sweep = 0; o.head = 0;
  if (t <= T) {
    // Gliding in, beating now and then, then the flare: strong braking beats, wings forward, nose up, legs reaching.
    const vh = look(A, A.vh, t), vy = look(A, A.vy, t);
    o.x = look(A, A.x, t); o.y = look(A, A.y, t); o.z = look(A, A.z, t); o.yaw = lookYaw(A, t); o.aloft = true;
    o.fly = 1; o.crouch = 0; o.spread = 1; o.scale = ease(t / AIR.grow); o.ground = 0;
    const flare = ease((AIR.flare - toT) / AIR.flare);
    // Flapping on the way down two beats in three, held out between; always in the flare.
    const ph = look(A, A.ph, t), glide = 0.5 + 0.5 * Math.cos(2 * Math.PI * ph / 3);
    const g = Math.max(flare, ease(glide * 1.6 - 0.3));
    const s = beating(o, ph, g, FLIGHT.amp + 0.2 * flare);
    // The last moments before touch-down: wings held up and forward (as they are just after it).
    const hold = ease((0.3 - toT) / 0.3);
    o.wing = mix(o.wing, FLIGHT.mid + FLIGHT.amp * 0.8, hold); o.fold *= 1 - hold; o.twist *= 1 - hold;
    o.sweep = -0.35 * flare;
    o.pitch = mix(-Math.atan2(vy, vh) * 0.75, -AIR.rear * 1.3, flare) - 0.05 * s * g * (1 - flare);
    const w = A.turn * ease((toT - 2.2) / 2);
    o.roll = Math.max(-FLIGHT.bank, Math.min(FLIGHT.bank, -w * vh * 0.3)) * (1 - flare);
    o.heave = -0.18 * s * g * (1 - flare);
    // Legs: tucked, then reaching down and forward (front) and down (hind) to meet the ground upright.
    const c = Math.cos(2 * Math.PI * ph) * (1 - flare);
    o.legFront = mix(-0.95 + 0.3 * c, -o.pitch - 0.25, flare); o.legBack = mix(0.75 - 0.25 * c, -o.pitch, flare);
    o.legStagger = 0.12 * (1 - flare); o.head = -0.1 * (1 - flare);
    return o;
  }
  // On the ground: the front comes down, the walk's gait takes over the legs, the wings brake once more, then fold.
  const r = t - T;
  o.x = A.gx; o.y = A.gy; o.z = A.gz; o.yaw = A.gyaw; o.aloft = false; o.scale = 1; o.crouch = 0; o.heave = 0; o.roll = 0;
  const down = ease(r / AIR.settle);
  o.ground = ease(r / 0.3);
  o.pitch = -AIR.rear * 1.3 * (1 - down);
  o.fly = 1 - ease(r / (AIR.settle + 0.2));
  o.legFront = -o.pitch - 0.25 * (1 - down); o.legBack = -o.pitch;
  o.spread = 1 - ease((r - AIR.foldAt) / AIR.fold);
  const raise = 1 - ease(r / (AIR.foldAt + 0.2));
  o.wing = mix(FLIGHT.mid - 0.06, FLIGHT.mid + FLIGHT.amp * 0.8, raise); o.fold = 0; o.twist = 0; o.sweep = -0.35 * raise;
  return o;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
