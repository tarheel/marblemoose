import * as THREE from 'three';
import { readStars, starColor } from './moonAssets';
import { starAt, type Place, type MoonPos } from './core/sunclock';
import { sceneDir, type DayKind, type DayLook } from './daylight';

/**
 * The night sky over the Earth lands (and Candy and Jupiter's stars): drawing only.
 *
 * - Stars: the realistic Moon's catalog (public/moon/stars.bin, every star to magnitude 6.5, about 8,400, 50 KB),
 *   fetched the first time dusk comes, and placed where they really are for the time and place (turned as the light
 *   is, so the sky's compass matches the sun's). They fade in with the dusk. One draw.
 * - The moon: a disc in its real compass direction and phase (lit from the sun's side), drawn larger than life (about
 *   2.3 degrees across, as the Earth is on the Moon) and held low enough for the camera to see, with a soft halo at
 *   night. Faint by day, as the real one is. Not on the Moon (the Earth is there) or on Jupiter. One draw.
 *
 * Both stand far off, carried with the camera, at the far end of the depth range: behind everything solid and the clouds.
 *
 * Also `glowAtNight`: makes a material glow softly in its own colors as night falls (the track's tubes; prize marbles).
 */

/** How dark it is, 0 to 1, for every material made to glow at night (set each frame by the view). */
export const NIGHT_GLOW = { value: 0 };

/**
 * Makes a lit material glow in its own color (its color, vertex colors and map, as drawn) by `k` times how dark it is,
 * like glow-in-the-dark plastic: nothing by day. `boost` (optional, 0 to 1, the caller's own) adds glow whatever the
 * time, for example while a prize marble is in a tunnel. Returns the material.
 */
export function glowAtNight<M extends THREE.MeshStandardMaterial>(m: M, k: number, boost?: { value: number }): M {
  const prev = m.onBeforeCompile.bind(m), kk = k.toFixed(3);
  m.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    sh.uniforms.nightGlow = NIGHT_GLOW; sh.uniforms.glowBoost = boost ?? { value: 0 };
    sh.fragmentShader = 'uniform float nightGlow; uniform float glowBoost;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * min(1.0, nightGlow + glowBoost) * ${kk};`);
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => key() + '|night' + kk;
  m.needsUpdate = true;
  return m;
}

const MOON_DIST = 1500;
/** The moon's radius on the sky (about 2.3 degrees across, 4.5 times the real one, so it reads). */
const MOON_R = 30;
/** The highest the moon is drawn (radians): the orbit camera rarely sees above about 17 degrees. */
const MOON_UP = 0.1;

export class NightSky {
  /** Carried with the camera. */
  readonly group = new THREE.Group();
  private stars: THREE.Points | null = null;
  private starMat: THREE.ShaderMaterial;
  private moon: THREE.Mesh;
  private moonMat: THREE.ShaderMaterial;
  private asked = false;
  private basis = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), m: new THREE.Matrix4() };
  private tmp = { v: new THREE.Vector3(), w: new THREE.Vector3(), s: new THREE.Vector3() };
  /** Jupiter's night: auroras glowing over the horizon, and now and then lightning deep in the clouds far off. */
  private aurora: THREE.Mesh;
  private auroraMat: THREE.ShaderMaterial;
  private bolt = { wait: 6, t: -1, az: 0 };
  private clockS = 0;
  /** When the stars were last turned (they move a quarter degree a minute: no need every frame). */
  private turnedAt = -Infinity;

  constructor(private url: (file: string) => string) {
    this.starMat = new THREE.ShaderMaterial({
      uniforms: { pixelRatio: { value: 1 }, gain: { value: 1 } },
      vertexShader: `
        attribute float mag; attribute vec3 tint;
        uniform float pixelRatio; uniform float gain;
        varying vec3 vTint; varying float vA;
        void main() {
          vec4 p = modelViewMatrix * vec4(position * 2000.0, 1.0);
          gl_Position = projectionMatrix * p;
          gl_Position.z = gl_Position.w * 0.99999;
          float b = pow(2.512, 1.0 - mag);
          gl_PointSize = clamp(1.6 + sqrt(b) * 1.4, 1.6, 6.0) * pixelRatio;
          // Low down, stars dim in the thicker air and haze, and none show below the horizon.
          vec3 w = normalize((modelMatrix * vec4(position, 0.0)).xyz);
          vA = clamp(0.2 + b * 2.0, 0.2, 1.0) * gain * smoothstep(-0.005, 0.03, w.y);
          vTint = tint;
        }`,
      fragmentShader: `
        varying vec3 vTint; varying float vA;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float a = vA * smoothstep(1.0, 0.35, length(c) * 2.0);
          if (a < 0.01) discard;
          gl_FragColor = vec4(vTint * a, 1.0);
        }`,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false,
    });
    this.moonMat = new THREE.ShaderMaterial({
      uniforms: { light: { value: new THREE.Vector3(0, 1, 0) }, show: { value: 1 }, night: { value: 0 } },
      vertexShader: `
        varying vec2 vUv; varying vec3 vRight; varying vec3 vUp; varying vec3 vToward;
        void main() {
          vUv = uv;
          vec4 mid = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          gl_Position = projectionMatrix * (mid + vec4(position.xy, 0.0, 0.0));
          gl_Position.z = gl_Position.w * 0.99998;
          vRight = (vec4(1.0, 0.0, 0.0, 0.0) * viewMatrix).xyz;
          vUp = (vec4(0.0, 1.0, 0.0, 0.0) * viewMatrix).xyz;
          vToward = -normalize((vec4(mid.xyz, 0.0) * viewMatrix).xyz);
        }`,
      fragmentShader: `
        uniform vec3 light; uniform float show; uniform float night;
        varying vec2 vUv; varying vec3 vRight; varying vec3 vUp; varying vec3 vToward;
        float blot(vec2 c, vec2 at, float r) { return smoothstep(r, r * 0.55, length(c - at)); }
        void main() {
          vec2 c = (vUv * 2.0 - 1.0) * 3.0;
          float r = length(c);
          if (r < 1.0) {
            // The face: grey highlands with the dark seas (maria) roughly where they are on the real moon.
            float sea = max(max(blot(c, vec2(-0.32, 0.3), 0.42), blot(c, vec2(0.18, 0.38), 0.3)),
                            max(max(blot(c, vec2(0.05, -0.05), 0.34), blot(c, vec2(-0.5, -0.25), 0.3)), blot(c, vec2(0.42, -0.1), 0.22)));
            vec3 base = mix(vec3(0.86, 0.85, 0.82), vec3(0.55, 0.56, 0.58), sea * 0.8);
            vec3 n = normalize(c.x * vRight + c.y * vUp + sqrt(1.0 - r * r) * vToward);
            float lit = smoothstep(-0.04, 0.12, dot(n, light));
            vec3 col = base * mix(0.05, 1.15, lit);
            // By day the unlit part is the sky's own color (not drawn); at night it is faintly lit by the Earth.
            float a = show * mix(lit, 1.0, night) * smoothstep(1.0, 0.97, r);
            gl_FragColor = vec4(col, a);
          } else {
            float halo = exp(-(r - 1.0) * 2.4) * 0.22 * night * show;
            gl_FragColor = vec4(vec3(0.78, 0.84, 1.0), halo);
          }
          #include <colorspace_fragment>
        }`,
      depthWrite: false, transparent: true, fog: false,
    });
    this.auroraMat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, show: { value: 0 }, flash: { value: 0 }, flashAz: { value: 0 } },
      vertexShader: `varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99997; }`,
      fragmentShader: `
        uniform float time; uniform float show; uniform float flash; uniform float flashAz; varying vec3 vP;
        void main() {
          float a = atan(vP.z, vP.x), v = clamp((vP.y + 165.0) / 330.0, 0.0, 1.0);
          // Curtains: fine rays swaying slowly, gathered into a few broad arcs that drift round the sky.
          float rays = pow(0.5 + 0.5 * sin(a * 41.0 + time * 0.35 + 2.2 * sin(a * 6.0 - time * 0.12)), 3.0);
          float arcs = smoothstep(0.15, 0.85, 0.5 + 0.5 * sin(a * 3.0 + time * 0.04));
          float body = smoothstep(0.0, 0.12, v) * pow(1.0 - v, 1.6);
          vec3 col = mix(vec3(0.25, 1.0, 0.55), vec3(0.75, 0.35, 1.0), smoothstep(0.15, 0.75, v)) * (0.35 + 0.65 * rays) * arcs * body * show * 0.75;
          // Lightning: a warm flare low on the horizon, gone in a moment.
          float d = abs(mod(a - flashAz + 3.14159265, 6.2831853) - 3.14159265);
          col += vec3(1.0, 0.86, 0.7) * flash * exp(-d * 9.0) * pow(1.0 - v, 5.0) * 1.4;
          gl_FragColor = vec4(col, 1.0);
        }`,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    });
    this.aurora = new THREE.Mesh(new THREE.CylinderGeometry(1400, 1400, 330, 128, 1, true), this.auroraMat);
    this.aurora.position.y = 140; this.aurora.frustumCulled = false; this.aurora.renderOrder = 3; this.aurora.visible = false;
    this.group.add(this.aurora);
    this.moon = new THREE.Mesh(new THREE.PlaneGeometry(6 * MOON_R, 6 * MOON_R), this.moonMat);
    this.moon.frustumCulled = false; this.moon.renderOrder = 3; this.moon.visible = false;
    this.group.add(this.moon);
  }

  /** Fetches the star catalog (once). */
  private load() {
    if (this.asked) return;
    this.asked = true;
    fetch(this.url('moon/stars.bin')).then(r => { if (!r.ok) throw new Error('stars'); return r.arrayBuffer(); }).then(buf => {
      const S = readStars(buf), n = S.mag.length, tint = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) tint.set(starColor(S.kelvin[i]), 3 * i);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(S.dir, 3));
      g.setAttribute('mag', new THREE.BufferAttribute(S.mag, 1));
      g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
      this.stars = new THREE.Points(g, this.starMat);
      this.stars.frustumCulled = false; this.stars.renderOrder = 3; this.stars.matrixAutoUpdate = false;
      this.stars.visible = false; this.turnedAt = -Infinity;
      this.group.add(this.stars);
    }).catch(() => { /* the view's own scattered stars stay */ });
  }

  /** Whether the real stars are in and showing (the view then hides its own scattered ones). */
  get starsShown(): boolean { return !!this.stars?.visible; }

  /**
   * Each frame. `t`: the sky's time; `design`: the skin's light offset (noon's compass direction); `sunDir`: toward the
   * sun in the scene, at its real height; `moon`: the moon in the real sky; `D`: how the land looks now.
   */
  update(t: number, at: Place, design: THREE.Vector3, sunDir: THREE.Vector3, moon: MoonPos, D: DayLook, kind: DayKind, eye: THREE.Vector3, pixelRatio: number) {
    this.group.position.copy(eye);
    const south = at.lat < 0, starsWanted = kind !== 'moon' && D.stars > 0.01;
    if (starsWanted) this.load();
    const S = this.stars;
    if (S) {
      S.visible = starsWanted;
      if (S.visible) {
        this.starMat.uniforms.gain.value = D.stars; this.starMat.uniforms.pixelRatio.value = pixelRatio;
        if (Math.abs(t - this.turnedAt) > 20000) {
          // The catalog's directions are equatorial (x toward 0 h, y the north pole, -z toward 6 h): where each axis
          // stands in the scene now gives the turn for all of them.
          this.turnedAt = t;
          const B = this.basis, img = (ra: number, dec: number, out: THREE.Vector3) => { const p = starAt(t, at, ra, dec); return sceneDir(p.az, p.el, design, south, out); };
          img(0, 0, B.a); img(0, Math.PI / 2 - 1e-6, B.b); img(Math.PI / 2, 0, B.c).negate();
          S.matrix.copy(B.m.makeBasis(B.a, B.b, B.c)); S.matrixWorldNeedsUpdate = true;
        }
      }
    }
    // Jupiter's night: auroras and far lightning (the view's time, not the sky's: they move at their own pace).
    const now = performance.now() / 1000, dt = Math.min(0.1, Math.max(0, now - this.clockS)); this.clockS = now;
    const jn = kind === 'jupiter' ? D.night : 0, A = this.auroraMat.uniforms;
    this.aurora.visible = jn > 0.02;
    if (this.aurora.visible) {
      A.time.value = now % 10000; A.show.value = jn;
      const B = this.bolt;
      if (B.t < 0) { B.wait -= dt; if (B.wait <= 0) { B.t = 0; B.az = Math.random() * Math.PI * 2; } }
      else { B.t += dt; if (B.t > 0.6) { B.t = -1; B.wait = 3 + Math.random() * 9; } }
      // Two quick flickers.
      A.flash.value = B.t < 0 ? 0 : jn * (B.t < 0.08 ? 1 : B.t < 0.18 ? 0.2 : B.t < 0.26 ? 0.8 : Math.max(0, 0.8 - (B.t - 0.26) * 2.4));
      A.flashAz.value = B.az;
    }
    const M = this.moon, showMoon = (kind === 'earth' || kind === 'candy') && moon.el > -0.03;
    M.visible = showMoon;
    if (showMoon) {
      const dir = sceneDir(moon.az, Math.min(moon.el, MOON_UP), design, south, this.tmp.v);
      M.position.copy(dir).multiplyScalar(MOON_DIST);
      // Lit from the sun's side at the real phase angle: the light leans from facing us (full) to behind (new), toward the sun.
      const inc = Math.acos(Math.max(-1, Math.min(1, 2 * moon.lit - 1))), toward = this.tmp.w.copy(dir).negate();
      const side = this.tmp.s.copy(sunDir).addScaledVector(dir, -sunDir.dot(dir));
      if (side.lengthSq() < 1e-8) side.set(0, 1, 0);
      side.normalize();
      (this.moonMat.uniforms.light.value as THREE.Vector3).copy(toward).multiplyScalar(Math.cos(inc)).addScaledVector(side, Math.sin(inc));
      this.moonMat.uniforms.night.value = D.night;
      // Rising and setting, it sinks behind the horizon; by day it shows faintly.
      this.moonMat.uniforms.show.value = (0.4 + 0.6 * D.night) * Math.max(0, Math.min(1, (moon.el + 0.03) / 0.05));
    }
  }
}
