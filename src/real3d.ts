import * as THREE from 'three';
import { REAL_SKINS, FETCH_AFTER_FRAMES, filesFor, wantsReal, ALL_PARTS, PARTS_FALLBACK } from './real/index';
import type { RealSkin, RealParts, RealFile, RealFiles } from './real/types';
// Every look's code ships in the game's main file, though real/index.ts asks for it with import(): as files of their own
// they were gone after the next version went live, and a page opened before that lost its scenery (vite.config.ts checks).
import './real/meadow';
import './real/desert';
import './real/snow';
import './real/moon';
import './real/jupiter';
import './real/candy';
import { realGround, patchTexture, type GroundMaps } from './terrain3d';
import { photoSkyMaterial, SKY_LOOKS, type RealSky } from './sky3d';
import type { RealLife } from './life3d';
import type { RealProps } from './scenery3d';
import type { SkinId } from './core/scenery';
import type { Quality } from './perf';

type Maps = { [K in keyof GroundMaps]: { value: THREE.Texture | null } };
type Prop = { geo: THREE.BufferGeometry; mat: THREE.Material; tint?: (x: number, z: number) => number; standIn?: THREE.BufferGeometry; full?: () => THREE.BufferGeometry; fullGeo?: THREE.BufferGeometry };

/** One skin's realistic look as loaded: its spec, its files as they arrive, and what is built from them. */
export interface SkinLook {
  skin: SkinId;
  spec: RealSkin | null;
  /** The level whose files are all in, handed over and whose shaders are ready, or null. */
  ready: Quality | null;
  failed: boolean;
  asked: Set<string>;
  decoded: Map<string, THREE.Texture | ArrayBuffer>;
  uploaded: Set<string>;
  /** The surrounding light (a prefiltered environment map, the same size as the built-in room's), or null for the built-in room. */
  envTex: THREE.Texture | null;
  envMade: boolean;
  /** The ground's photos, as shader uniforms shared by the ground materials (filled in as they arrive). */
  maps: Maps;
  groundMats: { nice: THREE.MeshStandardMaterial; best: THREE.MeshStandardMaterial; niceFlat: THREE.MeshStandardMaterial; bestFlat: THREE.MeshStandardMaterial; bare: THREE.MeshStandardMaterial } | null;
  domeMat: THREE.ShaderMaterial | null;
  envMat: THREE.ShaderMaterial | null;
  plants: Map<string, Prop>;
  built: boolean;
  life: RealLife | null;
  sky: Pick<RealSky, 'extras' | 'bird'> | null;
}

/** Textures by file and settings, shared by every look: a file two skins list alike is fetched and uploaded once. */
const shared = new Map<string, Promise<THREE.Texture | ArrayBuffer>>();
const uploadedTex = new WeakSet<THREE.Texture>();

/**
 * The realistic looks (a skin with a spec in src/real/index.ts, at Nice and Best): loads the skin's spec, fetches its
 * files once the game has been playable for a moment, hands them to the graphics chip one a frame, makes the light,
 * builds the props, passers-by and sky extras, prepares every new shader, and only then says it is on (`changed`), so
 * the view can swap sky, light, ground, water, props, passers-by and extras in one go with nothing left to compile
 * mid-game. Until then, and at Simple, and on a skin with no spec, today's look shows. Nothing here is one skin's: the
 * numbers come from the spec (src/real/types.ts).
 *
 * The view owns one (`view.real`), calls `want` when the skin or level changes and `tick` every frame.
 */
export class RealLook implements RealProps {
  /** The level wanted now ('nice' or 'best'), or null (Simple, or a skin with no look). */
  private wanted: Quality | null = null;
  private frames = 0;
  private busy = false;
  private looks = new Map<SkinId, SkinLook>();
  /** Which parts are on (all, but for the "Scenery parts" measurement in Test scenes; see RealParts). */
  private partsOn: Readonly<RealParts> = ALL_PARTS;
  get parts(): Readonly<RealParts> { return this.partsOn; }
  /** Puts parts back to today's (for the "Scenery parts" measurement); `{}` turns everything on again. The view then swaps them. */
  setParts(p: Partial<RealParts>) {
    this.partsOn = { ...ALL_PARTS, ...p };
    if (this.skin && this.quality) this.want(this.skin, this.quality);
    this.changed();
  }
  private skin: SkinId | null = null;
  private quality: Quality | null = null;
  /** A small render target, set while shaders for the shadow map are prepared, so they are prepared as the shadow map draws them (see finish). */
  private offscreen = new THREE.WebGLRenderTarget(1, 1);
  /** The shadow-map warm-up meshes and their depth materials, kept so the shaders prepared for them are kept. */
  shadowWarm: THREE.Group | null = null;

  /**
   * Each registered look's ground materials, made now and set up when its spec loads: made before the run's own
   * materials, as they always were, so where the ground and a support's foot meet the ground still draws first.
   */
  private early = new Map<SkinId, THREE.MeshStandardMaterial[]>();

  constructor(private renderer: THREE.WebGLRenderer, private camera: THREE.Camera, private scene: THREE.Scene, private changed: () => void) {
    for (const skin of Object.keys(REAL_SKINS) as SkinId[]) this.early.set(skin, [...[0, 1, 2, 3, 4].map(() => new THREE.MeshStandardMaterial()), ...[5, 6, 7].map(() => new THREE.MeshLambertMaterial() as unknown as THREE.MeshStandardMaterial)]);   // the last three: Nice's with plain light (RealGround.plainLight)
  }

  /** The look of the skin shown, if it has one (its spec may still be loading). */
  private get cur(): SkinLook | null { return this.skin ? this.looks.get(this.skin) ?? null : null; }
  /** The spec of the skin shown, once loaded. */
  get spec(): RealSkin | null { return this.cur?.spec ?? null; }

  /** Says what is shown now; returns whether the realistic look is on (wanted, and everything for it in and prepared). */
  want(skin: SkinId, quality: Quality): boolean {
    if (skin !== this.skin && this.looks.get(skin)?.failed) this.looks.delete(skin);      // a download that failed gets another try when the scenery is chosen again
    this.skin = skin; this.quality = quality;
    this.wanted = wantsReal(skin, quality) && this.partsOn.real ? quality : null;
    if (this.wanted && !this.looks.has(skin)) this.load(skin);
    return this.on;
  }

  /** The parts measurement of the skin shown: its spec's list, or all on and everything old. */
  partsRun(): RealSkin['parts'] { return this.spec?.parts ?? PARTS_FALLBACK; }

  private load(skin: SkinId) {
    const L: SkinLook = {
      skin, spec: null, ready: null, failed: false, asked: new Set(), decoded: new Map(), uploaded: new Set(), envTex: null, envMade: false,
      maps: { grass: { value: null }, rock: { value: null }, sand: { value: null }, snow: { value: null }, grassN: { value: null }, rockN: { value: null } },
      groundMats: null, domeMat: null, envMat: null, plants: new Map(), built: false, life: null, sky: null,
    };
    this.looks.set(skin, L);
    REAL_SKINS[skin]!().then(spec => {
      L.spec = spec;
      const G = spec.ground, M = L.maps, E = this.early.get(skin)!, P = !!G.plainLight, T = { lambert: P };
      L.groundMats = {
        // Nice's ground (and the props that blend into it) with plain diffuse light where the look says so; Best keeps the standard light.
        nice: realGround(M, false, false, G, skin, false, P ? E[5] : E[0], T), best: realGround(M, false, true, G, skin, false, E[1]),
        niceFlat: realGround(M, true, false, G, skin, false, P ? E[6] : E[2], T), bestFlat: realGround(M, true, true, G, skin, false, E[3]), bare: realGround(M, true, false, G, skin, true, P ? E[7] : E[4], T),
      };
      if (spec.sky) { L.domeMat = photoSkyMaterial('dome', spec.sky, spec.light.horizon, spec.light.envGround); L.envMat = photoSkyMaterial('env', spec.sky, spec.light.horizon, spec.light.envGround); }
    }, () => { L.failed = true; });
  }

  /** What is shown, as a string the view compares to know when to swap: changes with the skin, the level reached and the parts. */
  key(): string {
    const P = this.partsOn;
    return this.on ? `${this.skin}:${this.best ? 'best' : 'nice'}:${P.sky}:${P.light}:${P.ground}:${P.props}:${P.shadows}:${P.cards}` : '';
  }

  /** Whether the realistic look shows now. At Best it shows at Nice's level until Best's extra files are in. */
  get on(): boolean { return this.wanted !== null && !!this.cur?.ready; }
  /** Whether the ground has its normal maps (Best, once they are in). */
  get best(): boolean { return this.on && this.wanted === 'best' && this.cur!.ready === 'best'; }

  /** For pictures and test scenes: nothing is on its way for the level wanted (all in, or nothing wanted, or a fetch failed). */
  settled(): boolean {
    const L = this.cur;
    if (!this.wanted || !L || L.failed) return true;
    return L.ready === this.wanted && !this.busy;
  }

  /** Every frame: asks for the files once the game has been drawing a while, hands one arrived picture a frame to the graphics chip, then prepares the rest. */
  tick() {
    this.frames++;
    const q = this.wanted, L = this.cur;
    if (!q || !L || !L.spec || L.failed || this.busy || this.frames < FETCH_AFTER_FRAMES || L.ready === q) return;
    const names = filesFor(L.spec, q);
    for (const n of names) if (!L.asked.has(n)) { L.asked.add(n); this.fetch(L, n); }
    for (const n of names) {
      const t = L.decoded.get(n);
      if (t && !L.uploaded.has(n)) {
        L.uploaded.add(n);
        if (t instanceof THREE.Texture && !uploadedTex.has(t)) { this.renderer.initTexture(t); uploadedTex.add(t); return; }
      }
    }
    if (names.every(n => L.uploaded.has(n))) void this.finish(L, q);
  }

  private fetch(L: SkinLook, n: string) {
    const f = L.spec!.files[n], id = `${f.file}|${f.kind}|${f.srgb ?? true}|${f.anisotropy ?? 1}`;
    let p = shared.get(id);
    if (!p) { p = load(f); shared.set(id, p); p.catch(() => shared.delete(id)); }
    p.then(t => { L.decoded.set(n, t); }, () => { L.failed = true; });
  }

  /** The files and helpers the spec's builders get. */
  private files(L: SkinLook): RealFiles {
    return {
      tex: k => { const t = L.decoded.get(k); return t instanceof THREE.Texture ? t : null; },
      bin: k => { const t = L.decoded.get(k); return t instanceof ArrayBuffer ? t : null; },
      groundMaterial: () => L.groundMats!.bare,
    };
  }

  /** All files of a level are on the chip: fill the materials, make the light, build the props, prepare every shader, then switch on. */
  private async finish(L: SkinLook, q: Quality) {
    this.busy = true;
    const spec = L.spec!, G = spec.ground, F = this.files(L), T = (k: string | undefined) => (k ? F.tex(k) : null);
    L.maps.grass.value = T(G.grass.file); L.maps.rock.value = T(G.rock.file); L.maps.sand.value = T(G.sand.file); L.maps.snow.value = T(G.snow.file);
    L.maps.grassN.value = T(G.grassN); L.maps.rockN.value = T(G.rockN);
    if (G.patch && G.patchBaked) this.renderer.initTexture(patchTexture());
    if (!L.envMade) {
      L.envMade = true;
      const src = spec.light.source?.(F) ?? null, pmrem = new THREE.PMREMGenerator(this.renderer);
      if (src instanceof THREE.Texture) L.envTex = pmrem.fromEquirectangular(src).texture;
      else if (src) L.envTex = pmrem.fromScene(src, 0.02).texture;
      else if (spec.sky && L.envMat) {
        L.envMat.uniforms.map.value = T(spec.sky.file); L.envMat.uniforms.gain.value = spec.light.envGain;
        const envScene = new THREE.Scene(), ball = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), L.envMat);
        envScene.add(ball);
        // Turned as the dome shows it (SkyView.showPhoto): the photo's sun in the compass direction the skin's light comes from.
        const at = SKY_LOOKS[L.skin].sunAt;
        L.envMat.uniforms.turn.value = Math.atan2(at[2], at[0]);
        L.envTex = pmrem.fromScene(envScene, 0.02).texture;
        ball.geometry.dispose();
      }
      pmrem.dispose();
    }
    if (!L.built) { L.built = true; Object.assign(L, buildLook(spec, F, L.skin)); }
    // Prepare every new shader, as they will be drawn: instanced props (and one of each taken out), both grounds, the sky,
    // the passers-by's new parts and the sky's new things.
    const g = new THREE.Group(), tiny = new THREE.BufferGeometry();
    tiny.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.001, 0, 0, 0, 0, 0.001], 3));
    tiny.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    tiny.setAttribute('tint', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
    tiny.setAttribute('splat', new THREE.Float32BufferAttribute(new Array(12).fill(0), 4));
    const GM = L.groundMats!;
    for (const m of [GM.nice, GM.niceFlat, ...(q === 'best' ? [GM.best, GM.bestFlat] : [])]) {
      const o = new THREE.Mesh(tiny, m); o.receiveShadow = true; g.add(o);
    }
    if (L.domeMat) g.add(new THREE.Mesh(tiny, L.domeMat));
    // The shadow map draws cut-out foliage (leaf by leaf at Best, and props taken out by a disaster) with its own depth
    // material, which compileAsync does not foresee: prepare that shader too, as the shadow map will ask for it (a depth
    // material with the picture and the cut-out test, drawn into a render target, for instanced and single props).
    const d = new THREE.Group();
    const warm = (geo: THREE.BufferGeometry, mat: THREE.Material, tint: boolean, single: boolean, depth = false) => {
      const im = new THREE.InstancedMesh(geo, mat, 1); im.castShadow = true;
      if (tint) im.setColorAt(0, new THREE.Color(1, 1, 1));
      g.add(im);
      if (single) { const one = new THREE.Mesh(geo, mat); one.castShadow = true; g.add(one); }
      const m = mat as THREE.MeshStandardMaterial;
      if (m.alphaTest > 0) {
        const depth = new THREE.MeshDepthMaterial({ map: m.map, alphaTest: m.alphaTest, side: m.shadowSide ?? THREE.DoubleSide });
        const di = new THREE.InstancedMesh(geo, depth, 1); if (tint) di.setColorAt(0, new THREE.Color(1, 1, 1));
        d.add(di);
        if (single) d.add(new THREE.Mesh(geo, depth));
      } else if (depth) {
        // A passer-by's part casting into the shadow map: the plain depth shader, on the side the shadow map draws.
        const side = m.shadowSide ?? (m.side === THREE.FrontSide ? THREE.BackSide : m.side === THREE.BackSide ? THREE.FrontSide : THREE.DoubleSide);
        const di = new THREE.InstancedMesh(geo, new THREE.MeshDepthMaterial({ side }), 1); if (tint) di.setColorAt(0, new THREE.Color(1, 1, 1));
        d.add(di);
      }
    };
    for (const p of L.plants.values()) warm(p.geo, p.mat, !!p.tint, true);
    // A passer-by's part has a color per copy or not (its rig's `tint`): prepare both.
    for (const parts of Object.values(L.life?.rigs ?? {})) for (const p of parts) { warm(p.geo, p.mat, true, false, true); warm(p.geo, p.mat, false, false, true); }
    if (L.sky?.bird) warm(L.sky.bird.geo, L.sky.bird.mat, false, false);
    const extras = new THREE.Group();
    for (const o of L.sky?.extras ?? []) extras.add(o.clone());
    if (extras.children.length) g.add(extras);
    try {
      // As the shadow map draws: into a render target, with the scene's lights but no fog (it draws with an empty scene).
      const was = this.renderer.getRenderTarget(), fog = this.scene.fog;
      this.renderer.setRenderTarget(this.offscreen); this.scene.fog = null;
      const shadows = this.renderer.compileAsync(d, this.camera, this.scene);
      this.renderer.setRenderTarget(was); this.scene.fog = fog;
      await Promise.all([this.renderer.compileAsync(g, this.camera, this.scene), shadows]);
    } catch { /* drawn anyway; at worst it compiles on first draw */ }
    tiny.dispose();
    // The depth materials are kept (never disposed): disposing them would throw away the shaders just prepared.
    this.shadowWarm = d;
    L.ready = q; this.busy = false;
    this.changed();
  }

  /** The ground material for the shaped ground (`flat` false) or the flat plane; null for today's ground. */
  ground(flat: boolean): THREE.MeshStandardMaterial | null {
    if (!this.partsOn.ground || !this.on) return null;
    const best = this.best, M = this.cur!.groundMats!;
    return flat ? (best ? M.bestFlat : M.niceFlat) : (best ? M.best : M.nice);
  }

  /**
   * A cheaper version of the shaped ground's Nice material, to measure on a device (View.probe, 2026-12-25): made when
   * first asked for and kept. Null with today's ground.
   */
  groundTrial(kind: 'lambert' | 'rockOne'): THREE.Material | null {
    if (!this.partsOn.ground || !this.on) return null;
    const L = this.cur!, id = `${L.skin}:${kind}`;
    let m = this.trials.get(id);
    if (!m) { m = realGround(L.maps, false, false, L.spec!.ground, `${L.skin}:${kind}`, false, undefined, { [kind]: true }); this.trials.set(id, m); }
    return m;
  }
  private trials = new Map<string, THREE.Material>();
  /** The ground's photos (grass, rock, sand, snow) of the look shown, as loaded so far. */
  groundPhotos(): THREE.Texture[] {
    const M = this.cur?.maps;
    return M ? [M.grass.value, M.rock.value, M.sand.value, M.snow.value].filter((t): t is THREE.Texture => !!t) : [];
  }

  /** The water's settings with the photo ground (null: today's). */
  water() { return this.on && this.partsOn.ground ? this.spec!.water ?? null : null; }

  /** The sky, its light and extras, for SkyView.setPhoto; null for today's. */
  sky(): RealSky | null {
    const L = this.cur;
    if (!this.on || !this.partsOn.sky || !L) return null;
    const spec = L.spec!, map = spec.sky ? this.files(L).tex(spec.sky.file) : null;
    return {
      skin: L.skin, map, mat: map ? L.domeMat : null, photo: spec.sky, env: L.envTex, sun: spec.light.sun, horizon: spec.light.horizon,
      keep: spec.extras?.keep ?? {}, extras: L.sky?.extras ?? [], bird: L.sky?.bird ?? null,
    };
  }

  /** The light that surrounds the scene: the look's, null for the built-in room, false for none. */
  light(): THREE.Texture | null | false {
    if (!this.on) return null;
    return this.partsOn.light === 'none' ? false : this.partsOn.light === 'sky' ? this.cur!.envTex : null;
  }

  /** The look's passers-by, for LifeView.setReal (null: today's). Shown with the props. */
  life(): RealLife | null { return this.on && this.partsOn.props === 'real' ? this.cur!.life : null; }

  /** Fog distances and color while the look is on (null: today's). */
  fog(): { near: number; far: number; color?: number } | null { return this.on ? this.spec!.fog ?? null : null; }

  /** Whether the view's own stars hide while the look is on. */
  hidesStars(): boolean { return this.on && this.partsOn.sky && !!this.spec!.extras?.hideStars; }

  /**
   * A realistic prop kind's shared geometry and material on `skin` (SceneryView), or null for one it does not have, and
   * how it casts its shadow: at Nice tall kinds with a stand-in cast through it (one opaque shape each, cheap in the
   * shadow map); at Best leaf by leaf.
   */
  prop(kind: string, skin: SkinId) {
    const p = this.on && skin === this.skin && this.partsOn.props === 'real' ? this.cur!.plants.get(kind) : undefined;
    if (!p) return null;
    const S = this.partsOn.shadows, solid = p.standIn ?? 'self';
    const cast = S === 'none' ? 'none' as const : S === 'leafy' ? 'self' as const : S === 'solid' ? solid : this.best ? 'self' as const : solid;
    if (this.partsOn.cards === 'full' && p.full && !p.fullGeo) { p.fullGeo = p.full(); p.fullGeo.userData.keep = true; }
    return { geo: this.partsOn.cards === 'full' && p.fullGeo ? p.fullGeo : p.geo, mat: p.mat, tint: p.tint, cast };
  }
}

/**
 * Builds a spec's props, passers-by and sky extras from its files, once; all marked kept (shared, never disposed by the
 * views). A prop's tint list becomes a function of place, picked as today's TINTS are (src/scenery3d.ts).
 */
export function buildLook(spec: RealSkin, F: RealFiles, skin: SkinId): Pick<SkinLook, 'plants' | 'life' | 'sky'> {
  const keep = (o: { userData: Record<string, unknown> } | undefined) => { if (o) o.userData.keep = true; };
  const plants = new Map<string, Prop>();
  for (const [kind, p] of spec.props(F)) {
    keep(p.geo); keep(p.mat); keep(p.standIn);
    const list = p.tint, tint = typeof list === 'function' ? list
      : list ? (x: number, z: number) => list[(Math.floor(x * 7.3 + z * 3.1) % list.length + list.length) % list.length] : undefined;
    plants.set(kind, { geo: p.geo, mat: p.mat, tint, standIn: p.standIn, full: p.full });
  }
  const rigs = spec.rigs?.(F);
  if (rigs) for (const parts of Object.values(rigs)) for (const p of parts) { keep(p.geo); keep(p.mat); }
  const X = spec.extras, bird = X?.bird?.(F) ?? null;
  if (bird) { keep(bird.geo); keep(bird.mat); }
  return {
    plants,
    life: rigs || spec.tints ? { skin, rigs: rigs ?? {}, tints: spec.tints } : null,
    sky: X?.add || bird ? { extras: X?.add?.(F) ?? [], bird } : null,
  };
}

/** Fetches one file: a picture decoded off the main thread into a texture set up for its kind, or raw bytes. */
function load(f: RealFile): Promise<THREE.Texture | ArrayBuffer> {
  const url = base() + f.file;
  if (f.kind === 'binary') return fetch(url).then(r => { if (!r.ok) throw new Error(url); return r.arrayBuffer(); });
  const img = new Image();
  img.src = url;
  // decode() turns the file into pixels off the main thread; the upload (initTexture) is then one copy.
  return img.decode().then(() => {
    const t = new THREE.Texture(img);
    t.colorSpace = f.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    if (f.kind === 'sky') { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
    else if (f.kind === 'tile') t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (f.anisotropy && f.kind !== 'sky') t.anisotropy = f.anisotropy;
    t.needsUpdate = true;
    return t;
  });
}

const base = () => ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/');
