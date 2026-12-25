import * as THREE from 'three';
import { LINE_LOOK, type VehicleGhost } from './tunnels3d';
import type { Run } from './core/run';
import type { Crash } from './machines3d';
import { RAIL, STATION, HOPPER, Track, layTracks } from './core/rails';
import { Trains, TRAIN, SlideGate, VehiclePose } from './core/machines';
import { plastic, paint, chrome, steel, wood, roundedBox, post, lathe, ball, merged, kept, part, type Piece } from './looks';
import { buildSights, animateSights } from './railSights3d';

/*
 * Railways are drawn the traditional way: steel rails on wooden ties on a bed of gray ballast, carried on piers. Paint
 * (only where the player chose a color) goes on the piers under a rail piece, on a station's house walls, and on the
 * line's engines (the first station's color). The fixed parts are drawn as
 * toys with the looks kit (looks.ts): steel rails, varnished ties, cream piers with green caps and feet, and stations
 * of rounded glossy blocks. The trains are toys too: each engine and wagon is one merged shape per material (see `engine`).
 */
const INK = 0x1b2238;
const mat = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });
const BALLAST = mat(0x8d8a84, { roughness: 0.95, side: THREE.DoubleSide }), PIER = 0xece5d3;

/** Heading and right-hand side of a track at point i, in plan. */
function frame(t: Track, i: number) {
  const n = t.pts.length / 3, a = t.closed ? (i - 1 + n) % n : Math.max(0, i - 1), b = t.closed ? (i + 1) % n : Math.min(n - 1, i + 1);
  let tx = t.pts[3 * b] - t.pts[3 * a], tz = t.pts[3 * b + 2] - t.pts[3 * a + 2];
  const m = Math.hypot(tx, tz) || 1; tx /= m; tz /= m;
  return { tx, tz, rx: -tz, rz: tx };
}

/**
 * A station's deck, platform and house, built in the station's frame: +X along the line, +Z to its
 * right, Y=0 at the rails, the origin at the middle of the turnaround loop. The first station's
 * loop apex is behind (-X); the far station's is ahead.
 *
 * Drawn as a toy (looks.ts): rounded blocks in glossy plastic, merged into one shape per color and kept, so a station is a
 * handful of draw calls and is built once for each end of a line, whatever the run.
 */
function station(first: boolean, walls: number | null = null): THREE.Group {
  const g = new THREE.Group();
  for (const [color, parts] of stationParts(first)) g.add(part(merged(`rail-station:${first}:${color}`, () => parts), plastic(color === S_BRICK && walls !== null ? walls : color)));
  g.children.forEach(m => { m.receiveShadow = true; });
  return g;
}

const S_DECK = 0xe6dfcf, S_PLATFORM = 0xd6cfbf, S_EDGE = 0xf4c430, S_BRICK = 0xc4503e, S_CREAM = 0xfbf1d8, S_ROOF = 0x3f5e9c, S_GREEN = 0x3a8a50, S_GLASS = 0x9fd4f0;

/** The station's parts by color, each a rounded block (or the roof's prism) in place. */
function stationParts(first: boolean): Map<number, Piece[]> {
  const out = new Map<number, Piece[]>(), P = STATION.platform, H = STATION.house, flip = first ? 1 : -1;
  const add = (color: number, p: Piece) => { if (!out.has(color)) out.set(color, []); out.get(color)!.push(p); };
  // Small blocks get one segment of rounding (fewer triangles), the big ones two.
  const block = (color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, r = 0.04, turn?: [number, number, number]) =>
    add(color, { geo: roundedBox(sx, sy, sz, r, r >= 0.05 ? 2 : 1), at: [x, y, z], turn });
  const span = (a: number, b: number) => (flip > 0 ? [a, b] : [-b, -a]);
  const [pu0, pu1] = span(P.u0, P.u1), [hu0, hu1] = span(H.u0, H.u1), apex = -flip * RAIL.turn;
  // A deck under the loop and the platform.
  const du0 = Math.min(pu0, apex - 0.7), du1 = Math.max(pu1, apex + 0.7), dz0 = H.v1, dz1 = RAIL.turn + 0.7;
  block(S_DECK, (du0 + du1) / 2, -RAIL.base - 0.12, (dz0 + dz1) / 2, du1 - du0, 0.2, dz1 - dz0, 0.07);
  // The platform, with a yellow safety edge.
  block(S_PLATFORM, (pu0 + pu1) / 2, (P.top - RAIL.base) / 2, (P.v0 + P.v1) / 2, pu1 - pu0, P.top + RAIL.base, P.v0 - P.v1, 0.05);
  block(S_EDGE, (pu0 + pu1) / 2, P.top + 0.01, P.v0 - 0.07, pu1 - pu0 - 0.06, 0.03, 0.1, 0.012);
  // The house: red walls with cream trim, windows and a door onto the platform, a pitched roof, a chimney and a clock.
  const hx = (hu0 + hu1) / 2, hz = (H.v0 + H.v1) / 2, w = hu1 - hu0, d = H.v0 - H.v1, top = P.top + H.walls;
  block(S_BRICK, hx, P.top + H.walls / 2, hz, w, H.walls, d, 0.06);
  block(S_CREAM, hx, top - 0.05, hz, w + 0.06, 0.12, d + 0.06, 0.04);
  block(S_GREEN, hx, P.top + 0.37, H.v0 + 0.01, 0.4, 0.72, 0.05, 0.02);
  block(S_EDGE, hx + 0.12, P.top + 0.36, H.v0 + 0.04, 0.05, 0.05, 0.03, 0.02);                    // the door's knob
  for (const x of [hu0 + 0.55, hu1 - 0.55]) { block(S_CREAM, x, P.top + 0.62, H.v0 + 0.01, 0.5, 0.48, 0.04, 0.03); block(S_GLASS, x, P.top + 0.62, H.v0 + 0.03, 0.38, 0.36, 0.02, 0.01); }
  const roof = new THREE.Shape(); roof.moveTo(-d / 2 - 0.25, 0); roof.lineTo(d / 2 + 0.25, 0); roof.lineTo(0, 0.6); roof.closePath();
  const rg = new THREE.ExtrudeGeometry(roof, { depth: w + 0.4, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 });
  rg.translate(0, 0.04, -(w + 0.4) / 2); rg.rotateY(Math.PI / 2);
  add(S_ROOF, { geo: rg, at: [hx, top, hz] });
  block(S_BRICK, hu1 - 0.5, top + 0.55, hz - 0.2, 0.22, 0.5, 0.22, 0.04);
  block(S_CREAM, hu1 - 0.5, top + 0.82, hz - 0.2, 0.28, 0.06, 0.28, 0.02);
  add(S_CREAM, { geo: post(0.19, 0.05, 24), at: [hx, top + 0.24, H.v0 + 0.13], turn: [Math.PI / 2, 0, 0] });   // the clock's rim
  add(0xffffff, { geo: post(0.16, 0.04, 24), at: [hx, top + 0.24, H.v0 + 0.15], turn: [Math.PI / 2, 0, 0] });
  for (const [len, ang] of [[0.1, 0.6], [0.13, -2.2]] as const) block(INK, hx - Math.sin(ang) * len / 2, top + 0.24 + Math.cos(ang) * len / 2, H.v0 + 0.18, 0.025, len, 0.015, 0.006, [0, 0, ang]);
  // A canopy over the platform, on two posts.
  for (const x of [pu0 + 0.4, pu1 - 0.4]) block(S_GREEN, x, P.top + 0.65, P.v0 - 0.3, 0.09, 1.3, 0.09, 0.03);
  block(S_GREEN, (pu0 + pu1) / 2, P.top + 1.32, (P.v0 + P.v1) / 2 - 0.05, pu1 - pu0 - 0.4, 0.07, P.v0 - P.v1 + 0.2, 0.03);
  return out;
}

/** A pier: a square post with rounded upright edges, 1 tall, standing on its middle (stretched to length when placed). */
const pierShape = () => kept('rail-pier', () => {
  const s = new THREE.Shape(), h = 0.16, r = 0.05;
  s.moveTo(-h + r, -h); s.lineTo(h - r, -h); s.quadraticCurveTo(h, -h, h, -h + r); s.lineTo(h, h - r); s.quadraticCurveTo(h, h, h - r, h);
  s.lineTo(-h + r, h); s.quadraticCurveTo(-h, h, -h, h - r); s.lineTo(-h, -h + r); s.quadraticCurveTo(-h, -h, -h + r, -h);
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 3 });
  g.translate(0, 0, -0.5); g.rotateX(Math.PI / 2);
  return g;
});

/** What to draw of the lines after a disaster: which pieces, and (for a copy to topple) the piers and supports apart, each as its own. */
export interface LinePart { has: (piece: number) => boolean; piers?: THREE.Object3D[] }

/**
 * Everything drawn for the railways in a run: ballast, ties and rails along each track, concrete
 * piers down to the ground, and the stations. With `only`, just those pieces' stretches of it.
 */
export function buildRails(run: Run, postBlocked: (x: number, z: number, below: number) => boolean, ground: (x: number, z: number) => number = () => 0, only: LinePart = { has: () => true }): { group: THREE.Group } {
  const group = new THREE.Group(), has = only.has;
  const dummy = new THREE.Object3D(), ties: THREE.Matrix4[] = [], bars: THREE.Matrix4[] = [], piers: THREE.Matrix4[] = [], tints: number[] = [];
  for (const line of run.lines) {
    if (line.kind !== 'rail') continue;                       // the coaster is drawn in coaster3d.ts
    for (const t of layTracks(line).tracks) {
      const n = t.pts.length / 3, seg = t.closed ? n : n - 1;
      // The ballast: a flat strip with sloping shoulders, under the ties.
      const pos: number[] = [], idx: number[] = [];
      const W = RAIL.gauge / 2 + 0.3, S = W + 0.14, Y = -RAIL.base + 0.06;
      for (let i = 0; i < n; i++) {
        const f = frame(t, i), x = t.pts[3 * i], y = t.pts[3 * i + 1] + Y, z = t.pts[3 * i + 2];
        pos.push(x - f.rx * S, y - 0.12, z - f.rz * S, x - f.rx * W, y, z - f.rz * W, x + f.rx * W, y, z + f.rz * W, x + f.rx * S, y - 0.12, z + f.rz * S);
      }
      for (let i = 0; i < seg; i++) { if (!has(t.piece[i])) continue; const a = 4 * i, b = 4 * ((i + 1) % n); for (let k = 0; k < 3; k++) idx.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      if (idx.length) { const bed = new THREE.Mesh(g, BALLAST); bed.receiveShadow = true; bed.userData.gravel = true; group.add(bed); }
      // Ties every so often, the rails as short straight bars from point to point, and a pier every couple of units.
      let since = 0, sincePier = 1.5;
      for (let i = 0; i < seg; i++) {
        const j = (i + 1) % n, a = new THREE.Vector3(t.pts[3 * i], t.pts[3 * i + 1], t.pts[3 * i + 2]), b = new THREE.Vector3(t.pts[3 * j], t.pts[3 * j + 1], t.pts[3 * j + 2]);
        const len = a.distanceTo(b), f = frame(t, i), yaw = Math.atan2(b.z - a.z, b.x - a.x), pitch = Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z));
        for (const side of [-1, 1]) {
          const o = (side * RAIL.gauge) / 2;
          dummy.position.set((a.x + b.x) / 2 + f.rx * o, (a.y + b.y) / 2 - 0.05, (a.z + b.z) / 2 + f.rz * o);
          dummy.rotation.set(0, -yaw, pitch, 'YZX'); dummy.scale.set(len + 0.01, 1, 1); dummy.updateMatrix(); if (has(t.piece[i])) bars.push(dummy.matrix.clone());
        }
        since += len; sincePier += len;
        if (since >= 0.34) {
          since = 0;
          dummy.position.set(a.x, a.y - 0.16, a.z); dummy.rotation.set(0, -yaw, pitch, 'YZX'); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); if (has(t.piece[i])) ties.push(dummy.matrix.clone());
        }
        const h = a.y - RAIL.base - 0.12, foot = ground(a.x, a.z);
        if (sincePier >= 2.2 && h - foot > 0.25 && !postBlocked(a.x, a.z, h)) {
          sincePier = 0;
          dummy.position.set(a.x, (h + foot) / 2, a.z); dummy.rotation.set(0, -yaw, 0); dummy.scale.set(1, h - foot, 1); dummy.updateMatrix(); if (has(t.piece[i])) { piers.push(dummy.matrix.clone()); tints.push(run.colors[t.piece[i]] ?? PIER); }
        }
      }
    }
    // The stations, in their own frames at the two ends of the line, each on a few piers.
    const c = line.center, k = c.length / 3;
    const stand = (first: boolean, i: number, j: number) => {
      if (!has(first ? line.from : line.to)) return;
      const g = station(first, run.colors[first ? line.from : line.to] ?? null);
      g.userData.piece = first ? line.from : line.to;                  // for the chosen piece's outline
      g.position.set(c[3 * i], c[3 * i + 1], c[3 * i + 2]);
      g.rotation.y = -Math.atan2(c[3 * j + 2] - c[3 * i + 2], c[3 * j] - c[3 * i]) + (first ? 0 : Math.PI);
      group.add(g);
      const h = c[3 * i + 1] - RAIL.base - 0.22, flip = first ? 1 : -1;
      for (const [du, dv] of [[-1.4, -3.9], [1.8, -3.9], [-1.4, 1.6], [1.8, 1.6], [0.2, -1.2]]) {
        const p = new THREE.Vector3(du * flip, 0, dv).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rotation.y).add(g.position), foot = ground(p.x, p.z);
        if (h - foot <= 0.3) continue;
        dummy.position.set(p.x, (h + foot) / 2, p.z); dummy.rotation.set(0, g.rotation.y, 0); dummy.scale.set(1, h - foot, 1); dummy.updateMatrix(); piers.push(dummy.matrix.clone()); tints.push(PIER);
      }
    };
    if (k > 1) stand(true, 0, 1);
    if (line.to >= 0 && k > 1) stand(false, k - 1, k - 2);     // heading from its end back along the line, turned round
    buildSights(run, line, group, ground, has, !only.piers);                     // crossings, signals and the like (railSights3d.ts)
  }
  const at = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const instanced = (geo: THREE.BufferGeometry, m: THREE.Material, list: THREE.Matrix4[], colors?: number[]) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, m, list.length), c = new THREE.Color();
    list.forEach((x, i) => im.setMatrixAt(i, x));
    if (colors?.some(k => k !== PIER)) colors.forEach((k, i) => im.setColorAt(i, c.setHex(k)));
    im.castShadow = true; im.receiveShadow = true; group.add(im);
  };
  instanced(kept('rail-tie', () => new THREE.BoxGeometry(0.14, 0.09, RAIL.gauge + 0.36)), wood(0x8b5e3c), ties);   // plain boxes: there are hundreds
  instanced(kept('rail-bar', () => new THREE.BoxGeometry(1, 0.08, 0.06)), steel(), bars);
  // Piers: cream posts with rounded edges, a green cap under the deck or ballast and a green foot on the ground, each
  // inside the post's own length.
  if (only.piers) {
    for (const [i, m] of piers.entries()) {
      m.decompose(at, turn, size);
      const g = new THREE.Group(), p = part(pierShape(), plastic(tints[i])); p.scale.y = size.y; g.add(p);
      for (const s of [1, -1]) { const cap = part(roundedBox(0.42, 0.09, 0.42, 0.03, 1), plastic(S_GREEN)); cap.position.y = s * (size.y / 2 - 0.045); g.add(cap); }
      g.position.copy(at); g.quaternion.copy(turn); only.piers.push(g);
    }
    return { group };
  }
  instanced(pierShape(), plastic(0xffffff), piers, tints);   // white, tinted per pier (cream unless painted)
  const ends = (top: boolean) => piers.map(m => {
    m.decompose(at, turn, size);
    return new THREE.Matrix4().compose(at.clone().setY(at.y + (top ? 1 : -1) * (size.y / 2 - 0.045)), turn, one);
  });
  const slab = roundedBox(0.42, 0.09, 0.42, 0.03, 1);
  instanced(slab, plastic(S_GREEN), [...ends(true), ...ends(false)]);
  return { group };
}

/** Traditional colors for engines, so trains on one line differ a little: black, green, maroon, blue. */
const LIVERY = [0x23262d, 0x2e6b3f, 0x7b2632, 0x2b4f86];

/** A wagon's long sides: a low plank and a top rail, this high, with a gap between where the riders show. */
const SIDE_LOW = 0.15, SIDE_RAIL = 0.1;

/** Each vehicle's parts that share a material, merged into one shape (one draw call), the same shape for every engine or wagon. */
const ACROSS: [number, number, number] = [0, 0, Math.PI / 2], SIDE: [number, number, number] = [Math.PI / 2, 0, 0];
const LAMP = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0x8a7330, roughness: 0.2 });
LAMP.userData.keep = true;
function vehicle(parts: [string, THREE.Material][]): THREE.Group {
  const g = new THREE.Group();
  // Small trim (brass, glass, rods, lamp) casts no shadow: a shadow draw each for a few pixels of shadow.
  for (const [key, m] of parts) { const o = part(SHAPES[key](), m); o.castShadow = !TRIM.has(key); g.add(o); }
  return g;
}
const L = TRAIN.engine, H = TRAIN.hold, TRIM = new Set(['brass', 'glass', 'rods', 'lamp']);
const SHAPES: Record<string, () => THREE.BufferGeometry> = {
  // The engine. Local +X is forward; the origin is on the rails under its middle. Nothing reaches above 1.1, below the loading chute.
  body: () => merged('engine-body', () => [
    { geo: lathe([[0, -0.39], [0.235, -0.39], [0.26, -0.37], [0.26, 0.37], [0.235, 0.39], [0, 0.39]], 28), at: [0.2, 0.58, 0], turn: ACROSS },    // boiler
    ...[0.3, -0.3].map((z): Piece => ({ geo: roundedBox(0.62, 0.32, 0.14, 0.045, 2), at: [0.18, 0.47, z] })),                                   // side tanks
    { geo: roundedBox(0.46, 0.62, 0.72, 0.05, 2), at: [-0.4, 0.63, 0] },                                                                       // cab
  ]),
  black: () => merged('engine-black', () => [
    { geo: roundedBox(L, 0.1, 0.74, 0.035, 2), at: [0, 0.27, 0] },                                                                            // running board
    { geo: lathe([[0, -0.08], [0.25, -0.08], [0.27, -0.06], [0.27, 0.06], [0.25, 0.08], [0, 0.08]], 28), at: [0.6, 0.58, 0], turn: ACROSS }, // smokebox
    { geo: lathe([[0, 0.04], [0.2, 0.0], [0.2, -0.015], [0, -0.015]], 24), at: [0.68, 0.58, 0], turn: [0, 0, -Math.PI / 2] },              // its door, a little domed
    { geo: lathe([[0, 0.83], [0.075, 0.83], [0.08, 0.98], [0.11, 1.05], [0.115, 1.1], [0.07, 1.1], [0, 1.08]], 20), at: [0.54, 0, 0] },     // chimney, flared
    { geo: roundedBox(0.58, 0.06, 0.8, 0.025, 2), at: [-0.4, 0.97, 0] },                                                                       // cab roof
    ...[0.31, -0.31].map((z): Piece => ({ geo: lathe([[0, -0.13], [0.07, -0.13], [0.08, -0.11], [0.08, 0.11], [0.07, 0.13], [0, 0.13]], 16), at: [0.45, 0.3, z], turn: ACROSS })),   // cylinders
    ...[0.32, -0.02, -0.36].flatMap(x => [0.31, -0.31].map((z): Piece => ({ geo: post(0.05, 0.06, 10), at: [x, 0.16, z * 1.04], turn: SIDE }))),   // wheel hubs
  ]),
  red: () => merged('engine-red', () => {
    const pilot = new THREE.Shape(); pilot.moveTo(0, 0.2); pilot.lineTo(0.18, 0.04); pilot.lineTo(0, 0.04); pilot.closePath();
    const pg = new THREE.ExtrudeGeometry(pilot, { depth: 0.6, bevelEnabled: false }); pg.translate(0, 0, -0.3);
    return [
      { geo: roundedBox(0.06, 0.13, 0.76, 0.02, 1), at: [L / 2, 0.24, 0] }, { geo: roundedBox(0.06, 0.13, 0.76, 0.02, 1), at: [-L / 2, 0.24, 0] },   // buffer beams
      { geo: pg, at: [L / 2 + 0.03, 0, 0] },                                                                                                 // cowcatcher
      ...[0.32, -0.02, -0.36].flatMap(x => [0.31, -0.31].map((z): Piece => ({ geo: lathe([[0, -0.025], [0.15, -0.025], [0.16, -0.012], [0.16, 0.012], [0.15, 0.025], [0, 0.025]], 16), at: [x, 0.16, z], turn: SIDE }))),   // wheels
    ];
  }),
  brass: () => merged('engine-brass', () => [
    { geo: lathe([[0.125, 0.79], [0.11, 0.83], [0.1, 0.88], [0.07, 0.915], [0, 0.93]], 20), at: [0.18, 0, 0] },                              // dome
    { geo: ball(0.045, 12), at: [0.715, 0.58, 0] },                                                                                         // door handle
    ...[0.02, 0.4].map((x): Piece => ({ geo: post(0.267, 0.03, 28), at: [x, 0.58, 0], turn: ACROSS })),                                    // boiler bands
    { geo: lathe([[0, 0], [0.025, 0], [0.025, 0.06], [0.04, 0.1], [0, 0.1]], 12), at: [-0.14, 0.84, 0] },                                 // whistle, on the cab front
    { geo: lathe([[0, -0.03], [0.07, -0.03], [0.075, 0.02], [0, 0.02]], 16), at: [L / 2 + 0.02, 0.42, 0], turn: [0, 0, -Math.PI / 2] },  // lamp's rim
  ]),
  glass: () => merged('engine-glass', () => [0.36, -0.36].map((z): Piece => ({ geo: roundedBox(0.2, 0.2, 0.02, 0.008, 1), at: [-0.38, 0.76, z] }))),   // cab windows
  rods: () => merged('engine-rods', () => [0.345, -0.345].map((z): Piece => ({ geo: new THREE.BoxGeometry(0.72, 0.035, 0.02), at: [-0.02, 0.12, z] }))),   // coupling rods
  lamp: () => kept('engine-lamp', () => new THREE.CylinderGeometry(0.055, 0.055, 0.02, 16).rotateZ(Math.PI / 2).translate(L / 2 + 0.05, 0.42, 0)),
  // The open wagon: the same box marbles ride in. Planks with rounded edges (no bigger than the old boxes), black irons.
  wood: () => merged('wagon-wood', () => {
    const ey = H.floor + H.end / 2;
    return [
      { geo: roundedBox(2 * H.halfLen + 0.1, 0.06, 2 * H.halfWide + 0.1, 0.02, 2), at: [0, H.floor - 0.03, 0] },
      ...[1, -1].map((x): Piece => ({ geo: roundedBox(0.06, H.end, 2 * H.halfWide + 0.1, 0.02, 2), at: [x * (H.halfLen + 0.03), ey, 0] })),
      // The long sides are a low plank and a top rail with a gap between, so the marbles riding inside show from the
      // side (the physics' wall is still whole: nothing falls out through the gap).
      ...[1, -1].flatMap((z): Piece[] => [
        { geo: roundedBox(2 * H.halfLen + 0.1, SIDE_LOW, 0.06, 0.02, 2), at: [0, H.floor + SIDE_LOW / 2, z * (H.halfWide + 0.03)] },
        { geo: roundedBox(2 * H.halfLen + 0.1, SIDE_RAIL, 0.06, 0.02, 2), at: [0, H.floor + H.wall - SIDE_RAIL / 2, z * (H.halfWide + 0.03)] },
      ]),
    ];
  }),
  iron: () => merged('wagon-iron', () => {
    const wy = H.floor + H.wall / 2;
    return [
      ...[1, -1].map((z): Piece => ({ geo: new THREE.BoxGeometry(2 * H.halfLen + 0.12, 0.016, 0.01), at: [0, H.floor + SIDE_LOW / 2, z * (H.halfWide + 0.065)] })),   // plank lines
      ...[H.halfLen, 0, -H.halfLen].flatMap(x => [1, -1].map((z): Piece => ({ geo: new THREE.BoxGeometry(0.05, H.wall + 0.02, 0.02), at: [x * 0.97, wy, z * (H.halfWide + 0.07)] }))),   // straps
      { geo: roundedBox(2 * H.halfLen + 0.2, 0.1, 0.6, 0.03, 2), at: [0, H.floor - 0.11, 0] },                                                 // frame
      ...[H.halfLen - 0.2, -H.halfLen + 0.2].flatMap(x => [0.31, -0.31].map((z): Piece => ({ geo: lathe([[0, -0.025], [0.12, -0.025], [0.13, -0.012], [0.13, 0.012], [0.12, 0.025], [0, 0.025]], 14), at: [x, 0.13, z], turn: SIDE }))),   // wheels
    ];
  }),
};

/**
 * A small tank engine, drawn as a toy: a glossy painted boiler, tanks and cab with rounded edges, black smokebox, flared
 * chimney and roof, red wheels and buffer beams, a brass dome, bands and whistle, steel rods and a lamp. Everything on it
 * moves together, so each material is one shape: seven draws (it was about thirty meshes).
 */
function engine(livery: number): THREE.Group {
  return vehicle([['body', paint(livery)], ['black', paint(0x1b1d22)], ['red', plastic(0xc8352a)], ['brass', chrome(0xe9c15a)], ['glass', plastic(0xa9dcf5)], ['rods', steel()], ['lamp', LAMP]]);
}

/** An open wagon of varnished planks on a black frame: two draws (it was twenty-two meshes). */
function wagon(tint: number): THREE.Group {
  return vehicle([['wood', wood(new THREE.Color(tint).multiplyScalar(1.3).getHex())], ['iron', paint(0x1b1d22)]]);      // the grain darkens it
}

/** The trains on one line, and the loading gate, moved to where the physics has them. */
export function trainsView(tr: Trains, livery = -1): { group: THREE.Group; update(clock?: number): void; vehicles: VehicleGhost[]; crashes(): Crash[] } {
  const group = new THREE.Group(), stand = new THREE.Group(), parts: { engine: THREE.Group; car: THREE.Group }[] = [];
  for (let k = 0; k < tr.count; k++) {
    const e = engine(livery >= 0 ? livery : LIVERY[k % LIVERY.length]), c = wagon(k % 2 ? 0x7d5a3c : 0x8b4a32);
    group.add(e, c); parts.push({ engine: e, car: c });
  }
  // The gate: a red plate across the end of the queue tube that slides up into a housing to let marbles go.
  const l = tr.spec.loader, ux = Math.cos(l.yaw), uz = Math.sin(l.yaw);
  const gate = part(roundedBox(0.08, 0.9, 0.9, 0.03, 2), plastic(0xc8352a)); gate.rotation.y = -l.yaw; gate.castShadow = false; stand.add(gate); group.add(stand); stand.visible = tr.station;
  const housing = part(roundedBox(0.16, 0.5, 1.0, 0.05, 2), paint(0x3a3f4a)); housing.castShadow = false; housing.position.set(l.gate.x + ux * 0.05, l.gate.y + 0.95, l.gate.z + uz * 0.05); housing.rotation.y = -l.yaw; stand.add(housing);
  // The chute's door: a clear disc partway down the chute that slides out sideways.
  const D = TRAIN.door, door = new THREE.Mesh(new THREE.CylinderGeometry(HOPPER.r - 0.02, HOPPER.r - 0.02, D.thick, 24), new THREE.MeshStandardMaterial({ color: 0xcfeaff, transparent: true, opacity: 0.45 }));
  stand.add(door);
  // Steam: a puff from the chimney with every chuff, and lazy ones while a train stands at a station, only while the line is busy.
  const puffs: { mesh: THREE.Mesh; age: number; drift: THREE.Vector3 }[] = [], PUFF = 1.6, seen: number[] = [];
  const puffGeo = new THREE.SphereGeometry(0.22, 10, 8);
  for (let i = 0; i < 48; i++) {
    const mesh = new THREE.Mesh(puffGeo, new THREE.MeshStandardMaterial({ color: 0xf4f6fa, roughness: 1, transparent: true, opacity: 0, depthWrite: false }));
    // Close to the eye (the ride view goes through its own train's steam) it thins out, so it never hides the way ahead.
    mesh.onBeforeRender = (_r, _s, cam) => {
      const e = cam.matrixWorld.elements, p = mesh.position, u = Math.min(1, Math.max(0, (Math.hypot(e[12] - p.x, e[13] - p.y, e[14] - p.z) - 1.5) / 4));
      mesh.material.opacity = (mesh.userData.steam as number) * u * u * (3 - 2 * u);
    };
    mesh.visible = false; group.add(mesh); puffs.push({ mesh, age: PUFF, drift: new THREE.Vector3() });
  }
  let next = 0, lastClock = 0;
  const chimney = new THREE.Vector3();
  const puff = (k: number, strength: number) => {
    const p = puffs[next]; next = (next + 1) % puffs.length;
    chimney.set(0.54, 1.12, 0).applyQuaternion(parts[k].engine.quaternion).add(parts[k].engine.position);
    p.mesh.position.copy(chimney); p.age = 0; p.mesh.visible = true; p.mesh.scale.setScalar(0.6 + 0.4 * strength);
    p.drift.set((Math.random() - 0.5) * 0.25, 0.7 + 0.5 * strength, (Math.random() - 0.5) * 0.25);
  };
  const put = (o: THREE.Object3D, p: VehiclePose) => { o.position.set(p.x, p.y, p.z); o.quaternion.set(p.q.x, p.q.y, p.q.z, p.q.w); };
  const update = (clock = 0) => {
    const dt = Math.min(0.1, Math.max(0, clock - lastClock)); lastClock = clock;
    tr.poses().forEach((p, k) => { put(parts[k].engine, p.engine); put(parts[k].car, p.car); parts[k].engine.visible = !tr.wreck.smashed.has(2 * k); parts[k].car.visible = !tr.wreck.smashed.has(2 * k + 1); });
    for (let k = 0; k < tr.count; k++) {
      const n = tr.puffs[k] ?? 0;
      if (seen[k] === undefined) seen[k] = n;
      if (n !== seen[k]) { seen[k] = n; puff(k, 1); }
      else if (tr.active && !tr.wreck.has(2 * k) && tr.carAt(k).stopped && Math.random() < dt * 1.5) puff(k, 0.3);
    }
    for (const p of puffs) {
      if (p.age >= PUFF) { p.mesh.visible = false; continue; }
      p.age += dt;
      const u = p.age / PUFF;
      p.mesh.position.addScaledVector(p.drift, dt);
      p.mesh.scale.multiplyScalar(1 + dt * 1.6);
      p.mesh.userData.steam = 0.85 * (1 - u) * Math.min(1, u * 8);
    }
    // The line's crossings, signals and the like, from where each train is: the back of its car to the front of its engine.
    animateSights(tr.piece, Array.from({ length: tr.count }, (_, k) => k).filter(k => !tr.wreck.has(2 * k + 1)).map(k => { const s = tr.carAt(k).s; return { tail: s - TRAIN.car / 2, head: s + TRAIN.car / 2 + TRAIN.gap + TRAIN.engine }; }), tr.loop.length, clock);
    gate.position.set(l.gate.x + ux * 0.05, l.gate.y + tr.gateEdge - SlideGate.G.shut, l.gate.z + uz * 0.05);
    const d = tr.doorOpen * D.slide;
    door.position.set(l.c.x - uz * d, l.c.y - D.below - D.thick / 2, l.c.z + ux * d);
  };
  update();
  // For their ghosts in a tunnel (tunnels3d.ts): each engine and wagon, the box it fills.
  const ghostColor = new THREE.Color(LINE_LOOK.railGhost), H = TRAIN.hold;
  const vehicles: VehicleGhost[] = parts.flatMap(p => [
    { obj: p.engine, x: 0, y: 0.55, len: TRAIN.engine, high: 1.1, wide: 0.8, color: ghostColor },
    { obj: p.car, x: 0, y: (H.floor + H.end) / 2, len: 2 * H.halfLen + 0.2, high: H.floor + H.end, wide: 2 * H.halfWide + 0.2, color: ghostColor },
  ]);
  const crashes = (): Crash[] => tr.wreck.takeHits().map(h => ({ obj: h.k & 1 ? parts[h.k >> 1].car : parts[h.k >> 1].engine, kind: h.k & 1 ? 'wagon' : 'engine', at: h.at, v: h.v, home: () => tr.homeOf(h.k) }));
  return { group, update, vehicles, crashes };
}
