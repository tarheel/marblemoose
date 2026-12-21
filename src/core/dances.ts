/**
 * Dance moves for the rare scenery creatures (src/core/rare.ts decides when, src/dancer3d.ts draws them). Pure math, no
 * rendering, so tests can check the moves in Node.
 *
 * Every creature has the same skeleton: a pelvis, a spine, a chest, a head, two arms (shoulder, elbow, wrist, a hand
 * shape) and two legs. A pose is a flat list of numbers (channels, see `C`), so poses blend and interpolate simply, and
 * a move is written once for every creature: lengths are in units of the creature's leg length `L` and angles in radians.
 *
 * The creature faces +z, +x is its left, y is up. Signs:
 * - Root: `gx`, `gz` move the whole creature on the ground (steps that travel); `x`, `y`, `z` move the pelvis over the
 *   feet (`y` is down from standing, negative to crouch); `pitch` leans forward, `yaw` turns to its left, `roll` tips its
 *   top to its left. Spine, chest and head turn the same way, each on top of the one below.
 * - Arms (a swing and a twist): `raise` is how far the arm swings up from hanging (0 down, PI/2 level, near PI straight
 *   up); `aim` is which way it swings (0 forward, PI/2 out to its own side, PI back, negative across the front of the
 *   body); `twist` turns the arm about itself (for an arm out to the side, negative turns the elbow's bend from forward
 *   to up, positive to down; for an arm raised forward, positive turns it from up to inward, across the body); `elbow` bends the forearm (0 straight); `wrist` bends the hand; `hand` is a hand shape (`HAND`).
 * - Legs are placed by where the foot goes (the leg bends to reach it): `x` outward from its rest place, `y` up from the
 *   ground, `z` forward, all in L; `yaw` turns the toes outward; `toe` tips the toes up (negative: on tiptoe / pointed);
 *   `knee` turns the knee outward.
 * Left and right are written as each side's own (outward, its own twist), so `mirror` swaps a move to the other side.
 */

/** Hand shapes. */
export const HAND = { relaxed: 0, fist: 1, open: 2, thumb: 3, claw: 4, point: 5 } as const;
export type HandShape = (typeof HAND)[keyof typeof HAND];

/** Channel indexes. Arms and legs are 6 channels each, at `armL`, `armR`, `legL`, `legR`, offsets in `A` and `F`. */
export const C = {
  gx: 0, gz: 1, x: 2, y: 3, z: 4, pitch: 5, yaw: 6, roll: 7,
  spine: 8, chest: 11, head: 14,
  armL: 17, armR: 23, legL: 29, legR: 35,
  mouth: 41, tail: 42,
} as const;
export const A = { raise: 0, aim: 1, twist: 2, elbow: 3, wrist: 4, hand: 5 } as const;
export const F = { x: 0, y: 1, z: 2, yaw: 3, toe: 4, knee: 5 } as const;
export const N = 43;
export type Pose = Float32Array;

export interface ArmSpec { raise?: number; aim?: number; twist?: number; elbow?: number; wrist?: number; hand?: HandShape }
export interface LegSpec { x?: number; y?: number; z?: number; yaw?: number; toe?: number; knee?: number }
type Tri = [number, number, number];
/** A pose written by name; anything left out is the standing pose's. `arms`/`legs` set both sides. */
export interface Spec {
  gx?: number; gz?: number; x?: number; y?: number; z?: number; pitch?: number; yaw?: number; roll?: number;
  spine?: Tri; chest?: Tri; head?: Tri;
  arms?: ArmSpec; l?: ArmSpec; r?: ArmSpec; legs?: LegSpec; lf?: LegSpec; rf?: LegSpec;
  mouth?: number; tail?: number;
}

/** Standing at ease: knees a touch soft, arms hanging a little out from the body, hands relaxed. */
export const STAND: Readonly<Required<Omit<Spec, 'arms' | 'legs'>>> = {
  gx: 0, gz: 0, x: 0, y: -0.03, z: 0, pitch: 0.02, yaw: 0, roll: 0,
  spine: [0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0],
  l: { raise: 0.13, aim: 1.35, twist: 0, elbow: 0.25, wrist: 0, hand: HAND.relaxed },
  r: { raise: 0.13, aim: 1.35, twist: 0, elbow: 0.25, wrist: 0, hand: HAND.relaxed },
  lf: { x: 0, y: 0, z: 0, yaw: 0.12, toe: 0, knee: 0.05 },
  rf: { x: 0, y: 0, z: 0, yaw: 0.12, toe: 0, knee: 0.05 },
  mouth: 0, tail: 0,
};

const putArm = (o: Pose, at: number, a: ArmSpec) => {
  if (a.raise !== undefined) o[at] = a.raise;
  if (a.aim !== undefined) o[at + 1] = a.aim;
  if (a.twist !== undefined) o[at + 2] = a.twist;
  if (a.elbow !== undefined) o[at + 3] = a.elbow;
  if (a.wrist !== undefined) o[at + 4] = a.wrist;
  if (a.hand !== undefined) o[at + 5] = a.hand;
};
const putLeg = (o: Pose, at: number, f: LegSpec) => {
  if (f.x !== undefined) o[at] = f.x;
  if (f.y !== undefined) o[at + 1] = f.y;
  if (f.z !== undefined) o[at + 2] = f.z;
  if (f.yaw !== undefined) o[at + 3] = f.yaw;
  if (f.toe !== undefined) o[at + 4] = f.toe;
  if (f.knee !== undefined) o[at + 5] = f.knee;
};

/** Writes `s` over `base` (a copy of it, or the standing pose). */
export function pose(s: Spec, base?: Pose): Pose {
  const o = base ? Float32Array.from(base) : standing();
  const keys: (keyof typeof C)[] = ['gx', 'gz', 'x', 'y', 'z', 'pitch', 'yaw', 'roll', 'mouth', 'tail'];
  for (const k of keys) { const v = s[k as keyof Spec]; if (typeof v === 'number') o[C[k]] = v; }
  for (const k of ['spine', 'chest', 'head'] as const) { const v = s[k]; if (v) { o[C[k]] = v[0]; o[C[k] + 1] = v[1]; o[C[k] + 2] = v[2]; } }
  if (s.arms) { putArm(o, C.armL, s.arms); putArm(o, C.armR, s.arms); }
  if (s.l) putArm(o, C.armL, s.l);
  if (s.r) putArm(o, C.armR, s.r);
  if (s.legs) { putLeg(o, C.legL, s.legs); putLeg(o, C.legR, s.legs); }
  if (s.lf) putLeg(o, C.legL, s.lf);
  if (s.rf) putLeg(o, C.legR, s.rf);
  return o;
}

let STANDING: Pose | null = null;
/** A fresh copy of the standing pose. */
export function standing(): Pose {
  if (!STANDING) {
    STANDING = new Float32Array(N);
    const o = STANDING;
    o[C.y] = STAND.y; o[C.pitch] = STAND.pitch;
    putArm(o, C.armL, STAND.l); putArm(o, C.armR, STAND.r); putLeg(o, C.legL, STAND.lf); putLeg(o, C.legR, STAND.rf);
  }
  return Float32Array.from(STANDING);
}

/** The same pose done the other way round (left for right). */
export function mirror(p: Pose, out: Pose = new Float32Array(N)): Pose {
  const t = Float32Array.from(p);
  out.set(t);
  for (const k of [C.gx, C.x, C.yaw, C.roll, C.tail]) out[k] = -t[k];
  for (const k of [C.spine, C.chest, C.head]) { out[k + 1] = -t[k + 1]; out[k + 2] = -t[k + 2]; }
  for (let i = 0; i < 6; i++) { out[C.armL + i] = t[C.armR + i]; out[C.armR + i] = t[C.armL + i]; out[C.legL + i] = t[C.legR + i]; out[C.legR + i] = t[C.legL + i]; }
  return out;
}

/** Channels that do not blend: they switch halfway. */
const STEPPED = new Set<number>([C.armL + A.hand, C.armR + A.hand]);

/** Blends `a` toward `b` by `t` (0 to 1) into `out`. */
export function blend(a: Pose, b: Pose, t: number, out: Pose): Pose {
  for (let i = 0; i < N; i++) out[i] = STEPPED.has(i) ? (t < 0.5 ? a[i] : b[i]) : a[i] + (b[i] - a[i]) * t;
  return out;
}

/* ---------- Easing ---------- */

export const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** Gets there fast and settles: a pop. */
export const snap = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3));
/** Starts slow, lands hard: a stomp. */
export const drop = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t);
/** A sine wave squared off a little (`k` < 1 holds longer at the ends). */
export const squarish = (s: number, k = 0.6) => Math.sign(s) * Math.pow(Math.abs(s), k);
const frac = (x: number) => x - Math.floor(x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * A move written as key poses at beats, looping every `len` beats. Between two keys the pose follows the later key's
 * ease ('cr': a Catmull-Rom curve through the keys, fluid; 's': ease in and out, stopping on each key; 'snap': a pop
 * that lands early; 'drop': slow then hard). Ease the same for every channel keeps a planted foot planted between two
 * keys that agree on where it is.
 */
export type Ease = 'cr' | 's' | 'snap' | 'drop' | 'lin';
export interface Key { b: number; p: Pose; ease?: Ease }
export class Clip {
  constructor(readonly keys: Key[], readonly len: number) {}
  sample(beat: number, out: Pose): Pose {
    const K = this.keys, n = K.length, b = beat - Math.floor(beat / this.len) * this.len;
    let i = n - 1;
    for (let k = 0; k < n; k++) if (K[k].b <= b) i = k;
    const j = (i + 1) % n, b0 = K[i].b, b1 = j === 0 ? K[0].b + this.len : K[j].b;
    const span = b1 - b0, u = span > 0 ? (b - b0 + (b < b0 ? this.len : 0)) / span : 0;
    const ease = K[j].ease ?? 's';
    if (ease === 'cr') {
      const p0 = K[(i - 1 + n) % n].p, p1 = K[i].p, p2 = K[j].p, p3 = K[(j + 1) % n].p, t = u, t2 = t * t, t3 = t2 * t;
      for (let c = 0; c < N; c++) {
        if (STEPPED.has(c)) { out[c] = t < 0.5 ? p1[c] : p2[c]; continue; }
        out[c] = 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3);
      }
      return out;
    }
    const t = ease === 's' ? smooth(u) : ease === 'snap' ? snap(u) : ease === 'drop' ? drop(u) : u;
    return blend(K[i].p, K[j].p, t, out);
  }
}
const keys = (list: [number, Pose, Ease?][]): Key[] => list.map(([b, p, ease]) => ({ b, p, ease }));

/* ---------- The moves ---------- */

export type DanceId = 'floss' | 'runningman' | 'elaine' | 'carlton' | 'prisiadka' | 'thriller';
export interface Dance {
  id: DanceId; name: string;
  /** Beats a minute, and how many beats one go of it lasts (it loops inside). */
  bpm: number; beats: number;
  /** The pose at `beat` (0 at the start) into `out`. */
  at(beat: number, out: Pose): Pose;
}

const scratch = new Float32Array(N);

/* Floss: hips swing one way while both straight arms swing the other; the arm that crosses goes in front, the one on
   its own side goes behind, and they swap every beat. Squared-off swings, knees bouncing on each hit. */
const floss: Dance = {
  id: 'floss', name: 'The floss', bpm: 104, beats: 24,
  at(beat, o) {
    o.set(STANDING ?? standing());
    // a = +1: arms to its right (-x), hips to its left; -1 the other way.
    const s = Math.cos(Math.PI * beat), a = Math.tanh(2.4 * s) / Math.tanh(2.4), mid = 1 - a * a;
    // Ease in over the first beat.
    const w = smooth(beat / 1.0);
    o[C.x] = 0.19 * a * w; o[C.y] = lerp(STAND.y, -0.08 + 0.035 * mid, w); o[C.roll] = -0.1 * a * w; o[C.yaw] = 0.1 * a * w;
    o[C.spine + 2] = 0.06 * a * w; o[C.chest + 2] = 0.07 * a * w; o[C.chest + 1] = -0.12 * a * w;
    o[C.head + 1] = -0.12 * a * w; o[C.head + 2] = 0.05 * a * w; o[C.head] = 0.06 * mid * w;
    // Left arm: across the front to its right when a = 1, out and behind when a = -1 (and the right arm the other way round).
    const arm = (at: number, cross: number) => {
      const t = (1 - cross) / 2;                         // 0: crossing in front, 1: own side behind
      o[at + A.raise] = lerp(0.13, 0.75 + 0.17 * (1 - t) * (1 - t), w);
      o[at + A.aim] = lerp(1.35, -1.0 + t * 3.4, w);
      o[at + A.elbow] = lerp(0.25, 0.08 + 0.3 * (1 - t), w); o[at + A.twist] = 0; o[at + A.hand] = HAND.fist; o[at + A.wrist] = 0.1 * w;
    };
    arm(C.armL, a); arm(C.armR, -a);
    o[C.legL + F.x] = 0.12 * w; o[C.legR + F.x] = 0.12 * w;
    o[C.mouth] = 0.35 * w; o[C.tail] = -0.6 * a * w;
    return o;
  },
};

/* Running man: a knee comes up and stamps down as the other foot slides back along the ground, then that foot's knee
   comes up; arms pumping, fists, leaning in. Each leg's cycle is two beats. */
const runLeg = (u: number, o: Pose, at: number) => {
  // u in [0, 2): 0 to .5 stamp down from knee-up; .5 to 1 planted; 1 to 1.5 slide back; 1.5 to 2 knee up again.
  const UP = { y: 0.42, z: 0.26, toe: -0.35 }, PLANT = { z: 0.14 }, BACK = -0.42;
  let y = 0, z = 0, toe = 0;
  if (u < 0.5) { const t = drop(u / 0.5); y = lerp(UP.y, 0, t); z = lerp(UP.z, PLANT.z, t); toe = lerp(UP.toe, 0, t); }
  else if (u < 1) { y = 0; z = PLANT.z; }
  else if (u < 1.5) { const t = smooth((u - 1) / 0.5); z = lerp(PLANT.z, BACK, t); toe = -0.25 * t; }
  else { const t = (u - 1.5) / 0.5, e = smooth(t); y = UP.y * Math.sin(Math.PI / 2 * e) * e; z = lerp(BACK, UP.z, smooth(Math.min(1, t * 1.4))); toe = lerp(-0.25, UP.toe, e); }
  o[at + F.y] = y; o[at + F.z] = z; o[at + F.toe] = toe; o[at + F.x] = 0.02;
};
const runningman: Dance = {
  id: 'runningman', name: 'The running man', bpm: 100, beats: 24,
  at(beat, o) {
    o.set(STANDING ?? standing());
    const w = smooth(beat / 1.0);
    runLeg(frac(beat / 2) * 2, o, C.legL); runLeg(frac((beat + 1) / 2) * 2, o, C.legR);
    // Blend the legs in from standing over the first beat.
    const st = STANDING ?? standing();
    for (const at of [C.legL, C.legR]) for (let k = 0; k < 6; k++) o[at + k] = lerp(st[at + k], o[at + k], w);
    const v = frac(beat);
    o[C.y] = lerp(STAND.y, -0.09 + 0.05 * Math.cos(2 * Math.PI * (v - 0.75)), w);
    o[C.pitch] = 0.12 * w; o[C.z] = -0.04 * w;
    const side = Math.cos(Math.PI * beat);              // +1: left knee up (beat 0)
    o[C.roll] = -0.04 * side * w; o[C.chest + 1] = 0.1 * side * w; o[C.head] = (-0.05 + 0.06 * Math.cos(2 * Math.PI * v)) * w;
    // Arms pump against the legs: left knee up, right arm forward.
    const pump = (at: number, f: number) => {
      o[at + A.raise] = lerp(0.13, 0.3 + 0.32 * (f + 1), w);
      o[at + A.aim] = lerp(1.35, 0.3, w);
      o[at + A.elbow] = lerp(0.25, 1.55 + 0.25 * f, w); o[at + A.hand] = HAND.fist; o[at + A.twist] = 0.15 * w;
    };
    pump(C.armL, -side); pump(C.armR, side);
    o[C.mouth] = 0.25 * w; o[C.tail] = 0.4 * side * w;
    return o;
  },
};

/* The Elaine: hunched, thumbs up, jerky little kicks forward, arms jabbing out stiffly, head jutting; a spasm, a bit
   off the beat on purpose. Popped keys with a twitchy overlay. */
const EL = { pitch: 0.12, y: -0.06, chest: [0.16, 0, 0] as Tri, head: [-0.18, 0, 0] as Tri, mouth: 0.55 };
const elBase = (s: Spec) => pose({ ...EL, ...s, arms: { hand: HAND.thumb, ...s.arms } });
const elaineHalf: [number, Pose, Ease?][] = [
  [0, elBase({ rf: { y: 0.26, z: 0.52, toe: 0.45 }, l: { raise: 0.75, aim: 0.25, elbow: 0.25 }, r: { raise: 0.7, aim: 0.45, elbow: 0.3 }, chest: [-0.06, 0.1, 0], head: [0.12, 0.1, 0], y: -0.02 }), 'snap'],
  [0.5, elBase({ rf: { y: 0.06, z: 0.08 }, arms: { raise: 0.5, aim: 0.55, elbow: 1.95, twist: 0.3 }, chest: [0.26, 0, 0], head: [-0.25, 0, 0.12] }), 'snap'],
  [1, elBase({ lf: { y: 0.2, z: 0.42, toe: 0.4 }, arms: { raise: 1.1, aim: 1.25, elbow: 0.35 }, chest: [0.02, -0.12, 0.08], head: [0.05, -0.2, 0.2] }), 'snap'],
  [1.5, elBase({ lf: { y: 0.05, z: 0.06 }, arms: { raise: 0.45, aim: 0.6, elbow: 1.9, twist: 0.3 }, chest: [0.24, 0, 0], head: [-0.22, 0, -0.1] }), 'snap'],
  [2, elBase({ rf: { y: 0.32, z: 0.58, toe: 0.5 }, arms: { raise: 1.35, aim: 0.1, elbow: 0.15 }, chest: [-0.1, 0, 0], head: [0.18, 0, 0], mouth: 0.85, y: 0 }), 'snap'],
  [2.5, elBase({ rf: { y: 0.04, z: 0.05 }, arms: { raise: 0.55, aim: 0.5, elbow: 2.0, twist: 0.3 }, chest: [0.3, 0.1, 0], head: [-0.28, 0.15, 0] }), 'snap'],
  [3, elBase({ lf: { y: 0.14, z: 0.32, toe: 0.3 }, l: { raise: 0.35, aim: 0.6, elbow: 0.1 }, r: { raise: 0.95, aim: 0.9, elbow: 0.4 }, chest: [0.1, 0.15, -0.1], head: [0, 0.25, -0.15] }), 'snap'],
  [3.5, elBase({ lf: { y: 0.03, z: 0.04 }, arms: { raise: 0.5, aim: 0.6, elbow: 1.85, twist: 0.3 }, chest: [0.22, 0, 0], head: [-0.2, 0, 0.08] }), 'snap'],
];
const elaineClip = new Clip(keys([...elaineHalf, ...elaineHalf.map(([b, p, e]) => [b + 4, mirror(p), e] as [number, Pose, Ease?])]), 8);
const elaine: Dance = {
  id: 'elaine', name: 'The Elaine', bpm: 124, beats: 24,
  at(beat, o) {
    elaineClip.sample(beat, o);
    // Twitches: quick, uneven, never quite in time.
    const j = (f: number, ph: number) => Math.sin(beat * f + ph) * Math.sin(beat * f * 0.37 + ph * 2);
    o[C.chest + 2] += 0.07 * j(7.3, 0.4); o[C.head + 1] += 0.14 * j(5.1, 1.7); o[C.head + 2] += 0.08 * j(9.7, 2.2);
    o[C.armL + A.raise] += 0.1 * j(8.9, 0.3); o[C.armR + A.raise] += 0.1 * j(7.7, 2.9);
    o[C.armL + A.wrist] = 0.25 * j(11, 0.5); o[C.armR + A.wrist] = 0.25 * j(10.3, 1.5);
    o[C.y] += 0.015 * j(6.2, 0.9); o[C.tail] = 0.5 * j(4.3, 0);
    return fadeIn(beat, o);
  },
};

/* The Carlton: step-touch side to side with both arms swinging together across the front of the body, shoulders
   shrugging into it, big grin; then arms up in a V and swinging down across, twice, and back to the swings. */
const carlSwing = (left: boolean, k: number) => {
  // Arms swing to its left (`left`) or right; weight on that side's foot, the other foot tapping in.
  const p = pose({
    x: 0.08, y: -0.08, roll: 0.06, yaw: 0.12, pitch: 0.06,
    spine: [0, 0.08, 0.04], chest: [0.04, 0.18, -0.12], head: [0.02, 0.22, -0.16],
    l: { raise: 0.6, aim: 1.25, elbow: 1.05, twist: 0.6, wrist: -0.3, hand: HAND.open },
    r: { raise: 0.62, aim: -0.45, elbow: 1.15, twist: 0.5, wrist: -0.2, hand: HAND.open },
    lf: { x: 0.08, y: 0, z: 0.02 }, rf: { x: -0.1, y: 0.03 * k, z: 0.04, toe: -0.25 * k },
    mouth: 0.7, tail: 0.5,
  });
  return left ? p : mirror(p);
};
const carltonClip = new Clip(keys([
  [0, carlSwing(true, 1), 'cr'],
  [1, carlSwing(false, 1), 'cr'],
  [2, carlSwing(true, 1), 'cr'],
  [3, carlSwing(false, 1), 'cr'],
  // Arms up in a V, rising on the balls of the feet, head back.
  [4, pose({ y: 0.0, pitch: -0.08, chest: [-0.12, 0, 0], head: [-0.25, 0, 0], arms: { raise: 2.55, aim: 1.05, elbow: 0.2, twist: 0.2, hand: HAND.open }, legs: { x: 0.05, toe: -0.2 }, mouth: 0.9 }), 'snap'],
  // Down, swinging across the front, knees dipping.
  [5, pose({ y: -0.16, pitch: 0.12, chest: [0.15, 0, 0], head: [0.1, 0, 0], arms: { raise: 0.7, aim: -0.45, elbow: 0.55, twist: 0.3, hand: HAND.open }, legs: { x: 0.05 }, mouth: 0.6 }), 's'],
  [6, pose({ y: 0.0, pitch: -0.08, chest: [-0.12, 0.1, 0], head: [-0.25, 0.15, 0], arms: { raise: 2.55, aim: 1.05, elbow: 0.2, twist: 0.2, hand: HAND.open }, legs: { x: 0.05, toe: -0.2 }, mouth: 0.9 }), 'snap'],
  [7, pose({ y: -0.16, pitch: 0.12, chest: [0.15, -0.1, 0], head: [0.1, -0.1, 0], arms: { raise: 0.7, aim: -0.45, elbow: 0.55, twist: 0.3, hand: HAND.open }, legs: { x: 0.05 }, mouth: 0.6 }), 's'],
]), 8);
const carlton: Dance = {
  id: 'carlton', name: 'The Carlton', bpm: 108, beats: 32,
  at(beat, o) {
    carltonClip.sample(beat, o);
    // A bounce on every half beat in the swings.
    const b = frac(beat / 8) * 8;
    if (b < 4) o[C.y] += -0.025 * Math.abs(Math.sin(Math.PI * beat * 2));
    return fadeIn(beat, o);
  },
};

/* Prisiadka (the Cossack squat dance): down in a deep squat, arms folded at shoulder height, kicking one leg out
   straight and then the other with a little hop between; every other bar the arms fling out; a big "Hey!" to finish. */
const SQUAT = -0.5;
const crossed: Pick<Spec, 'l' | 'r'> = {
  l: { raise: 1.5, aim: 0.55, twist: 1.5, elbow: 1.6, hand: HAND.fist },
  r: { raise: 1.42, aim: 0.55, twist: 1.5, elbow: 1.7, hand: HAND.fist },
};
const flung: Pick<Spec, 'l' | 'r'> = {
  l: { raise: 1.5, aim: 1.45, twist: 0, elbow: 0.15, hand: HAND.open },
  r: { raise: 1.5, aim: 1.45, twist: 0, elbow: 0.15, hand: HAND.open },
};
const kick = (arms: Pick<Spec, 'l' | 'r'>, right: boolean) => {
  const p = pose({
    y: SQUAT, pitch: -0.08, chest: [-0.05, 0.04, 0], head: [-0.12, 0.05, 0], ...arms,
    // The kicking foot (right) out straight with its heel near the ground and toes up; the other folded under.
    rf: { x: 0.02, y: 0.1, z: 0.9, toe: 0.8, yaw: 0 }, lf: { x: 0.08, y: 0, z: -0.02, toe: -0.1, knee: 0.35 },
    mouth: 0.45,
  });
  return right ? p : mirror(p);
};
const tuck = (arms: Pick<Spec, 'l' | 'r'>) => pose({ y: SQUAT + 0.1, pitch: -0.05, head: [-0.15, 0, 0], ...arms, legs: { x: 0.08, y: 0.04, z: 0.04, toe: -0.15, knee: 0.35 }, mouth: 0.3 });
const prisClip = new Clip(keys([
  [0, kick(crossed, true), 'snap'], [0.5, tuck(crossed), 'snap'], [1, kick(crossed, false), 'snap'], [1.5, tuck(crossed), 'snap'],
  [2, kick(crossed, true), 'snap'], [2.5, tuck(crossed), 'snap'], [3, kick(crossed, false), 'snap'], [3.5, tuck(crossed), 'snap'],
  [4, kick(flung, true), 'snap'], [4.5, tuck(flung), 'snap'], [5, kick(flung, false), 'snap'], [5.5, tuck(flung), 'snap'],
  [6, kick(flung, true), 'snap'], [6.5, tuck(flung), 'snap'], [7, kick(flung, false), 'snap'], [7.5, tuck(crossed), 'snap'],
]), 8);
const HEY = pose({ y: -0.02, pitch: -0.1, chest: [-0.15, 0, 0], head: [-0.3, 0, 0], arms: { raise: 2.6, aim: 1.2, elbow: 0.15, hand: HAND.open }, legs: { x: 0.12, toe: 0 }, mouth: 1 });
const prisiadka: Dance = {
  id: 'prisiadka', name: 'Prisiadka', bpm: 132, beats: 26,
  at(beat, o) {
    // Down into the squat over the first beat; up with a "Hey!" over the last two.
    if (beat < 1) { prisClip.sample(1, scratch); return blend(STANDING ?? standing(), scratch, smooth(beat), o); }
    prisClip.sample(beat, o);
    const end = this.beats - 2;
    if (beat > end) blend(o, HEY, snap((beat - end) / 0.6), o);
    return o;
  },
};

/* Thriller: zombie. Head snaps and shoulder pops with arms hanging in claws; claws up by one shoulder, shuffling a step
   and a drag to the side and back; then reaching forward, lurching shoulder to shoulder. */
const Z = { pitch: 0.16, y: -0.08, mouth: 0.6 };
const zPop = (k: number) => {
  const s = k % 2 ? -1 : 1;
  return pose({
    ...Z, roll: 0.05 * s, chest: [0.12, 0.1 * s, 0.2 * s], head: [0.12, 0.15 * s, 0.42 * s],
    l: { raise: 0.45 + (s > 0 ? 0.35 : 0), aim: 0.35, elbow: 0.75, twist: 0.6, wrist: -0.5, hand: HAND.claw },
    r: { raise: 0.45 + (s < 0 ? 0.35 : 0), aim: 0.35, elbow: 0.75, twist: 0.6, wrist: -0.5, hand: HAND.claw },
    legs: { x: 0.08 },
  });
};
/** Claws up by its left shoulder, body turned and leaning; stepping to its right (`gx` goes negative). */
const zClaw = (gx: number, lead: number, trail: number, lift: number, x: number) => pose({
  ...Z, gx, x, yaw: -0.2, roll: -0.08, chest: [0.12, 0.2, 0.1], head: [0.1, -0.35, 0.3],
  l: { raise: 1.3, aim: 1.2, elbow: 1.5, twist: -1.0, wrist: -0.6, hand: HAND.claw },
  r: { raise: 1.15, aim: 0.25, elbow: 1.7, twist: 0.3, wrist: -0.6, hand: HAND.claw },
  rf: { x: 0.08 + lead, yaw: 0.3 }, lf: { x: 0.08 - trail, y: lift, toe: -0.2 * Math.sign(lift) },
});
const STEP_W = 0.38;
const thrillerHead: [number, Pose, Ease?][] = [
  [0, zPop(0), 'snap'], [1, zPop(1), 'snap'], [2, zPop(2), 'snap'], [3, zPop(3), 'snap'],
  // Step out to its right (the right foot goes out STEP_W), then drag the left in.
  [4, zClaw(0, STEP_W, 0, 0, -0.16), 'snap'],
  [4.25, zClaw(-STEP_W * 0.5, STEP_W * 0.5, STEP_W * 0.5, 0.1, -0.08), 'lin'],
  [4.5, zClaw(-STEP_W, 0, 0, 0, 0), 'drop'],
  [5, zClaw(-STEP_W, STEP_W, 0, 0, -0.16), 'snap'],
  [5.25, zClaw(-STEP_W * 1.5, STEP_W * 0.5, STEP_W * 0.5, 0.1, -0.08), 'lin'],
  [5.5, zClaw(-2 * STEP_W, 0, 0, 0, 0), 'drop'],
  [6, zClaw(-2 * STEP_W, 0, 0, 0, 0.0), 's'],
];
/** And back the other way: the mirror image, starting from where it got to. */
const thrillerBack: [number, Pose, Ease?][] = thrillerHead.slice(4).map(([b, p, e]) => {
  const m = mirror(p);
  m[C.gx] += -2 * STEP_W;
  return [b + 3, m, e] as [number, Pose, Ease?];
});
const zReach = (k: number) => {
  const s = k % 2 ? -1 : 1;
  return pose({
    ...Z, pitch: 0.25, chest: [0.1, 0.3 * s, 0.1 * s], head: [-0.05, -0.1 * s, 0.3 * s],
    l: { raise: 1.45 + 0.12 * s, aim: 0.15, elbow: 0.35, wrist: -0.4, hand: HAND.claw },
    r: { raise: 1.45 - 0.12 * s, aim: 0.15, elbow: 0.35, wrist: -0.4, hand: HAND.claw },
    legs: { x: 0.08 }, lf: { z: 0.1 * s }, rf: { z: -0.1 * s }, mouth: 0.9,
  });
};
const thrillerClip = new Clip(keys([
  ...thrillerHead, ...thrillerBack,
  [10, zReach(0), 's'], [11, zReach(1), 'snap'], [12, zReach(0), 'snap'], [13, zReach(1), 'snap'], [14, zReach(0), 'snap'], [15, zPop(1), 's'],
]), 16);
const thriller: Dance = {
  id: 'thriller', name: 'Thriller', bpm: 118, beats: 32,
  at(beat, o) { thrillerClip.sample(beat, o); return fadeIn(beat, o); },
};

/** Eases a keyed move in from standing over its first beat. */
function fadeIn(beat: number, o: Pose): Pose {
  if (beat >= 1) return o;
  return blend(STANDING ?? standing(), o, smooth(beat), o);
}

export const DANCES: Record<DanceId, Dance> = { floss, runningman, elaine, carlton, prisiadka, thriller };
export const DANCE_IDS = Object.keys(DANCES) as DanceId[];

/* ---------- Greetings: a wave, or a sign held up ---------- */

/** A wave with its right hand, `t` seconds in; leaning in a little, head tipped, smiling. */
export function wave(t: number, o: Pose): Pose {
  o.set(STANDING ?? standing());
  const w = smooth(t / 0.5), osc = Math.sin(t * 2 * Math.PI * 2.2);
  o[C.armR + A.raise] = lerp(0.13, 2.35, w); o[C.armR + A.aim] = lerp(1.35, 1.25 + 0.18 * osc * w, w);
  o[C.armR + A.twist] = lerp(0, -1.3, w); o[C.armR + A.elbow] = lerp(0.25, 0.75 - 0.25 * osc, w); o[C.armR + A.wrist] = -0.2 * osc * w;
  o[C.armR + A.hand] = w > 0.4 ? HAND.open : HAND.relaxed;
  o[C.roll] = 0.04 * w; o[C.chest + 2] = 0.05 * w; o[C.head + 2] = -0.15 * w; o[C.head] = 0.05 * w;
  o[C.y] = -0.03 - 0.015 * (1 - Math.cos(t * 2 * Math.PI * 1.1)) * w; o[C.mouth] = 0.6 * w;
  o[C.tail] = 0.4 * osc * w;
  return o;
}

/** Holding a sign up in front of its chest in both hands, `t` seconds in; a little shake now and then for emphasis. */
export function holdSign(t: number, o: Pose, raise = 1.0): Pose {
  o.set(STANDING ?? standing());
  const w = smooth(t / 0.7), shake = Math.sin(t * 9) * Math.max(0, Math.sin(t * 0.9 - 1)) * 0.04;
  for (const at of [C.armL, C.armR]) {
    o[at + A.raise] = lerp(0.13, raise, w); o[at + A.aim] = lerp(1.35, 0.75, w); o[at + A.twist] = lerp(0, 0.55, w);
    o[at + A.elbow] = lerp(0.25, 1.25, w); o[at + A.wrist] = 0; o[at + A.hand] = w > 0.6 ? HAND.fist : HAND.relaxed;
  }
  o[C.armL + A.raise] += shake * w; o[C.armR + A.raise] -= shake * w;
  o[C.head] = 0.08 * w; o[C.mouth] = 0.25 * w; o[C.pitch] = 0.02 - 0.03 * w;
  return o;
}

/* ---------- Walking ---------- */

/** One walking step's settings: how far each foot reaches either side of the hip (L), how long it is planted (0 to 1), how high it lifts. */
export interface Stride { reach: number; beta: number; lift: number }
export const STRIDE: Stride = { reach: 0.24, beta: 0.6, lift: 0.08 };
export const strideLen = (S: Stride) => (2 * S.reach) / S.beta;

/**
 * Walking: `pace` is steps taken (in L, from src/core/wander.ts's Pose.pace scaled by the creature's leg length) and
 * `gait` how big the steps are (0 standing, 1 its usual walk). Feet stay planted while down (the leg bends to reach).
 */
export function walk(pace: number, gait: number, o: Pose, S: Stride = STRIDE): Pose {
  o.set(STANDING ?? standing());
  const g = Math.min(1.3, Math.max(0, gait)), len = strideLen(S);
  const foot = (at: number, off: number) => {
    let u = pace / len + off; u -= Math.floor(u);
    let x: number, lift: number;
    if (u < S.beta) { x = 1 - (2 * u) / S.beta; lift = 0; }
    else {
      const w = (u - S.beta) / (1 - S.beta), d = (-2 * (1 - S.beta)) / S.beta;
      x = -1 + 2 * w * w * (3 - 2 * w) + d * w * (1 - w) * (1 - 2 * w); lift = Math.sin(Math.PI * w);
    }
    o[at + F.z] = x * S.reach * g; o[at + F.y] = lift * S.lift * Math.min(1, g); o[at + F.toe] = 0.25 * lift * g - 0.1 * Math.max(0, -x) * g;
    return x;
  };
  const xl = foot(C.legL, 0), xr = foot(C.legR, 0.5);
  const u = pace / len;
  o[C.y] = -0.03 - 0.035 * g * Math.abs(Math.cos(2 * Math.PI * u)) ** 2;
  o[C.roll] = 0.04 * g * Math.sin(2 * Math.PI * (u - S.beta / 2 + 0.25)); o[C.pitch] = 0.05 * g;
  o[C.yaw] = 0.06 * g * Math.sin(2 * Math.PI * u); o[C.chest + 1] = -0.1 * g * Math.sin(2 * Math.PI * u);
  // Arms swing against the legs.
  const arm = (at: number, f: number) => {
    // (A signed swing: forward for more than 0, back for less, at aim 0.)
    o[at + A.raise] = 0.4 * f * g; o[at + A.aim] = 0; o[at + A.elbow] = 0.3 + 0.25 * Math.max(0, f) * g;
  };
  arm(C.armL, -xl); arm(C.armR, -xr);
  o[C.tail] = 0.3 * g * Math.sin(2 * Math.PI * u);
  return o;
}
