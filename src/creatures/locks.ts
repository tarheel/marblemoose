/**
 * Locks of long fur: tapered, curved tufts laid over a long-haired cat's shells like shingles, thickest where its fur is
 * longest (ruff, belly, haunches, tail), so that its outline is shaggy and its chest falls in clumps. One skinned mesh.
 */
import * as THREE from 'three';
import type { Quality } from '../perf';
import type { Body } from './model';

/** How many locks each graphics level draws. */
const MANY: Record<Quality, number> = { simple: 0, nice: 15000, best: 21000 };
const RINGS = 4;

/** The locks of a body: `long`, how long the longest are (units); `brush`, how long the tail's are beside them. Null where none are drawn. */
export function locks(b: Body, q: Quality, long: number, brush = 1): THREE.BufferGeometry | null {
  const many = MANY[q]; if (!many) return null;
  const g = b.fur, ix = g.index!.array, at = (n: string) => g.getAttribute(n), P = at('position'), N = at('normal'), C = at('color'), F = at('aFree'), L = at('aFlow'), I = at('skinIndex'), W = at('skinWeight');
  const tail = new Set(b.bones.map(([n], i) => (n.startsWith('tail') ? i : -1))), tailed = (v: number) => tail.has(I.getComponent(v, 0));
  const sleek = Math.max(1, 2 / long);   // short-haired all over: its legs' fur is as long as the rest
  const R = g.getAttribute('aRaw') ?? P, face = new Set(b.bones.map(([n], i) => (/^(head|jaw|ear)/.test(n) ? i : -1))), limb = new Map(b.bones.map(([n], i) => [i, /^(arm|leg)[ABC]/.test(n) && !n.startsWith('armC') ? 0.15 * sleek : /^(armC|legD)/.test(n) ? 0.1 * sleek : 0]));
  /** How long the locks are here (0 to 1): as the fur, but none on the face, short ones on the legs and paws, and some at the throat and the back of the cheeks. */
  const grown = (v: number) => {
    const x = R.getX(v), y = R.getY(v), own = F.getX(v) ** 2; let k = 0; for (let j = 0; j < 4; j++) if (face.has(I.getComponent(v, j))) k += W.getComponent(v, j);
    if (k > 0.5 && x > 10.4) return 0; if (x > 6.2 && x < 11.3 && y > 8.4 && y < 11.6) return Math.max(own, 0.45); if (x > 8.5 && x < 10.4 && y >= 11.5 && y < 13.2) return Math.max(own, 0.3);
    if (k > 0.35) return 0; let leg = 0; for (let j = 0; j < 4; j++) leg += W.getComponent(v, j) * limb.get(I.getComponent(v, j))!;
    return y < 0.42 ? 0 : tailed(v) ? own * brush : Math.max(own, leg);
  };
  // Short ones are narrow, so it takes more of them to cover the skin.
  const thick = (l: number) => (l < 0.02 ? 0 : l < 0.22 ? 0.5 : l - 0.05);
  let s = 77; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  // More of them where the fur is long, by the skin's area.
  const p = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), sum = new Float32Array(ix.length / 3); let all = 0;
  for (let t = 0; t < sum.length; t++) {
    const [a, c, d] = [ix[3 * t], ix[3 * t + 1], ix[3 * t + 2]]; p.fromBufferAttribute(P, a); e1.fromBufferAttribute(P, c).sub(p); e2.fromBufferAttribute(P, d).sub(p);
    all += e1.cross(e2).length() * thick(grown(a)) * (tailed(a) && brush < 1 ? 1.5 : 1); sum[t] = all;
  }
  const V = RINGS * 3, pos = new Float32Array(many * V * 3), nor = new Float32Array(many * V * 3), col = new Float32Array(many * V * 3), lay = new Float32Array(many * V * 3), id = new Uint8Array(many * V * 4), w = new Float32Array(many * V * 4), tri: number[] = [];
  const n = new THREE.Vector3(), f = new THREE.Vector3(), side = new THREE.Vector3(), o = new THREE.Vector3(), up = new THREE.Vector3();
  for (let i = 0; i < many; i++) {
    const r = rnd() * all; let lo = 0, hi = sum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (sum[m] < r) lo = m + 1; else hi = m; }
    const v = ix[3 * lo + Math.floor(rnd() * 3)], u = ix[3 * lo + Math.floor(rnd() * 3)], k = rnd(), len = long * grown(v) * (0.7 + 0.6 * rnd()), wide = (0.045 + 0.075 * len * (0.6 + 0.8 * rnd())) * (tailed(v) && brush < 1 ? 0.7 : 1), shade = 0.72 + 0.5 * rnd(), seed = rnd() + (grown(v) < 0.125 * sleek ? 2 : 0);   // over 2: a paw's, with no dark root
    p.fromBufferAttribute(P, v).lerp(o.fromBufferAttribute(P, u), k); n.fromBufferAttribute(N, v).normalize(); f.fromBufferAttribute(L, v); f.addScaledVector(n, -f.dot(n)); if (f.lengthSq() < 1e-4) f.set(0, -1, 0); f.normalize();
    side.crossVectors(n, f); f.addScaledVector(side, (rnd() - 0.5) * 0.55).normalize(); side.crossVectors(n, f).normalize(); const lift = 0.34 + 0.22 * rnd(), curl = (rnd() - 0.5) * 0.5;
    for (let j = 0; j < RINGS; j++) {
      const t = j / (RINGS - 1), fat = wide * (0.55 + 1.3 * t) * (1 - t) ** 0.62 * 1.25;
      o.copy(p).addScaledVector(n, 0.1 + len * (0.06 + lift * (1.7 * t - 1.15 * t * t))).addScaledVector(f, len * t * 0.95).addScaledVector(side, curl * len * t * t * 0.6);
      for (let x = -1; x <= 1; x++) {
        const c = 3 * (i * V + j * 3 + x + 1), z = 4 * (i * V + j * 3 + x + 1); up.copy(n).addScaledVector(side, x * 0.55).addScaledVector(f, 0.25 * t).normalize();
        pos[c] = o.x + side.x * fat * x - n.x * fat * 0.35 * x * x; pos[c + 1] = o.y + side.y * fat * x - n.y * fat * 0.35 * x * x; pos[c + 2] = o.z + side.z * fat * x - n.z * fat * 0.35 * x * x;
        nor[c] = up.x; nor[c + 1] = up.y; nor[c + 2] = up.z; col[c] = C.getX(v) * shade; col[c + 1] = C.getY(v) * shade; col[c + 2] = C.getZ(v) * shade; lay[c] = x; lay[c + 1] = t; lay[c + 2] = seed;
        for (let y = 0; y < 4; y++) { id[z + y] = I.getComponent(v, y); w[z + y] = W.getComponent(v, y); }
      }
      if (j) for (const x of [0, 1]) { const a = i * V + (j - 1) * 3 + x; tri.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
    }
  }
  const out = new THREE.BufferGeometry(); for (const [name, a, size] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['aLay', lay, 3], ['skinIndex', id, 4], ['skinWeight', w, 4]] as const) out.setAttribute(name, new THREE.BufferAttribute(a, size));
  out.setIndex(tri); return out;
}

/** What they are drawn with: fine hairs along each lock, dark at the root and light toward the tip, where it frays; `even` (0 to 1): how little they stand out from each other. */
export function strands(rough = 0.88, even = 0): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aLay;\nvarying vec3 vLay;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLay = aLay;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vLay;
float lH(float x) { return fract(sin(x * 91.7) * 4375.85); }
float lN(float x) { float i = floor(x), f = fract(x); return mix(lH(i), lH(i + 1.0), f * f * (3.0 - 2.0 * f)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float lx = vLay.x * 6.5 + vLay.z * 97.0, hair = lN(lx + vLay.y * 0.8) * 0.65 + lN(lx * 2.3) * 0.35;
if (vLay.y > 0.3 + 1.0 * hair) discard;
diffuseColor.rgb *= mix(vLay.z > 1.5 ? 0.86 : 0.4, 1.22, smoothstep(0.0, 0.85, vLay.y)) * (0.55 + 0.9 * hair);
diffuseColor.rgb = mix(diffuseColor.rgb, vColor.rgb * (0.85 + 0.3 * hair), ${even.toFixed(2)});`)
      // Lit like the coat it lies on, from either side.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.22;');
  };
  m.customProgramCacheKey = () => `cat-locks-${even}`;
  return m;
}
