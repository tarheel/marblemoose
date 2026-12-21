import * as THREE from 'three';
import type { SkinId } from './core/scenery';
import type { RealSkyPhoto, SkyExtra } from './real/types';
import type { DayLook } from './daylight';

/**
 * Skies per scenery skin: a gradient dome with the sun drawn into it, and a few far things in it (clouds, birds, a
 * planet, meteors, a saucer, a rainbow, falling snow). Drawing only, cheap: one draw for the dome, one per kind of thing,
 * instanced; nothing per frame but a few matrices and uniforms, with no allocation. Everything but the birds and the
 * snow is carried with the camera and stands hundreds of units away, so none of it can come between the camera and the
 * run. The birds fly in the world, 150 out the way the camera looks when they come, above its height; the snow falls
 * round the camera (opaque round flakes, so the see-through track needs no sorting against them). Time is the view's own (render's dt), not the race's.
 *
 * The sun is drawn in the compass direction the scene's light comes from (`sunAt`, the light's offset from what it
 * shines on), so it stands on the side the shadows point away from; it is drawn lower than the light, because the orbit
 * camera always looks down a little and never sees more than about 17 degrees above the horizon. The dome's horizon is the skin's fog color, so far ground melts into it.
 */

interface SkyLook {
  /** Top of the dome; the horizon is the skin's fog color. `curve`: how fast the color climbs from the horizon to the top. */
  top: number; curve: number;
  /** The light's offset from what it shines on. The sun is drawn in the light's compass direction, `sunUp` radians above the horizon. */
  sunAt: [number, number, number]; sunUp: number;
  /** The sun disc: color, angular radius (radians), how strongly it shows (0 for none) and the glow round it. */
  sun: number; sunR: number; sunShow: number; glow: number; glowSpread: number;
  /** Clouds: how many, their colors, and how flat (height over width). */
  clouds: number; cloudColors: number[]; flat: number;
  birds?: 'flock' | 'vulture';
  planet?: boolean; meteors?: boolean; ufo?: boolean; rainbow?: boolean; snow?: boolean;
}

/** Meadow's light offset, as view.ts always had it. */
const MEADOW_SUN: [number, number, number] = [22, 60, 26];

export const SKY_LOOKS: Record<SkinId, SkyLook> = {
  meadow: { top: 0x3f93e8, curve: 0.55, sunAt: MEADOW_SUN, sunUp: 0.16, sun: 0xfffbe8, sunR: 0.045, sunShow: 1, glow: 0.55, glowSpread: 10,
    clouds: 26, cloudColors: [0xffffff, 0xf6f9ff], flat: 0.75, birds: 'flock' },
  desert: { top: 0x7fb6e0, curve: 0.8, sunAt: [40, 34, 46], sunUp: 0.1, sun: 0xffd58a, sunR: 0.085, sunShow: 1, glow: 1.0, glowSpread: 5,
    clouds: 9, cloudColors: [0xfff4e6], flat: 0.16, birds: 'vulture' },
  snow: { top: 0x9fb6cf, curve: 0.9, sunAt: [30, 46, 36], sunUp: 0.15, sun: 0xfffdf4, sunR: 0.05, sunShow: 0.55, glow: 0.35, glowSpread: 4,
    clouds: 22, cloudColors: [0xf2f5f9, 0xe6ebf1], flat: 0.45, snow: true },
  moon: { top: 0x020308, curve: 0.3, sunAt: MEADOW_SUN, sunUp: 0.2, sun: 0xffffff, sunR: 0.03, sunShow: 1, glow: 0.15, glowSpread: 40,
    clouds: 0, cloudColors: [], flat: 0.5, planet: true, meteors: true, ufo: true },
  // Seen from Jupiter's cloud tops: a dark blue high sky over a hazy tan horizon, a small far sun, thin banded haze.
  jupiter: { top: 0x1c2240, curve: 0.45, sunAt: [36, 52, 30], sunUp: 0.2, sun: 0xfff6e6, sunR: 0.014, sunShow: 1, glow: 0.35, glowSpread: 14,
    clouds: 18, cloudColors: [0xe9d2ae, 0xd6a77c, 0xf2e6d2], flat: 0.12 },
  candy: { top: 0xb9c6ff, curve: 0.7, sunAt: MEADOW_SUN, sunUp: 0.16, sun: 0xfff6d8, sunR: 0.05, sunShow: 1, glow: 0.5, glowSpread: 8,
    clouds: 22, cloudColors: [0xffc4e4, 0xc7e3ff, 0xe8d0ff, 0xfff1f8], flat: 0.75, rainbow: true },
};

/** The sky extras a realistic look may hide (src/real/types.ts RealSkyExtras). */
const EXTRAS: SkyExtra[] = ['clouds', 'birds', 'planet', 'meteors', 'ufo', 'rainbow', 'snow'];

/**
 * A realistic look's sky, as src/real3d.ts hands it over: the photo (`map` and its dome material `mat`, both null for a
 * look without one), the surrounding light (`env`), the sunlight's and horizon's colors, which extras stay (`keep`), the
 * look's own sky objects (`extras`) and bird.
 */
export interface RealSky {
  skin: SkinId; map: THREE.Texture | null; mat: THREE.ShaderMaterial | null; photo: RealSkyPhoto | null; env: THREE.Texture | null;
  sun: number; horizon: number; keep: Partial<Record<SkyExtra, boolean>>; extras: THREE.Object3D[];
  bird: { geo: THREE.BufferGeometry; mat: THREE.Material } | null;
}

/** How far the dome and the far things are (the camera sees to 2600). */
const DOME = 2000;
/** The birds: where their circles are (from the start) and how high. */
const BIRDS = { flock: 5, at: 120, up: 9 };

const v3 = () => new THREE.Vector3();

export class SkyView {
  /** Carried with the camera: the dome and everything far. */
  readonly group = new THREE.Group();
  /** In the world: the birds. */
  readonly world = new THREE.Group();
  /** The light's offset from what it shines on, for the skin shown (view.ts places the sun light with it). */
  readonly sunAt = new THREE.Vector3(...MEADOW_SUN);
  private look: SkyLook = SKY_LOOKS.meadow;
  private time = 0;
  private storm = 0;
  private dome: THREE.Mesh;
  private domeMat: THREE.ShaderMaterial;
  private clouds: THREE.InstancedMesh;
  private cloudMat: THREE.MeshBasicMaterial;
  private cloudCount = 0;
  private birds: THREE.InstancedMesh;
  private birdKind: 'flock' | 'vulture' | null = null;
  private birdRound = -1;
  private birdAt = v3();
  private planet: THREE.Mesh;
  private meteors: THREE.InstancedMesh;
  private meteorState = [0, 1, 2].map(() => ({ t: -1, wait: 4 + Math.random() * 6, from: v3(), dir: v3(), side: v3(), len: 0 }));
  private ufo: THREE.Group;
  private ufoLights: THREE.InstancedMesh;
  private ufoState = { t: -1, wait: 9, a: 0, b: 0 };
  private rainbow: THREE.Mesh;
  private snow: THREE.Points;
  private snowMat: THREE.ShaderMaterial;
  private tmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: v3(), s: v3(), a: v3(), b: v3(), c: v3(), col: new THREE.Color(), e: new THREE.Euler() };
  /** Counts for the notes: draw calls and triangles the sky adds now. */
  stats = { draws: 0, triangles: 0 };
  /**
   * A realistic look's sky (Nice and Best, once fetched; src/real3d.ts): a photo on the dome in place of the gradient,
   * sun and puffy clouds, and the light that surrounds the scene (`env`), with the look's extras. Null: today's sky.
   */
  private photo: RealSky | null = null;
  private gradientAt = new THREE.Vector3(...MEADOW_SUN);
  /** Today's bird model, put back when a look's own bird goes. */
  private birdModel: { geo: THREE.BufferGeometry; mat: THREE.Material } | null = null;
  /** The skin shown, which a look's sky must belong to. */
  private skin: SkinId = 'meadow';
  /** Extras the look hides (they stay hidden while it is on). */
  private hides = new Set<SkyExtra>();
  /** The skin's day colors for the top and the horizon of the dome (daylight.ts blends from them). */
  readonly base = { top: new THREE.Color(), horizon: new THREE.Color() };
  /** The clouds' tint for the time of day (daylight.ts), under the storm's gray. */
  private cloudTint = new THREE.Color(1, 1, 1);

  constructor() {
    // The dome: a gradient from the horizon (the fog's color) to the top, the sun and its glow drawn in. Drawn first,
    // behind everything, writing no depth.
    this.domeMat = new THREE.ShaderMaterial({
      uniforms: {
        top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, curve: { value: 0.5 },
        sunDir: { value: v3() }, sun: { value: new THREE.Color() }, sunCos: { value: 0.999 }, sunShow: { value: 1 }, glow: { value: 0.5 }, glowSpread: { value: 8 }, storm: { value: 0 },
      },
      vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 horizon; uniform float curve; uniform vec3 sunDir; uniform vec3 sun; uniform float sunCos;
        uniform float sunShow; uniform float glow; uniform float glowSpread; uniform float storm; varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float up = pow(clamp(d.y, 0.0, 1.0), curve);
          vec3 col = mix(horizon, top, up);
          float s = dot(d, sunDir);
          float show = sunShow * (1.0 - storm);
          col += sun * glow * show * pow(max(s, 0.0), glowSpread * 8.0);
          col += sun * glow * show * 0.25 * pow(max(s, 0.0), glowSpread);
          float disc = smoothstep(sunCos - 0.00025, sunCos + 0.00025, s) * smoothstep(-0.004, 0.0, d.y);
          col = mix(col, sun, disc * show);
          float grey = dot(col, vec3(0.3, 0.55, 0.15));
          col = mix(col, vec3(grey * 0.7), storm * 0.6);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(DOME, 32, 16), this.domeMat);
    this.dome.renderOrder = -1000; this.dome.frustumCulled = false;
    this.group.add(this.dome);

    // Clouds: puffs of a few flat-shaded blobs, each cloud five instances of one blob, in a ring far round the camera.
    // Unlit, with the shading painted on (tops white, undersides a little blue-gray), so they stay white whatever the
    // ground's bounce light is.
    this.cloudMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    const puff = new THREE.IcosahedronGeometry(1, 1).toNonIndexed(), pp = puff.getAttribute('position'), pc = new Float32Array(pp.count * 3);
    for (let i = 0; i < pp.count; i += 3) {
      const ny = (pp.getY(i) + pp.getY(i + 1) + pp.getY(i + 2)) / 3, nx = (pp.getX(i) + pp.getX(i + 1) + pp.getX(i + 2)) / 3;
      const k = 0.8 + 0.2 * Math.max(0, Math.min(1, ny * 0.9 + 0.5)) + 0.04 * nx;
      for (let j = 0; j < 3; j++) { pc[3 * (i + j)] = k * 0.97; pc[3 * (i + j) + 1] = k * 0.98; pc[3 * (i + j) + 2] = Math.min(1, k * 1.02); }
    }
    puff.setAttribute('color', new THREE.BufferAttribute(pc, 3));
    this.clouds = new THREE.InstancedMesh(puff, this.cloudMat, 7 * 26);
    this.clouds.setColorAt(0, new THREE.Color(0xffffff));
    this.clouds.frustumCulled = false;
    this.group.add(this.clouds);

    // Birds: a shallow V of two wings; flapping is the wings' tilt, by scaling the V's height.
    const wing = new THREE.BufferGeometry();
    wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.18, -1, 0.35, -0.15, 0, 0, -0.18, 0, 0, 0.18, 0, 0, -0.18, 1, 0.35, -0.15], 3));
    wing.computeVertexNormals();
    this.birds = new THREE.InstancedMesh(wing, new THREE.MeshLambertMaterial({ color: 0x2a2f3a, side: THREE.DoubleSide }), BIRDS.flock);
    this.birds.frustumCulled = false; this.birds.count = 0;
    this.world.add(this.birds);

    // The home planet: blue seas, white clouds and a little land, lit from the sun's side.
    const tex = planetTexture();
    this.planet = new THREE.Mesh(new THREE.SphereGeometry(125, 32, 20), new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, sunDir: { value: v3() } },
      vertexShader: `varying vec2 vUv; varying vec3 vN; void main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 sunDir; varying vec2 vUv; varying vec3 vN;
        void main() {
          vec3 c = texture2D(map, vUv).rgb;
          float l = smoothstep(-0.15, 0.35, dot(normalize(vN), sunDir));
          gl_FragColor = vec4(c * (0.1 + 0.95 * l), 1.0);
          #include <colorspace_fragment>
        }`,
      fog: false,
    }));
    // Low in the sky, ahead of the usual view (the camera starts looking toward -x, -z), tilted a little.
    this.planet.position.set(-0.52, 0.13, -0.83).normalize().multiplyScalar(1500);
    this.planet.rotation.set(0.35, 2.2, 0.2);
    this.planet.renderOrder = -900;
    this.group.add(this.planet);

    // Meteors: thin glowing streaks, added light, faded by their color.
    const streak = new THREE.PlaneGeometry(1, 1); streak.translate(-0.5, 0, 0);
    const sc = new Float32Array(streak.getAttribute('position').count * 3);
    for (let i = 0; i < sc.length / 3; i++) { const x = streak.getAttribute('position').getX(i); const k = 1 + x * 0.95; sc[3 * i] = k; sc[3 * i + 1] = k; sc[3 * i + 2] = k; }
    streak.setAttribute('color', new THREE.BufferAttribute(sc, 3));
    this.meteors = new THREE.InstancedMesh(streak, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }), 3);
    this.meteors.setColorAt(0, new THREE.Color(0));
    this.meteors.frustumCulled = false; this.meteors.renderOrder = -800;
    this.group.add(this.meteors);

    // A saucer: a lens-shaped hull, a clear dome on top, a ring of lights round its rim. No beam.
    this.ufo = new THREE.Group();
    const hull = new THREE.LatheGeometry([[0, -1.1], [3.2, -0.55], [6, 0], [3.4, 0.55], [0, 0.7]].map(([x, y]) => new THREE.Vector2(x, y)), 24);
    this.ufo.add(new THREE.Mesh(hull, new THREE.MeshStandardMaterial({ color: 0xd4dbe6, emissive: 0x30343c, metalness: 0.15, roughness: 0.35, flatShading: true, fog: false })));
    const cap = new THREE.Mesh(new THREE.SphereGeometry(2.3, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x9fe8ff, emissive: 0x2a7f9f, roughness: 0.1, transparent: true, opacity: 0.85, fog: false }));
    cap.position.y = 0.5; this.ufo.add(cap);
    this.ufoLights = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 8, 6), new THREE.MeshBasicMaterial({ fog: false }), 10);
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; this.tmp.m.makeTranslation(Math.cos(a) * 5.1, 0.05, Math.sin(a) * 5.1); this.ufoLights.setMatrixAt(k, this.tmp.m); this.ufoLights.setColorAt(k, this.tmp.col.setHex(0xffe066)); }
    this.ufo.add(this.ufoLights);
    this.ufo.visible = false;
    this.group.add(this.ufo);

    // A rainbow: half a flat ring standing far off, its bands a color per vertex, see-through.
    const ring = new THREE.RingGeometry(520, 600, 64, 6, 0, Math.PI);
    const rp = ring.getAttribute('position'), rc = new Float32Array(rp.count * 3), bands = [0xff6b6b, 0xffa94d, 0xffe066, 0x8ce99a, 0x74c0fc, 0xb197fc].map(h => new THREE.Color(h));
    for (let i = 0; i < rp.count; i++) {
      const r = Math.hypot(rp.getX(i), rp.getY(i)), f = Math.min(0.999, Math.max(0, (600 - r) / 80)) * (bands.length - 1), k = Math.floor(f), c = this.tmp.col.copy(bands[k]).lerp(bands[Math.min(bands.length - 1, k + 1)], f - k);
      rc[3 * i] = c.r; rc[3 * i + 1] = c.g; rc[3 * i + 2] = c.b;
    }
    ring.setAttribute('color', new THREE.BufferAttribute(rc, 3));
    this.rainbow = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.42, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    this.rainbow.position.set(-0.6, 0, -0.8).normalize().multiplyScalar(1300);
    this.rainbow.position.y = -300;
    this.rainbow.lookAt(0, -300, 0);
    this.rainbow.renderOrder = -700;
    this.group.add(this.rainbow);

    // Snow: round white flakes in a box round the camera, falling and swaying in the shader (nothing moves on the CPU).
    const N = 400, sp = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) { sp[3 * i] = Math.random() * 40; sp[3 * i + 1] = Math.random() * 26; sp[3 * i + 2] = Math.random() * 40; seed[i] = Math.random(); }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    this.snowMat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, eye: { value: v3() }, scale: { value: 300 } },
      vertexShader: `uniform float time; uniform vec3 eye; uniform float scale; attribute float seed; varying float vFade;
        void main() {
          vec3 box = vec3(40.0, 26.0, 40.0);
          vec3 p = position + vec3(sin(time * 0.6 + seed * 20.0) * 1.2 + time * 0.6, -time * (1.6 + seed * 1.2), cos(time * 0.5 + seed * 13.0) * 1.2);
          p = mod(p - eye + box * 0.5, box) - box * 0.5 + eye;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = scale * (0.08 + 0.06 * seed) / -mv.z;
          float d = length(p - eye);
          vFade = (1.0 - smoothstep(15.0, 19.0, d)) * smoothstep(3.0, 4.0, d);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying float vFade;
      void main() {
        vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25 || vFade < 0.5) discard; gl_FragColor = vec4(1.0);
        #include <colorspace_fragment>
      }`,
      fog: false,
    });
    this.snow = new THREE.Points(sg, this.snowMat);
    this.snow.frustumCulled = false;
    this.world.add(this.snow);
    this.setSkin('meadow', 0x8fd0ff);
  }

  /** The drawing buffer's height in pixels and the camera's field of view, for the size of snowflakes. */
  screen(height: number, fov: number) { this.snowMat.uniforms.scale.value = height / (2 * Math.tan(fov * Math.PI / 360)); }

  /** Shows a skin's sky. `horizon` is its fog color. */
  setSkin(id: SkinId, horizon: number) {
    const L = this.look = SKY_LOOKS[id] ?? SKY_LOOKS.meadow, u = this.domeMat.uniforms;
    this.sunAt.set(...L.sunAt); this.gradientAt.copy(this.sunAt);
    this.skin = id;
    if (this.photo && this.photo.skin !== id) this.setPhoto(null);
    (u.top.value as THREE.Color).setHex(L.top); (u.horizon.value as THREE.Color).setHex(horizon); u.curve.value = L.curve;
    this.base.top.setHex(L.top); this.base.horizon.setHex(horizon);
    const az = Math.atan2(L.sunAt[2], L.sunAt[0]);
    (u.sunDir.value as THREE.Vector3).set(Math.cos(az) * Math.cos(L.sunUp), Math.sin(L.sunUp), Math.sin(az) * Math.cos(L.sunUp)); (u.sun.value as THREE.Color).setHex(L.sun);
    u.sunCos.value = Math.cos(L.sunR); u.sunShow.value = L.sunShow; u.glow.value = L.glow; u.glowSpread.value = L.glowSpread;
    ((this.planet.material as THREE.ShaderMaterial).uniforms.sunDir.value as THREE.Vector3).copy(this.sunAt).normalize();
    this.layClouds(L);
    this.birdKind = L.birds ?? null; this.birds.count = 0; this.birdRound = -1;
    if (!this.birdModel) (this.birds.material as THREE.MeshLambertMaterial).color.setHex(L.birds === 'vulture' ? 0x3b2f2a : 0x2a2f3a);
    this.planet.visible = !!L.planet;
    this.meteors.visible = !!L.meteors; this.meteors.count = 0;
    this.ufo.visible = false; this.ufoState.t = -1; this.ufoState.wait = 9;
    this.rainbow.visible = !!L.rainbow;
    this.snow.visible = !!L.snow;
    this.showPhoto();
    this.setStorm(this.storm);
    this.count();
  }

  /**
   * Shows a realistic look's sky (src/real3d.ts): its photo on the dome (if it has one), the light made from it or from
   * the look's own source (`env`), its extras; or null for today's sky. It belongs to one skin: a change of skin drops it.
   */
  setPhoto(photo: RealSky | null) {
    if (photo && photo.skin !== this.skin) photo = null;
    const was = this.photo;
    if (was && was !== photo) {
      for (const o of was.extras) this.group.remove(o);
      if (this.birdModel) { this.birds.geometry = this.birdModel.geo; this.birds.material = this.birdModel.mat; this.birdModel = null; }
    }
    this.photo = photo;
    if (photo && photo !== was) {
      for (const o of photo.extras) this.group.add(o);
      if (photo.bird) { this.birdModel = { geo: this.birds.geometry, mat: this.birds.material as THREE.Material }; this.birds.geometry = photo.bird.geo; this.birds.material = photo.bird.mat; }
    }
    // The extras the look hides; the ones it keeps show as the skin's sky says (setSkin).
    this.hides = new Set(photo ? EXTRAS.filter(k => !(photo.keep[k] ?? (k === 'clouds' ? !photo.map : true))) : []);
    this.setSkin(this.skin, (this.domeMat.uniforms.horizon.value as THREE.Color).getHex());
  }

  /**
   * The sky as light, for View.setEnv: the environment texture, the direction the sunlight comes from, its color, and
   * the color low on the horizon (which the fog should take). Null while today's sky is shown.
   */
  env(): { texture: THREE.Texture; sunDir: THREE.Vector3; sunColor: THREE.Color; horizon: THREE.Color } | null {
    if (!this.photo?.env) return null;
    return { texture: this.photo.env, sunDir: this.sunAt.clone().normalize(), sunColor: new THREE.Color(this.photo.sun), horizon: new THREE.Color(this.photo.horizon) };
  }

  private showPhoto() {
    const P = this.photo, H = this.hides, mat = P?.map ? P.mat : null;
    this.dome.material = mat ?? this.domeMat;
    // The photo dome is drawn after the solid things and the foliage, behind them by depth, so its shader runs only where
    // sky shows (most of the picture is ground). Today's dome is drawn first, as always.
    this.dome.renderOrder = mat ? 2 : -1000;
    this.clouds.visible = !H.has('clouds') && this.cloudCount > 0;
    if (H.has('birds')) { this.birdKind = null; this.birds.count = 0; }
    if (H.has('planet')) this.planet.visible = false;
    if (H.has('meteors')) { this.meteors.visible = false; this.meteors.count = 0; }
    if (H.has('ufo')) this.ufo.visible = false;
    if (H.has('rainbow')) this.rainbow.visible = false;
    if (H.has('snow')) this.snow.visible = false;
    if (P && mat && P.photo) {
      // The photo's sun stands where the scene's light comes from (same compass direction), at the photo's own height.
      const u = mat.uniforms, g = this.gradientAt, az = Math.atan2(g.z, g.x), up = P.photo.sunUp * Math.PI / 180, len = g.length();
      this.sunAt.set(Math.cos(az) * Math.cos(up), Math.sin(up), Math.sin(az) * Math.cos(up)).multiplyScalar(len);
      u.map.value = P.map; u.turn.value = az; (u.horizon.value as THREE.Color).setHex(P.horizon);
    } else this.sunAt.copy(this.gradientAt);
  }

  /**
   * How stormy the sky looks, 0 to 1: the sun fades and the sky and clouds go gray. Not called by the game today: the
   * disasters draw their own storm. For them to use if they want.
   */
  setStorm(k: number) {
    this.storm = Math.max(0, Math.min(1, k));
    this.domeMat.uniforms.storm.value = this.storm; if (this.photo?.mat) this.photo.mat.uniforms.storm.value = this.storm;
    this.cloudMat.color.setRGB(1 - 0.45 * this.storm, 1 - 0.43 * this.storm, 1 - 0.4 * this.storm).multiply(this.cloudTint);
  }

  /**
   * The time of day (daylight.ts): the dome's colors, the drawn sun (`sunDir`, a unit direction) and its glow, the
   * clouds' tint, the planet lit from the light's side (`lightAt`, the light's offset), and a photographed sky turned to
   * the sun's compass direction, tinted, and veiled toward the dome's colors as night falls. Every frame; allocates nothing.
   */
  setDay(D: DayLook, sunDir: THREE.Vector3, lightAt: THREE.Vector3) {
    const L = this.look, u = this.domeMat.uniforms;
    (u.top.value as THREE.Color).copy(D.top); (u.horizon.value as THREE.Color).copy(D.horizon);
    (u.sunDir.value as THREE.Vector3).copy(sunDir);
    const low = (D.glowK - 1) / 1.6, sunCol = u.sun.value as THREE.Color;
    sunCol.setHex(L.sun).lerp(D.sunColor, Math.min(1, low * 1.5 + D.night));
    u.sunShow.value = L.sunShow * D.sunShow; u.glow.value = L.glow * D.glowK; u.glowSpread.value = L.glowSpread * D.spreadK;
    ((this.planet.material as THREE.ShaderMaterial).uniforms.sunDir.value as THREE.Vector3).copy(lightAt).normalize();
    if (!this.cloudTint.equals(D.cloud)) { this.cloudTint.copy(D.cloud); this.setStorm(this.storm); }
    // A rainbow needs the sun: it fades away at dusk.
    (this.rainbow.material as THREE.MeshBasicMaterial).opacity = 0.42 * (1 - D.night);
    const P = this.photo;
    // A look's own sky things shaded by the sun (the realistic Moon's Earth, Jupiter's moons) show their phase for the time of day.
    if (P) for (const o of P.extras) o.traverse(x => {
      const m = (x as THREE.Mesh).material as THREE.ShaderMaterial | undefined, d = m?.uniforms?.sunDir?.value;
      if (d instanceof THREE.Vector3) d.copy(lightAt).normalize();
    });
    if (P?.mat && P.photo) {
      const pu = P.mat.uniforms;
      pu.turn.value = Math.atan2(lightAt.z, lightAt.x);
      (pu.tint.value as THREE.Color).copy(D.tint); pu.veil.value = D.veil;
      (pu.veilTop.value as THREE.Color).copy(D.top); (pu.veilHorizon.value as THREE.Color).copy(D.horizon);
      (pu.sunDir.value as THREE.Vector3).copy(sunDir);
      (pu.glowColor.value as THREE.Color).copy(sunCol).multiplyScalar(low * 0.6 * D.sunShow);
    }
  }

  /** Scatters the skin's clouds in a ring far round the camera: each a few blobs, flattened by the skin's `flat`. */
  private layClouds(L: SkyLook) {
    const T = this.tmp, rnd = seeded(7);
    let n = 0;
    for (let c = 0; c < L.clouds; c++) {
      const a = (c + rnd() * 0.7) / L.clouds * Math.PI * 2, d = 760 + rnd() * 380, up = d * (0.05 + rnd() * 0.15), size = 30 + rnd() * 26;
      const cx = Math.cos(a) * d, cz = Math.sin(a) * d, along = a + Math.PI / 2, color = L.cloudColors[c % L.cloudColors.length];
      // A row of five blobs, biggest in the middle, and two more on top of it: a puffy cloud.
      for (let k = 0; k < 7; k++) {
        const top = k >= 5, off = top ? (k === 5 ? -0.45 : 0.4) * size : (k - 2) * size * 0.72 * (0.8 + rnd() * 0.4);
        const r = size * (top ? 0.62 : k === 2 ? 0.85 : k % 2 ? 0.75 : 0.55) * (0.85 + rnd() * 0.3);
        T.p.set(cx + Math.cos(along) * off, up + (top ? size * 0.45 * L.flat : 0), cz + Math.sin(along) * off);
        T.q.setFromEuler(T.e.set(0, rnd() * 6, 0)); T.s.set(r * 1.25, r * L.flat, r);
        this.clouds.setMatrixAt(n, T.m.compose(T.p, T.q, T.s));
        this.clouds.setColorAt(n, T.col.setHex(color));
        n++;
      }
    }
    this.cloudCount = n;
    this.clouds.count = n; this.clouds.visible = n > 0;
    this.clouds.instanceMatrix.needsUpdate = true;
    if (this.clouds.instanceColor) this.clouds.instanceColor.needsUpdate = true;
  }

  /** Moves the sky on by `dt` seconds of the view's time and carries it with the camera. */
  update(dt: number, eye: THREE.Vector3, look?: THREE.Vector3) {
    this.time += dt;
    const t = this.time;
    this.group.position.copy(eye);
    // Clouds drift slowly round.
    this.clouds.rotation.y = t * 0.0035;
    if (this.photo?.mat) this.photo.mat.uniforms.drift.value = t * 0.0035;
    if (this.snow.visible) { this.snowMat.uniforms.time.value = t; (this.snowMat.uniforms.eye.value as THREE.Vector3).copy(eye); }
    if (this.birdKind) this.flyBirds(t, eye, look);
    if (this.meteors.visible) this.flyMeteors(dt);
    if (this.look.ufo && !this.hides.has('ufo')) this.flyUfo(dt);
  }

  /**
   * Birds: now and then a few fly far off in a loose flock, round a slow circle, flapping; the vulture glides in wide
   * circles, its wings held up in a shallow V, flapping only now and then. In the world, far from the start and high.
   */
  private flyBirds(t: number, eye: THREE.Vector3, look?: THREE.Vector3) {
    const T = this.tmp, vulture = this.birdKind === 'vulture';
    // A flock shows for 40 seconds of every 75, the vulture for 70 of every 90. Each time they come, they circle far off
    // the way the camera is looking then, a little above its height, so they are seen against the sky.
    const period = vulture ? 90 : 75, cycle = t % period, on = cycle < (vulture ? 70 : 40), n = vulture ? 1 : BIRDS.flock, round = Math.floor(t / period);
    if (round !== this.birdRound) {
      this.birdRound = round;
      const fx = look ? look.x : -0.6, fz = look ? look.z : -0.8, f = Math.hypot(fx, fz) || 1;
      this.birdAt.set(eye.x + (fx / f) * BIRDS.at, eye.y + BIRDS.up, eye.z + (fz / f) * BIRDS.at);
    }
    this.birds.count = on ? n : 0;
    if (!on) return;
    const a0 = vulture ? t * 0.06 : t * 0.09, R = vulture ? 34 : 26, cx = this.birdAt.x, cz = this.birdAt.z;
    for (let k = 0; k < n; k++) {
      const a = a0 - k * 0.11, r = R + (k % 2 ? 5 : -3) * (k > 0 ? 1 : 0);
      T.p.set(cx + Math.cos(a) * r, this.birdAt.y + (vulture ? 8 : 0) + Math.sin(t * 0.4 + k) * 1.5 + k * 0.8, cz + Math.sin(a) * r);
      // Facing along the circle, banked into it.
      T.q.setFromEuler(T.e.set(0, -a, vulture ? 0.25 : 0.12, 'YXZ'));
      let flap = vulture ? 0.75 + (Math.sin(t * 0.7) > 0.93 ? Math.sin(t * 9) * 0.8 : 0) : Math.sin(t * 9 + k * 1.7) * 1.3;
      // A look's own bird (the realistic Meadow's) flaps and glides: a few beats, then wings held a little up, each bird
      // on its own clock (2026-12-18). Today's birds are unchanged.
      if (this.birdModel && !vulture) {
        const u = t + k * 1.37, c = (u % 4.2) / 4.2, beat = ease(c / 0.08) * (1 - ease((c - 0.45) / 0.1));
        flap = 0.4 + (Math.sin(u * 9) * 1.1 - 0.4) * beat;
      }
      const size = vulture ? 2.8 : 1.2;
      T.s.set(size, size * flap, size);
      this.birds.setMatrixAt(k, T.m.compose(T.p, T.q, T.s));
    }
    this.birds.instanceMatrix.needsUpdate = true;
  }

  /** Meteors: now and then one streaks across the sky, fading in and out, at most three at once. */
  private flyMeteors(dt: number) {
    const T = this.tmp;
    let shown = 0;
    for (const s of this.meteorState) {
      if (s.t < 0) {
        s.wait -= dt;
        if (s.wait > 0) continue;
        // Start somewhere 15 to 45 degrees up, heading down and across.
        const a = Math.random() * Math.PI * 2, el = 0.12 + Math.random() * 0.22;
        s.from.set(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)).multiplyScalar(1100);
        const side = T.a.set(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(Math.random() < 0.5 ? 1 : -1);
        s.dir.copy(side).addScaledVector(T.b.set(0, -1, 0), 0.2 + Math.random() * 0.15).normalize();
        s.side.copy(s.from).normalize();                         // the streak faces the camera (at the middle)
        s.len = 70 + Math.random() * 60; s.t = 0;
      }
      s.t += dt;
      const life = 1.1;
      if (s.t > life) { s.t = -1; s.wait = 5 + Math.random() * 9; continue; }
      const f = s.t / life, bright = Math.sin(Math.PI * f);
      T.p.copy(s.from).addScaledVector(s.dir, f * 420);
      // Basis: x along its travel (its head at x = 0, the tail behind), z toward the camera.
      T.c.copy(s.side).negate(); T.b.crossVectors(T.c, s.dir).normalize();
      T.m.makeBasis(s.dir, T.b, T.c).scale(T.s.set(s.len * (0.4 + 0.6 * bright), 2.2, 1)).setPosition(T.p);
      this.meteors.setMatrixAt(shown, T.m);
      this.meteors.setColorAt(shown, T.col.setRGB(bright, bright * 0.95, bright * 0.85));
      shown++;
    }
    this.meteors.count = shown;
    this.meteors.instanceMatrix.needsUpdate = true;
    if (this.meteors.instanceColor) this.meteors.instanceColor.needsUpdate = true;
  }

  /** The saucer: every minute or so it glides across far overhead in about 26 seconds, bobbing, its lights chasing round. */
  private flyUfo(dt: number) {
    const U = this.ufoState, T = this.tmp;
    if (U.t < 0) {
      U.wait -= dt;
      if (U.wait > 0) { this.ufo.visible = false; return; }
      U.t = 0; U.a = Math.random() * Math.PI * 2; U.b = U.a + Math.PI * (0.6 + Math.random() * 0.5);
    }
    U.t += dt;
    const life = 26, f = U.t / life;
    if (f >= 1) { U.t = -1; U.wait = 50 + Math.random() * 40; this.ufo.visible = false; return; }
    this.ufo.visible = true;
    // From one side of the sky to the other, along a chord 420 out, 48 up (6 to 10 degrees: the camera, which always
    // looks down a little, sees no higher than about 17 degrees).
    T.a.set(Math.cos(U.a), 0, Math.sin(U.a)).multiplyScalar(420); T.b.set(Math.cos(U.b), 0, Math.sin(U.b)).multiplyScalar(420);
    this.ufo.position.lerpVectors(T.a, T.b, f); this.ufo.position.y = 48 + Math.sin(U.t * 1.3) * 3;
    this.ufo.rotation.set(Math.sin(U.t * 0.9) * 0.08, U.t * 0.8, Math.cos(U.t * 0.7) * 0.08);
    this.ufo.scale.setScalar(2.2);
    for (let k = 0; k < 10; k++) this.ufoLights.setColorAt(k, T.col.setHex((k + Math.floor(U.t * 6)) % 3 === 0 ? 0xffffff : k % 2 ? 0xff7ad9 : 0x7affc8));
    if (this.ufoLights.instanceColor) this.ufoLights.instanceColor.needsUpdate = true;
  }

  /** Draw calls and triangles the sky adds for the skin shown (the saucer and meteors counted as if showing). */
  private count() {
    const tri = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    let draws = 1, tris = tri(this.dome.geometry);
    if (this.cloudCount && this.clouds.visible) { draws++; tris += this.cloudCount * tri(this.clouds.geometry); }
    if (this.birdKind) { draws++; tris += (this.birdKind === 'flock' ? BIRDS.flock : 1) * 2; }
    if (this.look.planet) { draws++; tris += tri(this.planet.geometry); }
    if (this.look.meteors) { draws++; tris += 6; }
    if (this.look.ufo) { draws += 3; this.ufo.traverse(o => { const m = o as THREE.Mesh; if (m.geometry) tris += tri(m.geometry) * (o === this.ufoLights ? 10 : 1); }); }
    if (this.look.rainbow) { draws++; tris += tri(this.rainbow.geometry); }
    if (this.look.snow) { draws++; tris += 0; }
    this.stats = { draws, triangles: Math.round(tris) };
  }
}

/** A small seeded random source, so a skin's clouds are always in the same places. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** The home planet's face, painted once: deep blue sea, a few green and sandy lands, white cloud bands and ice caps. */
function planetTexture(): THREE.Texture {
  const W = 256, H = 128, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!, rnd = seeded(11);
  g.fillStyle = '#2f6fd6'; g.fillRect(0, 0, W, H);
  const blob = (x: number, y: number, r: number, color: string) => {
    g.fillStyle = color;
    for (let k = 0; k < 9; k++) { g.beginPath(); g.ellipse(x + (rnd() - 0.5) * r * 1.4, y + (rnd() - 0.5) * r * 0.8, r * (0.4 + rnd() * 0.5), r * (0.25 + rnd() * 0.35), 0, 0, Math.PI * 2); g.fill(); }
  };
  for (let k = 0; k < 6; k++) blob(rnd() * W, 30 + rnd() * 68, 14 + rnd() * 14, k % 3 === 2 ? '#d9c38a' : '#4aa35a');
  g.globalAlpha = 0.85;
  for (let k = 0; k < 14; k++) { g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(rnd() * W, 10 + rnd() * 108, 18 + rnd() * 30, 3 + rnd() * 4, (rnd() - 0.5) * 0.4, 0, Math.PI * 2); g.fill(); }
  g.globalAlpha = 1;
  g.fillStyle = '#f4f8ff'; g.fillRect(0, 0, W, 9); g.fillRect(0, H - 9, W, 9);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * The sky photo on a sphere. 'dome': the backdrop, its foot melting into the horizon color (the fog's) just above the
 * horizon and below it. 'env': the scene's surrounding light, with the ground below the horizon (`ground`, Meadow's a
 * dim meadow green) so things are lit by the sky from above and by the ground from below. The photo's columns go round
 * the compass, turned so its sun stands at `turn` (the light's compass direction); its rows climb from the horizon
 * (`photo.rows`). The numbers are the look's (src/real/<skin>.ts).
 */
export function photoSkyMaterial(mode: 'dome' | 'env', photo: RealSkyPhoto, horizon: number, ground: number): THREE.ShaderMaterial {
  const a = photo.rows.toFixed(4);
  return new THREE.ShaderMaterial({
    uniforms: {
      map: { value: null }, turn: { value: 0 }, drift: { value: 0 }, horizon: { value: new THREE.Color(horizon) }, storm: { value: 0 }, ground: { value: new THREE.Color(ground) }, gain: { value: 1 },
      // The time of day (SkyView.setDay; the dome only): a tint, a veil toward drawn colors, and a sunset glow round the sun.
      tint: { value: new THREE.Color(1, 1, 1) }, veil: { value: 0 }, veilTop: { value: new THREE.Color() }, veilHorizon: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, glowColor: { value: new THREE.Color(0, 0, 0) },
    },
    vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D map; uniform float turn; uniform float drift; uniform vec3 horizon; uniform float storm; uniform vec3 ground; uniform float gain; varying vec3 vDir;
      uniform vec3 tint; uniform float veil; uniform vec3 veilTop; uniform vec3 veilHorizon; uniform vec3 sunDir; uniform vec3 glowColor;
      void main() {
        vec3 d = normalize(vDir);
        float el = asin(clamp(d.y, -1.0, 1.0)) / 1.5707963, A = ${a};
        // The camera looks down and sees only the lowest few degrees, mostly haze: the photo is drawn ${photo.lift} times
        // steeper near the horizon (easing back to true at the top), so its clouds show above the hills.
        float e = 1.0 - pow(1.0 - max(el, 0.0), ${photo.lift.toFixed(2)});
        float t = (-A + sqrt(A * A + 4.0 * (1.0 - A) * e)) / (2.0 * (1.0 - A));
        float u = fract((atan(d.z, d.x) - turn - drift) / 6.2831853 + ${photo.sunU.toFixed(4)});
        // The photo is magnified (texels larger than pixels), so no mipmaps: none of the seam they would draw where u wraps.
        vec3 col = texture2D(map, vec2(u, clamp(t, 0.002, 0.998))).rgb;
        ${mode === 'dome'
          ? `col = mix(horizon, col, smoothstep(0.0, 0.035, el));
        float s = max(dot(d, sunDir), 0.0);
        col = mix(col * tint, mix(veilHorizon, veilTop, pow(max(d.y, 0.0), 0.5)), veil) + glowColor * (pow(s, 6.0) + 0.5 * pow(s, 60.0));`
          : 'col = el >= 0.0 ? mix(horizon, col, smoothstep(0.0, 0.03, el)) : mix(horizon, ground, smoothstep(0.0, 0.12, -el));'}
        float grey = dot(col, vec3(0.3, 0.55, 0.15));
        col = mix(col, vec3(grey * 0.7), storm * 0.6) * gain;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
}

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
