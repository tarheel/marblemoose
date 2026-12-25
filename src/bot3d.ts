import * as THREE from 'three';
import { roundedBox } from './looks';
import type { Run } from './core/run';
import { surface, type Terrain } from './core/terrain';
import { FaceScreen, type Mood } from './botFace';
import { standSpot, blocksView, clearance, type Room } from './core/botSpot';
import type { TapId } from './botLines';

/**
 * Marblebot 3000 in the world: a toy robot on the ground beside the run, the game's guide and namesake (see brand.ts for
 * its drawing). Its head is a glass marble with the Earth inside (NASA's Blue Marble, public domain,
 * public/bot/earth.jpg), see-through, turning slowly, its face a glowing screen inside (botFace.ts). Metallic orange and
 * steel body on rubber tracks, jointed arms with grippers.
 *
 * In the scene (owner, 2026-12-20, with the character bible's scene table, 2026-12-21): it rolls on its treads to a spot
 * beside the newest piece and nods at it; tilts its head with a question mark when a piece will not fit; counts down with
 * the start lights; follows the leader with its head during a race (staying put until the winner is home); hops at a lead
 * change; covers its face and peeks when a marble goes into the black hole; puts a hand on its chest at the toilet's
 * flush; ducks in a disaster and falls over if a meteor lands close; holds up a trophy in the winner's color; sits and
 * polishes a marble when the player has been away a while; and answers a tap with one of about ten moves, or rarely a
 * magnifying glass. It stays out of the way: never between the camera and the run where it can help it.
 *
 * Drawing only: no physics. Its own materials (not the looks kit's shared ones), so a change of graphics level leaves it alone.
 */
/** Height of the head's middle (the globe sits low in its collar). */
const HEAD_Y = 2.82;
/** Rolling speed, and beyond what distance it pops over instead of rolling. */
const SPEED = 6, POP_FROM = 28;
/**
 * Its lift (owner, 2026-12-21: on the ground under a high run it was easy to miss, just lurking there): a toy scissor
 * lift under its treads raises it to about the height of the piece it stands beside, its head a little over the track.
 * `below` is how far under the track's height the platform stops; lower than `least` it stays on the ground; at most
 * `most` high; `speed` in world units a second; the scissor's stages are at most `stage` high, of bars `bar` long.
 */
export const LIFT = { below: 2.4, least: 1.8, most: 30, speed: 7, stage: 1.5, bar: 2.3, stages: 24 };

/** What it is doing now: a move with its own time. */
type Act = TapId | 'cheer' | 'nod' | 'bounce' | 'ask' | 'peek' | 'chest' | 'duck' | 'fall' | 'surprise' | 'lean';
const LENGTH: Record<Act, number> = {
  wave: 1.8, spin: 1.8, salute: 1.8, laugh: 1.6, juggle: 3.2, hop: 1.4, nod: 1.1, heart: 2.2, flex: 1.8, count: 2.2, joke: 2.4,
  magnify: 3.4, dizzy: 2.6, cheer: 3.2, bounce: 0.5, ask: 2.2, peek: 3, chest: 3, duck: 3.5, fall: 2.4, surprise: 0.9, lean: 2.2,
};

/** One pose: the shoulders (out to the side z, forward x), the elbows, and the body. Blended toward each frame. */
interface Pose { lz: number; lx: number; rz: number; rx: number; flz: number; frz: number; flx: number; frx: number; lean: number; nod: number; tilt: number; sink: number }
const REST: Pose = { lz: -0.12, lx: 0, rz: 0.12, rx: 0, flz: 0.15, frz: -0.15, flx: 0, frx: 0, lean: 0, nod: 0, tilt: 0, sink: 0 };

export class BotView {
  readonly group = new THREE.Group();
  /** Everything that tips over (a meteor) and spins (a tap): the robot itself, inside `group`. */
  private rig = new THREE.Group();
  private head = new THREE.Group();
  private earth: THREE.Mesh;
  private eyes: THREE.MeshBasicMaterial;
  private face: FaceScreen;
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private foreL = new THREE.Group();
  private foreR = new THREE.Group();
  private glass: THREE.Group;
  private trophy: THREE.Group;
  private balls: THREE.Mesh[] = [];
  private confetti: THREE.Points;
  private bits: Float32Array;
  private t = 0;
  private blink = 3;
  private ground = 0;
  private terrain: Terrain | null = null;
  private pose: Pose = { ...REST };
  private act: Act | null = null;
  private actT = 0;
  private digit = 0;
  private countT = 0;
  private winner = '';
  /** Where it is going, and whether it pops there (too far to roll). */
  private goal = new THREE.Vector2();
  private popT = -1;
  /** What it looks at: the newest piece while building, the leader in a race. */
  private lookAt: THREE.Vector3 | null = null;
  private lookFor = 0;
  /** The player has been away a while: it sits and polishes a marble. */
  private idle = false;
  /** While a race is on it stays put (the bible: until the winner is home, only its head turns, and it hops in place). */
  racing = false;

  constructor() {
    const orange = new THREE.MeshPhysicalMaterial({ color: 0xff7a1a, metalness: 0.85, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xc8ced8, metalness: 1, roughness: 0.28 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xeef1f5, metalness: 1, roughness: 0.1 });
    const gun = new THREE.MeshStandardMaterial({ color: 0x3a4050, metalness: 0.9, roughness: 0.42 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x1f2228, roughness: 0.9 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xffc83a, metalness: 1, roughness: 0.22 });
    this.face = new FaceScreen();
    this.eyes = new THREE.MeshBasicMaterial({ map: this.face.texture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; return o;
    };
    const R = this.rig;

    // Tracks: two rubber treads on steel wheels, a gunmetal chassis between. The robot faces +z.
    for (const x of [-0.55, 0.55]) {
      const tread = mesh(new THREE.CapsuleGeometry(0.24, 0.62, 6, 16), rubber, x, 0.26, 0);
      tread.rotation.x = Math.PI / 2; tread.scale.set(1.1, 1, 1); R.add(tread);
      for (const z of [-0.36, 0, 0.36]) { const w = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.3, 18), steel, x, 0.26, z); w.rotation.z = Math.PI / 2; R.add(w); }
    }
    R.add(mesh(roundedBox(0.9, 0.3, 0.8, 0.1), gun, 0, 0.42, 0));

    // The upper body bends at the waist (sitting, ducking, leaning in): everything above the chassis is in `upper`.
    const upper = this.upper;
    upper.position.y = 0.6; R.add(upper);
    const U = (o: THREE.Object3D) => { o.position.y -= 0.6; upper.add(o); return o; };
    // Torso: metallic orange, wider at the shoulders, with a steel waist and a plain steel chest plate.
    U(mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.3, 24), steel, 0, 0.66, 0));
    U(mesh(roundedBox(1.5, 1.15, 0.95, 0.24), orange, 0, 1.34, 0));
    U(mesh(roundedBox(0.9, 0.55, 0.08, 0.06), steel, 0, 1.42, 0.47));
    for (const [x, c] of [[-0.25, 0x3dff8a], [0, 0xffd23f], [0.25, 0xff4d2e]] as const) {
      U(mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.8 }), x, 1.28, 0.52));
    }
    // A short neck: a steel collar the head sits in.
    U(mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.14, 24), chrome, 0, 1.96, 0));
    U(mesh(new THREE.TorusGeometry(0.4, 0.07, 12, 32), steel, 0, 2.03, 0).rotateX(Math.PI / 2));

    // Arms: a big shoulder ball, an orange upper arm, an elbow, a steel forearm and a two-finger gripper.
    const arm = (g: THREE.Group, fore: THREE.Group, side: number) => {
      g.position.set(side * 0.9, 1.72, 0);
      g.add(mesh(new THREE.SphereGeometry(0.24, 20, 14), steel));
      g.add(mesh(new THREE.CapsuleGeometry(0.15, 0.42, 6, 14), orange, 0, -0.38, 0));
      fore.position.set(0, -0.68, 0);
      fore.add(mesh(new THREE.SphereGeometry(0.16, 16, 12), gun));
      fore.add(mesh(new THREE.CapsuleGeometry(0.12, 0.38, 6, 14), steel, 0, -0.3, 0));
      for (const f of [-1, 1]) { const finger = mesh(roundedBox(0.07, 0.24, 0.14, 0.03), gun, f * 0.08, -0.66, 0); finger.rotation.z = f * 0.25; fore.add(finger); }
      g.add(fore);
      U(g);
    };
    arm(this.armL, this.foreL, -1); arm(this.armR, this.foreR, 1);

    // In its right hand, when needed: a magnifying glass (the rare tap) and a trophy (the winner).
    this.glass = new THREE.Group();
    const rim = mesh(new THREE.TorusGeometry(0.26, 0.04, 10, 28), gold, 0, -0.98, 0.1); this.glass.add(rim);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.25, 24), new THREE.MeshPhysicalMaterial({ color: 0xd8f4ff, transparent: true, opacity: 0.35, roughness: 0, metalness: 0, side: THREE.DoubleSide }));
    lens.position.copy(rim.position); this.glass.add(lens);
    this.glass.add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.32, 10), gun, 0, -0.62, 0.05));
    this.glass.visible = false; this.foreR.add(this.glass);
    this.trophy = new THREE.Group();
    const cup = new THREE.LatheGeometry([[0.02, 0], [0.18, 0], [0.18, 0.05], [0.06, 0.1], [0.05, 0.28], [0.26, 0.42], [0.3, 0.7], [0.27, 0.7], [0.23, 0.45]].map(([x, y]) => new THREE.Vector2(x, y)), 24);
    const c = mesh(cup, gold, 0, -0.62, 0); c.rotation.x = Math.PI; this.trophy.add(c);
    for (const s of [-1, 1]) { const h = mesh(new THREE.TorusGeometry(0.11, 0.025, 8, 16, Math.PI), gold, s * 0.3, -1.05, 0); h.rotation.z = s * Math.PI / 2; this.trophy.add(h); }
    this.trophy.visible = false; this.foreR.add(this.trophy);
    // Two marbles: juggled (a tap), or one polished while it sits.
    for (const col of [0x3d9bff, 0xff5a7a]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.05, clearcoat: 1, transmission: 0.3 }));
      b.castShadow = true; b.visible = false; upper.add(b); this.balls.push(b);
    }

    // Head: the whole marble is the Earth, see-through, with a soft light inside. The face is a screen glowing from within.
    this.head.position.y = HEAD_Y - 0.6;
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
    // The face screen: a patch of a sphere just inside the globe, across `w` and down `h` radians.
    const g = new THREE.SphereGeometry(0.86, 12, 6, Math.PI / 2 - 0.75, 1.5, Math.PI / 2 - 0.475, 0.95);
    const screen = new THREE.Mesh(g, this.eyes); screen.renderOrder = 4; this.head.add(screen);
    for (const side of [-1, 1]) {
      const ear = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 24), steel, side * 0.9, 0, 0); ear.rotation.z = Math.PI / 2; this.head.add(ear);
      const cap = mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 20), orange, side * 0.96, 0, 0); cap.rotation.z = Math.PI / 2; this.head.add(cap);
    }
    const mast = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.4, 8), chrome, 0.55, 0.85, 0); mast.rotation.z = -0.5; this.head.add(mast);
    this.head.add(mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshStandardMaterial({ color: 0xff3b2e, emissive: 0xff3b2e, emissiveIntensity: 1.2 }), 0.66, 1.03, 0));
    upper.add(this.head);

    // Confetti for the winner: a burst of colored bits over its head.
    this.bits = new Float32Array(90 * 6);
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(90 * 3), 3));
    const cols = new Float32Array(90 * 3), col = new THREE.Color();
    for (let i = 0; i < 90; i++) { col.setHSL(i / 90, 0.9, 0.6); cols.set([col.r, col.g, col.b], i * 3); }
    cg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    this.confetti = new THREE.Points(cg, new THREE.PointsMaterial({ size: 0.13, vertexColors: true }));
    this.confetti.visible = false; this.confetti.frustumCulled = false;
    R.add(this.confetti);

    this.group.add(R);
    this.buildLift(gun, rubber);
    this.group.add(this.lift);
    this.group.scale.setScalar(1.15);
  }
  private upper = new THREE.Group();
  /** The scissor lift: platform, bars and base (drawn hanging down from where it stands, see setLift). */
  private lift = new THREE.Group();
  private liftBars!: THREE.InstancedMesh;
  private liftBase!: THREE.Group;
  /** The lift's height now and wanted, in world units. */
  private liftH = 0;
  private liftGoal = 0;
  /** The run it stands beside (to find a new spot when it is in the way of the Finish). */
  private run: Run | null = null;
  /** How long it has stood between the camera and the Finish (it moves aside after a moment). */
  private blockT = 0;
  /** Called when it moves aside by itself, with where it will stand (so the scenery there can be cleared). */
  onMove: (at: { x: number; z: number; r: number }) => void = () => {};
  /** 0 to 1: how far it has ducked out of the camera's way. */
  private away = 0;

  /** A toy scissor lift in safety yellow: a platform with a striped edge, crossed bars, a base on small wheels. */
  private buildLift(gun: THREE.Material, rubber: THREE.Material) {
    const yellow = new THREE.MeshStandardMaterial({ color: 0xffc21a, metalness: 0.3, roughness: 0.45 });
    const L = this.lift, mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; return o; };
    L.add(mesh(roundedBox(2.4, 0.22, 2.0, 0.06), yellow, 0, -0.11, 0));
    for (const z of [-1.02, 1.02]) L.add(mesh(new THREE.BoxGeometry(2.4, 0.08, 0.05), gun, 0, -0.11, z));
    this.liftBars = new THREE.InstancedMesh(new THREE.BoxGeometry(LIFT.bar, 0.13, 0.13), new THREE.MeshStandardMaterial({ color: 0xc4cad3, metalness: 0.25, roughness: 0.4 }), LIFT.stages * 4);
    this.liftBars.castShadow = true; this.liftBars.frustumCulled = false;
    L.add(this.liftBars);
    const base = this.liftBase = new THREE.Group();
    base.add(mesh(roundedBox(2.4, 0.3, 2.0, 0.08), yellow, 0, 0.3, 0));
    for (const x of [-0.95, 0.95]) for (const z of [-0.85, 0.85]) { const w = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.14, 16), rubber, x, 0.17, z); w.rotation.x = Math.PI / 2; base.add(w); }
    L.add(base);
    L.visible = false;
  }

  /** Draws the lift `h` world units high (its platform at the robot's feet, its base on the ground). */
  private setLift(h: number) {
    const k = this.group.scale.x || 1, local = h / k;
    this.lift.visible = local > 0.05;
    if (!this.lift.visible) return;
    const top = -0.22, bottom = -local + 0.45, span = Math.max(0.01, top - bottom);
    const n = Math.min(LIFT.stages, Math.max(1, Math.ceil(span / LIFT.stage))), hs = span / n;
    const ang = Math.asin(Math.min(0.97, hs / LIFT.bar)), m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    let i = 0;
    for (let s = 0; s < n; s++) for (const z of [-0.92, 0.92]) for (const sign of [1, -1]) {
      q.setFromAxisAngle(Z_AXIS, sign * ang); v.set(0, top - (s + 0.5) * hs, z);
      this.liftBars.setMatrixAt(i++, m.compose(v, q, one));
    }
    this.liftBars.count = i; this.liftBars.instanceMatrix.needsUpdate = true;
    this.liftBase.position.y = -local;
  }

  /** How high the lift takes it beside a piece whose height is `y`, standing on ground at `g`. */
  private liftFor(y: number, g: number) { const h = y - LIFT.below - g; return h < LIFT.least ? 0 : Math.min(LIFT.most, h); }

  /**
   * Where to stand beside a point of the run (`at`): the nearest spot with the whole robot, lift included, clear of every
   * piece, not nearer the camera (`eye`) than the point, and not between the camera and the Finish (core/botSpot.ts).
   */
  private spot(run: Run, terrain: Terrain, at: { x: number; y: number; z: number; yaw: number }, eye?: THREE.Vector3): { x: number; z: number; lift: number; clear: boolean } {
    return standSpot(roomOf(run), at, (x, z) => surface(terrain, x, z), g => this.liftFor(at.y, g), eye, run.finish);
  }

  /**
   * Stands the robot beside the run's start at once (a new run, a load). Returns where it stands and how wide it is,
   * so the scenery there can be cleared.
   */
  place(run: Run, terrain: Terrain): { x: number; z: number; r: number } {
    this.terrain = terrain; this.run = run;
    const at = run.placements[0]?.at ?? { x: 0, y: 10, z: 0, yaw: 0 };
    const s = this.spot(run, terrain, at);
    this.goal.set(s.x, s.z); this.popT = -1;
    this.ground = surface(terrain, s.x, s.z);
    this.liftGoal = this.liftH = s.lift; this.setLift(this.liftH);
    this.group.position.set(s.x, this.ground + this.liftH, s.z);
    return { x: s.x, z: s.z, r: 2 };
  }

  /**
   * The player built at piece `i`: it rolls over beside it (or pops over, if far) and looks at it. Returns where it
   * will stand, so the scenery there can be cleared. Not while a race is on: it stays put.
   */
  goTo(run: Run, terrain: Terrain, i: number, eye: THREE.Vector3): { x: number; z: number; r: number } | null {
    this.terrain = terrain; this.run = run;
    const p = run.placements[Math.max(0, Math.min(i, run.placements.length - 1))]?.at;
    if (!p) return null;
    this.look(p.x, p.y, p.z, 4);
    if (this.racing) return null;
    const s = this.spot(run, terrain, p, eye);
    const d = Math.hypot(s.x - this.group.position.x, s.z - this.group.position.z);
    this.liftGoal = s.lift;
    if (d < 1.5) { this.play('bounce'); return null; }
    this.goal.set(s.x, s.z);
    if (d > POP_FROM || !this.clearWay(run, s)) this.popT = 0;
    this.idle = false;
    return { x: s.x, z: s.z, r: 2 };
  }

  /** Can it roll straight from where it is to `to` without passing through anything built? (If not, it pops over.) */
  private clearWay(run: Run, to: { x: number; z: number }): boolean {
    const P = this.group.position, d = Math.hypot(to.x - P.x, to.z - P.z), room = roomOf(run);
    for (let u = 0.6; u < d; u += 0.6) if (clearance(room, P.x + ((to.x - P.x) * u) / d, P.z + ((to.z - P.z) * u) / d) < 0) return false;
    return true;
  }

  /** Looks at a point for `secs` (its head turns, and its body if it must). */
  look(x: number, y: number, z: number, secs = 1) { (this.lookAt ??= new THREE.Vector3()).set(x, y, z); this.lookFor = secs; }

  /** During a race: the leading marble, which its head follows. */
  watch(x: number, y: number, z: number) { this.look(x, y, z, 0.5); }

  private talkT = 0;
  /** Marblebot is speaking for `secs` seconds: its mouth moves. (The voice calls this per line.) */
  talk(secs: number) { this.talkT = Math.max(this.talkT, secs); }

  /** Starts a move (a tap's, or a reaction's). A tap interrupts anything but a fall. */
  play(a: Act) {
    if (this.act === 'fall' && this.actT < LENGTH.fall) return;
    if (this.act === 'cheer' && a === 'bounce') return;
    this.act = a; this.actT = 0; this.idle = false;
    if (a === 'cheer') this.burst();
  }

  /** A race was won (by a marble of this color, if given): arms up with a trophy, confetti, the winner's color on its face. */
  cheer(color?: number) { this.winner = color === undefined ? '' : '#' + color.toString(16).padStart(6, '0'); this.play('cheer'); }

  /** The start light: each beep shows the next digit (2, then 1); the green light, a happy face. */
  countdown(which: number) { this.digit = which === 0 ? 2 : which === 1 ? 1 : 0; this.countT = which >= 2 ? 0 : 1.2; if (which === 0) this.play('lean'); }

  /** A disaster began; a meteor landed at (x, z) with this reach: if close, it falls over and pops back up. */
  disaster() { this.play('duck'); }
  impact(x: number, z: number, r: number) {
    if (Math.hypot(x - this.group.position.x, z - this.group.position.z) < r + 4) { this.act = null; this.play('fall'); }
  }

  /** The player is away (true) or back (false): it sits and polishes a marble, sleepy-eyed. */
  setIdle(on: boolean) { if (on !== this.idle) { this.idle = on; if (on) this.act = null; } }

  /** Did a tap at these normalized screen coordinates hit it? */
  hit(ray: THREE.Raycaster): boolean {
    if (!this.group.visible) return false;
    // Its height and width as a box round it: easier to hit than the shapes themselves (kids' fingers).
    const P = this.group.position, k = this.group.scale.x;
    const box = new THREE.Box3(new THREE.Vector3(P.x - 1.6 * k, P.y, P.z - 1.6 * k), new THREE.Vector3(P.x + 1.6 * k, P.y + 4 * k, P.z + 1.6 * k));
    return ray.ray.intersectsBox(box);
  }

  private burst() {
    const b = this.bits;
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 2.5;
      b.set([0, 4, 0, Math.cos(a) * s, 4 + Math.random() * 4, Math.sin(a) * s], i * 6);
    }
  }

  /** `eye`: where the camera is. Marblebot turns, slowly, to face it (or what it watches), rolls where it is going, and moves. */
  update(dt: number, eye: THREE.Vector3) {
    this.t += dt;
    const G = this.group, P = G.position;
    // Rolling or popping over to its goal.
    let moving = false, scale = 1.15;
    const dx = this.goal.x - P.x, dz = this.goal.y - P.z, d = Math.hypot(dx, dz);
    if (this.popT >= 0) {
      this.popT += dt;
      if (this.popT < 0.25) scale *= 1 - this.popT / 0.25;
      else { if (d > 0.01) { P.x = this.goal.x; P.z = this.goal.y; this.liftH = this.liftGoal; } scale *= Math.min(1, (this.popT - 0.25) / 0.25); if (this.popT > 0.5) this.popT = -1; }
    } else if (d > 0.05) {
      const step = Math.min(d, SPEED * dt * Math.min(1, d / 1.5 + 0.3));
      P.x += (dx / d) * step; P.z += (dz / d) * step; moving = true;
      if (d - step < 0.06) this.play('nod');
    }
    // In a race, never between the camera and the marble it watches: if it is, it ducks out of sight until it is not.
    const W = this.racing && this.lookFor > 0 ? this.lookAt : null;
    let inWay = false;
    if (W) {
      const ex = W.x - eye.x, ey = W.y - eye.y, ez = W.z - eye.z, len2 = ex * ex + ey * ey + ez * ez;
      const u = ((P.x - eye.x) * ex + (P.y + 2.5 - eye.y) * ey + (P.z - eye.z) * ez) / Math.max(1e-6, len2);
      if (u > 0 && u < 0.95) inWay = Math.hypot(eye.x + ex * u - P.x, eye.y + ey * u - P.y - 2.5, eye.z + ez * u - P.z) < 3;
    }
    // Out of a race, never in the camera's view of the Finish (where the marbles sit after a race): after a moment there,
    // it rolls to a spot beside the Finish that is clear of the view.
    const F = this.run?.finish;
    if (!this.racing && F && this.run && this.terrain && !moving && this.popT < 0 && blocksView({ x: P.x, y: P.y + 2.5, z: P.z }, eye, F)) {
      this.blockT += dt;
      if (this.blockT > 0.6) {
        this.blockT = 0;
        const s = this.spot(this.run, this.terrain, { x: F.x, y: F.y, z: F.z, yaw: Math.atan2(eye.z - F.z, eye.x - F.x) + Math.PI / 2 }, eye);
        if (s.clear && !blocksView({ x: s.x, y: surface(this.terrain, s.x, s.z) + s.lift + 2.5, z: s.z }, eye, F)) {
          this.goal.set(s.x, s.z); this.liftGoal = s.lift;
          if (Math.hypot(s.x - P.x, s.z - P.z) > POP_FROM || !this.clearWay(this.run, s)) this.popT = 0;
          this.onMove({ x: s.x, z: s.z, r: 2 });
        }
      }
    } else this.blockT = 0;
    this.away += ((inWay ? 1 : 0) - this.away) * Math.min(1, dt * 6);
    scale *= 1 - this.away;
    G.visible = scale > 0.01;
    G.scale.setScalar(Math.max(0.001, scale));
    if (this.terrain) this.ground = surface(this.terrain, P.x, P.z);
    // The lift rises or sinks to where it is wanted (all the way, at the speed of a toy's motor).
    if (this.liftH !== this.liftGoal) {
      const step = LIFT.speed * dt;
      this.liftH = Math.abs(this.liftGoal - this.liftH) <= step ? this.liftGoal : this.liftH + Math.sign(this.liftGoal - this.liftH) * step;
    }
    this.setLift(this.liftH);

    // Facing: the way it rolls; else the camera, unless what it looks at is well behind it.
    const toCam = Math.atan2(eye.x - P.x, eye.z - P.z);
    let want = moving ? Math.atan2(dx, dz) : toCam;
    this.lookFor -= dt;
    const L = this.lookFor > 0 ? this.lookAt : null;
    let headYaw = Math.sin(this.t * 0.5) * 0.12;
    if (L && !moving) {
      const toL = Math.atan2(L.x - P.x, L.z - P.z);
      let rel = toL - toCam; rel = Math.atan2(Math.sin(rel), Math.cos(rel));
      // The head turns up to 1.1 either way; beyond that the body turns too.
      if (Math.abs(rel) > 1.1) want = toL - Math.sign(rel) * 1.1;
      let h = toL - G.rotation.y; h = Math.atan2(Math.sin(h), Math.cos(h));
      headYaw = Math.max(-1.2, Math.min(1.2, h));
    }
    let turn = want - G.rotation.y; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    G.rotation.y += turn * Math.min(1, dt * (moving ? 6 : 2.5));
    this.earth.rotation.y += dt * 0.25;

    // The move it is making, as a target pose and a face.
    const goal: Pose = { ...REST };
    let mood: Mood = 'plain', hop = 0, spin = 0, tip = 0, shake = 0;
    const idle = Math.sin(this.t * 1.7) * 0.05;
    goal.rz += idle; goal.lz -= idle;
    if (moving) { goal.lean = 0.12; goal.rx = goal.lx = Math.sin(this.t * 8) * 0.25; }
    const a = this.act, t = this.actT;
    this.glass.visible = a === 'magnify'; this.trophy.visible = a === 'cheer' && !!this.winner;
    let balls = 0;
    if (a) {
      this.actT += dt;
      const k = Math.min(1, t * 5) * Math.min(1, Math.max(0, (LENGTH[a] - t) * 4));   // in and out
      switch (a) {
        case 'wave': goal.rz = 2.3 * k + goal.rz * (1 - k); goal.frz = (0.5 + Math.sin(t * 10) * 0.35) * k; mood = 'happy'; break;
        case 'spin': spin = ease(Math.min(1, t / 1.2)) * Math.PI * 4; mood = t > 1.1 ? 'dizzy' : 'happy'; goal.rz = 1.2 * k; goal.lz = -1.2 * k; break;
        case 'salute': goal.rz = 2.1 * k; goal.frz = 1.9 * k; goal.rx = -0.4 * k; mood = 'grin'; break;
        case 'laugh': case 'joke': shake = Math.sin(t * 30) * 0.06 * k; goal.nod = Math.sin(t * 15) * 0.1 * k; goal.lx = goal.rx = -0.6 * k; goal.flz = 0.8 * k; goal.frz = -0.8 * k; mood = a === 'joke' && t < 1 ? 'grin' : 'happy'; break;
        case 'juggle': {
          goal.rx = goal.lx = -1.5 * k; goal.frx = goal.flx = (-0.9 + Math.sin(t * 9) * 0.3) * k; goal.nod = -0.25 * k;
          balls = t < 2.4 ? 2 : 1; mood = t < 2.4 ? 'wow' : 'ohno';
          this.juggle(t); break;
        }
        case 'hop': hop = Math.max(0, Math.sin(t * Math.PI * 2.2)) * 0.45; goal.rz = 0.6 * k; goal.lz = -0.6 * k; mood = 'happy'; break;
        case 'nod': goal.nod = Math.sin(t * 9) * 0.22 * k; mood = 'happy'; break;
        case 'bounce': hop = Math.sin(Math.min(1, t / 0.5) * Math.PI) * 0.18; mood = 'wow'; break;
        case 'heart': goal.rx = goal.lx = -0.9 * k; goal.rz = -0.35 * k; goal.lz = 0.35 * k; goal.frz = -1.1 * k; goal.flz = 1.1 * k; mood = 'heart'; break;
        case 'chest': goal.rx = -0.9 * k; goal.rz = -0.35 * k; goal.frz = -1.2 * k; goal.nod = 0.15 * k; mood = t < 1.6 ? 'tear' : 'heart'; break;
        case 'flex': goal.rz = 1.5 * k; goal.lz = -1.5 * k; goal.frz = 1.7 * k; goal.flz = -1.7 * k; shake = Math.sin(t * 20) * 0.02 * k; mood = 'grin'; break;
        case 'count': goal.rz = 1.9 * k; goal.frz = 0.3 * k; this.digit = Math.min(7, 1 + Math.floor(t * 4.5)); mood = t > 1.6 ? 'happy' : 'count'; break;
        case 'magnify': goal.rx = -2.1 * k; goal.rz = -0.45 * k; goal.frx = -0.5 * k; goal.lean = 0.3 * k; goal.nod = 0.25 * k; mood = t > 2.4 ? 'ohno' : 'look'; break;
        case 'dizzy': spin = ease(Math.min(1, t / 0.9)) * Math.PI * 6; tip = Math.sin(t * 7) * 0.12 * Math.min(1, Math.max(0, t - 0.9)); goal.tilt = Math.sin(t * 5) * 0.25 * k; mood = 'dizzy'; break;
        case 'cheer': goal.rz = 2.7 * k; goal.lz = -2.7 * k; goal.frz = goal.flz = 0; hop = t < 1.6 ? Math.max(0, Math.sin(t * 9)) * 0.35 : 0; mood = this.winner ? 'color' : 'happy'; break;
        case 'ask': goal.tilt = 0.35 * k; goal.rz = 1.6 * k; goal.frz = 1.4 * k; mood = t < 1.1 ? 'ask' : 'idea'; break;
        case 'peek': { const gap = Math.max(0, Math.sin(t * 2.2)) * 0.3; goal.rx = goal.lx = -2.35 * k; goal.rz = (-0.5 + gap) * k; goal.lz = (0.5 - gap) * k; goal.frx = goal.flx = -0.2 * k; mood = 'peek'; break; }
        case 'duck': goal.rz = 2.4 * k; goal.lz = -2.4 * k; goal.frz = 1.5 * k; goal.flz = -1.5 * k; goal.lean = 0.35 * k; goal.sink = 0.2 * k; mood = t < 2.2 ? 'ohno' : 'grin'; break;
        case 'fall': { const f = t < 0.3 ? t / 0.3 : t < 1.6 ? 1 : Math.max(0, 1 - (t - 1.6) / 0.4); tip = -1.45 * ease(f); goal.rz = 1.4 * f; goal.lz = -1.4 * f; mood = t < 1.6 ? 'dizzy' : 'grin'; if (t > 1.6 && t < 2) hop = Math.sin(((t - 1.6) / 0.4) * Math.PI) * 0.3; break; }
        case 'surprise': hop = Math.sin(Math.min(1, t / 0.5) * Math.PI) * 0.3; mood = 'wow'; break;
        case 'lean': goal.lean = 0.25 * k; mood = 'wow'; break;
      }
      if (this.actT >= LENGTH[a]) this.act = null;
    } else if (this.idle) {
      // Sitting (leaning low) and polishing a marble in its left hand with its right, sleepy-eyed.
      goal.sink = 0.3; goal.lean = 0.35; goal.nod = 0.3;
      goal.lx = -1.1; goal.flz = 0.9; goal.flx = -0.4;
      goal.rx = -1.0 + Math.sin(this.t * 4) * 0.12; goal.rz = -0.2 + Math.cos(this.t * 4) * 0.12; goal.frz = -0.9;
      balls = 1; mood = 'sleepy';
      const ball = this.balls[0]; ball.position.set(-0.05, 0.6, 1.0);
    }
    this.balls.forEach((b, i) => { b.visible = i < balls; });
    if (this.countT > 0) { this.countT -= dt; mood = this.digit ? 'count' : 'happy'; }

    // Blend toward the pose (quick, so taps feel snappy, but never a jump).
    const q = Math.min(1, dt * 12), p = this.pose;
    for (const key of Object.keys(p) as (keyof Pose)[]) p[key] += (goal[key] - p[key]) * q;
    this.armR.rotation.set(p.rx, 0, p.rz); this.armL.rotation.set(p.lx, 0, p.lz);
    this.foreR.rotation.set(p.frx, 0, p.frz); this.foreL.rotation.set(p.flx, 0, p.flz);
    this.upper.rotation.x = p.lean; this.upper.position.y = 0.6 - p.sink;
    this.rig.rotation.set(tip, spin + shake, 0);
    P.y = this.ground + this.liftH + hop;
    this.head.rotation.set(p.nod, headYaw, Math.sin(this.t * 1.1) * 0.05 + p.tilt);
    this.head.position.y = HEAD_Y - 0.6 + Math.sin(this.t * 2.2) * 0.02;
    // Confetti falls for a few seconds after a win.
    const C = this.confetti;
    C.visible = a === 'cheer' && t < 3;
    if (C.visible) {
      const pos = C.geometry.getAttribute('position') as THREE.BufferAttribute, b = this.bits;
      for (let i = 0; i < 90; i++) {
        const o = i * 6; b[o + 4] -= 6 * dt; b[o + 3] *= 0.98; b[o + 5] *= 0.98;
        b[o] += b[o + 3] * dt; b[o + 1] = Math.max(0.05, b[o + 1] + b[o + 4] * dt); b[o + 2] += b[o + 5] * dt;
        pos.setXYZ(i, b[o], b[o + 1], b[o + 2]);
      }
      pos.needsUpdate = true;
    }
    // The face screen: blinks now and then, mouth moving while talking.
    this.blink -= dt;
    if (this.blink < -0.12) this.blink = 2.5 + Math.random() * 3;
    this.talkT = Math.max(0, this.talkT - dt);
    const lookX = L && !moving ? Math.max(-1, Math.min(1, -headYaw * 0.6)) : Math.sin(this.t * 0.4) * 0.5;
    this.face.draw({
      mood, blink: this.blink < 0, look: lookX, digit: this.digit, color: this.winner || undefined, phase: (this.t * 1.5) % 1,
      talk: this.talkT > 0 ? Math.abs(Math.sin(this.t * 14) * Math.sin(this.t * 5.3 + 1)) : -1,
    });
  }

  /** Two marbles arcing from hand to hand above its head; the last second, one drops (it is still practicing). */
  private juggle(t: number) {
    for (let i = 0; i < 2; i++) {
      const b = this.balls[i];
      const ph = (t * 1.6 + i * 0.5) % 1, side = Math.floor(t * 1.6 + i * 0.5) % 2 ? 1 : -1;
      let x = side * (0.6 - ph * 1.2), y = 1.9 + Math.sin(ph * Math.PI) * 1.3;
      if (t > 2.4 && i === 1) { const f = t - 2.4; x = 0.7 + f * 0.4; y = Math.max(-0.45, 1.9 - f * f * 8); }
      b.position.set(x, y, 0.9);
    }
  }
}

const ease = (x: number) => x * x * (3 - 2 * x);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

/** The run's track points and pieces' room, for standSpot (worked out once per run). */
const rooms = new WeakMap<Run, { key: string; room: Room }>();
function roomOf(run: Run): Room {
  const had = rooms.get(run), key = run.ids.join(' ');
  if (had && had.key === key) return had.room;
  const track: number[] = [];
  for (let i = 0; i < run.ids.length; i++) for (const line of run.centerOf(i)) for (let k = 0; k < line.length; k += 3) track.push(line[k], line[k + 1], line[k + 2]);
  const room = { track, blobs: run.room };
  rooms.set(run, { key, room });
  return room;
}
