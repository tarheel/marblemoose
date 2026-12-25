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
uniform sampler3D fNoise;
varying vec3 cP, cF;
varying float cFree;
/** How much hair there is here (about 0 to 1, the middle 0.5): noise drawn out along the lie. */
float hairs(float den) {
  const mat3 T = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);   // turned, so its own grid never lines up with the hairs
  vec3 q = T * cP * den, f = T * normalize(cF + vec3(1e-4)) * 0.022; float a = 0.0;
  for (int i = 0; i < 5; i++) a += texture(fNoise, q + f * (float(i) - 2.0)).r;
  return clamp(0.5 + (a * 0.2 - 0.5) * 2.3, 0.0, 1.0);
}`;
const VERT = '#include <common>\nattribute float aFree;\nattribute vec3 aFlow;\nvarying vec3 cP, cF;\nvarying float cFree;\nuniform float fFat;';

/** The skin under the fur, streaked like it: all the coat there is at Simple. `fat`: how much stouter the cat is where its fur is long. */
export function under(rough = 0.92, fat = 0): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough });
  m.onBeforeCompile = s => {
    s.uniforms.fNoise = { value: noise() }; s.uniforms.fFat = { value: fat };
    s.vertexShader = s.vertexShader.replace('#include <common>', VERT).replace('#include <begin_vertex>', '#include <begin_vertex>\ncP = position; cF = aFlow; cFree = aFree; transformed += normal * fFat * aFree * aFree;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat hs = smoothstep(0.04, 0.2, cFree), h1 = hairs(0.24) * 0.5 + hairs(0.62) * 0.5;\ndiffuseColor.rgb *= 1.0 + (h1 - 0.5) * 0.75 * hs;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.42, roughnessFactor, hs);');   // bare skin (nose, lids) shines a little
  };
  m.customProgramCacheKey = () => 'cat-under';
  return m;
}

/** One shell of the fur, `k` from the skin (0) to the tips (1). `len`: how thick the coat stands; `lean`: how far its hairs lie over. */
function shell(k: number, len: number, lean: number, rough: number, fat: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { fNoise: { value: noise() }, fK: { value: k }, fLen: { value: len }, fLean: { value: lean }, fFat: { value: fat } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `${VERT}\nuniform float fK, fLen, fLean;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ncP = position; cF = aFlow; cFree = aFree; float fL = fLen * aFree * aFree;\ntransformed += normal * fFat * aFree * aFree + (normal * fK * (1.0 - 0.3 * fK) + aFlow * fLean * fK * fK * min(1.0, 0.75 / (fL + 0.01))) * fL;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}\nuniform float fK;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
if (cFree < 0.06) discard;
float fine = hairs(0.62), tuft = hairs(0.15), st = fine * 0.72 + tuft * 0.28;
if (st < 0.2 + 0.5 * fK) discard;
diffuseColor.rgb *= mix(0.66, 1.16, fK) * (0.82 + 0.36 * fine);`);
  };
  m.customProgramCacheKey = () => 'cat-fur';
  return m;
}
export const fur = (q: Quality, len: number, lean: number, rough = 0.88, fat = 0) => Array.from({ length: SHELLS[q] }, (_, i) => shell((i + 1) / SHELLS[q], len, lean, rough, fat));
