/**
 * Drawing a giant creature's attack: its puppet (puppets.ts, jelly.ts, robot.ts), and what it does to the world round
 * it: dust, clods, footprints, dents, the ring of its roar, trees that shake or are walked over, birds put up.
 * What happens is decided in core/creatures. Notes: docs/handoffs/CREATURES.md.
 */
import * as THREE from 'three';
import type { Creature, CreatureDid } from '../core/creatures/creature';
import type { CreatureKind } from '../core/creatures';
import { CreatureAttack, type Disaster, type DisasterEvent } from '../core/disasters';
import type { Puff } from '../fx3d';
import type { View } from '../view';
import { puppet, type Puppet } from './puppets';
import { body } from './model';
import { softDisc } from '../fx3d';

const { random, sin, cos, PI, min, max, hypot } = Math;

/** What it borrows from the disasters' drawing (disasters3d.ts). */
export interface Stage {
  view: View; group: THREE.Group;
  dust(x: number, y: number, z: number, color: number, size: number, grow: number, v: THREE.Vector3, life: number, alpha: number, late?: number, more?: Partial<Puff>): void;
  clod(x: number, y: number, z: number, color: number, speed?: number): void;
  spark(p: Puff): void;
  shake(k: number): void;
  flash(x: number, y: number, z: number, k: number): void;
  ground(x: number, z: number): number;
  water(): number;
}

/** Each scene's soil: the dust it raises, its clods, and how dark a footprint is. */
const SOIL: Record<string, { dust: number; clod: number[]; print: number; dark: number }> = {
  meadow: { dust: 0xa39478, clod: [0x5d4a38, 0x4a6b2f, 0x6b5842], print: 0x2f2618, dark: 0.55 }, snow: { dust: 0xf4f8fc, clod: [0xf2f7fb, 0xdfeaf3, 0xc9dbe8], print: 0x7d98b4, dark: 0.55 }, desert: { dust: 0xdcb887, clod: [0xc99a62, 0xb98652, 0xd8ae78], print: 0x7a4f28, dark: 0.5 },
  moon: { dust: 0xb9b8b6, clod: [0x8f8e8c, 0x757473, 0xa6a5a3], print: 0x2f2f31, dark: 0.55 }, jupiter: { dust: 0xe0b98c, clod: [0xc08a5a, 0xa8693e, 0xd9b48a], print: 0x6b3a20, dark: 0.35 }, candy: { dust: 0xffdcea, clod: [0xf7b6d0, 0xfff0f5, 0xc98a5e], print: 0xa85a78, dark: 0.4 },
};
const MAX_PRINTS = 90, MAX_SHAKEN = 9, BIRDS = 16;

/** A tree taken out of the scenery to be shaken or knocked over: rocked about its foot. */
interface Shaken { id: number; pivot: THREE.Group; mesh: THREE.Mesh; axis: THREE.Vector3; a: number; v: number; down: boolean; h: number; from?: number }

export class CreatureView {
  private now: { d: CreatureAttack; puppet: Puppet | null } | null = null;
  private waiting = 0;
  private shaken: Shaken[] = []; private gone = new Set<number>();
  private prints: THREE.InstancedMesh; private printN = 0;
  private ring: THREE.Mesh; private ringT = -1; private ringMat: THREE.ShaderMaterial;
  private bolts: { mesh: THREE.Mesh; t: number }[] = [];
  private birds: THREE.InstancedMesh; private flock: { p: THREE.Vector3; v: THREE.Vector3; ph: number; t: number }[] = [];
  private trailT = 0; private m = new THREE.Matrix4(); private was = new Map<string, number>();
  constructor(private s: Stage) {
    this.prints = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, alphaMap: softDisc(0.35), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }), MAX_PRINTS);
    this.prints.count = 0; this.prints.frustumCulled = false; s.group.add(this.prints);
    // The roar: a faint rippling shell racing outward, brightest at its edge.
    this.ringMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { k: { value: 0 } },
      vertexShader: 'varying vec3 n; varying vec3 e; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); e = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform float k; varying vec3 n; varying vec3 e; void main() { float f = pow(1.0 - abs(dot(normalize(n), normalize(e))), 5.0); gl_FragColor = vec4(vec3(1.0), f * 0.42 * k); }' });
    this.ring = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), this.ringMat); this.ring.visible = false; this.ring.renderOrder = 1003; this.ring.frustumCulled = false; s.group.add(this.ring);
    const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.35, 0, 0, -0.35, -0.9, 0.25, -0.15, 0, 0, 0.35, 0, 0, -0.35, 0.9, 0.25, -0.15, 0, 0, 0.45, 0.07, 0, 0, -0.07, 0, -0.45], 3)); w.computeVertexNormals();
    this.birds = new THREE.InstancedMesh(w, new THREE.MeshBasicMaterial({ color: 0x23262b, side: THREE.DoubleSide }), BIRDS); this.birds.count = 0; this.birds.frustumCulled = false; s.group.add(this.birds);
  }
  private get soil() { return SOIL[this.s.view.skinShown] ?? SOIL.meadow; }

  /** Fetches a creature's body ahead of time (when the disasters' list opens). */
  static fetch(kinds: CreatureKind[]) { for (const k of kinds) if (k !== 'jelly' && k !== 'robot') { void body(k).catch(() => 0); if (k === 'crater') void body('tentacle').catch(() => 0); } }

  private start(d: CreatureAttack) {
    this.drop(); const now = { d, puppet: null as Puppet | null }, n = ++this.waiting; this.now = now; this.was.clear();
    puppet(d.kind, this.s.view.graphics).then(p => {
      if (this.now !== now || n !== this.waiting) { p.dispose(); return; }
      p.group.visible = false; this.s.group.add(p.group); now.puppet = p; this.s.view.prepare();
    }).catch(e => console.warn('A creature could not be drawn', e));
  }
  private drop() { const p = this.now?.puppet; if (p) { this.s.group.remove(p.group); p.dispose(); } this.now = null; }

  handle(e: DisasterEvent, d: Disaster | null) {
    if (e.type === 'dent') { this.crumble(e.x, e.z, e.r); return; }
    if (e.type !== 'creature' || !(d instanceof CreatureAttack)) return;
    this.did(e.what, e.x, e.y, e.z, e.k, d.creature);
  }

  private did(what: CreatureDid, x: number, y: number, z: number, k: number, c: Creature) {
    const s = this.s, soil = this.soil, V = (a = 0, b = 0, d = 0) => new THREE.Vector3(a, b, d), kind = c.kind;
    const puffs = (n: number, r: number, speed: number, size: number, alpha: number, life = 2, up = 0.25) => { for (let i = 0; i < n; i++) { const a = random() * 2 * PI, q = r * (0.6 + 0.4 * random()); s.dust(x + cos(a) * q, s.ground(x, z) + 0.4, z + sin(a) * q, soil.dust, size * 0.5, size * (1 + random()), V(cos(a) * speed, speed * up * (0.5 + random()), sin(a) * speed), life * (0.7 + random() * 0.6), alpha); } };
    if (what === 'thump') { const soft = kind === 'cat' ? 0.25 : kind === 'jelly' ? 0 : 0.55; s.shake(soft * k); this.rattle(x, z, 34, 0.5 * k * (soft + 0.2)); if (kind !== 'jelly' && kind !== 'cat') puffs(5 * k, 4, 1.5, 3, 0.35 * k); if (k > 0.55 && !this.flock.length) this.putUp(x, z); }
    else if (what === 'step') { if (k < 0.12) return; s.shake(0.32 * k); this.print(c, x, z); puffs(3 + 7 * k, c.build.footR, 2.2, 1.2 + 2.6 * k, 0.5 * min(1, 0.4 + k)); this.rattle(x, z, 14, 0.22 * k); }
    else if (what === 'burst' || what === 'dive' || what === 'sink') {
      const big = what === 'burst' ? 1 : 0.55, r = c.build.girth; s.shake(0.9 * big); puffs(34 * big, r, 7, 7, 0.8, 3.4, 0.9); for (let i = 0; i < 46 * big; i++) { const a = random() * 2 * PI, q = r * (0.5 + 0.6 * random()); s.clod(x + cos(a) * q, s.ground(x, z), z + sin(a) * q, soil.clod[i % 3], 0.9 + random() * 1.1); } this.rattle(x, z, 26, 0.5 * big);
    }
    else if (what === 'splash') { for (let i = 0; i < 40 * min(1, k + 0.3); i++) { const a = random() * 2 * PI, q = c.build.girth * (0.4 + random() * 0.7); s.dust(x + cos(a) * q, y, z + sin(a) * q, 0xeaf4fa, 0.7, 2.2 + random() * 2, V(cos(a) * 4, (5 + random() * 9) * min(1, k + 0.3), sin(a) * 4), 1.6, 0.75, 0, { rise: -9, drag: 0.4 }); } }
    else if (what === 'roar') {
      if (kind !== 'jelly') { s.shake(0.8); this.ring.position.set(x, y, z); this.ringT = 0; } this.rattle(x, z, 60, 1, true);
      const g = s.ground(x, z); for (let i = 0; i < 54; i++) { const a = (i / 54) * 2 * PI; s.dust(x + cos(a) * 5, g + 0.4, z + sin(a) * 5, soil.dust, 1.5, 4.5, V(cos(a) * 17, 0.8, sin(a) * 17), 1.8, 0.32, 0, { drag: 0.9 }); }
    }
    else if (what === 'swing') this.rattle(x, z, 12, 0.3, true);
    else if (what === 'slam' || what === 'bounce') { s.shake((kind === 'cat' ? 0.18 : 0.75) * k); const n = kind === 'cat' ? 4 : 18; puffs(n * k + 2, 1.6, 6, 3.2 + 2 * k, 0.6, 2.2, 0.5); if (kind !== 'cat') for (let i = 0; i < 9 * k; i++) s.clod(x, s.ground(x, z), z, soil.clod[i % 3], 0.8); this.rattle(x, z, 18, 0.4 * k); }
    else if (what === 'snip' || what === 'grab') { for (let i = 0; i < 5; i++) s.spark({ p: V(x, y, z), v: V((random() - 0.5) * 7, 2 + random() * 3, (random() - 0.5) * 7), size: 0.22, grow: 0.05, life: 0.35, alpha: 0.8, color: 0xffe2a0, end: 0xff7a20, rise: -8 }); }
    else if (what === 'zap') { this.bolt(x, y, z, c); s.flash(x, y + 2, z, 420 * k); for (let i = 0; i < 14 * k; i++) s.spark({ p: V(x, y, z), v: V((random() - 0.5) * 13, random() * 9, (random() - 0.5) * 13), size: 0.3, grow: 0.04, life: 0.5, alpha: 1, color: 0xdff2ff, end: 0x4a8cff, rise: -9 }); puffs(6 * k, 1, 2, 2.5, 0.5); }
    else if (what === 'burp') for (let i = 0; i < 10; i++) s.dust(x, y, z, kind === 'gummy' ? 0xffc0d8 : 0xb8e8c8, 0.8, 3, V(cos(c.heading) * 5 + (random() - 0.5) * 2, 0.6 + random(), sin(c.heading) * 5 + (random() - 0.5) * 2), 1.4, 0.4);
    else if (what === 'set') puffs(4, 1, 1.4, 1.4, 0.4, 1.2);
  }

  /** A dent's rim: clods thrown up all round, and dust hanging in it. */
  private crumble(x: number, z: number, r: number) {
    const s = this.s, soil = this.soil; for (let i = 0; i < 8 + r * 5; i++) { const a = random() * 2 * PI, q = r * (0.85 + random() * 0.4); s.clod(x + cos(a) * q, s.ground(x, z), z + sin(a) * q, soil.clod[i % 3], 0.5); }
    for (let i = 0; i < 6 + r * 2; i++) { const a = random() * 2 * PI, q = r * random(); s.dust(x + cos(a) * q, s.ground(x, z) + 0.4, z + sin(a) * q, soil.dust, 2, 5, new THREE.Vector3(cos(a), 1, sin(a)), 3, 0.5); }
    for (const pr of s.view.scenery.props()) if (hypot(pr.x - x, pr.z - z) < r * 0.8 && !this.gone.has(pr.id)) { this.gone.add(pr.id); if (pr.group === 'tree') this.fell(pr.id, pr, x, z); else s.view.scenery.hide(pr.id); }
  }

  /** A footprint: a dark hollow pressed in the ground, long the way it walks; they stay until Rebuild. */
  private print(c: Creature, x: number, z: number) {
    const s = this.s, r = c.build.footR * 1.2, y = s.ground(x, z), e = 0.8, n = new THREE.Vector3(s.ground(x - e, z) - s.ground(x + e, z), 2 * e, s.ground(x, z - e) - s.ground(x, z + e)).normalize(), i = this.printN++ % MAX_PRINTS;
    if (this.s.water() > y + 0.1) return;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -c.heading));
    this.m.compose(new THREE.Vector3(x, y + 0.05, z), q, new THREE.Vector3(r * 1.25, 1, r)); this.prints.setMatrixAt(i, this.m); this.prints.count = max(this.prints.count, i + 1); this.prints.instanceMatrix.needsUpdate = true;
    const m = this.prints.material as THREE.MeshBasicMaterial; m.color.setHex(this.soil.print); m.opacity = this.soil.dark;
  }

  /** Takes a tree out of the scenery, standing where it stood, to rock about its foot. */
  private take(pr: { id: number; x: number; y: number; z: number; h: number }): Shaken | null {
    const mesh = this.s.view.scenery.take(pr.id); if (!mesh) return null; this.gone.add(pr.id);
    const pivot = new THREE.Group(); pivot.position.set(pr.x, pr.y, pr.z); mesh.position.sub(pivot.position); pivot.add(mesh); this.s.group.add(pivot);
    const t: Shaken = { id: pr.id, pivot, mesh, axis: new THREE.Vector3(1, 0, 0), a: 0, v: 0, down: false, h: pr.h }; this.shaken.push(t); return t;
  }
  /** Shakes the trees near a place (a few of them), or with `out` sways them away from it. */
  private rattle(x: number, z: number, r: number, k: number, out = false) {
    if (k < 0.04) return; let room = MAX_SHAKEN - this.shaken.length;
    if (room > 0) { const near = this.s.view.scenery.props().filter(p => p.group === 'tree' && !this.gone.has(p.id)).map(p => ({ p, d: hypot(p.x - x, p.z - z) })).filter(o => o.d < r).sort((a, b) => a.d - b.d); for (const o of near) { if (room-- <= 0) break; this.take(o.p); if (!out) break; } }
    for (const t of this.shaken) { if (t.down) continue; const dx = t.pivot.position.x - x, dz = t.pivot.position.z - z, d = hypot(dx, dz) || 1; if (d > r) continue; const a = out ? 0 : random() * 6.28, f = (1 - d / r) * k * (out ? 1.6 : 1); if (out || Math.abs(t.v) < 0.2) t.axis.set((dz * cos(a) - dx * sin(a)) / d, 0, -(dx * cos(a) + dz * sin(a)) / d); t.v += f; }
  }
  private fell(id: number, pr: { id: number; x: number; y: number; z: number; h: number }, x: number, z: number) {
    let t = this.shaken.find(q => q.id === id) ?? null; if (!t && this.shaken.length < MAX_SHAKEN + 6) t = this.take(pr); if (!t) { this.gone.add(id); this.s.view.scenery.hide(id); return; }
    if (t.down) return; const dx = pr.x - x, dz = pr.z - z, d = hypot(dx, dz) || 1; t.axis.set(dz / d, 0, -dx / d); t.a = Math.abs(t.a); t.v = 0.6; t.down = true;
  }

  /** Birds put up from round about, off over the trees (where there are birds). */
  private putUp(x: number, z: number) {
    if (!['meadow', 'snow', 'desert', 'candy'].includes(this.s.view.skinShown)) return; const a0 = random() * 6.28;
    for (let i = 0; i < BIRDS; i++) { const a = random() * 6.28, r = 3 + random() * 9, px = x + cos(a) * r, pz = z + sin(a) * r; this.flock.push({ p: new THREE.Vector3(px, this.s.ground(px, pz) + 3 + random() * 3, pz), v: new THREE.Vector3(cos(a0) * (6 + random() * 3) + cos(a) * 2, 4 + random() * 2, sin(a0) * (6 + random() * 3) + sin(a) * 2), ph: random() * 6, t: -random() * 0.7 }); }
  }

  /** A crooked bolt from the jellyfish's bell down one of its arms to what it strikes. */
  private bolt(x: number, y: number, z: number, c: Creature) {
    const a = new THREE.Vector3(c.x, c.y + c.air + 1, c.z), b = new THREE.Vector3(x, y, z), n = 14, pts: THREE.Vector3[] = []; for (let i = 0; i <= n; i++) { const u = i / n, w = sin(PI * u) * 1.1; pts.push(a.clone().lerp(b, u).add(new THREE.Vector3((random() - 0.5) * w * 2, (random() - 0.5) * w, (random() - 0.5) * w * 2))); }
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.05), mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 70, 0.11, 5), BOLT); mesh.frustumCulled = false; mesh.renderOrder = 1002; const halo = new THREE.Mesh(new THREE.TubeGeometry(curve, 50, 0.42, 6), HALO); halo.frustumCulled = false; halo.renderOrder = 1001; mesh.add(halo); this.s.group.add(mesh); this.bolts.push({ mesh, t: 0 });
  }

  update(dt: number, d: Disaster | null) {
    const on = d instanceof CreatureAttack && !d.done ? d : null, s = this.s; if (on && this.now?.d !== on) this.start(on); else if (!on && this.now) this.drop();
    const p = this.now?.puppet;
    if (on && p) { const c = on.creature; p.group.visible = c.visible; if (c.visible) { p.update(c, dt, s.view.camera.position); this.through(on, dt); } else if (c.kind === 'serpent' && c.act === 'warning') this.furrow(c, dt); }
    for (const t of this.shaken) {
      if (t.from !== undefined) { /* the rewind sets it */ }
      else if (t.down) { if (t.a < 1.45) { t.v += (sin(max(0.12, t.a)) * 9 / max(1, t.h * 0.35)) * dt * 2; t.a = min(1.45, t.a + t.v * dt); if (t.a >= 1.45) { const e = new THREE.Vector3().crossVectors(t.axis, new THREE.Vector3(0, 1, 0)).multiplyScalar(t.h * 0.6).add(t.pivot.position); for (let i = 0; i < 6; i++) s.dust(e.x + (random() - 0.5) * 3, e.y + 0.3, e.z + (random() - 0.5) * 3, this.soil.dust, 1, 3.5, new THREE.Vector3((random() - 0.5) * 3, 0.8, (random() - 0.5) * 3), 1.6, 0.5); } } }
      else { const h = min(dt, 0.04); t.v += (-t.a * 90 - t.v * 2.2) * h; t.a += t.v * h; }
      t.pivot.quaternion.setFromAxisAngle(t.axis, t.a);
    }
    if (this.ringT >= 0) { this.ringT += dt; const k = this.ringT / 1.3; this.ring.visible = k < 1; this.ring.scale.setScalar(3 + 48 * k); this.ringMat.uniforms.k.value = max(0, 1 - k) ** 1.5; if (k >= 1) this.ringT = -1; }
    this.bolts = this.bolts.filter(b => { b.t += dt; b.mesh.visible = b.t < 0.05 || (b.t > 0.08 && b.t < 0.2); if (b.t < 0.25) return true; this.unbolt(b.mesh); return false; });
    this.flock = this.flock.filter(b => { b.t += dt; if (b.t > 0) { b.v.y += (1.2 - b.v.y) * dt * 0.7; b.p.addScaledVector(b.v, dt); } return b.t < 9; });
    this.flock.forEach((b, i) => { const flap = sin(b.t * 19 + b.ph); this.m.compose(b.p, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(b.v.x, b.v.z)), b.t < 0 || b.p.distanceTo(s.view.camera.position) < 22 ? new THREE.Vector3(0, 0, 0) : new THREE.Vector3(0.42, 1.1 * flap, 0.42)); this.birds.setMatrixAt(i, this.m); });
    this.birds.count = this.flock.length; if (this.flock.length) this.birds.instanceMatrix.needsUpdate = true;
  }

  /** What it walks through: trees go over, small things are trodden flat; and the dust round whatever is coming out of the ground. */
  private through(d: CreatureAttack, dt: number) {
    const c = d.creature, s = this.s; this.trailT += dt; if (this.trailT < 0.05) return; this.trailT = 0;
    if (c.kind === 'jelly') return; const spots: { x: number; z: number; r: number }[] = [];
    if (c.kind === 'serpent') { const a = (c as unknown as { along(k: number): { x: number; y: number; z: number } }); let up = false; for (let i = 0; i < 46; i += 1.5) { const q = a.along(i), g = s.ground(q.x, q.z), out = q.y > g; if (q.y > g - 1 && q.y < g + 4) spots.push({ x: q.x, z: q.z, r: 2.4 }); if (i && out !== up) { for (let k = 0; k < 2; k++) { const t = random() * 6.28; s.dust(q.x + cos(t) * 1.8, g + 0.3, q.z + sin(t) * 1.8, this.soil.dust, 1.2, 3.6, new THREE.Vector3(cos(t) * 2.5, 1 + random(), sin(t) * 2.5), 1.4, 0.45); } if (random() < 0.5) s.clod(q.x, g, q.z, this.soil.clod[0], 0.7); } up = out; } }
    else { spots.push({ x: c.x, z: c.z, r: c.kind === 'cat' ? 2.4 : c.build.girth * 0.75 }); if (c.sunk > 0.5 && c.act !== 'warning') { const g = s.ground(c.x, c.z); for (let k = 0; k < 4; k++) { const a = random() * 6.28, r = c.build.girth * (0.8 + 0.3 * random()); s.dust(c.x + cos(a) * r, g + 0.4, c.z + sin(a) * r, this.soil.dust, 2, 5.5, new THREE.Vector3(cos(a) * 3, 1.5, sin(a) * 3), 2, 0.55); s.clod(c.x + cos(a) * r, g, c.z + sin(a) * r, this.soil.clod[k % 3], 0.7); } } if (c.kind === 'robot' && c.speed > 1) s.dust(c.x - cos(c.heading) * 4, s.ground(c.x, c.z) + 0.4, c.z - sin(c.heading) * 4 + (random() - 0.5) * 6, this.soil.dust, 0.8, 2.6, new THREE.Vector3(0, 0.6, 0), 1.3, 0.35); }
    for (const pr of s.view.scenery.props()) for (const q of spots) if (hypot(pr.x - q.x, pr.z - q.z) < q.r + pr.r * 0.4) { if (this.gone.has(pr.id)) break; if (pr.group === 'tree') this.fell(pr.id, pr, q.x - cos(c.heading) * 0.8, q.z - sin(c.heading) * 0.8); else if (pr.group !== 'rock' || pr.h < 2) { this.gone.add(pr.id); s.view.scenery.hide(pr.id); } break; }
    for (const t of this.shaken) if (!t.down) for (const q of spots) if (hypot(t.pivot.position.x - q.x, t.pivot.position.z - q.z) < q.r + 0.5) this.fell(t.id, { id: t.id, ...xyz(t.pivot.position), h: t.h }, q.x, q.z);
    // A robot's treads and the serpent's belly leave their marks as they go.
    if (c.kind === 'robot') { const go = c as unknown as { tread: number[] }, n = Math.floor(go.tread[0] / 1.6); if (n !== this.was.get('tread')) { this.was.set('tread', n); for (const k of [-3.1, 3.1]) { const q = c.own(0, 0, k); this.print({ ...c, build: { ...c.build, footR: 0.95 }, heading: c.heading } as Creature, q.x, q.z); } } }
  }
  /** Something big moving along under the sand. */
  private furrow(c: Creature, dt: number) {
    this.trailT += dt; if (this.trailT < 0.03) return; this.trailT = 0; const s = this.s;
    for (let k = 0; k < 3; k++) { const a = random() * 6.28, r = random() * 2, x = c.x + cos(a) * r, z = c.z + sin(a) * r, g = s.ground(x, z); s.dust(x, g + 0.2, z, this.soil.dust, 1.6, 4, new THREE.Vector3(cos(a) * 2, 1.4, sin(a) * 2), 1.8, 0.6); s.clod(x, g, z, this.soil.clod[k], 0.75); }
    this.print({ ...c, build: { ...c.build, footR: 1.6 }, heading: c.heading } as Creature, c.x, c.z);
  }
  private unbolt(m: THREE.Mesh) { this.s.group.remove(m); m.geometry.dispose(); (m.children[0] as THREE.Mesh).geometry.dispose(); }

  /** Rebuild played backward, `k` of the way (0 to 1): trees stand up again and the footprints fade. */
  rewind(k: number) {
    if (this.now) this.drop(); this.flock = []; const e = k * k * (3 - 2 * k);
    for (const t of this.shaken) { t.from ??= t.a; t.a = t.from * (1 - e); t.v = 0; }
    (this.prints.material as THREE.MeshBasicMaterial).opacity = this.soil.dark * (1 - e);
  }

  /** Takes it all away (Rebuild). The scenery puts its own trees back. */
  clear() {
    this.drop(); this.waiting++; for (const t of this.shaken) { this.s.group.remove(t.pivot); t.mesh.geometry.dispose(); (t.mesh.material as THREE.Material).dispose(); } if (this.gone.size) this.s.view.scenery.restore();
    this.shaken = []; this.gone.clear(); this.prints.count = 0; this.printN = 0; this.ring.visible = false; this.ringT = -1; for (const b of this.bolts) this.unbolt(b.mesh); this.bolts = []; this.flock = []; this.birds.count = 0;
  }
}
const xyz = (p: THREE.Vector3) => ({ x: p.x, y: p.y, z: p.z });
const BOLT = new THREE.MeshBasicMaterial({ color: 0xf4faff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }), HALO = new THREE.MeshBasicMaterial({ color: 0x5aa0ff, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.35, depthWrite: false });
