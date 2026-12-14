import * as THREE from 'three';
import type { Run } from './core/run';
import { RAIL, Track, layTracks } from './core/rails';
import { Trains, TRAIN, VehiclePose } from './core/machines';
import { PAINTS } from './core/constants';

const INK = 0x1b2238;
const mat = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...extra });

/** Heading and right-hand side of a track at point i, in plan. */
function frame(t: Track, i: number) {
  const n = t.pts.length / 3, a = t.closed ? (i - 1 + n) % n : Math.max(0, i - 1), b = t.closed ? (i + 1) % n : Math.min(n - 1, i + 1);
  let tx = t.pts[3 * b] - t.pts[3 * a], tz = t.pts[3 * b + 2] - t.pts[3 * a + 2];
  const m = Math.hypot(tx, tz) || 1; tx /= m; tz /= m;
  return { tx, tz, rx: -tz, rz: tx };
}

/**
 * Everything drawn for the railways in a run: a deck under each track in the piece's paint (also
 * what a tap hits), ties, two steel rails, and piers down to the ground.
 */
export function buildRails(run: Run, postBlocked: (x: number, z: number, below: number) => boolean): { group: THREE.Group; decks: { mesh: THREE.Mesh; pieceOf: Uint16Array }[] } {
  const group = new THREE.Group(), decks: { mesh: THREE.Mesh; pieceOf: Uint16Array }[] = [];
  const dummy = new THREE.Object3D(), ties: THREE.Matrix4[] = [], bars: THREE.Matrix4[] = [], piers: THREE.Matrix4[] = [], col = new THREE.Color();
  for (const line of run.lines) {
    for (const t of layTracks(line).tracks) {
      const n = t.pts.length / 3, seg = t.closed ? n : n - 1;
      // The deck: a flat strip under the ties, colored by piece.
      const pos: number[] = [], colors: number[] = [], idx: number[] = [], pieceOf: number[] = [];
      const W = RAIL.gauge / 2 + 0.3, Y = -RAIL.base + 0.02;
      for (let i = 0; i < n; i++) {
        const f = frame(t, i), x = t.pts[3 * i], y = t.pts[3 * i + 1] + Y, z = t.pts[3 * i + 2];
        pos.push(x - f.rx * W, y, z - f.rz * W, x + f.rx * W, y, z + f.rz * W);
        col.setHex(run.colorOf(t.piece[i]));
        colors.push(col.r, col.g, col.b, col.r, col.g, col.b);
        pieceOf.push(t.piece[i], t.piece[i]);
      }
      for (let i = 0; i < seg; i++) { const a = 2 * i, b = 2 * ((i + 1) % n); idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      g.setIndex(idx); g.computeVertexNormals();
      const deck = new THREE.Mesh(g, mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide }));
      deck.receiveShadow = true; deck.castShadow = true;
      group.add(deck); decks.push({ mesh: deck, pieceOf: Uint16Array.from(pieceOf) });
      // Ties every so often, and the rails as short straight bars from point to point.
      let since = 0;
      for (let i = 0; i < seg; i++) {
        const j = (i + 1) % n, a = new THREE.Vector3(t.pts[3 * i], t.pts[3 * i + 1], t.pts[3 * i + 2]), b = new THREE.Vector3(t.pts[3 * j], t.pts[3 * j + 1], t.pts[3 * j + 2]);
        const len = a.distanceTo(b), f = frame(t, i), yaw = Math.atan2(b.z - a.z, b.x - a.x), pitch = Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z));
        for (const side of [-1, 1]) {
          const o = (side * RAIL.gauge) / 2;
          dummy.position.set((a.x + b.x) / 2 + f.rx * o, (a.y + b.y) / 2 - 0.05, (a.z + b.z) / 2 + f.rz * o);
          dummy.rotation.set(0, -yaw, pitch, 'YZX'); dummy.scale.set(len + 0.01, 1, 1); dummy.updateMatrix(); bars.push(dummy.matrix.clone());
        }
        since += len;
        if (since >= 0.42) {
          since = 0;
          dummy.position.set(a.x, a.y - RAIL.base + 0.12, a.z); dummy.rotation.set(0, -yaw, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); ties.push(dummy.matrix.clone());
        }
        // A pier every couple of units, where nothing built is in the way.
        if (i % 10 === 0) {
          const h = a.y - RAIL.base;
          if (h > 0.25 && !postBlocked(a.x, a.z, h)) { dummy.position.set(a.x, h / 2, a.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, h, 1); dummy.updateMatrix(); piers.push(dummy.matrix.clone()); }
        }
      }
    }
  }
  const instanced = (geo: THREE.BufferGeometry, m: THREE.Material, list: THREE.Matrix4[]) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, m, list.length);
    list.forEach((x, i) => im.setMatrixAt(i, x));
    im.castShadow = true; group.add(im);
  };
  instanced(new THREE.BoxGeometry(0.16, 0.1, RAIL.gauge + 0.34), mat(0x8a5a3c, { roughness: 0.9 }), ties);
  instanced(new THREE.BoxGeometry(1, 0.08, 0.06), mat(0xb8bcc8, { metalness: 0.7, roughness: 0.3 }), bars);
  instanced(new THREE.CylinderGeometry(0.09, 0.11, 1, 10), mat(0xf4f1e8, { roughness: 0.6 }), piers);
  return { group, decks };
}

/** A generic steam engine. Local +X is forward; the origin is on the rails under its middle. */
function engine(color: number): THREE.Group {
  const g = new THREE.Group(), paint = mat(color), black = mat(INK), brass = mat(0xe8c14a, { metalness: 0.6, roughness: 0.35 });
  const L = TRAIN.engine;
  const add = (m: THREE.Mesh) => { m.castShadow = true; g.add(m); return m; };
  add(new THREE.Mesh(new THREE.BoxGeometry(L, 0.12, 0.7), black)).position.y = 0.24;                            // frame
  const boiler = add(new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.8, 20), paint));
  boiler.rotation.z = Math.PI / 2; boiler.position.set(0.2, 0.55, 0);
  const front = add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.06, 20), black));
  front.rotation.z = Math.PI / 2; front.position.set(0.62, 0.55, 0);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.34, 12), black)).position.set(0.45, 0.95, 0);   // funnel
  add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), brass)).position.set(0.12, 0.83, 0);                // dome
  const cab = add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.55, 0.68), paint)); cab.position.set(-0.42, 0.6, 0);
  const roof = add(new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.05, 0.76), black)); roof.position.set(-0.42, 0.9, 0);
  const win = mat(0xcdeeff, { roughness: 0.1 });
  for (const z of [0.345, -0.345]) add(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.01), win)).position.set(-0.42, 0.7, z);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.72), mat(0xff4a3d))).position.set(L / 2, 0.24, 0);    // buffer beam
  for (const x of [0.4, 0, -0.4]) for (const z of [0.3, -0.3]) {
    const w = add(new THREE.Mesh(new THREE.CylinderGeometry(x === 0.4 ? 0.13 : 0.17, x === 0.4 ? 0.13 : 0.17, 0.06, 16), black));
    w.rotation.x = Math.PI / 2; w.position.set(x, x === 0.4 ? 0.13 : 0.17, z);
  }
  for (const z of [0.34, -0.34]) add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.02), mat(0xc9ccd6, { metalness: 0.6 }))).position.set(-0.2, 0.17, z);   // coupling rods
  return g;
}

/** An open car, the same box marbles will ride in. */
function car(color: number): THREE.Group {
  const g = new THREE.Group(), H = TRAIN.hold, paint = mat(color), black = mat(INK);
  const add = (hx: number, hy: number, hz: number, x: number, y: number, z: number, m: THREE.Material) => {
    const part = new THREE.Mesh(new THREE.BoxGeometry(2 * hx, 2 * hy, 2 * hz), m); part.position.set(x, y, z); part.castShadow = true; g.add(part);
  };
  const wy = H.floor + H.wall / 2;
  add(H.halfLen + 0.05, 0.03, H.halfWide + 0.05, 0, H.floor - 0.03, 0, paint);
  add(0.03, H.wall / 2, H.halfWide + 0.05, H.halfLen + 0.03, wy, 0, paint);
  add(0.03, H.wall / 2, H.halfWide + 0.05, -H.halfLen - 0.03, wy, 0, paint);
  add(H.halfLen + 0.05, H.wall / 2, 0.03, 0, wy, H.halfWide + 0.03, paint);
  add(H.halfLen + 0.05, H.wall / 2, 0.03, 0, wy, -H.halfWide - 0.03, paint);
  add(H.halfLen, 0.05, 0.3, 0, H.floor - 0.1, 0, black);
  for (const x of [0.3, -0.3]) for (const z of [0.3, -0.3]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 14), black); w.rotation.x = Math.PI / 2; w.position.set(x, 0.13, z); g.add(w);
  }
  return g;
}

/** The trains on one line, each in its own color, moved to where the physics has them. */
export function trainsView(tr: Trains): { group: THREE.Group; update(): void } {
  const group = new THREE.Group(), parts: { engine: THREE.Group; car: THREE.Group }[] = [];
  for (let k = 0; k < tr.count; k++) {
    const color = PAINTS[(k * 3 + 1) % PAINTS.length], e = engine(color), c = car(color);
    group.add(e, c); parts.push({ engine: e, car: c });
  }
  const put = (o: THREE.Object3D, p: VehiclePose) => { o.position.set(p.x, p.y, p.z); o.rotation.set(0, -p.yaw, p.pitch, 'YZX'); };
  const update = () => { tr.poses().forEach((p, k) => { put(parts[k].engine, p.engine); put(parts[k].car, p.car); }); };
  update();
  return { group, update };
}
