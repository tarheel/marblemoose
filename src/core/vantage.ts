import { Swept } from './sweep';
import { Blob } from './pieces';
import { R, WALL } from './constants';
import { Terrain, FLAT } from './terrain';

export interface Vec { x: number; y: number; z: number }
export interface Angles { theta: number; phi: number }

/** The lowest the camera may be above the ground under it. */
export const EYE_CLEAR = 0.6;

/** Where the camera sits for the given angles: on a sphere of `radius` around `target`, never underground. */
export function eyeAt(target: Vec, a: Angles, radius: number, terrain: Terrain = FLAT): Vec {
  const sp = Math.sin(a.phi), x = target.x + radius * sp * Math.sin(a.theta), z = target.z + radius * sp * Math.cos(a.theta);
  return { x, y: Math.max(terrain.height(x, z) + EYE_CLEAR, target.y + radius * Math.cos(a.phi)), z };
}

/** Does the ground (a hill) stand in the way of the straight line from the camera to a marble? Never on Flat. */
export function hillBlocks(terrain: Terrain, eye: Vec, at: Vec): boolean {
  if (!terrain.grid) return false;
  const len = Math.hypot(at.x - eye.x, at.z - eye.z), steps = Math.ceil(len / 1);
  // The last stretch near the marble does not count: a marble low over the ground is still in view.
  for (let k = 1; k < steps; k++) {
    const t = k / steps;
    if (t * len > len - 1.5) break;
    const x = eye.x + (at.x - eye.x) * t, y = eye.y + (at.y - eye.y) * t, z = eye.z + (at.z - eye.z) * t;
    if (y < terrain.height(x, z) + 0.2) return true;
  }
  return false;
}

function hits(eye: Vec, at: Vec, cx: number, cy: number, cz: number, r: number): boolean {
  const dx = at.x - eye.x, dy = at.y - eye.y, dz = at.z - eye.z, len2 = dx * dx + dy * dy + dz * dz;
  let t = ((cx - eye.x) * dx + (cy - eye.y) * dy + (cz - eye.z) * dz) / (len2 || 1);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const px = eye.x + dx * t - cx, py = eye.y + dy * t - cy, pz = eye.z + dz * t - cz;
  return px * px + py * py + pz * pz < r * r;
}

/**
 * Is the straight line from the camera to a marble blocked by track or a tub?
 * `near` is the marble's own track sample: the stretch it is rolling in does not count.
 */
export function blocked(sw: Swept, blobs: Blob[], eye: Vec, at: Vec, near: number, terrain: Terrain = FLAT): boolean {
  if (hillBlocks(terrain, eye, at)) return true;
  const r = R + WALL + 0.05;
  for (let i = 0; i < sw.n; i += 2) {
    if (Math.abs(i - near) < 14) continue;
    if (hits(eye, at, sw.P[3 * i], sw.P[3 * i + 1], sw.P[3 * i + 2], r)) return true;
  }
  for (const b of blobs) if (hits(eye, at, b.x, b.y, b.z, b.r)) return true;
  return false;
}

/**
 * Finds camera angles with a clear view of the marble, changing as little as possible.
 * A view that is also clear of the spot the marble is heading for is preferred, so the camera
 * does not have to move again a moment later. Returns null if no angle is clear.
 */
export function pickVantage(sw: Swept, blobs: Blob[], at: Vec, near: number, now: Angles, radius: number, terrain: Terrain = FLAT): Angles | null {
  const ahead = Math.min(sw.n - 1, near + 20);
  const next: Vec = { x: sw.P[3 * ahead], y: sw.P[3 * ahead + 1] - R * 0.5, z: sw.P[3 * ahead + 2] };
  let best: Angles | null = null, bestCost = Infinity;
  for (const phi of [now.phi, 0.8, 0.55, 0.3]) {
    if (phi > now.phi + 1e-6) continue;                   // only ever look from higher up, not lower
    for (let k = 0; k <= 9; k++) for (const sign of k === 0 ? [1] : [1, -1]) {
      const a = { theta: now.theta + sign * k * 0.35, phi };
      const eye = eyeAt(at, a, radius, terrain);
      if (blocked(sw, blobs, eye, at, near, terrain)) continue;
      const cost = k * 0.35 + (now.phi - phi) * 1.5 + (blocked(sw, blobs, eye, next, ahead, terrain) ? 1.2 : 0);
      if (cost < bestCost) { bestCost = cost; best = a; }
    }
  }
  return best;
}

/** Follow's distance from the marble, and how high it looks from when nothing is in the way. */
export const FOLLOW = { radius: 13, phi: 1.15 };
/**
 * Where Follow starts from (owner, 2026-12-21: always one best place, whatever the camera was doing before): beside the
 * marble and a little behind it, so the track ahead runs across the picture, on whichever side and from whichever height
 * the marble and the track it is about to roll down show best. Depends only on the run, the place `near` on it
 * and `avoid` (Marblebot, who should not stand large in front of the picture).
 */
export function followVantage(sw: Swept, blobs: Blob[], at: Vec, near: number, terrain: Terrain = FLAT, avoid: Blob | null = null, radius = FOLLOW.radius): Angles {
  const last = sw.n - 1, i0 = Math.max(0, Math.min(last, near)), on = (i: number): Vec => ({ x: sw.P[3 * i], y: sw.P[3 * i + 1], z: sw.P[3 * i + 2] });
  // The way it is heading, taken over the next few units.
  let hx = 0, hz = 0;
  for (let i = i0; i <= Math.min(last, i0 + 25); i++) { hx += sw.T[3 * i]; hz += sw.T[3 * i + 2]; }
  const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
  const heading = Math.atan2(hx, hz), ahead = [12, 24, 36, 48, 60].map(d => Math.min(last, i0 + d));
  let best: Angles = { theta: heading + 1.9, phi: FOLLOW.phi }, bestCost = Infinity;
  for (const phi of [FOLLOW.phi, 0.95, 0.75, 0.5]) for (let k = 0; k <= 7; k++) for (const side of [1, -1]) {
    const off = 0.8 + k * 0.3, a = { theta: heading + side * off, phi }, eye = eyeAt(at, a, radius, terrain);
    let cost = Math.abs(off - 1.9) * 1.2 + (FOLLOW.phi - phi) * 2 + (side < 0 ? 0.05 : 0);
    if (blocked(sw, blobs, eye, at, i0, terrain)) cost += 6;
    for (const i of ahead) if (blocked(sw, blobs, eye, on(i), i, terrain)) cost += 0.7;
    if (avoid) for (const p of [at, ...ahead.slice(0, 3).map(on)]) if (hits(eye, p, avoid.x, avoid.y, avoid.z, avoid.r)) cost += 1.5;
    // In the foreground, nearer than the marble: the nearer, the larger it stands.
    if (avoid) cost += 0.4 * Math.max(0, radius + 1 - Math.hypot(eye.x - avoid.x, eye.y - avoid.y, eye.z - avoid.z));
    if (cost < bestCost) { bestCost = cost; best = a; }
  }
  return best;
}

/**
 * Where a ray from `eye` along `dir` first meets the ground (or water), within `far`; null if it reaches the sky.
 * Marches in steps of a unit and then halves the last step a few times.
 */
export function groundHit(eye: Vec, dir: Vec, terrain: Terrain = FLAT, far = 600): Vec | null {
  const n = Math.hypot(dir.x, dir.y, dir.z) || 1, dx = dir.x / n, dy = dir.y / n, dz = dir.z / n;
  const below = (t: number) => eye.y + dy * t < Math.max(terrain.height(eye.x + dx * t, eye.z + dz * t), terrain.water);
  if (below(0)) return null;
  let a = 0;
  for (let b = 1; b <= far; a = b, b += 1) {
    if (!below(b)) continue;
    for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (below(m)) b = m; else a = m; }
    return { x: eye.x + dx * b, y: eye.y + dy * b, z: eye.z + dz * b };
  }
  return null;
}

/**
 * Zooming toward a point instead of the middle of the screen: the camera's distance is multiplied by `factor`, and the
 * point it turns about moves the same way about `anchor`, so whatever is under the fingers stays under them.
 */
export function zoomAbout(focus: Vec, anchor: Vec, factor: number): Vec {
  return { x: anchor.x + (focus.x - anchor.x) * factor, y: anchor.y + (focus.y - anchor.y) * factor, z: anchor.z + (focus.z - anchor.z) * factor };
}
