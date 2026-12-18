import * as THREE from 'three';
import { roundedBox } from './looks';
import type { Run } from './core/run';
import { surface, type Terrain } from './core/terrain';

/**
 * Marblebot 3000 in the world: a toy robot standing on the ground near the start, the game's guide and namesake (see
 * brand.ts for its drawing). Its head is a glass marble with the Earth inside (NASA's Blue Marble, public domain,
 * public/bot/earth.jpg), a small planet floating in see-through glass behind a robot face (glowing eye bars, a speaker
 * grille). Metallic orange and steel body on rubber tracks, jointed arms with grippers. It turns to face the camera, sways, waves now and then, and cheers (arms up, a hop) when a race is won.
 *
 * Drawing only: no physics. It stands beside the start, on the side with the most room from the track, and the
 * scenery's props right there are hidden. Its own materials (not the looks kit's shared ones), so a change of graphics
 * level leaves it alone.
 */
export class BotView {
  readonly group = new THREE.Group();
  private head = new THREE.Group();
  private earth: THREE.Mesh;
  private eyes: THREE.MeshStandardMaterial;
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private foreL = new THREE.Group();
  private foreR = new THREE.Group();
  private t = 0;
  private cheerT = -1;
  private waveT = 0;
  private nextWave = 4;
  private blink = 3;
  private ground = 0;

  constructor() {
    const orange = new THREE.MeshPhysicalMaterial({ color: 0xff7a1a, metalness: 0.85, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xc8ced8, metalness: 1, roughness: 0.28 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xeef1f5, metalness: 1, roughness: 0.1 });
    const gun = new THREE.MeshStandardMaterial({ color: 0x3a4050, metalness: 0.9, roughness: 0.42 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x1f2228, roughness: 0.9 });
    this.eyes = new THREE.MeshStandardMaterial({ color: 0x101820, emissive: 0x6ff6ff, emissiveIntensity: 2.2, roughness: 0.3 });
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; return o;
    };

    // Tracks: two rubber treads on steel wheels, a gunmetal chassis between. The robot faces +z.
    for (const x of [-0.55, 0.55]) {
      const tread = mesh(new THREE.CapsuleGeometry(0.24, 0.62, 6, 16), rubber, x, 0.26, 0);
      tread.rotation.x = Math.PI / 2; tread.scale.set(1.1, 1, 1); this.group.add(tread);
      for (const z of [-0.36, 0, 0.36]) { const w = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.3, 18), steel, x, 0.26, z); w.rotation.z = Math.PI / 2; this.group.add(w); }
    }
    this.group.add(mesh(roundedBox(0.9, 0.3, 0.8, 0.1), gun, 0, 0.42, 0));

    // Torso: metallic orange, wider at the shoulders, with a steel waist and a plain steel chest plate.
    this.group.add(mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.3, 24), steel, 0, 0.66, 0));
    const torso = mesh(roundedBox(1.5, 1.15, 0.95, 0.24), orange, 0, 1.34, 0);
    this.group.add(torso);
    this.group.add(mesh(roundedBox(0.9, 0.55, 0.08, 0.06), steel, 0, 1.42, 0.47));
    for (const [x, c] of [[-0.25, 0x3dff8a], [0, 0xffd23f], [0.25, 0xff4d2e]] as const) {
      this.group.add(mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.8 }), x, 1.28, 0.52));
    }
    // Neck and a steel collar that holds the marble.
    this.group.add(mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.3, 20), chrome, 0, 2.03, 0));
    this.group.add(mesh(new THREE.TorusGeometry(0.42, 0.07, 12, 32), steel, 0, 2.2, 0).rotateX(Math.PI / 2));

    // Arms: a big shoulder ball, an orange upper arm, an elbow, a steel forearm and a two-finger gripper.
    const arm = (g: THREE.Group, fore: THREE.Group, side: number) => {
      g.position.set(side * 0.9, 1.72, 0);
      g.add(mesh(new THREE.SphereGeometry(0.24, 20, 14), steel));
      const upper = mesh(new THREE.CapsuleGeometry(0.15, 0.42, 6, 14), orange, 0, -0.38, 0); g.add(upper);
      fore.position.set(0, -0.68, 0);
      fore.add(mesh(new THREE.SphereGeometry(0.16, 16, 12), gun));
      fore.add(mesh(new THREE.CapsuleGeometry(0.12, 0.38, 6, 14), steel, 0, -0.3, 0));
      for (const f of [-1, 1]) { const finger = mesh(roundedBox(0.07, 0.24, 0.14, 0.03), gun, f * 0.08, -0.66, 0); finger.rotation.z = f * 0.25; fore.add(finger); }
      g.add(fore);
      this.group.add(g);
    };
    arm(this.armL, this.foreL, -1); arm(this.armR, this.foreR, 1);

    // Head: a big glass marble you can see into, a small Earth floating in it, a robot face (glowing eye bars and a
    // speaker grille) on a thin visor band inside the glass, and steel ear discs.
    this.head.position.y = 2.95;
    const map = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}bot/earth.jpg`);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    this.earth = mesh(new THREE.SphereGeometry(0.5, 48, 32), new THREE.MeshStandardMaterial({ map, roughness: 0.5, emissiveMap: map, emissive: 0x6a6a6a }));
    this.earth.rotation.z = 0.41;                                   // the Earth's tilt
    this.earth.position.y = -0.04;
    this.head.add(this.earth);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.86, 48, 32), new THREE.MeshPhysicalMaterial({
      color: 0x9fd8ff, roughness: 0.05, transparent: true, opacity: 0.18, side: THREE.BackSide, depthWrite: false,
    }));
    inner.renderOrder = 1; this.head.add(inner);
    const glass = new THREE.Mesh(new THREE.SphereGeometry(0.9, 48, 32), new THREE.MeshPhysicalMaterial({
      color: 0xe8f6ff, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.26, clearcoat: 1, clearcoatRoughness: 0.02,
      depthWrite: false, envMapIntensity: 2, specularIntensity: 1,
    }));
    glass.renderOrder = 3; this.head.add(glass);
    // The visor: a thin dark band across the front, inside the glass, with the eyes and grille on it.
    const visor = mesh(new THREE.SphereGeometry(0.8, 40, 8, Math.PI / 2 - 0.75, 1.5, 1.25, 0.6), new THREE.MeshStandardMaterial({ color: 0x141a26, metalness: 0.6, roughness: 0.25, side: THREE.DoubleSide }));
    visor.rotation.y = 0; this.head.add(visor);
    for (const side of [-1, 1]) {
      const eye = mesh(new THREE.CapsuleGeometry(0.06, 0.16, 4, 10), this.eyes, side * 0.22, 0.12, 0.79);
      eye.rotation.z = Math.PI / 2; eye.rotation.y = side * 0.28; this.head.add(eye);
    }
    for (let k = -2; k <= 2; k++) this.head.add(mesh(roundedBox(0.04, 0.03 + (k === 0 ? 0.03 : Math.abs(k) === 1 ? 0.015 : 0), 0.02, 0.01), this.eyes, k * 0.07, -0.12, 0.8));
    for (const side of [-1, 1]) {
      const ear = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 24), steel, side * 0.9, 0, 0); ear.rotation.z = Math.PI / 2; this.head.add(ear);
      const cap = mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 20), orange, side * 0.96, 0, 0); cap.rotation.z = Math.PI / 2; this.head.add(cap);
    }
    const mast = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.4, 8), chrome, 0.55, 0.85, 0); mast.rotation.z = -0.5; this.head.add(mast);
    this.head.add(mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshStandardMaterial({ color: 0xff3b2e, emissive: 0xff3b2e, emissiveIntensity: 1.2 }), 0.66, 1.03, 0));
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
    const raise = this.waveT > 0 ? 1 : 0, idle = Math.sin(this.t * 1.7) * 0.05;
    // Shoulders swing out to the side (z); elbows bend. Cheering: both arms straight up. Waving: right arm up, forearm wags.
    this.armR.rotation.z = up * 2.7 + raise * 2.3 + (1 - Math.max(up, raise)) * (0.12 + idle);
    this.foreR.rotation.z = raise * (0.5 + wave) - (1 - Math.max(up, raise)) * 0.15;
    this.armL.rotation.z = -up * 2.7 - 0.12 - idle;
    this.foreL.rotation.z = 0.15 * (1 - up);
    this.group.position.y = this.ground + hop;
    this.head.rotation.z = Math.sin(this.t * 1.1) * 0.05;
    this.head.rotation.y = Math.sin(this.t * 0.5) * 0.12;
    this.head.position.y = 2.95 + Math.sin(this.t * 2.2) * 0.02;
    // Blinks: the eye bars dim for a moment every few seconds; they glow brighter while cheering.
    this.blink -= dt;
    if (this.blink < -0.12) this.blink = 2.5 + Math.random() * 3;
    this.eyes.emissiveIntensity = this.blink < 0 ? 0.2 : 2.2 + up * 1.5;
  }
}
