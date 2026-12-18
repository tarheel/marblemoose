import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MeshData } from './core/pieces';
import { plastic, chrome, clear, roundedBox, ball, post, merged, part, type Piece } from './looks';

/**
 * The fixed solid parts of a few pieces (the race start's pen, the finish's tub, the toilet's bowl and tank, boards,
 * trays, the lazy Susan's fence, feeder floors and the trebuchet's funnel of pieces no other stream owns), drawn as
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
  // Boards (core/pieces.ts board(): five stretches of floor and two walls each, then the back wall), and plinko's wedges.
  if ((id === 'plinko' || id === 'pileup' || id === 'dominoes') && k === 0 && e.verts.length === 3 * 64) return sheetLook(g, paint, trim, 60);
  if (id === 'rough' && k === 1 && e.verts.length === 3 * 60) return sheetLook(g, paint ?? 0xdcc79f, trim, 56);      // the narrowing's floor goes with the cobbles
  if (id === 'plinko' && k === 2) return wedges(g);
  // The feeder's fixed floor (feederShell's first part), for the pieces no other stream owns.
  if ((id === 'susan' || id === 'gumball' || id === 'trebuchet') && k === 0 && e.verts.length === 3 * 8) return feederFloor(g);
  if (id === 'susan' && k === 6) return fence(e, g, trim);
  // Trays (core/pieces.ts tray(): 7 rows of 5 points, then the back wall's 4 if it has one, then the front's 8; rails
  // on the long sides only, as the front walls stand either side of the track going on) and the trebuchet's funnel.
  if ((id === 'susan' && k === 7) || (id === 'gumball' && k === 6)) return sheetLook(g, paint, trim, 35);
  if (id === 'trebuchet' && k === 6) return sheetLook(g, paint, trim);
  // The split lanes' board (core/pieces.ts lanes(): 28 quads, the step off the slow lane and then the back wall last,
  // neither railed: marbles drop off the step, and the track comes in over the back), and its divider and ribs.
  if (id === 'lanes' && k === 0 && e.verts.length === 3 * 112) return sheetLook(g, paint, trim, 104);
  if (id === 'lanes' && k === 2) return flatPlastic(g, 0xff9f1a);
  // The railway's and the coaster's loading chutes (stationChute: 32 columns of 4 points, the top band open at the back).
  if ((id === 'station' || id === 'coaster') && k === 0 && e.verts.length === 3 * 4 * 32) return chute(e, g, trim);
  // The end stations' trays (a tapered tray: 13 rows of 11 points, 11 more past its end, then the back wall's 4; no rail
  // on the back wall, over which the tipping cars' edges pass), and the coaster's screen along its far side.
  if ((id === 'station-end' || id === 'cst-end') && k === 0 && e.verts.length === 3 * 158) return sheetLook(g, paint, trim, 154);
  if (id === 'cst-end' && k === 1 && e.verts.length === 3 * 4) return screen(e, g, trim);
  return null;
}

/**
 * A tray, chute, board or funnel drawn as a toy: its floor (the triangles facing up or down more than sideways; marbles
 * lie on it) in glossy plastic (the paint, or a soft tint of the track's color), opaque, with a thickness under it; its walls still clear and lighter, smooth, with a round
 * rail in the track's color along their tops, outside them. Rails go on top edges only (a wall's edge with the rest of
 * its triangle below it), and not on the triangles from vertex `noRail` on (a board's back wall, which the track comes in
 * over). The walls are the returned mesh (for the see-through ordering); floor and rails ride on it.
 */
function sheetLook(g: THREE.BufferGeometry, paint: number | undefined, trim: number, noRail = Infinity): THREE.Mesh {
  const pos = g.getAttribute('position'), idx = g.getIndex()!, floor: number[] = [], wall: number[] = [], railed: boolean[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let f = 0; f < idx.count; f += 3) {
    const i = idx.getX(f), j = idx.getX(f + 1), k = idx.getX(f + 2);
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, j); c.fromBufferAttribute(pos, k);
    n.subVectors(b, a).cross(c.clone().sub(a)).normalize();
    if (Math.abs(n.y) > 0.5) floor.push(i, j, k); else { wall.push(i, j, k); railed.push(i < noRail && j < noRail && k < noRail); }
  }
  const sheet = (list: number[]) => { const s = new THREE.BufferGeometry(); s.setAttribute('position', pos.clone()); s.setIndex(list); return s; };
  const bed = floor.length ? new THREE.Mesh(thicken(sheet(floor), 0.06), plastic(paint ?? pastel(trim))) : null;
  if (bed) bed.castShadow = bed.receiveShadow = true;
  if (!wall.length) return bed!;
  const walls = new THREE.Mesh(smooth(sheet(wall)), clear(0xe8f6ff, 0.22, true));
  walls.castShadow = true;
  if (bed) walls.add(bed);
  // Rails: each top edge of a wall triangle that no other wall triangle shares, pushed out from the floor's middle.
  const mid = new THREE.Vector3(), pts = floor.length ? floor : wall;
  for (const i of pts) mid.add(a.fromBufferAttribute(pos, i));
  mid.divideScalar(pts.length);
  const count = new Map<string, number>(), key = (p: THREE.Vector3) => `${Math.round(p.x * 500)},${Math.round(p.y * 500)},${Math.round(p.z * 500)}`;
  const edgeKey = (p: THREE.Vector3, q: THREE.Vector3) => { const x = key(p), y = key(q); return x < y ? x + '|' + y : y + '|' + x; };
  const tri = (f: number) => [0, 1, 2].map(m => new THREE.Vector3().fromBufferAttribute(pos, wall[f + m]));
  for (let f = 0; f < wall.length; f += 3) { const t = tri(f); for (let m = 0; m < 3; m++) { const e = edgeKey(t[m], t[(m + 1) % 3]); count.set(e, (count.get(e) ?? 0) + 1); } }
  const r = 0.05, rails: THREE.BufferGeometry[] = [];
  for (let f = 0; f < wall.length; f += 3) {
    if (!railed[f / 3]) continue;
    const t = tri(f);
    for (let m = 0; m < 3; m++) {
      const p = t[m], q = t[(m + 1) % 3], o = t[(m + 2) % 3], len = p.distanceTo(q);
      if (count.get(edgeKey(p, q)) !== 1 || len < 1e-3 || Math.abs(p.y - q.y) > 0.9 * len) continue;
      // A top edge: the triangle's third corner is below the edge, measured straight down from it.
      const hx = q.x - p.x, hz = q.z - p.z, u = ((o.x - p.x) * hx + (o.z - p.z) * hz) / (hx * hx + hz * hz);
      if (o.y > p.y + u * (q.y - p.y) - 0.05) continue;
      const dir = q.clone().sub(p).normalize(), side = new THREE.Vector3(-dir.z, 0, dir.x);
      if (side.lengthSq() < 1e-6) continue;
      side.normalize();
      if (side.dot(n.copy(p).add(q).multiplyScalar(0.5).sub(mid).setY(0)) < 0) side.negate();
      const cap = new THREE.CapsuleGeometry(r, len, 2, 8);
      cap.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
      cap.translate((p.x + q.x) / 2 + side.x * r, (p.y + q.y) / 2, (p.z + q.z) / 2 + side.z * r);
      rails.push(cap);
    }
  }
  if (rails.length) {
    const rail = new THREE.Mesh(mergeGeometries(rails)!, plastic(trim)); rail.castShadow = true;
    walls.add(rail);
    for (const x of rails) x.dispose();
  }
  return walls;
}
const CREAM = 0xf6f1e6;
/** A soft tint of a color (two thirds of the way to white), for a floor when the player chose no paint. */
const pastel = (c: number) => new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.62).getHex();

/** Plinko's wedges off the walls: the same prisms, in glossy yellow plastic with their own flat faces. */
function wedges(g: THREE.BufferGeometry): THREE.Mesh {
  const flat = g.toNonIndexed(); flat.computeVertexNormals();
  return shadowed(new THREE.Mesh(flat, plastic(0xffc928)));
}

/** A solid in glossy plastic with its own flat faces (the split lanes' divider and ribs). */
function flatPlastic(g: THREE.BufferGeometry, color: number): THREE.Mesh {
  const flat = g.toNonIndexed(); flat.computeVertexNormals();
  return shadowed(new THREE.Mesh(flat, plastic(color)));
}

/**
 * A station's loading chute: the same clear tube, lighter and smooth, with a round collar in the track's color round its
 * bottom and another round its top where the tube is whole (it is open at the back, where the track comes in). Both sit
 * outside the tube's wall and within its height, so neither reaches the car under it or the track over it.
 */
function chute(e: MeshData, g: THREE.BufferGeometry, trim: number): THREE.Mesh {
  const SEG = 32, ROWS = 4, v = e.verts, P = (k: number, r: number) => { const i = (k % SEG) * ROWS + r; return new THREE.Vector3(v[3 * i], v[3 * i + 1], v[3 * i + 2]); };
  const walls = new THREE.Mesh(smooth(g), clear(0xe8f6ff, 0.22, true));
  walls.castShadow = true;
  const mid = new THREE.Vector3();
  for (let k = 0; k < SEG; k++) mid.add(P(k, 0));
  mid.divideScalar(SEG);
  // Which columns' top band is there: each quad of row 0 lists column k's top point first.
  const present = new Set<number>();
  for (let f = 0; f < e.idx.length; f += 6) if (e.idx[f] % ROWS === 0) present.add(Math.floor(e.idx[f] / ROWS));
  const r = 0.05, parts: THREE.BufferGeometry[] = [];
  const ring = (row: number, dy: number, cols: number[], closed: boolean) => {
    const pts = cols.map(k => { const p = P(k, row), out = p.clone().sub(mid).setY(0).normalize(); return p.addScaledVector(out, r).setY(p.y + dy); });
    parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), 2 * cols.length, r, 8, closed));
    if (!closed) for (const p of [pts[0], pts[pts.length - 1]]) parts.push(new THREE.SphereGeometry(r, 8, 6).translate(p.x, p.y, p.z));
  };
  ring(ROWS - 1, r, [...Array(SEG).keys()], true);                              // the bottom, just above its edge
  let k0 = 0;
  while (k0 < SEG && !(present.has(k0) && !present.has((k0 + SEG - 1) % SEG))) k0++;
  if (present.size === SEG) ring(0, -r, [...Array(SEG).keys()], true);
  else if (k0 < SEG) ring(0, -r, [...Array(present.size + 1).keys()].map(j => k0 + j), false);
  const rim = new THREE.Mesh(mergeGeometries(parts)!, plastic(trim)); rim.castShadow = true;
  walls.add(rim);
  for (const x of parts) x.dispose();
  return walls;
}

/**
 * The coaster end station's screen along the far side of its tray: still clear, lighter, with a round rail in the track's
 * color along its top on the outside (the side its corners' winding faces, away from the tray).
 */
function screen(e: MeshData, g: THREE.BufferGeometry, trim: number): THREE.Mesh {
  const walls = new THREE.Mesh(smooth(g), clear(0xe8f6ff, 0.22, true));
  walls.castShadow = true;
  const v = e.verts, P = (i: number) => new THREE.Vector3(v[3 * i], v[3 * i + 1], v[3 * i + 2]);
  const a = P(3), b = P(2), n = P(1).sub(P(0)).cross(P(2).sub(P(0))).setY(0), len = a.distanceTo(b), r = 0.05;
  if (n.lengthSq() < 1e-8 || len < 1e-3) return walls;
  n.normalize();
  const cap = new THREE.CapsuleGeometry(r, len, 2, 8);
  cap.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  cap.translate((a.x + b.x) / 2 + n.x * r, (a.y + b.y) / 2, (a.z + b.z) / 2 + n.z * r);
  const rail = new THREE.Mesh(cap, plastic(trim)); rail.castShadow = true;
  walls.add(rail);
  return walls;
}

/** The feeder's fixed floor: the same sloping slab, opaque cream plastic with flat faces, beside the steel trapdoor. */
function feederFloor(g: THREE.BufferGeometry): THREE.Mesh {
  const flat = g.toNonIndexed(); flat.computeVertexNormals();
  return shadowed(new THREE.Mesh(flat, plastic(CREAM)));
}

/**
 * The lazy Susan's fence (core/pieces.ts revolve(): 32 columns of a top and a bottom point, a gap facing on along the
 * track): still clear (marbles ride the table behind it), lighter and smooth, with a round rail in the track's color
 * along its top, outside it and only where the fence is.
 */
function fence(e: MeshData, g: THREE.BufferGeometry, trim: number): THREE.Mesh {
  const SEG = 32, v = e.verts, P = (i: number) => new THREE.Vector3(v[3 * i], v[3 * i + 1], v[3 * i + 2]);
  const walls = new THREE.Mesh(smooth(g), clear(0xe8f6ff, 0.22, true));
  walls.castShadow = true;
  if (v.length !== 3 * 2 * SEG) return walls;
  const mid = new THREE.Vector3();
  for (let k = 0; k < SEG; k++) mid.add(P(2 * k));
  mid.divideScalar(SEG);
  const present = new Set<number>();
  for (let f = 0; f < e.idx.length; f += 6) present.add(Math.floor(e.idx[f] / 2));
  let k0 = 0;
  while (k0 < SEG && !(present.has(k0) && !present.has((k0 + SEG - 1) % SEG))) k0++;
  if (k0 === SEG) k0 = 0;
  const r = 0.055, parts: THREE.BufferGeometry[] = [], pts: THREE.Vector3[] = [];
  for (let k = k0; k <= k0 + present.size; k++) {
    const p = P(2 * (k % SEG)), out = p.clone().sub(mid).setY(0).normalize();
    pts.push(p.addScaledVector(out, r).setY(p.y - r * 0.3));
  }
  parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 2 * present.size, r, 8));
  for (const p of [pts[0], pts[pts.length - 1]]) parts.push(new THREE.SphereGeometry(r, 8, 6).translate(p.x, p.y, p.z));
  const rail = new THREE.Mesh(mergeGeometries(parts)!, plastic(trim)); rail.castShadow = true;
  walls.add(rail);
  for (const x of parts) x.dispose();
  return walls;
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
  const lip = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tops, true), 72, lipR, 8, true), plastic(paint)); lip.castShadow = true;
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
