import type RAPIER_NS from '@dimforge/rapier3d-compat';
import type { Sim, Marble } from './sim';
import type { PlacedMachine } from './run';
import type { Vec } from './pieces';
import { MR, G0 } from './constants';

/** Something a mechanism did that the game may want to make a noise or a picture for. */
export interface MachineEvent { type: 'plop' | 'flush' | 'drum' | 'load' | 'unload'; piece: number; which?: number }

export interface Machine {
  readonly kind: PlacedMachine['kind'];
  readonly piece: number;
  step(sim: Sim, dt: number): void;
  /** Lets a rebuilt machine carry on from where the old one was (a wheel keeps its angle). */
  adopt?(old: Machine): void;
}

const near = (p: Vec, q: Vec, r: number) => (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2 < r * r;

/** Marbles pour into the bowl and wait on a plug. When enough have gathered, it flushes them down the drain. */
export class Toilet implements Machine {
  readonly kind = 'toilet';
  readonly piece: number;
  count = 0;                 // marbles waiting in the bowl
  flushing = 0;              // seconds of flush left; 0 when the plug is shut
  flushes = 0;
  private plug: RAPIER_NS.Collider;
  private inside = new Set<Marble>();

  constructor(readonly spec: Extract<PlacedMachine, { kind: 'toilet' }>, sim: Sim) {
    this.piece = spec.piece;
    this.plug = sim.addFixed(sim.RAPIER.ColliderDesc.cylinder(0.04, 0.52).setTranslation(spec.c.x, spec.plugY, spec.c.z).setFriction(0.6).setRestitution(0.1));
  }

  step(sim: Sim, dt: number) {
    const s = this.spec, now = new Set<Marble>();
    let atPlug = false;
    for (const m of sim.marbles) {
      if (m.ride || m.hop) continue;
      const p = m.body.translation(), dx = p.x - s.c.x, dz = p.z - s.c.z;
      if (dx * dx + dz * dz > s.rimR * s.rimR || p.y < s.plugY - 0.15 || p.y > s.c.y + 0.7) continue;
      now.add(m);
      if (!this.inside.has(m)) sim.emit({ type: 'plop', piece: this.piece });
      if (Math.abs(p.y - s.plugY) < MR + 0.12) atPlug = true;
      if (!this.flushing) m.held = true;
    }
    this.inside = now; this.count = now.size;
    if (this.flushing > 0) {
      this.flushing -= dt;
      if (this.flushing <= 0) {
        if (atPlug) this.flushing = 0.05;                       // never shut the plug on a marble
        else { this.flushing = 0; this.plug.setEnabled(true); }
      }
    } else if (this.count >= s.need) {
      this.flushing = 0.9 * Math.sqrt(G0 / sim.g); this.flushes++;
      this.plug.setEnabled(false);
      for (const m of now) m.body.wakeUp();
      sim.emit({ type: 'flush', piece: this.piece });
    }
  }
}

/** Marbles leave the lip of the track, bounce across the drums and a cymbal, and drop back into the track. */
export class Drums implements Machine {
  readonly kind = 'drums';
  readonly piece: number;
  /** When each pad was last hit, by the simulation clock. For the bounce animation. */
  hitAt: number[];

  constructor(readonly spec: Extract<PlacedMachine, { kind: 'drums' }>, sim: Sim) {
    this.piece = spec.piece;
    this.hitAt = spec.pads.map(() => -10);
    for (const p of spec.pads) sim.addFixed(sim.RAPIER.ColliderDesc.cylinder(0.15, p.r).setTranslation(p.x, p.y - 0.15, p.z).setFriction(0.6).setRestitution(0.5));
  }

  step(sim: Sim) {
    const s = this.spec, hx = Math.cos(s.yaw), hz = Math.sin(s.yaw);
    for (const m of sim.marbles) {
      if (m.ride || m.hop || m.at < 0 || m.at >= s.out) continue;
      const p = m.body.translation(), along = (p.x - s.lip.x) * hx + (p.z - s.lip.z) * hz;
      if (along < -0.12 || !near(p, s.lip, 0.6)) continue;
      this.bounce(sim, m, 0);
    }
  }

  private bounce(sim: Sim, m: Marble, leg: number) {
    const s = this.spec;
    if (leg < s.pads.length) {
      const pad = s.pads[leg];
      sim.launch(m, { x: pad.x, y: pad.y + MR, z: pad.z }, leg === 0 ? 0.35 : 0.8, () => {
        this.hitAt[leg] = sim.clock;
        sim.emit({ type: 'drum', piece: this.piece, which: leg });
        this.bounce(sim, m, leg + 1);
      });
    } else sim.launch(m, s.land, 0.7, () => sim.setDown(m, s.out + 2));
  }
}

/** Buckets on a turning wheel pick marbles up at the bottom and set them down at the top. */
export class Wheel implements Machine {
  readonly kind = 'wheel';
  readonly piece: number;
  angle = 0;                                   // turns clockwise seen from the right of the track, so the top moves forward
  riders: (Marble | null)[];
  static readonly SPEED = 0.55;                // radians a second: a motor, so the same on every world
  private static readonly RELEASE = 1.47;      // just past the top
  private stop: RAPIER_NS.Collider;

  constructor(readonly spec: Extract<PlacedMachine, { kind: 'wheel' }>, sim: Sim) {
    this.piece = spec.piece;
    this.riders = Array.from({ length: spec.seats }, () => null);
    // A stop at the end of the track, so marbles wait for a bucket.
    const hx = Math.cos(spec.yaw), hz = Math.sin(spec.yaw);
    this.stop = sim.addFixed(sim.RAPIER.ColliderDesc.cuboid(0.05, 0.6, 0.6)
      .setTranslation(spec.dock.x + hx * 0.28, spec.dock.y + 0.25, spec.dock.z + hz * 0.28)
      .setRotation({ x: 0, y: Math.sin(-spec.yaw / 2), z: 0, w: Math.cos(-spec.yaw / 2) }).setFriction(0.6).setRestitution(0.05));
  }

  adopt(old: Machine) { if (old instanceof Wheel) this.angle = old.angle; }

  /** Where seat `k` is: on the wheel's rim, in the upright plane that runs along the track. */
  seat(k: number): Vec & { phi: number } {
    const s = this.spec, phi = this.angle + (k / s.seats) * Math.PI * 2, c = Math.cos(phi) * s.radius;
    return { x: s.c.x + Math.cos(s.yaw) * c, y: s.c.y + Math.sin(phi) * s.radius, z: s.c.z + Math.sin(s.yaw) * c, phi };
  }

  step(sim: Sim, dt: number) {
    const s = this.spec, TAU = Math.PI * 2;
    this.angle = (((this.angle - Wheel.SPEED * dt) % TAU) + TAU) % TAU;
    for (let k = 0; k < s.seats; k++) {
      const at = this.seat(k), phi = ((at.phi % TAU) + TAU) % TAU, m = this.riders[k];
      if (m) {
        if (!m.ride) { this.riders[k] = null; continue; }
        m.ride.blend = Math.min(1, m.ride.blend + dt * 4);
        const b = m.ride.blend * m.ride.blend * (3 - 2 * m.ride.blend), f = m.ride.from;
        m.body.setTranslation({ x: f.x + (at.x - f.x) * b, y: f.y + (at.y + 0.08 - f.y) * b, z: f.z + (at.z - f.z) * b }, true);
        m.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        if (phi <= Wheel.RELEASE && phi > Wheel.RELEASE - 0.25) {
          this.riders[k] = null; m.ride = null;
          sim.emit({ type: 'unload', piece: this.piece });
          sim.launch(m, s.land, 0.35, () => sim.setDown(m, s.out + 2));
        }
      } else if (Math.abs(phi - 1.5 * Math.PI) < 0.13) {
        // An empty bucket at the bottom takes the marble waiting nearest the stop.
        let pick: Marble | null = null, best = 0.75 * 0.75;
        for (const c of sim.marbles) {
          if (c.ride || c.hop || c.at < 0 || c.at >= s.out) continue;
          const p = c.body.translation(), d = (p.x - s.dock.x) ** 2 + (p.y - s.dock.y) ** 2 + (p.z - s.dock.z) ** 2;
          if (d < best) { best = d; pick = c; }
        }
        if (pick) {
          const p = pick.body.translation();
          sim.carry(pick, { machine: this, seat: k, blend: 0, from: { x: p.x, y: p.y, z: p.z } });
          this.riders[k] = pick;
          sim.emit({ type: 'load', piece: this.piece });
        }
      }
    }
    void this.stop;
  }
}

export function buildMachine(spec: PlacedMachine, sim: Sim): Machine {
  return spec.kind === 'toilet' ? new Toilet(spec, sim) : spec.kind === 'drums' ? new Drums(spec, sim) : new Wheel(spec, sim);
}
