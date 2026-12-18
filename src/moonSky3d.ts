import * as THREE from 'three';
import { readStars, starColor } from './moonAssets';

/**
 * The realistic Moon's sky things (Nice and Best): the real stars and the photographed Earth. Drawing only.
 *
 * - Stars: every star of the Yale Bright Star Catalogue to magnitude 6.5 (about 8,400; stars.bin), in their real places
 *   (constellations as seen from anywhere near Earth, the Moon included), each a point whose size and brightness follow
 *   its magnitude and whose tint follows its temperature. One draw. They never twinkle: there is no air on the Moon.
 * - Earth: the Apollo 17 "Blue Marble" photo on a disc that always faces the camera, shaded as a ball lit from the
 *   scene's sun, so it shows the phase it would (a thin glow of air at its edge on the lit side). One draw.
 *
 * Both stand far off (2000 and 1500 away, inside the sky dome and carried with the camera) and are drawn after
 * everything solid, depth-tested, so their shaders run only where the sky shows.
 */
export class MoonSky {
  readonly group = new THREE.Group();
  private stars: THREE.Points | null = null;
  private earth: THREE.Mesh;
  private earthMat: THREE.ShaderMaterial;
  private starMat: THREE.ShaderMaterial;
  /** Where the Earth stands, from the camera (the faceted Moon's planet stands there too, ahead of the usual view). */
  static readonly EARTH_AT = new THREE.Vector3(-0.52, 0.13, -0.83).normalize();
  static readonly EARTH_DIST = 1500;
  /** The Earth's radius on the sky, as the faceted planet's: about 4.8 degrees across (the real one is 1.9: enlarged so it reads). */
  static readonly EARTH_R = 125;

  constructor() {
    this.starMat = new THREE.ShaderMaterial({
      uniforms: { pixelRatio: { value: 1 }, gain: { value: 1 } },
      vertexShader: `
        attribute float mag; attribute vec3 tint;
        uniform float pixelRatio; uniform float gain;
        varying vec3 vTint; varying float vA;
        void main() {
          vec4 p = modelViewMatrix * vec4(position * 2000.0, 1.0);
          gl_Position = projectionMatrix * p;
          gl_Position.z = gl_Position.w * 0.99999;    // at the far end of the depth range, behind everything solid
          // Brightness from magnitude: each magnitude 2.512 times fainter. Bright stars grow, faint ones fade.
          float b = pow(2.512, 1.0 - mag) * gain;
          gl_PointSize = clamp(1.6 + sqrt(b) * 1.4, 1.6, 6.0) * pixelRatio;
          vA = clamp(0.12 + b * 2.0, 0.12, 1.0);
          vTint = tint;
        }`,
      fragmentShader: `
        varying vec3 vTint; varying float vA;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c) * 2.0;
          float a = vA * smoothstep(1.0, 0.35, d);
          if (a < 0.01) discard;
          gl_FragColor = vec4(vTint * a, 1.0);
        }`,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false,
    });
    this.starMat.userData.keep = true;
    this.earthMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: null }, sunDir: { value: new THREE.Vector3(0, 1, 0) } },
      vertexShader: `
        varying vec2 vUv; varying vec3 vRight; varying vec3 vUp; varying vec3 vToward;
        void main() {
          vUv = uv;
          // A disc facing the camera: its corners spread along the view's right and up, round its middle.
          vec4 mid = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vec4 p = mid + vec4(position.xy, 0.0, 0.0);
          gl_Position = projectionMatrix * p;
          gl_Position.z = gl_Position.w * 0.99998;
          vRight = (vec4(1.0, 0.0, 0.0, 0.0) * viewMatrix).xyz;
          vUp = (vec4(0.0, 1.0, 0.0, 0.0) * viewMatrix).xyz;
          vToward = -normalize((vec4(mid.xyz, 0.0) * viewMatrix).xyz);
        }`,
      fragmentShader: `
        uniform sampler2D map; uniform vec3 sunDir;
        varying vec2 vUv; varying vec3 vRight; varying vec3 vUp; varying vec3 vToward;
        void main() {
          vec2 c = vUv * 2.0 - 1.0;
          float r2 = dot(c, c);
          if (r2 > 1.0) discard;
          vec4 t = texture2D(map, vUv);
          // The ball's surface normal here, in the world: so the lit side faces the sun.
          vec3 n = normalize(c.x * vRight + c.y * vUp + sqrt(1.0 - r2) * vToward);
          float l = dot(n, normalize(sunDir));
          float lit = smoothstep(-0.08, 0.25, l);
          // The photo is of a fully lit Earth: take its light out where it is already dim at the edge, then light by the sun.
          vec3 col = t.rgb * mix(0.025, 1.15, lit);
          // A thin blue glow of air at the edge, on the lit side.
          float rim = smoothstep(0.82, 1.0, sqrt(r2)) * smoothstep(-0.15, 0.4, l);
          col += vec3(0.25, 0.45, 0.9) * rim * 0.5;
          gl_FragColor = vec4(col, t.a);
          #include <colorspace_fragment>
        }`,
      depthWrite: false, transparent: true, fog: false,
    });
    this.earthMat.userData.keep = true;
    const R = MoonSky.EARTH_R;
    this.earth = new THREE.Mesh(new THREE.PlaneGeometry(2 * R * 1.02, 2 * R * 1.02), this.earthMat);
    this.earth.position.copy(MoonSky.EARTH_AT).multiplyScalar(MoonSky.EARTH_DIST);
    this.earth.frustumCulled = false;
    this.earth.renderOrder = 3;
    this.group.add(this.earth);
    this.group.visible = false;
  }

  /**
   * Fills in the stars (stars.bin, read) and the Earth photo. `turn`: how the star sphere is turned over the land (a
   * fixed choice: the Milky Way's bright southern stretch, Orion and Scorpius come into the usual views).
   */
  set(stars: ArrayBuffer, earth: THREE.Texture) {
    this.earthMat.uniforms.map.value = earth;
    if (this.stars) return;
    const S = readStars(stars), n = S.mag.length, tint = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const c = starColor(S.kelvin[i]); tint.set(c, 3 * i); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(S.dir, 3));
    g.setAttribute('mag', new THREE.BufferAttribute(S.mag, 1));
    g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    g.userData.keep = true;
    this.stars = new THREE.Points(g, this.starMat);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = 3;
    // The celestial sphere tilted so its pole is well off the zenith and the Milky Way crosses the sky the camera sees.
    this.stars.rotation.set(1.05, 0.4, -0.35);
    this.group.add(this.stars);
  }

  /**
   * The stars and the Earth as objects for the sky group (which is carried with the camera). `sunDir`: toward the
   * skin's light, for the Earth's phase. The stars read the renderer's pixel ratio as they are drawn.
   */
  objects(sunDir: THREE.Vector3): THREE.Object3D[] {
    (this.earthMat.uniforms.sunDir.value as THREE.Vector3).copy(sunDir).normalize();
    const out: THREE.Object3D[] = [this.earth];
    if (this.stars) {
      this.stars.onBeforeRender = (r) => { this.starMat.uniforms.pixelRatio.value = r.getPixelRatio(); };
      out.push(this.stars);
    }
    for (const o of out) this.group.remove(o);
    return out;
  }

  /** Each frame (the test page only): carried with the camera; the sun's direction (toward the light) for the Earth's phase; the drawing's pixel ratio. */
  update(camera: THREE.Camera, sunDir: THREE.Vector3, pixelRatio: number) {
    this.group.position.copy(camera.position);
    (this.earthMat.uniforms.sunDir.value as THREE.Vector3).copy(sunDir);
    this.starMat.uniforms.pixelRatio.value = pixelRatio;
  }

  /** The materials, for preparing their shaders before the swap. */
  materials(): THREE.Material[] { return [this.starMat, this.earthMat]; }
}

/**
 * What the realistic Moon's surrounding light is made from (a prefiltered environment map, as the Meadow makes one from
 * its sky photo): a black sky above and the sunlit grey ground below, brightest toward the sun's side, with a soft step
 * at the horizon. On the Moon nearly all light that is not straight from the sun comes up off the ground; the toys' tops
 * get only the sun, their sides and undersides a grey bounce. `ground`: the ground's brightness as seen lit (0 to 1).
 */
export function moonEnvScene(sunDir: THREE.Vector3, ground = 0.55): THREE.Scene {
  const mat = new THREE.ShaderMaterial({
    uniforms: { sunDir: { value: sunDir.clone().normalize() }, ground: { value: ground } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 sunDir; uniform float ground; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float below = smoothstep(0.04, -0.12, d.y);
        vec2 sh = normalize(sunDir.xz + 1e-4);
        float side = dot(normalize(d.xz + 1e-4), sh) * 0.5 + 0.5;     // the ground lit toward the sun looks brighter
        vec3 g = vec3(0.98, 0.97, 0.95) * ground * mix(0.7, 1.15, side);
        gl_FragColor = vec4(g * below, 1.0);
      }`,
    side: THREE.BackSide,
  });
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), mat));
  return scene;
}
