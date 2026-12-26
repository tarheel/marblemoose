import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Models made only for the far scenery's pictures (src/far3d.ts): Candy's bakery, which the near props do not have. Each
 * is drawn a few times into a small picture when the land is first shown and then thrown away, so its triangles cost
 * nothing in play. Plain round shapes, painted per vertex; base at y = 0, facing +z.
 */

type Geo = THREE.BufferGeometry;
/** Paints a geometry one color, or by place, and drops everything but what the material reads. */
function paint(g: Geo, color: number | ((p: THREE.Vector3) => number)): Geo {
  const out = g.index ? g.toNonIndexed() : g, pos = out.getAttribute('position'), col = new Float32Array(pos.count * 3), c = new THREE.Color(), p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { c.setHex(typeof color === 'number' ? color : color(p.fromBufferAttribute(pos, i))).toArray(col, 3 * i); }
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (const n of Object.keys(out.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'color') out.deleteAttribute(n);
  return out;
}
const lathe = (pts: number[][], seg: number) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
const join = (parts: Geo[]) => { const g = mergeGeometries(parts)!; parts.forEach(p => p.dispose()); return g; };
/** Always the same scatter of numbers from 0 to 1. */
const spot = (k: number) => { const x = Math.sin(k * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };
const SPRINKLES = [0xffffff, 0xffd92e, 0x2f9dff, 0x3fcf5a, 0xff4a4a, 0x9a5cff];
const rod = (len: number, r: number) => new THREE.CapsuleGeometry(r, len, 2, 6);

/** A sugared gumdrop, 1 high. */
const gumdrop = (color: number) => paint(lathe([[0, 0], [0.56, 0], [0.62, 0.08], [0.58, 0.4], [0.46, 0.72], [0.26, 0.93], [0, 1]], 20), color);

/** A donut standing on its edge, 2.6 high: dough behind, icing (the color) in front, sprinkles. */
function donut(color: number): Geo {
  const R = 0.88, r = 0.42, up = (g: Geo) => g.translate(0, R + r, 0);
  const parts = [paint(up(new THREE.TorusGeometry(R, r, 14, 30)), 0xd99a55)];
  const ice = new THREE.TorusGeometry(R, r * 1.07, 14, 40), pos = ice.getAttribute('position');
  for (let i = 0; i < pos.count; i++) if (pos.getZ(i) < -0.02 - 0.1 * Math.sin(9 * Math.atan2(pos.getY(i), pos.getX(i)))) pos.setZ(i, Math.max(pos.getZ(i), -0.12) * 0.5);
  parts.push(paint(up(ice), color));
  for (let k = 0; k < 34; k++) {
    const a = spot(k) * Math.PI * 2, d = R + (spot(k + 50) - 0.5) * 0.55, g = rod(0.13, 0.036);
    g.rotateZ(spot(k + 99) * 3); g.translate(Math.cos(a) * d, Math.sin(a) * d, Math.sqrt(Math.max(0.02, r * r * 1.14 - (d - R) ** 2)));
    parts.push(paint(up(g), SPRINKLES[k % SPRINKLES.length]));
  }
  return join(parts);
}

/** A cupcake, 2.6 high: a pleated paper cup, three swirls of frosting (the color), a cherry. */
function cupcake(color: number): Geo {
  const parts = [paint(new THREE.CylinderGeometry(0.92, 0.66, 1.05, 28, 1).translate(0, 0.525, 0), p => (Math.floor((Math.atan2(p.z, p.x) / Math.PI + 1) * 14 + 0.01) % 2 ? 0xfff2d8 : 0xff7fa8))];
  [[0.74, 1.15, 0.34], [0.54, 1.52, 0.3], [0.33, 1.84, 0.25]].forEach(([R, y, r]) => parts.push(paint(new THREE.TorusGeometry(R, r, 10, 24).rotateX(Math.PI / 2 + 0.07).translate(0, y, 0), color)));
  parts.push(paint(new THREE.ConeGeometry(0.62, 1.1, 20).translate(0, 1.6, 0), color), paint(new THREE.SphereGeometry(0.23, 14, 10).translate(0, 2.33, 0), 0xe0202c));
  for (let k = 0; k < 26; k++) {
    const a = spot(k + 7) * Math.PI * 2, t = Math.floor(spot(k + 31) * 3), [R, y, r] = [[0.74, 1.15, 0.34], [0.54, 1.52, 0.3], [0.33, 1.84, 0.25]][t], g = rod(0.1, 0.034);
    g.rotateZ(spot(k + 61) * 3); g.translate(Math.cos(a) * (R + r * 0.75), y + r * 0.7, Math.sin(a) * (R + r * 0.75)); parts.push(paint(g, SPRINKLES[k % SPRINKLES.length]));
  }
  return join(parts);
}

/** A tall layer cake, 3.2 high: three tiers with dripping icing, candles on top. */
function cake(): Geo {
  const parts: Geo[] = [];
  [[1.85, 0, 1.0, 0xffb3d4, 0xffffff], [1.35, 1.0, 0.85, 0xfff1d6, 0x7a4426], [0.88, 1.85, 0.7, 0xb8e6ff, 0xff6fae]].forEach(([r, y, h, side, icing], t) => {
    parts.push(paint(new THREE.CylinderGeometry(r, r, h, 36).translate(0, y + h / 2, 0), side));
    parts.push(paint(new THREE.CylinderGeometry(r * 1.03, r * 1.03, 0.16, 36).translate(0, y + h - 0.04, 0), icing));
    const n = 16 - 3 * t;
    for (let k = 0; k < n; k++) {
      const a = k / n * Math.PI * 2, l = 0.12 + 0.3 * spot(k + 20 * t);
      parts.push(paint(rod(l, r * 0.085).translate(Math.cos(a) * r * 0.98, y + h - 0.1 - l / 2, Math.sin(a) * r * 0.98), icing));
    }
    for (let k = 0; k < n; k++) { const a = (k + 0.5) / n * Math.PI * 2; parts.push(paint(new THREE.SphereGeometry(0.1, 8, 6).translate(Math.cos(a) * r * 1.02, y + 0.09, Math.sin(a) * r * 1.02), SPRINKLES[(k + t) % 6])); }
  });
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * Math.PI * 2 + 0.3, x = Math.cos(a) * 0.5, z = Math.sin(a) * 0.5;
    parts.push(paint(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 8).translate(x, 2.85, z), [0xff4a4a, 0x2f9dff, 0xffd92e, 0x3fcf5a, 0x9a5cff][k]), paint(new THREE.SphereGeometry(0.075, 8, 6).scale(1, 1.7, 1).translate(x, 3.2, z), 0xffc23a));
  }
  return join(parts);
}

/** An ice cream cone stuck in the ground by its tip, 3.1 high: three scoops and a waffle. */
function cone(): Geo {
  const waffle = (p: THREE.Vector3) => { const a = Math.atan2(p.z, p.x) * 3; return Math.floor(a + p.y * 4 + 40) % 2 === Math.floor(a - p.y * 4 + 40) % 2 ? 0xe2a861 : 0xc98a45; };
  const ball = (r: number, x: number, y: number, z: number, c: number) => paint(new THREE.SphereGeometry(r, 18, 12).translate(x, y, z), c);
  return join([paint(new THREE.ConeGeometry(0.72, 1.75, 24, 10).rotateX(Math.PI).translate(0, 0.8, 0), waffle), ball(0.6, -0.34, 1.86, 0.05, 0xff9ccb), ball(0.6, 0.36, 1.88, 0, 0xfff0c2), ball(0.62, 0.02, 2.42, 0, 0x8fe0c0), ball(0.14, 0.05, 3.04, 0, 0xe0202c)]);
}

/** One spilled sprinkle, lying down. */
const sprinkle = (color: number) => paint(rod(0.34, 0.1).rotateZ(Math.PI / 2).translate(0, 0.1, 0), color);

/** The models by id; each takes the picture's color. */
export const FAR_MODELS: Record<string, (color: number) => Geo> = { 'far:gumdrop': gumdrop, 'far:donut': donut, 'far:cupcake': cupcake, 'far:cake': cake, 'far:cone': cone, 'far:sprinkle': sprinkle };
