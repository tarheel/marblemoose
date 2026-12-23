/**
 * The rival robot: a clunky old marble-sorting machine on treads, with a brow that scowls, a hopper on its head, three
 * colored bins in its chest and long jointed arms. Built in code from plain painted parts; worn paint and rust in a map.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Creature } from '../core/creatures/creature';
import type { RivalRobot } from '../core/creatures/kinds';
import type { Puppet } from './puppets';
import { V, clamp, frame, joint } from './pose';

const { sin, cos, PI, atan2, hypot, min, exp, max } = Math;

/** Worn paint: chips along scratches, rust runs and grime (color), and the same as roughness. */
function worn(paint: string, seed: number, stripes = false): { map: THREE.Texture; rough: THREE.Texture } {
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, S = 512, mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; }, a = mk(), b = mk(), g = a.getContext('2d')!, r = b.getContext('2d')!;
  g.fillStyle = paint; g.fillRect(0, 0, S, S); r.fillStyle = '#787878'; r.fillRect(0, 0, S, S);
  if (stripes) { g.fillStyle = '#26241f'; for (let i = -6; i < 14; i += 2) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64 + 64, 0); g.lineTo(i * 64 + 64 - 256, S); g.lineTo(i * 64 - 256, S); g.fill(); } }
  for (let i = 0; i < 60; i++) { const x = rnd() * S, y = rnd() * S, R = 30 + rnd() * 90, gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, `rgba(${rnd() < 0.5 ? '40,30,20' : '255,245,220'},${0.05 + rnd() * 0.07})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - R, y - R, 2 * R, 2 * R); }
  for (let i = 0; i < 26; i++) { const x = rnd() * S, y = rnd() * S, L = 30 + rnd() * 120, gr = g.createLinearGradient(0, y, 0, y + L); gr.addColorStop(0, 'rgba(112,56,24,0.65)'); gr.addColorStop(1, 'rgba(112,56,24,0)'); g.fillStyle = gr; g.fillRect(x, y, 2 + rnd() * 6, L); }
  for (let i = 0; i < 90; i++) { let x = rnd() * S, y = rnd() * S; const n = 5 + rnd() * 10; g.fillStyle = rnd() < 0.55 ? '#6b3a1e' : '#8d8a84'; r.fillStyle = '#d8d8d8'; for (let k = 0; k < n; k++) { const w = 1 + rnd() * 7, h = 1 + rnd() * 5; g.fillRect(x, y, w, h); r.fillRect(x, y, w, h); x += (rnd() - 0.4) * 9; y += (rnd() - 0.5) * 7; } }
  const map = new THREE.CanvasTexture(a), rough = new THREE.CanvasTexture(b); map.colorSpace = THREE.SRGBColorSpace; for (const t of [map, rough]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; } return { map, rough };
}
function links(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d')!; g.fillStyle = '#17171a'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#46464a'; g.fillRect(6, 8, 116, 34); g.fillStyle = '#6a6a6c'; g.fillRect(6, 8, 116, 5); g.fillStyle = '#2a2a2d'; g.fillRect(30, 18, 68, 16);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

const TREAD = { z: 3.1, long: 5.6, r: 1.55, wide: 1.9 };

export class Robot implements Puppet {
  readonly group = new THREE.Group();
  private body = new THREE.Group(); private head = new THREE.Group(); private treadMaps: THREE.Texture[] = []; private wheels: { o: THREE.Object3D; side: number; r: number }[] = [];
  private lids: THREE.Object3D[] = []; private eyes: THREE.MeshStandardMaterial[] = []; private lamp: THREE.MeshStandardMaterial; private dials: THREE.Object3D[] = []; private arms: { upper: THREE.Group; fore: THREE.Group; hand: THREE.Group; claws: THREE.Object3D[] }[] = [];
  private yaw = 0; private pitch = 0; private bob = 0; private bobV = 0; private last = V(); private antenna = new THREE.Group(); private twist = 0; private hopper = new THREE.Group(); private lid = 0;
  constructor() {
    const teal = worn('#3f7f7a', 11), cream = worn('#d8c9a2', 23), hazard = worn('#e0a321', 37, true), box = (x: number, y: number, z: number, r = 0.25) => new RoundedBoxGeometry(x, y, z, 3, r), cyl = (a: number, b: number, h: number, n = 28) => new THREE.CylinderGeometry(a, b, h, n);
    const paint = (w: { map: THREE.Texture; rough: THREE.Texture }) => new THREE.MeshStandardMaterial({ map: w.map, roughnessMap: w.rough, roughness: 1, metalness: 0.25 }), M = { teal: paint(teal), cream: paint(cream), hazard: paint(hazard), steel: new THREE.MeshStandardMaterial({ color: 0x9a9b9c, roughness: 0.34, metalness: 0.95, roughnessMap: teal.rough }), dark: new THREE.MeshStandardMaterial({ color: 0x26272b, roughness: 0.6, metalness: 0.5 }), brass: new THREE.MeshStandardMaterial({ color: 0xb98a3c, roughness: 0.32, metalness: 0.95 }), rubber: new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.9 }), glass: new THREE.MeshStandardMaterial({ color: 0xf2efe2, roughness: 0.25 }) };
    const put = (p: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; p.add(o); return o; }, rivet = new THREE.SphereGeometry(0.1, 10, 6);
    const rivets = (p: THREE.Object3D, x: number, ys: number[], zs: number[]) => { for (const y of ys) for (const z of zs) put(p, rivet, M.steel, x, y, z); };
    // Treads: a belt round four wheels, each side.
    for (const s of [-1, 1]) {
      const g = new THREE.Group(); g.position.z = s * TREAD.z; this.group.add(g); const map = links(); this.treadMaps.push(map); const { long: L, r, wide } = TREAD, half = L / 2, n = 60, per = 2 * L + 2 * PI * r, pos: number[] = [], uv: number[] = [], ix: number[] = [];
      for (let i = 0; i <= n; i++) { let d = (i / n) * per, x: number, y: number; if (d < L) { x = -half + d; y = 2 * r; } else if ((d -= L) < PI * r) { x = half + sin(d / r) * r; y = r + cos(d / r) * r; } else if ((d -= PI * r) < L) { x = half - d; y = 0; } else { d -= L; x = -half - sin(d / r) * r; y = r - cos(d / r) * r; } for (const e of [-1, 1]) { pos.push(x, y, e * wide / 2); uv.push(e < 0 ? 0 : 1, (i / n) * Math.round(per / 0.62)); } }
      for (let i = 0; i < n; i++) { const a = 2 * i; ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); bg.setIndex(ix); bg.computeVertexNormals();
      put(g, bg, new THREE.MeshStandardMaterial({ map, roughness: 0.75, metalness: 0.4, side: THREE.DoubleSide })); put(g, box(L + 1.2, 1.5, wide * 0.55, 0.2), M.dark, 0, r, 0);
      for (const [x, y, R] of [[-half, r, 1.3], [half, r, 1.3], [-0.95, 0.85, 0.75], [0.95, 0.85, 0.75]]) for (const e of [-1, 1]) { const w = put(g, cyl(R, R, 0.3), M.cream, x, y, e * wide * 0.42, PI / 2); const hub = new THREE.Group(); hub.position.set(x, y, e * (wide * 0.42 + 0.2)); put(hub, cyl(R * 0.3, R * 0.3, 0.25), M.steel, 0, 0, 0, PI / 2); for (let k = 0; k < 5; k++) put(hub, cyl(0.11, 0.11, 0.2, 8), M.steel, cos(k * 1.257) * R * 0.62, sin(k * 1.257) * R * 0.62, 0, PI / 2); g.add(hub); this.wheels.push({ o: hub, side: s > 0 ? 1 : 0, r: R }); void w; }
      put(g, box(L + 2.6, 0.35, wide + 0.4, 0.15), M.hazard, 0, 2 * r + 0.35, 0);
    }
    put(this.group, box(4.6, 1.3, 4.6), M.dark, 0, 1.9, 0);
    // The body: a cabinet with three colored bins, dials and vents.
    const B = this.body; B.position.y = 3.2; this.group.add(B); put(B, cyl(1.7, 2, 0.9), M.steel, 0, 0.2, 0); put(B, box(4.4, 5.6, 5.8, 0.55), M.teal, 0, 3.4, 0); put(B, box(4.6, 0.5, 6.0, 0.2), M.steel, 0, 1.2, 0); put(B, box(4.6, 0.4, 6.0, 0.18), M.steel, 0, 5.7, 0); put(B, box(0.4, 2.2, 4.9, 0.12), M.dark, 2.15, 2.45, 0);
    [0xc8392e, 0xe5b52c, 0x2f6fb4].forEach((c, i) => { const z = (i - 1) * 1.55; put(B, box(0.55, 1.75, 1.35, 0.12), new THREE.MeshStandardMaterial({ color: c, roughness: 0.42, metalness: 0.15 }), 2.35, 2.4, z); put(B, box(0.3, 0.16, 0.7, 0.07), M.steel, 2.72, 2.85, z); put(B, cyl(0.42, 0.42, 0.2), M.dark, 2.6, 2.15, z, 0, 0, PI / 2); });
    rivets(B, 2.22, [0.75, 4.05, 5.2], [-2.5, 2.5]); for (let i = 0; i < 2; i++) { const z = i ? 1.4 : -1.4; put(B, cyl(0.75, 0.75, 0.25), M.brass, 2.25, 4.65, z, 0, 0, PI / 2); put(B, cyl(0.62, 0.62, 0.1), M.glass, 2.37, 4.65, z, 0, 0, PI / 2); const n = new THREE.Group(); n.position.set(2.46, 4.65, z); put(n, box(0.05, 0.6, 0.08, 0.02), M.dark, 0, 0.18, 0); B.add(n); this.dials.push(n); }
    this.lamp = new THREE.MeshStandardMaterial({ color: 0x5a0d08, emissive: 0xff2a12, emissiveIntensity: 0.3, roughness: 0.3 }); put(B, new THREE.SphereGeometry(0.34, 20, 12), this.lamp, 2.35, 4.65, 0); for (let i = 0; i < 5; i++) put(B, box(0.1, 0.22, 3.6, 0.05), M.dark, -2.22, 2 + i * 0.55, 0); for (const z of [-1.6, 1.6]) { put(B, cyl(0.32, 0.32, 2.6), M.steel, -2.35, 6.0, z); put(B, cyl(0.42, 0.42, 0.3), M.dark, -2.35, 7.3, z); }
    // Head: a wide box with two lamp eyes under a heavy brow, a speaker grille for a mouth, and a hopper on top.
    const H = this.head; H.position.set(0.2, 6.1, 0); B.add(H); for (let i = 0; i < 4; i++) put(H, new THREE.TorusGeometry(0.8, 0.17, 10, 24), M.rubber, 0, 0.1 + i * 0.24, 0, PI / 2); put(H, box(3.0, 2.7, 4.2, 0.5), M.cream, 0.1, 2.3, 0); put(H, box(0.3, 1.45, 3.6, 0.14), M.dark, 1.55, 2.65, 0);
    for (const s of [-1, 1]) {
      const m = new THREE.MeshStandardMaterial({ color: 0x3a2a10, emissive: 0xffb43c, emissiveIntensity: 1.6, roughness: 0.2 }); this.eyes.push(m); put(H, cyl(0.68, 0.74, 0.4), M.steel, 1.75, 2.65, s * 0.92, 0, 0, PI / 2); put(H, new THREE.SphereGeometry(0.56, 24, 16), m, 1.8, 2.65, s * 0.92); put(H, new THREE.SphereGeometry(0.17, 14, 10), M.dark, 2.33, 2.65, s * 0.86);
      const lid = new THREE.Group(); lid.position.set(1.8, 2.65, s * 0.92); put(lid, new THREE.SphereGeometry(0.72, 24, 12, 0, 2 * PI, 0, PI / 2), M.teal); H.add(lid); this.lids.push(lid);
      put(H, cyl(0.55, 0.55, 0.45), M.steel, 0, 2.5, s * 2.2, PI / 2); put(H, new THREE.SphereGeometry(0.26, 14, 10), M.brass, 0, 2.5, s * 2.5);
    }
    for (let i = 0; i < 5; i++) put(H, box(0.12, 0.12, 1.9, 0.05), M.dark, 1.62, 1.35 + i * 0.17, 0); this.hopper.position.set(-0.2, 3.6, 0); H.add(this.hopper); put(this.hopper, new THREE.CylinderGeometry(1.45, 0.5, 1.3, 28, 1, true), Object.assign(M.brass.clone(), { side: THREE.DoubleSide }), 0, 0.75, 0); put(this.hopper, new THREE.TorusGeometry(1.45, 0.1, 10, 32), M.steel, 0, 1.4, 0, PI / 2);
    this.antenna.position.set(-1, 3.6, 1.5); put(this.antenna, cyl(0.05, 0.08, 2.2, 8), M.steel, 0, 1.1, 0); put(this.antenna, new THREE.SphereGeometry(0.2, 14, 10), this.lamp, 0, 2.25, 0); H.add(this.antenna);
    // Arms: a shoulder drum, two boxy girders with a piston each, and a three-fingered pincer.
    for (const s of [-1, 1]) {
      put(B, cyl(0.95, 0.95, 1.0), M.steel, 0, 4.7, s * 3.2, PI / 2); const upper = new THREE.Group(), fore = new THREE.Group(), hand = new THREE.Group(); this.group.add(upper, fore, hand);
      put(upper, cyl(0.8, 0.8, 1.1), M.teal, 0, 0, 0, PI / 2); put(upper, box(ARM[0], 0.8, 0.75, 0.15), M.cream, ARM[0] / 2, 0, 0); put(upper, cyl(0.16, 0.16, ARM[0] * 0.7, 12), M.steel, ARM[0] / 2, 0.62, 0, 0, 0, PI / 2); put(upper, cyl(0.7, 0.7, 1.15), M.steel, ARM[0], 0, 0, PI / 2);
      put(fore, box(ARM[1], 0.65, 0.62, 0.12), M.hazard, ARM[1] / 2, 0, 0); put(fore, cyl(0.13, 0.13, ARM[1] * 0.7, 12), M.steel, ARM[1] / 2, -0.5, 0, 0, 0, PI / 2); put(fore, cyl(0.5, 0.5, 0.7), M.steel, ARM[1], 0, 0, PI / 2);
      put(hand, cyl(0.6, 0.75, 0.6), M.dark, 0.3, 0, 0, 0, 0, PI / 2); const claws: THREE.Object3D[] = []; for (let k = 0; k < 3; k++) { const spin = new THREE.Group(), cl = new THREE.Group(); spin.rotation.x = (k * 2 * PI) / 3; cl.position.set(0.55, 0.45, 0); put(cl, box(1.05, 0.3, 0.45, 0.1), M.steel, 0.45, 0.12, 0, 0, 0, 0.3); put(cl, box(0.95, 0.26, 0.42, 0.1), M.steel, 1.25, 0.08, 0, 0, 0, -0.5); put(cl, box(0.4, 0.2, 0.44, 0.08), M.rubber, 1.62, -0.2, 0, 0, 0, -0.6); spin.add(cl); hand.add(spin); claws.push(cl); }
      this.arms.push({ upper, fore, hand, claws });
    }
  }
  update(c0: Creature, dt: number) {
    const c = c0 as RivalRobot, t = c.t, G = this.group; const moved = V(c.x, 0, c.z).sub(this.last).length(); this.last.set(c.x, 0, c.z);
    // It rocks back when it sets off and nods when it stops, and shakes with its engine.
    this.bobV += (-this.bob * 60 - this.bobV * 5 + clamp((dt > 0 && moved < 5 ? moved / dt : 0) - this.speed, -4, 4) * 0.5) * min(dt, 0.03); this.speed += ((dt > 0 && moved < 5 ? moved / dt : 0) - this.speed) * min(1, dt * 5); this.bob += this.bobV * min(dt, 0.03);
    G.position.set(c.x, c.y - c.sunk, c.z); G.rotation.y = -c.heading; const roll = clamp(this.speed / 7); G.position.y += sin(t * 31) * 0.02 + sin(t * 9) * 0.05 * roll; G.updateMatrixWorld(true);
    this.treadMaps.forEach((m, i) => { m.offset.y = -((c.tread[i] / 0.62) % 1); }); for (const w of this.wheels) w.o.rotation.z = -c.tread[w.side] / w.r;
    const hs = c.hands.map(h => G.worldToLocal(V(h.x, h.y, h.z))), busy = c.busy === 9 ? [0, 1] : c.busy >= 0 ? [c.busy] : [], ease = 1 - exp(-dt * 6); let tw = 0; for (const i of busy) tw += clamp(atan2(hs[i].z - (i ? 2 : -2), max(3, hs[i].x)), -0.7, 0.7) * 0.7 / busy.length; this.twist += (tw - this.twist) * ease;
    const B = this.body; B.rotation.set(sin(t * 2.1) * 0.012, -this.twist, this.bob * 0.35 + 0.02 * sin(t * 1.3) - (c.act === 'roar' ? 0.12 * c.roaring : 0)); if (c.mood === 'happy') B.position.y = 3.2 + Math.abs(sin(t * 8)) * 0.3; else B.position.y += (3.2 - B.position.y) * ease; G.updateMatrixWorld(true);
    // Head: quick, jerky turns, as if on a ratchet; a slow sweep when it scans.
    const l = B.worldToLocal(V(c.look.x, c.look.y, c.look.z)), wantY = c.mood === 'scan' ? sin(c.actT * 5) * 0.7 : clamp(atan2(l.z, l.x), -1.2, 1.2), wantP = clamp(atan2(l.y - 8, max(3, hypot(l.x, l.z))), -0.55, 0.4), snap = 1 - exp(-dt * 14), step = (v: number) => Math.round(v / 0.09) * 0.09;
    this.yaw += (step(wantY) - this.yaw) * snap; this.pitch += (step(wantP) - this.pitch) * snap; const mad = c.mood === 'cross' ? 1 : 0; this.head.rotation.set(mad * sin(t * 40) * 0.03, -this.yaw, this.pitch); this.head.position.y = 6.1 + (c.mood === 'scan' ? 0.7 : 0) * clamp(c.actT * 3) + mad * 0.25 * Math.abs(sin(t * 22));
    this.antenna.rotation.z = -this.bob * 1.5 + 0.05 * sin(t * 17) * (roll + mad); this.hopper.rotation.z = 0.03 * sin(t * 23) * (roll + 0.3);
    // The brow: heavy and slanted when grumpy, wide open when it scans, two happy half moons when the row is straight.
    const want = c.mood === 'scan' ? -0.5 : c.mood === 'happy' ? 2.2 : mad ? 0.55 : 0.35; this.lid += (want - this.lid) * snap; this.lids.forEach((o, i) => { const s = i ? 1 : -1, blink = c.mood !== 'happy' && (t + 0.02 * i) % 3.7 < 0.12 ? 0.9 : 0; o.rotation.set(s * (c.mood === 'happy' ? 0 : c.mood === 'scan' ? 0 : -0.38 - 0.15 * mad), 0, -(this.lid + blink)); });
    const hue = c.mood === 'cross' ? 0xff3a14 : c.mood === 'happy' ? 0x8cff6a : c.mood === 'scan' ? 0x7fd8ff : 0xffb43c; for (const m of this.eyes) { m.emissive.setHex(hue); m.emissiveIntensity = mad ? 1.6 + sin(t * 40) * 0.8 : 1.6; } this.lamp.emissiveIntensity = mad ? 3 * (sin(t * 26) > 0 ? 1 : 0.1) : 0.4 + (sin(t * 3) > 0.8 ? 1 : 0); this.dials.forEach((d, i) => { d.rotation.x = (i ? 1 : -1) * (0.8 + 0.5 * roll) + sin(t * (9 + 4 * i)) * (0.15 + 0.6 * mad); });
    this.arms.forEach((a, i) => {
      const s = i ? 1 : -1, sh = G.worldToLocal(B.localToWorld(V(0, 4.7, s * 3.75))), h = hs[i], d = h.clone().sub(sh).normalize(), wrist = h.clone().addScaledVector(d.clone().lerp(V(0, -1, 0), busy.includes(i) ? 0.35 : 0).normalize(), -1.9), far = wrist.distanceTo(sh), k = max(1, far / ((ARM[0] + ARM[1]) * 0.985)), j = joint(sh, wrist, ARM[0] * k, ARM[1] * k, V(-0.5, 0.9, s * 0.5));
      // Out of reach, its arms run out on their slides a little.
      a.upper.position.copy(sh); a.upper.quaternion.copy(frame(j.mid.clone().sub(sh), V(0, 1, 0))); a.upper.scale.x = k; a.fore.position.copy(j.mid); a.fore.quaternion.copy(frame(j.end.clone().sub(j.mid), V(0, 1, 0))); a.fore.scale.x = k; a.hand.position.copy(j.end); a.hand.quaternion.copy(frame(h.clone().sub(j.end), V(0, 1, 0)));
      a.hand.rotateX(c.mood === 'happy' ? t * 9 : 0); for (const cl of a.claws) cl.rotation.z = 0.75 - 0.85 * c.grip[i] + (mad ? 0.3 * sin(t * 24) : 0);
    });
  }
  private speed = 0;
  dispose() { this.group.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.geometry.dispose(); const mat = m.material as THREE.MeshStandardMaterial; mat.map?.dispose(); mat.roughnessMap?.dispose(); mat.dispose(); }); }
}
const ARM = [4.3, 4.6];
