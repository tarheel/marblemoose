/**
 * Tall supports under open track (drawing only). A post taller than TOWER.from is drawn as a tower: four slim legs
 * splayed from a small square under the post's collar out to a square foot on the ground, with a ring of rails and a
 * diagonal brace on each face every few units, like a toy construction kit's pylon. Posts from TOWER.thickFrom up to
 * that are drawn a little thicker, so there is no sudden jump in style. This file plans the shapes; view.ts draws them
 * as a few instanced meshes and disasters3d.ts topples them.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const TOWER = {
  /** Supports at least this tall (collar to the ground under the post) are towers. */
  from: 12,
  /**
   * From this height posts thicken (radius times 1 up to `thick` at `from`); towers that find no room are drawn so too.
   * Above the Flat start's tallest post (9.3), so a run on Flat that never climbs is drawn exactly as before.
   */
  thickFrom: 10, thick: 1.35,
  /** Half the side of the foot square: this much a unit of height, at most `most`, at least `least` (else no tower). */
  lean: 0.06, most: 2.0, least: 0.45,
  /** Half the side of the square the legs meet in, under the collar, and how far under the collar's top that is. */
  topHalf: 0.13, under: 0.14,
  /** A tower's foot corners stay within this share of the distance to the next support (so neighbors never meet). */
  apart: 0.45,
  /** Tall supports nearer than this to a tower already planned (the tallest are planned first) stay thick posts; and the air kept between a tower's foot square and any other support. */
  bunch: 7, air: 0.3,
  /** Rings: the first this far above the highest foot, then every `panel` times the side there, between these. */
  firstRing: 0.35, panel: 1.4, shortest: 2.0, longest: 3.5, clearTop: 1.0,
  /** Sizes: leg and brace radius, the hub ball at each joint, the foot's size against a post's foot. */
  leg: 0.065, brace: 0.035, hub: 0.1, foot: 0.75,
};

export type V3 = [number, number, number];

/** Where a support stands: on (x, z), its collar's top at `top`, the ground under it at `ground`, the track's direction (ax, az). */
export interface Support { x: number; z: number; top: number; ground: number; ax: number; az: number }

/** A tower's shape: four legs from the corners of the top square (at `legTop`) to its feet, and the rings' heights. */
export interface Tower {
  x: number; z: number; legTop: number; half: number;
  /** The square's axes: along the track (ax, az) and across it (-az, ax). */
  ax: number; az: number;
  /** Corner signs [along, across] of each leg, the top of each leg, and each foot (on the ground under it). */
  tops: V3[]; feet: V3[];
  rings: number[];
}

/** What a support is drawn as: a post `thick` times a plain post's radius, or a tower. */
export type Plan = { kind: 'post'; thick: number } | { kind: 'tower'; tower: Tower };

const CORNERS: [number, number][] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];

/** The post's thickness for a support of height h (1 below TOWER.thickFrom, TOWER.thick from TOWER.from). */
export function thickness(h: number): number {
  if (h <= TOWER.thickFrom) return 1;
  return 1 + (TOWER.thick - 1) * Math.min(1, (h - TOWER.thickFrom) / (TOWER.from - TOWER.thickFrom));
}

/** A tower on support s with foot half-side `half`: legs to the ground under each foot, rings up to near the top. */
export function towerShape(s: Support, half: number, ground: (x: number, z: number) => number): Tower {
  const legTop = s.top - TOWER.under, sx = -s.az, sz = s.ax, t = TOWER.topHalf;
  const tops: V3[] = [], feet: V3[] = [];
  for (const [a, b] of CORNERS) {
    tops.push([s.x + (a * s.ax + b * sx) * t, legTop, s.z + (a * s.az + b * sz) * t]);
    const fx = s.x + (a * s.ax + b * sx) * half, fz = s.z + (a * s.az + b * sz) * half;
    feet.push([fx, ground(fx, fz), fz]);
  }
  const highFoot = Math.max(...feet.map(f => f[1])), low = Math.min(...feet.map(f => f[1]));
  const rings: number[] = [];
  const sideAt = (y: number) => t + (half - t) * Math.max(0, Math.min(1, (legTop - y) / (legTop - low)));
  for (let y = highFoot + TOWER.firstRing; y < legTop - TOWER.clearTop; ) {
    rings.push(y);
    y += Math.min(TOWER.longest, Math.max(TOWER.shortest, TOWER.panel * 2 * sideAt(y)));
  }
  return { x: s.x, z: s.z, legTop, half, ax: s.ax, az: s.az, tops, feet, rings };
}

/** Where leg k of a tower is at height y (on the straight line from its top to its foot). */
export function legAt(t: Tower, k: number, y: number): V3 {
  const a = t.tops[k], f = t.feet[k], u = (a[1] - y) / (a[1] - f[1]);
  return [a[0] + (f[0] - a[0]) * u, y, a[2] + (f[2] - a[2]) * u];
}

/**
 * Whether a tower has room: no leg, ring or brace may pass over anything lower down nearer than Run.postBlocked's own
 * margin (`blocked(x, z, below)`: anything under `below` - 0.3 near (x, z)?, asked every 0.5 along each member, which still finds anything within 0.64 of it), and
 * nothing may stand inside it (asked on a grid over the foot square, up to the height the tower narrows to there).
 */
export function hasRoom(t: Tower, s: Support, blocked: (x: number, z: number, below: number) => boolean): boolean {
  const { legs, braces } = towerBeams(t);
  for (const [a, b] of [...legs, ...braces]) {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.5));
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      if (blocked(a[0] + (b[0] - a[0]) * u, a[2] + (b[2] - a[2]) * u, a[1] + (b[1] - a[1]) * u + 0.3)) return false;
    }
  }
  const half = t.half, top = TOWER.topHalf, hgt = t.legTop - Math.max(...t.feet.map(f => f[1])), sx = -s.az, sz = s.ax;
  const n = Math.max(2, Math.ceil((2 * half) / 0.6)), step = (2 * half) / n;
  for (let i = 1; i < n; i++) for (let j = 1; j < n; j++) {
    const u = -half + i * step, v = -half + j * step, m = Math.max(Math.abs(u), Math.abs(v));
    const y = m <= top ? t.legTop : t.legTop - ((m - top) / (half - top)) * hgt;
    if (blocked(s.x + u * s.ax + v * sx, s.z + u * s.az + v * sz, y + 0.3)) return false;
  }
  return true;
}

/**
 * Plans every support of a run: short ones stay posts (thickened from TOWER.thickFrom), tall ones become towers (one to a
 * bunch: see TOWER.bunch) as wide
 * as they have room for: TOWER.lean of their height, at most TOWER.most, no further than TOWER.apart of the way to the
 * next support, and narrower (by quarters) where something is in the way; a tower narrower than TOWER.least is a thick post.
 */
export function planSupports(list: Support[], ground: (x: number, z: number) => number, blocked: (k: number, x: number, z: number, below: number) => boolean): Plan[] {
  const plans: Plan[] = list.map(s => ({ kind: 'post', thick: thickness(s.top - s.ground) }));
  // Tallest first: where tall supports bunch up (under a spiral), one of each bunch is a tower and the rest stay thick
  // posts, so the towers never stand in a thicket.
  const tall = list.map((_s, k) => k).filter(k => list[k].top - list[k].ground >= TOWER.from).sort((a, b) => (list[b].top - list[b].ground) - (list[a].top - list[a].ground) || a - b);
  const towers: number[] = [];
  for (const k of tall) {
    const s = list[k], h = s.top - s.ground;
    let near = Infinity;
    for (const j of towers) near = Math.min(near, Math.hypot(list[j].x - s.x, list[j].z - s.z));
    if (near < TOWER.bunch) continue;
    // No other support may stand inside the foot square (with a little air round it).
    const inside = (half: number) => list.some((o, j) => {
      if (j === k) return false;
      const dx = o.x - s.x, dz = o.z - s.z;
      return Math.max(Math.abs(dx * s.ax + dz * s.az), Math.abs(-dx * s.az + dz * s.ax)) < half + TOWER.air;
    });
    let half = Math.min(TOWER.lean * h, TOWER.most, (TOWER.apart * near) / Math.SQRT2);
    for (; half >= TOWER.least; half *= 0.75) {
      if (inside(half)) continue;
      const tower = towerShape(s, half, ground);
      if (hasRoom(tower, s, (x, z, below) => blocked(k, x, z, below))) { plans[k] = { kind: 'tower', tower }; towers.push(k); break; }
    }
  }
  return plans;
}

/** The straight members of a tower: its legs, and its rings and braces (each face, a diagonal between rings, alternating). */
export function towerBeams(t: Tower): { legs: [V3, V3][]; braces: [V3, V3][]; hubs: V3[] } {
  const legs: [V3, V3][] = t.tops.map((a, k) => [a, t.feet[k]]), braces: [V3, V3][] = [], hubs: V3[] = [];
  t.rings.forEach((y, r) => {
    const here = [0, 1, 2, 3].map(k => legAt(t, k, y));
    hubs.push(...here);
    for (let k = 0; k < 4; k++) {
      braces.push([here[k], here[(k + 1) % 4]]);
      // Up to the next ring (or to the top square, from the last), leaning one way then the other round the tower.
      const yNext = r + 1 < t.rings.length ? t.rings[r + 1] : null;
      if (yNext === null) continue;
      const up = [0, 1, 2, 3].map(q => legAt(t, q, yNext));
      braces.push((k + r) % 2 ? [here[k], up[(k + 1) % 4]] : [here[(k + 1) % 4], up[k]]);
    }
  });
  return { legs, braces, hubs };
}

/** One tower's legs and braces as one shape, around `at` (for a disaster to topple it whole). */
export function towerGeometry(t: Tower, at: { x: number; y: number; z: number }): THREE.BufferGeometry {
  const { legs, braces } = towerBeams(t), m = new THREE.Matrix4(), q = new THREE.Quaternion(), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const leg = new THREE.CylinderGeometry(TOWER.leg, TOWER.leg, 1, 8, 1, true), brace = new THREE.CylinderGeometry(TOWER.brace, TOWER.brace, 1, 6, 1, true);
  const list = [...legs.map(l => [l, leg] as const), ...braces.map(l => [l, brace] as const)].map(([[p, r], shape]) => {
    a.set(p[0] - at.x, p[1] - at.y, p[2] - at.z); b.set(r[0] - at.x, r[1] - at.y, r[2] - at.z); d.subVectors(b, a);
    m.compose(a.add(b).multiplyScalar(0.5), q.setFromUnitVectors(up, d.clone().normalize()), new THREE.Vector3(1, d.length(), 1));
    return shape.clone().applyMatrix4(m);
  });
  const out = mergeGeometries(list)!;
  for (const g of [...list, leg, brace]) g.dispose();
  return out;
}
