import * as THREE from 'three';

/**
 * The realistic Desert's props (Nice and Best): tall saguaros and round barrel cacti built in code with ribs and a
 * painted skin, dry shrubs as cut-out cards, and Poly Haven's scanned Namaqualand boulders and a dead trunk (cut down
 * to a few hundred triangles each by tools/desert/meshes.mjs) for the rock stacks, red rocks and old logs. One atlas
 * (tools/desert/build.py, public/desert/props.webp) textures them all. Each kind is one geometry and one material,
 * drawn instanced like the faceted props it replaces and sized like them (src/core/scenery.ts and scenery3d.ts), so
 * placing, hiding and taking by id work as before.
 *
 * Every geometry has position, normal, uv and color (a gray shade per corner, multiplied in), like the Meadow's plants.
 */

/** Where each picture is in the atlas (pixels from the top left of the 1024 square). Must match tools/desert/layout.json (tested). */
export const DESERT_ATLAS = {
  size: 1024,
  saguaro: [0, 0, 128, 512], barrel: [128, 0, 128, 512],
  bush: [[256, 0, 256, 256], [512, 0, 256, 256]], bloom: [768, 0, 128, 128],
  log: [0, 512, 256, 512], boulderA: [256, 256, 512, 512], boulderB: [768, 256, 256, 256], boulderC: [768, 512, 256, 256],
} as const;

/** The scanned meshes in public/desert/meshes.bin, in the file's order (tools/desert/meshes.mjs). */
export const DESERT_MESHES = ['boulderA', 'boulderB', 'boulderC', 'log'] as const;
export type DesertMesh = typeof DESERT_MESHES[number];

/** Reads meshes.bin into geometries (see tools/desert/meshes.mjs for the layout). Shade 1 everywhere but low down, where it darkens a little (dust and the ground's shadow). */
export function readDesertMeshes(buf: ArrayBuffer): Record<DesertMesh, THREE.BufferGeometry> {
  const out = {} as Record<DesertMesh, THREE.BufferGeometry>;
  let o = 0;
  for (const name of DESERT_MESHES) {
    const [nv, ni] = new Uint32Array(buf, o, 2); o += 8;
    const pos = new Float32Array(buf, o, nv * 3); o += nv * 12;
    const nor = new Int8Array(buf, o, nv * 4); o += nv * 4;
    const uv = new Uint16Array(buf, o, nv * 2); o += nv * 4;
    const idx = new Uint16Array(buf, o, ni); o += (ni + (ni % 2)) * 2;
    const g = new THREE.BufferGeometry(), n = new Float32Array(nv * 3), t = new Float32Array(nv * 2), c = new Float32Array(nv * 3);
    let top = 0; for (let i = 0; i < nv; i++) top = Math.max(top, pos[3 * i + 1]);
    for (let i = 0; i < nv; i++) {
      const v = new THREE.Vector3(nor[4 * i], nor[4 * i + 1], nor[4 * i + 2]).normalize();
      n[3 * i] = v.x; n[3 * i + 1] = v.y; n[3 * i + 2] = v.z;
      t[2 * i] = uv[2 * i] / 65535; t[2 * i + 1] = uv[2 * i + 1] / 65535;
      const s = 0.78 + 0.22 * Math.min(1, pos[3 * i + 1] / Math.max(0.2, top * 0.35));
      c[3 * i] = c[3 * i + 1] = c[3 * i + 2] = s;
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(Float32Array.from(pos), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    g.setIndex(new THREE.Uint16BufferAttribute(Uint16Array.from(idx), 1));
    g.computeBoundingSphere();
    out[name] = g;
  }
  return out;
}

type Rect = readonly [number, number, number, number];
/** A point in an atlas rectangle (fx, fy from its top left, 0 to 1) as a texture coordinate, kept 1.5 pixels inside. */
function uvIn(r: Rect, fx: number, fy: number): [number, number] {
  const S = DESERT_ATLAS.size, x = r[0] + 1.5 + fx * (r[2] - 3), y = r[1] + 1.5 + fy * (r[3] - 3);
  return [x / S, 1 - y / S];
}
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

class Mesher {
  p: number[] = []; n: number[] = []; uv: number[] = []; c: number[] = []; idx: number[] = [];
  get count() { return this.p.length / 3; }
  vert(p: THREE.Vector3, n: THREE.Vector3, uv: [number, number], shade: number) {
    this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.uv.push(uv[0], uv[1]); this.c.push(shade, shade, shade);
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }
  /** Another geometry (with the same attributes) moved by `m`. */
  add(g: THREE.BufferGeometry, m: THREE.Matrix4) {
    const base = this.count, p = g.getAttribute('position'), n = g.getAttribute('normal'), t = g.getAttribute('uv'), c = g.getAttribute('color');
    const nm = new THREE.Matrix3().getNormalMatrix(m), v = V(), w = V();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); w.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.vert(v, w, [t.getX(i), t.getY(i)], c ? c.getX(i) : 1);
    }
    const idx = g.index!;
    for (let i = 0; i < idx.count; i++) this.idx.push(base + idx.getX(i));
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/**
 * A ribbed cactus stem along `path` (radius `radius[k]` at each point; 0 closes it): `ribs` ribs, each drawn as two
 * faces (groove to ridge, ridge to groove) mapped onto the skin strip `r` from its left edge to its right (groove, ridge,
 * groove), so the strip never wraps in the atlas. Down the strip, v runs to the bottom and back every `period` along the
 * stem (mirrored), rings being placed so a turn always falls on a ring. `depth`: how deep the grooves are (0 to 1 of the
 * radius). Shade darkens toward the foot and in the grooves.
 */
function ribbed(m: Mesher, path: THREE.Vector3[], radius: number[], ribs: number, depth: number, r: Rect, period: number, footShade = 0.84) {
  const start = m.count, up = V(0, 1, 0), t = V(), a = V(), b = V(), v = V(), nr = V(), nt = V(), nn = V();
  let len = 0; const at = [0];
  for (let k = 1; k < path.length; k++) { len += path[k].distanceTo(path[k - 1]); at.push(len); }
  const per = ribs * 3;          // corners per ring: groove, ridge, groove for each rib
  for (let k = 0; k < path.length; k++) {
    t.subVectors(path[Math.min(path.length - 1, k + 1)], path[Math.max(0, k - 1)]).normalize();
    // Frames carried along the stem (parallel transport), so the ribs do not twist where it bends.
    if (k === 0) a.crossVectors(Math.abs(t.y) > 0.95 ? V(1, 0, 0) : up, t).normalize();
    else a.addScaledVector(t, -a.dot(t)).normalize();
    b.crossVectors(t, a);
    const s = at[k] / period, vv = s % 2 < 1 ? s % 1 : 1 - (s % 1);        // mirrored down the strip
    const R = radius[k];
    // How fast the radius changes along the stem (for the normal's lean at the rounded ends).
    const dR = (radius[Math.min(path.length - 1, k + 1)] - radius[Math.max(0, k - 1)]) / Math.max(1e-4, at[Math.min(path.length - 1, k + 1)] - at[Math.max(0, k - 1)]);
    for (let q = 0; q < ribs; q++) for (const [f, u] of [[0, 0], [0.5, 0.5], [1, 1]] as const) {
      const th = (q + f) / ribs * Math.PI * 2;
      const prof = 1 - depth * (0.5 + 0.5 * Math.cos(2 * Math.PI * f));                 // 1 on the ridge, 1 - depth in the groove
      const dprof = depth * Math.PI * Math.sin(2 * Math.PI * f) * ribs;                   // d(prof)/d(theta)
      nr.copy(a).multiplyScalar(Math.cos(th)).addScaledVector(b, Math.sin(th));
      nt.copy(a).multiplyScalar(-Math.sin(th)).addScaledVector(b, Math.cos(th));
      v.copy(path[k]).addScaledVector(nr, R * prof);
      nn.copy(nr).addScaledVector(nt, -dprof / Math.max(0.2, prof) / Math.PI * 0.5).addScaledVector(t, -dR).normalize();
      const shade = (footShade + (1 - footShade) * Math.min(1, at[k] / Math.max(0.6, len * 0.25))) * (1 - 0.2 * (1 - prof) / depth);
      m.vert(v, nn, uvIn(r, u, vv), shade);
    }
  }
  for (let k = 0; k < path.length - 1; k++) for (let q = 0; q < ribs; q++) for (let h = 0; h < 2; h++) {
    const i0 = start + k * per + q * 3 + h, i1 = i0 + per;
    m.tri(i0, i0 + 1, i1); m.tri(i0 + 1, i1 + 1, i1);
  }
}

/** Points up a stem from `from`, of length `L`, rounded off over its top `cap` (radius `R0` at the foot to `R1` below the cap). Spaced `step` apart, so mirrored texture turns fall on rings. */
function stem(from: THREE.Vector3, dir: THREE.Vector3, L: number, R0: number, R1: number, step: number, cap: number) {
  const path: THREE.Vector3[] = [], radius: number[] = [];
  const body = L - cap, n = Math.max(1, Math.round(body / step));
  for (let k = 0; k <= n; k++) { const f = k / n; path.push(from.clone().addScaledVector(dir, body * f)); radius.push(R0 + (R1 - R0) * f); }
  for (const f of [0.55, 0.88, 1]) {
    path.push(from.clone().addScaledVector(dir, body + cap * f)); radius.push(R1 * Math.sqrt(Math.max(0, 1 - f * f)));
  }
  return { path, radius };
}

/** A saguaro about 3.4 high: a ribbed trunk and two arms that leave it sideways and turn up, rounded tops. */
function saguaro(): THREE.BufferGeometry {
  const m = new Mesher(), r = DESERT_ATLAS.saguaro, step = 0.45;
  const trunk = stem(V(0, -0.05, 0), V(0, 1, 0), 3.45, 0.31, 0.29, step, 0.3);
  ribbed(m, trunk.path, trunk.radius, 10, 0.16, r, 0.9);
  // Arms: out from the trunk, bending up, then straight up (radius about 0.17).
  for (const [side, y0, reach, rise, turn] of [[1, 1.25, 0.55, 0.95, 0.15], [-1, 1.75, 0.45, 0.72, -0.25]] as const) {
    const dir = V(Math.cos(turn) * side, 0, Math.sin(turn) * side), path: THREE.Vector3[] = [], radius: number[] = [];
    const elbow = [[0.0, 0.0], [0.4, 0.04], [0.58, 0.2], [0.63, 0.45]];
    for (const [x, y] of elbow) { path.push(V(0, y0 + y * reach / 0.63, 0).addScaledVector(dir, x * reach / 0.63)); radius.push(0.17); }
    const top = path[path.length - 1].clone();
    const s = stem(top, V(0, 1, 0), rise, 0.17, 0.16, step, 0.18);
    for (let k = 1; k < s.path.length; k++) { path.push(s.path[k]); radius.push(s.radius[k]); }
    ribbed(m, path, radius, 8, 0.16, r, 0.9, 0.95);
  }
  return m.build();
}

/** A barrel cactus about 0.7 high and 0.5 round: a ribbed squat dome with a crown of flowers on top. */
function barrel(): THREE.BufferGeometry {
  const m = new Mesher(), r = DESERT_ATLAS.barrel, path: THREE.Vector3[] = [], radius: number[] = [];
  // Profile from foot to top: widest a third of the way up, rounding in to the crown.
  const prof = [[0, 0.42], [0.12, 0.455], [0.3, 0.46], [0.46, 0.42], [0.57, 0.33], [0.64, 0.2], [0.68, 0]];
  for (const [y, R] of prof) { path.push(V(0, y - 0.07, 0)); radius.push(R); }
  ribbed(m, path, radius, 12, 0.18, r, 0.36, 0.8);
  // The crown of flowers: a small disc on top, facing up, textured with the bloom picture.
  const b = DESERT_ATLAS.bloom, c = m.count, top = 0.62, rad = 0.17, up = V(0, 1, 0);
  m.vert(V(0, top + 0.03, 0), up, uvIn(b, 0.5, 0.5), 1);
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2;
    m.vert(V(Math.cos(a) * rad, top, Math.sin(a) * rad), up, uvIn(b, 0.5 + Math.cos(a) * 0.48, 0.5 + Math.sin(a) * 0.48), 0.95);
  }
  for (let k = 0; k < 8; k++) m.tri(c, c + 1 + ((k + 1) % 8), c + 1 + k);
  return m.build();
}

/**
 * A dry shrub about 0.7 high and 1.4 across: cut-out cards standing round its middle like a star, each a picture of
 * crooked twigs and small dusty leaves, drawn as a polygon round the picture (not the whole square), the near-vertical
 * faces lit with an outward normal so the clump shades as one rounded mass.
 */
function drybush(): THREE.BufferGeometry {
  const m = new Mesher(), cells = DESERT_ATLAS.bush;
  // The pictures' outline (from the top left, 0 to 1): both pictures fill the lower two thirds, in a dome.
  const hull = [[0, 1], [0, 0.72], [0.12, 0.45], [0.33, 0.29], [0.67, 0.29], [0.88, 0.45], [1, 0.72], [1, 1]] as const;
  const n = 5, w = 1.45, h = 1.05, rr = V(), outN = V(), p = V();
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI + 0.3, cell = cells[k % 2];
    rr.set(Math.cos(a), 0, Math.sin(a));
    const i0 = m.count;
    for (const [fx, fy] of hull) {
      p.copy(rr).multiplyScalar((fx - 0.5) * w); p.y = (1 - fy) * h - 0.04;
      outN.set(p.x, p.y * 0.8 + 0.35, p.z).normalize();
      m.vert(p, outN, uvIn(cell, k >= n / 2 ? 1 - fx : fx, fy), 0.66 + 0.34 * Math.min(1, (1 - fy) / 0.55));
    }
    for (let q = 1; q < hull.length - 1; q++) m.tri(i0, i0 + q, i0 + q + 1);
  }
  return m.build();
}

const T = (x: number, y: number, z: number, ry = 0, s: number | [number, number, number] = 1, rx = 0, rz = 0) =>
  new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), Array.isArray(s) ? V(...s) : V(s, s, s));

/** The highest point of `g` (moved by `m`) within `r` of the vertical axis through x, z = 0. */
function topNear(g: THREE.BufferGeometry, m: THREE.Matrix4, r: number) {
  const p = g.getAttribute('position'), v = V(); let top = -Infinity;
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); if (Math.hypot(v.x, v.z) < r) top = Math.max(top, v.y); }
  return top;
}
/** Stones stacked: each turned by its angle and scaled, set down so its foot sinks a little into the top of the one below; the whole scaled to `height`. */
function stack(stones: [THREE.BufferGeometry, number, [number, number, number]][], height: number, shadow = false) {
  const m = new Mesher(), placed: [THREE.BufferGeometry, THREE.Matrix4][] = [];
  let y = -0.08;
  for (const [g, ry, s] of stones) {
    const t = T(0, y, 0, ry, s);
    placed.push([g, t]);
    y = topNear(g, t, 0.45) - 0.12 * s[1];
  }
  const top = Math.max(...placed.map(([g, t]) => topNear(g, t, 99))), k = height / top;
  const scale = new THREE.Matrix4().makeScale(k, k, k);
  if (shadow) return solid(placed.map(([g, t]) => hull(g).applyMatrix4(scale.clone().multiply(t))));
  for (const [g, t] of placed) m.add(g, scale.clone().multiply(t));
  return m.build();
}

/** A stone's shadow stand-in: a 20-sided ball stretched to the stone's box (in its own space). */
function hull(g: THREE.BufferGeometry) {
  g.computeBoundingBox();
  const b = g.boundingBox!, c = b.getCenter(V()), s = b.getSize(V()).multiplyScalar(0.5);
  return new THREE.IcosahedronGeometry(1, 0).scale(s.x, s.y, s.z).translate(c.x, c.y, c.z);
}

/** Merges shapes into one opaque shadow caster (positions only matter). */
function solid(parts: THREE.BufferGeometry[]) {
  const p: number[] = [];
  for (const g of parts) { const n = g.index ? g.toNonIndexed() : g, a = n.getAttribute('position'); for (let i = 0; i < a.count; i++) p.push(a.getX(i), a.getY(i), a.getZ(i)); n.dispose(); g.dispose(); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); out.computeVertexNormals(); out.computeBoundingSphere();
  return out;
}

/** The saguaro's shadow stand-in: six-sided trunk and arms on the same lines as the cactus (about 60 triangles, not 880). */
function saguaroShadow() {
  const tube = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
    const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), 6, 1, false);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    return g;
  };
  const parts = [tube(V(0, -0.05, 0), V(0, 3.4, 0), 0.3)];
  for (const [side, y0, reach, rise, turn] of [[1, 1.25, 0.55, 0.95, 0.15], [-1, 1.75, 0.45, 0.72, -0.25]] as const) {
    const dir = V(Math.cos(turn) * side, 0, Math.sin(turn) * side), elbow = V(0, y0 + 0.45 * reach / 0.63, 0).addScaledVector(dir, reach);
    parts.push(tube(V(0, y0, 0), elbow, 0.17), tube(elbow, elbow.clone().add(V(0, rise, 0)), 0.17));
  }
  return solid(parts);
}

/** Shadow stand-ins for the kinds tall enough to cast at Nice (Best casts the real shapes). */
export function desertShadows(mesh: Record<DesertMesh, THREE.BufferGeometry>): Record<string, () => THREE.BufferGeometry> {
  return {
    saguaro: saguaroShadow,
    mesa: () => stack([[mesh.boulderB, 0.3, [1.35, 1.25, 1.35]], [mesh.boulderA, 1.9, [0.95, 1.2, 0.95]], [mesh.boulderC, 0.7, [1.6, 1.5, 1.6]]], 4.6, true),
  };
}

/** Builders for each Desert prop kind, given the scanned meshes. */
export function desertPlants(mesh: Record<DesertMesh, THREE.BufferGeometry>): Record<string, () => THREE.BufferGeometry> {
  const join = (parts: [THREE.BufferGeometry, THREE.Matrix4][]) => { const m = new Mesher(); for (const [g, t] of parts) m.add(g, t); return m.build(); };
  return {
    saguaro, barrel, drybush,
    // A rock stack about 4.6 high and 3.4 across: a broad boulder, a flatter one on it, a small cap stone, each set
    // down onto the one below (where its top is, near the middle) so none floats.
    mesa: () => stack([[mesh.boulderB, 0.3, [1.35, 1.25, 1.35]], [mesh.boulderA, 1.9, [0.95, 1.2, 0.95]], [mesh.boulderC, 0.7, [1.6, 1.5, 1.6]]], 4.6),
    // A red rock about 0.8 high: a boulder and a smaller one leaning on it.
    redrock: () => join([[mesh.boulderB, T(0, -0.05, 0, 0.4, 0.44)], [mesh.boulderC, T(0.56, -0.03, -0.3, 2.1, 0.62)]]),
    // An old bleached log about 3 long lying on the sand.
    log: () => join([[mesh.log, T(0, -0.02, 0, 0, [0.96, 1.6, 1.6])]]),
  };
}

/** Kinds whose material cuts its picture out by alpha (the shrub's cards). */
export const DESERT_CUT_OUT = new Set(['drybush']);
/** Per-kind material color (multiplies the picture): the granite scans warmed toward red sandstone; the trunk bleached. */
export const DESERT_COLOR: Record<string, [number, number, number]> = {
  mesa: [1.45, 1.18, 1.0], redrock: [1.5, 1.15, 0.95], log: [2.0, 1.85, 1.6], saguaro: [1.4, 1.4, 1.3], barrel: [1.35, 1.35, 1.25], drybush: [1.6, 1.52, 1.35],
};
