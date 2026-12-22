/**
 * UFO (the Moon only): a saucer flies in and hovers over the target piece, and its beam lifts that piece out of the run,
 * and every marble in the beam up into its hatch. Then it lets go of what it does not want: the piece and all marbles but
 * one fall back, and it shoots off with the one it kept (or with the piece, if it caught no marble). Marbles are real
 * bodies all the way: the beam is a drag toward the hatch, and inside the saucer they are held by the same kind of pull.
 */
import type { Run } from '../run';
import type { Marble, Sim } from '../sim';
import { Disaster, choose, exposed, groundAt, openMiddleOf, pointsOf, sheltered } from '../disasters';
import { turned } from './turn';

/**
 * come: seconds to fly in; beam: when the beam comes on; grab: when the piece tears loose; dump: when it lets go; leave
 * and gone: when it starts off and when it is out of sight. hover: how far over the run it stands. low, high: the beam's
 * radius at the ground and at the hatch. pet: where in the dome it keeps the marble it likes, from its middle. lift: seconds a marble takes from the ground to the hatch. most: marbles it has room for.
 */
export const UFO = { come: 3, beam: 3.6, grab: 4.6, dump: 11, leave: 12.4, gone: 15.4, hover: 9, low: 4.4, high: 1.9, lift: 4, most: 12, from: 110, up: 45, pet: { x: 0.75, y: 1.35 } };

type P3 = { x: number; y: number; z: number };

export interface Ufo extends Disaster {
  readonly kind: 'ufo';
  readonly target: number;
  /** Where the saucer is (its middle), how it leans, and the ground under it. */
  readonly ship: P3;
  readonly lean: { x: number; z: number };
  readonly foot: number;
  /** How bright the beam is, 0 to 1. */
  readonly beam: number;
  /** The marbles inside, the first of which it keeps. */
  readonly aboard: Marble[];
  /** Whether it goes off with the piece, having caught no marble. */
  readonly keepsPiece: boolean;
}

let made: (new (run: Run, random: () => number, broken?: ReadonlySet<number>, aim?: number) => Ufo) | null = null;
/** (The class is made on first use: disasters.ts may still be loading when this file is.) */
export function ufo(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1): Ufo {
  made ??= make();
  return new made(run, random, broken, aim);
}

const ease = (k: number) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };

function make() { return class extends Disaster implements Ufo {
  readonly kind = 'ufo' as const;
  readonly target: number;
  readonly aboard: Marble[] = [];
  keepsPiece = false;
  readonly foot: number;
  private readonly at: P3;
  private readonly spot: P3;
  private readonly come: { x: number; z: number };
  private readonly away: { x: number; z: number };
  private said = 0;
  private dumped = false;
  private free = new Set<Marble>();
  constructor(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1) {
    super(run, random);
    this.target = choose(exposed(run, broken), random, aim);
    this.at = this.target >= 0 ? openMiddleOf(run, this.target) : { ...run.end };
    this.foot = groundAt(run, this.at.x, this.at.z);
    // Clear of everything near it: over the highest track within 9 of the target.
    let top = this.at.y;
    for (let i = 0; i < run.placements.length; i++) for (const q of pointsOf(run, i)) if (Math.hypot(q.x - this.at.x, q.z - this.at.z) < 9) top = Math.max(top, q.y);
    this.spot = { x: this.at.x, y: Math.max(top + 6, this.at.y + UFO.hover), z: this.at.z };
    const a = random() * 2 * Math.PI, b = a + Math.PI * (0.6 + 0.8 * random());
    this.come = { x: Math.cos(a), z: Math.sin(a) }; this.away = { x: Math.cos(b), z: Math.sin(b) };
    if (this.target < 0) this.done = true;
    this.events.push({ type: 'world', what: 'arrive', secs: UFO.come });
  }
  get ship(): P3 {
    const U = UFO, s = this.spot, t = this.t;
    // In fast and braking hard, a last little dip past the spot; then a slow bob; then off, faster and faster.
    const k = Math.min(1, t / U.come), far = (1 - k) ** 3 * U.from, dip = Math.sin(Math.min(1, t / (U.come * 1.25)) * Math.PI) * 1.4;
    const bob = Math.sin(t * 1.7) * 0.25 * ease((t - U.come) / 1), go = Math.max(0, t - U.leave) / (U.gone - U.leave), off = go ** 3 * U.from * 1.6;
    return {
      x: s.x + this.come.x * far + this.away.x * off + Math.sin(t * 1.1) * 0.2,
      y: s.y + (1 - k) ** 2 * U.up - dip * (1 - ease((t - U.come) / 0.8)) + bob + go ** 2 * U.up,
      z: s.z + this.come.z * far + this.away.z * off + Math.cos(t * 0.9) * 0.2,
    };
  }
  get lean() {
    const U = UFO, brake = 0.5 * Math.sin(Math.min(1, this.t / U.come) * Math.PI), go = -0.6 * ease((this.t - U.leave) / 0.7);
    const wob = 0.04 * Math.sin(this.t * 2.3);
    return { x: this.come.x * brake + this.away.x * go + wob, z: this.come.z * brake + this.away.z * go + 0.04 * Math.cos(this.t * 1.9) };
  }
  get beam() {
    const U = UFO, t = this.t;
    if (t < U.beam || t >= U.leave) return 0;
    if (t >= U.dump) return Math.max(0, 1 - (t - U.dump) / 0.25);
    return ease((t - U.beam) / 0.7);
  }
  get focus(): P3 | null {
    if (this.done || this.t > UFO.leave + 1) return null;
    return { x: this.at.x, y: this.at.y + (this.spot.y - this.at.y) * 0.45, z: this.at.z };
  }
  get shot() { return { radius: 34, phi: 1.4, toward: { x: this.at.x + this.come.x * 20, z: this.at.z + this.come.z * 20 } }; }
  /** Where the piece it took is now. */
  private get hung() {
    const U = UFO, t = this.t;
    // Up the beam, slowly at first, turning and tipping; it hangs just under the hatch.
    const s = this.ship, m = this.at, k = ease((t - U.grab) / 4.2), hang = s.y - 3.4;
    return { x: m.x + (s.x - m.x) * k, y: m.y + (Math.max(m.y + 1, hang) - m.y) * k + 0.15 * Math.sin(t * 3), z: m.z + (s.z - m.z) * k, turn: turned(0.4 * (t - U.grab) ** 1.3, 0.35 * Math.sin((t - U.grab) * 0.9)) };
  }
  /** Where a marble aboard is kept: the first one up in the glass dome, the rest in a ring inside the hull. */
  private slot(i: number): P3 {
    const s = this.ship;
    if (i === 0) return { x: s.x + UFO.pet.x, y: s.y + UFO.pet.y, z: s.z };
    const a = i * 2.4;
    return { x: s.x + Math.cos(a) * 1.1, y: s.y - 0.1, z: s.z + Math.sin(a) * 1.1 };
  }
  step(sim: Sim, dt: number) {
    this.t += dt;
    const U = UFO, t = this.t, s = this.ship;
    if (this.said === 0 && t >= U.beam) { this.said = 1; this.events.push({ type: 'world', what: 'beam', secs: U.dump - U.beam }); }
    if (this.said === 1 && t >= U.grab) { this.said = 2; this.held.set(this.target, this.hung); this.breakNow(sim, [this.target]); }
    // The piece hangs in the beam until it is let go: with the rest, or (kept) out of sight.
    const held = this.held.get(this.target);
    if (held && !held.v) {
      Object.assign(held, this.hung);
      if (this.keepsPiece ? t >= U.gone : t >= U.dump + 0.5) { held.v = { x: this.away.x * -1.5, y: -1, z: this.away.z * -1.5 }; held.spin = { x: 0.8, y: 0.5, z: 0.6 }; }
    }
    if (!this.dumped && t >= U.dump) {
      this.dumped = true;
      this.keepsPiece = !this.aboard.length;
      for (const m of this.aboard.splice(1)) {
        this.free.add(m);
        const a = this.random() * 2 * Math.PI, v = 1.2 * sim.scale;
        // Out of the hatch it came in by: the pull that held it is gone and it falls.
        m.body.setLinvel({ x: Math.cos(a) * v, y: -1, z: Math.sin(a) * v }, true);
      }
      this.events.push({ type: 'world', what: 'dump', x: s.x, y: s.y - 1, z: s.z });
    }
    if (this.said === 2 && t >= U.leave) { this.said = 3; this.events.push({ type: 'world', what: 'depart' }); }
    // The beam: everything loose in it is drawn to its middle and up.
    const b = this.beam;
    if (b > 0 && t < U.dump) {
      const k = 1 - Math.exp(-6 * dt);
      for (const m of sim.marbles) {
        if (m.home || m.riding || this.aboard.includes(m)) continue;
        const p = m.body.translation(), dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz), up = (p.y - this.foot) / Math.max(1, s.y - this.foot);
        if (p.y > s.y || d > U.low + (U.high - U.low) * Math.max(0, up) || sheltered(this.run, p)) continue;
        if (s.y - p.y < 1.3 && d < 1.6) {
          if (this.aboard.length < U.most) { this.aboard.push(m); this.events.push({ type: 'world', what: 'caught', ...p }); }
          continue;
        }
        const v = m.body.linvel(), w = Math.max(2.5, (s.y - this.foot) / U.lift) * b;
        m.body.setLinvel({ x: v.x + (dx * 1.6 - dz * 0.5 - v.x) * k * b, y: v.y + (w - v.y) * k * b + sim.g * dt * b, z: v.z + (dz * 1.6 + dx * 0.5 - v.z) * k * b }, true);
      }
    }
    // Aboard: held at its place in the saucer, wherever the saucer goes.
    this.aboard.forEach((m, i) => {
      if (!sim.marbles.includes(m)) return;
      const p = m.body.translation(), q = this.slot(i), was = this.last;
      const vx = (s.x - was.x) / dt, vy = (s.y - was.y) / dt, vz = (s.z - was.z) / dt;
      m.body.setLinvel({ x: vx + (q.x - p.x) * 8, y: vy + (q.y - p.y) * 8 + sim.g * dt, z: vz + (q.z - p.z) * 8 }, true);
      m.rest = 0; m.age = Math.min(m.age, 100);
    });
    this.last = s;
    if (t >= U.gone) this.done = true;
  }
  /** Where the saucer was a step ago, for its speed. */
  private last: P3 = { x: 0, y: 0, z: 0 };
  /** Out of sight, what it kept is let go of (it falls far off, and is out like any marble on the ground). */
  dispose() { this.aboard.length = 0; }
}; }
