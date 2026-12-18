import * as THREE from 'three';
import { roundedBox } from './looks';
import type { Run } from './core/run';
import { surface, type Terrain } from './core/terrain';

/**
 * Marblebot 3000 in the world: a toy robot standing on the ground near the start, the game's guide and namesake (see
 * brand.ts for its drawing). Its head is a glass marble with the Earth inside (NASA's Blue Marble, public domain,
 * public/bot/earth.jpg), see-through, turning slowly, its face light glowing from inside the globe (eye bars, grille dots). Metallic orange and steel body on rubber tracks, jointed arms with grippers. It turns to face the camera, sways, waves now and then, and cheers (arms up, a hop) when a race is won.
 *
 * Drawing only: no physics. It stands beside the start, on the side with the most room from the track, and the
 * scenery's props right there are hidden. Its own materials (not the looks kit's shared ones), so a change of graphics
 * level leaves it alone.
 */
/** Height of the head's middle (the globe sits low in its collar). */
const HEAD_Y = 2.82;

export class BotView {
  readonly group = new THREE.Group();
  private head = new THREE.Group();
  private earth: THREE.Mesh;
  private eyes: THREE.MeshBasicMaterial;
  private face: FaceScreen;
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
    this.face = new FaceScreen();
    this.eyes = new THREE.MeshBasicMaterial({ map: this.face.texture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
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
    // A short neck: a steel collar the head sits in.
    this.group.add(mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.14, 24), chrome, 0, 1.96, 0));
    this.group.add(mesh(new THREE.TorusGeometry(0.4, 0.07, 12, 32), steel, 0, 2.03, 0).rotateX(Math.PI / 2));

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

    // Head: the whole marble is the Earth, see-through, with a soft light inside. The face is light shining through it
    // from within: two eye bars and a row of grille dots that glow on the inside of the globe (no mask, nothing on top).
    this.head.position.y = HEAD_Y;
    const map = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}bot/earth.jpg`);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    this.earth = new THREE.Mesh(new THREE.SphereGeometry(0.9, 56, 40), new THREE.MeshPhysicalMaterial({
      map, emissiveMap: map, emissive: 0x555555, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05,
      transparent: true, opacity: 0.62, depthWrite: false,
    }));
    this.earth.rotation.z = 0.41;                                   // the Earth's tilt
    this.earth.renderOrder = 3; this.earth.castShadow = true;
    this.head.add(this.earth);
    const back = new THREE.Mesh(new THREE.SphereGeometry(0.88, 40, 28), new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.35, side: THREE.BackSide, depthWrite: false }));
    back.renderOrder = 1; this.earth.add(back);                     // the globe's far side, seen through the near one
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 16), new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending }));
    core.renderOrder = 2; this.head.add(core);
    // A patch of a sphere of radius r: across `w` and down `h` (radians), centered `up` above the front's middle.
    const patch = (r: number, w: number, h: number, x: number, up: number) => {
      const g = new THREE.SphereGeometry(r, 12, 6, Math.PI / 2 - w / 2, w, Math.PI / 2 - up - h / 2, h);
      const m = new THREE.Mesh(g, this.eyes); m.rotation.y = -x; m.renderOrder = 4; return m;
    };
    this.head.add(patch(0.86, 1.5, 0.95, 0, 0));                  // the face screen: drawn on a canvas, see FaceScreen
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

  private talkT = 0;
  /** Marblebot is speaking for `secs` seconds: its mouth moves. (The voice can call this per line.) */
  talk(secs: number) { this.talkT = Math.max(this.talkT, secs); }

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
    this.head.position.y = HEAD_Y + Math.sin(this.t * 2.2) * 0.02;
    // The face screen: blinks now and then, happy while cheering, mouth moving while talking.
    this.blink -= dt;
    if (this.blink < -0.12) this.blink = 2.5 + Math.random() * 3;
    this.talkT = Math.max(0, this.talkT - dt);
    this.face.draw({ blink: this.blink < 0, happy: up > 0.3, talk: this.talkT > 0 ? Math.abs(Math.sin(this.t * 14) * Math.sin(this.t * 5.3 + 1)) : -1, look: Math.sin(this.t * 0.4) * 0.5 });
  }
}

/**
 * Marblebot's face: a glowing screen inside its globe, drawn on a small canvas like a robot's display. Two rounded eye
 * shapes and a mouth line. Blinking squashes the eyes; happy turns them into arcs and the mouth into a wide grin; talking
 * opens and closes the mouth (`talk` from 0 shut to 1 open). Redrawn only when what it shows changes.
 */
class FaceScreen {
  readonly texture: THREE.CanvasTexture;
  private c = document.createElement('canvas');
  private x: CanvasRenderingContext2D;
  private last = '';

  constructor() {
    this.c.width = 256; this.c.height = 160;
    this.x = this.c.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.c);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.draw({ blink: false, happy: false, talk: -1, look: 0 });
  }

  draw(f: { blink: boolean; happy: boolean; talk: number; look: number }) {
    const talk = f.talk < 0 ? -1 : Math.round(f.talk * 4) / 4, look = Math.round(f.look * 6) / 6;
    const key = `${f.blink}${f.happy}${talk}${look}`;
    if (key === this.last) return;
    this.last = key;
    const x = this.x, W = 256, H = 160, cx = W / 2 + look * 10;
    x.clearRect(0, 0, W, H);
    x.strokeStyle = x.fillStyle = '#a8fbff';
    x.shadowColor = '#5ff2ff'; x.shadowBlur = 14;
    x.lineCap = 'round'; x.lineJoin = 'round';
    for (const side of [-1, 1]) {
      const ex = cx + side * 42, ey = 62;
      if (f.happy) { x.lineWidth = 9; x.beginPath(); x.arc(ex, ey + 8, 16, Math.PI * 1.15, Math.PI * 1.85); x.stroke(); }
      else if (f.blink) { x.lineWidth = 7; x.beginPath(); x.moveTo(ex - 15, ey); x.lineTo(ex + 15, ey); x.stroke(); }
      else { x.beginPath(); x.roundRect(ex - 13, ey - 20, 26, 40, 12); x.fill(); }
    }
    x.lineWidth = 7;
    const my = 112;
    x.beginPath();
    if (f.happy) { x.moveTo(cx - 34, my - 8); x.quadraticCurveTo(cx, my + 26, cx + 34, my - 8); x.closePath(); x.fill(); }
    else if (talk >= 0) { const h = 4 + talk * 20; x.roundRect(cx - 22, my - h / 2, 44, h, Math.min(10, h / 2)); x.fill(); }
    else { x.moveTo(cx - 22, my); x.quadraticCurveTo(cx, my + 9, cx + 22, my); x.stroke(); }
    this.texture.needsUpdate = true;
  }
}
