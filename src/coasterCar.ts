import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { COASTER } from './core/coaster';
import { Coaster } from './core/machines';

/*
 * The coaster's cars, dressed (docs/COASTER.md, build step 4): drawn over the same solids the physics uses, never
 * changing them. Each car is a few merged meshes with colors per vertex, so a train is a couple of dozen draw calls.
 *
 * In a car's frame +X is forward, +Y up, +Z right, and the origin is on the rails under the middle of the tub.
 */

/** Builds one geometry from many parts, each with its own color, for a single draw call. */
export class Parts {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = [];
  private c = new THREE.Color();
  /** Adds a part (the geometry is used up), placed by `at`, in one color or a color per triangle. */
  add(geo: THREE.BufferGeometry, color: number | ((cx: number, cy: number, cz: number, nx: number, ny: number, nz: number) => number), at?: THREE.Matrix4): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('normal'); g.computeVertexNormals();
    if (at) g.applyMatrix4(at);
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i += 3) {
      if (typeof color === 'number') this.c.setHex(color);
      else {
        const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
        this.c.setHex(color(cx, cy, cz, n.getX(i) + n.getX(i + 1) + n.getX(i + 2), n.getY(i) + n.getY(i + 1) + n.getY(i + 2), n.getZ(i) + n.getZ(i + 1) + n.getZ(i + 2)));
      }
      for (let k = i; k < i + 3; k++) { this.pos.push(p.getX(k), p.getY(k), p.getZ(k)); this.nor.push(n.getX(k), n.getY(k), n.getZ(k)); this.col.push(this.c.r, this.c.g, this.c.b); }
    }
    g.dispose(); if (g !== geo) geo.dispose();
    return this;
  }
  /** A box from corner to corner. */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: number): this {
    return this.add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), color, at((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
  }
  /** A solid around these points. */
  hull(pts: number[][], color: Parameters<Parts['add']>[1]): this {
    return this.add(new ConvexGeometry(pts.map(p => new THREE.Vector3(p[0], p[1], p[2]))), color);
  }
  get triangles() { return this.pos.length / 9; }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

/** A placement: position, then a turn (Euler, radians), then a scale. */
export function at(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, order: THREE.EulerOrder = 'XYZ'): THREE.Matrix4 {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, order)), new THREE.Vector3(sx, sy, sz));
}

/** A shade of a color: k below 1 darker, above 1 lighter (toward white). */
export function shade(color: number, k: number): number {
  const c = new THREE.Color(color);
  if (k <= 1) c.multiplyScalar(k); else c.lerp(new THREE.Color(0xffffff), Math.min(1, k - 1));
  return c.getHex();
}
/** White on dark paint, a deep blue on pale paint. */
const contrast = (color: number) => { const c = new THREE.Color(color); return 0.3 * c.r + 0.59 * c.g + 0.11 * c.b > 0.45 ? 0x1d3a8a : 0xffffff; };

const DARK = 0x262a33, STEEL = 0x8b929c, PAD = 0x2b2f3a, CUSHION = 0x3a4a6e, GLOW = 0xffe27a;
export const vertexMat = (extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.15, ...extra });

/** Where the riders sit: the middle of their seat (car frame), each rider's sideways place, and their seat's height. */
export const SEAT = { x: 0.85, y: 0.78, z: [-0.3, 0.3] };

/**
 * The part of the solid around `pts` on one side of the level plane at height `y` (`below` true: under it). A corner of
 * the cut solid is either a corner of the solid on that side or where an edge crosses the plane, and every edge joins
 * two of the points, so the cut solid is the hull of those points and of where each pair's segment crosses.
 */
export function clipAt(pts: number[][], y: number, below: boolean): number[][] {
  const keep = (p: number[]) => (below ? p[1] <= y : p[1] >= y), out = pts.filter(keep);
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
    const a = pts[i], b = pts[j];
    if ((a[1] - y) * (b[1] - y) >= 0) continue;
    const u = (y - a[1]) / (b[1] - a[1]);
    out.push([a[0] + (b[0] - a[0]) * u, y, a[2] + (b[2] - a[2]) * u]);
  }
  return out;
}

/**
 * Where the painted body stops: the tub's walls are the physics' and stand 1.3 (sides) and 1.6 (ends) above the rails,
 * but are painted only up to `paint`, finished with a rounded shoulder of radius `shoulder`; above it they are drawn as
 * clear screens with a slim frame along their top edges (`carScreen`), so the car reads low and the marbles show.
 */
export const BODY = { paint: 1.02, shoulder: 0.065 };

/** The physics' four tub walls as lists of points. */
const wallPoints = () => Coaster.walls().slice(0, 4).map(pts => { const v: number[][] = []; for (let i = 0; i < pts.length; i += 3) v.push([pts[i], pts[i + 1], pts[i + 2]]); return v; });

/**
 * One car's body: the tub (the physics' walls up to the shoulder line, inside dark like a padded seat well for the
 * marbles), side panels with a stripe, an open seat for two in front of the tub's front wall (the physics' cowl there is
 * solid; nothing but riders is drawn in it), a rounded nose on the front car, a shaped tail on the rear one, and bumpers.
 */
export function carBody(color: number, front: boolean): THREE.BufferGeometry {
  const C = COASTER.car, T = C.tub, th = C.thick, y0 = C.floor, w = T.halfWide + th, h = T.halfWide;
  const inside = shade(color, 0.42), seatCol = CUSHION, stripe = contrast(color), rim = shade(color, 1.35), p = new Parts();
  const yp = BODY.paint, sh = BODY.shoulder;
  // The tub's walls: the physics' solids up to the shoulder line, colored by which way each face looks.
  wallPoints().forEach(v => {
    p.hull(clipAt(v, yp, true), (cx, _cy, cz, nx, ny, nz) => {
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      if (ny > 0.6) return rim;                                   // the padded rim along the top
      if (cx < 0 && nx > 0.5) return inside;                      // the back wall's inner face
      if (cx > 0 && nx < -0.5) return inside;                     // the front wall's inner face
      if (cx > 0 && nx > 0.5) return seatCol;                     // the front wall's front: the riders' seat back
      if (Math.abs(cx) < T.x1 && Math.sign(cz) * nz < -0.5) return inside;   // the side walls' inner faces
      return color;
    });
  });
  // Rounded shoulders along the painted body's top edge, all the way round the tub, and the clear screens' slim frame
  // above them (along the walls' top edges and up the end walls' outer corners), so the screens' edges show.
  const top = y0 + C.wall, end = top + C.ends, xb = T.x0 - th + sh, xf = T.x1 + 0.1, zr = w - sh, ys = yp - sh * 0.35;
  const rod = (a: number[], b: number[], r: number, col: number) => {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
    const g = new THREE.CylinderGeometry(r, r, len, 10, 1); g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(a[0], a[1], a[2]);
    p.add(g, col);
  };
  for (const z of [zr, -zr]) rod([xb, ys, z], [xf, ys, z], sh, color);                                      // along the sides
  for (const x of [xb, T.x1 + th - sh]) rod([x, ys, -zr], [x, ys, zr], sh, color);                       // across the ends
  for (const x of [xb, T.x1 + th - sh]) for (const z of [zr, -zr]) p.add(new THREE.SphereGeometry(sh, 10, 6), color, at(x, ys, z));
  const edge = 0x9fb3c8, er = 0.022, xm = [T.x0 - C.rim / 2, T.x1 + C.rim / 2], zs = 0.2;
  for (const z of [h + C.rim / 2, -(h + C.rim / 2)]) rod([T.x0, top, z], [T.x1, top, z], er, edge);     // side walls' tops
  for (const x of xm) {
    rod([x, end, -w + er], [x, end, zs], er, edge); rod([x, end, zs], [x, top, w - er], er, edge);       // end walls' tops (stepping down to the right)
    rod([x, yp, -w + er], [x, end, -w + er], er, edge); rod([x, yp, w - er], [x, top, w - er], er, edge); // their outer corners
  }
  // The floor: a slab under everything, rounded along its bottom edges, and the tub's padded floor on top.
  p.box(T.x0 - th, C.seat.x1, y0 - th, y0 - 0.005, -w + 0.1, w - 0.1, color);
  for (const z of [w - 0.1, -(w - 0.1)]) p.add(new THREE.CylinderGeometry(0.1, 0.1, C.seat.x1 - T.x0 + th, 12), color, at((C.seat.x1 + T.x0 - th) / 2, y0 - 0.1, z, 0, 0, Math.PI / 2));
  p.box(T.x0 - th, C.seat.x1, y0 - 0.1, y0 - 0.005, -w, w, color);
  for (const [a, b, c] of [[T.x0, T.x0 + 0.02, inside], [T.x0 + 0.02, -0.02, shade(color, 0.55)], [-0.02, 0.02, inside], [0.02, T.x1 - 0.02, shade(color, 0.55)], [T.x1 - 0.02, T.x1, inside]] as const) p.box(a, b, y0 - 0.005, y0, -h, h, c);
  // The seat for two: sides up to the cowl's line, a seat, a front panel, and a padded lap bar for the riders.
  // The physics' cowl is solid up to the tub's top and above; it is drawn lower, so the riders show from the chest up.
  const x0 = T.x1 + 0.1, x1 = C.seat.x1, cowl = (x: number) => yp + 0.02 + (0.12 * (x - x0)) / (x1 - x0);
  for (const s of [1, -1]) p.hull([[x0, y0, s * (h + 0.02)], [x0, y0, s * w], [x1, y0, s * (h + 0.02)], [x1, y0, s * w], [x0, cowl(x0), s * (h + 0.02)], [x0, cowl(x0), s * w], [x1, cowl(x1), s * (h + 0.02)], [x1, cowl(x1), s * w]], color);
  p.hull([[x1 - 0.1, y0, -w], [x1 - 0.1, y0, w], [x1, y0, -w], [x1, y0, w], [x1 - 0.1, cowl(x1 - 0.1), -w], [x1 - 0.1, cowl(x1 - 0.1), w], [x1, cowl(x1), -w], [x1, cowl(x1), w]], color);
  p.box(T.x1 + 0.02, x1 - 0.1, y0, SEAT.y, -h - 0.02, h + 0.02, seatCol);
  p.add(new THREE.CylinderGeometry(0.045, 0.045, 2 * h, 10), PAD, at(x1 - 0.15, 1.08, 0, Math.PI / 2));
  for (const s of [1, -1]) p.add(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 14), rim, at(x1 - 0.15, 1.08, s * (h + 0.02), Math.PI / 2));
  // Stripes: along the end walls' sides, the tapering tub sides, and the seat's sides.
  for (const s of [1, -1]) {
    const ya = 0.68, yb = 0.78, out = (y: number) => w - ((w - h - C.rim) * (y - y0)) / C.wall;
    p.box(T.x0 - th, T.x0, ya, yb, s > 0 ? w : -w - 0.012, s > 0 ? w + 0.012 : -w, stripe);
    p.box(T.x1, x1, ya, yb, s > 0 ? w : -w - 0.012, s > 0 ? w + 0.012 : -w, stripe);
    p.hull([[T.x0, ya, s * out(ya)], [T.x1, ya, s * out(ya)], [T.x0, yb, s * out(yb)], [T.x1, yb, s * out(yb)], [T.x0, ya, s * (out(ya) + 0.012)], [T.x1, ya, s * (out(ya) + 0.012)], [T.x0, yb, s * (out(yb) + 0.012)], [T.x1, yb, s * (out(yb) + 0.012)]], stripe);
  }
  // Bumpers, front and back; a rounded nose and a lamp on the front car; a shaped tail with two red lamps on the rear one.
  if (front) p.box(T.x0 - th - 0.04, T.x0 - th, y0 - 0.16, y0 - 0.02, -0.55, 0.55, DARK);
  else {
    // The tail tapers back from the end wall to a smaller rounded back face, low under the shoulder line.
    const xa = T.x0 - th + 0.02, tail: number[][] = [];
    for (const [x, z, ya, yb] of [[xa, w - 0.02, y0 - th + 0.03, yp - 0.04], [xa - 0.13, w - 0.08, y0 - th + 0.06, yp - 0.12], [xa - 0.22, w - 0.25, y0 - th + 0.14, yp - 0.26]])
      for (const sz of [1, -1]) tail.push([x, ya, sz * z], [x, yb, sz * z]);
    p.hull(tail, color);
    for (const z of [-0.46, 0.46]) {
      p.add(new THREE.CylinderGeometry(0.065, 0.065, 0.03, 12), 0xe0301e, at(xa - 0.225, 0.56, z, 0, 0, Math.PI / 2));
      p.add(new THREE.TorusGeometry(0.068, 0.012, 4, 12), STEEL, at(xa - 0.235, 0.56, z, 0, Math.PI / 2));
    }
    p.box(xa - 0.27, xa - 0.2, y0 - 0.16, y0 - 0.06, -0.5, 0.5, DARK);                    // the back bumper
  }
  if (front) {
    p.add(new THREE.SphereGeometry(1, 16, 10, Math.PI / 2, Math.PI), color, at(x1, 0.74, 0, 0, 0, 0, 0.34, 0.46, w));
    p.add(new THREE.SphereGeometry(0.075, 8, 6), GLOW, at(x1 + 0.33, 0.76, 0));
    p.add(new THREE.TorusGeometry(0.08, 0.018, 4, 10), STEEL, at(x1 + 0.325, 0.76, 0, 0, Math.PI / 2));
  } else p.box(x1, x1 + 0.04, y0 - 0.16, y0 - 0.02, -0.55, 0.55, DARK);
  return p.geometry();
}

/** The clear screens: the physics' tub walls above the painted shoulder line (`BODY.paint`). Same for every car. */
export function carScreen(): THREE.BufferGeometry {
  const p = new Parts();
  wallPoints().forEach(v => p.hull(clipAt(v, BODY.paint, false), 0xffffff));
  return p.geometry();
}

/** The frame under a car, which stays level with the rails when the tub tips at the End station: a beam, a hinge on the right, and a pivot at each end. */
export function chassis(): THREE.BufferGeometry {
  const C = COASTER.car, p = new Parts(), yb = C.floor - C.thick;
  p.box(-C.bogie - 0.1, C.bogie + 0.1, yb - 0.07, yb - 0.005, -0.16, 0.16, DARK);
  p.add(new THREE.CylinderGeometry(0.035, 0.035, 1.2, 10), STEEL, at(0, yb - 0.01, C.tub.halfWide + C.thick + 0.01, 0, 0, Math.PI / 2));
  for (const x of [C.bogie, -C.bogie]) p.add(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 14), STEEL, at(x, yb - 0.095, 0));
  return p.geometry();
}

/** A wheel set on the rails: a frame outside each rail, road wheels on top, side wheels outside, and wheels under the rail. Origin on the rails' middle. */
export function bogie(color: number): THREE.BufferGeometry {
  const g = COASTER.gauge / 2, p = new Parts(), wheel = 0x3b3f47, hub = 0xd9dde3;
  p.box(-0.08, 0.08, 0.02, 0.06, -g - 0.08, g + 0.08, color);               // the cross beam
  for (const s of [1, -1]) {
    p.box(-0.2, 0.2, -0.13, 0.05, s * (g + 0.08), s * (g + 0.12), color);  // the frame outside the rail
    for (const x of [-0.11, 0.11]) {
      p.add(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 9), wheel, at(x, 0.105, s * g, Math.PI / 2));           // on top
      p.add(new THREE.CylinderGeometry(0.02, 0.02, 0.06, 5), hub, at(x, 0.105, s * g, Math.PI / 2));
      p.add(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 7), wheel, at(x, -0.1, s * g, Math.PI / 2));            // under
    }
    p.add(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 7), wheel, at(0, -0.02, s * (g + 0.095)));                     // at the side
  }
  return p.geometry();
}

/** The link from a car's frame down to a wheel set: a strut along +Y, one unit long (stretched to fit each frame). */
export function link(): THREE.BufferGeometry {
  return new Parts().add(new THREE.CylinderGeometry(0.035, 0.035, 1, 8), STEEL, at(0, 0.5, 0)).geometry();
}

/** What each of the four riders looks like: two to a car. Generic, friendly, no one in particular. */
const LOOKS = [
  { skin: 0xf1c7a0, shirt: 0xe94b3c, hair: 0x6b3e1f, cap: false },
  { skin: 0x8d5a3b, shirt: 0xf6c431, hair: 0x1d1a18, cap: true },
  { skin: 0xd9a274, shirt: 0x3fae62, hair: 0xc4612a, cap: false },
  { skin: 0xf3d2b5, shirt: 0x8a5bd6, hair: 0xe8c66a, cap: true },
];

/**
 * The two riders in a car's seat, as three meshes' geometries: bodies (fixed to the seat; they lean with it), arms
 * (turning about the shoulders, down to the lap bar or up in the air), and ponytails (blowing back with speed). Each is in the frame of its own pivot: the bodies about the hips (`SEAT`), the arms about the shoulders
 * (`ARMS` above the hips), the ponytails about `HAIR` from the hips (the back of the head). Head tops reach 1.55 above the rails: the station's
 * chute passes 1.65 above them while the train loads.
 */
export const ARMS = { y: 0.43, down: -2.6, up: 0.12 };
export const HAIR = { x: -0.11, y: 0.66, rest: 1.25, blown: 0.15 };
export function riders(car: number): { body: THREE.BufferGeometry; arms: THREE.BufferGeometry; hair: THREE.BufferGeometry; scream: THREE.BufferGeometry } {
  const body = new Parts(), arms = new Parts(), hair = new Parts(), scream = new Parts();
  SEAT.z.forEach((z, j) => {
    const L = LOOKS[(2 * car + j) % LOOKS.length];
    body.add(new THREE.CapsuleGeometry(0.13, 0.2, 3, 10), L.shirt, at(0, 0.23, z));
    body.add(new THREE.SphereGeometry(0.15, 14, 10), L.skin, at(0.02, 0.62, z));
    // A face: two eyes, rosy cheeks and a smile.
    for (const e of [-0.055, 0.055]) {
      body.add(new THREE.SphereGeometry(0.022, 6, 4), 0x1b1d24, at(0.155, 0.65, z + e));
      body.add(new THREE.SphereGeometry(0.026, 6, 4), 0xf08a8a, at(0.14, 0.6, z + e * 1.7, 0, 0, 0, 0.5, 1, 1));
    }
    body.add(new THREE.TorusGeometry(0.05, 0.012, 4, 8, Math.PI), 0x7a2a2a, at(0.162, 0.6, z, 0, Math.PI / 2, Math.PI, 1, 1, 1, 'YXZ'));
    // The mouth wide open, shown over the smile on drops and in loops (coaster3d.ts).
    scream.add(new THREE.SphereGeometry(0.05, 12, 8), 0x5a1620, at(0.148, 0.565, z, 0, 0, 0, 0.55, 1.15, 0.95));
    scream.add(new THREE.SphereGeometry(0.03, 8, 6), 0xe8707a, at(0.162, 0.54, z, 0, 0, 0, 0.55, 0.6, 0.9));
    if (L.cap) {
      body.add(new THREE.SphereGeometry(0.158, 14, 5, 0, Math.PI * 2, 0, Math.PI * 0.48), L.shirt, at(0.01, 0.635, z));
      body.add(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 10, 1, false, 0, Math.PI), L.shirt, at(0.02, 0.69, z, 0, 0, -0.12));   // the cap's peak
    } else {
      body.add(new THREE.SphereGeometry(0.16, 14, 5, 0, Math.PI * 2, 0, Math.PI * 0.42), L.hair, at(-0.012, 0.63, z, 0, 0, 0.35));
      hair.add(new THREE.CapsuleGeometry(0.042, 0.05, 2, 6), L.hair, at(-0.067, 0, z, 0, 0, Math.PI / 2));   // a ponytail
    }
    // Arms: straight up from the shoulders in their own frame, leaning a little outward; hands at the ends.
    for (const s of [-1, 1]) {
      const zs = z + s * 0.16, lean = s * 0.22;
      arms.add(new THREE.CapsuleGeometry(0.045, 0.3, 2, 6), L.shirt, at(0, Math.cos(lean) * 0.2, zs + Math.sin(lean) * 0.2, lean));
      arms.add(new THREE.SphereGeometry(0.058, 8, 5), L.skin, at(0, Math.cos(lean) * 0.42, zs + Math.sin(lean) * 0.42));
    }
  });
  return { body: body.geometry(), arms: arms.geometry(), hair: hair.geometry(), scream: scream.geometry() };
}

/** One harness flap, dressed as a padded lap bar: a clear plate (so the marbles under it show) and the padded frame around it. Its frame as in `Coaster.barPoses`: hinge on the x axis, reaching along -z. */
export function flap(color: number): { clear: THREE.BufferGeometry; frame: THREE.BufferGeometry } {
  const C = COASTER.car, B = COASTER.bar, len = Coaster.barLen, x0 = C.tub.x0 + 0.005, x1 = C.tub.x1 - 0.005, p = new Parts();
  for (const x of [x0 + 0.03, x1 - 0.03]) p.box(x - 0.03, x + 0.03, B.thick, B.thick + 0.045, -len + 0.06, 0.03, color);          // side arms
  p.add(new THREE.CapsuleGeometry(0.07, x1 - x0 - 0.12, 3, 10), PAD, at(0, B.thick + 0.02, -len + 0.08, 0, 0, Math.PI / 2));   // the pad along the free edge
  p.add(new THREE.CylinderGeometry(0.04, 0.04, x1 - x0, 6), shade(color, 0.7), at(0, 0.03, 0, 0, 0, Math.PI / 2));           // the hinge
  p.box(-0.12, 0.12, B.thick + 0.06, B.thick + 0.1, -len + 0.16, -len + 0.2, shade(color, 1.4));                                // a grab handle
  for (const x of [-0.12, 0.12]) p.box(x - 0.015, x + 0.015, B.thick + 0.03, B.thick + 0.1, -len + 0.16, -len + 0.2, shade(color, 1.4));
  const clear = new THREE.BoxGeometry(x1 - x0, B.thick * 0.6, len - 0.06); clear.translate((x0 + x1) / 2, B.thick * 0.3, -len / 2 + 0.03);
  return { clear, frame: p.geometry() };
}
