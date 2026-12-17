/**
 * Disasters: what they hit and what they do to marbles. No drawing here (see disasters3d.ts), so tests run it in Node.
 *
 * A disaster never touches the run: breaking is physics state on the Sim (`Sim.breakPieces`), and laying the track again
 * mends everything (`Sim.rebuild`, or any change to the run). Design and the owner's answers: docs/handoffs/DISASTERS-DESIGN.md.
 *
 * Every piece-breaking disaster first picks one target piece, then builds its effect around it, so something is always
 * hit. The start and the finish never break. A hit on any piece of a railway or coaster line breaks the whole line (one
 * machine runs the whole line).
 */
import type { Run } from './run';
import type { Sim } from './sim';
import type { Blob } from './pieces';
import { G0 } from './constants';

export type DisasterKind = 'meteor' | 'lightning' | 'earthquake' | 'tornado' | 'flood' | 'hail';

/** The picker's list, in the order shown. `breaks`: it needs something to hit. */
export const DISASTERS: { id: DisasterKind; name: string; breaks: boolean }[] = [
  { id: 'meteor', name: 'Meteor', breaks: true },
  { id: 'lightning', name: 'Lightning', breaks: true },
  { id: 'earthquake', name: 'Earthquake', breaks: true },
];

/** What a disaster did, for the drawing and the sounds. Emptied by the game every frame. */
export type DisasterEvent =
  | { type: 'fall'; x: number; y: number; z: number }                 // the meteor appears
  | { type: 'impact'; x: number; y: number; z: number; r: number }    // and lands (r: the blast's reach)
  | { type: 'break'; piece: number }
  | { type: 'dark'; secs: number }                                     // the sky darkens for `secs`
  | { type: 'strike'; x: number; y: number; z: number }               // a lightning bolt hits here
  | { type: 'quake'; secs: number };                                   // the ground starts shaking for `secs`

/** Height of the ground at a point. Flat for now; terrain will replace this. */
export function groundAt(_x: number, _z: number): number { return 0; }

/** A small seeded random source (mulberry32), so tests repeat. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type P3 = { x: number; y: number; z: number };

/** The pieces a disaster may break: everything but the start and the finish. */
export function breakable(run: Run): number[] {
  const out: number[] = [];
  run.placements.forEach((p, i) => { const role = p.geom.def.role; if (role !== 'start' && role !== 'finish') out.push(i); });
  return out;
}

/** Points that say where a piece is: its track samples (every fourth) and the room it takes up. Never empty. */
export function pointsOf(run: Run, piece: number): P3[] {
  const p = run.placements[piece], sw = run.swept, out: P3[] = [];
  for (let i = p.from; i < Math.min(p.to, sw.n); i += 4) out.push({ x: sw.P[3 * i], y: sw.P[3 * i + 1], z: sw.P[3 * i + 2] });
  for (const b of run.occluders as (Blob & { piece?: number })[]) if (b.piece === piece) out.push({ x: b.x, y: b.y, z: b.z });
  if (!out.length) out.push({ x: p.at.x, y: p.at.y, z: p.at.z });
  return out;
}

/** The middle of a piece: the point of it nearest the average of its points. */
export function middleOf(run: Run, piece: number): P3 {
  const pts = pointsOf(run, piece);
  const c = pts.reduce((a, q) => ({ x: a.x + q.x / pts.length, y: a.y + q.y / pts.length, z: a.z + q.z / pts.length }), { x: 0, y: 0, z: 0 });
  let best = pts[0], bd = Infinity;
  for (const q of pts) { const d = (q.x - c.x) ** 2 + (q.y - c.y) ** 2 + (q.z - c.z) ** 2; if (d < bd) { bd = d; best = q; } }
  return best;
}

/** The pieces hit, grown to whole railway and coaster lines, without the start and the finish. */
export function withLines(run: Run, hit: Iterable<number>): number[] {
  const ok = new Set(breakable(run)), out = new Set<number>();
  for (const i of hit) {
    if (!ok.has(i)) continue;
    out.add(i);
    for (const line of run.lines) {
      const last = line.to >= 0 ? line.to : run.placements.length - 1;
      if (i >= line.from && i <= last) for (let k = line.from; k <= last; k++) if (ok.has(k)) out.add(k);
    }
  }
  return [...out].sort((a, b) => a - b);
}

/** A disaster in progress. Step it with the physics (after `sim.step`); it is over when `done`. */
export abstract class Disaster {
  abstract readonly kind: DisasterKind;
  t = 0;
  done = false;
  events: DisasterEvent[] = [];
  /** Every piece it has broken so far. */
  hit: number[] = [];
  constructor(protected run: Run, protected random: () => number) {}
  abstract step(sim: Sim, dt: number): void;
  /** Where the camera should look while it happens, or null to leave the camera alone. */
  get focus(): P3 | null { return null; }
  protected breakNow(sim: Sim, pieces: number[]) {
    const fresh = withLines(this.run, pieces).filter(p => !sim.broken.has(p));
    if (!fresh.length) return;
    sim.breakPieces(fresh);
    for (const p of fresh) { this.hit.push(p); this.events.push({ type: 'break', piece: p }); }
  }
}

/**
 * Meteor: a rock falls from high up on a slant onto the target and lands METEOR.fall seconds after it appears. It breaks
 * the target, the pieces either side, and anything with a point within `blast` of where it lands, and the blast pushes
 * nearby marbles outward and up (an impulse, falling off with distance).
 */
export const METEOR = { fall: 2, high: 26, slant: 16, blast: 3, push: 5.5, shove: 9, after: 2 };

export class Meteor extends Disaster {
  readonly kind = 'meteor';
  readonly target: number;
  readonly at: P3;
  readonly from: P3;
  private landed = false;
  constructor(run: Run, random: () => number) {
    super(run, random);
    const pool = breakable(run);
    this.target = pool.length ? pool[Math.floor(random() * pool.length)] : -1;
    this.at = this.target >= 0 ? middleOf(run, this.target) : { x: run.end.x, y: 0, z: run.end.z };
    const a = random() * 2 * Math.PI;
    this.from = { x: this.at.x + Math.cos(a) * METEOR.slant, y: this.at.y + METEOR.high, z: this.at.z + Math.sin(a) * METEOR.slant };
    this.events.push({ type: 'fall', ...this.from });
  }
  get focus(): P3 | null { return this.done ? null : this.at; }
  /** Where the rock is now (it speeds up as it falls). */
  get rock(): P3 {
    const k = Math.min(1, this.t / METEOR.fall), e = k * (0.4 + 0.6 * k);
    return { x: this.from.x + (this.at.x - this.from.x) * e, y: this.from.y + (this.at.y - this.from.y) * e, z: this.from.z + (this.at.z - this.from.z) * e };
  }
  step(sim: Sim, dt: number) {
    this.t += dt;
    if (!this.landed && this.t >= METEOR.fall) {
      this.landed = true;
      const M = METEOR, c = this.at, hit = new Set<number>();
      if (this.target >= 0) {
        hit.add(this.target); hit.add(this.target - 1); hit.add(this.target + 1);
        for (const i of breakable(this.run)) if (pointsOf(this.run, i).some(q => Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z) < M.blast)) hit.add(i);
      }
      this.events.push({ type: 'impact', ...c, r: M.blast });
      this.breakNow(sim, [...hit]);
      const k = Math.sqrt(sim.g / G0);
      for (const m of sim.marbles) {
        if (m.home) continue;
        const p = m.body.translation(), dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z, d = Math.hypot(dx, dy, dz);
        if (d > M.push * 1.0 || d < 1e-3) continue;
        const s = M.shove * k * (1 - d / M.push) * m.body.mass(), h = Math.hypot(dx, dz) || 1;
        m.body.applyImpulse({ x: (dx / h) * s * 0.8, y: s * 0.6, z: (dz / h) * s * 0.8 }, true);
      }
    }
    if (this.t >= METEOR.fall + METEOR.after) this.done = true;
  }
}

/**
 * Lightning: the sky darkens, and after LIGHTNING.wait seconds a bolt strikes one of the three highest pieces (by their
 * highest point) and shatters it. Marbles near the strike are jolted (a small impulse, up and away).
 */
export const LIGHTNING = { wait: 1.6, dark: 3.2, jolt: 4, reach: 3 };

export class Lightning extends Disaster {
  readonly kind = 'lightning';
  readonly target: number;
  readonly at: P3;
  private struck = false;
  constructor(run: Run, random: () => number) {
    super(run, random);
    const top = (i: number) => pointsOf(run, i).reduce((a, q) => (q.y > a.y ? q : a));
    const pool = breakable(run).sort((a, b) => top(b).y - top(a).y).slice(0, 3);
    this.target = pool.length ? pool[Math.floor(random() * pool.length)] : -1;
    this.at = this.target >= 0 ? top(this.target) : { x: run.end.x, y: 0, z: run.end.z };
    this.events.push({ type: 'dark', secs: LIGHTNING.dark });
  }
  get focus(): P3 | null { return this.done ? null : this.at; }
  step(sim: Sim, dt: number) {
    this.t += dt;
    if (!this.struck && this.t >= LIGHTNING.wait) {
      this.struck = true;
      this.events.push({ type: 'strike', ...this.at });
      if (this.target >= 0) this.breakNow(sim, [this.target]);
      const c = this.at, k = Math.sqrt(sim.g / G0);
      for (const m of sim.marbles) {
        if (m.home) continue;
        const p = m.body.translation(), d = Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z);
        if (d > LIGHTNING.reach) continue;
        const s = LIGHTNING.jolt * k * (1 - d / LIGHTNING.reach) * m.body.mass(), h = Math.hypot(p.x - c.x, p.z - c.z) || 1;
        m.body.applyImpulse({ x: ((p.x - c.x) / h) * s * 0.5, y: s, z: ((p.z - c.z) / h) * s * 0.5 }, true);
      }
    }
    if (this.t >= LIGHTNING.dark) this.done = true;
  }
}

/**
 * Earthquake: the ground shakes for QUAKE.secs. The track is fixed to the ground, so seen from the ground the shaking is a
 * sideways push on everything loose: each marble's velocity is nudged by minus the ground's acceleration every step (a
 * force, as gravity is). The ground sways back and forth at `hz` along a direction that turns slowly, swelling in and
 * dying away. About a third of the pieces (at least one) collapse, in `waves` during the shake.
 */
export const QUAKE = { secs: 4, hz: 3, strength: 0.28, share: 1 / 3, waves: [1, 2, 3] };

export class Earthquake extends Disaster {
  readonly kind = 'earthquake';
  readonly doomed: number[][];
  private wave = 0;
  private heading: number;
  constructor(run: Run, random: () => number) {
    super(run, random);
    const pool = breakable(run);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const take = pool.slice(0, pool.length ? Math.max(1, Math.round(pool.length * QUAKE.share)) : 0);
    this.doomed = QUAKE.waves.map((_, w) => take.filter((_, k) => k % QUAKE.waves.length === w));
    this.heading = random() * Math.PI;
    this.events.push({ type: 'quake', secs: QUAKE.secs });
  }
  /** How hard the ground is shaking now, 0 to 1. */
  get level() { const t = this.t, T = QUAKE.secs; return t >= T ? 0 : Math.min(1, t / 0.5) * Math.min(1, (T - t) / 1); }
  step(sim: Sim, dt: number) {
    this.t += dt;
    while (this.wave < this.doomed.length && this.t >= QUAKE.waves[this.wave]) this.breakNow(sim, this.doomed[this.wave++]);
    const lv = this.level;
    if (lv > 0) {
      // The ground's acceleration: a sway along a slowly turning heading, plus a little across it.
      const w = 2 * Math.PI * QUAKE.hz, a = QUAKE.strength * sim.g * lv, h = this.heading + 0.6 * this.t;
      const along = a * Math.sin(w * this.t), across = 0.4 * a * Math.sin(1.7 * w * this.t + 1);
      const ax = along * Math.cos(h) - across * Math.sin(h), az = along * Math.sin(h) + across * Math.cos(h);
      for (const m of sim.marbles) {
        if (m.home) continue;
        const v = m.body.linvel();
        m.body.setLinvel({ x: v.x - ax * dt, y: v.y, z: v.z - az * dt }, true);
      }
    }
    if (this.t >= QUAKE.secs + 0.5) this.done = true;
  }
}

/** Starts a disaster on a run that has been laid in `sim`. */
export function startDisaster(kind: DisasterKind, run: Run, seed = (Math.random() * 2 ** 32) >>> 0): Disaster {
  const random = rng(seed);
  switch (kind) {
    case 'meteor': return new Meteor(run, random);
    case 'lightning': return new Lightning(run, random);
    case 'earthquake': return new Earthquake(run, random);
    default: throw new Error(`Not built yet: ${kind}`);
  }
}
