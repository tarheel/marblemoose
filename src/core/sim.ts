import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { Swept, colliderMesh } from './sweep';
import { MeshData, FinishZone } from './pieces';
import { R, MR, G0, LIN_DAMP, ANG_DAMP, SPAWN_SPEED, FLOW_RISE, BLOWER_SPEED, BLOWER_GRIP } from './constants';

type Rapier = typeof RAPIER_NS;

export interface Marble {
  body: RAPIER_NS.RigidBody;
  at: number;        // nearest track sample, or -1 once it has left the track
  lost: number;      // seconds since it was last in the track
  rest: number;      // seconds it has sat still
  age: number;
  home: boolean;
  homeFor: number;
  tag: number;       // free for the renderer
}

export const STEP = 1 / 120;

/** The physics world: ground, one track, marbles. No rendering in here, so tests can run it in Node. */
export class Sim {
  readonly world: RAPIER_NS.World;
  marbles: Marble[] = [];
  home = 0;
  g = G0;
  private track: RAPIER_NS.RigidBody | null = null;
  private swept: Swept | null = null;
  private finish: FinishZone | null = null;
  private clock = 0;

  constructor(private RAPIER: Rapier) {
    this.world = new RAPIER.World({ x: 0, y: -G0, z: 0 });
    this.world.timestep = STEP;
    const ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -1, 0));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(5000, 1, 5000).setFriction(0.9).setRestitution(0.3), ground);
  }

  private get scale() { return Math.sqrt(this.g / G0); }

  setGravity(g: number) {
    this.g = g;
    this.world.gravity = { x: 0, y: -g, z: 0 };
    for (const m of this.marbles) { m.body.setLinearDamping(LIN_DAMP * this.scale); m.body.setAngularDamping(ANG_DAMP * this.scale); m.body.wakeUp(); }
  }

  /** Swaps in a new track. Marbles already rolling keep going. */
  setTrack(swept: Swept, extras: MeshData[], finish: FinishZone | null) {
    const RAPIER = this.RAPIER;
    if (this.track) this.world.removeRigidBody(this.track);
    this.track = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const flags = RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED;
    const mesh = colliderMesh(swept);
    if (mesh.indices.length) this.world.createCollider(RAPIER.ColliderDesc.trimesh(mesh.vertices, mesh.indices, flags).setFriction(0.6).setRestitution(0.15), this.track);
    for (const e of extras) {
      this.world.createCollider(RAPIER.ColliderDesc.trimesh(Float32Array.from(e.verts), Uint32Array.from(e.idx), flags).setFriction(0.7).setRestitution(0.2), this.track);
    }
    this.swept = swept; this.finish = finish;
    for (const m of this.marbles) { m.at = -1; m.lost = 1; m.body.wakeUp(); }
  }

  /** Drops a marble into the top of the track with a small push. */
  spawn(): Marble | null {
    const sw = this.swept, RAPIER = this.RAPIER;
    if (!sw || sw.n < 4) return null;
    const c = 6, d = R - MR - 0.01, v = SPAWN_SPEED * this.scale;
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(sw.P[c] - sw.N[c] * d, sw.P[c + 1] - sw.N[c + 1] * d, sw.P[c + 2] - sw.N[c + 2] * d)
      .setLinvel(sw.T[c] * v, sw.T[c + 1] * v, sw.T[c + 2] * v)
      .setLinearDamping(LIN_DAMP * this.scale).setAngularDamping(ANG_DAMP * this.scale)
      .setCcdEnabled(true).setCanSleep(false);
    const body = this.world.createRigidBody(desc);
    this.world.createCollider(RAPIER.ColliderDesc.ball(MR).setDensity(2.5).setFriction(0.6).setRestitution(0.3), body);
    const m: Marble = { body, at: 2, lost: 0, rest: 0, age: 0, home: false, homeFor: 0, tag: 0 };
    this.marbles.push(m);
    return m;
  }

  remove(m: Marble) {
    const i = this.marbles.indexOf(m);
    if (i >= 0) this.marbles.splice(i, 1);
    this.world.removeRigidBody(m.body);
  }

  clearMarbles() { while (this.marbles.length) this.remove(this.marbles[0]); this.home = 0; }

  /** Finds the track sample nearest a marble: close to where it was last, or anywhere if it got away. */
  private locate(m: Marble, p: { x: number; y: number; z: number }) {
    const sw = this.swept;
    if (!sw) { m.at = -1; return; }
    let lo = 0, hi = sw.n - 1;
    if (m.at >= 0 && m.lost < 0.25) { lo = Math.max(0, m.at - 12); hi = Math.min(sw.n - 1, m.at + 24); }
    else if (Math.floor(this.clock * 8) === Math.floor((this.clock - STEP) * 8)) return;   // full search 8 times a second
    let best = -1, bd = (R + 0.05) * (R + 0.05);
    for (let i = lo; i <= hi; i++) {
      const dx = p.x - sw.P[3 * i], dy = p.y - sw.P[3 * i + 1], dz = p.z - sw.P[3 * i + 2], d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bd) { bd = d2; best = i; }
    }
    if (best >= 0) { m.at = best; m.lost = 0; } else { m.lost += STEP; if (m.lost > 0.25) m.at = -1; }
  }

  /** Advances the world by one fixed step. */
  step() {
    this.world.step();
    this.clock += STEP;
    const sw = this.swept, f = this.finish;
    for (const m of this.marbles) {
      const p = m.body.translation(), v = m.body.linvel();
      m.age += STEP;
      this.locate(m, p);
      if (sw && m.at >= 0 && sw.flow[m.at]) {
        // Air in a lift tube drags the marble toward the air's own speed along the tube.
        const c = 3 * m.at, along = v.x * sw.T[c] + v.y * sw.T[c + 1] + v.z * sw.T[c + 2];
        const rise = sw.flow[m.at] === FLOW_RISE;
        const target = rise ? BLOWER_SPEED : SPAWN_SPEED * this.scale;
        const grip = rise ? BLOWER_GRIP : 14 * this.scale;
        const dv = (target - along) * (1 - Math.exp(-grip * STEP));
        m.body.setLinvel({ x: v.x + sw.T[c] * dv, y: v.y + sw.T[c + 1] * dv, z: v.z + sw.T[c + 2] * dv }, true);
      }
      if (f && !m.home) {
        const dx = p.x - f.x, dz = p.z - f.z;
        if (dx * dx + dz * dz < f.r * f.r && p.y < f.rim + 0.1 && p.y > f.y - 0.5) { m.home = true; this.home++; }
      }
      if (m.home) m.homeFor += STEP;
      m.rest = v.x * v.x + v.y * v.y + v.z * v.z < 0.02 ? m.rest + STEP : 0;
    }
  }
}
