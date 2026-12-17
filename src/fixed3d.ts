import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MeshData } from './core/pieces';
import { plastic, chrome, clear, roundedBox, ball, post, merged, part, type Piece } from './looks';

/**
 * The fixed solid parts of a few pieces (the race start's pen, the finish's tub, the toilet's bowl and tank), drawn as
 * polished toys with the looks kit instead of the plain tinted sheets every other piece's fixed parts get (view.ts,
 * setRun). Drawing only: each mesh keeps the solid's own shape, or a shape inside it, in world coordinates (the
 * disasters copy a piece's meshes by their geometry). Anything added outside the solid goes where no marble passes.
 *
 * `fixedLook` gets the piece's id, which of that piece's extras this is (in the order core/pieces.ts lists them), the
 * extra, its geometry (world coordinates, normals made), the piece's chosen paint (undefined if none) and the color its
 * track is drawn in (`trim`). It returns
 * the mesh to draw, or null for the usual drawing. The returned mesh is what taps, the see-through ordering and the
 * disasters use; children it carries are drawn with it and hidden with it.
 */
export function fixedLook(id: string, k: number, e: MeshData, g: THREE.BufferGeometry, paint: number | undefined, trim: number): THREE.Mesh | null {
  if (id === 'toilet' && k === 0) return porcelainBowl(g);
  if (id === 'toilet' && k === 1) return tank(e);
  if (id === 'start' && k === 0) return penFloor(g, paint);
  if (id === 'start' && k === 1) return penWalls(e, g, trim);
  if (id === 'finish' && k === 0 && e.verts.length === 3 * (1 + 36 * 6)) return tub(e, paint ?? e.color);
  return null;
}

/** Smooth shading over a sheet whose quads were listed with their own corners (no creases between them). */
function smooth(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.deleteAttribute('normal');
  const s = mergeVertices(g, 1e-4); s.computeVertexNormals();
  return s;
}

const shadowed = (m: THREE.Mesh) => { m.castShadow = true; m.receiveShadow = true; return m; };

/** The toilet's bowl: the same surface, in white porcelain, smooth. */
function porcelainBowl(g: THREE.BufferGeometry): THREE.Mesh {
  return shadowed(new THREE.Mesh(smooth(g), porcelain()));
}
const porcelain = () => plastic(0xfbfbfb);

/** The toilet's tank: the same box with its edges rounded inward, in porcelain. */
function tank(e: MeshData): THREE.Mesh {
  // box() lists its corners as (x0,y0,z0), (x1,y0,z0), ..., (x0,y1,z0) third, (x0,y0,z1) fifth: three edges from the first.
  const v = (i: number) => new THREE.Vector3(e.verts[3 * i], e.verts[3 * i + 1], e.verts[3 * i + 2]);
  const o = v(0), ax = v(1).sub(o), ay = v(3).sub(o), az = v(4).sub(o);
  const mid = o.clone().addScaledVector(ax, 0.5).addScaledVector(ay, 0.5).addScaledVector(az, 0.5);
  const m = new THREE.Matrix4().makeBasis(ax.clone().normalize(), ay.clone().normalize(), az.clone().normalize()).setPosition(mid);
  return shadowed(new THREE.Mesh(roundedBox(ax.length(), ay.length(), az.length(), 0.1, 4).clone().applyMatrix4(m), porcelain()));
}

/** Adds an underside `t` below a sheet and closes its open edges, so a floor has a thickness. */
function thicken(g: THREE.BufferGeometry, t: number): THREE.BufferGeometry {
  const s = smooth(g), pos = s.getAttribute('position'), idx = s.getIndex()!, n = pos.count, out: number[] = [], faces: number[] = [];
  for (let i = 0; i < n; i++) out.push(pos.getX(i), pos.getY(i), pos.getZ(i));
  for (let i = 0; i < n; i++) out.push(pos.getX(i), pos.getY(i) - t, pos.getZ(i));
  const edges = new Map<string, [number, number]>();
  for (let f = 0; f < idx.count; f += 3) {
    const a = idx.getX(f), b = idx.getX(f + 1), c = idx.getX(f + 2);
    faces.push(a, b, c, n + a, n + c, n + b);
    for (const [p, q] of [[a, b], [b, c], [c, a]]) { const key = p < q ? `${p},${q}` : `${q},${p}`; if (edges.has(key)) edges.delete(key); else edges.set(key, [p, q]); }
  }
  for (const [p, q] of edges.values()) faces.push(q, p, n + p, q, n + p, n + q);
  const h = new THREE.BufferGeometry();
  h.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); h.setIndex(faces); h.computeVertexNormals();
  s.dispose();
  return h;
}

/** The pen's floor: a molded plastic tray, opaque (marbles sit on it, so it hides none), with a thickness under it. */
function penFloor(g: THREE.BufferGeometry, paint: number | undefined): THREE.Mesh {
  return shadowed(new THREE.Mesh(thicken(g, 0.07), plastic(paint ?? 0xf6f1e6)));
}

/**
 * The pen's walls: still clear (marbles line up behind them), lighter than the old tinted sheet and smooth, with a round
 * rail in the track's color along their tops, on the outside of the wall so it never reaches in over the pen.
 */
function penWalls(e: MeshData, g: THREE.BufferGeometry, trim: number): THREE.Mesh {
  const walls = new THREE.Mesh(smooth(g), clear(0xe8f6ff, 0.22, true));
  walls.castShadow = true;
  // quad() lists each wall panel as bottom a, bottom b, top b, top a: the top edge is its third and fourth corners. The
  // rail goes outward from the pen's middle line by its radius.
  const r = 0.055, parts: THREE.BufferGeometry[] = [], v = e.verts, mid = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), out = new THREE.Vector3();
  const quads = v.length / 12;
  for (let q = 0; q < quads; q++) mid.add(new THREE.Vector3(v[12 * q], 0, v[12 * q + 2]));
  mid.divideScalar(quads);
  for (let q = 0; q < quads; q++) {
    a.set(v[12 * q + 9], v[12 * q + 10], v[12 * q + 11]); b.set(v[12 * q + 6], v[12 * q + 7], v[12 * q + 8]);
    const len = a.distanceTo(b);
    if (len < 1e-3) continue;
    const dir = b.clone().sub(a).normalize(), side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
    if (side.dot(out.copy(a).add(b).multiplyScalar(0.5).sub(mid).setY(0)) < 0) side.negate();
    const c = new THREE.CapsuleGeometry(r, len, 3, 10);
    c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    c.translate((a.x + b.x) / 2 + side.x * r, (a.y + b.y) / 2, (a.z + b.z) / 2 + side.z * r);
    parts.push(c);
  }
  if (parts.length) {
    const rail = new THREE.Mesh(mergeGeometries(parts)!, plastic(trim)); rail.castShadow = true;
    walls.add(rail);
    for (const c of parts) c.dispose();
  }
  return walls;
}

/**
 * The finish's tub (core/pieces.ts tub(): a middle point, then 36 columns of 6 points from the floor's edge up the wall):
 * a glossy floor in the paint (marbles lie on it), the walls still clear (tinted, lighter than before) and smooth, a round lip in the paint along the
 * wall's top on its outside, and a chequered flag on a chrome pole behind the high back.
 */
function tub(e: MeshData, paint: number): THREE.Mesh {
  const SEG = 36, ROWS = 5, v = e.verts, P = (i: number) => new THREE.Vector3(v[3 * i], v[3 * i + 1], v[3 * i + 2]);
  const at = (k: number, r: number) => 1 + (k % SEG) * (ROWS + 1) + r;
  const wallIdx: number[] = [], floorIdx: number[] = [];
  for (let k = 0; k < SEG; k++) {
    floorIdx.push(0, at(k + 1, 0), at(k, 0));
    for (let r = 0; r < ROWS; r++) wallIdx.push(at(k, r), at(k + 1, r), at(k, r + 1), at(k + 1, r), at(k + 1, r + 1), at(k, r + 1));
  }
  const sheet = (idx: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; };
  const walls = new THREE.Mesh(sheet(wallIdx), clear(paint, 0.3, true));
  walls.castShadow = true;
  const floor = new THREE.Mesh(thicken(sheet(floorIdx), 0.08), plastic(paint)); floor.castShadow = floor.receiveShadow = true;
  walls.add(floor);
  // The lip: a closed tube through the wall's top points, pushed out from the middle by its radius.
  const mid = P(0), lipR = 0.07, tops: THREE.Vector3[] = [];
  for (let k = 0; k < SEG; k++) { const p = P(at(k, ROWS)), out = p.clone().sub(mid).setY(0).normalize(); tops.push(p.addScaledVector(out, lipR)); }
  const lip = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tops, true), 144, lipR, 10, true), plastic(paint)); lip.castShadow = true;
  walls.add(lip);
  // The flag, behind the back (column 0 is the far side, the high one), on a pole from the floor's level to above the top.
  const back = P(at(0, ROWS)), out = back.clone().sub(mid).setY(0).normalize(), foot = P(at(0, 0)).addScaledVector(out, 0.2);
  const top = back.y + 1.5, flag = new THREE.Group();
  flag.position.set(foot.x, 0, foot.z);
  flag.rotation.y = Math.atan2(out.x, out.z);                          // local +Z points away from the tub; the flag flies along X
  const tall = top - foot.y + 0.1;                                      // the same for every tub
  flag.add(part(merged(`finish-pole:${Math.round(tall * 1000)}`, () => [{ geo: post(0.05, tall, 12), at: [0, 0, 0] }, { geo: ball(0.1, 16), at: [0, tall / 2 + 0.07, 0] }]), chrome(), 0, (top + foot.y) / 2));
  const square = roundedBox(0.26, 0.26, 0.04, 0.012, 2);
  const cells = (dark: boolean) => merged('finish-flag-' + dark, () => {
    const list: Piece[] = [];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) if (((i + j) % 2 === 0) === dark) list.push({ geo: square, at: [0.13 + i * 0.26 + 0.06, -0.13 - j * 0.26, 0] });
    return list;
  });
  for (const dark of [true, false]) { const m = part(cells(dark), plastic(dark ? 0x1b2238 : 0xffffff), 0, top - 0.02); m.receiveShadow = true; flag.add(m); }
  walls.add(flag);
  return walls;
}
