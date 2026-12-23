/**
 * The Great Red Storm (Jupiter only): a piece of the Great Red Spot, a wide slow wheel of red and cream cloud with a calm
 * eye, drifts across the run. It turns anticlockwise, as the real one does. Marbles it passes over are lifted off the track
 * and carried round it in one great circle; light pieces (plain track, no mechanisms) near its middle are taken up too,
 * go round with them, and are thrown clear.
 */
import type { Run } from '../run';
import type { Sim } from '../sim';
import { Disaster, choose, exposed, groundAt, openMiddleOf, openPointsOf, sheltered } from '../disasters';
import { turned } from './turn';

/**
 * secs: how long it lasts; form, fade: seconds to spin up and die away; reach: how far out it pulls; ring: how far from
 * the middle things go round; eye: the calm middle; swirl: how fast the wind goes round at the ring (at Earth's gravity);
 * high: how high over the ground marbles ride, at least (always a little over the target); take: how near its middle a piece must be; most: at most this many pieces;
 * ride: seconds a piece goes round before it is thrown.
 */
export const RED_STORM = { secs: 15, form: 2, fade: 2, reach: 19, ring: 10.5, eye: 3, swirl: 7, high: 7, take: 7, most: 5, ride: 4.5 };

type P3 = { x: number; y: number; z: number };

export interface RedStorm extends Disaster {
  readonly kind: 'redstorm';
  readonly target: number;
  readonly dir: { x: number; z: number };
  /** Its middle, on the ground, and how strong it is, 0 to 1. */
  readonly base: P3;
  readonly level: number;
  /** How high over its base marbles ride round it. */
  readonly high: number;
}

let made: (new (run: Run, random: () => number, broken?: ReadonlySet<number>, aim?: number) => RedStorm) | null = null;
export function redStorm(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1): RedStorm {
  made ??= make();
  return new made(run, random, broken, aim);
}

const ease = (k: number) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };

function make() { return class extends Disaster implements RedStorm {
  readonly kind = 'redstorm' as const;
  readonly target: number;
  readonly dir: { x: number; z: number };
  private readonly mid: P3;
  readonly high: number;
  private readonly speed: number;
  /** The pieces it may take: middle, and when it took them. */
  private readonly light = new Map<number, P3>();
  private readonly taken = new Map<number, { at: number; from: P3; r: number; a: number; n: number }>();
  private flicker = 0;
  constructor(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1) {
    super(run, random);
    const pool = exposed(run, broken), lines = run.lines;
    const light = pool.filter(i => !run.placements[i].geom.def.machine && !lines.some(l => i >= l.from && i <= (l.to >= 0 ? l.to : run.placements.length - 1)));
    this.target = choose(light.length ? light : pool, random, aim, pool);
    this.mid = this.target >= 0 ? openMiddleOf(run, this.target) : { ...run.end };
    this.high = Math.max(RED_STORM.high, this.mid.y - groundAt(run, this.mid.x, this.mid.z) + 3);
    for (const i of light) this.light.set(i, openMiddleOf(run, i));
    if (this.target >= 0) this.light.set(this.target, this.mid);
    const a = random() * 2 * Math.PI;
    this.dir = { x: Math.cos(a), z: Math.sin(a) };
    let far = 6;
    for (const i of pool) for (const q of openPointsOf(run, i)) far = Math.max(far, Math.abs((q.x - this.mid.x) * this.dir.x + (q.z - this.mid.z) * this.dir.z));
    // It drifts: slow enough that what it lifts goes round a few times.
    this.speed = Math.min(4.2, (2 * far + RED_STORM.ring) / RED_STORM.secs);
    if (this.target < 0) this.done = true;
    this.events.push({ type: 'world', what: 'spin', secs: RED_STORM.secs });
  }
  /** It is over the target 40% of the way through. */
  get base(): P3 {
    const s = (this.t - RED_STORM.secs * 0.4) * this.speed, x = this.mid.x + this.dir.x * s, z = this.mid.z + this.dir.z * s;
    return { x, y: groundAt(this.run, x, z), z };
  }
  get level() { const S = RED_STORM, t = this.t; return t >= S.secs ? 0 : ease(Math.min(t / S.form, (S.secs - t) / S.fade)); }
  get focus(): P3 | null {
    if (this.done) return null;
    const b = this.base, dx = b.x - this.mid.x, dz = b.z - this.mid.z, k = Math.min(0.6, 12 / Math.max(1e-6, Math.hypot(dx, dz)));
    return { x: this.mid.x + dx * k, y: Math.max(b.y + 4, this.mid.y * 0.6 + b.y * 0.4), z: this.mid.z + dz * k };
  }
  /** From well above, so its spiral and its eye show. */
  get shot() { return { radius: 56, phi: 0.88 }; }
  /** Where a piece it has taken is now, going round. */
  private round(o: { at: number; from: P3; r: number; a: number; n: number }) {
    const S = RED_STORM, t = this.t - o.at, b = this.base, k = ease(t / 2.2), r = o.r + (S.ring - 1 + o.n * 0.9 - o.r) * k;
    // Anticlockwise seen from above: with y up, that is falling angles in (x, z).
    const a = o.a - 1.25 * (t - 1.1 * (1 - Math.exp(-t / 1.1)));
    return { x: b.x + Math.cos(a) * r, y: o.from.y + (b.y + this.high + 3 + o.n * 1.2 - o.from.y) * k, z: b.z + Math.sin(a) * r, turn: turned(1.1 * t, 0.5 * Math.sin(t * 1.3 + o.n) * k), a };
  }
  step(sim: Sim, dt: number) {
    this.t += dt;
    const S = RED_STORM, b = this.base, lv = this.level;
    if (lv > 0.6 && this.t < S.secs - S.fade - 1.5) {
      const hit: number[] = [];
      for (const [i, m] of this.light) {
        if (sim.broken.has(i) || this.taken.has(i)) continue;
        const d = Math.hypot(m.x - b.x, m.z - b.z), mine = i === this.target && this.t >= S.secs * 0.4;
        // The target when the storm's middle reaches it; others within reach of the middle, one at a time.
        if (!mine && (i === this.target ? d > S.eye : d > S.take || this.taken.size >= S.most - 1 || this.random() > dt * 0.9)) continue;
        const o = { at: this.t, from: m, r: d, a: Math.atan2(m.z - b.z, m.x - b.x), n: this.taken.size };
        this.taken.set(i, o); this.held.set(i, this.round(o));
        hit.push(i);
      }
      if (hit.length) this.breakNow(sim, hit);
    }
    // Lightning flickers inside it, as it does in Jupiter's real storms.
    if (this.flicker < 3 && this.t > 2.5 + 4 * this.flicker) { this.flicker++; this.events.push({ type: 'far' }); }
    for (const [i, h] of this.held) {
      if (h.v) continue;
      const o = this.taken.get(i)!, { a, ...q } = this.round(o);
      Object.assign(h, q);
      // Thrown off the way it was going, and outward.
      if (this.t > o.at + S.ride + o.n * 0.35 || lv < 0.15) { h.v = { x: Math.sin(a) * 11 + Math.cos(a) * 4, y: 3, z: -Math.cos(a) * 11 + Math.sin(a) * 4 }; h.spin = { x: 1.2, y: 2, z: 0.7 }; }
    }
    if (lv > 0) {
      const k = 2.2 * sim.scale, s = sim.scale;
      for (const m of sim.marbles) {
        if (m.home || m.riding) continue;
        const p = m.body.translation(), dx = p.x - b.x, dz = p.z - b.z, r = Math.hypot(dx, dz);
        if (r > S.reach || p.y > b.y + this.high + 22 || sheltered(this.run, p)) continue;
        // Full wind round the ring, weaker toward the edge and calm in the eye; it draws things to the ring and holds them up there.
        const f = lv * (r < S.ring ? ease((r + 1) / S.eye) : ease((S.reach - r) / (S.reach - S.ring))), ux = r > 1e-3 ? dx / r : 1, uz = r > 1e-3 ? dz / r : 0;
        const swirl = S.swirl * s * Math.min(1, r / S.ring), inn = (S.ring - r) * 0.8 * s;
        const want = this.high + 1.5 * Math.sin(this.t * 0.8 + m.racer * 1.7), up = Math.max(-3, Math.min(4, (b.y + want - p.y) * 1.2)) * s;
        const v = m.body.linvel(), g = 1 - Math.exp(-k * f * dt);
        const ax = uz * swirl + ux * inn + this.dir.x * this.speed, az = -ux * swirl + uz * inn + this.dir.z * this.speed;
        m.body.setLinvel({ x: v.x + (ax - v.x) * g, y: v.y + (up - v.y) * g + sim.g * dt * Math.min(1, f * 1.6), z: v.z + (az - v.z) * g }, true);
      }
    }
    if (this.t >= S.secs + 0.5) this.done = true;
  }
}; }
