import type { Sim, Marble } from './sim';
import type { Machine } from './machines';
import type { PlacedMachine } from './run';
import { MR } from './constants';

type HoleSpec = Extract<PlacedMachine, { kind: 'hole' }>;

/**
 * The black hole and white hole. Marbles spiral down the black hole's funnel by themselves and drop into a closed chamber
 * under it. This takes them from the chamber one at a time, lowest first, and puts each down in the white hole, rolling
 * gently on toward the track. The owner agreed that this piece, and only this one, may move a marble (2026-12-16).
 * The next goes once the white hole is clear and a moment has passed; marbles in the chamber wait, marked `held`.
 */
export class Hole implements Machine {
  readonly kind = 'hole';
  readonly piece: number;
  /** Seconds between marbles, on Earth (scaled by the square root of gravity, as every mechanism's timing is). */
  static readonly EVERY = 0.45;
  /** How fast a marble leaves the white hole, on Earth. */
  static readonly PUSH = 0.6;
  /** Seconds since the last marble went through (scaled), and how many have. For the picture. */
  since = 99; count = 0;
  constructor(readonly spec: HoleSpec, sim: Sim) {
    this.piece = spec.piece;
    // The chamber's floor: a solid disc, a little wider than the chamber's wall.
    const R = sim.RAPIER, c = spec.c;
    sim.addFixed(R.ColliderDesc.cylinder(0.25, 0.62).setTranslation(c.x, c.y - spec.deep - 0.25, c.z).setFriction(0.5).setRestitution(0.1));
  }
  adopt(old: Machine) { if (old instanceof Hole) { this.since = old.since; this.count = old.count; } }
  dispose() {}                         // the floor goes with the track's body when the track is rebuilt
  /** Marbles that have fallen through the hole into the chamber. */
  inside(sim: Sim): Marble[] {
    const c = this.spec.c;
    return sim.marbles.filter(m => { const p = m.body.translation(); return Math.hypot(p.x - c.x, p.z - c.z) < 0.6 && p.y < c.y - MR && p.y > c.y - this.spec.deep - 0.5; });
  }
  step(sim: Sim, dt: number) {
    const s = this.spec, rate = sim.scale, waiting = this.inside(sim);
    this.since += dt * rate;
    for (const m of waiting) m.held = true;
    // Marbles piled over the hole, waiting to drop in, are queueing too.
    for (const m of sim.marbles) { const p = m.body.translation(); if (Math.hypot(p.x - s.c.x, p.z - s.c.z) < 0.9 && p.y < s.c.y + 0.6 && p.y >= s.c.y - MR) m.held = true; }
    if (!waiting.length || this.since < Hole.EVERY) return;
    const e = s.exit;
    if (sim.marbles.some(m => { const p = m.body.translation(); return Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z) < 3 * MR; })) return;
    let m = waiting[0];
    for (const o of waiting) if (o.body.translation().y < m.body.translation().y) m = o;
    const dx = s.ahead.x - e.x, dy = s.ahead.y - e.y, dz = s.ahead.z - e.z, len = Math.hypot(dx, dy, dz), v = Hole.PUSH * rate / len;
    m.body.setTranslation({ x: e.x, y: e.y, z: e.z }, true);
    m.body.setLinvel({ x: dx * v, y: dy * v, z: dz * v }, true);
    m.body.setAngvel({ x: dz * v / MR, y: 0, z: -dx * v / MR }, true);     // already rolling: up x velocity, over the marble's radius
    m.at = -1; m.lost = 1;           // look for it afresh along the whole track
    this.since = 0; this.count++;
    sim.emit({ type: 'warp', piece: this.piece });
  }
}
