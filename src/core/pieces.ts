import { Turtle, RawPt } from './turtle';
import { STD_SLOPE, R, WALL, LIFT_RISE, FLOW_RISE, FLOW_SETTLE, FLOW_NONE } from './constants';

export interface MeshData { verts: number[]; idx: number[]; color: number }
export interface Blob { x: number; y: number; z: number; r: number }
export interface FinishZone { x: number; y: number; z: number; r: number; rim: number }

export interface PieceDef {
  id: string;
  name: string;
  role?: 'start' | 'finish';
  /** Which way to draw the palette icon: looking down, or from the side. */
  icon: 'top' | 'side';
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
  /** Lowest point of the piece below its entry. */
  lowest: number;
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
  { id: 'chute', name: 'Chute', icon: 'side', draw: t => { t.run(0.8).run(1.6, STD_SLOPE, 0.95).run(1.6, 0.95, 0.95).run(2.2, 0.95, STD_SLOPE).run(1.2); } },
  { id: 'wave', name: 'Bumps', icon: 'side', draw: t => {
      t.run(0.6).run(1.4, STD_SLOPE, 0.45).run(1.4, 0.45, 0.02).run(1.4, 0.02, 0.45).run(1.4, 0.45, 0.02).run(1.4, 0.02, 0.45).run(1.4, 0.45, STD_SLOPE).run(0.6);
    } },
  { id: 'lift', name: 'Air lift', icon: 'side', draw: t => {
      // Measure the fixed parts first, then add exactly enough straight tube to rise by LIFT_RISE.
      const probe = new Turtle();
      liftPath(probe, 0);
      liftPath(t, LIFT_RISE - probe.y);
    } },
  { id: 'finish', name: 'Finish', role: 'finish', icon: 'top', draw: t => { t.run(1.6); } },
];

const cache = new Map<string, PieceGeom>();

export function pieceDef(id: string): PieceDef | undefined { return PIECES.find(p => p.id === id); }

export function pieceGeom(id: string): PieceGeom {
  const hit = cache.get(id);
  if (hit) return hit;
  const def = pieceDef(id);
  if (!def) throw new Error('Unknown piece: ' + id);
  const t = new Turtle();
  def.draw(t);
  const samples = t.resampled(), last = samples[samples.length - 1];
  const geom: PieceGeom = { def, samples, exit: { x: last.x, y: last.y, z: last.z, yaw: t.yaw }, extras: [], blobs: [], lowest: 0 };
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
  geom.lowest = low;
  cache.set(id, geom);
  return geom;
}
