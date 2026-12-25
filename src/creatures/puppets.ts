/**
 * How each sculpted creature holds itself: its limbs brought to where the core (core/creatures) says its hands and feet
 * are, and the rest of the body following with some weight (docs/handoffs/CREATURES.md).
 */
import * as THREE from 'three';
import type { Quality } from '../perf';
import type { CraterBeast, GiantCat, Serpent } from '../core/creatures/kinds';
import type { Creature, P3 } from '../core/creatures/creature';
import { Jelly } from './jelly';
import { looks, type BodyName } from './looks';
import type { Rig } from './model';
import { Robot } from './robot';
import { Poser, Q, V, clamp, facing, frame, rotX, rotY, rotZ } from './pose';

const { sin, cos, PI, hypot, atan2, min, max, exp, sqrt } = Math;

/** A creature as drawn. `eyeAt` is where the camera is (a cat stares at it). */
export interface Puppet { group: THREE.Group; update(c: Creature, dt: number, eyeAt: THREE.Vector3): void; dispose(): void }

/** A value that follows another with a little lag. */
class Soft { v: number; constructor(v = 0) { this.v = v; } to(w: number, dt: number, rate = 8) { this.v += (w - this.v) * (1 - exp(-dt * rate)); return this.v; } }

abstract class Sculpted implements Puppet {
  readonly group = new THREE.Group();
  protected p: Poser;
  protected yaw = new Soft(); protected pitch = new Soft();
  constructor(readonly rig: Rig) { this.group.add(rig.group); this.p = new Poser(rig); }
  /** From the world to the creature's own axes. */
  protected local(q: P3) { return this.group.worldToLocal(V(q.x, q.y, q.z)); }
  protected place(c: Creature, stretch = V(1, 1, 1)) {
    this.group.position.set(c.x, c.y - c.sunk + c.air, c.z); this.group.rotation.y = -c.heading; this.group.scale.copy(stretch); this.group.updateMatrixWorld(true);
  }
  /** Which way the head turns to look at something, from a place in its own axes, no further than it can. */
  protected gaze(at: P3, from: THREE.Vector3, dt: number, yaw = 1.1, up = 0.7, down = 0.9, rate = 5) {
    const d = this.local(at).sub(from), h = hypot(d.x, d.z); this.yaw.to(clamp(atan2(d.z, max(0.01, d.x + (h < 1 ? 1 : 0))), -yaw, yaw), dt, rate); this.pitch.to(clamp(atan2(d.y, max(1, h)), -down, up), dt, rate);
  }
  abstract update(c: Creature, dt: number, eyeAt: THREE.Vector3): void;
  dispose() { this.rig.dispose(); for (const s of this.rig.skins) (s.material as THREE.Material).dispose(); this.rig.group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !this.rig.skins.includes(m as THREE.SkinnedMesh)) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); }
}

/** Mossback: heavy, bent, its weight going from foot to foot. */
class Giant extends Sculpted {
  private bend = new Soft(0.12); private twist = new Soft(); private hipX = new Soft(); private hipZ = new Soft(); private hipY = new Soft();
  update(c: Creature, dt: number) {
    this.place(c); const p = this.p, t = c.t, feet = c.feet.map(f => this.local(f)), hands = c.hands.map(h => this.local(h)), ankle = 1.1;
    // The hips over the feet, more over the one that stands, and low enough that both legs reach.
    let wx = 0, wz = 0, w = 0; c.feet.forEach((f, i) => { const k = f.k < 1 || f.own ? 0.25 : 1; wx += feet[i].x * k; wz += feet[i].z * k; w += k; });
    this.hipX.to(clamp(wx / w - 0.5, -2, 2) * 0.55, dt, 6); this.hipZ.to((wz / w) * 0.45, dt, 5);
    const rest = p.rest('hips'), hip = V(rest.x + this.hipX.v, rest.y, rest.z + this.hipZ.v), L = (p.span('thighL', 'shinL') + p.span('shinL', 'footL')) * 0.985; let low = 0;
    ['L', 'R'].forEach((s, i) => { if (c.feet[i].own && feet[i].y > 2) return; const j = p.rest(`thigh${s}`), dx = hip.x + j.x - rest.x - feet[i].x, dz = hip.z + j.z - rest.z - feet[i].z, y = sqrt(max(4, L * L - dx * dx - dz * dz)); low = max(low, hip.y + j.y - rest.y - (feet[i].y + ankle + y)); });
    const crouch = c.act === 'smash' && c.actT > 0.8 ? 0.9 : c.act === 'roar' ? 0.35 : c.act === 'warning' ? 0 : 0.15; hip.y -= this.hipY.to(low + crouch, dt, 10);
    // It bends and turns from the waist as far as its hands need.
    const busy = c.busy === 9 ? [0, 1] : c.busy >= 0 ? [c.busy] : [], arm = (p.span('armL', 'foreL') + p.span('foreL', 'handL')) + 0.9; let bend = 0.1 + 0.06 * clamp(c.speed / 6), twist = 0;
    for (const i of busy) {
      const h = hands[i], s = i ? 1 : -1; twist += clamp(atan2(h.z - s * 3.2, max(2, h.x)), -0.8, 0.8) * 0.7 / busy.length;
      for (let b = -0.1; b < 1.25; b += 0.08) { bend = max(bend, b); const sh = V(0.4, 6.7, s * 4.2).applyQuaternion(rotZ(-b)).applyQuaternion(rotY(-twist)).add(hip); if (sh.distanceTo(h) < arm) break; if (h.y > 14) break; }
      if (h.y > 14) bend = -0.12;
    }
    const roar = c.roaring; if (c.act === 'roar') bend = c.actT < 0.45 ? -0.2 : 0.34 * roar;
    this.bend.to(bend, dt, 9); this.twist.to(twist, dt, 8); const b = this.bend.v, tw = this.twist.v, breath = 0.02 * sin(t * 1.7), tilt = this.hipZ.v * 0.05;
    p.set('hips', rotY(-tw * 0.25).multiply(rotZ(-b * 0.3)).multiply(rotX(tilt)), hip);
    p.set('spine', rotY(-tw * 0.6).multiply(rotZ(-b * 0.65)).multiply(rotX(-tilt)));
    p.set('chest', rotY(-tw).multiply(rotZ(-b - breath)).multiply(rotX(-tilt * 1.5 + (roar ? sin(t * 38) * 0.012 * roar : 0))));
    this.gaze(c.look, p.at('head'), dt); p.set('head', facing(this.yaw.v * 0.8 + tw * 0.2, clamp(this.pitch.v, -0.8, 0.5) + 0.25 * roar + (roar ? sin(t * 31) * 0.02 : 0) - 0.05));
    p.with('jaw', rotZ(-0.5 * c.mouth));
    ['L', 'R'].forEach((s, i) => {
      const k = i ? 1 : -1, sh = p.at(`arm${s}`).clone(), h = hands[i].clone(), dir = h.clone().sub(sh).normalize(), wrist = h.clone().addScaledVector(dir, -1.3);
      p.limb(`arm${s}`, `fore${s}`, `hand${s}`, wrist, V(-0.8, busy.includes(i) ? 0.2 : -0.2, k * 0.8));
      p.with(`hand${s}`, rotZ(busy.includes(i) ? 0.1 : 0.25)); const g = c.grip[i]; p.with(`grip${s}`, rotZ(-0.2 + 1.2 * g)); p.with(`thumb${s}`, rotX(k * 0.5 * g));
      const f = feet[i], lift = c.feet[i].k < 1 ? sin(PI * c.feet[i].k) : 0, a = f.clone(); a.y += ankle; a.x -= 0.5; const got = p.limb(`thigh${s}`, `shin${s}`, `foot${s}`, a, V(1, 0, k * 0.25));
      void got; p.set(`foot${s}`, rotZ(-0.35 * lift * (c.feet[i].k < 0.5 ? 1 : -0.6)));
    });
  }
}

/** The gummy bear: all bounce; its short limbs stretch to where they are going, and it wobbles after every move. */
class Gummy extends Sculpted {
  private wob = 0; private wobV = 0; private last = 0; private bend = new Soft(); private twist = new Soft();
  update(c: Creature, dt: number) {
    const v = c.squash + clamp((c.y + c.air - this.last) * 0.0, -1, 1); this.last = c.y + c.air; this.wobV += ((v - this.wob) * 160 - this.wobV * 7) * min(dt, 0.03); this.wob += this.wobV * min(dt, 0.03);
    const sq = clamp(this.wob * 0.26, -0.34, 0.34), wide = 1 / sqrt(1 + sq); this.place(c, V(wide, 1 + sq, wide)); const p = this.p, t = c.t, feet = c.feet.map(f => this.local(f)), hands = c.hands.map(h => this.local(h));
    const busy = c.busy === 9 ? [0, 1] : c.busy >= 0 ? [c.busy] : [], flop = c.act === 'flop' ? clamp(c.air / 9) : 0; let bend = c.roaring ? -0.12 : 0.04, twist = 0;
    for (const i of busy) { const h = hands[i], s = i ? 1 : -1; twist += clamp(atan2(h.z - s * 2.5, max(2, h.x)), -0.7, 0.7) * 0.6 / busy.length; if (h.y < 8) bend = max(bend, clamp((8 - h.y) * 0.09 + (hypot(h.x, h.z) - 5) * 0.06, 0, 0.8)); }
    const walk = c.air ? 0 : clamp(c.speed / 6), roll = walk ? sin(t * 6) * 0.08 : sin(t * 1.4) * 0.015; this.bend.to(bend + flop * 0.5, dt, 9); this.twist.to(twist, dt, 8); const b = this.bend.v, tw = this.twist.v;
    const hip = p.rest('hips').clone(); hip.z += (feet[0].z + feet[1].z) * 0.2; hip.x += clamp((feet[0].x + feet[1].x) / 2 - 1.3, -1, 1) * 0.4; hip.y -= b * 0.8;
    p.set('hips', rotX(roll).multiply(rotZ(-b * 0.4)).multiply(rotY(-tw * 0.4)), hip); p.set('chest', rotX(-roll * 0.5).multiply(rotY(-tw)).multiply(rotZ(-b - 0.02 * sin(t * 2))));
    this.gaze(c.look, p.at('head'), dt, 0.8, 0.5, 0.6); p.set('head', facing(this.yaw.v, this.pitch.v * 0.7 + 0.22 * c.roaring - this.wobV * 0.012).multiply(rotX(-roll))); p.with('jaw', rotZ(-0.42 * c.mouth));
    for (const s of ['L', 'R']) p.with(`ear${s}`, rotZ(clamp(-this.wobV * 0.03, -0.3, 0.3)));
    ['L', 'R'].forEach((s, i) => {
      const k = i ? 1 : -1, h = hands[i].clone(); if (!busy.includes(i)) { const c0 = V(4.8, 6.4 + this.wobV * -0.06, k * 3.6).sub(p.rest('chest')).applyQuaternion(p.w.chest).add(p.p.chest); h.lerp(c0, 0.85); if (flop) h.lerp(V(3, 11, k * 7), flop); }
      const sh = p.at(`arm${s}`).clone(), d = h.clone().sub(sh), n = d.length(), u = d.clone().normalize(), m = sh.clone().addScaledVector(u, n * 0.42).add(V(0, -0.25, k * 0.25)), e = sh.clone().addScaledVector(u, max(0.5, n - 0.7));
      p.set(`arm${s}`, p.aim(`arm${s}`, p.rest(`fore${s}`), m.clone().sub(sh), p.w.chest)); p.set(`fore${s}`, p.aim(`fore${s}`, p.rest(`hand${s}`), e.clone().sub(m), p.w[`arm${s}`]), m); p.set(`hand${s}`, p.w[`fore${s}`], e);
      const f = feet[i].clone(); if (c.air) f.set(1.5 + flop * 1.5, flop * 2.5, k * (2.35 + flop * 2.2)); const hp = p.at(`thigh${s}`).clone(), a = f.add(V(-0.2, 1.4, 0));
      p.set(`thigh${s}`, p.aim(`thigh${s}`, p.rest(`foot${s}`), a.clone().sub(hp), p.w.hips)); p.set(`foot${s}`, rotZ(c.air ? 0.5 * flop : c.feet[i].k < 1 ? 0.2 * sin(PI * c.feet[i].k) : 0), a);
    });
  }
}

/** The ice crab: eight legs on tiptoe, the body slung low between them, claws up. */
class Crab extends Sculpted {
  private tip = new Soft(); private rise = new Soft();
  update(c: Creature, dt: number) {
    this.place(c); const p = this.p, t = c.t, moving = clamp(c.speed / 6), low = c.hands.length && c.busy >= 0 ? min(...(c.busy === 9 ? [0, 1] : [c.busy]).map(i => this.local(c.hands[i]).y)) : 5;
    this.rise.to((c.roaring ? 1.3 : 0) + (low > 9 ? 1.2 : low < 3 ? -1 : 0) + sin(t * 9) * 0.1 * moving, dt, 6); this.tip.to((c.roaring ? 0.22 : 0) + clamp((low - 5) * 0.03, -0.1, 0.22), dt, 6);
    p.set('body', rotZ(this.tip.v + 0.012 * sin(t * 1.6)).multiply(rotX(0.03 * sin(t * 7) * moving)), p.rest('body').clone().add(V(0, this.rise.v + 0.08 * sin(t * 1.9), 0)));
    p.with('jaw', rotZ(-0.35 * c.mouth - 0.06 * (1 + sin(t * 11)) * (c.roaring ? 1 : 0.5)));
    this.gaze(c.look, p.at('jaw'), dt); for (const [s, k] of [['L', -1], ['R', 1]] as const) {
      p.with(`stalk${s}`, rotY(-this.yaw.v * 0.5).multiply(rotX(k * 0.1 * sin(t * 1.3 + k))).multiply(rotZ(0.12 * sin(t * 2.1 + k) - 0.25 * c.roaring)));
      for (let j = 0; j < 4; j++) { const f = this.local(c.feet[2 * j + (k > 0 ? 1 : 0)]), n = `leg${s}${j}`, foot = V(c.build.feet[2 * j][0], 0, k * 11.2), off = p.rest(`${n}c`).clone().sub(foot); p.limb(`${n}a`, `${n}b`, `${n}c`, f.clone().add(off), V(0, 1, k * 0.2)); p.set(`${n}c`, p.aim(`${n}c`, foot, f.clone().sub(p.at(`${n}c`)), Q())); }
      const i = k > 0 ? 1 : 0, h = this.local(c.hands[i]), sh = p.at(`arm${s}`).clone(), dir = h.clone().sub(sh).normalize().lerp(V(1, 0, -k * 0.15), c.busy === i || c.busy === 9 ? 0.15 : 0.6).normalize(), palm = this.rig.body.marks[`palm${s}`], hand = p.rest(`hand${s}`), tip = V(...palm.at), reach = tip.distanceTo(hand);
      p.limb(`arm${s}`, `fore${s}`, `hand${s}`, h.clone().addScaledVector(dir, -reach), V(-0.2, 0.7, k)); p.set(`hand${s}`, p.aim(`hand${s}`, tip, dir, Q()));
      p.with(`grip${s}`, rotZ(0.62 * (1 - c.grip[i]) - 0.08 + (c.act === 'roar' ? 0.25 * sin(t * 14) * c.roaring : 0)));
    }
  }
}

/** The sand serpent: a head and thirty joints along the way it has gone. */
class Snake extends Sculpted {
  update(c0: Creature, dt: number) {
    const c = c0 as Serpent; this.group.position.set(0, 0, 0); this.group.rotation.set(0, 0, 0); this.group.scale.setScalar(1); this.group.updateMatrixWorld(true); if (!c.path.length) return;
    const p = this.p, at = (d: number) => { const q = c.along(d); return V(q.x, q.y, q.z); }, H = V(cos(c.heading), 0, sin(c.heading)), hd = H.clone();
    const turn = (d: number) => { const x = at(d - 0.9).sub(at(d + 0.9)), w = at(d - 4).sub(at(d + 4)).setY(0); if (d < 0.9 && x.lengthSq() < 0.01) x.copy(at(0).sub(at(1.5))); if (w.length() > 1.2) hd.lerp(w.normalize(), 0.45).normalize(); x.normalize(); return frame(x, V(-hd.x * x.y, sqrt(max(0.0001, 1 - x.y * x.y)), -hd.z * x.y)); };
    // The head looks about a little when it is reared up.
    const q = turn(0.6), head = at(0); this.gaze(c.look, head.clone(), dt); const rear = c.sway || c.act === 'bite' ? 1 : 0; if (rear) { const d = V(c.look.x, c.look.y, c.look.z).sub(head).normalize(), f = V(1, 0, 0).applyQuaternion(q); if (d.dot(f) > -0.2) q.slerp(frame(d.lerp(f, 0.35), V(0, 1, 0)), 0.7); q.multiply(rotX(0.08 * sin(c.t * 1.5))); }
    if (c.roaring) q.multiply(rotZ(0.12 + 0.02 * sin(c.t * 33))); p.set('head', q, head); p.with('jaw', rotZ(-0.95 * c.mouth - 0.03));
    const flare = c.roaring * 0.9 + 0.1 * sin(c.t * 2); p.with('frillL', rotX(-0.35 + flare * 0.8)); p.with('frillR', rotX(0.35 - flare * 0.8));
    for (let i = 0; this.rig.bones[`s${i}`]; i++) { const d = 0.4 + 1.6 * i; let w = turn(d); if (i < 2 && rear) w = w.slerp(q, 0.35 - 0.15 * i); p.set(`s${i}`, w, at(d)); }
  }
}

/** The crater beast: a head in the ground, and six arms each bent from its root to where its tip is. */
class Beast implements Puppet {
  readonly group = new THREE.Group();
  private head: HeadOnly; private arms: Poser[]; private wave = [0, 1, 2, 3, 4, 5].map(() => new Soft(1));
  constructor(head: Rig, private rigs: Rig[]) { this.head = new HeadOnly(head); this.arms = rigs.map(r => new Poser(r)); this.group.add(this.head.group, ...rigs.map(r => r.group)); }
  update(c0: Creature, dt: number) {
    const c = c0 as CraterBeast; this.head.update(c, dt); const N = 16, gap = 1.1;
    this.arms.forEach((p, i) => {
      const r0 = c.root(i), a = V(r0.x, r0.y, r0.z), h = c.hands[i] ?? r0, e = V(h.x, h.y, h.z), busy = c.busy === i, still = this.wave[i].to(busy ? 0.15 : 1, dt, 5), out = V(a.x - c.x, 0, a.z - c.z).normalize(), o = V(e.x - a.x, 0, e.z - a.z); if (o.length() < 2) o.lerp(out, 0.7); o.normalize();
      const L = N * gap, d = a.distanceTo(e), side = V(-o.z, 0, o.x);
      // A curve that leaves the ground going up and is just as long as the arm.
      const curve = (k: number) => { const b = a.clone().addScaledVector(out, k * 0.25).add(V(0, k, 0)), g = e.clone().addScaledVector(o, -k * 0.35).add(V(0, k * (busy ? 0.75 : 0.35), 0)); return (u: number) => { const v = 1 - u; return V().addScaledVector(a, v * v * v).addScaledVector(b, 3 * v * v * u).addScaledVector(g, 3 * v * u * u).addScaledVector(e, u * u * u); }; };
      const long = (f: (u: number) => THREE.Vector3) => { let s = 0, q = f(0); for (let j = 1; j <= 12; j++) { const n = f(j / 12); s += n.distanceTo(q); q = n; } return s; };
      let lo = 0, hi = 22; if (d < L) for (let j = 0; j < 9; j++) { const m = (lo + hi) / 2; if (long(curve(m)) < L) lo = m; else hi = m; } const f = curve(lo), pts: THREE.Vector3[] = [], S = 40; let q = f(0), s = 0; const dist = [0], fine = [q]; for (let j = 1; j <= S; j++) { const n = f(j / S); s += n.distanceTo(q); dist.push(s); fine.push(n); q = n; }
      for (let j = 0, k = 0; j <= N; j++) { const want = (s * j) / N; while (k < S - 1 && dist[k + 1] < want) k++; const u = clamp((want - dist[k]) / max(1e-5, dist[k + 1] - dist[k])), g = fine[k].clone().lerp(fine[k + 1], u), m = j / N, w = sin(c.t * 1.7 - m * 5 + i * 2.1) * still * m * (busy ? 1 - m : 1) * 1.1; pts.push(g.addScaledVector(side, w).addScaledVector(o, cos(c.t * 1.3 - m * 4 + i) * still * m * 0.7)); }
      const curl = Q(), grip = c.grip[i] ?? 0; for (let j = 0; j < N; j++) {
        const y = pts[j + 1].clone().sub(pts[j]).normalize(), x = o.clone().multiplyScalar(max(0.12, y.y)).add(V(0, -y.dot(o), 0)); x.addScaledVector(y, -x.dot(y)).normalize(); const q2 = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, V().crossVectors(x, y)));
        // The tip curls in, tighter when it holds something.
        if (j > N - 6) { curl.multiply(rotZ(-(0.1 + 0.42 * grip + (busy ? 0 : 0.16 * (1 + sin(c.t * 1.1 + i)))))); p.set(`t${j}`, q2.multiply(curl)); } else p.set(`t${j}`, q2, pts[j]);
      }
    });
  }
  dispose() { this.head.dispose(); for (const r of this.rigs) { r.dispose(); for (const s of r.skins) (s.material as THREE.Material).dispose(); } }
}
class HeadOnly extends Sculpted {
  update(c: Creature, dt: number) {
    this.place(c); const p = this.p; this.gaze(c.look, V(0, 5, 0), dt, 0.7, 0.35, 0.3, 4); const r = c.roaring;
    p.set('head', facing(this.yaw.v, this.pitch.v * 0.5 + 0.16 * r + 0.02 * sin(c.t * 1.8)).multiply(rotX(0.05 * sin(c.t * 1.1) + r * 0.02 * sin(c.t * 36))), V(0, 0.25 * sin(c.t * 1.5), 0)); p.with('jaw', rotZ(-0.6 * c.mouth - 0.04 * (1 + sin(c.t * 2.3))));
    for (const e of ['eyeM', 'eyeL', 'eyeR']) { const o = this.eye(e); if (o) o.rotation.set(0, -this.yaw.v * 0.35 + 0.12 * sin(c.t * 0.9 + e.length), 0.1 * sin(c.t * 1.3)); }
  }
  private eye(mark: string) { const m = this.rig.body.marks[mark], at = V(...m.at).sub(this.rig.rest[m.bone]); return this.rig.bones[m.bone].children.find(o => o.position.distanceTo(at) < 0.01); }
}

/** The cat: walks on its toes with its shoulders rolling and its tail up, sits, and reaches with a paw. */
class Cat extends Sculpted {
  private sat = new Soft(); private cx = new Soft(2.9); private drop = new Soft(); private tail: Soft[] = Array.from({ length: 9 }, (_, i) => new Soft(i ? 0.4 : 0.9)); private ear = [0, 0]; private headUp = new Soft(); private open = new Soft();
  update(c0: Creature, dt: number, eyeAt: THREE.Vector3) {
    const c = c0 as GiantCat; this.place(c); const p = this.p, t = c.t, feet = c.feet.map(f => this.local(f)), sit = this.sat.to(c.sit, dt, 14), walk = clamp(c.speed / 8), beat = t * 5.2;
    // The front end: high enough for the paws that stand, leaning toward one that reaches.
    const hips = p.rest('hips').clone().lerp(V(-5.2, 4.1, 0), sit); hips.y += walk * 0.18 * sin(beat * 2); hips.x += clamp((feet[2].x + feet[3].x) / 2 + 6.8, -1.5, 1.5) * 0.4;
    const up = [0, 1].filter(i => c.feet[i].own), reach = up.length ? feet[up[0]] : null, back = p.span('hips', 'spine') + p.span('spine', 'chest'); let lean = 0; if (reach) lean = clamp((reach.x - 7.5) * 0.3, -0.5, 1.8);
    const pitch0 = 0.02 + sit * 0.56; this.cx.to(lean, dt, 6); let pitch = pitch0;
    const arm = (p.span('armAL', 'armBL') + p.span('armBL', 'armCL')) * 0.985; for (; pitch > -0.35; pitch -= 0.03) { let ok = true; for (const i of [0, 1]) if (!c.feet[i].own) { const sh = V(cos(pitch) * back + 2.3 + hips.x + this.cx.v, hips.y + sin(pitch) * back - 1.3, i ? 1.5 : -1.5); if (sh.distanceTo(V(feet[i].x - 0.6, feet[i].y + 1.4, feet[i].z)) > arm) ok = false; } if (ok) break; }
    pitch = this.drop.to(pitch, dt, 10); const sway = walk * 0.07 * sin(beat), breath = 0.012 * sin(t * 2.2), base = Q();
    p.set('hips', rotY(sway).multiply(rotZ(sit * 1.0 + pitch * 0.4)).multiply(rotX(sway * 0.8)), hips.add(V(this.cx.v, 0, 0)));
    const sp = V(cos(pitch * (1 + 0.5 * sit)), sin(pitch * (1 + 0.5 * sit)), 0), s1 = hips.clone().addScaledVector(sp, p.span('hips', 'spine')); s1.y += 0.5 * sit; p.set('spine', rotY(-sway * 0.3).multiply(rotZ(pitch * 1.3)), s1);
    const ch = V(hips.x + cos(pitch) * back, hips.y + sin(pitch) * back + breath * 6, reach ? clamp(-reach.z * 0.12, -0.5, 0.5) : 0); p.set('chest', rotY(-sway).multiply(rotZ(pitch * 0.55 + breath)).multiply(rotX(-sway)), ch);
    // Head: at what it is doing, or (the best part) right at you.
    const lick = c.act === 'lick', look = c.stare ? { x: eyeAt.x, y: eyeAt.y, z: eyeAt.z } : c.look, neck = p.at('neck').clone(); this.gaze(look, neck.clone().add(V(3, 3, 0)), dt, 1.5, 0.6, 1.0, c.stare ? 4 : 6);
    const hu = this.headUp.to(lick ? -0.35 : walk * -0.15 + sit * 0.35 + clamp(this.pitch.v, -0.7, 0.3) * 0.5, dt, 6); p.set('neck', facing(this.yaw.v * 0.45, hu + 0.02 * sin(beat)));
    p.set('head', facing(this.yaw.v, lick ? -0.35 + 0.12 * sin(c.actT * 7) : clamp(this.pitch.v, -0.9, 0.5) + 0.25 * c.mouth).multiply(rotX(c.stare ? 0.12 * sin(t * 0.7) : 0))); p.with('jaw', rotZ(-0.55 * this.open.to(c.mouth, dt, 25)));
    for (const i of [0, 1]) { if (Math.random() < dt * 0.4) this.ear[i] = 1; this.ear[i] *= exp(-dt * 9); p.with(`ear${i ? 'R' : 'L'}`, rotX((i ? 1 : -1) * (0.05 + 0.35 * this.ear[i])).multiply(rotZ(-0.1 * c.mouth))); }
    ['L', 'R'].forEach((s, i) => {
      const f = feet[i], own = c.feet[i].own, k = i ? 1 : -1, air = c.feet[i].k < 1 ? sin(PI * c.feet[i].k) : 0, sh = p.at(`armA${s}`), off = own ? f.clone().sub(sh).normalize().multiplyScalar(-1.5) : V(-0.6 - 0.5 * air, 1.4, 0);
      p.limb(`armA${s}`, `armB${s}`, `armC${s}`, f.clone().add(off), V(-1, own ? -0.4 : 0.1, k * 0.15)); const hang = V(0.6, -1.4, 0);
      p.set(`armC${s}`, own ? base.clone().slerp(Q().setFromUnitVectors(hang.clone().normalize(), f.clone().sub(p.at(`armC${s}`)).normalize()), f.y > 1.2 ? 0.9 : 0.1) : rotZ(-0.9 * air));
      const g = feet[2 + i], gk = c.feet[2 + i].k, ga = gk < 1 ? sin(PI * gk) : 0, d = g.clone().add(V(-0.6 - 0.3 * ga, 0.8, 0)), flat = max(0, sit), tilt = ga * 0.6 - flat * -0.95, hock = p.rest(`legC${s}`).clone().sub(p.rest(`legD${s}`)).applyQuaternion(rotZ(tilt)).add(d);
      p.limb(`legA${s}`, `legB${s}`, `legC${s}`, hock, V(1, 0.25 * sit, k * 0.35 * (1 + sit))); p.set(`legC${s}`, rotZ(tilt)); p.set(`legD${s}`, rotZ(-0.7 * ga));
    });
    // The tail: up like a flagpole when it walks, laid round on the ground with a twitching tip when it sits.
    const bones = 9; for (let i = 0; i < bones; i++) {
      const m = i / (bones - 1), upA = 1.35 - 0.35 * m - 1.1 * max(0, m - 0.65) * 3 * 0.6, sitA = i === 0 ? -0.5 : m < 0.4 ? -0.55 + 1.4 * m : 0.04, a = this.tail[i].to(upA * (1 - sit) + sitA * sit, dt, 5 - 2 * m), wag = 0.16 * sin(t * 2.2 - m * 2.6) * m * (1 - sit) + sit * (0.24 * i + 0.35 * m * sin(t * 2.6 - m * 2) * (m > 0.5 ? 1 : 0.2)), n = `tail${i}`;
      const dir = V(-cos(a) * cos(wag), sin(a), cos(a) * sin(wag)), r = i + 1 < bones ? V().subVectors(p.rest(`tail${i + 1}`), p.rest(n)) : V(-1.5, 0.6, 0); const at = p.at(n); if (at.y < 0.9 && dir.y < 0) dir.y = 0; p.set(n, Q().setFromUnitVectors(r.normalize(), dir.normalize()));
    }
  }
}

/** Fetches what a kind is made of and puts it together. */
export async function puppet(kind: string, q: Quality, _c: Creature): Promise<Puppet> {
  if (kind === 'jelly') return new Jelly();
  if (kind === 'robot') return new Robot();
  if (kind === 'crater') { const [h, ...arms] = await Promise.all([looks('crater', q), ...Array.from({ length: 6 }, () => looks('tentacle', q))]); return new Beast(h, arms); }
  const rig = await looks(kind as BodyName, q);
  return kind === 'mossback' ? new Giant(rig) : kind === 'icecrab' ? new Crab(rig) : kind === 'serpent' ? new Snake(rig) : kind === 'gummy' ? new Gummy(rig) : new Cat(rig);
}

