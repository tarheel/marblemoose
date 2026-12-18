/**
 * Passers-by: animals and other small figures that wander through the scenery and never touch the run. Drawing only:
 * no physics, no effect on marbles, the race or saves. No rendering in here, so tests can run it in Node; the models and
 * their motion are drawn by src/life3d.ts.
 *
 * Each party (one walker, or a small group that walks together) follows a path laid on the ground, planned when it
 * appears: a gently winding line that passes the run at a distance, from far on one side to far on the other, or a loop
 * in deep water for sharks. A path is only used if every point of it stays out of the run's keep-out (the same room
 * round the track, mechanisms and lines that hides props, see scenery.ts), off slopes too steep for its kind, out of
 * water (land kinds) or in water deep enough (sharks), and clear of standing props. When the run changes, a party whose
 * way ahead is now blocked turns round and goes back the way it came, or shrinks away if it is standing in the new
 * keep-out. A few at a time: at most MAX.parties parties and MAX.walkers figures.
 *
 * Time is the view's own (dt per frame), never the race's: it runs while building too, and stops when the page is
 * hidden (the frame loop stops). Nothing is allocated per step; planning (when a party appears) may allocate a little.
 */
import type { Terrain } from './terrain';
import { builtPoints, skinOf, type Built, type Prop, type SkinId } from './scenery';

export type Medium = 'land' | 'water' | 'air';

/**
 * A kind of passer-by. Sizes at scale 1: `r` its footprint radius, `h` its height. `speed` in units a second; `group`
 * how many walk together, `spacing` apart. `slope` the steepest ground it walks on (rise over run). `weight` how often it
 * comes; `max` how many parties of it at once. `pause`: now and then it stops (to graze, to look at the run, to rest).
 * `wind`: it goes the wind's way. `near`: it keeps near props of this kind (butterflies and flowers). `loop`: it circles
 * (sharks). `jump`: a moment's leap out of the water (fish). `slide`: now and then it slides on its belly (penguins).
 */
export interface Species {
  id: string; medium: Medium; r: number; h: number; speed: number; group: [number, number]; spacing: number; slope: number;
  weight: number; max: number;
  pause?: { every: [number, number]; secs: [number, number]; kind: 'graze' | 'look' | 'rest' };
  wind?: boolean; near?: string; loop?: boolean; jump?: boolean; slide?: boolean;
  /** About how long its walk lasts, in seconds (sets the path's length). */
  secs?: number;
}

const sp = (id: string, medium: Medium, r: number, h: number, speed: number, group: [number, number], o: Partial<Species> = {}): Species =>
  ({ id, medium, r, h, speed, group, spacing: 2.2, slope: 0.45, weight: 1, max: 1, ...o });

/** Who passes by, per skin. Sharks and fish come on any skin but the Moon's, wherever there is deep enough water. */
export const PASSERS: Record<SkinId, Species[]> = {
  meadow: [
    sp('deer', 'land', 1.0, 1.7, 1.3, [2, 3], { spacing: 2.6, weight: 3, pause: { every: [5, 10], secs: [3, 6], kind: 'graze' }, secs: 70 }),
    sp('rabbit', 'land', 0.35, 0.5, 1.7, [1, 2], { spacing: 1.4, weight: 3, pause: { every: [3, 6], secs: [1, 3], kind: 'rest' }, secs: 40 }),
    sp('butterfly', 'air', 0.3, 1.4, 1.0, [1, 2], { spacing: 1.2, weight: 2, near: 'flowers', secs: 30 }),
  ],
  desert: [
    sp('tumbleweed', 'land', 0.7, 1.4, 3.2, [1, 1], { weight: 4, max: 2, wind: true, slope: 0.6, secs: 30 }),
    sp('lizard', 'land', 0.4, 0.3, 1.5, [1, 1], { weight: 2, pause: { every: [2, 5], secs: [1, 3], kind: 'rest' }, secs: 40 }),
    sp('tortoise', 'land', 0.7, 0.7, 0.35, [1, 1], { weight: 2, slope: 0.3, pause: { every: [8, 14], secs: [3, 5], kind: 'look' }, secs: 160 }),
  ],
  snow: [
    sp('yeti', 'land', 1.1, 3.0, 0.8, [1, 1], { weight: 2, slope: 0.4, pause: { every: [9, 15], secs: [3, 5], kind: 'look' }, secs: 110 }),
    sp('penguin', 'land', 0.4, 0.9, 0.8, [2, 4], { spacing: 1.5, weight: 3, slope: 0.3, slide: true, secs: 70 }),
  ],
  moon: [
    sp('alien', 'land', 0.5, 1.2, 0.8, [2, 3], { spacing: 1.6, weight: 3, pause: { every: [6, 12], secs: [2, 4], kind: 'look' }, secs: 80 }),
    sp('rover', 'land', 1.2, 1.3, 0.7, [1, 1], { weight: 2, slope: 0.25, pause: { every: [10, 16], secs: [3, 5], kind: 'look' }, secs: 110 }),
    sp('astronaut', 'land', 0.5, 1.2, 0.9, [1, 2], { spacing: 1.8, weight: 2, pause: { every: [8, 14], secs: [2, 4], kind: 'look' }, secs: 90 }),
  ],
  jupiter: [
    // Made-up drifting gas creatures (the old idea of balloon-like life in Jupiter's clouds), and a probe on its parachute.
    sp('floater', 'air', 0.9, 3.2, 0.6, [1, 3], { spacing: 3, weight: 3, slope: 9, wind: true, secs: 120 }),
    sp('probe', 'air', 0.8, 4.5, 0.9, [1, 1], { weight: 1, slope: 9, wind: true, secs: 90 }),
  ],
  candy: [
    sp('gummysnake', 'land', 0.5, 0.4, 0.5, [1, 1], { weight: 3, slope: 0.35, secs: 110 }),
    sp('gingerbread', 'land', 0.5, 1.3, 1.0, [1, 2], { spacing: 1.6, weight: 2, pause: { every: [7, 12], secs: [2, 3], kind: 'look' }, secs: 80 }),
    sp('unicorn', 'land', 1.0, 2.4, 1.6, [1, 2], { spacing: 2.8, weight: 2, slope: 0.4, pause: { every: [8, 14], secs: [2, 4], kind: 'graze' }, secs: 60 }),
  ],
};
export const SWIMMERS: Species[] = [
  sp('shark', 'water', 1.2, 0.8, 2.2, [1, 1], { weight: 3, max: 2, loop: true, secs: 60 }),
  sp('fish', 'water', 0.4, 0.4, 0, [1, 1], { weight: 2, max: 1, jump: true, secs: 1.3 }),
];
/** Who may pass by on a skin. */
export const passersOf = (skin: SkinId): Species[] => [...(PASSERS[skin] ?? PASSERS.meadow), ...(skin === 'moon' || skin === 'jupiter' ? [] : SWIMMERS)];

/** Limits and sizes. */
export const MAX = {
  /** Parties at once, and figures at once (a party of three deer is three). */
  parties: 3, walkers: 5,
  /** Path points: at most this many, this far apart. */
  points: 160, step: 1.5,
  /** Room kept from the run's keep-out (on top of the keep-out itself and the walker's own size), and from props. */
  margin: 2, propRoom: 0.3,
  /** Paths pass the run between these distances (from a point of it), and reach this far either side. */
  passNear: 16, passFar: 55,
  /** Water deep enough for a fin, and for its circle's edge. */
  deep: 1.1, shallow: 0.6,
  /** Seconds to grow on appearing and to shrink on leaving. */
  grow: 1.2,
  /** Seconds between one party leaving and the next coming, and before the first. */
  gap: [3, 8] as [number, number], first: [0.5, 2] as [number, number],
};

/** One party on its way. Its path is `n` points (x, z) in `path`; from `loopFrom` on it is a closed loop (or -1). */
export interface Party {
  active: boolean; spec: Species; n: number; members: number;
  path: Float32Array; len: Float32Array; loopFrom: number;
  /** How far along the path (in units), which way (+1, or -1 once it has turned back), and how fast now. */
  s: number; dir: number; speed: number;
  state: 'walk' | 'pause' | 'leave'; timer: number; pauseKind: 'graze' | 'look' | 'rest' | null;
  /** 0 to 1: grown in, shrinking away. */
  size: number;
  /** Seconds alive, distance walked (for the drawing's steps, hops and rolls), sliding or not. */
  age: number; walked: number; sliding: boolean; slideTimer: number;
  /** Where it looks when it stops to look: a point of the run. */
  lookX: number; lookZ: number;
  /** For sharks: laps left, and the floating marble they are circling (NaN for none). */
  laps: number; lureX: number; lureZ: number; lureWait: number;
  /** Per-member sideways offset, and a seed for small differences between members. */
  side: Float32Array; seed: number;
}

/** A figure's pose for the drawing: where it stands, which way it faces, how big, and what it is doing. */
export interface Pose { x: number; y: number; z: number; heading: number; size: number; moving: boolean; walked: number; age: number; pause: Party['pauseKind']; sliding: boolean; member: number; seed: number }

/** A small seeded random source (mulberry32). */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

type Pt = { x: number; y: number; z: number; r: number };

export class Wander {
  readonly parties: Party[] = [];
  private terrain: Terrain | null = null;
  /** The skin shown (its passers-by come). */
  skin: SkinId = 'meadow';
  private species: Species[] = [];
  private props: { x: number; z: number; r: number; kind: string }[] = [];
  private keep: Pt[] = [];
  private anchors: Pt[] = [{ x: 0, y: 0, z: 0, r: 0 }];
  private wait: number;
  /** The wind's way on this land (tumbleweeds roll with it). */
  wind = { x: 0.8, z: 0.6 };
  private rnd: () => number;
  /** Where the camera looks (set by the view each frame): most new paths pass near it, so they are seen. */
  readonly focus = { x: 0, y: 0, z: 0, r: 0, on: false };
  private scratch = { x: 0, z: 0 };
  private lured = { x: 0, z: 0 };

  constructor(seed = Math.floor(Math.random() * 1e9)) {
    this.rnd = seeded(seed);
    for (let k = 0; k < MAX.parties; k++) this.parties.push({
      active: false, spec: SWIMMERS[0], n: 0, members: 0, path: new Float32Array(2 * MAX.points), len: new Float32Array(MAX.points), loopFrom: -1,
      s: 0, dir: 1, speed: 0, state: 'walk', timer: 0, pauseKind: null, size: 0, age: 0, walked: 0, sliding: false, slideTimer: 0,
      lookX: 0, lookZ: 0, laps: 0, lureX: NaN, lureZ: NaN, lureWait: 0, side: new Float32Array(4), seed: 0,
    });
    this.wait = MAX.first[0] + this.rnd() * (MAX.first[1] - MAX.first[0]);
  }

  /** A new skin or land: everyone leaves at once, and new passers-by come for it. `props` are the land's props for this skin. */
  setLand(skin: SkinId, terrain: Terrain, props: Prop[]) {
    this.skin = skin; this.terrain = terrain; this.species = passersOf(skin);
    const kinds = skinOf(skin).kinds;
    this.props = props.map(p => ({ x: p.x, z: p.z, r: kinds[p.kind].r * p.size, kind: kinds[p.kind].id }));
    for (const p of this.parties) p.active = false;
    this.wait = MAX.first[0] + this.rnd() * (MAX.first[1] - MAX.first[0]);
    // The wind's way: fixed per land, from its seed.
    const a = ((terrain.seed * 2654435761) % 6283) / 1000;
    this.wind = { x: Math.cos(a), z: Math.sin(a) };
  }

  /** The run changed: work out its keep-out again, and turn back or send away anyone now in its way. */
  setRun(run: Built) {
    this.keep = builtPoints(run);
    this.anchors = this.keep.length ? this.keep : [{ x: 0, y: 0, z: 0, r: 0 }];
    for (const p of this.parties) if (p.active && p.state !== 'leave') this.recheck(p);
  }

  /** A marble is floating here: a shark nearby may come and circle it, at a distance. */
  notice(x: number, z: number) {
    for (const p of this.parties) {
      if (!p.active || !p.spec.loop || p.state === 'leave') continue;
      // Never close: if one ever drifts near a shark, the shark goes.
      const here = this.at(p, p.s, this.scratch);
      const d = Math.hypot(here.x - x, here.z - z);
      if (d < 3) { this.leave(p); continue; }
      if (Number.isFinite(p.lureX) && Math.hypot(p.lureX - x, p.lureZ - z) < 3) continue;
      // Not every frame: a try at most every two seconds.
      if (d > 30 || p.age < p.lureWait) continue;
      p.lureWait = p.age + 2;
      this.lure(p, x, z);
    }
  }

  /** How many figures are out now (growing, walking or leaving). */
  get walkers() { let n = 0; for (const p of this.parties) if (p.active) n += p.members; return n; }

  /** Moves everyone on by `dt` seconds; brings someone new now and then. */
  step(dt: number) {
    if (!this.terrain || !(dt > 0)) return;
    for (const p of this.parties) if (p.active) this.move(p, dt);
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = 1 + this.rnd() * 2;                       // if nobody fits now, try again soon
      if (this.spawn()) this.wait = MAX.gap[0] + this.rnd() * (MAX.gap[1] - MAX.gap[0]);
    }
  }

  /** Writes where member `m` of party `p` is and what it is doing into `out`. */
  pose(p: Party, m: number, out: Pose): Pose {
    const s = p.spec.loop || p.spec.jump ? p.s : p.s - p.dir * m * p.spec.spacing;
    this.at(p, s, this.scratch);
    // Facing along the path (the way it walks), from a point a little ahead.
    const ax = this.scratch.x, az = this.scratch.z;
    this.at(p, s + p.dir * 0.6, this.scratch);
    let heading = Math.atan2(this.scratch.x - ax, this.scratch.z - az);
    // Members walk a little to the side of each other.
    const off = p.side[m] ?? 0, nx = Math.cos(heading), nz = -Math.sin(heading);
    out.x = ax + nx * off; out.z = az + nz * off;
    if (p.state === 'pause' && p.pauseKind === 'look') heading = Math.atan2(p.lookX - out.x, p.lookZ - out.z);
    const t = this.terrain!;
    out.y = p.spec.medium === 'water' ? t.water : t.height(out.x, out.z);
    out.heading = heading; out.size = p.size; out.moving = p.state === 'walk' || p.state === 'leave';
    out.walked = p.walked; out.age = p.age; out.pause = p.state === 'pause' ? p.pauseKind : null; out.sliding = p.sliding; out.member = m; out.seed = p.seed + m * 0.37;
    return out;
  }

  /* ---------- Inside ---------- */

  /** The point `s` along a party's path (looping where it loops, held at the ends). */
  private at(p: Party, s: number, out: { x: number; z: number }) {
    const n = p.n, L = p.len;
    if (n === 1) { out.x = p.path[0]; out.z = p.path[1]; return out; }
    if (p.loopFrom >= 0 && s > L[n - 1]) {
      const a = L[p.loopFrom], lap = L[n - 1] - a;
      s = a + ((s - a) % lap);
    }
    s = Math.max(0, Math.min(L[n - 1], s));
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (L[mid] <= s) lo = mid; else hi = mid; }
    const f = L[hi] > L[lo] ? (s - L[lo]) / (L[hi] - L[lo]) : 0;
    out.x = p.path[2 * lo] + (p.path[2 * hi] - p.path[2 * lo]) * f;
    out.z = p.path[2 * lo + 1] + (p.path[2 * hi + 1] - p.path[2 * lo + 1]) * f;
    return out;
  }

  private move(p: Party, dt: number) {
    const S = p.spec;
    p.age += dt;
    if (p.state === 'leave') { p.size -= dt / (MAX.grow * 0.7); if (p.size <= 0) p.active = false; }
    else p.size = Math.min(1, p.size + dt / MAX.grow);
    if (S.jump) { if (p.age >= (S.secs ?? 1.3)) p.active = false; return; }
    if (p.state === 'pause') {
      p.timer -= dt;
      if (p.timer <= 0) { p.state = 'walk'; p.timer = this.pick(S.pause!.every); p.pauseKind = null; }
      return;
    }
    let speed = S.speed;
    if (S.slide) {
      p.slideTimer -= dt;
      if (p.slideTimer <= 0) { p.sliding = !p.sliding; p.slideTimer = p.sliding ? 1.5 + this.rnd() * 1.5 : 3 + this.rnd() * 4; }
      if (p.sliding) speed *= 2.6;
    }
    // A deer group trots off at the end of its walk.
    if (S.id === 'deer' && p.dir > 0 && p.s > p.len[p.n - 1] * 0.7) speed *= 2.2;
    p.speed = speed;
    p.s += p.dir * speed * dt; p.walked += speed * dt;
    if (p.state === 'walk' && S.pause) {
      p.timer -= dt;
      if (p.timer <= 0 && p.s > 4 && p.s < p.len[p.n - 1] - 4) {
        p.state = 'pause'; p.pauseKind = S.pause.kind; p.timer = this.pick(S.pause.secs);
        const a = this.anchors[Math.floor(this.rnd() * this.anchors.length)];
        p.lookX = a.x; p.lookZ = a.z;
      }
    }
    const end = p.len[p.n - 1];
    if (p.loopFrom >= 0) {
      // Circling: count laps; when they are done, the fin sinks.
      if (p.s > end) { p.s -= end - p.len[p.loopFrom]; p.laps--; if (p.laps <= 0) this.leave(p); }
      return;
    }
    // The last member reaches the end (or the start, after turning back): gone.
    const tail = (p.members - 1) * S.spacing;
    if (p.state !== 'leave' && ((p.dir > 0 && p.s >= end + tail) || (p.dir < 0 && p.s <= -tail))) this.leave(p);
  }

  private leave(p: Party) { if (p.state !== 'leave') { p.state = 'leave'; p.pauseKind = null; } }

  private pick(r: [number, number]) { return r[0] + this.rnd() * (r[1] - r[0]); }

  /** Is a figure of radius `r` and height `h` clear here: outside the run's keep-out and its sight cone, and off props? */
  clear(x: number, z: number, r: number, h: number, props = true): boolean {
    for (const q of this.keep) {
      const dx = x - q.x, dz = z - q.z, d2 = dx * dx + dz * dz, room = q.r + r + MAX.margin;
      if (d2 < room * room) return false;
      // Tall ones also keep out of the sight cone (scenery.ts KEEP.sight), so they never stand between the camera and the run.
      if (h > 1.5 && d2 < 1600) { const d = Math.sqrt(d2) - r; if (this.terrain!.height(x, z) + h > q.y + d * 0.5) return false; }
    }
    if (props) for (const p of this.props) { const dx = x - p.x, dz = z - p.z, room = p.r + r * 0.8 + MAX.propRoom; if (dx * dx + dz * dz < room * room) return false; }
    return true;
  }

  /** Can this kind be here: clear, on ground it can walk (or water it can swim)? */
  private fits(S: Species, x: number, z: number, wide: number): boolean {
    const t = this.terrain!, h = t.height(x, z);
    if (S.medium === 'land') {
      if (h < t.water + 0.3) return false;
      const e = S.r + wide;
      if (t.water > -Infinity) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (t.height(x + a * e, z + b * e) < t.water + 0.3) return false;
    }
    if (S.medium === 'water') {
      if (t.water - h < MAX.deep) return false;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (t.water - t.height(x + a * (S.r + 1), z + b * (S.r + 1)) < MAX.shallow) return false;
    }
    return this.clear(x, z, S.r + wide, S.h, S.medium === 'land');
  }

  /** Brings a new party, if one fits under the limits and a path for it can be found. */
  private spawn(): boolean {
    let parties = 0, walkers = 0;
    for (const p of this.parties) if (p.active) { parties++; walkers += p.members; }
    const slot = this.parties.find(p => !p.active);
    if (!slot || parties >= MAX.parties) return false;
    const ok = this.species.filter(S => S.group[0] + walkers <= MAX.walkers && this.parties.filter(p => p.active && p.spec === S).length < S.max);
    if (!ok.length) return false;
    let pick = this.rnd() * ok.reduce((a, S) => a + S.weight, 0), S = ok[0];
    for (const x of ok) { if ((pick -= x.weight) <= 0) { S = x; break; } }
    const members = Math.min(MAX.walkers - walkers, S.group[0] + Math.floor(this.rnd() * (S.group[1] - S.group[0] + 1)));
    if (!this.plan(slot, S, members)) return false;
    Object.assign(slot, { active: true, spec: S, members, dir: 1, speed: S.speed, state: 'walk', pauseKind: null, size: 0, age: 0, walked: 0,
      sliding: false, slideTimer: 2 + this.rnd() * 3, laps: 2 + Math.floor(this.rnd() * 2), lureX: NaN, lureZ: NaN, lureWait: 0, seed: this.rnd() * 100 });
    slot.timer = S.pause ? this.pick(S.pause.every) : 0;
    slot.s = S.loop ? slot.len[slot.loopFrom] : 0;
    for (let m = 0; m < 4; m++) slot.side[m] = m === 0 ? 0 : (m % 2 ? 1 : -1) * S.spacing * 0.45 * (0.7 + this.rnd() * 0.6);
    return true;
  }

  /** Lays a path for a new party: a crossing, a loop in deep water, or a spot to leap from. */
  private plan(p: Party, S: Species, members: number): boolean {
    const wide = members > 1 ? S.spacing * 0.6 : 0;
    for (let tries = 0; tries < 80; tries++) {
      const a = this.focus.on && this.rnd() < 0.7 ? this.focus : this.anchors[Math.floor(this.rnd() * this.anchors.length)];
      if (S.loop || S.jump) {
        // Somewhere in deep water within reach of the run.
        const ang = this.rnd() * Math.PI * 2, d = 14 + this.rnd() * 100, cx = a.x + Math.cos(ang) * d, cz = a.z + Math.sin(ang) * d;
        if (S.jump) { if (!this.fits(S, cx, cz, 0)) continue; p.n = 1; p.path[0] = cx; p.path[1] = cz; p.len[0] = 0; p.loopFrom = -1; return true; }
        if (this.circle(p, S, cx, cz, 5 + this.rnd() * 5, -1)) return true;
        continue;
      }
      let cx = a.x, cz = a.z, nx: number, nz: number, tx: number, tz: number, pass = MAX.passNear + this.rnd() * (MAX.passFar - MAX.passNear) + wide;
      if (S.near) {
        // Butterflies: past a patch of flowers that stands clear of the run.
        const near = this.props.filter(q => q.kind === S.near);
        if (!near.length) return false;
        const f = near[Math.floor(this.rnd() * near.length)];
        cx = f.x; cz = f.z; pass = this.rnd() * 2;
      }
      if (S.wind) { const j = (this.rnd() - 0.5) * 1.2, c = Math.cos(j), sn = Math.sin(j); tx = this.wind.x * c - this.wind.z * sn; tz = this.wind.x * sn + this.wind.z * c; }
      else { const ang = this.rnd() * Math.PI * 2; tx = Math.cos(ang); tz = Math.sin(ang); }
      nx = -tz; nz = tx;
      if (this.rnd() < 0.5) { nx = -nx; nz = -nz; }
      // Later tries lay shorter paths, which fit more easily between hills, water and props.
      const half = Math.min(MAX.points * MAX.step * 0.45, Math.max(14, S.speed * (S.secs ?? 60) / 2)) * (1 - 0.5 * tries / 80);
      const wig = S.near ? 3 : 4 + this.rnd() * 6, freq = S.near ? 0.25 : 0.04 + this.rnd() * 0.04, ph = this.rnd() * 6;
      const n = Math.min(MAX.points, Math.floor(2 * half / MAX.step) + 1);
      let good = true, prevH = NaN;
      for (let k = 0; k < n && good; k++) {
        const u = -half + k * MAX.step, off = pass + wig * Math.sin(u * freq + ph);
        const x = cx + tx * u + nx * off, z = cz + tz * u + nz * off;
        if (!this.fits(S, x, z, wide)) { good = false; break; }
        const h = this.terrain!.height(x, z);
        if (S.medium === 'land' && k > 0 && Math.abs(h - prevH) > S.slope * MAX.step) good = false;
        prevH = h;
        p.path[2 * k] = x; p.path[2 * k + 1] = z;
      }
      if (!good) continue;
      p.n = n; p.loopFrom = -1;
      this.measure(p);
      return true;
    }
    return false;
  }

  /** A loop of radius `r` round (cx, cz), all in deep water and clear; after `lead` points already in the path (or none). */
  private circle(p: Party, S: Species, cx: number, cz: number, r: number, lead: number): boolean {
    const n = Math.max(12, Math.min(40, Math.ceil(2 * Math.PI * r / MAX.step)));
    const from = lead < 0 ? 0 : lead;
    if (from + n + 1 > MAX.points) return false;
    // Start the loop at the angle nearest the last lead point, so the swim in joins it smoothly.
    const a0 = lead > 0 ? Math.atan2(p.path[2 * lead - 1] - cz, p.path[2 * lead - 2] - cx) : 0;
    for (let k = 0; k <= n; k++) {
      const a = a0 + (k / n) * Math.PI * 2, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (!this.fits(S, x, z, 0)) return false;
      p.path[2 * (from + k)] = x; p.path[2 * (from + k) + 1] = z;
    }
    p.n = from + n + 1; p.loopFrom = from;
    this.measure(p);
    return true;
  }

  /** A shark swims over to circle a floating marble, at least 4 away from it, if the water there allows. */
  private lure(p: Party, x: number, z: number) {
    const here = this.at(p, p.s, this.lured), hx = here.x, hz = here.z, keep = { path: Float32Array.from(p.path), n: p.n, loopFrom: p.loopFrom, len: Float32Array.from(p.len) };
    const r = 4.5, ang = Math.atan2(hz - z, hx - x), ex = x + Math.cos(ang) * r, ez = z + Math.sin(ang) * r;
    // A straight swim from where it is to the nearest point of the new circle, then round it.
    const d = Math.hypot(ex - hx, ez - hz), steps = Math.max(1, Math.ceil(d / MAX.step));
    if (steps + 2 > MAX.points / 2) return;
    let ok = true;
    for (let k = 0; k <= steps; k++) {
      const f = k / steps, px = hx + (ex - hx) * f, pz = hz + (ez - hz) * f;
      if (k > 0 && !this.fits(p.spec, px, pz, 0)) { ok = false; break; }
      p.path[2 * k] = px; p.path[2 * k + 1] = pz;
    }
    if (ok && this.circle(p, p.spec, x, z, r, steps + 1)) { p.s = 0; p.lureX = x; p.lureZ = z; p.laps = Math.max(p.laps, 3); return; }
    // No way there: keep circling where it was.
    p.path.set(keep.path); p.n = keep.n; p.loopFrom = keep.loopFrom; p.len.set(keep.len);
  }

  /** Lengths along the path, point by point. */
  private measure(p: Party) {
    p.len[0] = 0;
    for (let k = 1; k < p.n; k++) p.len[k] = p.len[k - 1] + Math.hypot(p.path[2 * k] - p.path[2 * k - 2], p.path[2 * k + 1] - p.path[2 * k - 1]);
  }

  /** After the run changed: shrink away if standing in the way, turn back if the way ahead is blocked. */
  private recheck(p: Party) {
    const S = p.spec, wide = p.members > 1 ? S.spacing * 0.6 : 0, here = this.at(p, p.s, this.scratch);
    if (!this.fits(S, here.x, here.z, 0)) { this.leave(p); return; }
    if (S.jump) return;
    const blocked = (k: number) => !this.fits(S, p.path[2 * k], p.path[2 * k + 1], wide);
    if (p.loopFrom >= 0) { for (let k = p.loopFrom; k < p.n; k++) if (blocked(k)) { this.leave(p); return; } return; }
    const ahead = (dir: number) => {
      for (let k = 0; k < p.n; k++) if ((dir > 0 ? p.len[k] > p.s : p.len[k] < p.s) && blocked(k)) return false;
      return true;
    };
    if (ahead(p.dir)) return;
    if (ahead(-p.dir)) {
      // Turn round: the last becomes the first, so nobody jumps.
      p.s -= p.dir * (p.members - 1) * S.spacing; p.dir = -p.dir;
      for (let a = 0, b = p.members - 1; a < b; a++, b--) { const t = p.side[a]; p.side[a] = p.side[b]; p.side[b] = t; }
      if (p.state === 'pause') { p.state = 'walk'; p.pauseKind = null; }
      return;
    }
    this.leave(p);
  }
}
