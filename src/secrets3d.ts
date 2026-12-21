import * as THREE from 'three';
import type { Run } from './core/run';
import type { Sim } from './core/sim';
import type { Machine, MachineEvent } from './core/machines';
import { Duck, Claw, Tornado, Jack, Dominoes, Frog, Trains } from './core/machines';
import { Trampoline } from './core/trampoline';
import { Pinball } from './core/pinball';
import { DOMINO, PINBALL, TRAMP } from './core/pieces';
import { SecretLog, oneIn, isMidnight, dominoWord, judgeScores } from './core/secrets';
import type { MachineView } from './machines3d';
import type { SecretSounds } from './secretSounds';
import { ToySecrets } from './secretsToys';
import { TrackSecrets } from './secretsTrack';
import { type Act, ease, mat, sphere, box, free, canvasTexture, cow } from './secretKit';

/*
 * The toys' secrets, played (catalog and rules: src/core/secrets.ts). Each frame this watches the mechanisms (their events
 * and their public state) and, now and then, plays a secret: a cow up the Twister, a different head out of the jack-in-the-
 * box, words on the fallen dominoes. Everything here is drawing and sound: nothing touches a marble or a mechanism, so a
 * race plays exactly as it would without it.
 */

/** What the game gives the secrets. */
export interface SecretHost {
  sound: SecretSounds;
  log: SecretLog;
  /** A secret was seen (the book records it; the first time, the game says so). */
  found(id: string): void;
  /** The player's own clock (the ghost train). */
  now(): Date;
  /** The scenery skin showing ('meadow', 'snow', 'moon', ...). */
  skin(): string;
  /** A ride photo of the marble at `at`: the game takes the picture after this frame is drawn. */
  photo(id: string, at: THREE.Vector3): void;
  /** The design of racer `racer`'s marble ('poop', 'smiley', ...). */
  design(racer: number): string;
  /** Marblebot does these moves, one after another. */
  bot(moves: string[]): void;
}


/** A plush toy for the claw's lucky grab: a teddy-ish bear in one of a few colors, or a rubber chicken. */
function plushToy(kind: number): THREE.Group {
  const g = new THREE.Group();
  if (kind === 0) {                                     // the rubber chicken
    const y = mat(0xffd84a, { roughness: 0.35 }), r = mat(0xe8452c, { roughness: 0.4 }), o = mat(0xff9a1f);
    g.add(sphere(0.16, y, 0, 0, 0, 0.8, 1.6, 0.8)); g.add(sphere(0.1, y, 0, 0.3, 0.02));
    g.add(sphere(0.05, r, 0, 0.42, 0.02, 0.6, 1, 1.2)); const beak = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.12, 8), o); beak.position.set(0, 0.3, 0.13); beak.rotation.x = Math.PI / 2; g.add(beak);
    return g;
  }
  const fur = mat([0xb07a4f, 0xff9fb8, 0x7cc6ff, 0x8fd16a][kind % 4], { roughness: 0.95 }), dark = mat(0x222222, { roughness: 0.3 });
  g.add(sphere(0.17, fur, 0, -0.05, 0, 1, 1.15, 0.9)); g.add(sphere(0.13, fur, 0, 0.22, 0));
  for (const x of [-1, 1]) { g.add(sphere(0.055, fur, x * 0.1, 0.33, 0)); g.add(sphere(0.022, dark, x * 0.045, 0.25, 0.11)); g.add(sphere(0.06, fur, x * 0.17, 0.0, 0.03)); g.add(sphere(0.065, fur, x * 0.09, -0.2, 0.05)); }
  g.add(sphere(0.03, dark, 0, 0.2, 0.13));
  return g;
}

/** Heads that can come out of the jack-in-the-box instead of the clown: about the clown's head's size (radius 0.52). */
function surpriseHead(kind: 'bot' | 'weasel' | 'creature', skin: string): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'bot') {
    // Marblebot's Earth-marble head: blue sea, green land, a dark visor with two glowing eyes.
    const tex = canvasTexture(128, 64, c => {
      c.fillStyle = '#2f7fe0'; c.fillRect(0, 0, 128, 64);
      c.fillStyle = '#3fb05a'; for (const [x, y, rx, ry] of [[20, 22, 14, 10], [60, 30, 10, 16], [95, 20, 18, 9], [100, 45, 8, 6], [35, 48, 12, 6]]) { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill(); }
      c.fillStyle = 'rgba(255,255,255,0.8)'; c.fillRect(0, 0, 128, 4); c.fillRect(0, 60, 128, 4);
    });
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.52, 28, 18), new THREE.MeshStandardMaterial({ map: tex, color: tex ? 0xffffff : 0x2f7fe0, roughness: 0.2, metalness: 0.1 })));
    const visor = sphere(0.36, mat(0x10131c, { roughness: 0.15 }), 0.3, 0.02, 0, 0.5, 0.55, 1); g.add(visor);
    for (const z of [-1, 1]) g.add(sphere(0.06, new THREE.MeshStandardMaterial({ color: 0x7ff0ff, emissive: 0x3fd8ff, emissiveIntensity: 1.5 }), 0.47, 0.06, z * 0.13));
    return g;
  }
  if (kind === 'weasel') {
    const fur = mat(0xa86a36, { roughness: 0.9 }), cream = mat(0xf3e2c4, { roughness: 0.9 }), dark = mat(0x1a1410, { roughness: 0.3 });
    g.add(sphere(0.42, fur, 0, 0, 0, 1.25, 0.95, 0.95));
    g.add(sphere(0.24, cream, 0.38, -0.1, 0, 1.1, 0.8, 0.9));
    g.add(sphere(0.07, dark, 0.65, -0.02, 0));
    for (const z of [-1, 1]) { g.add(sphere(0.07, dark, 0.38, 0.15, z * 0.2)); g.add(sphere(0.12, fur, -0.05, 0.38, z * 0.25, 0.7, 1, 0.5)); g.add(sphere(0.07, mat(0xf2a7b0), -0.03, 0.38, z * 0.27, 0.5, 0.8, 0.3)); }
    return g;
  }
  // The scene's rare creature, as a head: its fur color and eyes.
  const look: Record<string, [number, number]> = { meadow: [0x5a3a22, 0xffb02e], snow: [0xf4f4f6, 0x4fb0ff], moon: [0x7be05a, 0x101010], jupiter: [0xd9a066, 0xd2382a], desert: [0x6f7b55, 0xff4a2a], candy: [0xb8743a, 0xffffff] };
  const [fur, eye] = look[skin] ?? look.meadow;
  g.add(sphere(0.52, mat(fur, { roughness: 0.95 }), 0, 0, 0));
  if (skin === 'moon') { for (const z of [-1, 1]) g.add(sphere(0.16, mat(0x101010, { roughness: 0.1 }), 0.42, 0.1, z * 0.2, 0.6, 1.2, 1)); return g; }
  if (skin === 'jupiter') { g.add(sphere(0.2, mat(0xffffff), 0.42, 0.1, 0, 0.6, 1, 1)); g.add(sphere(0.12, mat(eye), 0.5, 0.1, 0, 0.6, 1, 1)); return g; }
  if (skin === 'candy') {                          // the gingerbread man: icing eyes, smile and buttons
    for (const z of [-1, 1]) g.add(sphere(0.06, mat(eye), 0.49, 0.12, z * 0.16));
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.03, 8, 16, Math.PI), mat(eye)); smile.position.set(0.48, -0.08, 0); smile.rotation.set(0, Math.PI / 2, Math.PI); g.add(smile);
    return g;
  }
  g.add(sphere(0.3, mat(new THREE.Color(fur).multiplyScalar(0.8).getHex(), { roughness: 0.9 }), 0.25, 0.12, 0, 0.9, 0.35, 1.4));    // brow ridge
  for (const z of [-1, 1]) g.add(sphere(0.07, new THREE.MeshStandardMaterial({ color: eye, emissive: eye, emissiveIntensity: 0.4 }), 0.47, 0.04, z * 0.17));
  g.add(sphere(0.12, mat(0x2a2020), 0.5, -0.1, 0, 0.6, 0.6, 1));
  return g;
}

/** A judge: a round body in a jacket, a head, holding up a white card with a score. */
function judge(score: number, coat: number): THREE.Group {
  const g = new THREE.Group(), skin = mat(0xf1c9a0);
  g.add(sphere(0.32, mat(coat), 0, 0.42, 0, 1, 1.3, 0.85)); g.add(sphere(0.22, skin, 0, 1.0, 0));
  for (const z of [-1, 1]) g.add(sphere(0.035, mat(0x111111), 0.19, 1.05, z * 0.08));
  const tex = canvasTexture(128, 96, c => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, 128, 96); c.strokeStyle = '#1b2238'; c.lineWidth = 6; c.strokeRect(3, 3, 122, 90);
    c.fillStyle = score >= 10 ? '#d4261c' : '#1b2238'; c.font = 'bold 64px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(score >= 10 ? '10' : score.toFixed(1), 64, 52);
  });
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.45), new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide }));
  card.position.set(0.3, 1.55, 0); card.rotation.y = Math.PI / 2; g.add(card);
  for (const z of [-1, 1]) { const arm = box(0.08, 0.5, 0.08, mat(coat), 0.22, 1.15, z * 0.18); arm.rotation.x = z * 0.15; g.add(arm); }
  return g;
}

/** One letter for a fallen domino's face, as a see-through decal. */
function letterDecal(ch: string): THREE.Mesh {
  const tex = canvasTexture(64, 64, c => { c.fillStyle = '#fffdf4'; c.beginPath(); c.roundRect(2, 2, 60, 60, 10); c.fill(); c.fillStyle = '#d4261c'; c.font = 'bold 50px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ch, 32, 35); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(DOMINO.wide * 0.86, DOMINO.wide * 0.86), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, color: tex ? 0xffffff : 0x1b2238 }));
  m.renderOrder = 4; return m;
}

/** Music notes floating up from a point, for the duck's song. */
function notes(at: THREE.Vector3, secs: number): { group: THREE.Group; act: Act } {
  const group = new THREE.Group(), tex = canvasTexture(64, 64, c => { c.font = 'bold 54px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 6; c.strokeStyle = '#1b2238'; c.strokeText('♪', 32, 34); c.fillStyle = '#ffffff'; c.fillText('♪', 32, 34); });
  const ms: THREE.Sprite[] = [];
  for (let k = 0; k < 5; k++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: [0xff4f9a, 0x2ec4ff, 0xffd23f, 0x3ddc84, 0xff8a1f][k], transparent: true, depthWrite: false })); s.scale.setScalar(0.7); group.add(s); ms.push(s); }
  let t = 0;
  return {
    group, act: {
      update(dt) {
        t += dt;
        ms.forEach((s, k) => { const u = ((t + k * secs / 5) % 1.6) / 1.6; s.position.set(at.x + Math.sin(u * 6 + k) * 0.4, at.y + 0.8 + u * 1.8, at.z + Math.cos(u * 5 + k) * 0.3); s.material.opacity = t < secs ? Math.sin(Math.PI * u) : Math.max(0, 1 - (t - secs) * 2) * Math.sin(Math.PI * u); });
        return t < secs + 0.5;
      },
    },
  };
}

/** Per-mechanism memory that lasts while the run is unchanged. */
interface PieceState {
  wind?: number;                                  // the Twister's wind last frame
  toy?: THREE.Object3D | null;                    // the claw's lucky toy, while it holds one
  head?: { alt: THREE.Group; hidden: THREE.Object3D } | null;     // the jack's surprise head, while out
  bumps?: { k: number; t: number }[]; extraUntil?: number; sign?: { mesh: THREE.Mesh; draw(): void; shown: string };
  word?: { text: string; decals: (THREE.Mesh | null)[]; round: number; shown: boolean };
  fly?: number;                                   // seconds until the frog's next fly
  busy?: boolean;
  ghost?: Map<THREE.Mesh, THREE.Material | THREE.Material[]>;
  taps?: number[]; tiltUntil?: number;
  lap?: number; gold?: Map<THREE.Mesh, THREE.Material | THREE.Material[]>;      // the trains: laps seen, and the engines' own materials while gold            // pinball: recent taps, and TILT on the back glass      // the trains' own materials while they are a ghost train
}

export class SecretsView {
  readonly group = new THREE.Group();
  private acts: { act: Act; obj?: THREE.Object3D }[] = [];
  private machines: Machine[] = [];
  private ground: (x: number, z: number) => number = () => 0;
  private views: readonly MachineView[] = [];
  private state = new Map<Machine, PieceState>();
  private clock = 0;
  /** The swept samples of each Big drop, [from, to], for the ride photo. */
  private drops: { piece: number; a: number; b: number; snapped: boolean }[] = [];
  private ghostMat: THREE.MeshStandardMaterial | null = null;
  private goldMat: THREE.MeshStandardMaterial | null = null;

  /** `rnd`: the chances' dice (a test or a picture script sets one that always comes up). */
  private toys: ToySecrets;
  private track: TrackSecrets;
  private botTaps: number[] = [];
  constructor(private host: SecretHost, public rnd: () => number = Math.random) {
    this.toys = new ToySecrets(host, () => this.rnd(), (act, obj) => this.play(act, obj));
    this.track = new TrackSecrets(host, () => this.rnd(), (act, obj) => this.play(act, obj));
    this.group.add(this.toys.group, this.track.group);
  }

  /** Marblebot was tapped: true if that made a secret happen (ten quick taps). */
  botTapped() { return this.track.botTapped(this.botTaps); }

  /** The run and its mechanisms were rebuilt (after View.setMachines): drop what belonged to the old ones. */
  setRun(run: Run, machines: Machine[], views: readonly MachineView[]) {
    for (const [, s] of this.state) { if (s.toy) { s.toy.parent?.remove(s.toy); free(s.toy); } if (s.sign) { this.group.remove(s.sign.mesh); free(s.sign.mesh); } for (const d of s.word?.decals ?? []) if (d) { this.group.remove(d); free(d); } }
    for (const a of this.acts) a.act.done?.();
    for (const a of this.acts) if (a.obj) { this.group.remove(a.obj); free(a.obj); }
    this.acts = []; this.state.clear();
    this.toys.setRun(run, machines, views);
    this.track.setRun(run, machines, views);
    this.machines = machines; this.views = views; this.ground = (x, z) => run.terrain.height(x, z);
    this.drops = [];
    const sw = run.swept;
    run.ids.forEach((id, ix) => {
      if (id !== 'drop') return;
      let a = -1, b = -1;
      for (let i = 0; i < sw.n; i++) if (sw.piece[i] === ix) { if (a < 0) a = i; b = i; }
      if (a >= 0) this.drops.push({ piece: ix, a, b, snapped: false });
    });
  }

  /** A new race: ride photos may be taken again. */
  newRace() { for (const d of this.drops) d.snapped = false; this.toys.newRace(); this.track.newRace(); }

  /** A piece was tapped (its index in the run): some toys answer. */
  tap(piece: number, sim: Sim) {
    const m = this.machines.find(x => x.piece === piece);
    if (m instanceof Pinball) {
      const s = this.of(m), now = this.clock;
      s.taps = (s.taps ?? []).filter(t => t > now - 1.2); s.taps.push(now);
      if (s.taps.length >= 2) { s.taps = []; s.tiltUntil = now + 2.5; this.host.sound.tilt(); this.host.found('pinball-tilt'); }
      return;
    }
    this.toys.tap(piece, sim);
  }

  private of(m: Machine): PieceState { let s = this.state.get(m); if (!s) { s = {}; this.state.set(m, s); } return s; }
  private viewOf(m: Machine) { const i = this.machines.indexOf(m); return i >= 0 ? this.views[i] : undefined; }
  private play(act: Act, obj?: THREE.Object3D) { if (obj) this.group.add(obj); this.acts.push({ act, obj }); }

  /** What the mechanisms did this frame (before the game clears them). */
  hear(events: MachineEvent[], sim: Sim) {
    for (const e of events) {
      const m = this.machines.find(x => x.piece === e.piece);
      if (!m) continue;
      this.toys.hear(e, m, sim);
      this.track.hear(e, m, sim);
      if (m instanceof Duck && e.type === 'quack' && m.phase === 'out' && m.riders >= Duck.LOAD) this.duckSong(m);
      else if (m instanceof Claw) this.claw(m, e.type);
      else if (m instanceof Jack && e.type === 'pop' && oneIn(15, this.rnd)) this.jackHead(m);
      else if (m instanceof Jack && e.type === 'lid') this.jackBack(m);
      else if (m instanceof Trampoline && e.type === 'boing' && e.which === TRAMP.bounces && oneIn(5, this.rnd)) this.judges(m);
      else if (m instanceof Pinball && e.type === 'bumper') this.bumper(m, e.which ?? 0);
      else if (m instanceof Dominoes && e.type === 'release' && m.phase === 'open') this.dominoesDone(m);
    }
  }

  /** Every frame, after the physics: secrets that watch state rather than events, and the acts playing. */
  update(dt: number, sim: Sim) {
    this.clock += dt;
    for (const m of this.machines) {
      if (m instanceof Tornado) this.twister(m);
      else if (m instanceof Frog) this.frog(m, dt);
      else if (m instanceof Pinball) this.backGlass(m);
      else if (m instanceof Dominoes) this.dominoWord(m);
      else if (m instanceof Claw) this.clawToy(m);
      else if (m instanceof Trains) { this.ghostTrain(m); this.goldEngine(m); }
    }
    this.ridePhoto(sim);
    this.toys.update(dt, sim);
    this.track.watch(sim);
    this.track.update(dt, sim);
    this.acts = this.acts.filter(a => {
      if (a.act.update(dt)) return true;
      a.act.done?.();
      if (a.obj) { this.group.remove(a.obj); free(a.obj); }
      return false;
    });
  }

  // ---- The duck's song: a full duck (three aboard) quacks "Row, Row, Row Your Boat" as it sets off.
  private duckSong(d: Duck) {
    this.host.sound.duckSong(); this.host.found('duck-tune');
    const p = d.pivot(), n = notes(new THREE.Vector3(p.x, p.y, p.z), 2.6); this.play(n.act, n.group);
  }

  // ---- The claw's lucky grab: about one grab in 20, a toy from the pit comes up hooked on a finger too.
  private claw(c: Claw, type: string) {
    const s = this.of(c);
    if (type === 'grab' && !s.toy && oneIn(20, this.rnd)) {
      s.toy = plushToy(Math.floor(this.rnd() * 5)); s.toy.scale.setScalar(1.1); this.group.add(s.toy);
    } else if (type === 'prize' && s.toy) {
      const toy = s.toy; s.toy = null; this.group.remove(toy);
      this.host.sound.lucky(); this.host.found('claw-toy');
      const y0 = toy.position.y; let t = 0;
      this.play({ update: dt => { t += dt; toy.position.y = y0 - 4 * t * t; toy.rotation.y += dt * 4; toy.scale.setScalar(1.1 * Math.max(0, 1 - Math.max(0, t - 0.5) * 2)); return t < 1; } }, toy);
    } else if (type === 'slip' && s.toy) {
      const toy = s.toy; s.toy = null; this.group.remove(toy);
      const y0 = toy.position.y; let t = 0;
      this.play({ update: dt => { t += dt; toy.position.y = y0 - 4 * t * t; toy.rotation.z += dt * 5; toy.scale.setScalar(1.1 * Math.max(0, 1 - Math.max(0, t - 0.4) * 2.5)); return t < 0.8; } }, toy);
    }
  }
  /** The toy rides along under the claw's head, beside the marble. */
  private clawToy(c: Claw) {
    const toy = this.state.get(c)?.toy; if (!toy) return;
    toy.position.set(c.head.x + 0.12, c.head.y - 0.62, c.head.z + 0.1);
    toy.rotation.z = 0.25 * Math.sin(this.clock * 3);
  }

  // ---- The Twister's cow: when the wind gets up, now and then (1 in 10) a cow goes round and up, mooing, and is set down.
  private twister(t: Tornado) {
    const s = this.of(t), was = s.wind ?? 0; s.wind = t.wind;
    if (!(was < 0.6 && t.wind >= 0.6) || s.busy || !oneIn(10, this.rnd)) return;
    s.busy = true;
    const c = t.spec.c, high = t.spec.high, cw = cow(), spin = new THREE.Group(); spin.add(cw); cw.scale.setScalar(1.1);
    spin.position.set(c.x, c.y, c.z);
    const out = 3 + t.spec.radius, a = this.rnd() * Math.PI * 2, land = { a, y: this.ground(c.x + Math.cos(a) * out, c.z + Math.sin(a) * out) - c.y };
    let k = 0, mooed = false;
    this.host.sound.moo();
    this.play({
      update: dt => {
        k += dt;
        const up = 5, hold = 1.5, down = 3;
        if (k < up) { const u = ease(k / up); cw.position.set(Math.cos(k * 3) * (1.2 + u * 1.5), -0.5 + u * high, Math.sin(k * 3) * (1.2 + u * 1.5)); cw.rotation.set(k * 2, k * 3, k * 1.3); }
        else if (k < up + hold) { const a = k * 3; cw.position.set(Math.cos(a) * 2.7, high, Math.sin(a) * 2.7); cw.rotation.set(k * 2, k * 3, k * 1.3); if (!mooed) { mooed = true; this.host.sound.moo(); this.host.found('twister-cow'); } }
        else {
          const u = ease((k - up - hold) / down), a0 = (up + hold) * 3;
          const x0 = Math.cos(a0) * 2.7, z0 = Math.sin(a0) * 2.7, x1 = Math.cos(land.a) * out, z1 = Math.sin(land.a) * out;
          cw.position.set(x0 + (x1 - x0) * u, high + (land.y - high) * u + 0.2 * Math.sin(u * Math.PI), z0 + (z1 - z0) * u);
          cw.rotation.set(cw.rotation.x * (1 - u), -land.a + Math.PI / 2, cw.rotation.z * (1 - u));
        }
        if (k > up + hold + down + 2.5) cw.scale.setScalar(1.1 * Math.max(0, 1 - (k - up - hold - down - 2.5) * 2));
        return k < up + hold + down + 3;
      },
      done: () => { s.busy = false; },
    }, spin);
  }

  // ---- The jack-in-the-box's surprise head (1 in 15 pops): Marblebot, a weasel, or the land's rare creature.
  private jackHead(j: Jack) {
    const head = this.viewOf(j)?.parts?.head; if (!head || !head.parent) return;
    const s = this.of(j); if (s.head) return;
    const kinds = ['bot', 'weasel', 'creature'] as const, kind = kinds[Math.floor(this.rnd() * 3)];
    const alt = surpriseHead(kind, this.host.skin()); alt.position.copy(head.position); alt.rotation.copy(head.rotation);
    head.parent.add(alt); head.visible = false;
    s.head = { alt, hidden: head };
    this.host.sound.surprise(kind); this.host.found('jack-head');
  }
  private jackBack(j: Jack) {
    const s = this.state.get(j); if (!s?.head) return;
    s.head.hidden.visible = true; s.head.alt.parent?.remove(s.head.alt); free(s.head.alt); s.head = null;
  }

  // ---- The trampoline's judges (1 throw in 5): three pop up beside it with score cards; three 10s get applause.
  private judges(t: Trampoline) {
    const c = t.spec.mat, yaw = t.spec.yaw, scores = judgeScores(this.rnd), g = new THREE.Group();
    const side = { x: -Math.sin(yaw), z: Math.cos(yaw) }, at = TRAMP.r + 1.6;
    const x = c.x + side.x * at, z = c.z + side.z * at, top = c.y - TRAMP.stroke - 0.6, floor = this.ground(x, z) - top;
    g.position.set(x, top, z); g.rotation.y = -yaw - Math.PI / 2;
    // A judges' bench beside the net, on legs down to the ground if the trampoline stands high.
    const bench = box(0.9, 0.1, 3, mat(0xc8925a), 0, -0.05, 0); g.add(bench);
    if (floor < -0.2) for (const bz of [-1.3, 1.3]) for (const bx of [-0.35, 0.35]) g.add(box(0.08, -floor, 0.08, mat(0x9a6a44), bx, floor / 2, bz));
    const js = scores.map((n, k) => { const j = judge(n, [0x2f4f9a, 0x9a2f4f, 0x2f7a4f][k]); j.position.z = (k - 1) * 0.9; g.add(j); return j; });
    this.host.sound.popUp(); this.host.found('tramp-judges');
    let k = 0, clapped = false;
    this.play({
      update: dt => {
        k += dt;
        js.forEach((j, i) => { const u = k - i * 0.12; j.scale.setScalar(u < 0.3 ? ease(u / 0.3) : u > 3.2 ? Math.max(0, 1 - (u - 3.2) * 3) : 1); j.visible = u > 0; j.position.y = 0.06 * Math.abs(Math.sin(u * 6)) * (u < 1.5 ? 1 : 0); });
        if (!clapped && k > 0.6 && scores.every(n => n >= 10)) { clapped = true; this.host.sound.applause(); }
        return k < 3.8;
      },
    }, g);
  }

  // ---- Pinball: all three bumpers within a moment of each other light EXTRA BALL; the back glass keeps a high score.
  private bumper(p: Pinball, k: number) {
    const s = this.of(p), now = this.clock;
    s.bumps = (s.bumps ?? []).filter(b => now - b.t < 2.5 && b.k !== k); s.bumps.push({ k, t: now });
    if (s.bumps.length >= PINBALL.at.length && now > (s.extraUntil ?? -1) + 1) {
      s.extraUntil = now + 2.5; s.bumps = [];
      this.host.sound.extraBall(); this.host.found('pinball-extra');
    }
  }
  private backGlass(p: Pinball) {
    const s = this.of(p), log = this.host.log;
    if (!s.sign) {
      const c = typeof document !== 'undefined' ? document.createElement('canvas') : null;
      if (!c) return;
      c.width = 256; c.height = 128;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.6, roughness: 0.4, side: THREE.DoubleSide }));
      // Standing at the top of the table, facing down it.
      const top = p.world(-0.3, 0.9, 0); mesh.position.set(top.x, top.y + 0.4, top.z); mesh.rotation.y = -p.spec.yaw + Math.PI / 2;
      const frame = box(2.6, 1.4, 0.08, mat(0x1b2238, { roughness: 0.3 }), 0, 0, -0.05); mesh.add(frame);
      this.group.add(mesh);
      const sign = { mesh, shown: '', draw: () => {
        const g = c.getContext('2d'); if (!g) return;
        const extra = this.clock < (s.extraUntil ?? -1), flash = Math.floor(this.clock * 8) % 2 === 0, tilt = this.clock < (s.tiltUntil ?? -1);
        const key = `${p.score}|${log.best('pinball')}|${extra}|${tilt}|${(extra || tilt) && flash}`; if (key === sign.shown) return; sign.shown = key;
        const bg = g.createLinearGradient(0, 0, 0, 128); bg.addColorStop(0, '#2a1a6e'); bg.addColorStop(1, '#0f2f7a'); g.fillStyle = bg; g.fillRect(0, 0, 256, 128);
        g.textAlign = 'center'; g.textBaseline = 'middle';
        if (tilt) { g.fillStyle = flash ? '#ff3b30' : '#ffd23f'; g.font = 'bold 64px sans-serif'; g.fillText('TILT', 128, 66); }
        else if (extra) { g.fillStyle = flash ? '#ffd23f' : '#ff4f8b'; g.font = 'bold 40px sans-serif'; g.fillText('EXTRA BALL', 128, 64); }
        else {
          g.fillStyle = '#ffd23f'; g.font = 'bold 22px sans-serif'; g.fillText('MARBLEBOT 3000', 128, 24);
          g.fillStyle = '#ffffff'; g.font = 'bold 34px monospace'; g.fillText(String(p.score).padStart(6, '0'), 128, 66);
          g.fillStyle = '#7fe0ff'; g.font = 'bold 20px monospace'; g.fillText(`HIGH ${String(log.best('pinball')).padStart(6, '0')}`, 128, 104);
        }
        tex.needsUpdate = true;
      } };
      s.sign = sign;
    }
    // A new high score: once a table's score passes the best (and there was one to beat), a little tune.
    const before = log.best('pinball');
    if (p.score > before && log.beat('pinball', p.score) && before > 0 && !s.busy) { s.busy = true; this.host.sound.highScore(); }
    s.sign.draw();
  }

  // ---- Domino words: letters on the dominoes' backs show once they have fallen, spelling a word (a new one every three falls).
  private dominoWord(d: Dominoes) {
    const s = this.of(d), n = d.tiles.length;
    if (!s.word) {
      const round = this.host.log.bump('domino-falls') - 1, text = dominoWord(round, n), from = Math.floor((n - text.length) / 2);
      s.word = { text, round, shown: false, decals: Array.from({ length: n }, (_, k) => { const ch = text[k - from]; if (!ch || ch === ' ') return null; const m = letterDecal(ch); this.group.add(m); return m; }) };
    }
    const w = s.word, q = new THREE.Quaternion(), up = new THREE.Vector3(), nx = new THREE.Vector3(), right = new THREE.Vector3(), upL = new THREE.Vector3(), basis = new THREE.Matrix4();
    let all = true, any = false;
    d.tiles.forEach((b, k) => {
      const decal = w.decals[k]; if (!decal) return;
      const r = b.rotation(), p = b.translation(); q.set(r.x, r.y, r.z, r.w);
      up.set(0, 1, 0).applyQuaternion(q);                     // the tile's top
      const lean = Math.acos(Math.max(-1, Math.min(1, up.y)));
      nx.set(1, 0, 0).applyQuaternion(q); const face = nx.y >= 0 ? 1 : -1; nx.multiplyScalar(face);       // the face looking up
      const op = Math.max(0, Math.min(1, (lean - 0.6) / 0.4));
      (decal.material as THREE.MeshBasicMaterial).opacity = op; decal.visible = op > 0;
      if (op < 1) all = false; if (op > 0) any = true;
      // Read along the row: the letter's right is the tile's top, its up is across, so the word reads first to last.
      right.copy(up); upL.crossVectors(nx, right);
      basis.makeBasis(right, upL, nx); decal.quaternion.setFromRotationMatrix(basis);
      decal.position.set(p.x, p.y, p.z).addScaledVector(nx, DOMINO.thick / 2 + 0.006).addScaledVector(up, DOMINO.high * 0.18);
    });
    if (all && any && !s.word.shown) { s.word.shown = true; this.host.sound.tada(); this.host.found('dominoes-word'); }
  }
  /** The dominoes are standing again: the next fall may spell a new word. */
  private dominoesDone(d: Dominoes) {
    const s = this.state.get(d); if (!s?.word) return;
    // Spent once they are stood up again: wait until no letter shows, then make the next word.
    const w = s.word; let t = 0;
    this.play({ update: dt => { t += dt; return t < 1 || w.decals.some(m => m?.visible); }, done: () => { if (s.word !== w) return; for (const m of w.decals) if (m) { this.group.remove(m); free(m); } s.word = undefined; } });
  }

  // ---- The frog's fly: while it waits for marbles, every half minute or so a fly comes buzzing and the tongue gets it.
  private frog(f: Frog, dt: number) {
    const s = this.of(f);
    if (s.fly === undefined) s.fly = 15 + this.rnd() * 30;
    if (f.phase !== 'wait' || s.busy) return;
    s.fly -= dt; if (s.fly > 0) return;
    s.fly = 25 + this.rnd() * 40; s.busy = true;
    const c = f.spec.c, yaw = -f.spec.yaw + f.turn, g = new THREE.Group(); g.position.set(c.x, c.y + f.lift, c.z); g.rotation.y = yaw;
    const fly = new THREE.Group(), wingM = new THREE.MeshStandardMaterial({ color: 0xdfefff, transparent: true, opacity: 0.6, side: THREE.DoubleSide });
    fly.add(sphere(0.06, mat(0x15151a, { roughness: 0.3 }), 0, 0, 0, 1.4, 1, 1));
    const wings = [-1, 1].map(z => { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.06), wingM); w.position.set(0, 0.04, z * 0.05); w.rotation.x = Math.PI / 2; fly.add(w); return w; });
    g.add(fly);
    // The mouth is at the front of the jaw (local -X), a little above the pad.
    const mouth = new THREE.Vector3(-FROG_MOUTH.x, FROG_MOUTH.y, 0);
    const tongue = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1, 10), mat(0xff6f8f, { roughness: 0.35 })); tongue.visible = false; g.add(tongue);
    const tip = sphere(0.09, mat(0xff6f8f, { roughness: 0.35 })); tip.visible = false; g.add(tip);
    this.host.sound.buzz(2.6);
    let t = 0, snapped = false;
    const flyAt = (u: number) => new THREE.Vector3(mouth.x - 1.2 - 0.6 * Math.sin(u * 2.1), mouth.y + 0.7 + 0.35 * Math.sin(u * 3.7), 0.8 * Math.sin(u * 2.9));
    this.play({
      update: dt2 => {
        t += dt2;
        wings.forEach((w, k) => { w.rotation.z = (k ? 1 : -1) * 0.6 * Math.sin(t * 90); });
        const target = flyAt(Math.min(t, 2.6));
        if (t < 2.6) fly.position.copy(target);
        else {
          const u = (t - 2.6) / 0.35, out = u < 0.5 ? u * 2 : 2 - u * 2;           // the tongue shoots out and back
          if (!snapped) { snapped = true; this.host.sound.tongue(); }
          const end = mouth.clone().lerp(target, Math.max(0, out));
          tongue.visible = tip.visible = out > 0.02;
          tongue.position.copy(mouth).add(end).multiplyScalar(0.5); tongue.scale.set(1, Math.max(0.01, mouth.distanceTo(end)), 1);
          tongue.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(mouth).normalize());
          tip.position.copy(end);
          if (u >= 0.5) fly.position.copy(end); else fly.position.copy(target);
          fly.visible = u < 0.95;
        }
        return t < 3.1;
      },
      done: () => { s.busy = false; if (snapped) this.host.found('frog-fly'); },
    }, g);
  }

  // ---- The ghost train: from midnight to a quarter past, by the player's own clock, the trains run as glowing ghosts.
  private ghostTrain(tr: Trains) {
    const on = isMidnight(this.host.now()), s = this.of(tr), view = this.viewOf(tr);
    if (!view) return;
    if (on && !s.ghost) {
      this.ghostMat ??= new THREE.MeshStandardMaterial({ color: 0xbff6ff, emissive: 0x6fe8ff, emissiveIntensity: 0.9, transparent: true, opacity: 0.45, depthWrite: false, roughness: 0.2 });
      s.ghost = new Map();
      // Only the trains themselves (engines and cars), not the stations: the meshes that move.
      for (const v of view.vehicles ?? []) v.obj.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { s.ghost!.set(m, m.material); m.material = this.ghostMat!; } });
      if (s.ghost.size) { this.host.sound.ghostWhistle(); this.host.found('ghost-train'); }
    } else if (!on && s.ghost) {
      for (const [m, was] of s.ghost) m.material = was;
      s.ghost = undefined;
    }
    if (s.ghost && this.ghostMat) this.ghostMat.opacity = 0.35 + 0.12 * Math.sin(this.clock * 3);
  }

  // ---- The gold engine: every 100th lap (counted for good, across runs), the engines turn gold for that lap.
  private goldEngine(tr: Trains) {
    const s = this.of(tr), view = this.viewOf(tr), lap = Math.floor(tr.tau / tr.period);
    if (!view || s.ghost) return;
    if (s.lap === undefined) { s.lap = lap; return; }
    if (lap === s.lap) return;
    s.lap = lap;
    if (s.gold) { for (const [m, was] of s.gold) m.material = was; s.gold = undefined; }
    if (this.host.log.add('train-laps', 1) % 100 !== 0) return;
    this.goldMat ??= new THREE.MeshStandardMaterial({ color: 0xffcc33, metalness: 0.9, roughness: 0.2, emissive: 0x3a2800 });
    s.gold = new Map();
    (view.vehicles ?? []).filter((_, k) => k % 2 === 0).forEach(v => v.obj.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { s.gold!.set(m, m.material); m.material = this.goldMat!; } }));
    if (s.gold.size) { this.host.sound.lucky(); this.host.found('gold-engine'); }
  }

  // ---- Ride photos: a marble going down a Big drop, in one race in four, has its picture taken halfway down.
  private ridePhoto(sim: Sim) {
    if (!this.drops.length) return;
    for (const d of this.drops) {
      if (d.snapped) continue;
      const mid = (d.a + d.b) / 2;
      const m = sim.marbles.find(x => x.racer >= 0 && x.at >= mid && x.at <= d.b);
      if (!m) continue;
      d.snapped = true;
      if (!oneIn(4, this.rnd)) continue;
      const p = m.body.translation();
      this.host.sound.shutter(); this.host.photo('drop-photo', new THREE.Vector3(p.x, p.y, p.z));
    }
  }
}

/** Where the frog's mouth is in its own frame (front of the jaw, -X; up from the pad). */
const FROG_MOUTH = { x: 1.6, y: 0.75 };
