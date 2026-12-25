import type { Beam } from './hole';
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { Swept, colliderMesh } from './sweep';
import { MeshData, FinishZone } from './pieces';
import type { PlacedMachine } from './run';
import { Machine, MachineEvent, buildMachine } from './machines';
import { Terrain, FLAT } from './terrain';
import type { Tunnels } from './tunnels';
import { R, MR, G0, FAN_G, LIN_DAMP, ANG_DAMP, SPAWN_SPEED, FLOW_RISE, FLOW_BRAKE, BLOWER_SPEED, BLOWER_GRIP, BRAKE_Q, BRAKE_GRIP, ROLL_LOSS, RACERS, MARBLE_KINDS } from './constants';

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
  down: number;      // seconds since it came down on the ground, off the track (rolling or not); 0 while in play
  beam: Beam | null; // going through a black hole: where it is drawn meanwhile (set by the machine each step)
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

/** Has it left the track on its own: in the air, rolling on the ground or afloat, not home nor carried by a mechanism? */
export const offTrack = (m: Pick<Marble, 'at' | 'home' | 'held' | 'riding' | 'beam'>) => m.at < 0 && !m.home && !m.held && !m.riding && !m.beam;

/**
 * How far along the run a marble is, for the camera to follow the leader: its place on the track,
 * or, off the track in a mechanism (riding a train, in a bucket, in the air), just past the furthest
 * it got (a little further again for one being beamed through a black hole), so it ranks ahead of marbles still waiting to go in. -Infinity for marbles home, on the ground or afloat.
 * `water` is the water line (the Sim's `water`, which a flood may raise).
 */
export function along(m: Marble, terrain: Terrain = FLAT, water = terrain.water, tunnels: Tunnels | null = null): number {
  if (m.home) return -Infinity;
  if (m.at >= 0) return m.at;
  const p = m.body.translation();
  return m.reach >= 0 && p.y > Math.max(tunnels ? tunnels.floorAt(terrain, p.x, p.y, p.z) : terrain.height(p.x, p.z), water) + 0.6 ? m.reach + (m.beam ? (m.beam.way > 0 ? 0.7 : 0.6) : 0.5) : -Infinity;
}

/**
 * Water. A marble below the water line floats: a lift (the share of the marble under water, times a little more than
 * its weight, so it rides with its top out of the water) and drag toward a slow drifting current. Forces only, like
 * the air lift and the toilet's swirl: nothing is placed or frozen. The same shape as the disasters stream's flood
 * (its FLOOD numbers), except that the lift is shared out by weight as other water forces are, so a steel marble rides
 * lower and a bubble higher.
 */
export const WATER = { float: 1.25, drag: 2.5, current: 0.45 };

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
  /**
   * Disasters (see disasters.ts). Pieces broken since the track was last laid: physics state only, the run is untouched.
   * Laying the track again (setTrack, rebuild) mends them. `dead` marks their track samples, which marbles are no longer
   * found on, so a broken air lift or loop stops acting.
   */
  broken = new Set<number>();
  dead = new Uint8Array(0);
  /** The track's own collider, and the fixed solids each piece added (its extras, its mechanism's fixed parts), so breaking can take them out. */
  private trackMesh: RAPIER_NS.Collider | null = null;
  private partsOf = new Map<number, RAPIER_NS.Collider[]>();
  private lips: RAPIER_NS.Collider[] = [];
  private building = -1;
  private laid: Parameters<Sim['setTrack']> | null = null;
  private swept: Swept | null = null;
  private finish: FinishZone | null = null;
  /** For samples inside a loop: the least rolling energy that still gets a marble over the top. */
  private loopFloor = new Float32Array(0);
  private ground: RAPIER_NS.RigidBody | null = null;
  /** The ground (see terrain.ts). Change it with setTerrain. */
  terrain: Terrain = FLAT;
  /**
   * The water line: marbles below it float (see WATER). setTerrain sets it to the map's water level (-Infinity on a map
   * with none). It is one plain number so that something else can raise it for a while (the disasters stream's flood:
   * `sim.water = Math.max(sim.terrain.water, surface)`, and back to `sim.terrain.water` when it drains).
   */
  water = -Infinity;

  constructor(readonly RAPIER: Rapier, terrain: Terrain = FLAT) {
    this.world = new RAPIER.World({ x: 0, y: -G0, z: 0 });
    this.world.timestep = STEP;
    this.setTerrain(terrain);
  }

  /** Lays the ground: on Flat one huge box with its top at height 0. */
  setTerrain(terrain: Terrain) {
    const RAPIER = this.RAPIER;
    if (this.ground) this.world.removeRigidBody(this.ground);
    this.terrain = terrain; this.water = terrain.water;
    const ground = this.ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, terrain.outer - 1, 0));
    const solid = (d: RAPIER_NS.ColliderDesc) => this.world.createCollider(d.setFriction(grip(0.9)).setRestitution(0.3), ground);
    const g = (this.tunnels?.ground(terrain) ?? terrain).grid;   // with the tunnels' trench, if any (tunnels.ts)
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
    const lid = this.tunnels?.lids(terrain);                     // the hill over a tunnel, closing its trench from above
    if (lid) solid(RAPIER.ColliderDesc.trimesh(lid.verts, lid.idx).setTranslation(0, 1 - terrain.outer, 0));
  }

  /**
   * Tunnels and cuttings (tunnels.ts): the ground's collider gets their trench and lids. `terrain` stays the ground the
   * run is built on, so a disaster's ground (cutTrench, setTerrain) gets the trench too. Lays the ground again only if they changed.
   */
  tunnels: Tunnels | null = null;
  setTunnels(t: Tunnels | null) {
    if ((t?.key ?? '') === (this.tunnels?.key ?? '')) { this.tunnels = t; return; }
    const water = this.water;
    this.tunnels = t; this.setTerrain(this.terrain); this.water = water;
  }

  get scale() { return Math.sqrt(this.g / G0); }

  /** What a marble here lands on: the ground, or the water over it. */
  floor(x: number, z: number, y = Infinity) { return Math.max(y < Infinity && this.tunnels ? this.tunnels.floorAt(this.terrain, x, y, z) : this.terrain.height(x, z), this.water); }

  /** Is this marble floating (at least a quarter of it under the water line)? */
  afloat(m: Marble) { return !m.home && m.body.translation().y < this.water + 0.5 * MR; }

  emit(e: MachineEvent) { if (this.events.length < 64) this.events.push(e); }

  /** Adds a fixed solid that belongs to the current track (and goes when the track is rebuilt). */
  addFixed(desc: RAPIER_NS.ColliderDesc): RAPIER_NS.Collider { return this.own(this.building, this.world.createCollider(desc, this.track!)); }

  private own(piece: number, c: RAPIER_NS.Collider) {
    if (piece >= 0) { const l = this.partsOf.get(piece); if (l) l.push(c); else this.partsOf.set(piece, [c]); }
    return c;
  }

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
    this.laid = [swept, extras, finish, machines];
    this.broken.clear(); this.dead = new Uint8Array(swept.n); this.partsOf.clear(); this.lips = []; this.trackMesh = null;
    if (this.track) this.world.removeRigidBody(this.track);
    this.track = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const flags = RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED;
    const mesh = colliderMesh(swept);
    if (mesh.indices.length) this.trackMesh = this.world.createCollider(RAPIER.ColliderDesc.trimesh(mesh.vertices, mesh.indices, flags).setFriction(grip(0.6)).setRestitution(0.15), this.track);
    for (const e of extras as (MeshData & { piece?: number })[]) {
      if (e.decor) continue;                         // looks only
      const d = RAPIER.ColliderDesc.trimesh(Float32Array.from(e.verts), Uint32Array.from(e.idx), flags);
      // A drum head: springy, and slippery so a bounce does not turn sideways speed into spin.
      if (e.bounce) d.setRestitution(BOUNCE).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
      // Pegs: lively and slick, so marbles glance off them instead of leaning on them.
      // Pinball bumpers: lively, though not as much as a drum, so a fast marble isn't sent flying back out.
      else if (e.kick) d.setRestitution(0.7).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
      else if (e.slick) d.setRestitution(0.55).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max).setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
      else d.setFriction(grip(0.7)).setRestitution(0.2);
      this.own(e.piece ?? -1, this.world.createCollider(d, this.track));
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
      this.building = spec.piece;
      const made = buildMachine(spec, this), was = fresh ? undefined : old.find(o => o.piece === made.piece && o.kind === made.kind);
      if (was && made.adopt) made.adopt(was);
      return made;
    });
    this.building = -1;
  }

  /**
   * Breaks pieces (a disaster hit them): their stretch of track, their solid extras and their mechanism's fixed parts go,
   * and the mechanism is disposed, so marbles it held fall. The track's collider is laid again without the broken
   * stretches; where a surviving piece now ends in mid-air, a short solid lip under its floor makes the edge marbles roll
   * off a solid one, not an open mesh edge (which the engine ignores). Call once for a whole wave of pieces, not every step.
   */
  breakPieces(pieces: Iterable<number>) {
    const sw = this.swept, RAPIER = this.RAPIER;
    if (!sw || !this.track) return;
    const fresh = [...pieces].filter(p => !this.broken.has(p));
    if (!fresh.length) return;
    for (const p of fresh) {
      this.broken.add(p);
      for (const c of this.partsOf.get(p) ?? []) if (c.isValid()) this.world.removeCollider(c, false);
      this.partsOf.delete(p);
    }
    // A railway or coaster hit anywhere keeps its trains: they run on until they come to the gap (see `Wreck`, machines.ts).
    this.machines = this.machines.filter(m => {
      if (m.struck) { m.struck(this, this.broken); return true; }
      if (!this.broken.has(m.piece)) return true;
      m.dispose?.(this); return false;
    });
    for (let i = 0; i < sw.n; i++) this.dead[i] = this.broken.has(sw.piece[i]) ? 1 : 0;
    for (const m of this.marbles) if (m.at >= 0 && this.dead[m.at]) { m.at = -1; m.lost = 1; }
    // The track again, with every stretch that touches a broken sample left out.
    const brk = Uint8Array.from(sw.brk);
    for (let i = 1; i < sw.n; i++) if (this.dead[i] || this.dead[i - 1]) brk[i] = 1;
    if (this.trackMesh?.isValid()) this.world.removeCollider(this.trackMesh, false);
    this.trackMesh = null;
    const mesh = colliderMesh({ ...sw, brk });
    if (mesh.indices.length) this.trackMesh = this.world.createCollider(RAPIER.ColliderDesc.trimesh(mesh.vertices, mesh.indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED).setFriction(grip(0.6)).setRestitution(0.15), this.track);
    for (const c of this.lips) if (c.isValid()) this.world.removeCollider(c, false);
    this.lips = [];
    for (let i = 0; i < sw.n; i++) {
      if (this.dead[i]) continue;
      // The last sample before a gap (marbles head into it) and the first after one (marbles could roll back over it).
      const before = i + 1 < sw.n && this.dead[i + 1] && !sw.brk[i + 1], after = i > 0 && this.dead[i - 1] && !sw.brk[i];
      if (!before && !after) continue;
      const c = 3 * i, back = before ? -1 : 1;
      const at = { x: sw.P[c] - sw.N[c] * (R + 0.05) + sw.T[c] * back * 0.2, y: sw.P[c + 1] - sw.N[c + 1] * (R + 0.05) + sw.T[c + 1] * back * 0.2, z: sw.P[c + 2] - sw.N[c + 2] * (R + 0.05) + sw.T[c + 2] * back * 0.2 };
      this.lips.push(this.world.createCollider(RAPIER.ColliderDesc.cuboid(0.25, 0.05, R * 0.6).setTranslation(at.x, at.y, at.z)
        .setRotation(basis(sw.T, sw.N, sw.S, c)).setFriction(grip(0.6)).setRestitution(0.15), this.track));
    }
  }

  /** Lays the track again as it was last laid, with nothing broken and fresh mechanisms, and takes every marble off. */
  rebuild() {
    if (!this.laid) return;
    for (const o of this.machines) o.dispose?.(this);
    this.machines = [];
    this.clearMarbles();
    this.setTrack(...this.laid);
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
    const m: Marble = { body, at: on, reach: on, lost: 0, rest: 0, age: 0, home: false, homeFor: 0, energy: NaN, held: false, down: 0, beam: null, riding: false, tag: 0, racer: -1, heft };
    this.marbles.push(m);
    return m;
  }

  remove(m: Marble) {
    const i = this.marbles.indexOf(m);
    if (i >= 0) this.marbles.splice(i, 1);
    this.world.removeRigidBody(m.body);
  }

  /**
   * Marbles that got home and came to rest in the Finish's tub. They stay there to be seen (owner, 2026-12-21: marbles
   * should not vanish once home) but are out of the race: fixed in place, so they cost the physics nothing while later
   * marbles still land on them, and not in `marbles`, so a race still ends when the last marble is home or out.
   */
  parked: Marble[] = [];

  /** Leaves a marble that is home where it lies in the Finish (see `parked`). */
  park(m: Marble) {
    const i = this.marbles.indexOf(m);
    if (i < 0) return;
    this.marbles.splice(i, 1);
    m.body.setLinvel({ x: 0, y: 0, z: 0 }, false); m.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
    m.body.setBodyType(this.RAPIER.RigidBodyType.Fixed, false);
    this.parked.push(m);
  }

  /** Takes away the marbles left in the Finish. */
  clearParked() { for (const m of this.parked) this.world.removeRigidBody(m.body); this.parked = []; }

  clearMarbles() { while (this.marbles.length) this.remove(this.marbles[0]); this.clearParked(); this.home = 0; this.finished = []; }

  /** Finds the track sample nearest a marble: close to where it was last, or anywhere if it got away. */
  private locate(m: Marble, p: { x: number; y: number; z: number }) {
    const sw = this.swept;
    if (!sw) { m.at = -1; return; }
    let lo = 0, hi = sw.n - 1;
    if (m.at >= 0 && m.lost < 0.25) { lo = Math.max(0, m.at - 12); hi = Math.min(sw.n - 1, m.at + 24); }
    else if (Math.floor(this.clock * 8) === Math.floor((this.clock - STEP) * 8)) return;   // full search 8 times a second
    let best = -1, bd = (R + 0.05) * (R + 0.05);
    const dead = this.broken.size ? this.dead : null;
    for (let i = lo; i <= hi; i++) {
      if (dead && dead[i]) continue;
      const dx = p.x - sw.P[3 * i], dy = p.y - sw.P[3 * i + 1], dz = p.z - sw.P[3 * i + 2], d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bd) { bd = d2; best = i; }
    }
    if (best >= 0) { m.at = best; m.reach = Math.max(m.reach, best); m.lost = 0; } else { m.lost += STEP; if (m.lost > 0.25) m.at = -1; }
  }

  /** The water's lift and drag on a marble at least partly below the water line (see WATER). */
  private float(m: Marble, p: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }) {
    const wet = Math.min(1, (this.water - p.y) / (2 * MR) + 0.5);
    if (wet <= 0) return;
    // A slow current that wanders from place to place, so floating marbles drift (and end up at the shore).
    const a = 0.11 * p.x - 0.07 * p.z, cx = WATER.current * Math.cos(a), cz = WATER.current * Math.sin(a);
    const f = (1 - Math.exp(-WATER.drag * this.scale * STEP)) * wet / m.heft;
    m.body.setLinvel({ x: v.x + (cx - v.x) * f, y: v.y + (wet * WATER.float * this.g * STEP) / m.heft - v.y * f, z: v.z + (cz - v.z) * f }, true);
  }

  /** Advances the world by one fixed step. */
  step() {
    this.world.step();
    this.clock += STEP;
    const sw = this.swept, f = this.finish;
    for (const m of this.marbles) { m.held = false; m.riding = false; m.beam = null; }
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
        // Above Jupiter's real gravity (the fastest the game ever played until the Jupiter scenery's sped-up gravity) the
        // fan blows harder in step, or heavy marbles stall in the tube; at or below it nothing changes.
        const fan = Math.max(1, Math.sqrt(this.g / FAN_G));
        const target = rise ? BLOWER_SPEED * fan : SPAWN_SPEED * this.scale;
        const grip = rise ? BLOWER_GRIP * fan : 14 * this.scale;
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
      if (!m.home && p.y < this.water + MR) this.float(m, p, v);
      if (f && !m.home) {
        const dx = p.x - f.x, dz = p.z - f.z;
        if (dx * dx + dz * dz < f.r * f.r && p.y < f.rim + 0.1 && p.y > f.y - 0.5) { m.home = true; this.home++; this.finished.push(m); }
      }
      if (m.home) m.homeFor += STEP;
      // Down on the ground, off the track: out of the race, however long it goes on rolling (or bouncing).
      if (m.at >= 0 || m.home || m.held || m.riding) m.down = 0;
      else if (m.down > 0 || p.y < this.floor(p.x, p.z) + 0.4) m.down += STEP;
      m.rest = !m.held && v.x * v.x + v.y * v.y + v.z * v.z < 0.02 ? m.rest + STEP : 0;
    }
  }
}

/** The rotation whose x, y and z axes are a frame's T, N and S at offset `c`. */
function basis(T: Float32Array, N: Float32Array, S: Float32Array, c: number) {
  const m00 = T[c], m10 = T[c + 1], m20 = T[c + 2], m01 = N[c], m11 = N[c + 1], m21 = N[c + 2], m02 = S[c], m12 = S[c + 1], m22 = S[c + 2];
  const tr = m00 + m11 + m22;
  let w: number, x: number, y: number, z: number;
  if (tr > 0) { const k = 0.5 / Math.sqrt(tr + 1); w = 0.25 / k; x = (m21 - m12) * k; y = (m02 - m20) * k; z = (m10 - m01) * k; }
  else if (m00 > m11 && m00 > m22) { const k = 2 * Math.sqrt(1 + m00 - m11 - m22); w = (m21 - m12) / k; x = 0.25 * k; y = (m01 + m10) / k; z = (m02 + m20) / k; }
  else if (m11 > m22) { const k = 2 * Math.sqrt(1 + m11 - m00 - m22); w = (m02 - m20) / k; x = (m01 + m10) / k; y = 0.25 * k; z = (m12 + m21) / k; }
  else { const k = 2 * Math.sqrt(1 + m22 - m00 - m11); w = (m10 - m01) / k; x = (m02 + m20) / k; y = (m12 + m21) / k; z = 0.25 * k; }
  return { w, x, y, z };
}
