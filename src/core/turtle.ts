import { DS, STD_SLOPE, FLOW_NONE } from './constants';

export interface RawPt {
  x: number; y: number; z: number;
  tube: boolean;      // closed tube here
  flow: number;       // blower zone
  brk: boolean;       // the track starts afresh here: no surface joins this sample to the one before
  roll: boolean;      // the trough turns with the path (loops) instead of always opening upward
  q: number;          // at a break: the v*v/g a marble has when the piece puts it down here
  rail: boolean;      // the middle of a railway line or the coaster's track, not marble track
  chain: boolean;     // on a coaster line: the lift hill's chain carries the train here
}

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
  roll = false;
  /** What is drawn is the middle of a railway line: no trough, and no marbles roll on it. */
  rail = false;
  /** On a coaster line: a lift hill's chain. */
  chain = false;
  private brk = false;
  private q = 0;

  constructor() { this.push(); }
  private push() {
    this.pts.push({ x: this.x, y: this.y, z: this.z, tube: this.tube, flow: this.flow, brk: this.brk, roll: this.roll, q: this.q, rail: this.rail, chain: this.chain });
    this.brk = false; this.q = 0;
  }

  /** For a piece that is railway from its very first point. */
  onRails(): this { this.rail = true; this.pts[this.pts.length - 1].rail = true; return this; }

  /** Lifts the pen. The track stops, and starts again `forward`, `up` and `side` (right) of here. */
  jump(forward: number, up: number, side = 0, q = 0.2): this {
    this.x += Math.cos(this.yaw) * forward - Math.sin(this.yaw) * side;
    this.z += Math.sin(this.yaw) * forward + Math.cos(this.yaw) * side;
    this.y += up;
    this.brk = true; this.q = q;
    this.push();
    return this;
  }

  /** A full vertical loop, sliding `drift` to the right on the way round so it clears itself. `a0` is the pitch it starts and ends at (the standard downhill slope unless given). */
  loop(radius: number, drift: number, a0 = -Math.atan(STD_SLOPE)): this {
    const L = radius * 2 * Math.PI, n = Math.round(L / STEP), h = L / n;
    const ease = (u: number) => u * u * u * (u * (6 * u - 15) + 10);     // no sideways jolt at either end
    this.roll = true;
    for (let i = 0; i < n; i++) {
      const a = a0 + (2 * Math.PI * (i + 0.5)) / n, f = Math.cos(a) * h, side = drift * (ease((i + 1) / n) - ease(i / n));
      this.x += Math.cos(this.yaw) * f - Math.sin(this.yaw) * side;
      this.z += Math.sin(this.yaw) * f + Math.cos(this.yaw) * side;
      this.y += Math.sin(a) * h;
      this.push();
    }
    this.roll = false;
    return this;
  }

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

  /** Evenly spaced samples along what was drawn, one stretch at a time. `ds` is the spacing to aim for. */
  resampled(ds = DS): RawPt[] {
    const out: RawPt[] = [];
    let from = 0;
    for (let k = 1; k <= this.pts.length; k++) {
      if (k < this.pts.length && !this.pts[k].brk) continue;
      const p = this.pts.slice(from, k), cum = [0];
      for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y, p[i].z - p[i - 1].z));
      const L = cum[cum.length - 1], n = Math.max(2, Math.round(L / ds));
      let j = 0;
      for (let i = 0; i <= n && p.length > 1; i++) {
        const s = (L * i) / n;
        while (j < p.length - 2 && cum[j + 1] < s) j++;
        const a = p[j], b = p[j + 1], w = cum[j + 1] > cum[j] ? (s - cum[j]) / (cum[j + 1] - cum[j]) : 0;
        const src = w > 0.5 ? b : a;
        out.push({ x: a.x + (b.x - a.x) * w, y: a.y + (b.y - a.y) * w, z: a.z + (b.z - a.z) * w,
          tube: src.tube, flow: src.flow, roll: src.roll, rail: src.rail, chain: src.chain, brk: i === 0 && p[0].brk, q: i === 0 ? p[0].q : 0 });
      }
      from = k;
    }
    return out;
  }
}
