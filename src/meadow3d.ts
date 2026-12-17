import * as THREE from 'three';
import { MEADOW_DIR, MEADOW_FILES, FETCH_AFTER_FRAMES, filesFor, wantsReal, type MeadowName } from './meadowAssets';
import { realGround, type GroundMaps } from './terrain3d';
import { photoSkyMaterial, SKY_LOOKS } from './sky3d';
import { PLANTS, CUT_OUT } from './plants3d';
import type { RealProps } from './scenery3d';
import type { SkinId } from './core/scenery';
import type { Quality } from './perf';

/**
 * The realistic Meadow (Meadow at Nice and Best): fetches its photos (meadowAssets.ts) once the game has been playable
 * for a moment, hands them to the graphics chip one a frame, makes the sky's light from the sky photo, prepares every
 * new shader, and only then says it is on (`changed`), so the view can swap sky, ground and props in one go with
 * nothing left to compile mid-game. Until then, and at Simple, and on every other skin, today's look shows.
 *
 * The view owns one (`view.real`), calls `want` when the skin or level changes and `tick` every frame.
 */
export class MeadowLook implements RealProps {
  /** The level wanted now ('nice' or 'best'), or null (Simple, or another skin). */
  private wanted: Quality | null = null;
  /** The level whose files are all in, handed over and whose shaders are ready, or null. */
  private ready: Quality | null = null;
  private frames = 0;
  private asked = new Set<MeadowName>();
  private decoded = new Map<MeadowName, THREE.Texture>();
  private uploaded = new Set<MeadowName>();
  private failed = false;
  private busy = false;
  /** The light made from the sky photo (a prefiltered environment map, the same size as the built-in room's). */
  private envTex: THREE.Texture | null = null;
  /** The ground's photos, as shader uniforms shared by the ground materials (filled in as they arrive). */
  private maps: { [K in keyof GroundMaps]: { value: THREE.Texture | null } } = { grass: { value: null }, rock: { value: null }, sand: { value: null }, snow: { value: null }, grassN: { value: null }, rockN: { value: null } };
  private groundMats = { nice: realGround(this.maps, false, false), best: realGround(this.maps, false, true), niceFlat: realGround(this.maps, true, false), bestFlat: realGround(this.maps, true, true) };
  private plants = new Map<string, { geo: THREE.BufferGeometry; mat: THREE.Material; tint?: (x: number, z: number) => number }>();
  private envMat = photoSkyMaterial('env');

  constructor(private renderer: THREE.WebGLRenderer, private camera: THREE.Camera, private scene: THREE.Scene, private skyMat: THREE.ShaderMaterial, private changed: () => void) {}

  /** Says what is shown now; returns whether the realistic look is on (wanted, and everything for it in and prepared). */
  want(skin: SkinId, quality: Quality): boolean {
    this.wanted = wantsReal(skin, quality) ? quality : null;
    return this.on;
  }

  /** Whether the realistic look shows now. At Best it shows at Nice's level until Best's extra files are in. */
  get on(): boolean { return this.wanted !== null && this.ready !== null; }
  /** Whether the ground has its normal maps (Best, once they are in). */
  get best(): boolean { return this.on && this.wanted === 'best' && this.ready === 'best'; }

  /** For pictures and test scenes: nothing is on its way for the level wanted (all in, or nothing wanted, or a fetch failed). */
  settled(): boolean {
    if (!this.wanted || this.failed) return true;
    return this.ready === this.wanted && !this.busy;
  }

  /** Every frame: asks for the files once the game has been drawing a while, hands one arrived picture a frame to the graphics chip, then prepares the rest. */
  tick() {
    this.frames++;
    const q = this.wanted;
    if (!q || this.failed || this.busy || this.frames < FETCH_AFTER_FRAMES || this.ready === q) return;
    const names = filesFor(q);
    for (const n of names) if (!this.asked.has(n)) { this.asked.add(n); this.fetch(n); }
    for (const n of names) {
      const t = this.decoded.get(n);
      if (t && !this.uploaded.has(n)) { this.renderer.initTexture(t); this.uploaded.add(n); return; }
    }
    if (names.every(n => this.uploaded.has(n))) void this.finish(q);
  }

  private fetch(n: MeadowName) {
    const f = MEADOW_FILES[n], img = new Image();
    img.src = base() + MEADOW_DIR + f.file;
    // decode() turns the file into pixels off the main thread; the upload (initTexture) is then one copy.
    img.decode().then(() => {
      const t = new THREE.Texture(img);
      t.colorSpace = f.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      if (n === 'sky') { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
      else if (n === 'props') { t.anisotropy = 4; }
      else { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = n === 'grass' ? 4 : 2; }
      t.needsUpdate = true;
      this.decoded.set(n, t);
    }, () => { this.failed = true; });
  }

  /** All files of a level are on the chip: fill the materials, make the sky's light, build the props, prepare every shader, then switch on. */
  private async finish(q: Quality) {
    this.busy = true;
    const T = (n: MeadowName) => this.decoded.get(n) ?? null;
    this.maps.grass.value = T('grass'); this.maps.rock.value = T('rock'); this.maps.sand.value = T('sand'); this.maps.snow.value = T('snow');
    this.maps.grassN.value = T('grassN'); this.maps.rockN.value = T('rockN');
    if (!this.envTex) {
      this.envMat.uniforms.map.value = T('sky'); this.envMat.uniforms.gain.value = ENV_GAIN;
      const envScene = new THREE.Scene(), ball = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), this.envMat);
      envScene.add(ball);
      // Turned as the dome shows it (SkyView.showPhoto): the photo's sun in the compass direction Meadow's light comes from.
      const at = SKY_LOOKS.meadow.sunAt;
      this.envMat.uniforms.turn.value = Math.atan2(at[2], at[0]);
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envTex = pmrem.fromScene(envScene, 0.02).texture;
      pmrem.dispose(); ball.geometry.dispose();
    }
    if (!this.plants.size) this.buildPlants(T('props'), T('rock'));
    // Prepare every new shader, as they will be drawn: instanced props (and one of each taken out), both grounds, the sky.
    const g = new THREE.Group(), tiny = new THREE.BufferGeometry();
    tiny.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.001, 0, 0, 0, 0, 0.001], 3));
    tiny.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    tiny.setAttribute('tint', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
    tiny.setAttribute('splat', new THREE.Float32BufferAttribute(new Array(12).fill(0), 4));
    for (const m of [this.groundMats.nice, this.groundMats.niceFlat, ...(q === 'best' ? [this.groundMats.best, this.groundMats.bestFlat] : [])]) {
      const o = new THREE.Mesh(tiny, m); o.receiveShadow = true; g.add(o);
    }
    g.add(new THREE.Mesh(tiny, this.skyMat));
    for (const p of this.plants.values()) {
      const im = new THREE.InstancedMesh(p.geo, p.mat, 1); im.castShadow = true;
      if (p.tint) im.setColorAt(0, new THREE.Color(1, 1, 1));
      const one = new THREE.Mesh(p.geo, p.mat); one.castShadow = true;
      g.add(im, one);
    }
    try { await this.renderer.compileAsync(g, this.camera, this.scene); } catch { /* drawn anyway; at worst it compiles on first draw */ }
    tiny.dispose();
    this.ready = q; this.busy = false;
    this.changed();
  }

  /** The ground material for the shaped ground (`flat` false) or the flat plane. */
  ground(flat: boolean): THREE.MeshStandardMaterial {
    const best = this.best;
    return flat ? (best ? this.groundMats.bestFlat : this.groundMats.niceFlat) : (best ? this.groundMats.best : this.groundMats.nice);
  }

  /** The sky photo and the light made from it, for SkyView.setPhoto. */
  sky(): { map: THREE.Texture; env: THREE.Texture } | null {
    const map = this.decoded.get('sky');
    return this.on && map && this.envTex ? { map, env: this.envTex } : null;
  }

  /** A realistic prop kind's shared geometry and material (SceneryView), or null for one it does not have. */
  prop(kind: string) { return this.on ? this.plants.get(kind) ?? null : null; }

  private buildPlants(atlas: THREE.Texture | null, rock: THREE.Texture | null) {
    for (const [kind, make] of Object.entries(PLANTS)) {
      const geo = make(); geo.userData.keep = true;
      const cut = CUT_OUT.has(kind);
      const mat = new THREE.MeshStandardMaterial({
        map: kind === 'rock' ? rock : atlas, vertexColors: true, roughness: cut ? 0.8 : 0.92,
        alphaTest: cut ? 0.42 : 0, side: cut ? THREE.DoubleSide : THREE.FrontSide,
      });
      mat.userData.keep = true;
      // The straw photo is a dry brown; bales are a sunny gold, as they were.
      if (kind === 'hay') mat.color.setRGB(1.4, 1.22, 0.82);
      if (cut) {
        mat.shadowSide = THREE.DoubleSide;
        // Foliage: both faces of a card keep the card's normal (pointing out of the crown), so a crown is lit as one ball.
        mat.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('normal *= faceDirection;', ''); };
        mat.customProgramCacheKey = () => 'foliage';
      }
      // Trees, bushes and flowers a little different each: lighter or darker, yellower or bluer, by where they stand.
      const tint = cut ? (x: number, z: number) => vary(x, z, kind === 'pine' ? 0.1 : 0.16) : undefined;
      this.plants.set(kind, { geo, mat, tint });
    }
  }
}

/**
 * How bright the sky's light is made, against the photo as drawn. The photo is a picture (no brighter than white), and
 * the built-in room the toys were tuned under is brighter than a sky; this keeps the toys about as bright as before.
 */
const ENV_GAIN = 1.6;

/** A color near white from a place: lighter or darker and a little warmer or cooler, by up to `k`. */
function vary(x: number, z: number, k: number): number {
  let h = Math.imul(Math.floor(x * 13.7) * 374761393 + Math.floor(z * 7.3) * 668265263, 1274126177); h ^= h >>> 13;
  const a = ((h >>> 0) % 1000) / 1000 - 0.5, b = ((h >>> 10) % 1000) / 1000 - 0.5;
  const l = 1 - k * 0.5 + a * k, w = b * k * 0.5;
  const c = new THREE.Color().setRGB(Math.min(1, l * (1 + w)), Math.min(1, l), Math.min(1, l * (1 - w * 1.5)));
  return c.getHex();
}

const base = () => ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/');
