import * as THREE from 'three';
import { FAR, RING, horizonRing, placeFar, farHiddenBy, type FarPicture, type FarProp } from './core/farScenery';
import type { Built, SkinId } from './core/scenery';
import type { Terrain } from './core/terrain';
import { FAR_MODELS } from './farModels3d';
import { facetedModel, type RealProps } from './scenery3d';

/**
 * Drawing the far scenery (src/core/farScenery.ts says what stands where): two draw calls for all of it, no shadows, no
 * lights of its own, nothing per frame but one color.
 *
 * - The far props are upright pictures (two triangles each) that turn to face the camera. The pictures are not files:
 *   when a land is first shown, each of the skin's big kinds is drawn once, as the look shown draws it, from two heights
 *   (nearly level, and from above) into one small atlas. Each prop shows the one nearer to how the camera sees it.
 *   The pictures are lit as at noon and kept as finished screen colors (tone curve and all), so a pixel of a far prop
 *   costs one look at the atlas, a multiplication and the fog; `light` then follows the time of day and storms for all
 *   of them at once.
 * - The horizon is one ring of low shapes, a color per vertex.
 *
 * Both take the scene's fog, but never quite all of it where their `haze` is under 1, so a horizon stays a horizon.
 */

/** The two heights the pictures are drawn from (radians up), and the sine of the height at which a prop changes from one to the other. */
const UP = [0.09, 0.6], CHANGE = 0.31;
/** A picture's size in the atlas (pixels), the margin round it, and how much larger it is drawn before being shrunk into its place. */
const CELL = 128, PAD = 4, OVER = 2;
/** Pictures drawn into the atlas per frame: spread out, so no frame is late. */
const PER_FRAME = 3;

/** What lights the scene, from the view: colors times strengths. */
export interface FarLight { hemi: THREE.Color; bounce: THREE.Color; sun: THREE.Color; env: number; /** The camera's exposure. */ exposure: number; /** How dark the night is, 0 to 1. */ night: number }
export interface FarScene { skin: SkinId; terrain: Terrain; run: Built; real: RealProps | null; lookKey: string; /** The noon light the pictures are drawn in. */ light: FarLight; /** Whether the level draws with the tone curve. */ toned: boolean; environment: THREE.Texture | null }

interface Atlas { key: string; target: THREE.WebGLRenderTarget; cols: number; rows: number; /** Per picture and height: left, right, bottom, top of what it shows, round the prop's foot at size 1. */ box: Float32Array }

const VERT = `
  attribute vec4 at; attribute vec4 how;
  uniform vec4 box[BOXES]; uniform vec2 grid; uniform vec3 foot[PICS];
  varying vec2 vUv; varying float vFog; varying vec2 vHow;
  void main() {
    int pic = int(how.x + 0.5);
    vec3 to = cameraPosition - at.xyz; float far = length(to); to /= far;
    float row = to.y > ${CHANGE.toFixed(2)} + 0.1 * (how.w - 0.5) ? 1.0 : 0.0;
    vec4 b = box[pic * 2 + int(row)];
    float up = row > 0.5 ? ${UP[1].toFixed(2)} : ${UP[0].toFixed(2)};
    // Mirrored for some, so a grove does not look stamped.
    float u = how.y > 0.5 ? 1.0 - uv.x : uv.x;
    vec2 q = vec2(mix(b.x, b.y, u) * (how.y > 0.5 ? -1.0 : 1.0), mix(b.z, b.w, uv.y));
    // What lies on the ground is as flat as the camera's height makes it.
    if (foot[pic].y > 0.5) q.y *= clamp(to.y / sin(up), 0.0, 1.7);
    vec2 h = normalize(to.xz + vec2(1e-4, 0.0));
    vec3 side = vec3(h.y, 0.0, -h.x), rise = vec3(-h.x * sin(up), cos(up), -h.y * sin(up));
    // A little toward the camera, along its line of sight, so the ground does not cut off the near side of the foot.
    vec3 p = at.xyz + (side * q.x + rise * q.y) * at.w + to * min(foot[pic].x * at.w, far * 0.5);
    float cell = float(pic * 2) + row, col = mod(cell, grid.x), line = floor(cell / grid.x);
    vUv = (vec2(col, line) + ${(PAD / CELL).toFixed(5)} + vec2(u, uv.y) * ${(1 - 2 * PAD / CELL).toFixed(5)}) / grid;
    vHow = vec2(how.z, 0.95 + 0.1 * how.w);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    vFog = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const FOG = `uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; uniform float dust; uniform vec3 light;`;
const FRAG = `
  ${FOG} uniform sampler2D map; uniform vec2 size;
  varying vec2 vUv; varying float vFog; varying vec2 vHow;
  void main() {
    vec4 t = texture2D(map, vUv);
    if (t.a < 0.1) discard;
    // Shrunk small, a picture's edges thin out: made fuller the smaller it is drawn. The edge then covers part of a pixel (alpha to coverage).
    vec2 dx = dFdx(vUv * size), dy = dFdy(vUv * size);
    float small = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))), a = t.a * (1.0 + 0.25 * small);
    a = clamp((a - 0.42) / max(fwidth(a), 0.001) + 0.5, 0.0, 1.0);
    if (a < 0.02) discard;
    // The fog goes on over the finished colors, as three.js's own does (its color comes finished too).
    gl_FragColor = vec4(mix(t.rgb / t.a * light * vHow.y, fogColor, min(smoothstep(fogNear, fogFar, vFog), mix(vHow.x, 1.0, dust))), a);
  }`;
const RING_VERT = `
  uniform vec3 light; attribute vec3 color; attribute float haze; varying vec3 vCol; varying float vFog; varying float vHaze;
  void main() { vCol = pow(color, vec3(1.0 / 2.2)) * light; vHaze = haze; vec4 mv = viewMatrix * modelMatrix * vec4(position, 1.0); vFog = -mv.z; gl_Position = projectionMatrix * mv; }`;
const RING_FRAG = `
  ${FOG} varying vec3 vCol; varying float vFog; varying float vHaze;
  void main() {
    gl_FragColor = vec4(mix(vCol, fogColor, min(max(smoothstep(fogNear, fogFar, vFog), min(vHaze, 0.45)), mix(vHaze, 1.0, dust))), 1.0);
  }`;

export class FarView {
  readonly group = new THREE.Group();
  /** For notes, tests and pictures: what is drawn, the atlas's size, and what making it took (ms of this page's own time; how many frames). */
  stats = { props: 0, shown: 0, triangles: 0, atlas: [0, 0], placeMs: 0, bakeMs: 0, frames: 0 };
  private want: FarScene | null = null;
  private wantKey = '';
  private shownKey = '';
  private work: { key: string; step: () => boolean } | null = null;
  private placed: FarProp[] = [];
  private placedKey = '';
  private atlas: Atlas | null = null;
  private billboards: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> | null = null;
  private ring: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  /** Shared by both materials: the light now over the noon light, and 1 in a sandstorm. */
  private shared = { light: { value: new THREE.Color(1, 1, 1) }, dust: { value: 0 } };
  private noon = new THREE.Color(1, 1, 1);
  private now = new THREE.Color();

  constructor(private renderer: THREE.WebGLRenderer, private camera: THREE.Camera, private scene: THREE.Scene) {}

  /** Nothing left to make: the far scenery of the land and look last asked for is shown (or it has none). */
  get ready() { return this.shownKey === this.wantKey && !this.work; }

  /** Says what is shown now. Cheap when only the run changed: the props it is in the way of are left out. */
  update(s: FarScene) {
    const key = `${s.skin}|${s.terrain.id}:${s.terrain.seed}|${s.lookKey}`;
    this.want = s; this.wantKey = key;
    this.sum(s.light, this.noon);
    if (key === this.shownKey) { this.fill(); return; }
    // Another skin or land: its far things go at once. The same land in another look keeps them until the new ones are in.
    if (!this.shownKey.startsWith(`${s.skin}|${s.terrain.id}:${s.terrain.seed}|`)) this.clear();
  }

  /** Every frame, before drawing: goes on making what is wanted (`go`: the look's files are in and the game is running), and follows the light. */
  tick(go: boolean, light: FarLight, dust: number) {
    this.sum(light, this.now);
    const L = this.shared.light.value, n = this.noon;
    const k = (a: number, b: number) => (light.exposure * a / Math.max(0.01, b)) ** (1 / 2.2);   // for finished colors, not light
    L.setRGB(k(this.now.r, n.r), k(this.now.g, n.g), k(this.now.b, n.b));
    // Sweets glow softly at night, as the near ones do.
    if (this.want?.skin === 'candy') L.addScalar(0.24 * light.night);
    this.shared.dust.value = Math.min(1, dust * 1.5);
    if (this.work && this.work.key !== this.wantKey) this.work = null;
    if (!this.work && go && this.want && this.wantKey !== this.shownKey) this.work = { key: this.wantKey, step: this.make(this.want, this.wantKey) };
    if (this.work) { const t = performance.now(); this.stats.frames++; if (this.work.step()) this.work = null; this.stats.bakeMs += performance.now() - t; }
  }

  /** The light falling on an upright thing, roughly: the sky's and the ground's, the sun's from one side, and the surrounding light. */
  private sum(l: FarLight, out: THREE.Color) {
    return out.setRGB(...(['r', 'g', 'b'] as const).map(c => 0.6 * l.hemi[c] + 0.4 * l.bounce[c] + 0.85 * l.sun[c] + 1.1 * l.env) as [number, number, number]);
  }

  private clear() {
    for (const m of [this.billboards, this.ring]) if (m) { this.group.remove(m); m.geometry.dispose(); m.material.dispose(); }
    this.billboards = this.ring = null; this.shownKey = '';
    this.stats.props = this.stats.shown = this.stats.triangles = 0;
  }

  /** Makes a land's far scenery a step a frame: the returned function does the next step and says whether that was the last. */
  private make(s: FarScene, key: string): () => boolean {
    const spec = FAR[s.skin], atlasKey = `${s.skin}|${s.lookKey}`;
    this.stats.bakeMs = 0; this.stats.frames = 0;
    let bake: (() => Atlas | null) | null = null, atlas = this.atlas?.key === atlasKey ? this.atlas : null, warm: 'no' | 'wait' | 'yes' = 'no', made: [typeof this.billboards, typeof this.ring] | null = null;
    return () => {
      if (!spec) { this.clear(); this.shownKey = key; return true; }
      const landKey = `${s.skin}|${s.terrain.id}:${s.terrain.seed}`;
      if (this.placedKey !== landKey) { const t = performance.now(); this.placed = placeFar(s.skin, s.terrain); this.placedKey = landKey; this.stats.placeMs = performance.now() - t; return false; }
      if (!atlas) { bake ??= this.bake(spec.pictures, s, atlasKey); atlas = bake(); return false; }
      if (!made) {
        made = [this.pictures(spec.pictures, atlas), this.horizon(s)];
        const g = new THREE.Group(); for (const m of made) if (m) g.add(m);
        warm = 'wait'; const done = () => { warm = 'yes'; };
        this.renderer.compileAsync(g, this.camera, this.scene).then(done, done);
        return false;
      }
      if (warm !== 'yes') return false;
      this.clear();
      if (this.atlas && this.atlas !== atlas) this.atlas.target.dispose();
      this.atlas = atlas; [this.billboards, this.ring] = made;
      for (const m of made) if (m) this.group.add(m);
      this.stats.atlas = [atlas.target.width, atlas.target.height];
      this.shownKey = key; this.fill();
      return true;
    };
  }

  private uniforms(extra: Record<string, THREE.IUniform>) { return { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), light: this.shared.light, dust: this.shared.dust, ...extra }; }

  private pictures(pics: FarPicture[], atlas: Atlas) {
    const g = new THREE.InstancedBufferGeometry(), n = Math.max(1, this.placed.length);
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Array(12).fill(0), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(4 * n), 4));
    g.setAttribute('how', new THREE.InstancedBufferAttribute(new Float32Array(4 * n), 4));
    const box = Array.from({ length: pics.length * 2 }, (_, k) => new THREE.Vector4().fromArray(atlas.box, 4 * k));
    const m = new THREE.ShaderMaterial({
      defines: { BOXES: box.length, PICS: pics.length },
      uniforms: this.uniforms({ map: { value: atlas.target.texture }, size: { value: new THREE.Vector2(atlas.target.width, atlas.target.height) }, box: { value: box }, grid: { value: new THREE.Vector2(atlas.cols, atlas.rows) }, foot: { value: pics.map(p => new THREE.Vector3(p.r, p.lie ? 1 : 0, 0)) } }),
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, fog: true, alphaToCoverage: true,
      // The edge's part-covered alpha is for the coverage only: the page behind the canvas must not show through it.
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    const mesh = new THREE.Mesh(g, m);
    // After the solid things (as the near props' cut-out leaves): what they hide of it is then skipped.
    mesh.renderOrder = 1; mesh.frustumCulled = false; mesh.name = 'far props';
    return mesh;
  }

  /** Writes the shown props' places, leaving out those the run is in the way of. */
  private fill() {
    const m = this.billboards;
    if (!m || !this.want) return;
    const hide = farHiddenBy(this.placed, this.want.skin, this.want.run), A = m.geometry.getAttribute('at') as THREE.InstancedBufferAttribute, H = m.geometry.getAttribute('how') as THREE.InstancedBufferAttribute;
    let n = 0;
    this.placed.forEach((p, i) => { if (hide[i]) return; A.setXYZW(n, p.x, p.y, p.z, p.size); H.setXYZW(n, p.pic, p.flip ? 1 : 0, p.haze, p.own); n++; });
    A.needsUpdate = H.needsUpdate = true; m.geometry.instanceCount = n; m.visible = n > 0;
    const s = this.stats; s.props = this.placed.length; s.shown = n; s.triangles = 2 * n + (this.ring ? this.ring.geometry.index!.count / 3 : 0);
  }

  private horizon(s: FarScene) {
    const segs = 240, rows = 9, R = horizonRing(s.skin, s.terrain, segs, rows), spec = FAR[s.skin]?.horizon;
    if (!R || !spec) return null;
    const n = (segs + 1) * rows, pos = new Float32Array(3 * n), col = new Float32Array(3 * n), haze = new Float32Array(n), idx: number[] = [], c = new THREE.Color();
    let top = 1; for (const h of R.h) top = Math.max(top, h);
    // It stands on the plain, or on the sea where the plain is under water.
    const base = Math.max(s.terrain.outer, s.terrain.water) - 0.5;
    for (let j = 0; j < rows; j++) for (let i = 0; i <= segs; i++) {
      const k = j * (segs + 1) + i, a = i / segs * Math.PI * 2, r = RING.from + (RING.to - RING.from) * j / (rows - 1);
      pos[3 * k] = Math.cos(a) * r; pos[3 * k + 1] = base + R.h[k]; pos[3 * k + 2] = Math.sin(a) * r;
      c.setHex(R.color[k]).toArray(col, 3 * k);
      // Its foot melts into the haze on the plain; its top stands clear of some of it.
      const u = Math.min(1, R.h[k] / (0.45 * top)); haze[k] = 1 + (spec.haze - 1) * u * (2 - u);
      if (j < rows - 1 && i < segs) idx.push(k, k + 1, k + segs + 1, k + 1, k + segs + 2, k + segs + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('haze', new THREE.BufferAttribute(haze, 1)); g.setIndex(idx);
    // Its light and shade is painted on: sunlit tops, shaded sides, as if lit from the sky's sun side.
    g.computeVertexNormals();
    const nor = g.getAttribute('normal'), sun = this.sunSide;
    for (let k = 0; k < n; k++) { const l = 0.62 + 0.5 * Math.max(0, nor.getX(k) * sun.x + nor.getY(k) * sun.y + nor.getZ(k) * sun.z); for (let t = 0; t < 3; t++) col[3 * k + t] *= l; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.deleteAttribute('normal');
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.uniforms({}), vertexShader: RING_VERT, fragmentShader: RING_FRAG, side: THREE.DoubleSide, fog: true }));
    mesh.frustumCulled = false; mesh.name = 'far horizon';
    return mesh;
  }
  private sunSide = new THREE.Vector3(0.32, 0.86, 0.38).normalize();

  /**
   * Draws the pictures into a new atlas, a few a call; returns null until it is done. Each picture is drawn alone, twice
   * its size, then shrunk into its place, so its edges are smooth (three.js cannot keep a smoothed target between drawings).
   */
  private bake(pics: FarPicture[], s: FarScene, key: string): () => Atlas | null {
    const r = this.renderer, cells = pics.length * 2, cols = 8, rows = Math.max(1, 2 ** Math.ceil(Math.log2(Math.ceil(cells / cols))));
    const target = new THREE.WebGLRenderTarget(cols * CELL, rows * CELL, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    const tile = new THREE.WebGLRenderTarget(CELL * OVER, CELL * OVER, { type: THREE.HalfFloatType });
    const box = new Float32Array(4 * cells), scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    const L = s.light, hemi = new THREE.HemisphereLight(L.hemi, L.bounce, 1), sun = new THREE.DirectionalLight(L.sun, 1);
    sun.position.set(-26, 42, 34);
    scene.add(hemi, sun, sun.target); scene.environment = s.environment; scene.environmentIntensity = L.env;
    const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), copy = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { map: { value: tile.texture }, toneMappingExposure: { value: 1 } }, defines: s.toned ? { TONED: 1 } : {}, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      // Finished as the screen's are: the tone curve, then screen colors, then thinned by how much of the pixel it covers.
      fragmentShader: `#include <tonemapping_pars_fragment>
        uniform sampler2D map; varying vec2 vUv;
        void main() {
          vec4 t = texture2D(map, vUv); vec3 c = t.rgb / max(t.a, 0.001);
          #ifdef TONED
          c = NeutralToneMapping(c);
          #endif
          gl_FragColor = vec4(sRGBTransferOETF(vec4(clamp(c, 0.0, 1.0), 1.0)).rgb * t.a, t.a);
        }`,
    }));
    copy.frustumCulled = false;
    const own: { dispose(): void }[] = [], models = new Map<string, { geo: THREE.BufferGeometry; mat: THREE.Material; tint: (c: number | undefined, x: number, z: number) => number }>();
    const farMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }); own.push(farMat);
    const model = (id: string, color = 0xffffff) => {
      const far = FAR_MODELS[id] as ((color: number) => THREE.BufferGeometry) | undefined, k = far ? `${id}:${color}` : id;
      let m = models.get(k);
      if (!m) {
        const real = far !== undefined ? null : s.real?.prop(id, s.skin) ?? null;
        if (far !== undefined) { const geo = far(color); own.push(geo); m = { geo, mat: farMat, tint: () => 0xffffff }; }
        else if (real) m = { geo: real.geo, mat: real.mat, tint: (c, x, z) => (real.tint ? c ?? real.tint(x * 9.7, z * 7.9) : 0xffffff) };
        else { const f = facetedModel(id, s.skin); own.push(f.geo, f.mat); m = { geo: f.geo, mat: f.mat, tint: (c, x, z) => (f.tints ? (c !== undefined && c !== 0xffffff ? c : f.tints[Math.floor(Math.abs(x * 7.3 + z * 3.1)) % f.tints.length]) : 0xffffff) }; }
        models.set(k, m);
      }
      return m;
    };
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), M = new THREE.Matrix4(), c = new THREE.Color();
    const stands = pics.map(P => P.pieces.map(p => {
      const m = model(p.model, p.color), im = new THREE.InstancedMesh(m.geo, m.mat, 1);
      im.setMatrixAt(0, M.compose(v.set(p.x, 0, p.z), q.setFromAxisAngle(up, p.turn), new THREE.Vector3().setScalar(p.size)));
      im.setColorAt(0, c.setHex(m.tint(p.color, p.x + p.turn, p.z + 1))); im.frustumCulled = false;
      return im;
    }));
    /** Runs `f` with the renderer set up for drawing pictures, and puts everything back. */
    const aside = (f: () => void) => {
      const t = r.getRenderTarget(), col = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(), auto = r.autoClear;
      r.setClearColor(0, 0);
      try { f(); } finally { r.setRenderTarget(t); r.setClearColor(col, alpha); r.autoClear = auto; }
    };
    let at = -1, warm = false;
    return () => {
      if (at < 0) {
        at = 0;
        // Every shader these drawings need, prepared off to the side first.
        const g = new THREE.Group(), seen = new Set<THREE.Material>();
        for (const list of stands) for (const im of list) if (!seen.has(im.material as THREE.Material)) { seen.add(im.material as THREE.Material); g.add(im); }
        aside(() => { r.setRenderTarget(tile); const done = () => { warm = true; }; r.compileAsync(g, cam, scene).then(done, done); r.setRenderTarget(target); r.autoClear = false; r.clear(); });
        g.clear();
        return null;
      }
      if (!warm) return null;
      aside(() => {
        for (let k = 0; k < PER_FRAME && at < pics.length; k++, at++) {
          for (const im of stands[at]) scene.add(im);
          for (let row = 0; row < 2; row++) {
            const e = UP[row], se = Math.sin(e), ce = Math.cos(e), b = [Infinity, -Infinity, Infinity, -Infinity];
            // What the picture shows, as the camera sees it: across, and up.
            for (const im of stands[at]) {
              im.getMatrixAt(0, M); const pos = im.geometry.getAttribute('position');
              for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(M); const y = v.y * ce - v.z * se; b[0] = Math.min(b[0], v.x); b[1] = Math.max(b[1], v.x); b[2] = Math.min(b[2], y); b[3] = Math.max(b[3], y); }
            }
            const cell = at * 2 + row; box.set(b, 4 * cell);
            cam.left = b[0]; cam.right = b[1]; cam.bottom = b[2]; cam.top = b[3];
            cam.position.set(0, se * 60, ce * 60); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
            r.setRenderTarget(tile); r.autoClear = true; r.render(scene, cam);
            target.viewport.set((cell % cols) * CELL + PAD, Math.floor(cell / cols) * CELL + PAD, CELL - 2 * PAD, CELL - 2 * PAD);
            target.texture.generateMipmaps = cell === cells - 1;
            r.setRenderTarget(target); r.autoClear = false; r.render(copy, flat);
          }
          for (const im of stands[at]) { scene.remove(im); im.dispose(); }
        }
      });
      if (at < pics.length) return null;
      tile.dispose(); copy.geometry.dispose(); copy.material.dispose(); hemi.dispose(); sun.dispose(); for (const o of own) o.dispose();
      return { key, target, cols, rows, box };
    };
  }
}
