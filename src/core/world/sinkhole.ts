/**
 * Sinkhole (every world): the ground under one piece cracks in a ring, sags and drops away, and the piece slides in whole,
 * with anything else that stood over the hole. The hole is real ground: marbles roll into it, and it stays until Rebuild.
 */
import type { Run } from '../run';
import type { Sim } from '../sim';
import { CELL, REACH, TRENCH, gridTerrain, type Terrain } from '../terrain';
import { Disaster, breakable, choose, groundAt, middleOf, pointsOf } from '../disasters';

/**
 * crack: when the ring starts to show; open: when the ground goes; r, deep: the hole's radius and depth; wall: how far in
 * from its edge the side reaches the bottom (two grid cells: as steep as the ground can be); finish: kept this far from
 * the finish; after: seconds it goes on after the ground has gone.
 */
export const SINKHOLE = { crack: 0.7, open: 3, r: 6, deep: 6.5, wall: 3, finish: 11, after: 3.2 };

type P3 = { x: number; y: number; z: number };

export interface Sinkhole extends Disaster {
  readonly kind: 'sinkhole';
  readonly target: number;
  /** The hole's middle, on the ground. */
  readonly at: P3;
  readonly level: number;
}

let made: (new (run: Run, random: () => number, broken?: ReadonlySet<number>, aim?: number) => Sinkhole) | null = null;
export function sinkhole(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1): Sinkhole {
  made ??= make();
  return new made(run, random, broken, aim);
}

/** The ground with a round hole in it: `depth` below the land's own height, so a second hole in the same place goes no deeper. */
export function sunk(land: Terrain, own: Terrain, x0: number, z0: number, r: number, depth: number, wall: number): Terrain {
  const n = 2 * REACH / CELL + 1, h = land.grid ? Float32Array.from(land.grid.h) : new Float32Array(n * n).fill(land.outer);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -REACH + i * CELL, z = -REACH + j * CELL, d = Math.hypot(x - x0, z - z0);
    if (d >= r) continue;
    const pad = Math.max(0, Math.min(1, (Math.hypot(x, z) - TRENCH.pad) / (TRENCH.padOut - TRENCH.pad)));
    const cut = Math.min(1, (r - d) / wall) * pad, k = j * n + i;
    h[k] = Math.min(h[k], own.height(x, z) - depth * cut);
  }
  return gridTerrain(land.id, land.seed, land.outer, land.water, h, land.snow);
}

function make() { return class extends Disaster implements Sinkhole {
  readonly kind = 'sinkhole' as const;
  readonly target: number;
  readonly at: P3;
  private said = 0;
  constructor(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1) {
    super(run, random);
    const S = SINKHOLE, pool = breakable(run, broken), wide = TRENCH.padOut + S.r;
    const ok = (q: { x: number; z: number }) => Math.hypot(q.x, q.z) > wide && Math.hypot(q.x - run.end.x, q.z - run.end.z) > S.finish && groundAt(run, q.x, q.z) > run.terrain.water + 1;
    const good = pool.filter(i => ok(middleOf(run, i)));
    this.target = choose(good.length ? good : pool, random, aim, pool);
    // Under the piece's middle, or another point of it that is clear of the start, the finish and the water.
    const m = this.target >= 0 ? middleOf(run, this.target) : { ...run.end };
    let at = { x: m.x, z: m.z };
    if (this.target >= 0 && !ok(m)) {
      const other = pointsOf(run, this.target).find(ok);
      if (other) at = { x: other.x, z: other.z };
      else {
        // None is: beside it, as near as the start and the finish allow. The piece still goes down, its footing gone.
        let best = Infinity;
        for (let k = 0; k < 24; k++) for (const d of [4, 8, 12, 16, 22]) { const a = k * Math.PI / 12, q = { x: m.x + Math.cos(a) * d, z: m.z + Math.sin(a) * d }; if (d < best && ok(q)) { best = d; at = q; } }
      }
    }
    this.at = { x: at.x, y: groundAt(run, at.x, at.z), z: at.z };
    if (this.target < 0) this.done = true;
  }
  get focus(): P3 | null { return this.done ? null : { x: this.at.x, y: this.at.y + 1.5, z: this.at.z }; }
  /** From above, to see down into it. */
  get shot() { return { radius: 29, phi: 0.62 }; }
  /** How hard the ground shakes, 0 to 1: a tremble as the ring cracks, a jolt as it goes. */
  get level() { const S = SINKHOLE, t = this.t; return t < S.crack ? 0 : t < S.open ? 0.25 * (t - S.crack) / (S.open - S.crack) : Math.max(0, 1 - (t - S.open) / 1.4); }
  step(sim: Sim, dt: number) {
    this.t += dt;
    const S = SINKHOLE;
    if (this.said === 0 && this.t >= S.crack) { this.said = 1; this.events.push({ type: 'world', what: 'ring', ...this.at, r: S.r, secs: S.open - S.crack }); }
    if (this.said === 1 && this.t >= S.open) {
      this.said = 2;
      const c = this.at, ground = sunk(sim.terrain, this.run.terrain, c.x, c.z, S.r, S.deep, S.wall);
      sim.setTerrain(ground);
      this.events.push({ type: 'world', what: 'sink', ...c, r: S.r, depth: S.deep, ground });
      const over = breakable(this.run, sim.broken).filter(p => p === this.target || pointsOf(this.run, p).some(q => Math.hypot(q.x - c.x, q.z - c.z) < S.r * 0.8));
      this.breakNow(sim, over);
    }
    if (this.t >= S.open + S.after) this.done = true;
  }
}; }
