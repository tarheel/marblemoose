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
const SEG = 96, RINGS = 26;

export class SinkholeView implements WorldView {
  private holes: THREE.Mesh[] = [];
  private ring: { x: number; y: number; z: number; r: number; for: number } | null = null;
  private due = 0;
  private mat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  shake = 0;
  constructor(private s: Stage) {
    // Never drawn: so the warm-up prepares the material.
    const g = new THREE.PlaneGeometry(1, 1); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(16).fill(1), 4));
    const warm = new THREE.Mesh(g, this.mat); warm.visible = false; warm.receiveShadow = true; s.group.add(warm);
  }
  /** How far out the broken edge is, round the hole. */
  private edge(a: number, r: number, ph: number) { return r - 0.9 + 0.35 * Math.sin(3 * a + ph) + 0.22 * Math.sin(7 * a + 2 * ph) + 0.16 * Math.sin(17 * a + ph) + 0.1 * Math.sin(31 * a); }
  handle(e: WorldEvent, d: Disaster | null) {
    const s = this.s;
    if (e.what === 'ring') {
      const ph = e.x + e.z, pts = Array.from({ length: 33 }, (_, i) => { const a = i / 32 * 2 * Math.PI, r = this.edge(a, e.r, ph); return { x: e.x + Math.cos(a) * r, z: e.z + Math.sin(a) * r }; });
      s.crack(pts, 0.9);
      this.ring = { x: e.x, y: e.y, z: e.z, r: e.r, for: e.secs };
    }
    if (e.what === 'sink') {
      this.ring = null;
      const E = EARTH[s.view.skinId] ?? EARTH.meadow, was = { height: s.height };
      const old = (x: number, z: number) => was.height(x, z), before = new Map<string, number>(), key = (i: number, j: number) => i + ',' + j;
      const ph = e.x + e.z, place = (i: number, j: number) => { const a = j / SEG * 2 * Math.PI, rim = this.edge(a, e.r, ph), u = i / RINGS; return { a, rim, r: u < 0.72 ? rim * (u / 0.72) : rim + (u - 0.72) / 0.28 * 3.4 }; };
      for (let i = 0; i <= RINGS; i++) for (let j = 0; j <= SEG; j++) { const p = place(i, j); before.set(key(i, j), old(e.x + Math.cos(p.a) * p.r, e.z + Math.sin(p.a) * p.r)); }
      s.ground(e.ground);
      this.holes.push(this.hole(e, e.ground, E, place, (i, j) => before.get(key(i, j))!));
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
  private hole(e: { x: number; y: number; z: number; r: number; depth: number }, ground: Terrain, E: (typeof EARTH)[SkinId], place: (i: number, j: number) => { a: number; rim: number; r: number }, before: (i: number, j: number) => number): THREE.Mesh {
    const pos: number[] = [], col: number[] = [], idx: number[] = [], c = new THREE.Color(), floor = new THREE.Color(E.floor), L = E.layers.map(h => new THREE.Color(h));
    for (let i = 0; i <= RINGS; i++) for (let j = 0; j <= SEG; j++) {
      const p = place(i, j), x = e.x + Math.cos(p.a) * p.r, z = e.z + Math.sin(p.a) * p.r, top = before(i, j), cut = ground.height(x, z), k = p.r / p.rim;
      let y: number, al = 1;
      const rough = 0.35 * Math.sin(p.a * 23 + p.r * 3) * Math.sin(p.a * 9 - p.r * 5);
      if (k < 1) {
        // Down the side: steep, with ledges; then a floor of rubble.
        const w = Math.min(1, (1 - k) / 0.42), side = top - e.depth * (w ** 0.7) + rough * (w > 0.02 ? 1 : 0);
        y = Math.max(cut + 0.07, side);
        const down = Math.max(0, top - y) / e.depth, at = Math.min(L.length - 1.001, down * L.length + 0.25 * Math.sin(p.a * 5) * down), n = Math.floor(at);
        c.copy(L[n]).lerp(L[n + 1], Math.max(0, (at - n - 0.75) * 4)).multiplyScalar((0.86 + 0.14 * Math.sin(p.a * 41 + y * 7)) * (1 - 0.45 * down));
        c.lerp(floor, Math.max(0, (down - 0.8) * 3.5));
      } else {
        // The lip: broken earth, thinning out into the grass.
        const o = (p.r - p.rim) / 3.4;
        y = Math.max(cut, top) + 0.05 + 0.16 * Math.max(0, 1 - o * 3) * (1 + rough);
        al = Math.max(0, 1 - o * (1.25 + 0.5 * Math.sin(p.a * 13) * Math.sin(p.a * 5))) ** 1.2;
        c.copy(L[0]).multiplyScalar(0.9 + rough * 0.4);
      }
      pos.push(x, y, z); col.push(c.r, c.g, c.b, al);
      if (i && j) { const q = i * (SEG + 1) + j; idx.push(q, q - 1, q - SEG - 2, q, q - SEG - 2, q - SEG - 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx); g.computeVertexNormals();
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
