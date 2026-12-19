import * as THREE from 'three';
import { R, WALL, MR } from './core/constants';
import { Tunnels, BORE, type Portal } from './core/tunnels';
import { gridHeight, type Terrain } from './core/terrain';
import type { Swept } from './core/sweep';
import { plastic, kept } from './looks';

/**
 * Drawing tunnels and cuttings (docs/handoffs/TUNNELS.md): a toy portal (a cream arch with a ring in the piece's paint)
 * at each end of a tunnel; the drawn ground opened at each portal by a finer patch of ground with a cut face and a
 * mouth; a dark lining inside with a strip of small lights and daylight growing toward each portal; the tunnel's track
 * and the marbles in it drawn again, faint, where the hill hides them (the ghost); and a faint dotted line on the
 * ground over the route. Cuttings are the drawn ground itself (Tunnels.drawn). Nothing here is made for a run without
 * tunnels, and no light is added (a new light recompiles every material): the lights are unlit dots.
 */

/** Sizes of the drawing. */
export const TUNNEL3D = {
  /** The lining: its radius and how far its middle is above the track's middle. */
  lining: 0.95, lift: 0.1,
  /** The portal: the arch's half-width, how far its top's middle is above the lining's middle, its foot below it, its thickness; the painted ring. */
  arch: 1.55, archUp: 0.35, foot: 1.45, thick: 0.5, ring: 1.02, ringTube: 0.17,
  /** The finer ground at a portal: how far it reaches behind (cutting side), ahead (into the hill) and to each side; its cells per grid cell. */
  back: 5, ahead: 5, across: 9.5, fine: 8,
  /** Lights in the lining, this far apart. Dots on the ground over a tunnel, this far apart. */
  lightEvery: 1.6, dotEvery: 1.1,
};

const T3 = TUNNEL3D;
/** The lining's dark inside, and the daylight it turns to at a portal. */
const DARK = new THREE.Color(0x2a2520), DAY = new THREE.Color(0x8c8478);

/** The portal's arch with its round hole, extruded along +Z (front face at z = 0), the hole's middle at the origin. */
function archGeometry(): THREE.BufferGeometry {
  return kept('tunnel-arch', () => {
    const a = T3.arch, s = new THREE.Shape();
    s.moveTo(-a, -T3.foot); s.lineTo(a, -T3.foot); s.lineTo(a, T3.archUp);
    s.absarc(0, T3.archUp, a, 0, Math.PI, false); s.lineTo(-a, -T3.foot);
    const hole = new THREE.Path(); hole.absarc(0, 0, T3.lining, 0, Math.PI * 2, true); s.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(s, { depth: T3.thick, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2, curveSegments: 24 });
    g.translate(0, 0, 0.06);
    return g;
  });
}
const ringGeometry = () => kept('tunnel-ring', () => new THREE.TorusGeometry(T3.ring, T3.ringTube, 10, 32));

/** A frame at a portal: `dir` into the tunnel (level), `side` to its right, up. */
const frame = (p: Portal) => ({ ux: p.dx, uz: p.dz, vx: -p.dz, vz: p.dx });

/**
 * The tunnels' meshes that go with the track (in View.track, so a new run disposes them and the kit's materials follow
 * the graphics level): portals, lining, lights, the ghost of the tunnel's track and the dotted line. `trough` is the
 * drawn track's whole geometry (its positions and colors are shared, not copied); `segStart` its triangles per sample.
 */
export function tunnelMeshes(tn: Tunnels, sw: Swept, colorOf: (piece: number) => number, land: Terrain, trough: THREE.BufferGeometry, segStart: Uint32Array, indices: Uint32Array): THREE.Object3D[] {
  const out: THREE.Object3D[] = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color(), zAxis = new THREE.Vector3(0, 0, 1), v = new THREE.Vector3();
  // Portals: the arch (cream) and the ring (the piece's paint), facing out of the tunnel.
  if (tn.portals.length) {
    const arches = new THREE.InstancedMesh(archGeometry(), plastic(0xf4f1e8), tn.portals.length);
    const rings = new THREE.InstancedMesh(ringGeometry(), plastic(0xffffff), tn.portals.length);
    tn.portals.forEach((p, i) => {
      // The arch's front (z = 0) faces out of the hill: its +Z points into the tunnel.
      q.setFromUnitVectors(zAxis, v.set(p.dx, 0, p.dz));
      m.compose(new THREE.Vector3(p.x, p.y + T3.lift, p.z), q, new THREE.Vector3(1, 1, 1));
      arches.setMatrixAt(i, m);
      m.compose(new THREE.Vector3(p.x - p.dx * 0.02, p.y + T3.lift, p.z - p.dz * 0.02), q, new THREE.Vector3(1, 1, 1));
      rings.setMatrixAt(i, m); rings.setColorAt(i, col.setHex(colorOf(p.piece)));
    });
    arches.castShadow = rings.castShadow = true; arches.receiveShadow = true; arches.userData.tunnel = rings.userData.tunnel = 'portals';
    out.push(arches, rings);
  }
  // The lining: a tube round each tunnel, dark inside, lighter toward its portals (unlit: the hill keeps the sun out).
  const lp: number[] = [], lc: number[] = [], li: number[] = [], K = 14, lights: THREE.Matrix4[] = [];
  const dotPts: THREE.Matrix4[] = [], up = new THREE.Vector3(), nrm = new THREE.Vector3();
  for (const s of tn.stretches) {
    for (let a = s.from; a <= s.to; a++) {
      if (tn.kind[a] !== BORE) continue;
      let b = a;
      while (b + 1 <= s.to && tn.kind[b + 1] === BORE) b++;
      // From one portal to the other (the arch's thickness covers the joint).
      const from = a, to = b, base = lp.length / 3;
      let dist = 0, sinceLight = T3.lightEvery / 2, sinceDot = 0;
      const total = (() => { let d = 0; for (let i = from; i < to; i++) d += Math.hypot(sw.P[3 * i + 3] - sw.P[3 * i], sw.P[3 * i + 4] - sw.P[3 * i + 1], sw.P[3 * i + 5] - sw.P[3 * i + 2]); return d; })();
      for (let i = from; i <= to; i++) {
        const c = 3 * i, px = sw.P[c], py = sw.P[c + 1] + T3.lift, pz = sw.P[c + 2];
        if (i > from) { const st = Math.hypot(px - sw.P[c - 3], sw.P[c + 1] - sw.P[c - 2], pz - sw.P[c - 1]); dist += st; sinceLight += st; sinceDot += st; }
        // A level side, and up square to the track.
        const tx = sw.T[c], ty = sw.T[c + 1], tz = sw.T[c + 2], sl = Math.hypot(tx, tz) || 1, sx = -tz / sl, sz = tx / sl;
        up.set(-sz * ty, sz * tx - sx * tz, sx * ty); if (up.y < 0) up.negate(); up.normalize();
        const day = Math.max(0, 1 - Math.min(dist, total - dist) / 4);
        col.copy(DARK).lerp(DAY, day * day);
        for (let k = 0; k <= K; k++) {
          const ang = (k / K) * Math.PI * 2, cs = Math.cos(ang) * T3.lining, sn = Math.sin(ang) * T3.lining;
          lp.push(px + sx * cs + up.x * sn, py + up.y * sn, pz + sz * cs + up.z * sn);
          lc.push(col.r, col.g, col.b);
        }
        if (i > from) {
          const r0 = base + (i - from - 1) * (K + 1), r1 = r0 + K + 1;
          for (let k = 0; k < K; k++) li.push(r0 + k, r0 + k + 1, r1 + k, r0 + k + 1, r1 + k + 1, r1 + k);
        }
        if (sinceLight >= T3.lightEvery && dist > 0.8 && total - dist > 0.8) {
          sinceLight = 0;
          lights.push(new THREE.Matrix4().makeTranslation(px + up.x * (T3.lining - 0.07), py + up.y * (T3.lining - 0.07), pz + up.z * (T3.lining - 0.07)));
        }
        // The dotted line over the route, on the drawn ground, lying on it.
        if (sinceDot >= T3.dotEvery && dist > 1 && total - dist > 1) {
          sinceDot = 0;
          const h = (x: number, z: number) => land.height(x, z), gy = h(px, pz);
          nrm.set(h(px - 0.3, pz) - h(px + 0.3, pz), 0.6, h(px, pz - 0.3) - h(px, pz + 0.3)).normalize();
          q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), nrm);
          dotPts.push(new THREE.Matrix4().compose(new THREE.Vector3(px, gy + 0.05, pz), q, new THREE.Vector3(1, 1, 1)));
        }
      }
      a = b;
    }
  }
  if (li.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3)); g.setIndex(li);
    const lining = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    lining.userData.tunnel = 'lining';
    out.push(lining);
  }
  if (lights.length) {
    const im = new THREE.InstancedMesh(kept('tunnel-light', () => new THREE.SphereGeometry(0.06, 8, 6)), new THREE.MeshBasicMaterial({ color: 0xfff0b8 }), lights.length);
    lights.forEach((mm, i) => im.setMatrixAt(i, mm)); im.userData.tunnel = 'lights';
    out.push(im);
  }
  if (dotPts.length) {
    const dot = kept('tunnel-dot', () => new THREE.CircleGeometry(0.16, 12).rotateX(-Math.PI / 2));
    const im = new THREE.InstancedMesh(dot, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), dotPts.length);
    dotPts.forEach((mm, i) => im.setMatrixAt(i, mm)); im.renderOrder = 1; im.userData.tunnel = 'dots';
    out.push(im);
  }
  // The ghost: the tunnel's stretch of the drawn track again (its shape and paint), faint, only where something hides it.
  const ghostIdx: number[] = [];
  for (let i = 0; i < sw.n - 1; i++) if (tn.kind[i] === BORE || tn.kind[i + 1] === BORE) for (let k = segStart[i]; k < segStart[i + 1]; k++) ghostIdx.push(indices[k]);
  if (ghostIdx.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', trough.getAttribute('position')); g.setAttribute('color', trough.getAttribute('color'));
    g.setIndex(ghostIdx);
    const ghost = new THREE.Mesh(g, ghostMaterial(0.3, true));
    ghost.renderOrder = GHOST_ORDER; ghost.userData.tunnel = 'ghost';
    out.push(ghost);
  }
  return out;
}

/**
 * Faint, unlit, drawn only where something nearer hides it (depth test reversed), writing no depth. It is drawn with
 * the opaque things (blended all the same), in order right after the ground (GHOST_ORDER; the ground of a run with
 * tunnels is drawn first, GROUND_ORDER), so only the ground hides it: a support, an arch or a tree in front of it is
 * drawn over it afterward, as usual.
 */
export function ghostMaterial(opacity: number, vertexColors: boolean, color = 0xffffff): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color, vertexColors, opacity, transparent: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,   // as three blends see-through things: the picture stays opaque
    depthWrite: false, depthFunc: THREE.GreaterDepth, side: THREE.DoubleSide,
  });
}
/** Draw order among the opaque things: the ground of a run with tunnels, then the ghosts, then everything else (0). */
export const GROUND_ORDER = -2, GHOST_ORDER = -1;

/**
 * The marbles' ghosts: one instanced mesh, kept by the view for good, showing every marble that is under the drawn
 * ground (in a tunnel) faintly through the hill. No allocations per frame.
 */
export class MarbleGhosts {
  readonly mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  constructor(max = 64) {
    const mat = ghostMaterial(0.85, false, 0xffffff);
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(MR * 1.15, 12, 8), mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.userData.tunnel = 'marbles'; this.mesh.count = 0; this.mesh.renderOrder = GHOST_ORDER; this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  /** Shows a ghost for each of `marbles` below the ground `land` (null: none), in its own color. */
  update(marbles: Iterable<THREE.Mesh>, land: Terrain | null) {
    let n = 0;
    if (land) for (const mm of marbles) {
      const p = mm.position;
      if (n >= this.mesh.instanceMatrix.count || !(p.y + MR < gridHeight(land.grid!, land.outer, p.x, p.z) - 0.05)) continue;
      this.m.makeTranslation(p.x, p.y, p.z);
      this.mesh.setMatrixAt(n, this.m);
      const c = (mm.material as THREE.MeshStandardMaterial).color;
      if (c) this.mesh.setColorAt(n, c);
      n++;
    }
    this.mesh.count = n; this.mesh.visible = n > 0;
    if (n) { this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
  }
}

/**
 * The drawn ground at each portal, finer than the grid (TUNNEL3D.fine cells to a grid cell): the cutting ends in a cut
 * face square to the track with a round mouth in it behind the arch, blending back into the grid's own surface at the
 * patch's edge so no seam shows. Returns the grid cells it replaces (to leave out of the ground mesh) and a function
 * that makes its mesh from the ground mesh's own attributes (colors for the plain ground, shade and weights for a
 * realistic one), so it is lit and textured alike.
 */
export function portalPatches(tn: Tunnels, orig: Terrain, land: Terrain): { skip: Uint8Array; build: (ground: THREE.BufferGeometry, material: THREE.Material, rock: THREE.Color) => THREE.Mesh | null } {
  const g = land.grid!, n = g.n, skip = new Uint8Array((n - 1) * (n - 1)), cells: number[][] = [];
  tn.portals.forEach(p => {
    const f = frame(p), list: number[] = [];
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const cx = g.x0 + (i + 0.5) * g.cell - p.x, cz = g.z0 + (j + 0.5) * g.cell - p.z, u = cx * f.ux + cz * f.uz, v = cx * f.vx + cz * f.vz;
      if (u < -T3.back || u > T3.ahead || Math.abs(v) > T3.across) continue;
      const c = j * (n - 1) + i;
      if (skip[c]) continue;
      skip[c] = 1; list.push(c);
    }
    cells.push(list);
  });
  const build = (ground: THREE.BufferGeometry, material: THREE.Material, rock: THREE.Color): THREE.Mesh | null => {
    const gc = ground.getAttribute('color'), gt = ground.getAttribute('tint'), gs = ground.getAttribute('splat');
    const pos: number[] = [], color: number[] = [], uv: number[] = [], tint: number[] = [], splat: number[] = [], idx: number[] = [];
    const F = T3.fine, step = g.cell / F, c3 = new THREE.Color(), reach = tn.reach(orig);
    // Attributes of the grid's triangle under (x, z), interpolated as the ground mesh does.
    const lerpAttr = (attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: number, x: number, z: number, out: number[]) => {
      const fx = (x - g.x0) / g.cell, fz = (z - g.z0) / g.cell, ix = Math.min(n - 2, Math.max(0, Math.floor(fx))), iz = Math.min(n - 2, Math.max(0, Math.floor(fz))), u = fx - ix, w = fz - iz, k = iz * n + ix;
      const A = k, B = k + 1, C = k + n, D = k + n + 1;
      for (let e = 0; e < size; e++) {
        const a = attr.getComponent(A, e), b = attr.getComponent(B, e), c = attr.getComponent(C, e), d = attr.getComponent(D, e);
        out.push(u + w <= 1 ? a + (b - a) * u + (c - a) * w : d + (c - d) * (1 - u) + (b - d) * (1 - w));
      }
    };
    // One finer grid over every portal's cells, its points shared between neighboring cells (and portals).
    const at = new Map<number, number>(), FN = (n - 1) * F + 1, frames = tn.portals.map(frame);
    const vert = (fi: number, fj: number) => {
      const key = fj * FN + fi;
      let k = at.get(key);
      if (k !== undefined) return k;
      k = pos.length / 3; at.set(key, k);
      const x = g.x0 + fi * step, z = g.z0 + fj * step;
      // The surface the grid draws here, and the finer one (the ground with the cuttings' trench, worked out at this point
      // rather than at grid points, so a cutting ends in a cut face square to the track); blended to the grid's toward the patch's edge.
      const coarse = gridHeight(g, land.outer, x, z);
      let fine = Math.min(orig.height(x, z), tn.drawnAt(orig, x, z, reach));
      let wgt = 0, fine2 = fine;
      tn.portals.forEach((p, pi) => {
        const f = frames[pi], dx = x - p.x, dz = z - p.z, u = dx * f.ux + dz * f.uz, v = dx * f.vx + dz * f.vz;
        const edge = Math.min(u + T3.back, T3.ahead - u, T3.across - Math.abs(v));
        wgt = Math.max(wgt, Math.min(1, Math.max(0, (edge - 1.6) / 1.4)));
        // In front of the portal, an apron the arch stands on: never above its foot, rising 1 in 1 beyond its sides and
        // further out, so a slope the track leaves at a slant never buries half the arch.
        if (u < 0.1) fine2 = Math.min(fine2, p.y + T3.lift - T3.foot - 0.05 + Math.max(0, Math.abs(v) - T3.arch - 0.25) + Math.max(0, -u - 2.5));
      });
      fine = fine2;
      pos.push(x, coarse + (fine - coarse) * wgt * wgt * (3 - 2 * wgt), z); uv.push(x / 5, z / 5);
      if (gc) lerpAttr(gc, 3, x, z, color);
      if (gt) lerpAttr(gt, 3, x, z, tint);
      if (gs) lerpAttr(gs, 4, x, z, splat);
      return k;
    };
    // The mouth: no triangle inside a lining's circle, from just in front of its portal to a little way in.
    const mouth = (mx: number, my: number, mz: number) => tn.portals.some((p, pi) => {
      const f = frames[pi], du = (mx - p.x) * f.ux + (mz - p.z) * f.uz, dv = (mx - p.x) * f.vx + (mz - p.z) * f.vz, dy = my - p.y - T3.lift;
      return du > -0.35 && du < 1.2 && dv * dv + dy * dy < (T3.lining + 0.04) ** 2;   // the face only: a tunnel that turns soon must not hole the hill beside it
    });
    for (const list of cells) for (const cell of list) {
      const ci = cell % (n - 1), cj = Math.floor(cell / (n - 1));
      for (let b = 0; b < F; b++) for (let a = 0; a < F; a++) {
        const fi = ci * F + a, fj = cj * F + b, A = vert(fi, fj), B = vert(fi + 1, fj), C = vert(fi, fj + 1), D = vert(fi + 1, fj + 1);
        for (const tri of [[A, C, B], [B, C, D]]) {
          // Out if any corner is in the mouth: a steep face's long thin triangles would otherwise leave a comb across it.
          if (!tri.some(k => mouth(pos[3 * k], pos[3 * k + 1], pos[3 * k + 2]))) idx.push(tri[0], tri[1], tri[2]);
        }
      }
    }
    if (!idx.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    // A cut face is rock: weigh rock in by the finer surface's own slope.
    const nr = geo.getAttribute('normal');
    const steep = (k: number) => { const ny = Math.abs(nr.getY(k)), sl = Math.sqrt(Math.max(0, 1 - ny * ny)) / Math.max(ny, 1e-3); return sl <= 0.5 ? 0 : sl >= 0.8 ? 1 : ((sl - 0.5) / 0.3) ** 2 * (3 - 2 * (sl - 0.5) / 0.3); };
    if (gc) {
      for (let k = 0; k < pos.length / 3; k++) { c3.setRGB(color[3 * k], color[3 * k + 1], color[3 * k + 2]).lerp(rock, steep(k)); color[3 * k] = c3.r; color[3 * k + 1] = c3.g; color[3 * k + 2] = c3.b; }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    }
    if (gt) geo.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3));
    if (gs) { for (let k = 0; k < pos.length / 3; k++) splat[4 * k] = Math.max(splat[4 * k], steep(k)); geo.setAttribute('splat', new THREE.Float32BufferAttribute(splat, 4)); }
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = true; mesh.userData.tunnel = 'patch';
    return mesh;
  };
  return { skip, build };
}

/** Drawing constants other files use. */
export const LINING_R = T3.lining, TROUGH_R = R + WALL;

/**
 * What the scenery makes way for, with tunnels (scenery3d's `update` takes it in place of the run): the run as it is,
 * except that a tunnel's track counts as on the hill over it (so trees on the hill stay, but none stands on the route),
 * and the ground a cutting or a portal's cut face takes is kept clear (props stand on the original ground and would float).
 */
export function keepOut<T extends { swept: { n: number; P: Float32Array }; occluders: { x: number; y: number; z: number; r: number; thin?: boolean }[]; lines: unknown[]; terrain: Terrain }>(run: T, tn: Tunnels): T {
  const P = Float32Array.from(run.swept.P), t = run.terrain, extra: { x: number; y: number; z: number; r: number }[] = [];
  let since = Infinity;
  for (let i = 0; i < tn.n; i++) {
    const c = 3 * i, x = P[c], z = P[c + 2];
    if (tn.kind[i] === BORE) P[c + 1] = Math.max(P[c + 1], t.height(x, z));
    if (tn.kind[i] !== 0 && tn.kind[i] !== BORE && ++since >= 5) {
      since = 0;
      const deep = Math.max(0, t.height(x, z) - (P[c + 1] - TROUGH_R - 0.15)), r = 3.7 + deep + 1;
      extra.push({ x, y: t.height(x, z) - r, z, r });
    }
  }
  for (const p of tn.portals) extra.push({ x: p.x, y: t.height(p.x, p.z) - 5, z: p.z, r: 5 });
  return Object.create(run, { swept: { value: { ...run.swept, P } }, occluders: { value: [...run.occluders, ...extra] } }) as T;
}

/**
 * The ride view through a tunnel: while the followed marble on track sample `at` (at `p`) is in a tunnel or about to go
 * in (5 behind the portal to 3 past the far one), an eye on the track a little behind and above it, looking down the track ahead.
 * Writes `out` and returns true then; false otherwise. No allocations.
 */
export function tunnelEye(tn: Tunnels, sw: Swept, at: number, _p: { x: number; y: number; z: number }, out: { eye: THREE.Vector3; look: THREE.Vector3; up: THREE.Vector3 }): boolean {
  if (at < 0 || at >= sw.n) return false;
  let near = false;
  for (let i = Math.max(0, at - 15); i <= Math.min(sw.n - 1, at + 25) && !near; i++) near = tn.kind[i] === BORE;
  if (!near) return false;
  // The eye on the track itself 8 samples (1.6) behind the marble, so it stays inside the tube round a bend.
  const b = 3 * Math.max(0, at - 8), a = 3 * Math.min(sw.n - 1, at + 16);
  out.eye.set(sw.P[b], sw.P[b + 1] + 0.42, sw.P[b + 2]);
  out.look.set(sw.P[a], sw.P[a + 1] + 0.15, sw.P[a + 2]);
  out.up.set(0, 1, 0);
  return Number.isFinite(out.eye.x + out.eye.y + out.eye.z + out.look.x + out.look.y + out.look.z);
}
