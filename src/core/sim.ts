import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { Swept, colliderMesh } from './sweep';
import { MeshData, FinishZone } from './pieces';
import type { PlacedMachine } from './run';
import { Machine, MachineEvent, buildMachine } from './machines';
import { Terrain, FLAT } from './terrain';
import { R, MR, G0, LIN_DAMP, ANG_DAMP, SPAWN_SPEED, FLOW_RISE, FLOW_BRAKE, BLOWER_SPEED, BLOWER_GRIP, BRAKE_Q, BRAKE_GRIP, ROLL_LOSS, RACERS, MARBLE_KINDS } from './constants';

type Rapier = typeof RAPIER_NS;

/*
 * Friction. A marble grips whatever it rolls on (0.6 on the track), but glass on glass is slippery.
 * The engine gives each solid one number, so marbles carry a small one that multiplies the other
 * solid's: two marbles get its square (0.09), and every other solid's number is scaled up to suit.
 * `grip(0.6)` reads as "a marble finds 0.6 here".
 */
const MARBLE_FRICTION = 0.3;
export const grip = (mu: number) => mu / MARBLE_FRICTION;

export interface Marble {
  body: RAPIER_NS.RigidBody;
  at: number;        // nearest track sample, or -1 once it has left the track
  reach: number;     // the furthest track sample it has been at (on this track)
  lost: number;      // seconds since it was last in the track
  rest: number;      // seconds it has sat still
  age: number;
  home: boolean;
  homeFor: number;
  energy: number;    // inside a loop: the marble's rolling energy on the way in (as q + 10/7 * height), else NaN
  held: boolean;     // waiting in a mechanism on purpose (so it is not tidied away for sitting still)
  /**
   * Riding in a closed vehicle that moves fast (the coaster's cars), set by the machine each step. Such a marble's
   * continuous collision detection is off while it rides: with it on, the engine held a marble resting against a fast
   * kinematic car's wall back by up to a step's travel, pressing it 0.2 into the wall at Jupiter's gravity. Nothing
   * else about it changes.
   */
  riding: boolean;
  racer: number;     // which racer it is (an index into RACERS), or -1 if it is not in a race
  /**
   * Its mass compared with a plain glass marble (MARBLE_KINDS). Moving air and water push every marble alike, so what
   * they do to a marble (an air lift, the tornado, an air brake, the toilet's water, the volcano's steam) changes its
   * speed in inverse proportion to this. Drag (LIN_DAMP) does not: it stands mostly for rolling losses, which grow with
   * a marble's weight, so every marble slows alike.
   */
  heft: number;
  tag: number;       // free for the renderer
}

/**
 * How far along the run a marble is, for the camera to follow the leader: its place on the track,
 * or, off the track in a mechanism (riding a train, in a bucket, in the air), just past the furthest
 * it got, so it ranks ahead of marbles still waiting to go in. -Infinity for marbles home or on the ground.
 */
export function along(m: Marble, terrain: Terrain = FLAT): number {
  if (m.home) return -Infinity;
  if (m.at >= 0) return m.at;
  const p = m.body.translation();
  return m.reach >= 0 && p.y > terrain.height(p.x, p.z) + 0.6 ? m.reach + 0.5 : -Infinity;
}

export const STEP = 1 / 120;
/** Collision groups. Marbles touch everything except what is in PROPS (dominoes and their flap), which touches only itself and fixed solids. */
const MARBLES = (0x0001 << 16) | 0xffff;
export const PROPS = (0x0002 << 16) | 0x0002;
/** How springy a drum head is: the share of a marble's speed it gives back. */
export const BOUNCE = 0.9;

/** The physics world: ground, one track, marbles. No rendering in here, so tests can run it in Node. */
export class Sim {
  readonly world: RAPIER_NS.World;
  marbles: Marble[] = [];
  home = 0;
  /** Marbles in the order they got home. */
  finished: Marble[] = [];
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
  private ground: RAPIER_NS.RigidBody | null = null;
  /** The ground (see terrain.ts). Change it with setTerrain. */
  terrain: Terrain = FLAT;

  constructor(readonly RAPIER: Rapier, terrain: Terrain = FLAT) {
    this.world = new RAPIER.World({ x: 0, y: -G0, z: 0 });
    this.world.timestep = STEP;
    this.setTerrain(terrain);
  }

  /** Lays the ground: on Flat one huge box with its top at height 0. */
  setTerrain(terrain: Terrain) {
    const RAPIER = this.RAPIER;
    if (this.ground) this.world.removeRigidBody(this.ground);
    this.terrain = terrain;
    const ground = this.ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, terrain.outer - 1, 0));
    const solid = (d: RAPIER_NS.ColliderDesc) => this.world.createCollider(d.setFriction(grip(0.9)).setRestitution(0.3), ground);
    const g = terrain.grid;
    if (!g) { solid(RAPIER.ColliderDesc.cuboid(5000, 1, 5000)); return; }
    // Shaped ground: a heightfield over the grid (heights column by column, rows along z), and the level ground beyond
    // it as four boxes round it, so the boxes do not fill the hollows.
    const cells = g.n - 1, span = cells * g.cell, hf = new Float32Array(g.n * g.n);
    for (let iz = 0; iz < g.n; iz++) for (let ix = 0; ix < g.n; ix++) hf[iz + ix * g.n] = g.h[iz * g.n + ix] - (terrain.outer - 1);
    solid(RAPIER.ColliderDesc.heightfield(cells, cells, hf, { x: span, y: 1, z: span }, RAPIER.HeightFieldFlags.FIX_INTERNAL_EDGES)
      .setTranslation(g.x0 + span / 2, 0, g.z0 + span / 2));
    const far = 5000, mid = (g.x0 + span / 2), half = span / 2;
    solid(RAPIER.ColliderDesc.cuboid(far, 1, (far - half) / 2).setTranslation(mid, 0, mid - half - (far - half) / 2));
    solid(RAPIER.ColliderDesc.cuboid(far, 1, (far - half) / 2).setTranslation(mid, 0, mid + half + (far - half) / 2));
    solid(RAPIER.ColliderDesc.cuboid((far - half) / 2, 1, half).setTranslation(mid - half - (far - half) / 2, 0, mid));
    solid(RAPIER.ColliderDesc.cuboid((far - half) / 2, 1, half).setTranslation(mid + half + (far - half) / 2, 0, mid));
  }

  get scale() { return Math.sqrt(this.g / G0); }

  emit(e: MachineEvent) { if (this.events.length < 64) this.events.push(e); }

  /** Adds a fixed solid that belongs to the current track (and goes when the track is rebuilt). */
  addFixed(desc: RAPIER_NS.ColliderDesc): RAPIER_NS.Collider { return this.world.createCollider(desc, this.track!); }

  /** Which piece a track sample belongs to. */
  pieceOf(at: number): number { return this.swept && at >= 0 && at < this.swept.n ? this.swept.piece[at] : -1; }

  setGravity(g: number) {
    this.g = g;
    this.world.gravity = { x: 0, y: -g, z: 0 };
    for (const m of this.marbles) { m.body.setLinearDamping(LIN_DAMP * this.scale); m.body.setAngularDamping(ANG_DAMP * this.scale); m.body.wakeUp(); }
  }

  /**
   * Swaps in a new track. Marbles already rolling keep going. Mechanisms carry their state over to the new one on the
   * same piece, unless `fresh` (after a change in the middle of the run, when piece numbers no longer line up).
   */
  setTrack(swept: Swept, extras: MeshData[], finish: FinishZone | null, machines: PlacedMachine[] = [], fresh = false) {
    const RAPIER = this.RAPIER;
    if (this.track) this.world.removeRigidBody(this.track);
    this.track = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const flags = RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED;
    const mesh = colliderMesh(swept);
    if (mesh.indices.length) this.world.createCollider(RAPIER.ColliderDesc.trimesh(mesh.vertices, mesh.indices, flags).setFriction(grip(0.6)).setRestitution(0.15), this.track);
    for (const e of extras) {
      if (e.decor) continue;                         // looks only
      const d = RAPIER.ColliderDesc.trimesh(Float32Array.from(e.verts), Uint32Array.from(e.idx), flags);
      // A drum head: springy, and slippery so a bounce does not turn sideways speed into spin.
      if (e.bounce) d.setRestitution(BOUNCE).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
      // Pegs: lively and slick, so marbles glance off them instead of leaning on them.
      // Pinball bumpers: lively, though not as much as a drum, so a fast marble isn't sent flying back out.
      else if (e.kick) d.setRestitution(0.7).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
      else if (e.slick) d.setRestitution(0.55).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
      else d.setFriction(grip(0.7)).setRestitution(0.2);
      this.world.createCollider(d, this.track);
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
    for (const m of this.marbles) { m.at = -1; m.reach = -1; m.lost = 1; m.held = false; m.body.wakeUp(); }
    const old = this.machines;
    for (const o of old) o.dispose?.(this);
    this.machines = machines.map(spec => {
      const made = buildMachine(spec, this), was = fresh ? undefined : old.find(o => o.piece === made.piece && o.kind === made.kind);
      if (was && made.adopt) made.adopt(was);
      return made;
    });
  }

  /** Drops a marble into the top of the track with a small push. Not while another is still sitting where it would go (a queue can reach back that far); try again later. */
  spawn(heft = 1): Marble | null {
    const sw = this.swept;
    if (!sw || sw.n < 4) return null;
    const c = 6, d = R - MR - 0.01, v = SPAWN_SPEED * this.scale;
    for (const o of this.marbles) {
      const p = o.body.translation();
      if (Math.hypot(p.x - sw.P[c], p.y - sw.P[c + 1], p.z - sw.P[c + 2]) < 4 * MR) return null;
    }
    return this.make({ x: sw.P[c] - sw.N[c] * d, y: sw.P[c + 1] - sw.N[c + 1] * d, z: sw.P[c + 2] - sw.N[c + 2] * d },
      { x: sw.T[c] * v, y: sw.T[c + 1] * v, z: sw.T[c + 2] * v },
      { x: -sw.S[c] * v / MR, y: -sw.S[c + 1] * v / MR, z: -sw.S[c + 2] * v / MR }, 2, heft);   // already rolling, not skidding
  }

  /** Puts a marble down at rest at a spot (the race start's pen), as racer `racer` (of that racer's kind). */
  spawnAt(at: { x: number; y: number; z: number }, racer: number): Marble {
    const kind = RACERS[racer % RACERS.length]?.kind ?? 'glass';
    const m = this.make(at, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, -1, MARBLE_KINDS[kind].heft);
    m.racer = racer; m.reach = 0;
    return m;
  }

  private make(at: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }, w: { x: number; y: number; z: number }, on: number, heft = 1): Marble {
    const RAPIER = this.RAPIER;
    const desc = RAPIER.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z).setLinvel(v.x, v.y, v.z).setAngvel(w)
      .setLinearDamping(LIN_DAMP * this.scale).setAngularDamping(ANG_DAMP * this.scale)
      .setCcdEnabled(true).setCanSleep(false);
    const body = this.world.createRigidBody(desc);
    this.world.createCollider(RAPIER.ColliderDesc.ball(MR).setDensity(2.5 * heft).setFriction(MARBLE_FRICTION).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Multiply).setRestitution(0.3).setCollisionGroups(MARBLES), body);
    const m: Marble = { body, at: on, reach: on, lost: 0, rest: 0, age: 0, home: false, homeFor: 0, energy: NaN, held: false, riding: false, tag: 0, racer: -1, heft };
    this.marbles.push(m);
    return m;
  }

  remove(m: Marble) {
    const i = this.marbles.indexOf(m);
    if (i >= 0) this.marbles.splice(i, 1);
    this.world.removeRigidBody(m.body);
  }

  clearMarbles() { while (this.marbles.length) this.remove(this.marbles[0]); this.home = 0; this.finished = []; }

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
    if (best >= 0) { m.at = best; m.reach = Math.max(m.reach, best); m.lost = 0; } else { m.lost += STEP; if (m.lost > 0.25) m.at = -1; }
  }

  /** Advances the world by one fixed step. */
  step() {
    this.world.step();
    this.clock += STEP;
    const sw = this.swept, f = this.finish;
    for (const m of this.marbles) { m.held = false; m.riding = false; }
    for (const machine of this.machines) machine.step(this, STEP);
    for (const m of this.marbles) if (m.body.isCcdEnabled() === m.riding) m.body.enableCcd(!m.riding);
    for (const m of this.marbles) {
      const p = m.body.translation(), v = m.body.linvel();
      m.age += STEP;
      this.locate(m, p);
      if (sw && m.at >= 0 && sw.flow[m.at] === FLOW_BRAKE) {
        // An air brake: only a marble faster than BRAKE_Q is slowed, toward that speed. Its spin is slowed in step, so it
        // keeps rolling rather than skidding.
        const c = 3 * m.at, along = v.x * sw.T[c] + v.y * sw.T[c + 1] + v.z * sw.T[c + 2], limit = Math.sqrt(BRAKE_Q * this.g);
        if (along > limit) {
          const dv = (limit - along) * (1 - Math.exp((-BRAKE_GRIP * this.scale * STEP) / m.heft)), k = (along + dv) / along, w = m.body.angvel();
          m.body.setLinvel({ x: v.x + sw.T[c] * dv, y: v.y + sw.T[c + 1] * dv, z: v.z + sw.T[c + 2] * dv }, true);
          m.body.setAngvel({ x: w.x * k, y: w.y * k, z: w.z * k }, true);
        }
      } else if (sw && m.at >= 0 && sw.flow[m.at]) {
        // Air in a lift tube drags the marble toward the air's own speed along the tube.
        const c = 3 * m.at, along = v.x * sw.T[c] + v.y * sw.T[c + 1] + v.z * sw.T[c + 2];
        const rise = sw.flow[m.at] === FLOW_RISE;
        const target = rise ? BLOWER_SPEED : SPAWN_SPEED * this.scale;
        const grip = rise ? BLOWER_GRIP : 14 * this.scale;
        const dv = (target - along) * (1 - Math.exp((-grip * STEP) / m.heft));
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
        if (dx * dx + dz * dz < f.r * f.r && p.y < f.rim + 0.1 && p.y > f.y - 0.5) { m.home = true; this.home++; this.finished.push(m); }
      }
      if (m.home) m.homeFor += STEP;
      m.rest = !m.held && v.x * v.x + v.y * v.y + v.z * v.z < 0.02 ? m.rest + STEP : 0;
    }
  }
}
