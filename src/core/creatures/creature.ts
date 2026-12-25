/**
 * The giant creatures (docs/handoffs/CREATURES.md): what one is and how it goes about an attack. No drawing here (see
 * src/creatures), so tests run it in Node. Each creature is a script (a generator that yields once a physics step):
 * a warning, its arrival, a roar, a few moves on the run, and its exit. Its hands, feet and jaws are real solids that
 * marbles bounce off; the drawing puts its limbs where this says they are.
 */
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import type { Run } from '../run';
import type { Marble, Sim } from '../sim';
import { G0, MR } from '../constants';
import { cutTrench, surface } from '../terrain';
import { choose, exposed, groundAt, openMiddleOf, openPointsOf, pointsOf, postsUnder, sheltered, type DisasterEvent, type Held } from '../disasters';
import { Nav, type XZ } from './nav';

export type CreatureKind = 'mossback' | 'icecrab' | 'serpent' | 'crater' | 'jelly' | 'gummy' | 'cat' | 'robot';
export interface P3 { x: number; y: number; z: number }

/** What a creature did, for the drawing and the sounds: `k` is how big (0 to 1). */
export type CreatureDid = 'thump' | 'step' | 'burst' | 'roar' | 'swing' | 'slam' | 'snip' | 'grab' | 'toss' | 'set' | 'chomp' | 'slurp' | 'burp' | 'meow' | 'purr' | 'zap' | 'dive' | 'sink' | 'dent' | 'bounce' | 'bye' | 'beep' | 'buzz' | 'happy' | 'splash' | 'far';

/** What the creature may use of the disaster it is. */
export interface Host {
  run: Run; random: () => number; events: DisasterEvent[]; held: Map<number, Held>; broken?: ReadonlySet<number>;
  break(sim: Sim, pieces: number[]): void;
}

export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const smooth = (k: number) => { const t = clamp(k); return t * t * (3 - 2 * t); };
export const lerp3 = (a: P3, b: P3, k: number): P3 => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k });
export const far = (a: P3, b: P3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const turnTo = (a: number, b: number, most: number) => { const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + Math.max(-most, Math.min(most, d)); };

export interface Foot extends P3 { from: P3; to: P3; k: number; own: boolean }
export type Beat = Generator<void, void, void>;
/** A way in: where it starts, the place near the run it comes by, and the points it goes through. */
export interface Way { from: XZ; near?: XZ; way: XZ[] }
export type Pace = number | ((left: number, gone: number) => number);

/** A creature's build. `feet` and `hands` are where they rest, forward (x), up (y) and to its right (z) of its middle. */
export interface Build {
  tall: number; girth: number; speed: number; feet: [number, number][]; footR: number; hands: [number, number, number][]; handR: number;
  /** How far its hands reach (across the ground) from its middle, and the highest it can strike. */
  reach: number; high: number; stride: number; swing: number; hop?: number; weight: number;
  /** Running: how much ground one full stride covers, and where in it each foot lands (0 to 1, back from the end); and how fast it can go. */
  bound?: number; beat?: number[]; top?: number;
}

/** A round bit of its body, for what it knocks over. `soft`: a head or a hand, which may touch the piece it is busy with. */
export interface Part extends P3 { r: number; soft?: boolean }
/** How far off the ones that come from the horizon start and end. */
export const AWAY = 170;

/** Physics solids that follow a point (marbles bounce off them; track is not touched). */
class Solid {
  body: RAPIER_NS.RigidBody;
  constructor(sim: Sim, p: P3, public r: number) {
    const R = sim.RAPIER;
    this.body = sim.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z));
    sim.world.createCollider(R.ColliderDesc.ball(r).setFriction(0.6).setRestitution(0.35), this.body);
  }
}

export abstract class Creature {
  abstract readonly kind: CreatureKind;
  t = 0; done = false;
  /** Where it is: its middle on the ground, the way it faces (an angle: forward is cos, sin), how far it is sunk, and tipped. */
  x = 0; y = 0; z = 0; heading = 0; sunk = 0;
  speed = 0;
  /** Turned this far from the way it is going (a crab goes sideways). */
  crabwise = 0;
  /** Off the ground (a hop or a leap), and squashed (-1) or stretched (1). */
  air = 0; squash = 0;
  /** Running (0 a walk, 1 flat out), and how far through a stride it is (0 to 1). */
  gallop = 0; phase = 0;
  /** On its way out: what it came to do is done. */
  leaving = false;
  visible = false;
  feet: Foot[] = [];
  hands: P3[] = [];
  /** How closed each hand is, 0 to 1. */
  grip: number[] = [];
  mouth = 0; roaring = 0;
  /** What it looks at, and what it is doing (for the finer points of its pose), with how far along that is. */
  look: P3 = { x: 0, y: 0, z: 0 };
  act = ''; actK = 0; actT = 0;
  /** The piece it is busy with: its hands and head may touch it without knocking it over (-1: none). */
  gentle = -1;
  /** The hand busy with a move (-1: none; the rest hang and swing). */
  busy = -1;
  readonly target: number;
  /** A number from the disaster's seed, for how it looks (a cat's coat). */
  readonly luck: number;
  readonly at: P3;
  protected sim!: Sim;
  protected dt = 1 / 120;
  protected solids: { s: Solid; at: () => P3 }[] = [];
  /** Marbles in its belly. */
  belly: Marble[] = [];
  protected dents = 0;
  private script: Beat | null = null;
  private eyeAt: P3 | null = null;
  protected stood = false;
  constructor(protected host: Host, readonly build: Build, aim: number) {
    const pool = exposed(host.run, host.broken);
    this.target = choose(pool, host.random, aim);
    this.at = this.target >= 0 ? openMiddleOf(host.run, this.target) : { ...host.run.end };
    if (this.target < 0) this.done = true;
    this.gentle = this.target;
    this.grip = build.hands.map(() => 0);
    this.luck = host.random();
  }
  protected abstract play(): Beat;
  protected get track() { return this.host.run; }
  protected rnd(a = 0, b = 1) { return a + this.host.random() * (b - a); }
  protected say(what: CreatureDid, p: P3 = this, k = 1) { this.host.events.push({ type: 'creature', what, x: p.x, y: p.y, z: p.z, k }); }
  /** The ground it treads on; in deep water it wades, no deeper than its chest. */
  ground(x: number, z: number) { const land = this.sim?.terrain ?? this.track.terrain, g = groundAt({ terrain: land } as Run, x, z), wade = (land?.water ?? -Infinity) - this.build.tall * 0.42; return Math.max(g, wade); }

  step(sim: Sim, dt: number) {
    if (this.done) return;
    this.sim = sim; this.dt = dt; this.t += dt;
    this.script ??= this.play();
    if (this.script.next().done || this.t > 60) { this.done = true; this.dispose(sim); return; }
    this.actT += dt; this.watch();
    if (this.stood) this.stand();
    if (this.visible) this.touch();
    for (const o of this.solids) { const p = o.at(); o.s.body.setNextKinematicTranslation(p); }
    this.digest();
  }
  dispose(sim: Sim) { for (const o of this.solids) sim.world.removeRigidBody(o.s.body); this.solids = []; this.belly = []; }

  /* ---------- Where the camera looks ---------- */
  /** Between what it is after and itself, so both are in the picture. */
  get focus(): P3 { return this.eyeAt ?? this.watch(); }
  /** Moves that place on by a step (so it keeps the creature's time, not the screen's). */
  private watch(): P3 {
    const a = this.at, h = this.build.tall, k = !this.visible ? 0.35 : this.act === 'rise' || this.act === 'roar' ? 0.85 : 0.58;   // more of it while it makes its entrance
    // While it is still far off, only turned toward it: the run stays in the picture.
    const d = Math.hypot(this.x - a.x, this.z - a.z), n = d * k > 16 ? 16 / d : k;
    const want = { x: a.x + (this.x - a.x) * n, y: Math.min(a.y, this.y + h) * (1 - k) + (this.y + h * 0.5) * k, z: a.z + (this.z - a.z) * n };
    if (!this.eyeAt) this.eyeAt = want; else this.eyeAt = lerp3(this.eyeAt, want, 1 - Math.exp(-this.dt * 1.6));
    return this.eyeAt;
  }
  get radius() { return Math.max(41, 29 + this.build.tall * 0.8); }
  /** Its way in: the least and most it walks, and how near it comes; worked out once. */
  protected coming: [near: number, wide: number, reach?: number] = [14, 22];
  private route: Way | null = null;
  get lead() { return (this.route ??= this.plan()); }
  protected plan(): Way { return this.fromAfar(this.entrance(...this.coming)); }
  /** How big it is drawn: smaller the further off, so that it comes from the horizon and goes back to it. */
  get faint() { return 1 - 0.75 * smooth((Math.hypot(this.x - this.at.x, this.z - this.at.z) - 75) / (AWAY - 75)); }
  /** Where the camera should look toward as it starts: where it comes from, turned to whichever side keeps the track from standing in the way. */
  get toward(): XZ {
    const f = this.lead.near ?? this.lead.from, o = this.lead.from, a1 = Math.atan2(o.z - this.at.z, o.x - this.at.x), a0 = Math.atan2(f.z - this.at.z, f.x - this.at.x), far = Math.hypot(f.x - this.at.x, f.z - this.at.z), track = this.track.placements.flatMap((p, i) => pointsOf(this.track, i).map(q => ({ ...q, n: p.geom.def.role === 'start' ? 5 : 1 }))); let best = a0, low = Infinity;
    for (const d of [0.2, -0.2, 0.45, -0.45, 0.7, -0.7, 0.95, -0.95, 1.25, -1.25, 1.55, -1.55]) {
      const a = a0 + d, cx = this.at.x - Math.cos(a) * this.radius, cz = this.at.z - Math.sin(a) * this.radius, m = { x: (f.x + this.at.x) / 2, z: (f.z + this.at.z) / 2 }, L = Math.hypot(m.x - cx, m.z - cz), ux = (m.x - cx) / L, uz = (m.z - cz) / L; let n = Math.abs(d) * 0.1 + Math.max(0, Math.abs(d) - 0.75) * 0.8;   // further round, its face is turned away
      if (this.lead.near) n += Math.max(0, Math.abs(Math.atan2(Math.sin(a - a1), Math.cos(a - a1))) - 0.42) * 2;   // it is seen from the start, far off
      for (const q of track) { const along = (q.x - cx) * ux + (q.z - cz) * uz, off = Math.abs((q.x - cx) * uz - (q.z - cz) * ux); if (along < L - 2 && off < this.build.girth + 2) n += (q.n * (along < 8 ? 3 : 1)) / track.length; }
      if (n < low) { low = n; best = a; }
    }
    return { x: this.at.x + Math.cos(best) * far, z: this.at.z + Math.sin(best) * far };
  }

  /* ---------- Small beats ---------- */
  protected begin(act: string) { this.act = act; this.actK = 0; this.actT = 0; }
  protected *wait(secs: number, each?: (k: number) => void): Beat { for (let t = 0; t < secs; t += this.dt) { this.actK = clamp(t / secs); each?.(this.actK); yield; } this.actK = 1; each?.(1); }
  /** From the creature's own axes (forward, up, right) to the world. */
  own(f: number, u: number, r: number): P3 { const c = Math.cos(this.heading), s = Math.sin(this.heading); return { x: this.x + c * f - s * r, y: this.y - this.sunk + this.air + u, z: this.z + s * f + c * r }; }
  protected angleTo(p: XZ) { return Math.atan2(p.z - this.z, p.x - this.x); }
  protected *face(p: XZ, rate = 2.2): Beat {
    for (let t = 0; t < 2.5; t += this.dt) {
      const a = this.angleTo(p); this.heading = turnTo(this.heading, a, rate * this.dt);
      if (Math.abs(Math.atan2(Math.sin(a - this.heading), Math.cos(a - this.heading))) < 0.06) return;
      yield;
    }
  }
  /** Walks a way (`pace`: its speed, or a speed for how much of the way is left and how much is gone: over its walking speed it runs). */
  protected *walk(way: XZ[], pace: Pace = this.build.speed): Beat {
    let i = 1; const rest = way.map(() => 0); for (let k = way.length - 2; k >= 0; k--) rest[k] = rest[k + 1] + Math.hypot(way[k + 1].x - way[k].x, way[k + 1].z - way[k].z);
    const end = way[way.length - 1], b = this.build;
    for (let t = 0; i < way.length && t < 4 + (2 * rest[0]) / b.speed; t += this.dt) {
      let p = way[i]; while (i < way.length - 1 && Math.hypot(p.x - this.x, p.z - this.z) < 1.6) p = way[++i];
      const left = Math.hypot(end.x - this.x, end.z - this.z); if (left < 0.35) break;
      const togo = rest[i] + Math.hypot(p.x - this.x, p.z - this.z), speed = typeof pace === 'number' ? pace : pace(togo, rest[0] - togo);
      this.gallop = smooth((this.speed / b.speed - 1.3) / 1.2);
      const a = this.angleTo(p), turned = a - this.crabwise, off = Math.abs(Math.atan2(Math.sin(turned - this.heading), Math.cos(turned - this.heading)));
      this.heading = turnTo(this.heading, turned, (1.6 + speed * 0.12) * this.dt);
      const want = speed * clamp(1.25 - off, 0.12) * clamp(left / 3, 0.25);
      this.speed += (want - this.speed) * Math.min(1, this.dt * 4);
      this.x += Math.cos(a) * this.speed * this.dt; this.z += Math.sin(a) * this.speed * this.dt;
      yield;
    }
    this.speed = this.gallop = 0;
  }
  /** In from the horizon at a run, slowing to a walk as it comes near. */
  protected *comeIn(): Beat {
    const { from, way } = this.lead, b = this.build, top = b.top ?? b.speed * 4;
    this.arrive(from, Math.atan2(way[1].z - from.z, way[1].x - from.x)); this.look = this.at; this.say('far'); this.begin('walk'); this.speed = top;
    yield* this.walk(way, left => Math.min(top, b.speed + Math.max(0, left - 16) * 0.24));
  }
  /** Back the way it came and off to the horizon, faster and faster. */
  protected *goAway(): Beat {
    const { from, near } = this.lead, b = this.build, top = b.top ?? b.speed * 4, back = this.homeward(near ?? from, Infinity);
    this.leaving = true; this.begin('walk'); this.look = { x: from.x, y: this.ground(from.x, from.z) + b.tall * 0.6, z: from.z };
    yield* this.walk([...back, ...line(back[back.length - 1], from).slice(1)], (_, gone) => Math.min(top, b.speed * 1.2 + gone * 0.36));
    this.visible = false;
  }

  /* ---------- What its body knocks over ---------- */
  /** Its body as balls: what they touch goes over, there and then. */
  protected parts(): Part[] {
    const b = this.build, out: Part[] = [], g = b.girth;
    for (const h of [0.36, 0.55, 0.74]) out.push({ ...this.own(0.3, b.tall * h, 0), r: g * 0.72 });
    this.feet.forEach((f, i) => { const hip = this.own(b.feet[i][0] * 0.6, b.tall * 0.34, b.feet[i][1]); for (const k of [0, 0.5]) { const q = lerp3(f, hip, k); out.push({ ...q, y: q.y + b.footR * (1 - k), r: b.footR * 0.9 }); } });
    this.hands.forEach((h, i) => { const s = this.own(0, b.tall * 0.66, (i % 2 ? 1 : -1) * g * 0.8); out.push({ ...h, r: b.handR, soft: true }); for (const k of [0.35, 0.7]) out.push({ ...lerp3(h, s, k), r: b.handR * 0.75, soft: true }); });
    return out;
  }
  private marks: { i: number; x: number; y: number; z: number; foot: number; r: number }[] | null = null;
  private was: Part[] = []; private tick = 0; private heard = -1;
  /** Every other step: any piece its body touches (the track, or a post under it) is knocked over and shoved the way that part of it is going. */
  private touch() {
    if (this.tick++ % 2) return;
    this.marks ??= exposed(this.track).flatMap(i => [...openPointsOf(this.track, i).map(q => ({ i, ...q, foot: q.y, r: 0.6 })), ...postsUnder(this.track, i).map(q => ({ i, x: q.x, y: q.top, z: q.z, foot: q.foot, r: 0.15 }))]);
    const parts = this.parts(), was = this.was, h = 2 * this.dt, hit = new Set<number>(); this.was = parts; let hard = 0, at: P3 = this;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const p of parts) { x0 = Math.min(x0, p.x - p.r); x1 = Math.max(x1, p.x + p.r); z0 = Math.min(z0, p.z - p.r); z1 = Math.max(z1, p.z + p.r); }
    for (const m of this.marks) {
      if (m.x < x0 - 0.6 || m.x > x1 + 0.6 || m.z < z0 - 0.6 || m.z > z1 + 0.6 || hit.has(m.i) || this.sim.broken.has(m.i)) continue;
      for (let k = 0; k < parts.length; k++) {
        const p = parts[k]; if (p.soft && m.i === this.gentle) continue;
        const dx = m.x - p.x, dz = m.z - p.z, dy = clamp(p.y, m.foot, m.y) - p.y, r = p.r + m.r; if (dx * dx + dy * dy + dz * dz > r * r) continue;
        const o = was.length === parts.length ? was[k] : p, d = Math.hypot(dx, dz) || 1, v = { x: (p.x - o.x) / h, y: (p.y - o.y) / h, z: (p.z - o.z) / h }, fast = Math.hypot(v.x, v.y, v.z), cap = Math.min(1, 15 / Math.max(1, fast));
        hit.add(m.i); this.host.held.set(m.i, { ...openMiddleOf(this.track, m.i), v: { x: v.x * cap * 0.8 + (dx / d) * 3, y: clamp(v.y * cap * 0.4, -5, 4) + 1.5, z: v.z * cap * 0.8 + (dz / d) * 3 }, spin: { x: this.rnd(-1.5, 1.5), y: this.rnd(-1, 1), z: this.rnd(-1.5, 1.5) } });
        if (fast >= hard) { hard = fast; at = m; } break;
      }
    }
    if (!hit.size) return;
    if (hit.has(this.gentle)) this.gentle = -1;
    this.host.break(this.sim, [...hit]); this.shove(at, 4, 3);
    if (this.t - this.heard > 0.2) { this.heard = this.t; this.say('slam', { x: at.x, y: at.y, z: at.z }, clamp(0.4 + hard * 0.04)); }
  }
  /** Goes to a piece and does something to it; if its body knocks that one over on the way, to the next one near. */
  protected *goFor(piece: number, move: (piece: number) => Beat, reach = this.build.reach): Beat {
    for (let n = 0; n < 2 && piece >= 0; n++) { this.gentle = piece; yield* this.approach(piece, reach); if (!this.sim.broken.has(piece)) { yield* move(piece); this.gentle = -1; return; } piece = this.next(this, 24); }
    this.gentle = -1;
  }

  /* ---------- Its feet and hands ---------- */
  /** Puts it on the ground with its limbs at rest, and gives it its solids. */
  protected arrive(p: XZ, heading: number) {
    this.x = p.x; this.z = p.z; this.y = this.ground(p.x, p.z); this.heading = heading; this.visible = true; this.stood = true;
    this.feet = this.build.feet.map(([f, r]) => { const q = this.own(f, 0, r); q.y = this.ground(q.x, q.z); return { ...q, from: { ...q }, to: { ...q }, k: 1, own: false }; });
    this.hands = this.build.hands.map(h => this.own(...h));
    this.feet.forEach(f => this.solid(() => ({ x: f.x, y: f.y + this.build.footR * 0.7 - this.sunk, z: f.z }), this.build.footR));
    this.hands.forEach((_, i) => this.solid(() => this.hands[i], this.build.handR));
  }
  protected solid(at: () => P3, r: number) { this.solids.push({ s: new Solid(this.sim, at(), r), at }); }
  /** Every step: the body settles over its feet, feet that are left behind swing forward, idle hands hang at its sides. */
  protected stand() {
    const b = this.build, c = Math.cos(this.heading), s = Math.sin(this.heading), n = this.feet.length;
    let low = 0; const running = this.gallop > 0.2 && !!b.bound;
    if (running) this.phase = (this.phase + (Math.max(this.speed, b.speed) / b.bound!) * this.dt) % 1; else if (this.leapt) { this.leapt = false; this.air = 0; }
    this.feet.forEach((f, i) => {
      if (running && !f.own) { this.pound(f, i); low += this.ground(f.x, f.z); return; }
      if (f.own) { low += this.ground(f.x, f.z); return; }
      const [hf, hr] = b.feet[i], lead = clamp(this.speed / b.speed, 0, 1.3) * b.stride * 0.55;
      const go = this.heading + this.crabwise, hx = this.x + c * hf - s * hr + Math.cos(go) * lead, hz = this.z + s * hf + c * hr + Math.sin(go) * lead;
      if (f.k < 1) {
        f.k = Math.min(1, f.k + this.dt / (b.swing / clamp(0.55 + 0.45 * this.speed / b.speed, 0.55, 1.6)));
        f.to = { x: f.to.x + (hx - f.to.x) * this.dt * 6, y: 0, z: f.to.z + (hz - f.to.z) * this.dt * 6 }; f.to.y = this.ground(f.to.x, f.to.z);
        const k = smooth(f.k); f.x = f.from.x + (f.to.x - f.from.x) * k; f.z = f.from.z + (f.to.z - f.from.z) * k;
        f.y = f.from.y + (f.to.y - f.from.y) * k + Math.sin(Math.PI * k) * (b.stride * 0.32 + 0.3);
        if (f.k >= 1) { f.y = f.to.y; this.landed(f); }
      } else if (!this.air) {
        // One of a pair (or of each half of many) moves while the others stand.
        const off = Math.hypot(f.x - hx, f.z - hz), other = this.feet.some((g, j) => j !== i && g.k < 0.72 && (n <= 2 || (this.group(j) !== this.group(i))));
        if (off > (this.speed > 0.2 ? b.stride * 0.5 : b.stride * 0.28) && !other) { f.from = { x: f.x, y: f.y, z: f.z }; f.to = { x: hx, y: this.ground(hx, hz), z: hz }; f.k = 0; }
      } else { f.x = hx; f.z = hz; f.y = this.y + this.air; f.to = { x: hx, y: f.y, z: hz }; }
      low += f.k < 1 ? this.ground(f.x, f.z) : Math.min(f.y, this.ground(f.x, f.z) + 0.01);
    });
    const at = n ? low / n : this.ground(this.x, this.z), here = this.ground(this.x, this.z);
    this.y += ((at + here) / 2 - this.y) * Math.min(1, this.dt * 5);
    b.hands.forEach((h, i) => {
      if (i === this.busy || this.busy === 9) return;
      const sway = Math.sin(this.t * 1.3 + i * 2) * 0.15, foot = this.feet[(i + 1) % Math.max(1, n)], step = foot && this.speed > 0.3 ? ((foot.x - this.x) * c + (foot.z - this.z) * s) * 0.5 : 0;
      const q = this.own(h[0] + step, h[1] + sway, h[2]), k = Math.min(1, this.dt * 7); this.hands[i] = lerp3(this.hands[i], q, k);
      this.grip[i] += (0.25 - this.grip[i]) * k;
    });
  }
  private leapt = false;
  /** One foot at a run: on the ground for a third of the stride, then through the air to where the body will be. */
  private pound(f: Foot, i: number) {
    const b = this.build, L = b.bound!, n = this.feet.length, u = (this.phase + (b.beat?.[i] ?? (this.group(i) ? 0.5 : 0))) % 1, on = 0.34, rate = Math.max(this.speed, b.speed) / L;
    if (!i) { this.leapt = true; this.air = 0.02 + L * 0.055 * this.gallop * Math.abs(Math.sin(Math.PI * this.phase * (n === 2 ? 2 : 1))); }
    if (u < on) { if (f.k < 1) { f.k = 1; f.y = this.ground(f.x, f.z); this.landed(f); } return; }
    const w = (u - on) / (1 - on), [hf, hr] = b.feet[i], c = Math.cos(this.heading), s = Math.sin(this.heading), go = this.heading + this.crabwise, ahead = this.speed * ((1 - u) / rate) + L * on * 0.5;
    if (f.k >= 1) f.from = { x: f.x, y: f.y, z: f.z };
    f.k = Math.min(0.999, Math.max(0.001, w)); const x = this.x + c * hf - s * hr + Math.cos(go) * ahead, z = this.z + s * hf + c * hr + Math.sin(go) * ahead; f.to = { x, y: this.ground(x, z), z };
    const k = smooth(w); f.x = f.from.x + (f.to.x - f.from.x) * k; f.z = f.from.z + (f.to.z - f.from.z) * k; f.y = f.from.y + (f.to.y - f.from.y) * k + Math.sin(Math.PI * w) * (0.4 + L * 0.13);
  }
  /** Which half of its feet a foot moves with: across from each other. */
  protected group(i: number) { return i % 2; }
  private landed(f: Foot) {
    // Heard and felt more the nearer it comes.
    this.say('step', f, Math.min(1, this.build.weight * (1 + 0.5 * this.gallop)) * clamp(1.15 - Math.hypot(f.x - this.at.x, f.z - this.at.z) / (AWAY * 1.2), 0.12)); this.shove(f, this.build.footR * 1.6, 2.2 * this.build.weight, 2);
    if (this.track.terrain.water > f.y + 0.3) this.say('splash', { x: f.x, y: this.track.terrain.water, z: f.z }, this.build.weight);
  }
  /** Moves a hand to a place over `secs`; `arc` lifts it on the way. `to` may move meanwhile. */
  protected *hand(i: number, to: () => P3, secs: number, arc = 0, ease: (k: number) => number = smooth): Beat {
    const from = { ...this.hands[i] };
    for (let t = this.dt; ; t += this.dt) {
      const k = Math.min(1, t / secs), e = ease(k), q = lerp3(from, to(), e); q.y += Math.sin(Math.PI * e) * arc; this.hands[i] = q; this.actK = k;
      yield; if (k >= 1) return;
    }
  }
  /** The hand on the side something is on. */
  protected side(p: XZ): number { return Math.sin(this.angleTo(p) - this.heading) >= 0 ? 1 : 0; }

  /* ---------- What it does to the run ---------- */
  /** Where to strike a piece: its open middle, or as high up its posts as it can reach. */
  protected strike(piece: number): P3 { const p = openMiddleOf(this.track, piece), g = this.ground(p.x, p.z); return { x: p.x, y: Math.max(g + 0.5, Math.min(p.y, this.y + this.build.high)), z: p.z }; }
  protected standing() { return exposed(this.track, this.sim.broken); }
  /** The next piece to go for: near where it is (across the ground), low ones first when it is much the same. */
  protected next(from: P3, reach: number): number {
    const list = this.standing().map(i => ({ i, d: this.gap(i, from) + this.rnd(0, 6) })).filter(o => o.d < reach).sort((a, b) => a.d - b.d);
    return list.length ? list[0].i : -1;
  }
  private gap(i: number, from: P3) { const p = openMiddleOf(this.track, i); return Math.hypot(p.x - from.x, p.z - from.z) + Math.max(0, p.y - this.y - this.build.high) * 0.4; }
  /** Breaks the piece aimed at and whatever has a point within `r` of `p`. */
  protected wreck(p: P3, r: number, piece = -1, fling?: P3) {
    const near = this.standing().filter(i => i === piece || openPointsOf(this.track, i).some(q => far(q, p) < r));
    if (fling) for (const i of near) this.host.held.set(i, { ...openMiddleOf(this.track, i), v: { x: fling.x * this.rnd(0.7, 1.2), y: fling.y * this.rnd(0.7, 1.3), z: fling.z * this.rnd(0.7, 1.2) }, spin: { x: this.rnd(-3, 3), y: this.rnd(-3, 3), z: this.rnd(-3, 3) } });
    if (near.length) this.host.break(this.sim, near);
    return near;
  }
  /** Knocks marbles near `p` away from it (an impulse, falling off with distance). */
  protected shove(p: P3, r: number, speed: number, up = 0.6) {
    const k = Math.sqrt(this.sim.g / G0);
    for (const m of this.sim.marbles) {
      if (m.home || this.belly.includes(m)) continue;
      const q = m.body.translation(), dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, d = Math.hypot(dx, dy, dz);
      if (d > r || sheltered(this.track, q)) continue;
      const s = speed * k * (1 - d / r) * m.body.mass(), h = Math.hypot(dx, dz) || 1;
      m.body.applyImpulse({ x: (dx / h) * s, y: s * up * 0.5, z: (dz / h) * s }, true);
    }
  }
  /** A dent in the ground (at most three): real ground, until Rebuild. */
  protected dent(p: XZ, width: number, depth: number) {
    if (this.dents >= 3 || this.sim.terrain.water > this.ground(p.x, p.z)) return;
    const c = Math.cos(this.heading) * 0.8, s = Math.sin(this.heading) * 0.8, ground = cutTrench(this.sim.terrain, [{ x: p.x - c, z: p.z - s }, { x: p.x + c, z: p.z + s }], width, depth);
    this.dents++; this.sim.setTerrain(ground); this.host.events.push({ type: 'ground', ground }, { type: 'dent', x: p.x, z: p.z, r: width / 2 });
  }

  /** Marbles sucked in through its mouth: pulled over to it, then rolled about in its belly by a force until let out. */
  protected *slurp(mouth: () => P3, belly: () => P3, reach: number, secs: number, most = 5): Beat {
    this.begin('slurp'); this.say('slurp', mouth());
    yield* this.wait(secs, k => {
      this.mouth = Math.min(1, k * 6, (1 - k) * 8); const m0 = mouth();
      for (const m of this.sim.marbles) {
        if (m.home || this.belly.includes(m) || this.belly.length >= most) continue;
        const q = m.body.translation(), d = far(q, m0);
        if (d > reach || sheltered(this.track, q)) continue;
        if (d < 1.1) { this.belly.push(m); this.say('chomp', m0, 0.3); continue; }
        const v = m.body.linvel(), sp = 6 + 10 * (1 - d / reach), f = 1 - Math.exp(-this.dt * 5), lift = this.sim.g * this.dt * 0.95;
        m.body.setLinvel({ x: v.x + (((m0.x - q.x) / d) * sp - v.x) * f, y: v.y + (((m0.y - q.y) / d) * sp + 1.5 - v.y) * f + lift, z: v.z + (((m0.z - q.z) / d) * sp - v.z) * f }, true);
      }
    });
    this.bellyAt = belly; this.mouth = 0;
  }
  private bellyAt: (() => P3) | null = null;
  private digest() {
    if (!this.belly.length) return;
    this.belly = this.belly.filter(m => this.sim.marbles.includes(m) && !m.home);
    const at = this.bellyAt ?? (() => this.own(0, this.build.tall * 0.4, 0));
    this.belly.forEach((m, i) => {
      const a = this.t * 2.4 + i * 2.1, c = at(), q = m.body.translation(), to = { x: c.x + Math.cos(a) * 0.9, y: c.y + Math.sin(a * 0.7 + i) * 0.7, z: c.z + Math.sin(a) * 0.9 };
      const f = 7; m.held = true; m.body.setLinvel({ x: (to.x - q.x) * f, y: (to.y - q.y) * f + this.sim.g * this.dt, z: (to.z - q.z) * f }, true);
    });
  }
  /** Lets the marbles in its belly out of its mouth, one after another, in an arc over to the run. */
  protected *burp(mouth: () => P3): Beat {
    if (!this.belly.length) return;
    this.begin('burp'); yield* this.wait(0.5, k => { this.mouth = k * 0.3; }); this.say('burp', mouth());
    while (this.belly.length) {
      const m = this.belly[0], p = mouth();
      // Up through the throat first (a moment's pull to the mouth), then out.
      for (let t = 0; t < 0.6 && far(m.body.translation(), p) > 0.8; t += this.dt) { const q = m.body.translation(); this.mouth = 1; m.body.setLinvel({ x: (p.x - q.x) * 14, y: (p.y - q.y) * 14, z: (p.z - q.z) * 14 }, true); m.held = true; this.belly = this.belly.filter(b => b !== m); yield; if (!this.sim.marbles.includes(m)) break; }
      this.belly = this.belly.filter(b => b !== m);
      if (!this.sim.marbles.includes(m)) continue;
      const to = this.at, dx = to.x - p.x + this.rnd(-3, 3), dz = to.z - p.z + this.rnd(-3, 3), g = this.sim.g, up = 5 * Math.sqrt(g / G0), T = (up + Math.sqrt(Math.max(0.1, up * up + 2 * g * Math.max(0, p.y - to.y)))) / g;
      m.body.setLinvel({ x: dx / T, y: up, z: dz / T }, true);
      yield* this.wait(0.16);
    }
    this.mouth = 0;
  }

  /* ---------- Getting about ---------- */
  protected nav() { return new Nav(this.track, this.sim?.broken ?? this.host.broken ?? new Set(), this.build.girth, this.build.tall); }
  /** The best place to stand to reach `p`, and the way there from where it is (or, with no `here`, from anywhere). */
  protected spot(p: P3, here: XZ | null, reach = this.build.reach): { nav: Nav; cell: number; way: XZ[] } {
    const nav = this.nav(), f = here ? nav.from(here) : null; let best = -1, low = Infinity;
    for (let c = 0; c < nav.cost.length; c++) {
      if (!Number.isFinite(nav.cost[c]) || (f && !Number.isFinite(f.far[c]))) continue;
      const q = nav.at(c), d = Math.hypot(q.x - p.x, q.z - p.z), s = Math.abs(d - reach) * 6 + (f ? f.far[c] * 0.35 : this.rnd(0, 6)) + nav.cost[c] * 2.2 + Math.abs(this.ground(q.x, q.z) - this.ground(p.x, p.z)) * 0.5;
      if (s < low) { low = s; best = c; }
    }
    return { nav, cell: best, way: f && best >= 0 ? nav.way(f, best, here!) : [] };
  }
  /** Goes where it can reach a piece from, and turns to it. */
  protected *approach(piece: number, reach = this.build.reach): Beat {
    const p = this.strike(piece); this.look = p; this.begin('walk');
    if (Math.abs(Math.hypot(p.x - this.x, p.z - this.z) - reach) > 1.5) { const { way } = this.spot(p, this, reach); if (way.length > 1) yield* this.walk(way); }
    yield* this.face(p);
  }
  /** Adds the long way in from the horizon: out from that place, the way that meets least track, water and steep ground. */
  protected fromAfar(o: Way): Way {
    const near = o.from, a0 = Math.atan2(near.z - this.at.z, near.x - this.at.x), track = this.track.placements.flatMap((p, i) => pointsOf(this.track, i).map(q => ({ ...q, n: p.geom.def.role ? 60 : 6 }))); let best = a0, low = Infinity;
    for (let k = -6; k <= 6; k++) {
      const a = a0 + k * 0.17, c = Math.cos(a), s = Math.sin(a); let n = Math.abs(k) * 0.8, y = this.ground(near.x, near.z);
      for (let u = 6; u <= AWAY - 40; u += 6) { const g = this.ground(near.x + c * u, near.z + s * u); n += Math.max(0, Math.abs(g - y) - 2) * 1.5; y = g; }
      for (const q of track) { const dx = q.x - near.x, dz = q.z - near.z, u = dx * c + dz * s; if (u > 0 && Math.abs(dx * s - dz * c) < this.build.girth + 2) n += q.n; }
      if (n < low) { low = n; best = a; }
    }
    const L = Math.max(60, AWAY - Math.hypot(near.x - this.at.x, near.z - this.at.z)), from = { x: near.x + Math.cos(best) * L, z: near.z + Math.sin(best) * L };
    return { from, near, way: [...line(from, near), ...o.way.slice(1)] };
  }
  /** Where it comes from: open ground (or sea) a walk away from where it will first stand, and the way in. */
  protected entrance(near: number, wide: number, reach = this.build.reach): Way {
    const { nav, cell } = this.spot(this.at, null, reach), first = nav.at(cell), f = nav.from(first), sea = this.track.terrain.water; let best = cell, low = Infinity;
    for (let c = 0; c < nav.cost.length; c++) {
      if (!(f.far[c] < Infinity)) continue;
      const q = nav.at(c), d = Math.hypot(q.x - first.x, q.z - first.z), g = this.ground(q.x, q.z), wet = sea - g;
      const s = (d < near ? (near - d) * 6 : 0) + (d > wide ? (d - wide) * 2 : 0) + (nav.crowd[c] ? 40 : 0) + (f.far[c] - d * 2) * 0.25 - (wet > 2 && wet < 9 ? 26 : 0) - clamp((g - this.ground(first.x, first.z)) * 0.6, 0, 8) + this.rnd(0, 9);
      if (s < low) { low = s; best = c; }
    }
    // The way in is the way out from its first place, walked back.
    const way = nav.way(f, best, first).reverse();
    return { from: way[0], way };
  }
  /** The way back to where it came from, or the first stretch of it if that is far. */
  protected homeward(home: XZ, most = 26): XZ[] {
    const nav = this.nav(), f = nav.from(this), c = nav.cell(home), way = nav.way(f, Number.isFinite(f.far[c]) ? c : nav.cell(this), this), out = way.slice(0, 1);
    for (let i = 1, len = 0; i < way.length && len < most; i++) { len += Math.hypot(way[i].x - way[i - 1].x, way[i].z - way[i - 1].z); out.push(way[i]); }
    return out;
  }
  /** Marks deep thumps under the ground at a place, coming nearer. */
  protected *warning(p: XZ, secs = 3, beats = 5): Beat {
    this.begin('warning'); this.say('far', { x: p.x, y: 0, z: p.z }); this.look = this.at; this.x = p.x; this.z = p.z; this.y = this.ground(p.x, p.z);
    for (let i = 0; i < beats; i++) { const k = (i + 1) / beats; this.say('thump', { x: p.x, y: this.y, z: p.z }, 0.3 + 0.7 * k); yield* this.wait((secs / beats) * (1.35 - 0.7 * k)); }
  }
  /** Breaks up out of the ground (or the sea) where it stands. */
  protected *rise(p: XZ, heading: number, secs = 2.2): Beat {
    this.arrive(p, heading); const deep = this.build.tall * 1.15; this.sunk = deep; this.begin('rise');
    this.say(this.track.terrain.water > this.y + 1 ? 'splash' : 'burst', { x: p.x, y: surface(this.sim.terrain, p.x, p.z), z: p.z });
    yield* this.wait(secs, k => { const e = 1 - (1 - k) ** 2.4; this.sunk = deep * (1 - e); this.busy = 9; this.hands = this.build.hands.map((h, i) => { const q = this.own(h[0] + 1.5, h[1] + (i < 2 ? this.build.tall * 0.35 * (1 - k * k) : 0), h[2] * 1.15); return q; }); });
    this.sunk = 0; this.busy = -1;
  }
  protected *roar(secs = 2): Beat {
    this.begin('roar'); this.look = { ...this.at, y: this.y + this.build.tall * 1.2 }; yield* this.wait(0.45); this.say('roar', this.own(this.build.girth, this.build.tall * 0.85, 0));
    this.shove({ x: this.x, y: this.y + 3, z: this.z }, 40, 1.6, 1);
    yield* this.wait(secs, k => { this.mouth = Math.min(1, k * 8, (1 - k) * 5); this.roaring = this.mouth; }); this.mouth = this.roaring = 0; this.look = this.at;
  }
  /** Looks over at the finish, loses interest, waves, and goes off to the horizon. */
  protected *leave(): Beat {
    this.gentle = -1; this.leaving = true; this.begin('bye'); const e = this.track.end; this.look = e; yield* this.face(e, 2.5); yield* this.wait(0.7);
    this.say('bye'); this.begin('wave');
    if (this.hands.length) { this.busy = 1; const b = this.build, hi = () => this.own(b.hands[1][0] + 1, b.tall * 0.95, b.hands[1][2] * 1.25 + Math.sin(this.actT * 11) * 1.4); yield* this.hand(1, hi, 0.4); yield* this.wait(1, () => { this.hands[1] = hi(); }); this.busy = -1; } else yield* this.wait(1);
    yield* this.goAway();
  }

  /* ---------- Moves most of them share ---------- */
  /** A hand (or both) raised high and brought down on a piece. */
  protected *smash(piece: number, both = false, r = 2.2): Beat {
    const p = this.strike(piece), h = this.side(p), b = this.build; this.begin('smash'); this.look = p; this.busy = both ? 9 : h; this.grip[h] = 1;
    const up = (i: number) => () => this.own(b.reach * 0.45, b.tall * 1.12, (i ? 1 : -1) * (both ? 1.2 : 3)), off = both ? 0.9 : 0;
    const hs = Math.sin(this.heading), hc = Math.cos(this.heading), on = (i: number) => () => ({ x: p.x - hs * off * (i ? 1 : -1), y: p.y + 0.4, z: p.z + hc * off * (i ? 1 : -1) });
    const list = both ? [0, 1] : [h], all = function* (this: Creature, f: (i: number) => () => P3, s: number, e?: (k: number) => number): Beat { const g = list.map(i => this.hand(i, f(i), s, 0, e)); for (;;) { const d = g.map(x => x.next().done); if (d.every(Boolean)) return; yield; } }.bind(this);
    yield* all(up, 0.7); yield* this.wait(0.12); this.say('swing', this.hands[h]); this.gentle = -1; yield* all(on, 0.2, k => k * k);
    this.say('slam', p); this.wreck(p, r, piece); this.shove(p, 6, 6); if (p.y - this.ground(p.x, p.z) < 2.5) this.dent(p, 4.5, 1.2);
    yield* this.wait(0.35); this.busy = -1; this.grip[h] = 0; yield* this.wait(0.3);
  }
  /** One arm swept across: what is in its way flies off, whole. */
  protected *sweep(piece: number, r = 2): Beat {
    const p = this.strike(piece), h = this.side(p), d = Math.hypot(p.x - this.x, p.z - this.z), a0 = this.angleTo(p), s = h ? 1 : -1; this.begin('sweep'); this.look = p; this.busy = h;
    const on = (a: number, y: number) => ({ x: this.x + Math.cos(a) * d, y, z: this.z + Math.sin(a) * d });
    yield* this.hand(h, () => on(a0 + s * 1.15, p.y + 2), 0.6); yield* this.wait(0.15); this.say('swing', p); this.gentle = -1;
    let done = false; const T = 0.5;
    for (let t = 0; t < T; t += this.dt) {
      const k = t / T, a = a0 + s * (1.15 - 2.2 * k); this.hands[h] = on(a, p.y + 2 * (1 - k) ** 4); this.actK = k;
      const v = { x: Math.sin(a) * s * 13, y: 5.5, z: -Math.cos(a) * s * 13 };
      if (!done && k > 0.48) { done = true; this.say('slam', p, 0.7); this.wreck(p, r, piece, v); } else if (done && Math.round(t / this.dt) % 5 === 0) this.wreck(this.hands[h], 1.2, -1, v);
      yield;
    }
    yield* this.wait(0.25); this.busy = -1; yield* this.wait(0.3);
  }
  /** Picks a piece up whole. Returns with it in hand; let it go with `drop`. */
  protected *grab(piece: number): Beat {
    const p = this.strike(piece), h = this.side(p); this.begin('grab'); this.look = p; this.busy = h; this.grip[h] = 0;
    yield* this.hand(h, () => p, 0.65, 1); yield* this.wait(0.2, k => { this.grip[h] = k; });
    this.carry(piece, h); this.say('grab', p); this.host.break(this.sim, [piece]);
  }
  protected carried: { piece: number; h: number; held: Held } | null = null;
  protected carry(piece: number, h: number) { const held: Held = { ...this.hands[h] }; this.host.held.set(piece, held); this.carried = { piece, h, held }; }
  /** Keeps what it holds at its hand (called while the hand moves). */
  protected bring() { const c = this.carried; if (c) { const q = this.hands[c.h]; c.held.x = q.x; c.held.y = q.y; c.held.z = q.z; } }
  protected *move(to: () => P3, secs: number, arc = 0): Beat { const g = this.hand(this.carried!.h, to, secs, arc); while (!g.next().done) { this.bring(); yield; } this.bring(); }
  protected drop(v: P3, spin?: P3) { const c = this.carried; if (!c) return; c.held.v = v; if (spin) c.held.spin = spin; this.grip[c.h] = 0; this.carried = null; }
  /** Grabs a piece, sniffs it, takes a bite, and tosses it over its shoulder. */
  protected *munch(piece: number, mouth: () => P3): Beat {
    yield* this.grab(piece); const h = this.busy; if (!this.carried) { this.busy = -1; return; }
    this.begin('munch'); yield* this.move(() => { const m = mouth(), o = this.own(1.6, 0, 0); return { x: m.x + o.x - this.x, y: m.y - 0.3, z: m.z + o.z - this.z }; }, 0.8);
    for (let i = 0; i < 2; i++) { yield* this.wait(0.28, k => { this.mouth = Math.sin(Math.PI * k); this.bring(); }); this.say('chomp', mouth()); }
    this.mouth = 0; this.begin('toss'); const s = h ? 1 : -1, b = this.build;
    yield* this.move(() => this.own(-1, b.tall * 1.1, s * 3.5), 0.35); const c = Math.cos(this.heading), n = Math.sin(this.heading);
    this.say('toss', this.hands[h]); this.drop({ x: -c * 9 - n * s * 3, y: 6, z: -n * 9 + c * s * 3 }, { x: 3, y: 1, z: 4 }); yield* this.wait(0.45); this.busy = -1; yield* this.wait(0.2);
  }
  /** A foot lifted over a low piece and stamped down on it. */
  protected *stomp(piece: number): Beat {
    const p = this.strike(piece), h = this.side(p), f = this.feet[h], g = this.ground(p.x, p.z), from = { x: f.x, y: f.y, z: f.z }; this.begin('stomp'); this.look = p; f.own = true;
    const top = Math.max(p.y + 1.5, g + 4); yield* this.wait(0.7, k => { const e = smooth(k), q = lerp3(from, { x: p.x, y: top, z: p.z }, e); Object.assign(f, q); }); yield* this.wait(0.12); this.gentle = -1;
    yield* this.wait(0.16, k => { f.y = top + (g - top) * k * k; }); this.say('slam', { x: p.x, y: g, z: p.z }); this.wreck({ x: p.x, y: g + 1, z: p.z }, 3, piece); this.shove({ x: p.x, y: g, z: p.z }, 8, 6, 1); this.dent(p, 5.5, 1.6);
    f.y = this.ground(f.x, f.z); yield* this.wait(0.5); f.own = false; f.k = 1; yield* this.wait(0.35);
  }
}
/** Points along a straight line, a few units apart, from `a` to `b`. */
function line(a: XZ, b: XZ): XZ[] { const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 6)); return Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n })); }
export const near = (m: Marble, p: P3, r: number) => far(m.body.translation(), p) < r + MR;
