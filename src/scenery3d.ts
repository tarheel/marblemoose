import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { skinOf, placeProps, hiddenBy, shownProps, type Prop, type Built, type SkinId, type ShownProp } from './core/scenery';
import type { Terrain } from './core/terrain';
import { glowAtNight } from './night3d';

/**
 * Drawing a skin's props: one InstancedMesh per kind, each a small merged low-poly model with a color per vertex. The
 * props are placed once per skin and land (src/core/scenery.ts); when the run changes only which instances show is
 * worked out again, by rewriting the shown instances' matrices.
 */

export type Paint = number | ((c: THREE.Vector3) => number);
export interface Part { geo: THREE.BufferGeometry; paint: Paint }

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3();
/** A part: a geometry moved into place (turned by `rot` (x, y, z), scaled by `s`, moved to `at`), painted one color or per face. */
export function part(geo: THREE.BufferGeometry, paint: Paint, at: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0], s: [number, number, number] = [1, 1, 1]): Part {
  const g = geo.index ? geo.toNonIndexed() : geo;
  // Paint is worked out in the part's own frame, before it is moved, so stripes follow the part.
  const pos = g.getAttribute('position'), n = pos.count, col = new Float32Array(n * 3), c = new THREE.Color(), mid = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) {
    if (typeof paint === 'number') c.setHex(paint);
    else {
      mid.set(0, 0, 0);
      for (let k = 0; k < 3; k++) mid.x += pos.getX(i + k) / 3, mid.y += pos.getY(i + k) / 3, mid.z += pos.getZ(i + k) / 3;
      c.setHex(paint(mid));
    }
    for (let k = 0; k < 3; k++) { col[3 * (i + k)] = c.r; col[3 * (i + k) + 1] = c.g; col[3 * (i + k) + 2] = c.b; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.applyMatrix4(tmpM.compose(tmpV.set(...at), tmpQ.setFromEuler(tmpE.set(...rot)), tmpS.set(...s)));
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'color') g.deleteAttribute(name);
  if (geo !== g) geo.dispose();
  return { geo: g, paint };
}
export function merge(parts: Part[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts.map(p => p.geo))!;
  parts.forEach(p => p.geo.dispose());
  g.computeVertexNormals();
  return g;
}

const cyl = (r0: number, r1: number, h: number, seg = 7, open = false) => new THREE.CylinderGeometry(r1, r0, h, seg, 1, open);
const cone = (r: number, h: number, seg = 8) => new THREE.ConeGeometry(r, h, seg, 1);
const blob = (r: number, detail = 0) => new THREE.IcosahedronGeometry(r, detail);
const rock = (r: number) => new THREE.DodecahedronGeometry(r, 0);
const ball = (r: number, w = 10, h = 7) => new THREE.SphereGeometry(r, w, h);
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
/** Stripes: alternate two colors in bands `width` wide along `along(c)`. */
const stripes = (a: number, b: number, width: number, along: (c: THREE.Vector3) => number) => (c: THREE.Vector3) => (Math.floor(along(c) / width) % 2 === 0 ? a : b);

/* ---------- Models. Base at y = 0, standing on the ground, about as tall and wide as the kind says. ---------- */

const MODELS: Record<string, () => THREE.BufferGeometry> = {
  /* Meadow */
  tree: () => merge([
    part(cyl(0.26, 0.17, 1.6), 0x8a5a3b, [0, 0.8, 0]),
    part(blob(1.1, 1), 0x4cae4f, [0, 2.35, 0], [0, 0, 0], [1, 0.9, 1]),
    part(blob(0.75, 0), 0x5fc35a, [0.55, 2.85, 0.25]),
    part(blob(0.68, 0), 0x3f9d48, [-0.5, 2.65, -0.35]),
  ]),
  pine: () => merge([
    part(cyl(0.2, 0.14, 0.9), 0x7a4e33, [0, 0.45, 0]),
    part(cone(1.1, 1.9), 0x2f8a4a, [0, 1.5, 0]),
    part(cone(0.85, 1.6), 0x37995a, [0, 2.55, 0]),
    part(cone(0.58, 1.4), 0x41a865, [0, 3.6, 0]),
  ]),
  bush: () => merge([
    part(blob(0.55, 0), 0x3f9e4a, [0, 0.42, 0]),
    part(blob(0.42, 0), 0x4fb354, [0.45, 0.33, 0.15]),
    part(blob(0.38, 0), 0x378f42, [-0.35, 0.3, -0.3]),
  ]),
  flowers: () => {
    const parts: Part[] = [part(blob(0.5, 0), 0x46a84d, [0, 0.02, 0], [0, 0, 0], [1.3, 0.28, 1.1])];
    const heads = [0xff5a6e, 0xffd23f, 0xffffff, 0xb070ff, 0xff9ad0, 0xffa53f];
    [[0.5, 0.1], [-0.4, 0.35], [0.1, -0.55], [-0.55, -0.3], [0.25, 0.5], [0.65, -0.35]].forEach(([x, z], k) => {
      const h = 0.3 + 0.06 * (k % 3);
      parts.push(part(cyl(0.025, 0.025, h, 3, true), 0x3a8f3f, [x, h / 2, z]));
      parts.push(part(new THREE.OctahedronGeometry(0.13), heads[k], [x, h + 0.04, z], [0, k, 0], [1, 0.6, 1]));
    });
    return merge(parts);
  },
  rock: () => merge([
    part(rock(0.6), 0x9c9a94, [0, 0.28, 0], [0.3, 0.5, 0], [1.1, 0.75, 0.95]),
    part(rock(0.3), 0xaeaba4, [0.6, 0.14, 0.25], [0.6, 0, 0.2], [1, 0.8, 1]),
  ]),
  hay: () => merge([
    part(cyl(0.5, 0.5, 1.15, 12), (c) => (Math.abs(c.y) > 0.55 ? 0xf2d77a : 0xe2bb52), [0, 0.5, 0], [0, 0, Math.PI / 2]),
    part(cyl(0.51, 0.51, 0.06, 12), 0xb98d34, [-0.3, 0.5, 0], [0, 0, Math.PI / 2]),
    part(cyl(0.51, 0.51, 0.06, 12), 0xb98d34, [0.3, 0.5, 0], [0, 0, Math.PI / 2]),
  ]),
  fence: () => merge([
    ...[-2, 0, 2].map(x => part(box(0.14, 0.95, 0.14), 0xb07a4f, [x, 0.42, 0])),
    part(box(4.3, 0.11, 0.07), 0xc58d5c, [0, 0.42, 0.06]),
    part(box(4.3, 0.11, 0.07), 0xc58d5c, [0, 0.75, 0.06]),
  ]),

  /* Desert */
  saguaro: () => {
    const g = 0x4f9a52, top = (r: number) => ball(r, 7, 3);
    return merge([
      part(cyl(0.32, 0.3, 3, 8, true), g, [0, 1.5, 0]), part(top(0.3), g, [0, 3, 0]),
      part(cyl(0.18, 0.18, 0.6, 6, true), g, [0.45, 1.3, 0], [0, 0, Math.PI / 2]), part(cyl(0.18, 0.17, 0.9, 6, true), g, [0.72, 1.72, 0]), part(top(0.17), g, [0.72, 2.17, 0]),
      part(cyl(0.16, 0.16, 0.5, 6, true), g, [-0.4, 1.85, 0], [0, 0, Math.PI / 2]), part(cyl(0.16, 0.15, 0.65, 6, true), g, [-0.62, 2.15, 0]), part(top(0.15), g, [-0.62, 2.48, 0]),
    ]);
  },
  barrel: () => merge([
    part(ball(0.45, 9, 6), stripes(0x5aa35a, 0x4a8f4c, 0.7, c => Math.atan2(c.z, c.x) + 4), [0, 0.36, 0], [0, 0, 0], [1, 0.85, 1]),
    part(blob(0.1, 0), 0xff6fa0, [0, 0.74, 0]),
    part(blob(0.08, 0), 0xffd23f, [0.12, 0.71, 0.05]),
  ]),
  mesa: () => merge([
    part(cyl(1.6, 1.35, 1.6, 7), 0xb8553a, [0, 0.8, 0]),
    part(cyl(1.15, 1.0, 1.4, 7), 0xcc6c42, [0.1, 2.3, 0.05], [0, 0.4, 0]),
    part(cyl(0.75, 0.62, 0.8, 7), 0xb04c35, [0.05, 3.4, 0], [0, 0.9, 0]),
    part(cyl(1.0, 1.05, 0.45, 7), 0x9f4430, [0.05, 4.0, 0], [0, 0.2, 0]),
  ]),
  drybush: () => merge([
    part(blob(0.42, 1), 0xa88f58, [0, 0.36, 0], [0, 0, 0], [1, 0.8, 1]),
    part(blob(0.3, 0), 0x8f7a46, [0.35, 0.25, 0.1]),
    part(blob(0.26, 0), 0xb59e68, [-0.3, 0.22, -0.15]),
  ]),
  log: () => merge([
    part(cyl(0.23, 0.2, 2.9, 8), 0xe6dac2, [0, 0.2, 0], [0, 0, Math.PI / 2]),
    part(cyl(0.2, 0.2, 0.02, 8), 0xc4ab83, [1.45, 0.2, 0], [0, 0, Math.PI / 2]),
    part(cyl(0.1, 0.06, 0.6, 5), 0xddd0b6, [0.4, 0.45, 0.1], [0.3, 0, -0.7]),
  ]),
  redrock: () => merge([
    part(rock(0.6), 0xc0643f, [0, 0.3, 0], [0.4, 0.2, 0], [1.1, 0.8, 0.9]),
    part(rock(0.32), 0xd17a4e, [0.55, 0.15, -0.3], [0, 0.5, 0.3]),
  ]),

  /* Snow */
  snowpine: () => {
    const parts: Part[] = [part(cyl(0.2, 0.15, 0.9), 0x6b4a35, [0, 0.45, 0])];
    [[1.2, 1.9, 1.45], [0.92, 1.65, 2.55], [0.62, 1.45, 3.6]].forEach(([r, h, y]) => {
      parts.push(part(cone(r, h), 0x2a6b4a, [0, y, 0]));
      // A cap of snow on each tier: a whiter cone over its top half.
      parts.push(part(cone(r * 0.6, h * 0.55, 8), 0xffffff, [0, y + h * 0.24, 0]));
    });
    return merge(parts);
  },
  snowman: () => merge([
    part(ball(0.58, 10, 6), 0xffffff, [0, 0.5, 0]),
    part(ball(0.42, 9, 6), 0xfbfdff, [0, 1.25, 0]),
    part(ball(0.3, 8, 5), 0xffffff, [0, 1.78, 0]),
    part(cone(0.06, 0.32, 6), 0xff8a2a, [0, 1.78, 0.42], [Math.PI / 2, 0, 0]),
    part(blob(0.045, 0), 0x22252c, [0.1, 1.88, 0.26]), part(blob(0.045, 0), 0x22252c, [-0.1, 1.88, 0.26]),
    ...[0.2, 0.0, -0.2].map(y => part(blob(0.05, 0), 0x22252c, [0, 1.25 + y, 0.41])),
    part(cyl(0.035, 0.025, 0.8, 4), 0x6b4a35, [0.62, 1.42, 0], [0, 0, -0.9]),
    part(cyl(0.035, 0.025, 0.8, 4), 0x6b4a35, [-0.62, 1.42, 0], [0, 0, 0.9]),
    part(cyl(0.3, 0.3, 0.04, 10), 0xd8363a, [0, 2.02, 0]),
    part(cyl(0.2, 0.2, 0.26, 10), 0xd8363a, [0, 2.16, 0]),
  ]),
  icerock: () => merge([
    part(blob(0.7, 0), 0xbfe6ff, [0, 0.4, 0], [0.3, 0.4, 0], [1, 0.85, 0.9]),
    part(blob(0.38, 0), 0xd8f2ff, [0.55, 0.2, 0.3], [0, 0.8, 0.4]),
  ]),
  drift: () => merge([
    part(ball(1, 10, 5), 0xf8fbff, [0, -0.05, 0], [0, 0, 0], [1.25, 0.5, 0.9]),
    part(ball(0.6, 8, 4), 0xffffff, [0.8, -0.05, 0.4], [0, 0, 0], [1, 0.55, 1]),
  ]),
  bare: () => merge([
    part(cyl(0.2, 0.12, 2.4, 6), 0x5a4636, [0, 1.2, 0]),
    part(cyl(0.08, 0.04, 1.3, 5), 0x5a4636, [0.45, 2.1, 0], [0, 0, -0.7]),
    part(cyl(0.07, 0.04, 1.1, 5), 0x5a4636, [-0.35, 2.3, 0.1], [0.2, 0, 0.7]),
    part(cyl(0.07, 0.04, 1.0, 5), 0x5a4636, [0, 2.2, -0.35], [-0.7, 0, 0]),
    part(cyl(0.06, 0.03, 0.9, 5), 0x5a4636, [0.05, 2.5, 0.35], [0.6, 0, 0]),
    part(ball(0.2, 6, 3), 0xffffff, [0, 2.4, 0], [0, 0, 0], [1, 0.4, 1]),
  ]),

  /* Moon */
  crater: () => merge([
    // A low ring of thrown-up ground round a darker, shallow floor: one lathe per band, each a single color, so the bands meet in clean circles.
    ...([[[3.0, -0.12], [2.5, 0.1]], [[2.5, 0.1], [2.0, 0.28], [1.75, 0.26]], [[1.75, 0.26], [1.3, 0.08]], [[1.3, 0.08], [0, 0.08]]] as [number, number][][]).map((band, k) =>
      part(new THREE.LatheGeometry(band.map(([x, y]) => new THREE.Vector2(x, y)), 18), [0x969aa6, 0xa9acb4, 0x8f939b, 0x858992][k])),
  ]),
  boulder: () => merge([
    part(rock(0.8), 0x8a8d95, [0, 0.5, 0], [0.5, 0.3, 0.2], [1.1, 0.8, 1]),
    part(rock(0.4), 0x9da0a8, [0.75, 0.22, 0.4], [0.2, 0.9, 0]),
  ]),
  pebbles: () => merge([[0, 0, 0.3], [0.5, 0.2, 0.2], [-0.4, 0.35, 0.22], [0.15, -0.5, 0.18]].map(([x, z, r], k) =>
    part(blob(r, 0), k % 2 ? 0x9a9da5 : 0x7f828a, [x, r * 0.5, z], [k, k * 0.7, 0], [1, 0.7, 1]))),
  lander: () => {
    const parts: Part[] = [
      part(cyl(0.7, 0.7, 0.7, 8), 0xe0b040, [0, 1.25, 0]),
      part(box(0.8, 0.55, 0.8), 0xeceef4, [0, 1.87, 0]),
      part(cyl(0.12, 0.12, 0.35, 6), 0x9aa0aa, [0, 2.3, 0]),
      part(cone(0.32, 0.2, 10), 0xf4f4f8, [0, 2.55, 0], [Math.PI, 0, 0]),
      part(cone(0.35, 0.45, 8), 0x55585f, [0, 0.72, 0], [Math.PI, 0, 0]),
    ];
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4, cx = Math.cos(a), cz = Math.sin(a);
      parts.push(part(cyl(0.05, 0.05, 1.45, 5), 0xb8bcc4, [cx * 0.95, 0.65, cz * 0.95], [cz * 0.6, 0, -cx * 0.6]));
      parts.push(part(cyl(0.22, 0.22, 0.06, 8), 0xb8bcc4, [cx * 1.35, 0.03, cz * 1.35]));
    }
    return merge(parts);
  },
  antenna: () => merge([
    part(box(0.7, 0.3, 0.7), 0x9aa0aa, [0, 0.15, 0]),
    part(cyl(0.07, 0.05, 2.3, 6), 0xd8dbe2, [0, 1.45, 0]),
    part(new THREE.SphereGeometry(0.8, 12, 4, 0, Math.PI * 2, 0, 0.9), 0xf4f5f8, [0, 2.9, 0.15], [-2.4, 0, 0]),
    part(cyl(0.03, 0.03, 0.5, 4), 0xc0c4cc, [0, 2.75, 0.45], [-0.75, 0, 0]),
    part(blob(0.08, 0), 0xff4a4a, [0, 2.62, 0]),
  ]),

  /* Jupiter */
  thunderhead: () => merge([   // drawn 4.6 high, then scaled to the kind's 12
    // A towering storm cloud: a broad dark-based foot, a column of puffs, a flattened white anvil on top.
    part(blob(1.6, 1), 0xd9c3a4, [0, 0.8, 0], [0, 0, 0], [1.2, 0.55, 1.1]),
    part(blob(1.0, 1), 0xf3ead8, [0.7, 1.4, 0.3]), part(blob(1.1, 1), 0xefe4d0, [-0.6, 1.6, -0.2]),
    part(blob(1.0, 1), 0xfaf5ea, [0.1, 2.6, 0.1]), part(blob(0.8, 1), 0xffffff, [0.5, 3.3, -0.2]),
    part(blob(1.5, 1), 0xffffff, [0, 4.1, 0], [0, 0.4, 0], [1.4, 0.32, 1.15]),
  ]).scale(2.6, 2.6, 2.6),
  puff: () => merge([
    part(blob(1.0, 1), 0xf6efe2, [0, 0.12, 0], [0, 0, 0], [1, 0.45, 1]), part(blob(0.7, 1), 0xfffbf2, [0.85, 0.1, 0.3], [0, 0, 0], [1, 0.5, 1]),
    part(blob(0.65, 1), 0xece0cc, [-0.8, 0.08, -0.25], [0, 0, 0], [1, 0.5, 1]), part(blob(0.5, 1), 0xffffff, [0.15, 0.5, 0.1], [0, 0, 0], [1, 0.7, 1]),
  ]),
  oval: () => {
    // A red storm oval lying on the clouds: rings from a dark rusty core out to a pale rim, wound into a spiral.
    const ring = (c: THREE.Vector3) => { const r = Math.hypot(c.x, c.y), a = Math.atan2(c.y, c.x), k = Math.floor(r * 2.2 + a / Math.PI + 8) & 3;
      return r > 2.2 ? 0xf1e3c8 : [0xb5482a, 0xcf6a3e, 0xe0956a, 0xc85a34][k]; };
    return merge([part(new THREE.RingGeometry(0, 2.6, 28, 9), ring, [0, 0.06, 0], [-Math.PI / 2, 0, 0], [1, 0.62, 1])]);
  },
  eddy: () => {
    const sw = (c: THREE.Vector3) => (Math.floor(Math.atan2(c.y, c.x) / (Math.PI / 3) + Math.hypot(c.x, c.y) * 4 + 6) & 1 ? 0xf7efe0 : 0xb98a62);
    return merge([part(new THREE.RingGeometry(0, 1.2, 18, 5), sw, [0, 0.05, 0], [-Math.PI / 2, 0, 0])]);
  },

  /* Candy */
  lollipop: () => {
    // A flat swirl: color by angle plus distance from the middle, so the bands wind round.
    const swirl = (c: THREE.Vector3) => (Math.floor((Math.atan2(c.y, c.x) / (Math.PI * 2) + Math.hypot(c.x, c.y) * 1.3) * 4 + 8) % 2 ? 0xff5fa2 : 0xffffff);
    return merge([
      part(cyl(0.07, 0.07, 2.4, 6), 0xfaf6ef, [0, 1.2, 0]),
      part(new THREE.RingGeometry(0.04, 0.95, 14, 3), swirl, [0, 2.6, 0.13]),
      part(new THREE.RingGeometry(0.04, 0.95, 14, 3), swirl, [0, 2.6, -0.13], [0, Math.PI, 0]),
      part(new THREE.CylinderGeometry(0.95, 0.95, 0.26, 14, 1, true), 0xff7fb5, [0, 2.6, 0], [Math.PI / 2, 0, 0]),
    ]);
  },
  gumdrop: () => merge([
    part(new THREE.LatheGeometry([[0, 0], [0.5, 0], [0.52, 0.12], [0.46, 0.42], [0.3, 0.68], [0, 0.78]].map(([x, y]) => new THREE.Vector2(x, y)), 10), 0xffffff),
  ]),
  cane: () => {
    const red = 0xe8343c, white = 0xfffaf4;
    return merge([
      part(cyl(0.13, 0.13, 2.1, 8, ), stripes(red, white, 0.22, c => c.y * 1 + Math.atan2(c.z, c.x) * 0.06 + 2), [0, 1.05, 0]),
      part(new THREE.TorusGeometry(0.42, 0.13, 6, 12, Math.PI), stripes(red, white, 0.4, c => Math.atan2(c.y, c.x) * 1.6 + 4), [-0.42, 2.1, 0]),
    ]);
  },
  cotton: () => merge([
    part(cyl(0.1, 0.08, 1.9, 6), 0xffffff, [0, 0.95, 0]),
    part(blob(0.95, 1), 0xffffff, [0, 2.45, 0], [0, 0, 0], [1, 0.85, 1]),
    part(blob(0.6, 0), 0xffffff, [0.6, 2.75, 0.2]),
    part(blob(0.55, 0), 0xffffff, [-0.55, 2.6, -0.3]),
  ]),
  sweets: () => {
    const mint = (c: THREE.Vector3) => (Math.floor((Math.atan2(c.z, c.x) / Math.PI) * 4 + 8) % 2 ? 0xff4a5a : 0xffffff);
    return merge([
      part(cyl(0.3, 0.3, 0.14, 12), mint, [0, 0.07, 0]),
      part(cyl(0.26, 0.26, 0.12, 12), mint, [0.55, 0.06, 0.2], [0, 0.4, 0]),
      part(cyl(0.28, 0.28, 0.13, 12), mint, [-0.2, 0.3, 0.45], [1.3, 0, 0]),
    ]);
  },
};

/** Kinds tinted per prop (their model is white where the tint shows), and the tints. */
const TINTS: Record<string, number[]> = {
  gumdrop: [0xff5a6e, 0xffb43f, 0xffe45a, 0x6fdc7a, 0xb07cff, 0x5ab8ff],
  cotton: [0xffb3dc, 0xb8dcff, 0xe2c4ff, 0xfff0a8],
};
/** Only kinds at least this tall cast shadows (low ones would hardly show one, and each costs a draw in the shadow pass). */
const SHADOW_FROM = 1.2;
/** Shinier materials for some skins. */
const ROUGH: Partial<Record<SkinId, number>> = { candy: 0.45, snow: 0.6 };

/**
 * Where realistic models come from (a realistic look, src/real3d.ts): a kind's shared geometry and material on this
 * skin, or null to draw today's. `cast` says how a kind tall enough to cast a shadow casts it: 'self' (the model itself, leaf by leaf),
 * a simpler solid shape drawn only into the shadow map (SHADOW_ONLY), or 'none'.
 */
export interface RealProps { prop(kind: string, skin: SkinId): { geo: THREE.BufferGeometry; mat: THREE.Material; tint?: (x: number, z: number) => number; cast?: 'self' | 'none' | THREE.BufferGeometry } | null }

/**
 * The layer of shapes drawn only into the shadow map (view.ts turns it on for the sun's shadow camera; the main camera
 * sees only layer 0): a cut-out tree's simple solid stand-in. It costs far less in the shadow map than the tree's leaf
 * cards, each of which has to look up its picture to know where it is cut out.
 */
export const SHADOW_ONLY = 1;
/** The stand-ins' material: never drawn in the picture (only the shadow map's own depth material is used for them). */
const standInMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
standInMat.userData.keep = true;

/** The props of one skin on one land, and which of them the current run hides. */
/** Patch culling's grid: cells this wide (units), and a cell's key (sorts cells row by row). */
const PATCH = 30;
const patchKey = (x: number, z: number) => (Math.floor(z / PATCH) + 64) * 128 + Math.floor(x / PATCH) + 64;
/** One kind's instanced mesh, its props, and (patch culling) every shown prop's instance in patch order. */
interface Entry {
  mesh: THREE.InstancedMesh; list: number[]; tint?: (x: number, z: number) => number; standIn?: THREE.InstancedMesh; casts: boolean;
  stage: Float32Array; stageColor?: Float32Array; stageStand?: Float32Array;
  /** Patch k holds staged instances ranges[k] to ranges[k + 1]; its sphere (x, y, z, r, height) and whether it is drawn now. */
  ranges: number[]; patchAt: number[]; spheres: Float32Array; vis: Uint8Array; dirty: boolean;
}

export class SceneryView {
  readonly group = new THREE.Group();
  private skin: SkinId | null = null;
  private terrain: Terrain | null = null;
  private placed: Prop[] = [];
  /** Which props the run hides (from hiddenBy), and which a disaster took or hid (by id). */
  private hidden: Uint8Array = new Uint8Array(0);
  private gone = new Set<number>();
  /** Props left out for now because they stand between the camera and the marble it follows (see veil). */
  private veiled = new Set<number>();
  /** Props left out where Marblebot stands (see `aside`). */
  private aside = new Set<number>();
  private meshes: Entry[] = [];
  /**
   * Patch culling (2026-12-18): each kind's shown props are kept in patch order (a coarse grid, PATCH wide) with a
   * bounding sphere per patch; each frame `cull` puts into the drawn instances only the patches that meet the camera's
   * view, or whose shadows could fall into it. Off: everything shown is drawn, as before.
   */
  culling = true;
  private frustum = new THREE.Frustum();
  private cullM = new THREE.Matrix4();
  private cullS = new THREE.Sphere();
  /** Realistic models in place of the faceted ones, while a realistic look is on (null: today's). */
  private real: RealProps | null = null;
  /** How many instances, draw calls (not counting shadows) and triangles are shown now. */
  stats = { props: 0, shown: 0, draws: 0, triangles: 0 };

  /** Shows `skin`'s props on this run's land, hiding those the run is in the way of. Places them again only when the skin or the land changed. */
  update(skin: SkinId, run: Built & { terrain: Terrain }) {
    if (skin !== this.skin || run.terrain !== this.terrain) this.place(skin, run.terrain);
    this.hidden = hiddenBy(this.placed, skin, run);
    this.draw();
  }

  /* ---------- Hooks for disasters (see docs/handoffs/SCENERY.md). Taken and hidden props stay gone through `update` until `restore` or a change of skin or land. ---------- */

  /** The props shown now (not hidden by the run, not taken or hidden), with ids that are stable for a skin and land. */
  props(): ShownProp[] { return this.skin ? shownProps(this.placed, this.skin, this.hidden, this.gone) : []; }

  /**
   * Takes a prop out of the scenery and gives it back as a mesh of its own, standing where it stood and looking the
   * same (tint and slope included), for the caller to fling, burn or drop. The caller adds it to the scene, and owns and
   * disposes it (geometry and material are its own). Null if the id is unknown, hidden by the run, or already gone.
   */
  take(id: number): THREE.Mesh | null {
    if (!this.shows(id)) return null;
    const p = this.placed[id], k = skinOf(this.skin!).kinds[p.kind], entry = this.meshes.find(e => e.list.includes(id))!;
    const geo = entry.mesh.geometry.clone();
    // The mesh carries the prop's place, turn and size; a slope's shear (which these cannot hold) goes into the geometry.
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.turn), rs = new THREE.Matrix4().compose(new THREE.Vector3(), q, new THREE.Vector3().setScalar(p.size));
    if (p.gx || p.gz) {
      const shear = new THREE.Matrix4().set(1, 0, 0, 0, p.gx, 1, p.gz, 0, 0, 0, 1, 0, 0, 0, 0, 1);
      geo.applyMatrix4(rs.clone().invert().multiply(shear).multiply(rs));
    }
    const src = entry.mesh.material as THREE.MeshStandardMaterial, mat = src.clone();
    // A realistic material's shader changes are not copied by clone().
    mat.onBeforeCompile = src.onBeforeCompile; mat.customProgramCacheKey = src.customProgramCacheKey; mat.userData = {};
    mat.color.copy(src.color).multiply(new THREE.Color(this.tint(id, entry.tint)));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(p.x, p.y, p.z); mesh.quaternion.copy(q); mesh.scale.setScalar(p.size);
    mesh.castShadow = k.h >= SHADOW_FROM;
    this.gone.add(id); this.draw();
    return mesh;
  }

  /** Takes a prop out of the scenery with nothing in its place. False if it was not shown. */
  hide(id: number): boolean {
    if (!this.shows(id)) return false;
    this.gone.add(id); this.draw();
    return true;
  }

  /** Puts back every prop taken or hidden. */
  restore() {
    if (!this.gone.size) return;
    this.gone.clear(); this.draw();
  }

  /**
   * Leaves out these props (and shows again any left out before and not listed), for the camera's sake: a tree between
   * the camera and the marble it follows. Not a disaster's hook: veiled props are still in props() and can be taken.
   */
  veil(ids: readonly number[]) {
    if (ids.length === this.veiled.size && ids.every(i => this.veiled.has(i))) return;
    this.veiled = new Set(ids); this.draw();
  }

  /**
   * Leaves out these props where Marblebot stands (bot3d.ts), and shows again any it left out before and not listed:
   * it rolls about, so the props it stood on come back once it moves on. Like `veil`, not a disaster's hook.
   */
  standAside(ids: readonly number[]) {
    if (ids.length === this.aside.size && ids.every(i => this.aside.has(i))) return;
    this.aside = new Set(ids); this.draw();
  }

  /** Draws realistic models (`real`) or today's (null) from now on: the same props, places and what is hidden or taken. */
  setReal(real: RealProps | null, again = false) {
    if (real === this.real && !again) return;
    this.real = real;
    if (this.skin) { this.build(); this.draw(); }
  }

  private shows(id: number) { return Number.isInteger(id) && id >= 0 && id < this.placed.length && !this.hidden[id] && !this.gone.has(id); }

  /**
   * Draws only the patches of props that the camera can see, or whose shadows (cast away from the sun; `sunDir`
   * points toward it) can reach what it sees. Call once a frame before rendering. Writes instances only when that set changes.
   */
  cull(camera: THREE.Camera, sunDir: THREE.Vector3) {
    const F = this.frustum, S = this.cullS;
    F.setFromProjectionMatrix(this.cullM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // How far a shadow reaches per unit of height, along the ground.
    const down = Math.max(0.15, Math.abs(sunDir.y));
    let shown = 0, tris = 0, draws = 0;
    for (const e of this.meshes) {
      let changed = e.dirty;
      const np = e.ranges.length - 1;
      for (let k = 0; k < np; k++) {
        const b = 5 * k, cx = e.spheres[b], cy = e.spheres[b + 1], cz = e.spheres[b + 2], r = e.spheres[b + 3];
        let on = !this.culling || F.intersectsSphere(S.set(S.center.set(cx, cy, cz), r));
        if (!on && e.casts) {
          // Its shadow: the sphere swept away from the sun down to below the patch's ground.
          const L = (e.spheres[b + 4] + 2 * r) / down;
          for (let t = 1; t <= 4 && !on; t++) on = F.intersectsSphere(S.set(S.center.set(cx - sunDir.x * L * t / 4, cy - sunDir.y * L * t / 4, cz - sunDir.z * L * t / 4), r));
        }
        const v = on ? 1 : 0;
        if (e.vis[k] !== v) { e.vis[k] = v; changed = true; }
      }
      if (changed) this.compact(e);
      const g = e.mesh.geometry;
      shown += e.mesh.count; if (e.mesh.visible) draws++;
      tris += e.mesh.count * ((g.index ? g.index.count : g.getAttribute('position').count) / 3);
    }
    const st = this.stats; st.props = this.placed.length; st.shown = shown; st.draws = draws; st.triangles = tris;
  }

  /** Copies the patches marked visible into the drawn instances (and the stand-ins'). */
  private compact(e: Entry) {
    const { mesh, standIn } = e, M = mesh.instanceMatrix.array as Float32Array, C = mesh.instanceColor?.array as Float32Array | undefined;
    const SM = standIn?.instanceMatrix.array as Float32Array | undefined;
    let n = 0;
    for (let k = 0; k + 1 < e.ranges.length; k++) {
      if (!e.vis[k]) continue;
      const a = e.ranges[k], b = e.ranges[k + 1];
      M.set(e.stage.subarray(16 * a, 16 * b), 16 * n);
      if (C && e.stageColor) C.set(e.stageColor.subarray(3 * a, 3 * b), 3 * n);
      if (SM && e.stageStand) SM.set(e.stageStand.subarray(16 * a, 16 * b), 16 * n);
      n += b - a;
    }
    mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    if (standIn) { standIn.count = n; standIn.visible = n > 0; standIn.instanceMatrix.needsUpdate = true; standIn.computeBoundingSphere(); }
    e.dirty = false;
  }

  /** Writes the shown instances' matrices: every prop not hidden by the run and not gone. */
  private draw() {
    const hidden = this.hidden, m = new THREE.Matrix4(), shear = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    let shown = 0, tris = 0;
    for (const e of this.meshes) {
      const { mesh, list, tint, standIn } = e;
      // Each prop's bounding sphere from its model's (and its stand-in's), at its size.
      const g = mesh.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const sg = standIn?.geometry;
      if (sg && !sg.boundingSphere) sg.computeBoundingSphere();
      const bs = g.boundingSphere!, reach = Math.max(bs.radius + Math.hypot(bs.center.x, bs.center.z), sg ? sg.boundingSphere!.radius + sg.boundingSphere!.center.length() : 0);
      let n = 0, k = 0, key = NaN;
      for (const i of list) {
        if (hidden[i] || this.gone.has(i) || this.veiled.has(i) || this.aside.has(i)) continue;
        const p = this.placed[i];
        m.compose(v.set(0, 0, 0), q.setFromAxisAngle(up, p.turn), s.setScalar(p.size));
        // A prop that lies along the ground is sheared onto its slope (uprights stay upright), then moved into place.
        shear.set(1, 0, 0, p.x, p.gx, 1, p.gz, p.y, 0, 0, 1, p.z, 0, 0, 0, 1);
        m.premultiply(shear).toArray(e.stage, 16 * n);
        if (e.stageStand) m.toArray(e.stageStand, 16 * n);
        if (e.stageColor) c.setHex(this.tint(i, tint)).toArray(e.stageColor, 3 * n);
        // Patches: a new one wherever the grid cell changes (the list is in cell order).
        const pk = patchKey(p.x, p.z);
        if (pk !== key) { key = pk; e.ranges[k] = n; e.patchAt[k] = pk; k++; }
        n++;
      }
      e.ranges[k] = n; e.ranges.length = k + 1;
      // Each patch's sphere round its props' spheres, and how high its tops stand over its lowest base.
      e.spheres = new Float32Array(5 * k); e.vis = new Uint8Array(k);
      for (let pk = 0; pk < k; pk++) {
        const a = e.ranges[pk], b = e.ranges[pk + 1];
        let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, rr = 0;
        for (let t = a; t < b; t++) {
          const E = e.stage, o = 16 * t, sc = Math.hypot(E[o], E[o + 1], E[o + 2]), cy = E[o + 13] + bs.center.y * sc, r = reach * sc * (1 + Math.abs(E[o + 1]) + Math.abs(E[o + 9]));
          x0 = Math.min(x0, E[o + 12]); x1 = Math.max(x1, E[o + 12]); z0 = Math.min(z0, E[o + 14]); z1 = Math.max(z1, E[o + 14]);
          y0 = Math.min(y0, cy); y1 = Math.max(y1, cy); rr = Math.max(rr, r);
        }
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
        e.spheres.set([cx, cy, cz, Math.hypot(x1 - cx, y1 - cy, z1 - cz) + rr, y1 - y0 + rr], 5 * pk);
      }
      e.dirty = true;
      // Everything shown is drawn until the next cull.
      e.vis.fill(1); this.compact(e);
      shown += n; tris += n * ((g.index ? g.index.count : g.getAttribute('position').count) / 3);
    }
    this.stats = { props: this.placed.length, shown, draws: this.meshes.filter(x => x.mesh.visible).length, triangles: tris };
  }

  private tint(i: number, real?: (x: number, z: number) => number) {
    const p = this.placed[i], id = skinOf(this.skin!).kinds[p.kind].id, list = TINTS[id];
    if (real) return real(p.x, p.z);
    return list ? list[(Math.floor(p.x * 7.3 + p.z * 3.1) % list.length + list.length) % list.length] : 0xffffff;
  }

  private place(skinId: SkinId, terrain: Terrain) {
    this.clear();
    this.skin = skinId; this.terrain = terrain;
    this.placed = placeProps(skinId, terrain);
    this.build();
  }

  /** One InstancedMesh per kind with props on this land: today's model, or the realistic one (shared, kept) if there is one. */
  private build() {
    this.dropMeshes();
    const skinId = this.skin!, skin = skinOf(skinId);
    skin.kinds.forEach((k, ki) => {
      // (In patch order, see `cull`.)
      const list = this.placed.map((p, i) => (p.kind === ki ? i : -1)).filter(i => i >= 0)
        .sort((a, b) => patchKey(this.placed[a].x, this.placed[a].z) - patchKey(this.placed[b].x, this.placed[b].z) || a - b);
      if (!list.length) return;
      const real = this.real?.prop(k.id, skinId) ?? null;   // null unless the look is this skin's
      const flat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: ROUGH[skinId] ?? 0.85 });
      // Candy's sweets glow softly in their own colors at night (src/night3d.ts).
      const mat = real ? real.mat : skinId === 'candy' ? glowAtNight(flat, 0.4) : flat;
      const mesh = new THREE.InstancedMesh(real ? real.geo : MODELS[k.id](), mat, list.length);
      if (TINTS[k.id] || real?.tint) mesh.setColorAt(0, new THREE.Color(0xffffff));
      const cast = k.h >= SHADOW_FROM ? real?.cast ?? 'self' : 'none';
      mesh.castShadow = cast === 'self';
      // Cut-out foliage draws after the solid things (ground, track, mechanisms), so the parts of it they hide are skipped
      // before its material runs (a cut-out material cannot be skipped by what is drawn after it).
      if (real && (real.mat as THREE.MeshStandardMaterial).alphaTest > 0) mesh.renderOrder = 1;
      let standIn: THREE.InstancedMesh | undefined;
      if (typeof cast === 'object') {
        standIn = new THREE.InstancedMesh(cast, standInMat, list.length);
        standIn.layers.set(SHADOW_ONLY); standIn.castShadow = true;
        this.group.add(standIn);
      }
      this.group.add(mesh);
      this.meshes.push({ mesh, list, tint: real?.tint, standIn, casts: cast !== 'none', stage: new Float32Array(16 * list.length),
        stageColor: mesh.instanceColor ? new Float32Array(3 * list.length) : undefined, stageStand: standIn ? new Float32Array(16 * list.length) : undefined,
        ranges: [], patchAt: [], spheres: new Float32Array(0), vis: new Uint8Array(0), dirty: true });
    });
  }

  private dropMeshes() {
    for (const { mesh, standIn } of this.meshes) {
      if (standIn) { this.group.remove(standIn); standIn.dispose(); }
      this.group.remove(mesh);
      if (!mesh.geometry.userData.keep) mesh.geometry.dispose();
      if (!(mesh.material as THREE.Material).userData.keep) (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
    this.meshes = [];
  }

  private clear() {
    this.dropMeshes();
    this.placed = []; this.hidden = new Uint8Array(0); this.gone.clear(); this.veiled.clear(); this.aside.clear();
  }
}

/** A kind's faceted model and material of its own, and the colors it comes in, for the far scenery's pictures (src/far3d.ts). The caller disposes them. */
export const facetedModel = (kind: string, skin: SkinId) => ({ geo: MODELS[kind](), mat: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: ROUGH[skin] ?? 0.85 }), tints: TINTS[kind] as number[] | undefined });

/** Every model, built once, with its triangle count (for the notes and tests in the browser). */
export const modelTriangles = () => Object.fromEntries(Object.entries(MODELS).map(([id, f]) => { const g = f(), n = g.getAttribute('position').count / 3; g.dispose(); return [id, n]; }));
