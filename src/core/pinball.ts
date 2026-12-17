import type RAPIER_NS from '@dimforge/rapier3d-compat';
import type { Sim, Marble } from './sim';
import type { Machine } from './machines';
import type { PlacedMachine } from './run';
import type { Vec } from './pieces';
import { PINBALL, flipperRest, pinballSides } from './pieces';
import { MR } from './constants';

type PinballSpec = Extract<PlacedMachine, { kind: 'pinball' }>;

/** A quaternion turning `a` radians about the unit axis (x, y, z). */
const turn = (x: number, y: number, z: number, a: number) => { const s = Math.sin(a / 2); return { x: x * s, y: y * s, z: z * s, w: Math.cos(a / 2) }; };
const mul = (p: Q, q: Q): Q => ({
  w: p.w * q.w - p.x * q.x - p.y * q.y - p.z * q.z,
  x: p.w * q.x + p.x * q.w + p.y * q.z - p.z * q.y,
  y: p.w * q.y - p.x * q.z + p.y * q.w + p.z * q.x,
  z: p.w * q.z + p.x * q.y - p.y * q.x + p.z * q.w,
});
type Q = { x: number; y: number; z: number; w: number };

/** Points on a flipper's outline, [along, across] from its pivot, as it lies at rest: round ends joined by straight sides. */
export function flipperOutline(side: number, n = 12): number[][] {
  const F = PINBALL.flip, [du, dw] = flipperRest(side), tip = [du * F.len, dw * F.len], base = Math.atan2(dw, du), lean = Math.asin((F.r0 - F.r1) / F.len);
  const out: number[][] = [];
  // Round the tip from one side to the other, then round the pivot's end back.
  for (let k = 0; k <= n; k++) { const a = base - Math.PI / 2 - lean + ((Math.PI + 2 * lean) * k) / n; out.push([tip[0] + Math.cos(a) * F.r1, tip[1] + Math.sin(a) * F.r1]); }
  for (let k = 0; k <= 2 * n; k++) { const a = base + Math.PI / 2 + lean + ((Math.PI - 2 * lean) * k) / (2 * n); out.push([Math.cos(a) * F.r0, Math.sin(a) * F.r0]); }
  return out;
}

/**
 * The pinball table's moving parts and lights (the table itself, its bumpers, lanes and slingshots, are fixed parts of
 * the board: see PINBALL in pieces.ts).
 * - Two flippers, kinematic bodies turning about the board's upright at their pivots. A marble rolling onto a flipper is
 *   sometimes knocked back up the table: every other marble to arrive on each flipper, and none more than `TWICE`
 *   times, so every marble gets home. A marble that has stopped on or beside a flipper always gets a flip.
 * - Lights: each bumper and slingshot flashes when hit, each rollover lane lights when a marble rolls through it and
 *   stays lit; when all three are lit the whole table flashes (a jackpot) and the lanes go out again. A score counts up.
 * Timing scales with the square root of gravity, so a flip throws a marble about as far up the table on every world.
 */
export class Pinball implements Machine {
  readonly kind = 'pinball';
  readonly piece: number;
  /** Seconds (on Earth) for a flipper to swing up, to stay up, and to come back down. */
  static readonly UP = 0.11;
  static readonly HOLD = 0.12;
  static readonly DOWN = 0.2;
  /** No marble is knocked back by a flipper more than this many times. */
  static readonly TWICE = 2;
  /** Seconds (on Earth) a marble must have been still by a flipper before it gets one anyway. */
  static readonly STILL = 0.5;
  /** How far the bumpers slide each way when they shake, and the seconds for a slide there and back (on Earth). */
  static readonly SWAY = 0.11;
  static readonly SHAKE = 0.9;
  /** Seconds a light stays lit after a hit, and a jackpot's flashing lasts. */
  static readonly GLOW = 0.3;
  static readonly PARTY = 2.0;
  /** How far each flipper is turned up, 0 to 1 (of PINBALL.flip.swing). Left first. */
  flips = [0, 0];
  bumpers = PINBALL.at.map(() => 0);
  slings = [0, 0];
  lanes = [false, false, false];
  /** Seconds of jackpot left, and a clock for the lights' chase. */
  party = 0; clock = 0;
  score = 0; flipped = 0; shakes = 0;
  private phase: ('rest' | 'up' | 'hold' | 'down')[] = ['rest', 'rest'];
  private timer = [0, 0];
  private arrivals = [0, 0];
  private chosen: (Marble | null)[] = [null, null];
  private onFlip: Set<Marble>[] = [new Set(), new Set()];
  private still = new Map<Marble, number>();
  private knocked = new Map<Marble, number>();
  private touching = new Set<string>();
  private bodies: RAPIER_NS.RigidBody[] = [];
  /** The pop bumpers, one body: it slides from side to side (`shift` across) while a marble has stopped on the table. */
  private pops: RAPIER_NS.RigidBody;
  shift = 0;
  private sway = 0;
  private c: number; private s: number; private tilt: number;

  constructor(readonly spec: PinballSpec, sim: Sim) {
    this.piece = spec.piece;
    this.c = Math.cos(spec.yaw); this.s = Math.sin(spec.yaw); this.tilt = Math.atan(spec.slope);
    const R = sim.RAPIER, F = PINBALL.flip, P_ = PINBALL;
    for (const side of [-1, 1]) {
      const pts: number[] = [];
      // In the flipper's own frame, which is tilted with the board: stretched along it, so seen from above it lies just where the plan puts it.
      for (const [u, w] of flipperOutline(side, 8)) pts.push(u / Math.cos(this.tilt), 0.012, w, u / Math.cos(this.tilt), F.high, w);
      const body = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
      const desc = R.ColliderDesc.convexHull(Float32Array.from(pts))!;
      sim.world.createCollider(desc.setFriction(0).setFrictionCombineRule(R.CoefficientCombineRule.Min).setRestitution(0.3), body);
      this.bodies.push(body);
    }
    // Pop bumpers: upright round posts from under the board to `high` over it, springy and slick.
    this.pops = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
    const sink = P_.r * spec.slope + 0.05, tall = P_.high + sink;
    for (const [u, w] of P_.at) {
      const at = this.world(u, P_.high - tall / 2, w);
      sim.world.createCollider(R.ColliderDesc.cylinder(tall / 2, P_.r).setTranslation(at.x, at.y, at.z)
        .setRestitution(0.7).setRestitutionCombineRule(R.CoefficientCombineRule.Max).setFriction(0).setFrictionCombineRule(R.CoefficientCombineRule.Min), this.pops);
    }
    this.bodies.forEach((b, k) => { b.setTranslation(this.pivot(k ? 1 : -1), true); b.setRotation(this.turned(k, 0), true); });
  }

  /** A point on the board, [along from where the slope starts, height above the board, across], in the world. */
  world(u: number, h: number, w: number): Vec {
    const o = this.spec.o, y = o.y - u * this.spec.slope + h;
    return { x: o.x + u * this.c - w * this.s, y, z: o.z + u * this.s + w * this.c };
  }
  /** A world point on the board: [along, height above the board, across]. */
  board(p: Vec): [number, number, number] {
    const o = this.spec.o, dx = p.x - o.x, dz = p.z - o.z, u = dx * this.c + dz * this.s;
    return [u, p.y - (o.y - u * this.spec.slope), -dx * this.s + dz * this.c];
  }
  pivot(side: number): Vec { return this.world(PINBALL.flip.u, 0, side * PINBALL.flip.z); }
  /** The board's turn: its heading, then its tilt (x down the slope, y the board's upright, z across). */
  boardTurn(): Q { return mul(turn(0, 1, 0, -this.spec.yaw), turn(0, 0, 1, -this.tilt)); }
  /** The turn of flipper k (0 left, 1 right) when `up` (0 to 1) of the way up: about the board's upright, then the board's tilt and heading. */
  turned(k: number, up: number): Q {
    const side = k ? 1 : -1;
    return mul(this.boardTurn(), turn(0, 1, 0, side * up * PINBALL.flip.swing));
  }

  adopt(old: Machine) {
    if (!(old instanceof Pinball)) return;
    this.sway = old.sway; this.shift = old.shift; this.pops.setTranslation(this.popsAt(), true);
    this.lanes = old.lanes.slice(); this.score = old.score; this.flipped = old.flipped;
  }
  dispose(sim: Sim) { for (const b of [...this.bodies, this.pops]) sim.world.removeRigidBody(b); }
  /** How far the bumpers are shifted, as a move in the world. */
  private popsAt(): Vec { return { x: -this.s * this.shift, y: 0, z: this.c * this.shift }; }

  step(sim: Sim, dt: number) {
    const P = PINBALL, F = P.flip, rate = sim.scale, now = new Set<string>();
    this.clock += dt; this.party = Math.max(0, this.party - dt);
    for (let k = 0; k < this.bumpers.length; k++) this.bumpers[k] = Math.max(0, this.bumpers[k] - dt);
    for (let k = 0; k < 2; k++) this.slings[k] = Math.max(0, this.slings[k] - dt);
    const onFlip: Set<Marble>[] = [new Set(), new Set()];
    let stuck = [false, false], jam = false;
    for (const m of sim.marbles) {
      if (m.home) continue;
      const [u, h, w] = this.board(m.body.translation());
      if (u < -1 || u > F.u + P.narrow || Math.abs(w) > P.halfWide + 0.2 || h < -0.3 || h > P.lid + 0.3) { this.still.delete(m); continue; }
      const v = m.body.linvel(), speed = Math.hypot(v.x, v.y, v.z);
      // How long it has been still (scaled to Earth's time).
      const still = speed < 0.2 * rate ? (this.still.get(m) ?? 0) + dt * rate : 0;
      this.still.set(m, still);
      // Bumpers and slingshots: a hit is a marble arriving in touching distance of one it was not touching a moment ago.
      P.at.forEach(([bu, bw], k) => {
        if (Math.hypot(u - bu, w - bw - this.shift) > P.r + MR + 0.04) return;
        const key = `b${k}:${m.body.handle}`; now.add(key);
        if (!this.touching.has(key)) { this.bumpers[k] = Pinball.GLOW; this.score += 100; sim.emit({ type: 'bumper', piece: this.piece, which: k }); }
      });
      for (const side of [-1, 1]) {
        const sl = pinballSides(side).sling, [a, b] = side > 0 ? [sl[0], sl[1]] : [sl[3], sl[2]];
        if (dist(u, w, a, b) > MR + 0.05) continue;
        const key = `s${side}:${m.body.handle}`; now.add(key);
        if (!this.touching.has(key)) { this.slings[side > 0 ? 1 : 0] = Pinball.GLOW; this.score += 10; sim.emit({ type: 'sling', piece: this.piece, which: side > 0 ? 1 : 0 }); }
      }
      // Rollover lanes.
      if (u > P.lanes.u0 && u < P.lanes.u1) P.lanes.lights.forEach((lw, k) => {
        if (Math.abs(w - lw) > 0.35 || this.lanes[k]) return;
        this.lanes[k] = true; this.score += 500; sim.emit({ type: 'lane', piece: this.piece, which: k });
        if (this.lanes.every(x => x)) { this.party = Pinball.PARTY; this.score += 5000; this.lanes = [false, false, false]; sim.emit({ type: 'jackpot', piece: this.piece }); }
      });
      // Stopped on the table above the flippers: the bumpers shake until it moves.
      if (u > 0.2 && u < F.u - 0.7 && still > Pinball.STILL) jam = true;
      // On a flipper's top side (the side facing up the table), along it from near the pivot to the tip.
      for (let k = 0; k < 2; k++) {
        const side = k ? 1 : -1, [du, dw] = flipperRest(side), pu = u - F.u, pw = w - side * F.z;
        const along = pu * du + pw * dw, off = -(pu * Math.cos(F.rest) + pw * side * Math.sin(F.rest));
        if (along > 0.1 && along < F.len + 0.1 && off > -0.05 && off < F.r0 + MR + 0.15 && h < 0.7) onFlip[k].add(m);
        // Stopped by a flipper (on it, or anywhere near it): give it a flip, whatever its count.
        if (Math.hypot(pu, pw) < F.len + 0.5 && pu > -0.9 && still > Pinball.STILL) stuck[k] = true;
      }
    }
    this.touching = now;
    if (jam || this.sway) {
      if (!this.sway) this.shakes++;
      // Always finish the shake, so the bumpers come back to their places.
      this.sway += (2 * Math.PI * dt * rate) / Pinball.SHAKE;
      if (this.sway >= 2 * Math.PI) this.sway = jam ? this.sway - 2 * Math.PI : 0;
      this.shift = Pinball.SWAY * Math.sin(this.sway);
      this.pops.setNextKinematicTranslation(this.popsAt());
    }
    for (let k = 0; k < 2; k++) {
      // Each marble arriving on a flipper: every other one is picked to be knocked back (if it has not been twice already).
      for (const m of onFlip[k]) if (!this.onFlip[k].has(m)) {
        this.arrivals[k]++;
        if (!this.chosen[k] && this.arrivals[k] % 2 === 1 && (this.knocked.get(m) ?? 0) < Pinball.TWICE) this.chosen[k] = m;
      }
      if (this.chosen[k] && !onFlip[k].has(this.chosen[k]!)) this.chosen[k] = null;
      this.onFlip[k] = onFlip[k];
      const c = this.chosen[k];
      let fire = stuck[k];
      if (c) {
        const side = k ? 1 : -1, [du, dw] = flipperRest(side), [u, , w] = this.board(c.body.translation());
        const along = (u - F.u) * du + (w - side * F.z) * dw;
        if (along > 0.3 * F.len) fire = true;
      }
      if (fire && this.phase[k] === 'rest') {
        this.phase[k] = 'up'; this.timer[k] = 0; this.flipped++; this.score += 10;
        if (c) { this.knocked.set(c, (this.knocked.get(c) ?? 0) + 1); this.chosen[k] = null; }
        for (const m of onFlip[k]) this.still.set(m, 0);
        sim.emit({ type: 'flip', piece: this.piece, which: k });
      }
      this.move(k, dt * rate);
    }
  }

  private move(k: number, dt: number) {
    if (this.phase[k] === 'rest') return;
    this.timer[k] += dt;
    const t = this.timer[k];
    if (this.phase[k] === 'up') { this.flips[k] = Math.min(1, t / Pinball.UP); if (t >= Pinball.UP) { this.phase[k] = 'hold'; this.timer[k] = 0; } }
    else if (this.phase[k] === 'hold') { this.flips[k] = 1; if (t >= Pinball.HOLD) { this.phase[k] = 'down'; this.timer[k] = 0; } }
    else { this.flips[k] = Math.max(0, 1 - t / Pinball.DOWN); if (t >= Pinball.DOWN) { this.phase[k] = 'rest'; this.flips[k] = 0; } }
    this.bodies[k].setNextKinematicRotation(this.turned(k, this.flips[k]));
  }
}

/** Distance in plan from (u, w) to the segment a-b. */
function dist(u: number, w: number, a: number[], b: number[]) {
  const du = b[0] - a[0], dw = b[1] - a[1], t = Math.max(0, Math.min(1, ((u - a[0]) * du + (w - a[1]) * dw) / (du * du + dw * dw)));
  return Math.hypot(u - a[0] - t * du, w - a[1] - t * dw);
}
