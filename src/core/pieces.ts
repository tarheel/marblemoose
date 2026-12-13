import { Turtle, RawPt } from './turtle';
import { STD_SLOPE, R, WALL, LIFT_RISE, FLOW_RISE, FLOW_SETTLE, FLOW_NONE } from './constants';
import { sweep } from './sweep';

export interface MeshData { verts: number[]; idx: number[]; color: number }
export interface Vec { x: number; y: number; z: number }

/**
 * The moving part of a mechanism piece, in the piece's own coordinates.
 * `out` is the sample where the track picks up again after the mechanism.
 */
export type MachineSpec =
  | { kind: 'toilet'; c: Vec; rimR: number; plugY: number; need: number; out: number }
  | { kind: 'drums'; lip: Vec; pads: (Vec & { r: number })[]; land: Vec; out: number }
  | { kind: 'wheel'; c: Vec; radius: number; seats: number; dock: Vec; land: Vec; out: number };
export interface Blob { x: number; y: number; z: number; r: number }
export interface FinishZone { x: number; y: number; z: number; r: number; rim: number }

export interface PieceDef {
  id: string;
  name: string;
  role?: 'start' | 'finish';
  /** Sample spacing, for pieces with bends too tight for the usual one. */
  ds?: number;
  /** Which way to draw the palette icon: looking down, or from the side. */
  icon: 'top' | 'side';
  /** A hand-drawn icon, for pieces whose centerline says little about them. */
  glyph?: string;
  machine?: MachineSpec['kind'];
  draw(t: Turtle): void;
}

export interface PieceGeom {
  def: PieceDef;
  samples: RawPt[];
  exit: { x: number; y: number; z: number; yaw: number };
  /** Solid shapes besides the track itself, in the piece's own coordinates. */
  extras: MeshData[];
  /** Extra space the piece takes up, for the no-overlap rule. */
  blobs: Blob[];
  finish?: FinishZone;
  machine?: MachineSpec;
  /** Lowest point of the piece below its entry. */
  lowest: number;
  /** The least v*v/g a marble must arrive with for the piece to work. 0 if any speed will do. */
  minQ: number;
}

const P_STD = -Math.atan(STD_SLOPE);
const HALF = Math.PI / 2;

/** A tub that catches marbles at the end of a run: low rim on the near side, tall backboard on the far side. */
function tub(cx: number, rim: number, radius: number, depth: number): MeshData {
  const SEG = 36, ROWS = 5, verts: number[] = [], idx: number[] = [];
  const floor = rim - depth;
  verts.push(cx, floor - 0.12, 0);                       // dished floor: center is the lowest point
  for (let k = 0; k < SEG; k++) {
    const a = (k / SEG) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const far = (1 + c) / 2, t = Math.min(1, Math.max(0, (far - 0.3) / 0.5));
    const top = rim + 2.6 * t * t * (3 - 2 * t);
    for (let r = 0; r <= ROWS; r++) verts.push(cx + c * radius, floor + ((top - floor) * r) / ROWS, s * radius);
  }
  const at = (k: number, r: number) => 1 + (k % SEG) * (ROWS + 1) + r;
  for (let k = 0; k < SEG; k++) {
    idx.push(0, at(k + 1, 0), at(k, 0));
    for (let r = 0; r < ROWS; r++) idx.push(at(k, r), at(k + 1, r), at(k, r + 1), at(k + 1, r), at(k + 1, r + 1), at(k, r + 1));
  }
  return { verts, idx, color: 0xffd23f };
}

const TUB_R = 2.0, TUB_DEPTH = 1.2;

/** Spins a profile of [radius, height] points round a vertical axis. `skip` leaves holes. */
function revolve(profile: [number, number][], cx: number, cz: number, color: number, skip?: (angle: number, row: number) => boolean): MeshData {
  const SEG = 32, verts: number[] = [], idx: number[] = [], rows = profile.length;
  for (let k = 0; k < SEG; k++) {
    const a = (k / SEG) * Math.PI * 2;
    for (const [r, y] of profile) verts.push(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r);
  }
  const at = (k: number, r: number) => (k % SEG) * rows + r;
  for (let k = 0; k < SEG; k++) for (let r = 0; r < rows - 1; r++) {
    if (skip && skip(((k + 0.5) / SEG) * Math.PI * 2, r)) continue;
    idx.push(at(k, r), at(k + 1, r), at(k, r + 1), at(k + 1, r), at(k + 1, r + 1), at(k, r + 1));
  }
  return { verts, idx, color };
}

function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: number): MeshData {
  const verts = [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1];
  const idx = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 6, 2, 3, 7, 6, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3];
  return { verts, idx, color };
}

/* Toilet: marbles pour over the rim into the bowl and sit on a plug until there are enough to flush. */
const BOWL_R = 1.3, BOWL_DEEP = 0.9, THROAT = 0.5, TOILET_DROP = R + WALL + 0.05 + BOWL_DEEP + THROAT + 0.1;
export const TOILET_NEED = 3;
/* Drum set: marbles bounce from drum to drum, then into the track again. Pads are placed relative to the lip they leave from. */
const DRUM_PADS = [{ x: 1.6, y: -1.2, z: 0, r: 0.75 }, { x: 3.5, y: -1.6, z: 0.9, r: 0.62 }, { x: 5.3, y: -2.0, z: -0.8, r: 0.62 }, { x: 7.1, y: -2.0, z: 0.55, r: 0.7 }];
const DRUM_REACH = 9.0, DRUM_DROP = 3.0;
/* Ferris wheel: stands beside the track, picks marbles up at the bottom and sets them down at the top. */
const WHEEL_R = 3.45, WHEEL_SIDE = 1.25;
export const WHEEL_SEATS = 8;

/** In along a trough, up a clear tube on a stream of air, over the top, and out along a trough. */
function liftPath(t: Turtle, h: number) {
  t.run(1.0);
  t.tube = true; t.run(0.6);
  t.flow = FLOW_RISE; t.pitchArc(1.3, P_STD, HALF).rise(h).pitchArc(1.1, HALF, HALF / 2);
  t.flow = FLOW_SETTLE; t.pitchArc(1.1, HALF / 2, P_STD).run(1.0);
  t.tube = false; t.flow = FLOW_NONE; t.run(1.2);
}

export const PIECES: PieceDef[] = [
  { id: 'start', name: 'Start', role: 'start', icon: 'top', draw: t => { t.run(1.6); } },
  { id: 'straight', name: 'Straight', icon: 'top', draw: t => { t.run(5); } },
  { id: 'long', name: 'Long', icon: 'top', draw: t => { t.run(10); } },
  { id: 'curve-l', name: 'Left', icon: 'top', draw: t => { t.run(0.4).turn(HALF, 2.4).run(0.4); } },
  { id: 'curve-r', name: 'Right', icon: 'top', draw: t => { t.run(0.4).turn(-HALF, 2.4).run(0.4); } },
  { id: 'uturn-l', name: 'U-turn left', icon: 'top', draw: t => { t.run(0.4).turn(Math.PI, 2.2).run(0.4); } },
  { id: 'uturn-r', name: 'U-turn right', icon: 'top', draw: t => { t.run(0.4).turn(-Math.PI, 2.2).run(0.4); } },
  { id: 's-l', name: 'Slide left', icon: 'top', draw: t => { t.run(0.3).turn(0.7, 3).turn(-0.7, 3).run(0.3); } },
  { id: 's-r', name: 'Slide right', icon: 'top', draw: t => { t.run(0.3).turn(-0.7, 3).turn(0.7, 3).run(0.3); } },
  { id: 'spiral-l', name: 'Spiral left', icon: 'top', draw: t => { t.run(0.4).turn(4 * Math.PI, 2.6, 0.17).run(2.4); } },
  { id: 'spiral-r', name: 'Spiral right', icon: 'top', draw: t => { t.run(0.4).turn(-4 * Math.PI, 2.6, 0.17).run(2.4); } },
  { id: 'chute', name: 'Chute', icon: 'side', draw: t => { t.run(0.6).run(3.0, STD_SLOPE, 0.95).run(0.9, 0.95, 0.95).run(2.4, 0.95, STD_SLOPE).run(1.0); } },
  { id: 'wave', name: 'Bumps', icon: 'side', draw: t => {
      t.run(0.6).run(1.4, STD_SLOPE, 0.45).run(1.4, 0.45, 0.02).run(1.4, 0.02, 0.45).run(1.4, 0.45, 0.02).run(1.4, 0.02, 0.45).run(1.4, 0.45, STD_SLOPE).run(0.6);
    } },
  { id: 'loop', name: 'Loop', icon: 'side', ds: 0.08, draw: t => { t.run(0.6).loop(0.75, 1.3).run(1.2); } },
  { id: 'lift', name: 'Air lift', icon: 'side', draw: t => {
      // Measure the fixed parts first, then add exactly enough straight tube to rise by LIFT_RISE.
      const probe = new Turtle();
      liftPath(probe, 0);
      liftPath(t, LIFT_RISE - probe.y);
    } },
  { id: 'toilet', name: 'Toilet', icon: 'side', machine: 'toilet',
    glyph: '<path class="line" d="M12 8h12v20M12 28h26c0 9-6 14-13 14h-3c-5 0-10-5-10-14zM22 42v7h12"/><circle class="dot" cx="31" cy="24" r="4"/>',
    draw: t => { t.run(1.4).jump(BOWL_R, -TOILET_DROP, 0, 0.3); t.tube = true; t.pitchArc(1.0, -HALF, P_STD).run(0.5); t.tube = false; t.run(1.4); } },
  { id: 'drums', name: 'Drum set', icon: 'side', machine: 'drums',
    glyph: '<ellipse class="line" cx="28" cy="24" rx="17" ry="6"/><path class="line" d="M11 24v14c0 5 34 5 34 0V24M43 6l-10 14M13 6l10 14"/><circle class="dot" cx="28" cy="12" r="4"/>',
    draw: t => { t.run(1.2).jump(DRUM_REACH, -DRUM_DROP, 0, 0.25).run(1.8); } },
  { id: 'wheel', name: 'Ferris wheel', icon: 'side', machine: 'wheel',
    glyph: '<circle class="line" cx="28" cy="24" r="17"/><path class="line" d="M28 7v34M11 24h34M16 12l24 24M40 12L16 36M28 24L16 50M28 24l12 26"/><circle class="dot" cx="28" cy="41" r="4"/>',
    draw: t => { t.run(0.5); t.tube = true; t.run(1.1); t.tube = false; t.jump(0.9, 2 * WHEEL_R - 0.35, 0, 0.2).run(1.8); } },   // marbles queue in a clear tube
  { id: 'finish', name: 'Finish', role: 'finish', icon: 'top', draw: t => { t.run(1.6); } },
];

/**
 * How firmly the forecast must have a marble pressed onto the track at the top of a loop, in
 * units of its weight. Set well above zero: it puts the "too slow" line between one chute and
 * two, and leaves room for the forecast being off.
 */
const LOOP_GRIP = 0.43;

/** The slowest arrival (as v*v/g) that still carries a marble all the way round the piece's loops. */
function minEntrySpeed(samples: RawPt[]): number {
  const n = samples.length, P = new Float32Array(3 * n);
  samples.forEach((s, i) => { P[3 * i] = s.x; P[3 * i + 1] = s.y; P[3 * i + 2] = s.z; });
  const path = { n, P, tube: Uint8Array.from(samples, s => +s.tube), flow: Uint8Array.from(samples, s => s.flow), piece: new Uint16Array(n),
    brk: Uint8Array.from(samples, s => +s.brk), roll: Uint8Array.from(samples, s => +s.roll), qset: Float32Array.from(samples, s => s.q) };
  const holds = (q0: number) => { const sw = sweep(path, q0); for (let i = 0; i < n; i++) if (sw.roll[i] && sw.press[i] < LOOP_GRIP) return false; return true; };
  let lo = 0.1, hi = 40;
  for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; if (holds(mid)) hi = mid; else lo = mid; }
  return hi;
}

const cache = new Map<string, PieceGeom>();

export function pieceDef(id: string): PieceDef | undefined { return PIECES.find(p => p.id === id); }

export function pieceGeom(id: string): PieceGeom {
  const hit = cache.get(id);
  if (hit) return hit;
  const def = pieceDef(id);
  if (!def) throw new Error('Unknown piece: ' + id);
  const t = new Turtle();
  def.draw(t);
  const samples = t.resampled(def.ds), last = samples[samples.length - 1];
  const geom: PieceGeom = { def, samples, exit: { x: last.x, y: last.y, z: last.z, yaw: t.yaw }, extras: [], blobs: [], lowest: 0, minQ: 0 };
  let low = Infinity;
  for (const s of samples) low = Math.min(low, s.y - (R + WALL));
  if (def.role === 'finish') {
    const rim = last.y - (R + WALL) - 0.05, cx = last.x + TUB_R;
    geom.extras.push(tub(cx, rim, TUB_R, TUB_DEPTH));
    geom.finish = { x: cx, y: rim - TUB_DEPTH, z: 0, r: TUB_R, rim };
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      for (const dy of [-0.6, 1.0, 2.4]) geom.blobs.push({ x: cx + Math.cos(a) * 1.5, y: rim + dy, z: Math.sin(a) * 1.5, r: 0.9 });
    }
    low = Math.min(low, rim - TUB_DEPTH - 0.12);
  }
  if (def.machine) {
    const out = samples.findIndex(s => s.brk), E = samples[out - 1];
    const land = { x: samples[out + 2].x, y: samples[out + 2].y - (R - 0.22 - 0.02), z: samples[out + 2].z };
    if (def.machine === 'toilet') {
      const cx = E.x + BOWL_R, rim = E.y - (R + WALL) - 0.05, plugY = rim - BOWL_DEEP - THROAT;
      // Rim wall with a gap where the track pours in, the funnel, and the throat the plug closes.
      geom.extras.push(revolve([[BOWL_R, rim + 0.3], [BOWL_R, rim], [0.5, rim - BOWL_DEEP], [0.5, plugY - 0.12]], cx, 0, 0xfdfdfd,
        (a, row) => row === 0 && Math.abs(a - Math.PI) < 0.5));
      geom.extras.push(box(cx + BOWL_R, cx + BOWL_R + 0.6, rim - 0.3, rim + 2.3, -1.15, 1.15, 0xfdfdfd));   // the tank, which also stops fast marbles
      geom.machine = { kind: 'toilet', c: { x: cx, y: rim, z: 0 }, rimR: BOWL_R, plugY, need: TOILET_NEED, out };
      geom.blobs.push({ x: cx, y: rim - 0.5, z: 0, r: 1.5 }, { x: cx + BOWL_R + 0.3, y: rim + 1.0, z: 0, r: 1.4 }, { x: cx, y: rim + 0.9, z: 0, r: 1.2 });
    } else if (def.machine === 'drums') {
      const pads = DRUM_PADS.map(p => ({ x: E.x + p.x, y: E.y + p.y, z: p.z, r: p.r }));
      geom.machine = { kind: 'drums', lip: { x: E.x, y: E.y - (R - 0.22), z: 0 }, pads, land, out };
      for (const p of pads) { geom.blobs.push({ x: p.x, y: p.y - 0.2, z: p.z, r: p.r + 0.2 }, { x: p.x, y: p.y + 1.0, z: p.z, r: 0.7 }); low = Math.min(low, p.y - 0.55); }
    } else {
      const c = { x: E.x + 0.45, y: E.y + 0.15 + WHEEL_R, z: WHEEL_SIDE };
      geom.machine = { kind: 'wheel', c, radius: WHEEL_R, seats: WHEEL_SEATS, dock: { x: E.x - 0.32, y: E.y - (R - 0.22) + 0.32 * STD_SLOPE, z: 0 }, land, out };      // where the first marble in the queue waits
      for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; geom.blobs.push({ x: c.x + Math.cos(a) * WHEEL_R, y: c.y + Math.sin(a) * WHEEL_R, z: c.z, r: 0.85 }); }
      geom.blobs.push({ x: c.x, y: c.y, z: c.z, r: 1.6 });
      low = Math.min(low, c.y - WHEEL_R - 0.5);
    }
  }
  geom.lowest = low;
  if (samples.some(s => s.roll)) geom.minQ = minEntrySpeed(samples);
  cache.set(id, geom);
  return geom;
}
