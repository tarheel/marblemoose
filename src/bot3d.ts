import * as THREE from 'three';
import { roundedBox } from './looks';
import type { Run } from './core/run';
import { surface, type Terrain } from './core/terrain';

/**
 * Marblebot 3000 in the world: a toy robot standing on the ground near the start, the game's guide and namesake (see
 * brand.ts for its drawing). Its head is a glass marble with the Earth inside (NASA's Blue Marble, public domain,
 * public/bot/earth.jpg), turning slowly behind a face on the glass. Yellow body with a marble track on its chest, chrome
 * arms, a rubber tread on three wheels. It turns to face the camera, sways, waves now and then, and cheers (arms up, a hop) when a race is won.
 *
 * Drawing only: no physics. It stands beside the start, on the side with the most room from the track, and the
 * scenery's props right there are hidden. Its own materials (not the looks kit's shared ones), so a change of graphics
 * level leaves it alone.
 */
export class BotView {
  readonly group = new THREE.Group();
  private head = new THREE.Group();
  private earth: THREE.Mesh;
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private wheels: THREE.Mesh[] = [];
  private t = 0;
  private cheerT = -1;
  private waveT = 0;
  private nextWave = 4;
  private ground = 0;

  constructor() {
    const yellow = new THREE.MeshPhysicalMaterial({ color: 0xffc928, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.15 });
    const orange = new THREE.MeshPhysicalMaterial({ color: 0xff8a2a, roughness: 0.25, clearcoat: 0.5 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe8ecf2, roughness: 0.12, metalness: 1 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a2f45, roughness: 0.45, metalness: 0.2 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x23262f, roughness: 0.9 });
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
    const ink = new THREE.MeshStandardMaterial({ color: 0x141a2c, roughness: 0.15 });
    const red = new THREE.MeshPhysicalMaterial({ color: 0xff4d2e, roughness: 0.08, clearcoat: 1 });
    const green = new THREE.MeshPhysicalMaterial({ color: 0x2ecc71, roughness: 0.08, clearcoat: 1 });
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; return o;
    };

    // Tread and wheels: the robot faces +z.
    const base = new THREE.Group();
    base.add(mesh(roundedBox(1.5, 0.42, 0.7, 0.2), dark, 0, 0.36, 0));
    for (const x of [-0.5, 0, 0.5]) for (const z of [-0.38, 0.38]) {
      const w = mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 20), rubber, x, 0.22, z);
      w.rotation.x = Math.PI / 2; base.add(w); this.wheels.push(w);
    }
    this.group.add(base);

    // Body: a rounded yellow box, a marble track on its chest with a marble on it.
    const body = new THREE.Group();
    body.position.y = 0.58;
    body.add(mesh(roundedBox(1.45, 1.3, 1.0, 0.28), yellow, 0, 0.65, 0));
    const chest = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.45, 1.05, 0.5), new THREE.Vector3(-0.1, 0.95, 0.52), new THREE.Vector3(0.05, 0.62, 0.52), new THREE.Vector3(0.4, 0.36, 0.5)]);
    body.add(mesh(new THREE.TubeGeometry(chest, 24, 0.07, 10), orange));
    body.add(mesh(new THREE.SphereGeometry(0.1, 16, 12), green, -0.42, 1.12, 0.52));
    body.add(mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.3, 20), chrome, 0, 1.4, 0));
    this.group.add(body);

    // Arms: a chrome rod from each shoulder; the left holds a red marble, the right waves.
    const arm = (g: THREE.Group, side: number) => {
      g.position.set(side * 0.78, 1.75, 0);
      const r = mesh(new THREE.CapsuleGeometry(0.08, 0.6, 4, 10), chrome, side * 0.1, -0.35, 0);
      r.rotation.z = side * 0.25; g.add(r);
      g.add(mesh(new THREE.SphereGeometry(0.15, 16, 12), side < 0 ? red : dark, side * 0.2, -0.72, 0));
      this.group.add(g);
    };
    arm(this.armL, -1); arm(this.armR, 1);

    // Head: the Earth inside a glass marble, a face on the glass.
    this.head.position.y = 2.95;
    const map = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}bot/earth.jpg`);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    this.earth = mesh(new THREE.SphereGeometry(0.86, 48, 32), new THREE.MeshStandardMaterial({ map, roughness: 0.5, emissiveMap: map, emissive: 0x8a8a8a }));
    this.earth.rotation.z = 0.41;                                   // the Earth's tilt
    this.head.add(this.earth);
    const glass = new THREE.Mesh(new THREE.SphereGeometry(0.92, 48, 32), new THREE.MeshPhysicalMaterial({
      color: 0xffffff, roughness: 0.02, transparent: true, opacity: 0.18, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false, envMapIntensity: 1.6,
    }));
    glass.renderOrder = 2;
    this.head.add(glass);
    for (const side of [-1, 1]) {
      const eye = mesh(new THREE.SphereGeometry(0.2, 20, 14), white, side * 0.3, 0.12, 0.78);
      eye.scale.set(1, 1.2, 0.5); this.head.add(eye);
      const pupil = mesh(new THREE.SphereGeometry(0.1, 16, 12), ink, side * 0.3 + side * 0.02, 0.1, 0.88);
      pupil.scale.set(1, 1.1, 0.5); this.head.add(pupil);
    }
    const smile = mesh(new THREE.TorusGeometry(0.22, 0.04, 8, 20, Math.PI), new THREE.MeshStandardMaterial({ color: 0xe0384a, roughness: 0.3 }), 0, -0.2, 0.86);
    smile.rotation.z = Math.PI; smile.rotation.x = -0.25; this.head.add(smile);
    this.group.add(this.head);
    this.group.scale.setScalar(1.15);
  }

  /**
   * Stands the robot beside the run's start, on the side with the most room from the track.
   * Returns where it stands and how wide it is, so the scenery there can be cleared.
   */
  place(run: Run, terrain: Terrain): { x: number; z: number; r: number } {
    const at = run.placements[0]?.at ?? { x: 0, y: 10, z: 0, yaw: 0 };
    const fx = Math.cos(at.yaw), fz = Math.sin(at.yaw);             // the run's way forward (a piece's +x)
    const pts: number[] = [];
    for (let i = 0; i < run.ids.length; i++) for (const line of run.centerOf(i)) for (let k = 0; k < line.length; k += 9) pts.push(line[k], line[k + 1], line[k + 2]);
    let best = { x: at.x - fz * 4, z: at.z + fx * 4 }, room = -1;
    for (const [side, back] of [[1, 1.5], [-1, 1.5], [1, -1], [-1, -1], [1, 4], [-1, 4], [0, 5]]) {
      const x = at.x + side * fz * 4 - fx * back, z = at.z - side * fx * 4 - fz * back;
      const g = surface(terrain, x, z);
      let near = Infinity;
      for (let k = 0; k < pts.length; k += 3) {
        if (pts[k + 1] - g > 6) continue;                              // track high overhead is no trouble
        near = Math.min(near, Math.hypot(pts[k] - x, pts[k + 2] - z));
      }
      if (near > room) { room = near; best = { x, z }; }
    }
    this.ground = surface(terrain, best.x, best.z);
    this.group.position.set(best.x, this.ground, best.z);
    return { x: best.x, z: best.z, r: 2 };
  }

  /** A race was won: arms up and a hop. */
  cheer() { this.cheerT = 0; }

  /** `eye`: where the camera is. Marblebot turns, slowly, to face it. */
  update(dt: number, eye: THREE.Vector3) {
    this.t += dt;
    const want = Math.atan2(eye.x - this.group.position.x, eye.z - this.group.position.z);
    let d = want - this.group.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.group.rotation.y += d * Math.min(1, dt * 2.5);
    this.earth.rotation.y += dt * 0.25;
    let hop = 0, up = 0;
    if (this.cheerT >= 0) {
      this.cheerT += dt;
      const c = this.cheerT;
      up = Math.min(1, c * 6) * (c > 1.8 ? Math.max(0, 1 - (c - 1.8) * 4) : 1);
      hop = Math.max(0, Math.sin(c * 9)) * 0.35 * (c < 1.6 ? 1 : 0);
      if (c > 2.1) this.cheerT = -1;
    }
    // Now and then, a wave of the right arm.
    this.nextWave -= dt;
    if (this.nextWave <= 0 && this.cheerT < 0) { this.waveT = 1.6; this.nextWave = 6 + Math.random() * 6; }
    let wave = 0;
    if (this.waveT > 0) { this.waveT -= dt; wave = Math.sin((1.6 - this.waveT) * 10) * 0.35; }
    const raise = this.waveT > 0 ? 1 : 0;
    this.armR.rotation.z = up * 2.6 + raise * (2.4 + wave) + (1 - Math.max(up, raise)) * Math.sin(this.t * 1.7) * 0.06;
    this.armL.rotation.z = -up * 2.6 - Math.sin(this.t * 1.7 + 1) * 0.06;
    this.group.position.y = this.ground + hop;
    this.head.rotation.z = Math.sin(this.t * 1.1) * 0.06;
    this.head.rotation.y = Math.sin(this.t * 0.5) * 0.15;
    this.head.position.y = 2.95 + Math.sin(this.t * 2.2) * 0.025;
    for (const w of this.wheels) w.rotation.y = hop * 2;
  }
}
