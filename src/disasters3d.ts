/**
 * Drawing disasters (the logic is in core/disasters.ts): the meteor and its trail, the flash, shock ring, smoke and crater
 * where it lands, and the debris of broken pieces. Debris is for show only: it never touches a marble. Kept cheap for an
 * iPad: one instanced mesh for every chunk, a handful of meshes for the rest, nothing that lives long.
 */
import * as THREE from 'three';
import type { Run } from './core/run';
import { Disaster, DisasterEvent, Earthquake, Flood, HAIL, Hail, METEOR, Meteor, TORNADO_STORM, TornadoStorm, groundAt, pointsOf } from './core/disasters';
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
  /** A storm: how long the sky stays dark and how far into it we are; the bolt and how long it has shown. */
  private darkFor = 0;
  private darkT = 0;
  private flashK = 0;
  private bolt: THREE.Group | null = null;
  /** The tornado: a funnel of gray bands that widen upward and turn, and a skirt of dust at the bottom. */
  private funnel: THREE.Group;
  private bands: THREE.Mesh[] = [];
  private dust: THREE.Mesh[] = [];
  /** The flood's water, and the hailstones. */
  private water: THREE.Mesh;
  private hail: THREE.InstancedMesh;
  private boltT = 0;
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

    this.funnel = new THREE.Group();
    const H = TORNADO_STORM.top, bandMat = (k: number) => new THREE.MeshStandardMaterial({ color: k % 2 ? 0x8f949c : 0xb7bcc4, transparent: true, opacity: 0.55, depthWrite: false, roughness: 1 });
    for (let i = 0; i < 18; i++) {
      const y = (i + 0.5) * (H / 18), r = TORNADO_STORM.core * 0.5 + Math.pow(y / H, 1.6) * 8;
      const band = new THREE.Mesh(new THREE.TorusGeometry(r, 0.35 + r * 0.12, 6, 20), bandMat(i));
      band.rotation.x = Math.PI / 2; band.position.y = y; band.userData.r = r; band.userData.k = i;
      this.funnel.add(band); this.bands.push(band);
    }
    for (let i = 0; i < 8; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color: 0xa89a86, transparent: true, opacity: 0.5, depthWrite: false, roughness: 1 }));
      puff.userData.a = (i / 8) * 2 * Math.PI; this.funnel.add(puff); this.dust.push(puff);
    }
    this.funnel.visible = false;
    this.group.add(this.funnel);

    this.water = new THREE.Mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2f7fd8, transparent: true, opacity: 0.55, roughness: 0.15, metalness: 0.1, depthWrite: false }));
    this.water.visible = false; this.water.renderOrder = 1000;
    this.group.add(this.water);
    this.hail = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(HAIL.r, 1), new THREE.MeshStandardMaterial({ color: 0xeaf6ff, roughness: 0.25, transparent: true, opacity: 0.9 }), HAIL.most);
    this.hail.count = 0; this.hail.frustumCulled = false; this.hail.castShadow = true;
    this.group.add(this.hail);
  }

  /** Reacts to what the disaster just did. */
  private run: Run | null = null;
  handle(e: DisasterEvent, run: Run) {
    this.run = run;
    if (e.type === 'break') this.debris(run, e.piece);
    else if (e.type === 'dark') { this.darkFor = e.secs; this.darkT = 0; }
    else if (e.type === 'strike') { this.strike(e.x, e.y, e.z); this.flashK = 1; this.shake = Math.max(this.shake, 0.4); this.flash.position.set(e.x, e.y + 3, e.z); this.flash.intensity = 300; }
    else if (e.type === 'impact') {
      const y = groundAt(run, e.x, e.z);
      this.flash.position.set(e.x, e.y + 2, e.z); this.flash.intensity = 400;
      this.ring.position.set(e.x, Math.max(y + 0.05, e.y - 0.5), e.z); this.ringT = 0; this.ring.visible = true;
      this.shake = 1.2;
      this.crater(run, e.x, e.z, e.r + 0.8);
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

  /** A jagged bolt from high in the sky down to the point, with a couple of forks, drawn as a bright core in a glow. */
  private strike(x: number, y: number, z: number) {
    this.clearBolt();
    const g = new THREE.Group(), core = new THREE.MeshBasicMaterial({ color: 0xffffff }), glow = new THREE.MeshBasicMaterial({ color: 0x9fc8ff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
    const branch = (from: THREE.Vector3, to: THREE.Vector3, steps: number, jag: number, r: number) => {
      const path = new THREE.CurvePath<THREE.Vector3>(); let a = from.clone();
      const pts: THREE.Vector3[] = [];
      for (let i = 1; i <= steps; i++) {
        const b = from.clone().lerp(to, i / steps);
        if (i < steps) b.add(new THREE.Vector3((Math.random() - 0.5) * jag, (Math.random() - 0.5) * jag * 0.3, (Math.random() - 0.5) * jag));
        path.add(new THREE.LineCurve3(a, b)); pts.push(b); a = b;
      }
      g.add(new THREE.Mesh(new THREE.TubeGeometry(path, steps * 2, r, 5, false), core), new THREE.Mesh(new THREE.TubeGeometry(path, steps * 2, r * 4, 6, false), glow));
      return pts;
    };
    const top = new THREE.Vector3(x + (Math.random() - 0.5) * 8, y + 40, z + (Math.random() - 0.5) * 8), end = new THREE.Vector3(x, y, z);
    const main = branch(top, end, 14, 3.5, 0.09);
    for (const k of [4, 8]) { const s = main[k]; branch(s, s.clone().add(new THREE.Vector3((Math.random() - 0.5) * 12, -8 - Math.random() * 6, (Math.random() - 0.5) * 12)), 6, 2.5, 0.05); }
    this.bolt = g; this.boltT = 0;
    this.group.add(g);
  }

  private clearBolt() {
    if (!this.bolt) return;
    this.group.remove(this.bolt);
    this.bolt.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); });
    this.bolt = null;
  }

  private crater(run: Run, x: number, z: number, r: number) {
    const y = groundAt(run, x, z), g = new THREE.Group();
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
    // A storm darkens the sky, holds, and clears; a bolt flickers for a moment and lights everything up.
    if (this.darkFor > 0) {
      this.darkT += dt;
      const up = Math.min(1, this.darkT / 0.6), down = Math.min(1, Math.max(0, (this.darkFor - this.darkT) / 0.8));
      this.view.dark = Math.min(up, down);
      if (this.darkT >= this.darkFor) { this.darkFor = 0; this.view.dark = 0; }
    }
    this.flashK *= Math.exp(-dt * 6);
    this.view.flash = this.flashK > 0.01 ? this.flashK * (0.6 + 0.4 * Math.sin(this.boltT * 60)) : 0;
    if (this.bolt) { this.boltT += dt; this.bolt.visible = this.boltT < 0.08 || (this.boltT > 0.14 && this.boltT < 0.45); if (this.boltT > 0.5) this.clearBolt(); }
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
      const floor = (this.run ? groundAt(this.run, c.p.x, c.p.z) : 0) + c.size * 0.6;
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

    // The tornado's funnel follows its base, turning, with each band wobbling a little off the axis.
    if (d instanceof TornadoStorm && d.level > 0) {
      const b = d.base, lv = d.level, t = d.t;
      this.funnel.visible = true; this.funnel.position.set(b.x, b.y, b.z); this.funnel.scale.set(0.3 + 0.7 * lv, lv, 0.3 + 0.7 * lv);
      for (const band of this.bands) {
        const k = band.userData.k as number;
        band.position.x = Math.sin(t * 1.3 + k * 0.4) * k * 0.08; band.position.z = Math.cos(t * 1.1 + k * 0.35) * k * 0.08;
        band.rotation.z = t * (4 - k * 0.12);
      }
      for (const p of this.dust) {
        const a = (p.userData.a as number) + t * 3, r = 2.5 + Math.sin(t * 2 + a) * 0.6;
        p.position.set(Math.cos(a) * r, 0.6 + Math.sin(t * 5 + a) * 0.3, Math.sin(a) * r); p.scale.setScalar(1 + 0.4 * Math.sin(t * 3 + a));
      }
    } else this.funnel.visible = false;

    // The flood's water, a wide disc over the run that rises, ripples a little, and drains.
    if (d instanceof Flood && d.rise > 0.002) {
      this.water.visible = true;
      this.water.position.set(d.centre.x, d.surface + 0.03 * Math.sin(d.t * 2), d.centre.z);
      this.water.scale.setScalar(d.extent);
    } else this.water.visible = false;
    // Hailstones, where the physics has them; a melting one shrinks.
    let n = 0;
    if (d instanceof Hail) for (const h of d.stones) {
      const p = h.body.translation(), r = h.body.rotation(), s = h.hit >= 0 ? Math.max(0.2, 1 - (h.age - h.hit) / HAIL.melt) : 1;
      this.m.compose(new THREE.Vector3(p.x, p.y, p.z), this.q.set(r.x, r.y, r.z, r.w), new THREE.Vector3(s, s, s));
      this.hail.setMatrixAt(n++, this.m);
    }
    this.hail.count = n; this.hail.instanceMatrix.needsUpdate = true;

    this.shake *= Math.exp(-dt * 3);
    const quake = d instanceof Earthquake ? d.level * 0.7 : d instanceof TornadoStorm ? d.level * 0.12 : 0;
    this.view.shake = Math.max(quake, this.shake > 0.02 ? this.shake : 0);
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
    this.funnel.visible = false; this.water.visible = false; this.hail.count = 0;
    this.clearBolt(); this.darkFor = 0; this.flashK = 0; this.view.dark = 0; this.view.flash = 0;
  }
}
