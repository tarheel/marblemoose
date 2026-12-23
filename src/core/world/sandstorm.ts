/**
 * Sandstorm (the Desert only): a wall of dust as high as a hill rolls in and swallows the run, and the wind behind its front
 * blows for a while in gusts. Marbles on open track are pushed sideways by it, some right over the edge; in a tube, a
 * tunnel or a mechanism they are sheltered. Its strongest gusts bring down the target, and then a tall piece or two.
 */
import type { Run } from '../run';
import type { Sim } from '../sim';
import { Disaster, choose, exposed, openMiddleOf, openPointsOf, groundAt, sheltered } from '../disasters';

/**
 * come: seconds for the front to cross to the far side; blow: how long it blows after; clear: seconds to die down. from,
 * past: how far off the front starts and ends. wind: the push on a marble, as a share of gravity, at an ordinary moment;
 * a gust is up to twice that. gusts: the moments its strongest ones bring a piece down.
 */
export const SANDSTORM = { come: 5, blow: 8, clear: 4, from: 150, past: 60, wind: 0.75, top: 14, gusts: [6, 8.2, 10.6] };

type P3 = { x: number; y: number; z: number };

export interface Sandstorm extends Disaster {
  readonly kind: 'sandstorm';
  readonly target: number;
  /** The way the wind blows, and the middle of the run. */
  readonly dir: { x: number; z: number };
  readonly centre: P3;
  /** How far along `dir` from the middle the front is. */
  readonly front: number;
  /** How strong the storm is once it is on you, 0 to 1, and its gusts now (about 0.6 to 2). */
  readonly level: number;
  readonly gust: number;
}

let made: (new (run: Run, random: () => number, broken?: ReadonlySet<number>, aim?: number) => Sandstorm) | null = null;
export function sandstorm(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1): Sandstorm {
  made ??= make();
  return new made(run, random, broken, aim);
}

function make() { return class extends Disaster implements Sandstorm {
  readonly kind = 'sandstorm' as const;
  readonly target: number;
  readonly dir: { x: number; z: number };
  readonly centre: P3;
  private readonly doomed: number[] = [];
  private next = 0;
  constructor(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1) {
    super(run, random);
    const pool = exposed(run, broken);
    // How far each piece stands up into the wind; the tall ones go.
    const tall = (i: number) => Math.max(...openPointsOf(run, i).map(q => q.y - groundAt(run, q.x, q.z)));
    const by = [...pool].sort((a, b) => tall(b) - tall(a));
    this.target = choose(by.slice(0, 3), random, aim, pool);
    if (this.target >= 0) this.doomed = [this.target, ...by.filter(i => i !== this.target).slice(0, Math.min(SANDSTORM.gusts.length - 1, Math.floor(pool.length / 4)))];
    const a = random() * 2 * Math.PI;
    this.dir = { x: Math.cos(a), z: Math.sin(a) };
    const all = pool.flatMap(i => openPointsOf(run, i));
    this.centre = all.length ? all.reduce((c, q) => ({ x: c.x + q.x / all.length, y: c.y + q.y / all.length, z: c.z + q.z / all.length }), { x: 0, y: 0, z: 0 }) : { ...run.end };
    if (this.target < 0) this.done = true;
    this.events.push({ type: 'world', what: 'dust', secs: SANDSTORM.come + SANDSTORM.blow + SANDSTORM.clear });
  }
  get front() { const S = SANDSTORM; return -S.from + (S.from + S.past) * Math.min(1, this.t / S.come); }
  get level() {
    const S = SANDSTORM, over = this.t - S.come - S.blow;
    return this.done ? 0 : over <= 0 ? 1 : Math.max(0, 1 - over / S.clear);
  }
  get gust() {
    const t = this.t;
    let g = 1 + 0.3 * Math.sin(t * 1.3) + 0.2 * Math.sin(t * 3.1 + 1) + 0.12 * Math.sin(t * 7.3 + 2);
    for (const at of SANDSTORM.gusts) g += 0.7 * Math.exp(-(((t - at + 0.15) / 0.45) ** 2));
    return Math.max(0.5, g);
  }
  get focus(): P3 | null {
    if (this.done) return null;
    const m = this.target >= 0 ? openMiddleOf(this.run, this.target) : this.centre;
    return { x: (m.x + this.centre.x) / 2, y: (m.y + this.centre.y) / 2 + 3, z: (m.z + this.centre.z) / 2 };
  }
  get shot() { return { radius: 40, phi: 1.36, toward: { x: this.centre.x - this.dir.x * 50, z: this.centre.z - this.dir.z * 50 } }; }
  step(sim: Sim, dt: number) {
    this.t += dt;
    const S = SANDSTORM, lv = this.level, front = this.front;
    if (this.next < this.doomed.length && this.t >= S.gusts[this.next]) {
      const p = this.doomed[this.next++];
      if (!sim.broken.has(p)) { this.events.push({ type: 'world', what: 'gust' }); this.breakNow(sim, [p]); }
    }
    if (lv > 0) {
      const sw = this.run.swept, a = S.wind * sim.g * this.gust * lv, top = S.top * sim.scale;
      for (const m of sim.marbles) {
        if (m.home || m.held || m.riding || (m.at >= 0 && sw.tube[m.at])) continue;
        const p = m.body.translation(), u = (p.x - this.centre.x) * this.dir.x + (p.z - this.centre.z) * this.dir.z;
        if (u > front || sheltered(this.run, p)) continue;
        // The wind pushes until the marble goes as fast as it does; near the ground, and on it, it blows less.
        const v = m.body.linvel(), along = v.x * this.dir.x + v.z * this.dir.z, low = m.at < 0 && p.y - sim.terrain.height(p.x, p.z) < 0.5 ? 0.3 : 1;
        const push = a * low * Math.max(0, 1 - along / top) * dt / m.heft;
        m.body.setLinvel({ x: v.x + this.dir.x * push, y: v.y, z: v.z + this.dir.z * push }, true);
      }
    }
    if (this.t >= S.come + S.blow + S.clear) this.done = true;
  }
}; }
