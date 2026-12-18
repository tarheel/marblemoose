import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * A unicorn for the Candy scene: a white horse, smooth and pearly, with a golden twisted horn, a pastel rainbow mane and
 * tail, and (for the ones that fly) feathered wings. Built from smooth shapes with a color per corner, facing +z,
 * standing on y = 0, about 2 high at the head. Parts are kept apart so they can move: the body (barrel, chest and
 * tail), the neck and head with horn and mane (from a pivot low in the chest), the tail alone (for the flyer), each leg
 * (hung from its hip, top at the origin), and each wing (from its shoulder, spreading along +x).
 * Used by the walking unicorn (life3d.ts and the realistic rig in candyLife3d.ts) and the flying ones (candySky3d.ts).
 */

const WHITE = 0xfbf7ff, HOOF = 0xd9c7a0, GOLD = 0xf2c14e, EYE = 0x2a1f35, PINK = 0xffb6d5;
export const MANE = [0xff8fb8, 0xffc27a, 0xfff08a, 0x9ce8a8, 0x8fd0ff, 0xc3a6ff];

/** A geometry with one color on every corner (non-indexed, with normals). */
function paint(g: THREE.BufferGeometry, color: number | ((p: THREE.Vector3) => number)): THREE.BufferGeometry {
  g = g.index ? g.toNonIndexed() : g;
  g.deleteAttribute('uv');
  const pos = g.getAttribute('position'), col = new Float32Array(pos.count * 3), c = new THREE.Color(), p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    c.setHex(typeof color === 'number' ? color : color(p.fromBufferAttribute(pos, i)));
    col[3 * i] = c.r; col[3 * i + 1] = c.g; col[3 * i + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const put = (g: THREE.BufferGeometry, at: number[], rot: number[] = [0, 0, 0], s: number[] = [1, 1, 1]) => {
  g.scale(s[0], s[1], s[2]); g.rotateX(rot[0]); g.rotateY(rot[1]); g.rotateZ(rot[2]); g.translate(at[0], at[1], at[2]); return g;
};
const ball = (r: number, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h);

/**
 * The body: barrel and chest, and (unless `tail` is false) the tail; with `head`, also the neck, head, horn and mane
 * in one piece. The walker (life3d.ts) draws the head as its own part (`unicornHead`, so it can nod and graze); the
 * flyer (candySky3d.ts) the head and the tail.
 */
export function unicornBody(head = false, tail = true): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Barrel and chest: a long soft body, a little fuller at the chest.
  parts.push(paint(put(ball(1, 22, 16), [0, 1.17, 0], [0, 0, 0], [0.32, 0.34, 0.74]), WHITE));
  parts.push(paint(put(ball(1, 16, 12), [0, 1.22, 0.36], [0, 0, 0], [0.29, 0.33, 0.36]), WHITE));
  parts.push(paint(put(ball(1, 16, 12), [0, 1.2, -0.4], [0, 0, 0], [0.3, 0.32, 0.36]), WHITE));
  if (head) parts.push(headParts());
  if (tail) parts.push(tailParts());
  return mergeGeometries(parts)!;
}

/** The neck, head, horn, ears, eyes and mane, with its pivot (UNICORN.head, low in the chest) at the origin. */
export function unicornHead(): THREE.BufferGeometry {
  const g = headParts(), [x, y, z] = UNICORN.head;
  g.translate(-x, -y, -z);
  return g;
}

/** The tail's locks, with its pivot (UNICORN.tail, at the rump) at the origin. */
export function unicornTail(): THREE.BufferGeometry {
  const g = tailParts(), [x, y, z] = UNICORN.tail;
  g.translate(-x, -y, -z);
  return g;
}

function headParts(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Neck: rising forward from the chest.
  const neck = new THREE.CylinderGeometry(0.15, 0.24, 0.8, 14, 4); put(neck, [0, 1.62, 0.62], [0.6, 0, 0]);
  parts.push(paint(neck, WHITE));
  // Head: a long skull and a softer muzzle, pointing forward and a little down.
  parts.push(paint(put(ball(1, 16, 12), [0, 1.98, 0.86], [0.5, 0, 0], [0.15, 0.17, 0.27]), WHITE));
  parts.push(paint(put(ball(1, 14, 10), [0, 1.86, 1.08], [0.9, 0, 0], [0.12, 0.13, 0.15]), (p) => (p.z > 1.17 ? PINK : WHITE)));
  // Eyes and ears.
  for (const s of [-1, 1]) {
    parts.push(paint(put(ball(0.035, 8, 6), [s * 0.12, 2.02, 0.93]), EYE));
    parts.push(paint(put(new THREE.ConeGeometry(0.05, 0.16, 8), [s * 0.08, 2.2, 0.76], [-0.2, 0, s * -0.25]), WHITE));
  }
  // The horn: a slender golden cone with a spiral groove (a twisted band of darker gold).
  const horn = new THREE.ConeGeometry(0.045, 0.42, 12, 10); put(horn, [0, 2.32, 0.92], [0.55, 0, 0]);
  parts.push(paint(horn, (p) => {
    const a = Math.atan2(p.x, p.z - 0.92), t = (a / (Math.PI * 2) + (p.y - 2.2) * 9) % 1;
    return ((t + 1) % 1) < 0.35 ? 0xd9a03a : GOLD;
  }));
  // Mane: soft locks down the neck, a band of each rainbow color.
  for (let k = 0; k < 9; k++) {
    // Along the back of the neck, standing out from it (the neck leans forward 0.6 rad).
    const t = k / 8, y = 2.0 - t * 0.6 + 0.565 * 0.16, z = 0.84 - t * 0.41 - 0.825 * 0.16;
    parts.push(paint(put(ball(1, 10, 8), [0, y, z], [0.6, 0, 0], [0.08, 0.17, 0.1]), MANE[k % MANE.length]));
  }
  parts.push(paint(put(ball(1, 10, 8), [0, 2.18, 0.98], [-0.6, 0, 0], [0.06, 0.12, 0.08]), MANE[0])); // forelock
  return mergeGeometries(parts)!;
}

function tailParts(): THREE.BufferGeometry {
  // Tail: curling locks behind, the same colors.
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 7; k++) {
    const t = k / 6, y = 1.28 - t * 0.55, z = -0.78 - Math.sin(t * 1.4) * 0.25;
    parts.push(paint(put(ball(1, 10, 8), [0, y, z], [0.4 + t, 0, 0], [0.08, 0.17, 0.09]), MANE[(k + 2) % MANE.length]));
  }
  return mergeGeometries(parts)!;
}

/** A leg hung from its hip (top at the origin): thigh, slim shin, a golden hoof. About 0.95 long. */
export function unicornLeg(): THREE.BufferGeometry {
  const thigh = new THREE.CylinderGeometry(0.075, 0.1, 0.42, 12, 2); thigh.translate(0, -0.21, 0);
  const shin = new THREE.CylinderGeometry(0.05, 0.065, 0.44, 10, 2); shin.translate(0, -0.62, 0);
  const hoof = new THREE.CylinderGeometry(0.06, 0.07, 0.1, 12, 1); hoof.translate(0, -0.89, 0);
  return mergeGeometries([paint(thigh, WHITE), paint(shin, WHITE), paint(hoof, HOOF)])!;
}

/**
 * A feathered wing from its shoulder, spreading along +x: three rows of long rounded feathers, white with pastel tips.
 * `w`, `h`: each feather's segments (the walker's wings, which fold against its body, use fewer).
 */
export function unicornWing(w = 10, h = 6): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let row = 0; row < 3; row++) {
    const n = 7 - row, len = 0.55 - row * 0.12;
    for (let k = 0; k < n; k++) {
      const x = 0.12 + k * (0.15 - row * 0.02), drop = row * 0.06;
      const f = put(ball(1, w, h), [x, -drop, -0.1 - len * 0.5 + row * 0.08], [0, -0.15 * k / n, 0], [0.06, 0.02, len * 0.5]);
      parts.push(paint(f, (p) => (p.z < -0.1 - len * 0.75 + row * 0.08 && row === 0 ? MANE[k % MANE.length] : 0xffffff)));
    }
  }
  return mergeGeometries(parts)!;
}

/** Where the legs hang from (hips), the wings' shoulders, the head's pivot (low in the chest) and the tail's (at the rump), in the body's frame. */
export const UNICORN = {
  head: [0, 1.38, 0.46] as [number, number, number],
  tail: [0, 1.3, -0.72] as [number, number, number],
  legs: [[0.16, 0.95, 0.45], [-0.16, 0.95, 0.45], [0.16, 0.95, -0.45], [-0.16, 0.95, -0.45]] as [number, number, number][],
  wings: [[0.18, 1.45, 0.25], [-0.18, 1.45, 0.25]] as [number, number, number][],
};

/** The unicorn's material: soft and pearly, a little sheen (vertex colors carry white, gold and the mane's colors). */
export function unicornMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0 });
  m.userData.keep = true;
  return m;
}
