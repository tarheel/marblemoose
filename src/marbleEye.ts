import type * as THREE from 'three';
import type { Swept } from './core/sweep';
import { trackPoint } from './ridePlace';

type Eye = { eye: THREE.Vector3; look: THREE.Vector3; up: THREE.Vector3; deep: number };

/**
 * The marble's-eye view (Ride, on any marble): a camera just behind and above the followed marble, looking ahead the way
 * it rolls. On the track it sits on the track itself a little behind (so it follows bends and stays inside a tube),
 * raised along the track's own "up" (so it goes round a loop with the marble). Off the track (flying, in a toy) it
 * trails the marble along its velocity. `at` may lie between two samples (RidePlace), so the eye glides. View.rideView smooths the turns. False if there is nothing sensible to show.
 */
export function marbleEye(sw: Swept, at: number, p: { x: number; y: number; z: number }, v: { x: number; y: number; z: number }, out: Eye): boolean {
  out.deep = 0;
  if (at >= 0 && at < sw.n) {
    const b = Math.max(0, at - 6), a = Math.min(sw.n - 1, at + 12);
    if (a > b) {
      trackPoint(sw.N, sw.n, b, out.up).normalize();
      trackPoint(sw.P, sw.n, b, out.eye).addScaledVector(out.up, 0.45);
      trackPoint(sw.P, sw.n, a, out.look).addScaledVector(out.up, 0.12);
      return ok(out);
    }
  }
  const s = Math.hypot(v.x, v.y, v.z);
  if (s < 0.3) return false;
  const dx = v.x / s, dy = v.y / s, dz = v.z / s;
  out.up.set(0, 1, 0);
  out.eye.set(p.x - dx * 1.4, p.y - dy * 1.4 + 0.5, p.z - dz * 1.4);
  out.look.set(p.x + dx * 2, p.y + dy * 2, p.z + dz * 2);
  return ok(out);
}

const ok = (o: Eye) => Number.isFinite(o.eye.x + o.eye.y + o.eye.z + o.look.x + o.look.y + o.look.z + o.up.x + o.up.y + o.up.z);
