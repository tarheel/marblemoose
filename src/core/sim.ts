import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { Swept, colliderMesh } from './sweep';
import { MeshData, FinishZone, Vec } from './pieces';
import type { PlacedMachine } from './run';
import { Machine, MachineEvent, buildMachine } from './machines';
import { R, MR, G0, LIN_DAMP, ANG_DAMP, SPAWN_SPEED, FLOW_RISE, BLOWER_SPEED, BLOWER_GRIP, ROLL_LOSS } from './constants';

type Rapier = typeof RAPIER_NS;

export interface Marble {
  body: RAPIER_NS.RigidBody;
  at: number;        // nearest track sample, or -1 once it has left the track
  lost: number;      // seconds since it was last in the track
  rest: number;      // seconds it has sat still
  age: number;
  home: boolean;
  homeFor: number;
  energy: number;    // inside a loop: the marble's rolling energy on the way in (as q + 10/7 * height), else NaN
  held: boolean;     // waiting in a mechanism on purpose (so it is not tidied away for sitting still)
  /** In the air between two parts of a mechanism: where it will land, how long is left, and what happens then. */
  hop: { to: Vec; left: number; then: () => void } | null;
  /** Being carried by a mechanism. */
  ride: { machine: Machine; seat: number; blend: number; from: Vec } | null;
  tag: number;       // free for the renderer
}

export const STEP = 1 / 120;

/** The physics world: ground, one track, marbles. No rendering in here, so tests can run it in Node. */
export class Sim {
  readonly world: RAPIER_NS.World;
  marbles: Marble[] = [];
  home = 0;
  g = G0;
  machines: Machine[] = [];
  /** What mechanisms did since this was last emptied. The game reads it for sounds. */
  events: MachineEvent[] = [];
  clock = 0;
  private track: RAPIER_NS.RigidBody | null = null;
  private swept: Swept | null = null;
  private finish: FinishZone | null = null;
  /** For samples inside a loop: the least rolling energy that still gets a marble over the top. */
  private loopFloor = new Float32Array(0);

  constructor(readonly RAPIER: Rapier) {
    this.world = new RAPIER.World({ x: 0, y: -G0, z: 0 });
    this.world.timestep = STEP;
    const ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -1, 0));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(5000, 1, 5000).setFriction(0.9).setRestitution(0.3), ground);
  }

  get scale() { return Math.sqrt(this.g / G0); }

  emit(e: MachineEvent) { if (this.events.length < 64) this.events.push(e); }

  /** Adds a fixed solid that belongs to the current track (and goes when the track is rebuilt). */
  addFixed(desc: RAPIER_NS.ColliderDesc): RAPIER_NS.Collider { return this.world.createCollider(desc, this.track!); }

  private ghost(m: Marble, on: boolean) {
    m.body.collider(0).setEnabled(!on);
    m.body.setGravityScale(on && m.ride ? 0 : 1, true);
    m.body.setLinearDamping(on ? 0 : LIN_DAMP * this.scale);
  }

  /**
   * Throws a marble through the air to land exactly at `to`, peaking `rise` above the higher end.
   * It touches nothing on the way, so it cannot be knocked off course; the flight itself is plain gravity.
   */
  launch(m: Marble, to: Vec, rise: number, then: () => void) {
    const p = m.body.translation(), g = this.g, apex = Math.max(p.y, to.y) + rise;
    const vy = Math.sqrt(2 * g * (apex - p.y)), t = vy / g + Math.sqrt((2 * (apex - to.y)) / g);
    m.hop = { to, left: t, then };
    this.ghost(m, true);
    m.body.setLinvel({ x: (to.x - p.x) / t, y: vy, z: (to.z - p.z) / t }, true);
  }

  /** Hands a marble to a mechanism to carry. */
  carry(m: Marble, ride: NonNullable<Marble['ride']>) { m.ride = ride; this.ghost(m, true); }

  /** Puts a marble back on the track at a sample, rolling gently forward. */
  setDown(m: Marble, at: number) {
    const sw = this.swept;
    m.hop = null; m.ride = null; this.ghost(m, false);
    if (!sw || at >= sw.n) return;
    // If another marble is still sitting on the spot, set this one down a little further along.
    const d = R - MR - 0.02;
    for (let tries = 0; tries < 6 && at + 2 < sw.n; tries++, at += 2) {
      const c0 = 3 * at, x = sw.P[c0] - sw.N[c0] * d, y = sw.P[c0 + 1] - sw.N[c0 + 1] * d, z = sw.P[c0 + 2] - sw.N[c0 + 2] * d;
      if (!this.marbles.some(o => { if (o === m || o.hop || o.ride) return false; const p = o.body.translation(); return (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 < (2 * MR + 0.03) ** 2; })) break;
    }
    const c = 3 * at, v = SPAWN_SPEED * this.scale;
    m.body.setTranslation({ x: sw.P[c] - sw.N[c] * d, y: sw.P[c + 1] - sw.N[c + 1] * d, z: sw.P[c + 2] - sw.N[c + 2] * d }, true);
    m.body.setLinvel({ x: sw.T[c] * v, y: sw.T[c + 1] * v, z: sw.T[c + 2] * v }, true);
    m.body.setAngvel({ x: -sw.S[c] * v / MR, y: -sw.S[c + 1] * v / MR, z: -sw.S[c + 2] * v / MR }, true);
    m.at = at; m.lost = 0;
  }

  setGravity(g: number) {
    this.g = g;
    this.world.gravity = { x: 0, y: -g, z: 0 };
    for (const m of this.marbles) { m.body.setLinearDamping(LIN_DAMP * this.scale); m.body.setAngularDamping(ANG_DAMP * this.scale); m.body.wakeUp(); }
  }

  /** Swaps in a new track. Marbles already rolling keep going. */
  setTrack(swept: Swept, extras: MeshData[], finish: FinishZone | null, machines: PlacedMachine[] = []) {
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
    this.loopFloor = new Float32Array(swept.n);
    for (let i = 0; i < swept.n; i++) {
      if (!swept.roll[i] || (i > 0 && swept.roll[i - 1] && !swept.brk[i])) continue;
      let end = i, top = -Infinity;
      while (end < swept.n - 1 && swept.roll[end + 1] && !swept.brk[end + 1]) end++;
      for (let k = i; k <= end; k++) top = Math.max(top, swept.P[3 * k + 1]);
      for (let k = i; k <= end; k++) this.loopFloor[k] = (10 / 7) * top + 0.7;
    }
    // Marbles in mid-air or on a ride belong to mechanisms that are about to be rebuilt: let them go.
    for (const m of this.marbles) {
      if (m.hop || m.ride) { m.hop = null; m.ride = null; this.ghost(m, false); }
      m.at = -1; m.lost = 1; m.held = false; m.body.wakeUp();
    }
    const old = this.machines;
    this.machines = machines.map(spec => {
      const made = buildMachine(spec, this), was = old.find(o => o.piece === made.piece && o.kind === made.kind);
      if (was && made.adopt) made.adopt(was);
      return made;
    });
  }

  /** Drops a marble into the top of the track with a small push. */
  spawn(): Marble | null {
    const sw = this.swept, RAPIER = this.RAPIER;
    if (!sw || sw.n < 4) return null;
    const c = 6, d = R - MR - 0.01, v = SPAWN_SPEED * this.scale;
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(sw.P[c] - sw.N[c] * d, sw.P[c + 1] - sw.N[c + 1] * d, sw.P[c + 2] - sw.N[c + 2] * d)
      .setLinvel(sw.T[c] * v, sw.T[c + 1] * v, sw.T[c + 2] * v)
      .setAngvel({ x: -sw.S[c] * v / MR, y: -sw.S[c + 1] * v / MR, z: -sw.S[c + 2] * v / MR })   // already rolling, not skidding
      .setLinearDamping(LIN_DAMP * this.scale).setAngularDamping(ANG_DAMP * this.scale)
      .setCcdEnabled(true).setCanSleep(false);
    const body = this.world.createRigidBody(desc);
    this.world.createCollider(RAPIER.ColliderDesc.ball(MR).setDensity(2.5).setFriction(0.6).setRestitution(0.3), body);
    const m: Marble = { body, at: 2, lost: 0, rest: 0, age: 0, home: false, homeFor: 0, energy: NaN, held: false, hop: null, ride: null, tag: 0 };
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
    for (const m of this.marbles) m.held = false;
    for (const machine of this.machines) machine.step(this, STEP);
    for (const m of this.marbles) {
      const p = m.body.translation(), v = m.body.linvel();
      m.age += STEP;
      if (m.hop) {
        // Land exactly on target when the flight time is up.
        m.hop.left -= STEP;
        if (m.hop.left <= 0) { const h = m.hop; m.hop = null; this.ghost(m, false); m.body.setTranslation(h.to, true); h.then(); }
        m.rest = 0;
        continue;
      }
      if (m.ride) { m.rest = 0; continue; }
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
      if (sw && m.at >= 0 && sw.roll[m.at]) {
        // A tight loop made of flat facets and fixed time steps soaks up far more speed than a real
        // one would. Top the marble back up to what plain rolling gives: energy in, less rolling drag.
        const h = sw.P[3 * m.at + 1], sp2 = v.x * v.x + v.y * v.y + v.z * v.z, q = sp2 / this.g;
        if (Number.isNaN(m.energy)) m.energy = q + (10 / 7) * h;
        m.energy -= Math.sqrt(sp2) * STEP * 2 * ROLL_LOSS * Math.sqrt(q / G0);
        // The rules only allow a loop where marbles should arrive fast enough. If one turns up slow
        // anyway (a rough ride upstream), it still gets just enough to clear the top.
        if (m.energy < this.loopFloor[m.at]) m.energy = this.loopFloor[m.at];
        const due = m.energy - (10 / 7) * h;
        if (due > q && q > 0.01) {
          const k = Math.min(1.12, Math.sqrt(due / q)), w = m.body.angvel();
          m.body.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, true);
          m.body.setAngvel({ x: w.x * k, y: w.y * k, z: w.z * k }, true);
        }
      } else m.energy = NaN;
      if (f && !m.home) {
        const dx = p.x - f.x, dz = p.z - f.z;
        if (dx * dx + dz * dz < f.r * f.r && p.y < f.rim + 0.1 && p.y > f.y - 0.5) { m.home = true; this.home++; }
      }
      if (m.home) m.homeFor += STEP;
      m.rest = !m.held && v.x * v.x + v.y * v.y + v.z * v.z < 0.02 ? m.rest + STEP : 0;
    }
  }
}
