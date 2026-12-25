import type { Swept } from './core/sweep';

/**
 * Where along the track the ride view is (Follow through a tunnel, and "Follow from behind"): the followed marble's
 * place in track samples, as a smooth number instead of the sim's whole ones (which step 0.2 along at a time), so an eye
 * set on the track behind it glides. It keeps going for a moment when the marble hops clear of the track, and eases
 * across when another marble takes the lead. No allocations.
 */
export class RidePlace {
  /** The place, in track samples (a fraction between two); -1 when there is none. */
  s = -1;
  /** How fast it moves, samples a second. */
  v = 0;
  private lost = 0;
  private sw: Swept | null = null;
  /** Moves on by `dt` seconds: the marble at `p` moving at `vel` is nearest sample `at` (-1: off the track). Returns `s`. */
  update(sw: Swept, at: number, p: { x: number; y: number; z: number }, vel: { x: number; y: number; z: number }, dt: number): number {
    if (sw !== this.sw) { this.sw = sw; this.s = -1; }
    if (at < 0 || at >= sw.n) {
      // Off the track: carry on as it was going, slowing, for HOLD seconds.
      this.lost += dt;
      if (this.s < 0 || this.lost > RidePlace.HOLD) { this.s = -1; return -1; }
      this.v *= Math.exp(-dt * 4);
      return this.s = Math.min(sw.n - 1, Math.max(0, this.s + this.v * dt));
    }
    this.lost = 0;
    const c = 3 * at, d = at + 1 < sw.n ? c : c - 3, P = sw.P, T = sw.T;
    const len = Math.max(0.05, Math.hypot(P[d + 3] - P[d], P[d + 4] - P[d + 1], P[d + 5] - P[d + 2]));
    const off = ((p.x - P[c]) * T[c] + (p.y - P[c + 1]) * T[c + 1] + (p.z - P[c + 2]) * T[c + 2]) / len;
    const to = Math.min(sw.n - 1, Math.max(0, at + Math.min(0.5, Math.max(-0.5, off))));
    this.v = (vel.x * T[c] + vel.y * T[c + 1] + vel.z * T[c + 2]) / len;
    if (this.s < 0 || Math.abs(to - this.s) > RidePlace.JUMP) return this.s = to;
    const s = this.s + this.v * dt;
    return this.s = Math.min(sw.n - 1, Math.max(0, s + (to - s) * (1 - Math.exp(-dt * 8))));
  }
  static readonly HOLD = 0.6;
  /** Further than this (samples) is another part of the track: go straight there. */
  static readonly JUMP = 40;
}

/** The track's point at fractional sample `s` (its middle), written into `o`. */
export function trackPoint<T extends { set(x: number, y: number, z: number): unknown }>(P: Float32Array, n: number, s: number, o: T): T {
  const f = Math.min(n - 1, Math.max(0, s)), i = Math.min(n - 2, Math.floor(f)), w = f - i, c = 3 * i;
  o.set(P[c] + (P[c + 3] - P[c]) * w, P[c + 1] + (P[c + 4] - P[c + 1]) * w, P[c + 2] + (P[c + 5] - P[c + 2]) * w);
  return o;
}
