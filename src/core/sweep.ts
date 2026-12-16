import { R, MR, WALL, G0, ROLL_LOSS, TURN_LOSS, CREST_LOSS, DIP_LOSS, Q_START, Q_SETTLE, OPEN_MAX, OPEN_SLOT, BANK_MAX, WALL_ARC, DEG, FLOW_RISE, FLOW_SETTLE, FLOW_BRAKE, BRAKE_Q, FAST_Q, FAST_Q_FULL } from './constants';

/** The centerline of a whole run, in world coordinates. P holds the axis of the trough (rim level). */
export interface PathData {
  n: number;
  P: Float32Array;
  tube: Uint8Array;
  flow: Uint8Array;
  piece: Uint16Array;
  brk: Uint8Array;      // 1 where a new stretch of track starts (nothing joins it to the sample before)
  roll: Uint8Array;     // 1 where the trough turns with the path instead of opening upward
  qset: Float32Array;   // at a break, the v*v/g marbles arrive with
}

/** A path plus everything worked out from it: frames, expected speed, banking, and where covers go. */
export interface Swept extends PathData {
  T: Float32Array;      // unit tangent
  N: Float32Array;      // unit normal: the way the open top faces
  S: Float32Array;      // unit side = T x N
  q: Float32Array;      // expected v*v/g of a marble here (the same number in every gravity)
  bank: Float32Array;
  open: Float32Array;   // half-angle of the open top; 0 is a closed tube
  press: Float32Array;  // how hard a marble is pushed onto the trough floor, in units of its weight
  kh: Float32Array;     // sideways curvature (turning left or right)
  kv: Float32Array;     // vertical curvature (hills, dips and loops)
}

/** One step of the speed forecast. q is v*v/g, ty the tangent's upward part, kh and kv the curvatures. */
export function qStep(q: number, ty: number, ds: number, kh: number, kv: number): number {
  return Math.max(0.02, q + ds * ((10 / 7) * -ty - 2 * ROLL_LOSS * Math.sqrt(q / G0) - (TURN_LOSS * Math.abs(kh) + (kv < 0 ? -CREST_LOSS : DIP_LOSS) * kv) * q));
}

/** Below this push onto the floor (in units of weight) the bank follows only the sideways push. */
const LEVEL_PUSH = 0.05;

const smoothstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function sweep(path: PathData, q0 = Q_START): Swept {
  const { n, P, tube, flow, brk, roll, qset } = path;
  const T = new Float32Array(3 * n), N = new Float32Array(3 * n), S = new Float32Array(3 * n);
  const q = new Float32Array(n), bank = new Float32Array(n), open = new Float32Array(n), press = new Float32Array(n);
  const N0 = new Float32Array(3 * n), S0 = new Float32Array(3 * n), want = new Float32Array(n), weight = new Float32Array(n);
  const d = new Float32Array(n);                         // distance to the next sample (0 across a break)
  const first = (i: number) => i === 0 || brk[i] === 1, last = (i: number) => i === n - 1 || brk[i + 1] === 1;
  const known = new Uint8Array(n);
  const carry = (i: number, from: number) => {           // carry a normal along the path without twisting it
    const c = 3 * i, p = 3 * from, dot = N0[p] * T[c] + N0[p + 1] * T[c + 1] + N0[p + 2] * T[c + 2];
    let nx = N0[p] - dot * T[c], ny = N0[p + 1] - dot * T[c + 1], nz = N0[p + 2] - dot * T[c + 2];
    const m = Math.hypot(nx, ny, nz) || 1; nx /= m; ny /= m; nz /= m;
    N0[c] = nx; N0[c + 1] = ny; N0[c + 2] = nz; known[i] = 1;
  };
  for (let i = 0; i < n; i++) {
    const a = 3 * (first(i) ? i : i - 1), b = 3 * (last(i) ? i : i + 1), c = 3 * i;
    let tx = P[b] - P[a], ty = P[b + 1] - P[a + 1], tz = P[b + 2] - P[a + 2];
    const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
    T[c] = tx; T[c + 1] = ty; T[c + 2] = tz;
    if (!last(i)) d[i] = Math.hypot(P[c + 3] - P[c], P[c + 4] - P[c + 1], P[c + 5] - P[c + 2]);
  }
  // Curvature vector: which way, and how sharply, the path bends at each sample.
  const kh = new Float32Array(n), kv = new Float32Array(n), kx = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    const c = 3 * i, a = 3 * (first(i) ? i : i - 1), b = 3 * (last(i) ? i : i + 1);
    const span = (first(i) ? 0 : d[i - 1]) + (last(i) ? 0 : d[i]) || 1;
    for (let e = 0; e < 3; e++) kx[c + e] = (T[b + e] - T[a + e]) / span;
  }
  // Unbanked frame. Where the track is gentle the trough opens upward. In a loop it opens toward
  // the middle of the loop (the way the path bends). On other steep stretches "up" is no guide,
  // so the normal is carried along from the nearest part where it is known.
  for (let i = 0; i < n; i++) {
    const c = 3 * i, tx = T[c], ty = T[c + 1], tz = T[c + 2];
    if (roll[i]) {
      const dot = kx[c] * tx + kx[c + 1] * ty + kx[c + 2] * tz;
      const nx = kx[c] - dot * tx, ny = kx[c + 1] - dot * ty, nz = kx[c + 2] - dot * tz, m = Math.hypot(nx, ny, nz);
      if (m > 0.05) { N0[c] = nx / m; N0[c + 1] = ny / m; N0[c + 2] = nz / m; known[i] = 1; }
      else if (!first(i) && known[i - 1]) carry(i, i - 1);
    } else if (Math.abs(ty) < 0.8) {
      const h = Math.hypot(tx, tz) || 1, sx = -tz / h, sz = tx / h;
      N0[c] = -sz * ty; N0[c + 1] = sz * tx - sx * tz; N0[c + 2] = sx * ty; known[i] = 1;
    } else if (!first(i) && known[i - 1]) carry(i, i - 1);
  }
  for (let i = n - 2; i >= 0; i--) if (!known[i] && !last(i) && known[i + 1]) carry(i, i + 1);
  for (let i = 0; i < n; i++) {
    const c = 3 * i;
    if (!known[i]) { N0[c] = 1; N0[c + 1] = 0; N0[c + 2] = 0; carry(i, i); }
    S0[c] = T[c + 1] * N0[c + 2] - T[c + 2] * N0[c + 1]; S0[c + 1] = T[c + 2] * N0[c] - T[c] * N0[c + 2]; S0[c + 2] = T[c] * N0[c + 1] - T[c + 1] * N0[c];
    kh[i] = kx[c] * S0[c] + kx[c + 1] * S0[c + 1] + kx[c + 2] * S0[c + 2];
    kv[i] = kx[c] * N0[c] + kx[c + 1] * N0[c + 1] + kx[c + 2] * N0[c + 2];
  }

  // Expected speed along the run. A break hands marbles on at whatever speed its mechanism gives them.
  q[0] = q0;
  for (let i = 0; i < n - 1; i++) {
    if (brk[i + 1]) { q[i + 1] = qset[i + 1] || Q_START; continue; }
    // In a loop the physics is nudged to roll without loss (see Sim), so only rolling drag counts there.
    let next = roll[i] ? qStep(q[i], T[3 * i + 1], d[i], 0, 0) : qStep(q[i], T[3 * i + 1], d[i], kh[i], kv[i]);
    if (flow[i + 1] === FLOW_RISE) next = 4;
    else if (flow[i + 1] === FLOW_SETTLE) next = Q_SETTLE;
    else if (flow[i + 1] === FLOW_BRAKE) next = Math.min(next, BRAKE_Q);
    q[i + 1] = next;
  }

  // The push a marble needs from the track: q * curvature, plus holding it up against gravity.
  // The ideal trough faces that push exactly. Bank toward it as far as allowed.
  const fN = new Float32Array(n), fS = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const c = 3 * i;
    const fx = q[i] * kx[c] - T[c + 1] * T[c];
    const fy = q[i] * kx[c + 1] + 1 - T[c + 1] * T[c + 1];
    const fz = q[i] * kx[c + 2] - T[c + 1] * T[c + 2];
    fN[i] = fx * N0[c] + fy * N0[c + 1] + fz * N0[c + 2]; fS[i] = fx * S0[c] + fy * S0[c + 1] + fz * S0[c + 2];
    weight[i] = Math.hypot(fN[i], fS[i]);
    // Tubes and loops are never banked. Where the marble is close to weightless or thrown up off the floor (fN near or
    // below 0, the top of a crest after a fast lead-in), only a real sideways push says which way to lean: with none, the
    // angle came from rounding, and a straight crest banked up to BANK_MAX to either side.
    want[i] = tube[i] || roll[i] ? 0 : Math.atan2(fS[i], Math.max(fN[i], LEVEL_PUSH));
    bank[i] = Math.max(-BANK_MAX, Math.min(BANK_MAX, want[i]));
  }
  const tmp = new Float32Array(n);
  for (let pass = 0; pass < 8; pass++) {
    for (let i = 0; i < n; i++) tmp[i] = first(i) || last(i) ? bank[i] : bank[i] * 0.5 + (bank[i - 1] + bank[i + 1]) * 0.25;
    bank.set(tmp);
  }

  // Cover the trough wherever banking alone cannot hold a marble: the bank falls short of what is
  // wanted, the marble is close to weightless (the crest of a bump), or marbles are going fast enough that one knocked
  // by another would fly out (FAST_Q). Loops keep their own rule (below).
  const cover = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const miss = Math.abs(want[i] - bank[i]);
    cover[i] = tube[i] ? 1 : Math.max(smoothstep(12 * DEG, 35 * DEG, miss), 1 - smoothstep(0.35, 0.7, weight[i]), roll[i] ? 0 : smoothstep(FAST_Q, FAST_Q_FULL, q[i]));
    if (roll[i] && N0[3 * i + 1] < 0.3) cover[i] = 1;          // the upper half of a loop is always covered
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
    press[i] = fN[i] * cb + fS[i] * sb;
  }
  return { ...path, T, N, S, q, bank, open, press, kh, kv };
}

export interface TriMesh { vertices: Float32Array; indices: Uint32Array }

function ring(sw: Swept, i: number, phi: number, rad: number, out: Float32Array, o: number) {
  const c = 3 * i, cs = rad * Math.sin(phi), cn = -rad * Math.cos(phi);
  out[o] = sw.P[c] + cs * sw.S[c] + cn * sw.N[c];
  out[o + 1] = sw.P[c + 1] + cs * sw.S[c + 1] + cn * sw.N[c + 1];
  out[o + 2] = sw.P[c + 2] + cs * sw.S[c + 2] + cn * sw.N[c + 2];
}

/**
 * Where a cover leaves a gap narrower than a marble, the collider has no gap at all. The engine's fix for internal
 * edges ignores contacts on a mesh's open edges unless they push along the face's own normal, so a marble aimed at the
 * middle of a narrow slot touched neither edge and went straight through it (out of a chute's covered crest).
 */
export const SHUT = Math.asin(MR / R);

/** The inside surface marbles roll on, including covers. */
export function colliderMesh(sw: Swept, K = 14): TriMesh {
  const n = sw.n, vertices = new Float32Array(n * (K + 1) * 3), indices = new Uint32Array(Math.max(0, n - 1) * K * 6);
  let o = 0, t = 0;
  for (let i = 0; i < n; i++) {
    const half = sw.open[i] < SHUT ? Math.PI : Math.PI - sw.open[i];
    for (let k = 0; k <= K; k++, o += 3) ring(sw, i, -half + (2 * half * k) / K, R, vertices, o);
  }
  for (let i = 0; i < n - 1; i++) {
    if (sw.brk[i + 1]) continue;
    for (let k = 0; k < K; k++) {
      const a = i * (K + 1) + k, b = a + 1, c = a + K + 1, e = c + 1;
      indices[t++] = a; indices[t++] = c; indices[t++] = b; indices[t++] = b; indices[t++] = c; indices[t++] = e;
    }
  }
  return { vertices, indices: indices.subarray(0, t) };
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
    if ((sw.tube[i] && sw.tube[i + 1]) || sw.brk[i + 1]) continue;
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
    if (sw.brk[i + 1] || (to(i) - from(i) < 1e-3 && to(i + 1) - from(i + 1) < 1e-3)) continue;
    for (let side = 0; side < 2; side++) for (let k = 0; k < K; k++) {
      const a = i * PN + side * (K + 1) + k, b = a + 1, c = a + PN, e = c + 1;
      idx.push(a, c, b, b, c, e);
    }
  }
  return { positions, indices: Uint32Array.from(idx) };
}
