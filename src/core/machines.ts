import type RAPIER_NS from '@dimforge/rapier3d-compat';
import type { Sim, Marble } from './sim';
import { grip, PROPS } from './sim';
import type { PlacedMachine } from './run';
import type { Vec } from './pieces';
import { BUCKET, FEED } from './pieces';
import { MR, G0, R as TROUGH_R, WALL, OPEN_MAX } from './constants';
import { Loop, HOPPER, RAIL } from './rails';
import { COASTER, CHUTE, CoasterTrack, PITCH, coasterTrack } from './coaster';
import { SUSAN, FROG, VOLCANO, DOMINO, TREB, JACK, jackHat, Hold } from './pieces';
import { Hole } from './hole';
import { Pinball } from './pinball';
import { Trampoline } from './trampoline';
import { ROCKET, CLAW } from './pieces';
import { GONDOLA, gondolaPath, gondolaLength, DUCK } from './pieces';

/** Something a mechanism did that the game may want to make a noise or a picture for. */
/** `chuff` and `whistle` come from train `which`; a chuff's `strength` is how fast it is going (0..1). */
export interface MachineEvent { type: 'plop' | 'flush' | 'drum' | 'boing' | 'feed' | 'load' | 'chuff' | 'whistle' | 'derail' | 'coin' | 'crank' | 'beep' | 'start' | 'croak' | 'spit' | 'bumper' | 'flip' | 'sling' | 'lane' | 'jackpot' | 'rumble' | 'erupt' | 'domino' | 'release' | 'beamout' | 'beamin' | 'warp' | 'fling' | 'wind' | 'countdown' | 'launch' | 'hatch' | 'land' | 'whirr' | 'grab' | 'prize' | 'slip' | 'quack' | 'wobble' | 'jingle' | 'pop' | 'lid'; piece: number; which?: number; strength?: number }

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
  /**
   * Some pieces of the run have just been broken (all of them so far: `broken`). Only for mechanisms that reach over many
   * pieces (railways and coasters): they are kept, and see to it themselves. Any other goes when its own piece breaks.
   */
  struck?(sim: Sim, broken: ReadonlySet<number>): void;
}

type BowlSpec = Extract<PlacedMachine, { kind: 'toilet' }>;
type FeedSpec = Extract<PlacedMachine, { kind: 'drums' | 'trampoline' | 'wheel' | 'gumball' | 'susan' | 'trebuchet' | 'rocket' | 'claw' | 'gondola' | 'duck' }>;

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
  /** The meter: a barrier across the queue a little before the feeder (see `mend`), and where it stands. */
  private meter: RAPIER_NS.Collider | null = null;
  readonly gate: Vec | null = null;
  static readonly METER = 1.0;                  // how far before the end of the track the meter stands

  /**
   * `mend` turns on fixes for rare jams found by racing hundreds of fields through the gondola and the duck, and then
   * the drum set (see docs/handoffs/DUCK_GONDOLA.md). It is on for every feeder.
   * - Sweep to and fro when marbles are waiting but all of them ride high (so none counts as next). Otherwise the drum
   *   stood still for good under a wedge of three: two riding high on one beneath, against the drum.
   * - If marbles have waited 6 s without one going in, give a half turn with both slots empty. On the Moon two sat side
   *   by side against the drum, above its slots, propped up by one beneath and behind them; no aim let any of them in.
   * - If a marble reaches the far slot while the drum is still easing toward a new aim, take the drum's angle as the aim.
   *   Otherwise the drum froze short of its aim (it does not move while the far slot is busy) and never let the marble go.
   * - Meter the queue, as the trebuchet does with its own barrier: a barrier across the track a little before the feeder
   *   lets at most three at a time down to the drum, and never comes down on a marble. Under a long queue (a stream of
   *   25) the press of marbles from behind wedged two side by side above the slots, propped up by one beneath, and
   *   nothing the drum did shifted them (drum set, Jupiter, start height 28, after a chute: 10 of 25 home).
   * All feeders have `mend` on since 2026-12-17; the trebuchet keeps its own meter.
   */
  constructor(private s: FeedSpec, sim: Sim, private mend = true) {
    const R = sim.RAPIER, F = FEED, dx = s.wall.x - s.wait.x, dz = s.wall.z - s.wait.z, len = Math.hypot(dx, dz);
    this.ux = dx / len; this.uz = dz / len;
    this.cx = s.wait.x - this.ux * F.dropAt; this.cz = s.wait.z - this.uz * F.dropAt;
    this.drum = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(this.cx, s.floorY, this.cz));
    for (const part of drumParts(R)) sim.world.createCollider(part.setFriction(grip(0.3)).setRestitution(0.05), this.drum);
    // The trapdoor is the far half of the floor. It leans a little toward the wall, so a marble on it settles against the wall.
    const half = -Math.atan2(this.uz, this.ux) / 2, a = Math.sin(half), b = Math.cos(half), c = Math.sin(-F.tip / 2), d = Math.cos(-F.tip / 2), mid = 0.28;
    this.door = sim.addFixed(R.ColliderDesc.cuboid(0.3, 0.03, F.wallR + F.wallT).setTranslation(this.cx + this.ux * mid, s.floorY - 0.03 - 0.3 * Math.sin(F.tip), this.cz + this.uz * mid)
      .setRotation({ x: a * c, y: d * a, z: b * c, w: b * d }).setFriction(grip(0.6)).setRestitution(0.05));
    if (mend && s.kind !== 'trebuchet') {
      // From the marble waiting over the trapdoor back past the end of the track; the trough's floor there, a little low.
      const back = F.ahead + Feeder.METER, g = { x: s.wait.x - this.ux * back, y: s.floorY + F.floor - TROUGH_R + Feeder.METER * 0.2, z: s.wait.z - this.uz * back };
      this.gate = g;
      this.meter = sim.addFixed(R.ColliderDesc.cuboid(0.04, 0.5, 0.6).setTranslation(g.x, g.y + 0.5, g.z)
        .setRotation({ w: Math.cos(half), x: 0, y: Math.sin(half), z: 0 }).setFriction(grip(0.3)).setRestitution(0.1));
      this.meter.setEnabled(false);
    }
    this.place(true);
  }

  /** The meter is down across the queue. (Kept here: when the track is rebuilt the old barrier is gone before the new
   *  feeder adopts the old one's state, and asking a removed collider crashes Rapier.) */
  metering = false;

  adopt(old: Feeder) { this.phase = this.rest = Math.round(old.phase / Math.PI) * Math.PI; this.aim = this.base = 0; this.place(true); this.metering = old.metering; this.meter?.setEnabled(this.metering); }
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
    if (this.meter && this.gate) {
      const g = this.gate;
      let past = 0, at = false;
      for (const m of sim.marbles) {
        const p = m.body.translation(), along = (p.x - g.x) * this.ux + (p.z - g.z) * this.uz, side = -(p.x - g.x) * this.uz + (p.z - g.z) * this.ux;
        if (Math.abs(side) > 0.9 || Math.abs(p.y - g.y) > 1.5) continue;
        if (Math.abs(along) < MR + 0.12) at = true;
        else if (along > 0 && along < Feeder.METER + F.ahead + 0.3) past++;
      }
      if (past >= 3 && !at) this.metering = true;
      else if (past <= 1) this.metering = false;
      this.meter.setEnabled(this.metering);
    }
    let seated = false, caught = false, below = false, far: Marble | null = null, ready: Marble | null = null, next = NaN, nearest = 1.3, crowd = false;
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
        crowd = true;
        // Waiting on the queue side. The one nearest the drum is next; note which way it lies. (Counted out to 1.3: two
        // side by side at the end of the tube sit high on its walls, and at 1.05 neither counted, so the drum stood still
        // with its slot between them for good; found with the trebuchet right after the start, at Jupiter's gravity.)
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
    if (this.mend && next !== next && crowd && !caught) next = 0;
    if (this.mend && far && !this.open) this.aim = this.base = this.phase - this.rest;
    if (!busy && !seated) {
      if (caught || next === next) {
        // Follow the next marble as the ones in front shuffle about, but hold still once one is part way in.
        // If it still does not go in, sweep slowly to and fro across it.
        this.idle = 0; this.waited += dt;
        if (!caught && Math.abs(next - this.base) > 0.04) this.base = next;
        // With `mend`, if that has not worked after 6 s, it turns half way round anyway with both slots empty. The top of
        // the drum rubs the marbles above its mouth round with it, which breaks up a wedge of two side by side.
        if (this.mend && !caught && this.waited / slow > 6) {
          this.aim = this.base = 0; this.from = this.phase; this.turning = 1e-6; this.waited = 0;
          return null;
        }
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

/**
 * The wishing well's water, a force on the marbles in it and nothing else (like the toilet's swirl, which it is modelled on). A
 * marble under the surface, in the funnel and above its hole, is pulled toward the water's speed: round the funnel the way
 * the track brought it in, and a little inward toward the hole; and the water holds it up a little (a share of its weight), so
 * it sinks into the water instead of rolling through. The funnel itself, and the hole, are what they always were.
 */
export const WELL_WATER_FORCE = { pull: 3, swirl: 1.6, inward: 0.5, float: 0.4 };
export class Well implements Machine {
  readonly kind = 'well';
  readonly piece: number;
  constructor(readonly spec: Extract<PlacedMachine, { kind: 'well' }>, _sim: Sim) { this.piece = spec.piece; }
  step(sim: Sim, dt: number) {
    const s = this.spec, F = WELL_WATER_FORCE, rate = Math.sqrt(sim.g / G0), pull = Math.min(1, F.pull * dt * rate);
    for (const m of sim.marbles) {
      if (m.home) continue;
      const p = m.body.translation();
      if (p.y > s.c.y + 0.5 * MR || p.y < s.hole.y - 0.1) continue;
      let dx = p.x - s.c.x, dz = p.z - s.c.z, d = Math.hypot(dx, dz);
      if (d >= s.r) continue;
      if (d < 1e-3) { dx = 1; dz = 0; d = 1; }
      dx /= d; dz /= d;
      const v = m.body.linvel(), tx = -dz, tz = dx, vt = v.x * tx + v.z * tz, vr = v.x * dx + v.z * dz;
      const kt = (F.swirl * rate - vt) * pull / m.heft, kr = (-F.inward * rate - vr) * pull * 0.5 / m.heft;
      m.body.setLinvel({ x: v.x + tx * kt + dx * kr, y: v.y + F.float * sim.g * dt, z: v.z + tz * kt + dz * kr }, true);
    }
  }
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

/**
 * Marbles pour into the bowl and sit on a plug. A hand comes out of the tank and pulls the
 * handle. The water swirls first, with the drain still shut, pushing marbles round the bowl;
 * then the drain opens and they spiral down it. The water's push is a force on each marble, like
 * drag from moving water: nothing is moved by hand.
 */
export class Toilet implements Machine {
  readonly kind = 'toilet';
  readonly piece: number;
  /** 0 when idle. Otherwise how far through its visit the hand is, 0..1: it pulls the handle at PULL. */
  reach = 0;
  /** Seconds of swirling left before the drain opens. */
  swirling = 0;
  flushing = 0;                // seconds of open drain left; 0 when the plug is shut
  static readonly PULL = 0.55;
  static readonly VISIT = 3.2;              // seconds for the hand to come out, take hold of the handle, pull, and go back in
  static readonly SWIRL = 2.4;              // seconds the water swirls before the drain opens (on Earth)
  static readonly DRAIN = 1.8;              // seconds the drain stays open (on Earth), still swirling
  /** How fast the water goes round, in units a second on Earth. */
  static readonly WATER = 3.3;
  private plug: Plug;
  private settled = 0;
  private inside = new Set<Marble>();

  constructor(readonly spec: Extract<PlacedMachine, { kind: 'toilet' }>, sim: Sim) { this.piece = spec.piece; this.plug = new Plug(spec, sim); }

  /**
   * The water pulls each marble in the bowl toward its own speed: round and round, a little outward
   * while the drain is shut; once it opens, slowing down and flowing in toward the drain.
   */
  private stir(sim: Sim, inBowl: Marble[], dt: number) {
    const s = this.spec, rate = Math.sqrt(sim.g / G0), pull = Math.min(1, 6 * dt * rate);
    for (const m of inBowl) {
      const p = m.body.translation(), v = m.body.linvel();
      if (p.y > s.c.y - 0.25) continue;            // the water only pushes what is under its surface, so nothing is carried up to the rim
      let dx = p.x - s.c.x, dz = p.z - s.c.z, d = Math.hypot(dx, dz);
      if (d < 1e-3) { dx = 1; dz = 0; d = 1; }
      dx /= d; dz /= d;
      const tx = -dz, tz = dx, vt = v.x * tx + v.z * tz, vr = v.x * dx + v.z * dz;
      const draining = this.swirling > 0 ? 0 : 1 - this.flushing * rate / Toilet.DRAIN;     // 0 as the drain opens .. 1 when it shuts
      const want = Toilet.WATER * rate * Math.min(1, 0.4 + d) * (1 - 0.8 * Math.min(1, draining * 2.5));
      const wantOut = this.swirling > 0 ? 0.6 * rate : -1.4 * rate;
      const kt = (want - vt) * pull / m.heft, kr = (wantOut - vr) * pull * 0.5 / m.heft;     // the water pushes a light marble round faster than a heavy one
      m.body.setLinvel({ x: v.x + tx * kt + dx * kr, y: v.y, z: v.z + tz * kt + dz * kr }, true);
    }
  }

  step(sim: Sim, dt: number) {
    const { inBowl, resting, inDrain } = this.plug.look(sim), slow = Math.sqrt(G0 / sim.g);
    for (const m of inBowl) { if (!this.inside.has(m)) sim.emit({ type: 'plop', piece: this.piece }); if (!this.plug.open) m.held = true; }
    this.inside = new Set(inBowl);
    if (this.swirling > 0) {
      this.stir(sim, inBowl, dt);
      this.swirling -= dt;
      if (this.swirling <= 0) { this.swirling = 0; this.flushing = Toilet.DRAIN * slow; this.plug.set(true); for (const m of inBowl) m.body.wakeUp(); }
    } else if (this.flushing > 0) {
      this.stir(sim, inBowl, dt);
      this.flushing -= dt;
      if (this.flushing <= 0) { if (inDrain) this.flushing = 0.05; else { this.flushing = 0; this.plug.set(false); } }   // never shut the plug on a marble
    }
    if (this.reach > 0) {
      const before = this.reach;
      this.reach = Math.min(1, this.reach + dt / Toilet.VISIT);
      if (before < Toilet.PULL && this.reach >= Toilet.PULL) {
        this.swirling = Toilet.SWIRL * slow;
        for (const m of inBowl) m.body.wakeUp();
        sim.emit({ type: 'flush', piece: this.piece });
      }
      if (this.reach >= 1) this.reach = 0;
    } else if (!this.flushing && !this.swirling) {
      // One marble sitting still on the plug is enough to bring the hand out.
      this.settled = resting ? this.settled + dt : 0;
      if (this.settled > 0.3 * slow) { this.settled = 0; this.reach = 0.001; }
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
 * A lazy Susan: a turntable with pockets, turning an eighth at a time and pausing between. While it
 * pauses, the feeder drops the next marble into the pocket under it. The pocket floors lean outward,
 * so a marble rides against the fixed fence round the table; half a turn on, the fence has a gap,
 * and the marble rolls out through it onto a tray.
 */
export class Susan implements Machine {
  readonly kind = 'susan';
  readonly piece: number;
  feed: Feeder;
  /** How far the table has turned (radians, from its starting place). */
  angle = 0;
  static readonly TURN = 0.7;      // seconds for an eighth of a turn, on Earth
  static readonly PAUSE = 0.6;     // seconds still between turns
  private clock = 0;               // seconds (on Earth) into the current turn-and-pause
  private dropped = false;
  private table: RAPIER_NS.RigidBody;

  constructor(readonly spec: Extract<PlacedMachine, { kind: 'susan' }>, sim: Sim) {
    const R = sim.RAPIER, S = SUSAN;
    this.piece = spec.piece; this.feed = new Feeder(spec, sim);
    this.table = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(spec.c.x, spec.c.y, spec.c.z));
    const part = (hx: number, hy: number, hz: number, x: number, y: number, z: number, q: { x: number; y: number; z: number; w: number }) =>
      sim.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation(q).setFriction(grip(0.5)).setRestitution(0.05), this.table);
    // In the table's own frame: pocket k's middle is at angle k * 2pi/8, measured from +X toward -Z.
    for (let k = 0; k < S.pockets; k++) {
      const a = (k / S.pockets) * Math.PI * 2, qa = { w: Math.cos(a / 2), x: 0, y: Math.sin(a / 2), z: 0 };
      // The floor leans down toward the fence: turn about Z (outer end down), then round to the pocket's angle.
      const floor = qmul(qa, { w: Math.cos(-S.lean / 2), x: 0, y: 0, z: Math.sin(-S.lean / 2) });
      const mid = (0.72 + S.fence - 0.1) / 2, half = (S.fence - 0.1 - 0.72) / 2;
      part(half, 0.03, 0.45, mid * Math.cos(a), -0.03 - 0.06, -mid * Math.sin(a), floor);
      // The divider after this pocket.
      const b = a + Math.PI / S.pockets, qb = { w: Math.cos(b / 2), x: 0, y: Math.sin(b / 2), z: 0 };
      part(half, 0.2, 0.025, mid * Math.cos(b), 0.12, -mid * Math.sin(b), qb);
    }
    sim.world.createCollider(R.ColliderDesc.cylinder(0.25, 0.72).setTranslation(0, 0.1, 0).setFriction(grip(0.5)), this.table);
    this.place(true);
  }

  adopt(old: Machine) { if (old instanceof Susan) { this.angle = old.angle; this.clock = old.clock; this.feed.adopt(old.feed); this.place(true); } }
  dispose(sim: Sim) { this.feed.dispose(sim); sim.world.removeRigidBody(this.table); }

  /** The table's turn as a quaternion: the piece's heading, then the table's own angle, about the vertical. */
  private place(jump: boolean) {
    const a = -this.spec.yaw + this.angle, q = { w: Math.cos(a / 2), x: 0, y: Math.sin(a / 2), z: 0 };
    if (jump) this.table.setRotation(q, true); else this.table.setNextKinematicRotation(q);
  }

  step(sim: Sim, dt: number) {
    const s = this.spec, S = SUSAN, rate = Math.sqrt(sim.g / G0), step = (Math.PI * 2) / S.pockets;
    for (const m of sim.marbles) {
      if (m.at >= 0 && m.at < s.out && sim.pieceOf(m.at) === s.piece) m.held = true;    // queueing is not being stuck
      const p = m.body.translation();
      if (Math.hypot(p.x - s.c.x, p.z - s.c.z) < S.fence && Math.abs(p.y - s.c.y) < 0.8) m.held = true;   // riding the table
    }
    const ready = this.feed.update(sim, dt);
    this.clock += dt * rate;
    const turning = this.clock < Susan.TURN;
    if (turning) {
      const u = this.clock / Susan.TURN, ease = u * u * (3 - 2 * u);
      this.angle = this.base + step * ease;
    } else {
      this.angle = this.base + step;
      // Still: the pocket under the feeder is empty (it was emptied at the gap), so let the next marble go, early in the pause.
      if (ready && !this.dropped && this.clock < Susan.TURN + Susan.PAUSE * 0.4) { this.feed.drop(ready); this.dropped = true; }
      if (this.clock >= Susan.TURN + Susan.PAUSE) { this.clock = 0; this.base += step; this.dropped = false; }
    }
    this.place(false);
  }
  private base = 0;
}

/**
 * The volcano. Once marbles have been in the crater a moment, it rumbles, then blows: for a moment, steam pushes
 * anything in the crater or just above it up hard and outward (as the tornado's wind does, by changing its
 * velocity a little each step). They fly out, land on the cone and roll down to the moat.
 * Pushes scale with gravity and times with its square root, so an eruption looks the same in any world.
 */
export class Volcano implements Machine {
  readonly kind = 'volcano';
  readonly piece: number;
  static readonly GATHER = 1.2;      // seconds after a marble lands in the crater before it rumbles
  static readonly RUMBLE = 1.4;      // seconds it rumbles
  static readonly BLOW = 0.45;       // seconds the steam blows
  static readonly UP = 2.1;          // upward push, in g
  static readonly OUT = 0.4;         // outward push, in g
  static readonly REST = 1.0;        // seconds before it can gather again
  static readonly TOP = 5.2;         // the fastest it throws a marble up, on Earth
  static readonly SIDE = 1.6;        // and outward
  static readonly PLUME = 0.3;       // how far past the crater's edge the steam still pushes
  phase: 'idle' | 'gather' | 'rumble' | 'blow' | 'rest' = 'idle';
  /** How hard it is rumbling or blowing (0..1); seconds since the last eruption began. */
  shake = 0; since = 99;
  private clock = 0;
  private blown: Marble[] = [];
  constructor(readonly spec: Extract<PlacedMachine, { kind: 'volcano' }>, sim: Sim) {
    this.piece = spec.piece;
    // The crater's floor: a solid, domed plug, reaching a little past the crater's wall.
    const V = VOLCANO, c = spec.c, n = 24, r = V.crater + 0.02, v: number[] = [0, V.dome, 0];
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; v.push(Math.cos(a) * r, 0, Math.sin(a) * r, Math.cos(a) * r, -0.5, Math.sin(a) * r); }
    // And a ring of solid blocks behind the crater's wall, up to the rim (and the lip), for the same reason.
    const R = sim.RAPIER, k = 20, ring = V.crater + 0.12, half = (ring * Math.PI) / k * 1.15;
    for (let j = 0; j < k; j++) {
      const a = (j / k) * Math.PI * 2, local = a - this.spec.yaw, lip = Math.abs(Math.atan2(Math.sin(local), Math.cos(local))) < 1.2;
      const top = c.y + V.deep, bottom = c.y - 0.5, h = (top - bottom) / 2, at = { x: c.x + Math.cos(a) * ring, z: c.z + Math.sin(a) * ring };
      // Rotation about y taking +x to (cos a, sin a): angle -a.
      const turn = { w: Math.cos(-a / 2), x: 0, y: Math.sin(-a / 2), z: 0 };
      sim.addFixed(R.ColliderDesc.cuboid(0.12, h, half).setTranslation(at.x, bottom + h, at.z).setRotation(turn).setFriction(0).setRestitution(0.1));
      // Behind the lip, a wedge from the rim up to the lip's top, its top falling away outward. It was a flat-topped block
      // 0.24 wide, and a marble thrown onto it after an eruption came to rest there for good (with a slow piece after
      // the volcano, whose queue backed up into the moat).
      if (lip) {
        const w = [-0.12, top, -half, -0.12, top + V.lip, -half, 0.12, top + V.lip - 0.35, -half, 0.12, top, -half];
        const hull = R.ColliderDesc.convexHull(Float32Array.from([...w, ...w.map((q, i) => (i % 3 === 2 ? half : q))]));
        if (hull) sim.addFixed(hull.setTranslation(at.x, 0, at.z).setRotation(turn).setFriction(0).setRestitution(0.1));
      }
    }
    sim.addFixed(sim.RAPIER.ColliderDesc.convexHull(Float32Array.from(v))!.setTranslation(c.x, c.y, c.z).setFriction(0).setFrictionCombineRule(sim.RAPIER.CoefficientCombineRule.Min).setRestitution(0.2));
    // Solid posts either side of the moat's way out, from just inside the moat to the track, as tall as the moat's wall.
    // The thin outer wall ends where the thin side wall of the way out begins, and a fast marble thrown off the cone
    // toward the exit slipped through that corner and fell beside the track out.
    const fx = Math.cos(spec.yaw), fz = Math.sin(spec.yaw), floorOut = c.y + V.deep - V.high - V.below - V.drop - V.tilt * (V.out - V.foot);
    const x0 = V.out - 0.04, x1 = V.out + V.exit + 0.05, wide = TROUGH_R + 0.05, y0 = floorOut - V.fall - 0.3, y1 = floorOut + V.wall + 0.1;
    for (const side of [-1, 1]) {
      const lx = (x0 + x1) / 2, lz = side * (wide + 0.15);
      sim.addFixed(R.ColliderDesc.cuboid((x1 - x0) / 2, (y1 - y0) / 2, 0.15).setTranslation(c.x + lx * fx - lz * fz, (y0 + y1) / 2, c.z + lx * fz + lz * fx)
        .setRotation({ w: Math.cos(-spec.yaw / 2), x: 0, y: Math.sin(-spec.yaw / 2), z: 0 }).setFriction(grip(0.7)).setRestitution(0.2));
    }
  }
  adopt(old: Machine) { if (old instanceof Volcano) Object.assign(this, { phase: old.phase, shake: old.shake, since: old.since, clock: old.clock, blown: old.blown }); }
  dispose() {}                         // the floor goes with the track's body when the track is rebuilt
  /** Marbles in the crater. */
  inCrater(sim: Sim, above = 0.4): Marble[] {
    const c = this.spec.c, V = VOLCANO;
    return sim.marbles.filter(m => { const t = m.body.translation(); return Math.hypot(t.x - c.x, t.z - c.z) < V.crater + 0.1 && t.y > c.y - 0.1 && t.y < c.y + V.deep + above; });
  }
  step(sim: Sim, dt: number) {
    const rate = Math.sqrt(sim.g / G0), crater = this.inCrater(sim);
    for (const m of crater) m.held = true;
    this.clock += dt * rate; this.since += dt * rate;
    switch (this.phase) {
      case 'idle':
        if (crater.length) { this.phase = 'gather'; this.clock = 0; }
        break;
      case 'gather':
        if (!crater.length) this.phase = 'idle';
        else if (this.clock > Volcano.GATHER) { this.phase = 'rumble'; this.clock = 0; sim.emit({ type: 'rumble', piece: this.piece }); }
        break;
      case 'rumble':
        this.shake = 0.5 * Math.min(1, this.clock / Volcano.RUMBLE);
        if (this.clock > Volcano.RUMBLE) { this.phase = 'blow'; this.clock = 0; this.since = 0; this.blown = crater.filter(m => m.at < 0 || m.body.translation().y < this.spec.c.y + VOLCANO.deep); sim.emit({ type: 'erupt', piece: this.piece }); }
        break;
      case 'blow': {
        this.shake = 1;
        // Push the marbles that were in the crater when it blew (and nothing else), up and outward, leaning away
        // from the track coming in so none is thrown back onto it.
        const c = this.spec.c, fx = Math.cos(this.spec.yaw), fz = Math.sin(this.spec.yaw);
        for (const m of this.blown) {
          if (!sim.marbles.includes(m)) continue;                      // taken off mid-blast (Stop, Rebuild): its body is gone
          const t = m.body.translation(), v = m.body.linvel(); if (t.y > c.y + VOLCANO.deep + 1.6) continue;
          const dx = t.x - c.x, dz = t.z - c.z, r = Math.hypot(dx, dz);
          // The steam rises from the crater's mouth. A marble knocked out over the rim onto the cone is out of it: pushed
          // there, one was thrown up from the cone's side and over the clear screen.
          if (r > VOLCANO.crater + Volcano.PLUME) continue;
          let ox = (r > 0.05 ? dx / r : 0) + 0.5 * fx, oz = (r > 0.05 ? dz / r : 0) + 0.5 * fz; const k = Math.hypot(ox, oz) || 1; ox /= k; oz /= k;
          // Pushed up to a set speed and no faster, so a marble shoved by others under it can't be thrown wild.
          const top = Volcano.TOP * rate, side = Volcano.SIDE * rate, vo = v.x * ox + v.z * oz;
          // Steam pushes every marble alike, so it speeds a heavy one up less.
          const up = Math.max(0, Math.min((Volcano.UP * sim.g * dt) / m.heft, top - v.y)), out = Math.max(0, Math.min((Volcano.OUT * sim.g * dt) / m.heft, side - vo));
          // No faster sideways than the steam throws, either: in a crowded crater one marble knocked by others below it was
          // flying out at half as fast again and landed beyond the moat (Jupiter's gravity, tools/chaos 2026-12-20).
          let nx = v.x + ox * out, nz = v.z + oz * out; const hs = Math.hypot(nx, nz);
          if (hs > side) { nx *= side / hs; nz *= side / hs; }
          m.body.setLinvel({ x: nx, y: v.y + up, z: nz }, true);
        }
        if (this.clock > Volcano.BLOW) { this.phase = 'rest'; this.clock = 0; }
        break;
      }
      case 'rest':
        this.shake = Math.max(0, 1 - this.clock / 0.6);
        if (this.clock > Volcano.REST) { this.shake = 0; this.phase = 'idle'; this.clock = 0; }
        break;
    }
  }
}

/**
 * The trebuchet. A feeder hands it one marble at a time, dropping it into the cup at the end of the arm. Once the marble
 * has settled, the arm (a kinematic body on an axle along the track) swings out and up on a fixed profile, constant
 * angular acceleration from rest, and stops dead at TREB.stop: the cup's floor is then parallel to the way the marble is
 * going and the back wall falls away behind it, so it flies on, thrown at the same speed and angle every time, into the
 * funnel. The arm winds back down for the next one. Times are Earth seconds, scaled with the square root of gravity, so
 * the throw's speed scales with it too and the flight is the same on every world.
 */
export class Trebuchet implements Machine {
  readonly kind = 'trebuchet';
  readonly piece: number;
  static readonly HOLD = 0.2;        // seconds it stays up after the throw
  static readonly WIND = 1.1;        // seconds to wind back down
  static readonly SETTLE = 0.15;     // seconds a marble must lie still in the cup before the throw
  static readonly LOST = 2.5;        // seconds after a drop with no marble in the cup before it gives up on it
  /** The swing's time, from the throw's speed: v = arm * omega at the end, with constant angular acceleration. */
  static swing(): number { return (2 * (TREB.rest - TREB.stop) * TREB.arm) / Math.sqrt(TREB.q * G0); }
  feed: Feeder;
  /** 'ready' (cocked, waiting for a marble), 'load' (one dropped, settling), 'throw', 'hold' (up, after the throw), 'wind' (going back down). */
  phase: 'ready' | 'load' | 'throw' | 'hold' | 'wind' = 'ready';
  /** The arm's angle (see TREB), and seconds since the phase began, in Earth time. */
  angle = TREB.rest; clock = 0;
  /** Throws made, and marbles that were in the cup when it stopped (for tests). */
  throws = 0;
  private still = 0;
  private settled = 0;
  private arm: RAPIER_NS.RigidBody;
  private barrier: RAPIER_NS.Collider;
  /** Whether the barrier is up. Kept here, not read from the collider: by the time a rebuilt machine adopts this one, the old track (and the collider with it) is gone. */
  private shut = false;
  private setShut(on: boolean) { this.shut = on; this.barrier.setEnabled(on); }

  constructor(readonly spec: Extract<PlacedMachine, { kind: 'trebuchet' }>, sim: Sim) {
    this.piece = spec.piece; this.feed = new Feeder(spec, sim);
    const R = sim.RAPIER, T = TREB, b = T.arm + MR;          // the cup's floor, as far out from the axle as a marble's outside
    // The cup, in the arm's own frame: x along the axle, y out along the arm, z the way the cup goes when it swings.
    // A floor across the end of the arm, a back wall on the trailing side, and low cheeks either side.
    this.arm = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
    const part = (hx: number, hy: number, hz: number, x: number, y: number, z: number) =>
      sim.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(grip(0.6)).setRestitution(0.05), this.arm);
    part(0.36, 0.08, 0.34, 0, b + 0.08, 0.24);              // floor, from behind the back wall to 0.58 ahead of it
    part(0.36, 0.33, 0.06, 0, b - 0.25, -0.06);              // back wall
    for (const side of [-1, 1]) part(0.04, 0.27, 0.2, side * 0.32, b - 0.27, 0.08);
    // The funnel's cone, as solid blocks under its surface: marbles land on it hard.
    const F = T.funnel, c = spec.funnel, n = 24, deep = 0.35;
    for (let k = 0; k < n; k++) {
      const pts: number[] = [];
      for (const a of [(k / n) * Math.PI * 2, ((k + 1) / n) * Math.PI * 2]) for (const [r, y] of [[F.throat, c.y - F.deep], [F.r + 0.05, c.y]])
        pts.push(c.x + Math.cos(a) * r, y, c.z + Math.sin(a) * r, c.x + Math.cos(a) * r, y - deep, c.z + Math.sin(a) * r);
      const hull = R.ColliderDesc.convexHull(Float32Array.from(pts));
      if (hull) sim.addFixed(hull.setFriction(grip(0.6)).setRestitution(0.15));
    }
    // The barrier that meters the queue (see TREB.meter).
    const g = spec.gate, half = -spec.yaw / 2;
    this.barrier = sim.addFixed(R.ColliderDesc.cuboid(0.04, 0.5, 0.6).setTranslation(g.x, g.y + 0.5, g.z)
      .setRotation({ w: Math.cos(half), x: 0, y: Math.sin(half), z: 0 }).setFriction(grip(0.3)).setRestitution(0.1));
    this.setShut(false);
    this.place(true);
  }

  adopt(old: Machine) {
    if (!(old instanceof Trebuchet)) return;
    this.setShut(old.shut);
    this.feed.adopt(old.feed);
    Object.assign(this, { phase: old.phase === 'load' ? 'ready' : old.phase, angle: old.angle, clock: old.clock, throws: old.throws });
    this.place(true);
  }
  dispose(sim: Sim) { this.feed.dispose(sim); sim.world.removeRigidBody(this.arm); }

  /** The arm's turn in the world: about the axle (the piece's heading), local y pointing out along the arm. */
  rotation(angle = this.angle): Q {
    const b = (Math.PI / 2 - angle) / 2, y = -this.spec.yaw / 2;
    return qmul({ w: Math.cos(y), x: 0, y: Math.sin(y), z: 0 }, { w: Math.cos(b), x: Math.sin(b), y: 0, z: 0 });
  }
  private place(jump: boolean) {
    const q = this.rotation();
    if (jump) { this.arm.setTranslation(this.spec.pivot, true); this.arm.setRotation(q, true); }
    else { this.arm.setNextKinematicTranslation(this.spec.pivot); this.arm.setNextKinematicRotation(q); }
  }

  /** Marbles in the cup. */
  inCup(sim: Sim): Marble[] {
    const q = this.rotation(), back: Q = { w: q.w, x: -q.x, y: -q.y, z: -q.z }, p = this.spec.pivot, b = TREB.arm + MR;
    return sim.marbles.filter(m => {
      const t = m.body.translation(), l = qrot(back, { x: t.x - p.x, y: t.y - p.y, z: t.z - p.z });
      return Math.abs(l.x) < 0.4 && l.y > b - 0.6 && l.y < b + 0.05 && l.z > -0.05 && l.z < 0.62;
    });
  }

  step(sim: Sim, dt: number) {
    const s = this.spec, T = TREB, rate = Math.sqrt(sim.g / G0), slow = 1 / rate;
    for (const m of sim.marbles) if (m.at >= 0 && m.at < s.out && sim.pieceOf(m.at) === s.piece) m.held = true;    // queueing is not being stuck
    const ready = this.feed.update(sim, dt), cup = this.inCup(sim);
    for (const m of cup) m.held = true;
    // Meter the queue. A long queue pressing on the feeder can wedge two marbles side by side high in the end of the tube,
    // against the drum, where no slot can take either (a stream of 25 stood still for good; the drum set does it too). The
    // barrier lets at most three at a time down to the feeder, and never comes down on a marble.
    {
      const g = s.gate, fx = Math.cos(s.yaw), fz = Math.sin(s.yaw);
      let past = 0, at = false;
      for (const m of sim.marbles) {
        const t = m.body.translation(), along = (t.x - g.x) * fx + (t.z - g.z) * fz, side = -(t.x - g.x) * fz + (t.z - g.z) * fx;
        if (Math.abs(side) > 0.9 || Math.abs(t.y - g.y) > 1.5) continue;
        if (Math.abs(along) < MR + 0.12) at = true;
        else if (along > 0 && along < TREB.meter + FEED.ahead + 0.3) past++;
      }
      if (past >= 3 && !at) this.setShut(true);
      else if (past <= 1) this.setShut(false);
    }
    this.clock += dt * rate;
    switch (this.phase) {
      case 'ready':
        this.settled = ready ? this.settled + dt : 0;
        if (cup.length) { this.phase = 'load'; this.clock = 0; this.still = 0; }
        else if (ready && this.settled > 0.08 * slow) { this.feed.drop(ready); this.settled = 0; this.phase = 'load'; this.clock = 0; this.still = 0; }
        break;
      case 'load': {
        const calm = cup.length > 0 && cup.every(m => { const v = m.body.linvel(); return v.x * v.x + v.y * v.y + v.z * v.z < 0.09 * rate * rate; });
        this.still = calm ? this.still + dt * rate : 0;
        if (this.still > Trebuchet.SETTLE) { this.phase = 'throw'; this.clock = 0; this.throws++; sim.emit({ type: 'fling', piece: this.piece }); }
        else if (!cup.length && this.clock > Trebuchet.LOST) this.phase = 'ready';
        break;
      }
      case 'throw': {
        const u = Math.min(1, this.clock / Trebuchet.swing());
        this.angle = T.rest - (T.rest - T.stop) * u * u;
        // A marble pressed against a fast kinematic wall with continuous collision detection on is held back by up to a
        // step's travel, into the wall (the coaster's lesson); riding, it is off.
        for (const m of cup) m.riding = true;
        if (u >= 1) { this.angle = T.stop; this.phase = 'hold'; this.clock = 0; }
        break;
      }
      case 'hold':
        if (this.clock > Trebuchet.HOLD) { this.phase = 'wind'; this.clock = 0; sim.emit({ type: 'wind', piece: this.piece }); }
        break;
      case 'wind': {
        const u = Math.min(1, this.clock / Trebuchet.WIND), e = u * u * (3 - 2 * u);
        this.angle = T.stop + (T.rest - T.stop) * e;
        if (u >= 1) { this.angle = T.rest; this.phase = 'ready'; this.clock = 0; }
        break;
      }
    }
    this.place(false);
  }
}

/**
 * The jack-in-the-box (see JACK). The hat is a kinematic body that only ever moves up and down its leaning line; the lid
 * is a kinematic plate hinged along the box's back edge; the gate is a barrier across the track in, as the bullfrog's.
 * The first marble into the hat starts the tune (and the crank). When it ends, the gate shuts (never on a marble), the
 * lid flies open, and the hat shoots up the line with constant acceleration and stops dead; the marbles fly on. The clown
 * bobs, the hat goes back down, the lid closes (never on a marble), and the gate opens. Times are Earth seconds scaled
 * with the square root of gravity, so the throw scales with it and the flight is the same on every world.
 */
export class Jack implements Machine {
  readonly kind = 'jack';
  readonly piece: number;
  static readonly TUNE = 5.4;        // seconds from the first marble in to the pop (the tune up to "Pop!")
  static readonly LID = 0.06;        // seconds for the lid to fly open (the clown bursts it)
  static readonly OPEN = 1.75;       // how far the lid opens, radians
  static readonly BOB = 1.4;         // seconds the clown bobs at the top, on its spring
  static readonly KICK = 0.5;        // the spring's kick: how far up its line the hat goes to reach BURST of the throw's speed, from rest
  static readonly BURST = 0.8;       // the share of the throw's speed the kick gives
  static readonly BOUNCE = 0.55;     // how far the clown dips on its first bounce after the stop (drawn only; see 'bob')
  static readonly SINK = 0.7;        // going back down: speeds up, then slows, at this share of gravity along the line (see 'down')
  static readonly SHUT = 0.4;        // seconds for the lid to close
  static readonly PERCH = 2.0;       // seconds the clown waits at the top, at most, for a marble on the hat's rim to roll off it
  static readonly STUBBORN = 1.5;    // seconds it waits for the gate and the slot to clear before it pops anyway
  static readonly CAP = 8;           // the gate shuts early once this many are in the hat (one layer fits nine, and the slot is just above it)
  /** The throw's speed on Earth. The other worlds scale time, so the speed scales with the square root of gravity. */
  static speed(): number { return Math.sqrt(JACK.q * G0); }
  /**
   * The pop on Earth: a hard kick up to BURST of the throw's speed over KICK, then on up the line, still speeding up
   * (gently, so the pile stays pressed to the floor and settles after the kick), to the throw's speed at the top.
   * Coasting at the throw's speed after the kick was tried: the pile, jolted by the kick and no longer pressed down,
   * jostled loose, and marbles that left the hat slower than the rest came down on its front rim and fell outside.
   */
  static popTimes(): { kick: number; all: number; a1: number; a2: number } {
    const v = Jack.speed(), v0 = Jack.BURST * v, a1 = (v0 * v0) / (2 * Jack.KICK), a2 = (v * v - v0 * v0) / (2 * (JACK.rise - Jack.KICK));
    const kick = v0 / a1;
    return { kick, all: kick + (v - v0) / a2, a1, a2 };
  }
  static pop(): number { return Jack.popTimes().all; }
  /** The smooth pop's time on Earth (constant acceleration from rest), used when it pops anyway with a marble in the slot. */
  static smooth(): number { return (2 * JACK.rise) / Jack.speed(); }
  /** Is this pop the smooth one (see 'close')? */
  gentle = false;
  /** How far up its line the hat is, `t` Earth seconds into the pop: a spring let go, not a smooth push. */
  static popRise(t: number): number {
    const { kick, a1, a2 } = Jack.popTimes(), v0 = Jack.BURST * Jack.speed();
    if (t < kick) return 0.5 * a1 * t * t;
    const u = t - kick;
    return Math.min(JACK.rise, Jack.KICK + v0 * u + 0.5 * a2 * u * u);
  }
  /** The clown's bounce at the top as drawn, `t` Earth seconds after the stop: dips below the stop and back, smaller each time. */
  static bounce(t: number): number {
    const k = Math.min(1, t / Jack.BOB);
    return -Jack.BOUNCE * Math.pow(Math.sin(t * 9), 2) * Math.exp(-t * 3.2) * (1 - k * k);
  }
  phase: 'wait' | 'tune' | 'close' | 'lid' | 'pop' | 'bob' | 'down' | 'shut' = 'wait';
  /** How far up its line the hat is, how far open the lid is (radians), and seconds since the phase began (Earth time). */
  rise = 0; lid = 0; clock = 0;
  /** Pops so far, and marbles thrown (for tests). */
  pops = 0; thrown = 0;
  private hat: RAPIER_NS.RigidBody;
  private top: RAPIER_NS.RigidBody;
  private barrier: RAPIER_NS.Collider;
  /** Whether the barrier is up. Kept here, not read from the collider: by the time a rebuilt machine adopts this one, the old track (and the collider with it) is gone. */
  private shut = false;
  private setShut(on: boolean) { this.shut = on; this.barrier.setEnabled(on); }
  readonly d: Vec; readonly t: Vec; readonly across: Vec; readonly hinge: Vec;
  private rimUp: number;

  constructor(readonly spec: Extract<PlacedMachine, { kind: 'jack' }>, sim: Sim) {
    this.piece = spec.piece;
    const R = sim.RAPIER, J = JACK, c = Math.cos(spec.yaw), sw = Math.sin(spec.yaw), sn = Math.sin(J.lean), cs = Math.cos(J.lean);
    // Piece directions in the world: forward f, right r; the hat's line d (up and forward) and t (along its floor, forward and down).
    const f = { x: c, z: sw }, rt = { x: -sw, z: c };
    this.d = { x: f.x * sn, y: cs, z: f.z * sn }; this.t = { x: f.x * cs, y: -sn, z: f.z * cs }; this.across = { x: rt.x, y: 0, z: rt.z };
    const rim = spec.gate.y + TROUGH_R + TROUGH_R * Math.cos(OPEN_MAX) + J.lid - 0.05;       // the walls' level tops (the gate is on the trough's bottom)
    this.rimUp = rim - spec.hat.y;
    // The hat: solid convex parts laid out in the world's directions (so its body never turns).
    this.hat = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(spec.hat.x, spec.hat.y, spec.hat.z));
    const slotFoot = spec.gate.y - 0.05 - spec.hat.y, parts = jackHat(this.rimUp, slotFoot);
    let back = Infinity, ahead = -Infinity;
    for (const pts of parts) {
      const w: number[] = [];
      for (let k = 0; k < pts.length; k += 3) {
        w.push(pts[k] * c - pts[k + 2] * sw, pts[k + 1], pts[k] * sw + pts[k + 2] * c);
        if (Math.abs(pts[k + 1] - this.rimUp) < 1e-6) { back = Math.min(back, pts[k]); ahead = Math.max(ahead, pts[k]); }
      }
      const desc = R.ColliderDesc.convexHull(Float32Array.from(w));
      if (desc) sim.world.createCollider(desc.setFriction(grip(0.5)).setRestitution(0.05), this.hat);
    }
    // The lid: a plate over the box, hinged along its back edge.
    this.hinge = { x: spec.hat.x + (back - 0.04) * f.x, y: rim + 0.05, z: spec.hat.z + (back - 0.04) * f.z };
    const long = ahead - back + 0.25, Z = J.z + J.wall;
    this.top = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
    sim.world.createCollider(R.ColliderDesc.cuboid(long / 2, 0.04, Z + 0.12).setTranslation(long / 2, 0.04, 0).setFriction(grip(0.5)).setRestitution(0.05), this.top);
    this.lidLong = long; this.mouth = { back, ahead };
    const g = spec.gate, half = -spec.yaw / 2;
    this.barrier = sim.addFixed(R.ColliderDesc.cuboid(0.04, 0.5, 0.6).setTranslation(g.x, g.y + 0.5, g.z)
      .setRotation({ w: Math.cos(half), x: 0, y: Math.sin(half), z: 0 }).setFriction(grip(0.3)).setRestitution(0.1));
    this.setShut(false);
    // Solid slabs under the catch tray's V-shaped floor where it runs straight: marbles land on it hard, all at once.
    const [a, b] = spec.tray, V = 0.32, H = JACK.tray.half;
    for (const side of [-1, 1]) {
      const pts: number[] = [];
      for (const p of [a, b]) for (const w of [0, side * H]) for (const dy of [0, -0.3]) pts.push(p.x + w * rt.x, p.y + (Math.abs(w) / H) * V + dy, p.z + w * rt.z);
      const hull = R.ColliderDesc.convexHull(Float32Array.from(pts));
      if (hull) sim.addFixed(hull.setFriction(grip(0.6)).setRestitution(0.15));
    }
    this.place(true);
  }
  /** How long the lid is, from its hinge (for drawing). */
  lidLong = 0;
  /** The hat's mouth at its rim, along the piece from the middle of its floor. */
  private mouth = { back: 0, ahead: 0 };

  adopt(old: Machine) {
    if (!(old instanceof Jack)) return;
    Object.assign(this, { gentle: old.gentle, phase: old.phase, rise: old.rise, lid: old.lid, clock: old.clock, pops: old.pops, thrown: old.thrown });
    this.setShut(old.shut);
    this.place(true);
  }
  dispose(sim: Sim) { sim.world.removeRigidBody(this.hat); sim.world.removeRigidBody(this.top); }

  /** The lid's turn in the world: about the hinge (across the piece), opening upward and back. */
  lidRotation(): Q {
    const y = -this.spec.yaw / 2, a = this.lid / 2;
    return qmul({ w: Math.cos(y), x: 0, y: Math.sin(y), z: 0 }, { w: Math.cos(a), x: 0, y: 0, z: Math.sin(a) });
  }
  /** Where the middle of the hat's floor is now. */
  floor(): Vec { const h = this.spec.hat; return { x: h.x + this.rise * this.d.x, y: h.y + this.rise * this.d.y, z: h.z + this.rise * this.d.z }; }
  private place(jump: boolean) {
    // The hat's shapes are laid out along world directions already, so its body never turns.
    const q = this.lidRotation(), p = this.floor();
    if (jump) { this.hat.setTranslation(p, true); this.top.setTranslation(this.hinge, true); this.top.setRotation(q, true); }
    else { this.hat.setNextKinematicTranslation(p); this.top.setNextKinematicTranslation(this.hinge); this.top.setNextKinematicRotation(q); }
  }

  /** A marble's place in the hat's frame: along its floor (forward), up its line, across. */
  local(m: Marble): { u: number; h: number; w: number } {
    const p = m.body.translation(), o = this.floor(), dx = p.x - o.x, dy = p.y - o.y, dz = p.z - o.z;
    return { u: dx * this.t.x + dy * this.t.y + dz * this.t.z, h: dx * this.d.x + dy * this.d.y + dz * this.d.z, w: dx * this.across.x + dz * this.across.z };
  }
  /** Marbles in the hat, below its rim. */
  inHat(sim: Sim): Marble[] {
    const J = JACK;
    const flare = Math.tan(J.flare);
    // The front wall leans out above the floor (JACK.flare), so the hat is longer the higher up it.
    return sim.marbles.filter(m => { const l = this.local(m); return l.u > -J.x - 0.05 && l.u < J.x + 0.05 + Math.max(0, l.h) * flare && Math.abs(l.w) < J.z + 0.05 && l.h > -0.05 && l.h < this.rimUp / Math.cos(J.lean) + 0.3; });
  }
  /** Is anyone where the gate comes down? */
  private atGate(sim: Sim): boolean {
    const g = this.spec.gate;
    return sim.marbles.some(m => { const t = m.body.translation(); return Math.hypot(t.x - g.x, t.z - g.z) < MR + 0.12 && Math.abs(t.y - g.y) < 1; });
  }
  /** Anyone past the gate and not yet down in the hat: on the end of the track, in the slot, or dropping in. */
  private between(sim: Sim, hat: Marble[]): boolean {
    const g = this.spec.gate, fx = Math.cos(this.spec.yaw), fz = Math.sin(this.spec.yaw);
    return sim.marbles.some(m => {
      if (hat.includes(m)) return false;
      const t = m.body.translation(), along = (t.x - g.x) * fx + (t.z - g.z) * fz, side = -(t.x - g.x) * fz + (t.z - g.z) * fx;
      return along > 0.05 && along < 1.0 && Math.abs(side) < 0.8 && t.y > g.y - 0.8 && t.y < g.y + 1.2;
    });
  }
  /**
   * Anyone lying on the hat's rim or sitting in its mouth just above it (a slow marble that came down short of the tray):
   * the hat waits for it to roll in, or on, before it goes down, because going down left such a marble outside the hat.
   */
  private onRim(sim: Sim): boolean {
    const o = this.floor(), fx = Math.cos(this.spec.yaw), fz = Math.sin(this.spec.yaw), top = o.y + this.rimUp;
    return sim.marbles.some(m => {
      const t = m.body.translation(), dx = t.x - o.x, dz = t.z - o.z, along = dx * fx + dz * fz, side = -dx * fz + dz * fx, v = m.body.linvel();
      return along > this.mouth.back - MR && along < this.mouth.ahead + MR && Math.abs(side) < JACK.z + JACK.wall + MR && t.y > top - 0.1 && t.y < top + MR + 0.2 && Math.hypot(v.x, v.y, v.z) < 1.5 * Math.sqrt(sim.g / G0);
    });
  }
  /** Anyone above the hat's rim, where the lid would come down. */
  private underLid(sim: Sim): boolean {
    const fx = Math.cos(this.spec.yaw), fz = Math.sin(this.spec.yaw), h = this.hinge;
    return sim.marbles.some(m => {
      const t = m.body.translation(), along = (t.x - h.x) * fx + (t.z - h.z) * fz, side = -(t.x - h.x) * fz + (t.z - h.z) * fx;
      return along > -0.3 && along < this.lidLong + 0.3 && Math.abs(side) < JACK.z + 0.5 && t.y > h.y - 0.35 && t.y < h.y + this.lidLong + 0.3;
    });
  }

  step(sim: Sim, dt: number) {
    const s = this.spec, J = JACK, rate = Math.sqrt(sim.g / G0), hat = this.inHat(sim);
    for (const m of hat) m.held = true;
    for (const m of sim.marbles) if (m.at >= 0 && m.at < s.out && sim.pieceOf(m.at) === s.piece) m.held = true;    // queueing at the gate
    this.clock += dt * rate;
    const shutGate = () => { if (!this.shut && !this.atGate(sim)) this.setShut(true); };
    switch (this.phase) {
      case 'wait':
        if (hat.length) { this.phase = 'tune'; this.clock = 0; sim.emit({ type: 'jingle', piece: this.piece }); }
        break;
      case 'tune':
        if (hat.length >= Jack.CAP) shutGate();
        if (this.clock >= Jack.TUNE) { this.phase = 'close'; this.clock = 0; }
        break;
      case 'close':
        shutGate();
        // Pop only once the gate is down and nobody is between it and the hat's floor: the slot's edge rises past the
        // track's end, and would catch a marble half through it.
        // Under a steady stream the gate may never find a gap, and a full hat leaves one marble lying in the slot for good:
        // after a moment it goes anyway. The skirt holds the queue back while the hat is up; the slot's edge lifts a
        // marble lying in it up into the open air (the track's end is open above), where it falls back onto the track or
        // into the hat.
        // A pop that goes anyway rises smoothly from rest (the old way): the burst's kick flicked a marble lying in the
        // slot back over the end of the track into the empty box (1 of 136 streams).
        if ((this.shut && !this.between(sim, hat)) || this.clock > Jack.STUBBORN) { this.gentle = !(this.shut && !this.between(sim, hat)); this.phase = 'lid'; this.clock = 0; sim.emit({ type: 'pop', piece: this.piece }); }
        break;
      case 'lid': {
        const u = Math.min(1, this.clock / Jack.LID);
        this.lid = Jack.OPEN * u * (2 - u);
        if (u >= 1) { this.phase = 'pop'; this.clock = 0; this.pops++; }
        break;
      }
      case 'pop': {
        const all = this.gentle ? Jack.smooth() : Jack.pop();
        this.rise = this.gentle ? J.rise * Math.min(1, this.clock / all) ** 2 : Jack.popRise(this.clock);
        for (const m of hat) m.riding = true;
        if (this.clock >= all) { this.rise = J.rise; this.thrown += hat.length; this.phase = 'bob'; this.clock = 0; }
        break;
      }
      case 'bob':
        // The hat itself stays at the top (the bounce is drawn only): a hat bouncing back up knocked a slow marble from
        // the top of the pile onto its front rim, and it fell off outside the tray when the hat went down.
        if (this.clock > Jack.BOB && (!this.onRim(sim) || this.clock > Jack.BOB + Jack.PERCH)) { this.phase = 'down'; this.clock = 0; }
        break;
      case 'down': {
        // Under gravity along the line, so that a marble still in the hat's mouth sinks in with it. Eased over 1 s it
        // pulled away faster than a marble falls, and a marble that came down short onto the rim was left outside.
        const half = Math.sqrt(J.rise / (Jack.SINK * G0)), a = Jack.SINK * G0, t = Math.min(this.clock, 2 * half);
        this.rise = t < half ? J.rise - 0.5 * a * t * t : 0.5 * a * (2 * half - t) * (2 * half - t);
        if (t >= 2 * half) { this.rise = 0; this.phase = 'shut'; this.clock = 0; }
        break;
      }
      case 'shut': {
        if (this.lid >= Jack.OPEN && this.underLid(sim)) { this.clock = 0; break; }      // never close on a marble
        const u = Math.min(1, this.clock / Jack.SHUT);
        this.lid = Jack.OPEN * (1 - u * u);
        if (u >= 1) { this.lid = 0; this.phase = 'wait'; this.clock = 0; this.setShut(false); sim.emit({ type: 'lid', piece: this.piece }); }
        break;
      }
    }
    this.place(false);
  }
}

/**
 * The bullfrog. Its lower jaw is a kinematic box with a lip at the mouth; marbles roll off the track into it.
 * Once some are in, a barrier drops across the track behind them, and the frog hops round in three hops to face
 * the other way, drops its jaw so they spill onto the tray, closes it, and hops back. Then the barrier lifts.
 * The hops' upward pull is kept below gravity, so nothing is flung; the lip keeps marbles in on the turns.
 */
export class Frog implements Machine {
  readonly kind = 'frog';
  readonly piece: number;
  static readonly LOAD = 4;          // marbles in its mouth before it goes
  static readonly LINGER = 1.4;      // seconds after the first one, at most, before it goes anyway
  static readonly SETTLE = 0.7;      // seconds after the barrier drops, for marbles already past it to get in
  static readonly HOP = 1.15;        // seconds a hop takes, on Earth
  static readonly REST = 0.3;        // between hops
  static readonly HIGH = 0.3;        // how high a hop goes
  static readonly JAW = 1.8;         // radians the jaw drops to spit
  static readonly OPEN = 0.9;        // seconds the jaw takes to drop, and to close
  static readonly HOLD = 1.0;        // seconds it hangs open
  static readonly SQUAT = 0.3;       // how far it sinks to gulp
  static readonly BLOCKED = 2.0;     // seconds, loaded, with a marble where the barrier comes down, before it goes anyway
  /** 'wait' (mouth open to the track), 'gulp' (barrier down, settling), 'go' / 'back' (hopping), 'spit'. */
  phase: 'wait' | 'gulp' | 'go' | 'spit' | 'back' = 'wait';
  /** How far round it has turned (0 facing the track, pi facing away), how high it is, and how far its jaw is dropped. */
  turn = 0; lift = 0; jaw = 0;
  /** 0..1 through the current hop, for the legs; -1 between hops. */
  hopping = -1;
  private clock = 0;
  private first = -1;
  private hop = 0;
  private rising = -1;
  private blocked = 0;
  private barrier: RAPIER_NS.Collider;
  /** Whether the barrier is up. Kept here, not read from the collider: by the time a rebuilt machine adopts this one, the old track (and the collider with it) is gone. */
  private shut = false;
  private setShut(on: boolean) { this.shut = on; this.barrier.setEnabled(on); }
  private body: RAPIER_NS.RigidBody;
  private throat: RAPIER_NS.RigidBody;

  constructor(readonly spec: Extract<PlacedMachine, { kind: 'frog' }>, sim: Sim) {
    const R = sim.RAPIER, F = FROG, g = spec.gate, half = -spec.yaw / 2;
    this.piece = spec.piece;
    this.barrier = sim.addFixed(R.ColliderDesc.cuboid(0.04, 0.5, 0.6).setTranslation(g.x, g.y + 0.5, g.z)
      .setRotation({ w: Math.cos(half), x: 0, y: Math.sin(half), z: 0 }).setFriction(grip(0.3)).setRestitution(0.1));
    this.setShut(false);
    // The jaw, in its own frame: hinge at the origin, the mouth toward -x, the floor's top at y = 0.
    this.body = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
    const part = (hx: number, hy: number, hz: number, x: number, y: number, z: number) =>
      sim.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(grip(0.6)).setRestitution(0.05), this.body);
    part(F.long / 2, 0.04, F.wide + 0.04, -F.long / 2, -0.04, 0);                       // floor
    for (const side of [-1, 1]) part(F.long / 2, F.sides / 2, 0.04, -F.long / 2, F.sides / 2, side * (F.wide + 0.04));
    part(0.04, F.lip / 2, F.wide + 0.08, -F.long - 0.04, F.lip / 2, 0);                  // the lip, at the mouth
    // The throat is part of the frog, not the jaw: it stays upright when the jaw drops, or it would swing out flat
    // into a shelf that catches marbles and flicks them away when the jaw closes.
    this.throat = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
    sim.world.createCollider(R.ColliderDesc.cuboid(0.04, F.sides / 2, F.wide + 0.08).setTranslation(0.04, F.sides / 2, 0).setFriction(grip(0.6)).setRestitution(0.05), this.throat);
    this.place(true);
  }

  adopt(old: Machine) {
    if (!(old instanceof Frog)) return;
    Object.assign(this, { phase: old.phase, turn: old.turn, lift: old.lift, jaw: old.jaw, hopping: old.hopping, clock: old.clock, first: old.first, hop: old.hop, rising: old.rising });
    this.setShut(old.shut);
    this.place(true);
  }
  dispose(sim: Sim) { sim.world.removeRigidBody(this.body); sim.world.removeRigidBody(this.throat); }

  /** The jaw's hinge and turn in the world. */
  pose(): { x: number; y: number; z: number; q: Q; turn: Q; yaw: number } {
    const s = this.spec, F = FROG, a = -s.yaw + this.turn;
    const qy: Q = { w: Math.cos(a / 2), x: 0, y: Math.sin(a / 2), z: 0 }, qz: Q = { w: Math.cos(this.jaw / 2), x: 0, y: 0, z: Math.sin(this.jaw / 2) };
    const h = qrot(qy, { x: -F.behind, y: 0, z: 0 });
    return { x: s.c.x + h.x, y: s.c.y + this.lift, z: s.c.z + h.z, q: qmul(qy, qz), turn: qy, yaw: s.yaw - this.turn };
  }
  private place(jump: boolean) {
    const p = this.pose();
    if (jump) { this.body.setTranslation(p, true); this.body.setRotation(p.q, true); this.throat.setTranslation(p, true); this.throat.setRotation(p.turn, true); }
    else { this.body.setNextKinematicTranslation(p); this.body.setNextKinematicRotation(p.q); this.throat.setNextKinematicTranslation(p); this.throat.setNextKinematicRotation(p.turn); }
  }

  /** Marbles in its mouth (within the jaw's box, near the floor). */
  private inMouth(sim: Sim): Marble[] {
    const p = this.pose(), F = FROG, back: Q = { w: p.q.w, x: -p.q.x, y: -p.q.y, z: -p.q.z };
    return sim.marbles.filter(m => {
      const t = m.body.translation(), l = qrot(back, { x: t.x - p.x, y: t.y - p.y, z: t.z - p.z });
      return l.x < 0.1 && l.x > -F.long - 0.1 && Math.abs(l.z) < F.wide + 0.1 && l.y > -0.1 && l.y < 0.9;
    });
  }
  /** Marbles past the barrier but not in its mouth (on the track's end, or perched on the mouthful). */
  private stragglers(sim: Sim, mouth: Marble[]): boolean {
    const g = this.spec.gate, dx = Math.cos(this.spec.yaw), dz = Math.sin(this.spec.yaw);
    return sim.marbles.some(m => {
      if (mouth.includes(m)) return false;
      const t = m.body.translation(), along = (t.x - g.x) * dx + (t.z - g.z) * dz, across = -(t.x - g.x) * dz + (t.z - g.z) * dx;
      return along > 0.05 && along < 1.2 && Math.abs(across) < 0.8 && Math.abs(t.y - g.y) < 1.2;
    });
  }
  /** Is anyone where the barrier would come down? */
  private atBarrier(sim: Sim): boolean {
    const g = this.spec.gate;
    return sim.marbles.some(m => { const t = m.body.translation(); return Math.hypot(t.x - g.x, t.z - g.z) < MR + 0.12 && Math.abs(t.y - g.y) < 1; });
  }

  step(sim: Sim, dt: number) {
    const s = this.spec, rate = Math.sqrt(sim.g / G0), mouth = this.inMouth(sim);
    for (const m of mouth) m.held = true;
    for (const m of sim.marbles) if (m.at >= 0 && m.at < s.out && sim.pieceOf(m.at) === s.piece) m.held = true;    // queueing for the frog
    this.clock += dt * rate;
    const hops = (dir: 1 | -1, next: () => void) => {
      const T = Frog.HOP, k = Math.floor(this.clock / (T + Frog.REST)), u = (this.clock - k * (T + Frog.REST)) / T;
      if (k >= 3) { this.turn = dir > 0 ? Math.PI : 0; this.lift = 0; this.hopping = -1; next(); return; }
      if (k !== this.hop) { this.hop = k; }
      if (u <= 1) {
        if (this.hopping < 0) sim.emit({ type: 'croak', piece: this.piece, which: k });
        const e = u * u * (3 - 2 * u), from = dir > 0 ? (k * Math.PI) / 3 : Math.PI - (k * Math.PI) / 3;
        this.turn = from + (dir * Math.PI / 3) * e; this.lift = Frog.HIGH * Math.sin(Math.PI * u); this.hopping = u;
      } else { this.lift = 0; this.hopping = -1; this.turn = dir > 0 ? ((k + 1) * Math.PI) / 3 : Math.PI - ((k + 1) * Math.PI) / 3; }
    };
    switch (this.phase) {
      case 'wait':
        if (mouth.length && this.first < 0) this.first = this.clock;
        if (this.first >= 0 && (mouth.length >= Frog.LOAD || this.clock - this.first > Frog.LINGER)) {
          // The barrier never comes down on a marble. But with a full mouth the queue cannot move, and a marble sitting
          // where the barrier comes down stayed there for good, and the frog with it. After a while it goes without the
          // barrier: whoever follows it off the end of the track falls into the pond, which leads on.
          const blocked = this.atBarrier(sim);
          this.blocked = blocked ? this.blocked + dt * rate : 0;
          if (!blocked || this.blocked > Frog.BLOCKED) { this.setShut(!blocked); this.phase = 'gulp'; this.clock = 0; this.blocked = 0; }
        }
        break;
      case 'gulp': {
        // Squat, so a marble propped on the mouthful at the track's end drops in, and rise again only once no one is
        // left between the barrier and the mouth (or it has waited long enough that someone must be stuck).
        const t = this.clock, S = Frog.SQUAT;
        if (this.rising < 0) {
          this.lift = -S * Math.min(1, t / 0.4);
          if (t > Frog.SETTLE && (!this.stragglers(sim, mouth) || t > 4)) this.rising = t;
        } else {
          const u = Math.min(1, (t - this.rising) / 0.4); this.lift = -S * (1 - u * u * (3 - 2 * u));
          if (u >= 1) { this.lift = 0; this.rising = -1; this.phase = 'go'; this.clock = 0; this.hop = 0; }
        }
        break;
      }
      case 'go':
        hops(1, () => { this.phase = 'spit'; this.clock = 0; });
        break;
      case 'spit': {
        const O = Frog.OPEN, H = Frog.HOLD, t = this.clock;
        if (t < O) { if (this.jaw === 0) sim.emit({ type: 'spit', piece: this.piece }); const u = t / O; this.jaw = Math.max(1e-6, Frog.JAW * u * u * (3 - 2 * u)); }
        else if (t < O + H) this.jaw = Frog.JAW;
        else if (t < 2 * O + H) { const u = (t - O - H) / O; this.jaw = Frog.JAW * (1 - u * u * (3 - 2 * u)); }
        else { this.jaw = 0; this.phase = 'back'; this.clock = 0; this.hop = 0; }
        break;
      }
      case 'back':
        hops(-1, () => { this.phase = 'wait'; this.clock = 0; this.first = -1; this.setShut(false); });
        break;
    }
    this.place(false);
  }
}

/**
 * Plinko's pegs. Two marbles can lodge side by side between a peg and a wedge and hold each other there. When a marble
 * on the board has stopped, all the pegs slide gently from side to side until everyone is moving again.
 */
export class Pegs implements Machine {
  readonly kind = 'pegs';
  readonly piece: number;
  static readonly STILL = 0.5;      // seconds a marble has to have stopped for, on Earth
  static readonly SWAY = 0.11;      // how far they slide each way
  static readonly PERIOD = 0.9;     // seconds for a slide there and back
  /** How far to the side the pegs are now. */
  shift = 0;
  private phase = 0;                // radians through the slide; 0 at rest
  private still = new Map<Marble, number>();
  private body: RAPIER_NS.RigidBody;
  constructor(readonly spec: Extract<PlacedMachine, { kind: 'pegs' }>, sim: Sim) {
    const R = sim.RAPIER, s = spec;
    this.piece = s.piece;
    this.body = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
    for (const p of s.pegs) sim.world.createCollider(R.ColliderDesc.cylinder(s.high / 2 + 0.02, s.r).setTranslation(p.x, p.y + s.high / 2, p.z)
      .setRestitution(0.55).setRestitutionCombineRule(R.CoefficientCombineRule.Max).setFriction(0).setFrictionCombineRule(R.CoefficientCombineRule.Min), this.body);
  }
  adopt(old: Machine) { if (old instanceof Pegs) { this.phase = old.phase; this.shift = old.shift; this.body.setTranslation(this.at(), true); } }
  dispose(sim: Sim) { sim.world.removeRigidBody(this.body); }
  private at(): Vec { return { x: -Math.sin(this.spec.yaw) * this.shift, y: 0, z: Math.cos(this.spec.yaw) * this.shift }; }

  step(sim: Sim, dt: number) {
    const s = this.spec, rate = Math.sqrt(sim.g / G0), ux = Math.cos(s.yaw), uz = Math.sin(s.yaw);
    let stuck = false;
    for (const m of sim.marbles) {
      const p = m.body.translation(), v = m.body.linvel(), dx = p.x - s.top.x, dz = p.z - s.top.z, along = dx * ux + dz * uz;
      const on = along > 0 && along < s.long && Math.abs(dz * ux - dx * uz) < s.halfWide && Math.abs(p.y - (s.top.y - along * s.fall)) < 1;
      const t = on && v.x * v.x + v.y * v.y + v.z * v.z < 0.04 * rate * rate ? (this.still.get(m) ?? 0) + dt * rate : 0;
      if (t) this.still.set(m, t); else this.still.delete(m);
      if (t > Pegs.STILL) stuck = true;
    }
    if (!stuck && this.phase === 0) return;
    // Always finish the slide, so the pegs come back to their places.
    this.phase += (2 * Math.PI * dt * rate) / Pegs.PERIOD;
    if (this.phase >= 2 * Math.PI) this.phase = stuck ? this.phase - 2 * Math.PI : 0;
    this.shift = Pegs.SWAY * Math.sin(this.phase);
    this.body.setNextKinematicTranslation(this.at());
  }
}

/** The gate across a holding pen, and who is in the pen. It never comes down on a marble. */
class PenGate {
  open = false;
  private wall: RAPIER_NS.Collider;
  private ux: number; private uz: number;
  constructor(private s: Hold & { yaw: number }, sim: Sim) {
    const R = sim.RAPIER, g = s.gate, half = -s.yaw / 2;
    this.ux = Math.cos(s.yaw); this.uz = Math.sin(s.yaw);
    this.wall = sim.addFixed(R.ColliderDesc.cuboid(0.05, 0.36, s.halfWide).setTranslation(g.x, g.y + 0.34, g.z)
      .setRotation({ w: Math.cos(half), x: 0, y: Math.sin(half), z: 0 }).setFriction(grip(0.3)).setRestitution(0.1));
  }
  set(open: boolean) { this.open = open; this.wall.setEnabled(!open); }
  /** How far past the gate a marble is (negative: not there yet), or NaN if it is nowhere near the pen. */
  private past(m: Marble): number {
    const p = m.body.translation(), g = this.s.gate, dx = p.x - g.x, dz = p.z - g.z, along = dx * this.ux + dz * this.uz;
    return !m.home && Math.abs(dz * this.ux - dx * this.uz) < this.s.halfWide + 0.1 && Math.abs(p.y - g.y - 0.5) < 1.1 && along > -this.s.back && along < 0.5 ? along : NaN;
  }
  /** Marbles in the pen, not yet clear of the gate's line. */
  inside(sim: Sim): Marble[] { return sim.marbles.filter(m => this.past(m) < MR + 0.08); }
  /** No marble is where the gate would come down. */
  clear(sim: Sim): boolean { return !sim.marbles.some(m => Math.abs(this.past(m)) < MR + 0.08); }
}

/** Off the track and above the ground or water under it (in a mechanism or in the air), not lying on it or floating. */
const aloft = (sim: Sim, m: Marble) => { const p = m.body.translation(); return p.y > sim.floor(p.x, p.z, p.y) + 0.6; };

/**
 * Whether any marble is still on its way to a mechanism whose way out is track sample `out`: not home, not one of the
 * mechanism's own (`mine`), further back along the run, and neither fallen to the ground (or into water) nor stuck (sitting still for
 * PATIENCE seconds without a mechanism holding it). The pile-up gate and the coaster both wait on this.
 */
export function stillComing(sim: Sim, out: number, mine: (m: Marble) => boolean): boolean {
  return sim.marbles.some(m => !m.home && !mine(m) && m.rest < Pileup.PATIENCE && (m.at >= 0 ? m.at : m.reach) < out - 2 && (m.at >= 0 || aloft(sim, m)));
}

/**
 * The pile-up gate. Marbles gather in a pen behind it until everyone still on the run behind has caught up
 * (however long that takes), or the pen has a full field. Then it opens and they all go at once.
 */
export class Pileup implements Machine {
  readonly kind = 'pileup';
  readonly piece: number;
  static readonly FULL = 10;        // marbles that open it whoever is still behind
  static readonly PATIENCE = 4;     // seconds sitting still (and not because a mechanism is holding it) before a marble is taken to be stuck
  static readonly SETTLE = 0.7;     // seconds after the last one arrives, on Earth
  readonly gate: PenGate;
  /** Marbles are being held. For the light. */
  waiting = false;
  private clock = 0;
  constructor(readonly spec: Extract<PlacedMachine, { kind: 'pileup' }>, sim: Sim) { this.piece = spec.piece; this.gate = new PenGate(spec, sim); }
  adopt(old: Machine) { if (old instanceof Pileup) { this.gate.set(old.gate.open); this.clock = old.clock; this.waiting = old.waiting; } }
  dispose() {}

  step(sim: Sim, dt: number) {
    const inside = this.gate.inside(sim), rate = Math.sqrt(sim.g / G0);
    for (const m of inside) m.held = true;
    this.clock += dt * rate;
    if (this.gate.open) {
      if (inside.length || !this.gate.clear(sim)) this.clock = 0;
      else if (this.clock > 0.4) { this.gate.set(false); this.clock = 0; }
      return;
    }
    // Still to come: on the run, but not as far along as this. One that has fallen to the ground, or is stuck somewhere, is not coming.
    const behind = stillComing(sim, this.spec.out, m => inside.includes(m));
    this.waiting = inside.length > 0;
    if (!inside.length || (behind && inside.length < Pileup.FULL)) this.clock = 0;
    if (this.clock > Pileup.SETTLE) {
      this.gate.set(true); this.clock = 0; this.waiting = false;
      for (const m of inside) m.body.wakeUp();
      sim.emit({ type: 'release', piece: this.piece });
    }
  }
}

/**
 * Dominoes. A marble coming in swings a flap, which tips the first domino; the rest is the physics engine's,
 * one real domino knocking over the next. The last one's fall opens the gate of the pen the marbles wait in.
 * Once they have gone, the dominoes are stood up again from the last back to the first.
 *
 * The gate stays open until the dominoes are up and the pen is empty. So whoever is in the pen while it is
 * shut came in past the flap with the dominoes ready, and nobody can wait on dominoes that will not fall.
 * Dominoes fall under a fifth of the world's gravity: slow enough to watch, and for a pack to gather.
 */
export class Dominoes implements Machine {
  readonly kind = 'dominoes';
  readonly piece: number;
  static readonly WEIGHT = 0.2;      // their share of gravity
  static readonly SWING = 0.5;       // radians the flap swings to let a marble under it
  static readonly FLAP = 3;          // how fast it swings, radians a second on Earth
  static readonly LIFT = 0.4;        // seconds to stand one domino up
  static readonly RAISE = 1.8;       // seconds to stand them all up
  static readonly GIVE_UP = 20;      // seconds after which the gate opens even if the row has stalled
  readonly gate: PenGate;
  /** 'ready' (standing), 'falling', 'open' (the gate is, and marbles are leaving), 'raise' (standing them up). */
  phase: 'ready' | 'falling' | 'open' | 'raise' = 'ready';
  flap = 0;
  /** Times the row stalled and the gate had to open by itself. Should stay 0. */
  stalls = 0;
  tiles: RAPIER_NS.RigidBody[] = [];
  private bar: RAPIER_NS.RigidBody;
  private clock = 0;
  private tipped: boolean[];
  private fallen: { x: number; y: number; z: number; q: Q }[] = [];

  constructor(readonly spec: Extract<PlacedMachine, { kind: 'dominoes' }>, sim: Sim) {
    const R = sim.RAPIER, D = DOMINO, s = spec, qy: Q = { w: Math.cos(s.yaw / 2), x: 0, y: -Math.sin(s.yaw / 2), z: 0 };
    this.piece = s.piece; this.gate = new PenGate(s, sim);
    this.tipped = s.tiles.map(() => false);
    // The deck, from under the first domino to past the turn.
    const long = D.hinge.back + D.turn + D.lane + 0.3, mid = qrot(qy, { x: long / 2, y: -0.05, z: 0 });
    sim.addFixed(R.ColliderDesc.cuboid(long / 2, 0.05, D.lane + 0.35).setTranslation(s.deck.x + mid.x, s.deck.y + mid.y, s.deck.z + mid.z).setRotation(qy)
      .setFriction(grip(1)).setRestitution(0));                  // solid to marbles too, so none can hop out of the track and on top of the pen
    for (let k = 0; k < s.tiles.length; k++) {
      const at = this.home(k), body = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y, at.z).setRotation(at.q).setGravityScale(Dominoes.WEIGHT));
      sim.world.createCollider(R.ColliderDesc.cuboid(D.thick / 2, D.high / 2, D.wide / 2).setDensity(1).setRestitution(0)
        .setFriction(0.3).setFrictionCombineRule(R.CoefficientCombineRule.Multiply).setCollisionGroups(PROPS), body);
      this.tiles.push(body);
    }
    // The flap's crossbar, which meets the first domino near its top. (Its paddle hangs down into the track; marbles swing it without being slowed.)
    this.bar = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
    sim.world.createCollider(R.ColliderDesc.cuboid(0.04, 0.05, D.wide / 2).setTranslation(0, -D.hinge.up + D.high - 0.05, -D.lane).setFriction(0).setCollisionGroups(PROPS), this.bar);
    this.swing(true);
  }

  adopt(old: Machine) {
    if (!(old instanceof Dominoes)) return;
    Object.assign(this, { phase: old.phase, flap: old.flap, stalls: old.stalls, clock: old.clock, tipped: old.tipped, fallen: old.fallen });
    this.gate.set(old.gate.open);
    this.swing(true);
    old.poses.forEach((p, k) => {
      const b = this.tiles[k];
      if (p.moving) b.setBodyType(this.dynamic!, true);
      b.setTranslation(p.at, true); b.setRotation(p.q, true);
      if (p.moving) { b.setLinvel(p.v, true); b.setAngvel(p.w, true); }
    });
  }
  /** What a rebuilt machine needs to carry on, kept when this one is taken away. */
  private poses: { at: Vec; q: Q; v: Vec; w: Vec; moving: boolean }[] = [];
  private dynamic: RAPIER_NS.RigidBodyType | null = null;
  dispose(sim: Sim) {
    this.poses = this.tiles.map(b => ({ at: { ...b.translation() }, q: { ...b.rotation() }, v: { ...b.linvel() }, w: { ...b.angvel() }, moving: b.isDynamic() }));
    for (const b of this.tiles) sim.world.removeRigidBody(b);
    sim.world.removeRigidBody(this.bar);
    this.tiles = [];
  }

  /** Where domino k stands. */
  private home(k: number): Vec & { q: Q } {
    const t = this.spec.tiles[k];
    return { x: t.x, y: t.y + DOMINO.high / 2 + 0.002, z: t.z, q: { w: Math.cos(t.a / 2), x: 0, y: -Math.sin(t.a / 2), z: 0 } };
  }
  /** How far domino k leans from upright, in radians. */
  private lean(k: number): number { return Math.acos(Math.max(-1, Math.min(1, qrot(this.tiles[k].rotation(), { x: 0, y: 1, z: 0 }).y))); }

  private swing(jump: boolean) {
    const s = this.spec, q = qmul({ w: Math.cos(s.yaw / 2), x: 0, y: -Math.sin(s.yaw / 2), z: 0 }, { w: Math.cos(this.flap / 2), x: 0, y: 0, z: Math.sin(this.flap / 2) });
    if (jump) { this.bar.setTranslation(s.hinge, true); this.bar.setRotation(q, true); } else { this.bar.setNextKinematicTranslation(s.hinge); this.bar.setNextKinematicRotation(q); }
  }

  /** Is a marble under the flap? */
  private atFlap(sim: Sim): boolean {
    const h = this.spec.hinge, ux = Math.cos(this.spec.yaw), uz = Math.sin(this.spec.yaw), track = h.y - DOMINO.hinge.up - DOMINO.deck;
    return sim.marbles.some(m => {
      const p = m.body.translation(), dx = p.x - h.x, dz = p.z - h.z, along = dx * ux + dz * uz;
      return along > -MR - 0.05 && along < 0.6 && Math.abs(dz * ux - dx * uz) < 0.6 && Math.abs(p.y - track) < 0.7;
    });
  }

  step(sim: Sim, dt: number) {
    const RB = sim.RAPIER.RigidBodyType, rate = Math.sqrt(sim.g / G0), inside = this.gate.inside(sim), passing = this.atFlap(sim), n = this.tiles.length;
    this.dynamic = RB.Dynamic;
    for (const m of inside) m.held = true;
    for (const m of sim.marbles) if (m.at >= 0 && m.at < this.spec.out && sim.pieceOf(m.at) === this.piece) m.held = true;    // queueing behind a full pen
    this.clock += dt * rate;
    const step = Dominoes.FLAP * rate * dt, want = passing || (this.phase === 'falling' && this.clock < 0.5) ? Dominoes.SWING : 0;
    this.flap += Math.max(-step, Math.min(step, want - this.flap));
    this.swing(false);
    const clear = this.gate.clear(sim);
    switch (this.phase) {
      case 'ready':
        if (this.gate.open && !inside.length && clear) this.gate.set(false);
        if (passing) {
          for (const b of this.tiles) b.setBodyType(RB.Dynamic, true);
          this.phase = 'falling'; this.clock = 0; this.tipped.fill(false);
        }
        break;
      case 'falling': {
        if (this.gate.open && clear) this.gate.set(false);
        for (let k = 0; k < n; k++) if (!this.tipped[k] && this.lean(k) > 0.3) { this.tipped[k] = true; sim.emit({ type: 'domino', piece: this.piece, which: k, strength: k / (n - 1) }); }
        const stalled = this.clock > Dominoes.GIVE_UP;
        if (this.lean(n - 1) > 1 || stalled) {
          if (stalled) this.stalls++;
          this.gate.set(true); this.phase = 'open'; this.clock = 0;
          for (const m of inside) m.body.wakeUp();
          sim.emit({ type: 'release', piece: this.piece });
        }
        break;
      }
      case 'open':
        if (inside.length || !clear) this.clock = Math.min(this.clock, 0.8);
        else if (this.clock > 1.4) {
          this.phase = 'raise'; this.clock = 0;
          this.fallen = this.tiles.map(b => ({ ...b.translation(), q: { ...b.rotation() } }));
          for (const b of this.tiles) b.setBodyType(RB.KinematicPositionBased, true);
        }
        break;
      case 'raise': {
        // From the last back to the first, each swinging up as the one it was lying on gets out of its way.
        const spread = Dominoes.RAISE - Dominoes.LIFT;
        for (let k = 0; k < n; k++) {
          const u = Math.min(1, Math.max(0, (this.clock - (spread * (n - 1 - k)) / (n - 1)) / Dominoes.LIFT)), e = u * u * (3 - 2 * u), a = this.fallen[k], b = this.home(k);
          const s = a.q.w * b.q.w + a.q.x * b.q.x + a.q.y * b.q.y + a.q.z * b.q.z < 0 ? -1 : 1, mix = (p: number, q: number) => p + (q - p) * e;
          const q = { w: mix(a.q.w, s * b.q.w), x: mix(a.q.x, s * b.q.x), y: mix(a.q.y, s * b.q.y), z: mix(a.q.z, s * b.q.z) }, len = Math.hypot(q.w, q.x, q.y, q.z);
          this.tiles[k].setNextKinematicTranslation({ x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z) });
          this.tiles[k].setNextKinematicRotation({ w: q.w / len, x: q.x / len, y: q.y / len, z: q.z / len });
        }
        if (this.clock > Dominoes.RAISE + 0.1 && !passing && this.flap === 0) { this.phase = 'ready'; this.clock = 0; }
        break;
      }
    }
  }
}

/**
 * The race start. `race(n)` lines n racers up in the pen behind the gate; the light counts down,
 * red, red, green, and the gate lifts. It drops again once the pen is empty, ready for the next race.
 */
export class Gate implements Machine {
  readonly kind = 'gate';
  readonly piece: number;
  /** Seconds into the countdown, or -1 when not counting. The light changes at 0, BEAT, 2 BEAT; the gate opens at 3 BEAT. */
  count = -1;
  open = false;
  /** Lined up, but the countdown waits for `release` (the game holds it until the camera has reached the start). */
  holding = false;
  static readonly BEAT = 0.75;
  private wall: RAPIER_NS.Collider;
  private openFor = 0;

  constructor(readonly spec: Extract<PlacedMachine, { kind: 'gate' }>, sim: Sim) {
    const R = sim.RAPIER, g = spec.gate, half = -spec.yaw / 2;
    this.piece = spec.piece;
    this.wall = sim.addFixed(R.ColliderDesc.cuboid(0.04, 0.5, spec.halfWide).setTranslation(g.x, g.y + 0.45, g.z)
      .setRotation({ w: Math.cos(half), x: 0, y: Math.sin(half), z: 0 }).setFriction(grip(0.3)).setRestitution(0.1));
  }
  adopt(old: Machine) { if (old instanceof Gate) { this.count = old.count; this.open = old.open; this.holding = old.holding; this.openFor = old.openFor; this.wall.setEnabled(!this.open); } }
  dispose() {}

  /** Is anyone still in the pen (waiting, or not yet through the gate)? */
  private inPen(sim: Sim): Marble[] {
    const s = this.spec, c = Math.cos(s.yaw), sn = Math.sin(s.yaw), o = s.gate;
    return sim.marbles.filter(m => {
      const p = m.body.translation(), dx = p.x - o.x, dz = p.z - o.z, along = dx * c + dz * sn, across = -dx * sn + dz * c;
      return !m.home && along > s.pen.x0 - o.x - 0.2 && along < 0.5 && Math.abs(across) < s.pen.halfWide + 0.2 && Math.abs(p.y - o.y) < 1.2;
    });
  }

  /** Can a new race be lined up now? */
  ready(sim: Sim): boolean { return this.count < 0 && !this.open && this.inPen(sim).length === 0; }

  /**
   * A random order for the spots (a shuffle of 0..n-1, n being how many spots the pen has). Without it racer k always stands
   * at spot k, and on plain track the one in the middle of the front row won every time: the pen's exit order decided the race.
   */
  static randomSpots(spots: number, rand: () => number = Math.random): number[] {
    const order = Array.from({ length: spots }, (_, k) => k);
    for (let k = spots - 1; k > 0; k--) { const j = Math.floor(rand() * (k + 1)); [order[k], order[j]] = [order[j], order[k]]; }
    return order;
  }

  /**
   * Lines up n racers (at most one per spot) and starts the countdown. Returns them. `spotOrder`, if given, says which spot
   * each racer stands at (racer k at spot `spotOrder[k]`; see `randomSpots`); the default is racer k at spot k, which tests rely on.
   * With `hold` the countdown waits for `release`.
   */
  race(sim: Sim, n: number, spotOrder?: number[], hold = false): Marble[] {
    const spots = this.spec.spots, out = spots.slice(0, n).map((_, k) => sim.spawnAt(spots[spotOrder?.[k] ?? k] ?? spots[k], k));
    this.count = 0; this.holding = true;
    if (!hold) this.release(sim);
    return out;
  }
  /** Starts the countdown of a race lined up with `hold`. */
  release(sim: Sim) {
    if (!this.holding) return;
    this.holding = false;
    sim.emit({ type: 'beep', piece: this.piece, which: 0 });
  }

  /** Which lamp is lit: -1 none, 0 and 1 red, 2 green. */
  get lamp(): number { return this.open ? 2 : this.count < 0 || this.holding ? -1 : Math.min(2, Math.floor(this.count / Gate.BEAT)); }

  step(sim: Sim, dt: number) {
    const waiting = this.inPen(sim);
    for (const m of waiting) m.held = true;
    if (this.holding) { if (!waiting.length) { this.holding = false; this.count = -1; } return; }                         // taken off again (Stop)
    if (this.count >= 0) {
      const before = this.count;
      this.count += dt;
      for (const k of [1, 2]) if (before < k * Gate.BEAT && this.count >= k * Gate.BEAT) sim.emit({ type: k === 2 ? 'start' : 'beep', piece: this.piece, which: k });
      if (this.count >= 2 * Gate.BEAT) { this.count = -1; this.open = true; this.openFor = 0; this.wall.setEnabled(false); for (const m of waiting) m.body.wakeUp(); }
    } else if (this.open) {
      this.openFor += dt;
      if (this.openFor > 1 && waiting.length === 0) { this.open = false; this.wall.setEnabled(true); }
    }
  }
}

/** A tornado: the air in its tube does the lifting. This only notes when marbles are in it, so the cloud can spin up and roar. */
export class Tornado implements Machine {
  readonly kind = 'tornado';
  readonly piece: number;
  /** 0..1: how hard the wind is blowing, rising while marbles are inside and dying away after. */
  wind = 0;
  constructor(readonly spec: Extract<PlacedMachine, { kind: 'tornado' }>, _sim: Sim) { this.piece = spec.piece; }
  adopt(old: Machine) { if (old instanceof Tornado) this.wind = old.wind; }
  dispose() {}
  step(sim: Sim, dt: number) {
    const inside = sim.marbles.some(m => m.at >= 0 && sim.pieceOf(m.at) === this.piece);
    this.wind += ((inside ? 1 : 0) - this.wind) * Math.min(1, dt * (inside ? 2 : 0.6));
  }
}

/**
 * A gumball machine. Marbles wait single file on a spiral in the globe and in the feeder below it.
 * For each one a hand comes, puts a quarter in the slot, and turns the dial; as the dial turns, the
 * feeder lets the marble go, down a chute and out.
 */
export class Gumball implements Machine {
  readonly kind = 'gumball';
  readonly piece: number;
  feed: Feeder;
  /** 0 when the hand is away. Otherwise how far through its visit it is, 0..1. */
  reach = 0;
  static readonly VISIT = 2.2;     // seconds for the hand to come, put the coin in, turn the dial, and go
  static readonly COIN = 0.32;     // ...when the coin drops in
  static readonly TURN = [0.42, 0.72] as const;   // ...when the dial turns; the marble goes part way through
  private ready: Marble | null = null;

  constructor(readonly spec: Extract<PlacedMachine, { kind: 'gumball' }>, sim: Sim) { this.piece = spec.piece; this.feed = new Feeder(spec, sim); }
  adopt(old: Machine) { if (old instanceof Gumball) { this.feed.adopt(old.feed); this.reach = old.reach; } }
  dispose(sim: Sim) { this.feed.dispose(sim); }

  /** How far the dial has turned, 0..1, for drawing. */
  get dial(): number { const [a, b] = Gumball.TURN; return Math.min(1, Math.max(0, (this.reach - a) / (b - a))); }

  step(sim: Sim, dt: number) {
    const s = this.spec;
    for (const m of sim.marbles) if (m.at >= 0 && m.at < s.out && sim.pieceOf(m.at) === s.piece) m.held = true;    // queueing is not being stuck
    const m = this.feed.update(sim, dt);
    if (m) this.ready = m;
    if (this.ready && !sim.marbles.includes(this.ready)) this.ready = null;   // taken off while the hand was at work (Stop, Rebuild): its body is gone
    if (this.reach === 0) { if (this.ready && m) this.reach = 0.001; return; }
    const before = this.reach;
    this.reach = Math.min(1, this.reach + dt / Gumball.VISIT);
    if (before < Gumball.COIN && this.reach >= Gumball.COIN) sim.emit({ type: 'coin', piece: this.piece });
    if (before < Gumball.TURN[0] && this.reach >= Gumball.TURN[0]) sim.emit({ type: 'crank', piece: this.piece });
    const mid = (Gumball.TURN[0] + Gumball.TURN[1]) / 2;
    if (before < mid && this.reach >= mid && this.ready) { this.feed.drop(this.ready); this.ready = null; }
    if (this.reach >= 1) this.reach = 0;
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
  /** True while a marble is riding in a bucket, and for a little while after the last one gets out. */
  busy = false;
  static readonly SPEED = 0.42;                // radians a second on Earth; scaled with gravity so the timing holds on every world
  feed: Feeder;
  private buckets: RAPIER_NS.RigidBody[] = [];
  /** Seconds since a marble last rode. Starts long ago, so a newly built wheel is not busy. */
  private quiet = Infinity;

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

  adopt(old: Machine) { if (old instanceof Wheel) { this.angle = old.angle; this.quiet = old.quiet; this.busy = old.busy; this.place(true); this.feed.adopt(old.feed); } }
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

    let riders = 0;
    const seats = Array.from({ length: s.seats }, (_, k) => this.seat(k));
    for (const m of sim.marbles) {
      const p = m.body.translation();
      if (m.at >= 0 && m.at < s.out && sim.pieceOf(m.at) === s.piece) m.held = true;
      const along = (p.x - s.c.x) * Math.cos(s.yaw) + (p.z - s.c.z) * Math.sin(s.yaw), across = -(p.x - s.c.x) * Math.sin(s.yaw) + (p.z - s.c.z) * Math.cos(s.yaw);
      if (Math.abs(Math.hypot(along, p.y - s.c.y) - s.radius) < 0.9 && Math.abs(across) < 0.6) m.held = true;
      // Riding: in a bucket, not waiting in the feeder below the wheel.
      if (seats.some(q => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 0.75)) riders++;
    }
    // The floor gives way when a bucket will be underneath by the time the marble has fallen into it.
    const fall = Math.sqrt((2 * (0.4 + BUCKET.floor + 0.02)) / sim.g), lead = speed * fall;
    const m = this.feed.update(sim, dt);
    let coming = false;
    for (let k = 0; k < s.seats; k++) if (Math.abs(this.seat(k).phi - (1.5 * Math.PI + lead)) < speed * dt * 0.75 + 1e-4) coming = true;
    if (m && coming) { this.feed.drop(m); sim.emit({ type: 'load', piece: this.piece }); }
    this.quiet = riders > 0 ? 0 : this.quiet + dt;
    this.busy = this.quiet < 2 * slow;
  }
}

/** A rotation about the vertical by -yaw (the way pieces are turned), then a tip about the local x axis (positive tips the floor toward local +z). */
function yawTip(yaw: number, tip: number): Q {
  const a = -yaw / 2, b = tip / 2, cy = Math.cos(a), sy = Math.sin(a), cx = Math.cos(b), sx = Math.sin(b);
  return { w: cy * cx, x: cy * sx, y: sy * cx, z: -sy * sx };
}

/** The Ferris wheel's bucket as solid boxes on a body: floor, two ends, and two sides (the -z side `lowSide` high, for the duck's lip). */
/** `wallGrip` is the walls' friction: a marble pressed into the corner of a grippy end wall and the floor cannot roll along it, and stayed put in the duck however far it leaned. */
function bucketParts(sim: Sim, body: RAPIER_NS.RigidBody, B: { halfLen: number; halfWide: number; wall: number; floor: number }, lowSide = B.wall, wallGrip = 0.7) {
  const R = sim.RAPIER, part = (hx: number, hy: number, hz: number, x: number, y: number, z: number, f = wallGrip) =>
    sim.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(grip(f)).setRestitution(0.05), body);
  const wy = B.wall / 2 - B.floor;
  part(B.halfLen + 0.05, 0.03, B.halfWide + 0.05, 0, -B.floor - 0.03, 0, 0.7);
  part(0.03, B.wall / 2, B.halfWide + 0.05, B.halfLen + 0.03, wy, 0);
  part(0.03, B.wall / 2, B.halfWide + 0.05, -B.halfLen - 0.03, wy, 0);
  part(B.halfLen + 0.05, B.wall / 2, 0.03, 0, wy, B.halfWide + 0.03);
  part(B.halfLen + 0.05, lowSide / 2, 0.03, 0, lowSide / 2 - B.floor, -B.halfWide - 0.03);
}

/**
 * A gondola: cabins (the Ferris wheel's buckets) going round a cable loop at a steady speed. The feeder at the bottom
 * drops a marble when a cabin will be under it by the time the marble has fallen; at the top each cabin tips over
 * toward the outside of the loop into a tray, and rights itself before going round.
 */
export class Gondola implements Machine {
  readonly kind = 'gondola';
  readonly piece: number;
  /** How far round the loop cabin 0 is (from the loading spot). */
  s = 0;
  readonly cabins: number;
  readonly length: number;
  feed: Feeder;
  /** True while a marble rides, and for a little while after. */
  busy = false;
  private bodies: RAPIER_NS.RigidBody[] = [];
  private quiet = Infinity;

  constructor(readonly spec: Extract<PlacedMachine, { kind: 'gondola' }>, sim: Sim) {
    this.piece = spec.piece;
    this.length = gondolaLength();
    this.cabins = Math.round(this.length / GONDOLA.gap);
    this.feed = new Feeder(spec, sim, true);
    for (let k = 0; k < this.cabins; k++) {
      const body = sim.world.createRigidBody(sim.RAPIER.RigidBodyDesc.kinematicPositionBased());
      bucketParts(sim, body, BUCKET);
      this.bodies.push(body);
    }
    this.place(true);
  }

  adopt(old: Machine) { if (old instanceof Gondola) { this.s = old.s; this.quiet = old.quiet; this.busy = old.busy; this.place(true); this.feed.adopt(old.feed); } }
  dispose(sim: Sim) { for (const b of this.bodies) sim.world.removeRigidBody(b); this.bodies = []; this.feed.dispose(sim); }

  /** Cabin `k`'s pivot in the world, the way it heads, and how far it is tipped. */
  cabin(k: number): Vec & { yaw: number; tip: number } {
    const p = gondolaPath(this.s + (k * this.length) / this.cabins), o = this.spec.o, c = Math.cos(this.spec.yaw), sn = Math.sin(this.spec.yaw);
    return { x: o.x + p.x * c - p.z * sn, y: o.y + p.y, z: o.z + p.x * sn + p.z * c, yaw: p.yaw + this.spec.yaw, tip: p.tip };
  }

  private place(jump: boolean) {
    this.bodies.forEach((b, k) => {
      const at = this.cabin(k), q = yawTip(at.yaw, at.tip), v = { x: at.x, y: at.y, z: at.z };
      if (jump) { b.setTranslation(v, true); b.setRotation(q, true); }
      else { b.setNextKinematicTranslation(v); b.setNextKinematicRotation(q); }
    });
  }

  step(sim: Sim, dt: number) {
    const s = this.spec, slow = Math.sqrt(G0 / sim.g), speed = GONDOLA.speed / slow;
    this.s = (this.s + speed * dt) % this.length;
    this.place(false);
    let riders = 0;
    const at = Array.from({ length: this.cabins }, (_, k) => this.cabin(k));
    for (const m of sim.marbles) {
      const p = m.body.translation();
      if (m.at >= 0 && m.at < s.out && sim.pieceOf(m.at) === s.piece) m.held = true;
      if (at.some(q => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 0.75)) { m.held = true; riders++; }
    }
    // The floor gives way when a cabin will be under it by the time the marble has fallen in.
    const fall = Math.sqrt((2 * (0.4 + BUCKET.floor + 0.02)) / sim.g), lead = speed * fall, gap = this.length / this.cabins;
    const m = this.feed.update(sim, dt);
    let coming = false;
    for (let k = 0; k < this.cabins; k++) {
      const u = (((this.s + k * gap + lead) % this.length) + this.length) % this.length, d = Math.min(u, this.length - u);
      if (d < speed * dt * 0.75 + 1e-4) coming = true;
    }
    if (m && coming) { this.feed.drop(m); sim.emit({ type: 'load', piece: this.piece }); }
    this.quiet = riders > 0 ? 0 : this.quiet + dt;
    this.busy = this.quiet < 2 * slow;
  }
}

/**
 * A rubber duck in a bath. It waits under the feeder; marbles dropped from the feeder land in the hollow in its back.
 * With a marble or two aboard it paddles forward, wobbles over to its left (the hollow's left side is only a low lip)
 * so they roll off into the bath, rights itself, and paddles back. Its own parts are all that move.
 */
export class Duck implements Machine {
  readonly kind = 'duck';
  readonly piece: number;
  /** 'dock' (waiting under the feeder), 'out' (paddling forward), 'wobble', 'back'. */
  phase: 'dock' | 'out' | 'wobble' | 'back' = 'dock';
  /** Marbles in its hollow, as of the last step (drawing only: the toys' secrets listen for a full duck). */
  riders = 0;
  /** How far forward it is (0 at the dock), how far it leans over to its left, and its bob, for drawing. */
  along = 0; roll = 0; bob = 0;
  /** Seconds (Earth) of paddling, for drawing its feet. */
  paddle = 0;
  feed: Feeder;
  static readonly SAIL = 2.4;            // seconds each way, on Earth
  static readonly ROLL = 1.35;           // how far it leans to tip marbles out: well past the angle a marble rolls over the lip (about 1.07)
  static readonly LEAN = 0.5;            // seconds to lean over, and as long again to come back
  static readonly HOLD = 0.6;            // seconds leaning over
  static readonly WAIT = 1.8;            // seconds it waits at the dock for another marble
  static readonly LOAD = 3;              // the most it takes on one trip
  private body: RAPIER_NS.RigidBody;
  private clock = 0;                     // seconds (Earth) in this phase
  private loaded = -1;                   // seconds (Earth) since the first marble landed aboard, or -1
  private tries = 0;

  constructor(readonly spec: Extract<PlacedMachine, { kind: 'duck' }>, sim: Sim) {
    this.piece = spec.piece;
    this.feed = new Feeder(spec, sim, true);
    this.body = sim.world.createRigidBody(sim.RAPIER.RigidBodyDesc.kinematicPositionBased());
    bucketParts(sim, this.body, DUCK, DUCK.lip, 0.02);
    this.place(true);
  }

  adopt(old: Machine) {
    if (!(old instanceof Duck)) return;
    Object.assign(this, { phase: old.phase, along: old.along, roll: old.roll, bob: old.bob, clock: old.clock, loaded: old.loaded, tries: old.tries, paddle: old.paddle });
    this.place(true); this.feed.adopt(old.feed);
  }
  dispose(sim: Sim) { sim.world.removeRigidBody(this.body); this.feed.dispose(sim); }

  /** The hollow's pivot in the world. */
  pivot(): Vec {
    const s = this.spec;
    return { x: s.dock.x + Math.cos(s.yaw) * this.along, y: s.dock.y + this.bob, z: s.dock.z + Math.sin(s.yaw) * this.along };
  }

  private place(jump: boolean) {
    const v = this.pivot(), q = yawTip(this.spec.yaw, -this.roll);
    if (jump) { this.body.setTranslation(v, true); this.body.setRotation(q, true); }
    else { this.body.setNextKinematicTranslation(v); this.body.setNextKinematicRotation(q); }
  }

  /** Marbles in the hollow, and whether one is on its way down into it from the feeder. */
  private aboard(sim: Sim): { n: number; falling: boolean; settling: boolean } {
    const s = this.spec, D = DUCK, p0 = this.pivot(), c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
    let n = 0, falling = false, settling = false;
    for (const m of sim.marbles) {
      const p = m.body.translation(), dx = p.x - p0.x, dz = p.z - p0.z, a = dx * c + dz * sn, b = -dx * sn + dz * c, dy = p.y - p0.y;
      if (Math.abs(a) > D.halfLen + 0.15 || Math.abs(b) > D.halfWide + 0.15) continue;
      if (dy > -D.floor - 0.05 && dy < D.wall) { n++; m.held = true; }                                     // in the hollow (perhaps on top of another)
      else if (dy >= D.wall && dy < D.drop - 0.05) { falling = true; m.held = true; }                       // on its way down from the feeder
      // Still settling: one that set off while a marble was bouncing on the others was left behind and thrown out (Moon).
      if (this.phase === 'dock' && dy > -D.floor - 0.05 && dy < D.drop - 0.05) {
        const v = m.body.linvel();
        if (dy > MR - D.floor + 0.08 || Math.hypot(v.x, v.y, v.z) > 0.25 * sim.scale) settling = true;
      }
    }
    return { n, falling, settling };
  }

  step(sim: Sim, dt: number) {
    const s = this.spec, slow = Math.sqrt(G0 / sim.g), e = dt / slow;
    for (const m of sim.marbles) if (m.at >= 0 && m.at < s.out && sim.pieceOf(m.at) === s.piece) m.held = true;
    const ease = (u: number) => { const t = Math.min(1, Math.max(0, u)); return t * t * (3 - 2 * t); };
    const { n, falling, settling } = this.aboard(sim);
    this.riders = n;
    const ready = this.feed.update(sim, dt);
    this.clock += e;
    if (this.phase === 'dock') {
      // At most a few a trip. The trapdoor opens only once the last one has dropped below the rim.
      if (ready && !this.feed.open && !falling && n < Duck.LOAD) { this.feed.drop(ready); }
      if (n > 0 && this.loaded < 0) this.loaded = 0;
      if (this.loaded >= 0) this.loaded += e;
      // Never while one is on its way down; and not while one is still rolling about or perched on the others, unless it
      // never settles (then it goes a little later).
      if (n > 0 && !falling && (!settling || this.loaded > Duck.WAIT + 1.5) && !this.feed.open && (n >= Duck.LOAD || this.loaded > Duck.WAIT)) {
        this.phase = 'out'; this.clock = 0; this.loaded = -1;
        sim.emit({ type: 'quack', piece: this.piece });
      }
    } else if (this.phase === 'out' || this.phase === 'back') {
      const u = ease(this.clock / Duck.SAIL);
      this.along = s.reach * (this.phase === 'out' ? u : 1 - u);
      this.paddle += e;
      // A bob that fades in and out with the trip. It must start and end at nothing: a bob that started part way up moved
      // the duck 0.02 in one step and threw the marbles aboard out of the bath (Moon).
      this.bob = 0.02 * Math.sin(this.clock * 2 * Math.PI * 1.3) * Math.sin(Math.PI * Math.min(1, this.clock / Duck.SAIL));
      if (this.clock >= Duck.SAIL) {
        this.bob = 0;
        if (this.phase === 'out') { this.phase = 'wobble'; this.tries = 0; sim.emit({ type: 'wobble', piece: this.piece }); }
        else this.phase = 'dock';
        this.clock = 0;
      }
    } else {
      const L = Duck.LEAN, t = this.clock;
      this.roll = Duck.ROLL * (t < L ? ease(t / L) : t < L + Duck.HOLD ? 1 : 1 - ease((t - L - Duck.HOLD) / L));
      if (t >= 2 * L + Duck.HOLD) {
        this.roll = 0; this.clock = 0;
        // Anyone still aboard (stuck against the lip) gets another wobble; after a few, it goes back anyway.
        if (n > 0 && ++this.tries < 3) sim.emit({ type: 'wobble', piece: this.piece });
        else { this.phase = 'back'; sim.emit({ type: 'quack', piece: this.piece }); }
      }
    }
    this.place(false);
  }
}

/**
 * The door in a station's loading chute (see `ChuteDoor`): a disc `thick` thick, `below` the chute's rim, which slides `slide`
 * sideways at `speed` units a second (Earth) to open. The coaster's station and the railway's share it.
 */
export const CHUTE_DOOR = { thick: 0.04, below: 0.45, slide: 1.25, speed: 6 };

/** Sizes and timing of a train: a steam engine pulling one open car. Speeds are on Earth; every world scales them like the wheel. */
export const TRAIN = {
  speed: 2,          // units a second between stations
  ramp: 2.5,         // seconds to get up to speed, and to slow down again: the push is gentle and has no jolt
  /** Seconds stopped at each station: long enough at the first for the hopper to empty, at the far one for the car to tip and come back. */
  dwell: [2.8, 3.4],
  clear: 2,          // the closest one train comes to the back of the one in front
  pairPer: 60,       // one pair of trains for each this much loop
  engine: 1.3, car: 2.0, gap: 0.2,          // lengths, and the space between engine and car
  wheelbase: 0.3,                           // the ends of each vehicle sit this far in from its ends, on the track
  /**
   * The car's inside: half its length, half its width, its side walls' height, its end walls' height, and its floor above the rails.
   * Single file, four marbles on the floor; more nest on top between them, below the end walls, which are taller than the sides
   * so a marble landing on a full car rolls along the row and stops, rather than off an end.
   */
  hold: { halfLen: 0.9, halfWide: 0.42, wall: 0.5, end: 0.7, floor: 0.32 },
  load: 4,           // the gate lets at most this many marbles into one car: what fits on its floor
  wallGrip: 0.1,     // the car's walls are slick (its floor grips, 0.8)
  /** At the far station: when the car starts to tip and is back down (seconds into the stop), and how far it goes. */
  tip: { from: 0.3, up: 1.0, hold: 1.0, down: 0.8, angle: 2.0 },
  /**
   * At the first station: when the loading gate and the chute's door open, when the gate shuts, and when the door shuts at the
   * latest (seconds into the stop). The gate shuts early enough that the last marble through it is in the car before it leaves.
   */
  gate: { open: 0.2, shut: 1.6, door: 2.0, reopen: 2.6 },
  /**
   * The chute's door: the coaster's (`CHUTE_DOOR`), twice as fast. A crowd in single file streams under the gate, so the
   * door has to shut in the gap between two falling marbles: it starts only when no marble would land on it before it is
   * shut, and if one is in its way after all it opens fully again at once, until `gate.reopen` (a marble let through then
   * still lands before the car has moved more than a few hundredths). Stopped part way, it left a gap at its edge that a
   * marble wedged in, and fell from when the car had gone.
   */
  door: { ...CHUTE_DOOR, speed: 12 },
  linger: 4,         // seconds the engines keep steaming after the last marble got off
  chuff: 1.0,        // units travelled per chuff: about two a second at full speed, the slow beat of a small engine
  climb: 2.5,        // how much louder a chuff gets per unit of sin(grade) climbed: about 1.6 times up a Hill, 0.4 times coming down
  whistleGap: 2.5,   // at least this many seconds between whistles on one line
  passing: 2.2,      // two engines this close (on the two tracks) are passing each other
};

/** Where a vehicle is: its middle, which way it heads (yaw, as track pieces use it), how far its nose is tipped up, and its whole turn as a quaternion. */
export interface VehiclePose { x: number; y: number; z: number; yaw: number; pitch: number; q: { x: number; y: number; z: number; w: number } }

type TrainSpec = Extract<PlacedMachine, { kind: 'train' }>;
type Q = { x: number; y: number; z: number; w: number };
const qmul = (a: Q, b: Q): Q => ({
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z, x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
});
const qrot = (q: Q, v: Vec): Vec => {
  const p = qmul(qmul(q, { w: 0, ...v }), { w: q.w, x: -q.x, y: -q.y, z: -q.z });
  return { x: p.x, y: p.y, z: p.z };
};

/** How far a dump car is tipped `since` seconds into its stop: up, held, and back down, each eased. */
export function dumpAngle(since: number, P: { from: number; up: number; hold: number; down: number; angle: number }): number {
  const ease = (u: number) => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };
  return P.angle * ease((since - P.from) / P.up) * (1 - ease((since - P.from - P.up - P.hold) / P.down));
}

/** Tips a car's pose by `tip` about a hinge along its length (in its own frame): the hinge stays put, the car swings up and over it. */
export function tipAbout(car: { x: number; y: number; z: number; q: Q }, tip: number, hinge: Vec) {
  const roll = { w: Math.cos(tip / 2), x: Math.sin(tip / 2), y: 0, z: 0 };
  const moved = qrot(roll, { x: -hinge.x, y: -hinge.y, z: -hinge.z }), off = qrot(car.q, { x: hinge.x + moved.x, y: hinge.y + moved.y, z: hinge.z + moved.z });
  car.x += off.x; car.y += off.y; car.z += off.z; car.q = qmul(car.q, roll);
}

/** Moves a kinematic body to a pose, keeping its quaternion on the same side as last step's (q and -q are the same turn, but a body read as going from one to the other spins a whole turn in one step). */
function moveBody(body: RAPIER_NS.RigidBody, p: { x: number; y: number; z: number; q: Q }, jump: boolean) {
  const was = body.rotation();
  if (p.q.w * was.w + p.q.x * was.x + p.q.y * was.y + p.q.z * was.z < 0) p.q = { w: -p.q.w, x: -p.q.x, y: -p.q.y, z: -p.q.z };
  const at = { x: p.x, y: p.y, z: p.z };
  if (jump) { body.setTranslation(at, true); body.setRotation(p.q, true); }
  else { body.setNextKinematicTranslation(at); body.setNextKinematicRotation(p.q); }
}

/**
 * Solid blocks under the end of a station's marble track (its end `E`, heading `yaw`), filling the space between the underside
 * of its trough and the top of the chute's back wall (the chute's rim at `chuteY`). A marble knocked back out of the top of the
 * chute went in under the end of the track: as a thin mesh this blocker let marbles through its open top edge, so it is solid,
 * in slices that stay below the trough. Shared by the coaster's station and the railway's.
 */
function trackEndBlockers(sim: Sim, E: Vec, yaw: number, chuteY: number) {
  const R = sim.RAPIER, c = Math.cos(yaw), sn = Math.sin(yaw), rr = TROUGH_R + WALL, yb = chuteY - 0.15, N = 10, zMax = 0.6;
  const w = (x: number, y: number, z: number) => [E.x + x * c - z * sn, y, E.z + x * sn + z * c];
  for (let k = 0; k < N; k++) {
    const z0 = -zMax + (2 * zMax * k) / N, z1 = z0 + (2 * zMax) / N, zn = z0 <= 0 && z1 >= 0 ? 0 : Math.min(Math.abs(z0), Math.abs(z1));
    const top = E.y - Math.sqrt(Math.max(0, rr * rr - Math.min(zn, rr) ** 2)) - 0.005;
    if (top <= yb + 0.02) continue;
    const pts: number[] = [];
    for (const x of [-0.3, 0.015]) for (const y of [yb, top]) for (const z of [z0, z1]) pts.push(...w(x, y, z));
    sim.addFixed(R.ColliderDesc.convexHull(new Float32Array(pts))!.setFriction(grip(0.6)).setRestitution(0.1));
  }
}

/** The turn that undoes this one. */
const qinv = (q: Q): Q => ({ w: q.w, x: -q.x, y: -q.y, z: -q.z });
const qlerp = (a: Q, b: Q, u: number): Q => {
  const s = a.w * b.w + a.x * b.x + a.y * b.y + a.z * b.z < 0 ? -1 : 1;
  const q = { w: a.w + (s * b.w - a.w) * u, x: a.x + (s * b.x - a.x) * u, y: a.y + (s * b.y - a.y) * u, z: a.z + (s * b.z - a.z) * u }, l = Math.hypot(q.w, q.x, q.y, q.z) || 1;
  return { w: q.w / l, x: q.x / l, y: q.y / l, z: q.z / l };
};
export type Placed = { x: number; y: number; z: number; q: Q };

/**
 * Engines, wagons and coaster cars that have run off a gap in their line (owner, 2026-12-25: a disaster breaks only the
 * part of a line it hits). Until its middle is over the gap a vehicle runs on to its timetable; then it is let go with the
 * speed and turn it had, and falls and tumbles like any solid thing, spilling its marbles. On Rebuild it is drawn flying
 * back to its place on the line (`gather`).
 */
export class Wreck {
  private off = new Map<number, RAPIER_NS.RigidBody>();
  private from: Map<number, Placed> | null = null;
  private back = 0;
  /** How fast each vehicle off the line was going a step ago, until it has hit the ground hard. */
  private speed = new Map<number, Vec>();
  /** The vehicles that have hit the ground hard, since the drawing last took them: `at` full speed `v`. */
  private hits: { k: number; at: Placed; v: Vec }[] = [];
  /** The vehicles smashed by it: out of the race, no longer solid; the drawing shows their parts instead. */
  readonly smashed = new Set<number>();
  get size() { return this.off.size; }
  has(k: number) { return this.off.has(k); }
  /** A step: notes who has just hit the ground (not water) hard. `smash`: what does is smashed. */
  watch(sim: Sim, smash: boolean) {
    for (const [k, was] of this.speed) {
      const b = this.off.get(k)!, v = b.linvel(), p = b.translation(), jolt = Math.hypot(v.x - was.x, v.y - was.y, v.z - was.z);
      const g = (sim.tunnels?.ground(sim.terrain) ?? sim.terrain).height(p.x, p.z);
      if (jolt > 4 * sim.scale && p.y < g + 1.6 && g > sim.terrain.water) {
        const q = b.rotation();
        this.speed.delete(k); this.hits.push({ k, at: { x: p.x, y: p.y, z: p.z, q: { x: q.x, y: q.y, z: q.z, w: q.w } }, v: was });
        if (smash) { this.smashed.add(k); b.setEnabled(false); }
      } else this.speed.set(k, { x: v.x, y: v.y, z: v.z });
    }
  }
  takeHits() { const h = this.hits; if (h.length) this.hits = []; return h; }
  /** Lets vehicle `k` go: it was at `was` a step (`dt` seconds) ago and is at `now`. */
  drop(sim: Sim, k: number, body: RAPIER_NS.RigidBody, was: Placed, now: Placed, dt: number) {
    if (this.off.has(k)) return;
    this.off.set(k, body);
    const d = qmul(now.q, qinv(was.q)), s = (d.w < 0 ? -2 : 2) / dt, most = 12 * sim.scale;
    const cap = (v: Vec, m: number) => { const l = Math.hypot(v.x, v.y, v.z), f = l > m ? m / l : 1; return { x: v.x * f, y: v.y * f, z: v.z * f }; };
    body.setBodyType(sim.RAPIER.RigidBodyType.Dynamic, true);
    body.setTranslation({ x: now.x, y: now.y, z: now.z }, true); body.setRotation(now.q, true);
    body.setLinvel(cap({ x: (now.x - was.x) / dt, y: (now.y - was.y) / dt, z: (now.z - was.z) / dt }, 40 * sim.scale), true);
    body.setAngvel(cap({ x: d.x * s, y: d.y * s, z: d.z * s }, most), true);
    body.setLinearDamping(0.05); body.setAngularDamping(0.4 * sim.scale);
    body.enableCcd(true);
    const v = body.linvel(); this.speed.set(k, { x: v.x, y: v.y, z: v.z });
  }
  /** Where vehicle `k` lies now; on its way back to `home` during a Rebuild. */
  at(k: number, home: Placed): Placed {
    const b = this.off.get(k)!, f = this.from?.get(k);
    if (!f) { const p = b.translation(), q = b.rotation(); return { x: p.x, y: p.y, z: p.z, q: { x: q.x, y: q.y, z: q.z, w: q.w } }; }
    const u = this.back, e = u * u * (3 - 2 * u), far = Math.hypot(home.x - f.x, home.y - f.y, home.z - f.z);
    return { x: f.x + (home.x - f.x) * e, y: f.y + (home.y - f.y) * e + Math.sin(Math.PI * e) * Math.min(1.2, 0.3 * far), z: f.z + (home.z - f.z) * e, q: qlerp(f.q, home.q, e) };
  }
  /** Rebuild, played backward: `k` from 0 (lying there) to 1 (back on the line). Drawing only. */
  gather(k: number) {
    if (!this.from) {
      const f = new Map<number, Placed>();
      for (const [i, b] of this.off) { const p = b.translation(), q = b.rotation(); f.set(i, { x: p.x, y: p.y, z: p.z, q: { x: q.x, y: q.y, z: q.z, w: q.w } }); }
      this.from = f;
    }
    this.back = k;
  }
}

/**
 * A station's loading gate: a plate across the end of the marble track in (at `at`, heading `yaw`), as wide and tall as the
 * tube, which slides up to open and down to shut. It is a moving part of the station, so it is a kinematic body. Shared by the
 * coaster's station and the railway's.
 */
export class SlideGate {
  /**
   * The plate: half its thickness, its height, its lower edge (from the middle of the track's end) shut and open,
   * and how fast it moves (units a second on Earth). It goes down slowly and never onto a marble: it stops just above any
   * marble under it and waits for it to roll on (see `step`). So when a crowd is pouring through, it comes down behind
   * the marble passing and in front of the next. Below `pass` (the bottom of the track's end is 0.5 below its middle, a
   * marble 0.44 across) no marble fits under it.
   */
  static readonly G = { half: 0.05, tall: 1.2, shut: -0.6, open: 0.32, up: 3, down: 5, pass: -0.0605 };
  /** The lower edge of the plate, from the middle of the end of the track. */
  edge = SlideGate.G.shut;
  /** It is opening, or open. */
  open = false;
  /**
   * No marble can pass under the gate: it is low enough, or a marble is held under its edge (a crowd pushed it in as the gate
   * came down; it is wedged there, and so is everyone behind it).
   */
  barred = true;
  /** Seconds the gate has hung part way down without barring the way. */
  private hung = 0;
  readonly body: RAPIER_NS.RigidBody;
  private rot: Q;
  constructor(sim: Sim, readonly at: Vec, readonly yaw: number) {
    const R = sim.RAPIER, half = -yaw / 2;
    this.body = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
    sim.world.createCollider(R.ColliderDesc.cuboid(SlideGate.G.half, SlideGate.G.tall / 2, 0.6).setFriction(0).setFrictionCombineRule(R.CoefficientCombineRule.Min).setRestitution(0.05), this.body);
    this.rot = { w: Math.cos(half), x: 0, y: Math.sin(half), z: 0 };
    this.move(true);
  }
  /** The gate is right down. */
  get shut() { return this.edge <= SlideGate.G.shut + 1e-6; }
  move(jump: boolean) {
    const g = this.at, G = SlideGate.G, a = G.half, at = { x: g.x + Math.cos(this.yaw) * a, y: g.y + this.edge + G.tall / 2, z: g.z + Math.sin(this.yaw) * a };
    if (jump) { this.body.setTranslation(at, true); this.body.setRotation(this.rot, true); }
    else this.body.setNextKinematicTranslation(at);
  }
  /** The lowest the edge may come without touching a marble: just above the highest any marble reaches under it. */
  floor(sim: Sim): number {
    const g = this.at, ux = Math.cos(this.yaw), uz = Math.sin(this.yaw), a = 2 * SlideGate.G.half;
    let floor = -Infinity;
    for (const m of sim.marbles) {
      const p = m.body.translation(), along = (p.x - g.x) * ux + (p.z - g.z) * uz, side = (p.z - g.z) * ux - (p.x - g.x) * uz;
      if (Math.abs(side) > 0.7 || Math.abs(p.y - g.y) > 1.2) continue;
      const d = along < 0 ? -along : along > a ? along - a : 0;          // from the marble's middle to the plate
      if (d >= MR + 0.03) continue;
      floor = Math.max(floor, p.y - g.y + Math.sqrt(Math.max(0, (MR + 0.03) ** 2 - d * d)));
    }
    return floor;
  }
  /**
   * A step (`dt` seconds times `rate`, gravity's speed-up, is Earth seconds): up while `open`, otherwise down, never onto a
   * marble. `rolling`: a marble is rolling across the gate's line right now. If the gate has stopped part way down over a
   * marble that has come to rest under its edge, not quite barring the way, it lifts a little (away from the marble) so that
   * one goes on, and comes down again behind it (only while `mayLift`).
   */
  step(sim: Sim, open: boolean, dt: number, rate: number, mayLift: boolean, rolling: boolean) {
    const G = SlideGate.G;
    if (!this.open && !this.barred && !rolling && this.edge > G.shut && mayLift) this.hung += dt * rate; else this.hung = 0;
    if (this.hung > 0.6) { this.hung = 0; this.edge = Math.min(G.open, this.edge + 0.1); }
    this.open = open;
    const floor = this.floor(sim);
    if (open) this.edge = Math.min(G.open, this.edge + G.up * dt * rate);
    else if (this.edge > G.shut) {
      const lowest = Math.max(G.shut, floor);
      if (lowest < this.edge) this.edge = Math.max(lowest, this.edge - G.down * dt * rate);
    }
    this.barred = !open && (this.edge < G.pass || floor - 0.035 > this.edge);
    this.move(false);
  }
  /** Carries on from another gate. */
  adopt(old: SlideGate) { this.edge = old.edge; this.open = old.open; this.barred = old.barred; this.move(true); }
  dispose(sim: Sim) { sim.world.removeRigidBody(this.body); }
}

/**
 * A door across a loading chute: a disc `below` the chute's rim that slides out sideways (`slide`, at `speed` units a second
 * on Earth) to open. A gate at the top of a chute cannot count a crowd: marbles in single file touch, and a plate that never
 * closes on a marble cannot get between two. Marbles falling through a chute pull apart, so a door partway down closes in a
 * gap. Like the gates it never closes on a marble: it waits while one is in its way, and if one is wedged at its edge for
 * 0.5 s (and `mayReopen`) it opens fully again and lets it drop. Shared by the coaster's station and the railway's.
 */
export class ChuteDoor {
  /** How far open, 0 to 1. */
  open = 0;
  private hung = 0;
  private reopen = 0;
  readonly body: RAPIER_NS.RigidBody;
  constructor(sim: Sim, readonly c: Vec, readonly yaw: number, readonly r: number, readonly D: { thick: number; below: number; slide: number; speed: number }) {
    const R = sim.RAPIER;
    this.body = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
    sim.world.createCollider(R.ColliderDesc.cylinder(D.thick / 2, r - 0.02).setFriction(grip(0.5)).setRestitution(0.05), this.body);   // a disc just inside the chute: nothing can rest on it outside the chute
    this.move(true);
  }
  /** The height of the middle of the door's disc. */
  get y() { return this.c.y - this.D.below - this.D.thick / 2; }
  move(jump: boolean) {
    const c = this.c, D = this.D, y = this.yaw, d = this.open * D.slide;
    const at = { x: c.x - Math.sin(y) * d, y: this.y, z: c.z + Math.cos(y) * d };
    if (jump) { this.body.setTranslation(at, true); this.body.setRotation({ w: Math.cos(-y / 2), x: 0, y: Math.sin(-y / 2), z: 0 }, true); } else this.body.setNextKinematicTranslation(at);
  }
  /**
   * Moves the door a step (`dt` seconds times `rate`, gravity's speed-up, is Earth seconds): open while `want`, otherwise closed
   * unless a marble is in its way. With `ahead`, a marble falling down the chute that would land on the door before it is
   * shut is in its way too: a marble that lands on a sliding door is dragged along by it and flung. `hang`: how long it
   * waits, stopped part way, before it opens fully again (a marble resting on its edge would otherwise stay wedged there).
   */
  step(sim: Sim, want: boolean, dt: number, rate: number, mayReopen: boolean, ahead = false, hang = 0.5) {
    const D = this.D, c = this.c, band = MR - 0.05, y = this.y;   // one resting on top of the door is not in its way
    if (want || this.reopen > 0) { this.open = Math.min(1, this.open + (D.speed / D.slide) * dt * rate); if (this.open >= 1) this.reopen = 0; }
    else if (this.open > 0) {
      const left = (this.open * D.slide) / (D.speed * rate) + 0.15 / rate;   // seconds until it is shut, and 0.15 more (Earth): a marble pushed off the track can fall faster than from rest
      const inWay = sim.marbles.some(m => {
        const p = m.body.translation();
        if (Math.hypot(p.x - c.x, p.z - c.z) >= this.r + 0.15 || y - p.y >= band) return false;
        if (p.y - y < band) return true;
        if (!ahead || p.y - y > 1.5) return false;
        const h = p.y - y - D.thick / 2 - MR, v = -m.body.linvel().y;    // how far it has to fall to touch the door, and how fast it is falling
        return h <= 0 || (v + Math.sqrt(Math.max(0, v * v + 2 * sim.g * h))) / sim.g < left;
      });
      if (!inWay) { this.open = Math.max(0, this.open - (D.speed / D.slide) * dt * rate); this.hung = 0; }
      else if ((this.hung += dt * rate) > hang && mayReopen) { this.hung = 0; this.reopen = 1; }
    }
    this.move(false);
  }
  dispose(sim: Sim) { sim.world.removeRigidBody(this.body); }
}

/**
 * Trains going round a finished railway line. Every train runs the same timetable, a fixed
 * time behind the one in front: stop at the first station, run to the far one, stop, run back.
 * So trains never bunch up. One that is running closes on one that is stopped, by about the
 * distance it covers while the other waits, and drops back again when it makes its own stop.
 *
 * At the first station marbles queue in the track against a gate, over the loop's apex. It opens
 * only while a car is stopped right under it, and they roll off one by one into a funnel and the car. At the far station the car tips over its outside edge, on a
 * hinge along the bottom like a real dump car, and pours its marbles into a tray. Engines and
 * cars are solid moving bodies; marbles ride in the cars by friction alone.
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
  /** The loading gate is open. For drawing. */
  get gateOpen() { return this.gate.open; }
  /** The lower edge of the loading gate's plate, from the middle of the end of the track. For drawing. */
  get gateEdge() { return this.gate.edge; }
  /** Marbles are waiting for a train, riding one, or have just got off: the engines steam and chuff only then. */
  active = false;
  /** Seconds (on Earth) since a marble was last waiting, riding, or in the far station's tray. */
  private idle = Infinity;
  /** How far each engine has gone since its last chuff, and whether each was stopped last step. */
  private chuffGap: number[] = [];
  private wasStopped: boolean[] = [];
  private lastWhistle = -Infinity;
  private braking: boolean[] = [];
  private near = new Set<string>();
  /** Chuffs so far, per train, so the picture can puff steam with each one. */
  puffs: number[] = [];
  private legs: { at: number; dwell: number; run: number; dist: number }[];
  private bodies: { engine: RAPIER_NS.RigidBody; car: RAPIER_NS.RigidBody }[] = [];
  private gate: SlideGate;
  private door: ChuteDoor;
  /** How far open the chute's door is, 0 to 1. For drawing. */
  get doorOpen() { return this.door.open; }
  /** The train being loaded now, and the marbles that have dropped through the chute's door into its car. */
  private loading = -1;
  private through = new Set<Marble>();
  /** The car being loaded has its load, through the door or on the way to it. */
  private full = false;
  /** How many marbles have dropped through the door for the train being loaded. */
  get loaded() { return this.through.size; }
  /** Vehicles off the line at a gap (engine of train k: 2k, its wagon: 2k + 1), and which of the loop's points are gone. */
  readonly wreck = new Wreck();
  private gone: Uint8Array | null = null;
  /** The first station still stands (its gate and the chute's door are there). */
  station = true;

  constructor(readonly spec: TrainSpec, sim: Sim) {
    const R = sim.RAPIER, T = TRAIN;
    this.piece = spec.piece;
    this.loop = new Loop(spec.loop);
    const L = this.loop.length, sA = this.loop.cum[spec.stops[0]], sB = this.loop.cum[spec.stops[1]];
    const ride = (d: number) => d / T.speed + T.ramp;
    this.legs = [{ at: sA, dwell: T.dwell[0], dist: sB - sA, run: ride(sB - sA) }, { at: sB, dwell: T.dwell[1], dist: L - (sB - sA), run: ride(L - (sB - sA)) }];
    this.period = this.legs.reduce((t, l) => t + l.dwell + l.run, 0);
    // A pair of trains per so much loop, and never so many that one comes too close to the one in front:
    // a running train closes on a stopped one by what it covers while the other slows, waits and speeds up again.
    const long = T.car + T.gap + T.engine, spacing = T.clear + long + T.speed * (Math.max(...T.dwell) + T.ramp);
    const fit = Math.floor((T.speed * this.period) / (2 * spacing)), want = Math.floor(L / T.pairPer);
    this.count = 2 * Math.max(1, Math.min(fit, want));
    const H = T.hold;
    for (let k = 0; k < this.count; k++) {
      const engine = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
      sim.world.createCollider(R.ColliderDesc.cuboid(T.engine / 2, 0.3, 0.36).setTranslation(0, 0.5, 0).setFriction(grip(0.6)).setRestitution(0.1), engine);
      const car = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
      const part = (hx: number, hy: number, hz: number, x: number, y: number, z: number, f = 0.8) =>
        sim.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(grip(f)).setRestitution(0.02), car);
      const wy = H.floor + H.wall / 2;
      // The floor is 0.2 thick (its top at `floor`), and the walls are slick. A marble pressed against a grippy wall as the car
      // turned or started was driven down by the wall's friction, and sank into the floor in a corner, a little more each
      // step of the ride; there it did not roll out when the car tipped at the far station, but was carried up and over and
      // flung past the tray, or rode on round.
      part(H.halfLen + 0.05, 0.1, H.halfWide + 0.05, 0, H.floor - 0.1, 0);
      const ey = H.floor + H.end / 2;      // the ends are taller than the sides: a marble landing on a full car rolls along the row, not off its end
      part(0.03, H.end / 2, H.halfWide + 0.05, H.halfLen + 0.03, ey, 0, T.wallGrip);
      part(0.03, H.end / 2, H.halfWide + 0.05, -H.halfLen - 0.03, ey, 0, T.wallGrip);
      part(H.halfLen + 0.05, H.wall / 2, 0.03, 0, wy, H.halfWide + 0.03, T.wallGrip);
      part(H.halfLen + 0.05, H.wall / 2, 0.03, 0, wy, -H.halfWide - 0.03, T.wallGrip);
      this.bodies.push({ engine, car });
    }
    // The gate: a plate across the end of the track, the full height of the tube, so no marble can ride over it on another's
    // back. It slides down slowly and never onto a marble, so it can come down in a crowd (the coaster station's gate).
    const l = spec.loader;
    this.gate = new SlideGate(sim, l.gate, l.yaw);
    trackEndBlockers(sim, l.gate, l.yaw, l.c.y);
    this.door = new ChuteDoor(sim, l.c, l.yaw, HOPPER.r, T.door);
    this.place(true);
  }

  adopt(old: Machine) { if (old instanceof Trains) { this.tau = old.tau; this.gate.adopt(old.gate); this.door.open = old.door.open; this.door.move(true); this.through = old.through; this.loading = old.loading; this.full = old.full; this.place(true); } }
  dispose(sim: Sim) { for (const b of this.bodies) { sim.world.removeRigidBody(b.engine); sim.world.removeRigidBody(b.car); } this.bodies = []; this.shut(sim); }
  private shut(sim: Sim) { if (this.station) { this.gate.dispose(sim); this.door.dispose(sim); this.station = false; } }
  /** The timetable's place, to carry on from in a replay. */
  mark(): (m: Machine) => void { const tau = this.tau; return m => { if (m instanceof Trains) { m.tau = tau; m.place(true); } }; }
  struck(sim: Sim, broken: ReadonlySet<number>) {
    if (!this.spec.pieces.some(p => broken.has(p))) return;
    this.gone = Uint8Array.from(this.spec.pieces, p => (broken.has(p) ? 1 : 0));
    if (broken.has(this.piece)) this.shut(sim);
  }
  /** No wagon is left on the line. */
  get wrecked() { return this.wreck.size > 0 && this.bodies.every((_, k) => this.wreck.has(2 * k + 1)); }
  /** Lets go of the vehicles that have come to a gap. `was`: where they were a step ago. */
  private derail(sim: Sim, was: { engine: VehiclePose; car: VehiclePose }[], dt: number) {
    const now = this.laidPoses(), T = TRAIN;
    let any = false;
    this.bodies.forEach((b, k) => {
      const s = this.carAt(k).s;
      for (const [id, body, at, a, z] of [[2 * k, b.engine, s + T.car / 2 + T.gap + T.engine / 2, was[k].engine, now[k].engine], [2 * k + 1, b.car, s, was[k].car, now[k].car]] as const) {
        if (this.wreck.has(id) || !this.gone![this.loop.index(at)]) continue;
        this.wreck.drop(sim, id, body, a, z, dt); any = true;
      }
    });
    if (any) sim.emit({ type: 'derail', piece: this.piece });
  }


  /** How far round the loop the middle of train k's car is; whether it is stopped, at which station, and for how long so far. */
  carAt(k: number): { s: number; stopped: boolean; station: number; since: number } {
    const T = TRAIN, v = T.speed, ta = T.ramp;
    let t = (((this.tau + (k * this.period) / this.count) % this.period) + this.period) % this.period;
    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i];
      if (t < leg.dwell) return { s: leg.at, stopped: true, station: i, since: t };
      t -= leg.dwell;
      if (t < leg.run) {
        // Speed eases up as half a cosine wave, holds, and eases down the same way.
        const ramp = (u: number) => (v / 2) * (u - (ta / Math.PI) * Math.sin((Math.PI * u) / ta));
        const d = t < ta ? ramp(t) : t > leg.run - ta ? leg.dist - ramp(leg.run - t) : (v * ta) / 2 + v * (t - ta);
        return { s: leg.at + d, stopped: false, station: -1, since: 0 };
      }
      t -= leg.run;
    }
    return { s: this.legs[0].at, stopped: true, station: 0, since: 0 };
  }

  /** How far a car stopped at the far station is tipped, `since` seconds into the stop. */
  static tipAt(since: number): number { return dumpAngle(since, TRAIN.tip); }

  /** Where a vehicle whose middle is `s` along the loop sits, from the track under its two ends. */
  private pose(s: number, len: number): VehiclePose {
    const half = len / 2 - TRAIN.wheelbase, a = this.loop.at(s + half), b = this.loop.at(s - half);
    const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z, yaw = Math.atan2(dz, dx), pitch = Math.atan2(dy, Math.hypot(dx, dz));
    // Turn to the heading (about the vertical), then tip the nose up (about the vehicle's own sideways axis).
    const q = qmul({ w: Math.cos(-yaw / 2), x: 0, y: Math.sin(-yaw / 2), z: 0 }, { w: Math.cos(pitch / 2), x: 0, y: 0, z: Math.sin(pitch / 2) });
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, yaw, pitch, q };
  }

  /** Engine then car, for each train, wherever they are: on the line, or lying where they fell. */
  poses(): { engine: VehiclePose; car: VehiclePose }[] {
    const out = this.laidPoses();
    if (this.wreck.size) out.forEach((o, k) => {
      if (this.wreck.has(2 * k)) Object.assign(o.engine, this.wreck.at(2 * k, o.engine));
      if (this.wreck.has(2 * k + 1)) Object.assign(o.car, this.wreck.at(2 * k + 1, o.car));
    });
    return out;
  }
  /** Where vehicle `id` (2k: train k's engine, 2k + 1: its wagon) belongs on the line now. */
  homeOf(id: number): Placed { const p = this.laidPoses()[id >> 1]; return id & 1 ? p.car : p.engine; }
  /** Where the timetable has them. A car at the far station tips toward its right, which there is the outside of the loop. */
  private laidPoses(): { engine: VehiclePose; car: VehiclePose }[] {
    const T = TRAIN, H = T.hold, out: { engine: VehiclePose; car: VehiclePose }[] = [];
    for (let k = 0; k < this.count; k++) {
      const c = this.carAt(k), car = this.pose(c.s, T.car);
      const tip = c.station === 1 ? Trains.tipAt(c.since) : 0;
      if (tip > 0) tipAbout(car, tip, { x: 0, y: H.floor - 0.06, z: H.halfWide + 0.06 });
      out.push({ car, engine: this.pose(c.s + T.car / 2 + T.gap + T.engine / 2, T.engine) });
    }
    return out;
  }

  private place(jump: boolean) {
    const ps = this.laidPoses();
    this.bodies.forEach((b, k) => { if (!this.wreck.has(2 * k)) moveBody(b.engine, ps[k].engine, jump); if (!this.wreck.has(2 * k + 1)) moveBody(b.car, ps[k].car, jump); });
  }

  /**
   * While the line is active: a chuff each time an engine goes a little further, and a whistle as a
   * train starts to slow for a station, as it pulls out, and as two trains pass each other.
   */
  private sounds(sim: Sim, dt: number) {
    const T = TRAIN, rate = Math.sqrt(sim.g / G0);
    const whistle = (k: number) => {
      if (this.tau - this.lastWhistle < T.whistleGap) return;
      this.lastWhistle = this.tau; sim.emit({ type: 'whistle', piece: this.piece, which: k });
    };
    const poses = this.poses();
    for (let k = 0; k < this.count; k++) {
      if (this.wreck.has(2 * k)) continue;                  // off the line: no more chuffs or whistles
      const c = this.carAt(k), was = this.wasStopped[k] ?? c.stopped;
      this.wasStopped[k] = c.stopped;
      // Speed from the timetable: how far this train goes in the next moment, and whether it is slowing.
      const probe = this.tau; this.tau += 0.05; const next = this.carAt(k); this.tau = probe;
      const v = ((((next.s - c.s) % this.loop.length) + this.loop.length) % this.loop.length) / 0.05;
      const braking = !c.stopped && this.slowing(k);
      const startedBraking = braking && !this.braking[k];
      this.braking[k] = braking;
      if (!this.active) { this.chuffGap[k] = 0; continue; }
      if ((was && !c.stopped) || startedBraking) whistle(k);
      for (let j = k + 1; j < this.count; j++) {
        if (this.wreck.has(2 * j)) continue;
        const a = poses[k].engine, b = poses[j].engine, key = `${k}:${j}`, close = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < T.passing;
        if (close && !this.near.has(key)) { this.near.add(key); whistle(k); }
        if (!close) this.near.delete(key);
      }
      if (c.stopped) continue;
      this.chuffGap[k] = (this.chuffGap[k] ?? 0) + v * dt * rate;
      // An engine works hard up a hill (louder chuffs) and coasts down one (softer).
      if (this.chuffGap[k] >= T.chuff) { this.chuffGap[k] = 0; this.puffs[k] = (this.puffs[k] ?? 0) + 1; sim.emit({ type: 'chuff', piece: this.piece, which: k, strength: Math.min(1, v / T.speed) * Math.max(0.4, 1 + T.climb * Math.sin(poses[k].engine.pitch)) }); }
    }
  }

  /** Whether train k is in the slowing-down part of a run into a station. */
  private slowing(k: number): boolean {
    let t = (((this.tau + (k * this.period) / this.count) % this.period) + this.period) % this.period;
    for (const leg of this.legs) {
      if (t < leg.dwell) return false;
      t -= leg.dwell;
      if (t < leg.run) return t > leg.run - TRAIN.ramp;
      t -= leg.run;
    }
    return false;
  }

  step(sim: Sim, dt: number) {
    const was = this.gone ? this.laidPoses() : null;
    this.tau += dt * Math.sqrt(sim.g / G0);
    if (was) { this.wreck.watch(sim, true); this.derail(sim, was, dt); }
    this.place(false);
    // With no wagon left, or no station, nobody waits for one: the station's gate and door stand open and marbles run on out.
    const wrecked = this.wrecked, serving = this.station && !wrecked;
    const l = this.spec.loader, T = TRAIN, ux = Math.cos(l.yaw), uz = Math.sin(l.yaw);
    // Marbles queueing for the gate, in the funnel, or riding in a car are waiting on purpose.
    let rolling = false, busy = false, falling = 0;
    const A = this.loop.at(this.legs[0].at), B = this.loop.at(this.legs[1].at);
    for (const m of sim.marbles) {
      const p = m.body.translation();
      if (serving && m.at >= l.queue[0] && m.at <= l.queue[1]) { m.held = true; busy = true; }
      if (!m.home && Math.hypot(p.x - B.x, p.z - B.z) < RAIL.turn + RAIL.exitAhead + 0.5 && p.y < B.y + 1.5 && p.y > B.y - RAIL.dropB - 1) busy = true;   // at the far station, getting off
      const along = (p.x - l.gate.x) * ux + (p.z - l.gate.z) * uz, dx = p.x - l.c.x, dz = p.z - l.c.z;
      const v = m.body.linvel();
      if (Math.abs(along - 0.05) < MR + 0.06 && Math.abs(p.y - l.gate.y) < 0.7 && v.x * ux + v.z * uz > 0.15) rolling = true;     // rolling across the gate's line right now
      if (serving && dx * dx + dz * dz < l.rimR * l.rimR && p.y < l.c.y + 0.3) {
        if (p.y > l.c.y - HOPPER.long - 0.3) m.held = true;
        if (this.loading >= 0 && p.y < this.door.y - MR && p.y > A.y) this.through.add(m);     // has dropped through the door, into the car below
        else if (p.y >= this.door.y - MR && this.door.open > 0) falling++;                 // on its way down to the open door
      }
    }
    // Marbles in a car ride with continuous collision detection off, as in the coaster's cars: with it on, the engine held a
    // marble against the moving car's floor and walls, a little more each step, until it was sunk in a corner; when the car
    // tipped at the far station it did not roll out but was carried up and over and flung past the tray.
    for (const [k, b] of this.bodies.entries()) {
      if (this.wreck.has(2 * k + 1)) continue;             // off the line: they are on their own
      const c = b.car.translation(), r = b.car.rotation();
      for (const m of sim.marbles) {
        const p = m.body.translation(), local = qrot({ w: r.w, x: -r.x, y: -r.y, z: -r.z }, { x: p.x - c.x, y: p.y - c.y, z: p.z - c.z });
        if (Math.abs(local.x) < T.hold.halfLen + 0.1 && Math.abs(local.z) < T.hold.halfWide + 0.1 && local.y > T.hold.floor - 0.1 && local.y < T.hold.floor + 0.9) { m.held = true; m.riding = true; m.body.wakeUp(); busy = true; }
      }
    }
    this.idle = busy ? 0 : this.idle + dt * Math.sqrt(sim.g / G0);
    this.active = this.idle < T.linger;
    // The gate and the chute's door open while a car stands under the chute, until that car has its load. The door counts it:
    // the gate cannot (a crowd in single file touches, and it never comes down on a marble). Both start to shut once the
    // marbles through the door and those on their way down the chute to it make a load; the door shuts behind the last of
    // them, never onto a marble, and those the gate lets by after that wait on the door for the next car.
    let loadTime = false, doorTime = false, reopenTime = false;
    for (let k = 0; k < this.count; k++) {
      const c = this.carAt(k);
      if (c.station !== 0 || this.wreck.has(2 * k + 1)) continue;
      if (this.loading !== k) { this.loading = k; this.through = new Set(); this.full = false; }
      if (c.since > T.gate.open && c.since < T.gate.shut) loadTime = true;
      if (c.since > T.gate.open && c.since < T.gate.door) doorTime = true;
      if (c.since > T.gate.open && c.since < T.gate.reopen) reopenTime = true;
    }
    if (this.through.size + falling >= T.load) this.full = true;          // once a load is on its way, the door stays shut for this car
    const rate = Math.sqrt(sim.g / G0), doorOpen = wrecked || (doorTime && !this.full), gateOpen = wrecked || (loadTime && doorOpen);
    if (!this.station) { this.sounds(sim, dt); return; }
    if (gateOpen && !this.gate.open) for (const m of sim.marbles) if (m.at >= l.queue[0]) m.body.wakeUp();
    this.gate.step(sim, gateOpen, dt, rate, loadTime, rolling);
    this.door.step(sim, doorOpen, dt, rate, reopenTime, true, 0);
    this.sounds(sim, dt);
  }
}


type CoasterSpec = Extract<PlacedMachine, { kind: 'coaster' }>;
/** Where the coaster's train is in its cycle. */
export type CoasterPhase = 'wait' | 'out' | 'stop' | 'tip' | 'back' | 'home';

/** Timing of the coaster's loading, in Earth seconds. */
export const COASTER_LOAD = {
  train: 10,      // the train leaves once this many are aboard
  load: 4,        // the chute's door starts to close once this many have dropped through it for a car; one or two more may get in first.
                  // Once the rear car has its load (or the train has `train` aboard), the train leaves; anyone left waits for the next ride.
  open: 0.3,      // after the car stops under the chute, before the gate opens
  settle: 0.7,    // the chute empty and the gate shut this long before the train creeps on or leaves
  creep: COASTER.wait,   // to move one car length, from the first car's place under the chute to the second's
};

/**
 * The ridden coaster on one line: one train of two cars, solid kinematic bodies placed from the
 * line's timetable (see src/core/coaster.ts). The cycle is a small state machine, each phase
 * timed in Earth seconds and scaled by gravity like every other machine:
 *
 *   wait  in the station, loading. Marbles queue single file against a gate at the end of the marble track
 *         in; while a car stands under the chute beyond it, the gate lifts and they roll off into the chute, and
 *         the chute's door opens to let them drop into the tub. About four or five into the front car (`bay` 0),
 *         then the train creeps one car length and as many into the rear car (`bay` 1). A car's harness comes
 *         down before it moves on. The train leaves when the rear car has its load or ten are aboard, or when at
 *         least one is aboard and no marble is still on its way (the pile-up gate's rule, `stillComing`), with
 *         nobody falling through the chute and its door shut.
 *   out   along the timetable, from the station to the stop at the end station
 *   stop  a moment at rest; the harnesses lift, and the right-hand flaps swing down out of the way
 *   tip   both cars tip over their right-hand edges into the tray and come back up; again, while a marble is
 *         still aboard
 *   back  harnesses down, hauled backward, empty and fast, eased at both ends, to the front car's place under the chute
 *   home  only when the line was changed under a train that was out: back to the station along the track it
 *         was on, playing its timetable backward (so marbles aboard feel what they felt on the way out)
 *
 * The train only ever moves itself, its harnesses, and the station's gate and door. Marbles ride because the tub's
 * floor and walls and the harness hold them.
 */
export class Coaster implements Machine {
  readonly kind = 'coaster';
  readonly piece: number;
  /** The line as built now. */
  readonly track: CoasterTrack;
  /** The track the train is on: the line as built, except while it finishes a ride on a line that has since changed. */
  ride: CoasterTrack;
  phase: CoasterPhase = 'wait';
  /** Earth seconds into the current phase (in `wait`, since the train stopped under the chute). */
  t = 0;
  /** In `wait`: which car is under the chute (0 front, 1 rear), and seconds into the creep from one to the other (-1: not creeping). */
  bay = 0;
  creep = -1;
  /** How many tips this stop. */
  tips = 0;
  /** Marbles aboard at the last step. */
  riders = 0;
  /** Lets an empty train go round (step 2's tests of the bare cycle). Normally a train never leaves empty. */
  runEmpty = false;
  /** Where the current haul back started. */
  private from = 0;
  /** Seconds the dispatch rule (or the rule to creep on) has held without a break. */
  private ready = 0;
  /** Marbles that have gone through the gate for the car under the chute now. */
  private through = new Set<Marble>();
  private bodies: RAPIER_NS.RigidBody[] = [];
  /** Each car's harness: its body, and how far it is swung up from shut (radians). */
  private bars: (RAPIER_NS.RigidBody | null)[] = [];
  bar = [COASTER.bar.open, COASTER.bar.open];
  /** Cars off the line at a gap, and which of the track's samples are gone. */
  readonly wreck = new Wreck();
  private gone: Uint8Array | null = null;
  /** The first station still stands (its gate and the chute's door are there). */
  station = true;
  /** Whether each harness is meant to be down (it comes down only as far as the marbles let it). */
  private barWant = [false, false];
  constructor(readonly spec: CoasterSpec, sim: Sim) {
    const R = sim.RAPIER, C = COASTER.car;
    this.piece = spec.piece;
    this.track = this.ride = coasterTrack(spec.pts, spec.flags, spec.finished);
    for (let k = 0; k < 2; k++) {
      const body = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
      const part = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
        sim.world.createCollider(R.ColliderDesc.cuboid((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2).setTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).setFriction(grip(0.8)).setRestitution(0.02), body);
      const T = C.tub, th = C.thick, w = T.halfWide + th;
      part(T.x0 - th, C.seat.x1, C.floor - th, C.floor, -w, w);              // floor, under the tub and the seat
      // The walls: solid, thick at the floor and thin at the top (a flat top as thick as the floor was a shelf a marble once
      // landed on while loading and rode out on).
      for (const pts of Coaster.walls()) sim.world.createCollider(R.ColliderDesc.convexHull(new Float32Array(pts))!.setFriction(grip(0.8)).setRestitution(0.02), body);
      this.bodies.push(body);
      // The harness: two padded flaps, one hinged along the top of each side wall, which meet over the middle of the tub.
      // In a flap's own frame its hinge is the origin and it reaches toward the middle along -z, its underside at y = 0.
      for (let f = 0; f < 2; f++) {
        const bar = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased()), B = COASTER.bar, len = Coaster.barLen, x0 = C.tub.x0 + 0.005, x1 = C.tub.x1 - 0.005;
        sim.world.createCollider(R.ColliderDesc.cuboid((x1 - x0) / 2, B.thick / 2, len / 2).setTranslation((x0 + x1) / 2, B.thick / 2, -len / 2).setFriction(grip(0.5)).setRestitution(0.05), bar);
        this.bars.push(bar);
      }
    }
    // The gate: a plate across the end of the marble track in, as wide and tall as the tube, which slides up to open and
    // down to shut. It is a moving part of the station, so it is a kinematic body.
    this.gate = new SlideGate(sim, spec.gate, spec.yaw);
    trackEndBlockers(sim, spec.gate, spec.yaw, spec.chute.y);
    this.chuteDoor = new ChuteDoor(sim, spec.chute, spec.yaw, CHUTE.r, Coaster.DOOR);
    this.place(true);
  }

  /** The gate's plate (see `SlideGate`). */
  static readonly GATE = SlideGate.G;
  private gate: SlideGate;
  /** The lower edge of the gate's plate, from the middle of the end of the track. For drawing. */
  get edge() { return this.gate.edge; }
  /**
   * The tub's walls and the seat block with its cowl, as point clouds (car frame) for solid convex shapes. Each wall is `thick`
   * at the floor and only `rim` at the top, so its top is no shelf for a marble; the cowl slopes up from the front wall to the nose.
   */
  static walls(): number[][] {
    const C = COASTER.car, T = C.tub, th = C.thick, y0 = C.floor, top = C.floor + C.wall, w = T.halfWide + th, h = T.halfWide, t = C.rim, end = top + C.ends;
    const out: number[][] = [];
    // Back and front walls, the full width, thinning toward the top, and taller than the side walls except toward the
    // right-hand end, where they come down to the side wall's height: the cars tip to the right, and a step there held a marble.
    for (const [xi, xo, xt] of [[T.x0, T.x0 - th, T.x0 - t], [T.x1, T.x1 + th, T.x1 + t]]) {
      const zs = 0.2;
      out.push([xi, y0, -w, xi, y0, w, xo, y0, -w, xo, y0, w, xi, end, -w, xt, end, -w, xi, end, zs, xt, end, zs, xi, top, w, xt, top, w]);
    }
    // Side walls, between them, the same.
    for (const sz of [-1, 1]) out.push([T.x0, y0, sz * h, T.x1, y0, sz * h, T.x0, y0, sz * w, T.x1, y0, sz * w, T.x0, top, sz * h, T.x1, top, sz * h, T.x0, top, sz * (h + t), T.x1, top, sz * (h + t)]);
    // The seat block and its cowl (people sit in it; step 4 draws them), in front of the front wall.
    const x0 = T.x1 + t, x1 = C.seat.x1, xb = T.x1 + th;
    out.push([xb, y0, -w, xb, y0, w, x1, y0, -w, x1, y0, w, x0, top, -w, x0, top, w, x1, top + C.cowl, -w, x1, top + C.cowl, w]);
    return out;
  }

  /**
   * The harness flaps' hinges (car frame: on the outer top edge of each side wall; the one on the right first) and their
   * length, from the hinge to the middle of the tub. Swinging up under the chute, they stay clear of marbles waiting on its door.
   */
  static get barHinge(): Vec { const C = COASTER.car; return { x: 0, y: C.floor + C.wall, z: C.tub.halfWide + C.rim }; }
  static get barLen() { return Coaster.barHinge.z; }
  /**
   * At the End station the right-hand flaps, on the side the cars tip toward, swing on round (by `bar.flare`) to hang down
   * the outside of the car, out of the way of the marbles pouring out. 0 to 1.
   */
  flare = 0;
  /** Both harnesses are where they are meant to be: right up, or down as far as the marbles let them. */
  private barsSettled = true;

  /**
   * The chute's door: a disc across the chute, `below` its rim, that slides out sideways
   * (`slide`, at `speed` units a second on Earth) to open. It opens while a car under the chute has room and closes when
   * that car has its load; marbles that come on wait on it. The gate above cannot stop a crowd pressing behind a marble
   * that is passing under it, but marbles drop away from each other as they fall through the door, so it can close in the
   * gap. Like the gate it never closes on a marble: it waits while one is in its way.
   */
  static readonly DOOR = CHUTE_DOOR;
  private chuteDoor: ChuteDoor;
  /** How far open the door is, 0 to 1. */
  get door() { return this.chuteDoor.open; }

  /** The gate is right down. For drawing. */
  get gateShut() { return this.gate.shut; }
  /** The loading gate is open. For drawing. */
  get gateOpen() { return this.gate.open; }

  /**
   * Carries on from an old machine on the same line. If the track is unchanged, exactly. If it changed while the train
   * was in the station, it goes on loading there. If it changed while the train was out, the train finishes what it was
   * doing on the track it was on (a train with marbles aboard comes home along it rather than tipping them where the
   * tray may no longer be), and only then takes up the new line.
   */
  adopt(old: Machine) {
    if (!(old instanceof Coaster) || old.gone) return;       // after a wreck, a fresh train
    this.phase = old.phase; this.t = old.t; this.from = old.from; this.bay = old.bay; this.creep = old.creep; this.tips = old.tips;
    this.ready = old.ready; this.through = old.through; this.runEmpty = old.runEmpty; this.gate.adopt(old.gate); this.chuteDoor.open = old.door; this.chuteDoor.move(true); this.flare = old.flare; this.bar = [...old.bar]; this.barWant = [...old.barWant]; this.barsSettled = old.barsSettled;
    this.riders = old.riders;
    if (!Coaster.same(old.ride, this.track) && old.phase !== 'wait') {
      if (old.riders > 0) this.ride = old.ride;
      else {
        // Empty: hauled home along the new line from where it was.
        const b = this.track, s = Math.min(b.length - PITCH, Math.max(this.sLoad, old.s()));
        this.phase = 'back'; this.t = 0; this.from = s; this.lower(0); this.lower(1);
      }
    }
    this.place(true);
  }
  /** Two worked-out tracks are the same line. */
  static same(a: CoasterTrack, b: CoasterTrack) {
    return a === b || (a.n === b.n && a.finished === b.finished && Math.abs(a.length - b.length) < 1e-9 && a.P[3 * a.n - 3] === b.P[3 * b.n - 3] && a.P[3 * a.n - 1] === b.P[3 * b.n - 1] && a.P[3 * a.n - 2] === b.P[3 * b.n - 2]);
  }
  dispose(sim: Sim) { for (const b of this.bodies) sim.world.removeRigidBody(b); this.bodies = []; for (const b of this.bars) if (b) sim.world.removeRigidBody(b); this.bars = []; this.shut(sim); }
  private shut(sim: Sim) { if (this.station) { this.gate.dispose(sim); this.chuteDoor.dispose(sim); this.station = false; } }
  /** Where the train is in its cycle, to carry on from in a replay. */
  mark(): (m: Machine) => void {
    const { phase, t, bay, creep, tips, from, flare } = this, bar = [...this.bar], barWant = [...this.barWant], whole = this.ride === this.track && !this.wreck.size;
    return m => { if (whole && m instanceof Coaster) { Object.assign(m, { phase, t, bay, creep, tips, from, flare, bar: [...bar], barWant: [...barWant], barsSettled: false }); m.place(true); } };
  }
  struck(sim: Sim, broken: ReadonlySet<number>) {
    const pieces = this.spec.pieces;
    if (!pieces.some(p => broken.has(p))) return;
    // (Finishing a ride on a line that has since changed: it is not known which part of that went, so it all counts as gone.)
    this.gone = Coaster.same(this.ride, this.track) ? Uint8Array.from(this.track.src, i => (broken.has(pieces[i]) ? 1 : 0)) : new Uint8Array(this.ride.n).fill(1);
    if (broken.has(this.piece)) this.shut(sim);
  }
  /** Neither car is left on the line. */
  get wrecked() { return this.wreck.size === 2; }
  /** Lets go of the cars that have come to a gap, their harnesses with them. `was`: where they were a step ago. */
  private derail(sim: Sim, was: Placed[], dt: number) {
    const now = this.laidPoses(), s = this.s(), tr = this.ride, gone = this.gone!;
    let any = false;
    this.bodies.forEach((b, k) => {
      const i = Math.max(0, Math.min(gone.length - 1, Math.round((s + (k ? -1 : 1) * PITCH / 2) / tr.ds)));
      if (this.wreck.has(k) || !gone[i]) return;
      this.wreck.drop(sim, k, b, was[k], now[k], dt); any = true;
      this.barWant[k] = false; this.barsSettled = false;
      for (const j of [2 * k, 2 * k + 1]) { const bar = this.bars[j]; if (bar) sim.world.removeRigidBody(bar); this.bars[j] = null; }
    });
    if (any) sim.emit({ type: 'derail', piece: this.piece });
  }

  /** Where the train's middle waits while the front car is loaded: one car length short of where it leaves from. */
  get sLoad() { return this.ride.s0 - PITCH; }

  /** How long the haul back from `from` takes (Earth seconds), and its top speed. */
  private backLeg(from: number) {
    const B = COASTER.back, d = Math.max(0, from - this.sLoad), v = Math.min(B.speed, d / B.ramp || B.speed);
    return { d, v, dur: d > 0 ? d / v + B.ramp : 0 };
  }

  /** How long the tip takes. */
  static get tipTime() { const P = COASTER.tip; return P.from + P.up + P.hold + P.down; }

  /** Where the train's middle is along the track now. */
  s(): number {
    const tr = this.ride, ease = (u: number) => { const k = Math.min(1, Math.max(0, u)); return (1 - Math.cos(Math.PI * k)) / 2; };
    switch (this.phase) {
      case 'wait': return this.sLoad + PITCH * (this.bay + (this.creep >= 0 ? ease(this.creep / COASTER_LOAD.creep) : 0));
      case 'out': return tr.sAt(this.t);
      case 'home': return tr.sAt(this.homeDur() - this.t);
      case 'stop': case 'tip': return tr.s1;
      case 'back': {
        // Speed eases up as half a cosine wave, holds, and eases down the same way (as the railway's trains do).
        const { d, v, dur } = this.backLeg(this.from), ta = COASTER.back.ramp, t = Math.min(this.t, dur);
        if (d <= 0) return this.sLoad;
        const ramp = (u: number) => (v / 2) * (u - (ta / Math.PI) * Math.sin((Math.PI * u) / ta));
        const gone = t < ta ? ramp(t) : t > dur - ta ? d - ramp(dur - t) : (v * ta) / 2 + v * (t - ta);
        return this.from - Math.min(d, Math.max(0, gone));
      }
    }
  }
  /** Coming home on a changed line: the ride's timetable backward, from wherever the train was on it. */
  private homeDur() { return this.ride.duration; }

  /** Both cars' poses, front car first, wherever they are: on the line, or lying where they fell. Origins on the rails under the middle of each car's tub. */
  poses(): (VehiclePose & { up: Vec })[] {
    const out = this.laidPoses();
    if (this.wreck.size) {
      const home = this.fresh();
      out.forEach((o, k) => { if (this.wreck.has(k)) { Object.assign(o, this.wreck.at(k, home[k])); o.up = qrot(o.q, { x: 0, y: 1, z: 0 }); } });
    }
    return out;
  }
  /** Where a train just built stands: in the station, the front car under the chute. Wrecked cars fly back there on Rebuild. */
  private fresh(): Placed[] {
    return this.home0 ??= [0, -PITCH].map(d => { const p = this.track.carPose(this.track.s0 - PITCH / 2 + d); return { x: p.x, y: p.y, z: p.z, q: p.q }; });
  }
  private home0: Placed[] | null = null;
  /** Where the timetable has them. */
  private laidPoses(): (VehiclePose & { up: Vec })[] {
    const tr = this.ride, s = this.s(), C = COASTER.car, tip = this.phase === 'tip' ? dumpAngle(this.t, COASTER.tip) : 0;
    return [s + PITCH / 2, s - PITCH / 2].map(cs => {
      const p = tr.carPose(cs), pose = { x: p.x, y: p.y, z: p.z, q: p.q };
      if (tip > 0) tipAbout(pose, tip, { x: 0, y: C.floor - C.thick - 0.01, z: C.tub.halfWide + C.thick + 0.01 });
      return { ...pose, yaw: Math.atan2(p.fwd.z, p.fwd.x), pitch: Math.asin(Math.max(-1, Math.min(1, p.fwd.y))), up: p.up };
    });
  }

  /** Each car's harness: the car's pose, moved to the hinge and turned up by the harness's angle about the car's sideways axis. */
  barPoses(cars = this.poses()): { x: number; y: number; z: number; q: Q }[] {
    const h = Coaster.barHinge, out: { x: number; y: number; z: number; q: Q }[] = [];
    cars.forEach((c, k) => {
      for (const side of [1, -1]) {
        // The right flap swings up about +x, the left one (turned half round so it too reaches along its own -z) about -x.
        const o = qrot(c.q, { x: 0, y: h.y, z: side * h.z }), a = this.bar[k] + (side > 0 ? this.flare * COASTER.bar.flare : 0);
        const turn = side > 0 ? { w: 1, x: 0, y: 0, z: 0 } : { w: 0, x: 0, y: 1, z: 0 };
        out.push({ x: c.x + o.x, y: c.y + o.y, z: c.z + o.z, q: qmul(qmul(c.q, turn), { w: Math.cos(a / 2), x: Math.sin(a / 2), y: 0, z: 0 }) });
      }
    });
    return out;
  }

  private place(jump: boolean) {
    const ps = this.laidPoses(), bs = this.barPoses(ps);
    this.bodies.forEach((b, k) => { if (!this.wreck.has(k)) moveBody(b, ps[k], jump); });
    this.bars.forEach((b, k) => { if (b) moveBody(b, bs[k], jump); });
  }

  /**
   * Moves each harness a step toward where it is meant to be. Coming down, it stops just above the highest marble under it:
   * for each marble, the angle at which a flap's underside would touch it, seen from that flap's hinge.
   */
  private moveBars(sim: Sim, dt: number) {
    const B = COASTER.bar, h = Coaster.barHinge, len = Coaster.barLen, w = COASTER.car.tub.halfWide + COASTER.car.thick;
    let settled = true;
    this.bodies.forEach((body, k) => {
      if (!this.barWant[k]) {
        if (this.bar[k] < B.open) { this.bar[k] = Math.min(B.open, this.bar[k] + B.up * dt); settled = false; }
        return;
      }
      const c = body.translation(), r = body.rotation(), inv = { w: r.w, x: -r.x, y: -r.y, z: -r.z };
      let least = 0;
      const T = COASTER.car.tub;
      for (const m of sim.marbles) {
        if (m.home) continue;
        const p = m.body.translation(), l = qrot(inv, { x: p.x - c.x, y: p.y - c.y, z: p.z - c.z });
        if (l.x < T.x0 - MR || l.x > T.x1 + MR || l.y < COASTER.car.floor || Math.abs(l.z) > w + MR) continue;
        // Seen from each flap's hinge: how far in toward the middle, and how high.
        for (const side of [1, -1]) {
          const vin = h.z - side * l.z, vy = l.y - h.y, d = Math.hypot(vin, vy), r2 = MR + B.gap;
          if (d > len + r2 || d < 1e-6 || vin < -r2) continue;
          least = Math.max(least, Math.atan2(vy, vin) + Math.asin(Math.min(1, r2 / d)));
        }
      }
      const next = Math.max(least, this.bar[k] - B.down * dt);
      if (next < this.bar[k] - 1e-4) { this.bar[k] = next; settled = false; }
    });
    this.barsSettled = settled;
  }

  /** Which car each marble is in (0 front, 1 rear), going by where the cars' bodies are now; -1 for none. */
  aboard(sim: Sim): Map<Marble, number> {
    const C = COASTER.car, T = C.tub, out = new Map<Marble, number>();
    this.bodies.forEach((b, k) => {
      if (this.wreck.has(k)) return;                       // off the line: they are on their own
      const c = b.translation(), r = b.rotation(), inv = { w: r.w, x: -r.x, y: -r.y, z: -r.z };
      for (const m of sim.marbles) {
        if (m.home) continue;
        const p = m.body.translation(), l = qrot(inv, { x: p.x - c.x, y: p.y - c.y, z: p.z - c.z });
        if (l.x > T.x0 - 0.05 && l.x < T.x1 + 0.05 && Math.abs(l.z) < T.halfWide + 0.05 && l.y > C.floor - 0.1 && l.y < C.floor + C.wall + 0.25) out.set(m, k);
      }
    });
    return out;
  }

  /** The cycle's state now, worked out from the marbles: who is in the queue, the chute, the cars. */
  private look(sim: Sim) {
    const q = this.spec.queue, g = this.spec.gate, c = this.spec.chute, ux = Math.cos(this.spec.yaw), uz = Math.sin(this.spec.yaw), H = CHUTE;
    const aboard = this.aboard(sim), chute: Marble[] = [], queue: Marble[] = [], waiting: Marble[] = [];
    let onGate = false;
    for (const m of sim.marbles) {
      if (m.home || aboard.has(m)) continue;
      const p = m.body.translation(), along = (p.x - g.x) * ux + (p.z - g.z) * uz, dx = p.x - c.x, dz = p.z - c.z;
      // Rolling across the gate's line right now. One resting against the gate, or held under its edge, is not.
      const v = m.body.linvel(), speed = v.x * ux + v.z * uz;
      if (Math.abs(along - 0.05) < MR + 0.06 && Math.abs(p.y - g.y) < 0.7 && speed > 0.15) onGate = true;
      if (dx * dx + dz * dz < (H.r + 0.1) ** 2 && p.y < c.y - Coaster.DOOR.below && p.y > c.y - H.long - COASTER.station.under - 0.3) chute.push(m);
      else if (dx * dx + dz * dz < (H.r + 0.1) ** 2 && p.y >= c.y - Coaster.DOOR.below && p.y < c.y + 0.6) { waiting.push(m); if (m.at < 0 || m.at >= q[0]) queue.push(m); }
      else if (m.at >= q[0] && m.at <= q[1]) queue.push(m);
    }
    return { aboard, chute, queue, onGate, waiting };
  }

  /** Moves the cycle on by `dt` Earth seconds. */
  advance(dt: number, sim: Sim | null = null) {
    this.t += dt;
    const L = COASTER_LOAD, C = COASTER;
    const seen = sim ? this.look(sim) : null;
    for (let guard = 0; guard < 6; guard++) {
      const tr = this.ride;
      if (this.phase === 'wait') {
        if (this.creep >= 0) {
          this.creep += dt; dt = 0;
          if (this.creep < L.creep) return;
          this.creep = -1; this.bay = 1; this.t = 0; this.ready = 0; this.through = new Set();
          continue;
        }
        if (this.runEmpty && !seen?.aboard.size) {
          if (this.bay === 0) { this.creep = 0; this.lower(0); this.lower(1); return; }
          if (!tr.finished || !tr.ok || this.t < 0 || !this.barsSettled) return;
          this.go(); continue;
        }
        if (!seen) return;
        // Loading and the dispatch rule.
        const n = seen.aboard.size, busy = seen.chute.length > 0 || this.door > 0;
        const coming = seen.queue.length > 0 || stillComing(sim!, this.spec.queue[1] + 3, m => seen.aboard.has(m) || seen.chute.includes(m));
        const full = !this.room(seen);
        const leave = !busy && (full || (n > 0 && !coming));
        this.ready = leave ? this.ready + dt : 0; dt = 0;
        if (!leave && this.barWant[this.bay]) { this.barWant[this.bay] = false; this.barsSettled = false; }   // someone else is coming: open up again
        if (this.ready < L.settle) return;
        // The harness comes down on the car that has been loaded, and the train moves on once it is down.
        if (this.bay === 0) { if (this.lower(0) || !this.barsSettled) return; this.creep = 0; this.ready = 0; return; }
        if (!tr.finished || !tr.ok) return;          // an unfinished line keeps its riders in the station
        if (this.lower(0) || this.lower(1) || !this.barsSettled) return;
        this.go(); continue;
      } else if (this.phase === 'out') {
        if (this.t < tr.duration) return;
        this.phase = 'stop'; this.t -= tr.duration;
      } else if (this.phase === 'stop') {
        this.raise();                                // the harnesses lift, and the right-hand flaps swing down out of the way, before the cars tip
        if (this.t < C.stop || !this.barsSettled || this.flare < 1) return;
        // The line was changed while the train was out (the end station may be gone): bring the riders home instead.
        if (this.ride !== this.track && !Coaster.same(this.ride, this.track)) { this.phase = 'home'; this.t = 0; return; }
        this.phase = 'tip'; this.t = 0; this.tips = 1; return;
      } else if (this.phase === 'tip') {
        if (this.t < Coaster.tipTime) return;
        // Not empty yet: tip again.
        if (seen && seen.aboard.size && this.tips < 50) { this.t -= Coaster.tipTime; this.tips++; continue; }
        // Empty: the harnesses come down for the haul back (an open one would sweep through the chute in the station).
        if (this.flare > 0) return;
        if (this.lower(0) || this.lower(1) || !this.barsSettled) return;
        this.phase = 'back'; this.t = 0; this.from = tr.s1;
      } else if (this.phase === 'home') {
        if (this.t < this.homeDur()) return;
        this.ride = this.track; this.phase = 'wait'; this.bay = 1; this.creep = -1; this.t = 0; this.ready = 0; this.through = new Set();
        return;
      } else {
        const dur = this.backLeg(this.from).dur;
        if (this.t < dur) return;
        this.ride = this.track; this.phase = 'wait'; this.bay = 0; this.creep = -1; this.t -= dur; this.ready = 0; this.through = new Set();
        this.raise();
        return;
      }
    }
  }
  /** Asks for car k's harness to come down. True if that is new (so it has not moved yet). */
  private lower(k: number) { if (this.barWant[k]) return false; this.barWant[k] = true; this.barsSettled = false; return true; }
  private raise() { if (this.barWant[0] || this.barWant[1]) { this.barWant = [false, false]; this.barsSettled = false; } }
  /** The car under the chute can take more: the front car until `load` have gone through for it; the rear one until the train has `train` aboard, or `load` have gone into it. */
  private room(seen: { aboard: Map<Marble, number>; chute: Marble[] }) {
    const L = COASTER_LOAD;
    return this.bay === 0 ? this.through.size < L.load : seen.aboard.size + seen.chute.length < L.train && this.through.size < L.load;
  }
  private go() { this.phase = 'out'; this.t = 0; this.ready = 0; this.through = new Set(); }

  /** The station is gone, or no car is left: nobody waits for a ride. Its gate and door, if they stand, are open, and marbles run on out. */
  private unserved(sim: Sim, dt: number, rate: number) {
    const aboard = this.aboard(sim);
    this.riders = aboard.size;
    for (const m of aboard.keys()) { m.held = true; m.riding = true; m.reach = Math.max(m.reach, this.spec.queue[1]); }
    if (!this.station) return;
    this.gate.step(sim, true, dt, rate, false, false);
    this.chuteDoor.step(sim, true, dt, rate, false);
  }

  step(sim: Sim, dt: number) {
    const rate = Math.sqrt(sim.g / G0), L = COASTER_LOAD, was = this.gone ? this.laidPoses() : null;
    if (!this.wrecked) this.advance(dt * rate, sim);
    if (was) { this.wreck.watch(sim, false); this.derail(sim, was, dt); }       // its cars carry riders: they land whole
    this.moveBars(sim, dt * rate);
    const flareWant = (this.phase === 'stop' && this.barsSettled && !this.barWant[0]) || (this.phase === 'tip' && this.t < Coaster.tipTime);
    this.flare = Math.max(0, Math.min(1, this.flare + (flareWant ? 1 : -1) * 1.2 * dt * rate));
    this.place(false);
    if (!this.station || this.wrecked) { this.unserved(sim, dt, rate); return; }
    const seen = this.look(sim);
    // Everyone queueing, in the chute, or aboard is waiting on purpose. A marble aboard has gone past the gate.
    for (const m of [...seen.queue, ...seen.chute]) m.held = true;
    this.riders = seen.aboard.size;
    for (const m of seen.aboard.keys()) { m.held = true; m.riding = true; m.reach = Math.max(m.reach, this.spec.queue[1]); }
    for (const m of seen.chute) if (this.phase === 'wait' && this.creep < 0) this.through.add(m);
    // The gate lifts while a car stands under the chute and has room, until five have gone through for it. It comes down
    // slowly, and never onto a marble: it stops above one under it until it has rolled on.
    const stopped = this.phase === 'wait' && this.creep < 0 && this.t > L.open;
    const room = this.room(seen);
    // If the gate has stopped part way down over a marble that has come to rest under its edge, not quite barring the way,
    // it lifts a little (away from the marble) so that one goes on into the car, and comes down again behind it.
    const open = stopped && room && seen.queue.length > 0 && !this.barWant[this.bay];
    if (open && !this.gate.open) for (const m of seen.queue) m.body.wakeUp();
    this.gate.step(sim, open, dt, rate, this.phase === 'wait' && this.creep < 0, seen.onGate);
    // The door opens while a car stands under the chute with room, and closes when it has its load, never onto a marble.
    const want = stopped && room && seen.queue.length > 0 && !this.barWant[this.bay] && this.bar[this.bay] >= COASTER.bar.open - 1e-3;
    // A marble caught between the closing door's edge and the chute's wall stops it; after a moment the door opens again
    // and lets it drop (into the car under the chute), then closes behind it.
    this.chuteDoor.step(sim, want, dt, rate, this.phase === 'wait' && this.creep < 0);
  }
}

/**
 * The rocket. A feeder hands it one marble at a time, dropped onto a chute that runs into the cargo bay through the open
 * back hatch; the bay's floor slopes forward, so the marble rolls to the closed front hatch. Once it has settled the back
 * hatch slides up behind it, there is a countdown, and the rocket flies straight up (a kinematic body; the marble rides on
 * its floor), speeding up hard and slowing gently, so the marble is never thrown off the floor. At the top the front
 * hatch slides down and the marble rolls out onto the chute beyond. The hatch closes, the rocket comes back down, and the
 * back hatch opens for the next marble. Hatches slide inside the hull, past the floor, so they never sweep across the
 * bay. Times are Earth seconds, scaled with the square root of gravity, so the flight's pull scales with gravity too.
 */
export class Rocket implements Machine {
  readonly kind = 'rocket';
  readonly piece: number;
  static readonly COUNT = 0.9;      // seconds from the hatch shutting to lift-off (three beeps)
  static readonly SHUT = 0.35;      // seconds to slide a hatch
  static readonly SETTLE = 0.1;     // seconds a marble must have been well inside the bay before the hatch shuts behind it
  static readonly LOST = 3;         // seconds after a drop with no marble in the bay before it gives up on it
  static readonly FALL = 1.3;       // seconds to come back down (empty); the back hatch opens over the last SHUT of it
  static readonly SLIDE = ROCKET.bay.high + 0.2;   // how far a hatch slides down to open
  /** The flight up, in Earth seconds: speeding up for `t1`, then slowing for `t2`. */
  static flight() {
    const K = ROCKET, a1 = K.boost * G0, a2 = K.brake * G0, v = Math.sqrt((2 * K.rise) / (1 / a1 + 1 / a2));
    return { a1, a2, t1: v / a1, t2: v / a2 };
  }
  feed: Feeder;
  phase: 'ready' | 'load' | 'shut' | 'count' | 'rise' | 'unload' | 'close' | 'fall' | 'open' = 'ready';
  /** Height above the pad, how open each hatch is (0 shut, 1 open), seconds since the phase began (Earth time), flights made. */
  lift = 0; back = 1; front = 0; clock = 0; flights = 0;
  private still = 0;
  private settled = 0;
  private empty = 0;
  private beeps = 0;
  private body: RAPIER_NS.RigidBody;
  private hatches: RAPIER_NS.RigidBody[] = [];
  private q: Q;

  constructor(readonly spec: Extract<PlacedMachine, { kind: 'rocket' }>, sim: Sim) {
    this.piece = spec.piece; this.feed = new Feeder(spec, sim);
    const R = sim.RAPIER, B = ROCKET.bay, d = ROCKET.door, h = -spec.yaw / 2;
    this.q = { w: Math.cos(h), x: 0, y: Math.sin(h), z: 0 };
    // The bay, in the rocket's own frame (x forward, z to the right, y up; the floor's middle at the origin): a floor
    // sloping forward, side walls and a roof. All solid boxes.
    this.body = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
    const part = (hx: number, hy: number, hz: number, x: number, y: number, z: number, body: RAPIER_NS.RigidBody, tilt = 0) => {
      const c = R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(grip(0.6)).setRestitution(0.05);
      if (tilt) c.setRotation({ w: Math.cos(tilt / 2), x: 0, y: 0, z: Math.sin(tilt / 2) });
      sim.world.createCollider(c, body);
    };
    const tilt = -Math.atan(B.slope), t = 0.05;
    part(B.half + d, t, B.wide + d, t * Math.sin(tilt), -t * Math.cos(tilt), 0, this.body, tilt);
    for (const side of [-1, 1]) part(B.half + d, (B.high + 0.3) / 2, 0.04, 0, (B.high - 0.3) / 2, side * (B.wide + 0.04), this.body);
    part(B.half + d, 0.04, B.wide + 0.08, 0, B.high + 0.04, 0, this.body);
    // The hatches: a slab across each end of the bay, from below the floor to the roof when shut.
    for (let k = 0; k < 2; k++) {
      const body = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
      part(d / 2, (B.high + 0.25) / 2, B.wide + 0.08, 0, 0, 0, body);
      this.hatches.push(body);
    }
    this.place(true);
  }

  adopt(old: Machine) {
    if (!(old instanceof Rocket)) return;
    this.feed.adopt(old.feed);
    // A rebuilt rocket starts again on its pad (a marble in flight falls out of the old one's way; nothing is pinched).
    this.flights = old.flights;
    this.place(true);
  }
  dispose(sim: Sim) { this.feed.dispose(sim); sim.world.removeRigidBody(this.body); for (const b of this.hatches) sim.world.removeRigidBody(b); }

  /** A point in the rocket's frame, in the world. */
  at(x: number, y: number, z = 0): Vec {
    const s = this.spec, c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    return { x: s.pad.x + x * c - z * n, y: s.pad.y + this.lift + y, z: s.pad.z + x * n + z * c };
  }
  private place(jump: boolean) {
    const B = ROCKET.bay, d = ROCKET.door, mid = (B.high + 0.25) / 2 - 0.25;
    const put = (body: RAPIER_NS.RigidBody, p: Vec) => {
      if (jump) { body.setTranslation(p, true); body.setRotation(this.q, true); }
      else { body.setNextKinematicTranslation(p); body.setNextKinematicRotation(this.q); }
    };
    put(this.body, this.at(0, 0));
    put(this.hatches[0], this.at(-B.half - d / 2, mid - Rocket.SLIDE * this.back));
    put(this.hatches[1], this.at(B.half + d / 2, mid - Rocket.SLIDE * this.front));
  }

  /** Marbles in the bay, with where each is along it (from its middle, forward). */
  inBay(sim: Sim): { m: Marble; a: number }[] {
    const s = this.spec, B = ROCKET.bay, c = Math.cos(s.yaw), n = Math.sin(s.yaw), out: { m: Marble; a: number }[] = [];
    for (const m of sim.marbles) {
      const p = m.body.translation(), dx = p.x - s.pad.x, dz = p.z - s.pad.z, y = p.y - s.pad.y - this.lift;
      const a = dx * c + dz * n, side = -dx * n + dz * c;
      if (Math.abs(a) < B.half + 0.02 && Math.abs(side) < B.wide + 0.02 && y > -0.2 && y < B.high) out.push({ m, a });
    }
    return out;
  }

  private go(phase: Rocket['phase']) { this.phase = phase; this.clock = 0; }

  step(sim: Sim, dt: number) {
    const s = this.spec, B = ROCKET.bay, rate = Math.sqrt(sim.g / G0), slow = 1 / rate, F = Rocket.flight();
    for (const m of sim.marbles) if (m.at >= 0 && m.at < s.out && sim.pieceOf(m.at) === s.piece) m.held = true;    // queueing is not being stuck
    const ready = this.feed.update(sim, dt), bay = this.inBay(sim);
    for (const { m } of bay) m.held = true;
    this.clock += dt * rate;
    const slide = (dt * rate) / Rocket.SHUT;
    switch (this.phase) {
      case 'ready':
        this.settled = ready ? this.settled + dt : 0;
        if (bay.length) { this.go('load'); this.still = 0; }
        else if (ready && this.settled > 0.08 * slow) { this.feed.drop(ready); this.settled = 0; this.go('load'); this.still = 0; }
        break;
      case 'load': {
        // In, and past the back hatch's way. It need not have stopped rolling: the hatch slides up behind it.
        const clear = bay.length > 0 && bay.every(({ a }) => a > -B.half + MR + 0.12);
        this.still = clear ? this.still + dt * rate : 0;
        if (this.still > Rocket.SETTLE) { this.go('shut'); sim.emit({ type: 'hatch', piece: this.piece }); }
        else if (!bay.length && this.clock > Rocket.LOST) this.go('ready');
        break;
      }
      case 'shut':
        // The hatch never closes on a marble: it waits while one is in its way.
        if (!bay.some(({ a }) => a < -B.half + MR + 0.04)) this.back = Math.max(0, this.back - slide);
        if (this.back === 0) { this.go('count'); this.beeps = 0; }
        break;
      case 'count':
        if (this.clock >= this.beeps * (Rocket.COUNT / 3) && this.beeps < 3) { sim.emit({ type: 'countdown', piece: this.piece, which: 3 - this.beeps }); this.beeps++; }
        if (this.clock > Rocket.COUNT) { this.go('rise'); this.flights++; sim.emit({ type: 'launch', piece: this.piece }); }
        break;
      case 'rise': {
        const t = this.clock, T = F.t1 + F.t2;
        this.lift = t < F.t1 ? (F.a1 * t * t) / 2 : t < T ? ROCKET.rise - (F.a2 * (T - t) * (T - t)) / 2 : ROCKET.rise;
        // A marble on a fast kinematic floor with continuous collision detection on is held back by up to a step's travel (the coaster's lesson).
        for (const { m } of bay) m.riding = true;
        if (t >= T) { this.lift = ROCKET.rise; this.go('unload'); this.empty = 0; sim.emit({ type: 'hatch', piece: this.piece }); }
        break;
      }
      case 'unload':
        this.front = Math.min(1, this.front + slide);
        this.empty = bay.length ? 0 : this.empty + dt * rate;
        if (this.front === 1 && this.empty > 0.1) this.go('close');
        break;
      case 'close':
        if (bay.some(({ a }) => a > B.half - MR - 0.04)) { this.front = Math.min(1, this.front + slide); this.go('unload'); break; }
        this.front = Math.max(0, this.front - slide);
        if (this.front === 0) this.go('fall');
        break;
      case 'fall': {
        const u = Math.min(1, this.clock / Rocket.FALL);
        this.lift = (ROCKET.rise * (1 + Math.cos(Math.PI * u))) / 2;
        if (this.clock > Rocket.FALL - Rocket.SHUT) this.back = Math.min(1, this.back + slide);
        if (u >= 1) { this.lift = 0; this.go('open'); sim.emit({ type: 'land', piece: this.piece }); }
        break;
      }
      case 'open':
        this.back = Math.min(1, this.back + slide);
        if (this.back === 1) this.go('ready');
        break;
    }
    this.place(false);
  }
}

/**
 * The claw crane. A feeder drops one marble at a time into the pit; it rolls down to the hole in the middle and settles
 * on its rim. The claw waits parked over the prize funnel. Once the marble is still, it sets off along the rails as if
 * someone were steering it with the joystick: one rail at a time, slowly, overshooting a little and nudging back, then
 * down slowly with its three fingers open, and it closes them: the hooks at their tips meet under the marble and lift
 * it off the rim, so it rests on the hooks, caged by the fingers, with room above it under the head. It rises and goes
 * back the same way to the funnel and opens. Like an arcade claw it is not very good at this: a bit under half its grabs
 * fail (never three running), either sagging open at the top of the lift or letting go over the pit on the way, and the
 * marble drops back in. If the claw comes up empty for any other reason, it simply tries again. The head is a kinematic
 * body, and so is each finger. Times are Earth seconds, scaled with the square root of gravity.
 */
export class Claw implements Machine {
  readonly kind = 'claw';
  readonly piece: number;
  static readonly SPEED = 1.0;      // along a rail, a second
  static readonly NUDGE = 0.2;      // seconds' pause between one joystick move and the next
  static readonly DOWN = 1.1;       // seconds to go down to a marble
  static readonly OPEN = 0.35;      // seconds to open the fingers at the top before going down
  static readonly CLOSE = 0.45;     // seconds to close the fingers (and to open them over the funnel)
  static readonly UP = 0.8;         // seconds to rise with it
  static readonly SAG = 0.55;       // seconds for a weak grip to sag open at the top and close again
  static readonly SETTLE = 0.3;     // seconds a marble must have been still, or settled in the hole, before the claw goes for it
  static readonly MISS = 0.35;      // the chance that a grab fails
  static readonly FINGERS = 3;
  /** Hook height below the head when closed (the head's origin is the middle of its underside), and the hook's top. */
  static readonly HINGE = 0.02;
  feed: Feeder;
  phase: 'home' | 'seek' | 'down' | 'close' | 'up' | 'sag' | 'carry' | 'open' = 'home';
  /** The head (its underside's middle), how far the fingers are open (0 shut, 1 open), seconds since the phase began (Earth time). */
  head: Vec; open = 0; clock = 0;
  /** Grabs tried, marbles won, grabs that failed. */
  tries = 0; won = 0; slips = 0;
  private from: Vec; private to: Vec;
  private legs: Vec[] = [];
  private still = 0;
  private fate: 'win' | 'sag' | 'slip' = 'win';
  private fails = 0;                // failed grabs running
  private slipAt = -1;              // the clock when a slip began on the way over, or -1
  private carrying = false;
  private dropped = false;
  private bodyHead: RAPIER_NS.RigidBody;
  private fingers: RAPIER_NS.RigidBody[] = [];

  constructor(readonly spec: Extract<PlacedMachine, { kind: 'claw' }>, sim: Sim) {
    this.piece = spec.piece; this.feed = new Feeder(spec, sim);
    const R = sim.RAPIER, F = CLAW.finger;
    this.head = this.parked(); this.from = { ...this.head }; this.to = { ...this.head };
    this.bodyHead = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
    sim.world.createCollider(R.ColliderDesc.cylinder(0.08, F.at + 0.06).setTranslation(0, 0.08, 0).setFriction(grip(0.4)).setRestitution(0.05), this.bodyHead);
    // A finger, in its own frame: x out from the claw's axis, y up, z along its hinge. A shaft hanging from the hinge,
    // and a hook at its foot pointing in.
    for (let k = 0; k < Claw.FINGERS; k++) {
      const body = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
      const part = (hx: number, hy: number, hz: number, x: number, y: number) =>
        sim.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, 0).setFriction(grip(0.5)).setRestitution(0.05), body);
      part(0.025, F.len / 2, 0.05, 0, -F.len / 2);
      part(F.hook / 2 + 0.01, 0.025, 0.05, -F.hook / 2 + 0.02, -F.len + 0.025);
      this.fingers.push(body);
    }
    this.place(true);
  }

  adopt(old: Machine) {
    if (!(old instanceof Claw)) return;
    this.feed.adopt(old.feed);
    // A rebuilt claw starts again parked over the funnel (anything it held drops back into the pit).
    Object.assign(this, { tries: old.tries, won: old.won, slips: old.slips });
    this.place(true);
  }
  dispose(sim: Sim) { this.feed.dispose(sim); sim.world.removeRigidBody(this.bodyHead); for (const b of this.fingers) sim.world.removeRigidBody(b); }

  /** Where the claw waits: over the prize funnel, at the top. */
  parked(): Vec { return { ...this.spec.prize, y: this.spec.top }; }

  /** A spot in the cabinet's frame (`a` along the piece from the hole's middle, `side` across it), in the world at the top. */
  private spot(a: number, side: number): Vec {
    const s = this.spec, c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    return { x: s.hole.x + a * c - side * n, y: s.top, z: s.hole.z + a * n + side * c };
  }
  /** A point in the world, in the cabinet's frame. */
  local(p: Vec) {
    const s = this.spec, c = Math.cos(s.yaw), n = Math.sin(s.yaw), dx = p.x - s.hole.x, dz = p.z - s.hole.z;
    return { a: dx * c + dz * n, side: -dx * n + dz * c };
  }

  /** How far a finger is swung out: `open` from 0 (shut) to 1, in radians. */
  angle(open = this.open) { return CLAW.finger.open * open; }

  /** Finger k's hinge, and its turn: about the vertical to face out along its spoke, then about its hinge. */
  finger(k: number): { at: Vec; q: Q; phi: number } {
    const phi = (k / Claw.FINGERS) * 2 * Math.PI + Math.PI / 2, F = CLAW.finger, a = this.angle();
    const yq = { w: Math.cos(-phi / 2), x: 0, y: Math.sin(-phi / 2), z: 0 }, zq = { w: Math.cos(a / 2), x: 0, y: 0, z: Math.sin(a / 2) };
    return { at: { x: this.head.x + Math.cos(phi) * F.at, y: this.head.y - Claw.HINGE, z: this.head.z + Math.sin(phi) * F.at }, q: qmul(yq, zq), phi };
  }

  private place(jump: boolean) {
    moveBody(this.bodyHead, { ...this.head, q: { w: 1, x: 0, y: 0, z: 0 } }, jump);
    this.fingers.forEach((b, k) => { const f = this.finger(k); moveBody(b, { ...f.at, q: f.q }, jump); });
  }

  /** Where the head goes to take a marble whose middle is at p: over it, low enough that the closed hooks' tops meet the marble well below its middle. */
  static grabAt(p: Vec): Vec { const F = CLAW.finger; return { x: p.x, y: p.y - MR + F.below + F.len - 0.05 + Claw.HINGE, z: p.z }; }

  /** Marbles in the claw: between the fingers, under the head. */
  held(sim: Sim): Marble[] {
    return sim.marbles.filter(m => {
      const p = m.body.translation(), h = this.head;
      return Math.hypot(p.x - h.x, p.z - h.z) < CLAW.finger.at && p.y < h.y && p.y > h.y - Claw.HINGE - CLAW.finger.len - 0.05;
    });
  }

  /** Marbles lying in the pit (not in the claw), with the stillest first. */
  inPit(sim: Sim, holding: Marble[]): Marble[] {
    const s = this.spec, H = CLAW.cab;
    return sim.marbles.filter(m => {
      if (holding.includes(m)) return false;
      const p = m.body.translation(), { a, side } = this.local(p);
      return a > -H.back && a < H.part && Math.abs(side) < H.half && p.y < s.hole.y + 0.5 && p.y > s.hole.y - 0.5;
    });
  }

  /** A number from 0 to 1 that stays the same for this claw's nth grab (so a run plays the same every time). */
  private luck(n: number) { const x = Math.sin(this.piece * 12.9898 + this.tries * 78.233 + n * 37.719) * 43758.5453; return x - Math.floor(x); }

  private go(phase: Claw['phase'], to?: Vec) { this.phase = phase; this.clock = 0; this.from = { ...this.head }; if (to) this.to = to; }

  /** Set off along `legs`, one rail at a time. */
  private travel(sim: Sim, phase: 'seek' | 'carry', legs: Vec[]) {
    this.legs = legs.filter((p, k) => Math.hypot(p.x - (k ? legs[k - 1] : this.head).x, p.z - (k ? legs[k - 1] : this.head).z) > 0.02);
    this.go(phase, this.legs[0] ?? this.head);
    this.whirr(sim);
  }
  private legTime() { return Math.max(0.3, Math.hypot(this.to.x - this.from.x, this.to.z - this.from.z) / Claw.SPEED); }
  private whirr(sim: Sim) { if (this.legs.length) sim.emit({ type: 'whirr', piece: this.piece, which: 0, strength: this.legTime() }); }

  step(sim: Sim, dt: number) {
    const s = this.spec, rate = Math.sqrt(sim.g / G0);
    for (const m of sim.marbles) if (m.at >= 0 && m.at < s.out && sim.pieceOf(m.at) === s.piece) m.held = true;    // queueing is not being stuck
    const holding = this.held(sim), pit = this.inPit(sim, holding);
    for (const m of holding) m.held = true;
    for (const m of pit) m.held = true;
    // The feeder lets the next marble go once the last is in the funnel, or on its way up in a grip that will hold.
    const ready = this.feed.update(sim, dt);
    const past = (this.phase === 'up' || this.phase === 'carry') && this.fate === 'win' && holding.length > 0;
    const clear = !pit.length && (this.phase === 'open' || this.phase === 'home' || past) && !this.dropped;
    if (ready && clear) { this.feed.drop(ready); this.dropped = true; }
    this.clock += dt * rate;
    const ease = (u: number) => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };
    const move = (T: number, t0 = 0) => {
      const u = ease((this.clock - t0) / T), f = this.from, t = this.to;
      this.head = { x: f.x + (t.x - f.x) * u, y: f.y + (t.y - f.y) * u, z: f.z + (t.z - f.z) * u };
      return this.clock >= t0 + T;
    };
    // One rail move after another, with a pause between, as a hand on the joystick would; true once the last is done.
    const legs = () => {
      if (!this.legs.length) return true;
      move(this.legTime());
      if (this.clock < this.legTime() + Claw.NUDGE) return false;
      this.legs.shift();
      if (!this.legs.length) return true;
      this.go(this.phase, this.legs[0]); this.whirr(sim);
      return false;
    };
    switch (this.phase) {
      case 'home': {
        this.open = Math.max(0, this.open - (dt * rate) / Claw.CLOSE);
        if (!pit.length) { this.still = 0; break; }
        this.dropped = false;
        // Go for a marble once it has stopped, or once it is rattling about in the hole (the hooks centre it).
        const target = pit[0], p = target.body.translation(), v = target.body.linvel(), sp = Math.hypot(v.x, v.y, v.z) / rate;
        const inHole = Math.hypot(p.x - s.hole.x, p.z - s.hole.z) < 0.06 && p.y < s.hole.y + MR;
        this.still = sp < 0.14 || (inHole && sp < 0.4) ? this.still + dt * rate : 0;
        if (this.still > Claw.SETTLE) {
          // Over it (over the hole, nearly always: that is where marbles settle) along one rail and then the other,
          // overshooting a little and nudging back, as a child at the joystick would.
          this.to = inHole ? { ...s.hole, y: s.hole.y + Math.sqrt(MR * MR - CLAW.pit.hole * CLAW.pit.hole) } : { x: p.x, y: p.y, z: p.z };
          const grab = Claw.grabAt(this.to), { a, side } = this.local(grab), clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
          const overA = clamp(a + (this.luck(1) - 0.3) * 0.45, -0.4, 0.5), overS = clamp(side + (this.luck(2) - 0.5) * 0.6, -0.35, 0.35);
          const path = [this.spot(overA, this.local(this.head).side), this.spot(overA, overS)];
          if (this.luck(3) < 0.6) path.push(this.spot(a, overS)); else path.push(this.spot(overA, side));
          path.push(this.spot(a, side));
          this.downTo = grab; this.aims = 0;
          this.travel(sim, 'seek', path);
        }
        break;
      }
      case 'seek':
        if (legs()) {
          // Where is the marble now? If it has rolled on (to the hole, mostly), steer after it: along, then across.
          const p = pit[0]?.body.translation();
          if (p && this.aims < 3) {
            const inHole = Math.hypot(p.x - s.hole.x, p.z - s.hole.z) < 0.06;
            const at = Claw.grabAt(inHole ? { ...s.hole, y: s.hole.y + Math.sqrt(MR * MR - CLAW.pit.hole * CLAW.pit.hole) } : { x: p.x, y: p.y, z: p.z });
            if (Math.hypot(at.x - this.downTo.x, at.z - this.downTo.z) > 0.04) {
              const now = this.local(this.head), l = this.local(at);
              this.aims++; this.downTo = at; this.travel(sim, 'seek', [this.spot(l.a, now.side), this.spot(l.a, l.side)]);
              break;
            }
          }
          this.go('down', this.downTo); this.tries++;
          sim.emit({ type: 'whirr', piece: this.piece, which: 1, strength: Claw.DOWN });
        }
        break;
      case 'down':
        // Open at the top, then down slowly.
        this.open = ease(this.clock / Claw.OPEN);
        if (this.clock > Claw.OPEN && move(Claw.DOWN, Claw.OPEN)) this.go('close');
        break;
      case 'close':
        this.open = 1 - ease(this.clock / Claw.CLOSE);
        if (this.clock >= Claw.CLOSE) {
          this.open = 0; this.go('up', { ...this.head, y: s.top }); sim.emit({ type: 'grab', piece: this.piece });
          sim.emit({ type: 'whirr', piece: this.piece, which: 1, strength: Claw.UP });
          // Whether this grab will hold. Never three failures running.
          const r = this.luck(0), fail = this.fails < 2 && r < Claw.MISS;
          this.fate = !fail ? 'win' : r < Claw.MISS / 2 ? 'sag' : 'slip';
        }
        break;
      case 'up':
        for (const m of holding) m.riding = true;
        if (move(Claw.UP)) {
          this.carrying = holding.length > 0;
          if (this.carrying && this.fate === 'sag') { this.go('sag'); this.fail(sim); break; }
          this.goHome(sim);
        }
        break;
      case 'sag':
        // The grip is too weak: the fingers sag open and the marble drops back into the pit.
        for (const m of holding) m.riding = true;
        this.open = Math.sin(Math.PI * Math.min(1, this.clock / Claw.SAG));
        if (this.clock >= Claw.SAG) { this.open = 0; this.goHome(sim); }
        break;
      case 'carry': {
        for (const m of holding) m.riding = true;
        const done = legs();
        // A slip: a little way along, still over the pit, the fingers loosen and the marble drops back in.
        if (this.carrying && this.fate === 'slip' && this.slipAt < 0 && this.local(this.head).a > this.slipFrom) {
          this.slipAt = this.clock; this.fail(sim);
        }
        if (this.slipAt >= 0) {
          const k = (this.clock - this.slipAt) / 0.45;
          this.open = k < 1 ? Math.sin(Math.PI * k) : 0;
          if (k >= 1) this.slipAt = -2;
        }
        if (done) { this.slipAt = -1; this.go('open'); }
        break;
      }
      case 'open':
        this.open = ease(this.clock / Claw.CLOSE);
        if (this.carrying && !holding.length) { this.carrying = false; this.fails = 0; this.won++; sim.emit({ type: 'prize', piece: this.piece }); }
        if (this.clock >= Claw.CLOSE && !holding.length) this.go('home');
        break;
    }
    this.place(false);
  }

  private downTo: Vec = { x: 0, y: 0, z: 0 };
  private aims = 0;
  private slipFrom = 0;
  private fail(sim: Sim) { this.carrying = false; this.fails++; this.slips++; sim.emit({ type: 'slip', piece: this.piece }); }
  /** Back to the funnel at the top: across to the middle rail, then along. */
  private goHome(sim: Sim) {
    const { a } = this.local(this.head), home = this.local(this.parked());
    this.slipFrom = Math.min(a + 0.1, 0.2);
    this.slipAt = -1;
    this.travel(sim, 'carry', [this.spot(a, home.side), this.spot(home.a, home.side)]);
  }
}

export function buildMachine(spec: PlacedMachine, sim: Sim): Machine {
  switch (spec.kind) {
    case 'toilet': return new Toilet(spec, sim);
    case 'drums': return new Drums(spec, sim);
    case 'trampoline': return new Trampoline(spec, sim);
    case 'gumball': return new Gumball(spec, sim);
    case 'tornado': return new Tornado(spec, sim);
    case 'frog': return new Frog(spec, sim);
    case 'pegs': return new Pegs(spec, sim);
    case 'pileup': return new Pileup(spec, sim);
    case 'dominoes': return new Dominoes(spec, sim);
    case 'pinball': return new Pinball(spec, sim);
    case 'volcano': return new Volcano(spec, sim);
    case 'well': return new Well(spec, sim);
    case 'hole': return new Hole(spec, sim);
    case 'trebuchet': return new Trebuchet(spec, sim);
    case 'jack': return new Jack(spec, sim);
    case 'susan': return new Susan(spec, sim);
    case 'rocket': return new Rocket(spec, sim);
    case 'claw': return new Claw(spec, sim);
    case 'gate': return new Gate(spec, sim);
    case 'wheel': return new Wheel(spec, sim);
    case 'gondola': return new Gondola(spec, sim);
    case 'duck': return new Duck(spec, sim);
    case 'train': return new Trains(spec, sim);
    case 'coaster': return new Coaster(spec, sim);
  }
}
