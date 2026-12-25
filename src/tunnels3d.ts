import * as THREE from 'three';
import { R, WALL, MR } from './core/constants';
import { Tunnels, BORE, BORES, type Portal, type BoreSize, type Near } from './core/tunnels';
import { RAIL } from './core/rails';
import { gridHeight, type Terrain } from './core/terrain';
import type { Swept } from './core/sweep';
import type { GroundLook, GroundLooks } from './terrain3d';
import { plastic, kept } from './looks';
import { trackPoint } from './ridePlace';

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
  /**
   * The portal: the arch's half-width, how far its top's middle is above the lining's middle, its foot below it, how
   * far its front stands out of the cut face and how far it is set into it, its rounded edge; the painted ring round
   * the mouth (on the arch's front), and its tube.
   */
  arch: 1.45, archUp: 0.25, foot: 1.25, front: 0.3, inset: 0.25, round: 0.1, ring: 1.07, ringTube: 0.14,
  /** The finer ground at a portal: how far it reaches behind (cutting side), ahead (into the hill) and to each side; its cells per grid cell. */
  back: 5, ahead: 5, across: 9.5, fine: 8,
  /** The finer ground along a cutting, away from the portals: its cells per grid cell (a divisor of `fine`). */
  fineCut: 4,
  /** Ribs in the lining, this far apart, and how wide (they stand in 0.8 of that). */
  ribEvery: 1.5, rib: 0.045,
  /** In the ride view, the eye gets used to the dark over this far into a tunnel: the lining brightens by `seeDark`,
   * and the daylight at its far end shines brighter. */
  adapt: 6, seeDark: 0.9,
  /** Lights in the lining, this far apart. Dots on the ground over a tunnel, this far apart, their radius and how see-through. */
  lightEvery: 1.6, dotEvery: 0.8, dotR: 0.11, dotOpacity: 0.6,
  /** The ghost tube's radius, how far above the track's middle, how opaque flat-on and how much more at its outline; the marbles' ghosts' size (times a marble's radius). */
  ghost: 0.42, ghostUp: -0.12, ghostFlat: 0.2, ghostRim: 0.38, dot: 1.45,
};

const T3 = TUNNEL3D;
/** How far below an arch's outline the bank behind it stops, so the arch's rim stands proud. */
const BANK = 0.1;
/** The lining's dark inside, and the daylight it turns to at a portal. */
const DARK = new THREE.Color(0x3a3129), DAY = new THREE.Color(0x9a9184), WHITE = new THREE.Color(0xffffff), RIB = new THREE.Color(0x6b5d4f), LAMP = new THREE.Color(0xffe9a8);

/** The portal's arch with its round hole, extruded along +Z (front face at z = 0), the hole's middle at the origin. */
function archGeometry(): THREE.BufferGeometry {
  return kept('tunnel-arch3', () => {
    // The outline and hole are drawn `round` inside the finished size: the rounded edge grows the outline and shrinks the hole by that much.
    // (The hole is a little wider than the lining, which leans in it where the track slopes; the ring covers the gap.)
    const r = T3.round, a = T3.arch - r, foot = T3.foot - r, s = new THREE.Shape();
    s.moveTo(-a, -foot); s.lineTo(a, -foot); s.lineTo(a, T3.archUp);
    s.absarc(0, T3.archUp, a, 0, Math.PI, false); s.lineTo(-a, -foot);
    const hole = new THREE.Path(); hole.absarc(0, 0, T3.lining + 0.1 + r, 0, Math.PI * 2, true); s.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(s, { depth: T3.front + T3.inset - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 4, curveSegments: 32 });
    g.translate(0, 0, r - T3.front);           // from its front (z = -front, out of the face) to its back (z = inset, in the hill)
    return g;
  });
}
const ringGeometry = () => kept('tunnel-ring3', () => new THREE.TorusGeometry(T3.ring, T3.ringTube, 12, 40));

/**
 * A line's portal (design step 6): a toy railway (or coaster) tunnel mouth, a horseshoe: round over the top, straight
 * sides down to the floor the track is laid on. Its sizes from what passes (BoreSize): the mouth's radius `ring`, its
 * middle `lift` over the rails; the floor `floor` under the middle; the arch's half-width, how far its outer round's
 * middle is over the mouth's, how far its front stands out of the cut face and how far it is set into it; a painted
 * band round the mouth (`band` wide, `bandDeep` proud of the arch's front).
 */
export const LINE_PORTAL = { arch: 0.6, archUp: 0.3, front: 0.45, inset: 0.3, round: 0.12, band: 0.26, bandDeep: 0.1, back: 7, ahead: 6, across: 12 };
const LP = LINE_PORTAL;
/** The mouth's floor under its middle: at the bottom of what is built under the rails, a little lower. */
export const mouthFloor = (s: BoreSize) => s.lift + s.base + 0.15;
/**
 * The mouth's outline at angle `a` (around its middle; x across, y up; 0 to the right, counterclockwise): round over the
 * top; below the middle, straight sides down to the floor and the floor across (a quarter of the lower half each side, the
 * floor the middle half).
 */
export function mouthPoint(s: BoreSize, a: number, r = s.ring): [number, number] {
  const sn = Math.sin(a), f = mouthFloor(s);
  if (sn >= 0) return [Math.cos(a) * r, sn * r];
  const t = ((((a - Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / Math.PI;   // 0 at the left side, 1 at the right
  if (t < 0.25) return [-r, -f * (t / 0.25)];
  if (t > 0.75) return [r, -f * ((1 - t) / 0.25)];
  return [-r + (2 * r * (t - 0.25)) / 0.5, -f];
}
/** A horseshoe shape: outer half-width `A` (its round's middle `up` over the origin) down to `-foot`, the mouth inside. */
function horseshoe(A: number, up: number, foot: number, r: number, open: number): THREE.Shape {
  const sh = new THREE.Shape();
  sh.moveTo(-A, -foot); sh.lineTo(-r, -foot); sh.lineTo(-r, open);
  sh.absarc(0, open, r, Math.PI, 0, true);            // over the top of the mouth, clockwise
  sh.lineTo(r, -foot); sh.lineTo(A, -foot); sh.lineTo(A, up);
  sh.absarc(0, up, A, 0, Math.PI, false);              // over the top of the arch
  sh.lineTo(-A, -foot);
  return sh;
}
/** A line portal's arch (along +Z, front at z = -front, the mouth's middle at the origin), per kind of line. */
function lineArchGeometry(s: BoreSize): THREE.BufferGeometry {
  return kept(`tunnel-line-arch-${s.kind}`, () => {
    const r = LP.round, foot = mouthFloor(s) - r, A = s.ring + LP.arch - r;
    const g = new THREE.ExtrudeGeometry(horseshoe(A, LP.archUp, foot, s.ring + r, 0), { depth: LP.front + LP.inset - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 3, curveSegments: 32 });
    g.translate(0, 0, r - LP.front);
    return g;
  });
}
/** The painted band round a line portal's mouth, on the arch's front. */
function lineBandGeometry(s: BoreSize): THREE.BufferGeometry {
  return kept(`tunnel-line-band-${s.kind}`, () => {
    const g = new THREE.ExtrudeGeometry(horseshoe(s.ring + LP.band, 0, mouthFloor(s), s.ring + 0.02, 0), { depth: LP.bandDeep, bevelEnabled: false, curveSegments: 32 });
    g.translate(0, 0, -LP.front - LP.bandDeep + 0.01);
    return g;
  });
}
/** A portal's sizes for the drawing: plain track's (TUNNEL3D) or a line's (LINE_PORTAL with its BoreSize). */
export function portalDims(p: { size: BoreSize }) {
  const s = p.size;
  if (s.kind === 'track') return { ring: T3.lining, lift: T3.lift, foot: T3.foot, arch: T3.arch, archUp: T3.archUp, front: T3.front, back: T3.back, ahead: T3.ahead, across: T3.across, line: false, size: s };
  return { ring: s.ring, lift: s.lift, foot: mouthFloor(s), arch: s.ring + LP.arch, archUp: LP.archUp, front: LP.front + LP.bandDeep, back: LP.back, ahead: LP.ahead, across: LP.across, line: true, size: s };
}
/** The colors of a line's portal: a railway's in stone and brick (railways are not painted); the coaster's white, its band in the line's paint. */
export const LINE_LOOK = { railArch: 0xcfc6b6, railBand: 0xa8432e, coasterArch: 0xf4f1e8, railGhost: 0xd9cbb8 };

/** A frame at a portal: `dir` into the tunnel (level), `side` to its right, up. */
const frame = (p: Portal) => ({ ux: p.dx, uz: p.dz, vx: -p.dz, vz: p.dx });

/**
 * The tunnels' meshes that go with the track (in View.track, so a new run disposes them and the kit's materials follow
 * the graphics level): portals, lining, lights, the ghost of their track and the dotted line. Plain track's tunnels and
 * the lines' (design step 6: bigger, a horseshoe mouth; `colorOf` gets the route's kind).
 */
export function tunnelMeshes(tn: Tunnels, _sw: Swept, colorOf: (piece: number, kind: BoreSize['kind']) => number, land: Terrain): THREE.Object3D[] {
  const out: THREE.Object3D[] = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color(), zAxis = new THREE.Vector3(0, 0, 1), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const P = tn.P, T = tn.T;
  // Portals of plain track: the arch (cream) and the ring (the piece's paint), facing out of the tunnel.
  const plain = tn.portals.filter(p => p.size.kind === 'track');
  if (plain.length) {
    const arches = new THREE.InstancedMesh(archGeometry(), plastic(0xf4f1e8), plain.length);
    const rings = new THREE.InstancedMesh(ringGeometry(), plastic(0xffffff), plain.length);
    plain.forEach((p, i) => {
      // The arch's +Z points into the tunnel: its front stands T3.front out of the cut face (the portal's plane), the ring on it.
      q.setFromUnitVectors(zAxis, v.set(p.dx, 0, p.dz));
      m.compose(new THREE.Vector3(p.x, p.y + T3.lift, p.z), q, one);
      arches.setMatrixAt(i, m);
      m.compose(new THREE.Vector3(p.x - p.dx * T3.front, p.y + T3.lift, p.z - p.dz * T3.front), q, one);
      rings.setMatrixAt(i, m); rings.setColorAt(i, col.setHex(colorOf(p.piece, 'track')));
    });
    arches.castShadow = rings.castShadow = true; arches.receiveShadow = true; arches.userData.tunnel = rings.userData.tunnel = 'portals';
    out.push(arches, rings);
  }
  // Portals of lines: a horseshoe arch and a band round the mouth; a railway's in stone and brick, the coaster's white and painted.
  for (const kind of ['rail', 'coaster'] as const) {
    const list = tn.portals.filter(p => p.size.kind === kind);
    if (!list.length) continue;
    const size = BORES[kind];
    const arches = new THREE.InstancedMesh(lineArchGeometry(size), plastic(kind === 'rail' ? LINE_LOOK.railArch : LINE_LOOK.coasterArch), list.length);
    const bands = new THREE.InstancedMesh(lineBandGeometry(size), plastic(0xffffff), list.length);
    list.forEach((p, i) => {
      q.setFromUnitVectors(zAxis, v.set(p.dx, 0, p.dz));
      m.compose(new THREE.Vector3(p.x, p.y + size.lift, p.z), q, one);
      arches.setMatrixAt(i, m); bands.setMatrixAt(i, m);
      bands.setColorAt(i, col.setHex(kind === 'rail' ? LINE_LOOK.railBand : colorOf(p.piece, kind)));
    });
    arches.castShadow = bands.castShadow = true; arches.receiveShadow = true; arches.userData.tunnel = bands.userData.tunnel = 'portals';
    out.push(arches, bands);
  }
  // The lining: a stone tube round each tunnel, dark inside and lighter toward its portals (unlit: the hill keeps the
  // sun out), from the front of one arch to the front of the other (cut square there), with a rib every T3.ribEvery
  // and a strip of light along its crown; small lamps on the strip. One mesh (vertex colors), one for the lamps. A
  // line's is a horseshoe (mouthPoint), as its portals are.
  const lp: number[] = [], lc: number[] = [], li: number[] = [], K = 16, lights: THREE.Matrix4[] = [];
  const dotPts: THREE.Matrix4[] = [], dotCols: number[] = [], up = new THREE.Vector3(), nrm = new THREE.Vector3();
  let shape: BoreSize | null = null;
  const ring = (cx: number, cy: number, cz: number, sx: number, sz: number, r: number, clamp: (o: number[]) => void, color: THREE.Color, from = 0, to = Math.PI * 2, steps = K) => {
    const o = [0, 0, 0];
    for (let k = 0; k <= steps; k++) {
      const ang = from + ((to - from) * k) / steps;
      let cs = Math.cos(ang) * r, sn = Math.sin(ang) * r;
      if (shape) [cs, sn] = mouthPoint(shape, ang, r);
      o[0] = cx + sx * cs + up.x * sn; o[1] = cy + up.y * sn; o[2] = cz + sz * cs + up.z * sn;
      clamp(o); lp.push(o[0], o[1], o[2]); lc.push(color.r, color.g, color.b);
    }
  };
  const strip = (r0: number, r1: number, steps: number) => { for (let k = 0; k < steps; k++) li.push(r0 + k, r0 + k + 1, r1 + k, r0 + k + 1, r1 + k + 1, r1 + k); };
  for (const s of tn.stretches) {
    const size = tn.sizeAt(s.from), line = size.kind !== 'track', [r0, r1] = tn.span(tn.route[s.from]);
    const R0 = line ? size.ring : T3.lining, LIFT = line ? size.lift : T3.lift, FRONT = line ? LP.front + LP.bandDeep : T3.front, KR = line ? 32 : K;
    shape = line ? size : null;
    for (let a = s.from; a <= s.to; a++) {
      if (tn.kind[a] !== BORE) continue;
      let b = a;
      while (b + 1 <= s.to && tn.kind[b + 1] === BORE) b++;
      // A little past each portal, then cut at the arch's front (square to the portal, along the track).
      const from = Math.max(r0, a - 3), to = Math.min(r1 - 1, b + 3);
      const ends = tn.portals.filter(p => p.at === a || p.at === b);
      let near: typeof ends = [];
      const clampTo = (o: number[], tx: number, ty: number, tz: number) => {
        for (const p of near) {
          const u = (o[0] - p.x) * p.dx + (o[2] - p.z) * p.dz, along = tx * p.dx + tz * p.dz;
          if (u < -FRONT + 0.01 && Math.abs(along) > 0.05) { const k = (-FRONT + 0.01 - u) / along; o[0] += tx * k; o[1] += ty * k; o[2] += tz * k; }
        }
      };
      let dist = 0, sinceLight = T3.lightEvery / 2, sinceDot = 0, sinceRib = T3.ribEvery / 2;
      const len = (i: number) => Math.hypot(P[3 * i + 3] - P[3 * i], P[3 * i + 4] - P[3 * i + 1], P[3 * i + 5] - P[3 * i + 2]);
      let total = 0; for (let i = a; i < b; i++) total += len(i);
      let at0 = 0; for (let i = from; i < a; i++) at0 -= len(i);
      dist = at0;
      const wall: number[] = [], crown: number[] = [];
      const near8 = line ? Math.ceil(8 * 0.2 / Math.max(0.05, len(a))) + 8 : 8;
      for (let i = from; i <= to; i++) {
        const c = 3 * i, px = P[c], py = P[c + 1] + LIFT, pz = P[c + 2];
        if (i > from) { const st = len(i - 1); dist += st; if (dist > 0 && dist < total) { sinceLight += st; sinceDot += st; sinceRib += st; } }
        // A level side, and up square to the track.
        const tx = T[c], ty = T[c + 1], tz = T[c + 2], sl = Math.hypot(tx, tz) || 1, sx = -tz / sl, sz = tx / sl, tl = Math.hypot(tx, ty, tz) || 1;
        up.set(-sz * ty, sz * tx - sx * tz, sx * ty); if (up.y < 0) up.negate(); up.normalize();
        // Cut square at a portal only near it (a bending tunnel can pass behind the other portal's plane).
        near = ends.filter(p => Math.abs(p.at - i) <= near8);
        const clamp = (o: number[]) => clampTo(o, tx / tl, ty / tl, tz / tl);
        const day = Math.max(0, 1 - Math.max(0, Math.min(dist, total - dist)) / (line ? 6 : 4));
        col.copy(DARK).lerp(DAY, day * day);
        wall.push(lp.length / 3); ring(px, py, pz, sx, sz, R0, clamp, col, 0, Math.PI * 2, KR);
        // The strip of light along the crown (a narrow band just inside the wall).
        const band = line ? 0.03 : 0.045;
        crown.push(lp.length / 3); ring(px, py, pz, sx, sz, R0 - 0.012, clamp, col.copy(LAMP).lerp(DAY, day * day * 0.5), Math.PI / 2 - band, Math.PI / 2 + band, 1);
        // A rib: a round band standing in from the wall, lighter stone.
        if (sinceRib >= T3.ribEvery && dist > 0.6 && total - dist > 0.6) {
          sinceRib = 0;
          const rc = col.copy(RIB).lerp(DAY, day * day), q0 = lp.length / 3, w = line ? T3.rib * 2 : T3.rib;
          // Over the track only (it would show through the track's see-through trough).
          for (const [du, dr] of [[-w, 0], [-w / 2, -w * 0.8], [w / 2, -w * 0.8], [w, 0]]) ring(px + (tx / tl) * du, py + (ty / tl) * du, pz + (tz / tl) * du, sx, sz, R0 + dr, clamp, rc, -0.3, Math.PI + 0.3, 24);
          for (let r = 0; r < 3; r++) strip(q0 + r * 25, q0 + (r + 1) * 25, 24);
        }
        if (sinceLight >= T3.lightEvery && dist > 0.8 && total - dist > 0.8) {
          sinceLight = 0;
          lights.push(new THREE.Matrix4().makeTranslation(px + up.x * (R0 - 0.07), py + up.y * (R0 - 0.07), pz + up.z * (R0 - 0.07)));
        }
        // The dotted line over the route, on the drawn ground, lying on it.
        if (sinceDot >= T3.dotEvery * (line ? 1.5 : 1) && dist > 1 && total - dist > 1) {
          sinceDot = 0;
          const h = (x: number, z: number) => land.height(x, z), gy = h(px, pz);
          nrm.set(h(px - 0.3, pz) - h(px + 0.3, pz), 0.6, h(px, pz - 0.3) - h(px, pz + 0.3)).normalize();
          q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), nrm);
          dotPts.push(new THREE.Matrix4().compose(new THREE.Vector3(px, gy + 0.05, pz), q, new THREE.Vector3(1, 1, 1).multiplyScalar(line ? 1.4 : 1)));
          dotCols.push(size.kind === 'rail' ? LINE_LOOK.railBand : colorOf(tn.piece[i], size.kind));
        }
      }
      for (let k = 1; k < wall.length; k++) { strip(wall[k - 1], wall[k], KR); strip(crown[k - 1], crown[k], 1); }
      a = b;
    }
  }
  shape = null;
  if (li.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3)); g.setIndex(li);
    const lining = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    lining.userData.tunnel = 'lining';
    out.push(lining);
  }
  // Daylight at each portal, seen from inside: a bright disc just outside the arch, facing in (front faces only, so
  // from outside it is not drawn), in the sky's light. It grows as the eye comes nearer, as a real tunnel's mouth does.
  // A line's is its mouth's shape.
  for (const p of tn.portals) {
    const d = portalDims(p);
    const disc = new THREE.Mesh(d.line ? mouthDisc(d.size) : kept('tunnel-day', () => new THREE.CircleGeometry(T3.lining * 0.98, 24)), dayMaterial());
    disc.position.set(p.x - p.dx * (d.front + 0.05), p.y + d.lift, p.z - p.dz * (d.front + 0.05));
    // The circle faces +z; turn it to face into the tunnel (along the portal's direction, pointing in).
    disc.lookAt(disc.position.x + p.dx, disc.position.y, disc.position.z + p.dz);
    disc.userData.tunnel = 'day';
    out.push(disc);
  }
  if (lights.length) {
    const im = new THREE.InstancedMesh(kept('tunnel-light', () => new THREE.SphereGeometry(0.06, 8, 6)), new THREE.MeshBasicMaterial({ color: 0xfff0b8 }), lights.length);
    lights.forEach((mm, i) => im.setMatrixAt(i, mm)); im.userData.tunnel = 'lights';
    out.push(im);
  }
  if (dotPts.length) {
    // Small, see-through and pale, in the piece's paint: the route reads, quietly.
    const dot = kept('tunnel-dot', () => new THREE.CircleGeometry(T3.dotR, 10).rotateX(-Math.PI / 2));
    const im = new THREE.InstancedMesh(dot, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: T3.dotOpacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), dotPts.length);
    dotPts.forEach((mm, i) => { im.setMatrixAt(i, mm); im.setColorAt(i, col.setHex(dotCols[i]).lerp(WHITE, 0.55)); }); im.renderOrder = 1; im.userData.tunnel = 'dots';
    out.push(im);
  }
  // The ghost: a plain tube along the tunnel in the piece's paint, faint, only where the hill hides it (see ghostTube).
  const ghost = ghostTube(tn, colorOf);
  if (ghost) out.push(ghost);
  return out;
}

/** A line's daylight disc: its mouth's shape, a little inside it, facing +z. */
function mouthDisc(s: BoreSize): THREE.BufferGeometry {
  return kept(`tunnel-day-${s.kind}`, () => {
    const pts: THREE.Vector2[] = [];
    for (let k = 0; k < 48; k++) { const [x, y] = mouthPoint(s, (k / 48) * Math.PI * 2, s.ring * 0.98); pts.push(new THREE.Vector2(x, y)); }
    return new THREE.ShapeGeometry(new THREE.Shape(pts));
  });
}

const dayMats = new Map<string, THREE.MeshBasicMaterial>();
/** The daylight seen through a portal from inside: plain bright white, drawn behind everything nearer, no fog. */
function dayMaterial(): THREE.MeshBasicMaterial {
  let m = dayMats.get('day');
  if (!m) { m = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, side: THREE.FrontSide, transparent: true, opacity: 0.9, depthWrite: false }); m.userData.keep = true; dayMats.set('day', m); }
  return m;
}

/**
 * The ghost of a tunnel's track: one plain tube (front faces only, so a single layer) along every tunnel, a little
 * past each portal, in the paint of each piece. Drawn as a flat faint tint, brighter toward its outline (see
 * GHOST_SHADER), only where something nearer hides it.
 */
function ghostTube(tn: Tunnels, colorOf: (piece: number, kind: BoreSize['kind']) => number): THREE.Mesh | null {
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], idx: number[] = [], tri: number[] = [], K = 10, c = new THREE.Color(), P = tn.P, T = tn.T;
  // The tubes per kind: plain track one, as wide as its trough; a railway's two rails' worth (one tube along each track);
  // the coaster one along its rails.
  const TUBES: Record<BoreSize['kind'], { side: number; up: number; r: number }[]> = {
    track: [{ side: 0, up: T3.ghostUp, r: T3.ghost }],
    rail: [{ side: -RAIL.apart, up: 0, r: 0.22 }, { side: RAIL.apart, up: 0, r: 0.22 }],
    coaster: [{ side: 0, up: 0.02, r: 0.3 }],
  };
  for (let a = 0; a < tn.total; a++) {
    if (tn.kind[a] !== BORE) continue;
    let b = a;
    while (b + 1 < tn.total && tn.kind[b + 1] === BORE && tn.same(a, b + 1)) b++;
    const kind = tn.sizeAt(a).kind, [r0, r1] = tn.span(tn.route[a]), from = Math.max(r0, a - 2), to = Math.min(r1 - 1, b + 2);
    for (const tube of TUBES[kind]) {
      const base = pos.length / 3, r = tube.r;
      for (let i = from; i <= to; i++) {
        const q = 3 * i, tx = T[q], ty = T[q + 1], tz = T[q + 2], sl = Math.hypot(tx, tz) || 1, sx = -tz / sl, sz = tx / sl;
        // Up square to the track and to the level side.
        let ux = -sz * ty, uy = sz * tx - sx * tz, uz = sx * ty;
        const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul; if (uy < 0) { ux = -ux; uy = -uy; uz = -uz; }
        c.setHex(kind === 'rail' ? LINE_LOOK.railGhost : colorOf(tn.piece[i], kind));
        const ox = P[q] + sx * tube.side, oy = P[q + 1] + tube.up, oz = P[q + 2] + sz * tube.side;
        for (let k = 0; k <= K; k++) {
          const ang = (k / K) * Math.PI * 2, cs = Math.cos(ang), sn = Math.sin(ang);
          const nx = sx * cs + ux * sn, ny = uy * sn, nz = sz * cs + uz * sn;
          pos.push(ox + nx * r, oy + ny * r, oz + nz * r); nrm.push(nx, ny, nz); col.push(c.r, c.g, c.b);
        }
        if (i > from) {
          const q0 = base + (i - from - 1) * (K + 1), q1 = q0 + K + 1;
          for (let k = 0; k < K; k++) { idx.push(q0 + k, q1 + k, q0 + k + 1, q0 + k + 1, q1 + k, q1 + k + 1); tri.push(tn.piece[i - 1], tn.piece[i - 1]); }
        }
      }
    }
    a = b;
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  const mesh = new THREE.Mesh(g, ghostMaterial(T3.ghostFlat, T3.ghostRim, false));
  mesh.renderOrder = GHOST_ORDER; mesh.userData.tunnel = 'ghost';
  mesh.userData.full = Uint32Array.from(idx); mesh.userData.tri = Int32Array.from(tri);
  return mesh;
}

/**
 * Leaves out of the tunnels' ghost what a disaster broke (each triangle goes with the piece of the sample it starts
 * at), so the ghost shows the gap where a crack or a flood took the track in a tunnel. An empty set puts it all back.
 */
export function ghostBroken(mesh: THREE.Mesh, broken: ReadonlySet<number>) {
  const full = mesh.userData.full as Uint32Array | undefined, tri = mesh.userData.tri as Int32Array | undefined;
  if (!full || !tri) return;
  const keep: number[] = [];
  for (let t = 0; t < tri.length; t++) if (!broken.has(tri[t])) keep.push(full[3 * t], full[3 * t + 1], full[3 * t + 2]);
  mesh.geometry.setIndex(keep.length === full.length ? new THREE.BufferAttribute(full, 1) : keep);
}

/**
 * The ghosts' material: unlit, drawn only where something nearer hides it (depth test reversed), writing no depth.
 * A flat tint (`flat` opaque) that turns brighter and whiter toward the outline (`rim` more), so a ghost reads as a
 * shape inside the hill rather than a thing on it. `dot`: for the marbles, solid and bright with a white rim. Drawn
 * with the opaque things (blended all the same), in order right after the ground (GHOST_ORDER; the ground of a run
 * with tunnels is drawn first, GROUND_ORDER), so only the ground hides it: a support, an arch or a tree in front of it
 * is drawn over it afterward, as usual. Fogged as everything else.
 */
const ghostMats = new Map<string, THREE.ShaderMaterial>();
export function ghostMaterial(flat: number, rim: number, dot: boolean): THREE.ShaderMaterial {
  const key = `${flat}:${rim}:${dot}`;
  let m = ghostMats.get(key);
  if (m) return m;
  m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { gFlat: { value: flat }, gRim: { value: rim } }]),
    vertexColors: !dot, fog: true,
    vertexShader: `
      varying vec3 vN; varying vec3 vV; varying vec3 vC;
      #include <fog_pars_vertex>
      void main() {
        vec4 p = vec4(position, 1.0);
        vec3 n = normal;
        #ifdef USE_INSTANCING
        p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
        #endif
        vec4 mvPosition = modelViewMatrix * p;
        vN = normalize(normalMatrix * n); vV = -mvPosition.xyz;
        #if defined(USE_INSTANCING_COLOR)
        vC = instanceColor;
        #elif defined(USE_COLOR)
        vC = color;
        #else
        vC = vec3(1.0);
        #endif
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float gFlat; uniform float gRim;
      varying vec3 vN; varying vec3 vV; varying vec3 vC;
      #include <fog_pars_fragment>
      void main() {
        float e = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        float o = e * e;
        ${dot ? 'gl_FragColor = vec4(mix(min(vC * 1.25 + 0.08, 1.0), vec3(1.0), smoothstep(0.45, 0.8, e)), 1.0);'
              : 'gl_FragColor = vec4(mix(vC, vec3(1.0), 0.35 * o), gFlat + gRim * o);'}
        #include <fog_fragment>
      }`,
    transparent: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,   // as three blends see-through things: the picture stays opaque
    depthWrite: false, depthFunc: THREE.GreaterDepth, side: THREE.FrontSide,
  });
  m.userData.keep = true;          // made once, shared, never disposed with a run's meshes
  ghostMats.set(key, m);
  return m;
}
/** Draw order among the opaque things: the ground of a run with tunnels, then the ghosts, then everything else (0). */
export const GROUND_ORDER = -2, GHOST_ORDER = -1;

/**
 * The marbles' ghosts: one instanced mesh, kept by the view for good, showing every marble that is under the drawn
 * ground (in a tunnel) through the hill as a clear bright dot in its own color, rimmed white. No allocations per frame.
 */
export class MarbleGhosts {
  readonly mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  constructor(max = 64) {
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(MR * T3.dot, 14, 10), ghostMaterial(1, 0, true), max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);   // made now, so the shader never changes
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
 * A vehicle that can go through a line's tunnel (design step 6), for its ghost: the object the line's view moves (its
 * origin on the rails, +X forward, +Y up), and the box it fills in its own frame (middle `x` forward and `y` up; length,
 * height and width).
 */
export interface VehicleGhost { obj: THREE.Object3D; x: number; y: number; len: number; high: number; wide: number; color: THREE.Color }
/**
 * The ghosts of trains and coaster cars in a tunnel: one instanced box, kept by the view for good, shown for every vehicle
 * whose middle is under the drawn ground, as the marbles' ghosts are (the same faint outline as a tunnel's track). The
 * marbles riding them get their own ghosts (MarbleGhosts). No allocations per frame.
 */
export class VehicleGhosts {
  readonly mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4(); private p = new THREE.Vector3(); private s = new THREE.Vector3();
  constructor(max = 24) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), ghostMaterial(0.22, 0.5, false), max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
    this.mesh.userData.tunnel = 'vehicles'; this.mesh.count = 0; this.mesh.renderOrder = GHOST_ORDER; this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  /** Shows a ghost for each of `list` whose middle is under the ground `land` (null: none), in its color. */
  update(list: readonly VehicleGhost[], land: Terrain | null) {
    let n = 0;
    if (land) for (const v of list) {
      const o = v.obj;
      if (n >= this.mesh.instanceMatrix.count || !o.visible) continue;
      this.p.set(v.x, v.y, 0).applyQuaternion(o.quaternion).add(o.position);
      if (!(this.p.y < gridHeight(land.grid!, land.outer, this.p.x, this.p.z) - 0.05)) continue;
      this.m.compose(this.p, o.quaternion, this.s.set(v.len, v.high, v.wide));
      this.mesh.setMatrixAt(n, this.m); this.mesh.setColorAt(n, v.color);
      n++;
    }
    this.mesh.count = n; this.mesh.visible = n > 0;
    if (n) { this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
  }
}

/**
 * The drawn ground at each portal and along each cutting, finer than the grid (TUNNEL3D.fine and fineCut cells to a grid
 * cell; on the grid a cutting's sides and the edge of their rock come out in 2-unit teeth). At a portal the cutting ends in a cut
 * face square to the track with a round mouth in it behind the arch, blending back into the grid's own surface at the
 * patch's edge so no seam shows. Returns the grid cells it replaces (to leave out of the ground mesh) and a function
 * that makes its mesh with the ground mesh's own attributes (colors for the plain ground, shade and weights for a
 * realistic one), so it is lit and textured alike. Each point is colored for the surface drawn there (GroundLooks): the
 * map's own look where the hill is not cut and down a cut's sides, gravel or snow on its floor, rock on what is steeper; not from the grid
 * points 2 apart round it, which take the step at a portal for a steep slope and would lay rock on the level ground.
 */
export function portalPatches(tn: Tunnels, orig: Terrain, land: Terrain): { skip: Uint8Array; build: (ground: THREE.BufferGeometry, material: THREE.Material, rock: THREE.Color) => THREE.Mesh | null } {
  const g = land.grid!, n = g.n, skip = new Uint8Array((n - 1) * (n - 1)), cells: number[] = [], dims = tn.portals.map(portalDims);
  tn.portals.forEach((p, pi) => {
    const f = frame(p), D = dims[pi];
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const cx = g.x0 + (i + 0.5) * g.cell - p.x, cz = g.z0 + (j + 0.5) * g.cell - p.z, u = cx * f.ux + cz * f.uz, v = cx * f.vx + cz * f.vz;
      if (u < -D.back || u > D.ahead || Math.abs(v) > D.across) continue;
      const c = j * (n - 1) + i;
      if (skip[c]) continue;
      skip[c] = T3.fine; cells.push(c);
    }
  });
  // Along the cuttings: every cell round a grid point that was dug out, and one more all round, so the patch ends on
  // ground whose look on the grid owes nothing to the cutting (a grid point's steepness is taken from its neighbors).
  const h0 = orig.grid!.h;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (h0[j * n + i] - g.h[j * n + i] < 0.02) continue;
    for (let b = Math.max(0, j - 2); b <= Math.min(n - 2, j + 1); b++) for (let a = Math.max(0, i - 2); a <= Math.min(n - 2, i + 1); a++) {
      const c = b * (n - 1) + a;
      if (!skip[c]) { skip[c] = T3.fineCut; cells.push(c); }
    }
  }
  /** Is grid point (i, j) inside the patch, not on its edge (where it meets the ground mesh)? */
  const within = (k: number) => { const i = k % n, j = (k - i) / n, c = j * (n - 1) + i; return i > 0 && j > 0 && i < n - 1 && j < n - 1 && skip[c] > 0 && skip[c - 1] > 0 && skip[c - n + 1] > 0 && skip[c - n] > 0 ? 1 : 0; };
  const build = (ground: THREE.BufferGeometry, material: THREE.Material, rock: THREE.Color): THREE.Mesh | null => {
    const gc = ground.getAttribute('color'), gt = ground.getAttribute('tint'), gs = ground.getAttribute('splat');
    const pos: number[] = [], color: number[] = [], uv: number[] = [], tint: number[] = [], splat: number[] = [], idx: number[] = [];
    const looks = ground.userData.looks as GroundLooks, gn = ground.getAttribute('normal');
    // Per point: how much of it is the finer surface's (0 at the patch's edge), how far that is from the map's own ground (0 to 1), a cut face's or not.
    const fineness: number[] = [], moved: number[] = [], face: boolean[] = [];
    const F = T3.fine, step = g.cell / F, reach = tn.reach(orig);
    // The grid's triangle under (x, z): its corners and their shares, as the ground mesh interpolates.
    const on = [0, 0, 0], share = [0, 0, 0];
    const locate = (x: number, z: number) => {
      const fx = (x - g.x0) / g.cell, fz = (z - g.z0) / g.cell, ix = Math.min(n - 2, Math.max(0, Math.floor(fx))), iz = Math.min(n - 2, Math.max(0, Math.floor(fz))), u = fx - ix, w = fz - iz, k = iz * n + ix;
      on[1] = k + 1; on[2] = k + n;
      if (u + w <= 1) { on[0] = k; share[0] = 1 - u - w; share[1] = u; share[2] = w; }
      else { on[0] = k + n + 1; share[0] = u + w - 1; share[1] = 1 - w; share[2] = 1 - u; }
    };
    /** Component e of a per-grid-point array (`size` numbers a point) where `locate` was last asked. */
    const read = (a: ArrayLike<number>, size: number, e: number) => a[size * on[0] + e] * share[0] + a[size * on[1] + e] * share[1] + a[size * on[2] + e] * share[2];
    const mix = (a: number, b: number, t: number) => a + (b - a) * t, ease = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    // The drawn surface at (x, z), finer than the grid: the ground with the cuttings' trench, worked out at this point
    // rather than at grid points (so a cutting ends in a cut face square to the track), blended to the grid's own
    // surface toward the patch's edge; in front of each portal an apron the arch stands on, never above its foot
    // (so the ring is whole), rising 1 in 1 beyond its sides and further out (so a slope the track leaves at a slant
    // never buries half the arch); and behind it the hill comes up to the arch where it falls away to one side (a bank
    // hugging the arch's round top and sloping down from there), so the arch never stands clear of a steep side slope.
    const frames = tn.portals.map(frame);
    /** Per portal, the tunnels without the stretch of cutting that leads up to it (its samples in front of the portal's plane). */
    const others = tn.portals.map((p, pi) => {
      const f = frames[pi], front = (i: number) => (tn.P[3 * i] - p.x) * f.ux + (tn.P[3 * i + 2] - p.z) * f.uz < 0.5 && tn.kind[i] !== BORE;
      const stretches: Tunnels['stretches'] = [];
      for (const s of tn.stretches) {
        let a = p.at, b = p.at;
        if (p.at < s.from || p.at > s.to) { stretches.push(s); continue; }
        while (a > s.from && front(a - 1)) a--;
        while (b < s.to && front(b + 1)) b++;
        if (a > s.from) stretches.push({ ...s, to: a - 1 });
        if (b < s.to) stretches.push({ ...s, from: b + 1 });
      }
      return Object.create(tn, { stretches: { value: stretches } }) as Tunnels;
    });
    // Along a cutting away from the portals it is the trench itself, up to the patch's edge.
    /**
     * The least height the cuttings of `of` take the ground to at (x, z) (`low`; `far`: those out of the trench's reach
     * alone, their sides carried on twice as steep); how far off the nearest line's tunnel is that keeps its hill (`off`);
     * is it over any tunnel (`above`)?
     */
    let low = 0, far = 0, off = 0, above = false;
    const BEYOND = 3;
    // The tunnels as seen from a grid cell: only the pieces of the route that matter there (Tunnels.near), so the thousands
    // of points asked for do not each go through the whole route. With them, the height that ground must stand over to
    // meet the end of a trench's reach there, and whether a line's tunnel is near.
    interface Local { near: Near; rim: number; line: boolean }
    const TILE = g.cell, tiles = new Map<number, Local>();
    const local = (x: number, z: number): Local => {
      const a = Math.floor(x / TILE), b = Math.floor(z / TILE), key = (b + 4096) * 8192 + a + 4096;
      let t = tiles.get(key);
      if (!t) {
        // (The ground is flat triangles between the grid's points, which these cells are laid on: its highest is at a corner.)
        const top = Math.max(...[0, 1, 2, 3].map(c => orig.height((a + (c & 1)) * TILE, (b + (c >> 1)) * TILE)));
        const near = tn.near((a + 0.5) * TILE, (b + 0.5) * TILE, TILE * Math.SQRT1_2 + 1e-3, reach, reach + BEYOND, top + 0.01);
        let rim = Infinity;
        for (const { i } of near.outer) { const size = tn.sizeAt(i); rim = Math.min(rim, tn.P[3 * i + 1] - size.base - 0.2 + reach - size.wide); }
        tiles.set(key, t = { near, rim, line: near.lines.length > 0 });
      }
      return t;
    };
    const cuts = (of: Tunnels, x: number, z: number, near: Near | null = null) => {
      low = far = off = Infinity; above = false;
      const at = (d: number, floor: number, _top: number, bored: boolean, over: boolean, size: BoreSize) => {
        if (!bored) { const y = floor + Math.max(0, d - size.wide) + Math.max(0, d - reach); low = Math.min(low, y); if (d > reach) far = Math.min(far, y); }
        else if (over && d <= reach) { above = true; if (size.kind !== 'track') off = Math.min(off, d); }
      };
      if (!near) { of.around(x, z, reach + BEYOND, at); return; }
      // Only what `height` goes on to ask for: over no tunnel, `far`; near a line's, `low`.
      of.around(x, z, reach, at, near.over, bound => above && (!near.lines.length || bound >= off));
      if (!above) of.around(x, z, reach + BEYOND, at, near.outer, bound => bound >= far);
      else if (off < reach) { of.around(x, z, reach, at, near.cuts, bound => bound >= low); of.around(x, z, reach + BEYOND, at, near.outer, bound => bound >= low); }
    };
    let share1 = 0;       // how much of the last height asked for was the finer surface's
    const height = (x: number, z: number) => {
      let coarse = gridHeight(g, land.outer, x, z);
      const here = local(x, z), cut = Math.min(orig.height(x, z), tn.drawnAt(orig, x, z, reach, here.near));
      let fine = cut, wgt = 0;
      tn.portals.forEach((p, pi) => {
        const f = frames[pi], D = dims[pi], dx = x - p.x, dz = z - p.z, u = dx * f.ux + dz * f.uz, v = Math.abs(dx * f.vx + dz * f.vz);
        const edge = Math.min(u + D.back, D.ahead - u, D.across - v);
        wgt = Math.max(wgt, Math.min(1, Math.max(0, (edge - 1.6) / 1.4)));
        if (edge <= 0) return;
        // A line's track lies on the ground: its apron is level with the floor under the track for longer.
        if (u < 0) fine = Math.min(fine, p.y + D.lift - D.foot - 0.05 + Math.max(0, v - D.arch - 0.25) + Math.max(0, -u - (D.line ? D.back - 2 : 2.5)));
        // The bank: along the arch's round top, then on down at 45 degrees; falling away into the hill.
        else {
          // Behind a line's portal the hill is not cut by the line's own cutting, on the outside of a bend either (where
          // Tunnels.drawnAt lets it, and a pit was left beside the arch with a shard of hill standing over it).
          const own = D.line && v < D.arch + 6 ? orig.height(x, z) - Math.max(0, v - D.arch - 3) : -Infinity;
          if (own > fine + 0.02) { cuts(others[pi], x, z); fine = Math.max(fine, Math.min(own, low)); }
          fine = Math.max(fine, p.y + D.lift + D.archUp - BANK + (v < D.arch * Math.SQRT1_2 ? Math.sqrt(D.arch * D.arch - v * v) : D.arch * Math.SQRT2 - v) - 0.8 * Math.max(0, u - 0.8));
        }
      });
      const p = wgt * wgt * (3 - 2 * wgt);
      if (p === 1) { share1 = 1; return fine; }
      locate(x, z);
      const q = ease(0, 1, within(on[0]) * share[0] + within(on[1]) * share[1] + within(on[2]) * share[2]);
      if (q > 0) {
        // The trench ends in a sheer drop where its reach does on rising ground, and where it comes on the hill over a
        // line's tunnel (kept whole as far out as a trench can reach): drawn as steep banks up to the hill instead.
        let side = cut;
        if (here.line || here.rim < cut) cuts(tn, x, z, here.near); else { far = Infinity; above = false; }
        if (!above) side = Math.min(side, far);
        else if (off < reach) side = Math.max(Math.min(side, low + 2 * (reach - off)), tn.raiseAt(x, z, reach, here.near.lines));
        coarse += (side - coarse) * q;
      }
      share1 = 1 - (1 - p) * (1 - q);
      return coarse + (fine - coarse) * p;
    };
    /** How much rock a point of the ground at (x, y, z) shows (0 to 1), where the hill is cut (or banked up): only what is steeper than a cutting's sides, down which the hill's own grass or snow runs (owner's choice, 2026-12-25). */
    const rocky = (x: number, y: number, z: number, sides: [number, number][], steep = -1) => { const off = Math.abs(orig.height(x, z) - y); return off > 0.1 ? ease(1.25, 1.8, steep < 0 ? steepness(x, z, y, sides) : steep) * ease(0.1, 0.9, off) : 0; };
    /** Adds a point at (x, y, z), its uv given: of the ground (on these `sides` of the portals' planes it lies on), `fw` of it the finer surface's; or of a cut face. */
    const point = (x: number, y: number, z: number, u0: number, v0: number, sides: [number, number][] | null = null, fw = 1) => {
      const cut = !sides, off = orig.height(x, z) - y, steep = sides && Math.abs(off) > 0.1 ? steepness(x, z, y, sides) : 0, dug = cut ? 1 : ease(0.15, 0.6, off) * (1 - ease(0.35, 0.8, steep)), away = cut ? 1 : ease(0.15, 0.6, Math.abs(off)), rk = cut ? 1 : away > 0 && fw > 0 ? rocky(x, y, z, sides, steep) : 0;
      pos.push(x, y, z); uv.push(u0, v0); fineness.push(fw); moved.push(away); face.push(cut);
      locate(x, z);
      const add = (out: number[], attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, look: (l: GroundLook) => Float32Array, size: number, steep: (v: number, e: number) => number) => {
        for (let e = 0; e < size; e++) out.push(mix(read(attr.array, size, e), steep(mix(read(look(looks.own), size, e), read(look(looks.floor), size, e), dug), e), fw));
      };
      if (gc) add(color, gc, l => l.color, 3, (v, e) => mix(v, e === 0 ? rock.r : e === 1 ? rock.g : rock.b, rk));
      if (gt) add(tint, gt, l => l.tint!, 3, v => v);
      // Rock on the steep, and no sand or snow (laid from above) on it.
      if (gs) add(splat, gs, l => l.splat!, 4, (v, e) => (e === 0 ? mix(v, 1, rk) : e === 1 ? v * (1 - rk) : v));
      return pos.length / 3 - 1;
    };
    // Heights at the finer grid's own points, worked out once (and how much of each is the finer surface's).
    const HAIR = 0.06, heights = new Map<number, [number, number]>(), row = (n + 7) * F;
    const heightAt = (fi: number, fj: number) => {
      const key = (fj + 8) * row + fi + 8;
      let q = heights.get(key);
      if (!q) {
        const x = g.x0 + fi * step, z = g.z0 + fj * step;
        q = [height(x, z), share1];
        // (A trench ends square to the track's last sample, a hair askew to the portal's plane, so a hair in front of the
        // plane can still be the hill: a tooth in the foot of the face. There a little further out, if the ground drops at once.)
        tn.portals.forEach((p, pi) => {
          const f = frames[pi], u = (x - p.x) * f.ux + (z - p.z) * f.uz;
          if (u >= 0 || u < -HAIR || Math.abs((x - p.x) * f.vx + (z - p.z) * f.vz) > dims[pi].across) return;
          const out = height(x - f.ux * (HAIR + u), z - f.uz * (HAIR + u));
          if (q![0] - out > 0.07) q = [out, share1];
        });
        heights.set(key, q);
      }
      return q;
    };
    /** Does the ground step at portal `pi`'s plane, `v` along it? (Where it does not, the plane is nothing to go by.) */
    const steps = tn.portals.map(() => new Map<number, boolean>());
    const stepsAt = (pi: number, v: number) => {
      const k = Math.round(v / step);
      return [k - 3, k, k + 3].some(k => stepAt(pi, k));
    };
    const stepAt = (pi: number, k: number) => {
      let is = steps[pi].get(k);
      if (is === undefined) {
        const p = tn.portals[pi], f = frames[pi], x = p.x + f.vx * k * step, z = p.z + f.vz * k * step;
        steps[pi].set(k, is = Math.abs(height(x + f.ux * 0.02, z + f.uz * 0.02) - height(x - f.ux * 0.02, z - f.uz * 0.02)) > 0.1);
      }
      return is;
    };
    // The surface's steepness at a point: a plane laid through the heights round it, WIDE finer steps away, on the point's
    // own side of any portal's plane near it where the ground steps. (Held to its side of every plane near it, a point
    // between two portals' planes had one neighbor left, no plane through it, and passed for level: snow on a rock wall.) Wider than the finer triangles, so an edge of rock running across them has
    // no teeth, and a triangle a little steeper than its neighbor does not show as one. (Along a cutting a little wider:
    // those points are its own coarser triangles' corners, worked out already.)
    const steepness = (x: number, z: number, y: number, sides: [number, number][]) => {
      const WIDE = skip[Math.min(n - 2, Math.floor((z - g.z0) / g.cell + 1e-6)) * (n - 1) + Math.min(n - 2, Math.floor((x - g.x0) / g.cell + 1e-6))] === T3.fineCut ? 4 : 3;
      let sxx = 0, szz = 0, sxz = 0, sxy = 0, szy = 0;
      const near = tn.portals.map((p, pi) => {
        const f = frames[pi], u = (x - p.x) * f.ux + (z - p.z) * f.uz, v = (x - p.x) * f.vx + (z - p.z) * f.vz;
        return Math.abs(u) > WIDE * step * 1.5 || Math.abs(v) > dims[pi].across || !stepsAt(pi, v) ? 0 : sides.find(q => q[0] === pi)?.[1] ?? Math.sign(u);
      });
      const fi = Math.round((x - g.x0) / step), fj = Math.round((z - g.z0) / step), whole = Math.abs(g.x0 + fi * step - x) + Math.abs(g.z0 + fj * step - z) < 1e-6;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        if (!a && !b) continue;
        const dx = a * WIDE * step, dz = b * WIDE * step;
        let X = x + dx, Z = z + dz, there = true, moved = false;
        near.forEach((s, pi) => {
          if (!s) return;
          const f = frames[pi], u = ((X - tn.portals[pi].x) * f.ux + (Z - tn.portals[pi].z) * f.uz) * s;
          if (u < -0.01) there = false;
          else if (u < 0.02) { X += f.ux * 0.02 * s; Z += f.uz * 0.02 * s; moved = true; }      // on the plane: a hair to the point's own side
        });
        if (!there) continue;
        const d = (whole && !moved ? heightAt(fi + a * WIDE, fj + b * WIDE)[0] : height(X, Z)) - y;
        sxx += dx * dx; szz += dz * dz; sxz += dx * dz; sxy += dx * d; szy += dz * d;
      }
      const det = sxx * szz - sxz * sxz;
      return det < 1e-9 ? 0 : Math.hypot((sxy * szz - szy * sxz) / det, (szy * sxx - sxy * sxz) / det);
    };
    // One finer grid over every portal's cells, cut along each portal's plane: the ground steps there (the apron in
    // front, the hill behind), so a triangle the plane crosses is split on it, and the points on it are made twice, one
    // on each side at that side's height. The cut face is laid between those same points, so nothing shows between the
    // hill, the face and the ground in front, however steep the side slope.
    interface V { x: number; z: number; /** Names the place; the point is that and its sides. */ base: string; /** The portals whose planes it is on, and which side of each it belongs to (1 the hill's, -1 the front). */ on: [number, number][] }
    const keyOf = (base: string, on: [number, number][]) => on.reduce((k, [pi, side]) => `${k}${side > 0 ? '+' : '-'}${pi}`, base);
    /** Per portal, the points on its plane: how far along it, and the names of its points on the hill's side and in front. */
    const at = new Map<string, number>(), FN = (n - 1) * F + 1, lineOf = tn.portals.map(() => new Map<string, { v: number; x: number; z: number; top: string; bot: string }>());
    // The height a hair to the point's own side of each plane it is on (in front of it a little further out, as in heightAt).
    const sided = (q: V, flip = 1) => {
      const at = (e: number) => { let x = q.x, z = q.z; for (const [pi, side] of q.on) { x += frames[pi].ux * e * side * flip; z += frames[pi].uz * e * side * flip; } return height(x, z); };
      if (q.on.every(o => o[1] * flip > 0)) return at(0.02);
      const out = at(HAIR), y = at(0.02);
      return y - out > 0.07 ? out : y;
    };
    const index = (q: V): number => {
      const key = keyOf(q.base, q.on), k = at.get(key);
      if (k !== undefined) return k;
      const [y, fw] = q.on.length ? [sided(q), share1] : heightAt(Math.round((q.x - g.x0) / step), Math.round((q.z - g.z0) / step));
      if (q.on.length === 1) {
        // Where the ground does not step at the plane (further out), one point for both sides, so no crease shows. (Not
        // where one side is rock and the other not, as where a cut face runs out: sharing the floor's look there made a row
        // of snowy flecks at the end of the face.)
        const other = sided(q, -1), [pi, side] = q.on[0], v = (q.x - tn.portals[pi].x) * frames[pi].vx + (q.z - tn.portals[pi].z) * frames[pi].vz;
        const alike = () => Math.abs(v) > dims[pi].across || !stepsAt(pi, v) || Math.abs(rocky(q.x, y, q.z, q.on) - rocky(q.x, other, q.z, [[pi, -side]])) < 0.4;
        if (Math.abs(y - other) <= 0.1 && alike()) {
          const i = point(q.x, (y + other) / 2, q.z, q.x / 5, q.z / 5, q.on, fw);
          at.set(key, i); at.set(keyOf(q.base, [[pi, -side]]), i);
          return i;
        }
      }
      const i = point(q.x, y, q.z, q.x / 5, q.z / 5, q.on, fw); at.set(key, i);
      return i;
    };
    /** Splits the polygon `poly` on portal `pi`'s plane: the part in front, the part behind. */
    const split = (poly: V[], pi: number): V[][] => {
      const p = tn.portals[pi], f = frames[pi], us = poly.map(q => { const u = (q.x - p.x) * f.ux + (q.z - p.z) * f.uz; return Math.abs(u) < 1e-6 ? 1e-6 : u; });
      if (us.every(u => u > 0) || us.every(u => u < 0)) return [poly];
      const front: V[] = [], back: V[] = [];
      poly.forEach((q, i) => {
        const r = poly[(i + 1) % poly.length], a = us[i], b = us[(i + 1) % poly.length];
        (a > 0 ? back : front).push(q);
        if (a > 0 === b > 0) return;
        // (From the lower name, so the two triangles that share this side get the very same point.)
        const [A, B, ua, ub] = q.base < r.base ? [q, r, a, b] : [r, q, b, a], t = ua / (ua - ub), x = A.x + (B.x - A.x) * t, z = A.z + (B.z - A.z) * t, base = `${A.base}|${B.base}|${pi}`;
        // This side may lie on another portal's plane already (two cut faces that cross): the point is then on both.
        const both = q.on.filter(o => r.on.some(w => w[0] === o[0] && w[1] === o[1])), v = (x - p.x) * f.vx + (z - p.z) * f.vz;
        const names = keyOf(base, both), nudge = (vi: number, o: [number, number]) => 1e-5 * Math.sign((frames[vi].vx * frames[o[0]].ux + frames[vi].vz * frames[o[0]].uz) * o[1]);
        lineOf[pi].set(names, { v: v + (both.length ? nudge(pi, both[0]) : 0), x, z, top: keyOf(base, [...both, [pi, 1]]), bot: keyOf(base, [...both, [pi, -1]]) });
        if (both.length === 1) for (const side of [1, -1]) {
          const o = both[0][0], P0 = tn.portals[o], fo = frames[o];
          lineOf[o].set(`${base}:${side}`, { v: (x - P0.x) * fo.vx + (z - P0.z) * fo.vz + nudge(o, [pi, side]), x, z, top: keyOf(base, [[o, 1], [pi, side]]), bot: keyOf(base, [[o, -1], [pi, side]]) });
        }
        front.push({ x, z, base, on: [...both, [pi, -1]] }); back.push({ x, z, base, on: [...both, [pi, 1]] });
      });
      return [front, back].filter(q => q.length > 2);
    };
    const grid = (fi: number, fj: number): V => ({ x: g.x0 + fi * step, z: g.z0 + fj * step, base: String(fj * FN + fi), on: [] });
    /** How flat the thinnest triangle is when the polygon `q` is fanned out from its corner `s`. */
    const thin = (q: V[], s: number) => { let m = Infinity; for (let i = 2; i < q.length; i++) { const a = q[s], b = q[(s + i - 1) % q.length], c = q[(s + i) % q.length]; m = Math.min(m, Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x))); } return m; };
    for (const cell of cells) {
      const ci = cell % (n - 1), cj = Math.floor(cell / (n - 1)), S = F / skip[cell], seam = (di: number, dj: number) => S > 1 && skip[(cj + dj) * (n - 1) + ci + di] === F;
      for (let b = 0; b < F; b += S) for (let a = 0; a < F; a += S) {
        const fi = ci * F + a, fj = cj * F + b, A = grid(fi, fj), B = grid(fi + S, fj), C = grid(fi, fj + S), E = grid(fi + S, fj + S);
        // Where a cutting's cell meets a portal's finer one, its side has that one's points too, so no gap opens between them.
        const side = (on: boolean, i: number, j: number, di: number, dj: number) => (on ? Array.from({ length: S - 1 }, (_, k) => grid(i + di * (k + 1), j + dj * (k + 1))) : []);
        const west = side(a === 0 && seam(-1, 0), fi, fj, 0, 1), north = side(b === 0 && seam(0, -1), fi + S, fj, -1, 0);
        const south = side(b + S === F && seam(0, 1), fi, fj + S, 1, 0), east = side(a + S === F && seam(1, 0), fi + S, fj + S, 0, -1);
        for (const tri of [[A, ...west, C, B, ...north], [B, C, ...south, E, ...east]]) {
          let polys = [tri];
          for (let pi = 0; pi < tn.portals.length; pi++) polys = polys.flatMap(q => split(q, pi));
          for (const q of polys) {
            // Fanned out from a corner that leaves no triangle flat (points in the middle of a side would).
            let s = 0;
            if (q.length > 3 && thin(q, 0) < 1e-9) for (let i = 1, best = 0; i < q.length; i++) { const t = thin(q, i); if (t > best) { best = t; s = i; } }
            const k = q.map(index); for (let i = 2; i < k.length; i++) idx.push(k[s], k[(s + i - 1) % k.length], k[(s + i) % k.length]);
          }
        }
      }
    }
    // The cut faces, each in its portal's plane between the hill's edge and the ground's in front, with the round mouth
    // (a circle of the lining's size, a horseshoe for a line). Their own points (crisp edges), facing out of the hill.
    tn.portals.forEach((p, pi) => {
      const D = dims[pi], yc = p.y + D.lift, R = D.ring;
      const row = [...lineOf[pi].values()].map(q => ({ ...q, top: pos[3 * at.get(q.top)! + 1], bot: pos[3 * at.get(q.bot)! + 1] })).filter(q => Number.isFinite(q.top + q.bot)).sort((a, b) => a.v - b.v);
      if (row.length < 2) return;
      let lo = 0, hi = row.length - 1;
      while (lo + 1 < row.length && row[lo + 1].v < -R - 0.05) lo++;
      while (hi - 1 > lo && row[hi - 1].v > R + 0.05) hi--;
      const wall = (q: { v: number; x: number; z: number }, y: number) => point(q.x, y, q.z, q.v / 5, y / 5);
      const quad = (a: typeof row[0], b: typeof row[0]) => { const a0 = wall(a, a.bot), a1 = wall(a, a.top), b0 = wall(b, b.bot), b1 = wall(b, b.top); idx.push(a0, b0, b1, a0, b1, a1); };
      for (let i = 0; i < row.length - 1; i++) if ((i < lo || i >= hi) && Math.max(Math.abs(row[i].top - row[i].bot), Math.abs(row[i + 1].top - row[i + 1].bot)) > 1e-4) quad(row[i], row[i + 1]);
      // The middle, round the mouth (cut level where the ground in front comes over it).
      const mid = row.slice(lo, hi + 1), low = Math.max(...mid.map(q => q.bot)) - yc + 0.01, outline: THREE.Vector2[] = [], hole: THREE.Vector2[] = [];
      for (const q of mid) outline.push(new THREE.Vector2(q.v, q.bot - yc));
      for (let i = mid.length - 1; i >= 0; i--) outline.push(new THREE.Vector2(mid[i].v, mid[i].top - yc));
      for (let k = 0; k < 40; k++) {
        const a = (k / 40) * Math.PI * 2, [hx, hy] = D.line ? mouthPoint(D.size, a) : [Math.cos(a) * R, Math.sin(a) * R];
        hole.push(new THREE.Vector2(hx, Math.max(low, hy)));
      }
      if (THREE.ShapeUtils.isClockWise(outline)) outline.reverse();
      if (!THREE.ShapeUtils.isClockWise(hole)) hole.reverse();
      const f = frames[pi], all = [...outline, ...hole], base = pos.length / 3;
      const tris = THREE.ShapeUtils.triangulateShape(outline, [hole]);
      for (const q of all) point(p.x + f.vx * q.x, yc + q.y, p.z + f.vz * q.x, q.x / 5, (yc + q.y) / 5);
      // Counterclockwise in (v, y) faces -u, out of the hill (v is to the right of u seen from above, so v x up = -u).
      for (const [a, b, c] of tris) {
        const A = all[a], B = all[b], C = all[c], cross = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
        if (cross > 0) idx.push(base + a, base + b, base + c); else idx.push(base + a, base + c, base + b);
      }
    });
    if (!idx.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    // Shaded as the ground mesh is at the patch's edge, and as the map's own ground where the hill is not cut (its flat
    // triangles, laid again finer, would each show); by the finer surface where that is cut.
    const nr = geo.getAttribute('normal'), v = new THREE.Vector3(), w = [0, 0, 0];
    for (let k = 0; k < nr.count; k++) {
      if (face[k]) continue;
      locate(pos[3 * k], pos[3 * k + 2]);
      for (let e = 0; e < 3; e++) w[e] = mix(read(gn.array, 3, e), mix(read(looks.normal, 3, e), nr.getComponent(k, e), moved[k]), fineness[k]);
      v.fromArray(w).normalize(); nr.setXYZ(k, v.x, v.y, v.z);
    }
    if (gc) geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    if (gt) geo.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3));
    if (gs) geo.setAttribute('splat', new THREE.Float32BufferAttribute(splat, 4));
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
  // The lines' cuttings (their own trench, wider).
  since = Infinity;
  for (let i = tn.n; i < tn.total; i++) {
    const c = 3 * i, x = tn.P[c], z = tn.P[c + 2], size = tn.sizeAt(i);
    if (tn.kind[i] !== 0 && tn.kind[i] !== BORE && ++since >= 5) {
      since = 0;
      const deep = Math.max(0, t.height(x, z) - (tn.P[c + 1] - size.base - 0.15)), r = size.wide + deep + 1;
      extra.push({ x, y: t.height(x, z) - r, z, r });
    }
  }
  for (const p of tn.portals) { const r = p.size.kind === 'track' ? 5 : 7; extra.push({ x: p.x, y: t.height(p.x, p.z) - r, z: p.z, r }); }
  return Object.create(run, { swept: { value: { ...run.swept, P } }, occluders: { value: [...run.occluders, ...extra] } }) as T;
}

/**
 * The ride view through a tunnel: while the followed marble, at place `s` on the track (RidePlace: fractional samples,
 * moving `v` of them a second), is in a tunnel or about to go in, an eye on the track a little behind and above it,
 * looking down the track ahead: on the track's own curve, so it is always inside the lining, however tight the turn. It
 * begins a second ahead of the portal (5 units at least), so the camera has glided all the way down to the track before
 * the hill. `behind`: as near the marble as the "from behind" view's eye (marbleEye), so the two meet without a step.
 * Writes `out` and returns true then; false otherwise. No allocations.
 */
export function tunnelEye(tn: Tunnels, sw: Swept, s: number, v: number, out: { eye: THREE.Vector3; look: THREE.Vector3; up: THREE.Vector3; deep: number }, behind = false): boolean {
  if (s < 0 || s >= sw.n) return false;
  const at = Math.round(s);
  let near = false;
  for (let i = Math.max(0, at - 15), to = Math.min(sw.n - 1, at + Math.max(25, Math.min(80, Math.ceil(v)))); i <= to && !near; i++) near = tn.kind[i] === BORE;
  if (!near) return false;
  const e = Math.max(0, s - (behind ? 6 : 8));
  trackPoint(sw.P, sw.n, e, out.eye); out.eye.y += behind ? 0.45 : 0.42;
  trackPoint(sw.P, sw.n, s + (behind ? 12 : 16), out.look); out.look.y += 0.15;
  out.up.set(0, 1, 0);
  // How far into the tunnel the eye is (0 at a portal or outside, 1 from T3.adapt in): the eye getting used to the dark.
  const ei = Math.round(e);
  let gap = 0;
  if (tn.kind[ei] === BORE) { let lo = ei, hi = ei; while (lo > 0 && tn.kind[lo - 1] === BORE) lo--; while (hi < sw.n - 1 && tn.kind[hi + 1] === BORE) hi++; gap = Math.max(0, Math.min(e - lo, hi - e)) * 0.2; }
  const k = Math.min(1, gap / T3.adapt);
  out.deep = k * k * (3 - 2 * k);
  return Number.isFinite(out.eye.x + out.eye.y + out.eye.z + out.look.x + out.look.y + out.look.z);
}

/** Per tunnels: how far along its route each sample is (for lineDeep). */
const cums = new WeakMap<Tunnels, Float32Array>();
/**
 * How deep in a line's tunnel the eye at (x, y, z) is, for the ride view (0 outside or at a portal, 1 from TUNNEL3D.adapt
 * in, eased): the eye getting used to the dark, as tunnelEye has it for plain track. No allocations once worked out.
 */
export function lineDeep(tn: Tunnels, x: number, y: number, z: number): number {
  if (tn.total === tn.n) return 0;
  let cum = cums.get(tn);
  if (!cum) {
    cum = new Float32Array(tn.total);
    for (let i = tn.n + 1; i < tn.total; i++) cum[i] = tn.same(i, i - 1) ? cum[i - 1] + Math.hypot(tn.P[3 * i] - tn.P[3 * i - 3], tn.P[3 * i + 1] - tn.P[3 * i - 2], tn.P[3 * i + 2] - tn.P[3 * i - 1]) : 0;
    cums.set(tn, cum);
  }
  let best = -1, bd = Infinity;
  for (let i = tn.n; i < tn.total; i++) {
    if (tn.kind[i] !== BORE) continue;
    const s = tn.sizeAt(i), dx = x - tn.P[3 * i], dy = y - tn.P[3 * i + 1] - s.lift, dz = z - tn.P[3 * i + 2], d = dx * dx + dy * dy + dz * dz;
    if (d < bd && d < s.ring * s.ring) { bd = d; best = i; }
  }
  if (best < 0) return 0;
  let lo = best, hi = best;
  while (lo > tn.n && tn.kind[lo - 1] === BORE && tn.same(lo, lo - 1)) lo--;
  while (hi + 1 < tn.total && tn.kind[hi + 1] === BORE && tn.same(hi, hi + 1)) hi++;
  const k = Math.min(1, Math.min(cum[best] - cum[lo], cum[hi] - cum[best]) / T3.adapt);
  return k * k * (3 - 2 * k);
}
