/**
 * The eight creatures' builds and scripts (creature.ts has the beats they share): a monster for each scene, the giant
 * house cat and the rival robot. All original. Tune the numbers here; the drawing follows. Notes: docs/handoffs/CREATURES.md.
 */
import { G0 } from '../constants';
import { openMiddleOf, openPointsOf, pointsOf, sheltered } from '../disasters';
import { AWAY, Creature, clamp, far, lerp3, smooth, type Beat, type Host, type P3, type Pace, type Part, type Way } from './creature';
import type { XZ } from './nav';

/** No new move starts after this many seconds: the whole attack stays near half a minute at the most. */
const ENOUGH = 21;

/** Meadow: Mossback, a giant of boulders and moss. Stamps, pounds, sweeps an arm across, and tosses a piece over its shoulder. */
export class Mossback extends Creature {
  readonly kind = 'mossback';
  protected override coming: [number, number, number?] = [28, 40];
  constructor(h: Host, aim: number) { super(h, { tall: 16, girth: 4.2, speed: 6.5, feet: [[0.5, -2.25], [0.5, 2.25]], footR: 1.5, hands: [[2, 3.4, -6.2], [2, 3.4, 6.2]], handR: 1.4, reach: 7, high: 17, stride: 4.4, swing: 0.62, weight: 1, bound: 15, top: 34 }, aim); }
  private mouthAt = () => this.own(5.4, 12.9, 0);
  protected *play(): Beat {
    yield* this.comeIn(); yield* this.face(this.at); yield* this.roar(); yield* this.goFor(this.target, p => this.smash(p, true, 2.6));
    let p = this.next(this, 24); if (p >= 0) yield* this.goFor(p, q => this.munch(q, this.mouthAt));
    if (this.t < ENOUGH && (p = this.next(this, 24)) >= 0) yield* this.goFor(p, q => (openMiddleOf(this.track, q).y - this.ground(this.at.x, this.at.z) < 5 ? this.stomp(q) : this.sweep(q)));
    yield* this.leave();
  }
}

/** Snow: a giant crab of ice. Scuttles sideways, snips posts through, and flings what it catches. */
export class IceCrab extends Creature {
  readonly kind = 'icecrab';
  protected override coming: [number, number, number?] = [28, 40];
  constructor(h: Host, aim: number) {
    const feet: [number, number][] = []; for (const f of [4.4, 1.4, -1.8, -4.7]) feet.push([f, -11.2], [f, 11.2]);
    super(h, { tall: 9, girth: 7.5, speed: 8, feet, footR: 0.55, hands: [[13, 4.6, -5.4], [13, 4.6, 5.4]], handR: 1.3, reach: 13, high: 13, stride: 3.2, swing: 0.3, weight: 0.5, bound: 9, top: 36 }, aim);
  }
  protected override group(i: number) { return ((i >> 1) + i) % 2; }
  /** Sideways, whichever side is nearer to leading. */
  protected override *walk(way: XZ[], speed: Pace = this.build.speed): Beat {
    const p = way[Math.min(way.length - 1, 4)], d = Math.sin(Math.atan2(p.z - this.z, p.x - this.x) - this.heading); this.crabwise = (d >= 0 ? 1 : -1) * 1.25; yield* super.walk(way, speed);
  }
  protected *play(): Beat {
    yield* this.comeIn(); yield* this.face(this.at); yield* this.roar(1.6); yield* this.goFor(this.target, p => this.snip(p));
    let p = this.next(this, 26); if (p >= 0) yield* this.goFor(p, q => this.fling(q));
    if (this.t < ENOUGH && (p = this.next(this, 26)) >= 0) yield* this.goFor(p, q => this.smash(q, true, 2.2));
    if (this.t < ENOUGH - 3 && (p = this.next(this, 24)) >= 0) yield* this.goFor(p, q => this.snip(q));
    yield* this.leave();
  }
  protected override parts(): Part[] {
    const out: Part[] = [[0, 0], [3.4, -3.6], [3.4, 3.6], [-3, -3.4], [-3, 3.4]].map(([f, r]) => ({ ...this.own(f, 5.6, r), r: 2.4 }));
    this.feet.forEach((f, i) => { const hip = this.own(this.build.feet[i][0], 6, Math.sign(this.build.feet[i][1]) * 5); for (const k of [0.15, 0.6]) out.push({ ...lerp3(f, hip, k), r: 0.6 }); });
    this.hands.forEach((h, i) => { const s = this.own(5, 5.4, i ? 5 : -5); out.push({ ...h, r: 1.3, soft: true }, { ...lerp3(h, s, 0.5), r: 1.1, soft: true }); }); return out;
  }
  /** Opens a claw round a piece and snaps it shut. */
  private *snip(piece: number): Beat {
    const p = this.strike(piece), h = this.side(p); this.begin('snip'); this.look = p; this.busy = h; this.grip[h] = 0;
    yield* this.hand(h, () => lerp3(p, this, 0.3), 0.5, 1.5); yield* this.wait(0.15); yield* this.hand(h, () => p, 0.22);
    for (let n = 0; n < 2; n++) { yield* this.wait(0.09, k => { this.grip[h] = k; }); this.say('snip', p); if (!n) { this.wreck(p, 1.8, piece); this.shove(p, 4, 4); } yield* this.wait(0.18, k => { this.grip[h] = 1 - k; }); }
    this.busy = -1; yield* this.wait(0.25);
  }
  private *fling(piece: number): Beat {
    yield* this.grab(piece); if (!this.carried) return; const h = this.busy, s = h ? 1 : -1;
    this.begin('toss'); yield* this.move(() => this.own(9, 13, s * 6), 0.6); for (let i = 0; i < 2; i++) yield* this.move(() => this.own(9, 13 - (i ? 0 : 2), s * (i ? 7 : 3)), 0.22);
    const c = Math.cos(this.heading), n = Math.sin(this.heading); yield* this.move(() => this.own(3, 14.5, s * 12), 0.18);
    this.say('toss', this.hands[h]); this.drop({ x: -n * s * 13 - c * 3, y: 6, z: c * s * 13 - n * 3 }, { x: 4, y: 2, z: 3 }); yield* this.wait(0.3); this.busy = -1; yield* this.wait(0.2);
  }
}

/** Desert: a sand serpent. Bursts up, leaps through the run like a dolphin, bites a piece off and flings it. */
export class Serpent extends Creature {
  readonly kind = 'serpent';
  protected override coming: [number, number, number?] = [16, 24, 12];
  /** The way its head has gone (its body follows along it), how far along it is at each point, and how far its head is. */
  readonly path: P3[] = []; private cum: number[] = []; s = 0;
  static readonly LONG = 45;
  constructor(h: Host, aim: number) { super(h, { tall: 15, girth: 3, speed: 17, feet: [], footR: 0, hands: [], handR: 2, reach: 12, high: 20, stride: 1, swing: 1, weight: 0.8 }, aim); }
  private add(p: P3) { const l = this.path[this.path.length - 1]; this.cum.push(l ? this.cum[this.cum.length - 1] + far(l, p) : 0); this.path.push(p); }
  /** A smooth way on from the end of the path through these points. */
  private through(pts: P3[]) {
    const last = this.path[this.path.length - 1], back = this.path[Math.max(0, this.path.length - 8)], all = [back ?? last, last, ...pts], n = all.length;
    for (let i = 1; i + 1 < n; i++) {
      const a = all[i - 1], b = all[i], c = all[i + 1], d = all[Math.min(n - 1, i + 2)], m = Math.max(4, Math.ceil(far(b, c) / 0.5));
      for (let k = 1; k <= m; k++) { const t = k / m, f = (u: number, v: number, w: number, x: number) => 0.5 * (2 * v + (w - u) * t + (2 * u - 5 * v + 4 * w - x) * t * t + (3 * v - u - 3 * w + x) * t * t * t); this.add({ x: f(a.x, b.x, c.x, d.x), y: f(a.y, b.y, c.y, d.y), z: f(a.z, b.z, c.z, d.z) }); }
    }
  }
  /** The point `back` behind its head along its body. */
  along(back: number): P3 {
    const want = this.s - back, c = this.cum; if (want <= 0) { const p = this.path[0]; return { x: p.x, y: p.y + want, z: p.z }; }
    let lo = 0, hi = c.length - 1; while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (c[m] <= want) lo = m; else hi = m; }
    const q = lerp3(this.path[lo], this.path[hi], clamp((want - c[lo]) / Math.max(1e-6, c[hi] - c[lo])));
    // Reared up it sways, more the higher.
    if (this.sway) { const h = Math.max(0, q.y - this.y) * 0.13 * this.sway, a = this.t * 1.9 - back * 0.12; q.x += -Math.sin(this.heading) * Math.sin(a) * h; q.z += Math.cos(this.heading) * Math.sin(a) * h; }
    return q;
  }
  sway = 0;
  private get end() { return this.cum[this.cum.length - 1]; }
  /** On along the path to its end, breaking what its head goes through. */
  private *go(speed: number, hit = true): Beat {
    let wet = this.under(this.along(0)), n = 0;
    while (this.s < this.end - 0.05) {
      this.s = Math.min(this.end, this.s + speed * this.dt); const p = this.along(0), u = this.under(p);
      if (u !== wet) { wet = u; this.say(u ? 'dive' : 'burst', { x: p.x, y: this.ground(p.x, p.z), z: p.z }); }
      if (hit && !u && n++ % 4 === 0) { if (this.wreck(p, 2.5).length) this.say('slam', p, 0.6); }
      yield;
    }
  }
  private under(p: P3) { return p.y < this.ground(p.x, p.z) - 0.3; }
  private rearTop(p: XZ, face: number): P3 { return { x: p.x + Math.cos(face) * 4.6, y: this.ground(p.x, p.z) + 12.9, z: p.z + Math.sin(face) * 4.6 }; }
  /** Where a leap through a piece goes in and out: the heading that keeps furthest from the start and the finish. */
  private leap(piece: number, from: P3): P3[] {
    const p = this.strike(piece), safe = this.track.placements.flatMap((q, i) => (q.geom.def.role === 'start' || q.geom.def.role === 'finish' ? pointsOf(this.track, i) : [])); let best: P3[] = [], top = -Infinity;
    const g = this.ground(p.x, p.z), h = Math.max(4, p.y - g), w = 6 + h * 0.6;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), at = (u: number): P3 => ({ x: p.x + c * u, y: 0, z: p.z + s * u }), pts = [-w, -w * 0.55, 0, w * 0.55, w].map((u, i) => { const q = at(u); q.y = i === 0 || i === 4 ? this.ground(q.x, q.z) : g + h * (i === 2 ? 1 : 0.68); return q; });
      let clear = 99; for (const q of safe) for (const e of pts) clear = Math.min(clear, far(q, e));
      const score = Math.min(clear, 9) * 3 - Math.hypot(pts[0].x - from.x, pts[0].z - from.z) * 0.12 - Math.abs(pts[0].y - g) - Math.abs(pts[4].y - g); if (score > top) { top = score; best = pts; }
    }
    const i = best[0], o = best[4], c = (o.x - i.x) / (2 * w), s = (o.z - i.z) / (2 * w);
    return [{ x: i.x - c * 4, y: i.y - 7, z: i.z - s * 4 }, i, best[1], best[2], best[3], o, { x: o.x + c * 4, y: o.y - 7, z: o.z + s * 4 }];
  }
  private *rear(p: XZ, face: number): Beat {
    const g = this.ground(p.x, p.z); this.through([{ x: p.x, y: g - 9, z: p.z }, { x: p.x, y: g, z: p.z }, { x: p.x - Math.cos(face), y: g + 7, z: p.z - Math.sin(face) }, { x: p.x + Math.cos(face) * 0.9, y: g + 11.9, z: p.z + Math.sin(face) * 0.9 }, this.rearTop(p, face)]);
    this.x = p.x; this.z = p.z; this.y = g; this.heading = face; yield* this.go(15, false); this.x = p.x; this.z = p.z;
  }
  /** Its head, and what of its body is out of the sand. */
  protected override parts(): Part[] { const out: Part[] = []; for (let i = 0; i < 22; i++) out.push({ ...this.along(i * 2), r: i ? 1.5 : 1.9, soft: i < 3 }); return out; }
  protected *play(): Beat {
    const { from, way } = this.lead, stand = way[way.length - 1], face = Math.atan2(this.at.z - stand.z, this.at.x - stand.x), g0 = this.ground(from.x, from.z);
    // A swelling in the sand runs in from far off.
    this.begin('warning'); this.say('far', { x: from.x, y: g0, z: from.z }); this.x = from.x; this.z = from.z; this.y = g0; this.look = this.at; let n = 0;
    yield* this.wait(3, k => { const i = k * (way.length - 1), a = way[Math.floor(i)], b = way[Math.min(way.length - 1, Math.floor(i) + 1)], u = i % 1; this.x = a.x + (b.x - a.x) * u; this.z = a.z + (b.z - a.z) * u; this.y = this.ground(this.x, this.z); if (n++ % 50 === 0) this.say('thump', this, 0.3 + 0.7 * k); });
    this.add({ x: from.x, y: g0 - 14, z: from.z }); this.add({ x: from.x, y: g0 - 13.5, z: from.z }); this.through([{ x: (from.x + stand.x) / 2, y: g0 - 15, z: (from.z + stand.z) / 2 }]); this.s = this.end;
    this.visible = true; for (let i = 0; i < 9; i++) this.solid(() => this.along(1 + i * 2.6), 1.9);
    this.begin('rise'); yield* this.rear(stand, face); this.sway = 1; this.begin('roar'); yield* this.wait(0.3); this.say('roar', this.along(0)); this.shove(this.at, 40, 1.4, 1); yield* this.wait(1.7, k => { this.mouth = Math.min(1, k * 8, (1 - k) * 5); this.roaring = this.mouth; }); this.roaring = this.mouth = 0;
    this.sway = 0; this.gentle = -1; this.begin('leap'); const dive = this.along(0), c = Math.cos(face + 2.4), s = Math.sin(face + 2.4); this.through([{ x: dive.x + c * 5, y: dive.y - 2, z: dive.z + s * 5 }, { x: dive.x + c * 9, y: this.ground(dive.x + c * 9, dive.z + s * 9), z: dive.z + s * 9 }]);
    this.through([...this.leap(this.target, this.path[this.path.length - 1])]); yield* this.go(this.build.speed); if (this.target >= 0 && !this.sim.broken.has(this.target)) this.wreck(this.at, 2, this.target);
    let p = this.next(this.at, 30);
    if (p >= 0) { this.look = this.strike(p); this.through(this.leap(p, this.along(0))); yield* this.go(this.build.speed); if (!this.sim.broken.has(p)) this.wreck(this.strike(p), 2, p); }
    if ((p = this.next(this.at, 30)) >= 0) {
      // Up again beside a piece: a bite, a shake of the head, and away with it.
      const q = this.strike(p), { nav, cell } = this.spot(q, null, 9), st = nav.at(cell), f = Math.atan2(q.z - st.z, q.x - st.x); this.begin('rise'); this.look = q; this.gentle = p; yield* this.rear(st, f); this.sway = 0.4; yield* this.wait(0.4); this.sway = 0;
      const keep = this.path.length, s0 = this.s; this.begin('bite'); this.mouth = 1; this.through([{ x: q.x, y: q.y + 0.2, z: q.z }]); yield* this.go(26, false); this.mouth = 0.25;
      this.hands = [this.along(-0)]; this.grip = [1]; this.carry(p, 0); this.say('chomp', q); this.host.break(this.sim, [p]); this.shove(q, 4, 4);
      while (this.s > s0) { this.s = Math.max(s0, this.s - 16 * this.dt); this.hands[0] = this.along(0); this.bring(); yield; }
      this.path.length = this.cum.length = keep; const h0 = this.heading;
      yield* this.wait(0.7, k => { this.heading = h0 + Math.sin(k * 14) * 0.5; this.hands[0] = this.along(0); this.bring(); }); this.heading = h0; this.mouth = 1; this.say('toss', this.hands[0]);
      this.drop({ x: -Math.sin(f) * 12, y: 6, z: Math.cos(f) * 12 }, { x: 3, y: 2, z: 3 }); yield* this.wait(0.3); this.mouth = 0;
    } else { const { nav, cell } = this.spot(this.at, null, 12), st = nav.at(cell); yield* this.rear(st, Math.atan2(this.at.z - st.z, this.at.x - st.x)); }
    this.begin('bye'); this.sway = 1; this.look = this.track.end; yield* this.wait(1.5); this.say('bye', this.along(0)); this.begin('sink'); this.say('sink'); this.sway = 0;
    const s1 = this.s, up = this.path[this.path.length - 1].y - this.y + 7; yield* this.wait(1.6, k => { this.s = s1 - up * k * k; }); this.visible = false;
  }
}

/** Moon: the crater beast. It never leaves its crater: six long arms do the reaching, and it breathes marbles in. */
export class CraterBeast extends Creature {
  readonly kind = 'crater';
  protected override plan(): Way { const { nav, cell } = this.spot(this.at, null, 12), p = nav.at(cell); return { from: p, way: [p] }; }
  static readonly ARMS = [0.5, -0.5, 1.45, -1.45, 2.55, -2.55];
  constructor(h: Host, aim: number) { super(h, { tall: 9, girth: 6.5, speed: 1, feet: [], footR: 0, hands: CraterBeast.ARMS.map((a, i) => [Math.cos(a) * 10, 8.5 + (i % 3), Math.sin(a) * 10] as [number, number, number]), handR: 0.8, reach: 13, high: 15, stride: 1, swing: 1, weight: 1 }, aim); }
  /** Where an arm grows out of the ground round its head. */
  root(i: number): P3 { const a = CraterBeast.ARMS[i], q = this.own(Math.cos(a) * 5.6 - 0.6, 0, Math.sin(a) * 5.6); return { ...q, y: q.y - 1 }; }
  protected override side(p: XZ) { let b = 0, low = Infinity; this.hands.forEach((_, i) => { const r = this.root(i), d = Math.hypot(r.x - p.x, r.z - p.z); if (d < low) { low = d; b = i; } }); return b; }
  protected override *approach(piece: number): Beat { this.look = this.strike(piece); yield* this.wait(0.15); }
  private mouthAt = () => this.own(6, 2.6, 0);
  protected override parts(): Part[] {
    const out: Part[] = [{ ...this.own(0, 3, 0), r: 5 }]; if (this.sunk > 4) return out;
    this.hands.forEach((h, i) => { const r = this.root(i); for (const k of [0, 0.35, 0.7]) out.push({ ...lerp3(h, r, k), r: 0.7, soft: true }); }); return out;
  }
  protected *play(): Beat {
    const p = this.lead.from, h = Math.atan2(this.at.z - p.z, this.at.x - p.x); this.heading = h; yield* this.warning(p);
    this.dent(p, 17, 2.6); this.dents = 1; yield* this.rise(p, h, 2.4); yield* this.roar(1.8); yield* this.goFor(this.target, p => this.lash(p));
    let q = this.next(this, 19); if (q >= 0) yield* this.goFor(q, p => this.wield(p));
    if (this.sim.marbles.some(m => !m.home && far(m.body.translation(), this.mouthAt()) < 24)) { yield* this.slurp(this.mouthAt, () => this.own(0, 2, 0), 24, 2.2, 4); yield* this.wait(0.7); yield* this.burp(this.mouthAt); }
    if (this.t < ENOUGH && (q = this.next(this, 19)) >= 0) yield* this.goFor(q, p => this.lash(p));
    this.begin('bye'); this.look = this.track.end; yield* this.wait(1.2); this.say('bye'); this.begin('wave'); yield* this.wait(1.2); this.begin('sink'); this.say('sink'); this.busy = -1; yield* this.wait(1.8, k => { this.sunk = 12 * k * k; }); this.visible = false;
  }
  /** One arm up, and down along a piece like a whip. */
  private *lash(piece: number): Beat {
    const p = this.strike(piece), i = this.side(p), r = this.root(i), over = { x: r.x + (p.x - r.x) * 0.15, y: r.y + 15, z: r.z + (p.z - r.z) * 0.15 }; this.begin('lash'); this.look = p; this.busy = i;
    yield* this.hand(i, () => over, 0.7); yield* this.wait(0.15); this.say('swing', p); this.gentle = -1; yield* this.hand(i, () => ({ ...p, y: p.y + 0.4 }), 0.24, 2, k => k * k);
    this.say('slam', p); this.wreck(p, 2.4, piece); this.wreck(lerp3(p, { ...r, y: p.y }, 0.4), 1.4); this.shove(p, 6, 6); yield* this.wait(0.45); this.busy = -1; yield* this.wait(0.3);
  }
  /** Picks a piece up, waves it about over its head, and lets it fly. */
  private *wield(piece: number): Beat {
    yield* this.grab(piece); if (!this.carried) return; const i = this.busy, r = this.root(i); this.begin('wield');
    for (let k = 0; k < 4; k++) yield* this.move(() => ({ x: r.x + (k % 2 ? 6 : -6) * -Math.sin(this.heading), y: r.y + 14 + (k % 2), z: r.z + (k % 2 ? 6 : -6) * Math.cos(this.heading) }), 0.38, 1);
    const c = Math.cos(this.heading), s = Math.sin(this.heading); this.say('toss', this.hands[i]); this.drop({ x: -c * 11, y: 6, z: -s * 11 }, { x: 4, y: 1, z: 2 }); yield* this.wait(0.4); this.busy = -1; yield* this.wait(0.2);
  }
}

/** Jupiter: a storm jellyfish as big as a house, drifting over the run: it draws marbles up under it, shocks and lifts pieces. */
export class StormJelly extends Creature {
  readonly kind = 'jelly';
  protected override plan(): Way { const a = this.rnd(0, 6.28), from = { x: this.at.x + Math.cos(a) * 26, z: this.at.z + Math.sin(a) * 26 }; return { from, near: from, way: [from] }; }
  protected override parts(): Part[] { return [{ ...this.own(0, 2.5, 0), r: 5.5 }, ...this.hands.map(h => ({ ...h, r: 0.5, soft: true }))]; }
  /** How high its bell floats over the ground, how strongly it is drawing marbles up, and how charged it is. */
  pull = 0; charge = 0;
  constructor(h: Host, aim: number) { super(h, { tall: 26, girth: 7, speed: 7, feet: [], footR: 0, hands: [0, 1, 2, 3, 4, 5].map(i => [Math.cos(i * 1.047 + 0.5) * 4, -13 - (i % 2) * 1.5, Math.sin(i * 1.047 + 0.5) * 4] as [number, number, number]), handR: 0.6, reach: 1, high: 60, stride: 1, swing: 1, weight: 0 }, aim); }
  override get focus(): P3 { const f = super.focus; return { x: f.x, y: this.at.y + 9.5, z: f.z }; }
  override get radius() { return 62; }
  protected override strike(piece: number): P3 { return openMiddleOf(this.track, piece); }
  protected override side(p: XZ) { let b = 0, low = Infinity; this.hands.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < low) { low = d; b = i; } }); return b; }
  /** Drifts over to a place, at its height over what it is after. */
  private *drift(p: P3, secs: number, high = 15): Beat {
    const a = { x: this.x, z: this.z, y: this.air }; this.look = p; this.begin('drift');
    yield* this.wait(secs, k => { const e = smooth(k); this.x = a.x + (p.x - a.x) * e; this.z = a.z + (p.z - a.z) * e; this.air = a.y + (p.y + high - this.y - a.y) * e; });
  }
  protected *play(): Beat {
    const a = Math.atan2(this.lead.from.z - this.at.z, this.lead.from.x - this.at.x), g = this.ground(this.at.x, this.at.z), off = (r: number) => ({ x: this.at.x + Math.cos(a) * r, y: this.at.y, z: this.at.z + Math.sin(a) * r });
    this.arrive(off(AWAY), a + Math.PI); this.y = g; this.air = this.at.y - g + 12; this.say('far', this, 1);
    const h0 = this.air, h1 = this.at.y - g + 17; this.look = this.at; this.begin('drift'); yield* this.wait(6, k => { const e = 1 - (1 - k) ** 2.2, q = off(AWAY + (9 - AWAY) * e); this.x = q.x; this.z = q.z; this.air = h0 + (h1 - h0) * smooth(k); });
    this.begin('roar'); this.say('roar', this.own(0, 2, 0)); yield* this.wait(1.8, k => { this.charge = Math.sin(Math.PI * k); this.roaring = this.charge; }); this.roaring = 0;
    yield* this.shock(this.target); let p = this.next(this.at, 24);
    if (p >= 0) { this.gentle = p; const q = this.strike(p); yield* this.drift({ x: q.x + 2, y: q.y, z: q.z }, 1.8); yield* this.lift(p); }
    yield* this.draw(2.6); if (this.t < ENOUGH && (p = this.next(this, 24)) >= 0) { yield* this.drift(lerp3(this.strike(p), this, 0.4), 1.2); yield* this.shock(p); }
    this.begin('bye'); this.look = this.track.end; yield* this.wait(0.9); this.say('bye', this.own(0, 0, 0)); const up = this.air, x = this.x, z = this.z; this.leaving = true; this.begin('drift'); yield* this.wait(6, k => { const e = k ** 2.2 * AWAY; this.air = up + 60 * k * k; this.x = x + Math.cos(a) * e; this.z = z + Math.sin(a) * e; }); this.visible = false;
  }
  /** Where its last bolt went, and when (for the drawing). */
  bolt: { to: P3; t: number } | null = null;
  private *shock(piece: number): Beat {
    const p = this.strike(piece); this.begin('shock'); this.look = p; yield* this.wait(0.9, k => { this.charge = k; });
    for (let i = 0; i < 3; i++) { this.bolt = { to: { x: p.x + this.rnd(-0.5, 0.5), y: p.y, z: p.z + this.rnd(-0.5, 0.5) }, t: this.t }; this.say('zap', p, i ? 0.4 : 1); if (!i) { this.wreck(p, 2, piece); this.shove(p, 5, 6, 1.4); } yield* this.wait(0.16); }
    yield* this.wait(0.5, k => { this.charge = 1 - k; });
  }
  private *lift(piece: number): Beat {
    yield* this.grab(piece); if (!this.carried) return; const i = this.busy; this.begin('lift'); yield* this.move(() => this.own(1, -4.5, 0), 1.5); yield* this.wait(0.5, () => this.bring());
    const c = this.rnd(0, 6.28); this.say('toss', this.hands[i]); this.drop({ x: Math.cos(c) * 6, y: 1, z: Math.sin(c) * 6 }, { x: 1.5, y: 2, z: 1 }); yield* this.wait(0.3); this.busy = -1;
  }
  /** Marbles under it float up toward its bell (a force, like the tornado's), hang there, and are let fall. */
  private *draw(secs: number): Beat {
    this.begin('draw'); this.say('slurp', this.own(0, -4, 0), 0.6);
    yield* this.wait(secs, k => {
      this.pull = Math.min(1, k * 5, (1 - k) * 8); const f = 1 - Math.exp(-this.dt * 3 * this.pull);
      for (const m of this.sim.marbles) {
        if (m.home) continue; const q = m.body.translation(), dx = this.x - q.x, dz = this.z - q.z, r = Math.hypot(dx, dz), top = this.y + this.air - 3.5; if (r > 11 || q.y > top + 3 || sheltered(this.track, q)) continue;
        const v = m.body.linvel(), w = 3 / Math.max(1.5, r); m.body.setLinvel({ x: v.x + (dx * 0.7 - dz * w - v.x) * f, y: v.y + (clamp((top - q.y) * 1.5, -3, 7) - v.y) * f + this.sim.g * this.dt * this.pull, z: v.z + (dz * 0.7 + dx * w - v.z) * f }, true);
      }
    }); this.pull = 0; yield* this.wait(0.3);
  }
}

/** Candy: a giant gummy bear. Bounces in, flops onto the run, and slurps marbles you can see rolling round inside it. */
export class GummyBear extends Creature {
  readonly kind = 'gummy';
  protected override coming: [number, number, number?] = [30, 42];
  constructor(h: Host, aim: number) { super(h, { tall: 16, girth: 4, speed: 7, feet: [[1.3, -2.35], [1.3, 2.35]], footR: 1.4, hands: [[4.8, 6.4, -3.6], [4.8, 6.4, 3.6]], handR: 1.2, reach: 7, high: 17, stride: 3, swing: 0.4, weight: 0.8 }, aim); }
  private mouthAt = () => this.own(4.6, 11.8, 0);
  /** One bounce to a place. */
  private *hop(p: XZ, high = 5, secs = 0.75): Beat {
    const x = this.x, z = this.z, face = Math.hypot(p.x - x, p.z - z) > 1 ? Math.atan2(p.z - z, p.x - x) : this.heading, h0 = this.heading, d = Math.atan2(Math.sin(face - h0), Math.cos(face - h0));
    yield* this.wait(0.16, k => { this.squash = -0.7 * Math.sin(k * Math.PI / 2); }); this.say('bounce', this, 0.5); const y0 = this.y, y1 = this.ground(p.x, p.z);
    for (let t = 0; t < secs; t += this.dt) { const k = t / secs; this.heading = h0 + d * smooth(k * 1.6); this.x = x + (p.x - x) * k; this.z = z + (p.z - z) * k; this.y = y0 + (y1 - y0) * k; this.air = 0.01 + 4 * high * k * (1 - k); this.squash = 0.45 * Math.sin(Math.PI * Math.min(1, k * 1.4)); yield; }
    this.x = p.x; this.z = p.z; this.air = 0; this.y = y1; this.feet.forEach((f, i) => { const q = this.own(this.build.feet[i][0], 0, this.build.feet[i][1]); f.x = q.x; f.z = q.z; f.y = this.ground(q.x, q.z); f.k = 1; });
    this.say('bounce', this, 1); this.shove(this, 9, 4, 1.2); yield* this.wait(0.3, k => { this.squash = -0.8 * Math.cos(k * Math.PI * 1.5) * (1 - k); }); this.squash = 0;
  }
  /** Bounces along a way: great leaps while it is far off, small ones near the run. */
  protected override *walk(way: XZ[], _pace: Pace = 0): Beat {
    let from = 0, len = 0; for (let i = 1; i < way.length; i++) {
      len += Math.hypot(way[i].x - way[i - 1].x, way[i].z - way[i - 1].z); const off = Math.max(0, Math.hypot(way[i].x - this.at.x, way[i].z - this.at.z) - 40), step = 7 + Math.min(32, off * 0.4);
      if (len - from >= step || i === way.length - 1) { const k = (len - from) / 7; from = len; yield* this.hop(way[i], 3.5 + Math.min(7, k * 1.2), 0.5 + Math.min(0.3, k * 0.05)); }
    }
  }
  protected *play(): Beat {
    const { from, near, way } = this.lead, half = way.findIndex(q => q.x === near!.x && q.z === near!.z) + 1; this.arrive(from, Math.atan2(way[1].z - from.z, way[1].x - from.x)); this.say('far'); this.begin('hop'); yield* this.walk(way.slice(0, half));
    yield* this.face(this.at, 4); yield* this.roar(1.6); this.begin('hop'); yield* this.walk(way.slice(half - 1)); this.gentle = -1; const nav = this.nav();
    if (Number.isFinite(nav.cost[nav.cell(this.at)])) { yield* this.face(this.at, 4); this.begin('flop'); yield* this.hop(this.at, 11, 1.15); this.wreck({ ...this.at, y: this.y + 2 }, 3.4, this.target); this.say('slam', this); this.dent(this, 7, 1.2); } else yield* this.goFor(this.target, p => this.stomp(p));
    if (!this.sim.broken.has(this.target)) this.wreck(this.at, 2, this.target);
    if (this.sim.marbles.some(m => !m.home && far(m.body.translation(), this.mouthAt()) < 20)) yield* this.slurp(this.mouthAt, () => this.own(0.4, 5.6, 0), 20, 2.2, 5);
    const p = this.next(this, 24); if (p >= 0) yield* this.goFor(p, q => this.munch(q, this.mouthAt)); else yield* this.wait(1);
    yield* this.burp(this.mouthAt); yield* this.leave();
  }
  protected override *leave(): Beat { this.gentle = -1; this.leaving = true; this.begin('bye'); this.look = this.track.end; yield* this.face(this.track.end, 3); yield* this.wait(0.5); this.say('bye'); this.begin('wave'); this.busy = 9; const hi = (s: number) => this.own(1.5, 15.5, s * (4.5 + Math.sin(this.actT * 11))); yield* this.wait(1.4, k => { for (const i of [0, 1]) this.hands[i] = lerp3(this.hands[i], hi(i ? 1 : -1), Math.min(1, k * 0.4)); }); this.busy = -1; yield* this.goAway(); }
}

/** Everywhere: a house cat the size of a house. Bats marbles off the track, and pushes a piece over while looking right at you. */
export class GiantCat extends Creature {
  readonly kind = 'cat';
  protected override coming: [number, number, number?] = [30, 42];
  /** Looking at the player; sitting (0 to 1); how high its tail is. */
  stare = false; sit = 0; tail = 1;
  constructor(h: Host, aim: number) { super(h, { tall: 16, girth: 3.4, speed: 8.5, feet: [[5.3, -1.64], [5.3, 1.64], [-6.8, -1.8], [-6.8, 1.8]], footR: 1, hands: [], handR: 1, reach: 11, high: 12, stride: 4.6, swing: 0.36, weight: 0.32, bound: 17, beat: [0.5, 0.4, 0, 0.9], top: 46 }, aim); }
  /** A cat walks left hind, left front, right hind, right front: each foot but one stands. */
  protected override group(i: number) { return i === 0 || i === 3 ? 0 : 1; }
  protected override parts(): Part[] {
    const out: Part[] = [{ ...this.own(4.4, 8, 0), r: 2.3 }, { ...this.own(-0.6, 8, 0), r: 2.2 }, { ...this.own(-5.6, 8 - 3 * this.sit, 0), r: 2.3 }, { ...this.own(10.4, 12.2, 0), r: 2, soft: true }];
    this.feet.forEach((f, i) => { const [a, b] = this.build.feet[i], top = this.own(a * 0.9, 6.4, b); for (const k of [0, 0.5]) { const q = lerp3(f, top, k); out.push({ ...q, y: q.y + 0.8, r: 0.9, soft: i < 2 }); } }); return out;
  }
  private *seat(down: boolean): Beat { const a = this.sit; yield* this.wait(0.55, k => { this.sit = a + ((down ? 1 : 0) - a) * smooth(k); }); }
  private *paw(i: number, to: () => P3, secs: number, arc = 0): Beat { const f = this.feet[i], from = { x: f.x, y: f.y, z: f.z }; f.own = true; yield* this.wait(secs, k => { const e = smooth(k), q = lerp3(from, to(), e); q.y += Math.sin(Math.PI * e) * arc; f.x = q.x; f.y = q.y; f.z = q.z; }); }
  private *down(i: number): Beat { const [a, b] = this.build.feet[i], q = this.own(a, 0, b); q.y = this.ground(q.x, q.z); yield* this.paw(i, () => q, 0.3, 1.2); const f = this.feet[i]; f.own = false; f.k = 1; }
  protected *play(): Beat {
    yield* this.comeIn(); yield* this.face(this.at);
    yield* this.seat(true); this.stare = true; this.begin('meow'); yield* this.wait(0.35); this.say('meow', this.own(12, 13, 0)); yield* this.wait(1.1, k => { this.mouth = Math.sin(Math.PI * k) ** 0.6; }); this.mouth = 0; this.stare = false; this.look = this.at; yield* this.wait(0.3);
    yield* this.goFor(this.target, p => this.nudge(p)); for (let n = 0; n < 2; n++) yield* this.bat();
    let p = this.next(this, 24); if (p >= 0 && this.t < ENOUGH) { yield* this.seat(false); yield* this.goFor(p, q => this.swipe(q)); }
    if (this.t < ENOUGH && (p = this.next(this, 24)) >= 0) { yield* this.seat(false); yield* this.goFor(p, q => this.nudge(q)); }
    yield* this.seat(true); this.begin('lick'); this.say('purr'); const f = this.feet[1]; f.own = true; const face = () => this.own(12.6, 11.6 + Math.sin(this.actT * 7) * 0.5, 0.7); yield* this.paw(1, face, 0.5); yield* this.wait(1.6, () => { Object.assign(f, face()); this.mouth = 0.18 + 0.12 * Math.sin(this.actT * 7); }); this.mouth = 0; yield* this.down(1); yield* this.seat(false);
    yield* this.goAway();
  }
  /** A paw on a piece, a slow push, a look at the player... and over it goes. */
  private *nudge(piece: number): Beat {
    const p = this.strike(piece), i = this.side(p), c = Math.cos(this.heading), s = Math.sin(this.heading); this.begin('nudge'); this.look = p; yield* this.paw(i, () => ({ x: p.x - c * 1.6, y: p.y + 0.3, z: p.z - s * 1.6 }), 0.6, 2); yield* this.wait(0.25);
    this.stare = true; const f = this.feet[i], a = { x: f.x, z: f.z }; for (let n = 0; n < 2; n++) { yield* this.wait(0.35, k => { const e = (n + smooth(k)) * 0.35; f.x = a.x + c * e; f.z = a.z + s * e; }); this.say('step', p, 0.1); yield* this.wait(0.3); }
    yield* this.wait(0.2, k => { f.x = a.x + c * (0.7 + 1.6 * k); f.z = a.z + s * (0.7 + 1.6 * k); }); this.say('slam', p, 0.4); this.wreck(p, 1.3, piece, { x: c * 6, y: 1, z: s * 6 }); this.shove(p, 3.5, 3); yield* this.wait(0.8); this.stare = false; yield* this.down(i);
  }
  /** Bats a marble near it (if there is one). */
  private *bat(): Beat {
    const front = this.own(9, 4, 0), m = this.sim.marbles.filter(q => !q.home && !sheltered(this.track, q.body.translation()) && far(q.body.translation(), front) < 11 && q.body.translation().y < this.y + 13).sort((a, b) => far(a.body.translation(), front) - far(b.body.translation(), front))[0];
    if (!m) return; const at = () => { const q = m.body.translation(); return { x: q.x, y: q.y, z: q.z }; }; const i = this.side(at()), s = i ? 1 : -1; this.begin('bat'); this.look = at();
    const beside = () => { const q = at(), c = Math.cos(this.heading), n = Math.sin(this.heading); this.look = q; return { x: q.x - n * s * 2.6, y: q.y + 1.2, z: q.z + c * s * 2.6 }; }; yield* this.paw(i, beside, 0.35, 1.5); this.say('swing', at(), 0.3); const q = at(), c = Math.cos(this.heading), n = Math.sin(this.heading);
    yield* this.paw(i, () => ({ x: q.x + n * s * 2.4, y: q.y + 0.3, z: q.z - c * s * 2.4 }), 0.13); const k = Math.sqrt(this.sim.g / G0);
    for (const o of this.sim.marbles) { const w = o.body.translation(); if (!o.home && far(w, q) < 1.6) { const mass = o.body.mass(); o.body.applyImpulse({ x: (n * s * 5 + c * 2) * k * mass, y: 3.2 * k * mass, z: (-c * s * 5 + n * 2) * k * mass }, true); } }
    this.say('slam', q, 0.15); yield* this.wait(0.2); yield* this.down(i);
  }
  /** A proper swipe: the piece goes flying. */
  private *swipe(piece: number): Beat {
    const p = this.strike(piece), i = this.side(p), s = i ? 1 : -1, c = Math.cos(this.heading), n = Math.sin(this.heading); this.begin('swipe'); this.look = p; yield* this.paw(i, () => ({ x: p.x - n * s * 4, y: p.y + 3, z: p.z + c * s * 4 }), 0.5, 2);
    yield* this.wait(0.3); this.say('swing', p, 0.6); this.gentle = -1; yield* this.paw(i, () => p, 0.12); this.say('slam', p, 0.5); this.wreck(p, 1.6, piece, { x: n * s * 11 + c * 3, y: 5, z: -c * s * 11 + n * 3 }); this.shove(p, 4, 5); yield* this.paw(i, () => ({ x: p.x + n * s * 4, y: p.y + 1, z: p.z - c * s * 4 }), 0.14); yield* this.wait(0.2); yield* this.down(i);
  }
}

/** Everywhere: Marblebot's grumpy rival, an old sorting robot. It lifts pieces out one by one and lays them in a tidy row. */
export class RivalRobot extends Creature {
  readonly kind = 'robot';
  protected override coming: [number, number, number?] = [30, 42];
  /** How far its treads have gone (left, right), and whether it is cross (red lamp) or pleased. */
  tread = [0, 0]; mood: 'grumpy' | 'scan' | 'happy' | 'cross' = 'grumpy';
  private row: { p: XZ; a: number; n: number } | null = null;
  constructor(h: Host, aim: number) { super(h, { tall: 14, girth: 4.6, speed: 7.5, feet: [], footR: 0, hands: [[5, 5, -5.4], [5, 5, 5.4]], handR: 0.9, reach: 8.5, high: 17, stride: 1, swing: 1, weight: 0.5, top: 36 }, aim); }
  protected override stand() { const x = this.x, z = this.z; super.stand(); const c = Math.cos(this.heading), s = Math.sin(this.heading), on = (x - this.lastAt.x) * c + (z - this.lastAt.z) * s, da = Math.atan2(Math.sin(this.heading - this.lastAt.a), Math.cos(this.heading - this.lastAt.a)); if (Math.abs(on) < 2) { this.tread[0] += on + da * 3; this.tread[1] += on - da * 3; } this.lastAt = { x, z, a: this.heading };
    // Its treads clank and pound as they come round.
    const n = Math.floor(this.tread[0] / (4 + this.speed * 0.22)); if (n !== this.beatN) { this.beatN = n; if (this.speed > 1) this.say('step', this, 0.6 * clamp(1.15 - Math.hypot(this.x - this.at.x, this.z - this.at.z) / (AWAY * 1.2), 0.15)); } }
  private beatN = 0;
  private lastAt = { x: 0, z: 0, a: 0 };
  protected override parts(): Part[] {
    const out: Part[] = []; for (const s of [-3.1, 3.1]) for (const f of [-3, 0, 3]) out.push({ ...this.own(f, 1.6, s), r: 1.4 });
    for (const y of [5, 8]) for (const s of [-1.6, 1.6]) out.push({ ...this.own(0, y, s), r: 1.7 }); out.push({ ...this.own(0.3, 11.6, 0), r: 2, soft: true });
    this.hands.forEach((h, i) => { const s = this.own(0, 8, i ? 3.7 : -3.7); out.push({ ...h, r: 0.8, soft: true }, { ...lerp3(h, s, 0.5), r: 0.7, soft: true }); }); return out;
  }
  protected *play(): Beat {
    for (const s of [-2.6, 2.6]) this.solid(() => this.own(0, 2, s), 2);
    yield* this.comeIn(); yield* this.face(this.at); this.mood = 'scan'; this.begin('scan'); this.say('beep'); yield* this.wait(1.1); this.mood = 'cross'; this.say('buzz', this.own(3, 12, 0)); this.shove(this.at, 25, 0.8, 1); this.begin('roar'); yield* this.wait(1.1, k => { this.roaring = Math.sin(Math.PI * k); }); this.roaring = 0; this.mood = 'grumpy';
    yield* this.sort(this.target); for (let n = 0; n < 3 && this.t < ENOUGH + 1; n++) { const p = this.next(this, 26); if (p < 0) break; yield* this.sort(p); }
    if (this.row) yield* this.face(this.row.p, 3); this.mood = 'happy'; this.begin('happy'); this.look = this.row ? { ...this.row.p, y: this.y } : this.at; this.say('happy', this.own(2, 12, 0)); this.busy = 9; yield* this.wait(1.2, () => { for (const i of [0, 1]) this.hands[i] = lerp3(this.hands[i], this.own(2, 13.5 + Math.sin(this.actT * 12 + i * 3) * 1.2, i ? 5 : -5), 0.08); }); this.busy = -1;
    this.mood = 'grumpy'; yield* this.goAway();
  }
  /** Lifts a piece out whole and lays it down next in the row. */
  private *sort(piece: number): Beat {
    this.gentle = piece; yield* this.approach(piece); if (this.sim.broken.has(piece)) return; yield* this.grab(piece); if (!this.carried) return; const h = this.busy, b = this.build; this.begin('carry'); const held = this.carried.held;
    // The row: along open ground beside where it first stood.
    if (!this.row) {
      const nav = this.nav(); let best = nav.cell(this), low = Infinity;
      for (let c = 0; c < nav.cost.length; c++) { const q = nav.at(c), d = Math.hypot(q.x - this.x, q.z - this.z); if (d > 22 || nav.crowd[c] || !Number.isFinite(nav.cost[c]) || this.track.terrain.water > this.ground(q.x, q.z)) continue; const s = Math.abs(d - 11) + nav.cost[c] * 4; if (s < low) { low = s; best = c; } }
      const q = nav.at(best); this.row = { p: q, a: this.angleTo(q) + Math.PI / 2, n: 0 };
    }
    // Turned so its length lies across the row, level.
    const pts = openPointsOf(this.track, piece), A = pts[0], B = pts[Math.max(0, pts.length - 1)], L = Math.hypot(B.x - A.x, B.y - A.y, B.z - A.z), a = this.row.a + Math.PI / 2, u = L > 0.5 ? { x: (B.x - A.x) / L, y: (B.y - A.y) / L, z: (B.z - A.z) / L } : { x: 1, y: 0, z: 0 }; let v = { x: Math.cos(a), y: 0, z: Math.sin(a) }; if (u.x * v.x + u.z * v.z < 0) v = { x: -v.x, y: 0, z: -v.z };
    const w = 1 + u.x * v.x + u.z * v.z, q = [u.y * v.z, u.z * v.x - u.x * v.z, -u.y * v.x, w], len = Math.hypot(...q) || 1, i = this.row.n++, off = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 3, to = { x: this.row.p.x + Math.cos(this.row.a) * off, z: this.row.p.z + Math.sin(this.row.a) * off };
    yield* this.move(() => this.own(6, b.high * 0.62, h ? 3 : -3), 0.6); held.turn = [q[0] / len, q[1] / len, q[2] / len, q[3] / len]; this.look = { ...to, y: this.y };
    const turn = this.face(to, 3); while (!turn.next().done) { this.hands[h] = lerp3(this.hands[h], this.own(6, b.high * 0.62, h ? 3 : -3), 0.2); this.bring(); yield; }
    const d = Math.hypot(to.x - this.x, to.z - this.z); if (d > b.reach + 2) { const g = this.walk([{ x: this.x, z: this.z }, { x: this.x + ((to.x - this.x) * (d - b.reach)) / d, z: this.z + ((to.z - this.z) * (d - b.reach)) / d }]); while (!g.next().done) { this.hands[h] = this.own(6, b.high * 0.62, h ? 3 : -3); this.bring(); yield; } }
    yield* this.move(() => ({ x: to.x, y: this.ground(to.x, to.z) + 1.1, z: to.z }), 0.55); this.say('set', { x: to.x, y: this.ground(to.x, to.z), z: to.z }); this.drop({ x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: 0 }); yield* this.wait(0.15); this.busy = -1; this.say('beep', this, 0.5);
  }
}

