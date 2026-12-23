import type { Sim, Marble } from './sim';
import type { Machine } from './machines';
import type { PlacedMachine } from './run';
import { MR } from './constants';

type HoleSpec = Extract<PlacedMachine, { kind: 'hole' }>;

/**
 * Where a marble going through is drawn (its body waits in the chamber meanwhile): rising from the black hole's
 * mouth in a column of light, clear of the funnel's rim, and fading away (`way` -1), then in the white hole while it fades in (`way` 1). `u` is how far
 * along that is, 0 to 1. Drawing and the camera only: the physics never reads it.
 */
export interface Beam { x: number; y: number; z: number; way: -1 | 1; u: number }
/** Is the marble itself to be seen at this point of its beam? In between, it is only light. */
export const beamSolid = (b: Beam) => (b.way < 0 ? b.u < 0.74 : b.u > 0.6);

/**
 * The black hole and white hole. Marbles spiral down the black hole's funnel by themselves and drop into a closed chamber
 * under it. This takes them from the chamber one at a time, lowest first: each is beamed out (it rises in a column of light
 * over the black hole's mouth and fades), beamed in at the white hole some way off, and only then put down there, rolling gently on
 * toward the track (owner, 2026-12-21: it was not clear what happened when a marble jumped).
 * The owner agreed that this piece, and only this one, may move a marble (2026-12-16).
 * One may be fading out while the one before it fades in; marbles in the chamber wait, marked `held`.
 */
export class Hole implements Machine {
  readonly kind = 'hole';
  readonly piece: number;
  /** Seconds a marble takes to fade out and to fade in, on Earth (scaled by the square root of gravity, as every mechanism's timing is). */
  static readonly OUT = 1.1;
  static readonly IN = 0.8;
  /** How high over the mouth a marble rises to fade: over the funnel's wall, so it shows from the side too. */
  static readonly RISE = 2.8;
  /** Seconds after one marble rolls off before the next starts to fade in. */
  static readonly GAP = 0.3;
  /** How fast a marble leaves the white hole, on Earth. */
  static readonly PUSH = 0.9;
  /** Seconds since the last marble went through (scaled), and how many have. For the picture. */
  since = 99; count = 0;
  /** The marble fading out, and the one fading in: seconds in (scaled). */
  out: { m: Marble; t: number } | null = null;
  in: { m: Marble; t: number } | null = null;
  constructor(readonly spec: HoleSpec, sim: Sim) {
    this.piece = spec.piece;
    // The chamber's floor: a solid disc, a little wider than the chamber's wall.
    const R = sim.RAPIER, c = spec.c;
    sim.addFixed(R.ColliderDesc.cylinder(0.25, 0.62).setTranslation(c.x, c.y - spec.deep - 0.25, c.z).setFriction(0.5).setRestitution(0.1));
  }
  adopt(old: Machine) { if (old instanceof Hole) { this.since = old.since; this.count = old.count; this.out = old.out; this.in = old.in; } }
  dispose() {}                         // the floor goes with the track's body when the track is rebuilt
  /** Marbles that have fallen through the hole into the chamber. */
  inside(sim: Sim): Marble[] {
    const c = this.spec.c;
    return sim.marbles.filter(m => { const p = m.body.translation(); return Math.hypot(p.x - c.x, p.z - c.z) < 0.6 && p.y < c.y - MR && p.y > c.y - this.spec.deep - 0.5; });
  }
  step(sim: Sim, dt: number) {
    const s = this.spec, e = s.exit, rate = sim.scale, waiting = this.inside(sim);
    this.since += dt * rate;
    // Having got to the hole, all are equally far along: just short of the track out (so the camera keeps to the one going through).
    for (const m of waiting) { m.held = true; m.reach = Math.max(m.reach, s.out - 1); }
    // Marbles piled over the hole, waiting to drop in, are queueing too.
    for (const m of sim.marbles) { const p = m.body.translation(); if (Math.hypot(p.x - s.c.x, p.z - s.c.z) < 0.9 && p.y < s.c.y + 0.6 && p.y >= s.c.y - MR) m.held = true; }
    // One taken away meanwhile (Stop, a disaster) is forgotten.
    if (this.out && !waiting.includes(this.out.m)) this.out = null;
    if (this.in && !waiting.includes(this.in.m)) this.in = null;
    /** Is every marble at least this far from the white hole? */
    const clear = (d: number) => !sim.marbles.some(m => { const p = m.body.translation(); return Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z) < d; });
    if (this.in) {
      this.in.t = Math.min(Hole.IN, this.in.t + dt * rate);
      if (this.in.t >= Hole.IN && clear(3 * MR)) { this.release(this.in.m, rate, sim); this.in = null; }
    }
    if (this.out) {
      this.out.t = Math.min(Hole.OUT, this.out.t + dt * rate);
      if (this.out.t >= Hole.OUT && !this.in && this.since >= Hole.GAP && clear(2.2 * MR)) {
        this.in = { m: this.out.m, t: 0 }; this.out = null;
        sim.emit({ type: 'beamin', piece: this.piece });
      }
    }
    if (!this.out) {
      let m: Marble | null = null;
      for (const o of waiting) if (o !== this.in?.m && o !== this.sent && (!m || o.body.translation().y < m.body.translation().y)) m = o;
      if (m) { this.out = { m, t: 0 }; sim.emit({ type: 'beamout', piece: this.piece }); }
    }
    this.sent = null;
    if (this.out) {
      const u = this.out.t / Hole.OUT, k = Math.min(1, u / 0.5), up = k * k * (3 - 2 * k);
      this.out.m.beam = { x: s.c.x, y: s.c.y + MR + Hole.RISE * up, z: s.c.z, way: -1, u };
    }
    if (this.in) this.in.m.beam = { x: e.x, y: e.y, z: e.z, way: 1, u: this.in.t / Hole.IN };
  }
  /** The marble put down in this very step (`waiting` was made before it moved). */
  private sent: Marble | null = null;
  /** Puts a marble down in the white hole, rolling toward the track. */
  private release(m: Marble, rate: number, sim: Sim) {
    const s = this.spec, e = s.exit, dx = s.ahead.x - e.x, dy = s.ahead.y - e.y, dz = s.ahead.z - e.z, len = Math.hypot(dx, dy, dz), v = Hole.PUSH * rate / len;
    m.body.setTranslation({ x: e.x, y: e.y, z: e.z }, true);
    m.body.setLinvel({ x: dx * v, y: dy * v, z: dz * v }, true);
    m.body.setAngvel({ x: dz * v / MR, y: 0, z: -dx * v / MR }, true);     // already rolling: up x velocity, over the marble's radius
    m.at = -1; m.lost = 1;           // look for it afresh along the whole track
    this.since = 0; this.count++; this.sent = m;
    sim.emit({ type: 'warp', piece: this.piece });
  }
}
