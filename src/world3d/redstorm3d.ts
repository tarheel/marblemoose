/**
 * Draws the Great Red Storm (core/world/redstorm.ts): a wide wheel of brick red, salmon and cream cloud turning round a calm
 * eye, as the Great Red Spot looks in the probes' photographs. Two sheets of cloud, one under what it carries and a
 * thinner, higher one round its edge, with puffs of cloud going round among them.
 */
import * as THREE from 'three';
import type { Disaster } from '../core/disasters';
import { RED_STORM, type RedStorm } from '../core/world/redstorm';
import { NOISE, day, type Stage, type WorldView } from './stage';

const WIDE = 27;

function wheelMaterial(opacity: number, inner: number, seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uK: { value: 0 }, uLight: { value: 1 }, uOpacity: { value: opacity }, uInner: { value: inner }, uSeed: { value: seed } },
    vertexShader: NOISE + /* glsl */`uniform float uTime, uSeed, uK; varying vec2 vP; varying float vR;
      void main() {
        vec3 p = position; vR = length(p.xz) / ${WIDE.toFixed(1)}; vP = p.xz;
        float a = atan(p.z, p.x) + uTime * 0.9;
        p.y += (fbm3(vec3(cos(a) * vR * 6.0, sin(a) * vR * 6.0, uTime * 0.2 + uSeed)) - 0.5) * 2.6 * smoothstep(0.05, 0.3, vR);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: NOISE + /* glsl */`uniform float uTime, uK, uLight, uOpacity, uInner, uSeed; varying vec2 vP; varying float vR;
      // The clouds at a point, wound into a spiral and carried round, faster nearer the ring.
      vec2 clouds(float r, float a, float t) {
        float w = a + t * 1.5 / (0.35 + r) + 3.2 * log(r + 0.12);
        vec3 q = vec3(cos(w) * (1.2 + r * 3.0), sin(w) * (1.2 + r * 3.0), r * 9.0 + uSeed);
        float f = fbm3(q), g = fbm3(vec3(q.xy * 2.6, r * 24.0 + f * 2.0));
        return vec2(f, g);
      }
      void main() {
        float a = atan(vP.y, vP.x), r = vR;
        // Two copies wound for a while each and cross-faded, so the spiral never winds up tight.
        float p1 = fract(uTime / 5.0), p2 = fract(uTime / 5.0 + 0.5), m = abs(p1 * 2.0 - 1.0);
        vec2 n = mix(clouds(r, a + uTime * 0.55, (p1 - 0.5) * 5.0 * 0.45), clouds(r, a + uTime * 0.55, (p2 - 0.5) * 5.0 * 0.45), m);
        float band = 0.5 + 0.5 * sin(r * 26.0 + n.x * 9.0);
        vec3 red = vec3(0.50, 0.13, 0.06), salmon = vec3(0.80, 0.36, 0.19), cream = vec3(0.95, 0.83, 0.66);
        float out_ = smoothstep(0.62, 0.86, r + (n.x - 0.5) * 0.22);
        vec3 col = mix(mix(red, salmon, smoothstep(0.25, 0.75, n.y + (band - 0.5) * 0.5)), cream, max(out_ * (0.55 + 0.45 * band), smoothstep(0.62, 0.8, n.y) * 0.75));
        col *= (0.6 + 0.75 * n.y) * uLight;
        float edge = 1.0 - smoothstep(0.72, 1.0, r + (n.x - 0.5) * 0.35), eye = smoothstep(uInner * 0.55, uInner, r + (n.y - 0.5) * 0.05);
        float al = edge * eye * uOpacity * uK * smoothstep(0.12, 0.5, n.x * 0.6 + n.y * 0.55);
        if (al < 0.01) discard;
        gl_FragColor = vec4(col, al);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
}

/** A sheet of cloud dished like a whirlpool: `dip` deep in the middle, its edge `lift` high. */
function dish(dip: number, lift: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 40; i++) { const r = i / 40; pts.push(new THREE.Vector2(Math.max(0.01, r * WIDE), -dip * Math.exp(-((r / 0.16) ** 2)) + lift * r * r)); }
  return new THREE.LatheGeometry(pts, 96);
}

export class RedStormView implements WorldView {
  private wheel = new THREE.Group();
  private mats = [wheelMaterial(0.92, 0.1, 0), wheelMaterial(0.42, 0.5, 5)];
  private due = 0;
  dark = 0;
  shake = 0;
  constructor(private s: Stage) {
    [dish(5, 3), dish(0, 5)].forEach((g, i) => { const o = new THREE.Mesh(g, this.mats[i]); o.frustumCulled = false; o.renderOrder = i ? 1004 : 0; o.position.y = i ? 7 : 0; this.wheel.add(o); });
    this.wheel.visible = false;
    s.group.add(this.wheel);
  }
  update(dt: number, d: Disaster | null) {
    const r = d && d.kind === 'redstorm' ? d as unknown as RedStorm : null, o = r && r.level > 0 ? r : null, s = this.s;
    this.wheel.visible = !!o; this.dark = o ? 0.45 * o.level : 0; this.shake = o ? 0.07 * o.level : 0;
    if (!o) return;
    const b = o.base, lv = o.level, deck = b.y + o.high - 5, light = s.lit() * day(s);
    this.wheel.position.set(b.x, deck, b.z); this.wheel.scale.setScalar(0.55 + 0.45 * lv);
    for (const m of this.mats) { m.uniforms.uTime.value = o.t; m.uniforms.uK.value = lv; m.uniforms.uLight.value = light * 1.15; }
    // The land's own cloud towers in its way are torn apart into it.
    for (const p of s.view.scenery.props()) if (p.h > 3 && Math.hypot(p.x - b.x, p.z - b.z) < 20 * lv) {
      for (let k = 0; k < 6; k++) s.dust(p.x, p.y + p.h * k / 6, p.z, 0xf2e4d0, 3, 7, new THREE.Vector3((p.z - b.z) * 0.3, 0.5, -(p.x - b.x) * 0.3), 2, 0.6);
      s.vanish(p.id);
    }
    this.due += dt * 42 * lv;
    while (this.due > 1) {
      this.due--;
      const a = Math.random() * 2 * Math.PI, far = Math.random(), r = 4 + far * 20, c = far > 0.72 ? 0xf2dcbc : Math.random() < 0.5 ? 0xc4673a : 0x9a3a1e;
      s.smoke.emit({ p: new THREE.Vector3(b.x + Math.cos(a) * r, deck + 0.6 + (r / WIDE) ** 2 * 4 + Math.random() * 1.5, b.z + Math.sin(a) * r), v: new THREE.Vector3(o.dir.x * 2, 0.3, o.dir.z * 2),
        size: 2, grow: 5 + Math.random() * 4, life: 2.6, alpha: 0.4 * lv, color: c, fadeIn: 0.3, orbit: { cx: b.x, cz: b.z, w: -RED_STORM.swirl / Math.max(RED_STORM.ring, r) * 1.7 } });
    }
  }
  clear() { this.wheel.visible = false; this.dark = this.shake = 0; }
}
