import type RAPIER_NS from '@dimforge/rapier3d-compat';
import type { Sim, Marble } from './sim';
import { grip } from './sim';
import type { PlacedMachine } from './run';
import type { Vec } from './pieces';
import { BUCKET, FEED } from './pieces';
import { MR, G0 } from './constants';
import { Loop } from './rails';

/** Something a mechanism did that the game may want to make a noise or a picture for. */
export interface MachineEvent { type: 'plop' | 'flush' | 'drum' | 'feed' | 'load'; piece: number; which?: number; strength?: number }

/**
 * A mechanism only ever moves its own parts: a plug, a trapdoor, a drum, a bucket. Marbles are never
 * steered. What they do next is up to the physics engine.
 */
export interface Machine {
  readonly kind: PlacedMachine['kind'];
  readonly piece: number;
  step(sim: Sim, dt: number): void;
  /** Lets a rebuilt machine carry on from where the old one was (a wheel keeps its angle). */
  adopt?(old: Machine): void;
  /** Removes anything the machine added to the world besides fixed solids. */
  dispose?(sim: Sim): void;
}

type BowlSpec = Extract<PlacedMachine, { kind: 'toilet' }>;
type FeedSpec = Extract<PlacedMachine, { kind: 'drums' | 'wheel' }>;

/**
 * The solid parts of the feeder's drum, as seen from its own middle: a full cylinder for the
 * upper half, and below it two side pieces and a thin web, which leave a slot at each end just
 * big enough for one marble. All solid shapes, so a marble squeezed against the drum is pushed
 * out of it, never through it.
 */
function drumParts(R: typeof RAPIER_NS): RAPIER_NS.ColliderDesc[] {
  const F = FEED, y0 = 0.08, mouth = Math.asin((F.slotHalf + F.ease) / F.drumR), lowMid = (y0 + F.slotHigh) / 2, lowHalf = (F.slotHigh - y0) / 2;
  const web = F.slotAt - MR;                                    // a marble against the web sits at slotAt
  const parts = [
    R.ColliderDesc.cylinder((F.high - F.slotHigh) / 2, F.drumR).setTranslation(0, (F.high + F.slotHigh) / 2, 0),
    R.ColliderDesc.cuboid(web, lowHalf, F.slotHalf).setTranslation(0, lowMid, 0),
  ];
  for (const side of [1, -1]) {
    const pts: number[] = [];
    for (let i = 0; i <= 16; i++) {
      const a = mouth + ((Math.PI - 2 * mouth) * i) / 16, x = Math.cos(a) * F.drumR, z = side * Math.sin(a) * F.drumR;
      pts.push(x, y0, z, x, F.slotHigh, z);
    }
    // The corners of each slot's mouth are cut back a little, so a marble that is nearly lined up slides in.
    const corner = Math.cos(Math.asin(F.slotHalf / F.drumR)) * F.drumR - 3 * F.ease;
    for (const x of [corner, -corner]) pts.push(x, y0, side * F.slotHalf, x, F.slotHigh, side * F.slotHalf);
    const hull = R.ColliderDesc.convexHull(Float32Array.from(pts));
    if (hull) parts.push(hull);
  }
  return parts;
}

/**
 * Hands marbles on one at a time, each from a standstill in the same spot, so each takes the
 * same path afterwards. Two moving parts: the slotted drum, and the trapdoor on its far side.
 */
export class Feeder {
  /** The trapdoor is open. */
  open = false;
  /** How far the drum has turned. It rests at whole half turns, with one slot facing the queue and one over the trapdoor. */
  phase = 0;
  /** Which way the track is heading here, and the middle of the drum. */
  readonly ux: number; readonly uz: number; readonly cx: number; readonly cz: number;
  private static readonly LEAN = 0.48;          // the furthest it turns a slot toward one side of the queue (a marble against the side wall is about 0.4 round)
  private static readonly TURN = 0.5;           // seconds for a half turn, on Earth
  private drum: RAPIER_NS.RigidBody;
  private door: RAPIER_NS.Collider;
  private rest = 0;          // the whole half turn it is at
  private aim = 0;           // how far the slot facing the queue is turned to one side, to point at the marble that is next
  private base = 0;          // the same, before any sweeping to and fro
  private turning = 0;       // 0 when stopped, else how far through a half turn (0..1)
  private from = 0;
  private waited = 0;        // how long marbles have been waiting at this aim without one going in
  private idle = 0;          // how long nothing has been waiting

  constructor(private s: FeedSpec, sim: Sim) {
    const R = sim.RAPIER, F = FEED, dx = s.wall.x - s.wait.x, dz = s.wall.z - s.wait.z, len = Math.hypot(dx, dz);
    this.ux = dx / len; this.uz = dz / len;
    this.cx = s.wait.x - this.ux * F.dropAt; this.cz = s.wait.z - this.uz * F.dropAt;
    this.drum = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(this.cx, s.floorY, this.cz));
    for (const part of drumParts(R)) sim.world.createCollider(part.setFriction(grip(0.3)).setRestitution(0.05), this.drum);
    // The trapdoor is the far half of the floor. It leans a little toward the wall, so a marble on it settles against the wall.
    const half = -Math.atan2(this.uz, this.ux) / 2, a = Math.sin(half), b = Math.cos(half), c = Math.sin(-F.tip / 2), d = Math.cos(-F.tip / 2), mid = 0.28;
    this.door = sim.addFixed(R.ColliderDesc.cuboid(0.3, 0.03, F.wallR + F.wallT).setTranslation(this.cx + this.ux * mid, s.floorY - 0.03 - 0.3 * Math.sin(F.tip), this.cz + this.uz * mid)
      .setRotation({ x: a * c, y: d * a, z: b * c, w: b * d }).setFriction(grip(0.6)).setRestitution(0.05));
    this.place(true);
  }

  adopt(old: Feeder) { this.phase = this.rest = Math.round(old.phase / Math.PI) * Math.PI; this.aim = this.base = 0; this.place(true); }
  dispose(sim: Sim) { sim.world.removeRigidBody(this.drum); }

  private place(jump: boolean) {
    const half = -(this.phase + Math.atan2(this.uz, this.ux)) / 2, q = { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
    if (jump) this.drum.setRotation(q, true); else this.drum.setNextKinematicRotation(q);
  }

  /**
   * Works the drum and the trapdoor. Returns the marble over the trapdoor once it is standing still there.
   *
   * The drum does not stop square. With a crowd pushing from behind, the marbles in front sit side by side,
   * one each side of the middle, and hold each other out of a slot that points between them. So the feeder
   * looks where the marble nearest the drum is and stops with the slot pointing at it. The slot over the
   * trapdoor is then off to one side by the same amount, which is fine: a marble there still settles into
   * the corner between the slot and the wall, and drops from rest.
   */
  update(sim: Sim, dt: number): Marble | null {
    const s = this.s, F = FEED, slow = Math.sqrt(G0 / sim.g), lean = this.phase - this.rest, cl = Math.cos(lean), sl = Math.sin(lean);
    let seated = false, caught = false, below = false, far: Marble | null = null, ready: Marble | null = null, next = NaN, nearest = 1.05;
    for (const m of sim.marbles) {
      const p = m.body.translation(), ex = p.x - this.cx, ez = p.z - this.cz, dy = p.y - s.wait.y;
      const a = ex * this.ux + ez * this.uz, c = -ex * this.uz + ez * this.ux;
      if (Math.abs(c) > 0.9 || a < -1.6 || a > 0.9 || dy > 1.2 || dy < -0.7) continue;
      if (dy < -0.04) { if (a > -0.1 && dy > -0.52) below = true; continue; }     // on its way down through the trapdoor, not yet clear of it
      m.held = true;                                                             // being handled, not stuck
      const low = dy < 0.14, v = m.body.linvel(), v2 = (v.x * v.x + v.y * v.y + v.z * v.z) / (sim.scale * sim.scale);
      if (low && v2 < 1 && (a + cl * F.slotAt) ** 2 + (c + sl * F.slotAt) ** 2 < 0.07 * 0.07) seated = true;
      else if (low && (a - cl * F.slotAt) ** 2 + (c - sl * F.slotAt) ** 2 < 0.1 * 0.1) {
        far = m;
        if ((a - cl * F.dropAt) ** 2 + (c - sl * F.dropAt) ** 2 < 0.04 * 0.04 && v2 < 0.0009) ready = m;
      } else if (low && Math.abs(c * cl - a * sl) < 0.07 && -(a * cl + c * sl) < F.drumR + 0.05 && -(a * cl + c * sl) > 0) {
        caught = true;                                                           // in the mouth of the slot, but not all the way in
      } else if (a < -0.3) {
        // Waiting on the queue side. The one nearest the drum is next; note which way it lies.
        const d = Math.hypot(a, c) + Math.max(0, dy - 0.1);                      // one riding high on its neighbors is further from getting in
        if (d < nearest) { nearest = d; next = Math.max(-Feeder.LEAN, Math.min(Feeder.LEAN, Math.atan2(-c, -a))); }
      }
    }
    if (this.turning > 0) {
      this.turning = Math.min(1, this.turning + dt / (Feeder.TURN * slow));
      const u = this.turning, ease = u * u * (3 - 2 * u), to = this.rest + Math.PI + this.aim;
      this.phase = this.from + (to - this.from) * ease;
      if (this.turning >= 1) { this.phase = to; this.rest += Math.PI; this.turning = 0; }
      this.place(false);
      return null;
    }
    if (this.open && !below && !far) { this.open = false; this.door.setEnabled(true); }
    const busy = far !== null || (this.open && below);                            // the far slot's marble is not out of the drum's way yet
    if (seated && !busy) {
      // Off it goes, stopping with the other slot pointing at whichever marble is next (straight ahead if none is in sight).
      this.aim = this.base = next === next ? next : 0; this.from = this.phase; this.turning = 1e-6; this.waited = 0;
      sim.emit({ type: 'feed', piece: s.piece });
      return null;
    }
    if (!busy && !seated) {
      if (caught || next === next) {
        // Follow the next marble as the ones in front shuffle about, but hold still once one is part way in.
        // If it still does not go in, sweep slowly to and fro across it.
        this.idle = 0; this.waited += dt;
        if (!caught && Math.abs(next - this.base) > 0.04) this.base = next;
        const u = (this.waited / slow - 0.8) / 1.4, sweep = u > 0 ? 0.14 * (4 * Math.abs(u - Math.floor(u + 0.75) + 0.25) - 1) : 0;
        this.aim = this.base + sweep;
      } else {
        // Nothing waiting: a marble arriving on its own comes down the middle.
        this.waited = 0; this.idle += dt;
        if (this.idle > 0.4 * slow) this.aim = this.base = 0;
      }
      const target = this.rest + this.aim;
      if (this.phase !== target) {
        const most = (3 * dt) / slow;                                           // never jerk the drum: it may be touching marbles
        this.phase += Math.max(-most, Math.min(most, target - this.phase));
        this.place(false);
      }
    }
    return !this.open && this.phase === this.rest + this.aim ? ready : null;
  }

  drop(m: Marble) { this.open = true; this.door.setEnabled(false); m.body.wakeUp(); }
}

/** The plug in the drain of a bowl, and the marbles sitting on it. */
class Plug {
  open = false;
  private solid: RAPIER_NS.Collider;
  constructor(private s: BowlSpec, sim: Sim) {
    this.solid = sim.addFixed(sim.RAPIER.ColliderDesc.cylinder(0.04, s.plugR).setTranslation(s.c.x, s.plugY, s.c.z).setFriction(grip(0.6)).setRestitution(0.05));
  }
  /** Marbles in the bowl, and which of them (if any) has come to rest on the plug. */
  look(sim: Sim) {
    const s = this.s, inBowl: Marble[] = [];
    let resting: Marble | null = null, inDrain = false;
    for (const m of sim.marbles) {
      const p = m.body.translation(), dx = p.x - s.c.x, dz = p.z - s.c.z, d2 = dx * dx + dz * dz;
      if (d2 > s.rimR * s.rimR || p.y < s.plugY - 0.3 || p.y > s.c.y + 0.7) continue;
      inBowl.push(m);
      if (d2 > s.plugR * s.plugR) continue;
      if (Math.abs(p.y - s.plugY) < MR + 0.05) inDrain = true;          // overlapping where the plug goes
      const v = m.body.linvel();
      if (Math.abs(p.y - (s.plugY + 0.04 + MR)) < 0.1 && v.x * v.x + v.y * v.y + v.z * v.z < 0.04 * sim.scale * sim.scale) resting = m;
    }
    return { inBowl, resting, inDrain };
  }
  set(open: boolean) { this.open = open; this.solid.setEnabled(!open); }
}

/** Marbles pour into the bowl and sit on a plug. A hand comes out of the tank, pulls the handle, and they go down the drain. */
export class Toilet implements Machine {
  readonly kind = 'toilet';
  readonly piece: number;
  /** 0 when idle. Otherwise how far through its visit the hand is, 0..1: it pulls the handle at PULL. */
  reach = 0;
  flushing = 0;                // seconds of flush left; 0 when the plug is shut
  static readonly PULL = 0.62;
  private static readonly VISIT = 1.5;      // seconds for the hand to come out, pull, and go back in
  private plug: Plug;
  private settled = 0;
  private inside = new Set<Marble>();

  constructor(readonly spec: Extract<PlacedMachine, { kind: 'toilet' }>, sim: Sim) { this.piece = spec.piece; this.plug = new Plug(spec, sim); }

  step(sim: Sim, dt: number) {
    const { inBowl, resting, inDrain } = this.plug.look(sim);
    for (const m of inBowl) { if (!this.inside.has(m)) sim.emit({ type: 'plop', piece: this.piece }); if (!this.plug.open) m.held = true; }
    this.inside = new Set(inBowl);
    if (this.flushing > 0) {
      this.flushing -= dt;
      if (this.flushing <= 0) { if (inDrain) this.flushing = 0.05; else { this.flushing = 0; this.plug.set(false); } }   // never shut the plug on a marble
    }
    if (this.reach > 0) {
      const before = this.reach;
      this.reach = Math.min(1, this.reach + dt / Toilet.VISIT);
      if (before < Toilet.PULL && this.reach >= Toilet.PULL) {
        this.flushing = 0.9 * Math.sqrt(G0 / sim.g);
        this.plug.set(true);
        for (const m of inBowl) m.body.wakeUp();
        sim.emit({ type: 'flush', piece: this.piece });
      }
      if (this.reach >= 1) this.reach = 0;
    } else if (!this.flushing) {
      // One marble sitting still on the plug is enough to bring the hand out.
      this.settled = resting ? this.settled + dt : 0;
      if (this.settled > 0.3 * Math.sqrt(G0 / sim.g)) { this.settled = 0; this.reach = 0.001; }
    }
  }
}

/**
 * A feeder drops marbles one at a time onto the first drum, and they bounce on down the line
 * into a tray. Starting each one from rest in the same spot is what makes every marble take
 * the same path. The bounces themselves are the physics engine's.
 */
export class Drums implements Machine {
  readonly kind = 'drums';
  readonly piece: number;
  /** When each pad was last hit, by the simulation clock. For the bounce animation. */
  hitAt: number[];
  feed: Feeder;
  private settled = 0;
  private sinceDrop = 10;
  private falling = new Map<Marble, number>();     // marbles among the drums, and their last upward speed

  constructor(readonly spec: Extract<PlacedMachine, { kind: 'drums' }>, sim: Sim) {
    this.piece = spec.piece; this.feed = new Feeder(spec, sim);
    this.hitAt = spec.pads.map(() => -10);
  }

  adopt(old: Machine) { if (old instanceof Drums) this.feed.adopt(old.feed); }
  dispose(sim: Sim) { this.feed.dispose(sim); }

  step(sim: Sim, dt: number) {
    const s = this.spec, slow = Math.sqrt(G0 / sim.g);
    for (const m of sim.marbles) if (m.at >= 0 && m.at < s.out && sim.pieceOf(m.at) === s.piece) m.held = true;    // queueing is not being stuck
    this.sinceDrop += dt;
    // Let the next one go only once it has stood still for a moment, and the one before has had time to get clear.
    const m = this.feed.update(sim, dt);
    this.settled = m ? this.settled + dt : 0;
    if (m && this.settled > 0.08 * slow && this.sinceDrop > 0.7 * slow) { this.feed.drop(m); this.settled = 0; this.sinceDrop = 0; }
    // Hear the hits: a marble over a pad whose fall has just turned into a rise.
    const first = s.pads[0], last = s.pads[s.pads.length - 1], hx = Math.cos(s.yaw), hz = Math.sin(s.yaw);
    const reach = (last.x - first.x) * hx + (last.z - first.z) * hz + 1.2;
    for (const m of sim.marbles) {
      const p = m.body.translation(), along = (p.x - first.x) * hx + (p.z - first.z) * hz;
      if (p.y > s.floorY - 0.1 || p.y < last.y - 0.3 || along < -1 || along > reach) { this.falling.delete(m); continue; }
      const vy = m.body.linvel().y, was = this.falling.get(m) ?? 0;
      if (was < -0.4 * sim.scale && vy > 0) {
        let which = -1, best = Infinity;
        s.pads.forEach((pad, i) => { const d = (p.x - pad.x) ** 2 + (p.z - pad.z) ** 2; if (d < best) { best = d; which = i; } });
        if (which >= 0 && best < (s.pads[which].r + 0.25) ** 2) { this.hitAt[which] = sim.clock; sim.emit({ type: 'drum', piece: this.piece, which, strength: Math.min(1, -was / (4 * sim.scale)) }); }
      }
      this.falling.set(m, vy);
    }
    for (const m of this.falling.keys()) if (!sim.marbles.includes(m)) this.falling.delete(m);
  }
}

/**
 * Solid buckets go round on a wheel. A feeder holds a marble over the buckets' path; its
 * trapdoor opens when a bucket is coming, and the marble falls in. At the top each bucket tips sideways
 * and pours its marble into a tray.
 */
export class Wheel implements Machine {
  readonly kind = 'wheel';
  readonly piece: number;
  angle = 0;                                   // seat 0's place on the rim; the wheel turns so its top moves forward
  /** How far each bucket is tipped, in radians. For drawing. */
  tip: number[];
  /** True while marbles are waiting for, or riding in, the buckets. */
  busy = false;
  static readonly SPEED = 0.42;                // radians a second on Earth; scaled with gravity so the timing holds on every world
  feed: Feeder;
  private buckets: RAPIER_NS.RigidBody[] = [];
  private quiet = 0;

  constructor(readonly spec: Extract<PlacedMachine, { kind: 'wheel' }>, sim: Sim) {
    const R = sim.RAPIER, s = spec, B = BUCKET;
    this.piece = s.piece;
    this.tip = Array.from({ length: s.seats }, () => 0);
    this.feed = new Feeder(spec, sim);
    for (let k = 0; k < s.seats; k++) {
      const body = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
      const part = (hx: number, hy: number, hz: number, x: number, y: number, z: number) =>
        sim.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(grip(0.7)).setRestitution(0.05), body);
      const wy = B.wall / 2 - B.floor;                              // walls run from the floor up
      part(B.halfLen + 0.05, 0.03, B.halfWide + 0.05, 0, -B.floor - 0.03, 0);            // floor
      part(0.03, B.wall / 2, B.halfWide + 0.05, B.halfLen + 0.03, wy, 0);                // front and back
      part(0.03, B.wall / 2, B.halfWide + 0.05, -B.halfLen - 0.03, wy, 0);
      part(B.halfLen + 0.05, B.wall / 2, 0.03, 0, wy, B.halfWide + 0.03);                // sides
      part(B.halfLen + 0.05, B.wall / 2, 0.03, 0, wy, -B.halfWide - 0.03);
      this.buckets.push(body);
    }
    this.place(true);
  }

  adopt(old: Machine) { if (old instanceof Wheel) { this.angle = old.angle; this.place(true); this.feed.adopt(old.feed); } }
  dispose(sim: Sim) { for (const b of this.buckets) sim.world.removeRigidBody(b); this.buckets = []; this.feed.dispose(sim); }

  /** Where seat `k` is on the rim, and its angle round from "straight ahead" (so the top is at a quarter turn). */
  seat(k: number): Vec & { phi: number } {
    const s = this.spec, TAU = Math.PI * 2;
    const phi = (((this.angle + (k / s.seats) * TAU) % TAU) + TAU) % TAU, c = Math.cos(phi) * s.radius;
    return { x: s.c.x + Math.cos(s.yaw) * c, y: s.c.y + Math.sin(phi) * s.radius, z: s.c.z + Math.sin(s.yaw) * c, phi };
  }

  /** How far a bucket at angle phi is tipped: level all the way round, except a pour just after the top. */
  private static tipAt(phi: number): number {
    const top = Math.PI / 2, ease = (u: number) => { const t = Math.min(1, Math.max(0, u)); return t * t * (3 - 2 * t); };
    const going = ease((top + 0.2 - phi) / 0.22), back = ease((top - 0.35 - phi) / 0.35);
    return 2.1 * going * (1 - back);            // well past a right angle, so the side wall becomes a chute
  }

  private place(jump: boolean) {
    const s = this.spec, half = -s.yaw / 2, qy = { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
    this.buckets.forEach((b, k) => {
      const at = this.seat(k), t = (this.tip[k] = Wheel.tipAt(at.phi));
      // Tip toward the open side (the left of the piece's heading), about the line of travel.
      const qx = { x: Math.sin(-t / 2), y: 0, z: 0, w: Math.cos(-t / 2) };
      const q = { w: qy.w * qx.w - qy.y * 0 - 0, x: qy.w * qx.x, y: qy.y * qx.w, z: -qy.y * qx.x };       // qy * qx
      if (jump) { b.setTranslation(at, true); b.setRotation(q, true); }
      else { b.setNextKinematicTranslation(at); b.setNextKinematicRotation(q); }
    });
  }

  step(sim: Sim, dt: number) {
    const s = this.spec, TAU = Math.PI * 2, slow = Math.sqrt(G0 / sim.g), speed = Wheel.SPEED / slow;
    this.angle = (((this.angle - speed * dt) % TAU) + TAU) % TAU;
    this.place(false);

    let riders = 0, queued = 0;
    for (const m of sim.marbles) {
      const p = m.body.translation();
      if (m.at >= 0 && m.at < s.out && sim.pieceOf(m.at) === s.piece) { m.held = true; queued++; }
      const along = (p.x - s.c.x) * Math.cos(s.yaw) + (p.z - s.c.z) * Math.sin(s.yaw), across = -(p.x - s.c.x) * Math.sin(s.yaw) + (p.z - s.c.z) * Math.cos(s.yaw);
      if (Math.abs(Math.hypot(along, p.y - s.c.y) - s.radius) < 0.9 && Math.abs(across) < 0.6) { riders++; m.held = true; }
    }
    // The floor gives way when a bucket will be underneath by the time the marble has fallen into it.
    const fall = Math.sqrt((2 * (0.4 + BUCKET.floor + 0.02)) / sim.g), lead = speed * fall;
    const m = this.feed.update(sim, dt);
    let coming = false;
    for (let k = 0; k < s.seats; k++) if (Math.abs(this.seat(k).phi - (1.5 * Math.PI + lead)) < speed * dt * 0.75 + 1e-4) coming = true;
    if (m && coming) { this.feed.drop(m); sim.emit({ type: 'load', piece: this.piece }); }
    this.quiet = riders + queued > 0 ? 0 : this.quiet + dt;
    this.busy = this.quiet < 1.5 * slow;
  }
}

/** Sizes and timing of a train: a steam engine pulling one open car. Speeds are on Earth; every world scales them like the wheel. */
export const TRAIN = {
  speed: 2,          // units a second between stations
  ramp: 2.5,         // seconds to get up to speed, and to slow down again: the push is gentle and has no jolt
  dwell: 1.2,        // seconds stopped at each station
  clear: 2,          // the closest one train comes to the back of the one in front
  engine: 1.3, car: 1.1, gap: 0.2,          // lengths, and the space between engine and car
  wheelbase: 0.3,                           // the ends of each vehicle sit this far in from its ends, on the track
  /** The car's inside: half its length, half its width, its wall height, and its floor above the rails. */
  hold: { halfLen: 0.45, halfWide: 0.38, wall: 0.45, floor: 0.32 },
};

/** Where a vehicle is: its middle, which way it heads (yaw, as track pieces use it) and how far its nose is tipped up. */
export interface VehiclePose { x: number; y: number; z: number; yaw: number; pitch: number }

type TrainSpec = Extract<PlacedMachine, { kind: 'train' }>;

/**
 * Trains going round a finished railway line. Every train runs the same timetable, a fixed
 * time behind the one in front: stop at the first station, run to the far one, stop, run back.
 * So trains never bunch up. One that is running closes on one that is stopped, by about the
 * distance it covers while the other waits, and drops back again when it makes its own stop.
 *
 * Engines and cars are solid moving bodies. In this first stage nothing loads them.
 */
export class Trains implements Machine {
  readonly kind = 'train';
  readonly piece: number;
  readonly loop: Loop;
  readonly count: number;
  /** Seconds of timetable, counted as on Earth, since the line was built. */
  tau = 0;
  /** Seconds the timetable takes to come round again. */
  readonly period: number;
  private legs: { at: number; dwell: number; run: number; dist: number }[];
  private bodies: { engine: RAPIER_NS.RigidBody; car: RAPIER_NS.RigidBody }[] = [];

  constructor(readonly spec: TrainSpec, sim: Sim) {
    const R = sim.RAPIER, T = TRAIN;
    this.piece = spec.piece;
    this.loop = new Loop(spec.loop);
    const L = this.loop.length, sA = this.loop.cum[spec.stops[0]], sB = this.loop.cum[spec.stops[1]];
    const ride = (d: number) => d / T.speed + T.ramp;
    this.legs = [{ at: sA, dwell: T.dwell, dist: sB - sA, run: ride(sB - sA) }, { at: sB, dwell: T.dwell, dist: L - (sB - sA), run: ride(L - (sB - sA)) }];
    this.period = this.legs.reduce((t, l) => t + l.dwell + l.run, 0);
    // As many trains as fit, in pairs. A running train closes on a stopped one by what it covers while
    // the other slows, waits and speeds up again, so that much gap comes on top of the clearance.
    const long = T.car + T.gap + T.engine, spacing = T.clear + long + T.speed * (T.dwell + T.ramp);
    this.count = Math.max(2, 2 * Math.floor((T.speed * this.period) / (2 * spacing)));
    const H = T.hold;
    for (let k = 0; k < this.count; k++) {
      const engine = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
      sim.world.createCollider(R.ColliderDesc.cuboid(T.engine / 2, 0.32, 0.36).setTranslation(0, 0.5, 0).setFriction(grip(0.6)).setRestitution(0.1), engine);
      const car = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
      const part = (hx: number, hy: number, hz: number, x: number, y: number, z: number) =>
        sim.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(grip(0.7)).setRestitution(0.05), car);
      const wy = H.floor + H.wall / 2;
      part(H.halfLen + 0.05, 0.03, H.halfWide + 0.05, 0, H.floor - 0.03, 0);
      part(0.03, H.wall / 2, H.halfWide + 0.05, H.halfLen + 0.03, wy, 0);
      part(0.03, H.wall / 2, H.halfWide + 0.05, -H.halfLen - 0.03, wy, 0);
      part(H.halfLen + 0.05, H.wall / 2, 0.03, 0, wy, H.halfWide + 0.03);
      part(H.halfLen + 0.05, H.wall / 2, 0.03, 0, wy, -H.halfWide - 0.03);
      this.bodies.push({ engine, car });
    }
    this.place(true);
  }

  adopt(old: Machine) { if (old instanceof Trains) { this.tau = old.tau; this.place(true); } }
  dispose(sim: Sim) { for (const b of this.bodies) { sim.world.removeRigidBody(b.engine); sim.world.removeRigidBody(b.car); } this.bodies = []; }

  /** How far round the loop the middle of train k's car is, and whether it is stopped. */
  carAt(k: number): { s: number; stopped: boolean; station: number } {
    const T = TRAIN, v = T.speed, ta = T.ramp;
    let t = (((this.tau + (k * this.period) / this.count) % this.period) + this.period) % this.period;
    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i];
      if (t < leg.dwell) return { s: leg.at, stopped: true, station: i };
      t -= leg.dwell;
      if (t < leg.run) {
        // Speed eases up as half a cosine wave, holds, and eases down the same way.
        const ramp = (u: number) => (v / 2) * (u - (ta / Math.PI) * Math.sin((Math.PI * u) / ta));
        const d = t < ta ? ramp(t) : t > leg.run - ta ? leg.dist - ramp(leg.run - t) : (v * ta) / 2 + v * (t - ta);
        return { s: leg.at + d, stopped: false, station: -1 };
      }
      t -= leg.run;
    }
    return { s: this.legs[0].at, stopped: true, station: 0 };
  }

  /** Where a vehicle whose middle is `s` along the loop sits, from the track under its two ends. */
  private pose(s: number, len: number): VehiclePose {
    const half = len / 2 - TRAIN.wheelbase, a = this.loop.at(s + half), b = this.loop.at(s - half);
    const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, yaw: Math.atan2(dz, dx), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
  }

  /** Engine then car, for each train. */
  poses(): { engine: VehiclePose; car: VehiclePose }[] {
    const T = TRAIN, out: { engine: VehiclePose; car: VehiclePose }[] = [];
    for (let k = 0; k < this.count; k++) {
      const s = this.carAt(k).s;
      out.push({ car: this.pose(s, T.car), engine: this.pose(s + T.car / 2 + T.gap + T.engine / 2, T.engine) });
    }
    return out;
  }

  private place(jump: boolean) {
    const ps = this.poses();
    this.bodies.forEach((b, k) => {
      for (const [body, p] of [[b.engine, ps[k].engine], [b.car, ps[k].car]] as const) {
        // Turn to the heading (about the vertical), then tip the nose up (about the vehicle's own sideways axis).
        const hy = -p.yaw / 2, hz = p.pitch / 2, cy = Math.cos(hy), sy = Math.sin(hy), cz = Math.cos(hz), sz = Math.sin(hz);
        const q = { w: cy * cz, x: sy * sz, y: sy * cz, z: cy * sz };
        const at = { x: p.x, y: p.y, z: p.z };
        if (jump) { body.setTranslation(at, true); body.setRotation(q, true); }
        else { body.setNextKinematicTranslation(at); body.setNextKinematicRotation(q); }
      }
    });
  }

  step(sim: Sim, dt: number) {
    this.tau += dt * Math.sqrt(sim.g / G0);
    this.place(false);
  }
}

export function buildMachine(spec: PlacedMachine, sim: Sim): Machine {
  switch (spec.kind) {
    case 'toilet': return new Toilet(spec, sim);
    case 'drums': return new Drums(spec, sim);
    case 'wheel': return new Wheel(spec, sim);
    case 'train': return new Trains(spec, sim);
  }
}
