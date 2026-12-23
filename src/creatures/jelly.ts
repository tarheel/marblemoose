/**
 * The storm jellyfish (Jupiter): a banded, see-through bell with lightning inside, frilled arms under it, and a skirt of
 * long stingers. Built in code: every strand is a curve bent afresh each frame, trailing behind as it drifts.
 */
import * as THREE from 'three';
import type { Creature } from '../core/creatures/creature';
import type { StormJelly } from '../core/creatures/kinds';
import type { Puppet } from './puppets';
import { V, clamp } from './pose';

const { sin, cos, PI, max, min, exp, hypot } = Math;
const R = 7.6, TALL = 6.4, AROUND = 72, DOWN = 26;

const NOISE = /* glsl */`
float jH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float jN(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(jH(i), jH(i + vec3(1,0,0)), f.x), mix(jH(i + vec3(0,1,0)), jH(i + vec3(1,1,0)), f.x), f.y), mix(mix(jH(i + vec3(0,0,1)), jH(i + vec3(1,0,1)), f.x), mix(jH(i + vec3(0,1,1)), jH(i + vec3(1,1,1)), f.x), f.y), f.z); }`;

/** Skin that is clear face-on and milky at its edges, banded like the planet, lit from inside by its charge. */
function skin(color: number, edge: number, bands: number, o: { alpha: number; side?: THREE.Side; time: { value: number }; charge: { value: number } }) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.22, transparent: true, opacity: o.alpha, side: o.side ?? THREE.FrontSide, depthWrite: false });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { jT: o.time, jC: o.charge, jEdge: { value: new THREE.Color(edge) }, jBands: { value: bands } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 jP;').replace('#include <begin_vertex>', '#include <begin_vertex>\njP = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 jP;\nuniform float jT, jC, jBands;\nuniform vec3 jEdge;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float swirl = jN(vec3(jP.x * 0.35, jP.y * 1.1, jP.z * 0.35) + vec3(jT * 0.12, 0.0, 0.0)) * 2.2;
float band = 0.5 + 0.5 * sin(jP.y * 3.1 + swirl * 2.0);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.95, 0.80, 0.60), vec3(0.62, 0.27, 0.13), band), jBands);
float rib = pow(abs(sin(atan(jP.z, jP.x) * 8.0)), 14.0); diffuseColor.rgb *= 1.0 - 0.3 * rib * jBands;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ float fr = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 1.6);
  vec3 q = jP * 0.55 + vec3(0.0, jT * 0.5, 0.0); q += 0.8 * vec3(jN(q * 1.7), jN(q * 1.7 + 5.0), jN(q * 1.7 + 9.0));
  float cell = jN(q), vein = pow(clamp(1.0 - abs(jN(q * 2.1 + jT * 0.4) * 2.0 - 1.0) * 1.15, 0.0, 1.0), 12.0);
  totalEmissiveRadiance += jEdge * fr * 0.35 + vec3(0.22, 0.45, 0.95) * (0.05 + jC * 0.75) * smoothstep(0.4, 0.85, cell) + vec3(0.6, 0.8, 1.0) * vein * (0.08 + jC * 1.7);
  diffuseColor.a = clamp(diffuseColor.a + fr * 0.5 + vein * jC * 0.5, 0.0, 0.96); }`);
  };
  m.customProgramCacheKey = () => 'storm-jelly'; return m;
}

/** A strand: a tube (or a frilled ribbon) whose middle line is given afresh each frame. */
class Strand {
  readonly mesh: THREE.Mesh; private pos: THREE.BufferAttribute; private nor: THREE.BufferAttribute;
  constructor(readonly n: number, readonly sides: number, private r: (u: number) => number, mat: THREE.Material, private frill = 0) {
    const g = new THREE.BufferGeometry(), k = (n + 1) * (sides + 1); g.setAttribute('position', this.pos = new THREE.BufferAttribute(new Float32Array(k * 3), 3)); g.setAttribute('normal', this.nor = new THREE.BufferAttribute(new Float32Array(k * 3), 3));
    const ix: number[] = []; for (let i = 0; i < n; i++) for (let j = 0; j < sides; j++) { const a = i * (sides + 1) + j, b = a + sides + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); } g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.pos.setUsage(THREE.DynamicDrawUsage);
  }
  private a = V(); private b = V(); private t = V(); private s = V(0, 0, 1);
  lay(at: (u: number, out: THREE.Vector3) => void, time: number) {
    const { n, sides, a, b, t, s } = this, P = this.pos.array as Float32Array, N = this.nor.array as Float32Array, u2 = V(); at(0, a);
    for (let i = 0, k = 0; i <= n; i++) {
      at(min(1, (i + 1) / n), b); if (i < n) t.subVectors(b, a).normalize(); s.addScaledVector(t, -s.dot(t)); if (s.lengthSq() < 1e-6) s.set(1, 0, 0).addScaledVector(t, -t.x); s.normalize(); u2.crossVectors(t, s); const u = i / n, r = this.r(u);
      for (let j = 0; j <= sides; j++, k += 3) {
        const th = (j / sides) * 2 * PI, w = this.frill ? 1 + this.frill * sin(th * 3 + u * 34 + time * 2.4) * (1 - u * 0.5) : 1, c = cos(th) * r * w, d = sin(th) * r * w * (this.frill ? 0.55 : 1);
        P[k] = a.x + s.x * c + u2.x * d; P[k + 1] = a.y + s.y * c + u2.y * d; P[k + 2] = a.z + s.z * c + u2.z * d; N[k] = s.x * cos(th) + u2.x * sin(th); N[k + 1] = s.y * cos(th) + u2.y * sin(th); N[k + 2] = s.z * cos(th) + u2.z * sin(th);
      }
      a.copy(b);
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true;
  }
}

export class Jelly implements Puppet {
  readonly group = new THREE.Group();
  private time = { value: 0 }; private charge = { value: 0 }; private bell: THREE.Mesh; private inner: THREE.Mesh; private under: THREE.Mesh; private base: Float32Array; private body = new THREE.Group();
  private arms: Strand[] = []; private stings: Strand[] = []; private frills: Strand[] = []; private lag = V(); private was: THREE.Vector3 | null = null; private mats: THREE.Material[];
  constructor() {
    const at = { time: this.time, charge: this.charge };
    const outer = skin(0xf0c79a, 0xffe2c0, 0.85, { ...at, alpha: 0.5 }), deep = skin(0x7a4a86, 0x8fc4ff, 0.15, { ...at, alpha: 0.5 }), under = skin(0xe9b48a, 0xffd9b8, 0.5, { ...at, alpha: 0.4, side: THREE.BackSide }), limb = skin(0xd98f66, 0xbfe2ff, 0.35, { ...at, alpha: 0.82 }), thread = skin(0xf3d2b2, 0x9fd2ff, 0, { ...at, alpha: 0.5 }), lace = skin(0xffd9c4, 0xffe9da, 0.1, { ...at, alpha: 0.6, side: THREE.DoubleSide });
    limb.depthWrite = true; this.mats = [outer, deep, under, limb, thread, lace];
    // The bell: a dome that rolls in under itself, its rim scalloped into sixteen lappets.
    const g = new THREE.BufferGeometry(), pos: number[] = [], ix: number[] = [];
    for (let i = 0; i <= DOWN; i++) { const u = i / DOWN, a = u * PI * 0.62, r = R * sin(a) ** 0.92 * (u > 0.8 ? 1 - (u - 0.8) * 0.5 : 1), y = TALL * cos(a) + (u > 0.8 ? -(u - 0.8) * 1.5 : 0); for (let j = 0; j <= AROUND; j++) { const th = (j / AROUND) * 2 * PI, lap = u > 0.75 ? (u - 0.75) * 4 * 0.55 * Math.abs(sin(th * 8)) : 0; pos.push(cos(th) * (r + lap * 0.4), y - lap, sin(th) * (r + lap * 0.4)); } }
    for (let i = 0; i < DOWN; i++) for (let j = 0; j < AROUND; j++) { const a = i * (AROUND + 1) + j, b = a + AROUND + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); this.base = new Float32Array(pos);
    this.bell = new THREE.Mesh(g, outer); this.under = new THREE.Mesh(g, under); const ig = new THREE.SphereGeometry(1, 32, 20); this.inner = new THREE.Mesh(ig, deep); this.inner.scale.set(R * 0.52, TALL * 0.5, R * 0.52); this.inner.position.y = TALL * 0.36;
    this.under.renderOrder = 1; this.inner.renderOrder = 2; this.bell.renderOrder = 6; this.bell.castShadow = true; this.bell.frustumCulled = this.under.frustumCulled = false; this.body.add(this.under, this.inner, this.bell); this.group.add(this.body);
    for (let i = 0; i < 6; i++) { const s = new Strand(28, 8, u => 0.52 * (1 - u) ** 0.7 + 0.13 + (u > 0.93 ? 0.16 : 0), limb); s.mesh.renderOrder = 4; s.mesh.castShadow = true; this.arms.push(s); }
    for (let i = 0; i < 4; i++) { const s = new Strand(30, 16, u => 1.15 * (1 - u) ** 0.8 + 0.08, lace, 0.55); s.mesh.renderOrder = 3; this.frills.push(s); }
    for (let i = 0; i < 26; i++) { const s = new Strand(18, 4, u => 0.085 * (1 - u) + 0.02, thread); s.mesh.renderOrder = 5; this.stings.push(s); }
    this.group.add(...[...this.arms, ...this.frills, ...this.stings].map(s => s.mesh));
  }
  update(c0: Creature, dt: number) {
    const c = c0 as StormJelly, t = c.t, at = V(c.x, c.y + c.air, c.z), v = V(); if (this.was && dt > 0) v.subVectors(at, this.was).divideScalar(dt); this.was = at.clone(); this.lag.lerp(v.clampLength(0, 14), 1 - exp(-dt * 2.5));
    this.time.value = t; this.charge.value += (max(c.charge, c.roaring, c.pull * 0.35) * (0.75 + 0.25 * sin(t * 47)) - this.charge.value) * min(1, dt * 14);
    // It swims by squeezing its bell: a quick pinch and a slow opening, the rim last.
    const beat = (t * 0.55) % 1, squeeze = beat < 0.3 ? sin((beat / 0.3) * PI / 2) : cos(((beat - 0.3) / 0.7) * PI / 2), lean = clamp(hypot(this.lag.x, this.lag.z) * 0.03, 0, 0.35); this.group.position.copy(at); this.group.position.y += squeeze * 0.5;
    this.body.rotation.set(this.lag.z * 0.03, t * 0.05, -this.lag.x * 0.03); const P = this.bell.geometry.getAttribute('position') as THREE.BufferAttribute, A = P.array as Float32Array, B = this.base;
    for (let k = 0; k < A.length; k += 3) { const low = clamp(1 - (B[k + 1] + 1.5) / (TALL + 1.5)), e = low * low, w = 1 - squeeze * 0.24 * e + 0.02 * sin(t * 1.9 + B[k] * 0.8) * low + 0.03 * sin(t * 3 + B[k + 2] * 0.9) * e; A[k] = B[k] * w; A[k + 1] = B[k + 1] * (1 + 0.07 * squeeze) - squeeze * e * 0.4; A[k + 2] = B[k + 2] * w; }
    P.needsUpdate = true; this.bell.geometry.computeVertexNormals(); void lean;
    const back = this.lag, rim = R * (0.93 - 0.22 * squeeze), G = this.group.position;
    this.arms.forEach((s, i) => {
      const a = i * 1.047 + 0.5, r0 = V(cos(a) * 2.3, 0.2, sin(a) * 2.3), h = c.hands[i], e = h ? V(h.x - G.x, h.y - G.y, h.z - G.z) : V(0, -12, 0), busy = c.busy === i, w = busy ? 0.35 : 1, down = max(3, -e.y * 0.45);
      s.lay((u, o) => { const q = 1 - u, b0 = q * q * q, b1 = 3 * q * q * u, b2 = 3 * q * u * u, b3 = u * u * u, m = sin(PI * u) * w; o.set(r0.x * (b0 + b1 * 1.25) + (e.x * 1.1) * b2 + e.x * b3 - back.x * 0.28 * m + sin(t * 1.3 - u * 5 + i) * 0.9 * m, r0.y * b0 + (r0.y - down) * b1 + (e.y + down * 0.7) * b2 + e.y * b3, r0.z * (b0 + b1 * 1.25) + (e.z * 1.1) * b2 + e.z * b3 - back.z * 0.28 * m + cos(t * 1.1 - u * 5 + i * 2) * 0.9 * m); }, t);
    });
    const trail = (u: number) => u * u; this.frills.forEach((s, i) => { const a = i * PI / 2 + t * 0.05, L = 8.5 + i * 0.8; s.lay((u, o) => { o.set(cos(a) * (0.9 + u * 0.8) + sin(t * 1.1 - u * 4 + i * 1.7) * 1.1 * u - back.x * 0.5 * trail(u), 1.5 - L * u + squeeze * 0.6 * u, sin(a) * (0.9 + u * 0.8) + cos(t * 0.9 - u * 4 + i * 2.3) * 1.1 * u - back.z * 0.5 * trail(u)); }, t); });
    this.stings.forEach((s, i) => { const a = (i / this.stings.length) * 2 * PI + t * 0.05, L = 10 + ((i * 7) % 5) * 1.5; s.lay((u, o) => { const w = rim * (1 - 0.18 * u); o.set(cos(a) * w + sin(t * 1.5 - u * 6 + i) * 1.0 * u - back.x * 0.75 * trail(u), -1.4 - L * u + squeeze * 0.9 * u, sin(a) * w + cos(t * 1.2 - u * 6 + i * 1.6) * 1.0 * u - back.z * 0.75 * trail(u)); }, t); });
  }
  dispose() { for (const m of this.mats) m.dispose(); this.group.traverse(o => (o as THREE.Mesh).geometry?.dispose()); }
}
