/**
 * Finding a way for something as big as a house (docs/handoffs/CREATURES.md): a coarse grid of the ground round the run,
 * with a cost for walking where track stands (it breaks what it walks into, so it goes round if it can), none for the
 * start and the finish (it may never touch them), and more for steep ground and deep water.
 */
import type { Run } from '../run';
import { groundAt, pointsOf } from '../disasters';

export interface XZ { x: number; z: number }
const CELL = 2, PAD = 46;
/** What the bare ground costs, kept while the land and the run's size stay the same (working it out is the slow part). */
const bare = new WeakMap<object, { key: string; cost: Float32Array }>();

export class Nav {
  readonly n: number; readonly m: number;
  private x0: number; private z0: number;
  /** What a step onto each cell costs (Infinity: never), and how much track is near it. */
  readonly cost: Float32Array;
  readonly crowd: Float32Array;
  constructor(readonly run: Run, broken: ReadonlySet<number>, readonly girth: number, tall: number) {
    const spots: { x: number; y: number; z: number; fixed: boolean }[] = [];
    run.placements.forEach((p, i) => {
      if (broken.has(i)) return;
      const role = p.geom.def.role, fixed = role === 'start' || role === 'finish';
      for (const q of pointsOf(run, i)) spots.push({ ...q, fixed });
    });
    const xs = spots.map(s => s.x), zs = spots.map(s => s.z);
    this.x0 = Math.min(...xs) - PAD; this.z0 = Math.min(...zs) - PAD;
    this.n = Math.ceil((Math.max(...xs) + PAD - this.x0) / CELL) + 1; this.m = Math.ceil((Math.max(...zs) + PAD - this.z0) / CELL) + 1;
    const key = `${this.x0} ${this.z0} ${this.n} ${this.m}`, kept = bare.get(run.terrain);
    this.cost = kept?.key === key ? kept.cost.slice() : new Float32Array(this.n * this.m); this.crowd = new Float32Array(this.n * this.m);
    const water = run.terrain.water;
    if (kept?.key !== key) for (let j = 0; j < this.m; j++) for (let i = 0; i < this.n; i++) {
      const { x, z } = this.at(j * this.n + i), g = groundAt(run, x, z);
      const steep = Math.max(Math.abs(groundAt(run, x + 3, z) - g), Math.abs(groundAt(run, x, z + 3) - g), Math.abs(groundAt(run, x - 3, z) - g), Math.abs(groundAt(run, x, z - 3) - g)) / 3;
      this.cost[j * this.n + i] = 1 + (steep > 0.35 ? (steep - 0.35) * 14 : 0) + (water - g > 7 ? 12 : 0);
    }
    if (kept?.key !== key) bare.set(run.terrain, { key, cost: this.cost.slice() });
    for (const s of spots) {
      if (s.y - groundAt(run, s.x, s.z) > tall + 1) continue;                     // it walks under
      const r = s.fixed ? girth + 1.5 : girth + 0.8, k = Math.ceil(r / CELL), ci = Math.round((s.x - this.x0) / CELL), cj = Math.round((s.z - this.z0) / CELL);
      for (let j = Math.max(0, cj - k); j <= Math.min(this.m - 1, cj + k); j++) for (let i = Math.max(0, ci - k); i <= Math.min(this.n - 1, ci + k); i++) {
        if (Math.hypot(this.x0 + i * CELL - s.x, this.z0 + j * CELL - s.z) > r) continue;
        this.crowd[j * this.n + i]++; if (s.fixed) this.cost[j * this.n + i] = Infinity;
      }
    }
    for (let c = 0; c < this.cost.length; c++) if (this.crowd[c]) this.cost[c] += 6 + Math.min(6, this.crowd[c] * 0.5);
  }
  at(c: number): XZ { return { x: this.x0 + (c % this.n) * CELL, z: this.z0 + Math.floor(c / this.n) * CELL }; }
  cell(p: XZ): number {
    const i = Math.max(0, Math.min(this.n - 1, Math.round((p.x - this.x0) / CELL))), j = Math.max(0, Math.min(this.m - 1, Math.round((p.z - this.z0) / CELL)));
    return j * this.n + i;
  }
  /** Shortest ways from a place to everywhere: how costly each cell is to reach, and the cell before it. */
  from(p: XZ): { far: Float64Array; back: Int32Array } {
    // Full precision: with the costs rounded to 32 bits the same cells are "improved" for ever.
    const N = this.cost.length, far = new Float64Array(N).fill(Infinity), back = new Int32Array(N).fill(-1), start = this.cell(p);
    const heap: [number, number][] = [[0, start]]; far[start] = 0;
    const down = () => {                                                // a small binary heap
      const top = heap[0], last = heap.pop()!;
      if (heap.length) { let i = 0; heap[0] = last; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; heap[c] = last; i = c; } }
      return top;
    };
    while (heap.length) {
      const [d, c] = down();
      if (d > far[c]) continue;
      const i = c % this.n, j = (c / this.n) | 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        if ((!a && !b) || i + a < 0 || i + a >= this.n || j + b < 0 || j + b >= this.m) continue;
        const e = c + a + b * this.n, w = d + this.cost[e] * CELL * (a && b ? Math.SQRT2 : 1);
        if (!(w < far[e])) continue;
        far[e] = w; back[e] = c;
        heap.push([w, e]); let k = heap.length - 1; while (k > 0) { const up = (k - 1) >> 1; if (heap[up][0] <= heap[k][0]) break; const t = heap[up]; heap[up] = heap[k]; heap[k] = t; k = up; }
      }
    }
    return { far, back };
  }
  /** The way to a cell, corners rounded off, starting where it is. */
  way(field: { back: Int32Array }, to: number, start: XZ): XZ[] {
    const cells: XZ[] = [];
    for (let c = to; c >= 0; c = field.back[c]) cells.push(this.at(c));
    cells.reverse(); cells[0] = { x: start.x, z: start.z };
    for (let r = 0; r < 3; r++) for (let i = 1; i + 1 < cells.length; i++) cells[i] = { x: (cells[i - 1].x + 2 * cells[i].x + cells[i + 1].x) / 4, z: (cells[i - 1].z + 2 * cells[i].z + cells[i + 1].z) / 4 };
    return cells;
  }
}
