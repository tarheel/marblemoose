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
 *
 * Motion is smooth everywhere (2026-12-18): speed eases up and down (and drifts a little), each figure's heading follows
 * the path with a damped spring and a top turn rate, and a pause goes slow down, stop, ease round (to look) and into the
 * pause's pose, then back out the same way before it sets off. The drawing gets how far into its stride it is (`pace`,
 * distance scaled by stride length, see `strideScale`) and how big its steps are (`gait`), so feet can stay planted.
 */
import type { Terrain } from './terrain';
import { builtPoints, skinOf, type Built, type Prop, type SkinId } from './scenery';
import { AIR, newAir, newAirPose, planTakeoff, planLanding, airAt, type Air, type AirPose } from '../candyFlight';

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
  /** Seconds to reach a new speed (MOTION.tau if missing): short for a quick darter. */
  tau?: number;
  /** It hurries over the last part of its walk, this many times its speed (a deer's or unicorn's trot). */
  hurry?: number;
  /**
   * It flies (2026-12-18, Candy's unicorn): now and then, walking alone, it takes off (after `every` seconds of walking,
   * if there is room), and a party arrives by landing with chance `arrive`. See src/candyFlight.ts.
   */
  fly?: { every: [number, number]; arrive: number };
}

const sp = (id: string, medium: Medium, r: number, h: number, speed: number, group: [number, number], o: Partial<Species> = {}): Species =>
  ({ id, medium, r, h, speed, group, spacing: 2.2, slope: 0.45, weight: 1, max: 1, ...o });

/** Who passes by, per skin. Sharks and fish come on any skin but the Moon's, wherever there is deep enough water. */
export const PASSERS: Record<SkinId, Species[]> = {
  meadow: [
    sp('deer', 'land', 1.0, 1.7, 1.3, [2, 3], { spacing: 2.6, weight: 3, pause: { every: [5, 10], secs: [3, 6], kind: 'graze' }, secs: 70, hurry: 2.2 }),
    sp('rabbit', 'land', 0.35, 0.5, 1.7, [1, 2], { spacing: 1.4, weight: 3, pause: { every: [3, 6], secs: [1, 3], kind: 'rest' }, secs: 40 }),
    sp('butterfly', 'air', 0.3, 1.4, 1.0, [1, 2], { spacing: 1.2, weight: 2, near: 'flowers', secs: 30 }),
  ],
  desert: [
    sp('tumbleweed', 'land', 0.7, 1.4, 3.2, [1, 1], { weight: 4, max: 2, wind: true, slope: 0.6, secs: 30 }),
    // Quick darts and still pauses.
    sp('lizard', 'land', 0.4, 0.3, 1.1, [1, 1], { weight: 2, pause: { every: [1.5, 4], secs: [0.8, 2.5], kind: 'rest' }, secs: 40, tau: 0.15 }),
    sp('tortoise', 'land', 0.7, 0.7, 0.35, [1, 1], { weight: 2, slope: 0.3, pause: { every: [8, 14], secs: [3, 5], kind: 'look' }, secs: 160 }),
  ],
  // (No yeti or gingerbread men walk by any more (owner, 2026-12-20): those two are the Snow's and Candy's rare dancers,
  // src/core/rare.ts. Their rigs stay in life3d.ts and the realistic looks, unused.)
  snow: [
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
    sp('unicorn', 'land', 1.0, 2.4, 1.6, [1, 2], { spacing: 2.8, weight: 2, slope: 0.4, pause: { every: [8, 14], secs: [2, 4], kind: 'graze' }, secs: 60, hurry: 1.8, fly: { every: [12, 30], arrive: 0.5 } }),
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
  state: 'walk' | 'pause' | 'leave' | 'up' | 'down'; timer: number; pauseKind: 'graze' | 'look' | 'rest' | null;
  /** 0 to 1: grown in, shrinking away. */
  size: number;
  /** Seconds alive, distance walked (for the drawing's steps, hops and rolls), sliding or not. */
  age: number; walked: number; sliding: boolean; slideTimer: number;
  /** Steps taken: distance over stride scale (see `strideScale`). 0 to 1: into the pause's pose, into a belly slide. */
  pace: number; hold: number; slide: number;
  /** Per member: heading now and how fast it turns (radians a second). */
  head: Float32Array; spin: Float32Array;
  /** Where it looks when it stops to look: a point of the run. */
  lookX: number; lookZ: number;
  /** Seconds left hurrying on after a scare (a disaster nearby; see `scare`). */
  rush?: number;
  /** For sharks: laps left, and the floating marble they are circling (NaN for none). */
  laps: number; lureX: number; lureZ: number; lureWait: number;
  /** Per-member sideways offset, and a seed for small differences between members. */
  side: Float32Array; seed: number;
  /**
   * Flying (state 'up': taking off, 'down': landing): its plan, the plan's clock, whether the take-off's clock runs
   * (it has stopped and found room), whether it has touched down; seconds of walking left before it tries to take off.
   */
  air: Air; airT: number; airGo: boolean; landed: boolean; flyIn: number;
}

/**
 * A figure's pose for the drawing: where it stands, which way it faces, how big, and what it is doing. Added 2026-12-18
 * for smooth gaits: `speed` (units a second now), `gait` (0 standing to 1 at its usual walk, more when it hurries: how
 * big its steps are), `pace` (steps taken, see `strideScale`), `hold` (0 to 1, eased: how far into its pause's pose;
 * `pause` names the pose while `hold` > 0), `turn` (radians a second, + to its left), `slide` (0 to 1, eased).
 */
export interface Pose {
  x: number; y: number; z: number; heading: number; size: number; moving: boolean; walked: number; age: number; pause: Party['pauseKind']; sliding: boolean; member: number; seed: number;
  speed: number; gait: number; pace: number; hold: number; turn: number; slide: number;
  /** Taking off or landing (2026-12-18): `air` holds the pose of the flight (src/candyFlight.ts). */
  airOn: boolean; air: AirPose;
}

/** A fresh pose to write into. */
export const newPose = (): Pose => ({ x: 0, y: 0, z: 0, heading: 0, size: 0, moving: false, walked: 0, age: 0, pause: null, sliding: false, member: 0, seed: 0, speed: 0, gait: 0, pace: 0, hold: 0, turn: 0, slide: 0, airOn: false, air: newAirPose() });

/**
 * Stride length against speed: at speed ratio `g` (1 its usual walk) a figure's strides are this many times its usual
 * stride (shorter when slow, longer when hurrying). `pace` grows by distance over this, so a rig whose step size is
 * `gaitAmp(g)` times its usual keeps its planted feet still on the ground.
 */
export const strideScale = (g: number) => (g < 0.3 ? 0.3 : g <= 1 ? g : Math.sqrt(g));
/** How big the steps are at speed ratio `g`: 0 standing, 1 at its usual walk. */
export const gaitAmp = (g: number) => (g <= 1 ? Math.max(0, g) : Math.sqrt(g));

/** Smooth 0 to 1. */
export const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** An angle brought into -PI to PI. */
export const wrap = (a: number) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

/** Motion settings: seconds to reach a new speed, the heading spring's rate, the top turn rate, seconds into and out of a pause pose. */
export const MOTION = { tau: 0.45, spring: 5, turn: 2.2, hold: 0.8, slide: 0.45, sub: 1 / 30 };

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
  private props: { x: number; z: number; r: number; kind: string; h: number }[] = [];
  private keep: Pt[] = [];
  private anchors: Pt[] = [{ x: 0, y: 0, z: 0, r: 0 }];
  private wait: number;
  /** The wind's way on this land (tumbleweeds roll with it). */
  wind = { x: 0.8, z: 0.6 };
  private rnd: () => number;
  /** Where the camera looks (set by the view each frame): most new paths pass near it, so they are seen. */
  readonly focus = { x: 0, y: 0, z: 0, r: 0, on: false };
  /** Where the camera is (set by the view each frame, if it says): flights keep clear of it. */
  readonly eye = { x: 0, y: 0, z: 0, on: false };
  private scratch = { x: 0, z: 0 };
  private tan0 = { x: 0, z: 0 };
  private tan1 = { x: 0, z: 0 };
  private lured = { x: 0, z: 0 };

  constructor(seed = Math.floor(Math.random() * 1e9)) {
    this.rnd = seeded(seed);
    for (let k = 0; k < MAX.parties; k++) this.parties.push({
      active: false, spec: SWIMMERS[0], n: 0, members: 0, path: new Float32Array(2 * MAX.points), len: new Float32Array(MAX.points), loopFrom: -1,
      s: 0, dir: 1, speed: 0, state: 'walk', timer: 0, pauseKind: null, size: 0, age: 0, walked: 0, sliding: false, slideTimer: 0,
      lookX: 0, lookZ: 0, laps: 0, lureX: NaN, lureZ: NaN, lureWait: 0, side: new Float32Array(4), seed: 0,
      pace: 0, hold: 0, slide: 0, head: new Float32Array(4), spin: new Float32Array(4),
      air: newAir(), airT: 0, airGo: false, landed: false, flyIn: 0,
    });
    this.wait = MAX.first[0] + this.rnd() * (MAX.first[1] - MAX.first[0]);
  }

  /**
   * When false, nobody new comes on their own: only `bring()` brings someone (2026-12-20, the rare dancing creatures,
   * src/core/rare.ts, which keeps its own Wander for its one creature).
   */
  auto = true;

  /**
   * A new skin or land: everyone leaves at once, and new passers-by come for it. `props` are the land's props for this
   * skin; `species`, if given, who may come instead of the skin's passers-by.
   */
  setLand(skin: SkinId, terrain: Terrain, props: Prop[], species?: Species[]) {
    this.skin = skin; this.terrain = terrain; this.species = species ?? passersOf(skin);
    const kinds = skinOf(skin).kinds;
    this.props = props.map(p => ({ x: p.x, z: p.z, r: kinds[p.kind].r * p.size, kind: kinds[p.kind].id, h: kinds[p.kind].h * p.size }));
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
    // (Not while in the air: a flight's plan stands.)
    for (const p of this.parties) if (p.active && p.state !== 'leave' && !this.flying(p)) this.recheck(p);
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

  /**
   * Something loud or exciting happened at (x, z) (a race starting, a volcano, a rocket, the winner coming home): walkers
   * on land within `reach` stop, turn and look at it for `secs`, then walk on (owner, 2026-12-20: passers-by react to the
   * run, kept small). Not those already stopped, leaving, flying or swimming; at most `most` parties.
   */
  gawk(x: number, z: number, reach = 30, secs = 4, most = 3) {
    let n = 0;
    for (const p of this.parties) {
      if (n >= most) break;
      if (!p.active || p.spec.medium !== 'land' || p.state !== 'walk' || p.hold > 0 || p.loopFrom >= 0) continue;
      const here = this.at(p, p.s, this.scratch);
      if (Math.hypot(here.x - x, here.z - z) > reach) continue;
      p.state = 'pause'; p.pauseKind = 'look'; p.timer = secs * (0.8 + this.rnd() * 0.4); p.lookX = x; p.lookZ = z;
      n++;
    }
    return n;
  }

  /**
   * A disaster here (owner, 2026-12-22: the world reacts, subtly): walkers near it stop for a moment to look, then hurry
   * on their way for `secs`, faster than they stroll. Added by the disasters thread.
   */
  scare(x: number, z: number, reach = 45, secs = 7) {
    for (const p of this.parties) {
      if (!p.active || p.spec.medium !== 'land' || p.spec.speed <= 0) continue;
      const here = this.at(p, p.s, this.scratch);
      if (Math.hypot(here.x - x, here.z - z) > reach) continue;
      p.rush = secs;
      if (p.state === 'walk' && p.hold <= 0 && p.loopFrom < 0) { p.state = 'pause'; p.pauseKind = 'look'; p.timer = 0.8 + this.rnd() * 0.6; p.lookX = x; p.lookZ = z; }
    }
  }

  /** How many figures are out now (growing, walking or leaving). */
  get walkers() { let n = 0; for (const p of this.parties) if (p.active) n += p.members; return n; }

  /** Moves everyone on by `dt` seconds; brings someone new now and then. */
  step(dt: number) {
    if (!this.terrain || !(dt > 0)) return;
    // In small steps, so the springs behave the same at any frame rate.
    for (const p of this.parties) if (p.active) for (let t = dt; t > 1e-9; t -= MOTION.sub) this.move(p, Math.min(t, MOTION.sub));
    this.wait -= dt;
    if (this.auto && this.wait <= 0) {
      this.wait = 1 + this.rnd() * 2;                       // if nobody fits now, try again soon
      if (this.spawn()) this.wait = MAX.gap[0] + this.rnd() * (MAX.gap[1] - MAX.gap[0]);
    }
  }

  /** Brings someone now if one fits (whether or not `auto`); the party, or null. */
  bring(): Party | null {
    if (!this.terrain) return null;
    return this.spawn() ? this.parties.find(p => p.active && p.age === 0) ?? null : null;
  }

  /**
   * For the test scenes (2026-12-25): everyone out now goes, and one party of each kind on land or in the air comes at
   * once (as many as there is room for), the same ones on the same paths for the same `seed`. Returns how many came.
   */
  stage(seed: number): number {
    for (const p of this.parties) p.active = false;
    this.rnd = seeded(seed); this.wait = MAX.gap[1];
    let n = 0;
    for (const S of this.species) if (S.medium !== 'water') for (let k = 0; k < 30; k++) if (this.spawn(S)) { n++; break; }
    return n;
  }

  /**
   * Stops a party where it is (slowing down) and turns it to face (x, z), until `release` (2026-12-20, for the rare
   * creatures' dances and greetings). Its pose's `hold` reaches 1 once it has stopped and turned.
   */
  halt(p: Party, x: number, z: number) {
    if (!p.active || p.state === 'leave' || this.flying(p)) return;
    p.state = 'pause'; p.pauseKind = 'look'; p.timer = Infinity; p.lookX = x; p.lookZ = z;
  }
  /** Where a halted party looks (it turns on to follow). */
  lookAt(p: Party, x: number, z: number) { p.lookX = x; p.lookZ = z; }
  /** Lets a halted party walk on. */
  release(p: Party) {
    if (p.state !== 'pause') return;
    p.state = 'walk'; p.timer = p.spec.pause ? this.pick(p.spec.pause.every) : 0;
  }

  /** Writes where member `m` of party `p` is and what it is doing into `out`. */
  pose(p: Party, m: number, out: Pose): Pose {
    this.spot(p, m, this.scratch);
    out.x = this.scratch.x; out.z = this.scratch.z;
    const t = this.terrain!, S = p.spec;
    out.y = S.medium === 'water' ? t.water : t.height(out.x, out.z);
    out.heading = p.head[m]; out.size = p.size; out.moving = p.speed > 0;
    out.walked = p.walked; out.age = p.age; out.pause = p.hold > 0 ? p.pauseKind : null; out.sliding = p.sliding; out.member = m; out.seed = p.seed + m * 0.37;
    const g = S.speed > 0 ? this.ratio(p) : 0;
    out.speed = p.speed; out.gait = gaitAmp(g); out.pace = p.pace; out.hold = ease(p.hold); out.turn = p.spin[m]; out.slide = ease(p.slide);
    out.airOn = (p.state === 'up' && p.airGo) || p.state === 'down';
    if (out.airOn) {
      const a = airAt(p.air, p.airT, out.air);
      out.size *= a.scale;
      // Off the ground (and on it until its walk takes over), the flight says where it is and which way it faces.
      if (a.aloft || p.state === 'up') { out.x = a.x; out.z = a.z; out.y = a.y; out.heading = a.yaw; }
    }
    return out;
  }

  /* ---------- Inside ---------- */

  /** Where member `m` stands (x, z into `out`), and the path's heading there (returned). */
  private spot(p: Party, m: number, out: { x: number; z: number }): number {
    const s = p.spec.loop || p.spec.jump ? p.s : p.s - p.dir * m * p.spec.spacing;
    const heading = this.tangent(p, s);
    this.at(p, s, out);
    // Members walk a little to the side of each other (square to the path, so turning to look never moves them).
    const off = p.side[m] ?? 0;
    out.x += Math.cos(heading) * off; out.z -= Math.sin(heading) * off;
    return heading;
  }

  /** The path's heading at `s`, the way the party goes; at the ends, from the last stretch (never from one point). */
  private tangent(p: Party, s: number): number {
    if (p.n < 2) return 0;
    const L = p.len[p.n - 1], d = 0.6;
    let a = s, b = s + p.dir * d;
    if (p.loopFrom < 0) {
      if (p.dir > 0) { a = Math.max(0, Math.min(L - d, s)); b = a + d; }
      else { a = Math.min(L, Math.max(d, s)); b = a - d; }
    }
    this.at(p, a, this.tan0); this.at(p, b, this.tan1);
    return Math.atan2(this.tan1.x - this.tan0.x, this.tan1.z - this.tan0.z);
  }

  /** Speed ratio for the gait: speed over its usual, plus a little for turning on the spot (it steps round). */
  private ratio(p: Party) { return (p.speed + this.turnStep(p)) / p.spec.speed; }
  /** Turning on the spot counts as a slow walk (its feet step round), at most half its usual speed. */
  private turnStep(p: Party) { return Math.min(Math.abs(p.spin[0]) * p.spec.r * 0.5, p.spec.speed * 0.5); }

  /** A party's figures start facing along the path, standing still in their turn. */
  begin(p: Party) {
    p.pace = 0; p.hold = 0; p.slide = 0;
    for (let m = 0; m < 4; m++) { p.head[m] = m < p.members ? this.spot(p, m, this.scratch) : 0; p.spin[m] = 0; }
  }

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
    // Flying: the plan moves it. A take-off ends out of sight; a landing hands over to the walk at touch-down.
    if (p.state === 'up' && p.airGo) { p.airT += dt; if (p.airT >= p.air.secs) p.active = false; return; }
    if (p.state === 'down') {
      p.airT += dt;
      if (p.airT < p.air.at) { p.head[0] = p.air.yaw[p.air.n - 1]; p.spin[0] = 0; return; }
      if (!p.landed) { p.landed = true; p.speed = AIR.touch; p.head[0] = p.air.gyaw; p.spin[0] = 0; }
      if (p.airT >= p.air.secs) { p.state = 'walk'; p.timer = S.pause ? this.pick(S.pause.every) : 0; }
    }
    // How fast it wants to go: its usual speed, drifting a little, quicker for a slide or a deer's trot; nothing while
    // it stops or stands in a pause's pose.
    let want = S.speed * (1 + 0.07 * Math.sin(p.age * 0.43 + p.seed) + 0.04 * Math.sin(p.age * 1.31 + p.seed * 2.1));
    if (S.slide) {
      p.slideTimer -= dt;
      if (p.slideTimer <= 0) { p.sliding = !p.sliding; p.slideTimer = p.sliding ? 1.5 + this.rnd() * 1.5 : 3 + this.rnd() * 4; }
      p.slide = Math.max(0, Math.min(1, p.slide + (p.sliding ? dt : -dt) / MOTION.slide));
      want *= 1 + 1.6 * p.slide;
    }
    // A deer group (or a unicorn) trots off at the end of its walk.
    if (S.hurry && p.dir > 0 && p.s > p.len[p.n - 1] * 0.7) want *= S.hurry;
    if (p.rush) { p.rush = Math.max(0, p.rush - dt); if (p.state !== 'pause') want *= 1.8; }
    if (p.state === 'up') want = 0;
    if (p.state === 'pause') {
      // Slow to a stop, then ease into the pose; the pause's time runs once it is in it.
      want = 0;
      if (p.speed < 0.12 * S.speed) p.hold = Math.min(1, p.hold + dt / MOTION.hold);
      if (p.hold >= 1) {
        p.timer -= dt;
        if (p.timer <= 0) { p.state = 'walk'; p.timer = S.pause ? this.pick(S.pause.every) : 0; }   // (a look from gawk, for one that never pauses by itself)
      }
    } else if (p.hold > 0) {
      // Out of the pose (and turned back) before it sets off.
      p.hold = Math.max(0, p.hold - dt / MOTION.hold);
      if (p.hold > 0.3) want = 0;
      if (p.hold <= 0) p.pauseKind = null;
    }
    // Facing the way it goes takes priority: it slows while it turns far round (a sharp bend, or turning back).
    const err = Math.abs(wrap(this.tangent(p, p.s) - p.head[0]));
    if (S.medium === 'land') want *= Math.max(0, Math.min(1, 1.4 - err));
    // (Touched down, it sheds its speed over a few trotting steps.)
    p.speed += (want - p.speed) * (1 - Math.exp(-dt / (p.state === 'down' ? 1.1 : S.tau ?? MOTION.tau)));
    if (want === 0 && p.speed < 0.01 * S.speed) p.speed = 0;
    const ds = p.speed * dt;
    p.s += p.dir * ds; p.walked += ds;
    if (S.speed > 0) p.pace += (ds + this.turnStep(p) * dt) / strideScale(this.ratio(p));
    if (p.state === 'up' && p.speed === 0) this.takeOff(p);
    if (p.state === 'walk' && S.fly && p.members === 1 && p.hold <= 0) {
      p.flyIn -= dt;
      if (p.flyIn <= 0) {
        // Only where there is room: it looks ahead to where it would stop (it slows over about its speed times tau).
        p.flyIn = 1;
        if (p.s > 6 && p.s < p.len[p.n - 1] - 14 && this.roomToFly(p, p.s + p.dir * p.speed * (S.tau ?? MOTION.tau))) p.state = 'up';
      }
    }
    if (p.state === 'walk' && S.pause && p.hold <= 0) {
      p.timer -= dt;
      if (p.timer <= 0 && p.s > 4 && p.s < p.len[p.n - 1] - 4) {
        p.state = 'pause'; p.pauseKind = S.pause.kind; p.timer = this.pick(S.pause.secs);
        const a = this.anchors[Math.floor(this.rnd() * this.anchors.length)];
        p.lookX = a.x; p.lookZ = a.z;
      }
    }
    this.steer(p, dt);
    const end = p.len[p.n - 1];
    if (p.loopFrom >= 0) {
      // Circling: count laps; when they are done, the fin sinks.
      if (p.s > end) { p.s -= end - p.len[p.loopFrom]; p.laps--; if (p.laps <= 0) this.leave(p); }
      return;
    }
    // The first member nears the end (or the start, after turning back): it is gone by the time it gets there, so
    // nobody ever stands at the end of the path.
    const near = p.speed * MAX.grow * 0.8 + 0.2;
    if (p.state !== 'leave' && ((p.dir > 0 && p.s >= end - near) || (p.dir < 0 && p.s <= near))) this.leave(p);
  }

  /** Turns each member toward the path's way (or, in a look, toward the run), as a damped spring with a top rate. */
  private steer(p: Party, dt: number) {
    const k = MOTION.spring, look = p.pauseKind === 'look' ? ease(p.hold) : 0;
    for (let m = 0; m < p.members; m++) {
      let want = this.spot(p, m, this.scratch);
      if (look > 0) want += look * wrap(Math.atan2(p.lookX - this.scratch.x, p.lookZ - this.scratch.z) - want);
      const e = wrap(want - p.head[m]);
      let w = p.spin[m] + (k * k * e - 2 * k * p.spin[m]) * dt;
      w = Math.max(-MOTION.turn, Math.min(MOTION.turn, w));
      p.spin[m] = w; p.head[m] += w * dt;
    }
  }

  private leave(p: Party) { if (p.state !== 'leave') p.state = 'leave'; }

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
  private spawn(only?: Species): boolean {
    let parties = 0, walkers = 0;
    for (const p of this.parties) if (p.active) { parties++; walkers += p.members; }
    const slot = this.parties.find(p => !p.active);
    if (!slot || parties >= MAX.parties) return false;
    const ok = this.species.filter(S => (!only || S === only) && S.group[0] + walkers <= MAX.walkers && this.parties.filter(p => p.active && p.spec === S).length < S.max);
    if (!ok.length) return false;
    let pick = this.rnd() * ok.reduce((a, S) => a + S.weight, 0), S = ok[0];
    for (const x of ok) { if ((pick -= x.weight) <= 0) { S = x; break; } }
    const members = Math.min(MAX.walkers - walkers, S.group[0] + Math.floor(this.rnd() * (S.group[1] - S.group[0] + 1)));
    if (!this.plan(slot, S, members)) return false;
    Object.assign(slot, { active: true, spec: S, members, dir: 1, speed: S.speed, state: 'walk', pauseKind: null, size: 0, age: 0, walked: 0,
      sliding: false, slideTimer: 2 + this.rnd() * 3, laps: 2 + Math.floor(this.rnd() * 2), lureX: NaN, lureZ: NaN, lureWait: 0, seed: this.rnd() * 100 });
    slot.timer = S.pause ? this.pick(S.pause.every) : 0;
    // Every member starts on the path (the last at its start), so none stands waiting at an end.
    slot.s = S.loop ? slot.len[slot.loopFrom] : S.jump ? 0 : (members - 1) * S.spacing;
    for (let m = 0; m < 4; m++) slot.side[m] = m === 0 ? 0 : (m % 2 ? 1 : -1) * S.spacing * 0.45 * (0.7 + this.rnd() * 0.6);
    this.begin(slot);
    // A flier: walks a while before it may take off; or, alone, comes in by landing at the start of its walk.
    slot.airGo = false; slot.landed = false; slot.airT = 0;
    if (S.fly) {
      slot.flyIn = this.pick(S.fly.every);
      if (members === 1 && this.rnd() < S.fly.arrive) {
        // Somewhere near the start of its walk, coming round either way, where the way in is clear.
        const turn = (this.rnd() < 0.5 ? -1 : 1) * (0.15 + 0.2 * this.rnd()), end = slot.len[slot.n - 1];
        search: for (let s0 = 0; s0 <= 20 && s0 < end - 30; s0 += 4) for (const way of [1, -1]) {
          const at = this.at(slot, s0, this.scratch), x = at.x, z = at.z;
          if (!this.spotClear(S, x, z)) continue search;
          planLanding(slot.air, x, this.terrain!.height(x, z), z, this.tangent(slot, s0), way * turn);
          if (this.airClear(slot.air)) { slot.s = s0; this.begin(slot); slot.state = 'down'; slot.size = 1; slot.speed = 0; break search; }
        }
      }
    }
    return true;
  }

  /** Is it in the air (or about to leave it): its plan moves it, the run's changes do not. */
  private flying(p: Party) { return (p.state === 'up' && p.airGo) || (p.state === 'down' && !p.landed); }

  /** Would a take-off from `s` along the path, facing the path's way, have room? */
  private roomToFly(p: Party, s: number) {
    const at = this.at(p, s, this.lured), x = at.x, z = at.z;
    if (!this.spotClear(p.spec, x, z)) return false;
    planTakeoff(p.air, x, this.terrain!.height(x, z), z, this.tangent(p, s), 0.25);
    return this.airClear(p.air);
  }

  /** Stopped where it means to take off: plans the flight from here; if there is no room, it walks on. */
  private takeOff(p: Party) {
    const S = p.spec, at = this.at(p, p.s, this.scratch), x = at.x, z = at.z;
    const turn = (this.rnd() < 0.5 ? -1 : 1) * (0.15 + 0.2 * this.rnd());
    planTakeoff(p.air, x, this.terrain!.height(x, z), z, p.head[0], turn);
    if (this.spotClear(S, x, z) && this.airClear(p.air)) { p.airGo = true; p.airT = 0; return; }
    p.state = 'walk'; p.flyIn = 3 + this.rnd() * 4;
  }

  /** A take-off or touch-down spot: clear of the run (with room to spare), water and props, and nearly level. */
  private spotClear(S: Species, x: number, z: number): boolean {
    if (!this.fits(S, x, z, 2)) return false;
    const t = this.terrain!, h = t.height(x, z);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      if (Math.abs(t.height(x + Math.cos(a) * 1.6, z + Math.sin(a) * 1.6) - h) > 0.45) return false;
    }
    return true;
  }

  /**
   * A flight's path keeps clear: above the ground (well above it away from the spot), out of the run's room (with its
   * height), over props and trees, and away from the camera.
   */
  airClear(A: Air): boolean {
    const t = this.terrain!;
    for (let i = 0; i < A.n; i += 2) {
      const x = A.x[i], y = A.y[i], z = A.z[i], away = Math.hypot(x - A.gx, z - A.gz), g = t.height(x, z);
      // (Near the spot it is low: it climbs away or glides in gently; farther off, well clear of the ground.)
      if (y < g - 0.02 || y < g + Math.min(1.5, 0.1 * (away - 3))) return false;
      for (const q of this.keep) {
        const d = Math.hypot(x - q.x, z - q.z);
        if (d < q.r + 4 + MAX.margin && y < q.y + q.r + 6) return false;
      }
      for (const q of this.props) if (Math.hypot(x - q.x, z - q.z) < q.r + 1.4 && y < t.height(q.x, q.z) + q.h + 1.2) return false;
      if (this.eye.on && Math.hypot(x - this.eye.x, y - this.eye.y, z - this.eye.z) < 9) return false;
    }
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
    // (About to take off: it walks on instead, and finds out below whether its way is still clear.)
    if (p.state === 'up') { p.state = 'walk'; p.flyIn = 3; }
    const blocked = (k: number) => !this.fits(S, p.path[2 * k], p.path[2 * k + 1], wide);
    if (p.loopFrom >= 0) { for (let k = p.loopFrom; k < p.n; k++) if (blocked(k)) { this.leave(p); return; } return; }
    const ahead = (dir: number) => {
      for (let k = 0; k < p.n; k++) if ((dir > 0 ? p.len[k] > p.s : p.len[k] < p.s) && blocked(k)) return false;
      return true;
    };
    if (ahead(p.dir)) return;
    if (ahead(-p.dir)) {
      // Turn round: the last becomes the first, so nobody jumps. Sides flip with the way (they are measured to the
      // right of it), and each figure keeps its own heading and turns round on the spot (steer, and the slow-down for
      // a big turn in move).
      p.s -= p.dir * (p.members - 1) * S.spacing; p.dir = -p.dir;
      for (let a = 0, b = p.members - 1; a < b; a++, b--) {
        let t = p.side[a]; p.side[a] = p.side[b]; p.side[b] = t;
        t = p.head[a]; p.head[a] = p.head[b]; p.head[b] = t;
        t = p.spin[a]; p.spin[a] = p.spin[b]; p.spin[b] = t;
      }
      for (let m = 0; m < p.members; m++) p.side[m] = -p.side[m];
      if (p.state === 'pause') { p.state = 'walk'; p.timer = this.pick(S.pause!.every); }
      return;
    }
    this.leave(p);
  }
}
