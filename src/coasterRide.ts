/*
 * What the coaster's looks and sounds need to know about a ride, worked out from the track and the
 * Coaster machine's state. Read only: nothing here touches the physics. No three.js, so it can be
 * tested in Node.
 *
 * - `railFrame`: where a car sits and how it is turned, as `CoasterTrack.carPose` works it out, but
 *   written into a reused object (the view calls it many times a frame).
 * - `RideNotes`: per line, where the riders get a thrill (drops and loops), where brakes act, and
 *   which way a turn leans.
 * - `CoasterSounds`: turns the train's state, frame by frame, into sounds.
 */
import { COASTER, FLAG_CHAIN, FLAG_LOOP, PITCH, type CoasterTrack } from './core/coaster';
import type { Coaster } from './core/machines';

/** A frame on the track: the middle of the rails (`x, y, z`) and the car's forward, up and right there. */
export interface Frame { x: number; y: number; z: number; fx: number; fy: number; fz: number; ux: number; uy: number; uz: number; rx: number; ry: number; rz: number }
export const frame = (): Frame => ({ x: 0, y: 0, z: 0, fx: 1, fy: 0, fz: 0, ux: 0, uy: 1, uz: 0, rx: 0, ry: 0, rz: 1 });

/**
 * The rails' middle and the car's turn for a car whose middle is `s` along: the same numbers as
 * `tr.carPose(s)` and `tr.railAt(s)` (a test checks), without making new objects.
 */
export function railFrame(tr: CoasterTrack, s: number, o: Frame): Frame {
  const b = COASTER.car.bogie, h = COASTER.heart, P = tr.P, U = tr.U, n = tr.n, ds = tr.ds;
  // at(s + b) and at(s - b), as CoasterTrack.at does it.
  const fa = Math.min(n - 1, Math.max(0, (s + b) / ds)), ia = Math.min(n - 2, Math.floor(fa)), wa = fa - ia;
  const fb = Math.min(n - 1, Math.max(0, (s - b) / ds)), ib = Math.min(n - 2, Math.floor(fb)), wb = fb - ib;
  const ax = P[3 * ia] + (P[3 * ia + 3] - P[3 * ia]) * wa, ay = P[3 * ia + 1] + (P[3 * ia + 4] - P[3 * ia + 1]) * wa, az = P[3 * ia + 2] + (P[3 * ia + 5] - P[3 * ia + 2]) * wa;
  const bx = P[3 * ib] + (P[3 * ib + 3] - P[3 * ib]) * wb, by = P[3 * ib + 1] + (P[3 * ib + 4] - P[3 * ib + 1]) * wb, bz = P[3 * ib + 2] + (P[3 * ib + 5] - P[3 * ib + 2]) * wb;
  let fx = ax - bx, fy = ay - by, fz = az - bz;
  const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
  // upAt(s), then the part along forward taken out.
  const f = Math.min(n - 1, Math.max(0, s / ds)), i = Math.min(n - 2, Math.floor(f)), w = f - i;
  let ux = U[3 * i] + (U[3 * i + 3] - U[3 * i]) * w, uy = U[3 * i + 1] + (U[3 * i + 4] - U[3 * i + 1]) * w, uz = U[3 * i + 2] + (U[3 * i + 5] - U[3 * i + 2]) * w;
  let l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
  const d = ux * fx + uy * fy + uz * fz;
  ux -= d * fx; uy -= d * fy; uz -= d * fz;
  l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
  o.fx = fx; o.fy = fy; o.fz = fz; o.ux = ux; o.uy = uy; o.uz = uz;
  o.rx = fy * uz - fz * uy; o.ry = fz * ux - fx * uz; o.rz = fx * uy - fy * ux;
  o.x = (ax + bx) / 2 - h * ux; o.y = (ay + by) / 2 - h * uy; o.z = (az + bz) / 2 - h * uz;
  return o;
}

/** A stretch of track, from `a` to `b` along it; `size` says how big (drop height, or q taken off by brakes). */
export interface Stretch { a: number; b: number; size: number; loop: boolean }

/** Find the stretch containing `s`, or -1. */
function find(list: Stretch[], s: number): number {
  for (let k = 0; k < list.length; k++) if (s >= list[k].a && s <= list[k].b) return k;
  return -1;
}

/** Runs of samples where `on(i)` holds, between i0 and i1, with gaps shorter than `join` units closed. */
function runs(tr: CoasterTrack, i0: number, i1: number, on: (i: number) => boolean, join: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = i0; i <= i1; i++) {
    if (!on(i)) continue;
    const last = out[out.length - 1];
    if (last && (i - last[1]) * tr.ds <= join) last[1] = i; else out.push([i, i]);
  }
  return out;
}

/**
 * The ride, read from a worked-out line: where riders get a thrill (steep drops of 1.5 or more and
 * loops: arms up, screams), where brakes act (trim brakes and the end station's: a hiss), and how
 * hard each bit of track turns sideways (riders lean into it).
 */
export class RideNotes {
  readonly thrills: Stretch[] = [];
  readonly brakes: Stretch[] = [];
  /** For each sample: how sharply the track turns, level, toward the right (per unit; negative to the left). */
  readonly side: Float32Array;
  /** The thrill starts this far before where the track first slopes down (the crest), so the scream is under way as the car tips over. */
  static readonly LEAD = 0.3;
  constructor(readonly tr: CoasterTrack) {
    const n = tr.n, T = tr.T, K = tr.K, P = tr.P, q = tr.q, ds = tr.ds;
    const i0 = Math.round(tr.s0 / ds), i1 = tr.finished ? Math.round(tr.s1 / ds) : n - 1;
    for (const [a, b] of runs(tr, i0, i1, i => T[3 * i + 1] < -0.3 || (tr.flags[i] & FLAG_LOOP) > 0, 1.0)) {
      // Back from where the drop gets steep (down to a slope of -0.3) to the crest, where it first slopes down at all: riders scream as the car tips over, not once it is already falling fast.
      let from = a;
      while (from > i0 && T[3 * (from - 1) + 1] < -0.02 && (a - from) * ds < 3) from--;
      let top = -Infinity, low = Infinity, loop = false;
      for (let i = a; i <= b; i++) { top = Math.max(top, P[3 * i + 1]); low = Math.min(low, P[3 * i + 1]); if (tr.flags[i] & FLAG_LOOP) loop = true; }
      if (loop || top - low >= 1.5) this.thrills.push({ a: Math.max(tr.s0, from * ds - RideNotes.LEAD), b: b * ds, size: top - low, loop });
    }
    // Brakes: where the forecast loses more speed than height and rolling account for. A small trim (the touch at the
    // foot of a drop, about 0.25 of q) makes no sound.
    const lost = (i: number) => {
      if (i >= n - 1 || !tr.finished) return 0;
      const free = q[i] - 2 * (P[3 * i + 4] - P[3 * i + 1]) - 2 * COASTER.mu * tr.felt[i] * ds;
      return Math.max(0, free - q[i + 1]);
    };
    for (const [a, b] of runs(tr, i0, Math.max(i0, i1 - 1), i => lost(i) > 0.01, 0.5)) {
      let size = 0;
      for (let i = a; i <= b; i++) size += lost(i);
      if (size > 0.5) this.brakes.push({ a: a * ds, b: (b + 1) * ds, size, loop: false });
    }
    this.side = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      // Across the track, level: banking tips the car's own right, but the turn is in the level.
      const tx = T[3 * i], tz = T[3 * i + 2], l = Math.hypot(tx, tz);
      this.side[i] = l > 0.2 ? (K[3 * i] * -tz + K[3 * i + 2] * tx) / l : 0;
    }
  }
  /** Which thrill `s` is in, or -1. */
  thrill(s: number) { return find(this.thrills, s); }
  brake(s: number) { return find(this.brakes, s); }
  /** Sideways bend at `s` (per unit; the turns' radius 2.2 gives about 0.45). */
  sideAt(s: number) { const i = Math.min(this.tr.n - 1, Math.max(0, Math.round(s / this.tr.ds))); return this.side[i]; }
  chainAt(s: number) { const i = Math.min(this.tr.n - 1, Math.max(0, Math.round(s / this.tr.ds))); return (this.tr.flags[i] & FLAG_CHAIN) > 0; }

  private static made = new WeakMap<CoasterTrack, RideNotes>();
  /** The notes for a line, worked out once. */
  static of(tr: CoasterTrack): RideNotes {
    let r = RideNotes.made.get(tr);
    if (!r) { r = new RideNotes(tr); RideNotes.made.set(tr, r); }
    return r;
  }
}

/** Where the station's chute is along the track: over the rear car's tub when the train leaves. */
export const chuteS = (tr: CoasterTrack) => tr.s0 - PITCH / 2;

/** Each car's middle along the track, front car first, for a train whose middle is at `s`. */
export const carS = (s: number, k: number) => s + (k === 0 ? PITCH / 2 : -PITCH / 2);

/** Where the ride photo is taken from, and what it looks at. */
export interface PhotoSpot { eye: [number, number, number]; look: [number, number, number] }
/** The ride photo: the drop must be this tall (`tall`) and this steep where the front car is (`steep`); the camera hangs in front of the train, off to one side and above. */
export const PHOTO = { tall: 3, steep: 0.45, front: 2.7, aside: 1.2, above: 2.3, since: 1.6 };
const PF = frame();
/**
 * Is this the moment for a ride photo? Only while the train is falling down a tall drop (not a loop) and the front car
 * has been going down it long enough for its riders' arms to be up and their mouths open. Gives the places to take it
 * from, facing the riders, best first; the caller picks one with a clear view. Null at any other time.
 */
export function photoMoment(m: Coaster): PhotoSpot[] | null {
  if (m.phase !== 'out') return null;
  const tr = m.ride, s = carS(m.s(), 0), notes = RideNotes.of(tr), z = notes.thrill(s);
  if (z < 0) return null;
  const t = notes.thrills[z];
  if (t.loop || t.size < PHOTO.tall || s - t.a < PHOTO.since) return null;
  railFrame(tr, s, PF);
  if (PF.fy > -PHOTO.steep) return null;
  // The riders' heads: over the front of the front car.
  const hx = PF.x + 0.5 * PF.fx + 1.2 * PF.ux, hy = PF.y + 0.5 * PF.fy + 1.2 * PF.uy, hz = PF.z + 0.5 * PF.fz + 1.2 * PF.uz;
  return [1, -1].map(side => {
    const e = (f: number, u: number, r: number, h: number) => h + f * PHOTO.front + u * (PHOTO.above - 1.2) + r * side * PHOTO.aside;
    return { eye: [e(PF.fx, PF.ux, PF.rx, hx), e(PF.fy, PF.uy, PF.ry, hy), e(PF.fz, PF.uz, PF.rz, hz)], look: [hx, hy, hz] } as PhotoSpot;
  });
}

/** What the coaster's sounds need from the sound system. Every one plays through the sound-effects fader. */
export interface CoasterVoice {
  /** One clack of the lift hill's chain. */
  chain(): void;
  /** The rolling roar, 0..1, by the train's speed. Call every frame. */
  roar(level: number): void;
  /** Rider `who` (0 to 3) screams, after `delay` seconds; `big` 0..1 for how big the thrill is. */
  scream(who: number, delay: number, big: number): void;
  /** Brakes: a hiss of air, `strength` 0..1. */
  hiss(strength: number): void;
  /** A harness: one click of its ratchet as it comes down, the clunk as it locks, and the puff as it lets go. */
  ratchet(delay: number): void;
  clunk(): void;
  puff(): void;
  /** The station's bell as the train leaves. */
  bell(): void;
}

/**
 * Turns a coaster's state into sounds, frame by frame. Call `update` every frame with the sim's clock
 * (seconds). It remembers the last frame, per coaster, to hear what changed.
 */
export class CoasterSounds {
  /** Chain clacks this far apart along the track. */
  static readonly CLACK = 0.33;
  /** The roar is full at this speed (Earth units a second). */
  static readonly LOUD = 11;
  private seen = new WeakMap<Coaster, { clock: number; s: number; phase: string; chain: number; zone: number[]; brake: number; bar: number[]; down: boolean[]; ratchet: number[]; up: boolean[]; speed: number }>();

  /**
   * Hears coaster `m` at sim time `clock`; `scale` is the square root of gravity over Earth's (the game
   * runs faster on heavier worlds). Returns how loud its roar should be (0..1), which the caller adds
   * up across coasters and passes to `voice.roar` once.
   */
  update(m: Coaster, clock: number, scale: number, voice: CoasterVoice): number {
    if (m.wreck.size) return 0;                       // off the rails: no chain, no roar
    const s = m.s(), tr = m.ride;
    let st = this.seen.get(m);
    if (!st || clock - st.clock > 0.5 || clock < st.clock) {
      // First sight, or a gap (the page slept, the run was rebuilt): take it as it is, with no sounds.
      st = { clock, s, phase: m.phase, chain: 0, zone: [-1, -1], brake: -1, bar: [...m.bar], down: [false, false], ratchet: [0, 0], up: [false, false], speed: 0 };
      this.seen.set(m, st);
      return 0;
    }
    const dt = clock - st.clock;
    if (dt <= 0) return Math.min(1, st.speed / CoasterSounds.LOUD);
    const moved = Math.abs(s - st.s);
    // Speed in Earth units a second, smoothed a little.
    const speed = moved / dt / scale;
    st.speed += (speed - st.speed) * Math.min(1, dt * 12);
    const notes = RideNotes.of(tr), out = m.phase === 'out';
    if (st.phase === 'wait' && out) voice.bell();
    if (st.phase !== 'tip' && m.phase === 'tip') voice.hiss(0.35);
    if (out) {
      // The chain: a clack each CLACK along while either car is on it.
      if (notes.chainAt(carS(s, 0)) || notes.chainAt(carS(s, 1))) {
        st.chain += moved;
        if (st.chain >= CoasterSounds.CLACK) { st.chain %= CoasterSounds.CLACK; voice.chain(); }
      } else st.chain = 0;
      // Screams: as each car tips into a drop or a loop, its two riders scream, each in their own voice.
      for (let k = 0; k < 2; k++) {
        const z = notes.thrill(carS(s, k));
        if (z >= 0 && z !== st.zone[k]) {
          const big = Math.min(1, notes.thrills[z].size / 5 + (notes.thrills[z].loop ? 0.3 : 0));
          voice.scream(2 * k, Math.random() * 0.06, big); voice.scream(2 * k + 1, 0.02 + Math.random() * 0.08, big);
        }
        st.zone[k] = z;
      }
      const b = notes.brake(s);
      if (b >= 0 && b !== st.brake) voice.hiss(Math.min(1, 0.35 + notes.brakes[b].size / 4));
      st.brake = b;
    } else { st.zone[0] = st.zone[1] = -1; st.brake = -1; st.chain = 0; }
    // The harnesses.
    for (let k = 0; k < 2; k++) {
      const a = m.bar[k], d = a - st.bar[k];
      if (d < -1e-4) {
        st.ratchet[k] += -d; st.down[k] = true; st.up[k] = false;
        for (let c = 0; st.ratchet[k] >= 0.16; c++) { st.ratchet[k] -= 0.16; voice.ratchet(c * 0.03); }
      } else if (st.down[k] && d <= 1e-5) { st.down[k] = false; st.ratchet[k] = 0; voice.clunk(); }
      if (d > 1e-3) { if (!st.up[k]) voice.puff(); st.up[k] = true; } else if (d <= 0) st.up[k] = false;
      st.bar[k] = a;
    }
    st.clock = clock; st.s = s; st.phase = m.phase;
    const moving = m.phase === 'out' || m.phase === 'back' || m.phase === 'home' || (m.phase === 'wait' && m.creep >= 0);
    return moving ? Math.min(1, st.speed / CoasterSounds.LOUD) * (m.phase === 'back' ? 0.75 : 1) : 0;
  }
}

/** Where the ride view's eye is, what it looks at, and which way is up for it. */
export interface RideEye { eye: [number, number, number]; look: [number, number, number]; up: [number, number, number] }
export const rideEyeBuf = (): RideEye => ({ eye: [0, 0, 0], look: [0, 0, 0], up: [0, 1, 0] });
/**
 * The ride view, from the front seat: `above` the rails over the front car's tub, `behind` its middle (just behind the
 * front riders, so their heads, raised arms and the car's nose are at the bottom of the picture and the rest is track
 * ahead); it looks between the track `ahead` of the front car's middle (at `aim` above the rails) and straight along
 * the car (`straight` of that); it rolls with the car's banking only this much. At the End station it rises by `lift`
 * while the train stops, so the tipping tub and its harness swing past under it.
 */
export const RIDE = { above: 2.0, behind: -0.15, ahead: 3.2, aim: 1.2, straight: 0.8, roll: 0.3, lift: 1.3 };
const RF = frame(), RA = frame();
/** How far the eye has risen at the End station: eased up while the train stands, held while it tips. */
export function rideLift(m: Coaster): number {
  if (m.phase === 'tip') return RIDE.lift;
  if (m.phase !== 'stop') return 0;
  const u = Math.min(1, Math.max(0, m.t / COASTER.stop));
  return RIDE.lift * u * u * (3 - 2 * u);
}
/**
 * The ride view for coaster `m`: in the front car's seat, looking forward along the track. It goes round
 * a loop with the car, but rolls with the banking in turns only a little. False if it cannot be worked out.
 */
export function rideEye(m: Coaster, o: RideEye): boolean {
  const tr = m.ride, s = carS(m.s(), 0), up = RIDE.above + rideLift(m);
  // The eye is placed from the track where it is (not from the car), so in a loop it stays inside the loop, clear of the car.
  railFrame(tr, s - RIDE.behind, RF); railFrame(tr, s + RIDE.ahead, RA);
  o.eye[0] = RF.x + RF.ux * up; o.eye[1] = RF.y + RF.uy * up; o.eye[2] = RF.z + RF.uz * up;
  // Look partly at the track ahead and partly straight ahead along the car (so a loop or a tight turn does not swing the view right round).
  let ax = RA.x + RA.ux * RIDE.aim - o.eye[0], ay = RA.y + RA.uy * RIDE.aim - o.eye[1], az = RA.z + RA.uz * RIDE.aim - o.eye[2];
  const al = Math.hypot(ax, ay, az) || 1;
  ax = ax / al + RF.fx * RIDE.straight; ay = ay / al + RF.fy * RIDE.straight; az = az / al + RF.fz * RIDE.straight;
  o.look[0] = o.eye[0] + ax * 5; o.look[1] = o.eye[1] + ay * 5; o.look[2] = o.eye[2] + az * 5;
  // Up without the banking: across the track, level (in a loop the car's right stays level, so this is the loop's own up).
  // In a loop the car's right stays level; in a steeply banked turn its forward does.
  let hx = RF.rx, hz = RF.rz, hl = Math.hypot(hx, hz);
  if (hl < 0.5) { hx = -RF.fz; hz = RF.fx; hl = Math.hypot(hx, hz); }
  if (hl < 0.3) { o.up[0] = RF.ux; o.up[1] = RF.uy; o.up[2] = RF.uz; }
  else {
    hx /= hl; hz /= hl;
    // p = level right x forward, then turned toward the car's up by a share of the bank.
    let px = -hz * RF.fy, py = hz * RF.fx - hx * RF.fz, pz = hx * RF.fy;
    const pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
    const cx = py * RF.uz - pz * RF.uy, cy = pz * RF.ux - px * RF.uz, cz = px * RF.uy - py * RF.ux;
    const bank = Math.atan2(cx * RF.fx + cy * RF.fy + cz * RF.fz, px * RF.ux + py * RF.uy + pz * RF.uz), a = bank * RIDE.roll, ca = Math.cos(a), sa = Math.sin(a);
    const qx = RF.fy * pz - RF.fz * py, qy = RF.fz * px - RF.fx * pz, qz = RF.fx * py - RF.fy * px;
    o.up[0] = px * ca + qx * sa; o.up[1] = py * ca + qy * sa; o.up[2] = pz * ca + qz * sa;
  }
  for (const v of [o.eye, o.look, o.up]) for (const x of v) if (!Number.isFinite(x)) return false;
  return true;
}
