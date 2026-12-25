/**
 * Candy storm (the Candy scene only): sweets rain down on the run for a while, real bodies that bounce off the track and
 * the marbles and pile up on the ground, all clearly sweets (peppermints, gumdrops, jawbreakers, wrapped bonbons,
 * little lollipops, candy canes); and at the end one giant jawbreaker comes down on the aimed piece, smashes it and shatters (and
 * its neighbours, as a meteor does). After the storm the sweets lie a while and then shrink away. No drawing here (see
 * candyStorm3d.ts), so tests run it in Node.
 */
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import type { Run } from './run';
import type { Sim } from './sim';
import { G0 } from './constants';
import { Disaster, breakable, choose, pointsOf, exposed, openPointsOf, openMiddleOf, sheltered } from './disasters';
// disasters.ts starts this one (startDisaster), so the class is made on first use: by then disasters.ts has finished
// loading whichever file was imported first (a class extending a not-yet-loaded import would throw).

/** The kinds of sweet that fall, and the shape the physics gives each (ball, flat disc, stick or short log). */
export const CANDY_KINDS = ['mint', 'drop', 'jaw', 'bonbon', 'pop', 'cane'] as const;
export type CandyKind = typeof CANDY_KINDS[number];

/**
 * secs: how long it rains; rate: sweets a second; most: at most this many at once; above: how far above the run's top
 * they start; fall: their speed; lie: how long they stay after the storm before they shrink away (shrink, seconds).
 * giant: the jawbreaker at the end: its radius, when it lands (seconds from the start), how high and from how far to
 * the side it comes, the blast's reach and the push it gives marbles.
 */
export const CANDY_STORM = {
  secs: 11, rate: 10, most: 90, above: 12, fall: 11, lie: 6, shrink: 1.5,
  giant: { r: 1.8, at: 9.5, fall: 2.2, high: 28, slant: 10, blast: 3, push: 5.5, shove: 9 },
};

export interface Sweet { body: RAPIER_NS.RigidBody; kind: CandyKind; color: number; age: number; hit: boolean; vy: number; size: number }

/** What the drawing reads off a candy storm in progress. */
export interface CandyStorm extends Disaster {
  readonly kind: 'candy';
  sweets: Sweet[];
  readonly target: number;
  readonly at: { x: number; y: number; z: number };
  readonly from: { x: number; y: number; z: number };
  readonly falling: { x: number; y: number; z: number } | null;
  readonly scale: number;
}

let made: (new (run: Run, random: () => number, broken?: ReadonlySet<number>, aim?: number) => CandyStorm) | null = null;

/** Starts a candy storm (aim: the piece the giant jawbreaker comes down on, if it can break). */
export function candyStorm(run: Run, random: () => number, broken?: ReadonlySet<number>, aim?: number): CandyStorm {
  made ??= make();
  return new made(run, random, broken, aim);
}

function make() { return class extends Disaster implements CandyStorm {
  readonly kind = 'candy' as const;
  sweets: Sweet[] = [];
  /** The piece the giant jawbreaker is aimed at (-1: none to hit), where it lands, where it starts. */
  readonly target: number;
  readonly at: { x: number; y: number; z: number };
  readonly from: { x: number; y: number; z: number };
  private landed = false;
  private announced = false;
  private spots: { x: number; y: number; z: number }[];
  private top: number;
  private due = 0;
  private colors = 0;
  constructor(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1) {
    super(run, random);
    // Sweets fall from the sky: on what is in the open, never into a tunnel (disasters.ts, `exposed`).
    const pool = exposed(run, broken);
    this.target = choose(pool, random, aim);
    this.spots = pool.flatMap(i => openPointsOf(run, i));
    if (!this.spots.length) this.spots = pointsOf(run, 0);
    this.top = Math.max(...this.spots.map(q => q.y)) + CANDY_STORM.above;
    this.at = this.target >= 0 ? openMiddleOf(run, this.target) : { x: run.end.x, y: 0, z: run.end.z };
    const a = random() * 2 * Math.PI, G = CANDY_STORM.giant;
    this.from = { x: this.at.x + Math.cos(a) * G.slant, y: this.at.y + G.high, z: this.at.z + Math.sin(a) * G.slant };
  }
  get focus() { return this.done ? null : this.t > CANDY_STORM.giant.at - CANDY_STORM.giant.fall - 0.5 ? this.at : null; }

  /** Where the giant jawbreaker is while it falls (null before it appears and once it has landed). */
  get falling(): { x: number; y: number; z: number } | null {
    const G = CANDY_STORM.giant, k = (this.t - (G.at - G.fall)) / G.fall;
    if (k < 0 || this.landed) return null;
    const e = Math.min(1, k) * (0.4 + 0.6 * Math.min(1, k));
    return { x: this.from.x + (this.at.x - this.from.x) * e, y: this.from.y + (this.at.y + G.r - this.from.y) * e, z: this.from.z + (this.at.z - this.from.z) * e };
  }

  step(sim: Sim, dt: number) {
    this.t += dt;
    const S = CANDY_STORM, G = S.giant, R = sim.RAPIER;
    if (this.t < S.secs) {
      this.due += S.rate * dt;
      while (this.due >= 1) {
        this.due -= 1;
        if (this.sweets.length >= S.most) continue;
        const s = this.spots[Math.floor(this.random() * this.spots.length)], kind = CANDY_KINDS[Math.floor(this.random() * CANDY_KINDS.length)];
        const size = 1.6 + this.random() * 0.6, vy = -S.fall * sim.scale;
        const body = sim.world.createRigidBody(R.RigidBodyDesc.dynamic()
          .setTranslation(s.x + (this.random() - 0.5) * 6, this.top + this.random() * 5, s.z + (this.random() - 0.5) * 6)
          .setRotation(randomTurn(this.random))
          .setLinvel((this.random() - 0.5) * 2, vy, (this.random() - 0.5) * 2)
          .setAngvel({ x: (this.random() - 0.5) * 8, y: (this.random() - 0.5) * 8, z: (this.random() - 0.5) * 8 }).setCcdEnabled(true));
        sim.world.createCollider(shape(R, kind, size).setDensity(1.1).setRestitution(0.35).setFriction(0.6), body);
        this.sweets.push({ body, kind, color: this.colors++, age: 0, hit: false, vy, size });
      }
    }
    // The giant: falls on a slant (drawn only), shatters on landing (the shards are drawn only).
    if (this.t >= G.at - G.fall && !this.announced) { this.announced = true; this.events.push({ type: 'fall', ...this.from }); }
    if (!this.landed && this.t >= G.at) {
      this.landed = true;
      const c = this.at, hit = new Set<number>();
      if (this.target >= 0) {
        hit.add(this.target); hit.add(this.target - 1); hit.add(this.target + 1);
        for (const i of breakable(this.run)) if (openPointsOf(this.run, i).some(q => Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z) < G.blast)) hit.add(i);
      }
      this.events.push({ type: 'impact', ...c, r: G.blast });
      this.breakNow(sim, [...hit].filter(i => i < this.run.placements.length && openPointsOf(this.run, i).length > 0));   // the target may be the last piece
      const k = Math.sqrt(sim.g / G0);
      for (const m of sim.marbles) {
        if (m.home) continue;
        const p = m.body.translation(), dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z, d = Math.hypot(dx, dy, dz);
        if (d > G.push || d < 1e-3 || sheltered(this.run, p)) continue;
        const s = G.shove * k * (1 - d / G.push) * m.body.mass(), h = Math.hypot(dx, dz) || 1;
        m.body.applyImpulse({ x: (dx / h) * s * 0.8, y: s * 0.6, z: (dz / h) * s * 0.8 }, true);
      }
    }
    const end = S.secs + S.lie + S.shrink;
    this.sweets = this.sweets.filter(w => {
      w.age += dt;
      const v = w.body.linvel();
      // The first sudden change in its fall is a landing: a click.
      if (!w.hit && v.y - w.vy > 2.5) { w.hit = true; const p = w.body.translation(); this.events.push({ type: 'hailstone', strength: Math.min(1, (v.y - w.vy) / 12), x: p.x, y: p.y, z: p.z }); }
      w.vy = v.y;
      if (this.t > end || w.body.translation().y < -60) { sim.world.removeRigidBody(w.body); return false; }
      return true;
    });
    if (this.t > end) this.done = true;
  }

  /** How big a sweet is drawn now: full size, then shrinking away at the end. */
  get scale(): number {
    const S = CANDY_STORM, k = (this.t - S.secs - S.lie) / S.shrink;
    return k <= 0 ? 1 : Math.max(0, 1 - k);
  }

  dispose(sim: Sim) {
    for (const w of this.sweets) sim.world.removeRigidBody(w.body);
    this.sweets = [];
  }
}; }

/** The physics shape of a sweet (its drawn model, candyStorm3d.ts, matches it: round, flat, or long along its own y). */
function shape(R: typeof RAPIER_NS, kind: CandyKind, s: number) {
  switch (kind) {
    case 'mint': return R.ColliderDesc.cylinder(0.065 * s, 0.26 * s);
    case 'drop': return R.ColliderDesc.ball(0.27 * s);
    case 'jaw': return R.ColliderDesc.ball(0.24 * s);
    case 'bonbon': return R.ColliderDesc.capsule(0.22 * s, 0.17 * s);
    case 'pop': return R.ColliderDesc.capsule(0.3 * s, 0.16 * s);
    case 'cane': return R.ColliderDesc.capsule(0.42 * s, 0.08 * s);
  }
}

function randomTurn(random: () => number) {
  // A uniformly random rotation (Shoemake).
  const u1 = random(), u2 = random() * 2 * Math.PI, u3 = random() * 2 * Math.PI, a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
  return { x: a * Math.sin(u2), y: a * Math.cos(u2), z: b * Math.sin(u3), w: b * Math.cos(u3) };
}
