import { R, WALL, G0, K_DRAG, Q_START, Q_SETTLE, OPEN_MAX, OPEN_SLOT, BANK_MAX, WALL_ARC, DEG, FLOW_RISE, FLOW_SETTLE } from './constants';

/** The centerline of a whole run, in world coordinates. P holds the axis of the trough (rim level). */
export interface PathData {
  n: number;
  P: Float32Array;
  tube: Uint8Array;
  flow: Uint8Array;
  piece: Uint16Array;
}

/** A path plus everything worked out from it: frames, expected speed, banking, and where covers go. */
export interface Swept extends PathData {
  T: Float32Array;      // unit tangent
  N: Float32Array;      // unit normal: the way the open top faces
  S: Float32Array;      // unit side = T x N
  q: Float32Array;      // expected v*v/g of a marble here (the same number in every gravity)
  bank: Float32Array;
  open: Float32Array;   // half-angle of the open top; 0 is a closed tube
}

const smoothstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function sweep(path: PathData): Swept {
  const { n, P, tube, flow } = path;
  const T = new Float32Array(3 * n), N = new Float32Array(3 * n), S = new Float32Array(3 * n);
  const q = new Float32Array(n), bank = new Float32Array(n), open = new Float32Array(n);
  const N0 = new Float32Array(3 * n), S0 = new Float32Array(3 * n), want = new Float32Array(n), weight = new Float32Array(n);
  const d = new Float32Array(n);                         // distance to the next sample
  for (let i = 0; i < n; i++) {
    const a = 3 * Math.max(0, i - 1), b = 3 * Math.min(n - 1, i + 1), c = 3 * i;
    let tx = P[b] - P[a], ty = P[b + 1] - P[a + 1], tz = P[b + 2] - P[a + 2];
    const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
    T[c] = tx; T[c + 1] = ty; T[c + 2] = tz;
    if (i < n - 1) d[i] = Math.hypot(P[c + 3] - P[c], P[c + 4] - P[c + 1], P[c + 5] - P[c + 2]);
    // Unbanked frame. On steep or vertical stretches "up" is useless, so carry the last normal along instead.
    let nx: number, ny: number, nz: number;
    if (Math.abs(ty) < 0.8 || i === 0) {
      const h = Math.hypot(tx, tz) || 1, sx = -tz / h, sz = tx / h;
      nx = -sz * ty; ny = sz * tx - sx * tz; nz = sx * ty;
    } else {
      const p = c - 3, dot = N0[p] * tx + N0[p + 1] * ty + N0[p + 2] * tz;
      nx = N0[p] - dot * tx; ny = N0[p + 1] - dot * ty; nz = N0[p + 2] - dot * tz;
      const m = Math.hypot(nx, ny, nz) || 1; nx /= m; ny /= m; nz /= m;
    }
    N0[c] = nx; N0[c + 1] = ny; N0[c + 2] = nz;
    S0[c] = ty * nz - tz * ny; S0[c + 1] = tz * nx - tx * nz; S0[c + 2] = tx * ny - ty * nx;
  }
  d[n - 1] = d[Math.max(0, n - 2)] || 0.2;

  // Expected speed. d(q)/ds = (10/7) * sin(slope) - 2 * K * sqrt(q / g0): rolling downhill against drag.
  q[0] = Q_START;
  for (let i = 0; i < n - 1; i++) {
    let next = q[i] + d[i] * ((10 / 7) * -T[3 * i + 1] - 2 * K_DRAG * Math.sqrt(q[i] / G0));
    if (flow[i + 1] === FLOW_RISE) next = 4;
    else if (flow[i + 1] === FLOW_SETTLE) next = Q_SETTLE;
    q[i + 1] = Math.max(0.02, next);
  }

  // The push a marble needs from the track: q * curvature, plus holding it up against gravity.
  // The ideal trough faces that push exactly. Bank toward it as far as allowed.
  for (let i = 0; i < n; i++) {
    const c = 3 * i, a = 3 * Math.max(0, i - 1), b = 3 * Math.min(n - 1, i + 1);
    const span = (i > 0 ? d[i - 1] : 0) + (i < n - 1 ? d[i] : 0) || 1;
    const fx = (q[i] * (T[b] - T[a])) / span - T[c + 1] * T[c];
    const fy = (q[i] * (T[b + 1] - T[a + 1])) / span + 1 - T[c + 1] * T[c + 1];
    const fz = (q[i] * (T[b + 2] - T[a + 2])) / span - T[c + 1] * T[c + 2];
    const fn = fx * N0[c] + fy * N0[c + 1] + fz * N0[c + 2], fs = fx * S0[c] + fy * S0[c + 1] + fz * S0[c + 2];
    weight[i] = Math.hypot(fn, fs);
    want[i] = tube[i] ? 0 : Math.atan2(fs, fn);
    bank[i] = Math.max(-BANK_MAX, Math.min(BANK_MAX, want[i]));
  }
  const tmp = new Float32Array(n);
  for (let pass = 0; pass < 8; pass++) {
    for (let i = 1; i < n - 1; i++) tmp[i] = bank[i] * 0.5 + (bank[i - 1] + bank[i + 1]) * 0.25;
    for (let i = 1; i < n - 1; i++) bank[i] = tmp[i];
  }

  // Cover the trough wherever banking alone cannot hold a marble: the bank falls short of what is
  // wanted, or the marble is close to weightless (the crest of a bump).
  const cover = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const miss = Math.abs(want[i] - bank[i]);
    cover[i] = tube[i] ? 1 : Math.max(smoothstep(12 * DEG, 35 * DEG, miss), 1 - smoothstep(0.35, 0.7, weight[i]));
  }
  for (let i = 0; i < n; i++) { let m = 0; for (let k = Math.max(0, i - 4); k <= Math.min(n - 1, i + 4); k++) m = Math.max(m, cover[k]); tmp[i] = m; }
  for (let pass = 0; pass < 3; pass++) {
    const prev = Float32Array.from(tmp);
    for (let i = 1; i < n - 1; i++) tmp[i] = Math.max(cover[i], prev[i] * 0.5 + (prev[i - 1] + prev[i + 1]) * 0.25);
  }
  for (let i = 0; i < n; i++) {
    const c = 3 * i, cb = Math.cos(bank[i]), sb = Math.sin(bank[i]);
    for (let e = 0; e < 3; e++) { N[c + e] = cb * N0[c + e] + sb * S0[c + e]; S[c + e] = cb * S0[c + e] - sb * N0[c + e]; }
    open[i] = tube[i] ? 0 : OPEN_MAX - tmp[i] * (OPEN_MAX - OPEN_SLOT);
  }
  return { ...path, T, N, S, q, bank, open };
}

export interface TriMesh { vertices: Float32Array; indices: Uint32Array }

function ring(sw: Swept, i: number, phi: number, rad: number, out: Float32Array, o: number) {
  const c = 3 * i, cs = rad * Math.sin(phi), cn = -rad * Math.cos(phi);
  out[o] = sw.P[c] + cs * sw.S[c] + cn * sw.N[c];
  out[o + 1] = sw.P[c + 1] + cs * sw.S[c + 1] + cn * sw.N[c + 1];
  out[o + 2] = sw.P[c + 2] + cs * sw.S[c + 2] + cn * sw.N[c + 2];
}

/** The inside surface marbles roll on, including covers. */
export function colliderMesh(sw: Swept, K = 14): TriMesh {
  const n = sw.n, vertices = new Float32Array(n * (K + 1) * 3), indices = new Uint32Array(Math.max(0, n - 1) * K * 6);
  let o = 0, t = 0;
  for (let i = 0; i < n; i++) {
    const half = Math.PI - sw.open[i];
    for (let k = 0; k <= K; k++, o += 3) ring(sw, i, -half + (2 * half * k) / K, R, vertices, o);
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < K; k++) {
    const a = i * (K + 1) + k, b = a + 1, c = a + K + 1, e = c + 1;
    indices[t++] = a; indices[t++] = c; indices[t++] = b; indices[t++] = b; indices[t++] = c; indices[t++] = e;
  }
  return { vertices, indices };
}

/** The solid, colored trough: an inner and outer skin joined at the rims. Tube stretches have none. */
export function troughMesh(sw: Swept, K = 16): { positions: Float32Array; indices: Uint32Array; pieceOf: Uint16Array; segStart: Uint32Array } {
  const n = sw.n, PN = 2 * (K + 1), positions = new Float32Array(n * PN * 3), pieceOf = new Uint16Array(n * PN), idx: number[] = [];
  const segStart = new Uint32Array(n + 1);              // segStart[i] is where the triangles joining ring i to ring i+1 begin
  let o = 0;
  for (let i = 0; i < n; i++) for (let k = 0; k < PN; k++, o += 3) {
    const inner = k <= K, j = inner ? k : PN - 1 - k;
    ring(sw, i, -WALL_ARC + (2 * WALL_ARC * j) / K, inner ? R : R + WALL, positions, o);
    pieceOf[i * PN + k] = sw.piece[i];
  }
  for (let i = 0; i < n - 1; i++) {
    segStart[i] = idx.length;
    if (sw.tube[i] && sw.tube[i + 1]) continue;
    for (let k = 0; k < PN; k++) {
      const p = i * PN + k, s = i * PN + ((k + 1) % PN);
      idx.push(p, s, p + PN, s, s + PN, p + PN);
    }
  }
  for (let i = Math.max(0, n - 1); i <= n; i++) segStart[i] = idx.length;
  return { positions, indices: Uint32Array.from(idx), pieceOf, segStart };
}

/** The clear covers and tubes. */
export function coverMesh(sw: Swept, K = 8): { positions: Float32Array; indices: Uint32Array } {
  const n = sw.n, PN = 2 * (K + 1), positions = new Float32Array(n * PN * 3), idx: number[] = [];
  const from = (i: number) => (sw.tube[i] ? 0 : WALL_ARC), to = (i: number) => Math.PI - sw.open[i];
  let o = 0;
  for (let i = 0; i < n; i++) for (let side = -1; side <= 1; side += 2) for (let k = 0; k <= K; k++, o += 3) {
    ring(sw, i, side * (from(i) + ((to(i) - from(i)) * k) / K), R + WALL * 0.5, positions, o);
  }
  for (let i = 0; i < n - 1; i++) {
    if (to(i) - from(i) < 1e-3 && to(i + 1) - from(i + 1) < 1e-3) continue;
    for (let side = 0; side < 2; side++) for (let k = 0; k < K; k++) {
      const a = i * PN + side * (K + 1) + k, b = a + 1, c = a + PN, e = c + 1;
      idx.push(a, c, b, b, c, e);
    }
  }
  return { positions, indices: Uint32Array.from(idx) };
}
