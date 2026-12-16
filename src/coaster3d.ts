import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import type { Run } from './core/run';
import { COASTER, CHUTE, coasterTrack, CoasterTrack } from './core/coaster';
import { Coaster } from './core/machines';

/*
 * The ridden coaster, drawn simply for now (docs/COASTER.md, build step 2): two round rails and a
 * spine under them in the piece's paint (a strong red unless painted), cross ties, and plain white
 * posts down to the ground. The rails lean with the car, so turns show their banking and the loop
 * its twist. Lattice supports, people and sounds come in step 4.
 */

/** Colors used when the player has not painted: rails, and the cars. */
export const COASTER_PAINT = { rails: 0xe8343a, cars: 0x2b6fff };

const mat = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, ...extra });
const WHITE = mat(0xf7f5ef, { roughness: 0.6 });
const RAIL_R = 0.055, SPINE_R = 0.09, SPINE_DOWN = 0.2;

/** A tube along a path of points, each with its own color; its rings lie across the path's tangent, turned with the given up. */
function tube(pts: THREE.Vector3[], ups: THREE.Vector3[], tangents: THREE.Vector3[], radius: number, colors: THREE.Color[], sides = 8): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], right = new THREE.Vector3(), v = new THREE.Vector3();
  pts.forEach((p, i) => {
    right.crossVectors(tangents[i], ups[i]).normalize();
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      v.copy(ups[i]).multiplyScalar(Math.cos(a) * radius).addScaledVector(right, Math.sin(a) * radius).add(p);
      pos.push(v.x, v.y, v.z); col.push(colors[i].r, colors[i].g, colors[i].b);
    }
  });
  for (let i = 0; i + 1 < pts.length; i++) for (let k = 0; k < sides; k++) {
    const a = i * sides + k, b = i * sides + ((k + 1) % sides), c = a + sides, d = b + sides;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Everything drawn for the coaster lines in a run: rails, spine, ties and posts. */
export function buildCoaster(run: Run, postBlocked: (x: number, z: number, below: number) => boolean): THREE.Group {
  const group = new THREE.Group();
  for (const line of run.lines) {
    if (line.kind !== 'coaster') continue;
    const tr = coasterTrack(line.center, line.flags, line.to >= 0);
    drawTrack(group, tr, i => run.colors[line.piece[tr.src[i]]] ?? COASTER_PAINT.rails, postBlocked);
  }
  return group;
}

function drawTrack(group: THREE.Group, tr: CoasterTrack, paint: (i: number) => number, postBlocked: (x: number, z: number, below: number) => boolean) {
  // The track's points are its heartline (where the marbles ride); the rails run `heart` below it along the car's up.
  const n = tr.n, H = tr.T, U = tr.U, half = COASTER.gauge / 2, P = new Float64Array(3 * n), T = H;
  for (let i = 0; i < n; i++) { const r = tr.railAt(i * tr.ds); P[3 * i] = r.x; P[3 * i + 1] = r.y; P[3 * i + 2] = r.z; }
  const left: THREE.Vector3[] = [], right: THREE.Vector3[] = [], spine: THREE.Vector3[] = [], ups: THREE.Vector3[] = [], tans: THREE.Vector3[] = [], colors: THREE.Color[] = [];
  const r = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const p = new THREE.Vector3(P[3 * i], P[3 * i + 1], P[3 * i + 2]), u = new THREE.Vector3(U[3 * i], U[3 * i + 1], U[3 * i + 2]), t = new THREE.Vector3(T[3 * i], T[3 * i + 1], T[3 * i + 2]);
    r.crossVectors(t, u).normalize();
    left.push(p.clone().addScaledVector(r, -half)); right.push(p.clone().addScaledVector(r, half)); spine.push(p.clone().addScaledVector(u, -SPINE_DOWN));
    ups.push(u); tans.push(t); colors.push(new THREE.Color(paint(i)));
  }
  const material = mat(0xffffff, { vertexColors: true, metalness: 0.25 });
  for (const [path, radius] of [[left, RAIL_R], [right, RAIL_R], [spine, SPINE_R]] as const) {
    const m = new THREE.Mesh(tube(path, ups, tans, radius, colors), material); m.castShadow = true; m.receiveShadow = true; group.add(m);
  }
  // Ties: a bar from rail to rail and a post down to the spine, every so often.
  const dummy = new THREE.Object3D(), ties: THREE.Matrix4[] = [], tieColor: number[] = [], posts: THREE.Matrix4[] = [];
  const basis = new THREE.Matrix4(), every = Math.max(1, Math.round(0.45 / tr.ds));
  for (let i = 0; i < n; i += every) {
    r.crossVectors(tans[i], ups[i]).normalize();
    basis.makeBasis(tans[i], ups[i], r);
    dummy.position.set(P[3 * i], P[3 * i + 1], P[3 * i + 2]).addScaledVector(ups[i], -SPINE_DOWN / 2);
    dummy.quaternion.setFromRotationMatrix(basis); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    ties.push(dummy.matrix.clone()); tieColor.push(paint(i));
  }
  // Posts: plain white columns from under the spine to the ground, wherever the track is the right way up and nothing
  // built lower down (other coaster track included) is in the way.
  let since = 1.2;
  for (let i = 0; i < n; i++) {
    since += tr.ds;
    if (since < 2.0 || U[3 * i + 1] < 0.6) continue;
    const x = P[3 * i] - U[3 * i] * (SPINE_DOWN + SPINE_R), z = P[3 * i + 2] - U[3 * i + 2] * (SPINE_DOWN + SPINE_R), top = P[3 * i + 1] - U[3 * i + 1] * (SPINE_DOWN + SPINE_R);
    if (top < 0.3 || postBlocked(x, z, top)) continue;
    let clear = true;
    for (let j = 0; j < n && clear; j += 2) {
      if (Math.abs(j - i) * tr.ds < 1.5) continue;
      const dx = P[3 * j] - x, dz = P[3 * j + 2] - z;
      if (P[3 * j + 1] < top - 0.2 && dx * dx + dz * dz < 0.7 * 0.7) clear = false;
    }
    if (!clear) continue;
    since = 0;
    dummy.position.set(x, top / 2, z); dummy.quaternion.identity(); dummy.scale.set(1, top, 1); dummy.updateMatrix();
    posts.push(dummy.matrix.clone());
  }
  const tieMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, SPINE_DOWN + 0.04, COASTER.gauge), mat(0xffffff, { metalness: 0.25 }), ties.length);
  const col = new THREE.Color();
  ties.forEach((m, k) => { tieMesh.setMatrixAt(k, m); tieMesh.setColorAt(k, col.setHex(tieColor[k])); });
  tieMesh.castShadow = true; group.add(tieMesh);
  if (posts.length) {
    const postMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.09, 1, 10), WHITE, posts.length);
    posts.forEach((m, k) => postMesh.setMatrixAt(k, m));
    postMesh.castShadow = true; postMesh.receiveShadow = true; group.add(postMesh);
  }
}

/** One car: a seat block in front, an open tub behind it, wheels under each end. Local +X forward, origin on the rails. */
function car(color: number): THREE.Group {
  const g = new THREE.Group(), C = COASTER.car, T = C.tub, th = C.thick, paint = mat(color, { metalness: 0.2, roughness: 0.35 }), dark = mat(0x1b2238), inside = mat(new THREE.Color(color).multiplyScalar(0.6).getHex());
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: THREE.Material) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m); b.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); b.castShadow = true; g.add(b); return b;
  };
  const top = C.floor + C.wall, w = T.halfWide + th;
  box(T.x0 - th, C.seat.x1, C.floor - th, C.floor, -w, w, paint);
  box(T.x0, T.x1, C.floor, C.floor + 0.005, -T.halfWide, T.halfWide, inside);
  // The walls and the seat's cowl: the same solids the physics uses (their tops slope into the tub).
  for (const pts of Coaster.walls()) {
    const v: THREE.Vector3[] = [];
    for (let i = 0; i < pts.length; i += 3) v.push(new THREE.Vector3(pts[i], pts[i + 1], pts[i + 2]));
    const m = new THREE.Mesh(new ConvexGeometry(v), paint); m.castShadow = true; g.add(m);
  }
  // A rounded nose, a white stripe along the top of the tub, and the undercarriage.
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(C.seat.high / 2, C.seat.high / 2, 2 * w, 16, 1, false, 0, Math.PI), paint);
  nose.rotation.x = Math.PI / 2; nose.rotation.y = -Math.PI / 2; nose.position.set(C.seat.x1, C.floor + C.seat.high / 2, 0); nose.scale.set(1, 1, 1); g.add(nose);
  for (const z of [T.halfWide + C.rim, -T.halfWide - C.rim]) box(T.x0 - C.rim, T.x1 + C.rim, top - 0.06, top, z - 0.006, z + 0.006, WHITE);
  box(-C.bogie - 0.12, C.bogie + 0.12, C.floor - th - 0.12, C.floor - th, -0.18, 0.18, dark);
  for (const x of [C.bogie, -C.bogie]) for (const z of [COASTER.gauge / 2, -COASTER.gauge / 2]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 12), dark); wheel.rotation.x = Math.PI / 2; wheel.position.set(x, 0.1, z); g.add(wheel);
  }
  return g;
}

/** One flap of a harness in its own frame (a clear plate with a padded roll along its free edge): the hinge along the origin's x axis, reaching toward the middle of the tub along -z. */
function harness(color: number): THREE.Group {
  const g = new THREE.Group(), C = COASTER.car, B = COASTER.bar, len = Coaster.barLen, x0 = C.tub.x0 + 0.005, x1 = C.tub.x1 - 0.005;
  const pad = mat(0x23262e, { roughness: 0.8 }), arm = mat(color, { metalness: 0.3, roughness: 0.35 });
  const box = (ax: number, bx: number, y0: number, y1: number, z0: number, z1: number, m: THREE.Material) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(bx - ax, y1 - y0, z1 - z0), m); b.position.set((ax + bx) / 2, (y0 + y1) / 2, (z0 + z1) / 2); b.castShadow = true; g.add(b);
  };
  box(x0, x1, 0, B.thick, -len, 0, mat(0xcfeaff, { transparent: true, opacity: 0.35 }));   // the flap: clear, so the riders show
  for (const x of [x0, x1]) box(x - 0.04, x + 0.04, B.thick, B.thick + 0.05, -len, 0.04, arm);   // an arm along each end
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, x1 - x0, 12), pad);
  roll.rotation.z = Math.PI / 2; roll.position.set(0, B.thick, -len + 0.05); g.add(roll);       // a padded roll along its free edge
  return g;
}

/** The coaster's train and its station gate, moved to where the physics has them. */
export function coasterView(m: Coaster, color: number): { group: THREE.Group; update(clock?: number): void } {
  const group = new THREE.Group(), cars = [car(color), car(color)];
  group.add(...cars);
  // The gate: a red plate across the end of the marble track in, under a housing. Shut in this step.
  const g = m.spec.gate, ux = Math.cos(m.spec.yaw), uz = Math.sin(m.spec.yaw);
  const gate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.2, 0.9), mat(0xc0392b)); gate.rotation.y = -m.spec.yaw; gate.position.set(g.x + ux * 0.05, g.y, g.z + uz * 0.05); group.add(gate);
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 1.0), mat(0x3a3f4a)); housing.position.set(g.x + ux * 0.05, g.y + 0.95, g.z + uz * 0.05); housing.rotation.y = -m.spec.yaw; group.add(housing);
  // The harness on each car: two padded flaps that meet over the tub, drawn simply (step 4 dresses them).
  const bars = [0, 1, 2, 3].map(() => harness(color));
  group.add(...bars);
  // The chute's door: a clear plate under the chute's rim that slides out sideways.
  const D = Coaster.DOOR, c = m.spec.chute, door = new THREE.Mesh(new THREE.CylinderGeometry(CHUTE.r - 0.02, CHUTE.r - 0.02, D.thick, 32), mat(0xcfeaff, { transparent: true, opacity: 0.45 }));
  door.rotation.y = -m.spec.yaw; group.add(door);
  const update = () => {
    const d = m.door * D.slide;
    door.position.set(c.x - Math.sin(m.spec.yaw) * d, c.y - D.below - D.thick / 2, c.z + Math.cos(m.spec.yaw) * d);
    const ps = m.poses();
    ps.forEach((p, k) => { cars[k].position.set(p.x, p.y, p.z); cars[k].quaternion.set(p.q.x, p.q.y, p.q.z, p.q.w); });
    m.barPoses(ps).forEach((p, k) => { bars[k].position.set(p.x, p.y, p.z); bars[k].quaternion.set(p.q.x, p.q.y, p.q.z, p.q.w); });
    gate.position.y = g.y + m.edge + 0.6;
  };
  update();
  return { group, update };
}
