/**
 * Drawing disasters (the logic is in core/disasters.ts): the meteor and its trail, the flash, shock ring, smoke and crater
 * where it lands, and the debris of broken pieces. Debris is for show only: it never touches a marble. Kept cheap for an
 * iPad: one instanced mesh for every chunk, a handful of meshes for the rest, nothing that lives long.
 */
import * as THREE from 'three';
import type { Run } from './core/run';
import { Disaster, DisasterEvent, METEOR, Meteor, groundAt, pointsOf } from './core/disasters';
import type { View } from './view';

const MAX_CHUNKS = 320;
/** Debris falls faster than it would on Earth, so a wreck reads quickly. */
const FALL = 18;

interface Chunk { p: THREE.Vector3; v: THREE.Vector3; axis: THREE.Vector3; spin: number; angle: number; size: number; life: number; landed: boolean; color: number }

export class DisasterView {
  private group = new THREE.Group();
  private chunks: Chunk[] = [];
  private chunkMesh: THREE.InstancedMesh;
  private rock: THREE.Group;
  private trail: THREE.Mesh;
  private flash = new THREE.PointLight(0xffb060, 0, 60, 1.5);
  private ring: THREE.Mesh;
  private ringT = -1;
  private puffs: { mesh: THREE.Mesh; v: THREE.Vector3; t: number }[] = [];
  private craters: THREE.Object3D[] = [];
  private shake = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private col = new THREE.Color();

  constructor(private view: View) {
    view.scene.add(this.group);
    this.chunkMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.6, flatShading: true }), MAX_CHUNKS);
    this.chunkMesh.count = 0; this.chunkMesh.castShadow = true; this.chunkMesh.frustumCulled = false;
    this.group.add(this.chunkMesh);

    // The meteor: a dark lumpy rock glowing orange, inside a soft glow, with a fiery tail behind it.
    this.rock = new THREE.Group();
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 1), new THREE.MeshStandardMaterial({ color: 0x4a3328, emissive: 0xff4a10, emissiveIntensity: 0.7, roughness: 0.9, flatShading: true }));
    const glow = new THREE.Mesh(new THREE.SphereGeometry(2, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.rock.add(stone, glow);
    this.trail = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1, 14, 1, true).translate(0, -0.5, 0),
      new THREE.MeshBasicMaterial({ color: 0xff7a20, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.rock.visible = this.trail.visible = false;
    this.group.add(this.rock, this.trail, this.flash);

    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    this.ring.visible = false;
    this.group.add(this.ring);
  }

  /** Reacts to what the disaster just did. */
  handle(e: DisasterEvent, run: Run) {
    if (e.type === 'break') this.debris(run, e.piece);
    else if (e.type === 'impact') {
      const y = groundAt(e.x, e.z);
      this.flash.position.set(e.x, e.y + 2, e.z); this.flash.intensity = 400;
      this.ring.position.set(e.x, Math.max(y + 0.05, e.y - 0.5), e.z); this.ringT = 0; this.ring.visible = true;
      this.shake = 1.2;
      this.crater(e.x, e.z, e.r + 0.8);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * 2 * Math.PI, mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: 0x8a817a, transparent: true, opacity: 0.7, depthWrite: false, roughness: 1 }));
        mesh.position.set(e.x, e.y, e.z); mesh.scale.setScalar(0.8);
        this.group.add(mesh);
        this.puffs.push({ mesh, v: new THREE.Vector3(Math.cos(a) * 3.5, 2 + Math.random() * 2, Math.sin(a) * 3.5), t: 0 });
      }
    }
  }

  /** A broken piece falls apart: chunks in its paint from all along it, thrown out and tumbling. */
  private debris(run: Run, piece: number) {
    const pts = pointsOf(run, piece), color = run.colorOf(piece), n = Math.min(12, Math.max(6, Math.round(pts.length / 2)));
    for (let i = 0; i < n; i++) {
      if (this.chunks.length >= MAX_CHUNKS) this.chunks.shift();
      const at = pts[Math.floor((i + Math.random()) * pts.length / n) % pts.length];
      this.chunks.push({
        p: new THREE.Vector3(at.x + (Math.random() - 0.5) * 0.6, at.y + (Math.random() - 0.5) * 0.4, at.z + (Math.random() - 0.5) * 0.6),
        v: new THREE.Vector3((Math.random() - 0.5) * 6, 1.5 + Math.random() * 4, (Math.random() - 0.5) * 6),
        axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        spin: 3 + Math.random() * 6, angle: 0, size: 0.18 + Math.random() * 0.3, life: 3 + Math.random(), landed: false, color: i % 3 === 2 ? 0xe8e4da : color,
      });
    }
  }

  private crater(x: number, z: number, r: number) {
    const y = groundAt(x, z), g = new THREE.Group();
    const pit = new THREE.Mesh(new THREE.CircleGeometry(r, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a2b22, roughness: 1 }));
    const rim = new THREE.Mesh(new THREE.RingGeometry(r, r * 1.35, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6b5644, roughness: 1, transparent: true, opacity: 0.85 }));
    const glow = new THREE.Mesh(new THREE.CircleGeometry(r * 0.45, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff6a20, transparent: true, opacity: 0.8 }));
    pit.position.y = 0.03; rim.position.y = 0.025; glow.position.y = 0.04;
    g.add(pit, rim, glow); g.position.set(x, y, z); g.userData.glow = glow;
    pit.receiveShadow = rim.receiveShadow = true;
    this.group.add(g); this.craters.push(g);
  }

  /** Moves everything on by `dt` seconds of screen time. */
  update(dt: number, d: Disaster | null) {
    // The meteor, while it is falling.
    const falling = d instanceof Meteor && d.t < METEOR.fall;
    this.rock.visible = this.trail.visible = falling;
    if (falling) {
      const p = d.rock, dir = new THREE.Vector3(d.from.x - d.at.x, d.from.y - d.at.y, d.from.z - d.at.z).normalize();
      this.rock.position.set(p.x, p.y, p.z); this.rock.rotation.x += dt * 3; this.rock.rotation.y += dt * 2;
      this.trail.position.copy(this.rock.position);
      this.trail.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
      this.trail.scale.set(1, 6 + 10 * Math.min(1, d.t / 0.6), 1);
    }
    this.flash.intensity *= Math.exp(-dt * 4);
    if (this.ringT >= 0) {
      this.ringT += dt;
      const k = this.ringT / 0.9;
      this.ring.scale.setScalar(1 + k * 14);
      (this.ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.8 * (1 - k));
      if (k >= 1) { this.ringT = -1; this.ring.visible = false; }
    }
    for (const c of this.craters) { const glow = c.userData.glow as THREE.Mesh, mat = glow.material as THREE.MeshBasicMaterial; mat.opacity = Math.max(0.15, mat.opacity - dt * 0.12); }
    this.puffs = this.puffs.filter(p => {
      p.t += dt; p.v.multiplyScalar(Math.exp(-dt * 1.2));
      p.mesh.position.addScaledVector(p.v, dt); p.mesh.scale.setScalar(0.8 + p.t * 1.6);
      const mat = p.mesh.material as THREE.MeshStandardMaterial; mat.opacity = Math.max(0, 0.7 * (1 - p.t / 2.5));
      if (p.t < 2.5) return true;
      this.group.remove(p.mesh); p.mesh.geometry.dispose(); mat.dispose();
      return false;
    });

    // Debris: thrown, tumbling, a bounce on the ground, then it sinks away.
    let k = 0;
    for (const c of this.chunks) {
      c.life -= dt;
      const floor = groundAt(c.p.x, c.p.z) + c.size * 0.6;
      if (!c.landed) {
        c.v.y -= FALL * dt; c.p.addScaledVector(c.v, dt); c.angle += c.spin * dt;
        if (c.p.y < floor) { c.p.y = floor; if (c.v.y < -3) { c.v.y *= -0.3; c.v.x *= 0.5; c.v.z *= 0.5; c.spin *= 0.5; } else c.landed = true; }
      } else if (c.life < 1) c.p.y -= dt * c.size * 1.5;
    }
    this.chunks = this.chunks.filter(c => c.life > 0);
    for (const c of this.chunks) {
      this.q.setFromAxisAngle(c.axis, c.angle);
      this.m.compose(c.p, this.q, new THREE.Vector3(c.size, c.size * 0.7, c.size));
      this.chunkMesh.setColorAt(k, this.col.setHex(c.color));
      this.chunkMesh.setMatrixAt(k++, this.m);
    }
    this.chunkMesh.count = k;
    this.chunkMesh.instanceMatrix.needsUpdate = true;
    if (this.chunkMesh.instanceColor) this.chunkMesh.instanceColor.needsUpdate = true;

    this.shake *= Math.exp(-dt * 3);
    this.view.shake = this.shake > 0.02 ? this.shake : 0;
  }

  /** Takes everything away (Rebuild, or the run changed). */
  clear() {
    this.chunks = []; this.chunkMesh.count = 0;
    for (const c of this.craters) { this.group.remove(c); c.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); }); }
    this.craters = [];
    for (const p of this.puffs) { this.group.remove(p.mesh); p.mesh.geometry.dispose(); (p.mesh.material as THREE.Material).dispose(); }
    this.puffs = [];
    this.rock.visible = this.trail.visible = this.ring.visible = false; this.ringT = -1; this.flash.intensity = 0;
    this.shake = 0; this.view.shake = 0;
  }
}
