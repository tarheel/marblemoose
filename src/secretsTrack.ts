import * as THREE from 'three';
import type { Run } from './core/run';
import type { Sim, Marble } from './core/sim';
import type { Machine, MachineEvent } from './core/machines';
import { Duck, Volcano, Tornado, Rocket, Wheel, Coaster, Frog } from './core/machines';
import { rare, RARE, isNight, isFullMoon } from './core/secrets';
import { DESIGNS } from './core/marbles';
import type { MachineView } from './machines3d';
import { type Act, ease, mat, sphere, box, free, popSign, glowTexture } from './secretKit';
import type { SecretHost } from './secrets3d';
import { photoMoment } from './coasterRide';

/*
 * Secrets of the track, the thrills, the air lift and the coaster, and the ones that need two pieces together or the
 * player's clock (batches 3 to 5; owned by SecretsView in src/secrets3d.ts). Drawing and sound only, as all of them.
 */

type V3 = { x: number; y: number; z: number };
const V = (p: V3, dy = 0) => new THREE.Vector3(p.x, p.y + dy, p.z);
const FACES = new Set(DESIGNS.filter(d => d.group === 'faces').map(d => d.id));
const SPINS = new Set(['corkscrew', 'helix-l', 'helix-r', 'spiral-l', 'spiral-r']);
/** Every toy (the menu's Toys), for the toy box. */
export const TOY_IDS = ['toilet', 'drums', 'trampoline', 'plinko', 'well', 'frog', 'volcano', 'hole', 'pinball', 'pileup', 'dominoes', 'susan', 'gumball', 'claw', 'duck'];

/** A garden gnome with a little hammer (the hammer arm is `arm`). */
function gnome(): { g: THREE.Group; arm: THREE.Object3D } {
  const g = new THREE.Group();
  g.add(sphere(0.2, mat(0x3b6fd8), 0, 0.22, 0, 1, 1.1, 0.9));
  g.add(sphere(0.13, mat(0xf2c7a0), 0, 0.5, 0), sphere(0.05, mat(0xe89a80), 0, 0.48, 0.13));
  g.add(sphere(0.14, mat(0xffffff, { roughness: 1 }), 0, 0.4, 0.06, 1, 1.1, 0.7));                 // the beard
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.4, 14), mat(0xd4261c)); hat.position.y = 0.75; hat.rotation.z = 0.2; g.add(hat);
  const arm = new THREE.Group(); arm.position.set(0.18, 0.35, 0.05); g.add(arm);
  arm.add(box(0.05, 0.05, 0.25, mat(0x9a6a44), 0, 0, 0.12), box(0.12, 0.07, 0.07, mat(0x666666), 0, 0, 0.26));
  return { g, arm };
}

/** Little stars going round over a dizzy marble's head. */
function stars(): THREE.Group {
  const g = new THREE.Group();
  for (let k = 0; k < 4; k++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffd23f, transparent: true, depthWrite: false })); s.scale.setScalar(0.18); g.add(s); }
  return g;
}

interface TrackState { done?: boolean; lucky?: boolean; until?: number; count?: number; was?: number | string | boolean; prop?: THREE.Object3D | null; times?: number[] }

export class TrackSecrets {
  readonly group = new THREE.Group();
  private run: Run | null = null;
  private machines: Machine[] = [];
  private views: readonly MachineView[] = [];
  private st = new Map<number | Machine, TrackState>();
  private last = new Map<Marble, number>();      // each marble's track sample last frame
  private clock = 0;
  private combos = { duckToilet: new Set<Machine>(), frogWell: new Set<Machine>(), fire: new Set<Machine>(), warp: new Set<Machine>() };
  private howled = false;
  private noon = -1;

  constructor(private host: SecretHost, private rnd: () => number, private play: (act: Act, obj?: THREE.Object3D) => void) {}

  setRun(run: Run, machines: Machine[], views: readonly MachineView[]) {
    for (const [, s] of this.st) if (s.prop) { s.prop.parent?.remove(s.prop); free(s.prop); }
    for (const o of [...this.group.children]) { this.group.remove(o); free(o); }
    this.st.clear(); this.last.clear(); this.luck.clear();
    this.run = run; this.machines = machines; this.views = views;
    // Two pieces together: the second right after the first (as built), or the frog anywhere next to the well.
    const after = (a: string, b: string) => machines.filter(m => run.ids[m.piece] === b && run.ids[m.piece - 1] === a);
    this.combos = {
      duckToilet: new Set(after('toilet', 'duck')),
      frogWell: new Set(machines.filter(m => run.ids[m.piece] === 'frog' && (run.ids[m.piece - 1] === 'well' || run.ids[m.piece + 1] === 'well'))),
      fire: new Set(after('volcano', 'tornado')),
      warp: new Set(after('hole', 'rocket')),
    };
    if (TOY_IDS.every(id => run.ids.includes(id))) { this.host.bot(['spin', 'hop', 'juggle', 'flex', 'cheer']); this.host.found('toy-box'); }
  }

  newRace() {
    // The looks that two pieces together give (a duckie, a crown, a fire Twister) come up for a whole race, rarely.
    for (const [, s] of this.st) { s.done = false; if (s.prop) { s.prop.parent?.remove(s.prop); free(s.prop); s.prop = null; } }
    this.luck.clear();
    if (this.run?.ids.includes('start') && rare(this.rnd)) { this.host.sound.bugle(); this.host.found('start-bugle'); }
  }

  private luck = new Map<string, boolean>();
  private lucky(key: string) { let v = this.luck.get(key); if (v === undefined) { v = rare(this.rnd); this.luck.set(key, v); } return v; }
  private of(k: number | Machine): TrackState { let s = this.st.get(k); if (!s) { s = {}; this.st.set(k, s); } return s; }
  private viewOf(m: Machine) { const i = this.machines.indexOf(m); return i >= 0 ? this.views[i] : undefined; }
  private sign(at: THREE.Vector3, text: string, secs?: number, fg?: string, bg?: string | null, h?: number) { const s = popSign(at, text, secs, fg, bg, h); this.play(s.act, s.obj); }
  private get s() { return this.host.sound; }
  private design(m: Marble) { return m.racer >= 0 ? this.host.design(m.racer) : ''; }
  private piece(i: number) { return this.run?.ids[i] ?? ''; }
  /** The track sample's point. */
  private P(k: number) { const P = this.run!.swept.P; return new THREE.Vector3(P[3 * k], P[3 * k + 1], P[3 * k + 2]); }

  hear(e: MachineEvent, m: Machine, sim: Sim) {
    if (m instanceof Volcano && e.type === 'erupt') {
      const pizza = sim.marbles.find(x => { const p = x.body.translation(), c = m.spec.c; return Math.hypot(p.x - c.x, p.z - c.z) < 1.4 && this.design(x) === 'pizza'; });
      if (pizza && rare(this.rnd)) { const p = pizza.body.translation(); this.s.sizzle(); this.sign(new THREE.Vector3(p.x, p.y + 1.6, p.z), 'TOASTY!', 1.8, '#ffd23f', '#d4261c', 0.5); this.host.found('pizza-toast'); }
    }
    if (m instanceof Rocket && e.type === 'launch' && this.combos.warp.has(m) && rare(this.rnd)) this.warpTrail(m);
  }

  /** Marblebot tapped (main counts them): ten quick taps make it spin round and round. */
  botTapped(times: number[]) {
    const now = this.clock; times.push(now); while (times.length && times[0] < now - 8) times.shift();
    if (times.length >= 10) { times.length = 0; this.host.bot(['dizzy']); this.host.found('bot-dizzy'); return true; }
    return false;
  }

  update(dt: number, sim: Sim) {
    this.clock += dt;
    const run = this.run; if (!run) return;
    const now = this.host.now();
    // Marbles along the track: what piece each is on now, and what it just left.
    const on = new Map<number, Marble[]>();
    for (const m of sim.marbles) {
      if (m.at < 0) { this.last.delete(m); continue; }
      const pc = run.swept.piece[m.at], before = this.last.get(m) ?? m.at;
      (on.get(pc) ?? on.set(pc, []).get(pc)!).push(m);
      const was = run.swept.piece[before];
      if (was !== pc) this.left(was, m);
      this.last.set(m, m.at);
    }
    for (const [pc, ms] of on) this.along(pc, ms);
    for (const m of this.machines) {
      if (m instanceof Coaster) this.coaster(m, sim);
      else if (m instanceof Duck) this.duck(m, sim);
      else if (m instanceof Frog && this.combos.frogWell.has(m) && this.lucky('crown' + m.piece)) this.crown(m);
      else if (m instanceof Tornado && this.combos.fire.has(m) && this.lucky('fire' + m.piece)) this.fire(m);
      else if (m instanceof Wheel && m.spec.look === 'ferris') this.noonBell(m, now);
    }
    // A real full moon, at night: a wolf howls, far off, once a session.
    if (!this.howled && isNight(now) && isFullMoon(now) && this.clock > 20) { this.howled = true; this.s.howl(); this.host.found('full-moon'); }
  }

  /** A marble just left piece `pc` (its index in the run). */
  private left(pc: number, m: Marble) {
    const id = this.piece(pc);
    if (SPINS.has(id) && FACES.has(this.design(m)) && rare(this.rnd)) {
      const st = stars(); let t = 0;
      this.play({ update: dt => { t += dt; const p = m.body.translation(); st.position.set(p.x, p.y + 0.45, p.z); st.children.forEach((c, k) => { const a = t * 6 + (k / 4) * Math.PI * 2; c.position.set(Math.cos(a) * 0.3, 0.05 * Math.sin(t * 9 + k), Math.sin(a) * 0.3); (c as THREE.Sprite).material.opacity = Math.min(1, (2.5 - t) * 2); }); return t < 2.5; } }, st);
      this.s.dizzy(); this.host.found('spin-dizzy');
    }
    if (id === 'rough') {
      const n = this.host.log.add('cobble-marbles', 1);
      if (n % RARE === 0) this.gnome(pc);
    }
  }

  /** The marbles on piece `pc` this frame. */
  private along(pc: number, ms: Marble[]) {
    const id = this.piece(pc), s = this.of(pc), t = this.clock;
    const mid = () => { const pl = this.run!.placements[pc]; return this.P(Math.round((pl.from + pl.to) / 2)); };
    if (id === 'loop' && ms.length >= 3 && !(t < (s.until ?? 0))) {
      s.until = t + 8; if (!rare(this.rnd)) return; this.s.wheee(); this.sign(mid().add(new THREE.Vector3(0, 2.5, 0)), 'WHEEE!', 1.6, '#ffffff', '#ff4f9a', 0.55); this.host.found('loop-wheee');
    } else if ((id === 'wave' || id === 'camelback') && ms.length >= 3 && !(t < (s.until ?? 0))) {
      s.until = t + 10; if (!rare(this.rnd)) return; this.s.ooh(); this.host.found('bumps-ooh');
    } else if (id === 'lanes' && ms.length >= 2 && !s.done) {
      // Two side by side: about level along the lanes, apart across them.
      for (let i = 0; i < ms.length && !s.done; i++) for (let j = i + 1; j < ms.length; j++) {
        const a = ms[i].body.translation(), b = ms[j].body.translation(), da = Math.abs(ms[i].at - ms[j].at), d = Math.hypot(a.x - b.x, a.z - b.z);
        if (da <= 2 && d > 0.45 && d < 1.6 && Math.abs(a.y - b.y) < 0.3) {
          s.done = true; if (!rare(this.rnd)) break; this.s.highFive();
          this.sign(new THREE.Vector3((a.x + b.x) / 2, Math.max(a.y, b.y) + 1.2, (a.z + b.z) / 2), 'HIGH FIVE!', 1.6, '#ffd23f', '#3b6fd8', 0.5); this.host.found('lanes-five'); break;
        }
      }
    } else if (id === 'chute' && !s.done) {
      if (ms.some(m => m.body.linvel().y < -4.5) && rare(this.rnd)) { this.s.slideWhistle(); this.host.found('chute-whistle'); }
      if (ms.some(m => m.body.linvel().y < -4.5)) s.done = true;
    } else if (id === 'lift' && ms.length) {
      if (ms.length >= 4 && !(t < (s.until ?? 0))) { s.until = t + 8; if (rare(this.rnd)) { this.s.hiccup(); this.sign(mid().add(new THREE.Vector3(0, 1.5, 0)), 'hic!', 1.2, '#ffffff', null, 0.5); this.host.found('lift-hiccup'); } }
      if (!s.done) { s.done = true; if (rare(this.rnd)) this.sucked(pc); }
    } else if (id === 'finish') this.tie(pc, ms);
  }

  // ---- Garden gnome: every 100th marble over the cobbles, a gnome taps a cobble back in.
  private gnome(pc: number) {
    const pl = this.run!.placements[pc], k = Math.round((pl.from + pl.to) / 2), p = this.P(k), q = this.P(Math.min(pl.to, k + 1));
    const yaw = Math.atan2(q.z - p.z, q.x - p.x), side = { x: -Math.sin(yaw) * 0.9, z: Math.cos(yaw) * 0.9 };
    const gn = gnome(); gn.g.position.set(p.x + side.x, p.y - 0.15, p.z + side.z); gn.g.rotation.y = -yaw + Math.PI; gn.g.scale.setScalar(1.2);
    let t = 0, taps = 0;
    this.host.found('cobbles-gnome');
    this.play({ update: dt => { t += dt; gn.arm.rotation.x = -0.9 * Math.abs(Math.sin(t * 7)); if (Math.floor(t * 7 / Math.PI) > taps && t < 3) { taps++; this.s.tap(); } gn.g.scale.setScalar(1.2 * (t < 0.3 ? ease(t / 0.3) : t > 3.6 ? Math.max(0, 1 - (t - 3.6) * 3) : 1)); return t < 4; } }, gn.g);
  }

  // ---- Air lift: now and then a leaf or a sock goes up the tube too.
  private sucked(pc: number) {
    const pl = this.run!.placements[pc], sock = this.rnd() < 0.5, o = new THREE.Group();
    if (sock) { const w = mat(0xd4261c, { roughness: 1 }); o.add(box(0.12, 0.34, 0.1, w, 0, 0.17, 0), box(0.12, 0.1, 0.22, w, 0, 0, 0.06), box(0.13, 0.06, 0.11, mat(0xffffff), 0, 0.34, 0)); }
    else { const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.16, 6), mat(0x6fbf4a, { side: THREE.DoubleSide })); leaf.scale.set(1, 1.8, 1); o.add(leaf); }
    let t = 0; const T = 1.6;
    this.s.whoosh(); this.host.found('lift-sock');
    this.play({ update: dt => { t += dt; const u = Math.min(1, t / T), k = Math.round(pl.from + (pl.to - pl.from) * u); o.position.copy(this.P(k)); o.position.y += 0.05; o.rotation.set(t * 7, t * 5, t * 3); o.visible = u < 1; return t < T; } }, o);
  }

  // ---- Dead heat: two marbles home in the same moment.
  private tie(pc: number, ms: Marble[]) {
    const s = this.of(pc); void ms;
    const sim = this.lastSim; if (!sim || s.done) return;
    const f = sim.finished, n = f.length;
    if (n === (s.count ?? 0)) return;
    if (n >= 2 && (this.finishAt.get(f[n - 1]) ?? 0) - (this.finishAt.get(f[n - 2]) ?? -9) < 0.02) {
      s.done = true; this.s.fanfare();
      const p = f[n - 1].body.translation();
      this.sign(new THREE.Vector3(p.x, p.y + 1.8, p.z), 'DEAD HEAT!', 2.2, '#ffd23f', '#6b2fb5', 0.55); this.host.found('finish-tie');
    }
    s.count = n;
  }
  private lastSim: Sim | null = null;
  private finishAt = new Map<Marble, number>();
  /** Called every frame before update with the race's state: when each marble got home (for the dead heat). */
  watch(sim: Sim) {
    this.lastSim = sim;
    for (const m of sim.finished) if (!this.finishAt.has(m)) this.finishAt.set(m, this.clock);
    if (!sim.finished.length && this.finishAt.size) this.finishAt.clear();
    // The finish line itself is a piece too: look for a tie there even if nobody is on it this frame.
    const fin = this.run?.ids.indexOf('finish') ?? -1;
    if (fin >= 0) this.tie(fin, []);
  }

  // ---- Coaster: a ride photo on the steepest drop; a cheer for a full train through the loop.
  private coaster(c: Coaster, sim: Sim) {
    const s = this.of(c), riding = sim.marbles.filter(m => m.riding);
    if (!riding.length) { s.done = false; s.was = false; s.lucky = undefined; return; }
    // Only when there is a good picture to be had: the riders' faces, screaming, on a tall drop, with nothing in front of
    // them (owner, 2026-12-21). Until then it goes on looking; one ride in 100 has its photo taken.
    if (!s.done) {
      const spots = photoMoment(c);
      if (spots) {
        s.lucky ??= rare(this.rnd);
        if (!s.lucky) s.done = true;
        else if (this.host.ridePhoto(spots)) { s.done = true; this.s.shutter(); this.host.found('coaster-photo'); }
      }
    }
    // In the loop: a rider upside down (well above the coaster's lowest point, and going back the way the line came).
    const loop = this.run!.ids.indexOf('cst-loop');
    if (loop >= 0 && !s.was && c.riders >= 4) {
      const at = this.run!.placements[loop].at;
      if (riding.some(m => { const p = m.body.translation(); return Math.hypot(p.x - at.x, p.z - at.z) < 4 && p.y > at.y + 2.5; })) {
        s.was = true; if (rare(this.rnd)) { this.s.cheer(); this.host.found('coaster-ooh'); }
      }
    }
  }

  // ---- Two ducks: a duck right after the toilet takes a little rubber duckie along. And the duck is scared of cats.
  private duck(d: Duck, sim: Sim) {
    const s = this.of(d), part = this.viewOf(d)?.parts?.duck;
    if (part && this.combos.duckToilet.has(d) && !s.prop && this.lucky('duckie' + d.piece)) {
      const y = mat(0xffe14a, { roughness: 0.3 }), duckie = new THREE.Group();
      duckie.add(sphere(0.32, y, 0, 0, 0, 1.25, 0.8, 1), sphere(0.22, y, 0.3, 0.3, 0), sphere(0.08, mat(0xff8a1c), 0.52, 0.27, 0, 1.6, 0.5, 1));
      for (const z of [-0.09, 0.09]) duckie.add(sphere(0.035, mat(0x111111), 0.46, 0.38, z));
      duckie.position.set(0.4, -0.55, 1.15); part.add(duckie); s.prop = duckie;
    }
    if (s.prop) { s.prop.position.y = -0.55 + 0.04 * Math.sin(this.clock * 3.3); if (d.phase === 'out') this.host.found('duck-toilet'); }
    // A cat marble close by (in the bath or on the track to it): the duck jumps and squeaks.
    const c = d.pivot();
    const cat = sim.marbles.some(m => { const p = m.body.translation(); return Math.hypot(p.x - c.x, p.z - c.z) < 2.5 && this.design(m) === 'cat'; });
    if (cat && !(this.clock < (s.until ?? 0))) { s.until = this.clock + 10; if (!rare(this.rnd)) return; this.s.nervousQuack(); this.sign(V(c, 1.8), '!!', 1.2, '#d4261c', null, 0.7); this.host.found('cat-duck'); }
  }

  // ---- The frog prince: a frog next to the well wears a little gold crown.
  private crown(f: Frog) {
    const s = this.of(f), head = this.viewOf(f)?.parts?.head;
    if (!head || s.prop) return;
    const gold = mat(0xffcc33, { metalness: 0.8, roughness: 0.25 }), cr = new THREE.Group();
    cr.add(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.16, 16, 1, true), gold));
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2, p = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 8), gold); p.position.set(Math.cos(a) * 0.3, 0.16, Math.sin(a) * 0.3); cr.add(p); }
    const local = head.userData.crown as THREE.Vector3 | undefined; cr.position.copy(local ?? new THREE.Vector3(0, 0.5, 0));
    head.add(cr); s.prop = cr; this.host.found('frog-prince');
  }

  // ---- Fire twister: a Twister right after a volcano glows orange, with sparks going round.
  private fire(t: Tornado) {
    const s = this.of(t), c = t.spec.c;
    if (!s.prop) {
      const g = new THREE.Group();
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(t.spec.radius + 0.6, t.spec.radius * 0.5, t.spec.high, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xff6a1f, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.position.y = t.spec.high / 2; g.add(glow);
      for (let k = 0; k < 18; k++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: [0xff5a1f, 0xffb02e, 0xffe08a][k % 3], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); sp.scale.setScalar(0.34); g.add(sp); }
      g.position.set(c.x, c.y, c.z); this.group.add(g); s.prop = g;
    }
    const g = s.prop as THREE.Group, w = Math.max(0.15, t.wind);
    ((g.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.16 + 0.3 * w;
    g.children.slice(1).forEach((sp, k) => { const u = ((this.clock * 0.25 * (0.5 + w) + k / 18) % 1), a = this.clock * (2 + 4 * w) + k * 2.1, r = t.spec.radius * (0.6 + 0.8 * u); sp.position.set(Math.cos(a) * r, u * t.spec.high, Math.sin(a) * r); (sp as THREE.Sprite).material.opacity = Math.sin(Math.PI * u) * (0.4 + 0.6 * w); });
    if (t.wind > 0.5) this.host.found('fire-twister');
  }

  // ---- Warp speed: a rocket right after a black hole leaves a trail of stars.
  private warpTrail(r: Rocket) {
    const g = new THREE.Group(), pad = r.spec.pad, sp: { s: THREE.Sprite; y: number; t: number; x: number; z: number }[] = [];
    let t = 0, next = 0;
    this.s.shimmer(); this.host.found('warp-rocket');
    this.play({ update: dt => {
      t += dt;
      if (t < 3 && t > next) { next = t + 0.04; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: [0xffffff, 0xb18cff, 0x7fe0ff][sp.length % 3], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); s.scale.setScalar(0.3); g.add(s); sp.push({ s, y: pad.y + r.lift - 0.4, t, x: pad.x + (this.rnd() - 0.5) * 0.5, z: pad.z + (this.rnd() - 0.5) * 0.5 }); }
      for (const p of sp) { const age = t - p.t; p.s.position.set(p.x, p.y, p.z); p.s.material.opacity = Math.max(0, 1 - age / 1.5); p.s.scale.setScalar(0.3 * (1 - age / 2)); }
      return t < 4.5;
    } }, g);
  }

  // ---- Noon: the Ferris wheel's bell rings twelve times (once, at 12:00 PM on the player's clock).
  private noonBell(w: Wheel, now: Date) {
    const day = now.getDate();
    if (now.getHours() !== 12 || now.getMinutes() > 0 || this.noon === day) return;
    this.noon = day; this.s.noonBell(); this.host.found('noon-bell'); void w;
  }
}
