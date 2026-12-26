import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Run } from './core/run';
import type { Leaf, TrackGrid } from './fracture3d';
import { troughMesh, coverMesh, Swept } from './core/sweep';
import { R, WALL, MR, WorldName, RACERS, type Racer } from './core/constants';
import { marbleTexture, hasPicture } from './marbleTexture';
import type { Angles } from './core/vantage';
import { Coaster, Trains, type Machine } from './core/machines';
import { buildMachineView, type Crash, MachineView } from './machines3d';
import { fixedLook } from './fixed3d';
import { WaterEffects } from './water3d';
import { buildRails } from './rails3d';
import { buildCoaster, COASTER_PAINT } from './coaster3d';
import { Terrain, FLAT, REACH, surface } from './core/terrain';
import { EYE_CLEAR, groundHit, zoomAbout } from './core/vantage';
import { buildGround } from './terrain3d';
import { skinOf, DEFAULT_SKIN, type SkinId } from './core/scenery';
import { SceneryView, SHADOW_ONLY } from './scenery3d';
import { FarView, type FarLight } from './far3d';
import { SkyView, SKY_LOOKS } from './sky3d';
import { LifeView } from './life3d';
import { RareView } from './rare3d';
import type { Quality } from './perf';
import { setLooksLevel, setLooksEnv, relook, plastic, lathe, ball, merged, kept, type Piece } from './looks';
import { RealLook } from './real3d';
import { DayClock, dayLook, dayKind, lightFrom, shadowStrength, newDayLook, sunDrawnAt, sceneDir, type DayBase, type DayKind, type SkyTime } from './daylight';
import { NightSky, NIGHT_GLOW, glowAtNight } from './night3d';
import { MoonSky } from './moonSky3d';
import { Outline } from './outline';
import { layTracks } from './core/rails';
import { TOWER, planSupports, towerBeams, type Plan, type Support, type V3 } from './towers';
import { tunnelsOf, type Tunnels } from './core/tunnels';
import { tunnelMeshes, portalPatches, keepOut, ghostBroken, MarbleGhosts, VehicleGhosts, GROUND_ORDER, TUNNEL3D, type VehicleGhost } from './tunnels3d';

const LOOK: Record<WorldName, { sky: number; ground: number; hemi: number; bounce: number }> = {
  earth: { sky: 0x8fd0ff, ground: 0x58b973, hemi: 0xffffff, bounce: 0x9fd8ae },
  moon: { sky: 0x0a0d1c, ground: 0x9097a6, hemi: 0xd5dcff, bounce: 0x555b6a },
  jupiter: { sky: 0xe6c49c, ground: 0xb9674b, hemi: 0xffe9cf, bounce: 0xb9774a },
};
const INK = 0x1b2238;
const TROUGH_OPACITY = 0.4;
/**
 * The light at each graphics level (see setQuality). 'simple' is the look the game has always had. 'nice' and 'best' add
 * an environment (a soft surrounding light, the built-in room or a sky given to setEnv) that lights every surface from
 * all round and shows in shiny parts, with the hemisphere light turned down to keep the brightness about the same, a
 * tone curve that rounds off colors that would clip to white, softer shadow edges and glossier track.
 */
const LIGHT: Record<Quality, { hemi: number; sun: number; env: number; shadowMap: number; shadowRadius: number; trough: number; pixelRatio: number }> = {
  simple: { hemi: 1.9, sun: 2.3, env: 0, shadowMap: 1024, shadowRadius: 1, trough: 0.35, pixelRatio: 1.5 },
  nice: { hemi: 0.6, sun: 2.3, env: 0.35, shadowMap: 2048, shadowRadius: 3, trough: 0.12, pixelRatio: 1.5 },
  best: { hemi: 0.6, sun: 2.3, env: 0.35, shadowMap: 2048, shadowRadius: 3, trough: 0.12, pixelRatio: 2 },
};
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** Everything drawn: the ground, the track, marbles, and a camera that orbits a point it glides toward. */
/** One thing left out of the picture, for the cost test (see View.probe). */
export type Probe = 'none' | 'no-shadows' | 'no-scenery-shadows' | 'no-scenery' | 'no-far' | 'no-sky' | 'no-pieces' | 'old-meadow' | 'soft-pixels' | 'small-shadow-map' | 'no-env' | 'no-tone' | 'half-shadows' | 'no-ghosts' | 'no-towers' | 'no-passers' | 'ground-plain' | 'ground-grass' | 'ground-depth' | 'ground-lambert' | 'ground-rock1' | 'ground-aniso1';

export class View {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 2600);
  cam = { theta: 0.65, phi: 1.35, radius: 30 };
  readonly target = new THREE.Vector3(0, 6, 0);
  readonly focus = new THREE.Vector3(0, 6, 0);

  private hemi = new THREE.HemisphereLight(0xffffff, 0x9fd8ae, 1.9);
  private sun = new THREE.DirectionalLight(0xffffff, 2.3);
  private groundMat: THREE.MeshStandardMaterial;
  private stars: THREE.Points;
  private track = new THREE.Group();
  private marker: THREE.Mesh;
  private marbleGeo = new THREE.SphereGeometry(MR, 28, 20);
  private marbleMats: THREE.MeshStandardMaterial[];
  private swirl!: THREE.Texture;
  /** The graphics level being drawn (see setQuality), the built-in room the shiny marbles reflect, and the environment in use. */
  private quality: Quality = 'best';
  private room: THREE.Texture;
  private env: THREE.Texture;
  private time = 0;
  readonly water = new WaterEffects();
  /** See-through parts and where each one is, for drawing them far to near. */
  private glass: { mesh: THREE.Mesh; at: THREE.Vector3; piece: number }[] = [];
  private cover: THREE.Mesh | null = null;
  private sw: Swept | null = null;
  private ray = new THREE.Raycaster();
  private machineViews: MachineView[] = [];
  /** Railway and coaster middles, sampled, with the piece of each sample: rails have no glass to pick, so taps test these. */
  private railHits: { at: THREE.Vector3; piece: number }[] = [];
  /** The glowing outline round the chosen piece, and a red one round a piece that would no longer fit (outline.ts). */
  private marks = { sel: new Outline(0xffe14d, 0xff9a00), warn: new Outline(0xff4d2e, 0xff4d2e) };
  /** The pieces outlined now. */
  private marked: { sel: number[]; warn: number[] } = { sel: [], warn: [] };
  private warnUntil = 0;
  /** The box round the chosen piece (for moving the camera to it). */
  private selBox: THREE.Box3 | null = null;
  private machineGroup = new THREE.Group();
  /** Disasters: how hard the camera shakes now (set every frame by the disasters' drawing), and what setBroken hides. */
  shake = 0;
  /** How dark a storm has made the sky, 0 to 1 (set every frame by the disasters' drawing); `flash` lights it up for a moment. */
  dark = 0;
  flash = 0;
  /** Dust in the air (a sandstorm): how thick, 0 to 1, its color, and where it starts and swallows everything at its thickest. */
  readonly haze = { k: 0, color: new THREE.Color(0xa8662c), near: 4, far: 90 };
  private props: { mesh: THREE.InstancedMesh; piece: number[]; mats: THREE.Matrix4[] }[] = [];
  /** What each support post (props[0]) is drawn as: a post of some thickness or a tower (towers.ts). */
  private postPlan: Plan[] = [];
  private lineGroups: THREE.Object3D[] = [];
  private run: Run | null = null;
  /** The ground the shown run is built on. Supports go down to it, and the camera stays above it. */
  private terrain: Terrain = FLAT;
  /** The flat ground's plane, its grid square, and the drawn shaped ground (if the run is on a map with shapes). */
  private plane: THREE.Mesh;
  private tile: THREE.Texture;
  private shaped: THREE.Group | null = null;
  /** The ground of the last run drawn. The ground shown may differ from it after `setGround` (a disaster's trench) until the run's land changes. */
  private runGround: Terrain = FLAT;
  /** The scenery skin (a look: palette and props, see core/scenery.ts), the world look it goes with, its props, and the run they make way for. */
  private skin: SkinId = DEFAULT_SKIN;
  /** The scenery skin showing. */
  get skinId(): SkinId { return this.skin; }
  private world: WorldName = 'earth';
  readonly scenery = new SceneryView();
  /** What stands beyond the props: flat pictures of trees or sweets out to the haze, and the horizon's shapes (far3d.ts). */
  readonly far: FarView;
  /** The sky: a gradient dome, the sun, and far things in it per skin (sky3d.ts). `sky.setStorm(0..1)` grays it; nothing calls that today. */
  readonly sky = new SkyView();
  private skyLook = new THREE.Vector3();
  /**
   * Day and night (daylight.ts): the clock the sky follows (its `mode` is Settings "Time of day"), the sky shown (eased
   * toward the clock's, so a change plays a quick sunrise or sunset), the land's day colors it blends from, and how the
   * land looks now (`day.night` is how dark it is, for glows).
   */
  readonly clock = new DayClock();
  private skyShown: SkyTime | null = null;
  private dayBase: DayBase = { top: new THREE.Color(), horizon: new THREE.Color(), fog: new THREE.Color(), sun: new THREE.Color(), hemi: new THREE.Color(), bounce: new THREE.Color() };
  private dayKind: DayKind = 'earth';
  private dayStars = false;
  readonly day = newDayLook();
  /** Where the light comes from now (an offset from what it lights) and where the sun is drawn. */
  private lightAt = new THREE.Vector3();
  private sunDrawn = new THREE.Vector3();
  private sunReal = new THREE.Vector3();
  /** The real stars and the moon (night3d.ts). */
  readonly nightSky = new NightSky(f => ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/') + f);
  /** Passers-by: animals and figures that wander past, never touching the run (life3d.ts, core/wander.ts). */
  readonly life = new LifeView();
  /** The rare dancing creature (src/rare3d.ts), 2026-12-20. */
  readonly rare = new RareView();
  /** The realistic looks (a skin with one, at Nice and Best): real sky, ground and props, fetched once the game is playable (real3d.ts). */
  readonly real: RealLook;
  private realOn = false;
  private shownRun: Run | null = null;
  /** The shown run's tunnels and cuttings (tunnels.ts), the ground drawn with them (cuttings cut), the marbles' ghosts in them, and the tunnel track's ghost. */
  private tunnels: Tunnels | null = null;
  private land: Terrain = FLAT;
  readonly ghosts = new MarbleGhosts();
  /** Trains' and coaster cars' ghosts in a line's tunnel, and the vehicles of the lines shown. */
  readonly vehicleGhosts = new VehicleGhosts();
  private vehicles: VehicleGhost[] = [];
  private tunnelGhost: THREE.Object3D | null = null;
  /** The towers' legs, braces and hubs (for the cost test: see probe). */
  private towers: THREE.Object3D[] = [];
  /** The tunnel lining's and daylight's materials, brightened in the ride view as the eye gets used to the dark. */
  private tunnelLit: { lining: THREE.MeshBasicMaterial | null; day: THREE.MeshBasicMaterial | null } = { lining: null, day: null };
  /** Angles the camera is easing toward, when it is moving itself to a clearer view. */
  goal: Angles | null = null;
  /** A distance the camera is easing to, or null. */
  radiusGoal: number | null = null;
  /**
   * The ride view (riding along on a coaster), or null for the usual camera. Set every frame it is wanted; the camera
   * glides into it and back out. Its look and up are damped, so the view rolls and turns smoothly.
   */
  ride: { eye: THREE.Vector3; look: THREE.Vector3; up: THREE.Vector3; deep?: number } | null = null;
  private rideBlend = 0;
  /** How deep in a tunnel the ride view was last (0: not in one). */
  private rideDeep = 0;
  private rideEye = new THREE.Vector3();
  /** The place last asked for, and what is left of a step being glided across (rideView). */
  private rideRaw = new THREE.Vector3();
  private rideOff = new THREE.Vector3();
  private rideDir = new THREE.Vector3(1, 0, 0);
  private rideUp = new THREE.Vector3(0, 1, 0);
  private scratch = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), oq: new THREE.Quaternion(), op: new THREE.Vector3(), v: new THREE.Vector3() };
  /** The light at each level (read by tools/dev/shots/looks_shot.cjs, which can try other numbers). */
  static readonly LIGHT = LIGHT;
  /** The camera's field of view, and in the ride view. */
  static readonly FOV = 42;
  static readonly RIDE_FOV = 70;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    // three 0.187 has only one soft kind left: PCFSoftShadowMap is now PCFShadowMap (with a warning); its softness is `shadow.radius`.
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.fog = new THREE.Fog(0x8fd0ff, 140, 560);
    this.scene.add(this.hemi);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55; sc.near = 1; sc.far = 200;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.camera.layers.enable(SHADOW_ONLY);     // shapes drawn only into the shadow map (the realistic Meadow's trees' stand-ins)
    this.scene.add(this.sun, this.sun.target);

    // Ground with no edge: one huge plane with a repeating grid, fading into the sky.
    const tile = document.createElement('canvas'); tile.width = tile.height = 128;
    const c = tile.getContext('2d')!;
    c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 128);
    c.strokeStyle = 'rgba(0,0,0,0.13)'; c.lineWidth = 3; c.strokeRect(0, 0, 128, 128);
    const grid = new THREE.CanvasTexture(tile);
    grid.wrapS = grid.wrapT = THREE.RepeatWrapping; grid.repeat.set(1200, 1200);
    grid.colorSpace = THREE.SRGBColorSpace; grid.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.groundMat = new THREE.MeshStandardMaterial({ color: 0x58b973, map: grid, roughness: 0.95 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), this.groundMat);
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    this.scene.add(ground);
    this.plane = ground; this.tile = grid;

    const sp = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) {
      const a = Math.random() * Math.PI * 2, h = Math.random() * 0.95 + 0.03, r = Math.sqrt(1 - h * h);
      sp[3 * i] = Math.cos(a) * r * 1800; sp[3 * i + 1] = h * 1800; sp[3 * i + 2] = Math.sin(a) * r * 1800;
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false }));
    this.stars.visible = false; this.scene.add(this.stars, this.water.group);

    const mt = document.createElement('canvas'); mt.width = 128; mt.height = 64;
    const x = mt.getContext('2d')!;
    x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 64);
    x.fillStyle = 'rgba(0,0,0,0.4)';
    x.beginPath(); x.moveTo(0, 18); x.bezierCurveTo(40, -4, 88, 66, 128, 38); x.lineTo(128, 54); x.bezierCurveTo(88, 82, 40, 12, 0, 34); x.fill();
    const swirl = new THREE.CanvasTexture(mt); swirl.colorSpace = THREE.SRGBColorSpace;
    // Each racer looks like what it is made of: steel shines like a ball bearing (it reflects a soft room, its color a
    // tint over the metal), glass has the swirl, and bubble glass is clear, its color only a tint.
    const pmrem = new THREE.PMREMGenerator(this.renderer), room = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.room = this.env = room;
    this.swirl = swirl;
    this.marbleMats = RACERS.map(r => this.marbleMat(r));

    this.marker = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.9, 20), new THREE.MeshStandardMaterial({ color: INK, roughness: 0.5 }));
    this.scene.add(this.ghosts.mesh, this.vehicleGhosts.mesh);
    this.scene.add(this.track, this.machineGroup, this.marker, this.scenery.group, this.sky.group, this.sky.world, this.nightSky.group, this.life.group, this.rare.group);
    this.real = new RealLook(this.renderer, this.camera, this.scene, () => this.applyReal());
    this.far = new FarView(this.renderer, this.camera, this.scene);
    this.scene.add(this.far.group);
    this.setWorld('earth');
    this.setQuality('simple');
  }

  /**
   * How much to spend on the picture. 'simple' is the look the game has always had, with a smaller shadow map (1024) and
   * at most 1.5 screen pixels per page pixel. 'nice' adds the environment light (see LIGHT), a 2048 shadow map and
   * softer shadow edges, at the same 1.5 pixels. 'best' is nice at up to 2 pixels (the full sharpness of a Retina
   * screen). It can be changed at any time; the track's toy looks (looks.ts) change with it at once, the mechanisms' on the
   * next setMachines.
   */
  setQuality(q: Quality) {
    if (q === this.quality) return;
    this.quality = q; this.warmWanted = true;
    const L = LIGHT[q];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, L.pixelRatio));
    const sh = this.sun.shadow;
    if (sh.mapSize.x !== L.shadowMap) { sh.mapSize.set(L.shadowMap, L.shadowMap); sh.map?.dispose(); sh.map = null; }
    sh.radius = L.shadowRadius;
    this.renderer.toneMapping = q === 'simple' ? THREE.NoToneMapping : THREE.NeutralToneMapping;
    this.scene.environment = q === 'simple' ? null : this.env;
    this.scene.environmentIntensity = L.env;
    for (const g of this.glass) { const m = g.mesh.material as THREE.MeshStandardMaterial; if (m.userData.trough) m.roughness = L.trough; }
    this.marbleEnv();
    setLooksLevel(q, this.room, this.env);
    // The track's fixed parts and supports use the kit's materials too: swap in this level's (chrome reflecting the
    // environment in use, the lacquer coat at 'best'). The mechanisms are drawn again by the caller (setMachines).
    this.track.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !Array.isArray(m.material)) m.material = relook(m.material); });
    this.resize();
    this.applyReal();
    this.showFar();
  }
  get graphics(): Quality { return this.quality; }
  /** The most screen pixels per page pixel this level draws on this screen. */
  get sharpest(): number { return Math.min(window.devicePixelRatio || 1, LIGHT[this.quality].pixelRatio); }
  /** Draws at this pixel ratio from now on, up to the screen's own or 2 (Auto's self-adjusting sharpness, see Sharpness in perf.ts); setQuality puts the level's own back. */
  setSharpness(ratio: number) {
    const r = Math.min(window.devicePixelRatio || 1, 2, ratio);
    if (r === this.renderer.getPixelRatio()) return;
    this.renderer.setPixelRatio(r); this.resize();
  }

  /**
   * The environment that lights and shows in every surface at 'nice' and 'best' (a skin's sky, for instance); null puts
   * back the built-in room. At 'simple' it is kept for later and nothing changes.
   */
  setEnv(texture: THREE.Texture | null) {
    this.env = texture ?? this.room;
    if (this.quality !== 'simple') this.scene.environment = this.env;
    this.marbleEnv(); setLooksEnv(this.env);
  }

  /** Steel and bubble marbles reflect the room at 'simple' (as always), and the environment in use at the other levels. */
  private marbleEnv() {
    const env = this.quality === 'simple' ? this.room : this.env;
    for (const m of this.marbleMats) if (m.envMap && m.envMap !== env) { m.envMap = env; m.needsUpdate = true; }
  }

  setWorld(name: WorldName) {
    this.world = name;
    // Meadow is the world's own look (today's); any other skin brings its own sky, ground and light.
    const p = skinOf(this.skin).palette, meadow = this.skin === DEFAULT_SKIN, w = LOOK[name];
    this.scene.background = new THREE.Color(meadow ? w.sky : p.sky);
    (this.scene.fog as THREE.Fog).color.setHex(meadow ? w.sky : p.fog);
    this.groundMat.color.setHex(meadow ? w.ground : p.flat);
    this.hemi.color.setHex(meadow ? w.hemi : p.hemi); this.hemi.groundColor.setHex(meadow ? w.bounce : p.bounce);
    this.sun.color.setHex(p.sun);
    this.stars.visible = meadow ? name === 'moon' : p.stars;
    // The sky dome's horizon is the fog's color.
    this.sky.setSkin(this.skin, meadow ? w.sky : p.fog);
    // A real sky (a realistic look) brings its own horizon for the fog and its sunlight's color, and maybe its own fog and no stars.
    const env = this.sky.env(), fog = this.scene.fog as THREE.Fog, rf = this.realOn ? this.real.fog() : null;
    if (env) { fog.color.copy(env.horizon); this.sun.color.copy(env.sunColor); }
    fog.near = rf?.near ?? 140; fog.far = rf?.far ?? 560; if (rf?.color !== undefined) fog.color.setHex(rf.color);
    if (this.realOn && this.real.hidesStars()) this.stars.visible = false;
    // The day colors the time of day blends from (daylight.ts); it sets these every frame.
    const B = this.dayBase;
    B.top.copy(this.sky.base.top); B.horizon.copy(this.sky.base.horizon); B.fog.copy(fog.color);
    B.sun.copy(this.sun.color); B.hemi.copy(this.hemi.color); B.bounce.copy(this.hemi.groundColor);
    this.dayKind = dayKind(this.skin, name); this.dayStars = this.stars.visible;
  }

  /**
   * Whether a point is inside a tunnel (under the shown run's land): for marbles that glow in tunnels (glowAtNight's
   * `boost`). How dark it is out in the open is `day.night`.
   */
  underground(p: THREE.Vector3): boolean {
    return !!this.tunnels && !!this.land.grid && p.y + MR < this.land.height(p.x, p.z) - 0.05;
  }

  /** Shows the clock's sky at once on the next frame, with no easing (after a test, or for pictures). */
  daySnap() { this.skyShown = null; }
  /** Whether the sky shown is dark: the sun more than 6 degrees below the horizon. */
  isNight() { return !!this.skyShown && this.skyShown.sun.el < -6 * Math.PI / 180; }

  /**
   * The time of day, each frame: eases the sky shown toward the clock's (`snap` jumps straight there), then sets the
   * lights' colors, the fog, the stars and the sky from it. The lights' strengths are set in render, as parts of these.
   */
  private applyDay(dt: number, snap = false) {
    const now = this.clock.time(), want = this.clock.sky(now);
    let S = this.skyShown;
    if (!S || snap) S = this.skyShown = { sun: { ...want.sun }, moon: { ...want.moon }, noonEl: want.noonEl };
    else {
      const k = 1 - Math.exp(-dt * 1.4), turn = (a: number, b: number) => a + (((b - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * k;
      S.sun.el += (want.sun.el - S.sun.el) * k; S.sun.az = turn(S.sun.az, want.sun.az);
      S.moon.el += (want.moon.el - S.moon.el) * k; S.moon.az = turn(S.moon.az, want.moon.az);
      S.moon.lit = want.moon.lit; S.moon.phase = want.moon.phase; S.noonEl = want.noonEl;
    }
    const D = dayLook(this.dayKind, S.sun.el * 180 / Math.PI, S.moon.lit, this.dayBase, this.day), south = this.clock.place.lat < 0;
    const design = this.sky.sunAt;
    lightFrom(S, design, D.sunLit, south, this.lightAt, this.dayKind === 'moon' ? MoonSky.EARTH_AT : undefined);
    this.sun.shadow.intensity = shadowStrength(this.dayKind, S.sun.el * 180 / Math.PI, S.moon.el * 180 / Math.PI, S.moon.lit);
    sunDrawnAt(S, design, SKY_LOOKS[this.skin]?.sunUp ?? 0.16, south, this.sunDrawn);
    (this.scene.fog as THREE.Fog).color.copy(D.fog);
    this.hemi.color.copy(D.hemi); this.hemi.groundColor.copy(D.bounce); this.sun.color.copy(D.sunColor);
    sceneDir(S.sun.az, S.sun.el, design, south, this.sunReal);
    this.nightSky.update(now, this.clock.place, design, this.sunReal, S.moon, D, this.dayKind, this.camera.position, this.renderer.getPixelRatio());
    NIGHT_GLOW.value = D.night;
    // The view's own scattered stars: the Moon's (always), and elsewhere at night until the real ones are in.
    const starsOn = this.dayKind === 'moon' ? this.dayStars : D.stars > 0.01 && !this.nightSky.starsShown, sm = this.stars.material as THREE.PointsMaterial;
    this.stars.visible = starsOn;
    const op = this.dayStars ? 1 : D.stars;
    if (sm.opacity !== op) { sm.opacity = op; sm.transparent = op < 1; }
    // The surrounding light (a sky photo's, made with the sun where the skin's light comes from) turns with the sun.
    this.scene.environmentRotation.y = Math.atan2(design.z, design.x) - Math.atan2(this.lightAt.z, this.lightAt.x);
    this.sky.setDay(D, this.sunDrawn, this.lightAt);
  }

  /**
   * Turns a realistic look on or off, as the skin, the level and its files allow (real3d.ts): the sky photo and its
   * light (setEnv), the ground's photos and water, the realistic props and passers-by. Its shaders are prepared before it says it is ready.
   */
  private applyReal() {
    const on = this.real.want(this.skin, this.quality) && !this.noReal, key = on ? this.real.key() : '';
    if (on === this.realOn && key === this.realKey) return;
    this.realOn = on; this.realKey = key; this.warmWanted = true;
    this.sky.setPhoto(on ? this.real.sky() : null);
    this.setWorld(this.world);
    const light = on ? this.real.light() : null;
    this.setEnv(light || null);
    if (light === false && this.quality !== 'simple') this.scene.environment = null;   // "Scenery parts": no surrounding light
    this.showGround(this.terrain, true);
    this.scenery.setReal(on ? this.real : null, true);
    this.life.setReal(on ? this.real.life() : null);
    this.scenery.group.visible = this.far.group.visible = !(on && this.real.parts.props === 'none');
    this.showFar();
  }
  /** Asks for the far scenery of the land, look and level shown, with room for the run. */
  private showFar() {
    if (!this.shownRun) return;
    const L = LIGHT[this.quality], B = this.dayBase, k = (c: THREE.Color, by: number) => c.clone().multiplyScalar(by);
    this.far.update({
      skin: this.skin, terrain: this.shownRun.terrain, run: this.shownRun, real: this.realOn ? this.real : null, lookKey: `${this.quality === 'simple' ? 'simple' : 'lit'}:${this.realOn && this.real.parts.props === 'real' ? 'real' : 'faceted'}`,
      light: { hemi: k(B.hemi, L.hemi), bounce: k(B.bounce, L.hemi), sun: k(B.sun, L.sun), env: L.env, exposure: 1, night: 0 }, toned: this.quality !== 'simple', environment: this.quality === 'simple' ? null : this.env,
    });
  }
  private farLight: FarLight = { hemi: new THREE.Color(), bounce: new THREE.Color(), sun: new THREE.Color(), env: 0, exposure: 1, night: 0 };
  private realKey = '';
  private noReal = false;

  /**
   * For the "What costs what" test (testScenes.ts): draws the scene with one thing left out, so a device's frame rate
   * with and without it can be compared. 'none' puts everything back. Call it after the scene is shown (a new run
   * rebuilds the scenery); nothing here is saved or reachable any other way.
   */
  probe(p: Probe) {
    this.unprobe?.(); this.unprobe = null;
    const out = (...gs: THREE.Object3D[]) => { for (const g of gs) this.scene.remove(g); this.unprobe = () => { this.scene.add(...gs); }; };
    if (p === 'no-shadows') { this.sun.castShadow = false; this.unprobe = () => { this.sun.castShadow = true; }; }
    else if (p === 'no-scenery-shadows') {
      const was: THREE.Object3D[] = [];
      this.scenery.group.traverse(o => { if (o.castShadow) { o.castShadow = false; was.push(o); } });
      this.unprobe = () => { for (const o of was) o.castShadow = true; };
    }
    else if (p === 'no-scenery') out(this.scenery.group, this.far.group, this.life.group, this.rare.group);
    else if (p === 'no-far') out(this.far.group);
    else if (p === 'no-passers') out(this.life.group, this.rare.group);
    else if (p === 'no-ghosts' || p === 'no-towers') {
      // Off every layer, so neither the picture nor the shadow map has them, whatever else turns them on and off.
      const list = p === 'no-towers' ? this.towers : [this.ghosts.mesh, this.vehicleGhosts.mesh, ...(this.tunnelGhost ? [this.tunnelGhost] : [])], was = list.map(o => o.layers.mask);
      for (const o of list) o.layers.mask = 0;
      this.unprobe = () => list.forEach((o, i) => { o.layers.mask = was[i]; });
    }
    else if (p === 'ground-aniso1') {
      // The ground's photos read plainly (no extra samples where the ground is seen at a slant).
      const ts = this.real.groundPhotos(), was = ts.map(t => t.anisotropy);
      for (const t of ts) { t.anisotropy = 1; t.needsUpdate = true; }
      this.unprobe = () => ts.forEach((t, i) => { t.anisotropy = was[i]; t.needsUpdate = true; });
    }
    else if ((p === 'ground-lambert' || p === 'ground-rock1') && this.shaped) {
      // Cheaper versions of the shaped ground's material (terrain3d.ts realGround's `trial`).
      const trial = this.real.groundTrial(p === 'ground-lambert' ? 'lambert' : 'rockOne'), undo: (() => void)[] = [], shaped = this.shaped;
      if (trial) shaped.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry.getAttribute('splat')) { const was = m.material; m.material = trial; undo.push(() => { m.material = was; }); } });
      this.unprobe = () => { if (this.shaped === shaped) for (const f of undo) f(); };
    }
    else if ((p === 'ground-plain' || p === 'ground-grass' || p === 'ground-depth') && this.shaped) {
      // The shaped ground's cost on a device, three ways (2026-12-25: the Mountain cost the owner's iPad 10 frames a
      // second): one plain lit color in place of its photos; grass alone (no rock, sand or snow weights, so the shader
      // skips those photos); and its depth drawn first, so no pixel of it hidden by a nearer slope is shaded.
      const shaped = this.shaped, undo: (() => void)[] = [], grounds: THREE.Mesh[] = [];
      shaped.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry.getAttribute('splat')) grounds.push(m); });
      for (const m of grounds) {
        if (p === 'ground-plain') {
          const was = m.material, plain = new THREE.MeshLambertMaterial({ color: 0x7f8a5e });
          m.material = plain; undo.push(() => { m.material = was; plain.dispose(); });
        } else if (p === 'ground-grass') {
          const at = m.geometry.getAttribute('splat') as THREE.BufferAttribute, was = (at.array as Float32Array).slice();
          (at.array as Float32Array).fill(0); at.needsUpdate = true;
          undo.push(() => { (at.array as Float32Array).set(was); at.needsUpdate = true; });
        } else {
          const mat = new THREE.MeshBasicMaterial({ colorWrite: false }), first = new THREE.Mesh(m.geometry, mat);
          first.renderOrder = m.renderOrder - 1; first.matrixAutoUpdate = false; first.matrix.copy(m.matrix);
          (m.parent ?? shaped).add(first); undo.push(() => { first.removeFromParent(); mat.dispose(); });
        }
      }
      this.unprobe = () => { if (this.shaped === shaped) for (const f of undo) f(); };
    }
    else if (p === 'no-sky') out(this.sky.group, this.sky.world);
    else if (p === 'no-pieces') out(this.machineGroup);
    else if (p === 'old-meadow') { this.noReal = true; this.applyReal(); this.unprobe = () => { this.noReal = false; this.applyReal(); }; }
    else if (p === 'soft-pixels') {
      this.renderer.setPixelRatio(1); this.resize();
      this.unprobe = () => { this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, LIGHT[this.quality].pixelRatio)); this.resize(); };
    }
    else if (p === 'small-shadow-map') {
      const sh = this.sun.shadow, was = sh.mapSize.x, set = (n: number) => { sh.mapSize.set(n, n); sh.map?.dispose(); sh.map = null; };
      set(1024); this.unprobe = () => set(was);
    }
    else if (p === 'half-shadows') { const was = this.lean; this.lean = true; this.unprobe = () => { this.lean = was; }; }
    else if (p === 'no-env') { const was = this.scene.environment; this.scene.environment = null; this.unprobe = () => { this.scene.environment = was; }; }
    else if (p === 'no-tone') { const was = this.renderer.toneMapping; this.renderer.toneMapping = THREE.NoToneMapping; this.unprobe = () => { this.renderer.toneMapping = was; }; }
    this.warmWanted = true;
  }
  private unprobe: (() => void) | null = null;
  /** Draw shadows at half the rate (see render). Auto turns it on for a device that had to give up sharpness. */
  lean = false;
  private leanSkip = false;
  private snapR = new THREE.Vector3();
  private snapU = new THREE.Vector3();
  private snapC = new THREE.Vector3();
  private snapD = new THREE.Vector3();

  /**
   * Shader warm-up. three prepares a material's shader the first time something using it is drawn, and on an iPad that
   * can freeze the page for most of a second (a mechanism coming into view mid-race, a passer-by, an eruption's glow).
   * After anything new is built (setRun, setMachines, setSkin, setQuality all ask for it) the next render first hands
   * every material in the scene to `compileAsync`, hidden and off-screen ones too, plus the marbles' materials, so the
   * graphics chip prepares them all at once while the run is being built instead of one by one during play.
   */
  private warmWanted = true;
  /** One mesh per marble material, never drawn: only for warm-up, as marbles are added later. */
  private marbleWarm = new THREE.Group();
  /** Asks for a warm-up before the next frame. */
  prepare() { this.warmWanted = true; }
  /** Warms up now; resolves when every shader is ready (or as near as the browser can tell). */
  warm(): Promise<void> {
    this.warmWanted = false;
    if (!this.marbleWarm.children.length) for (const m of this.marbleMats) { const o = new THREE.Mesh(this.marbleGeo, m); o.castShadow = true; this.marbleWarm.add(o); }
    const r = this.renderer;
    return Promise.all([r.compileAsync(this.scene, this.camera), r.compileAsync(this.marbleWarm, this.camera, this.scene)]).then(() => undefined);
  }

  /** Changes the scenery skin: sky, lights, the ground's colors and the props. The run is not touched. */
  setSkin(id: SkinId) {
    if (id === this.skin) return;
    this.skin = id; this.warmWanted = true;
    this.applyReal();
    this.setWorld(this.world);
    if (this.terrain.grid) this.showGround(this.terrain, true);
    if (this.shownRun) { const room = this.tunnels ? keepOut(this.shownRun, this.tunnels) : this.shownRun; this.scenery.update(id, room); this.life.update(id, room); this.rare.update(id, room); this.showFar(); }
  }

  /** Rebuilds the drawn track from a run. */
  setRun(run: Run) {
    this.warmWanted = true;
    for (const o of [...this.track.children]) {
      this.track.remove(o);
      const m = o as THREE.Mesh;
      // With everything hung on it (props, line groups): left behind, their shapes would pile up on the graphics chip with every edit.
      o.traverse(c => { const g = (c as THREE.Mesh).geometry; if (g && !g.userData.keep) g.dispose(); if ((c as THREE.InstancedMesh).isInstancedMesh) (c as THREE.InstancedMesh).dispose(); });
      (Array.isArray(m.material) ? m.material : [m.material]).forEach(mat => { if (!mat?.userData.keep) mat?.dispose(); });   // the looks kit's shared ones stay
    }
    const sw = run.swept;
    this.marked = { sel: [], warn: [] }; this.outline('sel'); this.outline('warn');       // the pieces drawn are thrown away: whoever changed the run marks again
    this.sw = sw; this.run = run; this.props = []; this.lineGroups = [];
    const tn = tunnelsOf(run), bored = (tn?.key ?? '') !== (this.tunnels?.key ?? '');
    this.tunnels = tn; this.tunnelGhost = null; this.tunnelLit.lining = this.tunnelLit.day = null;
    if (run.terrain !== this.runGround) { this.runGround = run.terrain; this.showGround(run.terrain); }
    else if (bored) this.showGround(this.terrain, true);
    const room = tn ? keepOut(run, tn) : run, land = tn ? tn.drawn(run.terrain) : run.terrain;     // supports stand on a cutting's floor
    this.shownRun = run; this.scenery.update(this.skin, room); this.life.update(this.skin, room); this.rare.update(this.skin, room); this.showFar();
    const ground = (x: number, z: number) => land.height(x, z);

    // The trough is see-through so marbles show inside it. Blending only looks right when the far
    // parts are drawn first, so each piece gets its own mesh and they are ordered every frame.
    this.glass = []; this.cover = null; this.water.clear();
    const t = troughMesh(sw), colors = new Float32Array(t.positions.length), col = new THREE.Color();
    for (let i = 0; i < t.pieceOf.length; i++) {
      col.setHex(run.colorOf(t.pieceOf[i]));
      colors[3 * i] = col.r; colors[3 * i + 1] = col.g; colors[3 * i + 2] = col.b;
    }
    const whole = new THREE.BufferGeometry();
    whole.setAttribute('position', new THREE.BufferAttribute(t.positions, 3));
    whole.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    whole.setIndex(new THREE.BufferAttribute(t.indices, 1)); whole.computeVertexNormals();
    const troughMat = () => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: LIGHT[this.quality].trough, side: THREE.DoubleSide, transparent: true, opacity: TROUGH_OPACITY, depthWrite: false }); m.userData.trough = true; return glowAtNight(m, 0.35); };
    run.placements.forEach((p, ix) => {
      const from = t.segStart[ix ? p.from - 1 : 0], to = t.segStart[p.to];
      if (to <= from) return;
      const g = new THREE.BufferGeometry();
      for (const name of ['position', 'color', 'normal']) g.setAttribute(name, whole.getAttribute(name));
      g.setIndex(new THREE.BufferAttribute(t.indices.subarray(from, to), 1));
      const mesh = new THREE.Mesh(g, troughMat());
      mesh.castShadow = true;
      this.track.add(mesh);
      const mid = 3 * Math.floor((p.from + p.to) / 2);
      this.glass.push({ mesh, at: new THREE.Vector3(sw.P[mid], sw.P[mid + 1], sw.P[mid + 2]), piece: ix });
    });

    // Tunnels: portals, lining and lights, the ghost of their track and the dotted line over them (tunnels3d.ts).
    const tunnelPaint = (ix: number, kind: string) => (kind === 'coaster' ? run.colors[ix] ?? COASTER_PAINT.rails : run.colorOf(ix));
    if (tn) for (const o of tunnelMeshes(tn, sw, tunnelPaint, land)) { this.track.add(o); if (o.userData.tunnel === 'ghost') this.tunnelGhost = o; if (o.userData.tunnel === 'lining') this.tunnelLit.lining = (o as THREE.Mesh).material as THREE.MeshBasicMaterial; if (o.userData.tunnel === 'day') this.tunnelLit.day = (o as THREE.Mesh).material as THREE.MeshBasicMaterial; }

    const cv = coverMesh(sw);
    if (cv.indices.length) {
      const cg = new THREE.BufferGeometry();
      cg.setAttribute('position', new THREE.BufferAttribute(cv.positions, 3));
      cg.setIndex(new THREE.BufferAttribute(cv.indices, 1)); cg.computeVertexNormals();
      this.cover = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: 0xcdeeff, transparent: true, opacity: 0.22, roughness: 0.08, side: THREE.DoubleSide, depthWrite: false }));
      this.track.add(this.cover);
    }

    const nth = new Map<number, number>();
    for (const e of run.extras) {
      const k = nth.get(e.piece) ?? 0; nth.set(e.piece, k + 1);       // which of its piece's extras this is
      if (e.hidden) continue;                        // a solid the mechanism's own view draws
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(e.verts, 3));
      g.setIndex(e.idx); g.computeVertexNormals();
      if (e.water) {                                  // the wishing well's water: a rippling surface, with splashes
        const c = e.verts, r = Math.hypot(c[3] - c[0], c[5] - c[2]);
        const w = this.water.surface(g, { x: c[0], y: c[1], z: c[2], r }); w.userData.pool = e.piece; this.track.add(w);
        continue;
      }
      // The start's pen, the finish's tub and the toilet are drawn as toys (fixed3d.ts); the rest as tinted sheets.
      const m = fixedLook(run.ids[e.piece], k, e, g, run.colors[e.piece] ?? undefined, run.colorOf(e.piece)) ?? new THREE.Mesh(g, e.decor ? new THREE.MeshStandardMaterial({ color: e.color, roughness: 0.7, side: THREE.DoubleSide, transparent: !!e.clear, opacity: e.clear ? 0.32 : 1, depthWrite: !e.clear }) : e.solid ? new THREE.MeshStandardMaterial({ color: e.color, roughness: 0.35, metalness: 0.3, side: THREE.DoubleSide })
        : e.clear ? new THREE.MeshStandardMaterial({ color: e.color, roughness: 0.08, side: THREE.DoubleSide, transparent: true, opacity: 0.18, depthWrite: false })
        : new THREE.MeshStandardMaterial({ color: run.colors[e.piece] ?? e.color, roughness: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false }));
      m.castShadow = true;
      this.track.add(m);
      if (m.geometry !== g) g.dispose();
      m.geometry.computeBoundingSphere();
      this.glass.push({ mesh: m, at: m.geometry.boundingSphere!.center.clone(), piece: e.piece });
    }

    // Support posts under the open track, skipping any that would spear something lower down. Each is a toy's post: a
    // turned foot on the ground, the post, a collar at its top, and a saddle under the trough (see the drawing below).
    // Tall ones are drawn as towers (towers.ts).
    const dummy = new THREE.Object3D(), posts: THREE.Matrix4[] = [], rings: THREE.Matrix4[] = [], ringPiece: number[] = [], postPiece: number[] = [];
    const feet: THREE.Matrix4[] = [], collars: THREE.Matrix4[] = [], saddles: THREE.Matrix4[] = [], basis = new THREE.Matrix4(), along = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3();
    const zAxis = new THREE.Vector3(0, 0, 1), dir = new THREE.Vector3();
    const stands: Support[] = [], standAt: number[] = [], postPlan: Plan[] = [], footPiece: number[] = [];
    let sinceRing = 0;
    for (let i = 4; i < sw.n; i++) {
      const c = 3 * i;
      if (sw.tube[i]) {
        // A ring every 0.8 along the tube, however finely the piece is sampled.
        sinceRing += Math.hypot(sw.P[c] - sw.P[c - 3], sw.P[c + 1] - sw.P[c - 2], sw.P[c + 2] - sw.P[c - 1]);
        if (sinceRing >= 0.8) {
          sinceRing = 0;
          dummy.position.set(sw.P[c], sw.P[c + 1], sw.P[c + 2]);
          dummy.quaternion.setFromUnitVectors(zAxis, dir.set(sw.T[c], sw.T[c + 1], sw.T[c + 2]));
          dummy.scale.set(1, 1, 1); dummy.updateMatrix(); rings.push(dummy.matrix.clone()); ringPiece.push(sw.piece[i]);
        }
        continue;
      }
      if (i % 12 !== 4 || Math.abs(sw.T[c + 1]) > 0.5 || sw.roll[i]) continue;
      const h = sw.P[c + 1] - (R + WALL), foot = ground(sw.P[c], sw.P[c + 2]);
      if (h - foot < 0.3 || run.postBlocked(sw.P[c], sw.P[c + 2], h, i)) continue;
      const al = Math.hypot(sw.T[c], sw.T[c + 2]) || 1;
      stands.push({ x: sw.P[c], z: sw.P[c + 2], top: h, ground: foot, ax: sw.T[c] / al, az: sw.T[c + 2] / al }); standAt.push(i);
    }
    // Tall supports are towers, as wide as they have room for (towers.ts): nothing of the run, a railway or a coaster
    // lower down may be inside the space a tower's legs and braces fill.
    const lineDots = run.lines.flatMap(l => l.center);
    const plans = planSupports(stands, ground, (k, x, z, below) => {
      if (run.postBlocked(x, z, below, standAt[k])) return true;
      for (let j = 0; j < lineDots.length; j += 3) if (lineDots[j + 1] < below - 0.3 && (lineDots[j] - x) ** 2 + (lineDots[j + 2] - z) ** 2 < 1.1 ** 2) return true;
      return false;
    });
    const legs: THREE.Matrix4[] = [], legPiece: number[] = [], braces: THREE.Matrix4[] = [], bracePiece: number[] = [], hubs: THREE.Matrix4[] = [], hubPiece: number[] = [];
    const a3 = new THREE.Vector3(), b3 = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0);
    const beam = (a: V3, b: V3, out: THREE.Matrix4[]) => {
      a3.set(...a); b3.set(...b); dir.subVectors(b3, a3);
      dummy.position.addVectors(a3, b3).multiplyScalar(0.5); dummy.quaternion.setFromUnitVectors(yAxis, dir.clone().normalize());
      dummy.scale.set(1, dir.length(), 1); dummy.updateMatrix(); out.push(dummy.matrix.clone());
    };
    stands.forEach((s, k) => {
      const i = standAt[k], c = 3 * i, piece = sw.piece[i], plan = plans[k], h = s.top, foot = s.ground;
      // A tower's post stays in the list with no width, so postsOf still finds every support's middle and length.
      const w = plan.kind === 'post' ? plan.thick : 0;
      dummy.position.set(s.x, (h + foot) / 2, s.z); dummy.quaternion.identity(); dummy.scale.set(w, h - foot, w); dummy.updateMatrix();
      posts.push(dummy.matrix.clone()); postPiece.push(piece); postPlan.push(plan);
      if (plan.kind === 'post') {
        feet.push(new THREE.Matrix4().makeTranslation(s.x, foot - 0.03, s.z).scale(new THREE.Vector3(w, 1, w)));      // sunk a little, for sloping ground
        collars.push(new THREE.Matrix4().makeTranslation(s.x, h, s.z).scale(new THREE.Vector3(w, 1, w)));
      } else {
        const t = plan.tower, parts = towerBeams(t);
        for (const f of t.feet) { feet.push(new THREE.Matrix4().makeTranslation(f[0], f[1] - 0.03, f[2]).scale(new THREE.Vector3(TOWER.foot, TOWER.foot, TOWER.foot))); footPiece.push(piece); }
        collars.push(new THREE.Matrix4().makeTranslation(s.x, h, s.z).scale(new THREE.Vector3(1.8, 1, 1.8)));
        for (const [a, b] of parts.legs) { beam(a, b, legs); legPiece.push(piece); }
        for (const [a, b] of parts.braces) { beam(a, b, braces); bracePiece.push(piece); }
        for (const p of parts.hubs) { hubs.push(new THREE.Matrix4().makeTranslation(...p)); hubPiece.push(piece); }
      }
      if (plan.kind === 'post') footPiece.push(piece);
      // The saddle hugs the trough's underside, square to the track: its local Z along the track, Y as near up as that allows.
      along.set(sw.T[c], sw.T[c + 1], sw.T[c + 2]).normalize(); side.set(0, 1, 0).cross(along).normalize(); up.crossVectors(along, side);
      saddles.push(basis.makeBasis(side, up, along).setPosition(sw.P[c], sw.P[c + 1], sw.P[c + 2]).clone());
    });
    const instanced = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], piece: number[], tint?: (i: number) => number, part = 'other') => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((m, i) => { im.setMatrixAt(i, m); if (tint) im.setColorAt(i, col.setHex(tint(i))); });
      im.castShadow = true; this.track.add(im);
      im.userData.part = part;
      this.props.push({ mesh: im, piece, mats: list });
    };
    // The post first (postsOf reads it): a round post stretched to length, thicker if tall (towers.ts). Foot, collar and
    // saddle keep their size (but for a thick post's foot and collar, as thick as it), in the piece's paint; the post
    // itself is cream plastic. A tower's feet (smaller) and collar (wider) are in the same lists.
    instanced(new THREE.CylinderGeometry(0.08, 0.08, 1, 12), plastic(0xf4f1e8), posts, postPiece);
    this.postPlan = postPlan;
    const paintOf = (list: number[]) => (i: number) => run.colorOf(list[i]);
    instanced(lathe([[0, 0], [0.21, 0], [0.22, 0.03], [0.2, 0.06], [0.14, 0.09], [0.1, 0.13], [0.085, 0.19], [0, 0.19]], 12), plastic(0xffffff), feet, footPiece, paintOf(footPiece), 'foot');
    instanced(lathe([[0, -0.16], [0.08, -0.16], [0.1, -0.13], [0.1, -0.05], [0.12, -0.03], [0.12, 0], [0, 0]], 12), plastic(0xffffff), collars, postPiece, paintOf(postPiece), 'collar');
    instanced(merged('support-saddle', () => {
      // An arc round the trough's underside, stretched along the track into a band, with rounded ends.
      const r = R + WALL + 0.04, t = 0.045, end = (a: number): Piece => ({ geo: ball(t, 8), at: [r * Math.cos(a), r * Math.sin(a), 0], size: [1, 1, 1.7] });
      return [{ geo: new THREE.TorusGeometry(r, t, 6, 8, 1.5), turn: [0, 0, -Math.PI / 2 - 0.75], size: [1, 1, 1.7] }, end(-Math.PI / 2 - 0.75), end(-Math.PI / 2 + 0.75)];
    }), plastic(0xffffff), saddles, postPiece, paintOf(postPiece), 'saddle');
    // Towers: cream legs and braces, and a ball in the piece's paint at each joint, like a construction kit's hubs.
    const notTowers = this.props.length;
    instanced(kept('tower-leg', () => new THREE.CylinderGeometry(TOWER.leg, TOWER.leg, 1, 8, 1, true)), plastic(0xf4f1e8), legs, legPiece);
    instanced(kept('tower-brace', () => new THREE.CylinderGeometry(TOWER.brace, TOWER.brace, 1, 6, 1, true)), plastic(0xf4f1e8), braces, bracePiece);
    instanced(kept('tower-hub', () => new THREE.SphereGeometry(TOWER.hub, 6, 4)), plastic(0xffffff), hubs, hubPiece, paintOf(hubPiece), 'hub');
    if (hubs.length) this.props[this.props.length - 1].mesh.castShadow = false;      // too small to show in a shadow
    this.towers = this.props.slice(notTowers).map(p => p.mesh);
    // Rings round tube track: a glossy plastic collar with rounded edges, hugging the tube from just outside the marbles' room (R).
    const c0 = R + 0.06, c1 = R + WALL + 0.055;
    instanced(kept('tube-ring', () => new THREE.LatheGeometry([[c0, -0.06], [c1 - 0.025, -0.065], [c1, -0.04], [c1 + 0.005, 0], [c1, 0.04], [c1 - 0.025, 0.065], [c0, 0.06], [c0, -0.06]].map(([r, y]) => new THREE.Vector2(r, y)), 28).rotateX(Math.PI / 2)),
      plastic(0xffffff), rings, ringPiece, i => run.colors[ringPiece[i]] ?? 0x2ec4ff, 'ring');

    this.railHits = [];
    for (const line of run.lines) for (let k = 0; k < line.piece.length; k += 2) this.railHits.push({ at: new THREE.Vector3(line.center[3 * k], line.center[3 * k + 1], line.center[3 * k + 2]), piece: line.piece[k] });

    // Railways.
    this.drawLines(run, ground);

    // (The top end of the track opens into the race start's pen, drawn with the pieces' fixed parts.)

    // The arrow that shows where the next piece will go.
    const e = run.end;
    this.marker.visible = !run.ended;
    this.marker.position.set(e.x + Math.cos(e.yaw) * 0.7, e.y, e.z + Math.sin(e.yaw) * 0.7);
    this.marker.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(e.yaw), -0.15, Math.sin(e.yaw)).normalize());
  }

  /** Railways and coasters: all of them, or (after a disaster) all but the `broken` pieces' stretches. */
  private drawLines(run: Run, ground: (x: number, z: number) => number, broken?: ReadonlySet<number>) {
    for (const o of this.lineGroups) { this.track.remove(o); o.traverse(c => { const m = c as THREE.Mesh; if (!m.geometry?.userData.keep) m.geometry?.dispose(); }); }   // the looks kit's shapes stay
    const clear = (x: number, z: number, below: number) => run.postBlocked(x, z, below, -100), part = broken?.size ? { has: (p: number) => !broken.has(p) } : undefined;
    this.lineGroups = [buildRails(run, clear, ground, part).group, buildCoaster(run, clear, ground, part)];
    for (const o of this.lineGroups) this.track.add(o);
  }

  /**
   * For disasters: a copy of one piece's stretch of its railway or coaster (null if it is on none), and of each of its
   * piers or supports, to topple. All drawn where they stand.
   */
  linePart(piece: number): { deck: THREE.Object3D; piers: THREE.Object3D[] } | null {
    const run = this.run, line = run?.lines.find(l => l.piece.includes(piece));
    if (!run || !line) return null;
    // The drawing code reads the run's lines; hand it the same run with only this one.
    const only = Object.create(run, { lines: { value: [line] } }) as Run, land = this.tunnels ? this.tunnels.drawn(run.terrain) : run.terrain;
    const part = { has: (p: number) => p === piece, piers: [] as THREE.Object3D[] }, clear = (x: number, z: number, below: number) => run.postBlocked(x, z, below, -100), ground = (x: number, z: number) => land.height(x, z);
    const deck = line.kind === 'rail' ? buildRails(only, clear, ground, part).group : buildCoaster(only, clear, ground, part);
    return { deck, piers: part.piers };
  }

  /** For disasters: the drawn meshes of a piece (its track and its extras), to copy and topple. */
  meshesOf(piece: number): THREE.Mesh[] { return this.glass.filter(g => g.piece === piece).map(g => g.mesh); }
  /**
   * For disasters: what a piece is drawn from, to break it up (fracture3d.ts): the run's track as a grid, the piece's own
   * extras (trays, walls, bowls), its mechanism's drawing, and what sits on its track and posts (rings, saddles, feet).
   */
  wreckOf(piece: number): { grid: TrackGrid | null; from: number; to: number; paint: THREE.Color; extras: THREE.Mesh[]; machines: THREE.Object3D[]; fittings: (Leaf & { part: string })[] } {
    const run = this.run!, sw = this.sw!, own = this.meshesOf(piece), track = own.find(m => (m.material as THREE.Material).userData.trough), any = track ?? this.glass.find(g => (g.mesh.material as THREE.Material).userData.trough)?.mesh;
    const at = run.placements[piece], cover = this.cover?.geometry.getAttribute('position').array ?? null;
    const grid = any ? { sw, trough: any.geometry.getAttribute('position').array, color: any.geometry.getAttribute('color').array, K: 16, cover, KC: 8, opacity: TROUGH_OPACITY + 0.12, coverOpacity: 0.26 } : null;
    const fittings: (Leaf & { part: string })[] = [];
    for (const p of this.props) {
      const part = p.mesh.userData.part as string; if (!part || part === 'other') continue;
      const g = p.mesh.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
      p.piece.forEach((ix, i) => {
        if (ix !== piece) return;
        const tint = new THREE.Color(); p.mesh.getColorAt(i, tint);
        fittings.push({ mesh: p.mesh, at: p.mats[i].clone(), middle: g.boundingSphere!.center.clone().applyMatrix4(p.mats[i]), r: g.boundingSphere!.radius, tris: (g.index?.count ?? g.getAttribute('position').count) / 3, tint, copies: p.mats.length, part });
      });
    }
    const lines = new Set(run.lines.flatMap(l => l.piece));
    return { grid, from: at.from, to: at.to, paint: track ? (track.material as THREE.MeshStandardMaterial).color.clone() : new THREE.Color(1, 1, 1), extras: own.filter(m => m !== track),
      machines: lines.has(piece) ? [] : this.machineGroup.children.filter(o => o.userData.piece === piece), fittings };
  }
  /** For disasters: takes a mechanism's drawings out of the scene; whoever takes them throws them away. */
  takeMachines(piece: number): THREE.Object3D[] { const run = this.run!, l = run.lines.some(q => q.piece.includes(piece)) ? [] : this.machineGroup.children.filter(o => o.userData.piece === piece); for (const o of l) this.machineGroup.remove(o); return l; }

  /** For disasters: a piece's support posts, as the post's middle, its length (posts are the first props), and what it is drawn as (towers.ts). */
  postsOf(piece: number): { x: number; y: number; z: number; h: number; plan?: Plan }[] {
    const p = this.props[0], out: { x: number; y: number; z: number; h: number; plan?: Plan }[] = [], v = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    if (!p || !(p.mesh.geometry instanceof THREE.CylinderGeometry)) return out;
    p.piece.forEach((ix, i) => { if (ix === piece) { p.mats[i].decompose(v, q, sc); out.push({ x: v.x, y: v.y, z: v.z, h: sc.y, plan: this.postPlan[i] }); } });
    return out;
  }

  /** Broken pieces still drawn standing, for the few frames until the disaster's drawing has cut them up (see DisasterView). */
  readonly standing = new Set<number>();
  brokenAll: ReadonlySet<number> = new Set();
  /** The broken pieces last hidden. */
  brokenNow: ReadonlySet<number> = new Set();
  /** Hides what a disaster broke (see disasters.ts): the pieces' track, covers, extras, posts and rings, and their stretch of a railway or coaster. Call after setRun. */
  setBroken(all: ReadonlySet<number>) {
    const run = this.run, sw = this.sw, broken = new Set([...all].filter(p => !this.standing.has(p)));
    this.brokenAll = all;
    this.brokenNow = broken;
    if (!run || !sw) return;
    for (const g of this.glass) g.mesh.visible = !broken.has(g.piece);
    for (const o of this.track.children) if (o.userData.pool !== undefined) o.visible = !broken.has(o.userData.pool);     // the well's water runs out
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const p of this.props) { p.mats.forEach((m, i) => p.mesh.setMatrixAt(i, broken.has(p.piece[i]) ? zero : m)); p.mesh.instanceMatrix.needsUpdate = true; }
    if (this.cover) {
      const brk = Uint8Array.from(sw.brk);
      for (let i = 1; i < sw.n; i++) if (broken.has(sw.piece[i]) || broken.has(sw.piece[i - 1])) brk[i] = 1;
      const cv = coverMesh({ ...sw, brk });
      this.cover.geometry.setIndex(new THREE.BufferAttribute(cv.indices, 1));
    }
    // With tunnels, the lines' posts stand on the ground drawn (cuttings cut), as setRun has them; the ghost shows the gaps.
    const land = this.tunnels ? this.tunnels.drawn(run.terrain) : run.terrain;
    this.drawLines(run, (x, z) => land.height(x, z), broken);
    if (this.tunnelGhost) ghostBroken(this.tunnelGhost as THREE.Mesh, broken);
  }

  /**
   * Shows this ground in place of the run's (a disaster's trench, from cutTrench), and the water on it: only the ground
   * mesh and water are drawn again; the run, its supports and the props' places are not touched. It stays until the
   * next call, or a run on another land. Pass the run's own terrain to put the ground back.
   */
  setGround(terrain: Terrain) { this.showGround(terrain); }

  /** Draws the ground a run is on: the flat plane, or the map's shapes. */
  private showGround(t: Terrain, again = false) {
    if (t === this.terrain && !again) return;
    this.terrain = t;
    if (this.shaped) {
      this.scene.remove(this.shaped);
      this.shaped.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mat = m.material as THREE.MeshStandardMaterial | undefined; if (mat?.userData.keep) return; mat?.map?.dispose(); mat?.dispose(); });
      this.shaped = null;
    }
    // With tunnels, the ground drawn has the cuttings cut, and a finer patch at each portal and along each cutting (tunnels3d.ts).
    const tn = t.grid ? this.tunnels : null, land = tn ? tn.drawn(t) : t, patch = tn ? portalPatches(tn, t, land) : null;
    this.land = land;
    this.plane.visible = !t.grid; this.life.ground = land; this.rare.ground = land;
    this.plane.material = (this.realOn && this.real.ground(true)) || this.groundMat;
    // Where a cutting changed the ground, it is drawn as bare rock (how far it moved, per grid point).
    const dug = tn && t.grid && land.grid ? t.grid.h.map((h, k) => h - land.grid!.h[k]) : null;
    if (t.grid) { this.shaped = buildGround(land, this.tile, skinOf(this.skin).palette, this.realOn ? this.real.ground(false) : null, this.realOn ? this.real.water() : null, patch?.skip ?? null, dug); this.scene.add(this.shaped); }
    if (patch && this.shaped) {
      const base = this.shaped.children[0] as THREE.Mesh, mesh = patch.build(base.geometry, base.material as THREE.Material, new THREE.Color(skinOf(this.skin).palette.rock));
      if (mesh) this.shaped.add(mesh);
      for (const o of this.shaped.children) if (o === base || o === mesh) o.renderOrder = GROUND_ORDER;   // drawn first, so the ghosts show through it alone
    }
  }

  private viewed: Machine[] = [];
  /**
   * Rebuilds the moving parts of the mechanisms. Call after setRun, with the physics world's machines. `keep`: only some of them
   * are gone (a disaster broke them), so the others' drawings stay as they are: making them all again took a tenth of a second.
   */
  setMachines(machines: Machine[], run: Run, keep = false) {
    this.warmWanted = true;
    const parts = (g: THREE.Object3D) => { let n = 0; g.traverse(() => { n++; }); return n; }, kept = new Map<Machine, MachineView>();
    // (One that a toy's secret has hung something on is made again without it: the secrets start afresh below.)
    if (keep) this.machineViews.forEach((v, i) => { if (machines.includes(this.viewed[i]) && v.group.parent === this.machineGroup && v.group.userData.parts === parts(v.group)) { kept.set(this.viewed[i], v); this.machineGroup.remove(v.group); } });
    // Shapes and materials shared between mechanisms (looks.ts marks them `keep`) stay for the next ones.
    this.machineGroup.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.geometry && !m.geometry.userData.keep) m.geometry.dispose();
      if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();     // its per-instance buffers
      const mats = (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as (THREE.Material & { map?: THREE.Texture | null })[];
      mats.forEach(mat => { if (mat.userData.keep) return; mat.map?.dispose(); mat.dispose(); });
    });
    this.machineGroup.clear();
    // Coaster cars take the station's paint if it has one, and a strong blue if not (the rainbow's white or yellow looks washed out on them).
    const land = this.tunnels ? this.tunnels.drawn(run.terrain) : run.terrain, ground = (x: number, z: number) => land.height(x, z);
    this.viewed = [...machines];
    this.machineViews = machines.map(m => kept.get(m) ?? buildMachineView(m, m instanceof Coaster ? run.colors[m.piece] ?? COASTER_PAINT.cars : m instanceof Trains ? run.colors[m.piece] ?? -1 : run.colorOf(m.piece), ground));
    this.machineViews.forEach((v, i) => { v.group.userData.piece = machines[i].piece; v.group.userData.parts = parts(v.group); this.machineGroup.add(v.group); });
    this.vehicles = this.machineViews.flatMap(v => v.vehicles ?? []);
    this.onMachines?.(machines, run);
    this.outline('sel'); this.outline('warn');
  }
  /** Told each time the mechanisms are drawn again (the toys' secrets decorate them). */
  onMachines: ((machines: Machine[], run: Run) => void) | null = null;

  /** Trains and coaster cars that have hit the ground hard since last asked (for disasters). */
  crashes(): Crash[] { return this.machineViews.flatMap(v => v.crashes?.() ?? []); }

  /** The mechanisms' drawings, in the order of the machines given to setMachines (the toys' secrets decorate them). */
  get machineViewList(): readonly MachineView[] { return this.machineViews; }

  /** Which piece is under this point on the screen? -1 if none. */
  pick(clientX: number, clientY: number): number {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), this.camera);
    const hit = this.ray.intersectObjects(this.glass.map(g => g.mesh), false)[0];
    const lid = this.cover ? this.ray.intersectObject(this.cover, false)[0] : undefined;
    // Rails: the nearest sample within reach of the ray (a railway is wide; a finger is not precise).
    let rail = -1, rd = Infinity;
    const o = this.ray.ray.origin, dir = this.ray.ray.direction, v = new THREE.Vector3();
    for (const h of this.railHits) {
      const t = v.subVectors(h.at, o).dot(dir);
      if (t <= 0 || t >= rd) continue;
      if (v.addScaledVector(dir, -t).lengthSq() < 1.6 * 1.6) { rd = t; rail = h.piece; }
    }
    // A mechanism's own drawing (a gumball machine's base, the jack's box, a wheel's frame) is its piece too: the track
    // inside it alone was a small target (owner, 2026-12-21: tapping the gumball machine's base did nothing).
    const toy = this.machineHit();
    const near = Math.min(hit?.distance ?? Infinity, lid?.distance ?? Infinity);
    if (toy && toy.distance < Math.min(near, rail >= 0 ? rd : Infinity)) return toy.piece;
    if (rail >= 0 && rd < near) return rail;
    if (hit && (!lid || hit.distance <= lid.distance)) return this.glass.find(g => g.mesh === hit.object)?.piece ?? -1;
    if (!lid || !this.sw) return -1;
    // A clear tube or cover: find the nearest point of the run and take its piece.
    let best = -1, bd = Infinity;
    for (let i = 0; i < this.sw.n; i++) {
      const d = lid.point.distanceToSquared(new THREE.Vector3(this.sw.P[3 * i], this.sw.P[3 * i + 1], this.sw.P[3 * i + 2]));
      if (d < bd) { bd = d; best = i; }
    }
    return best < 0 ? -1 : this.sw.piece[best];
  }

  /**
   * A forgiving pick for aiming (owner, 2026-12-25: taps on a chute kept missing): the piece under the point if it is one
   * of `allowed`, else the allowed piece whose track passes nearest the point on the screen, within `px` pixels.
   */
  pickNear(clientX: number, clientY: number, allowed: ReadonlySet<number>, px = 48): number {
    const exact = this.pick(clientX, clientY);
    if (allowed.has(exact) || !this.sw) return exact;
    const r = this.canvas.getBoundingClientRect(), v = new THREE.Vector3();
    let best = -1, bd = px * px;
    for (let i = 0; i < this.sw.n; i++) {
      const piece = this.sw.piece[i];
      if (!allowed.has(piece)) continue;
      v.set(this.sw.P[3 * i], this.sw.P[3 * i + 1], this.sw.P[3 * i + 2]).project(this.camera);
      if (v.z > 1) continue;                                          // behind the camera
      const sx = r.left + (v.x + 1) / 2 * r.width, sy = r.top + (1 - v.y) / 2 * r.height, d = (sx - clientX) ** 2 + (sy - clientY) ** 2;
      if (d < bd) { bd = d; best = piece; }
    }
    return best >= 0 ? best : exact;
  }

  /** The nearest mechanism drawing the pick ray meets (visible solid meshes only), and its piece. */
  private machineHit(): { distance: number; piece: number } | null {
    for (const h of this.ray.intersectObject(this.machineGroup, true)) {
      if (!(h.object as THREE.Mesh).isMesh) continue;
      let o: THREE.Object3D | null = h.object, shown = true, piece: unknown;
      while (o && o !== this.machineGroup) { if (!o.visible) shown = false; if (o.parent === this.machineGroup) piece = o.userData.piece; o = o.parent; }
      if (shown && typeof piece === 'number') return { distance: h.distance, piece };
    }
    return null;
  }

  /**
   * Outlines whole pieces: 'sel' for the chosen piece (or a whole line), until changed; 'warn' (red, for `secs`) for a
   * piece that would no longer fit. No pieces clears it.
   */
  mark(kind: 'sel' | 'warn', pieces: number[], secs = 2.2) {
    this.marked[kind] = pieces;
    this.outline(kind);
    if (kind === 'warn') { this.warnUntil = this.time + secs; return; }
    const lines = pieces.flatMap(ix => this.run?.centerOf(ix) ?? []).filter(l => l.length >= 6);
    this.selBox = lines.length ? new THREE.Box3() : null;
    for (const pts of lines) for (let i = 0; i < pts.length; i += 3) this.selBox!.expandByPoint(new THREE.Vector3(pts[i], pts[i + 1], pts[i + 2]));
  }
  /** Gathers what is drawn of the marked pieces for their outline. Again after the run or its mechanisms are redrawn. */
  private outline(kind: 'sel' | 'warn') {
    const want = new Set(this.marked[kind]), run = this.run, sw = this.sw;
    if (!want.size || !run || !sw) { if (this.marks[kind].on) this.marks[kind].set([]); return; }
    const things: THREE.Object3D[] = this.glass.filter(g => want.has(g.piece)).map(g => g.mesh), shapes: THREE.BufferGeometry[] = [];
    for (const v of this.machineViews) if (!v.vehicles && want.has(v.group.userData.piece as number)) things.push(v.group);     // (not a line's trains: they are all along it)
    const shape = (at: Float32Array) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(at, 3)); shapes.push(g); return g; };
    // Stations: a railway's is a shape of its own, a coaster's a stretch of the shape it shares with the supports.
    for (const lines of this.lineGroups) lines.traverse(o => {
      if (want.has(o.userData.piece as number)) things.push(o);
      for (const p of (o.userData.parts ?? []) as { piece: number; from: number; to: number }[]) {
        if (want.has(p.piece)) shape(((o as THREE.Mesh).geometry.getAttribute('position').array as Float32Array).slice(3 * p.from, 3 * p.to));
      }
    });
    // A clear tube or cover is one shape for the whole run: only these pieces' part of it.
    if (this.cover) {
      const brk = Uint8Array.from(sw.brk);
      for (let i = 1; i < sw.n; i++) if (!want.has(sw.piece[i])) brk[i] = 1;
      const cv = coverMesh({ ...sw, brk });
      if (cv.indices.length) shape(cv.positions).setIndex(new THREE.BufferAttribute(cv.indices, 1));
    }
    // Rails too are one shape for a whole line: a tube along each track stands in for them.
    const rails: { pts: ArrayLike<number>; piece: number[] }[] = run.lines.flatMap(l => (l.kind === 'rail' ? layTracks(l).tracks : []));
    for (const g of this.lineGroups) rails.push(...(g.userData.tracks ?? []));
    for (const t of rails) {
      let pts: THREE.Vector3[] = [];
      const end = () => { if (pts.length > 1) shapes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.min(300, 2 * pts.length), 0.5, 8, false)); pts = []; };
      for (let k = 0; k < t.piece.length; k++) {
        if (!want.has(t.piece[k])) { end(); continue; }
        const p = new THREE.Vector3(t.pts[3 * k], t.pts[3 * k + 1] - 0.1, t.pts[3 * k + 2]), last = pts[pts.length - 1];
        if (!last || last.distanceToSquared(p) > 0.09 || !want.has(t.piece[k + 1])) pts.push(p);
      }
      end();
    }
    this.marks[kind].set(things, shapes);
  }

  /**
   * A racer's material. Each looks like what it is made of: steel shines like a ball bearing (it reflects a soft room, its
   * color a tint over the metal), glass has the swirl, bubble glass is clear, its color only a tint. The newer materials
   * (src/core/marbles.ts) borrow the nearest of those until their own drawings come: wood, stone, cheese and mud are
   * matte, diamond, ice and slime clear.
   */
  private marbleMat(r: Racer): THREE.MeshStandardMaterial {
    const m = this.prizeLook(r, this.plainMat(r));
    m.userData.envI = m.envMapIntensity;          // its daytime shine; dimmed with the daylight (see shineByDay)
    return m;
  }

  /**
   * A marble's own reflection (its envMap) is a daytime picture, which the scene's environment intensity does not reach.
   * So it is dimmed with the daylight as the scene's is: at night a steel marble stopped shining like a daytime mirror and
   * looked clear, its color lost (owner, 2026-12-21).
   */
  private shineByDay(k: number) {
    for (const m of this.marbleMats) { const want = (m.userData.envI ?? 1) * k; if (Math.abs(m.envMapIntensity - want) > 0.005) m.envMapIntensity = want; }
  }

  /** What a prize design does on top of its picture: glow (in tunnels too), shine like metal, or let the light through. */
  private prizeLook(r: Racer, m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    const env = this.quality === 'simple' || !this.env ? this.room : this.env;
    const glow = ({ glow: 1.1, lava: 0.9, comet: 0.6, hologram: 0.45, galaxy: 0.3 } as Record<string, number>)[r.design ?? ''];
    if (glow && m.map) { m.emissive.set(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = glow; }
    if (r.design === 'gold' || r.design === 'disco') Object.assign(m, { metalness: 0.9, roughness: r.design === 'disco' ? 0.08 : 0.22, envMap: env, envMapIntensity: 1.6 });
    if (r.design === 'ghost') Object.assign(m, { transparent: true, opacity: Math.min(m.opacity, 0.45), depthWrite: false });
    return m;
  }

  private plainMat(r: Racer): THREE.MeshStandardMaterial {
    const { kind } = r, env = this.quality === 'simple' || !this.env ? this.room : this.env;
    // A design (a face, a cat, a pattern) is a picture wrapped round the ball, its color already in it (marbleTexture.ts).
    const map = hasPicture(r) ? marbleTexture(r) : null, color = map ? 0xffffff : r.color;
    if (map) {
      if (kind === 'steel') return new THREE.MeshStandardMaterial({ map, color: 0xd8dde3, roughness: 0.2, metalness: 0.75, envMap: env, envMapIntensity: 1.2 });
      const clear = ({ bubble: 0.72, diamond: 0.85, ice: 0.85, slime: 0.9 } as Record<string, number>)[kind];
      const rough = ({ wood: 0.6, stone: 0.85, cheese: 0.7, mud: 0.95, ice: 0.25 } as Record<string, number>)[kind] ?? 0.2;
      return new THREE.MeshStandardMaterial({ map, color, roughness: rough, metalness: 0.05, transparent: clear !== undefined, opacity: clear ?? 1, envMap: clear !== undefined ? env : null, envMapIntensity: kind === 'diamond' ? 2 : 1 });
    }
    // Steel: the racer's color over the metal, strong enough to name it (Black and Blue once both read as silver).
    if (kind === 'steel') return new THREE.MeshStandardMaterial({ color: new THREE.Color(color).lerp(new THREE.Color(0xc9d0d8), color === 0xffffff ? 0.55 : 0.22), roughness: 0.16, metalness: 1, envMap: env, envMapIntensity: 1.3 });
    if (kind === 'bubble' || kind === 'diamond' || kind === 'ice' || kind === 'slime') {
      const clear = { bubble: 0.7, diamond: 0.75, ice: 0.8, slime: 0.85 }[kind];
      return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: kind === 'bubble' ? 0.3 : 0.18, roughness: kind === 'ice' ? 0.25 : 0.03, metalness: 0, transparent: true, opacity: clear, envMap: env, envMapIntensity: kind === 'diamond' ? 2 : 1.2 });
    }
    const matte = { wood: 0.6, stone: 0.85, cheese: 0.7, mud: 0.95 }[kind as 'wood'];
    if (matte !== undefined) return new THREE.MeshStandardMaterial({ color, roughness: matte, metalness: 0 });
    return new THREE.MeshStandardMaterial({ color, map: this.swirl, roughness: 0.2, metalness: 0.05 });
  }

  /** Redraws the racers after the lineup changed (src/core/marbles.ts setLineup). Marbles already on the track keep their look. */
  racersChanged() { this.marbleMats = RACERS.map(r => this.marbleMat(r)); }

  /** A marble to draw: racer k's color, or any color. */
  private marbleMeshes = new Set<THREE.Mesh>();
  addMarble(racer = -1): THREE.Mesh {
    const m = new THREE.Mesh(this.marbleGeo, this.marbleMats[racer >= 0 ? racer % this.marbleMats.length : Math.floor(Math.random() * this.marbleMats.length)]);
    m.castShadow = true; this.scene.add(m); this.marbleMeshes.add(m);
    return m;
  }
  removeMarble(m: THREE.Mesh) { this.scene.remove(m); this.marbleMeshes.delete(m); }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // The piece strip hides the bottom of the screen, so center the view in what is left above it.
    const strip = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--strip')) || 0;
    this.camera.setViewOffset(w, h, 0, strip / 2, w, h);
    this.camera.updateProjectionMatrix();
    this.sky.screen(h * this.renderer.getPixelRatio(), this.camera.fov);
  }

  /**
   * Pulls back far enough to see the whole run. `extra`: more points to keep in view, x, y, z in a row (a challenge
   * level's circle, rings and trees, so the goal is on screen with the run).
   */
  frame(run: Run, smooth = false, extra: number[] = []) {
    const { centre, radius } = this.span(run, extra);
    this.focus.copy(centre);
    // Low enough to show the sky over the run, not only the ground under it (owner, 2026-12-21).
    if (smooth) { this.zoomTo(radius); this.goal = { theta: this.cam.theta, phi: 1.32 }; }
    else { this.target.copy(this.focus); this.cam.radius = radius; }
  }

  /** Where to look and how far back to stand to see the whole run (and `extra` points), without moving the camera. */
  span(run: Run, extra: number[] = []): { centre: THREE.Vector3; radius: number } {
    const P = extra.length ? [...run.swept.P, ...extra] : run.swept.P;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < P.length; i += 3) {
      x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]);
      z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]);
    }
    // The whole run in view, its top included (a start high up was off the top of the screen): aim at the middle of
    // its height (and a little of the ground under it), far enough back for the larger of its width and its height.
    const ground = Math.min(y0, run.terrain.height((x0 + x1) / 2, (z0 + z1) / 2));
    const cy = (Math.max(ground, y0 - 4) + y1) / 2, wide = Math.hypot(x1 - x0, z1 - z0), tall = y1 - Math.max(ground, y0 - 4);
    const radius = clamp(Math.max(wide, tall * 1.5) * 1.25 + 8, 16, 150);
    return { centre: new THREE.Vector3((x0 + x1) / 2, cy, (z0 + z1) / 2), radius };
  }

  /** The room the chosen piece takes in the world, or null. */
  get chosenBox() { return this.selBox; }
  /** Eases the camera to the chosen piece: centered on it and near enough that it fills a good part of the screen. */
  showSelected() {
    const b = this.selBox; if (!b) return;
    const c = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3());
    this.focus.set(c.x, c.y + size.y * 0.25 + 1, c.z);                // a little above its middle, so it sits above the bar
    this.zoomTo(clamp(Math.hypot(size.x, size.y, size.z) * 2 + 12, 16, 70));
  }

  /** How much the player has looked around (turned or moved, in pixels) and zoomed (log of the zoom), for the guide's camera steps. */
  moved = { around: 0, zoom: 0, slide: 0 };
  orbit(dx: number, dy: number) { this.moved.around += Math.hypot(dx, dy); this.goal = null; this.cam.theta -= dx * 0.006; this.cam.phi = clamp(this.cam.phi - dy * 0.005, 0.12, 1.5); }
  /**
   * Moves the camera nearer (factor below 1) or further. Given a point on the screen, it zooms toward the ground under
   * that point, so what is under the fingers stays there; otherwise toward the middle of the view.
   */
  zoom(factor: number, at?: { x: number; y: number }) {
    this.moved.zoom += Math.abs(Math.log(factor || 1));
    this.radiusGoal = null;
    const r0 = this.cam.radius, r1 = clamp(r0 * factor, 6, 160), f = r1 / r0;
    this.cam.radius = r1;
    if (!at || f === 1 || this.ride || this.rideBlend > 0) return;
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((at.x - r.left) / r.width) * 2 - 1, -((at.y - r.top) / r.height) * 2 + 1), this.camera);
    const hit = groundHit(this.camera.position, this.ray.ray.direction, this.terrain);
    if (!hit) return;
    for (const p of [this.focus, this.target]) {
      const q = zoomAbout(p, hit, f), d = Math.hypot(q.x, q.z), k = d > REACH ? REACH / d : 1;
      p.set(q.x * k, Math.max(q.y, surface(this.terrain, q.x * k, q.z * k)), q.z * k);
    }
  }
  /** Eases the camera to this distance. */
  /** Has the camera about reached where it is going (what it follows, its distance and its angle)? */
  get arrived(): boolean {
    return this.target.distanceTo(this.focus) < 0.8 && (this.radiusGoal === null || Math.abs(this.radiusGoal - this.cam.radius) < 0.12 * this.radiusGoal)
      && (!this.goal || (Math.abs(this.goal.theta - this.cam.theta) < 0.12 && Math.abs(this.goal.phi - this.cam.phi) < 0.12));
  }
  zoomTo(radius: number) { this.radiusGoal = clamp(radius, 6, 160); }
  twist(angle: number) { this.moved.around += Math.abs(angle) * 100; this.goal = null; this.cam.theta += angle; }
  /**
   * Slides the view with the fingers (or the arrows) in the screen's own plane: sideways, and up and down the screen,
   * which looks along the ground when the camera looks down and lifts or lowers the view when it looks across.
   */
  panScreen(dx: number, dy: number) {
    this.moved.around += Math.hypot(dx, dy); this.moved.slide += Math.hypot(dx, dy);
    this.goal = null;
    const k = this.cam.radius * 0.0016, e = this.camera.matrixWorld.elements;
    const rx = e[0], ry = e[1], rz = e[2], ux = e[4], uy = e[5], uz = e[6];
    this.focus.x += -rx * dx * k + ux * dy * k;
    this.focus.y = clamp(this.focus.y - ry * dx * k + uy * dy * k, -80, 160);
    this.focus.z += -rz * dx * k + uz * dy * k;
  }
  pan(dx: number, dy: number) {
    const k = this.cam.radius * 0.0016, st = Math.sin(this.cam.theta), ct = Math.cos(this.cam.theta);
    this.focus.x += -ct * dx * k - st * dy * k;
    this.focus.z += st * dx * k - ct * dy * k;
  }

  /**
   * Blends the camera, already placed for orbiting, toward the ride view by how far in it is (gliding in and out over
   * about 0.7 s). Returns the point shadows should be centered on.
   */
  private rideView(dt: number): THREE.Vector3 {
    const R = this.ride, S = this.scratch;
    if (R) {
      const dir = S.v.subVectors(R.look, R.eye).normalize();
      // Out in the open, a sudden step of the place asked for (the track's samples have a gap at every machine, the eye
      // goes from the track to the marble itself as it leaves it, another marble takes the lead) is glided across in
      // about half a second, not jumped: the step is kept as an offset that dies away. Steps of over 30 are cuts, as
      // are any in a tunnel (no gliding through the hill), and there the turn is taken at once, as before.
      const jump = this.rideBlend > 0 ? this.rideRaw.distanceTo(R.eye) : 0, open = !((R.deep ?? 0) > 0 || this.rideDeep > 0);
      const glide = open && this.rideBlend > 0 && jump <= 30;
      if (glide && jump > Math.max(1.2, 60 * dt)) this.rideOff.add(this.rideRaw).sub(R.eye);
      if (!glide) this.rideOff.set(0, 0, 0);
      if (this.rideBlend <= 0 || (!glide && jump > 4)) { this.rideDir.copy(dir); this.rideUp.copy(R.up); }
      else { this.rideDir.lerp(dir, 1 - Math.exp(-dt * 9)).normalize(); this.rideUp.lerp(R.up, 1 - Math.exp(-dt * 4)).normalize(); }
      this.rideOff.multiplyScalar(Math.exp(-dt * 6));
      this.rideRaw.copy(R.eye); this.rideEye.copy(R.eye).add(this.rideOff);
    }
    // Starting or ending in the middle of a tunnel (the marble followed changes, or is taken off), or starting far off
    // (the one followed got home): straight there, not gliding through the hill.
    if (R && this.rideBlend <= 0 && ((R.deep ?? 0) > 0 || this.camera.position.distanceToSquared(R.eye) > 900)) this.rideBlend = 1;
    if (!R && this.rideDeep > 0) this.rideBlend = 0;
    this.rideDeep = R?.deep ?? 0;
    this.rideBlend = clamp(this.rideBlend + (R ? dt : -dt) / 0.7, 0, 1);
    const b = this.rideBlend * this.rideBlend * (3 - 2 * this.rideBlend), fov = View.FOV + (View.RIDE_FOV - View.FOV) * b;
    if (this.camera.fov !== fov) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    if (b <= 0) return this.target;
    S.op.copy(this.camera.position); S.oq.copy(this.camera.quaternion);
    S.m.lookAt(this.rideEye, S.v.copy(this.rideEye).add(this.rideDir), this.rideUp);
    S.q.setFromRotationMatrix(S.m);
    this.camera.position.lerpVectors(S.op, this.rideEye, b);
    this.camera.quaternion.slerpQuaternions(S.oq, S.q, b);
    return S.v.lerpVectors(this.target, this.rideEye, b);
  }

  /** Moves the view's own animations (sky, passers-by) on by `secs` without drawing: for pictures in tools/dev/shots. */
  advance(secs: number, step = 1 / 30) {
    this.camera.getWorldDirection(this.skyLook);
    for (let t = 0; t < secs; t += step) { this.sky.update(step, this.camera.position, this.skyLook); this.life.tick(step, this.target); this.rare.tick(step, this.camera); }
  }

  /**
   * A picture of the scene from somewhere else (the coaster's ride photo), `w` by `h`; null if it cannot be made. Draws over
   * the game's own picture, so call it just before `render`, which draws that again.
   */
  snapshot(eye: readonly number[], look: readonly number[], w: number, h: number, fov = 42): HTMLCanvasElement | null {
    const cam = this.photoCam ??= new THREE.PerspectiveCamera(), c = this.renderer.domElement;
    Object.assign(cam, { fov, aspect: c.width / c.height, near: 0.1, far: this.camera.far });
    cam.position.set(eye[0], eye[1], eye[2]); cam.up.set(0, 1, 0); cam.lookAt(look[0], look[1], look[2]);
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const mark = this.marker.visible, auto = this.sun.shadow.autoUpdate;
    this.marker.visible = false;
    this.sun.shadow.autoUpdate = false;
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    try {
      this.scenery.cull(cam, this.snapD);
      this.renderer.render(this.scene, cam);
      const ch = Math.min(c.height, c.width * h / w), cw = ch * w / h;
      out.getContext('2d')?.drawImage(c, (c.width - cw) / 2, (c.height - ch) / 2, cw, ch, 0, 0, w, h);
      return out;
    } catch { return null; } finally { this.marker.visible = mark; this.sun.shadow.autoUpdate = auto; }
  }
  private photoCam: THREE.PerspectiveCamera | null = null;

  /** Lays the haze over the fog, the sky light and the sunlight (applyDay sets their colors afresh every frame); the fog's own reach comes back with k at 0. */
  private hazed: { near: number; far: number } | null = null;
  private applyHaze() {
    const H = this.haze, fog = this.scene.fog as THREE.Fog, k = H.k;
    if (k <= 0) { if (this.hazed) { fog.near = this.hazed.near; fog.far = this.hazed.far; this.hazed = null; } return; }
    this.hazed ??= { near: fog.near, far: fog.far };
    const lit = Math.max(0.12, 1 - 0.8 * this.day.night), c = this.hazeColor.copy(H.color).multiplyScalar(lit);
    fog.color.lerp(c, Math.min(1, k * 1.5));
    fog.near = this.hazed.near + (H.near - this.hazed.near) * Math.min(1, k * 1.5); fog.far = H.far + (this.hazed.far - H.far) * (1 - k) ** 3;
    this.hemi.color.lerp(H.color, 0.7 * k); this.hemi.groundColor.lerp(H.color, 0.5 * k); this.sun.color.lerp(H.color, 0.6 * k);
  }
  private hazeColor = new THREE.Color();

  render(dt: number, simClock = 0) {
    this.time += dt;
    for (const v of this.machineViews) v.update(simClock);
    this.water.update(dt, simClock, this.marbleMeshes);
    this.target.lerp(this.focus, 1 - Math.exp(-dt * 4));
    if (this.radiusGoal !== null) {
      this.cam.radius += (this.radiusGoal - this.cam.radius) * (1 - Math.exp(-dt * 2));
      if (Math.abs(this.radiusGoal - this.cam.radius) < 0.05) this.radiusGoal = null;
    }
    if (this.goal) {
      const k = 1 - Math.exp(-dt * 2.5), dth = this.goal.theta - this.cam.theta, dph = this.goal.phi - this.cam.phi;
      this.cam.theta += dth * k; this.cam.phi += dph * k;
      if (Math.abs(dth) < 0.01 && Math.abs(dph) < 0.01) this.goal = null;
    }
    const { theta, phi, radius } = this.cam, sp = Math.sin(phi), ex = this.target.x + radius * sp * Math.sin(theta), ez = this.target.z + radius * sp * Math.cos(theta);
    this.camera.position.set(ex, Math.max(this.terrain.height(ex, ez) + EYE_CLEAR, this.target.y + radius * Math.cos(phi)), ez);
    this.camera.lookAt(this.target);
    // The nearest thing drawn moves out as the camera pulls back (10 cm for a ride or a close look, up to 2 m from far
    // off). The depth buffer's precision goes with it: with 10 cm always, a far shore's water and ground are too close
    // to tell apart and the pond's outline shakes as the camera turns.
    const near = this.ride || this.rideBlend > 0 ? 0.1 : clamp(radius * 0.012, 0.1, 2);
    if (Math.abs(near - this.camera.near) > 0.02 * this.camera.near) { this.camera.near = near; this.camera.updateProjectionMatrix(); }
    // A storm darkens the sky light, the sun and the environment alike; lightning lights them up for a moment.
    const L = LIGHT[this.quality], D = this.day;
    this.applyDay(dt);
    this.hemi.intensity = L.hemi * D.hemiK * (1 - 0.65 * this.dark) + 3 * this.flash;
    this.sun.intensity = L.sun * D.sunK * (1 - 0.8 * this.dark) + 2 * this.flash;
    if (L.env) this.scene.environmentIntensity = L.env * D.envK * (1 - 0.65 * this.dark) + 0.3 * this.flash;
    this.shineByDay(Math.max(0.12, D.envK * D.envK * (1 - 0.65 * this.dark)));
    this.applyHaze();
    // At Nice and Best (tone mapped), the eye adapts to the dark: a night is shown a little brighter, so it stays easy to build in.
    this.renderer.toneMappingExposure = this.quality === 'simple' ? 1 : 1 + 0.6 * D.night;
    // The far scenery's pictures and horizon follow the light as it is now (and are made, a few a frame, once the look's files are in).
    const F = this.farLight; F.hemi.copy(this.hemi.color).multiplyScalar(this.hemi.intensity); F.bounce.copy(this.hemi.groundColor).multiplyScalar(this.hemi.intensity);
    F.sun.copy(this.sun.color).multiplyScalar(this.sun.intensity); F.env = L.env ? this.scene.environmentIntensity : 0; F.exposure = this.renderer.toneMappingExposure; F.night = D.night;
    this.far.tick(this.time > 0.5 && this.real.settled(), F, this.haze.k);
    if (this.shake > 0) { const k = this.shake; this.camera.position.x += (Math.random() - 0.5) * k; this.camera.position.y += (Math.random() - 0.5) * k; this.camera.position.z += (Math.random() - 0.5) * k; }
    const shade = this.rideView(dt);
    const sa = this.lightAt;
    // The shadow map covers a square of ground round what the camera looks at: smaller from close up (crisper shadows,
    // fewer things drawn into it), 55 each way from far off as it always was, in a few fixed sizes so it does not change
    // all through a zoom. Its middle moves only by whole shadow-map pixels, seen from the sun, so shadows' edges do not
    // crawl while the camera pans.
    const half = this.ride || this.rideBlend > 0 ? 55 : radius < 18 ? 30 : radius < 30 ? 42 : 55, sc = this.sun.shadow.camera;
    const refit = sc.right !== half;
    if (refit) { sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.updateProjectionMatrix(); }
    // Lean: the shadow map is drawn again only every other picture (the one between keeps the last map and its own
    // matching view, so still things' shadows stay exactly right and a moving thing's shadow is one picture late).
    // Measured on a base iPad, the shadow map is a fifth to a quarter of the chip's time for a picture.
    this.leanSkip = this.lean && !this.leanSkip && !refit && !!this.sun.shadow.map;
    this.sun.shadow.autoUpdate = !this.leanSkip;
    const mid = this.snapC.copy(shade), dir = this.snapD.set(sa.x, sa.y, sa.z).normalize(), texel = 2 * half / this.sun.shadow.mapSize.x;
    const right = this.snapR.set(0, 1, 0).cross(dir).normalize(), up = this.snapU.crossVectors(dir, right);
    const r = Math.round(mid.dot(right) / texel) * texel, u = Math.round(mid.dot(up) / texel) * texel, d = mid.dot(dir);
    mid.set(right.x * r + up.x * u + dir.x * d, right.y * r + up.y * u + dir.y * d, right.z * r + up.z * u + dir.z * d);
    this.sun.position.set(mid.x + sa.x, mid.y + sa.y, mid.z + sa.z);
    this.sun.target.position.copy(mid);
    this.stars.position.copy(this.camera.position);
    this.sky.update(dt, this.camera.position, this.camera.getWorldDirection(this.skyLook));
    this.real.tick();
    this.life.tick(dt, this.target, this.camera.position);
    this.rare.tick(dt, this.camera);
    if (this.marker.visible) this.marker.scale.setScalar(1 + 0.15 * Math.sin(this.time * 5));
    if (this.marked.warn.length && this.time > this.warnUntil) this.mark('warn', []);
    this.glass.sort((a, b) => b.at.distanceToSquared(this.camera.position) - a.at.distanceToSquared(this.camera.position));
    this.glass.forEach((g, i) => { g.mesh.renderOrder = i + 1; });
    if (this.cover) this.cover.renderOrder = this.glass.length + 2;
    // Marbles in a tunnel show faintly through the hill, as does the tunnel's track; not from inside (the ride view).
    const inside = !!this.ride || this.rideBlend > 0;
    this.ghosts.update(this.marbleMeshes, this.tunnels && !inside ? this.land : null);
    this.vehicleGhosts.update(this.vehicles, this.tunnels && this.tunnels.total > this.tunnels.n && !inside ? this.land : null);
    if (this.tunnelGhost) this.tunnelGhost.visible = !inside;
    if (this.tunnelLit.lining) {
      // Deep in a tunnel the eye gets used to the dark: the lining looks lighter and the daylight ahead brighter.
      const deep = (this.ride?.deep ?? 0) * this.rideBlend;
      this.tunnelLit.lining.color.setScalar(1 + TUNNEL3D.seeDark * deep);
      if (this.tunnelLit.day) this.tunnelLit.day.opacity = 0.75 + 0.25 * deep;
    }
    if (this.warmWanted) void this.warm();
    // Props: only the patches the camera sees, or whose shadows reach what it sees (scenery3d.ts `cull`).
    this.camera.updateMatrixWorld();
    this.scenery.cull(this.camera, this.snapD);
    this.renderer.render(this.scene, this.camera);
    // The chosen piece's outline glows gently; a warning blinks.
    this.marks.sel.draw(this.renderer, this.camera, 0.75 + 0.25 * Math.sin(this.time * 3.2));
    if (Math.sin(this.time * 9) > -0.4) this.marks.warn.draw(this.renderer, this.camera, 1);
  }
}
