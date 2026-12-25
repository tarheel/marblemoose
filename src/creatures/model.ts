/**
 * The giant creatures' bodies: loads what tools/creatures/bake.py made (public/creatures/<name>.bin: one skin with its
 * bones, baked shade and colors), and makes the materials they wear: rough hide or rock with fine grain, clear ice and
 * candy, and fur or moss as thin shells. Moved by src/creatures/view.ts. Notes: docs/handoffs/CREATURES.md.
 */
import * as THREE from 'three';
import type { Quality } from '../perf';

export interface Mark { bone: string; at: [number, number, number]; r: number }
export interface Body { name: string; geo: THREE.BufferGeometry; fur: THREE.BufferGeometry; bones: [string, string | null, [number, number, number]][]; marks: Record<string, Mark>; /** How much each bone's part is scaled from the body as sculpted, and where the marks were on that. */ from?: { by: Record<string, number[]>; marks: Record<string, Mark> } }

const base = () => ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/') + 'creatures/';
const bodies = new Map<string, Promise<Body>>();

/** Fetches a body (once). */
export function body(name: string): Promise<Body> {
  let b = bodies.get(name);
  if (!b) {
    b = fetch(`${base()}${name}.bin`).then(r => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.arrayBuffer(); }).then(a => read(name, a));
    b.catch(() => bodies.delete(name));                               // try again next time
    bodies.set(name, b);
  }
  return b;
}

/** The same body in another coat (<name>-<coat>.bin: only its colors and free channel). */
export function inCoat(name: string, coat: string): Promise<Body> {
  const key = `${name}-${coat}`; let b = bodies.get(key);
  if (!b) {
    b = Promise.all([body(name), fetch(`${base()}${key}.bin`).then(r => { if (!r.ok) throw new Error(`${key}: ${r.status}`); return r.arrayBuffer(); })]).then(([o, a]) => {
      const c = colors(new Uint8Array(a)), dress = (g: THREE.BufferGeometry) => { const n = new THREE.BufferGeometry(); for (const [k, v] of Object.entries(g.attributes)) n.setAttribute(k, v); n.setIndex(g.index); n.setAttribute('color', c.rgb); n.setAttribute('aFree', c.free); return n; };
      return { ...o, geo: dress(o.geo), fur: dress(o.fur) };
    });
    b.catch(() => bodies.delete(key)); bodies.set(key, b);
  }
  return b;
}
/** Fetches a picture a coat wears (public/creatures/<file>). */
export async function picture(file: string): Promise<THREE.Texture> {
  const t = await new THREE.TextureLoader().loadAsync(base() + file); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** sRGB bytes with a free fourth channel, as the two attributes the materials read. */
function colors(srgb: Uint8Array) {
  const n = srgb.length / 4, rgb = new Float32Array(n * 3), free = new Float32Array(n), lin = (b: number) => { const c = b / 255; return c < 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) rgb[3 * i + j] = lin(srgb[4 * i + j]); free[i] = srgb[4 * i + 3] / 255; }
  return { rgb: new THREE.BufferAttribute(rgb, 3), free: new THREE.BufferAttribute(free, 1) };
}

/** Reads the file: a header (sizes, bones, marks), then packed positions, normals, colors, bone numbers and weights, triangles. */
export function read(name: string, buf: ArrayBuffer): Body {
  const v = new DataView(buf);
  if (v.getUint32(0, false) !== 0x43525431) throw new Error(`${name}: not a creature`);
  const len = v.getUint32(4, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len))) as { verts: number; tris: number; wide: boolean; flow?: boolean; lo: number[]; hi: number[]; bones: Body['bones']; marks: Body['marks'] };
  let o = 8 + len; const n = h.verts, q = new Uint16Array(buf, o, n * 3), pos = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) pos[i] = h.lo[i % 3] + (q[i] / 65535) * (h.hi[i % 3] - h.lo[i % 3]);
  o += Math.ceil(n * 6 / 4) * 4;
  const nor = new Int8Array(buf, o, n * 4); o += n * 4;
  const col = colors(new Uint8Array(buf, o, n * 4)), free = col.free.array; o += n * 4;
  const ix = new Uint8Array(buf, o, n * 4); o += n * 4;
  const w = new Uint8Array(buf, o, n * 4); o += n * 4;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nor, 4), 3, 0, true));
  // The color's fourth channel is not opacity but the body's own (fur length, clearness, glow): kept apart as `aFree`.
  geo.setAttribute('color', col.rgb); geo.setAttribute('aFree', col.free);
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(ix, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4, true));
  geo.setIndex(new THREE.BufferAttribute(h.wide ? new Uint32Array(buf, o, h.tris * 3) : new Uint16Array(buf, o, h.tris * 3), 1));
  // Which way the fur lies (a cat's).
  if (h.flow) { const at = o + Math.ceil(h.tris * 3 * (h.wide ? 4 : 2) / 4) * 4; geo.setAttribute('aFlow', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int8Array(buf, at, n * 4), 4), 3, 0, true)); }
  // Fur shells draw only the triangles that grow any.
  const all = geo.index!.array, furry: number[] = []; for (let i = 0; i < all.length; i += 3) if (Math.max(free[all[i]], free[all[i + 1]], free[all[i + 2]]) > 0.04) furry.push(all[i], all[i + 1], all[i + 2]);
  const fur = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(geo.attributes)) fur.setAttribute(n, a); fur.setIndex(h.wide ? new THREE.Uint32BufferAttribute(furry, 1) : new THREE.Uint16BufferAttribute(furry, 1));
  return { name, geo, fur, bones: h.bones, marks: h.marks };
}

/** A body ready to move: `bones` by name (each turned from no turn at all, in the creature's own axes), `rest` where each stood. */
export class Rig {
  readonly group = new THREE.Group();
  readonly bones: Record<string, THREE.Bone> = {};
  readonly rest: Record<string, THREE.Vector3> = {};
  readonly skins: THREE.SkinnedMesh[] = [];
  readonly skeleton: THREE.Skeleton;
  constructor(readonly body: Body, mats: THREE.Material[]) {
    const list: THREE.Bone[] = [];
    for (const [name, parent, at] of body.bones) {
      const b = new THREE.Bone(); b.name = name; this.bones[name] = b; this.rest[name] = new THREE.Vector3(...at); list.push(b);
      b.position.set(...at);
      if (parent) { b.position.sub(this.rest[parent]); this.bones[parent].add(b); } else this.group.add(b);
    }
    this.group.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(list);
    mats.forEach((m, i) => {
      const s = new THREE.SkinnedMesh(i ? body.fur : body.geo, m); s.bind(this.skeleton, new THREE.Matrix4()); s.frustumCulled = false;
      s.castShadow = i === 0; s.receiveShadow = true; if (i) s.renderOrder = i;
      this.group.add(s); this.skins.push(s);
    });
  }
  /** Another mesh on the same bones, over the rest. */
  wear(geo: THREE.BufferGeometry, m: THREE.Material) {
    const s = new THREE.SkinnedMesh(geo, m); s.bind(this.skeleton, new THREE.Matrix4()); s.frustumCulled = false; s.receiveShadow = true; this.group.add(s); this.skins.push(s);
  }
  /** Hangs something on a bone at a mark (an eye, a light). */
  hang(mark: string, o: THREE.Object3D): THREE.Object3D {
    const m = this.body.marks[mark]; o.position.set(...m.at).sub(this.rest[m.bone]); this.bones[m.bone].add(o); return o;
  }
  dispose() { this.skeleton.dispose(); }
}

/* ---------- What they wear ---------- */

const NOISE = /* glsl */`
float cH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cN(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cH(i), cH(i + vec3(1,0,0)), f.x), mix(cH(i + vec3(0,1,0)), cH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(cH(i + vec3(0,0,1)), cH(i + vec3(1,0,1)), f.x), mix(cH(i + vec3(0,1,1)), cH(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;

export interface Hide {
  rough: number; metal?: number;
  /** Fine grain: how many bumps a unit, how deep, and how much it varies the color. */
  grain?: number; bump?: number; mottle?: number;
  /** Light coming through at the edges (ice, candy, jelly): its color and strength; `through`: opacity of the thickest part (1: solid). */
  rim?: number; rimK?: number; through?: number;
  /** The free channel glows in this color. */
  glow?: number; glowK?: number;
  clearcoat?: number;
}

/** The skin's own material. */
export function hide(o: Hide): THREE.MeshStandardMaterial {
  const opts: THREE.MeshPhysicalMaterialParameters = { vertexColors: true, roughness: o.rough, metalness: o.metal ?? 0 };
  const see = (o.through ?? 1) < 1; if (see) { opts.transparent = true; opts.opacity = o.through; }
  const m = o.clearcoat ? new THREE.MeshPhysicalMaterial({ ...opts, clearcoat: o.clearcoat, clearcoatRoughness: 0.08 }) : new THREE.MeshStandardMaterial(opts);
  const rim = new THREE.Color(o.rim ?? 0), glow = new THREE.Color(o.glow ?? 0), u = { cGlow: { value: o.glowK ?? 0 }, cRimK: { value: o.rimK ?? 0 } };
  m.userData.u = u;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, { cRim: { value: rim }, cGlowC: { value: glow }, cGrain: { value: new THREE.Vector3(o.grain ?? 4, o.bump ?? 0, o.mottle ?? 0) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFree;\nvarying vec3 cP;\nvarying float cFree;').replace('#include <begin_vertex>', '#include <begin_vertex>\ncP = position; cFree = aFree;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 cP;\nvarying float cFree;\nuniform vec3 cRim, cGlowC, cGrain;\nuniform float cGlow, cRimK;\n${NOISE}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat cG = cN(cP * cGrain.x) * 0.6 + cN(cP * cGrain.x * 2.7) * 0.4;\ndiffuseColor.rgb *= 1.0 + (cG - 0.5) * 2.0 * cGrain.z;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition); float hx = dFdx(cG), hy = dFdy(cG);
  vec3 r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1) * (gl_FrontFacing ? 1.0 : -1.0);
  float far = clamp(1.6 - length(fwidth(cP)) * cGrain.x * 1.4, 0.0, 1.0);
  vec3 gr = sign(det) * (hx * r1 + hy * r2) * cGrain.y * far; normal = normalize(abs(det) * normal - gr); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ float fr = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.0);
  totalEmissiveRadiance += cGlowC * cFree * cGlow; diffuseColor.rgb = mix(diffuseColor.rgb, cRim, clamp(fr * cRimK, 0.0, 1.0));${see ? '\n  diffuseColor.a = mix(diffuseColor.a, 1.0, fr * 0.7);' : ''} }`);
  };
  m.customProgramCacheKey = () => `creature-hide-${see}`;
  return m;
}

/** Fur or moss: shell `k` (0..1, skin to tip) of `len`; the free channel says how long it grows where. `droop`: how much it hangs. */
export function furShell(k: number, len: number, density: number, droop: number, rough = 0.95): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { fK: { value: k }, fLen: { value: len }, fDen: { value: density }, fDroop: { value: droop } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFree;\nuniform float fK, fLen, fDroop;\nvarying vec3 cP;\nvarying float cFree;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\ncP = position; cFree = aFree;
transformed += normal * fLen * aFree * fK + (vec3(-1.0, -0.35, 0.0) - normal * dot(vec3(-1.0, -0.35, 0.0), normal)) * fLen * aFree * fDroop * fK * fK;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 cP;\nvarying float cFree;\nuniform float fK, fDen;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
if (cFree < 0.04) discard;
float st = cN(cP * fDen) * 0.75 + cN(cP * fDen * 0.31 + 7.0) * 0.25;
if (st < 0.22 + 0.55 * fK) discard;
diffuseColor.rgb *= mix(0.62, 1.22, fK) * (0.8 + 0.4 * cN(cP * fDen * 0.5 + 3.0));`);
  };
  m.customProgramCacheKey = () => 'creature-fur';
  return m;
}
/** How many shells of fur each graphics level draws. */
export const SHELLS: Record<Quality, number> = { simple: 0, nice: 7, best: 12 };
export const shells = (q: Quality, len: number, density: number, droop: number) => Array.from({ length: SHELLS[q] }, (_, i) => furShell((i + 1) / SHELLS[q], len, density, droop));

/* ---------- Eyes ---------- */

export interface EyeLook { iris: number; rim: number; white: number; pupil: 'round' | 'cat' | 'slit' | 'bar'; size: number; glow?: number; iris2?: number; /** How wide open a cat's pupil is (times). */ wide?: number; /** The lid's shade on it and a glint. */ wet?: boolean }
const eyeTex = new Map<string, THREE.Texture>();
function eyeTexture(e: EyeLook): THREE.Texture {
  const key = JSON.stringify(e); let t = eyeTex.get(key);
  if (t) return t;
  const c = document.createElement('canvas'), S = 512; c.width = c.height = S;
  const g = c.getContext('2d')!, hex = (h: number) => '#' + h.toString(16).padStart(6, '0'), mid = S / 2, r = S * 0.5 * e.size;
  g.fillStyle = hex(e.white); g.fillRect(0, 0, S, S);
  const gr = g.createRadialGradient(mid, mid, r * 0.15, mid, mid, r);
  gr.addColorStop(0, hex(e.iris2 ?? e.iris)); gr.addColorStop(0.45, hex(e.iris)); gr.addColorStop(0.86, hex(e.iris)); gr.addColorStop(1, hex(e.rim));
  g.fillStyle = gr; g.beginPath(); g.arc(mid, mid, r, 0, 7); g.fill();
  let sd = 5; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) {                                    // the iris's fine rays
    const a = rnd() * 6.283, r0 = r * (0.25 + rnd() * 0.2), r1 = r * (0.6 + rnd() * 0.33);
    g.strokeStyle = rnd() < 0.5 ? 'rgba(255,255,230,0.16)' : 'rgba(30,15,0,0.16)'; g.lineWidth = 1 + rnd() * 2.5;
    g.beginPath(); g.moveTo(mid + Math.cos(a) * r0, mid + Math.sin(a) * r0); g.lineTo(mid + Math.cos(a) * r1, mid + Math.sin(a) * r1); g.stroke();
  }
  g.fillStyle = '#060505'; g.beginPath();
  if (e.pupil === 'round') g.arc(mid, mid, r * 0.42, 0, 7); else if (e.pupil === 'cat') { const w = r * 0.34 * (e.wide ?? 1), h = r * 0.5; g.moveTo(mid, mid - h); g.bezierCurveTo(mid + w, mid - h * 0.45, mid + w, mid + h * 0.45, mid, mid + h); g.bezierCurveTo(mid - w, mid + h * 0.45, mid - w, mid - h * 0.45, mid, mid - h); } else if (e.pupil === 'slit') g.ellipse(mid, mid, r * 0.2, r * 0.82, 0, 0, 7); else g.ellipse(mid, mid, r * 0.7, r * 0.24, 0, 0, 7);
  g.fill();
  if (e.wet) {
    const shade = g.createLinearGradient(0, mid - r, 0, mid + r * 0.1); shade.addColorStop(0, 'rgba(8,6,4,0.85)'); shade.addColorStop(0.45, 'rgba(8,6,4,0.35)'); shade.addColorStop(1, 'rgba(8,6,4,0)'); g.fillStyle = shade; g.fillRect(0, 0, S, S);
    const glint = g.createRadialGradient(mid - r * 0.2, mid - r * 0.27, 0, mid - r * 0.2, mid - r * 0.27, r * 0.1); glint.addColorStop(0, 'rgba(255,255,255,0.95)'); glint.addColorStop(0.55, 'rgba(255,255,255,0.85)'); glint.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = glint; g.fillRect(0, 0, S, S);
  }
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; eyeTex.set(key, t); return t;
}
/** An eyeball of radius `r` looking along +x. */
export function eye(r: number, look: EyeLook): THREE.Group {
  const geo = new THREE.SphereGeometry(r, 32, 24), p = geo.getAttribute('position'), uv = geo.getAttribute('uv');
  for (let i = 0; i < p.count; i++) {                                 // the picture laid on from the front, squeezed behind
    const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r, a = Math.acos(Math.max(-1, Math.min(1, x))) / Math.PI, d = Math.hypot(y, z) || 1;
    uv.setXY(i, 0.5 - (z / d) * Math.min(0.499, a), 0.5 + (y / d) * Math.min(0.499, a));
  }
  const map = eyeTexture(look), ball = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03, emissive: look.glow ? 0xffffff : 0, emissiveMap: look.glow ? map : null, emissiveIntensity: look.glow ?? 0 }));
  const g = new THREE.Group(); g.add(ball); g.userData.ball = ball; return g;
}
