import { DS, STD_SLOPE, FLOW_NONE } from './constants';

export interface RawPt { x: number; y: number; z: number; tube: boolean; flow: number }

const STEP = 0.05;
const ease = (u: number) => u * u * (3 - 2 * u);

/**
 * Draws a piece's centerline. It starts at the origin heading along +X (with +Z to the right),
 * already tilted downhill at the standard slope.
 */
export class Turtle {
  pts: RawPt[] = [];
  x = 0; y = 0; z = 0; yaw = 0;
  tube = false;
  flow = FLOW_NONE;

  constructor() { this.push(); }
  private push() { this.pts.push({ x: this.x, y: this.y, z: this.z, tube: this.tube, flow: this.flow }); }

  /** Straight in plan for `len`, with the downhill slope easing from s0 to s1. */
  run(len: number, s0 = STD_SLOPE, s1 = s0): this {
    const n = Math.max(1, Math.round(len / STEP)), h = len / n;
    for (let i = 0; i < n; i++) {
      const s = s0 + (s1 - s0) * ease((i + 0.5) / n);
      this.x += Math.cos(this.yaw) * h; this.z += Math.sin(this.yaw) * h; this.y -= s * h;
      this.push();
    }
    return this;
  }

  /** Turn by `angle` radians (positive is left). Curvature ramps in and out so marbles are not jolted. */
  turn(angle: number, radius: number, slope = STD_SLOPE, ramp = 1.2): this {
    const th = Math.abs(angle), kmax = 1 / radius, dir = angle > 0 ? -1 : 1;
    ramp = Math.min(ramp, th * radius);
    const L = th / kmax + ramp, n = Math.max(2, Math.round(L / STEP)), h = L / n;
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * h, k = kmax * Math.min(1, s / ramp, (L - s) / ramp);
      this.yaw += dir * k * h * 0.5;
      this.x += Math.cos(this.yaw) * h; this.z += Math.sin(this.yaw) * h; this.y -= slope * h;
      this.yaw += dir * k * h * 0.5;
      this.push();
    }
    return this;
  }

  /** Curve in the vertical plane from pitch p0 to p1 (radians, positive is up). */
  pitchArc(radius: number, p0: number, p1: number): this {
    const L = radius * Math.abs(p1 - p0), n = Math.max(2, Math.round(L / STEP)), h = L / n;
    for (let i = 0; i < n; i++) {
      const p = p0 + (p1 - p0) * ((i + 0.5) / n), c = Math.cos(p) * h;
      this.x += Math.cos(this.yaw) * c; this.z += Math.sin(this.yaw) * c; this.y += Math.sin(p) * h;
      this.push();
    }
    return this;
  }

  /** Straight up. */
  rise(height: number): this {
    const n = Math.max(1, Math.round(height / STEP)), h = height / n;
    for (let i = 0; i < n; i++) { this.y += h; this.push(); }
    return this;
  }

  /** Evenly spaced samples along what was drawn. */
  resampled(): RawPt[] {
    const p = this.pts, cum = [0];
    for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y, p[i].z - p[i - 1].z));
    const L = cum[cum.length - 1], n = Math.max(2, Math.round(L / DS)), out: RawPt[] = [];
    let j = 0;
    for (let i = 0; i <= n; i++) {
      const s = (L * i) / n;
      while (j < p.length - 2 && cum[j + 1] < s) j++;
      const a = p[j], b = p[j + 1], w = cum[j + 1] > cum[j] ? (s - cum[j]) / (cum[j + 1] - cum[j]) : 0;
      const src = w > 0.5 ? b : a;
      out.push({ x: a.x + (b.x - a.x) * w, y: a.y + (b.y - a.y) * w, z: a.z + (b.z - a.z) * w, tube: src.tube, flow: src.flow });
    }
    return out;
  }
}
