/**
 * Draws the sinkhole (core/world/sinkhole.ts): a crack runs round in a ring with dust spurting from it, then the ground
 * inside drops away. The hole's sides are bare earth in layers, in each world's own colors, under a ragged broken edge.
 */
import * as THREE from 'three';
import type { Disaster } from '../core/disasters';
import { SINKHOLE, type Sinkhole } from '../core/world/sinkhole';
import type { WorldEvent } from '../core/world/list';
import type { SkinId } from '../core/scenery';
import type { Terrain } from '../core/terrain';
import type { Stage, WorldView } from './stage';

/** The layers from the top down, the bottom, and the dust, for each world. */
const EARTH: Record<SkinId, { layers: number[]; floor: number; dust: number }> = {
  meadow: { layers: [0x3f2d1c, 0x5f4429, 0x7b5a38, 0x8a7152, 0x6d5c49], floor: 0x2b2018, dust: 0x9b8668 },
  desert: { layers: [0xc98f55, 0xb36f3c, 0xd2a069, 0x9d5a31, 0xb97c48], floor: 0x5b3420, dust: 0xd2a873 },
  snow: { layers: [0xf2f7fb, 0xc9d8e4, 0x6f655c, 0x5b5149, 0x766c62], floor: 0x2c2a2a, dust: 0xe4ecf2 },
  moon: { layers: [0x8d8d90, 0x77777b, 0x68686c, 0x7b7b7f, 0x59595d], floor: 0x232326, dust: 0xa9a9ac },
  candy: { layers: [0xf59ac0, 0xfff1dd, 0x8a4a2b, 0xf7c873, 0x6b3520], floor: 0x3a1c12, dust: 0xfbe3ee },
  jupiter: { layers: [0xe9cfa6, 0xc98a5a, 0xa65a34, 0xd9b184, 0x7f3a22], floor: 0x2a120c, dust: 0xe6c79c },
};
const SEG = 144, RINGS = 30, LIP = 2.8, TEX_LIP = 0.26;

/** The hole's sides unrolled: at the top the broken lip, clods thinning out over the grass; under it the layers of earth with stones in them. */
function paint(c: HTMLCanvasElement, E: { layers: number[]; floor: number }) {
  const W = c.width, H = c.height, x = c.getContext('2d')!, top = H * TEX_LIP, col = new THREE.Color();
  const css = (hex: number, k = 1, a = 1) => { col.setHex(hex); const s = (v: number) => Math.round(Math.min(1, v * k) * 255); col.convertLinearToSRGB(); return `rgba(${s(col.r)},${s(col.g)},${s(col.b)},${a})`; };
  x.clearRect(0, 0, W, H);
  const blob = (u: number, v: number, r: number, f: string, flat = 0.7) => { x.fillStyle = f; for (const o of [-W, 0, W]) { x.beginPath(); x.ellipse(u + o, v, r, r * flat, u, 0, 7); x.fill(); } };
  // The lip: solid earth at the break, clods outward.
  x.fillStyle = css(E.layers[0], 0.9); x.fillRect(0, top * 0.62, W, H);
  for (let i = 0; i < 2600; i++) { const o = Math.random() ** 1.7, r = (1 - o) * 13 * Math.random() + 1.5; blob(Math.random() * W, top * (0.7 - 0.68 * o), r, css(E.layers[Math.random() < 0.8 ? 0 : 1], 0.7 + Math.random() * 0.5)); }
  // The layers, each with its own wavering bottom edge, specks and stones.
  const n = E.layers.length, h = (H - top) * 0.86;
  for (let l = 1; l <= n; l++) {
    const y = top + h * (l / n - 0.09), ph = l * 2.3;
    x.fillStyle = l < n ? css(E.layers[l]) : css(E.floor, 1.3);
    x.beginPath(); x.moveTo(0, H);
    for (let u = 0; u <= W; u += 4) { const a = u / W * 2 * Math.PI; x.lineTo(u, y + 9 * Math.sin(2 * a + ph) + 6 * Math.sin(5 * a + 2 * ph) + 3 * Math.sin(17 * a + ph) + 2 * Math.sin(41 * a)); }
    x.lineTo(W, H); x.fill();
  }
  for (let i = 0; i < 5200; i++) { const v = top * 0.75 + Math.random() * (H - top * 0.75); blob(Math.random() * W, v, 1 + Math.random() * 3.5, Math.random() < 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.12)', 0.6); }
  for (let i = 0; i < 90; i++) { const u = Math.random() * W, v = top + 12 + Math.random() * h, r = 4 + Math.random() * 9; blob(u + 1.5, v + 2.5, r * 1.08, 'rgba(0,0,0,0.35)'); blob(u, v, r, css(E.layers[2 + i % (n - 2)], 1.25)); }
}

export class SinkholeView implements WorldView {
  private holes: THREE.Mesh[] = [];
  private ring: { x: number; y: number; z: number; r: number; for: number } | null = null;
  private due = 0;
  private canvas = Object.assign(document.createElement('canvas'), { width: 2048, height: 512 });
  private map = new THREE.CanvasTexture(this.canvas);
  private painted: SkinId | null = null;
  private mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: this.map, transparent: true, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  shake = 0;
  constructor(private s: Stage) {
    this.map.colorSpace = THREE.SRGBColorSpace; this.map.wrapS = THREE.RepeatWrapping; this.map.anisotropy = 8;
    // Never drawn: so the warm-up prepares the material.
    const g = new THREE.PlaneGeometry(1, 1); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(16).fill(1), 4));
    const warm = new THREE.Mesh(g, this.mat); warm.visible = false; warm.receiveShadow = true; s.group.add(warm);
  }
  /** How far out the broken edge is, round the hole. */
  private edge(a: number, r: number, ph: number) { return r - 0.9 + 0.35 * Math.sin(3 * a + ph) + 0.22 * Math.sin(7 * a + 2 * ph) + 0.16 * Math.sin(17 * a + ph) + 0.1 * Math.sin(31 * a); }
  handle(e: WorldEvent, d: Disaster | null) {
    const s = this.s;
    if (e.what === 'ring') {
      const skin = s.view.skinId;
      if (this.painted !== skin) { this.painted = skin; paint(this.canvas, EARTH[skin] ?? EARTH.meadow); this.map.needsUpdate = true; }
      const ph = e.x + e.z, pts = Array.from({ length: 33 }, (_, i) => { const a = i / 32 * 2 * Math.PI, r = this.edge(a, e.r, ph); return { x: e.x + Math.cos(a) * r, z: e.z + Math.sin(a) * r }; });
      s.crack(pts, 0.9);
      this.ring = { x: e.x, y: e.y, z: e.z, r: e.r, for: e.secs };
    }
    if (e.what === 'sink') {
      this.ring = null;
      const E = EARTH[s.view.skinId] ?? EARTH.meadow, was = { height: s.height };
      const old = (x: number, z: number) => was.height(x, z), before = new Map<string, number>(), key = (i: number, j: number) => i + ',' + j;
      const ph = e.x + e.z, place = (i: number, j: number) => { const a = j / SEG * 2 * Math.PI, rim = this.edge(a, e.r, ph), u = i / RINGS; return { a, rim, r: u < 0.72 ? rim * (u / 0.72) : rim + (u - 0.72) / 0.28 * LIP }; };
      for (let i = 0; i <= RINGS; i++) for (let j = 0; j <= SEG; j++) { const p = place(i, j); before.set(key(i, j), old(e.x + Math.cos(p.a) * p.r, e.z + Math.sin(p.a) * p.r)); }
      s.ground(e.ground); s.uncrack();
      this.holes.push(this.hole(e, e.ground, place, (i, j) => before.get(key(i, j))!));
      s.group.add(this.holes[this.holes.length - 1]);
      s.jolt(1.1);
      // The dust of it falling in, blown up out of the hole and out over the edge; clods knocked off the rim.
      for (let k = 0; k < 40; k++) {
        const a = Math.random() * 2 * Math.PI, r = Math.sqrt(Math.random()) * e.r, x = e.x + Math.cos(a) * r, z = e.z + Math.sin(a) * r;
        s.dust(x, e.y - 1.5, z, E.dust, 2, 6 + Math.random() * 4, new THREE.Vector3(Math.cos(a) * 1.5, 3 + Math.random() * 3.5, Math.sin(a) * 1.5), 2.4 + Math.random() * 1.8, 0.5, Math.random() * 0.7);
        if (k % 2) s.clod(e.x + Math.cos(a) * e.r * 0.85, e.y, e.z + Math.sin(a) * e.r * 0.85, E.layers[k % 5], 0.55);
      }
      for (const pr of s.view.scenery.props()) {
        const dx = pr.x - e.x, dz = pr.z - e.z;
        if (Math.hypot(dx, dz) > e.r + pr.r * 0.3) continue;
        if (pr.group === 'tree') s.knock(pr.id, new THREE.Vector3(-dx, 0, -dz), 0, 0.6); else s.vanish(pr.id);
      }
    }
    void d;
  }
  /** The hole's sides and floor and its broken lip, laid over the ground cut away (never under it). */
  private hole(e: { x: number; y: number; z: number; r: number; depth: number }, ground: Terrain, place: (i: number, j: number) => { a: number; rim: number; r: number }, before: (i: number, j: number) => number): THREE.Mesh {
    const pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= RINGS; i++) for (let j = 0; j <= SEG; j++) {
      const p = place(i, j), x = e.x + Math.cos(p.a) * p.r, z = e.z + Math.sin(p.a) * p.r, top = before(i, j), cut = ground.height(x, z), k = p.r / p.rim;
      const rough = 0.35 * Math.sin(p.a * 23 + p.r * 3) * Math.sin(p.a * 9 - p.r * 5);
      let y: number, v: number, lit = 1;
      if (k < 1) {
        // Down the side: steep, with ledges; then a floor of rubble, darker the deeper.
        const w = Math.min(1, (1 - k) / 0.42);
        y = Math.max(cut + 0.07, top - e.depth * w ** 0.7 + rough * Math.min(1, w * 20));
        const down = Math.min(1, Math.max(0, top - y) / e.depth);
        v = (1 - TEX_LIP) * (1 - 0.86 * down - (down > 0.97 ? 0.14 * (1 - k / 0.6) : 0)); lit = (1 - 0.4 * down) * (1 + rough * 0.5);
      } else {
        // The lip: broken earth standing up a little, thinning out into the grass.
        const o = (p.r - p.rim) / LIP;
        y = Math.max(cut, top) + 0.05 + 0.2 * Math.max(0, 1 - o * 2.5) * (1 + rough); v = 1 - TEX_LIP * (1 - o);
      }
      pos.push(x, y, z); col.push(lit, lit, lit, 1); uv.push(j / SEG, v);
      if (i && j) { const q = i * (SEG + 1) + j; idx.push(q, q - 1, q - SEG - 2, q, q - SEG - 2, q - SEG - 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.mat); m.receiveShadow = true; m.renderOrder = -2;
    return m;
  }
  update(dt: number, d: Disaster | null) {
    const o = d && d.kind === 'sinkhole' && !d.done ? d as unknown as Sinkhole : null;
    this.shake = o ? o.level * 0.5 : 0;
    const R = this.ring;
    if (!R) return;
    // Dust spurting up out of the crack, more and more.
    this.due += dt * (10 + 30 * Math.min(1, (SINKHOLE.open - (o?.t ?? 0)) < 1 ? 1 : 0.3));
    while (this.due > 1) {
      this.due--;
      const a = Math.random() * 2 * Math.PI, r = this.edge(a, R.r, R.x + R.z), x = R.x + Math.cos(a) * r, z = R.z + Math.sin(a) * r, E = EARTH[this.s.view.skinId] ?? EARTH.meadow;
      this.s.dust(x, this.s.height(x, z) + 0.2, z, E.dust, 0.5, 2.4, new THREE.Vector3(0, 1.4 + Math.random() * 1.4, 0), 1.6, 0.45);
      if (Math.random() < 0.25) this.s.clod(x, this.s.height(x, z), z, E.layers[1], 0.35);
    }
  }
  clear() { for (const h of this.holes) { this.s.group.remove(h); h.geometry.dispose(); } this.holes = []; this.ring = null; this.shake = 0; }
}
