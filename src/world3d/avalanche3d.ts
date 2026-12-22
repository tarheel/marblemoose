/**
 * Draws the avalanche (core/world/avalanche.ts): a crack races across the snow, the slab above it breaks into plates, and
 * they go down as a churning river of snow (a grid laid along its path), tumbling blocks and a boiling cloud of powder at
 * its front. Trees in its way go down with it. The blocks lie where it stops until Rebuild.
 */
import * as THREE from 'three';
import type { Disaster } from '../core/disasters';
import { AVALANCHE, type Avalanche } from '../core/world/avalanche';
import type { WorldEvent } from '../core/world/list';
import { Particles } from '../fx3d';
import { day, sheet, type Stage, type WorldView } from './stage';

const NU = 110, NV = 26, BLOCKS = 260;
interface Block { lag: number; lat: number; size: number; flat: number; ph: number; spin: number; stop: number }

/** A broken-off block of snow: a box with its corners knocked about. */
function chunk(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1.7, 1.7, 1.7, 2, 2, 2).toNonIndexed(), p = g.getAttribute('position') as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = (a: number, b: number, c: number) => Math.sin(v.x * a + v.y * b + v.z * c + a), edge = Math.max(0, v.length() - 0.95) * 0.35;
    p.setXYZ(i, v.x * (1 - edge) + 0.13 * n(5, 7, 3), v.y * (1 - edge) + 0.13 * n(3, 5, 8), v.z * (1 - edge) + 0.13 * n(7, 2, 5));
  }
  g.computeVertexNormals();
  return g;
}

export class AvalancheView implements WorldView {
  private flow: THREE.Mesh;
  /** The powder: its own puffs, drawn before the see-through track, which mostly stands above and in front of them. */
  private powder = new Particles(760, false, 34);
  private blocks: THREE.InstancedMesh;
  private list: Block[] = [];
  private last: Avalanche | null = null;
  private settled = false;
  private downed = new Set<number>();
  private due = 0;
  shake = 0;
  constructor(private s: Stage) {
    this.flow = new THREE.Mesh(sheet(NU, NV), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide, flatShading: true }));
    this.flow.frustumCulled = false; this.flow.visible = false; this.flow.receiveShadow = true;
    this.blocks = new THREE.InstancedMesh(chunk(), new THREE.MeshStandardMaterial({ color: 0xf3f8fd, roughness: 0.85, flatShading: true }), BLOCKS);
    this.blocks.count = 0; this.blocks.frustumCulled = false; this.blocks.castShadow = this.blocks.receiveShadow = true;
    this.powder.mesh.renderOrder = -0.5;
    s.group.add(this.flow, this.blocks, this.powder.mesh);
  }
  handle(e: WorldEvent, d: Disaster | null) {
    if (e.what === 'slab' && d) {
      const a = d as unknown as Avalanche;
      this.last = a; this.settled = false; this.downed.clear(); this.due = 0;
      this.s.crack(e.points, 1.4); this.s.jolt(0.5);
      for (const p of e.points) this.s.dust(p.x, this.s.height(p.x, p.z) + 0.4, p.z, 0xf4f8fc, 1.5, 5, new THREE.Vector3((Math.random() - 0.5) * 2, 1.4, (Math.random() - 0.5) * 2), 2.5, 0.6);
      const end = a.path.length;
      // The first 60 are the slab's plates: flat, on the slope below the crack, side by side. The rest are churned up as it goes.
      this.list = Array.from({ length: BLOCKS }, (_, i) => {
        const plate = i < 60, r = Math.random();
        return { lag: plate ? -(i % 6) * 1.7 - Math.random() * 0.8 : 1 + r * r * AVALANCHE.body, lat: plate ? (Math.floor(i / 6) - 4.5 + (Math.random() - 0.5) * 0.9) / 5 : (Math.random() * 2 - 1) * 0.92,
          size: plate ? 1.3 + Math.random() * 0.8 : 0.25 + Math.random() ** 2 * 0.95, flat: plate ? 0.3 : 0.75, ph: Math.random() * 9, spin: 3 + Math.random() * 5, stop: end * (0.5 + 0.5 * Math.random() ** 0.5) };
      });
    }
    if (e.what === 'settle') { this.settled = true; this.s.ground(e.ground); this.flow.visible = false; }
  }
  update(dt: number, d: Disaster | null) {
    const a = d && d.kind === 'avalanche' ? d as unknown as Avalanche : null;
    this.shake = a ? a.level * 0.3 : 0;
    if (!this.last) return;
    this.powder.scale = this.s.smoke.scale;
    if (this.powder.count || this.last.t < 20) this.powder.update(dt, this.s.view.camera, this.s.lit() * day(this.s) * 1.35);
    const A = AVALANCHE, L = this.last, front = L.front, end = L.path.length, moving = L.t >= A.go;
    // Where a place along and across the path is on the ground.
    const at = (s: number, lat: number) => {
      const i = Math.max(0, Math.min(end - 1, s)), p = L.path[Math.floor(i)], over = s - Math.floor(i), w = lat * L.halfAt(s);
      return { x: p.x + p.ux * over - p.uz * w, z: p.z + p.uz * over + p.ux * w, ux: p.ux, uz: p.uz };
    };
    if (a && !this.settled && moving) {
      this.flow.visible = true;
      const g = this.flow.geometry, pos = g.getAttribute('position') as THREE.BufferAttribute, col = g.getAttribute('color') as THREE.BufferAttribute, t = L.t;
      for (let j = 0, i = 0; j <= NV; j++) for (let q = 0; q <= NU; q++, i++) {
        const s = Math.min(front, end - 0.01) * q / NU, v = (j / NV) * 2 - 1, w = L.halfAt(s), o = at(s, v), depth = L.depthAt(s, v * w) * Math.min(1, (1 - Math.abs(v)) * 3.2) ** 0.8;
        // Lumps that ride along with the snow.
        const rs = s - front, lump = Math.sin(rs * 1.7 + v * 5) * Math.sin(v * 13 + rs * 0.6) * 0.35 + Math.sin(rs * 4.1 + v * 23) * 0.16 + Math.sin(v * 31 + t * 6) * 0.08, chop = Math.sin(rs * 7.3 + v * 17) * Math.sin(v * 37 - rs * 3.1);
        const y = this.s.height(o.x, o.z) + (depth > 0.05 ? depth * (1 + 0.45 * lump) + 0.05 + 0.28 * chop * Math.min(1, depth) : -0.4);
        pos.setXYZ(i, o.x, y, o.z);
        const c = 0.95 + 0.14 * lump + 0.05 * chop; col.setXYZW(i, c * 0.97, c * 0.99, Math.min(1, c * 1.03), 1);
      }
      pos.needsUpdate = col.needsUpdate = true; g.computeVertexNormals();
      // Powder: it boils up off the front and rolls on ahead, and hangs over what has passed.
      const k = L.speed / A.speed;
      this.due += dt * 190 * k;
      while (this.due > 1) {
        this.due--;
        const back = Math.random() ** 2.6 * 24 - 1.5, v = (Math.random() * 2 - 1) * 0.95, o = at(Math.max(0, front - back), v), y = this.s.height(o.x, o.z), go = 9 * k * (0.5 + Math.random() * 0.7), up = 1.5 + Math.random() * 4;
        this.powder.emit({ p: new THREE.Vector3(o.x, y + 1.2 + Math.random() * 2, o.z), v: new THREE.Vector3(o.ux * go + (Math.random() - 0.5) * 3, up, o.uz * go + (Math.random() - 0.5) * 3), size: 4, grow: 9 + Math.random() * 7, life: 2.2 + Math.random() * 1.8, alpha: 0.85, color: Math.random() < 0.75 ? 0xffffff : 0xe3ecf5, drag: 0.7, fadeIn: 0.08 });
      }
      // Trees and props its front reaches go over the way it runs, or under.
      for (const pr of this.s.view.scenery.props()) {
        if (this.downed.has(pr.id)) continue;
        const n = L.near(pr.x, pr.z);
        if (!n || n.s > front || L.depthAt(n.s, n.lat) < 0.5) continue;
        this.downed.add(pr.id);
        const p = L.path[Math.max(0, Math.min(end - 1, Math.floor(n.s)))];
        if (pr.group === 'tree') this.s.knock(pr.id, new THREE.Vector3(p.ux, 0, p.uz), 0, 3); else if (pr.group !== 'rock' || pr.h < 2) this.s.vanish(pr.id);
      }
    }
    // Blocks: the plates start on the slope and break away; the others ride in the front, tumbling, and stop where they stop.
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    let n = 0;
    this.list.forEach((b, i) => {
      const plate = i < 60, s0 = front - b.lag;
      if (!moving && !plate || s0 < 0) return;
      const s = Math.min(plate ? -b.lag + front * (0.9 + 0.1 * Math.sin(b.ph)) : s0, b.stop), o = at(s, b.lat), rest = s >= b.stop || L.speed <= 0, y = this.s.height(o.x, o.z);
      const deep = this.settled ? 0 : L.depthAt(s, b.lat * L.halfAt(s)), roll = moving ? s * (plate ? 0.35 : 0.9) + b.ph * (plate ? 0 : 1) : 0, hop = rest || !moving ? 0 : Math.abs(Math.sin(s * 0.8 + b.ph)) * (plate ? 0.3 : 1);
      e.set(roll * o.uz * Math.min(1, s * 0.1), b.ph, -roll * o.ux * Math.min(1, s * 0.1)); q.setFromEuler(e);
      const z = Math.max(0.001, 1 - this.s.undo()) * b.size * (plate ? Math.max(0.55, 1 - Math.max(0, s - 8) * 0.012) : 1);
      m.compose(p.set(o.x, y + deep * 0.85 + z * (plate && !moving ? 0.02 : 0.25) + hop, o.z), q, sc.set(z * 1.1, z * b.flat, z));
      this.blocks.setMatrixAt(n++, m);
    });
    this.blocks.count = n; this.blocks.instanceMatrix.needsUpdate = true;
  }
  clear() { this.powder.clear(); this.last = null; this.list = []; this.blocks.count = 0; this.flow.visible = false; this.settled = false; this.shake = 0; this.downed.clear(); }
}
