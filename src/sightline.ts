import type { ShownProp } from './core/scenery';

type P = { x: number; y: number; z: number };

/**
 * Which props stand between the camera's eye and the marble it follows: each prop taken as an upright cylinder (its
 * footprint `r` plus `pad`, from its foot up to its height), tested at points along the line of sight. The last stretch
 * next to the marble is left out, so a tree the marble rolls right past is not flicked away and back.
 */
export function inTheWay(props: readonly ShownProp[], eye: P, at: P, pad = 0.4): number[] {
  const out: number[] = [];
  const dx = at.x - eye.x, dy = at.y - eye.y, dz = at.z - eye.z, len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return out;
  const steps = Math.max(8, Math.ceil(len / 0.5)), end = Math.max(0, 1 - 1.2 / len);
  // Only props near the line at all are walked along it.
  const minX = Math.min(eye.x, at.x), maxX = Math.max(eye.x, at.x), minZ = Math.min(eye.z, at.z), maxZ = Math.max(eye.z, at.z);
  for (const p of props) {
    const r = p.r + pad;
    if (p.x + r < minX || p.x - r > maxX || p.z + r < minZ || p.z - r > maxZ) continue;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * end, x = eye.x + dx * t, y = eye.y + dy * t, z = eye.z + dz * t;
      if (y < p.y - pad || y > p.y + p.h + pad) continue;
      const ox = x - p.x, oz = z - p.z;
      if (ox * ox + oz * oz < r * r) { out.push(p.id); break; }
    }
  }
  return out;
}

/** Seconds a prop stays left out after it was last in the way, so it does not flicker away and back. */
export const VEIL_HOLD = 1.5;

/**
 * Which props to leave out for the camera's sake (SceneryView.veil). Marbles that have left the track roll through
 * props, so a tree that went away and came back as they passed was plain to see (owner, 2026-12-24). So a prop is newly
 * left out only while the camera follows something still in play, never because of a loose marble, and never one a loose
 * marble is at. Once out, it stays out until it has been clear of the view for VEIL_HOLD.
 */
export class Veil {
  /** Each prop left out now, and the seconds until it comes back. */
  private left = new Map<number, number>();

  /** `at`: what the camera follows if it is in play, or null. `loose`: the marbles off the track. `dt`: seconds since the last call. */
  update(props: readonly ShownProp[], eye: P, at: P | null, loose: readonly P[], dt: number): number[] {
    for (const [id, t] of this.left) if (t > dt) this.left.set(id, t - dt); else this.left.delete(id);
    const block = at ? inTheWay(props, eye, at) : [];
    if (block.length) {
      const near = new Set(loose.length ? props.filter(p => loose.some(m => Math.hypot(m.x - p.x, m.z - p.z) < p.r + 1 && m.y < p.y + p.h + 1)).map(p => p.id) : []);
      for (const id of block) if (this.left.has(id) || !near.has(id)) this.left.set(id, VEIL_HOLD);
    }
    return [...this.left.keys()];
  }

  /** Brings everything back at once (the race is over). */
  clear(): number[] { this.left.clear(); return []; }
}
