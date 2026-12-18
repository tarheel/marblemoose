import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { RealRigPart } from './real/types';

/**
 * The realistic Jupiter's models (src/real/jupiter.ts): cloud towers and puffs, storm ovals lying on the cloud deck, the
 * floaters and the probe that drift by, the moons in the sky and the light's surroundings. Original shapes; the only
 * photo is NASA's Cassini map of Jupiter (public domain), cut into the ground and the ovals by tools/jupiter/build.py.
 */

/** A geometry painted one vertex color per vertex, from its position (local, before it is moved). */
function painted(g: THREE.BufferGeometry, paint: (p: THREE.Vector3) => [number, number, number]): THREE.BufferGeometry {
  const pos = g.getAttribute('position'), col = new Float32Array(pos.count * 3), p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i); col.set(paint(p), 3 * i); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const keepOnly = (g: THREE.BufferGeometry, names: string[]) => { for (const n of Object.keys(g.attributes)) if (!names.includes(n)) g.deleteAttribute(n); return g; };
const place = (g: THREE.BufferGeometry, at: [number, number, number], s: [number, number, number] = [1, 1, 1], rot: [number, number, number] = [0, 0, 0]) =>
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...s)));

/** A repeatable random sequence in 0..1. */
const seeded = (seed: number) => { let x = seed * 9301 + 49297; return () => ((x = (x * 9301 + 49297) % 233280) / 233280); };
/** Smooth noise from a few sines, cheap and repeatable: about -1..1. */
const wobble = (x: number, y: number, z: number, k: number) =>
  (Math.sin(x * 2.1 * k + 1.3) * Math.sin(y * 1.7 * k + 0.4) + Math.sin(z * 2.6 * k + 2.2) * Math.sin(x * 1.3 * k - y * 0.9 * k)) * 0.5;

/**
 * One billow: a sphere pushed in and out by smooth noise, so its outline is lumpy. Shaded by vertex color: lighter on
 * top, a warmer, darker underside (the shadowed base of a cloud, where it sits in the haze).
 */
function billow(r: number, at: [number, number, number], squash = 1, seed = 0, detail = 3) {
  const g = mergeVertices(keepOnly(new THREE.IcosahedronGeometry(r, detail), ['position']));
  const pos = g.getAttribute('position'), p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const n = p.clone().normalize();
    const d = 1 + 0.16 * wobble(n.x + seed, n.y - seed, n.z + seed * 0.5, 2.2) + 0.07 * wobble(n.x * 3 - seed, n.y * 3, n.z * 3 + seed, 2.7);
    pos.setXYZ(i, p.x * d, p.y * d * squash, p.z * d);
  }
  place(g, at);
  return g;
}
/** The cloud's color from its height `y` in a cloud `h` high: a warm tan foot to white tops. */
const cloudTone = (y: number, h: number): [number, number, number] => {
  const t = Math.min(1, Math.max(0, y / h));
  return [0.78 + 0.22 * t, 0.66 + 0.33 * t, 0.52 + 0.45 * t];
};
function cloud(parts: THREE.BufferGeometry[], h: number) {
  const g = mergeGeometries(parts.map(p => painted(p, q => cloudTone(q.y, h))))!;
  parts.forEach(p => p.dispose());
  g.computeVertexNormals();
  return g;
}

export const JUPITER_PROPS = {
  /**
   * A towering storm cloud (the scenery's 12 high, 4.7 across the middle): a broad skirt of low billows spreading into the
   * deck, a leaning column of billows that narrows as it climbs, and a wide anvil of flattened lumps spread out at the
   * top, longer downwind. Placed by a fixed random draw, so every tower is the same model (instances turn and scale it).
   */
  thunderhead: () => {
    const rnd = seeded(7), parts: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 9; k++) {                                     // skirt
      const a = k / 9 * Math.PI * 2 + rnd() * 0.5, d = 2.6 + rnd() * 1.4;
      parts.push(billow(1.7 + rnd() * 0.8, [Math.cos(a) * d, 0.4 + rnd() * 0.5, Math.sin(a) * d], 0.6, k * 1.7, 1));
    }
    for (let k = 0; k < 10; k++) {                                    // column
      const t = k / 9, y = 2 + t * 7, w = 1.6 - t * 0.6, a = rnd() * Math.PI * 2;
      parts.push(billow(2.6 - t * 0.9 + rnd() * 0.4, [Math.cos(a) * w * (0.5 + rnd() * 0.5) + t * 0.8, y, Math.sin(a) * w * (0.5 + rnd() * 0.5)], 0.9, 10 + k * 1.3, 2));
    }
    for (let k = 0; k < 8; k++) {                                     // anvil
      const a = rnd() * Math.PI * 2, d = 1 + rnd() * 2.6;
      parts.push(billow(2.0 + rnd() * 0.6, [Math.cos(a) * d * 1.4 + 1.2, 10.4 + rnd() * 0.5, Math.sin(a) * d], 0.38, 30 + k * 2.1, 2));
    }
    return cloud(parts, 12);
  },
  /** A low heap of billows half sunk in the deck (0.9 high, 1.6 across the middle). */
  puff: () => cloud([
    billow(1.0, [0, 0.12, 0], 0.45, 0.3, 2), billow(0.7, [0.85, 0.1, 0.3], 0.5, 1.1, 1),
    billow(0.65, [-0.8, 0.08, -0.25], 0.5, 2.3, 1), billow(0.5, [0.15, 0.5, 0.1], 0.7, 3.1, 1),
  ], 0.9),
  /** A storm oval: a flat disc lying just above the clouds, its picture fading out at the rim (scenery: 2.6 across the middle). */
  oval: () => keepOnly(place(new THREE.CircleGeometry(2.7, 40), [0, 0.08, 0], [1, 0.66, 1], [-Math.PI / 2, 0, 0]), ['position', 'normal', 'uv']),
  /** A small white oval, the same way. */
  eddy: () => keepOnly(place(new THREE.CircleGeometry(1.25, 28), [0, 0.07, 0], [1, 0.8, 1], [-Math.PI / 2, 0, 0]), ['position', 'normal', 'uv']),
};

/** The clouds' material: lit by their vertex colors, matte, glowing a little with light scattered inside (so shade is soft). */
export function cloudMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, emissive: 0x3d2e22, emissiveIntensity: 0.55 });
}
/** An oval's material: its picture (rim fading to clear) laid over the clouds; drawn after the ground, never written to depth. */
export function ovalMaterial(map: THREE.Texture | null): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}

/* Passers-by. Each rig has the stylized rig's parts in order, with its pivots (life3d.ts): floater = bell, tendril (4);
   probe = the whole probe. */

function floaterBell() {
  // A ribbed, slightly see-through-looking gas bag: pale, with faint pink ribs and two glowing spots near the top.
  const g = new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), a = Math.atan2(z, x);
    const rib = 1 + 0.035 * Math.cos(a * 10);
    pos.setXYZ(i, x * 0.9 * rib, y * 0.75, z * 0.9 * rib);
  }
  painted(g, p => { const a = Math.atan2(p.z, p.x), rib = 0.5 + 0.5 * Math.cos(a * 10), top = Math.min(1, Math.max(0, p.y / 0.75));
    return [0.92 - rib * 0.05, 0.86 - rib * 0.12, 0.95 - rib * 0.05 + top * 0.03]; });
  const rim = painted(place(new THREE.TorusGeometry(0.6, 0.07, 6, 32), [0, -0.05, 0], [1, 1, 1], [Math.PI / 2, 0, 0]), () => [0.8, 0.66, 0.86]);
  const spots = [[0.35, 0.5, 0.55], [-0.4, 0.42, 0.5]].map(([x, y, z]) => painted(place(new THREE.SphereGeometry(0.1, 10, 6), [x, y, z]), () => [1, 0.85, 0.45]));
  const out = mergeGeometries([keepOnly(g, ['position', 'color']), keepOnly(rim, ['position', 'color']), ...spots.map(s => keepOnly(s, ['position', 'color']))])!;
  out.computeVertexNormals();
  return out;
}
function floaterTendril() {
  const g = painted(place(new THREE.CylinderGeometry(0.05, 0.012, 1.6, 6, 6), [0, -0.8, 0]), p => { const t = -p.y / 1.6; return [0.86 - t * 0.1, 0.76 - t * 0.15, 0.92 - t * 0.05]; });
  return keepOnly(g, ['position', 'normal', 'color']);
}
function probeBody() {
  const parts: THREE.BufferGeometry[] = [];
  // Canopy: orange and white gores, a little scalloped at the hem.
  const canopy = new THREE.SphereGeometry(1.3, 24, 8, 0, Math.PI * 2, 0, Math.PI * 0.38);
  const cp = canopy.getAttribute('position');
  for (let i = 0; i < cp.count; i++) { const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i), a = Math.atan2(z, x); const k = 1 + 0.03 * Math.abs(Math.sin(a * 6)) * (1 - y / 1.3); cp.setXYZ(i, x * k, y * 0.8, z * k); }
  parts.push(place(painted(canopy, p => (Math.floor(Math.atan2(p.z, p.x) / (Math.PI / 6) + 12) % 2 ? [0.95, 0.94, 0.9] : [0.9, 0.38, 0.16])), [0, 2.4, 0]));
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4;
    parts.push(place(painted(new THREE.CylinderGeometry(0.01, 0.01, 1.6, 3), () => [0.85, 0.85, 0.82]), [Math.cos(a) * 0.5, 1.75, Math.sin(a) * 0.5], [1, 1, 1], [Math.sin(a) * -0.5, 0, Math.cos(a) * 0.5]));
  }
  // Capsule: a scorched heat shield below, a bright metal body, an antenna.
  parts.push(place(painted(new THREE.ConeGeometry(0.44, 0.3, 24), () => [0.33, 0.26, 0.2]), [0, 0.62, 0], [1, 1, 1], [Math.PI, 0, 0]));
  parts.push(place(painted(new THREE.CylinderGeometry(0.3, 0.35, 0.36, 24), p => (p.y > 0.12 ? [0.7, 0.72, 0.76] : [0.86, 0.66, 0.24])), [0, 0.95, 0]));
  parts.push(place(painted(new THREE.CylinderGeometry(0.015, 0.015, 0.3, 4), () => [0.9, 0.9, 0.9]), [0.1, 1.25, 0]));
  const out = mergeGeometries(parts.map(p => keepOnly(p.index ? p.toNonIndexed() : p, ['position', 'color'])))!;
  out.computeVertexNormals();
  return out;
}

export function jupiterRigs(): Record<string, RealRigPart[]> {
  const soft = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, emissive: 0x2a1a30, emissiveIntensity: 0.6, side: THREE.DoubleSide });
  const kit = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide });
  return {
    floater: [{ geo: floaterBell(), mat: soft }, { geo: floaterTendril(), mat: soft }],
    probe: [{ geo: probeBody(), mat: kit }],
  };
}

/** Io and Europa, carried with the camera far off: discs facing the camera, lit on the sun's side. */
export function jupiterMoons(map: THREE.Texture, sunDir: THREE.Vector3): THREE.Object3D[] {
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, sunDir: { value: sunDir.clone().normalize() } },
    vertexShader: `
      varying vec2 vUv; varying vec2 vC; varying vec3 vRight; varying vec3 vUp; varying vec3 vToward;
      attribute vec2 disc;
      void main() {
        vUv = uv; vC = disc;
        vec4 mid = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * (mid + vec4(position.xy, 0.0, 0.0));
        gl_Position.z = gl_Position.w * 0.99998;
        vRight = (vec4(1.0, 0.0, 0.0, 0.0) * viewMatrix).xyz;
        vUp = (vec4(0.0, 1.0, 0.0, 0.0) * viewMatrix).xyz;
        vToward = -normalize((vec4(mid.xyz, 0.0) * viewMatrix).xyz);
      }`,
    fragmentShader: `
      uniform sampler2D map; uniform vec3 sunDir;
      varying vec2 vUv; varying vec2 vC; varying vec3 vRight; varying vec3 vUp; varying vec3 vToward;
      void main() {
        float r2 = dot(vC, vC);
        if (r2 > 1.0) discard;
        vec4 t = texture2D(map, vUv);
        vec3 n = normalize(vC.x * vRight + vC.y * vUp + sqrt(1.0 - r2) * vToward);
        float lit = smoothstep(-0.05, 0.3, dot(n, normalize(sunDir)));
        gl_FragColor = vec4(t.rgb * mix(0.3, 1.1, lit), t.a);        // the night side lit dimly by Jupiter itself
        #include <colorspace_fragment>
      }`,
    depthWrite: false, transparent: true, fog: false,
  });
  mat.userData.keep = true;
  const moon = (u0: number, at: THREE.Vector3, r: number) => {
    const g = new THREE.PlaneGeometry(2 * r, 2 * r);
    const uv = g.getAttribute('uv'), disc = new Float32Array(uv.count * 2);
    for (let i = 0; i < uv.count; i++) { disc[2 * i] = uv.getX(i) * 2 - 1; disc[2 * i + 1] = uv.getY(i) * 2 - 1; uv.setX(i, u0 + uv.getX(i) * 0.5); }
    g.setAttribute('disc', new THREE.BufferAttribute(disc, 2));
    const m = new THREE.Mesh(g, mat);
    m.position.copy(at).normalize().multiplyScalar(1500);
    m.frustumCulled = false; m.renderOrder = 3;
    return m;
  };
  // Io a little bigger and nearer the horizon on one side, Europa smaller and higher on the other: both in the usual views.
  return [moon(0, new THREE.Vector3(-0.3, 0.075, -0.95), 55), moon(0.5, new THREE.Vector3(-0.92, 0.1, -0.38), 38)];
}

/**
 * The light's surroundings: a deep blue sky overhead fading to tan haze at the horizon, and below it the bright sunlit
 * cloud deck, brightest toward the sun. Clouds below light the toys' undersides warmly.
 */
export function jupiterEnvScene(sunDir: THREE.Vector3): THREE.Scene {
  const mat = new THREE.ShaderMaterial({
    uniforms: { sunDir: { value: sunDir.clone().normalize() } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 sunDir; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 top = vec3(0.07, 0.09, 0.2), haze = vec3(0.8, 0.64, 0.48), deck = vec3(0.9, 0.8, 0.66);
        vec3 sky = mix(haze, top, smoothstep(0.0, 0.6, d.y));
        float side = dot(normalize(d.xz + 1e-4), normalize(sunDir.xz + 1e-4)) * 0.5 + 0.5;
        vec3 below = deck * mix(0.6, 1.05, side);
        gl_FragColor = vec4(mix(sky, below, smoothstep(0.03, -0.1, d.y)), 1.0);
      }`,
    side: THREE.BackSide,
  });
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), mat));
  return scene;
}
