import * as THREE from 'three';
import { part, merge, type Part } from './scenery3d';
import { placeProps, type Built, type SkinId } from './core/scenery';
import { Wander, MAX, passersOf, newPose, ease, type Pose } from './core/wander';
import { FLAT, type Terrain } from './core/terrain';
import type { RealRigPart } from './real/types';
import { unicornBody, unicornHead, unicornLeg, unicornWing, UNICORN } from './candyUnicorn3d';
import { AIR, FLIGHT } from './candyFlight';
import { flicks, flickable, flicking } from './flick3d';

/**
 * Drawing the passers-by (src/core/wander.ts decides where they go). Each kind is a small rig of rigid low-poly parts
 * (a body, legs, arms, wings, wheels...), each part one InstancedMesh shared by every figure of that kind, posed every
 * frame by simple motion: legs swing, rabbits hop, tumbleweeds roll and bounce, penguins waddle and slide, the snake
 * inches along, fins circle. Only the current skin's kinds are built; a kind with nobody out draws nothing. Nothing is
 * allocated per frame. Drawing only: no physics. All generic, original shapes; friendly.
 */

/** A part's motion this frame, in the figure's own frame (it faces +z): offset, turn and scale. */
export interface Move { x: number; y: number; z: number; rx: number; ry: number; rz: number; sx: number; s: number; sy?: number }
export interface RigPart {
  geo: () => THREE.BufferGeometry;
  /** Copies per figure (4 legs, 2 wings...), and where each copy's pivot is. */
  n: number; at: [number, number, number][];
  move?: (k: number, p: Pose, o: Move) => void;
  /** A color per copy and figure, multiplied over the model's colors (white where it shows). */
  tint?: (k: number, p: Pose) => number;
  shadow?: boolean;
  /**
   * A foot (2026-12-18, slopes): where its sole is in the part's own frame, and how it is brought onto the ground under
   * it when the ground is not where the figure's own (level or tilted) stance puts it: `stretch` lengthens or shortens
   * the leg along itself, `shift` moves the part up or down.
   */
  foot?: { at: [number, number, number]; fit: 'stretch' | 'shift' };
}
export interface Rig {
  parts: RigPart[];
  /** The whole figure's motion: a hop, a bounce, a roll, a waddle. */
  body?: (p: Pose, o: Move) => void;
  /** Swimmers sink and rise instead of growing and shrinking. */
  sink?: number;
  /**
   * How much of the ground's slope under it the figure leans with (pitch, roll; land kinds only). Missing: all of it.
   * Animals on four legs follow the ground; walkers on two keep more upright and let their legs take up the rest.
   */
  tilt?: [number, number];
}

const cyl = (r0: number, r1: number, h: number, seg = 7) => new THREE.CylinderGeometry(r1, r0, h, seg, 1);
const ball = (r: number, w = 10, h = 7) => new THREE.SphereGeometry(r, w, h);
const blob = (r: number, d = 0) => new THREE.IcosahedronGeometry(r, d);
const cone = (r: number, h: number, seg = 8) => new THREE.ConeGeometry(r, h, seg, 1);
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
/** A tapering rod from point `a` (radius r0) to `b` (r1). */
const rod = (a: number[], b: number[], r0: number, r1: number, seg = 5) => {
  const A = new THREE.Vector3(a[0], a[1], a[2]), B = new THREE.Vector3(b[0], b[1], b[2]), d = B.clone().sub(A), g = cyl(r0, r1, d.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
};
/** A limb hanging from its pivot: a cylinder whose top is at the origin. */
const limb = (r0: number, r1: number, len: number, color: number, foot?: number): Part[] => [
  part(cyl(r0, r1, len, 6), color, [0, -len / 2, 0]),
  ...(foot !== undefined ? [part(ball(r0 * 1.25, 6, 4), foot, [0, -len, 0.02], [0, 0, 0], [1, 0.6, 1.3])] : []),
];
const eyes = (x: number, y: number, z: number, r = 0.03, white = false): Part[] => [-1, 1].flatMap(s => [
  ...(white ? [part(ball(r * 1.8, 8, 6), 0xffffff, [s * x, y, z])] : []),
  part(ball(r, 6, 4), 0x1d2028, [s * x, y, z + (white ? r * 1.2 : 0)]),
]);
/**
 * A simple swing by distance walked, settling as the figure slows (kept for rigs that do not need planted feet; the
 * walkers use `step` below).
 */
export const swing = (p: Pose, rate: number, amp: number, phase: number) => Math.sin(p.walked * rate + phase) * amp * Math.min(1, p.gait);

/*
 * Gaits (2026-12-18). Everything is driven by `p.pace` (steps taken, src/core/wander.ts: distance over a stride scale)
 * and scaled by `p.gait` (0 standing, 1 its usual walk), so feet keep still on the ground while planted and the figure
 * settles to a neutral stance as it stops. A leg is a straight limb from its hip pivot to the ground, `hip` long; a foot
 * is planted for `beta` of each stride and moves from `reach` ahead of the hip to `reach` behind it, so a stride is
 * 2 * reach / beta long; through the air it comes forward on a smooth curve (no jolt at lift-off or touch-down: it
 * leaves and lands at the ground's speed) and lifts a little.
 */
interface Gait { hip: number; reach: number; beta: number; lift: number }
const stride = (G: Gait) => (2 * G.reach) / G.beta;
const STEP = { x: 0, lift: 0, down: true };
/** Where a foot is in its stride (offset `off`, 0 to 1): `x` from +1 ahead to -1 behind the hip, `lift` 0 to 1. */
function step(p: Pose, G: Gait, off: number, beta = G.beta, len = stride(G)) {
  let u = p.pace / len + off; u -= Math.floor(u);
  if (u < beta) { STEP.x = 1 - (2 * u) / beta; STEP.lift = 0; STEP.down = true; }
  else {
    // Cubic from -1 to +1 whose ends move at the planted foot's speed.
    const w = (u - beta) / (1 - beta), d = (-2 * (1 - beta)) / beta;
    STEP.x = -1 + 2 * w * w * (3 - 2 * w) + d * w * (1 - w) * (1 - 2 * w); STEP.lift = Math.sin(Math.PI * w); STEP.down = false;
  }
  return STEP;
}
/** A straight leg's swing (o.rx) for a foot `x` (step's) ahead of the hip, and how high the hip stands over it. */
const legAngle = (G: Gait, x: number, p: Pose) => Math.asin(Math.max(-0.95, Math.min(0.95, (x * G.reach * p.gait) / G.hip)));
/** Moves a leg part: swing from the hip, lifted a little through the air (the top slides up into the body). */
function leg(G: Gait, p: Pose, o: Move, off: number, beta = G.beta) {
  const f = step(p, G, off, beta);
  o.rx = -legAngle(G, f.x, p); o.y = f.lift * G.lift * Math.min(1, p.gait);
}
/** How far the body drops below standing, over the most upright planted leg (straight legs: two dips a stride). */
function legBob(G: Gait, p: Pose, offs: readonly number[], from = 0, to = offs.length, beta = G.beta) {
  let best = -Infinity;
  for (let k = from; k < to; k++) { const f = step(p, G, offs[k], beta); if (f.down) best = Math.max(best, Math.cos(legAngle(G, f.x, p))); }
  return best === -Infinity ? 0 : G.hip * (best - 1);
}
/** An arm swinging against the leg on its side (that leg's offset `off`): back while that foot is forward. */
const armSwing = (G: Gait, p: Pose, off: number, amp: number) => amp * Math.min(1.3, p.gait) * Math.cos(2 * Math.PI * (p.pace / stride(G) + off - 0.05));
/** A biped's body: two dips a stride, a sway over the planted foot, a lean forward, banking into turns. */
function walker(G: Gait, p: Pose, o: Move, sway: number, lean: number) {
  const g = Math.min(1.3, p.gait), u = p.pace / stride(G);
  o.y = legBob(G, p, BIPED);
  o.rz = -sway * g * Math.sin(2 * Math.PI * (u - G.beta / 2 + 0.25)) - bank(p);
  o.rx = lean * g; o.ry = 0.04 * g * Math.sin(2 * Math.PI * u);
}
/** Leaning into a turn: by turn rate and speed, a little. */
const bank = (p: Pose) => Math.max(-0.12, Math.min(0.12, p.turn * p.speed * 0.08));
/** Biped feet: opposite. Quadruped walk (left hind, left fore, right hind, right fore a quarter apart) and trot (diagonal pairs). */
const BIPED = [0, 0.5] as const;
const WALK4 = [0.25, 0.75, 0, 0.5] as const, TROT4 = [0.375, 0.875, -0.125, 0.375] as const;   // (each foot an eighth from its walk)
/** The gaits: hip height is the leg pivot's (the sole is at the ground). */
const YETI: Gait = { hip: 0.62, reach: 0.25, beta: 0.6, lift: 0.1 };
const GINGER: Gait = { hip: 0.42, reach: 0.18, beta: 0.6, lift: 0.05 };
const ALIEN: Gait = { hip: 0.33, reach: 0.13, beta: 0.58, lift: 0.04 };
const PENGUIN: Gait = { hip: 0.5, reach: 0.1, beta: 0.55, lift: 0.025 };
const DEER: Gait = { hip: 0.95, reach: 0.33, beta: 0.65, lift: 0.08 };
const UNI: Gait = { hip: 0.95, reach: 0.3, beta: 0.65, lift: 0.08 };
const TORTOISE: Gait = { hip: 0.18, reach: 0.09, beta: 0.75, lift: 0.03 };
/** Hops: one stride a hop, on the ground for `beta` of it, `high` at the top. */
interface Hop { len: number; beta: number; high: number; dip: number; pitch: number }
const RABBIT: Hop = { len: 0.85, beta: 0.35, high: 0.17, dip: 0.03, pitch: 0.22 };
const ASTRO: Hop = { len: 1.0, beta: 0.3, high: 0.26, dip: 0.05, pitch: 0.08 };
/** A hop's body: still on the ground (forward offset holds it in place while the path goes on), then a curve through the air. */
function hop(H: Hop, p: Pose, o: Move) {
  const g = Math.min(1.3, p.gait); let u = p.pace / H.len; u -= Math.floor(u);
  if (u < H.beta) {
    const c = u / H.beta;
    o.y = -H.dip * Math.sin(Math.PI * c) * g; o.rx = H.pitch * Math.cos(Math.PI * c) * g; o.z = -H.len * g * u;
  } else {
    const w = (u - H.beta) / (1 - H.beta);
    o.y = H.high * 4 * w * (1 - w) * g; o.rx = -H.pitch * Math.cos(Math.PI * w) * g; o.z = H.len * g * (w - u);
  }
}
/** How far a hop's body is crouched now (feet that stay planted rise by this). */
function hopDip(H: Hop, p: Pose) {
  let u = p.pace / H.len; u -= Math.floor(u);
  return u < H.beta ? H.dip * Math.sin((Math.PI * u) / H.beta) * Math.min(1.3, p.gait) : 0;
}
/** A four-legged walker (deer, unicorn) between walk (0) and trot (1), by gait. */
const trot = (p: Pose) => ease((p.gait - 1.1) / 0.3);
const quadOff = (k: number, p: Pose) => { const t = trot(p); return WALK4[k] + (TROT4[k] - WALK4[k]) * t; };
// (Never under a half: one foot of each pair is always down, so the body never drops at once.)
const quadBeta = (G: Gait, p: Pose) => G.beta - 0.15 * trot(p);
/** A walk-to-trot leg: reach grows into the trot so the stride's length stays the same (the phase never jumps). */
function quadLeg(G: Gait, k: number, p: Pose, o: Move) {
  const b = quadBeta(G, p), f = step(p, G, quadOff(k, p), b);
  o.rx = -legAngle(G, (f.x * b) / G.beta, p); o.y = f.lift * G.lift * Math.min(1, p.gait);
}
/** Front and back each ride on their most upright planted leg: the body bobs and rocks a little (`len` hips to shoulders). */
function quadBody(G: Gait, len: number, p: Pose, o: Move) {
  const b = quadBeta(G, p);
  for (let k = 0; k < 4; k++) QUAD_OFFS[k] = quadOff(k, p);
  const R = QUAD_NOW; R.hip = G.hip; R.lift = G.lift; R.reach = (G.reach * b) / G.beta; R.beta = b;
  const front = legBob(R, p, QUAD_OFFS, 0, 2, b), back = legBob(R, p, QUAD_OFFS, 2, 4, b);
  o.y = (front + back) / 2; o.rx = -(front - back) / len; o.rz = -bank(p);
}
/** The penguin's waddle: rocked over its planted foot (foot 0, on its left, planted mid-way at a quarter stride). */
const penguinRoll = (p: Pose) => -0.13 * Math.min(1.3, p.gait) * (1 - p.slide) * Math.sin(2 * Math.PI * (p.pace / stride(PENGUIN) - PENGUIN.beta / 2 + 0.25)) - bank(p);
/**
 * The deer grazing (2026-12-18): the head and neck reach the grass. The neck turns down about a point low in the chest
 * (`GRAZE.root`, below and behind today's pivot, which stays for every other motion) and the body tips forward about the
 * hind hips, so the muzzle comes down to the ground. All four hooves stay where they stood (2026-12-25): the legs turn
 * about them as the body tips (`plantLeg`).
 */
const GRAZE = { angle: 1.82, root: [0, 0.87, 0.4] as const, pitch: 0.07 };
/** The deer's hips and shoulders: this high, the hind hips this far back; the body tips about the hind ones. */
const DEER_HIPS = { y: 0.95, z: -0.4 };
/**
 * A leg whose body is tipped by `a` about the hips at (y, z), its hoof kept on the ground where it stood: the leg turns
 * back (and shortens or stretches a little) from its carried hip at height y, `hz` along, to the same spot under it.
 */
function plantLeg(o: Move, a: number, y: number, z: number, hz: number) {
  if (!a) return;
  // From the tipping point to the hoof (y below, hz - z ahead), turned back into the body's frame, less the hip.
  const c = Math.cos(a), sn = Math.sin(a), dz = hz - z, hy = -y * c + dz * sn, hh = y * sn + dz * c - dz;
  o.rx += Math.atan2(-hh, -hy); o.sy = (o.sy ?? 1) * Math.hypot(hy, hh) / y;
}
/** Tips a body forward by `a` about the hips at (y, z) in its own frame (the hind hooves stay put). */
function pitchAbout(o: Move, a: number, y: number, z: number) {
  if (!a) return;
  const c = Math.cos(a), sn = Math.sin(a);
  o.rx += a; o.y += y - (y * c - z * sn); o.z += z - (y * sn + z * c);
}
/** The deer's head and neck: a nod with each front step; down to graze (chewing), or up to look. */
function deerHead(_k: number, p: Pose, o: Move) {
  const g = holding(p, 'graze');
  const nod = 0.05 * Math.min(1.3, p.gait) * Math.sin(4 * Math.PI * p.pace / stride(DEER));
  o.rx = mix(mix(nod, GRAZE.angle + Math.sin(p.age * 3) * 0.08 * ease(g * 2 - 1), g), -0.2, holding(p, 'look'));
  if (g > 0) {
    // Turned about the low root rather than the pivot, as much as it grazes: (I - R)(root - pivot), times g.
    const dy = (GRAZE.root[1] - 1.12) * g, dz = (GRAZE.root[2] - 0.48) * g, c = Math.cos(o.rx), sn = Math.sin(o.rx);
    o.y += dy - (dy * c - dz * sn); o.z += dz - (dy * sn + dz * c);
  }
}
/** The unicorn's body tips forward a little as it grazes. */
const uniGraze = (p: Pose) => 0.08 * holding(p, 'graze');
/**
 * The unicorn taking off or landing (2026-12-18, src/candyFlight.ts `airAt`): the flight's pose takes over the body
 * (pitched about the hind hips, so planted hind hooves stay put; crouched; banked; heaving with the beat) as much as
 * `fly` says.
 */
function uniAir(p: Pose, o: Move) {
  const a = p.air, f = a.fly, c = Math.cos(a.pitch), sn = Math.sin(a.pitch), hy = AIR.hipY, hz = AIR.hipZ;
  o.rx = mix(o.rx, 0, f) + a.pitch; o.rz = mix(o.rz, 0, f) + a.roll;
  o.y = mix(o.y, 0, f) - AIR.depth * a.crouch + a.heave + hy - (hy * c - hz * sn); o.z += hz - (hy * sn + hz * c);
}
/** A unicorn's leg in a take-off or landing: the flight's angle (front or hind) as much as `fly` says, shortened in a crouch. */
function uniAirLeg(k: number, p: Pose, o: Move) {
  const a = p.air, f = a.fly, front = UNICORN.legs[k][2] > 0;
  o.rx = mix(o.rx, (front ? a.legFront : a.legBack) + (k % 2 ? 1 : -1) * a.legStagger, f); o.y *= 1 - f;
  o.sy = 1 - (AIR.depth * a.crouch) / UNI.hip;
}
/** The folded wing (against the flank, swept back along the body, a little down; shorter, narrower) as against open. */
const WING_FOLD = { ry: 1.38, rz: -0.55, sx: 0.8, sz: 0.6, out: 0.1, low: 0.08 };
/**
 * A unicorn's wing: folded while it walks; opened, beating, folding on the upstroke as in flight (the flyer's numbers,
 * src/candySky3d.ts). The right wing is the left turned over (not mirrored, so its faces keep their winding).
 */
function uniWing(k: number, p: Pose, o: Move) {
  const a = p.air, on = p.airOn, sp = on ? a.spread : 0, fold = on ? a.fold : 0;
  // Unfolding, it first raises them (still swept back), then opens them out to the side; folding, the other way round.
  const up = ease(sp * 1.8), out = ease((sp - 0.3) / 0.7);
  const ry = mix(WING_FOLD.ry, FLIGHT.sweep * fold + (on ? a.sweep : 0), out), rz = mix(WING_FOLD.rz, on ? a.wing : 0, up);
  const sx = mix(WING_FOLD.sx, 1.7 * (1 - FLIGHT.fold * fold), out), sz = mix(WING_FOLD.sz, 1.4 * (1 - 0.15 * fold), out);
  // Carried with the body's graze tilt (as the head is); folded, it lies on the flank, out a little and lower.
  const g = uniGraze(p), [, y0, z] = UNICORN.wings[k], y = y0 - WING_FOLD.low * (1 - up), c = Math.cos(g), sn = Math.sin(g);
  o.x = (k ? -1 : 1) * WING_FOLD.out * (1 - up);
  o.y = y * c - z * sn - y0; o.z = y * sn + z * c - z;
  o.rx = g + (on ? a.twist : 0) * sp;
  if (k === 0) { o.ry = ry; o.rz = rz; } else { o.ry = -ry; o.rz = Math.PI - rz; }
  o.s = sz; o.sx = sx / sz; o.sy = 1 / sz;
}
/** Into a pause's pose of this kind: 0 to 1, eased (wander.ts). */
const holding = (p: Pose, kind: Pose['pause']) => (p.pause === kind ? p.hold : 0);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const QUAD_OFFS = [0, 0, 0, 0], QUAD_NOW: Gait = { ...DEER };

/*
 * The lizard (2026-12-18): a sprawled trot. Legs stand out sideways from the body, diagonal pairs (left fore with right
 * hind) step together, each planted foot still on the ground while its leg swings round the hip; the body bends side to
 * side in time with them (the C-shaped standing wave of a trotting lizard: as a fore foot reaches forward and touches
 * down, the trunk is bent convex on that side, so the shoulder on that side is carried forward). The body is two parts,
 * front (chest, head) and rear (hips, tail), turning about a joint in the middle of the trunk.
 */
const LIZ: Gait = { hip: 0.07, reach: 0.09, beta: 0.5, lift: 0.035 };
/** Legs: left fore, right fore, left hind, right hind (as the other four-legged rigs); diagonal pairs step together. */
const LIZ4 = [0, 0.5, 0.5, 0] as const;
const LIZARD = {
  /** The trunk's joint (z), the hips' and shoulders' places (x out, y up, z), the feet's sideways place, the leg's reach out (as modelled). */
  joint: 0.04, hipX: 0.08, hipY: 0.07, fore: 0.22, hind: -0.16, footX: 0.25, legOut: 0.17,
  /** The body's swing each way (rad). */
  wave: 0.17,
};
/** The trunk's turn, front half (the rear half turns the other way). */
const lizardWave = (p: Pose) => -LIZARD.wave * Math.min(1.2, p.gait) * Math.cos(2 * Math.PI * (p.pace / stride(LIZ) + LIZ4[0]));
/** A lizard leg: from its hip (carried by its half of the trunk) out to its foot, planted or stepping forward. */
function lizardLeg(k: number, p: Pose, o: Move) {
  const L = LIZARD, side = k % 2 ? -1 : 1, front = k < 2, zh = front ? L.fore : L.hind;
  const f = step(p, LIZ, LIZ4[k]), w = (front ? 1 : -1) * lizardWave(p);
  // The hip, carried round the trunk's joint by its half's turn.
  const rx = side * L.hipX, rz = zh - L.joint, c = Math.cos(w), sn = Math.sin(w);
  const hx = rx * c + rz * sn, hz = L.joint - rx * sn + rz * c;
  // The foot: out to the side, forward or back along the body by its step.
  const dx = side * L.footX - hx, dz = zh + f.x * LIZ.reach * p.gait - hz;
  o.x = hx - rx; o.z = hz - zh; o.y = f.lift * LIZ.lift * Math.min(1, p.gait);
  o.ry = Math.atan2(-side * dz, side * dx); o.sx = side * Math.hypot(dx, dz) / L.legOut;
}

const GUMMY = [0xff4f6d, 0xffa23f, 0xffe14f, 0x6fdc6a, 0x4fb3ff, 0xb57cff];
const WINGS = [0xffa63f, 0xffe14f, 0x8fd0ff, 0xff9ad0], ALIENS = [0x7fe07a, 0xb88cff, 0x5fd6d0], FLOATERS = [0xffffff, 0xffd8e8, 0xd8ecff];

/** The rigs. Models face +z, stand on y = 0, at the size the species says (wander.ts). */
const RIGS: Record<string, Rig> = {
  deer: {
    parts: [
      { geo: () => flickable([
        { geo: merge([part(ball(1, 12, 8), (c) => (c.y < -0.45 ? 0xead6b4 : 0xa8693a), [0, 1.0, 0], [0, 0, 0], [0.32, 0.34, 0.62])]) },
        { geo: merge([part(ball(0.1, 6, 4), 0xffffff, [0, 1.15, -0.6])]), which: 3, at: [0, 1.13, -0.42] },
      ]), n: 1, at: [[0, 0, 0]], shadow: true },
      { geo: () => flickable([{ geo: merge([
        // (The neck reaches down into the chest, where it turns to graze: GRAZE.root.)
        part(cyl(0.11, 0.08, 0.6, 6), 0xa8693a, [0, 0.25, 0.08], [0.45, 0, 0]), part(rod([0, -0.25, -0.08], [0, 0.02, -0.03], 0.13, 0.115, 6), 0xa8693a),
        part(ball(1, 9, 6), 0xa8693a, [0, 0.55, 0.22], [0.3, 0, 0], [0.15, 0.15, 0.27]),
        part(ball(0.06, 6, 4), 0x2a2020, [0, 0.47, 0.47]),
        ...eyes(0.1, 0.6, 0.3, 0.028),
      ]) },
      { geo: merge([part(cone(0.07, 0.22, 5), 0x8f5630, [0.11, 0.72, 0.12], [0, 0, -0.5])]), which: 1, at: [0.06, 0.63, 0.12] },
      { geo: merge([part(cone(0.07, 0.22, 5), 0x8f5630, [-0.11, 0.72, 0.12], [0, 0, 0.5])]), which: 2, at: [-0.06, 0.63, 0.12] },
      ]), n: 1, at: [[0, 1.12, 0.48]],
        move: deerHead },
      { geo: () => merge(limb(0.055, 0.04, 0.9, 0xa8693a, 0x3a2a20)), n: 4, at: [[0.16, 0.95, 0.42], [-0.16, 0.95, 0.42], [0.16, 0.95, -0.4], [-0.16, 0.95, -0.4]],
        move: (k, p, o) => {
          quadLeg(DEER, k, p, o);
          // Grazing, the body tips and the hooves stay put.
          plantLeg(o, GRAZE.pitch * holding(p, 'graze'), DEER_HIPS.y, DEER_HIPS.z, k < 2 ? 0.42 : -0.4);
        }, foot: { at: [0, -0.95, 0], fit: 'stretch' } },
    ],
    body: (p, o) => { quadBody(DEER, 0.82, p, o); pitchAbout(o, GRAZE.pitch * holding(p, 'graze'), DEER_HIPS.y, DEER_HIPS.z); },
    tilt: [0.85, 0.85],
  },
  rabbit: {
    parts: [{ geo: () => flickable([
      { geo: merge([
        part(ball(1, 10, 7), 0xb59b84, [0, 0.22, 0], [0, 0, 0], [0.2, 0.19, 0.27]),
        part(ball(0.14, 9, 6), 0xb59b84, [0, 0.4, 0.2]),
        part(ball(0.025, 5, 3), 0xff9aa8, [0, 0.4, 0.34]),
        ...eyes(0.08, 0.45, 0.29, 0.022),
      ]) },
      { geo: merge([part(ball(1, 6, 4), 0xb59b84, [0.055, 0.62, 0.16], [-0.2, 0, -0.15], [0.04, 0.17, 0.025])]), which: 1, at: [0.035, 0.48, 0.18] },
      { geo: merge([part(ball(1, 6, 4), 0xb59b84, [-0.055, 0.62, 0.16], [-0.2, 0, 0.15], [0.04, 0.17, 0.025])]), which: 2, at: [-0.035, 0.48, 0.18] },
      { geo: merge([part(ball(0.07, 6, 4), 0xffffff, [0, 0.27, -0.27])]), which: 3, at: [0, 0.26, -0.15] },
    ]), n: 1, at: [[0, 0, 0]], shadow: true }],
    // Hops: crouched on the ground a moment, nose up off it, nose down into the landing; still while on the ground.
    body: (p, o) => { hop(RABBIT, p, o); o.rz = -bank(p); },
  },
  butterfly: {
    parts: [
      { geo: () => merge([part(cyl(0.025, 0.02, 0.26, 5), 0x2a2430, [0, 0, 0], [Math.PI / 2, 0, 0])]), n: 1, at: [[0, 0, 0]] },
      { geo: () => merge([
        part(new THREE.CircleGeometry(0.2, 9), 0xffffff, [0.2, 0, 0.05], [-Math.PI / 2, 0, 0], [1, 1.1, 1]),
        part(new THREE.CircleGeometry(0.14, 8), 0xffffff, [0.15, 0, -0.14], [-Math.PI / 2, 0, 0]),
        part(new THREE.CircleGeometry(0.06, 6), 0x2a2430, [0.24, 0.002, 0.08], [-Math.PI / 2, 0, 0]),
      ]), n: 2, at: [[0, 0, 0], [0, 0, 0]],
        move: (k, p, o) => { o.sx = k ? -1 : 1; o.rz = (k ? -1 : 1) * (0.25 + Math.sin(p.age * 16 + p.seed) * 0.9); },
        tint: (_k, p) => WINGS[Math.floor(p.seed * 7) % 4] },
    ],
    body: (p, o) => { o.y = 0.9 + Math.sin(p.age * 2.2 + p.seed) * 0.35; o.rz = Math.sin(p.age * 1.7 + p.seed) * 0.2; },
  },
  floater: {
    // A drifting gas-bag creature: a ribbed bell that slowly swells and eases, four long trailing tendrils.
    parts: [
      { geo: () => merge([
        part(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), (c) => (Math.floor(Math.atan2(c.z, c.x) / (Math.PI / 7) + 14) % 2 ? 0xffffff : 0xe6dcf0), [0, 0, 0], [0, 0, 0], [0.9, 0.75, 0.9]),
        part(cyl(0.62, 0.5, 0.18, 14), 0xc9b6e0, [0, -0.07, 0]),
        part(ball(0.12, 6, 4), 0xffd46a, [0.35, 0.5, 0.55]), part(ball(0.1, 6, 4), 0xffd46a, [-0.4, 0.42, 0.5]),
      ]), n: 1, at: [[0, 0, 0]], shadow: true, tint: (_k, p) => FLOATERS[p.member % 3],
        move: (_k, p, o) => { const b = 1 + Math.sin(p.age * 1.3 + p.seed * 9) * 0.06; o.sx = b; o.s = b; } },
      { geo: () => merge([part(cyl(0.05, 0.015, 1.6, 4), 0xd8c4ee, [0, -0.8, 0])]), n: 4,
        at: [[0.35, -0.1, 0], [-0.35, -0.1, 0], [0, -0.1, 0.35], [0, -0.1, -0.35]],
        move: (k, p, o) => { o.rx = Math.sin(p.age * 1.6 + k * 1.7 + p.seed) * 0.25; o.rz = Math.cos(p.age * 1.3 + k * 2.1) * 0.2; } },
    ],
    body: (p, o) => { o.y = 3.2 + p.seed * 2 + Math.sin(p.age * 0.7 + p.seed * 5) * 0.5; o.rz = Math.sin(p.age * 0.5 + p.seed) * 0.08; },
  },
  probe: {
    // A probe coming down on its parachute: canopy, cords, a capsule with its heat shield, swinging a little.
    parts: [
      { geo: () => merge([
        part(new THREE.SphereGeometry(1.3, 12, 5, 0, Math.PI * 2, 0, Math.PI * 0.38), (c) => (Math.floor(Math.atan2(c.z, c.x) / (Math.PI / 6) + 12) % 2 ? 0xf6f2ea : 0xe0632e), [0, 2.4, 0], [0, 0, 0], [1, 0.8, 1]),
        ...[0, 1, 2, 3, 4, 5].map(k => { const a = k * Math.PI / 3; return part(cyl(0.012, 0.012, 1.55, 3), 0xd8d8d8, [Math.cos(a) * 0.5, 1.75, Math.sin(a) * 0.5], [Math.sin(a) * -0.5, 0, Math.cos(a) * 0.5]); }),
        part(cone(0.42, 0.3, 12), 0x6a5a48, [0, 0.62, 0], [Math.PI, 0, 0]),
        part(cyl(0.3, 0.34, 0.36, 10), 0xc8ccd4, [0, 0.95, 0]),
        part(cyl(0.02, 0.02, 0.3, 4), 0xeeeeee, [0.1, 1.25, 0]),
      ]), n: 1, at: [[0, 0, 0]], shadow: true },
    ],
    body: (p, o) => { o.y = 2.6 + p.seed * 2.5 - Math.min(1.5, p.age * 0.01); o.rx = Math.sin(p.age * 1.1 + p.seed) * 0.08; o.rz = Math.cos(p.age * 0.9) * 0.08; },
  },
  tumbleweed: {
    parts: [{ geo: () => {
      const parts: Part[] = [], rnd = mulberry(5);
      for (let k = 0; k < 14; k++) parts.push(part(new THREE.TorusGeometry(0.42 + rnd() * 0.22, 0.03, 3, 14), k % 3 ? 0xb89a62 : 0x9c7f4c, [0, 0, 0], [rnd() * 6, rnd() * 6, rnd() * 6]));
      parts.push(part(blob(0.3, 0), 0xa8894f, [0, 0, 0], [0, 0, 0], [1, 0.9, 1]));
      return merge(parts);
    }, n: 1, at: [[0, 0, 0]], shadow: true }],
    body: (p, o) => { o.y = 0.62 + Math.abs(Math.sin(p.walked * 0.8)) * 0.5; o.rx = p.walked / 0.62; },
    tilt: [0, 0],
  },
  lizard: {
    parts: [
      // Front half: chest, head and eyes (turning about the trunk's joint).
      { geo: () => { const g = merge([
        part(ball(1, 9, 6), (c) => (c.y > 0.5 && Math.floor(c.z * 4) % 2 ? 0x4e9a58 : 0x6fbf6a), [0, 0.09, 0.1], [0, 0, 0], [0.12, 0.07, 0.2]),
        part(ball(1, 8, 5), 0x6fbf6a, [0, 0.1, 0.32], [0, 0, 0], [0.09, 0.06, 0.12]),
        ...eyes(0.06, 0.14, 0.36, 0.02),
      ]); g.translate(0, 0, -LIZARD.joint); return g; }, n: 1, at: [[0, 0, LIZARD.joint]],
        move: (_k, p, o) => {
          o.ry = lizardWave(p);
          // Resting: head up, and now and then a few push-ups.
          const h = holding(p, 'rest');
          o.rx = -h * (0.12 + 0.07 * Math.max(0, Math.sin(p.age * 9)) * ease(Math.sin(p.age * 0.9 + p.seed) * 3 - 1));
        } },
      // Rear half: hips and the long tail.
      { geo: () => { const g = merge([
        part(ball(1, 9, 6), (c) => (c.y > 0.5 && Math.floor(c.z * 4) % 2 ? 0x4e9a58 : 0x6fbf6a), [0, 0.085, -0.1], [0, 0, 0], [0.11, 0.065, 0.2]),
        part(cone(0.07, 0.6, 6), 0x5aae5f, [0, 0.07, -0.55], [-Math.PI / 2, 0, 0]),
      ]); g.translate(0, 0, -LIZARD.joint); return g; }, n: 1, at: [[0, 0, LIZARD.joint]],
        move: (_k, p, o) => { o.ry = -lizardWave(p); } },
      // Legs (2026-12-18, were part of the body): out sideways from the hip, then down to a foot; modelled for the left
      // side (the right is mirrored), swung round the hip so the foot keeps its place on the ground.
      { geo: () => merge([
        part(rod([0, 0, 0], [0.1, 0.03, 0], 0.026, 0.022), 0x5aae5f),
        part(rod([0.1, 0.03, 0], [0.165, -0.06, 0], 0.022, 0.018), 0x5aae5f),
        part(ball(0.032, 6, 4), 0x4e9a58, [0.17, -0.062, 0.012], [0, 0, 0], [1, 0.35, 1.4]),
      ]), n: 4, at: [[LIZARD.hipX, LIZARD.hipY, LIZARD.fore], [-LIZARD.hipX, LIZARD.hipY, LIZARD.fore], [LIZARD.hipX, LIZARD.hipY, LIZARD.hind], [-LIZARD.hipX, LIZARD.hipY, LIZARD.hind]],
        move: lizardLeg, foot: { at: [LIZARD.legOut, -LIZARD.hipY, 0], fit: 'shift' } },
    ],
  },
  tortoise: {
    parts: [
      { geo: () => merge([
        part(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), (c) => ((Math.floor(Math.atan2(c.z, c.x) * 2.2) + Math.floor(c.y * 3)) % 2 ? 0x6f8a44 : 0x8aa457), [0, 0.12, 0], [0, 0, 0], [0.5, 0.42, 0.6]),
        part(cyl(0.52, 0.52, 0.08, 10), 0x7a5a36, [0, 0.12, 0], [0, 0, 0], [1, 1, 1.18]),
      ]), n: 1, at: [[0, 0, 0]], shadow: true },
      { geo: () => merge([part(ball(1, 8, 6), 0xa3b47c, [0, 0, 0.12], [0, 0, 0], [0.12, 0.11, 0.16]), ...eyes(0.07, 0.04, 0.22, 0.02)]), n: 1, at: [[0, 0.2, 0.55]],
        move: (_k, p, o) => { o.z = mix(0.02 * Math.sin(p.age), 0.06, p.pause ? p.hold : 0); } },
      { geo: () => merge(limb(0.09, 0.08, 0.18, 0xa3b47c)), n: 4, at: [[0.3, 0.18, 0.32], [-0.3, 0.18, 0.32], [0.3, 0.18, -0.32], [-0.3, 0.18, -0.32]],
        move: (k, p, o) => leg(TORTOISE, p, o, WALK4[k]), foot: { at: [0, -0.18, 0], fit: 'stretch' } },
    ],
    body: (p, o) => { o.y = legBob(TORTOISE, p, WALK4) * 0.5; o.rz = 0.03 * Math.min(1, p.gait) * Math.sin(2 * Math.PI * p.pace / stride(TORTOISE)); },
  },
  yeti: {
    parts: [
      { geo: () => merge([
        part(blob(1, 2), 0xf4f6fa, [0, 1.55, 0], [0, 0, 0], [0.85, 1.05, 0.75]),
        part(ball(1, 12, 8), 0xdde6f0, [0, 1.95, 0.5], [0, 0, 0], [0.42, 0.38, 0.25]),
        ...eyes(0.15, 2.06, 0.7, 0.045, true),
        part(ball(0.06, 6, 4), 0x7d8ea6, [0, 1.94, 0.76]),
        ...[-1, 1].map(x => part(ball(0.07, 6, 4), 0xffb3c4, [x * 0.26, 1.92, 0.66], [0, 0, 0], [1, 0.7, 0.5])),
        part(new THREE.TorusGeometry(0.09, 0.022, 4, 10, Math.PI), 0x6c7c92, [0, 1.84, 0.73], [0, 0, Math.PI]),
      ]), n: 1, at: [[0, 0, 0]], shadow: true },
      { geo: () => merge([...limb(0.22, 0.2, 1.0, 0xf4f6fa), part(ball(0.2, 7, 5), 0xc9d6e4, [0, -1.02, 0.02])]), n: 2, at: [[0.8, 2.0, 0], [-0.8, 2.0, 0]],
        move: (k, p, o) => {
          // Arms swing against the legs. When it stops to look at the run, it raises one arm (once it has turned) and waves.
          o.rx = armSwing(YETI, p, BIPED[k], 0.35); o.rz = (k ? -1 : 1) * 0.12;
          const h = k === 0 ? holding(p, 'look') : 0;
          if (h > 0) { o.rx *= 1 - h; o.rz = mix(o.rz, 2.5 + Math.sin(p.age * 6) * 0.35 * ease(2 * h - 1), h); }
        } },
      { geo: () => merge(limb(0.28, 0.26, 0.6, 0xf4f6fa, 0xc9d6e4)), n: 2, at: [[0.38, 0.62, 0], [-0.38, 0.62, 0]],
        move: (k, p, o) => leg(YETI, p, o, BIPED[k]), foot: { at: [0, -0.62, 0], fit: 'stretch' } },
    ],
    // A heavy trudge: two dips a stride, a sway over the planted foot, leaning a little into the walk.
    body: (p, o) => walker(YETI, p, o, 0.07, 0.05),
    tilt: [0.45, 0.6],
  },
  penguin: {
    parts: [
      { geo: () => merge([
        part(ball(1, 12, 8), (c) => (c.z > 0.35 && c.y < 0.75 ? 0xffffff : 0x232c3c), [0, 0.45, 0], [0, 0, 0], [0.28, 0.42, 0.26]),
        part(ball(0.19, 10, 7), 0x232c3c, [0, 0.88, 0.02]),
        part(cone(0.05, 0.14, 6), 0xffa13f, [0, 0.86, 0.22], [Math.PI / 2, 0, 0]),
        ...eyes(0.08, 0.93, 0.15, 0.025, true),
      ]), n: 1, at: [[0, 0, 0]], shadow: true },
      { geo: () => merge([part(box(0.05, 0.36, 0.13), 0x232c3c, [0, -0.17, 0])]), n: 2, at: [[0.27, 0.65, 0], [-0.27, 0.65, 0]],
        move: (k, p, o) => {
          const sl = p.slide, g = Math.min(1.3, p.gait) * (1 - sl);
          o.rz = (k ? -1 : 1) * mix(0.25 + 0.15 * g * (0.5 - 0.5 * Math.cos(4 * Math.PI * p.pace / stride(PENGUIN))), 1.2, sl);
        } },
      // Feet (2026-12-18, were part of the body): short shuffling steps, the planted one flat on the ground.
      { geo: () => merge([part(box(0.1, 0.03, 0.16), 0xffa13f, [0, 0.015, 0.06])]), n: 2, at: [[0.09, 0, 0], [-0.09, 0, 0]],
        move: (k, p, o) => {
          // (Steps die away quickly into a slide: it speeds up as it goes down on its belly.)
          const sl = p.slide, f = step(p, PENGUIN, BIPED[k]), g = Math.min(1.2, p.gait) * (1 - sl) * (1 - sl);
          o.z = f.x * PENGUIN.reach * g; o.y = f.lift * PENGUIN.lift * Math.min(1, g);
          // The waddle tips the body over the planted foot: that foot stays flat; tucked back in a slide.
          if (f.down) o.rz = -penguinRoll(p);
          o.rx = 0.5 * sl;
        }, foot: { at: [0, 0, 0], fit: 'shift' } },
    ],
    // The waddle: the body rocks onto the planted foot (lifting the other) and swivels a little; or a belly slide.
    body: (p, o) => {
      const sl = p.slide, r = penguinRoll(p);
      o.rz = r; o.y = 0.09 * Math.abs(Math.sin(r)) + 0.27 * sl; o.rx = 1.4 * sl;
      o.ry = 0.1 * Math.min(1.3, p.gait) * (1 - sl) * Math.sin(2 * Math.PI * p.pace / stride(PENGUIN));
    },
    tilt: [0.4, 0.5],
  },
  alien: {
    parts: [
      { geo: () => merge([part(ball(0.42, 14, 10), 0xffffff, [0, 0.58, 0], [0, 0, 0], [1, 0.92, 1]),
        part(cyl(0.02, 0.02, 0.36, 4), 0xffffff, [0.14, 1.08, 0], [0, 0, -0.3]), part(cyl(0.02, 0.02, 0.36, 4), 0xffffff, [-0.14, 1.08, 0], [0, 0, 0.3])]),
        n: 1, at: [[0, 0, 0]], shadow: true, tint: (_k, p) => ALIENS[p.member % 3] },
      { geo: () => merge([
        ...eyes(0.14, 0.7, 0.35, 0.045, true),
        part(ball(0.06, 6, 4), 0xffe14f, [0.2, 1.26, 0]), part(ball(0.06, 6, 4), 0xffe14f, [-0.2, 1.26, 0]),
        part(new THREE.TorusGeometry(0.07, 0.015, 4, 8, Math.PI), 0x2a3a2a, [0, 0.55, 0.39], [0, 0, Math.PI]),
      ]), n: 1, at: [[0, 0, 0]] },
      { geo: () => merge([part(ball(1, 8, 5), 0x4a4f63, [0, 0.07, 0.05], [0, 0, 0], [0.11, 0.08, 0.16])]), n: 2, at: [[0.15, 0.13, 0], [-0.15, 0.13, 0]],
        // Each foot at the end of its leg (below): it swings round the hip, planted flat while down.
        move: (k, p, o) => {
          const f = step(p, ALIEN, BIPED[k]), x = f.x * ALIEN.reach * p.gait, H = ALIEN.hip;
          o.z = x; o.y = H - Math.sqrt(Math.max(0, H * H - x * x)) + f.lift * ALIEN.lift * Math.min(1, p.gait);
        }, foot: { at: [0, -0.13, 0], fit: 'shift' } },
      // Legs (2026-12-18): thin, straight down from the hips (inside the body) to the feet.
      { geo: () => merge([part(cyl(0.035, 0.03, 0.33, 5), 0x4a4f63, [0, -0.165, 0])]), n: 2, at: [[0.15, 0.46, 0], [-0.15, 0.46, 0]],
        move: (k, p, o) => leg(ALIEN, p, o, BIPED[k]), foot: { at: [0, -0.33, 0], fit: 'stretch' } },
    ],
    // A bouncy little walk: two dips a stride, a sway, a lean.
    body: (p, o) => walker(ALIEN, p, o, 0.08, 0.05),
    tilt: [0.3, 0.45],
  },
  astronaut: {
    // A toy astronaut in a white suit and gold visor, bounding along in low gravity (both feet together, high hops).
    parts: [
      { geo: () => merge([
        part(ball(1, 10, 7), 0xf4f5f8, [0, 0.74, 0], [0, 0, 0], [0.22, 0.26, 0.17]),
        part(box(0.34, 0.42, 0.18), 0xe6e8ee, [0, 0.78, -0.2]),
        part(box(0.2, 0.1, 0.06), 0x3f6fd6, [0, 0.62, 0.15]),
        part(cyl(0.085, 0.07, 0.32, 6), 0xf4f5f8, [0.12, 0.33, 0]), part(cyl(0.085, 0.07, 0.32, 6), 0xf4f5f8, [-0.12, 0.33, 0]),
        part(cyl(0.065, 0.055, 0.36, 6), 0xf4f5f8, [0.25, 0.73, 0.04], [0.2, 0, 0.15]), part(cyl(0.065, 0.055, 0.36, 6), 0xf4f5f8, [-0.25, 0.73, 0.04], [0.2, 0, -0.15]),
        part(ball(0.06, 6, 4), 0x9aa0aa, [0.27, 0.53, 0.09]), part(ball(0.06, 6, 4), 0x9aa0aa, [-0.27, 0.53, 0.09]),
      ]), n: 1, at: [[0, 0, 0]], shadow: true },
      { geo: () => merge([
        part(ball(1, 12, 8), 0xffffff, [0, 1.07, 0.01], [0, 0, 0], [0.16, 0.17, 0.16]),
        part(ball(1, 12, 6), 0xe0b040, [0, 1.07, 0.055], [-0.1, 0, 0], [0.13, 0.115, 0.125]),
      ]), n: 1, at: [[0, 0, 0]] },
      { geo: () => merge([part(cyl(0.08, 0.075, 0.12, 6), 0x8a8f99, [0, 0, 0]), part(box(0.15, 0.06, 0.26), 0x6f747e, [0, -0.1, 0.04])]), n: 2,
        at: [[0.16, 0.13, 0], [-0.16, 0.13, 0]],
        // The boots stay on the ground while the body crouches into a landing.
        move: (_k, p, o) => { o.y = hopDip(ASTRO, p); }, foot: { at: [0, -0.13, 0], fit: 'shift' } },
    ],
    // Moon gravity: slow, high, two-footed hops (still on the ground, then a long float), leaning forward a little.
    body: (p, o) => { hop(ASTRO, p, o); o.rx += 0.1 * Math.min(1, p.gait); o.rz = -bank(p); },
    tilt: [0.3, 0.45],
  },
  rover: {
    parts: [
      { geo: () => merge([
        part(box(1.3, 0.3, 1.8), 0xdfe3ea, [0, 0.72, 0]),
        part(box(1.6, 0.04, 1.2), 0x3f6fd6, [0, 0.92, -0.25]),
        part(cyl(0.04, 0.04, 0.7, 5), 0xb8bcc4, [0.3, 1.2, 0.6]),
        part(box(0.3, 0.2, 0.2), 0xeceef4, [0.3, 1.6, 0.62]),
        part(ball(0.05, 6, 4), 0x2a6fd6, [0.3, 1.6, 0.73]),
        part(new THREE.SphereGeometry(0.3, 10, 4, 0, Math.PI * 2, 0, 0.9), 0xf4f5f8, [-0.35, 1.15, -0.5], [-0.6, 0, 0]),
        ...[-0.75, 0, 0.75].flatMap(z => [part(box(0.08, 0.4, 0.08), 0x9aa0aa, [0.62, 0.5, z]), part(box(0.08, 0.4, 0.08), 0x9aa0aa, [-0.62, 0.5, z])]),
      ]), n: 1, at: [[0, 0, 0]], shadow: true },
      { geo: () => merge([part(cyl(0.28, 0.28, 0.2, 10), (c) => (Math.abs(c.y) > 0.09 ? 0x55585f : 0x3a3d44), [0, 0, 0], [0, 0, Math.PI / 2])]), n: 6,
        at: [[0.72, 0.28, 0.72], [-0.72, 0.28, 0.72], [0.72, 0.28, 0], [-0.72, 0.28, 0], [0.72, 0.28, -0.72], [-0.72, 0.28, -0.72]],
        move: (_k, p, o) => { o.rx = p.walked / 0.28; } },
    ],
  },
  gummysnake: {
    parts: [
      { geo: () => merge([part(ball(0.2, 10, 7), 0xffffff)]), n: 10, at: Array.from({ length: 10 }, () => [0, 0, 0] as [number, number, number]),
        move: (k, p, o) => {
          // Inching: a hump runs from head to tail; the body bunches up under it.
          const ph = p.walked * 3 - k * 0.6, hump = Math.max(0, Math.sin(ph));
          o.z = 0.9 - k * 0.2 + Math.cos(ph) * 0.04; o.y = 0.17 + hump * 0.22; o.x = Math.sin(p.age * 1.2 - k * 0.5) * 0.06; o.s = 1 - k * 0.045;
        },
        tint: (k, p) => GUMMY[(k + Math.floor(p.seed)) % GUMMY.length], shadow: true },
      { geo: () => merge([...eyes(0.08, 0.1, 0.12, 0.035, true)]), n: 1, at: [[0, 0, 0]],
        move: (_k, p, o) => { const hump = Math.max(0, Math.sin(p.walked * 3)); o.z = 0.9; o.y = 0.17 + hump * 0.22; } },
    ],
  },
  gingerbread: {
    parts: [
      { geo: () => merge([
        part(cyl(0.3, 0.3, 0.13, 14), 0xc27a3e, [0, 1.08, 0], [Math.PI / 2, 0, 0]),
        part(cyl(0.3, 0.3, 0.13, 14), 0xc27a3e, [0, 0.66, 0], [Math.PI / 2, 0, 0], [1, 1, 1.25]),
        ...[0.78, 0.64, 0.5].map(y => part(ball(0.04, 6, 4), 0xffffff, [0, y, 0.07])),
        ...[-1, 1].map(s => part(ball(0.035, 6, 4), 0xffffff, [s * 0.1, 1.14, 0.07])),
        part(new THREE.TorusGeometry(0.1, 0.02, 4, 10, Math.PI), 0xffffff, [0, 1.04, 0.07], [0, 0, Math.PI]),
        ...[-1, 1].map(s => part(ball(0.04, 6, 4), 0xff8fb0, [s * 0.18, 1.02, 0.065])),
      ]), n: 1, at: [[0, 0, 0]], shadow: true },
      { geo: () => merge([part(cyl(0.09, 0.08, 0.36, 8), 0xc27a3e, [0, -0.18, 0], [0, 0, 0], [1, 1, 0.7]), part(box(0.16, 0.03, 0.08), 0xffffff, [0, -0.3, 0.05])]),
        n: 2, at: [[0.34, 0.85, 0], [-0.34, 0.85, 0]], move: (k, p, o) => { o.rz = (k ? -1 : 1) * 0.9; o.rx = armSwing(GINGER, p, BIPED[k], 0.4); } },
      { geo: () => merge([part(cyl(0.1, 0.1, 0.42, 8), 0xc27a3e, [0, -0.21, 0], [0, 0, 0], [1, 1, 0.7])]), n: 2, at: [[0.14, 0.42, 0], [-0.14, 0.42, 0]],
        move: (k, p, o) => leg(GINGER, p, o, BIPED[k]), foot: { at: [0, -0.42, 0], fit: 'stretch' } },
    ],
    body: (p, o) => walker(GINGER, p, o, 0.06, 0.04),
    tilt: [0.3, 0.45],
  },
  unicorn: {
    // Candy's unicorn (src/candyUnicorn3d.ts): a body with its tail, the neck and head with horn and mane as a part of
    // their own, four legs. It walks like the deer (four-beat walk, blending into a diagonal trot as it hurries at the
    // end of its walk) with planted hooves, the body riding its legs, the head nodding twice a stride (the mane with it),
    // and eases its head down to graze and back up.
    parts: [
      { geo: () => unicornBody(), n: 1, at: [[0, 0, 0]], shadow: true,
        move: (_k, p, o) => { o.rx = uniGraze(p); } },
      { geo: unicornHead, n: 1, at: [UNICORN.head], shadow: true,
        move: (_k, p, o) => {
          // Carried round with the body's graze tilt, then nodding, or down to graze (chewing), eased by hold.
          const a = uniGraze(p), y = UNICORN.head[1], z = UNICORN.head[2], c = Math.cos(a), sn = Math.sin(a);
          o.y = y * c - z * sn - y; o.z = y * sn + z * c - z;
          const nod = 0.06 * Math.min(1.3, p.gait) * Math.sin(4 * Math.PI * p.pace / stride(UNI) + 0.4), g = holding(p, 'graze');
          o.rx = a + mix(nod, 1.1 + Math.sin(p.age * 3) * 0.07 * ease(g * 2 - 1), g) + (p.airOn ? p.air.head : 0);
        } },
      { geo: unicornLeg, n: 4, at: UNICORN.legs, shadow: true,
        move: (k, p, o) => { quadLeg(UNI, k, p, o); if (p.airOn) uniAirLeg(k, p, o); }, foot: { at: [0, -0.94, 0], fit: 'stretch' } },
      // Wings (2026-12-18): folded against the body while it walks, open to take off and land.
      { geo: () => unicornWing(6, 4), n: 2, at: UNICORN.wings, shadow: true, move: uniWing },
    ],
    body: (p, o) => { quadBody(UNI, 0.9, p, o); if (p.airOn) uniAir(p, o); },
    tilt: [0.85, 0.85],
  },
  shark: {
    sink: 1.1,
    parts: [
      { geo: () => merge([
        part(cone(0.42, 1.1, 3), 0xffffff, [0, 0.38, 0], [-0.35, Math.PI / 6, 0], [0.32, 1, 1]),
        // The body, just under the water: seen through it, darker.
        part(ball(1, 10, 6), 0x9aa3ad, [0, -0.6, -0.4], [0, 0, 0], [0.42, 0.3, 1.5]),
      ]), n: 1, at: [[0, 0, 0]], tint: () => SHARK_TINT.value },
      { geo: () => merge([part(cone(0.22, 0.5, 3), 0xffffff, [0, 0.2, 0], [-0.5, Math.PI / 6, 0], [0.3, 1, 1])]), n: 1, at: [[0, 0, -1.7]],
        move: (_k, p, o) => {
          o.ry = Math.sin(p.age * 3 + p.seed) * 0.35;
          // Now and then a tail flick: up out of the water for a moment.
          const f = (p.age + p.seed) % 7; o.y = f < 0.6 ? Math.sin(f / 0.6 * Math.PI) * 0.35 - 0.1 : -0.1; o.rx = f < 0.6 ? -Math.sin(f / 0.6 * Math.PI) * 0.5 : 0;
        }, tint: () => SHARK_TINT.value },
    ],
    body: (p, o) => { o.y = -0.05 + Math.sin(p.age * 2 + p.seed) * 0.04; },
  },
  fish: {
    sink: 0,
    parts: [{ geo: () => merge([
      part(ball(1, 9, 6), 0xffffff, [0, 0, 0], [0, 0, 0], [0.09, 0.13, 0.28]),
      part(cone(0.13, 0.2, 3), 0xffffff, [0, 0, -0.33], [-Math.PI / 2, 0, 0], [0.3, 1, 1]),
      ...eyes(0.07, 0.04, 0.18, 0.02),
    ]), n: 1, at: [[0, 0, 0]], tint: () => FISH_TINT.value }],
    body: (p, o) => {
      // One leap: out, over and back in, nose up then down.
      const f = Math.min(1, p.age / 1.3);
      o.z = (f - 0.5) * 2.2; o.y = Math.sin(Math.PI * f) * 1.3 - 0.3; o.rx = -Math.cos(Math.PI * f) * 1.0;
    },
  },
};
/** Leaning with the ground: all of the slope, and how quickly it follows (seconds). */
const ONE: [number, number] = [1, 1], LEAN_TAU = 0.2, LEAN_RATE = 1.2, LEG_UP = 0.4;
/** Sharks and fish: gray and orange, or gummy on Candy (set per skin, or by a realistic look). */
const SHARK_TINT = { value: 0x6f7f90 }, FISH_TINT = { value: 0xff9a3c };

function mulberry(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

interface Built3d { id: string; rig: Rig; meshes: THREE.InstancedMesh[]; used: number[]; own: { geo: THREE.BufferGeometry; mat: THREE.Material }[]; tints: (RigPart['tint'] | undefined)[]; moves: (RigPart['move'] | undefined)[]; body: Rig['body'] }

/**
 * A realistic look's passers-by (src/real/types.ts): replacement parts by species, one per part of today's rig (same
 * pivots, copies and motion), and the sharks' and fish's colors, for one skin. Shared and kept: LifeView never disposes them.
 */
export interface RealLife { skin: SkinId; rigs: Record<string, RealRigPart[]>; tints?: { shark?: number; fish?: number } }

export class LifeView {
  readonly group = new THREE.Group();
  readonly wander = new Wander();
  /** The ground drawn now (it may be a disaster's trench): figures stand on it. */
  ground: Terrain = FLAT;
  private skin: SkinId | null = null;
  private terrain: Terrain | null = null;
  private kinds: Built3d[] = [];
  private byId: Record<string, Built3d | undefined> = {};
  private pose: Pose = newPose();
  private body: Move = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, s: 1 };
  private mv: Move = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, sx: 1, s: 1 };
  private tmp = { base: new THREE.Matrix4(), flat: new THREE.Matrix4(), local: new THREE.Matrix4(), w: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(0, 0, 0, 'YXZ'), p: new THREE.Vector3(), s: new THREE.Vector3(), c: new THREE.Color(), a: new THREE.Vector3(), b: new THREE.Vector3() };
  /** Per figure (party slot, member): how far it leans with the ground now (pitch, roll), and its party's age when last drawn. */
  private lean = new Float32Array(MAX.parties * 4 * 3);
  /** Draw calls and triangles shown now (for the notes). */
  stats = { figures: 0, draws: 0, triangles: 0 };
  /** The realistic look's passers-by while it is on (null: today's). */
  private real: RealLife | null = null;

  /**
   * Draws the realistic look's rigs and colors (`real`), or today's (null), from now on: each part's geometry and
   * material swapped on the same meshes, so where everyone is and what they do carry on. A replacement whose part count
   * differs from today's rig is ignored.
   */
  setReal(real: RealLife | null) {
    if (real === this.real) return;
    this.real = real;
    this.tints();
    for (const k of this.kinds) this.dress(k);
  }

  /** The look's passers-by if they are for the skin shown. */
  private mine() { return this.real && this.real.skin === this.skin ? this.real : null; }

  /** The sharks' and fish's colors: the skin's, or the look's. */
  private tints() {
    const skin = this.skin, T = this.mine()?.tints;
    SHARK_TINT.value = T?.shark ?? (skin === 'candy' ? 0x4fb3ff : 0x6f7f90); FISH_TINT.value = T?.fish ?? (skin === 'candy' ? 0xff4f6d : 0xff9a3c);
  }

  /** Puts a kind's parts in the look's rig if it has one for it, else in its own. */
  private dress(k: Built3d) {
    const alt = this.mine()?.rigs[k.id], real = alt && alt.length === k.meshes.length ? alt : null, use = real ?? k.own;
    k.meshes.forEach((m, i) => { m.geometry = use[i].geo; m.material = use[i].mat; });
    // A look's part may color its copies its own way, only where today's part has colors per copy.
    k.tints = k.rig.parts.map((pt, i) => (pt.tint ? real?.[i].tint ?? pt.tint : undefined));
    // And may move its own way (src/real/types.ts RealRigPart.move, .body).
    k.moves = k.rig.parts.map((pt, i) => real?.[i].move ?? pt.move); k.body = real?.[0].body ?? k.rig.body;
  }

  /** The skin and the run: builds the skin's kinds when the skin or land changes, and tells the walkers where the run is. */
  update(skin: SkinId, run: Built & { terrain: Terrain }) {
    if (skin !== this.skin || run.terrain !== this.terrain) {
      this.skin = skin; this.terrain = run.terrain;
      this.build(skin);
      this.wander.setLand(skin, run.terrain, placeProps(skin, run.terrain));
    }
    this.wander.setRun(run);
  }

  /** A floating marble is here (a shark may come and circle it, at a distance). */
  notice(x: number, z: number) { this.wander.notice(x, z); }

  /** Something loud or exciting happened here: walkers nearby stop and look (see Wander.gawk). */
  gawk(x: number, z: number, reach?: number, secs?: number) { this.wander.gawk(x, z, reach, secs); }
  /** A disaster here: walkers near it look, then hurry on (see Wander.scare). */
  scare(x: number, z: number, reach?: number, secs?: number) { this.wander.scare(x, z, reach, secs); }

  /** For the test scenes: the same passers-by at once for the same seed, on paths past `look` (see Wander.stage). */
  stage(seed: number, look: THREE.Vector3): number {
    const f = this.wander.focus; f.x = look.x; f.y = look.y; f.z = look.z; f.on = true;
    return this.wander.stage(seed);
  }

  private build(skin: SkinId) {
    for (const k of this.kinds) k.meshes.forEach((m, i) => { this.group.remove(m); k.own[i].geo.dispose(); k.own[i].mat.dispose(); m.dispose(); });
    this.kinds = []; this.byId = {};
    this.tints();
    const shiny = skin === 'candy' ? 0.3 : 0.75;
    for (const S of passersOf(skin)) {
      const rig = RIGS[S.id];
      if (!rig) continue;
      const meshes = rig.parts.map(pt => {
        const geo = pt.geo(), mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: shiny, side: THREE.DoubleSide });
        const mesh = new THREE.InstancedMesh(geo, geo.getAttribute('flickNow') ? flicking(mat) : mat, MAX.walkers * pt.n);
        if (pt.tint) mesh.setColorAt(0, this.tmp.c.setHex(0xffffff));
        mesh.castShadow = !!pt.shadow; mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false;
        this.group.add(mesh);
        return mesh;
      });
      const b = { id: S.id, rig, meshes, used: rig.parts.map(() => 0), own: meshes.map(m => ({ geo: m.geometry, mat: m.material as THREE.Material })), tints: rig.parts.map(pt => pt.tint), moves: rig.parts.map(pt => pt.move), body: rig.body };
      this.dress(b);
      this.kinds.push(b); this.byId[S.id] = b;
    }
  }

  /**
   * Puts a foot (the part in `tmp.local`, in the figure's frame) on the ground under it: where the figure's stance would
   * put its sole on level ground (`tmp.flat`: no lean) is how high above the ground it should be (0 while planted, up
   * while stepping); where it is now (`tmp.base`: leaning with the slope) is compared with the ground right under it,
   * and the leg is lengthened or shortened along itself (or the part moved up or down) by the difference, within limits.
   */
  private place(foot: NonNullable<RigPart['foot']>, P: Pose, size: number) {
    const T = this.tmp, f = foot.at;
    // (Never under the ground: a biped's sway and lean tip a planted sole a little below it on level ground.)
    const want = Math.max(0, T.a.set(f[0], f[1], f[2]).applyMatrix4(T.w.multiplyMatrices(T.flat, T.local)).y - P.y);
    const sole = T.b.set(f[0], f[1], f[2]).applyMatrix4(T.w.multiplyMatrices(T.base, T.local));
    // (Not while a penguin slides on its belly: its feet are tucked up.)
    const dy = (this.ground.height(sole.x, sole.z) + want - sole.y) * (1 - P.slide) * (P.airOn ? P.air.ground : 1);
    if (foot.fit === 'shift') { T.local.elements[13] += Math.max(-0.3, Math.min(0.3, dy / size)); return; }
    // How far the sole hangs below the leg's top, in the world: the leg stretches along itself by dy over that.
    const drop = T.w.elements[13] - sole.y;
    if (drop > 0.05 * size) { const k = Math.max(0.7, Math.min(1.3, 1 - dy / drop)); T.local.scale(T.s.set(1, k, 1)); }
  }

  /** Moves everyone on by `dt` seconds of the view's time and poses them. `look` is where the camera looks: new paths mostly pass near it. */
  tick(dt: number, look?: THREE.Vector3, eye?: THREE.Vector3) {
    if (look) { const f = this.wander.focus; f.x = look.x; f.y = look.y; f.z = look.z; f.on = true; }
    if (eye) { const e = this.wander.eye; e.x = eye.x; e.y = eye.y; e.z = eye.z; e.on = true; }
    const W = this.wander, T = this.tmp, P = this.pose, B = this.body, M = this.mv;
    W.step(dt);
    for (const k of this.kinds) for (let i = 0; i < k.used.length; i++) k.used[i] = 0;
    let figures = 0;
    for (const party of W.parties) {
      if (!party.active) continue;
      const kind = this.byId[party.spec.id];
      if (!kind) continue;
      const rig = kind.rig, S = party.spec;
      const pIndex = W.parties.indexOf(party), land = S.medium === 'land', tilt = rig.tilt ?? ONE;
      for (let m = 0; m < party.members; m++) {
        W.pose(party, m, P);
        // (In the air, a flight says how high: src/candyFlight.ts.)
        const aloft = P.airOn && P.air.aloft, fly = P.airOn ? P.air.fly : 0;
        if (S.medium !== 'water' && !aloft) P.y = this.ground.height(P.x, P.z);
        figures++;
        B.x = B.y = B.z = B.rx = B.ry = B.rz = 0; B.sx = 1; B.s = 1;
        kind.body?.(P, B);
        // Swimmers rise and sink; the rest grow and shrink.
        const sink = rig.sink !== undefined ? (1 - P.size) * (rig.sink + 0.4) : 0, size = rig.sink !== undefined ? 1 : Math.max(0.001, P.size);
        const sh = Math.sin(P.heading), ch = Math.cos(P.heading);
        // Leaning with the ground (2026-12-18): the slope under it, from the ground's height a little ahead, behind and to
        // each side (over the figure's footprint, so a crease between the ground's triangles does not jolt it), eased.
        let lp = 0, lr = 0;
        if (land && (tilt[0] || tilt[1])) {
          const g = this.ground, a = Math.max(0.3, S.r * 0.8) * size, i = (pIndex * 4 + m) * 3, L = this.lean;
          const along = (g.height(P.x + sh * a, P.z + ch * a) - g.height(P.x - sh * a, P.z - ch * a)) / (2 * a);
          const across = (g.height(P.x + ch * a, P.z - sh * a) - g.height(P.x - ch * a, P.z + sh * a)) / (2 * a);
          // (Not when a flight holds the body: it eases upright as it takes off, and back into the slope after landing.)
          const tp = -Math.atan(along) * tilt[0] * (1 - fly), tr = Math.atan(across) * tilt[1] * (1 - fly);
          if (!(L[i + 2] > 0) || party.age < L[i + 2]) { L[i] = tp; L[i + 1] = tr; }
          else {
            // Eased, and never faster than LEAN_RATE (turning on the spot on a steep slope swaps pitch and roll quickly).
            const k = 1 - Math.exp(-dt / LEAN_TAU), top = LEAN_RATE * dt;
            L[i] += Math.max(-top, Math.min(top, (tp - L[i]) * k)); L[i + 1] += Math.max(-top, Math.min(top, (tr - L[i + 1]) * k));
          }
          L[i + 2] = party.age;
          lp = L[i]; lr = L[i + 1];
        }
        T.p.set(P.x + sh * B.z * size, P.y + B.y * size - sink, P.z + ch * B.z * size);
        const fit = land && this.ground.grid !== null && !(aloft && P.air.ground <= 0);
        if (fit) T.flat.compose(T.p, T.q.setFromEuler(T.e.set(B.rx, P.heading + B.ry, B.rz, 'YXZ')), T.s.setScalar(size));
        T.q.setFromEuler(T.e.set(B.rx + lp, P.heading + B.ry, B.rz + lr, 'YXZ'));
        T.base.compose(T.p, T.q, T.s.setScalar(size));
        for (let pi = 0; pi < rig.parts.length; pi++) {
          const pt = rig.parts[pi], mesh = kind.meshes[pi], tint = kind.tints[pi], foot = fit ? pt.foot : undefined;
          for (let k = 0; k < pt.n; k++) {
            M.x = M.y = M.z = M.rx = M.ry = M.rz = 0; M.sx = 1; M.s = 1; M.sy = 1;
            kind.moves[pi]?.(k, P, M);
            // Legs hang nearer upright than the body leans (as an animal's do on a slope).
            if (foot?.fit === 'stretch') { M.rx -= LEG_UP * lp; M.rz -= LEG_UP * lr; }
            const a = pt.at[k];
            T.local.compose(T.p.set(a[0] + M.x, a[1] + M.y, a[2] + M.z), T.q.setFromEuler(T.e.set(M.rx, M.ry, M.rz, 'XYZ')), T.s.set(M.s * M.sx, M.s * (M.sy ?? 1), M.s));
            if (foot) this.place(foot, P, size);
            const i = kind.used[pi]++;
            mesh.setMatrixAt(i, T.local.premultiply(T.base));
            // Ears and tail, now and then (flick3d.ts).
            const flick = mesh.geometry.getAttribute('flickNow') as THREE.InstancedBufferAttribute | undefined;
            if (flick) { flicks(P, flick.array as Float32Array, 3 * i); flick.needsUpdate = true; }
            if (tint) mesh.setColorAt(i, T.c.setHex(tint(k, P)));
          }
        }
      }
    }
    let draws = 0, tris = 0;
    for (const k of this.kinds) for (let i = 0; i < k.meshes.length; i++) {
      const mesh = k.meshes[i], n = k.used[i];
      mesh.count = n; mesh.visible = n > 0;
      if (n) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        draws++; tris += n * (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.getAttribute('position').count) / 3;
      }
    }
    this.stats.figures = figures; this.stats.draws = draws; this.stats.triangles = Math.round(tris);
  }
}

/** Today's rig of a species (for tests: a realistic look's replacement must have as many parts). */
export const rigOf = (id: string): Rig | undefined => RIGS[id];

/** Triangles of every kind's figure (all its parts and copies), for the notes. */
export const lifeTriangles = () => Object.fromEntries(Object.entries(RIGS).map(([id, r]) => [id, r.parts.reduce((a, pt) => { const g = pt.geo(), n = g.getAttribute('position').count / 3; g.dispose(); return a + n * pt.n; }, 0)]));
