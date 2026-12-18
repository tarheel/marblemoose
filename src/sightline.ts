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
