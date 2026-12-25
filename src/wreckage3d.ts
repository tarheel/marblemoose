import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { layGround } from './core/ground';
import { colliderMesh, type Swept } from './core/sweep';
import type { Terrain } from './core/terrain';
import { glowAtNight } from './night3d';
import type { Bit, Soup, Stuff } from './fracture3d';

/**
 * Broken parts falling (src/fracture3d.ts makes them): a small physics world of their own, so they tumble, knock into
 * each other and the track still standing, and come to rest the way they land. Marbles are not in it, and it never
 * touches the race. A part's shape there is its convex hull. Parts that come down together (a `crew`) are one body until they
 * hit something hard, and come apart there. What lies still is drawn in batches, each one mesh per material.
 */

/** Parts there may be at once; near it, pieces break into fewer. */
export const MOST_PARTS = 200;
const STEP = 1 / 60;
/** How each stuff knocks about: bounce, grip and weight. */
const FEEL: Record<Stuff, { bounce: number; grip: number; weight: number }> = {
  plastic: { bounce: 0.25, grip: 0.6, weight: 1 }, glass: { bounce: 0.08, grip: 0.5, weight: 1.6 }, metal: { bounce: 0.12, grip: 0.55, weight: 4 },
  wood: { bounce: 0.2, grip: 0.75, weight: 0.8 }, soft: { bounce: 0.55, grip: 0.9, weight: 0.4 },
};

export interface Pose { p: THREE.Vector3; q: THREE.Quaternion }
export interface Part {
  obj: THREE.Group; hull: Float32Array; stuff: Stuff; r: number;
  /** Where it was before anything broke, for the rewind on Rebuild (`homeNow`: worked out then, for what was moving). */
  home: Pose; homeNow?: () => Pose;
  body: RAPIER.RigidBody | null; crew: Crew | null; age: number; from: Pose | null;
  /** It explodes where it lands. */
  fuel?: boolean;
}
interface Crew { body: RAPIER.RigidBody; parts: { part: Part; p: THREE.Vector3; q: THREE.Quaternion }[]; crackAt: number; age: number; onHit?: (at: THREE.Vector3, v: THREE.Vector3) => void }

/** It lies still: asleep, or stopped for good (`Wreckage.step`). */
const still = (b: RAPIER.RigidBody) => b.isSleeping() || b.isFixed();

export class Wreckage {
  readonly group = new THREE.Group();
  readonly parts: Part[] = [];
  /** How hard things hit since last asked (0: nothing), for the sounds. */
  knock = 0;
  /** The pull on the parts, as a share of the usual (the Moon's is less). */
  pull = 1;
  /** A hard landing here: the drawing raises dust. */
  onLand: ((at: THREE.Vector3, hard: number, stuff: Stuff) => void) | null = null;
  private world: RAPIER.World | null = null;
  private fixed: RAPIER.RigidBody | null = null;
  private track: RAPIER.Collider | null = null;
  private crews: Crew[] = [];
  private terrain: Terrain | null = null;
  private late = 0;
  private solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, side: THREE.DoubleSide });
  private clear = glowAtNight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, side: THREE.DoubleSide, transparent: true, depthWrite: false }), 0.25);
  /** What lies still, in batches drawn as one mesh per material; a batch comes apart again when anything in it is knocked. */
  private batches: { meshes: THREE.Mesh[]; parts: Part[] }[] = [];
  private batched = new Set<Part>();
  /** Nothing moves: nothing to work out until something new breaks. */
  private quiet = false;
  private look = 0;
  /** Drawings taken over from the pieces, thrown away with the rest. */
  private owned: THREE.Object3D[] = [];
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();

  constructor() {
    // One tiny triangle in each material, never seen, so the warm-up prepares their shaders and the first break does not stall.
    const s: Soup = { pos: [0, -900, 0, 0, -900, 0.01, 0.01, -900, 0], nor: [0, 1, 0, 0, 1, 0, 0, 1, 0], col: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] };
    for (const m of [this.mesh(s, false), this.mesh(s, true)]) { m.receiveShadow = true; this.group.add(m); }
  }

  private mesh(s: Soup, clear: boolean, mid = new THREE.Vector3()): THREE.Mesh {
    const g = new THREE.BufferGeometry(), n = s.pos.length / 3, pos = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) { pos[3 * i] = s.pos[3 * i] - mid.x; pos[3 * i + 1] = s.pos[3 * i + 1] - mid.y; pos[3 * i + 2] = s.pos[3 * i + 2] - mid.z; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(s.nor), 3));
    if (clear) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(s.col), 4));
    else { const c = new Float32Array(3 * n); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[3 * i + k] = s.col[4 * i + k]; g.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
    const m = new THREE.Mesh(g, clear ? this.clear : this.solid); m.castShadow = true; m.receiveShadow = !clear; m.renderOrder = clear ? 2 : 0; m.userData.own = true;
    return m;
  }

  /** A broken part, drawn where it was. Nothing moves it until it is let go. */
  make(b: Bit): Part | null {
    const box = new THREE.Box3(), all: number[] = [], v = this.v;
    for (const s of [b.solid, b.clear]) { const step = 3 * Math.max(1, Math.floor(s.pos.length / 3 / 400)); for (let i = 0; i < s.pos.length; i += step) all.push(s.pos[i], s.pos[i + 1], s.pos[i + 2]); }
    for (const m of b.meshes) {
      m.updateMatrix();
      const a = m.geometry.getAttribute('position'), step = Math.max(1, Math.floor(a.count / 120));
      for (let i = 0; i < a.count; i += step) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrix); all.push(v.x, v.y, v.z); }
    }
    if (all.length < 9) return null;
    for (let i = 0; i < all.length; i += 3) box.expandByPoint(v.set(all[i], all[i + 1], all[i + 2]));
    const mid = box.getCenter(new THREE.Vector3()), obj = new THREE.Group();
    if (b.solid.pos.length) obj.add(this.mesh(b.solid, false, mid));
    if (b.clear.pos.length) obj.add(this.mesh(b.clear, true, mid));
    for (const m of b.meshes) { m.position.sub(mid); obj.add(m); }
    obj.position.copy(mid); this.group.add(obj);
    // The hull: the farthest points in a spread of directions, drawn in a little so neighbors do not start out touching.
    const hull = new Float32Array(3 * 22);
    let r = 0;
    for (let k = 0; k < 22; k++) {
      const y = 1 - (2 * k + 1) / 22, h = Math.sqrt(1 - y * y), a = k * 2.39996, dx = Math.cos(a) * h, dz = Math.sin(a) * h;
      let best = 0, bd = -Infinity;
      for (let i = 0; i < all.length; i += 3) { const d = all[i] * dx + all[i + 1] * y + all[i + 2] * dz; if (d > bd) { bd = d; best = i; } }
      hull[3 * k] = (all[best] - mid.x) * 0.95; hull[3 * k + 1] = (all[best + 1] - mid.y) * 0.95; hull[3 * k + 2] = (all[best + 2] - mid.z) * 0.95;
      r = Math.max(r, Math.hypot(hull[3 * k], hull[3 * k + 1], hull[3 * k + 2]));
    }
    const part: Part = { obj, hull, stuff: b.stuff, r, home: { p: mid.clone(), q: new THREE.Quaternion() }, body: null, crew: null, age: 0, from: null };
    if (r < (this.parts.length > 90 ? 0.9 : 0.4)) for (const m of obj.children) m.castShadow = false;       // a draw each for a speck of shadow
    this.parts.push(part);
    return part;
  }

  /** Keeps a drawing taken out of the scene until the wreckage is cleared (its shapes are shared with the parts). */
  own(o: THREE.Object3D) { this.owned.push(o); }

  /** The ground the parts fall on. */
  setGround(t: Terrain) {
    if (this.terrain === t) return;
    this.terrain = t;
    if (!this.world) return;
    // What lay still has time to fall or settle again on the new ground (`step` stops whatever has been moving long).
    this.ground(); this.world.forEachRigidBody(b => b.wakeUp()); this.quiet = false;
    for (const p of this.parts) this.stir(p);
  }
  /** It may move again as freely as when it was let go. */
  private stir(p: Part) { p.age = Math.min(p.age, 1); if (p.body?.isFixed()) p.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); p.body?.setLinearDamping(0.05); p.body?.setAngularDamping(0.5); }
  private ground() {
    const w = this.world!, t = this.terrain; if (!t) return;
    if (this.fixed) { w.removeRigidBody(this.fixed); this.track = null; }
    this.fixed = w.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, t.outer - 1, 0));
    layGround(RAPIER, t, d => { w.createCollider(d.setFriction(0.8).setRestitution(0.2), this.fixed!); });
  }
  private begin(): RAPIER.World {
    if (!this.world) { this.world = new RAPIER.World({ x: 0, y: -18, z: 0 }); this.world.timestep = STEP; this.fixed = null; this.track = null; this.ground(); if (this.standing) this.setTrack(...this.standing); }
    this.quiet = false;
    return this.world;
  }
  /** Builds the world ahead of time. */
  prepare(sw: Swept, broken: ReadonlySet<number>) { this.standing = [sw, broken]; if (!this.world) this.begin(); }
  private standing: [Swept, ReadonlySet<number>] | null = null;
  /** The track still standing, for the parts to knock against. */
  setTrack(sw: Swept, broken: ReadonlySet<number>) {
    this.standing = [sw, broken];
    const w = this.world; if (!w || !this.fixed) return;
    if (this.track) w.removeCollider(this.track, false);
    this.track = null;
    // What lies up on the track (or on other wreckage) may have lost what held it.
    for (const p of this.parts) if (p.body && p.obj.position.y > this.terrain!.height(p.obj.position.x, p.obj.position.z) + p.r + 0.6) { this.stir(p); p.body.wakeUp(); this.quiet = false; }
    const brk = Uint8Array.from(sw.brk);
    for (let i = 1; i < sw.n; i++) if (broken.has(sw.piece[i]) || broken.has(sw.piece[i - 1])) brk[i] = 1;
    const m = colliderMesh({ ...sw, brk }, 8);
    if (m.indices.length) this.track = w.createCollider(RAPIER.ColliderDesc.trimesh(m.vertices, m.indices).setTranslation(0, 1 - this.terrain!.outer, 0).setFriction(0.4), this.fixed);
  }

  private solidOf(p: Part, body: RAPIER.RigidBody, at?: { p: THREE.Vector3; q: THREE.Quaternion }) {
    const F = FEEL[p.stuff], box = new THREE.Box3().setFromArray(p.hull as unknown as number[]), s = box.getSize(new THREE.Vector3());
    const d = (Math.min(s.x, s.y, s.z) > 0.03 ? RAPIER.ColliderDesc.convexHull(p.hull) : null) ?? RAPIER.ColliderDesc.cuboid(Math.max(0.03, s.x / 2), Math.max(0.03, s.y / 2), Math.max(0.03, s.z / 2));
    if (at) d.setTranslation(at.p.x, at.p.y, at.p.z).setRotation(at.q);
    this.world!.createCollider(d.setFriction(F.grip).setRestitution(F.bounce).setDensity(F.weight), body);
  }
  private newBody(p: THREE.Vector3, q: THREE.Quaternion, v: THREE.Vector3, w: THREE.Vector3): RAPIER.RigidBody {
    return this.begin().createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setLinvel(v.x, v.y, v.z).setAngvel(w).setLinearDamping(0.05).setAngularDamping(0.5));
  }
  /** Lets a part go by itself, at speed `v`, turning at `w`. */
  free(p: Part, v: THREE.Vector3, w: THREE.Vector3) {
    this.lift(p);
    this.group.attach(p.obj);
    p.crew = null; p.age = 0; p.body = this.newBody(p.obj.position, p.obj.quaternion, v, w); this.solidOf(p, p.body);
  }
  /** Lets parts go as one; they come apart when it hits something harder than `crackAt` (a change of speed). `onHit` is told where. */
  together(parts: Part[], v: THREE.Vector3, w: THREE.Vector3, crackAt = 3, onHit?: Crew['onHit']) {
    if (!parts.length) return;
    if (parts.length === 1 && !onHit) { this.free(parts[0], v, w); return; }
    const mid = new THREE.Vector3();
    for (const p of parts) { this.lift(p); this.group.attach(p.obj); mid.addScaledVector(p.obj.position, 1 / parts.length); }
    const body = this.newBody(mid, new THREE.Quaternion(), v, w), crew: Crew = { body, parts: [], crackAt, age: 0, onHit };
    for (const p of parts) {
      const at = { part: p, p: p.obj.position.clone().sub(mid), q: p.obj.quaternion.clone() };
      crew.parts.push(at); p.crew = crew; p.body = null; this.solidOf(p, body, at);
    }
    this.crews.push(crew);
  }
  private crack(c: Crew, v: THREE.Vector3, w: THREE.Vector3, hard: number) {
    this.crews.splice(this.crews.indexOf(c), 1);
    const mid = c.body.translation(), out = new THREE.Vector3();
    this.world!.removeRigidBody(c.body);
    for (const { part } of c.parts) {
      const o = part.obj.position; out.set(o.x - mid.x, o.y - mid.y, o.z - mid.z);
      // It goes on as that point of the whole was going, a little outward, more the harder it hit.
      const u = new THREE.Vector3().crossVectors(w, out).add(v), k = Math.min(3.2, 0.3 * hard);
      out.setLength(k * (0.4 + Math.random() * 0.6)); u.add(out); u.y = Math.max(u.y * 0.5, 0) + Math.random() * k * 0.7;
      this.free(part, u, new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(1.5 + hard * 0.5).add(w));
    }
    c.onHit?.(new THREE.Vector3(mid.x, mid.y, mid.z), v);
  }
  /** Throws every part within `r` of `at` outward (an explosion), hardest close by. */
  blast(at: THREE.Vector3, r: number, speed: number) {
    this.quiet = false;
    for (const p of this.parts) {
      const b = p.body; if (!b) continue;
      const d = this.v.copy(p.obj.position).sub(at), far = d.length(); if (far > r) continue;
      const k = speed * (1 - far / r); d.y = Math.abs(d.y) + 0.4 * far + 0.3; d.normalize();
      this.stir(p);
      const u = b.linvel(); b.setLinvel({ x: u.x + d.x * k, y: u.y + d.y * k, z: u.z + d.z * k }, true);
      b.setAngvel({ x: (Math.random() - 0.5) * k * 1.6, y: (Math.random() - 0.5) * k * 1.6, z: (Math.random() - 0.5) * k * 1.6 }, true);
    }
  }

  get moving(): boolean { return this.crews.length > 0 || this.parts.some(p => p.body && !still(p.body)); }

  step(dt: number) {
    if (!this.world || this.quiet) return;
    this.world.gravity = { x: 0, y: -18 * this.pull, z: 0 };
    this.late = Math.min(this.late + dt, 4 * STEP);
    while (this.late >= STEP) { this.late -= STEP; this.once(); }
    for (const c of this.crews) {
      const p = c.body.translation(), r = c.body.rotation(); this.q.set(r.x, r.y, r.z, r.w);
      for (const a of c.parts) { a.part.obj.position.copy(a.p).applyQuaternion(this.q).add(this.v.set(p.x, p.y, p.z)); a.part.obj.quaternion.copy(this.q).multiply(a.q); }
    }
    let live = this.crews.length;
    for (const p of this.parts) {
      const b = p.body; if (!b || still(b)) continue;
      live++; p.age += dt;
      const t = b.translation(), r = b.rotation(); p.obj.position.set(t.x, t.y, t.z); p.obj.quaternion.set(r.x, r.y, r.z, r.w);
      // Whatever still rocks or slides by now stops: fixed where it is. (Put to sleep by force, it sank through the ground:
      // its neighbors woke it at every step, before it had been set against the ground again.)
      if (p.age > 8) b.setBodyType(RAPIER.RigidBodyType.Fixed, false);
      else if (p.age > 3 && p.age - dt <= 3) { b.setLinearDamping(1.2); b.setAngularDamping(3); }
      this.lift(p);
    }
    if (dt <= 0) return;
    // One batch a frame at most: making one takes a while.
    if (!live) this.quiet = !this.merge(5, 40);
    else if ((this.look += dt) > 0.2) { this.look = 0; this.merge(12, 30); }
  }
  private once() {
    const w = this.world!, t = this.terrain!, was = new Map<Crew, { v: THREE.Vector3; w: THREE.Vector3 }>(), fell = new Map<Part, number>();
    const wet = Number.isFinite(t.water);
    for (const c of this.crews) { const v = c.body.linvel(), a = c.body.angvel(); was.set(c, { v: new THREE.Vector3(v.x, v.y, v.z), w: new THREE.Vector3(a.x, a.y, a.z) }); }
    for (const p of this.parts) {
      const b = p.body; if (!b || still(b)) continue;
      const v = b.linvel(); fell.set(p, v.y);
      // In water: plastic, wood and rubber float, metal and glass sink slowly.
      if (wet) {
        const y = b.translation().y, under = Math.min(1, Math.max(0, (t.water - y) / Math.max(0.15, p.r * 0.5) + 0.5));
        if (under > 0) { const lift = p.stuff === 'metal' || p.stuff === 'glass' ? 0.6 : 1.5, k = 1 - 2.5 * STEP * under; b.setLinvel({ x: v.x * k, y: v.y * k + 18 * this.pull * lift * under * STEP, z: v.z * k }, true); }
      }
    }
    w.step();
    for (const c of [...this.crews]) {
      c.age += STEP;
      const v = c.body.linvel(), a = c.body.angvel(), o = was.get(c)!;
      const hard = Math.hypot(v.x - o.v.x, v.y - o.v.y + 18 * this.pull * STEP, v.z - o.v.z) + 0.35 * Math.hypot(a.x - o.w.x, a.y - o.w.y, a.z - o.w.z), at = c.body.translation();
      const g = t.height(at.x, at.z), under = Math.max(g, wet ? t.water : -Infinity);
      if (hard > c.crackAt || at.y < g - 0.3 || (c.age > 0.5 && at.y < under + 0.1) || c.age > 6) {
        this.landed(new THREE.Vector3(at.x, at.y, at.z), Math.max(hard, 2), c.parts[0].part.stuff);
        if (at.y < g) { for (const p of c.parts) p.part.obj.position.y += g - at.y + 0.1; }
        this.crack(c, new THREE.Vector3(v.x, v.y, v.z), new THREE.Vector3(a.x, a.y, a.z), hard);
      }
    }
    for (const [p, vy] of fell) {
      const b = p.body; if (!b) continue;
      const v = b.linvel(), at = b.translation(), g = t.height(at.x, at.z);
      if (at.y < g - 0.25) { b.setTranslation({ x: at.x, y: g + 0.15, z: at.z }, true); b.setLinvel({ x: v.x * 0.5, y: 0.5, z: v.z * 0.5 }, true); }
      if (v.y - vy > 4) this.landed(this.v.set(at.x, at.y, at.z), (v.y - vy) * Math.min(1, p.r), p.stuff);
    }
  }
  private landed(at: THREE.Vector3, hard: number, stuff: Stuff) { this.knock = Math.max(this.knock, hard); this.onLand?.(at, hard, stuff); }

  /** Draws what has come to lie still, if it is at least `few` parts, as one mesh per material (no more than `most` in a batch). The parts themselves stay, hidden, for the rewind. */
  private merge(few: number, most: number): boolean {
    const own = this.parts.filter(p => p.obj.parent === this.group && !this.batched.has(p) && (p.body ? still(p.body) : !p.crew)).slice(0, most), meshes: THREE.Mesh[] = [];
    if (own.length < few) return false;
    for (const clear of [false, true]) {
      const list: THREE.BufferGeometry[] = [];
      for (const p of own) {
        p.obj.updateMatrix();
        for (const m of p.obj.children as THREE.Mesh[]) if (m.userData.own && (m.material === this.clear) === clear) { list.push(m.geometry.clone().applyMatrix4(p.obj.matrix)); m.visible = false; }
      }
      if (!list.length) continue;
      const m = new THREE.Mesh(mergeGeometries(list)!, clear ? this.clear : this.solid); for (const g of list) g.dispose();
      m.castShadow = true; m.receiveShadow = !clear; m.renderOrder = clear ? 2 : 0; this.group.add(m); meshes.push(m);
    }
    for (const p of own) this.batched.add(p);
    this.batches.push({ meshes, parts: own }); return true;
  }
  /** A part is about to move, or has been knocked: its batch comes apart. */
  private lift(p: Part) { if (this.batched.has(p)) this.unmerge(this.batches.find(b => b.parts.includes(p))); }
  /** Takes a batch apart (all of them, if none is given). */
  private unmerge(one?: { meshes: THREE.Mesh[]; parts: Part[] }) {
    for (const b of one ? [one] : this.batches) {
      for (const m of b.meshes) { this.group.remove(m); m.geometry.dispose(); }
      for (const p of b.parts) { this.batched.delete(p); for (const m of p.obj.children) m.visible = true; }
    }
    this.batches = one ? this.batches.filter(b => b !== one) : [];
  }

  /** Rebuild, played backward: from where everything lies (k 0) to where it was (k 1). */
  gather(k: number) {
    this.unmerge();
    this.parts.forEach((p, i) => {
      if (p.obj.parent !== this.group) return;                    // still carried by something: that takes it back
      if (!p.from) { p.from = { p: p.obj.position.clone(), q: p.obj.quaternion.clone() }; if (p.homeNow) p.home = p.homeNow(); }
      const lag = 0.3 * (1 - i / Math.max(1, this.parts.length)), u = Math.min(1, Math.max(0, (k - lag) / (1 - lag))), e = u * u * (3 - 2 * u);
      p.obj.position.lerpVectors(p.from.p, p.home.p, e); p.obj.position.y += Math.sin(Math.PI * e) * Math.min(1.2, 0.3 * p.from.p.distanceTo(p.home.p));
      p.obj.quaternion.slerpQuaternions(p.from.q, p.home.q, e);
    });
  }

  clear3d() {
    this.unmerge();
    for (const p of this.parts) {
      p.obj.removeFromParent();
      for (const m of p.obj.children as THREE.Mesh[]) { if (m.userData.own || m.geometry.userData.torn) m.geometry.dispose(); const mt = m.material as THREE.Material; if (mt.userData.cloned) mt.dispose(); }
    }
    this.parts.length = 0; this.crews = []; this.late = 0; this.quiet = false; this.knock = 0;
    this.world?.free(); this.world = null; this.fixed = null; this.track = null; this.terrain = null; this.standing = null;
    for (const o of this.owned) o.traverse(c => {
      const m = c as THREE.Mesh; if (!m.isMesh) return;
      if (!m.geometry.userData.keep) m.geometry.dispose();
      if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose();
      for (const mt of Array.isArray(m.material) ? m.material : [m.material]) if (!mt.userData.keep) { (mt as THREE.MeshStandardMaterial).map?.dispose(); mt.dispose(); }
    });
    this.owned = [];
  }
}
