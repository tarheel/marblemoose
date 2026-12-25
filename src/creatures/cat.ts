/**
 * The giant cat: its coats, its face, and how it holds itself (docs/handoffs/CREATURES.md). The core says where its paws are;
 * here the rest of a real cat follows: shoulder blades that slide as it walks, a back that folds and stretches as it runs,
 * a rump that sits with its hind feet drawn in, a tail that says what it thinks, and a slow blink.
 */
import * as THREE from 'three';
import type { Quality } from '../perf';
import type { GiantCat } from '../core/creatures/kinds';
import type { Creature } from '../core/creatures/creature';
import { fur, gaze, under, type Pelt } from './coat';
import { locks, strands } from './locks';
import { Rig, body, eye, inCoat, picture, type Body, type EyeLook } from './model';
import { shaped, type Shape } from './shape';
import { Q, V, clamp, facing, joint, rotX, rotY, rotZ } from './pose';
import { Sculpted, Soft, type Puppet } from './sculpted';

const { sin, cos, PI, max, min, exp, sqrt, atan2 } = Math;

/** The coats (their markings are in tools/creatures/cat.py) and what goes with each: eyes, lids, how long the longest fur is, and how rough (0.88) or sleek it looks; `scowl`: how far its lids hang (a photographed face has its own); `shape`: its own build and face; `ear`: how far its ears lean out; `frown`: how much its lids slant in; `whisker`: their color; `plush`: a stuffed toy with a body of its own and button eyes. */
export const COATS: Record<string, { iris: number; iris2: number; rim: number; lid: number; fur?: number; gloss?: number; wide?: number; scowl?: number; plush?: boolean; shape?: Shape; /** How long the longest locks of its coat are (units), if it has any. */ locks?: number; /** How long the locks of its tail are beside those. */ brush?: number; /** How evenly its locks lie (0 to 1): a sleek coat. */ even?: number; /** Its face is a photograph (cat-<name>-face.webp). */ photo?: boolean; ear?: number; whisker?: number; frown?: number }> = {
  plume: { iris: 0x8f7d4a, iris2: 0xab9b68, rim: 0x3a3c18, lid: 0x6b5f50, photo: true, locks: 2.7, brush: 0.55, fur: 0.8, scowl: 0.42, frown: -0.02, wide: 0.55,
    shape: { size: 0.93, fluff: 1.7, brush: 0.3, deep: 1.08, wide: 1.2, legs: 0.93, limbs: 0.1, neck: 0.84, throat: 0.1, head: 1.24, face: 1.08, snub: 0.93, ears: 0.92, smile: 0.2, muzzle: [0.9, 0.86, 0.9], nose: 0.85, cheeks: -0.05, jaw: [0.9, 0.78] }, ear: 0.1 },
  black: { iris: 0x96874e, iris2: 0xb8aa76, rim: 0x4a4a18, lid: 0x121011, photo: true, locks: 0.7, brush: 0.6, even: 0.8, scowl: 0.4, gloss: 0.6, fur: 0.3, wide: 0.42,
    shape: { deep: 1.16, wide: 1.32, legs: 1.0, limbs: 0.2, neck: 0.68, throat: 0.5, head: 1.18, face: 1.06, snub: 0.95, ears: 1.0, tail: 1.02, belly: 0.5, smile: 0.2, muzzle: [0.96, 0.86, 0.9], cheeks: -0.05, jaw: [0.86, 0.88] }, ear: 0.22, frown: 0.02, whisker: 0x8d8884 },
  silver: { iris: 0x6f8468, iris2: 0x92a584, rim: 0x2c4028, lid: 0x6a6664, photo: true, locks: 1.1, fur: 0.3, wide: 0.36, scowl: 0.4,
    shape: { size: 0.99, deep: 1.13, wide: 1.32, legs: 0.93, limbs: 0.05, neck: 0.82, throat: 0.3, head: 1.14, face: 1.17, snub: 0.94, ears: 1.1, belly: 1.0, smile: 0.4, muzzle: [0.98, 1.02, 0.94], nose: 1.05, cheeks: -0.1, jaw: [0.8, 0.88], pouch: 1.0 }, ear: 0.12 },
  lion: { iris: 0x6d7048, iris2: 0x86885a, rim: 0x3a3114, lid: 0x6b5f50, photo: true, locks: 3.4, brush: 0.55, wide: 0.34, fur: 0.8, scowl: 0.42,
    shape: { size: 1.07, fluff: 2.1, brush: 0.3, deep: 1.14, wide: 1.32, legs: 0.94, paws: 1.08, limbs: 0.14, throat: 0.14, neck: 0.84, head: 1.2, face: 1.12, snub: 0.94, ears: 0.96, smile: 0.2, muzzle: [0.96, 1.05, 1.05], nose: 1.02, cheeks: 0.12, jaw: [0.96, 0.9] }, ear: 0.2, frown: -0.04 },
  tiger: { iris: 0x0b0a0c, iris2: 0x0b0a0c, rim: 0x050506, lid: 0xc8452a, plush: true },
};

const builds = new Map<string, Promise<Body>>(), pelts = new Map<string, Promise<Pelt>>();
/** Makes the cat; `luck` (0 to 1) picks its coat. */
export async function cat(q: Quality, luck = Math.random()): Promise<Puppet> {
  const names = Object.keys(COATS), name = names[min(names.length - 1, Math.floor(luck * names.length))], c = COATS[name];
  let b = builds.get(name); if (!b) { b = (c.plush ? body(name) : name === 'plume' ? body('cat') : inCoat('cat', name)).then(o => (c.shape ? shaped(o, c.shape) : o)); b.catch(() => builds.delete(name)); builds.set(name, b); }
  let w = pelts.get(name); if (!w && c.photo) { w = picture(`cat-${name}-face.webp`).then(face => ({ face, shut: { value: 0 } })); w.catch(() => pelts.delete(name)); pelts.set(name, w); }
  const [skin, coat] = await Promise.all([b, w]);
  const rig = new Rig(skin, [under(c.even ? 1 : c.gloss, coat), ...fur(q, 0.62 * (c.fur ?? 1), 1.5, c.even ? 1 : c.gloss, coat).filter((_, i) => !c.locks || i % 2)]), long = c.locks ? locks(skin, q, c.locks, c.brush) : null; if (long) rig.wear(long, strands(c.gloss, c.even));
  return new Cat(rig, name, coat);
}

const TAIL = 9;
class Cat extends Sculpted {
  private sat = new Soft(); private leanX = new Soft(); private leanZ = new Soft(); private drop = new Soft(); private headUp = new Soft(); private open = new Soft(); private run = new Soft(); private wash = new Soft();
  private tail = Array.from({ length: TAIL }, (_, i) => new Soft(i ? 0.4 : 0.9)); private ear = [0, 0]; private eyes: THREE.Group[] = []; private lids: THREE.Mesh[] = []; private pouch = 0; private pouchV = 0; private hang: number; private lean: number; private inside: THREE.Object3D[]; private blink = 0; private nextBlink = 2; private slide = [new Soft(), new Soft()];
  constructor(rig: Rig, coat: string, private pelt?: Pelt) {
    super(rig); const c = COATS[coat], look: EyeLook = { iris: c.iris, iris2: c.iris2, rim: c.rim, white: c.plush ? 0x0b0a0c : 0x1b1712, pupil: 'cat', wide: c.wide, wet: !c.plush, size: c.plush ? 0.74 : 0.66 }; this.hang = pelt ? 0 : c.scowl ?? 0.32; this.lean = c.ear ?? 0;
    const lid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), furry = new THREE.Color(c.lid), edge = new THREE.Color(0x0c0908);
    for (const [i, s] of (['L', 'R'] as const).entries()) {
      const mark = `eye${s}`, r = rig.body.marks[mark].r, was = rig.body.from, e = pelt && was ? new THREE.Group().add(gaze(r, was.marks[mark].at, was.by.head, pelt)) : eye(r, look), l = new THREE.Mesh(lidded(r * 1.03, furry, edge), lid), out = new THREE.Group();
      if (!pelt) out.rotation.y = (i ? -1 : 1) * 0.26; l.rotation.set(0, 0, 0, 'XZY'); l.rotation.x = (i ? -1 : 1) * (c.frown ?? 0.1); out.add(e, l); rig.hang(mark, out); if (!pelt) this.eyes.push(e); this.lids.push(l);
    }
    this.inside = c.plush ? []  : face(rig, c.whisker); if (c.plush || pelt) for (const l of this.lids) l.visible = false;
  }
  update(c0: Creature, dt: number, eyeAt: THREE.Vector3) {
    const c = c0 as GiantCat; this.place(c);
    const p = this.p, t = c.t, feet = c.feet.map(f => this.local(f)), sit = this.sat.to(c.sit, dt, 12);
    const run = this.run.to(clamp(c.gallop), dt, 8), ph = c.phase * 2 * PI, walk = clamp(c.speed / 8) * (1 - run), beat = t * 5.2;
    // Running, the back folds as the hind feet come forward under it and stretches as they push off; the front end rises and dips.
    const fold = run * cos(ph - 0.85 * 2 * PI), tip = run * 0.13 * cos(ph - 0.2 * 2 * PI);
    // Sitting, its hind feet come in under it.
    for (const i of [2, 3]) { const f = feet[i], k = i === 3 ? 1 : -1; f.x += (-0.9 - f.x) * sit; f.z += (k * 2.3 - f.z) * sit; }
    const up = [0, 1].filter(i => c.feet[i].own), reach = up.length ? feet[up[0]] : null, lx = this.leanX.to(reach ? clamp((reach.x - 7.5) * 0.3, -0.4, 1.7) : 0, dt, 6), lz = this.leanZ.to(reach ? clamp(-reach.z * 0.16, -0.6, 0.6) : 0, dt, 6);

    // The front end: as high as the paws that stand allow.
    const wrist = p.rest('armCL').y, paws = wrist / 1.386, rh = p.rest('hips'), rc = p.rest('chest'), rs = p.rest('spine'), sh0 = p.rest('armAL').clone().sub(rc), arm = (p.span('armAL', 'armBL') + p.span('armBL', 'armCL')) * 0.985;
    const hips = V(rh.x + clamp((feet[2].x + feet[3].x) / 2 + 6.8, -1.5, 1.5) * 0.4 + fold * 0.7, rh.y + walk * 0.12 * sin(beat * 2) - fold * 0.35, 0).lerp(V(-4.0, 2.95 * rh.y / 8.82, 0), sit);
    const turn = 0.02 + sit * 0.88 + tip - fold * 0.2, chest = V(rc.x - fold * 0.7, rc.y + breathe(t) + tip * 5, 0).lerp(V(1.5, 6.75 * rc.y / 8.95 + breathe(t), 0), sit); chest.x += lx; chest.z += lz;
    let low = 0; for (const i of [0, 1]) if (!c.feet[i].own) { const s = sh0.clone().setZ(i ? sh0.z * -1 : sh0.z).applyQuaternion(rotZ(turn)).add(chest), dx = s.x - (feet[i].x - 0.46 * paws), dz = s.z - feet[i].z, y = sqrt(max(4, arm * arm - dx * dx - dz * dz)); low = max(low, s.y - (feet[i].y + wrist + y)); }
    chest.y -= this.drop.to(clamp(low, 0, 3), dt, 14);
    const sway = walk * 0.06 * sin(beat);
    p.set('hips', rotY(sway).multiply(rotZ(sit * 0.72 + tip * 0.6 + fold * 0.38)).multiply(rotX(sway * 0.9)), hips.setX(hips.x + lx * 0.4 * (1 - sit)));
    const mid = hips.clone().lerp(chest, 0.5); mid.y += (rs.y - (rh.y + rc.y) / 2) * (1 - sit) + fold * (fold > 0 ? 0.5 : 0.12) + sit * 0.95; mid.x -= sit * 0.5; p.set('spine', rotY(-sway * 0.3).multiply(rotZ(sit * 0.8 + tip + fold * 0.08)), mid);
    p.set('chest', rotY(-sway).multiply(rotZ(turn)).multiply(rotX(-sway)), chest);

    // The head: at what it is doing or, the best part, right at you. It stays level however the body moves.
    const lick = c.act === 'lick', look = c.stare ? { x: eyeAt.x, y: eyeAt.y, z: eyeAt.z } : c.look, neck = p.at('neck').clone(); this.gaze(look, neck.clone().add(V(3.5, 2.7, 0)), dt, 1.25, 0.6, 0.9, c.stare ? 4 : 6);
    const hu = this.headUp.to((lick ? -0.3 : walk * -0.2 - run * 0.5 + sit * -0.05 + clamp(this.pitch.v, -0.7, 0.3) * (lick ? 0 : 0.5)), dt, 6);
    p.set('neck', facing(this.yaw.v * 0.45, hu + 0.02 * sin(beat) * walk)); p.set('head', facing(this.yaw.v, lick ? -0.45 + 0.12 * sin(c.actT * 7) : clamp(this.pitch.v, -0.9, 0.5) + 0.25 * c.mouth).multiply(rotX(c.stare ? 0.12 * sin(t * 0.7) : 0)));
    const open = this.open.to(c.mouth, dt, 25); p.with('jaw', rotZ(0.29 - 0.74 * open)); for (const o of this.inside) o.visible = open > 0.05;
    for (const i of [0, 1]) { if (Math.random() < dt * 0.4) this.ear[i] = 1; this.ear[i] *= exp(-dt * 9); p.with(`ear${i ? 'R' : 'L'}`, rotX((i ? 1 : -1) * (0.05 + this.lean + 0.3 * this.ear[i] + 0.25 * run)).multiply(rotZ(0.1 * c.mouth + 0.45 * run))); }
    // Washing: the paw is brought to the tongue, wherever that has got to.
    this.wash.to(lick && c.feet[1].own ? 1 : 0, dt, 6); if (this.wash.v > 0.01) { const m = this.rig.body.marks.mouth.at; feet[1].lerp(V(...m).sub(p.rest('head')).add(V(0.75, -0.55 + 0.25 * sin(c.actT * 7), 0.25)).applyQuaternion(p.w.head).add(p.p.head), this.wash.v); }
    this.sight(c, dt, eyeAt, lick);

    ['L', 'R'].forEach((s, i) => {
      const k = i ? 1 : -1;
      { // A fore leg hangs from a shoulder blade that slides over the ribs, forward and up with the paw.
        const f = feet[i], own = c.feet[i].own, g = c.feet[i].k, air = g < 1 ? sin(PI * g) : 0, a = `armA${s}`, sh = p.at(a).clone(), d = f.clone().sub(sh), sl = this.slide[i].to(clamp((d.x + 0.4) * 0.14, -0.55, 0.65), dt, 12); sh.x += sl; sh.y += Math.abs(sl) * 0.25 + (own ? clamp(d.y + 5, 0, 5) * 0.12 : 0);
        const bend = own ? 0 : -(0.25 * air + 0.9 * run * air + max(0, 0.9 * air * (1 - run))), paw = own ? Q().setFromUnitVectors(V(0.3, -1, 0).normalize(), f.clone().sub(sh).normalize()).slerp(Q(), clamp(1 - f.y / 2)) : rotZ(bend), off = V(-0.46 * paws, wrist, 0).applyQuaternion(paw);
        this.leg(a, `armB${s}`, `armC${s}`, sh, f.clone().add(off), V(-1, own ? -0.5 : 0.05, k * 0.12)); p.set(`armC${s}`, paw);
      }
      { // A hind leg: up on its toes, or flat to the heel when it sits.
        const f = feet[2 + i], g = c.feet[2 + i].k, air = g < 1 ? sin(PI * g) : 0, tilt = air * (0.45 + 0.3 * run) + sit * 1.12, toe = rotZ(-0.75 * air), d = f.clone().add(V(-0.5, 0.71, 0).multiplyScalar(paws).applyQuaternion(toe)), hock = p.rest(`legC${s}`).clone().sub(p.rest(`legD${s}`)).applyQuaternion(rotZ(tilt)).add(d);
        this.leg(`legA${s}`, `legB${s}`, `legC${s}`, p.at(`legA${s}`).clone(), hock, V(1, 0.3 * sit, k * (0.18 + 0.4 * sit))); p.set(`legC${s}`, rotZ(tilt)); p.set(`legD${s}`, toe);
      }
    });
    if (p.rig.bones.pouch) { const to = 0.32 * walk * sin(beat - 0.7) + 0.2 * run * sin(ph), a = 40 * (to - this.pouch) - 5 * this.pouchV; this.pouchV += a * dt; this.pouch += this.pouchV * dt; p.with('pouch', rotX(this.pouch).multiply(rotZ(-0.25 * run * cos(ph)))); }
    this.wag(t, sit, run, dt);
  }
  /** Points a two-part leg from `from` so its wrist or hock comes to `end`; what is left over stretches the root a little rather than leave the paw behind. */
  private leg(a: string, b: string, c: string, from: THREE.Vector3, end: THREE.Vector3, pole: THREE.Vector3) {
    const p = this.p, L = (p.span(a, b) + p.span(b, c)) * 0.99, d = end.clone().sub(from), far = d.length(); if (far > L) from.addScaledVector(d.divideScalar(far), min(0.9, far - L));
    const j = joint(from, end, p.span(a, b), p.span(b, c), pole), root = this.rig.body.bones.find(o => o[0] === a)![1]!, w = p.w[root];
    p.set(a, p.aim(a, p.rest(b), j.mid.clone().sub(from), w), from); p.at(b); p.set(b, p.aim(b, p.rest(c), j.end.clone().sub(p.p[b]), p.w[a]));
  }
  /** Eyes that turn to what it looks at, a blink now and then, half shut while it licks. */
  private sight(c: GiantCat, dt: number, eyeAt: THREE.Vector3, lick: boolean) {
    this.nextBlink -= dt; if (this.nextBlink < 0) { this.blink = 1; this.nextBlink = 2.5 + Math.random() * 4; } this.blink = max(0, this.blink - dt * (c.stare ? 1.6 : 4));
    const shut = max(sin(PI * this.blink), lick ? 0.75 : 0, this.hang), to = this.local(c.stare ? { x: eyeAt.x, y: eyeAt.y, z: eyeAt.z } : c.look);
    this.eyes.forEach((e, i) => { const out = i ? -0.26 : 0.26, from = this.rig.body.marks[i ? 'eyeR' : 'eyeL'].at, q = V(...from).sub(this.p.rest('head')).applyQuaternion(this.p.w.head).add(this.p.p.head), d = to.clone().sub(q).applyQuaternion(this.p.w.head.clone().invert()); e.rotation.set(0, clamp(atan2(-d.z, max(0.5, d.x)), -0.35, 0.35) - out * 0.3, clamp(atan2(d.y, max(1, d.x)), -0.25, 0.25), 'YXZ'); }); for (const l of this.lids) l.rotation.z = 1.25 - 2.1 * shut; if (this.pelt) this.pelt.shut.value = shut;
  }
  /** The tail: up like a flagpole when it walks, streaming when it runs, laid round on the ground with a twitching tip when it sits. */
  private wag(t: number, sit: number, run: number, dt: number) {
    const p = this.p;
    for (let i = 0; i < TAIL; i++) {
      const m = i / (TAIL - 1), upA = 1.35 - 0.3 * m - 1.8 * max(0, m - 0.65), runA = 0.35 - 0.5 * m + 0.25 * sin(t * 9 - m * 3) * m, sitA = i === 0 ? -0.6 : m < 0.3 ? -0.45 + 1.4 * m : 0, a = this.tail[i].to((upA * (1 - run) + runA * run) * (1 - sit) + sitA * sit, dt, 5 - 2 * m);
      const wag = 0.16 * sin(t * 2.2 - m * 2.6) * m * (1 - sit) + sit * (0.27 * i + 0.4 * m * sin(t * 2.6 - m * 2) * (m > 0.5 ? 1 : 0.15)), n = `tail${i}`, at = p.at(n), dir = V(-cos(a) * cos(wag), sin(a), cos(a) * sin(wag)); if (at.y + dir.y * 1.5 < 0.5) dir.y = max(-0.9, (0.5 - at.y) / 1.5);
      const r = i + 1 < TAIL ? V().subVectors(p.rest(`tail${i + 1}`), p.rest(n)) : V(-1.21, 0.83, 0); p.set(n, Q().setFromUnitVectors(r.normalize(), dir.normalize()));
    }
  }
}
/** An eyelid: a cap over the eyeball in the fur's color, streaked like it, with a dark wet edge that arches over the pupil. */
function lidded(r: number, furry: THREE.Color, edge: THREE.Color): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 72, 28, 0, PI * 2, 0, PI / 2), p = g.getAttribute('position'), c = new Float32Array(p.count * 3), a = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i) / r, row = Math.floor(i / 73), hair = 0.5 + 0.5 * sin(z * 61 + 2.1 * sin(z * 23 + row * 0.35)), up = 0.34 * max(0, 1 - 1.5 * z * z) * (y / r < 0.7 ? 1 : 0.5);
    a.copy(furry).multiplyScalar(0.6 + 0.75 * hair).lerp(edge, clamp((0.17 - y / r) / 0.08)); c.set([a.r, a.g, a.b], 3 * i); p.setXY(i, x * cos(up) - y * sin(up), x * sin(up) + y * cos(up));
  }
  g.computeVertexNormals();
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
const breathe = (t: number) => 0.05 * sin(t * 2.2);

/** Whiskers, brows, four small fangs and a tongue. */
function face(rig: Rig, white = 0xf6f2ea): THREE.Object3D[] {
  const size = rig.body.marks.mouth.r / 0.42, hang = (mark: string, o: THREE.Object3D) => { o.scale.setScalar(size); return rig.hang(mark, o); };
  const k = 0.42 * 1.12, hair = new THREE.MeshStandardMaterial({ color: white, roughness: 0.5 }), geos: THREE.BufferGeometry[] = [];
  const whisker = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => { const g = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, b, c), 8, 0.013, 4), q = g.getAttribute('position'); const at = new THREE.QuadraticBezierCurve3(a, b, c); for (let i = 0; i <= 8; i++) { const o = at.getPointAt(i / 8), w = 1 - 0.8 * (i / 8); for (let j = 0; j <= 4; j++) { const n = i * 5 + j; q.setXYZ(n, o.x + (q.getX(n) - o.x) * w, o.y + (q.getY(n) - o.y) * w, o.z + (q.getZ(n) - o.z) * w); } } geos.push(g); };
  const P = (x: number, y: number, z: number) => V((x - 31.6) * k, (y - 27.9) * k, z * k), T = (x: number, y: number, z: number) => V((x - 29.2) * k, (y - 27.6) * k, z * k);
  for (const s of [-1, 1]) {
    for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - (row === 0 ? 1 : 0); i++) { const x = 31.2 - i * 0.4, y = 29.3 - row * 0.36, z = s * (1.2 + i * 0.14), up = (1 - row) * 1.6 + (i - 1.5) * 0.3, long = 5.4 + i * 0.9; whisker(P(x, y, z), P(x - 0.2 - i * 0.3, y + up * 0.6 + 0.6, z + s * long * 0.55), P(x - 1.6 - i * 0.8, y + up - 0.9, z + s * long)); }
    for (let i = 0; i < 3; i++) whisker(P(29.4, 33.0, s * (1.4 + i * 0.25)), P(30.0, 34.0, s * (1.7 + i * 0.4)), P(29.6 - i * 0.3, 34.6, s * (2.2 + i * 0.7)));
  }
  for (const g of geos) hang('mouth', new THREE.Mesh(g, hair));
  const tooth = new THREE.MeshStandardMaterial({ color: 0xf5efe0, roughness: 0.3 });
  const inside: THREE.Object3D[] = [], fang = (mark: string, r: number, h: number, at: THREE.Vector3, down: boolean) => { const g = new THREE.ConeGeometry(r, h, 7); if (down) g.rotateX(PI); g.translate(at.x, at.y, at.z); inside.push(hang(mark, new THREE.Mesh(g, tooth))); };
  for (const s of [-1, 1]) { fang('mouth', 0.075, 0.34, P(30.6, 28.05, s * 0.6), true); fang('tongue', 0.06, 0.24, T(30.3, 27.8, s * 0.45), false); }
  inside.push(hang('tongue', new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10).scale(0.5, 0.07, 0.24), new THREE.MeshStandardMaterial({ color: 0xd9787c, roughness: 0.45 }))));
  return inside;
}
