import * as THREE from 'three';
import type { Run } from './core/run';
import type { Sim, Marble } from './core/sim';
import type { Machine, MachineEvent } from './core/machines';
import { Duck, Claw, Gumball, Toilet, Drums, Frog, Volcano, Well, Susan, Pileup, Pegs, Tornado, Jack, Rocket, Trebuchet, Wheel, Gondola } from './core/machines';
import { Hole } from './core/hole';
import { Trampoline } from './core/trampoline';
import { rare, RARE, isNight, burst } from './core/secrets';
import { DESIGNS } from './core/marbles';
import type { MachineView } from './machines3d';
import { type Act, ease, mat, sphere, box, free, popSign, wordSprite, glowTexture } from './secretKit';
import type { SecretHost } from './secrets3d';

/*
 * The rest of the toys' secrets (batch 2; the first ones are in src/secrets3d.ts, which owns this). The same rules: they
 * watch the mechanisms' events and public state and only draw and play sounds, so a race runs exactly as it would without
 * them. Taps come from the game when a piece is tapped (it is chosen as well, as any tap chooses it).
 */

type V3 = { x: number; y: number; z: number };
const V = (p: V3, dy = 0) => new THREE.Vector3(p.x, p.y + dy, p.z);
const near = (m: Marble, c: V3, r: number, dy = 1.5) => { const p = m.body.translation(); return Math.hypot(p.x - c.x, p.z - c.z) < r && Math.abs(p.y - c.y) < dy; };
const FACES = new Set(DESIGNS.filter(d => d.group === 'faces').map(d => d.id));

/** A toy person (a crossing guard, an astronaut, a passenger): a body, a head and two arms; `arm` is the waving one. */
function person(coat: number, skin = 0xf2c7a0, hat?: number): { g: THREE.Group; arm: THREE.Object3D } {
  const g = new THREE.Group();
  g.add(box(0.36, 0.55, 0.26, mat(coat), 0, 0.45, 0));
  g.add(box(0.14, 0.2, 0.14, mat(0x334155), -0.09, 0.1, 0), box(0.14, 0.2, 0.14, mat(0x334155), 0.09, 0.1, 0));
  g.add(sphere(0.19, mat(skin), 0, 0.92, 0));
  for (const x of [-0.07, 0.07]) g.add(sphere(0.03, mat(0x111111), x, 0.95, 0.17));
  if (hat !== undefined) g.add(box(0.42, 0.08, 0.42, mat(hat), 0, 1.08, 0), box(0.3, 0.12, 0.3, mat(hat), 0, 1.15, 0));
  g.add(box(0.1, 0.42, 0.1, mat(coat), -0.24, 0.48, 0));
  const arm = new THREE.Group(); arm.position.set(0.23, 0.68, 0); arm.add(box(0.1, 0.42, 0.1, mat(coat), 0, -0.2, 0)); g.add(arm);
  return { g, arm };
}

/** The game's per-piece memory for these secrets, while the run is unchanged. */
interface ToyState {
  times?: number[];          // recent events, for "several at once"
  busy?: boolean; until?: number;
  prop?: THREE.Object3D | null;
  was?: string | number | boolean;
  extra?: THREE.Object3D | null;
  count?: number;
  done?: boolean;            // once this race
}

export class ToySecrets {
  readonly group = new THREE.Group();
  private machines: Machine[] = [];
  private views: readonly MachineView[] = [];
  private st = new Map<Machine, ToyState>();
  private mids: THREE.Vector3[] = [];
  private ground: (x: number, z: number) => number = () => 0;
  private clock = 0;
  private racing = 0;
  private wormhole: { a: V3; b: V3; sprites: THREE.Sprite[] } | null = null;

  constructor(private host: SecretHost, private rnd: () => number, private play: (act: Act, obj?: THREE.Object3D) => void) {}

  setRun(run: Run, machines: Machine[], views: readonly MachineView[]) {
    for (const [, s] of this.st) for (const o of [s.prop, s.extra]) if (o) { o.parent?.remove(o); free(o); }
    for (const o of [...this.group.children]) { this.group.remove(o); free(o); }
    this.st.clear(); this.luck.clear(); this.machines = machines; this.views = views; this.wormhole = null;
    this.ground = (x, z) => run.terrain.height(x, z);
    const P = run.swept.P;
    this.mids = run.placements.map(pl => { const k = Math.round((pl.from + pl.to) / 2); return new THREE.Vector3(P[3 * k], P[3 * k + 1], P[3 * k + 2]); });
    // Two black holes in one run: a shimmer between them, always there (a wormhole).
    const holes = machines.filter((m): m is Hole => m instanceof Hole);
    if (holes.length >= 2) {
      const a = holes[0].spec.c, b = holes[1].spec.c, sprites: THREE.Sprite[] = [];
      for (let k = 0; k < 24; k++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: [0xb18cff, 0x7fe0ff, 0xffffff][k % 3], transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending })); s.scale.setScalar(0.18); this.group.add(s); sprites.push(s); }
      this.wormhole = { a, b, sprites };
    }
  }

  newRace() { for (const [, s] of this.st) s.done = false; this.luck.clear(); }

  /** Secrets that are a look rather than a moment (a nightcap, an alien aboard): each comes up for a whole race, rarely. */
  private luck = new Map<string, boolean>();
  private lucky(key: string) { let v = this.luck.get(key); if (v === undefined) { v = rare(this.rnd); this.luck.set(key, v); } return v; }
  private of(m: Machine): ToyState { let s = this.st.get(m); if (!s) { s = {}; this.st.set(m, s); } return s; }
  private viewOf(m: Machine) { const i = this.machines.indexOf(m); return i >= 0 ? this.views[i] : undefined; }
  private sign(at: THREE.Vector3, text: string, secs?: number, fg?: string, bg?: string | null, h?: number) { const s = popSign(at, text, secs, fg, bg, h); this.play(s.act, s.obj); }
  private found(id: string) { this.host.found(id); }
  private get s() { return this.host.sound; }
  private design(m: Marble) { return m.racer >= 0 ? this.host.design(m.racer) : ''; }

  /** A mechanism's event (SecretsView passes each on). */
  hear(e: MachineEvent, m: Machine, sim: Sim) {
    const s = this.of(m), t = this.clock;
    if (m instanceof Claw && e.type === 'slip' && rare(this.rnd)) { this.sign(V(m.head, 0.6), 'SO CLOSE!', 2, '#ffffff', '#d4261c', 0.55); this.s.soClose(); this.found('claw-close'); }
    else if (m instanceof Gumball && e.type === 'coin') this.gumball(m);
    else if (m instanceof Toilet && e.type === 'flush') this.royal(m, sim);
    else if (m instanceof Toilet && e.type === 'plop' && burst(s.times ??= [], t, 4, 5) && !s.busy && rare(this.rnd)) this.plunger(m, s);
    else if (m instanceof Drums && e.type === 'drum') this.drums(m, s, sim);
    else if (m instanceof Frog && e.type === 'croak' && isNight(this.host.now()) && !(t < (s.until ?? 0)) && rare(this.rnd)) { s.until = t + 6; this.s.frogChorus(); this.found('frog-chorus'); }
    else if (m instanceof Trampoline && e.type === 'boing' && this.host.skin() === 'moon' && !(t < (s.until ?? 0)) && this.lucky('moon-boing')) { s.until = t + 0.6; this.s.moonBoing(); this.found('tramp-moon'); }
    else if (m instanceof Volcano && e.type === 'erupt') this.erupt(m, sim);
    else if (m instanceof Hole && e.type === 'warp') this.warp(m);
    else if (m instanceof Pileup && e.type === 'release' && rare(this.rnd)) this.guard(m);
    else if (m instanceof Rocket && e.type === 'launch') this.launch(m, s, sim);
    else if (m instanceof Rocket && e.type === 'land') this.landed(m, s);
    else if (m instanceof Trebuchet && e.type === 'fling') this.fling(m);
  }

  /** A piece was tapped (index into the run). Returns true if a secret played. */
  tap(piece: number, sim: Sim): boolean {
    const m = this.machines.find(x => x.piece === piece), at = this.mids[piece];
    if (!m || !at) return false;
    if (m instanceof Claw) { this.s.coinJingle(); this.sign(V(at, 2.6), 'INSERT COIN', 1.6, '#ffd23f', '#1b2238', 0.45); this.found('claw-coin'); return true; }
    if (m instanceof Volcano) { this.smokeRing(m); return true; }
    if (m instanceof Well) { this.s.echo(); this.sign(V(m.spec.c, 1.2), 'hello... hello... lo...', 1.8, '#ffffff', null, 0.4); this.found('well-echo'); return true; }
    if (m instanceof Jack) { this.s.musicBox(); this.found('jack-slow'); return true; }
    if (m instanceof Susan && !sim.marbles.some(x => near(x, m.spec.c, 1.3, 0.8))) { this.dinner(m); return true; }
    if (m instanceof Wheel && m.spec.look === 'hamster') {
      const w = this.viewOf(m)?.parts?.wave; if (!w) return false;
      w.userData.until = performance.now() / 1000 + 2; this.s.squeak(); this.found('hamster-wave'); return true;
    }
    return false;
  }

  /** Every frame. */
  update(dt: number, sim: Sim) {
    this.clock += dt; this.racing = sim.marbles.length;
    const night = isNight(this.host.now());
    for (const m of this.machines) {
      if (m instanceof Duck) this.duck(m, night && this.lucky('cap' + m.piece));
      else if (m instanceof Toilet) this.lid(m, night && this.lucky('lid' + m.piece));
      else if (m instanceof Frog) this.frogFull(m, sim);
      else if (m instanceof Volcano) this.marshmallow(m, night && this.lucky('mallow' + m.piece));
      else if (m instanceof Pileup) this.jam(m, sim);
      else if (m instanceof Pegs) this.plinko(m, sim);
      else if (m instanceof Tornado) this.rainbow(m, sim);
      else if (m instanceof Wheel) this.wheel(m, sim, night && this.lucky('lights' + m.piece));
      else if (m instanceof Gondola) this.gondola(m);
    }
    if (this.wormhole && this.lucky('wormhole')) {
      const { a, b, sprites } = this.wormhole, lift = 2 + 0.25 * Math.hypot(a.x - b.x, a.z - b.z);
      sprites.forEach((sp, k) => {
        const u = (k / sprites.length + this.clock * 0.15) % 1, y = a.y + (b.y - a.y) * u + Math.sin(u * Math.PI) * lift;
        sp.position.set(a.x + (b.x - a.x) * u + 0.15 * Math.sin(this.clock * 3 + k), y, a.z + (b.z - a.z) * u + 0.15 * Math.cos(this.clock * 2.6 + k));
        sp.material.opacity = 0.35 + 0.45 * Math.abs(Math.sin(this.clock * 2 + k));
      });
      if (this.racing) this.found('hole-wormhole');
    }
  }

  // ---- Duck: a duckling every 100th marble carried; a nightcap on a rare night race.
  private duck(d: Duck, night: boolean) {
    const s = this.of(d), part = this.viewOf(d)?.parts?.duck;
    if (!part) return;
    if (s.was !== 'out' && d.phase === 'out') {
      const before = this.host.log.counts('duck-riders'), after = this.host.log.add('duck-riders', d.riders);
      if (Math.floor(after / RARE) > Math.floor(before / RARE) && !s.extra) {
        const baby = new THREE.Group(), y = mat(0xffd21f, { roughness: 0.35 });
        baby.add(sphere(0.3, y, 0, 0, 0, 1.2, 0.8, 1), sphere(0.2, y, 0.3, 0.28, 0), sphere(0.08, mat(0xff8a1c), 0.5, 0.25, 0, 1.6, 0.5, 1));
        for (const z of [-0.08, 0.08]) baby.add(sphere(0.035, mat(0x111111), 0.45, 0.35, z));
        baby.position.set(-1.6, -0.75, 0.35); part.add(baby); s.extra = baby;
        this.s.squeak(); this.found('duck-duckling');
      }
    }
    if (s.extra) { s.extra.position.y = -0.75 + 0.04 * Math.sin(this.clock * 4); s.extra.rotation.z = 0.08 * Math.sin(this.clock * 5); }
    if (s.was === 'back' && d.phase === 'dock' && s.extra) { part.remove(s.extra); free(s.extra); s.extra = null; }
    s.was = d.phase;
    // The nightcap: on the head, tipped back, with a bobble.
    if (night && !s.prop) {
      const cap = new THREE.Group(), cone = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.6, 16), mat(0x3b6fd8));
      cone.position.y = 0.25; cap.add(cone, sphere(0.09, mat(0xffffff), 0.1, 0.55, 0));
      cap.add(new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.05, 8, 20), mat(0xffffff)).rotateX(Math.PI / 2));
      cap.position.set(0.7, 0.68, 0); cap.rotation.z = 0.5; part.add(cap); s.prop = cap;
    } else if (!night && s.prop) { part.remove(s.prop); free(s.prop); s.prop = null; }
    if (s.prop && d.phase === 'dock') {
      this.found('duck-sleepy');
      if (!s.busy) {
        s.busy = true; const z = wordSprite('z', '#ffffff', null, 0.35), p = new THREE.Vector3(); let t = 0;
        this.play({ update: dt => { t += dt; (s.prop as THREE.Object3D).getWorldPosition(p); z.position.set(p.x + 0.2 * Math.sin(t * 2), p.y + 0.3 + t * 0.4, p.z); z.material.opacity = Math.max(0, 1 - t / 2.5); if (t > 2.5) s.busy = false; return t < 2.5; } }, z);
      }
    }
  }

  // ---- Gumball: every 100th marble, a real gumball and a bubble.
  private gumball(g: Gumball) {
    const n = this.host.log.add('gumball-coins', 1), c = g.spec.globe;
    if (n % RARE === 0) {
      const b = sphere(0.1, mat(0xff7ac8, { transparent: true, opacity: 0.75, roughness: 0.15 }), c.x, c.y + c.r + 0.35, c.z);
      let t = 0;
      this.play({ update: dt => { t += dt; b.scale.setScalar(1 + 6 * ease(t / 2)); if (t > 2.2) { this.s.pop(); return false; } return true; } }, b);
      this.found('gumball-bubble'); return;
    }
  }

  // ---- Toilet: a royal flush for the poop marble; the plunger when it is crowded; the lid down at night.
  private royal(t: Toilet, sim: Sim) {
    if (!sim.marbles.some(m => near(m, t.spec.c, t.spec.rimR + 0.3) && this.design(m) === 'poop') || !rare(this.rnd)) return;
    const crown = new THREE.Group(), gold = mat(0xffcc33, { metalness: 0.8, roughness: 0.25 });
    crown.add(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.38, 0.22, 20, 1, true), gold));
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2, p = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 8), gold); p.position.set(Math.cos(a) * 0.4, 0.22, Math.sin(a) * 0.4); crown.add(p); crown.add(sphere(0.05, mat([0xd4261c, 0x3b6fd8, 0x3ddc84][k % 3]), Math.cos(a) * 0.41, 0, Math.sin(a) * 0.41)); }
    const c = t.spec.c; crown.position.set(c.x, c.y + 0.6, c.z); let k = 0;
    this.s.fanfare(); this.sign(V(c, 2.4), 'ROYAL FLUSH', 2.5, '#ffd23f', '#6b2fb5', 0.5); this.found('toilet-royal');
    this.play({ update: dt => { k += dt; crown.position.y = c.y + 0.6 + ease(k / 0.8) * 1.2; crown.rotation.y += dt * 2; crown.scale.setScalar(k > 2.6 ? Math.max(0, 1 - (k - 2.6) * 3) : 1); return k < 3; } }, crown);
  }
  private plunger(t: Toilet, s: ToyState) {
    s.busy = true;
    const c = t.spec.c, g = new THREE.Group();
    const cup = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xd4261c, { roughness: 0.5, side: THREE.DoubleSide })); cup.rotation.x = Math.PI;
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 10), mat(0xc8925a)); stick.position.y = 0.8;
    g.add(cup, stick); g.position.set(c.x, c.y + 1.4, c.z);
    this.s.plunger(3); this.found('toilet-plunger');
    let k = 0;
    this.play({ update: dt => { k += dt; const u = Math.min(1, k / 0.4), down = 0.25 * Math.max(0, Math.sin(k * Math.PI / 0.45)); g.position.y = c.y + 0.75 + (1 - ease(u)) * 1.2 + (k > 0.4 && k < 1.75 ? down : 0) + (k > 1.9 ? (k - 1.9) * 3 : 0); g.visible = k < 2.4; if (k > 2.4) s.busy = false; return k < 2.4; } }, g);
  }
  private lid(t: Toilet, night: boolean) {
    const s = this.of(t), c = t.spec.c;
    if (night && !s.prop) {
      const hinge = new THREE.Group(), lid = new THREE.Mesh(new THREE.CylinderGeometry(t.spec.rimR + 0.12, t.spec.rimR + 0.12, 0.08, 40), mat(0xfbfbfb, { roughness: 0.3 }));
      lid.position.x = -(t.spec.rimR + 0.05); hinge.add(lid);
      const spin = new THREE.Group(); spin.position.set(c.x, c.y + 0.44, c.z); spin.rotation.y = -t.spec.yaw; hinge.position.x = t.spec.rimR + 0.05; spin.add(hinge);
      this.group.add(spin); s.prop = spin; s.count = 0;
    } else if (!night && s.prop) { this.group.remove(s.prop); free(s.prop); s.prop = null; }
    if (!s.prop) return;
    // Down while nobody races; up (and out of the way) as soon as a race is on.
    const want = this.racing ? 1 : 0, hinge = s.prop.children[0];
    s.count = (s.count ?? 0) + (want - (s.count ?? 0)) * 0.12;
    hinge.rotation.z = -1.65 * s.count;
    if (want === 1 && s.was === 0) this.s.creak();
    s.was = want;
    if (!this.racing) this.found('toilet-lid');
  }

  // ---- Drums: a solo for four quick hits; a rimshot for the last marble of a race.
  private drums(d: Drums, s: ToyState, sim: Sim) {
    const at = this.mids[d.piece]; if (!at) return;
    if (burst(s.times ??= [], this.clock, 1.5, 4) && !(this.clock < (s.until ?? 0)) && rare(this.rnd)) {
      s.until = this.clock + 8; s.times = [];
      setTimeout(() => this.s.drumSolo(), 250);
      this.sign(V(at, 2.4), 'SOLO!', 2, '#ffd23f', '#d4261c', 0.6); this.found('drums-solo');
    }
    if (sim.marbles.length === 1 && sim.finished.length > 0 && !s.done) {
      s.done = true; if (!rare(this.rnd)) return; setTimeout(() => this.s.rimshot(), 300);
      this.sign(V(at, 2.4), 'BA-DUM-TSS', 2, '#ffffff', '#1b2238', 0.5); this.found('drums-rimshot');
    }
  }

  // ---- Frog: a full mouth ends in a big burp.
  private frogFull(f: Frog, sim: Sim) {
    const s = this.of(f);
    if (s.was === 'wait' && f.phase === 'gulp') s.count = sim.marbles.filter(m => near(m, f.spec.c, 1.2, 1)).length;
    if (s.was !== 'back' && f.phase === 'back' && (s.count ?? 0) >= Frog.LOAD && rare(this.rnd)) {
      s.count = 0; setTimeout(() => this.s.burp(), 200);
      this.sign(V(f.spec.c, 2.2), 'BUURP!', 1.6, '#3ddc84', '#1b2238', 0.55); this.found('frog-burp');
    }
    s.was = f.phase;
  }

  // ---- Volcano: a big eruption for three in the crater; sprinkles in Candy; a marshmallow at night; a smoke ring on a tap.
  private erupt(v: Volcano, sim: Sim) {
    const c = v.spec.c, n = sim.marbles.filter(m => near(m, c, 1.4, 1.5)).length, candy = this.host.skin() === 'candy' && rare(this.rnd), big = n >= 3 && rare(this.rnd);
    if (!big && !candy) return;
    const g = new THREE.Group(), parts: { o: THREE.Mesh; v: THREE.Vector3 }[] = [];
    const count = big ? 40 : 30;
    for (let k = 0; k < count; k++) {
      const o = candy ? new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.16, 3, 6), mat([0xff4f9a, 0x2ec4ff, 0xffd23f, 0x3ddc84, 0xffffff][k % 5])) : sphere(0.12 + 0.08 * ((k * 7) % 3), mat(0xff5a1f, { emissive: 0xff3a00, emissiveIntensity: 1.2 }));
      const a = this.rnd() * Math.PI * 2, r = 1 + this.rnd() * 2.5;
      o.position.set(c.x, c.y + 0.6, c.z); g.add(o); parts.push({ o, v: new THREE.Vector3(Math.cos(a) * r, 6 + this.rnd() * (big ? 6 : 3), Math.sin(a) * r) });
    }
    let t = 0;
    this.play({ update: dt => { t += dt; for (const p of parts) { p.v.y -= 9.8 * dt; p.o.position.addScaledVector(p.v, dt); p.o.rotation.x += dt * 6; p.o.visible = p.o.position.y > this.ground(p.o.position.x, p.o.position.z); } return t < 2.5; } }, g);
    if (big) { this.s.boom(); this.sign(V(c, 3.5), 'KABOOM!', 1.8, '#ffd23f', '#d4261c', 0.7); this.found('volcano-big'); }
    if (candy) { this.s.sprinkles(); this.found('volcano-sweets'); }
  }
  private marshmallow(v: Volcano, night: boolean) {
    const s = this.of(v), c = v.spec.c;
    if (night && !s.prop) {
      const g = new THREE.Group(), stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.6, 8), mat(0x9a6a44));
      stick.rotation.z = Math.PI / 2; stick.position.x = 0.8; g.add(stick);
      const mm = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.22, 16), mat(0xfff8ee, { roughness: 0.9 })); mm.rotation.z = Math.PI / 2; g.add(mm);
      g.position.set(c.x + 0.4, c.y + 1.3, c.z); g.rotation.z = -0.35; this.group.add(g); s.prop = g; s.count = 0;
    } else if (!night && s.prop) { this.group.remove(s.prop); free(s.prop); s.prop = null; }
    if (!s.prop) return;
    // It toasts slowly to golden brown (then starts again with a new one).
    s.count = ((s.count ?? 0) + 1 / 2400) % 1;
    const mm = s.prop.children[1] as THREE.Mesh, m = mm.material as THREE.MeshStandardMaterial;
    m.color.setHex(0xfff8ee).lerp(new THREE.Color(0xb5651d), ease(s.count * 1.3));
    s.prop.rotation.x = this.clock * 0.6;
    this.found('volcano-sweets');
  }
  private smokeRing(v: Volcano) {
    const c = v.spec.c, ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.13, 10, 28), new THREE.MeshStandardMaterial({ color: 0xdddddd, transparent: true, opacity: 0.8, roughness: 1, depthWrite: false }));
    ring.rotation.x = Math.PI / 2; ring.position.set(c.x, c.y + 1, c.z); let t = 0;
    this.s.smokeRing(); this.found('volcano-ring');
    this.play({ update: dt => { t += dt; ring.position.y = c.y + 1 + t * 1.6; ring.scale.setScalar(1 + t * 0.8); (ring.material as THREE.MeshStandardMaterial).opacity = 0.8 * Math.max(0, 1 - t / 3); return t < 3; } }, ring);
  }

  // ---- Black hole: now and then a marble comes out stretched, or a lost sock goes in.
  private warp(h: Hole) {
    if (rare(this.rnd)) {
      const e = h.spec.exit, a = h.spec.ahead, len = Math.hypot(a.x - e.x, a.z - e.z) || 1;
      const streak = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1, 6, 12), mat(0xdfe6f0, { metalness: 0.6, roughness: 0.2, transparent: true, opacity: 0.85 }));
      streak.position.set(e.x, e.y + 0.4, e.z); streak.rotation.set(0, -Math.atan2(a.z - e.z, a.x - e.x), Math.PI / 2);
      let t = 0; this.s.stretch(); this.found('hole-stretch');
      this.play({ update: dt => { t += dt; streak.scale.set(1, 1 + 3 * Math.max(0, 1 - t / 0.4) * Math.min(1, t / 0.1), 1); (streak.material as THREE.MeshStandardMaterial).opacity = Math.max(0, 0.85 - Math.max(0, t - 0.4) * 3); void len; return t < 0.7; } }, streak);
    } else if (rare(this.rnd)) {
      const c = h.spec.c, sock = new THREE.Group(), wool = mat([0xd4261c, 0x3b6fd8, 0x3ddc84][Math.floor(this.rnd() * 3)], { roughness: 1 });
      sock.add(box(0.18, 0.5, 0.14, wool, 0, 0.25, 0), box(0.18, 0.14, 0.32, wool, 0, 0, 0.09), box(0.2, 0.08, 0.16, mat(0xffffff), 0, 0.5, 0));
      let t = 0; this.s.slurp(); this.found('hole-sock');
      this.play({ update: dt => { t += dt; const u = Math.min(1, t / 2.2), r = 2.2 * (1 - u), a = t * 5; sock.position.set(c.x + Math.cos(a) * r, c.y + 2.5 * (1 - u) + 0.3, c.z + Math.sin(a) * r); sock.rotation.set(t * 4, t * 3, 0); sock.scale.setScalar(1 - 0.8 * u * u); return t < 2.2; } }, sock);
    }
  }

  // ---- Lazy Susan: tapped while empty, the dinner bell (and a little whirl of steam).
  private dinner(su: Susan) {
    const c = su.spec.c, g = new THREE.Group(), puffs: THREE.Mesh[] = [];
    for (let k = 0; k < 8; k++) { const p = sphere(0.12, new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }), 0, 0, 0); g.add(p); puffs.push(p); }
    g.position.set(c.x, c.y + 0.6, c.z); let t = 0;
    this.s.dinnerBell(); this.sign(V(c, 2.2), 'DINNER!', 1.8, '#ffffff', '#d4261c', 0.5); this.found('susan-whirl');
    this.play({ update: dt => { t += dt; puffs.forEach((p, k) => { const a = t * 6 + (k / 8) * Math.PI * 2, r = 1.1 + 0.2 * Math.sin(t * 3); p.position.set(Math.cos(a) * r, t * 0.5 + 0.1 * k, Math.sin(a) * r); (p.material as THREE.MeshStandardMaterial).opacity = 0.7 * Math.max(0, 1 - t / 2); }); return t < 2; } }, g);
  }

  // ---- Pile-up: a traffic jam when the pen is full; sometimes a crossing guard waves them on.
  private jam(p: Pileup, sim: Sim) {
    const s = this.of(p);
    if (!p.waiting || s.done) return;
    const g = p.spec.gate, n = sim.marbles.filter(m => near(m, g, p.spec.back + 0.6, 1.2)).length;
    if (n < 6) return;
    s.done = true; if (!rare(this.rnd)) return; this.s.honk(3); this.sign(V(g, 1.8), 'JAM!', 2, '#ffd23f', '#d4261c', 0.55); this.found('pileup-jam');
  }
  private guard(p: Pileup) {
    const g = p.spec.gate, yaw = p.spec.yaw, side = { x: -Math.sin(yaw), z: Math.cos(yaw) }, d = p.spec.halfWide + 0.7;
    const x = g.x + side.x * d, z = g.z + side.z * d, guy = person(0xff8a1c, 0xf2c7a0, 0xffffff);
    const sign = new THREE.Group(), plate = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 8), mat(0xd4261c));
    plate.rotation.x = Math.PI / 2; plate.position.y = -0.5; sign.add(plate, box(0.04, 0.4, 0.04, mat(0x888888), 0, -0.25, 0));
    sign.add(new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.12), new THREE.MeshBasicMaterial({ map: wordSprite('STOP', '#ffffff', null).material.map, transparent: true })).translateY(-0.5).translateZ(0.02));
    guy.arm.add(sign);
    const gy = this.ground(x, z), fy = g.y - 0.25;
    guy.g.position.set(x, fy, z);
    // High up beside the track, the guard stands on a little lookout platform on a pole.
    if (fy - gy > 0.4) { guy.g.add(box(0.7, 0.08, 0.7, mat(0xc8925a), 0, -0.04, 0)); guy.g.add(box(0.08, (fy - gy) / 1.1, 0.08, mat(0x9a6a44), 0, -(fy - gy) / 2.2, 0)); } guy.g.rotation.y = -yaw - Math.PI / 2; guy.g.scale.setScalar(1.1);
    let t = 0; this.s.guardWhistle(); this.found('pileup-guard');
    this.play({ update: dt => { t += dt; guy.arm.rotation.z = 2.6 + 0.5 * Math.sin(t * 8); guy.g.scale.setScalar(1.1 * (t < 0.3 ? ease(t / 0.3) : t > 3 ? Math.max(0, 1 - (t - 3) * 3) : 1)); return t < 3.4; } }, guy.g);
  }

  // ---- Plinko: the middle slot gets a fanfare; the pegs giggle when they start to wiggle.
  private plinko(p: Pegs, sim: Sim) {
    const s = this.of(p), sp = p.spec, ux = Math.cos(sp.yaw), uz = Math.sin(sp.yaw);
    const wiggling = Math.abs(p.shift) > 1e-4;
    if (wiggling && s.was === false && rare(this.rnd)) { this.s.giggle(); this.found('plinko-giggle'); }
    s.was = wiggling;
    if (this.clock < (s.until ?? 0)) return;
    for (const m of sim.marbles) {
      const q = m.body.translation(), dx = q.x - sp.top.x, dz = q.z - sp.top.z, along = dx * ux + dz * uz, side = dz * ux - dx * uz;
      if (along > sp.long - 0.35 && along < sp.long && Math.abs(side) < 0.14 && Math.abs(q.y - (sp.top.y - along * sp.fall)) < 0.8) {
        s.until = this.clock + 6; if (!rare(this.rnd)) break; this.s.fanfare();
        this.sign(new THREE.Vector3(q.x, q.y + 1.6, q.z), 'DEAD CENTER!', 2, '#ffd23f', '#3b6fd8', 0.5); this.found('plinko-center'); break;
      }
    }
  }

  // ---- Twister: five inside at once turn it into a rainbow.
  private rainbow(t: Tornado, sim: Sim) {
    const s = this.of(t), c = t.spec.c;
    if (s.busy || this.clock < (s.until ?? 0)) return;
    const n = sim.marbles.filter(m => { const q = m.body.translation(); return Math.hypot(q.x - c.x, q.z - c.z) < t.spec.radius + 0.6 && q.y > c.y - 0.5 && q.y < c.y + t.spec.high + 0.5; }).length;
    if (n < 5) return;
    s.until = this.clock + 15; if (!rare(this.rnd)) return;
    s.busy = true;
    const g = new THREE.Group(), cols = [0xff3b30, 0xff9500, 0xffcc00, 0x34c759, 0x007aff, 0x5856d6, 0xaf52de];
    const rings = cols.map((col, k) => { const r = new THREE.Mesh(new THREE.TorusGeometry(t.spec.radius + 0.5 + k * 0.12, 0.13, 6, 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, depthWrite: false })); r.rotation.x = Math.PI / 2; g.add(r); return r; });
    g.position.set(c.x, c.y, c.z); let k = 0;
    this.s.rainbow(); this.found('twister-rainbow');
    this.play({ update: dt => { k += dt; rings.forEach((r, i) => { const u = ((k * 0.5 + i / cols.length) % 1); r.position.y = u * t.spec.high; r.scale.setScalar(0.7 + 0.6 * u); (r.material as THREE.MeshBasicMaterial).opacity = 0.85 * Math.sin(Math.PI * u) * Math.min(1, (4 - k) * 2); }); if (k > 4) s.busy = false; return k < 4; } }, g);
  }

  // ---- Rocket: an astronaut waves (a flag every 100th flight); on the Moon an alien hitches a ride; faces get helmets.
  private launch(r: Rocket, s: ToyState, sim: Sim) {
    const pad = r.spec.pad, yaw = r.spec.yaw;
    const tenth = r.flights > 0 && r.flights % RARE === 0;
    if (tenth || rare(this.rnd)) {
      // On the pad's slab beside the rocket (rocketView: the slab's top is 1.35 under the bay floor).
      const c = Math.cos(yaw), n = Math.sin(yaw), w = (x: number, z: number) => ({ x: pad.x + x * c - z * n, z: pad.z + x * n + z * c });
      const at = w(0.85, 0.45), y = pad.y - 1.35, a = person(0xf4f4f4, 0xf4f4f4);
      a.g.add(sphere(0.15, mat(0x1b2238, { metalness: 0.6, roughness: 0.1 }), 0, 0.93, 0.08, 1, 0.8, 0.6));
      a.g.position.set(at.x, y, at.z); a.g.rotation.y = -yaw + 0.4; a.g.scale.setScalar(0.85);
      if (tenth) {
        const f = w(0.85, -0.9), flag = new THREE.Group(), cloth = wordSprite(String(r.flights), '#ffffff', '#d4261c', 0.35);
        flag.add(box(0.04, 1.3, 0.04, mat(0xcccccc), 0, 0.65, 0)); cloth.position.set(0.3, 1.12, 0); flag.add(cloth);
        flag.position.set(f.x, y, f.z); this.group.add(flag);
        this.s.tada();
      }
      let t = 0; this.found('rocket-flag');
      this.play({ update: dt => { t += dt; a.arm.rotation.z = 2.5 + 0.5 * Math.sin(t * 9); a.g.scale.setScalar(0.85 * (t < 0.3 ? ease(t / 0.3) : t > 5 ? Math.max(0, 1 - (t - 5) * 3) : 1)); return t < 5.4; } }, a.g);
    }
    const ship = this.viewOf(r)?.parts?.ship;
    if (ship && this.host.skin() === 'moon' && !s.prop && rare(this.rnd)) {
      const al = new THREE.Group(), green = mat(0x7ddc4a, { roughness: 0.5 });
      al.add(sphere(0.22, green, 0, 0.3, 0, 1, 1.1, 1), sphere(0.17, green, 0, 0.62, 0), sphere(0.08, mat(0xffffff), 0, 0.66, 0.13), sphere(0.04, mat(0x111111), 0, 0.66, 0.2));
      for (const x of [-0.08, 0.08]) { const st = box(0.02, 0.2, 0.02, green, x, 0.82, 0); st.rotation.z = -x * 3; al.add(st, sphere(0.04, mat(0xff4f9a), x * 1.6, 0.92, 0)); }
      al.position.set(0, 1.5, 0.75); ship.add(al); s.prop = al;
      this.s.alien(); this.found('rocket-alien');
    }
    const face = sim.marbles.find(m => near(m, pad, 1, 1.5) && FACES.has(this.design(m)));
    if (face && !s.extra && rare(this.rnd)) {
      const helmet = sphere(0.36, new THREE.MeshStandardMaterial({ color: 0xcfeaff, transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.2, depthWrite: false }), 0, 0, 0);
      helmet.add(new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 8, 24), mat(0xf4f4f4)).rotateX(Math.PI / 2).translateZ(0.2));
      this.group.add(helmet); s.extra = helmet; s.count = 0;
      const follow = face;
      this.play({ update: dt => { s.count = (s.count ?? 0) + dt; const q = follow.body.translation(); helmet.position.set(q.x, q.y, q.z); const on = s.extra === helmet && (s.count ?? 0) < 12 && sim.marbles.includes(follow); if (!on && s.extra === helmet) s.extra = null; return on; } }, helmet);
      this.found('rocket-helmet');
    }
  }
  private landed(r: Rocket, s: ToyState) {
    if (s.prop) { s.prop.parent?.remove(s.prop); free(s.prop); s.prop = null; }
    void r;
  }

  // ---- Trebuchet: a test cabbage now and then; "Huzzah!" for some throws.
  private fling(t: Trebuchet) {
    const p = t.spec.pivot, f = t.spec.funnel;
    if (rare(this.rnd)) {
      const cab = new THREE.Group(), leaf = mat(0x8fd16a, { roughness: 0.8 });
      cab.add(sphere(0.3, leaf, 0, 0, 0)); for (let k = 0; k < 5; k++) cab.add(sphere(0.2, mat(0x6fbf4a, { roughness: 0.8 }), Math.cos(k) * 0.18, Math.sin(k * 2) * 0.15, Math.sin(k) * 0.18, 1, 0.6, 1));
      const dx = f.x - p.x, dz = f.z - p.z, end = { x: f.x + dx * 0.6, z: f.z + dz * 0.6 }, gy = this.ground(end.x, end.z);
      let k = 0, landed = false;
      this.found('treb-cabbage');
      this.play({ update: dt => { k += dt; const u = Math.min(1, k / 1.6); cab.position.set(p.x + (end.x - p.x) * u, p.y + 1.5 + (gy - p.y - 1.5) * u + 2.5 * Math.sin(Math.PI * u), p.z + (end.z - p.z) * u); cab.rotation.x += dt * 8; if (u >= 1 && !landed) { landed = true; this.s.splat(); } return k < 2.4; } }, cab);
    } else if (rare(this.rnd)) {
      setTimeout(() => this.s.huzzah(), 900);
      const at = V(f, 2); setTimeout(() => this.sign(at, 'HUZZAH!', 1.8, '#ffd23f', '#6b2fb5', 0.55), 900);
      this.found('treb-huzzah');
    }
  }

  // ---- Ferris wheel: every bucket full lifts the waltz a key with a crash, and the rim lights flash; chase lights at night.
  // Hamster wheel: a seed between races.
  private wheel(w: Wheel, sim: Sim, night: boolean) {
    const s = this.of(w), sp = w.spec, frame = this.viewOf(w)?.parts?.frame;
    if (sp.look === 'hamster') {
      const torso = this.viewOf(w)?.parts?.torso, idle = !this.racing && !w.busy;
      s.count = idle ? (s.count ?? 0) + 1 / 60 : 0;
      if (torso && s.count > 6 && !s.prop && this.lucky('seed' + w.piece)) {
        const seed = sphere(0.05, mat(0xe8d6a0, { roughness: 0.8 }), 0.2, 0.22, 0, 0.7, 1.3, 0.7); torso.add(seed); s.prop = seed;
        this.s.nibble(); this.found('hamster-snack');
      } else if (s.prop && !idle) { s.prop.parent?.remove(s.prop); free(s.prop); s.prop = null; }
      if (s.prop) s.prop.rotation.y = this.clock * 3;
      return;
    }
    if (!frame) return;
    // The rim lights: a ring of bulbs in the wheel's plane, chasing at night, all flashing when the wheel is full.
    const lights = s.prop as THREE.Group | null | undefined;
    const full = sim.marbles.length >= sp.seats && Array.from({ length: sp.seats }, (_, k) => w.seat(k)).every(q => sim.marbles.some(m => near(m, q, 0.6, 0.7)));
    if (full && !(this.clock < (s.until ?? 0)) && this.lucky('full' + w.piece)) {
      s.until = this.clock + 2 * Math.PI / (Wheel.SPEED * Math.sqrt(sim.g / 9.81));
      this.s.waltzLift(2); this.s.cymbal(); this.found('wheel-full');
      setTimeout(() => this.s.waltzLift(0), (s.until - this.clock) * 1000);
    }
    const flashing = this.clock < (s.until ?? 0);
    if ((night || flashing) && !lights) {
      const g = new THREE.Group();
      for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2, b = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffe9a8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); b.scale.setScalar(0.35); b.position.set(Math.cos(a) * (sp.radius + 0.25), Math.sin(a) * (sp.radius + 0.25), 0); g.add(b); }
      frame.add(g); s.prop = g;
    } else if (!night && !flashing && lights) { frame.remove(lights); free(lights); s.prop = null; }
    if (s.prop) {
      const g = s.prop as THREE.Group;
      g.children.forEach((b, k) => {
        const m = (b as THREE.Sprite).material;
        if (flashing) { m.color.setHSL(((k / 24) + this.clock * 0.5) % 1, 1, 0.6); m.opacity = Math.floor(this.clock * 6) % 2 ? 1 : 0.3; }
        else { m.color.setHex(0xffe9a8); m.opacity = (k + Math.floor(this.clock * 8)) % 4 === 0 ? 1 : 0.25; }
      });
      g.rotation.z = w.angle;
      if (night) this.found('wheel-lights');
    }
  }

  // ---- Gondola: sometimes a passenger rides a cabin; a yodel at the end of some trips.
  private gondola(g: Gondola) {
    const s = this.of(g);
    if (!s.was && g.busy) {
      if (rare(this.rnd) && !s.prop) {
        const p = person([0x3b6fd8, 0xd4261c, 0x3ddc84][Math.floor(this.rnd() * 3)], 0xf2c7a0, 0x7a4a2a);
        p.g.scale.setScalar(0.55); this.group.add(p.g); s.prop = p.g; s.count = Math.floor(this.rnd() * g.cabins);
        this.found('gondola-rider');
      }
    }
    if (s.was && !g.busy) {
      if (s.prop) { this.group.remove(s.prop); free(s.prop); s.prop = null; }
      if (rare(this.rnd)) { this.s.yodel(); this.found('gondola-yodel'); }
    }
    s.was = g.busy;
    if (s.prop) { const at = g.cabin(s.count ?? 0); s.prop.position.set(at.x, at.y - 0.35, at.z); s.prop.rotation.y = -at.yaw; }
  }
}
