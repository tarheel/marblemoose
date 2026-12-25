/**
 * A cat's coat: the skin with the fur's lie combed into it, and the fur itself as thin shells whose hairs lean along that
 * lie (tools/creatures/cat.py says which way it lies, how long it is and what color). The hairs are one small block of
 * noise read along the lie, so they blur into plain color far away instead of glittering.
 */
import * as THREE from 'three';
import type { Quality } from '../perf';
import { SHELLS } from './model';

let block: THREE.Data3DTexture | null = null;
/** 64 cubed of plain noise (one byte each), with its smaller copies for far away. */
function noise(): THREE.Data3DTexture {
  if (block) return block;
  const N = 64, a = new Uint8Array(N * N * N); let s = 9176263;
  for (let i = 0; i < a.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; a[i] = s >>> 24; }
  const t = new THREE.Data3DTexture(a, N, N, N); t.format = THREE.RedFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true;
  return (block = t);
}

const HEAD = /* glsl */`
#ifndef STRAND
#define STRAND 0.022   // how long a hair is
#define DEEP 0.27      // how much darker it is at its root than its tip
#endif
uniform sampler3D fNoise;
varying vec3 cP, cF;
varying float cFree;
/** How much hair there is here (about 0 to 1, the middle 0.5): noise drawn out along the lie. */
float hairs(float den) {
  const mat3 T = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);   // turned, so its own grid never lines up with the hairs
  vec3 q = T * cP * den, f = T * normalize(cF + vec3(1e-4)) * STRAND; float a = 0.0;
  for (int i = 0; i < 5; i++) a += texture(fNoise, q + f * (float(i) - 2.0)).r;
  return clamp(0.5 + (a * 0.2 - 0.5) * 2.3, 0.0, 1.0);
}`;
/** A coat's own photograph: `face`, the head seen from the front (tools/creatures/chart.py lays it out), and how far its eyes are shut (0 to 1). */
export interface Pelt { face: THREE.Texture; shut: { value: number } }
/** A blink: the photographed skin over the eye is drawn down across it, so where a point of the head looks in the picture moves. */
const LID = /* glsl */`
uniform float pShut;
vec2 lid(vec2 uv) {
  float x = (abs(uv.x * 13.0 - 6.5) - 1.72) / 0.78, y = uv.y * 14.0 + 24.5 - 31.9, h = 0.56 * sqrt(max(0.0, 1.0 - x * x)), edge = mix(h, -1.05 * h, pShut);
  if (y > edge && y < h + 1.2) y = h + (y - edge) * 1.2 / (h + 1.2 - edge);
  return vec2(uv.x, (y + 31.9 - 24.5) / 14.0);
}`;
const PELT_V = 'attribute vec3 aRaw, aRawN;\nvarying vec3 cRaw, cRawN;', PELT_F = /* glsl */`${LID}
uniform sampler2D pFace;
varying vec3 cRaw, cRawN;
/** The photographed coat over the painted one. */
vec3 pelt(vec3 paint, float fine, float tuft) {
  // Locks: the hairs lie together in strands, light along their backs and dark between, finer ones among them.
  vec3 c = paint * mix(1.0, mix(0.42, 1.5, smoothstep(0.2, 0.85, hairs(0.075) * 0.6 + tuft * 0.4)) * (0.9 + 0.2 * fine), smoothstep(0.2, 0.6, cFree));
  vec3 s = vec3(23.5, 29.6, 0.0) + (cRaw / 0.42 - vec3(23.5, 29.6, 0.0)) / 1.12;
  vec2 uv = vec2((s.z * (1.0 + 0.5 * max(0.0, 27.0 - s.x) / (abs(s.z) + 1.5)) + 6.5) / 13.0, (s.y - 24.5) / 14.0);
  vec4 f = texture2D(pFace, lid(uv));
  return mix(c, f.rgb, f.a * smoothstep(23.6, 25.2, s.x + (s.y - 29.0) * 0.8) * max(smoothstep(-0.25, 0.15, normalize(cRawN).x), step(27.5, s.x) * smoothstep(1.6, 1.2, length(vec2(abs(s.z) - 1.72, (s.y - 31.9) * 1.3)))));   // the lids' inner edges too
}`;
const VERT = '#include <common>\nattribute float aFree;\nattribute vec3 aFlow;\nvarying vec3 cP, cF;\nvarying float cFree;';

/** The bulge of an eye whose look is in the photograph: `r` across, its middle at `at` on the body as sculpted, whose head is scaled `by`. */
export function gaze(r: number, at: number[], by: number[], coat: Pelt): THREE.Mesh {
  const g = new THREE.SphereGeometry(r, 48, 36), p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv'), unit = (v: number, nape: number) => nape + (v / 0.42 - nape) / 1.12, a = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    uv.setXY(i, (unit(at[2] + p.getZ(i) / by[2], 0) + 6.5) / 13, (unit(at[1] + p.getY(i) / by[1], 29.6) - 24.5) / 14);
    a.set(1.2, n.getY(i), n.getZ(i)).normalize(); n.setXYZ(i, a.x, a.y, a.z);   // lit like the face round it
  }
  const m = new THREE.MeshStandardMaterial({ map: coat.face, emissiveMap: coat.face, emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.4 });
  m.onBeforeCompile = s => {
    s.uniforms.pShut = coat.shut;
    s.fragmentShader = s.fragmentShader.replace('void main() {', `${LID}\nvoid main() {`).replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, lid(vMapUv));\ndiffuseColor.rgb *= mix(1.0, 0.78, smoothstep(0.55, 0.78, length(vec2(abs(vMapUv.x * 13.0 - 6.5) - 1.72, (vMapUv.y * 14.0 - 7.4) * 1.35))));   // the lid round the eye is as dark as the fur it meets').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= texture2D(emissiveMap, lid(vEmissiveMapUv)).rgb;');
  };
  m.customProgramCacheKey = () => 'cat-gaze';
  return new THREE.Mesh(g, m);
}

/** Puts the photographed coat on a material that already has its fur. */
function wear(m: THREE.Material, coat: Pelt) {
  const was = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    was.call(m, s, r); Object.assign(s.uniforms, { pFace: { value: coat.face }, pShut: coat.shut });
    s.vertexShader = s.vertexShader.replace('void main() {', `${PELT_V}\nvoid main() {\ncRaw = aRaw; cRawN = aRawN;`);
    s.fragmentShader = '#define STRAND 0.06\n#define DEEP 0.06\n' + s.fragmentShader.replace('void main() {', `${PELT_F}\nvoid main() {`).replace('/* coat */', 'diffuseColor.rgb = pelt(diffuseColor.rgb, fine, tuft);')
      // Light scatters in among the hairs, most at the edges, so that fur in shadow never goes black.
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * (0.2 + 0.6 * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0));');
  };
}

/** The skin under the fur, streaked like it: all the coat there is at Simple. */
export function under(rough = 0.92, coat?: Pelt): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough });
  m.onBeforeCompile = s => {
    s.uniforms.fNoise = { value: noise() };
    s.vertexShader = s.vertexShader.replace('#include <common>', VERT).replace('#include <begin_vertex>', '#include <begin_vertex>\ncP = position; cF = aFlow; cFree = aFree;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat hs = smoothstep(0.04, 0.2, cFree), fine = hairs(0.62), tuft = hairs(0.24), h1 = tuft * 0.5 + fine * 0.5;\ndiffuseColor.rgb *= 1.0 + (h1 - 0.5) * 0.75 * hs;\n/* coat */')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.55, roughnessFactor, hs);');   // bare skin (nose, lids) shines a little
  };
  if (coat) wear(m, coat);
  m.customProgramCacheKey = () => `cat-under-${!!coat}`;
  return m;
}

/** One shell of the fur, `k` from the skin (0) to the tips (1). `len`: how thick the coat stands; `lean`: how far its hairs lie over. */
function shell(k: number, len: number, lean: number, rough: number, coat?: Pelt): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { fNoise: { value: noise() }, fK: { value: k }, fLen: { value: len }, fLean: { value: lean } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `${VERT}\nuniform float fK, fLen, fLean;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ncP = position; cF = aFlow; cFree = aFree; float fL = fLen * aFree * aFree;\ntransformed += (normal * fK * (1.0 - 0.3 * fK) + aFlow * fLean * fK * fK * min(1.0, 0.75 / (fL + 0.01))) * fL;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}\nuniform float fK;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
if (cFree < 0.06) discard;
float fine = hairs(0.62), tuft = hairs(0.15), st = fine * 0.72 + tuft * 0.28;
if (st < 0.2 + 0.5 * fK) discard;
diffuseColor.rgb *= mix(1.0 - DEEP, 1.0 + DEEP, fK) * (0.82 + 0.36 * fine);
/* coat */`);
  };
  if (coat) wear(m, coat);
  m.customProgramCacheKey = () => `cat-fur-${!!coat}`;
  return m;
}
export const fur = (q: Quality, len: number, lean: number, rough = 0.88, coat?: Pelt) => Array.from({ length: SHELLS[q] }, (_, i) => shell((i + 1) / SHELLS[q], len, lean, rough, coat));
