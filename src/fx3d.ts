/**
 * Soft particles for the disasters (disasters3d.ts): smoke, dust, steam, spray, cloud and fire drawn as camera-facing
 * puffs from a soft noise texture, instead of solid spheres and cones. Each `Particles` is one instanced mesh and one
 * draw, made once at start (so the warm-up prepares its shader) and never resized. Cheap for an iPad: no lights, no
 * shadows, a fixed number of puffs, and the size of the largest puffs is capped so a few cannot fill the screen.
 *
 * Also the textures the disasters share: a puff atlas (four puffs, two by two), a ripple normal map for water, and a
 * soft round edge for the flood.
 */
import * as THREE from 'three';

/** A small value-noise with octaves, tileable over `period` (so a texture made from it wraps without a seam). */
function fbm(period: number, seed: number) {
  const P = period, h = (x: number, y: number) => {
    const xi = ((x % P) + P) % P, yi = ((y % P) + P) % P;
    let n = (xi * 374761393 + yi * 668265263 + seed * 1442695041) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (x: number, y: number, p: number) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const g = (a: number, b: number) => h((a % p + p) % p, (b % p + p) % p);
    const a = g(x0, y0), b = g(x0 + 1, y0), c = g(x0, y0 + 1), d = g(x0 + 1, y0 + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  return (x: number, y: number, oct = 5) => {
    let s = 0, amp = 0.5, f = 1, sum = 0;
    for (let o = 0; o < oct; o++) { s += noise(x * f * P, y * f * P, P * f) * amp; sum += amp; amp *= 0.5; f *= 2; }
    return s / sum;
  };
}

let puffTex: THREE.Texture | null = null;
/**
 * Four soft puffs of smoke in a 2x2 atlas: a lumpy round edge and billows inside, the billows' light and shade in the
 * colour channel, density in alpha. (Light from above is added in the shader, so a puff can turn.) Tinted by each puff's colour.
 */
export function puffTexture(): THREE.Texture {
  if (puffTex) return puffTex;
  const S = 128, N = 2 * S, c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d')!, img = ctx.createImageData(N, N), d = img.data;
  for (let k = 0; k < 4; k++) {
    const n = fbm(4, 11 + k * 7), ox = (k % 2) * S, oy = Math.floor(k / 2) * S;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S - 0.5, v = (y + 0.5) / S - 0.5, r = Math.hypot(u, v) * 2, a = Math.atan2(v, u);
      const edge = 0.72 + 0.22 * (n(Math.cos(a) * 0.25 + 0.5, Math.sin(a) * 0.25 + 0.5, 3) - 0.5) * 2;
      const body = n(u + 0.5, v + 0.5, 5);
      let dens = Math.max(0, 1 - r / edge);
      dens = Math.pow(dens, 0.8) * (0.45 + 0.9 * body);
      dens = Math.min(1, dens * 1.25);
      const lit = Math.max(0, Math.min(1, 0.5 + (body - 0.5) * 1.4));
      const i = ((oy + y) * N + ox + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = Math.round(255 * lit); d[i + 3] = Math.round(255 * dens);
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  puffTex = t;
  return t;
}

let rippleTex: THREE.Texture | null = null;
/** A tiling normal map of small choppy ripples, for flood and wave water (its offset is moved to make it flow). */
export function rippleNormals(): THREE.Texture {
  if (rippleTex) return rippleTex;
  const N = 128, n = fbm(8, 5), hgt = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) hgt[y * N + x] = n(x / N, y / N, 4);
  const c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d')!, img = ctx.createImageData(N, N), d = img.data;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const at = (a: number, b: number) => hgt[((b + N) % N) * N + ((a + N) % N)];
    const dx = (at(x + 1, y) - at(x - 1, y)) * 6, dy = (at(x, y + 1) - at(x, y - 1)) * 6, l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4;
    d[i] = Math.round((-dx / l * 0.5 + 0.5) * 255); d[i + 1] = Math.round((-dy / l * 0.5 + 0.5) * 255); d[i + 2] = Math.round((1 / l * 0.5 + 0.5) * 255); d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  rippleTex = t;
  return t;
}

/** A disc's soft edge as an alpha map: opaque in the middle, fading out over the outer `fade` of the radius (shared: never dispose). */
const discs = new Map<number, THREE.Texture>();
export function softDisc(fade = 0.18): THREE.Texture {
  const had = discs.get(fade);
  if (had) return had;
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d')!, g = ctx.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
  g.addColorStop(0, '#fff'); g.addColorStop(1 - fade, '#fff'); g.addColorStop(1, '#000');
  ctx.fillStyle = g; ctx.fillRect(0, 0, N, N);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace;
  discs.set(fade, t);
  return t;
}

/** What a puff does over its life. Colours are hex; `end` is the colour it turns to (fire cools from yellow to red). */
export interface Puff {
  /** Its largest size, in place of the pool's own limit (for a few huge ones). */
  most?: number;
  p: THREE.Vector3; v: THREE.Vector3;
  /** Size (across, in metres) at birth and at death. */
  size: number; grow: number;
  life: number;
  /** Peak opacity, and the share of life spent fading in. */
  alpha: number; fadeIn?: number;
  color: number; end?: number;
  /** Slows the puff (per second, 0 = keeps its speed); `rise` pushes it up (smoke is warm); `spin` turns it. */
  drag?: number; rise?: number; spin?: number;
  /** Circles round (cx, cz) at `w` radians a second (a tornado's dust). */
  orbit?: { cx: number; cz: number; w: number };
}

interface Live extends Puff { t: number; rot: number; frame: number; c0: THREE.Color; c1: THREE.Color; depth: number }

const VERT = /* glsl */`
attribute vec3 iPos;
attribute vec4 iColor;
attribute vec2 iSizeRot;
attribute float iFrame;
uniform float uStretch;
varying vec2 vUv;
varying vec4 vColor;
varying float vUp;
void main() {
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  float c = cos(iSizeRot.y), s = sin(iSizeRot.y);
  vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y);
  mv.xy += q * iSizeRot.x * vec2(1.0, uStretch);
  gl_Position = projectionMatrix * mv;
  // The puff turns with the quad; its light from above does not (vUp is the unturned height across the quad).
  vec2 cell = vec2(mod(iFrame, 2.0), floor(iFrame / 2.0)) * 0.5;
  vUv = vec2(cell.x + (position.x + 0.5) * 0.5, 1.0 - cell.y - (0.5 - position.y) * 0.5);
  vUp = q.y;
  vColor = iColor;
}`;

const FRAG = /* glsl */`
uniform sampler2D map;
uniform float uLight;
uniform float uAdd;
varying vec2 vUv;
varying vec4 vColor;
varying float vUp;
void main() {
  vec4 t = texture2D(map, vUv);
  float a = t.a * vColor.a;
  if (a < 0.004) discard;
  // Smoke is shaded by the texture's light and the scene's (a storm darkens it); fire is its own light.
  vec3 col = mix(vColor.rgb * (0.6 + 0.6 * t.r) * (0.8 + 0.5 * vUp) * uLight, vColor.rgb * (0.6 + 0.8 * t.r), uAdd);
  gl_FragColor = uAdd > 0.5 ? vec4(col * a, a) : vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** A pool of soft puffs, one draw. `additive` for fire and glow (bright where they overlap), else smoke and dust. */
export class Particles {
  readonly mesh: THREE.Mesh;
  private live: Live[] = [];
  private pos: Float32Array; private col: Float32Array; private sr: Float32Array; private fr: Float32Array;
  private attrs: THREE.InstancedBufferAttribute[];
  private geo: THREE.InstancedBufferGeometry;
  readonly mat: THREE.ShaderMaterial;
  /** Emission is scaled by this (Simple graphics halves it). */
  scale = 1;
  private v = new THREE.Vector3();

  constructor(private max: number, private additive: boolean, private biggest = 40) {
    const base = new THREE.PlaneGeometry(1, 1);
    const g = this.geo = new THREE.InstancedBufferGeometry();
    g.index = base.index; g.setAttribute('position', base.getAttribute('position'));
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.sr = new Float32Array(max * 2); this.fr = new Float32Array(max);
    this.attrs = [
      new THREE.InstancedBufferAttribute(this.pos, 3), new THREE.InstancedBufferAttribute(this.col, 4),
      new THREE.InstancedBufferAttribute(this.sr, 2), new THREE.InstancedBufferAttribute(this.fr, 1),
    ];
    for (const a of this.attrs) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.attrs[0]); g.setAttribute('iColor', this.attrs[1]); g.setAttribute('iSizeRot', this.attrs[2]); g.setAttribute('iFrame', this.attrs[3]);
    g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: puffTexture() }, uLight: { value: 1 }, uAdd: { value: additive ? 1 : 0 }, uStretch: { value: additive ? 1.6 : 1 } },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: additive ? THREE.CustomBlending : THREE.NormalBlending,
    });
    if (additive) { this.mat.blendSrc = THREE.OneFactor; this.mat.blendDst = THREE.OneFactor; this.mat.blendEquation = THREE.AddEquation; }
    else { this.mat.premultipliedAlpha = false; }
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 1002 : 1001;
  }

  get count() { return this.live.length; }

  /** Adds a puff (dropped at random by `scale`; when full, the oldest goes). */
  emit(p: Puff) {
    if (this.scale < 1 && Math.random() > this.scale) return;
    if (this.live.length >= this.max) this.live.shift();
    this.live.push({
      ...p, p: p.p.clone(), v: p.v.clone(), t: 0, rot: Math.random() * Math.PI * 2, frame: Math.floor(Math.random() * 4),
      c0: new THREE.Color(p.color), c1: new THREE.Color(p.end ?? p.color), depth: 0,
    });
  }

  clear() { this.live = []; this.geo.instanceCount = 0; }

  /** Moves the puffs on and writes them for drawing, far ones first (smoke blends right only that way). */
  update(dt: number, camera: THREE.Camera, light = 1) {
    this.mat.uniforms.uLight.value = light;
    const cam = camera.position, c = new THREE.Color();
    this.live = this.live.filter(q => (q.t += dt) < q.life);
    for (const q of this.live) {
      if (q.drag) q.v.multiplyScalar(Math.exp(-q.drag * dt));
      if (q.rise) q.v.y += q.rise * dt;
      q.p.addScaledVector(q.v, dt);
      if (q.orbit) {
        const a = q.orbit.w * dt, dx = q.p.x - q.orbit.cx, dz = q.p.z - q.orbit.cz, cs = Math.cos(a), sn = Math.sin(a);
        q.p.x = q.orbit.cx + dx * cs - dz * sn; q.p.z = q.orbit.cz + dx * sn + dz * cs;
      }
      q.rot += (q.spin ?? 0.3) * dt;
      q.depth = this.additive ? 0 : this.v.copy(q.p).sub(cam).lengthSq();
    }
    if (!this.additive) this.live.sort((a, b) => b.depth - a.depth);
    this.live.forEach((q, i) => {
      const k = q.t / q.life, fi = q.fadeIn ?? 0.12;
      const env = k < fi ? k / fi : Math.pow(1 - (k - fi) / (1 - fi), 1.2);
      const size = Math.min(q.most ?? this.biggest, q.size + (q.grow - q.size) * (1 - (1 - k) * (1 - k)));
      c.copy(q.c0).lerp(q.c1, Math.min(1, k * 1.4));
      this.pos[3 * i] = q.p.x; this.pos[3 * i + 1] = q.p.y; this.pos[3 * i + 2] = q.p.z;
      this.col[4 * i] = c.r; this.col[4 * i + 1] = c.g; this.col[4 * i + 2] = c.b; this.col[4 * i + 3] = q.alpha * env;
      this.sr[2 * i] = size; this.sr[2 * i + 1] = q.rot; this.fr[i] = q.frame;
    });
    this.geo.instanceCount = this.live.length;
    for (const a of this.attrs) { a.needsUpdate = true; a.clearUpdateRanges(); a.addUpdateRange(0, this.live.length * a.itemSize); }
  }
}

const NOISE3 = /* glsl */`
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm3(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 1.7; a *= 0.5; } return s / 0.9375; }
`;

/**
 * The tornado's funnel as a turning column of cloud: a lathed shell (narrow at the ground, flaring into the cloud base)
 * whose density is moving noise, wound round it and climbing. The vertex shader bulges it in and out with the same
 * noise and lets the column snake a little, so its outline is never a clean turned shape; the fragment shader thins it
 * where you see it edge on, with ragged noisy edges, browns the lower part (`dirt`, the debris it carries), and melts
 * the top into the cloud. `uReach` (0 to 1) is how far down from the cloud it has come, with a ragged tip, so it can
 * reach down to the ground as it forms. One draw per shell.
 */
export function funnelMaterial(color: number, dirt: number, opacity: number, speed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uLight: { value: 1 }, uLevel: { value: 1 }, uReach: { value: 1 }, uColor: { value: new THREE.Color(color) }, uDirt: { value: new THREE.Color(dirt) }, uOpacity: { value: opacity }, uSpeed: { value: speed } },
    vertexShader: NOISE3 + /* glsl */`
      uniform float uTime, uSpeed;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv = uv;
        float k = uv.y, a = uv.x * 6.2831853 + uTime * uSpeed;
        vec3 radial = normalize(vec3(position.x, 0.0, position.z) + vec3(1e-4, 0.0, 0.0));
        float bulge = (vnoise(vec3(cos(a) * 1.5, sin(a) * 1.5, k * 9.0 - uTime * 1.1)) - 0.5) * (0.5 + 1.6 * k);
        vec3 p = position + radial * bulge;
        // The column snakes: each height is pushed sideways a little, most at mid height, slowly changing.
        float s = k * (1.0 - k) * 4.0;
        p.x += s * 1.6 * sin(k * 4.0 + uTime * 0.6); p.z += s * 1.2 * cos(k * 3.3 + uTime * 0.45);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: NOISE3 + /* glsl */`
      uniform float uTime, uLight, uLevel, uReach, uOpacity, uSpeed; uniform vec3 uColor, uDirt;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        float a = vUv.x * 6.2831853 + uTime * uSpeed - vUv.y * 5.0, R = 1.6 + vUv.y * 1.2;
        vec3 p = vec3(cos(a) * R * 1.6, sin(a) * R * 1.6, vUv.y * 4.0 - uTime * 1.3);
        float n = fbm3(p), streak = fbm3(vec3(cos(a) * 4.0, sin(a) * 4.0, vUv.y * 2.0 - uTime * 0.6));
        float dens = smoothstep(0.22, 0.6, n * 0.7 + streak * 0.4);
        // Soft, ragged edges: thin where the shell is seen edge on, eaten into by the noise.
        float face = abs(dot(vN, vV));
        float edge = smoothstep(0.02, 0.5, face + (n - 0.5) * 0.45);
        // How far down it reaches, with a ragged tip; and the top melting into the cloud.
        float tip = 1.0 - uReach + (n - 0.5) * 0.12;
        float reach = smoothstep(tip - 0.04, tip + 0.08, vUv.y);
        float top = 1.0 - smoothstep(0.45 + 0.15 * n, 0.95, vUv.y);
        float alpha = (0.3 + 0.7 * dens) * uOpacity * edge * reach * top * smoothstep(0.0, 0.05, vUv.y) * uLevel;
        if (alpha < 0.004) discard;
        vec3 col = mix(uDirt, uColor, smoothstep(0.0, 0.35, vUv.y)) * (0.55 + 0.7 * n) * (0.7 + 0.4 * face) * uLight;
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
}

/** The funnel's shape: radius by height (0 at the ground, 1 at the cloud base), narrow, then flaring wide into the cloud. */
export function funnelGeometry(height: number, foot: number, top: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 80; i++) {
    const k = i / 80, y = k * height;
    const r = foot * (1 + 0.6 * Math.exp(-k * 30)) + (top - foot) * Math.pow(k, 2.6) + (k > 0.7 ? Math.pow((k - 0.7) / 0.3, 2) * top * 1.6 : 0);
    pts.push(new THREE.Vector2(r, y));
  }
  return new THREE.LatheGeometry(pts, 96);
}

/** A lumpy rock (meteor, hailstone, ice): an icosahedron pushed in and out by smooth bumps, `rough` of its radius. */
export function lumpy(r: number, detail: number, rough: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, detail), pos = g.getAttribute('position') as THREE.BufferAttribute, v = new THREE.Vector3();
  const w = [0, 1, 2, 3, 4].map(() => ({ d: new THREE.Vector3().randomDirection(), f: 1.5 + Math.random() * 3, ph: Math.random() * 6 }));
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let k = 0;
    for (const b of w) k += Math.sin(v.dot(b.d) * b.f + b.ph) / w.length;
    v.multiplyScalar(r * (1 + rough * k));
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

let furTex: THREE.Texture | null = null;
/** Fur: fine streaks along one direction, light and dark, for an animal's coat (as a colour map and its bump). */
export function furTexture(): THREE.Texture {
  if (furTex) return furTex;
  const N = 128, n = fbm(16, 3), m = fbm(4, 9), c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d')!, img = ctx.createImageData(N, N), d = img.data;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const streak = n(x / N, (y / N) * 0.25, 3), patch = m(x / N, y / N, 3), v = Math.max(0, Math.min(1, 0.55 + (streak - 0.5) * 1.2 + (patch - 0.5) * 0.4)), i = (y * N + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = Math.round(255 * (0.55 + 0.45 * v)); d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(8, 4);
  furTex = t;
  return t;
}

let scaleTex: THREE.Texture | null = null;
/** Leathery scales in a diamond pattern (a beaver's tail), as a colour map and its bump. */
export function scaleTexture(): THREE.Texture {
  if (scaleTex) return scaleTex;
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d')!, img = ctx.createImageData(N, N), d = img.data, S = 16;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + y) / S, v = (x - y + N) / S, fu = u - Math.floor(u), fv = v - Math.floor(v);
    const edge = Math.min(fu, 1 - fu, fv, 1 - fv), val = Math.min(1, edge * 6) * (0.85 + Math.random() * 0.15), i = (y * N + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = Math.round(255 * (0.35 + 0.65 * val)); d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  scaleTex = t;
  return t;
}

/**
 * A volcano: a rugged cone `tall` high over its foot, with a crater at the top, its slopes streaked with lava channels
 * (an emissive map: turn `emissiveIntensity` up as it erupts). It reaches `sink` below its foot so it can rise out of
 * the ground or the sea. `foot`: its radius at the foot. Origin at its foot's middle.
 */
export function volcanoMesh(tall: number, sink: number, foot = tall * 1.5): THREE.Mesh {
  const R = foot, pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 30; i++) {
    const k = i / 30, y = -sink + (tall + sink) * k;
    const r = 3.2 + (R - 3.2) * (0.35 * (1 - k) + 0.65 * Math.pow(1 - k, 1.9)) + (y < 0 ? (-y / sink) * R * 0.3 : 0);
    pts.push(new THREE.Vector2(r, y));
  }
  pts.push(new THREE.Vector2(2.6, tall - 0.4), new THREE.Vector2(0.01, tall - 2.5));          // the crater's lip, and its bowl
  const g = new THREE.LatheGeometry(pts, 64), pos = g.getAttribute('position') as THREE.BufferAttribute, n = fbm(8, 21), v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const a = Math.atan2(v.z, v.x) / (2 * Math.PI) + 0.5, r = Math.hypot(v.x, v.z), k = Math.max(0, Math.min(1, v.y / tall));
    const bump = (n(a, k * 0.5, 4) - 0.5) * 2, ridge = Math.sin(a * 2 * Math.PI * 9 + bump * 3) * 0.5;
    const s = 1 + (bump * 0.18 + ridge * 0.08) * (r > 3 ? 1 : 0.2);
    pos.setXYZ(i, v.x * s, v.y + bump * 0.6 * (1 - k), v.z * s);
  }
  g.computeVertexNormals();
  // Lava channels: wavering lines from the rim down the slopes, bright at the top, fading lower.
  const W = 256, H = 128, c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  for (let k = 0; k < 9; k++) {
    let x = Math.random() * W;
    const len = H * (0.35 + Math.random() * 0.5);
    for (let y = 0; y < len; y += 2) {
      x += (Math.random() - 0.5) * 3;
      const f = 1 - y / len;                                       // the canvas's top is the cone's top (flipY)
      ctx.fillStyle = `rgba(255,${Math.round(90 + 100 * f)},20,${0.3 + 0.7 * f})`;
      ctx.fillRect((x + W) % W - 1.5, y, 3 + 2 * f, 2);
    }
  }
  const lava = new THREE.CanvasTexture(c); lava.colorSpace = THREE.SRGBColorSpace; lava.wrapS = THREE.RepeatWrapping;
  const rock = furTexture().clone(); rock.repeat.set(10, 3); rock.needsUpdate = true;
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x4a4440, roughness: 1, flatShading: true, emissive: 0xffffff, emissiveMap: lava, emissiveIntensity: 0, bumpMap: rock, bumpScale: 3 }));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
