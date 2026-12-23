/**
 * Avalanche (Snow on the Mountain maps): a slab of snow cracks off the slope above the target and slides, breaking up into
 * a river of snow under a cloud of powder, down the mountain's own fall line, over the target and on down until the slope
 * eases. It takes out the pieces it is deep enough to reach, and the target whatever its height (its posts go). Marbles
 * in it are carried along on top. Where it stops the snow stays, as real ground, until Rebuild.
 */
import type { Run } from '../run';
import type { Sim } from '../sim';
import { MR } from '../constants';
import { CELL, REACH, gridTerrain, type Terrain } from '../terrain';
import { Disaster, breakable, choose, exposed, groundAt, openMiddleOf, openPointsOf, sheltered, supportsOf } from '../disasters';

/**
 * crack: when the slab cracks loose; go: when it moves; speed and gain: how fast its front ends up and how quickly it
 * gets there; up, down: how far above and below the target it runs at most; halfTop, half: its half width where it starts
 * and lower down; deep: how deep the snow is at its front; body: how long the deep part is behind the front; left: how
 * deep the snow it leaves lies at the bottom; swept: how many pieces too high to touch it brings down by their posts; clear: kept this far from the start, and `finish` from the finish.
 */
export const AVALANCHE = { crack: 0.6, go: 1.6, speed: 17, gain: 1.6, up: 46, down: 40, halfTop: 8, half: 14, deep: 3.4, body: 26, left: 1.7, swept: 3, clear: 17, finish: 7, carry: 0.8, drag: 5 };

type P3 = { x: number; y: number; z: number };
interface Step { x: number; z: number; ux: number; uz: number; y: number }

export interface Avalanche extends Disaster {
  readonly kind: 'avalanche';
  readonly target: number;
  /** The way it runs, a point a unit, from where the slab breaks off to where it stops. */
  readonly path: Step[];
  /** How far along the path its front is, and how fast it goes. */
  readonly front: number;
  readonly speed: number;
  /** When it stops, in seconds. */
  readonly stops: number;
  halfAt(s: number): number;
  /** How hard the ground shakes, 0 to 1. */
  readonly level: number;
  /** Where a place is by the path: how far along and to the side, or null if it is off it. */
  near(x: number, z: number): { s: number; lat: number } | null;
  /** How deep the snow is at `s` along and `lat` across, now. */
  depthAt(s: number, lat: number): number;
}

let made: (new (run: Run, random: () => number, broken?: ReadonlySet<number>, aim?: number) => Avalanche) | null = null;
export function avalanche(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1): Avalanche {
  made ??= make();
  return new made(run, random, broken, aim);
}

const smooth = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

/** The land's slope here, over a few units, so bumps do not turn it: a vector pointing uphill, as long as the slope is steep. */
function uphill(run: Run, x: number, z: number) {
  const e = 5;
  return { x: (groundAt(run, x + e, z) - groundAt(run, x - e, z)) / (2 * e), z: (groundAt(run, x, z + e) - groundAt(run, x, z - e)) / (2 * e) };
}

/** Follows the slope from a point, a unit a step, up (dir 1) or down (dir -1), until it eases off, `most` steps, or too near the start. */
function follow(run: Run, from: { x: number; z: number }, dir: 1 | -1, most: number): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  let { x, z } = from, hx = 0, hz = 0;
  for (let i = 0; i < most; i++) {
    const g = uphill(run, x, z), L = Math.hypot(g.x, g.z);
    if (L < (dir > 0 ? 0.1 : 0.16)) break;
    // It keeps some of its heading, as a heavy mass does.
    const k = i ? 0.8 : 0;
    hx = hx * k + (1 - k) * dir * g.x / L; hz = hz * k + (1 - k) * dir * g.z / L;
    const H = Math.hypot(hx, hz) || 1;
    x += hx / H; z += hz / H;
    if (Math.hypot(x, z) < AVALANCHE.clear || Math.max(Math.abs(x), Math.abs(z)) > REACH - 12) break;
    if (dir < 0 && groundAt(run, x, z) < run.terrain.water + 0.5) break;
    out.push({ x, z });
  }
  return out;
}

function make() { return class extends Disaster implements Avalanche {
  readonly kind = 'avalanche' as const;
  readonly target: number;
  readonly path: Step[] = [];
  private readonly at: P3;
  private readonly mid: P3;
  /** Each piece it takes, and how far along the front is when it does. */
  private readonly due: { piece: number; s: number }[] = [];
  private said = 0;
  constructor(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1) {
    super(run, random);
    const A = AVALANCHE, pool = exposed(run, broken);
    // Left to itself it goes for a piece out on a good slope, one of the lowest over the ground there.
    const low = (i: number) => openPointsOf(run, i).reduce((a, q) => { const h = q.y - groundAt(run, q.x, q.z); return h < a.h ? { h, q } : a; }, { h: Infinity, q: null as P3 | null });
    const out = pool.map(i => ({ i, ...low(i) })).filter(o => o.q && Math.hypot(o.q.x, o.q.z) > A.clear)
      .map(o => { const g = uphill(run, o.q!.x, o.q!.z); return { i: o.i, h: o.h, steep: Math.hypot(g.x, g.z) > 0.28 }; }).sort((a, b) => +b.steep - +a.steep || a.h - b.h).slice(0, 4).map(o => o.i);
    this.target = choose(out.length ? out : pool, random, aim, pool);
    this.at = this.target >= 0 ? low(this.target).q ?? openMiddleOf(run, this.target) : { ...run.end };
    // The path goes through the target; a target up against the start (never touched) gets the slide just below it.
    let from = { x: this.at.x, z: this.at.z };
    const r = Math.hypot(from.x, from.z);
    if (r < A.clear + 1) { const a = r > 0.5 ? Math.atan2(from.z, from.x) : random() * 2 * Math.PI; from = { x: Math.cos(a) * (A.clear + 1), z: Math.sin(a) * (A.clear + 1) }; }
    let pts = [...follow(run, from, 1, A.up).reverse(), from, ...follow(run, from, -1, A.down)];
    // On nearly level ground there is little slope to follow: it still slides a way, straight down from the start's side.
    if (pts.length < 24) {
      const g = uphill(run, from.x, from.z), L = Math.hypot(g.x, g.z), a = L > 0.02 ? Math.atan2(-g.z, -g.x) : Math.atan2(from.z, from.x);
      const add = 24 - pts.length, last = pts[pts.length - 1];
      for (let i = 1; i <= add; i++) pts.push({ x: last.x + Math.cos(a) * i, z: last.z + Math.sin(a) * i });
    }
    for (let k = 0; k < 4; k++) pts = pts.map((p, i) => i && i < pts.length - 1 ? { x: (pts[i - 1].x + 2 * p.x + pts[i + 1].x) / 4, z: (pts[i - 1].z + 2 * p.z + pts[i + 1].z) / 4 } : p);
    this.path = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 2)], b = pts[Math.min(pts.length - 1, i + 2)], L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      return { x: p.x, z: p.z, ux: (b.x - a.x) / L, uz: (b.z - a.z) / L, y: groundAt(run, p.x, p.z) };
    });
    const high: { piece: number; s: number; lat: number }[] = [], posts = supportsOf(run);
    for (const i of pool) {
      let s = Infinity;
      for (const q of openPointsOf(run, i)) {
        const n = this.near(q.x, q.z), over = q.y - groundAt(run, q.x, q.z);
        if (n && over < A.deep * this.across(n.s, n.lat) + 0.2) s = Math.min(s, n.s);
      }
      if (i === this.target && s === Infinity) s = this.near(this.at.x, this.at.z)?.s ?? 1;
      if (s < Infinity) { this.due.push({ piece: i, s }); continue; }
      // High over it, but its posts stand in it: swept from under the few nearest the middle of the slide.
      const m = openMiddleOf(run, i), n = this.near(m.x, m.z);
      if (n && posts[i].posts && !run.placements[i].geom.def.machine) high.push({ piece: i, s: n.s, lat: Math.abs(n.lat) });
    }
    for (const o of high.sort((a, b) => a.lat - b.lat).slice(0, A.swept)) this.due.push({ piece: o.piece, s: o.s });
    this.due.sort((a, b) => a.s - b.s);
    const m = this.path[Math.floor(this.path.length * 0.55)];
    this.mid = { x: m.x, y: Math.max(m.y + 3, (m.y + this.at.y) / 2), z: m.z };
    if (this.target < 0) this.done = true;
  }
  /** The nearest point of the path: how far along, and how far to the side; null if it is off the sides or the ends. */
  near(x: number, z: number): { s: number; lat: number; ux: number; uz: number } | null {
    let best = -1, bd = Infinity;
    for (let i = 0; i < this.path.length; i++) { const p = this.path[i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = i; } }
    if (best < 0) return null;
    const p = this.path[best], dx = x - p.x, dz = z - p.z, on = dx * p.ux + dz * p.uz, lat = dx * -p.uz + dz * p.ux;
    if (Math.abs(lat) > this.halfAt(best) || on < -1.5 || on > 4) return null;
    return { s: best + on, lat, ux: p.ux, uz: p.uz };
  }
  halfAt(s: number) { const A = AVALANCHE; return A.halfTop + (A.half - A.halfTop) * smooth(0, 30, s); }
  /** How much of its depth it has at `lat` across: full in the middle, nothing at the sides. */
  private across(s: number, lat: number) { return Math.sqrt(Math.max(0, 1 - (lat / this.halfAt(s)) ** 2)); }
  get stops() { const A = AVALANCHE; return A.go + A.gain / 2 + this.path.length / A.speed + 0.8; }
  get front() {
    const A = AVALANCHE, t = Math.max(0, this.t - A.go), end = this.path.length;
    const s = t < A.gain ? A.speed * t * t / (2 * A.gain) : A.speed * (t - A.gain / 2);
    // It runs out over the last stretch instead of stopping dead.
    const soft = end - 10;
    return s < soft ? s : soft + 10 * (1 - Math.exp(-(s - soft) / 10));
  }
  get speed() { const A = AVALANCHE, t = this.t - A.go; return t <= 0 ? 0 : A.speed * Math.min(1, t / A.gain) * Math.max(0, 1 - Math.max(0, this.t - this.stops + 1.2) / 1.2); }
  /** The snow it leaves: hardly any where it started, deepest at the bottom. */
  private leaves(s: number, lat: number) { const end = this.path.length; return AVALANCHE.left * smooth(end * 0.35, end * 0.85, s) * (1 - smooth(end - 3, end + 3, s)) * this.across(s, lat) ** 0.7; }
  depthAt(s: number, lat: number) {
    const A = AVALANCHE, back = this.front - s;
    if (this.t < A.go || back < 0 || s < 0) return 0;
    const nose = Math.min(1, back / 2.5) ** 0.6, tail = Math.exp(-Math.max(0, back - 4) / (A.body * 0.5));
    const calm = smooth(this.stops - 1, this.stops + 0.6, this.t), rest = this.leaves(s, lat);
    return Math.max(rest * Math.min(1, back / 6), A.deep * nose * tail * this.across(s, lat) * (1 - calm));
  }
  get focus(): P3 | null {
    // The middle of the slope, then down after the front.
    if (this.done) return null;
    const n = this.path.length, i = Math.floor(n * 0.55), k = Math.min(n * 0.88, this.front - 6), p = this.path[Math.floor(k)];
    if (k <= i) return this.mid;
    const u = Math.min(1, (k - i) / 8), y = this.mid.y - this.path[i].y;
    return { x: this.mid.x + (p.x - this.mid.x) * u, y: this.mid.y + (p.y + y - this.mid.y) * u, z: this.mid.z + (p.z - this.mid.z) * u };
  }
  get shot() {
    // From below and to one side, looking up the slope it comes down.
    const n = this.path.length, a = this.path[0] ?? this.at, b = this.path[n - 1] ?? this.at, dx = a.x - b.x, dz = a.z - b.z, L = Math.hypot(dx, dz) || 1;
    return { radius: 50, phi: 1.2, toward: { x: this.mid.x + (dx + dz * 0.7) / L * 20, z: this.mid.z + (dz - dx * 0.7) / L * 20 } };
  }
  /** How hard the ground shakes, 0 to 1. */
  get level() { return this.done ? 0 : Math.min(1, this.speed / AVALANCHE.speed); }
  step(sim: Sim, dt: number) {
    this.t += dt;
    const A = AVALANCHE;
    if (this.said === 0 && this.t >= A.crack) {
      this.said = 1;
      const p = this.path[0], h = this.halfAt(0), points: { x: number; z: number }[] = [];
      for (let i = -4; i <= 4; i++) { const u = i / 4, w = (this.random() - 0.5) * 1.6 - (1 - u * u) * 3; points.push({ x: p.x - p.uz * u * h + p.ux * w, z: p.z + p.ux * u * h + p.uz * w }); }
      this.events.push({ type: 'world', what: 'slab', secs: this.stops - A.crack, points });
    }
    const front = this.front, hit: number[] = [];
    while (this.t >= A.go && this.due.length && this.due[0].s <= front) hit.push(this.due.shift()!.piece);
    if (hit.length) this.breakNow(sim, hit.filter(p => !sim.broken.has(p)));
    // Marbles in the snow go with it, and ride up on top.
    if (this.t >= A.go && this.said < 2) {
      const f = 1 - Math.exp(-A.drag * sim.scale * dt), v0 = this.speed * A.carry;
      for (const m of sim.marbles) {
        if (m.home || m.riding) continue;
        const p = m.body.translation(), n = this.near(p.x, p.z);
        if (!n || sheltered(this.run, p)) continue;
        const depth = this.depthAt(n.s, n.lat), over = p.y - sim.terrain.height(p.x, p.z);
        const wet = Math.min(1, Math.max(0, (depth - over) / (2 * MR) + 0.5));
        if (!(wet > 0) || depth < 0.1) continue;
        const v = m.body.linvel(), slope = (sim.terrain.height(p.x + n.ux, p.z + n.uz) - sim.terrain.height(p.x - n.ux, p.z - n.uz)) / 2;
        const rise = slope * v0 + 3 * Math.min(1, Math.max(0, depth - over + MR));
        m.body.setLinvel({ x: v.x + (n.ux * v0 - v.x) * f * wet, y: v.y + (rise - v.y) * f * wet + sim.g * dt * wet, z: v.z + (n.uz * v0 - v.z) * f * wet }, true);
      }
    }
    if (this.said === 1 && this.t >= this.stops + 0.7) {
      this.said = 2;
      const ground = this.pile(sim.terrain);
      // The snow is solid now. A marble still in it is on top of it: it floated up as it slowed.
      for (const m of sim.marbles) { const p = m.body.translation(), g = ground.height(p.x, p.z); if (g > sim.terrain.height(p.x, p.z) + 0.05 && p.y < g + MR && p.y > sim.terrain.height(p.x, p.z) - 1) m.body.setTranslation({ x: p.x, y: g + MR + 0.02, z: p.z }, true); }
      sim.setTerrain(ground);
      this.events.push({ type: 'world', what: 'settle', ground });
    }
    if (this.t >= this.stops + 2) this.done = true;
  }
  /** The ground with the snow it leaves on it (never on the start's pad, the finish, or into a piece still standing). */
  private pile(land: Terrain): Terrain {
    const n = 2 * REACH / CELL + 1, h = land.grid ? Float32Array.from(land.grid.h) : new Float32Array(n * n).fill(land.outer), end = this.run.end;
    const stands = breakable(this.run).filter(i => !this.hit.includes(i) && !this.fell.includes(i)).flatMap(i => openPointsOf(this.run, i)).filter(q => this.near(q.x, q.z));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = -REACH + i * CELL, z = -REACH + j * CELL, at = this.near(x, z);
      if (!at) continue;
      let up = this.leaves(at.s, at.lat) * smooth(AVALANCHE.clear, AVALANCHE.clear + 5, Math.hypot(x, z)) * smooth(AVALANCHE.finish - 3, AVALANCHE.finish + 2, Math.hypot(x - end.x, z - end.z));
      for (const q of stands) if (Math.abs(q.x - x) < 3 && Math.abs(q.z - z) < 3) up = Math.min(up, Math.max(0, q.y - 1.2 - h[j * n + i]));
      h[j * n + i] += up;
    }
    return gridTerrain(land.id, land.seed, land.outer, land.water, h, land.snow);
  }
}; }
