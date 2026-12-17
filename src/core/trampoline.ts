import type * as RAPIER_NS from '@dimforge/rapier3d-compat';
import type { Sim, Marble } from './sim';
import type { Machine } from './machines';
import { Feeder } from './machines';
import type { PlacedMachine } from './run';
import { MR, G0 } from './constants';
import { TRAMP } from './pieces';
import { BOUNCE } from './sim';

type TrampSpec = Extract<PlacedMachine, { kind: 'trampoline' }>;

/**
 * A backyard trampoline. A feeder drops one marble at a time onto the middle of a round, springy mat inside a safety net.
 * Dropped from rest, it bounces straight up and down on the spot, a little lower each time. After TRAMP.bounces bounces, as it
 * comes down again, the mat leans forward and springs up hard: the marble is thrown high over the front of the net and lands
 * in a basket. The mat is a solid moving body, so the throw is the physics engine's bounce off it; nothing moves the marble.
 * A marble that ever comes to rest on the mat, or wanders, is thrown the same way the next time it comes down.
 */
export class Trampoline implements Machine {
  readonly kind = 'trampoline';
  readonly piece: number;
  feed: Feeder;
  /** The mat's state: still, springing up, holding at the top, settling back. `clock`: seconds (on Earth) into it. */
  phase: 'rest' | 'up' | 'hold' | 'back' = 'rest';
  clock = 0;
  /** How far the mat is up its stroke (0..1) and leaning (0..1). For the picture. */
  lift = 0; lean = 0;
  /** When it last bounced a marble (simulation clock), and how hard (0..1). For the picture. Throws so far (for tests). */
  hitAt = -10; hitStrength = 0; throws = 0;
  static readonly HOLD = 0.12;      // seconds at the top of the stroke
  static readonly BACK = 0.5;       // seconds to settle back
  private mat: RAPIER_NS.RigidBody;
  private settled = 0;
  private current: Marble | null = null;
  private bounces = new Map<Marble, number>();
  private falling = new Map<Marble, number>();
  private still = new Map<Marble, number>();
  private readonly f: { x: number; z: number };
  private readonly across: { x: number; z: number };

  constructor(readonly spec: TrampSpec, sim: Sim) {
    const R = sim.RAPIER, c = spec.mat, T = TRAMP;
    this.piece = spec.piece; this.feed = new Feeder(spec, sim, true);      // with the rare-jam fixes (see Feeder)
    this.f = { x: Math.cos(spec.yaw), z: Math.sin(spec.yaw) }; this.across = { x: -this.f.z, z: this.f.x };
    // The mat: a springy, slippery disc whose top is the body's origin.
    this.mat = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(c.x, c.y, c.z));
    sim.world.createCollider(R.ColliderDesc.cylinder(0.1, spec.r).setTranslation(0, -0.1, 0)
      .setRestitution(BOUNCE).setRestitutionCombineRule(R.CoefficientCombineRule.Max).setFriction(0).setFrictionCombineRule(R.CoefficientCombineRule.Min), this.mat);
    // The safety net: a ring of thin upright panels just outside the mat, from below its edge to `net` above it.
    const N = 32, ring = spec.r + 0.06, half = (Math.PI * ring) / N + 0.01, lo = -0.7, hi = spec.net;
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2, x = c.x + Math.cos(a) * ring, z = c.z + Math.sin(a) * ring, h = -a / 2;
      sim.addFixed(R.ColliderDesc.cuboid(0.03, (hi - lo) / 2, half).setTranslation(x, c.y + (hi + lo) / 2, z)
        .setRotation({ w: Math.cos(h), x: 0, y: Math.sin(h), z: 0 }).setFriction(0.2).setRestitution(0.3));
    }
    // A floor under the mat, inside the net: the mat never leaves a gap a marble could fall through.
    sim.addFixed(R.ColliderDesc.cylinder(0.1, spec.r + 0.05).setTranslation(c.x, c.y - T.stroke - 0.9, c.z).setFriction(0.3).setRestitution(0.2));
  }

  adopt(old: Machine) { if (old instanceof Trampoline) this.feed.adopt(old.feed); }
  dispose(sim: Sim) { this.feed.dispose(sim); sim.world.removeRigidBody(this.mat); }

  /** Whether a point is over the mat, inside the net (and not up at the feeder). */
  private over(p: { x: number; y: number; z: number }) {
    const c = this.spec.mat;
    return Math.hypot(p.x - c.x, p.z - c.z) < this.spec.r + 0.1 && p.y > c.y - 1 && p.y < this.spec.floorY - 0.15;
  }

  /** Puts the mat where the stroke says: up its leaning line by `lift` of the stroke, leaning by `lean` of the tilt. */
  private place(jump: boolean) {
    const c = this.spec.mat, T = TRAMP, th = -T.tilt * this.lean, n = { x: this.f.x * Math.sin(T.tilt), y: Math.cos(T.tilt), z: this.f.z * Math.sin(T.tilt) };
    const d = T.stroke * this.lift, at = { x: c.x + n.x * d, y: c.y + n.y * d, z: c.z + n.z * d };
    const s = Math.sin(th / 2), q = { w: Math.cos(th / 2), x: this.across.x * s, y: 0, z: this.across.z * s };
    if (jump) { this.mat.setTranslation(at, true); this.mat.setRotation(q, true); }
    else { this.mat.setNextKinematicTranslation(at); this.mat.setNextKinematicRotation(q); }
  }

  step(sim: Sim, dt: number) {
    const s = this.spec, T = TRAMP, slow = Math.sqrt(G0 / sim.g), rate = sim.scale, c = s.mat;
    for (const m of sim.marbles) if (m.at >= 0 && m.at < s.out && sim.pieceOf(m.at) === s.piece && !this.over(m.body.translation())) m.held = true;    // queueing is not being stuck
    // Watch the marbles on the mat: count their bounces, and spring the mat for one that is due.
    let due = false;
    for (const m of sim.marbles) {
      const p = m.body.translation(), v = m.body.linvel();
      if (!this.over(p)) { this.falling.delete(m); this.still.delete(m); if (m !== this.current) this.bounces.delete(m); continue; }
      const was = this.falling.get(m) ?? 0, gap = p.y - MR - (c.y + T.stroke * this.lift * Math.cos(T.tilt));
      if (was < -0.4 * rate && v.y > 0 && gap < 0.3) {
        const n = (this.bounces.get(m) ?? 0) + 1;
        this.bounces.set(m, n);
        if (this.phase === 'rest') { this.hitAt = sim.clock; this.hitStrength = Math.min(1, -was / (6 * rate)); sim.emit({ type: 'boing', piece: this.piece, which: n - 1, strength: this.hitStrength }); }
      }
      this.falling.set(m, v.y);
      const sp = Math.hypot(v.x, v.y, v.z);
      this.still.set(m, sp < 0.3 * rate && gap < 0.2 ? (this.still.get(m) ?? 0) + dt * rate : 0);
      if (this.phase === 'rest' && ((this.bounces.get(m) ?? 0) >= T.bounces && v.y < 0 && gap < T.trigger) || (this.still.get(m) ?? 0) > 0.3) due = true;
    }
    for (const m of [...this.falling.keys()]) if (!sim.marbles.includes(m)) { this.falling.delete(m); this.still.delete(m); this.bounces.delete(m); }
    // The mat's stroke: straight up its leaning line at full speed, a moment at the top, then gently back.
    const stroke = T.stroke / T.speed;
    if (this.phase === 'rest' && due) {
      this.phase = 'up'; this.clock = 0; this.lean = 1; this.place(true);      // it leans at once (the marble is still just above it)
      this.throws++; this.hitAt = sim.clock; this.hitStrength = 1;
      sim.emit({ type: 'boing', piece: this.piece, which: T.bounces, strength: 1 });
      this.current = null;            // the next may drop as soon as the mat is back (this one is on its way up and out)
    }
    if (this.phase !== 'rest') {
      this.clock += dt * rate;
      if (this.phase === 'up') { this.lift = Math.min(1, this.clock / stroke); if (this.clock >= stroke) { this.phase = 'hold'; this.clock = 0; } }
      else if (this.phase === 'hold') { if (this.clock >= Trampoline.HOLD) { this.phase = 'back'; this.clock = 0; } }
      else {
        const u = Math.min(1, this.clock / Trampoline.BACK), k = 1 - u * u * (3 - 2 * u);
        this.lift = k; this.lean = k;
        if (u >= 1) { this.phase = 'rest'; this.clock = 0; this.lift = 0; this.lean = 0; for (const m of [...this.bounces.keys()]) if (m !== this.current) this.bounces.delete(m); }
      }
      this.place(false);
    }
    // The marble on its way is done with once it has left the net behind.
    if (this.current && (!sim.marbles.includes(this.current) || (!this.over(this.current.body.translation()) && this.current.body.translation().y < s.floorY - 0.15))) { this.bounces.delete(this.current); this.current = null; }
    // Let the next one go once the mat is still and empty.
    const m = this.feed.update(sim, dt);
    this.settled = m ? this.settled + dt : 0;
    const empty = this.phase === 'rest' && !this.current && !sim.marbles.some(o => this.over(o.body.translation()));
    if (m && empty && this.settled > 0.08 * slow) { this.feed.drop(m); this.current = m; this.bounces.set(m, 0); this.settled = 0; }
  }
}
