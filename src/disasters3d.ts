/**
 * Drawing disasters (the logic is in core/disasters.ts): the meteor and its trail, the flash, the blast, smoke and crater
 * where it lands, and the debris of broken pieces. Debris is for show only: it never touches a marble. Kept cheap for an
 * iPad: one instanced mesh for every chunk, a handful of meshes for the rest, nothing that lives long.
 */
import type { P3 } from './core/rails';
import * as THREE from 'three';
import type { Run } from './core/run';
import { AFTERSHOCK, BEAVERS, Beavers, ERUPTION, ERUPTION_MORE, Eruption, TSUNAMI, TSUNAMI_MORE, Tsunami, Wildfire, Disaster, DisasterEvent, Earthquake, Flood, HAIL, Hail, METEOR, Meteor, TORNADO_MORE, TORNADO_STORM, TornadoStorm, groundAt, middleOf, pointsOf } from './core/disasters';
import type { View } from './view';
import type { Crash } from './machines3d';
import type { Terrain } from './core/terrain';
import { plastic } from './looks';
import { addWhole, bend, bit, breakApart, comeApart, cut, empty, keepWhole, leavesOf, scorch, snapped, solidsOf, spill, teeth, trackBits, type Bit, type Leaf } from './fracture3d';
import { MOST_PARTS, Wreckage, type Part } from './wreckage3d';
import { towerGeometry } from './towers';
import { CandyStormView } from './candyStorm3d';
import { CreatureView } from './creatures/view';
import { WorldViews } from './world3d';
import { Particles, Puff, funnelGeometry, funnelMaterial, furTexture, lumpy, rippleNormals, scaleTexture, softDisc, volcanoMesh } from './fx3d';

/** Once cutting has taken this long in a frame (ms), further breaks wait for the next. */
const CUT_MS = 25;
/** Rubble stays until Rebuild; past this many chunks the oldest go. */
const MAX_CHUNKS = 900;
/** The tsunami's grid: squares from the front back toward the sea, and across. */
const WAVE_U = 48, WAVE_V = 56, WAVE_BACK = 80, WAVE_WIDE = 170;
/** Wildfire: flames (unlit cones) and burnt patches on the ground. */
const MAX_FLAMES = 160, MAX_PATCHES = 60;
/** Scenery props a disaster may take out of the instanced scenery to move: each one is a draw of its own. */
const TAKE = 14;
const Y_AXIS = new THREE.Vector3(0, 1, 0), Z_AXIS = new THREE.Vector3(0, 0, 1), ONE = new THREE.Vector3(1, 1, 1);
/** Drawn-only hail: streaks in the air at once, and stones lying on the ground. */
const STREAKS = 500, MAX_ICE = 500;
/** Debris falls faster than it would on Earth, so a wreck reads quickly. */
const FALL = 18;
/** Birds a disaster can flush out of the trees at once. */
const MAX_BIRDS = 16;

/**
 * A broken piece coming down whole: a copy of its drawn meshes in a group turned about the piece's middle. It waits its
 * beat, tips and falls (or whirls round a tornado first), and when it touches the ground it settles flat, the way it
 * landed, and lies there until Rebuild. `pts` are a few of its points about the middle, to find its lowest; `axis` is its
 * longest direction, which ends up level.
 */
interface Faller {
  group: THREE.Group; pts: THREE.Vector3[]; axis: THREE.Vector3; mats: THREE.Material[]; geos?: THREE.BufferGeometry[];
  /** The broken parts it is made of (a piece's), until it is let go; gone: it was. */
  parts?: Part[]; gone?: boolean;
  phase: 'wait' | 'lift' | 'carry' | 'held' | 'fly' | 'settle' | 'rest'; wait: number;
  /** A piece the tornado carries whole and sets down upright (TornadoStorm.drop): where, and turned how far. */
  drop?: { x: number; z: number; yaw: number };
  /** Carried by something (Disaster.held): who carries it, where it was from the carrier's point when taken, and for how long so far. */
  hold?: { by: Disaster; piece: number; off: THREE.Vector3 | null; t: number };
  v: THREE.Vector3; w: THREE.Vector3; dir: THREE.Vector3;
  qFrom: THREE.Quaternion; qTo: THREE.Quaternion; pFrom: THREE.Vector3; pTo: THREE.Vector3; k: number;
  whirl: number; orbit: number; at: number;
  /** Where it stood before it fell, for the rewind on Rebuild. */
  home: { p: THREE.Vector3; q: THREE.Quaternion };
}

interface Chunk {
  p: THREE.Vector3; v: THREE.Vector3; axis: THREE.Vector3; spin: number; angle: number; size: number; life: number; landed: boolean; color: number;
  /** A tornado's: seconds left whirling up round the funnel, the radius and angle it circles at, and how long it is (a length of tube, not a lump). */
  whirl?: number; orbit?: number; at?: number; long?: number;
  /** Where it was first drawn (the part of the piece it came from), for the rewind on Rebuild. */
  from?: THREE.Vector3;
}

export class DisasterView {
  private group = new THREE.Group();
  private chunks: Chunk[] = [];
  private fallers: Faller[] = [];
  /** The beavers, drawn in parts, each part one instanced mesh: body, head, tail, teeth, eyes (two each), nose, feet (four each), stick, muzzle, ears (two each). */
  private beaverParts: THREE.InstancedMesh[] = [];
  /** Wildfire: flames burning till `until` (on the fire's clock), burnt patches, pieces charring, and the clock. */
  private flames: { p: THREE.Vector3; s: number; until: number; ph: number; c: number; from: number }[] = [];
  private patchMesh: THREE.InstancedMesh;
  private patches: THREE.Vector3[] = [];
  /** When a wildfire's burnt patch starts to spread (on the fire's clock); patches not listed are there at once. */
  private patchFrom = new Map<THREE.Vector3, number>();
  private charring: { mats: THREE.MeshStandardMaterial[]; from: THREE.Color[]; t: number; burn: number; piece: number }[] = [];
  private fireT = 0;
  /** The tsunami's water: a grid laid out from its front back toward the sea, its heights set every frame. */
  private wave: THREE.Mesh;
  private smokeT = 0;
  private bt = 0;
  /** Scenery props this disaster has taken (moved as fallers) or hidden; at most TAKE taken, each is its own draw. */
  private gone = new Set<number>();
  private taken = 0;
  private chunkMesh: THREE.InstancedMesh;
  private rock: THREE.Group;
  private trail: THREE.Mesh;
  private flash = new THREE.PointLight(0xffb060, 0, 60, 1.5);
  /** Soft smoke, dust, spray and cloud (one draw), and fire and glow (one draw): see fx3d.ts. */
  private smoke = new Particles(900, false, 34);
  private fire = new Particles(700, true, 14);
  /** The eruption's own smoke (its column and the fireball's), so the smoke of what burns below never crowds it out. */
  private plume = new Particles(420, false, 40);
  /** The funnel's two shells of turning cloud. */
  private shells: THREE.ShaderMaterial[] = [];
  private emitT = 0;
  /** The eruption: its volcano (made when it rises, kept until Rebuild), how far it has risen, the ash clock, and the bombs in flight. */
  private volcano: { mesh: THREE.Mesh; base: number; tall: number; t: number; rise: number; ash: number; top: THREE.Vector3; foot: number; sea: boolean; blown: number } | null = null;
  private bombMesh: THREE.InstancedMesh;
  private craters: THREE.Object3D[] = [];
  private shake = 0;
  /** A storm: how long the sky stays dark and how far into it we are; the bolt and how long it has shown. */
  private darkFor = 0;
  private darkT = 0;
  private flashK = 0;
  private bolt: THREE.Group | null = null;
  /** The tornado: a funnel of turning cloud (fx3d.ts), with dust and debris whirling at its foot (particles). */
  private funnel: THREE.Group;
  /** The flood's water, and the hailstones. */
  private water: THREE.Mesh;
  private hail: THREE.InstancedMesh;
  /** Hail that is only drawn: streaks falling all round the camera's view, and ice lying on the ground where stones landed. */
  private streaks: THREE.InstancedMesh;
  private streakAt: THREE.Vector3[] = [];
  private iceOnGround: THREE.InstancedMesh;
  private ice: { p: THREE.Vector3; s: number }[] = [];
  private iceMelt = -1;
  private boltT = 0;
  private sheetT = -1;
  private birdMesh: THREE.InstancedMesh;
  private birds: { p: THREE.Vector3; v: THREE.Vector3; t: number; wait: number; ph: number; s: number }[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private col = new THREE.Color();

  constructor(private view: View) {
    view.scene.add(this.group);
    this.group.add(this.candy.group, this.wreck.group);
    this.wreck.onLand = (at, hard) => this.landed(at, hard);
    this.creatures = new CreatureView({
      view, group: this.group, dust: (...a) => this.dust(...a), clod: (...a) => this.clod(...a), spark: p => this.fire.emit(p), shake: k => { this.shake = Math.max(this.shake, k); },
      flash: (x, y, z, k) => { this.flash.position.set(x, y, z); this.flash.intensity = Math.max(this.flash.intensity, k); }, ground: (x, z) => (this.run ? groundAt(this.run, x, z) : 0), water: () => this.run?.terrain.water ?? -Infinity,
    });
    this.chunkMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.6, flatShading: true }), MAX_CHUNKS);
    this.chunkMesh.count = 0; this.chunkMesh.castShadow = true; this.chunkMesh.frustumCulled = false;
    this.group.add(this.chunkMesh);

    this.group.add(this.smoke.mesh, this.fire.mesh, this.plume.mesh);
    this.bombMesh = new THREE.InstancedMesh(lumpy(1, 1, 0.3), new THREE.MeshStandardMaterial({ color: 0x2a201c, emissive: 0xff5a14, emissiveIntensity: 1.4, roughness: 0.9, flatShading: true }), ERUPTION.bombs);
    this.bombMesh.count = 0; this.bombMesh.frustumCulled = false; this.bombMesh.castShadow = true;
    this.group.add(this.bombMesh);
    // Birds flushed out of the trees when a disaster begins (see flush): a dark body and two wings each, instanced.
    const bird = new THREE.BufferGeometry();
    bird.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.16, -0.05, 0, -0.14, 0.05, 0, -0.14, 0, 0, 0.04, -0.34, 0.2, -0.04, 0, 0, -0.08, 0, 0, 0.04, 0.34, 0.2, -0.04, 0, 0, -0.08], 3));
    bird.computeVertexNormals();
    this.birdMesh = new THREE.InstancedMesh(bird, new THREE.MeshBasicMaterial({ color: 0x23211f, side: THREE.DoubleSide }), MAX_BIRDS);
    this.birdMesh.count = 0; this.birdMesh.frustumCulled = false;
    this.group.add(this.birdMesh);
    this.rainOn(0);                                                    // makes the rain and puddles now, so the warm-up prepares their shaders
    // Never drawn: a small volcano so the warm-up prepares its material's shader before one rises mid-race.
    const warm = volcanoMesh(6, 2); warm.visible = false; this.group.add(warm);
    const warmLava = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.lavaMat); warmLava.visible = false; this.group.add(warmLava);
    // The meteor: a lumpy dark rock, its front white-hot, inside a soft glow; its fiery tail and smoke trail are particles.
    this.rock = new THREE.Group();
    const stone = new THREE.Mesh(lumpy(1.1, 2, 0.28), new THREE.MeshStandardMaterial({ color: 0x3a2c25, emissive: 0xff6a1a, emissiveIntensity: 1.2, roughness: 0.95, flatShading: true }));
    const glow = new THREE.Mesh(new THREE.SphereGeometry(1.7, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.rock.add(stone, glow);
    this.trail = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1, 14, 1, true).translate(0, -0.5, 0),
      new THREE.MeshBasicMaterial({ color: 0xff7a20, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.rock.visible = this.trail.visible = false;
    this.group.add(this.rock, this.trail, this.flash);
    this.world = new WorldViews({
      view: this.view, group: this.group, smoke: this.smoke, fire: this.fire, light: this.flash,
      dust: (...a) => this.dust(...a), clod: (...a) => this.clod(...a), knock: (id, dir, wave, push) => this.knock(id, dir, wave, push), vanish: id => this.vanish(id),
      jolt: k => { this.shake = Math.max(this.shake, k); }, crack: (points, wide) => { if (this.run) this.faultLine(this.run, points, wide); },
      uncrack: () => { for (const f of this.faults) { this.group.remove(f.mesh); f.mesh.geometry.dispose(); (f.mesh.material as THREE.Material).dispose(); } this.faults = []; },
      ground: g => { this.cut = g; this.run = Object.create(this.run!, { terrain: { value: g } }) as Run; this.view.setGround(g); },
      height: (x, z) => (this.run ? groundAt(this.run, x, z) : 0), lit: () => this.light(), undo: () => (this.rew ? this.rew.t / this.rew.secs : 0),
    });

    this.funnel = new THREE.Group();
    {
      const H = TORNADO_STORM.top;
      const outer = funnelMaterial(0x7c7e83, 0x5e4f40, 0.9, 2.2), inner = funnelMaterial(0x45474c, 0x3e332a, 0.95, 3.4);
      const a = new THREE.Mesh(funnelGeometry(H, TORNADO_STORM.core * 0.55, 9), outer), b = new THREE.Mesh(funnelGeometry(H * 0.97, TORNADO_STORM.core * 0.32, 6), inner);
      a.renderOrder = 999; b.renderOrder = 998; a.frustumCulled = b.frustumCulled = false;
      this.funnel.add(b, a); this.shells.push(outer, inner);
    }
    this.funnel.visible = false;
    this.group.add(this.funnel);

    // Flood water: brown with silt, choppy (a moving ripple map), its edge fading into the ground.
    const ripples = rippleNormals().clone(); ripples.repeat.set(26, 26); ripples.needsUpdate = true;
    this.water = new THREE.Mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({
      color: 0x6c6650, transparent: true, opacity: 0.74, roughness: 0.08, metalness: 0.1, depthWrite: false,
      normalMap: ripples, normalScale: new THREE.Vector2(0.7, 0.7), alphaMap: softDisc(0.12),
    }));
    this.water.visible = false; this.water.renderOrder = 1000;
    this.group.add(this.water);
    this.hail = new THREE.InstancedMesh(lumpy(HAIL.r, 2, 0.12), new THREE.MeshStandardMaterial({ color: 0xdfeef7, roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.86 }), HAIL.most);
    this.hail.count = 0; this.hail.frustumCulled = false; this.hail.castShadow = true;
    this.group.add(this.hail);
    this.streaks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.035, 1.4, 4), new THREE.MeshBasicMaterial({ color: 0xe8f2ff, transparent: true, opacity: 0.32, depthWrite: false }), STREAKS);
    this.streaks.count = 0; this.streaks.frustumCulled = false;
    for (let i = 0; i < STREAKS; i++) this.streakAt.push(new THREE.Vector3());
    this.iceOnGround = new THREE.InstancedMesh(lumpy(1, 1, 0.15), new THREE.MeshStandardMaterial({ color: 0xeaf4fa, roughness: 0.18 }), MAX_ICE);
    this.iceOnGround.count = 0; this.iceOnGround.frustumCulled = false; this.iceOnGround.receiveShadow = true;
    this.group.add(this.streaks, this.iceOnGround);
    this.patchMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1f1b18, roughness: 1, transparent: true, alphaMap: softDisc(0.6), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }), MAX_PATCHES);
    this.patchMesh.count = 0; this.patchMesh.frustumCulled = false; this.patchMesh.receiveShadow = true;
    this.group.add(this.patchMesh);
    {
      const g = new THREE.PlaneGeometry(1, 1, WAVE_U, WAVE_V), n = g.getAttribute('position').count;
      g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 4), 4));   // with alpha: the wave's far edges melt into the sea
      const ripples = rippleNormals().clone(); ripples.repeat.set(14, 10); ripples.needsUpdate = true;
      this.wave = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.9, roughness: 0.2, metalness: 0.05, side: THREE.DoubleSide, depthWrite: false, normalMap: ripples, normalScale: new THREE.Vector2(0.8, 0.8) }));
      this.wave.visible = false; this.wave.frustumCulled = false; this.group.add(this.wave);
    }
    // Beavers: a dark brown furry coat (fur map and bump), a lighter muzzle, orange front teeth, small round ears, black
    // webbed feet and a flat, scaly, black paddle of a tail.
    const fur = furTexture(), scales = scaleTexture();
    const part = (geo: THREE.BufferGeometry, color: number, per = 1, rough = 0.8, map: THREE.Texture | null = null, bump = 0) => {
      const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color, roughness: rough, map, bumpMap: bump ? map : null, bumpScale: bump }), (BEAVERS.most + 1) * per);
      im.count = 0; im.frustumCulled = false; im.castShadow = true; this.group.add(im); this.beaverParts.push(im);
    };
    part(new THREE.SphereGeometry(1, 24, 18), 0x5b3a22, 1, 0.95, fur, 0.6);      // body
    part(new THREE.SphereGeometry(1, 20, 14), 0x63412a, 1, 0.95, fur, 0.6);      // head
    part(new THREE.CylinderGeometry(1, 1, 1, 24), 0x3a3330, 1, 0.6, scales, 1);   // tail: a flat oval paddle
    part(new THREE.BoxGeometry(1, 1, 1), 0xd27a2c, 1, 0.35);                     // teeth, orange as a real beaver's
    part(new THREE.SphereGeometry(1, 10, 8), 0x0b0908, 2, 0.1);                  // eyes
    part(new THREE.SphereGeometry(1, 10, 8), 0x1d1513, 1, 0.35);                 // nose
    part(new THREE.SphereGeometry(1, 10, 8), 0x2a2019, 4, 0.8);                  // feet
    part(new THREE.CylinderGeometry(1, 1, 1, 7), 0xa27a4c, 1, 0.9, fur, 1);      // the stick it takes home
    part(new THREE.SphereGeometry(1, 16, 12), 0x7a5a42, 1, 0.95, fur, 1);        // muzzle
    part(new THREE.SphereGeometry(1, 10, 8), 0x4a2f1c, 2, 0.95);                 // ears
  }

  /** Reacts to what the disaster just did. */
  private run: Run | null = null;
  private candy = new CandyStormView();
  /** The giant creatures (src/creatures). */
  private creatures: CreatureView;
  /** The world disasters' own drawing (world3d), and what it may use of this one's. */
  private world: WorldViews;
  /** The ground an earthquake has cut (null: the run's own), and the fault lines drawn racing across it. */
  private cut: Terrain | null = null;
  private faults: { mesh: THREE.Mesh; t: number; n: number }[] = [];
  handle(e: DisasterEvent, run: Run, d: Disaster | null = null) {
    if (e.type === 'ground') { this.cut = e.ground; this.view.setGround(e.ground); }      // a meteor's crater: the ground is cut now
    this.run = this.cut ? Object.create(run, { terrain: { value: this.cut } }) as Run : run;
    run = this.run;
    if (e.type === 'strike' ? !e.far : e.type === 'impact' || e.type === 'bomb' || (e.type === 'hailstone' && e.big)) { const q = e as P3; this.blow = new THREE.Vector3(q.x, q.y, q.z); }
    this.creatures.handle(e, d);
    if (e.type === 'world') this.world.handle(e, d);
    else if (e.type === 'break') this.breaks(run, e.piece, e.wave ?? 0, e.toward ?? -1, d);
    else if (e.type === 'dark') { this.darkFor = e.secs; this.darkT = 0; this.stormClouds(e.secs); }
    else if (e.type === 'strike') {
      this.strike(e.x, e.y, e.z, !!e.far);
      if (!e.far) {
        this.flash.position.set(e.x, e.y + 3, e.z); this.flash.intensity = 500;
        if ((e.piece ?? -1) >= 0) this.sparkAlong(run, e.piece!);
        else this.treeStrike(e.x, e.z);
      }
    }
    else if (e.type === 'rain') { this.rainFor = e.secs; this.rainT = 0; }
    else if (e.type === 'far') this.sheetT = 0;
    else if (e.type === 'funnel') this.stormClouds(TORNADO_STORM.secs + 1);
    else if (e.type === 'rise') {
      if (this.volcano) { this.group.remove(this.volcano.mesh); this.volcano.mesh.geometry.dispose(); (this.volcano.mesh.material as THREE.Material).dispose(); }
      const tall = e.y - e.base, sink = 14, mesh = volcanoMesh(tall, sink, e.foot);
      mesh.position.set(e.x, e.base - tall - 1, e.z);
      this.group.add(mesh);
      this.volcano = { mesh, base: e.base, tall, t: 0, rise: e.secs, ash: 0, top: new THREE.Vector3(e.x, e.y, e.z), foot: e.foot, sea: Number.isFinite(run.terrain.water) && e.base <= run.terrain.water + 0.01, blown: -1 };
    }
    else if (e.type === 'erupt') {
      if (this.volcano) this.volcano.ash = e.secs;
      this.shake = Math.max(this.shake, 1);
      this.flash.position.set(e.x, e.y + 4, e.z); this.flash.intensity = 600;
      this.blast(e.x, e.y, e.z, 4, 1.4);
    }
    else if (e.type === 'fireball') this.fireball(e.x, e.y, e.z);
    else if (e.type === 'bomb') {
      this.flash.position.set(e.x, e.y + 2, e.z); this.flash.intensity = Math.max(this.flash.intensity, 150);
      this.shake = Math.max(this.shake, 0.5);
      this.blast(e.x, e.y, e.z, e.r, 0.45);
      this.crater(run, e.x, e.z, e.r * 0.7);
    }
    else if (e.type === 'crack') this.faultLine(run, e.points);
    else if (e.type === 'lava') this.lavaFlow(e.pts, e.speed);
    else if (e.type === 'ashbolt') {
      // Lightning inside the ash cloud: a short jagged bolt from one part of the cloud to another, lighting it up.
      this.strike(e.x, e.y, e.z, true, new THREE.Vector3(e.x + (Math.random() - 0.5) * 14, e.y + 6 + Math.random() * 8, e.z + (Math.random() - 0.5) * 14));
      this.flash.position.set(e.x, e.y, e.z); this.flash.intensity = Math.max(this.flash.intensity, 300);
      this.flashK = Math.max(this.flashK, 0.25);
    }
    else if (e.type === 'ignite') this.ignite(run, e.piece, e.burn);
    else if (e.type === 'fire') this.fireT = 0;
    else if (e.type === 'ember') {
      // A stream of glowing embers blown across the gap, rising a little and drifting down onto the other piece.
      const n = 22;
      for (let k = 0; k < n; k++) this.later.push({ t: (k / n) * e.secs * 0.7, f: () => {
        const life = e.secs * (0.8 + Math.random() * 0.4), j = () => (Math.random() - 0.5) * 0.8;
        this.fire.emit({ p: new THREE.Vector3(e.from.x + j(), e.from.y + 1 + Math.random(), e.from.z + j()), v: new THREE.Vector3((e.to.x - e.from.x) / life + j(), (e.to.y - e.from.y - 0.5) / life + 0.4, (e.to.z - e.from.z) / life + j()),
          size: 0.1 + Math.random() * 0.06, grow: 0.02, life, alpha: 1, color: 0xffd080, end: 0xff4010, drag: 0.05 });
      } });
    }
    else if (e.type === 'timber') {
      // A gnawed tree falls toward the run.
      this.knock(e.id, new THREE.Vector3(e.dx, 0, e.dz), 0, 0.6);
      const y = run ? groundAt(run, e.x + e.dx * e.h, e.z + e.dz * e.h) : 0;
      for (let k = 0; k < 8; k++) this.dust(e.x + e.dx * e.h * (0.4 + 0.6 * Math.random()), y + 0.3, e.z + e.dz * e.h * (0.4 + 0.6 * Math.random()), 0x9a8a72, 1, 3, new THREE.Vector3((Math.random() - 0.5) * 2, 0.6, (Math.random() - 0.5) * 2), 2, 0.4, 0.9);
    }
    else if (e.type === 'chomp') {
      // Wood chips fly from the bite.
      for (let i = 0; i < 4; i++) {
        if (this.chunks.length >= MAX_CHUNKS) this.chunks.shift();
        this.chunks.push({
          p: new THREE.Vector3(e.x, e.y + 0.4, e.z), v: new THREE.Vector3((Math.random() - 0.5) * 3, 2 + Math.random() * 2, (Math.random() - 0.5) * 3),
          axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), spin: 6, angle: 0, size: 0.08 + Math.random() * 0.06,
          life: 0, landed: false, color: i % 2 ? 0xd9b07a : 0xb88a50, long: 1.8,
        });
      }
    }
    else if (e.type === 'open') {
      // The ground drops away along the line: the cut ground is drawn, dust bursts up, props over it fall in.
      this.cut = e.ground; this.run = Object.create(this.run!, { terrain: { value: e.ground } }) as Run;
      this.view.setGround(e.ground);
      this.shake = 1.4;
      for (const f of this.faults) { this.group.remove(f.mesh); f.mesh.geometry.dispose(); (f.mesh.material as THREE.Material).dispose(); }
      this.faults = [];
      const pts = e.points;
      this.faultLine(this.run!, pts, 6);                               // the dark bottom of the crack
      for (const f of this.faults) f.t = 10;
      // Dust billows up all along the crack, and clods of earth are thrown up and fall back in.
      for (let i = 1; i < pts.length; i++) for (let k = 0; k < 8; k++) {
        const u = (k + Math.random()) / 8, x = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * u, z = pts[i - 1].z + (pts[i].z - pts[i - 1].z) * u, y = groundAt(run, x, z);
        this.dust(x, y + 0.6, z, 0x9b8b74, 2 + Math.random() * 2, 7 + Math.random() * 5, new THREE.Vector3((Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3), 3.5 + Math.random() * 2, 0.75);
        if (k % 2 === 0) this.clod(x, y, z, 0x5d4a38);
      }
      for (const pr of this.view.scenery.props()) {
        let near = false;
        for (let i = 1; i < pts.length && !near; i++) {
          const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((pr.x - a.x) * dx + (pr.z - a.z) * dz) / L));
          near = Math.hypot(a.x + t * dx - pr.x, a.z + t * dz - pr.z) < e.width / 2 + pr.r * 0.5;
        }
        if (near) { if (pr.group === 'tree') this.knock(pr.id, new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5), 0, 0.2); else this.vanish(pr.id); }
      }
    }
    else if (e.type === 'quake') {
      // Dust shaken up off the ground round the run, low and slow.
      for (let i = 0; i < 30; i++) {
        const a = Math.random() * 2 * Math.PI, r = 3 + Math.random() * 22, x = this.view.target.x + Math.cos(a) * r, z = this.view.target.z + Math.sin(a) * r;
        this.dust(x, groundAt(run, x, z) + 0.4, z, 0xa8977d, 1.5, 5 + Math.random() * 3, new THREE.Vector3((Math.random() - 0.5), 0.6 + Math.random() * 0.6, (Math.random() - 0.5)), 3 + Math.random() * 2, 0.35, Math.random() * e.secs * 0.6);
      }
      // A few trees near the shaking topple, one after another.
      const near = this.view.scenery.props().filter(pr => pr.group === 'tree')
        .map(pr => ({ pr, k: Math.hypot(pr.x - this.view.target.x, pr.z - this.view.target.z) })).filter(o => o.k < 30).sort((a, b) => a.k - b.k);
      near.slice(0, 5).forEach((o, i) => { const a = Math.random() * 2 * Math.PI; this.knock(o.pr.id, new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), 1 + i * 1.5, 0.3); });
    }
    else if (e.type === 'hail') { this.iceMelt = -1; for (const p of this.streakAt) p.set(NaN, 0, 0); }
    else if (e.type === 'hailstone' && d?.kind !== 'candy') {
      // A stone that lands near the ground leaves ice there, with a few drawn ones bouncing round it, and a puff of ice dust.
      const g = groundAt(run, e.x, e.z);
      if (Math.random() < 0.5) this.dust(e.x, e.y, e.z, 0xeef5fa, 0.3, 1.2, new THREE.Vector3(0, 0.6, 0), 0.6, 0.5);
      // The ice piles up as the storm goes on: more and bigger bits left by each stone.
      const pile = d instanceof Hail ? Math.min(1, d.t / HAIL.secs) : 0, bits = 3 + Math.round(3 * pile);
      if (e.y - g < 1.2 && this.ice.length < MAX_ICE) for (let k = 0; k < bits; k++) this.ice.push({ p: new THREE.Vector3(e.x + (Math.random() - 0.5) * 1.6, g + 0.05, e.z + (Math.random() - 0.5) * 1.6), s: (0.12 + Math.random() * 0.14) * (1 + 0.6 * pile) });
      // A large one bursts: a spray of ice dust and shards.
      if (e.big) for (let k = 0; k < 10; k++) {
        const a = Math.random() * 2 * Math.PI;
        this.dust(e.x, e.y, e.z, 0xeef5fa, 0.6, 2.5, new THREE.Vector3(Math.cos(a) * 3, 1 + Math.random() * 2, Math.sin(a) * 3), 1.2, 0.6);
      }
    }
    else if (e.type === 'impact') {
      const y = groundAt(run, e.x, e.z);
      this.flash.position.set(e.x, e.y + 2, e.z); this.flash.intensity = 400;
      this.shake = 1.2;
      if (d?.kind === 'candy') this.candy.burst(e.x, e.y, e.z, y, e.r);   // a jawbreaker shatters: no crater
      else { this.blast(e.x, Math.max(y, e.y - 0.5), e.z, e.r); this.crater(run, e.x, e.z, e.r + 0.8); this.shock(e.x, y, e.z); }
      // Trees in the blast are knocked flat, away from the crater; anything small in it is gone.
      for (const pr of this.view.scenery.props()) {
        const dx = pr.x - e.x, dz = pr.z - e.z, dist = Math.hypot(dx, dz);
        if (dist > e.r * 2.2 + pr.r) continue;
        if (pr.group === 'tree') this.knock(pr.id, new THREE.Vector3(dx, 0, dz), 0, dist < e.r + 0.8 ? 3 : 1.2);
        else if (pr.group !== 'rock' || dist < e.r + 0.8) this.vanish(pr.id);
      }
    }
  }

  /**
   * A puff of smoke or dust at (x, y, z): `size` across growing to `grow`, moving at `v` and slowing, for `life` seconds,
   * at opacity `alpha`; `late` holds it back that many seconds (for dust that keeps coming while the ground shakes).
   */
  private dust(x: number, y: number, z: number, color: number, size: number, grow: number, v: THREE.Vector3, life: number, alpha: number, late = 0, more: Partial<Puff> = {}) {
    if (late > 0) { this.later.push({ t: late, f: () => this.dust(x, y, z, color, size, grow, v, life, alpha, 0, more) }); return; }
    this.smoke.emit({ p: new THREE.Vector3(x, y, z), v, size, grow, life, alpha, color, drag: 1.2, fadeIn: 0.1, ...more });
  }
  private later: { t: number; f: () => void }[] = [];

  /** A clod of earth or a stone thrown up from (x, y, z), falling back as a chunk of rubble. */
  private clod(x: number, y: number, z: number, color: number, speed = 1) {
    if (this.chunks.length >= MAX_CHUNKS) this.chunks.shift();
    this.chunks.push({
      p: new THREE.Vector3(x, y + 0.2, z), v: new THREE.Vector3((Math.random() - 0.5) * 4 * speed, (3 + Math.random() * 4) * speed, (Math.random() - 0.5) * 4 * speed),
      axis: new THREE.Vector3().randomDirection(), spin: 4 + Math.random() * 6, angle: 0, size: 0.1 + Math.random() * 0.18, life: 3, landed: false, color,
    });
  }

  /**
   * The meteor's blast: a fireball that billows up and cools to smoke, a ring of dust racing out low over the ground,
   * a column of dirt and smoke, and clods and stones thrown out.
   */
  private blast(x: number, y: number, z: number, r: number, k = 1) {
    const v = new THREE.Vector3();
    for (let i = 0; i < 46 * k; i++) {
      v.randomDirection(); v.y = Math.abs(v.y) * 1.4 + 0.2;
      this.fire.emit({ p: new THREE.Vector3(x, y + 0.6, z), v: v.clone().multiplyScalar(5 + Math.random() * 8), size: 2, grow: 4 + Math.random() * 3, life: 0.45 + Math.random() * 0.45, alpha: 0.22, color: 0xffd890, end: 0xd83a08, drag: 3.5, rise: 3, fadeIn: 0.05 });
    }
    for (let i = 0; i < 26 * k; i++) {
      v.randomDirection(); v.y = Math.abs(v.y) * 2 + 0.6;
      this.dust(x, y + 1, z, i % 3 ? 0x4a403a : 0x6d5d4c, 2.5, 8 + Math.random() * 6, v.clone().multiplyScalar(3 + Math.random() * 5), 5 + Math.random() * 3, 0.85, 0.08 + Math.random() * 0.2, { drag: 1.4, rise: 0.6 });
    }
    for (let i = 0; i < 40 * k; i++) {
      const a = (i / (40 * k)) * 2 * Math.PI + Math.random() * 0.1;
      this.dust(x + Math.cos(a) * r * 0.6, y + 0.4, z + Math.sin(a) * r * 0.6, 0xa08d74, 1.5, 4 + Math.random() * 2, new THREE.Vector3(Math.cos(a), 0.12, Math.sin(a)).multiplyScalar(14 + Math.random() * 5), 2.4 + Math.random(), 0.7, 0, { drag: 2.2 });
    }
    for (let i = 0; i < 16 * k; i++) this.clod(x + (Math.random() - 0.5) * r, y, z + (Math.random() - 0.5) * r, i % 2 ? 0x4e4036 : 0x6b6158, 1.6);
  }

  /** Lightning down a piece: the charge runs along it in sparks and a blue-white crackle, end to end, for a moment. */
  private sparkAlong(run: Run, piece: number) {
    const pts = pointsOf(run, piece);
    if (!pts.length) return;
    this.shake = Math.max(this.shake, 0.5);
    for (let i = 0; i < 36; i++) {
      const q = pts[Math.floor(Math.random() * pts.length)], late = Math.random() * 0.35;
      this.later.push({ t: late, f: () => {
        this.fire.emit({ p: new THREE.Vector3(q.x, q.y + 0.1, q.z), v: new THREE.Vector3((Math.random() - 0.5) * 4, 1 + Math.random() * 4, (Math.random() - 0.5) * 4), size: 0.1, grow: 0.04, life: 0.4 + Math.random() * 0.5, alpha: 1, color: 0xfff6d0, end: 0xff8a30, drag: 0.6 });
        if (Math.random() < 0.4) this.fire.emit({ p: new THREE.Vector3(q.x, q.y + 0.15, q.z), v: new THREE.Vector3(), size: 0.9, grow: 0.3, life: 0.12, alpha: 0.6, color: 0xdfe8ff, end: 0x9ab4ff });
      } });
    }
  }

  /**
   * Lightning into the ground: a tree near where it lands takes it (the tallest within reach); on the Meadow and in the
   * Desert it catches fire, burns for a few seconds and stands black. Elsewhere the strike just scorches the ground.
   */
  private treeStrike(x: number, z: number) {
    const tree = this.view.scenery.props().filter(pr => pr.group === 'tree' && !this.gone.has(pr.id) && Math.hypot(pr.x - x, pr.z - z) < 4 + pr.r).sort((a, b) => b.h - a.h)[0];
    const skin = this.view.skinId;
    if (!tree || !(skin === 'meadow' || skin === 'desert') || this.taken >= TAKE) return;
    const mesh = this.view.scenery.take(tree.id);
    this.gone.add(tree.id);
    if (!mesh) return;
    this.taken++;
    const mat = mesh.material as THREE.MeshStandardMaterial, was = mat.color.clone();
    const g2 = new THREE.Group(); g2.add(mesh); this.group.add(g2);
    this.addFaller(g2, [new THREE.Vector3()], new THREE.Vector3(0, 1, 0), [mat], new THREE.Vector3(1, 0, 0), 0, null, 0);
    const f = this.fallers[this.fallers.length - 1]; f.phase = 'rest'; f.geos = [mesh.geometry];
    const T = this.fireT;
    for (let i = 0; i < 3; i++) if (this.flames.length < MAX_FLAMES) this.flames.push({ p: new THREE.Vector3(tree.x + (Math.random() - 0.5) * tree.r, tree.y + tree.h * (0.35 + 0.2 * i), tree.z + (Math.random() - 0.5) * tree.r), s: tree.h * 0.35, until: T + 5 + i, ph: Math.random() * 9, c: Math.random(), from: T + 0.2 * i });
    // It chars over the burn.
    this.charring.push({ mats: [mat], from: [was], t: 0, burn: 4, piece: -1 });
    mat.vertexColors = false; mat.needsUpdate = true;
    for (let i = 0; i < 10; i++) this.dust(tree.x, tree.y + tree.h, tree.z, 0x3a3532, 1.5, 6 + Math.random() * 3, new THREE.Vector3(0.5, 2 + Math.random(), 0), 5 + Math.random() * 2, 0.55, 0.5 + i * 0.4, { drag: 0.15 });
  }

  /**
   * Rain with the lightning storm (owner, 2026-12-22): streaks falling round the camera's target while it lasts, and
   * puddles that spread on the ground near the run and dry up afterward.
   */
  private rainFor = 0;
  private rainT = 0;
  private rain: THREE.LineSegments | null = null;
  private rainAt: THREE.Vector3[] = [];
  private puddleMesh: THREE.InstancedMesh | null = null;
  private puddles: { p: THREE.Vector3; s: number; from: number }[] = [];
  private dry = -1;
  private rainOn(dt: number) {
    const N = 1400, P = 40;
    if (!this.rain) {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
      this.rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xaab4c0, transparent: true, opacity: 0.35, depthWrite: false }));
      this.rain.frustumCulled = false; this.group.add(this.rain);
      for (let i = 0; i < N; i++) this.rainAt.push(new THREE.Vector3(NaN, 0, 0));
      const disc = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
      this.puddleMesh = new THREE.InstancedMesh(disc, new THREE.MeshStandardMaterial({ color: 0x56616a, roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.45, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }), P);
      this.puddleMesh.count = 0; this.puddleMesh.frustumCulled = false; this.puddleMesh.receiveShadow = true; this.group.add(this.puddleMesh);
    }
    if (!this.rain || !this.run) return;
    const on = this.rainFor > 0 && this.rainT < this.rainFor;
    if (this.rainFor > 0) { this.rainT += dt; if (this.rainT >= this.rainFor) { this.rainFor = 0; this.dry = 0; } }
    // Heaviest in the middle of the storm, easing in and out.
    const k = on ? Math.min(1, this.rainT / 1.2, (this.rainFor - this.rainT) / 1.5) : 0;
    const pos = this.rain.geometry.getAttribute('position') as THREE.BufferAttribute, arr = pos.array as Float32Array;
    const c = this.view.target, R = 26, len = 0.9, vy = 30 * dt, wind = 0.18;
    const shown = Math.floor(this.rainAt.length * k);
    for (let i = 0; i < shown; i++) {
      const p = this.rainAt[i];
      if (!(p.x === p.x) || p.y < groundAt(this.run, p.x, p.z)) {
        const a = Math.random() * 2 * Math.PI, r = Math.sqrt(Math.random()) * R;
        p.set(c.x + Math.cos(a) * r, (p.x === p.x ? c.y + 22 : c.y - 4 + Math.random() * 26), c.z + Math.sin(a) * r);
      } else { p.y -= vy; p.x += vy * wind; }
      arr.set([p.x, p.y, p.z, p.x - len * wind, p.y + len, p.z], i * 6);
    }
    this.rain.geometry.setDrawRange(0, shown * 2); pos.needsUpdate = true;
    (this.rain.material as THREE.LineBasicMaterial).opacity = 0.35 * this.light();
    // Puddles: a few in low, flat places near the run, spreading while it rains, shrinking as they dry (20 s).
    if (on && this.puddles.length < P && Math.random() < dt * 6) {
      const sw = this.run.swept, i = Math.floor(Math.random() * sw.n), x = sw.P[3 * i] + (Math.random() - 0.5) * 14, z = sw.P[3 * i + 2] + (Math.random() - 0.5) * 14;
      const y = groundAt(this.run, x, z), flat = Math.abs(groundAt(this.run, x + 1, z) - y) + Math.abs(groundAt(this.run, x, z + 1) - y);
      if (flat < 0.12) this.puddles.push({ p: new THREE.Vector3(x, y + 0.02, z), s: 0.6 + Math.random() * 1.2, from: this.rainT });
    }
    if (this.dry >= 0) this.dry += dt;
    const shrink = this.dry < 0 ? 1 : Math.max(0, 1 - this.dry / 20);
    this.puddles.forEach((q, i) => {
      const grow = Math.min(1, (this.rainT - q.from) / 3) * shrink, r = q.s * Math.max(0.01, grow);
      this.m.compose(q.p, this.q.identity(), new THREE.Vector3(r, 1, r * 0.75)); this.puddleMesh!.setMatrixAt(i, this.m);
    });
    this.puddleMesh!.count = shrink > 0 ? this.puddles.length : 0; this.puddleMesh!.instanceMatrix.needsUpdate = true;
    if (shrink <= 0) { this.puddles = []; this.dry = -1; }
  }

  /**
   * The shock wave of a big impact: a pale ring of pressed air and dust racing out over the ground, fast, fading as it
   * goes (owner, 2026-12-22). One at a time; drawn on the ground, rising a little with it.
   */
  private shockRing: THREE.Mesh | null = null;
  private shockT = -1;
  private shock(x: number, y: number, z: number) {
    if (!this.shockRing) {
      // Soft on both edges: three rows of points, see-through at the inner and outer ones.
      const geo = new THREE.RingGeometry(0.8, 1, 72, 2).rotateX(-Math.PI / 2), pos = geo.getAttribute('position'), col: number[] = [];
      for (let i = 0; i < pos.count; i++) { const r = Math.hypot(pos.getX(i), pos.getZ(i)); col.push(1, 1, 1, r > 0.85 && r < 0.95 ? 1 : 0); }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
      this.shockRing = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xe8dcc4, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      this.shockRing.frustumCulled = false; this.group.add(this.shockRing);
    }
    this.shockRing.position.set(x, y + 0.25, z); this.shockT = 0; this.shockRing.visible = true;
  }
  private moveShock(dt: number) {
    const m = this.shockRing; if (!m || this.shockT < 0) return;
    this.shockT += dt;
    const t = this.shockT, R = 2 + 40 * (1 - Math.exp(-t * 3.2));
    m.scale.set(R, 1, R);
    (m.material as THREE.MeshBasicMaterial).opacity = 0.3 * Math.max(0, 1 - t / 0.9) * this.light();
    if (t > 0.9) { m.visible = false; this.shockT = -1; }
  }

  /** Dark storm clouds gathering low over the run for `secs`: wide soft puffs drifting slowly round. */
  private stormClouds(secs: number) {
    const c = this.view.target;
    for (let i = 0; i < 36; i++) {
      const a = Math.random() * 2 * Math.PI, r = Math.sqrt(Math.random()) * 50;
      this.smoke.emit({
        p: new THREE.Vector3(c.x + Math.cos(a) * r, c.y + 24 + Math.random() * 6, c.z + Math.sin(a) * r), v: new THREE.Vector3(0.6, 0, 0.2),
        size: 22 + Math.random() * 12, grow: 30 + Math.random() * 10, life: secs + 1.5, alpha: 0.9, color: i % 3 ? 0x5b616c : 0x454a54, fadeIn: 0.15, spin: 0.02,
        orbit: { cx: c.x, cz: c.z, w: 0.015 },
      });
    }
  }

  /**
   * How a broken piece goes (owner, 2026-12-25: every piece breaks in a realistic way, no little colorful lumps). It is cut
   * into the parts it would really break into (fracture3d.ts) and they fall with their own physics (wreckage3d.ts):
   * - struck hard (a meteor, lightning, a lava bomb), it bursts where it was struck, there and then;
   * - with its support gone, or knocked over, it comes down whole and breaks where it hits the ground;
   * - a tornado tears it apart in the air; what something carries stays whole until it is dropped.
   */
  private broke(run: Run, piece: number, wave: number, toward: number, d: Disaster | null) {
    const c = middleOf(run, piece), dir = new THREE.Vector3(), mid = new THREE.Vector3(c.x, c.y, c.z);
    if (wave > 0 && toward >= 0) { const t = middleOf(run, toward); dir.set(t.x - c.x, 0, t.z - c.z); }
    else if (d instanceof Meteor) dir.set(c.x - d.at.x, 0, c.z - d.at.z);
    if (dir.lengthSq() < 1e-4) { const a = Math.random() * 2 * Math.PI; dir.set(Math.cos(a), 0, Math.sin(a)); }
    dir.normalize();
    this.wreck.setGround(run.terrain); this.fresh = true;
    const lift = wave === 0 && d instanceof TornadoStorm ? d : null, carried = lift?.drop?.piece === piece ? lift.drop : null, held = wave === 0 && !!d?.held.has(piece);
    const blow = wave === 0 && this.blow && this.blow.distanceTo(mid) < 14 && pointsOf(run, piece).some(q => Math.hypot(q.x - this.blow!.x, q.y - this.blow!.y, q.z - this.blow!.z) < 4) ? this.blow : null;
    const direct = d instanceof Meteor && piece === d.target, burst = !!blow && !held && !lift;
    const { parts, fuel } = this.breakUp(run, piece, burst ? blow : null, direct);
    if (held || carried) {
      const f = this.carry([...parts, ...fuel], dir, lift);
      if (f && held) { f.phase = 'held'; f.hold = { by: d!, piece, off: null, t: 0 }; }
      if (f && carried) { f.drop = { x: carried.x, z: carried.z, yaw: carried.yaw }; f.whirl = 2.2; }
    } else if (lift) for (const p of [...parts, ...fuel]) this.carry([p], dir, lift);
    else {
      const side = new THREE.Vector3().crossVectors(Y_AXIS, dir);
      const go = () => {
        if (burst) for (const p of parts) {
          // Out from the blow, hardest beside it; the far end is only shaken loose.
          const out = p.obj.position.clone().sub(blow!), far = out.length(), hard = (direct ? 13 : d instanceof Meteor ? 8 : 5) / (1 + 0.5 * far);
          out.setY(Math.abs(out.y) + 0.35 * far + 0.4).normalize().multiplyScalar(hard * (0.7 + Math.random() * 0.6));
          this.wreck.free(p, out, new THREE.Vector3().randomDirection().multiplyScalar(1 + hard * (0.4 + Math.random() * 0.5)));
        } else this.wreck.together(parts, dir.clone().multiplyScalar(wave === 0 ? 1.5 : 0.6).setY(wave === 0 ? 0.8 : 0), side.clone().multiplyScalar(0.7 + Math.random() * 0.8), 2.5);
        if (fuel.length) this.wreck.together(fuel, dir.clone().multiplyScalar(1.2).setY(burst ? 3 : 0.5), side.clone().multiplyScalar(0.6), 1.5, at => this.explode(at, 1));
      };
      if (wave > 0) this.later.push({ t: wave * 0.35, f: go }); else go();
    }
    this.posts(run, piece, dir, wave, lift, burst ? blow : null);
  }

  /** Breaks waiting their turn, their mechanisms' drawings (still standing in the scene), and the time spent cutting this frame (ms). */
  private queue: { piece: number; f: () => void }[] = [];
  private over = new Map<number, THREE.Object3D[]>();
  private spent = 0;
  /**
   * Cutting a big toy up takes a good part of a frame. When many pieces break at once (a wave, an earthquake) the rest wait: they
   * stand as they were for the frame or few until it is their turn, instead of all holding up the picture together.
   */
  private breaks(run: Run, piece: number, wave: number, toward: number, d: Disaster | null) {
    const blow = this.blow, f = () => { const n = performance.now(), was = this.blow; this.blow = blow; this.broke(run, piece, wave, toward, d); this.blow = was; this.spent += performance.now() - n; };
    const own = this.view.takeMachines(piece); this.over.set(piece, own);
    if (this.spent < CUT_MS || (wave === 0 && d?.held.has(piece))) { f(); return; }
    for (const o of own) this.group.add(o);
    this.view.standing.add(piece); this.queue.push({ piece, f });
  }
  private nextBreaks(all = false) {
    if (!this.queue.length) return;
    do { const q = this.queue.shift()!; this.view.standing.delete(q.piece); q.f(); } while (this.queue.length && (all || this.spent < CUT_MS));
    this.view.setBroken(this.view.brokenAll);
  }

  /** Where something struck, for the pieces that break in the same moment (a meteor, a bolt, a lava bomb, a big hailstone). */
  private blow: THREE.Vector3 | null = null;
  private wreck = new Wreckage();
  /** Things that hit hard, and explosions, since the game last asked: for their sounds. */
  explosions = 0;
  takeKnock(): number { const k = this.wreck.knock; this.wreck.knock = 0; return k; }
  /** The pull of gravity on wreckage, as a share of Earth's. */
  set pull(k: number) { this.wreck.pull = Math.min(1.4, Math.max(0.35, k)); }

  /** Cuts a piece into its broken parts, all still where they were. `fuel`: those that go together and explode. */
  private breakUp(run: Run, piece: number, blow: THREE.Vector3 | null, direct: boolean): { parts: Part[]; fuel: Part[] } {
    const w = this.view.wreckOf(piece); w.machines = this.over.get(piece) ?? []; this.over.delete(piece);
    const room = 1 - this.wreck.parts.length / MOST_PARTS, fine = room > 0.45 ? 1 : room > 0.15 ? 0.6 : 0.25, rnd = Math.random;
    const bits: Bit[] = [], fuel: Bit[] = [], line = this.view.linePart(piece), id = run.ids[piece];
    // The track: lengths of about 2.2, with their rings and saddles.
    if (w.grid) {
      const pts = pointsOf(run, piece); let L = 0; for (let i = 1; i < pts.length; i++) L += Math.min(3, Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z));
      const cuts = trackBits(w.grid, w.from, w.to, Math.max(1, Math.min(7, Math.round((L / 2.3) * fine))), blow, rnd, !!blow && fine > 0.3);
      for (const l of w.fittings) {
        if (l.part === 'foot' || l.part === 'hub' || !cuts.length) continue;
        let u = 0, bd = Infinity;
        for (let i = w.from; i < Math.min(w.to, w.grid.sw.n); i++) { const P = w.grid.sw.P, q = (P[3 * i] - l.middle.x) ** 2 + (P[3 * i + 1] - l.middle.y) ** 2 + (P[3 * i + 2] - l.middle.z) ** 2; if (q < bd) { bd = q; u = i; } }
        addWhole((cuts.find(c => u >= c.a && u <= c.b) ?? cuts[0]).bit, l);
      }
      for (const c of cuts) { for (const s of [c.bit.solid, c.bit.clear]) for (let i = 0; i < s.col.length; i += 4) { s.col[i] *= w.paint.r; s.col[i + 1] *= w.paint.g; s.col[i + 2] *= w.paint.b; } bits.push(c.bit); }
    }
    // A toy: its soft parts whole, its fuel together, the rest by what it is made of.
    const units: THREE.Object3D[] = [];
    for (const m of w.machines) m.traverse(o => { if (o.userData.unit) units.push(o); });
    let leaves = [...w.extras, ...w.machines].flatMap(o => leavesOf(o, c => units.includes(c)));
    // What was loose inside it tumbles out one by one (the claw machine's prizes); water pours out, and a storm cloud blows away.
    for (const m of w.machines) m.traverse(o => {
      const list = o.userData.prizes as { x: number; y: number; z: number; r: number }[] | undefined;
      if (list) {
        const things = list.map(p => ({ at: o.localToWorld(new THREE.Vector3(p.x, p.y, p.z)), r: p.r })), own = things.map(() => bit('soft')), of = new Set<THREE.Object3D>(); o.traverse(c => { of.add(c); });
        leaves = leaves.flatMap(l => (of.has(l.mesh) && l.tris > 300 ? spill(l, things, own) ?? [] : [l]));
        bits.push(...own.filter(b => !empty(b)));
      }
      if (o.visible && o.userData.air && o.userData.air !== 'dust') this.burstAir(o as THREE.Mesh, o.userData.air);
    });
    for (const e of run.extras) if (e.water && e.piece === piece) this.pour(new THREE.Vector3(e.verts[0], e.verts[1], e.verts[2]), Math.hypot(e.verts[3] - e.verts[0], e.verts[5] - e.verts[2]), 40);
    for (const u of units) {
      const own = leavesOf(u); if (!own.length || !u.visible) continue;
      if (u.userData.unit === 'fuel') fuel.push(...breakApart(own, Math.max(2, Math.round(6 * fine)), rnd)); else bits.push(keepWhole(own, 'soft'));
    }
    if (leaves.length) {
      const box = new THREE.Box3(); for (const l of leaves) box.expandByPoint(l.middle.clone().addScalar(l.r)).expandByPoint(l.middle.clone().addScalar(-l.r));
      const size = box.getSize(new THREE.Vector3()).length();
      bits.push(...breakApart(leaves, Math.max(2, Math.round(Math.min(9, 2 + size * 0.7) * fine) + (direct ? 2 : 0)), rnd, blow, null, id === 'toilet' ? 'glass' : 'plastic'));
    }
    for (const m of w.machines) { m.removeFromParent(); this.wreck.own(m); }
    // A railway or a coaster: its deck in two or three panels, breaking at the joints, their steel rails bent; some ties work loose, and the gravel pours off.
    if (line) {
      const l = run.lines.find(q => q.piece.includes(piece))!, pts: THREE.Vector3[] = [];
      l.piece.forEach((p, k) => { if (p === piece) pts.push(new THREE.Vector3(l.center[3 * k], l.center[3 * k + 1], l.center[3 * k + 2])); });
      const all = leavesOf(line.deck, o => !!o.userData.gravel), ties = all.filter(q => q.copies > 2 && (q.mesh.material as THREE.MeshStandardMaterial).map), loose = new Set(ties.filter(() => rnd() < 0.22 * fine).slice(0, 5));
      for (const t of loose) bits.push(keepWhole([t], 'wood'));
      const n = Math.max(1, Math.min(5, Math.round((pts.length > 1 ? pts.reduce((s, p, i) => s + (i ? Math.min(2, p.distanceTo(pts[i - 1])) : 0), 0) : 2) / 2.4 * fine) + (blow ? 1 : 0)));
      const seeds = Array.from({ length: n }, (_, k) => pts[Math.min(pts.length - 1, Math.floor(pts.length * (k + 0.3 + rnd() * 0.4) / n))].clone());
      const panels = breakApart(all.filter(q => !loose.has(q)), n, rnd, null, seeds, 'metal');
      panels.forEach(b => {
        let best = seeds[0]; const at = new THREE.Vector3(b.solid.pos[0] ?? seeds[0].x, b.solid.pos[1] ?? seeds[0].y, b.solid.pos[2] ?? seeds[0].z);
        for (const q of seeds) if (q.distanceToSquared(at) < best.distanceToSquared(at)) best = q;
        const i = pts.findIndex(p => p.distanceToSquared(best) < 1e-6), a = pts[Math.max(0, i - 1)], z = pts[Math.min(pts.length - 1, i + 1)], axis = z.clone().sub(a);
        if (axis.lengthSq() > 1e-6) bend(b, best, axis.normalize(), new THREE.Vector3((rnd() - 0.5) * 0.8, rnd() < 0.7 ? -1 : 0.6, (rnd() - 0.5) * 0.8), 0.03 + rnd() * 0.07);
      });
      bits.push(...panels);
      for (const p of line.piers) this.piers.push({ o: p, piece });
      if (l.kind === 'rail') for (let k = 0; k < 16; k++) {
        const p = pts[Math.floor(rnd() * pts.length)], g = 0x70 + Math.floor(rnd() * 0x30);
        this.clod(p.x + (rnd() - 0.5) * 0.8, p.y - 0.4, p.z + (rnd() - 0.5) * 0.8, (g << 16) | (g << 8) | (g - 6), 0.3);
        this.chunks[this.chunks.length - 1].size = 0.05 + rnd() * 0.07;
      }
      this.wreck.own(line.deck);
    }
    if (blow) for (const b of [...bits, ...fuel]) scorch(b, blow, direct ? 3.2 : 1.5);
    const make = (list: Bit[]) => list.map(b => this.wreck.make(b)).filter(p => !!p);
    const boom = make(fuel); for (const p of boom) p.fuel = true;
    return { parts: make(bits), fuel: boom };
  }
  /** Something broke since the last frame: the wreckage's own copy of the standing track is out of date. */
  private fresh = false;
  private freshIn = 0;
  /** A disaster is starting: gets the wreckage's world ready now, not in the frame the first piece breaks. */
  prepare(run: Run) { this.wreck.setGround(this.cut ?? run.terrain); this.wreck.prepare(run.swept, this.view.brokenNow); }
  private piers: { o: THREE.Object3D; piece: number }[] = [];

  /** Water spilling out of a broken bowl, bath or well, over a circle `r` about `at`: drops and spray falling, and a splash where they land. */
  private pour(at: THREE.Vector3, r: number, n: number) {
    const g = this.run ? groundAt(this.run, at.x, at.z) : 0, rnd = Math.random;
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * r, x = at.x + Math.cos(a) * d, z = at.z + Math.sin(a) * d;
      this.dust(x, at.y - rnd() * 0.3, z, i % 3 ? 0x8fd0f2 : 0xe8f7ff, 0.28, 0.35 + rnd() * 0.3, new THREE.Vector3(Math.cos(a) * (0.5 + rnd() * 1.6), 0.6 + rnd() * 1.4, Math.sin(a) * (0.5 + rnd() * 1.6)), Math.max(0.5, Math.sqrt(Math.max(0.3, at.y - g) / 7)), 0.75, 0, { rise: -14 });
    }
    this.later.push({ t: Math.sqrt(Math.max(0.3, at.y - g) / 8), f: () => { for (let i = 0; i < n / 3; i++) { const a = rnd() * 6.283; this.dust(at.x + Math.cos(a) * r, g + 0.15, at.z + Math.sin(a) * r, 0xdff2fb, 0.4, 1.3, new THREE.Vector3(Math.cos(a) * 1.6, 1.6, Math.sin(a) * 1.6), 0.8, 0.45, 0, { rise: -3 }); } } });
  }
  private burstAir(o: THREE.Mesh, kind: string) {
    const box = new THREE.Box3().setFromObject(o), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()), rnd = Math.random;
    if (kind === 'water') { this.pour(c, Math.min(s.x, s.z) / 2, 18 + Math.round(6 * Math.max(s.x, s.z))); return; }
    for (let i = 0; i < 34; i++) this.dust(c.x + (rnd() - 0.5) * s.x * 0.8, c.y + (rnd() - 0.5) * s.y * 0.6, c.z + (rnd() - 0.5) * s.z * 0.8, i % 2 ? 0x5d6470 : 0x7a818c, 2.2, 3.5 + rnd() * 2, new THREE.Vector3((rnd() - 0.5) * 2.5, (rnd() - 0.3) * 0.8, (rnd() - 0.5) * 2.5), 2 + rnd() * 2, 0.6);
  }

  /** Broken parts that something carries, or a tornado whirls up, as one. */
  private carry(parts: Part[], dir: THREE.Vector3, lift: TornadoStorm | null): Faller | null {
    if (!parts.length) return null;
    const mid = new THREE.Vector3(), group = new THREE.Group(), pts: THREE.Vector3[] = [];
    for (const p of parts) mid.addScaledVector(p.obj.position, 1 / parts.length);
    group.position.copy(mid); this.group.add(group); group.updateMatrixWorld(true);
    for (const p of parts) { group.attach(p.obj); for (let i = 0; i < p.hull.length; i += 12) pts.push(new THREE.Vector3(p.hull[i], p.hull[i + 1], p.hull[i + 2]).add(p.obj.position)); }
    this.addFaller(group, pts, new THREE.Vector3(1, 0, 0), [], dir, 0, lift, 1.5);
    const f = this.fallers[this.fallers.length - 1]; f.parts = parts; return f;
  }
  /** Lets go of what was carried: it falls by the wreckage's physics, and breaks where it lands. */
  private letGo(f: Faller) {
    const parts = f.parts!; f.parts = undefined; f.gone = true;
    this.wreck.together(parts, f.v, f.w, 2.5, parts.some(p => p.fuel) ? at => this.explode(at, 1) : undefined);
    this.group.remove(f.group);
  }

  /**
   * A piece's posts snap: a ragged stump stays in the ground (unless the ground went) and the rest topples, in one length
   * or two; a tower comes apart in sections. A railway's or a coaster's piers go the same way.
   */
  private posts(run: Run, piece: number, dir: THREE.Vector3, wave: number, lift: TornadoStorm | null, blow: THREE.Vector3 | null) {
    const rnd = Math.random, fits = this.view.wreckOf(piece).fittings.filter(l => l.part === 'foot' || l.part === 'hub'), cream = new THREE.Color(0xf4f1e8), room = this.wreck.parts.length < 0.55 * MOST_PARTS;
    const drop = (list: Part[], stump: boolean, h: number) => {
      list.sort((a, b) => a.obj.position.y - b.obj.position.y);
      list.forEach((p, k) => {
        if (stump && k === 0) { p.obj.rotation.set((rnd() - 0.5) * 0.14, 0, (rnd() - 0.5) * 0.14); return; }
        if (lift) { this.carry([p], dir, lift); return; }
        const tip = 0.5 + rnd() * 0.7, v = dir.clone().multiplyScalar(0.4 + (k / list.length) * tip * Math.min(3, h * 0.3)).setY(0);
        if (blow) { const out = p.obj.position.clone().sub(blow), far = out.length(); v.addScaledVector(out.normalize(), 7 / (1 + far * 0.6)); }
        const go = () => this.wreck.free(p, v, new THREE.Vector3().crossVectors(Y_AXIS, dir).multiplyScalar(tip).add(new THREE.Vector3((rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5)));
        if (wave > 0) this.later.push({ t: wave * 0.35 + rnd() * 0.15, f: go }); else go();
      });
    };
    const make = (list: Bit[]) => list.filter(b => !empty(b)).map(b => this.wreck.make(b)).filter(p => !!p);
    const near = (bits: Bit[], ys: number[], l: Leaf) => { let k = 0; ys.forEach((y, i) => { if (Math.abs(y - l.middle.y) < Math.abs(ys[k] - l.middle.y)) k = i; }); addWhole(bits[k], l); };
    for (const post of this.view.postsOf(piece)) {
      const y0 = post.y - post.h / 2, y1 = post.y + post.h / 2, plan = post.plan, wide = plan?.kind === 'tower' ? plan.tower.half + 0.5 : 0.3;
      const firm = Math.abs(groundAt(run, post.x, post.z) - y0) < 0.35, stump = firm && !lift && room && rnd() < 0.7;
      const own = fits.filter(l => Math.abs(l.middle.x - post.x) < wide && Math.abs(l.middle.z - post.z) < wide);
      if (plan?.kind === 'tower') {
        const geo = towerGeometry(plan.tower, post), m = new THREE.Mesh(geo, plastic(0xf4f1e8)); m.position.set(post.x, post.y, post.z); m.castShadow = true;
        const n = room ? Math.min(4, Math.max(2, Math.round(post.h / 6))) : 2, ys = Array.from({ length: n }, (_, k) => y0 + post.h * (k + 0.35 + rnd() * 0.3) / n), bits = ys.map(() => bit('plastic'));
        // Lean the cuts a little, so the sections do not part along level lines.
        cut(leavesOf(m)[0], ys.map(y => new THREE.Vector3(post.x + (rnd() - 0.5) * 0.5, y, post.z + (rnd() - 0.5) * 0.5)), bits, 0.02);
        for (const l of own) near(bits, ys, l);
        geo.dispose(); drop(make(bits), stump, post.h); continue;
      }
      const r = 0.08 * (plan?.thick ?? 1), at = [y0]; let ragged: (number[] | null)[] = [null];
      if (post.h > 0.7 && room) { at.push(y0 + post.h * (stump ? 0.12 + rnd() * 0.3 : 0.3 + rnd() * 0.4)); ragged.push(teeth(rnd)); if (post.h > 5 && rnd() < 0.6) { at.push(at[1] + (y1 - at[1]) * (0.35 + rnd() * 0.3)); ragged.push(teeth(rnd)); } }
      at.push(y1); ragged.push(null);
      const bits = at.slice(1).map((y, k) => snapped(post.x, post.z, at[k], y, r, cream, ragged[k], ragged[k + 1]));
      for (const l of own) addWhole(bits[0], l);
      drop(make(bits), stump && bits.length > 1, post.h);
    }
    for (const { o } of this.piers) {
      const own = leavesOf(o); if (!own.length) continue;
      const box = new THREE.Box3(); for (const l of own) { l.mesh.geometry.computeBoundingBox(); box.union(l.mesh.geometry.boundingBox!.clone().applyMatrix4(l.at)); }
      const h = box.max.y - box.min.y, c = box.getCenter(new THREE.Vector3()), firm = Math.abs(groundAt(run, c.x, c.z) - box.min.y) < 0.5, n = h > 1 && room ? (h > 7 ? 3 : 2) : 1;
      const ys = Array.from({ length: n }, (_, k) => box.min.y + h * (k + 0.3 + rnd() * 0.4) / n), bits = ys.map(() => bit('plastic')), seeds = ys.map(y => new THREE.Vector3(c.x + (rnd() - 0.5) * 0.3, y, c.z + (rnd() - 0.5) * 0.3));
      for (const l of own) if (l.r > 0.6 && n > 1) cut(l, seeds, bits, 0.12); else near(bits, ys, l);
      this.wreck.own(o); drop(make(bits), firm && !lift && n > 1 && rnd() < 0.7, h);
    }
    this.piers = [];
  }

  /**
   * A train or a coaster's car has run off a broken line and hit the ground (owner, 2026-12-25: a falling train crashes and
   * explodes, for fun): an engine's boiler blows up and it comes apart into its boiler, cab, chimney and wheels; a wagon
   * splinters into its planks. A coaster's car has riders, so it lands whole, in sparks and dust.
   */
  private crash(c: Crash) {
    const at = new THREE.Vector3(c.at.x, c.at.y, c.at.z), rnd = Math.random, v = new THREE.Vector3(c.v.x, c.v.y, c.v.z);
    this.wreck.knock = Math.max(this.wreck.knock, 10);
    for (let i = 0; i < 14; i++) { const a = rnd() * 6.283; this.dust(at.x + Math.cos(a) * 0.6, at.y, at.z + Math.sin(a) * 0.6, 0x9a8a72, 0.9, 3 + rnd() * 1.5, new THREE.Vector3(Math.cos(a) * 3, 0.8 + rnd(), Math.sin(a) * 3), 1.4 + rnd(), 0.45); }
    if (c.kind !== 'wagon') for (let i = 0; i < 24; i++) { const a = rnd() * 6.283, s = 3 + rnd() * 6; this.fire.emit({ p: at.clone(), v: new THREE.Vector3(Math.cos(a) * s, 2 + rnd() * 6, Math.sin(a) * s), size: 0.16, grow: 0, life: 0.5 + rnd() * 0.5, alpha: 1, color: 0xffe0a0, end: 0xff7010, rise: -16 }); }
    if (c.kind === 'car' || !this.run) return;
    this.wreck.setGround(this.run.terrain);
    const o = c.obj; o.position.copy(at); o.quaternion.set(c.at.q.x, c.at.q.y, c.at.q.z, c.at.q.w); o.visible = true;
    const back = new THREE.Matrix4().compose(at, o.quaternion, ONE).invert(), wagon = c.kind === 'wagon', dark = new THREE.Color(0.72, 0.68, 0.64);
    // Wood's grain is a picture that darkens its color: without the picture, the color itself is darker.
    const solids = leavesOf(o).flatMap(l => solidsOf((l.mesh.material as THREE.MeshStandardMaterial).map ? { ...l, tint: dark } : l)), planks = new Set(solids.filter(l => l.tint));
    const bits = wagon ? comeApart(solids, 0.12, 0.8, rnd, l => (planks.has(l) ? 'wood' : 'metal')) : comeApart(solids, 0.13, 0.42, rnd, () => 'metal');
    for (const l of solids) l.mesh.geometry.dispose();
    o.visible = false;
    if (!wagon) for (const b of bits) scorch(b, at.clone().add(new THREE.Vector3(0, 0.5, 0)), 0.9);
    v.y = 0; if (v.length() > 6) v.setLength(6);
    for (const b of bits) {
      const p = this.wreck.make(b); if (!p) continue;
      const m = back.clone().multiply(new THREE.Matrix4().makeTranslation(p.home.p));       // where it is on the vehicle
      p.homeNow = () => { const h = c.home(), q = new THREE.Quaternion(h.q.x, h.q.y, h.q.z, h.q.w), w = new THREE.Matrix4().compose(new THREE.Vector3(h.x, h.y, h.z), q, ONE).multiply(m), out = { p: new THREE.Vector3(), q: new THREE.Quaternion() }; w.decompose(out.p, out.q, new THREE.Vector3()); return out; };
      const out = p.home.p.clone().sub(at); out.y = Math.abs(out.y) + 0.3; out.setLength(wagon ? 3 + rnd() * 3 : 1.5 + rnd() * 2);
      this.wreck.free(p, out.addScaledVector(v, 0.5 + rnd() * 0.3), new THREE.Vector3().randomDirection().multiplyScalar(3 + rnd() * 6));
    }
    if (!wagon) this.explode(at, 1);
  }

  /** Something with fuel or a boiler blows up at `at` (`k`: how big): a fireball, smoke, the parts round it thrown out. */
  private explode(at: THREE.Vector3, k: number) {
    const y = this.run ? Math.max(at.y, groundAt(this.run, at.x, at.z)) : at.y;
    this.explosions++;
    this.blast(at.x, y, at.z, 1.6 * k, 0.55 * k);
    this.flash.position.set(at.x, y + 2, at.z); this.flash.intensity = Math.max(this.flash.intensity, 320 * k);
    this.shake = Math.max(this.shake, 0.7 * k);
    this.wreck.blast(new THREE.Vector3(at.x, y - 0.3, at.z), 5 * k, 11 * k);
    // It burns on a while.
    for (let i = 0; i < 26; i++) this.later.push({ t: 0.4 + i * 0.16, f: () => {
      const x = at.x + (Math.random() - 0.5) * 1.2, z = at.z + (Math.random() - 0.5) * 1.2, die = 1 - i / 30;
      this.fire.emit({ p: new THREE.Vector3(x, y + 0.2, z), v: new THREE.Vector3((Math.random() - 0.5) * 0.5, 1.8, (Math.random() - 0.5) * 0.5), size: 1.1 * die * k, grow: 0.3, life: 0.6, alpha: 0.7, color: 0xffc060, end: 0xc02808, fadeIn: 0.15 });
      this.dust(x, y + 0.8, z, 0x33302e, 0.8, 4 * k, new THREE.Vector3(0.4, 2 + Math.random(), 0), 3.5, 0.55 * die);
    } });
  }

  /** A hard landing: a puff of dust off the ground (a splash off water). */
  private landed(at: THREE.Vector3, hard: number) {
    if (hard < 5 || !this.run) return;
    const g = groundAt(this.run, at.x, at.z), wet = at.y < this.run.terrain.water + 0.4, n = Math.min(5, 1 + Math.floor(hard / 4));
    if (at.y > Math.max(g, wet ? this.run.terrain.water : -Infinity) + 1.5) return;
    for (let i = 0; i < n; i++) { const a = Math.random() * 2 * Math.PI; this.dust(at.x + Math.cos(a) * 0.5, Math.max(g, wet ? this.run.terrain.water : -Infinity) + 0.2, at.z + Math.sin(a) * 0.5, wet ? 0xe6f2f6 : 0x9a8a72, 0.7, 2 + Math.random() * 1.5, new THREE.Vector3(Math.cos(a) * 1.8, wet ? 2.5 : 0.6, Math.sin(a) * 1.8), 1.3 + Math.random() * 0.7, 0.4); }
  }

  /** The fault line racing out across the ground from the middle: a dark jagged ribbon that grows for half a second. */
  private faultLine(run: Run, pts: { x: number; z: number }[], wide = 1) {
    // Walk the line from the middle out to both ends, in small steps, zigzagging a little, as a strip of triangles.
    const mid = Math.floor(pts.length / 2), halves = [pts.slice(0, mid + 1).reverse(), pts.slice(mid)];
    for (const half of halves) {
      const pos: number[] = [];
      for (let i = 1; i < half.length; i++) {
        const a = half[i - 1], b = half[i], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.round(L / 0.6)), ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
        for (let k = 0; k < n; k++) {
          const u = k / n, x = a.x + (b.x - a.x) * u + -uz * (Math.random() - 0.5) * 0.5, z = a.z + (b.z - a.z) * u + ux * (Math.random() - 0.5) * 0.5;
          const w = (0.12 + Math.random() * 0.2) * wide, y = groundAt(run, x, z) + 0.04;
          pos.push(x - uz * w, y, z + ux * w, x + uz * w, y, z - ux * w);
        }
      }
      const idx: number[] = [];
      for (let i = 0; i + 3 < pos.length / 3; i += 2) idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.setDrawRange(0, 0);
      const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x1e1410, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 }));
      this.group.add(mesh); this.faults.push({ mesh, t: 0, n: idx.length });
    }
    this.shake = Math.max(this.shake, 0.6);
  }

  /**
   * Takes a scenery prop out to move it as a faller: knocked over toward `dir` after `wave` beats, or (with `lift`)
   * whirled up a tornado. Past TAKE taken, the prop just goes.
   */
  private knock(id: number, dir: THREE.Vector3, wave: number, push: number, lift: TornadoStorm | null = null) {
    if (this.gone.has(id)) return;
    this.gone.add(id);
    if (this.taken >= TAKE) { this.view.scenery.hide(id); return; }
    const mesh = this.view.scenery.take(id);
    if (!mesh) return;
    this.taken++;
    mesh.updateMatrixWorld(true);
    const pos = mesh.geometry.getAttribute('position'), all: THREE.Vector3[] = [], step = Math.max(1, Math.floor(pos.count / 60));
    for (let i = 0; i < pos.count; i += step) all.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
    const mid = new THREE.Box3().setFromPoints(all).getCenter(new THREE.Vector3()), group = new THREE.Group();
    group.position.copy(mid); mesh.position.sub(mid); group.add(mesh);
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
    this.addFaller(group, all.map(p => p.sub(mid)), new THREE.Vector3(0, 1, 0), [mesh.material as THREE.Material], dir.normalize(), wave, lift, push);
    this.fallers[this.fallers.length - 1].geos = [mesh.geometry];
  }

  /** A scenery prop is simply gone (blown away, eaten, burnt), with a puff of dust where it stood. */
  private vanish(id: number) {
    if (this.gone.has(id)) return;
    this.gone.add(id); this.view.scenery.hide(id);
  }

  /** Each frame of a tornado: what its core passes over is taken up (trees and props) or blown away (the rest). */
  private sweepScenery(d: TornadoStorm) {
    if (d.done || d.level < 0.5) return;
    const b = d.base, reach = TORNADO_STORM.core * 1.3;
    for (const pr of this.view.scenery.props()) {
      if (Math.abs(pr.x - b.x) > reach + pr.r || Math.abs(pr.z - b.z) > reach + pr.r || Math.hypot(pr.x - b.x, pr.z - b.z) > reach + pr.r) continue;
      if (pr.group === 'rock' && pr.h > 1.5) continue;
      if (pr.group === 'tree' || pr.group === 'other') this.knock(pr.id, new THREE.Vector3(pr.x - b.x, 0, pr.z - b.z), 0, 1, d);
      else this.vanish(pr.id);
    }
  }

  /** Each frame of a flood: trees and props the water reaches over halfway tip over; small things under it wash away. */
  private floodScenery(d: Flood) {
    const top = d.surface;
    for (const pr of this.view.scenery.props()) {
      if (pr.y + Math.min(pr.h * 0.5, 1.5) > top) continue;
      if (pr.group === 'tree') this.knock(pr.id, new THREE.Vector3(pr.x - d.centre.x, 0, pr.z - d.centre.z), 0, 0.3);
      else if (pr.group !== 'rock') this.vanish(pr.id);
    }
  }

  private addFaller(group: THREE.Group, pts: THREE.Vector3[], axis: THREE.Vector3, mats: THREE.Material[], dir: THREE.Vector3, wave: number, lift: TornadoStorm | null, push: number) {
    this.group.add(group);
    const up = new THREE.Vector3(0, 1, 0), b = lift?.base;
    this.fallers.push({
      group, pts, axis, mats, phase: lift ? 'lift' : 'wait', wait: wave * 0.35,
      v: dir.clone().multiplyScalar(push).setY(wave === 0 ? 1.5 : 0.3), w: new THREE.Vector3().crossVectors(up, dir).multiplyScalar(1.4 + Math.random() * 1.2 + (wave === 0 ? 1 : 0)),
      dir: dir.clone(), qFrom: new THREE.Quaternion(), qTo: new THREE.Quaternion(), pFrom: new THREE.Vector3(), pTo: new THREE.Vector3(), k: 0,
      home: { p: group.position.clone(), q: group.quaternion.clone() },
      whirl: 2.5 + Math.random() * 2, orbit: b ? Math.hypot(group.position.x - b.x, group.position.z - b.z) : 0, at: b ? Math.atan2(group.position.z - b.z, group.position.x - b.x) : 0,
    });
  }

  /**
   * A piece catches: flames all along it and on the grass under it, a burnt patch, and it starts to char. Trees nearby
   * burn black. The fire runs along the piece from the end nearest what is already burning (from the middle for the
   * first spark), each flame starting small and taking hold, so it sweeps in instead of appearing all at once.
   */
  private ignite(run: Run, piece: number, burn: number) {
    const pts = pointsOf(run, piece), step = Math.max(1, Math.floor(pts.length / 10)), T = this.fireT, sweep = Math.min(1.6, burn * 0.6);
    let o = Math.floor(pts.length / 2), best = Infinity;
    for (const f of this.flames) pts.forEach((q, i) => { const d = (q.x - f.p.x) ** 2 + (q.z - f.p.z) ** 2; if (d < best) { best = d; o = i; } });
    const span = Math.max(1, o, pts.length - 1 - o);
    for (let i = 0; i < pts.length; i += step) {
      const q = pts[i], g = groundAt(run, q.x, q.z), from = T + (Math.abs(i - o) / span) * sweep;
      if (this.flames.length < MAX_FLAMES) this.flames.push({ p: new THREE.Vector3(q.x, q.y - 0.4, q.z), s: 0.5 + Math.random() * 0.4, until: from + burn + 0.1, ph: Math.random() * 9, c: Math.random(), from });
      if (i % (2 * step) === 0) {
        if (this.flames.length < MAX_FLAMES) this.flames.push({ p: new THREE.Vector3(q.x + (Math.random() - 0.5) * 1.5, g, q.z + (Math.random() - 0.5) * 1.5), s: 0.8 + Math.random() * 0.6, until: from + burn + 2 + Math.random() * 2, ph: Math.random() * 9, c: Math.random(), from: from + 0.2 });
        if (this.patches.length < MAX_PATCHES) { const pa = new THREE.Vector3(q.x, g + 0.03, q.z); this.patches.push(pa); this.patchFrom.set(pa, from); }
      }
      for (const pr of this.view.scenery.props()) {
        if (this.gone.has(pr.id) || Math.hypot(pr.x - q.x, pr.z - q.z) > 3 + pr.r) continue;
        if (pr.group === 'tree' && this.taken < TAKE) {
          // A burnt tree: taken out, turned black, left standing where it was.
          const mesh = this.view.scenery.take(pr.id);
          this.gone.add(pr.id);
          if (!mesh) continue;
          this.taken++;
          const mat = (mesh.material as THREE.MeshStandardMaterial); mat.color.setHex(0x2a2522); mat.vertexColors = false; mat.needsUpdate = true;
          const g2 = new THREE.Group(); g2.add(mesh); this.group.add(g2);
          this.addFaller(g2, [new THREE.Vector3()], new THREE.Vector3(0, 1, 0), [mat], new THREE.Vector3(1, 0, 0), 0, null, 0);
          const f = this.fallers[this.fallers.length - 1]; f.phase = 'rest'; f.geos = [mesh.geometry];
          if (this.flames.length < MAX_FLAMES) this.flames.push({ p: new THREE.Vector3(pr.x, pr.y + pr.h * 0.4, pr.z), s: pr.h * 0.5, until: T + 3.5, ph: Math.random() * 9, c: Math.random(), from: T + 0.8 });
        } else if (pr.group !== 'rock') this.vanish(pr.id);
      }
    }
    // A mesh in one of the looks kit's shared materials gets its own copy to char, so other pieces keep their color.
    const mats = this.view.meshesOf(piece).map(m => {
      let mat = m.material as THREE.MeshStandardMaterial;
      if (mat.userData.keep) { mat = mat.clone(); mat.userData = {}; m.material = mat; }
      return mat;
    });
    this.charring.push({ mats, from: mats.map(m => m.color.clone()), t: 0, burn, piece });
  }

  /** The fire's flames flicker, smoke rises from what burns, pieces char. */
  private burnOn(dt: number, d: Disaster | null) {
    this.fireT += dt;
    const T = this.fireT, v = new THREE.Vector3(), sc = new THREE.Vector3(), q = new THREE.Quaternion(), dark = new THREE.Color(0x1d1a18);
    this.flames = this.flames.filter(f => f.until > T);
    // Each flame is a spot that keeps throwing up tongues of fire: puffs that rise fast, shrink and cool from yellow-white
    // to deep red, with a spark now and then. Fewer per flame when many burn, so the pool is not overrun.
    const per = Math.min(16, Math.max(3, 520 / Math.max(1, this.flames.length)));
    for (const f of this.flames) {
      if (T < f.from) continue;                                       // not reached yet
      const grow = Math.min(1, (T - f.from) / 0.7), k = Math.min(1, (f.until - T) / 0.6) * (0.25 + 0.75 * grow), n = per * dt * k;
      for (let j = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); j > 0; j--) {
        const s = f.s * (0.8 + Math.random() * 0.5) * (0.35 + 0.65 * grow);
        this.fire.emit({
          p: v.set(f.p.x + (Math.random() - 0.5) * f.s * 0.8, f.p.y + Math.random() * 0.2, f.p.z + (Math.random() - 0.5) * f.s * 0.8),
          v: sc.set((Math.random() - 0.5) * 0.4 + 0.3, 1.6 + Math.random() * 1.6, (Math.random() - 0.5) * 0.4),
          size: s * 1.5, grow: s * 0.35, life: 0.45 + Math.random() * 0.45, alpha: 0.75, color: Math.random() < 0.5 ? 0xffe2a0 : 0xffc060, end: 0xc02808, fadeIn: 0.15, spin: (Math.random() - 0.5) * 2,
        });
      }
      if (Math.random() < dt * 2.5 * k) this.fire.emit({ p: v.copy(f.p).setY(f.p.y + f.s), v: sc.set((Math.random() - 0.5) * 1.5 + 0.4, 2.5 + Math.random() * 2, (Math.random() - 0.5) * 1.5), size: 0.09, grow: 0.05, life: 1.2 + Math.random(), alpha: 1, color: 0xffd080, end: 0xff5010, drag: 0.4 });
    }
    void q; void Y_AXIS;
    // The fire lights its surroundings: a flickering orange glow over what burns, strongest at night.
    if (d instanceof Wildfire && !d.done) {
      let n = 0; const c = v.set(0, 0, 0);
      for (const f of this.flames) if (T >= f.from) { c.add(f.p); n++; }
      if (n) {
        c.multiplyScalar(1 / n);
        const glow = Math.min(60, 12 + 4 * n) * (0.8 + 0.2 * Math.sin(T * 23) * Math.sin(T * 7.3)) * (this.view.isNight() ? 1.4 : 1);
        if (glow > this.flash.intensity) { this.flash.position.set(c.x, c.y + 3, c.z); this.flash.intensity = glow; }
      }
    }
    this.patches.forEach((p, i) => { const r = 1.3 * Math.min(1, Math.max(0.01, (T - (this.patchFrom.get(p) ?? -9)) / 1.2)); this.m.compose(p, q.identity(), sc.set(r, 1, r)); this.patchMesh.setMatrixAt(i, this.m); });
    this.patchMesh.count = this.patches.length; this.patchMesh.instanceMatrix.needsUpdate = true;
    for (const c of this.charring) {
      c.t += dt;
      const k = Math.min(1, c.t / c.burn);
      c.mats.forEach((m, i) => m.color.copy(c.from[i]).lerp(dark, k * 0.85));
    }
    // Smoke from the flames, every so often.
    while (this.flames.length && (this.smokeT -= dt) < 0 && d instanceof Wildfire) {
      this.smokeT += 0.06;
      const f = this.flames[Math.floor(Math.random() * this.flames.length)], gray = Math.random();
      if (T < f.from) continue;
      this.dust(f.p.x, f.p.y + f.s * 1.6, f.p.z, gray < 0.6 ? 0x3a3532 : 0x5e5853, 1.2, 6 + Math.random() * 4, new THREE.Vector3(0.6 + Math.random() * 0.5, 2 + Math.random(), (Math.random() - 0.5) * 0.5), 5 + Math.random() * 2, 0.6, 0, { drag: 0.15, fadeIn: 0.15 });
    }
  }

  /** The tsunami: a wall of water with a white crest at its front, rolling in; then it sinks back to the sea. */
  private drawWave(d: Tsunami | null) {
    this.wave.visible = !!d;
    // The sea draws back before the wave (and comes back in under it): the sea's own sheet drops, baring the sea bed.
    const sea = this.view.scene.getObjectByName('sea');
    if (sea && d) { this.tideRest ??= sea.position.y; sea.position.y = this.tideRest - d.drawn; }
    else if (sea && this.tideRest !== null) { sea.position.y = this.tideRest; this.tideRest = null; }
    if (!d) return;
    const W = d.w;
    const g = this.wave.geometry, pos = g.getAttribute('position') as THREE.BufferAttribute, col = g.getAttribute('color') as THREE.BufferAttribute;
    const F = d.front, dx = d.dir.x, dz = d.dir.z, c = d.centre, water = new THREE.Color(0x1d5f72), face = new THREE.Color(0x3d98a0), foam = new THREE.Color(0xf2f8f8), silt = new THREE.Color(0x5e5a3c), k = new THREE.Color();
    const coming = W < TSUNAMI.come + 1, behind = d.sea + (d.line - d.sea) * d.full;
    // The wall grows out of the sea as it starts, stands tall and leans forward as it runs in, and falls flat once it is in.
    // Far out, while the sea draws back, it is a low white line on the sea, rising as it nears.
    const crestK = W < 0 ? 0.25 + 0.75 * Math.max(0, 1 + W / TSUNAMI_MORE.draw) ** 2 : W < TSUNAMI.come ? 1 : Math.max(0, 1 - (W - TSUNAMI.come));
    for (let j = 0, i = 0; j <= WAVE_V; j++) for (let q = 0; q <= WAVE_U; q++, i++) {
      // q = 0 at the far back, WAVE_U at the very lip of the front (3 past the crest).
      const u0 = -WAVE_BACK + (WAVE_BACK + 3) * (q / WAVE_U) ** 0.6, v = (j / WAVE_V - 0.5) * WAVE_WIDE;
      // Toward the sides the wave dies away: the crest sinks, the water behind it settles to the sea, and the front
      // curves back, so its ends slope down into the sea instead of stopping in a wall.
      const e = Math.min(1, Math.max(0, (Math.abs(v) / (WAVE_WIDE / 2) - 0.35) / 0.65)), side = 1 - e * e * (3 - 2 * e);
      const u = u0, curl = (1 - side) * 14;
      const H = TSUNAMI.crest * 1.25 * crestK * side * (1 + 0.15 * Math.sin(v * 0.7 + W * 3)), crest = H * Math.exp(-(((u + 0.8) / 2.6) ** 2));
      // The lip: water near the top of the crest is thrown forward over the face.
      const lean = H * 0.55 * Math.exp(-(((u + 0.4) / 1.1) ** 2)) * Math.min(1, crest / Math.max(0.01, H));
      const x = c.x + dx * (F + u0 - curl + lean) - dz * v, z = c.z + dz * (F + u0 - curl + lean) + dx * v;
      // The water it leaves behind stands over the land but runs back down to sea level off the coast.
      const g0 = this.run ? groundAt(this.run, x, z) : d.sea, land = Math.min(1, Math.max(0, (g0 - d.sea + 2) / 3));
      const back = d.sea + (behind - d.sea) * side * land;
      let y = back + crest;
      if (u > 0) y = back + crest - Math.min(1, (u / 3) ** 1.5) * (back + crest - d.sea + 1.5);
      pos.setXYZ(i, x, y, z);
      // Deep green-blue behind, lighter where the wall stands up thin against the light, broken white foam on the crest.
      // The front face is clear green-blue, darker low down, streaked with foam running down from the white top.
      const f = coming ? Math.max(0, 1 - Math.abs(u + 0.6) / 1.2) * crestK : 0, ragged = 0.5 + 0.5 * Math.sin(v * 2.3 + W * 4) * Math.sin(v * 0.9 - W * 2.6 + q);
      k.copy(water).lerp(face, coming ? Math.max(0, 1 - Math.abs(u + 1.5) / 4) * crestK : 0);
      if (u > 0 && coming) k.lerp(water, Math.min(1, u / 3) * 0.6).lerp(foam, ragged > 0.85 ? 0.5 * crestK : 0);
      // Once over the land it is full of mud and churned to froth: brown-green, streaked with foam.
      if (u < -1 && land > 0.3) { k.lerp(silt, 0.55 * land); const froth = 0.5 + 0.5 * Math.sin(v * 1.7 + u * 0.9 + W * 3) * Math.sin(v * 0.6 - u * 1.3 - W * 2); if (froth > 0.75) k.lerp(foam, (froth - 0.75) * 1.6); }
      k.lerp(foam, Math.min(1, f * (0.5 + 0.7 * ragged)));
      if (!coming) k.lerp(foam, 0.25 * Math.max(0, 1 - Math.abs(u) / 3));
      col.setXYZW(i, k.r, k.g, k.b, Math.min(1, side * 1.6) * Math.min(1, q / 6) * Math.min(1, Math.max(0, 0.1 + (y - d.sea) * 0.9)));   // gone where it lies at or under the sea
    }
    pos.needsUpdate = true; col.needsUpdate = true; g.computeVertexNormals();
    (this.wave.material as THREE.MeshStandardMaterial).normalMap!.offset.set(W * 0.03, W * 0.05);
    // Spray blown off the crest as it comes, and churned foam where the water meets the ground.
    if (coming && crestK > 0.2) {
      const top = behind + TSUNAMI.crest * 1.25 * crestK;
      for (let i = 0; i < 3; i++) {
        const v = (Math.random() - 0.5) * WAVE_WIDE * 0.45, x = c.x + dx * F - dz * v, z = c.z + dz * F + dx * v;
        this.smoke.emit({ p: new THREE.Vector3(x, top + Math.random() * 0.5, z), v: new THREE.Vector3(dx * 6, 2.5 + Math.random() * 2, dz * 6),
          size: 1, grow: 2.5 + Math.random() * 2, life: 0.7 + Math.random() * 0.5, alpha: 0.35, color: 0xf4f9fa, drag: 1.2, rise: -2.5 });
      }
      // Churned white water boiling up where the front runs over the land.
      for (let i = 0; i < 2; i++) {
        const v = (Math.random() - 0.5) * WAVE_WIDE * 0.45, x = c.x + dx * (F + 1.5) - dz * v, z = c.z + dz * (F + 1.5) + dx * v, g = this.run ? groundAt(this.run, x, z) : d.sea;
        if (g < d.sea - 0.5) continue;
        this.smoke.emit({ p: new THREE.Vector3(x, Math.max(g, d.sea) + 0.4, z), v: new THREE.Vector3(dx * 4, 1 + Math.random(), dz * 4), size: 1.5, grow: 4, life: 1.2, alpha: 0.5, color: 0xe8f0ee, drag: 1.5 });
      }
    }
  }

  /** Tail slaps so far (the game plays the sound for each new one), and each beaver's: seconds since its last, and since the camera came near. */
  slaps = 0;
  private slapT: number[] = [];
  /** How far up its tail is (0 down, 1 raised), slapping when the camera comes within 9 of a grown beaver, at most every 4 s. */
  private tailSlap(i: number, b: { x: number; y: number; z: number; baby?: boolean }, dt: number): number {
    const c = this.view.camera.position, t = (this.slapT[i] ?? 99) + dt;
    this.slapT[i] = t;
    if (t > 4 && !b.baby && Math.hypot(c.x - b.x, c.y - b.y, c.z - b.z) < 9) { this.slapT[i] = 0; return 0; }
    if (t < 0.35) return t / 0.35;                                  // up
    if (t < 0.45) { if (t - dt < 0.35) this.slaps++; return 1 - (t - 0.35) / 0.1; }   // and down, hard
    return 0;
  }
  /**
   * The beavers: round brown bodies with a big head, two white teeth, a flat tail, waddling (a bob and a roll) as they
   * walk, nodding fast while they chew, and carrying a stick as they leave.
   */
  private drawBeavers(dt: number, d: Beavers | null) {
    this.bt += dt;
    const list = d ? d.beavers.filter(b => b.state !== 'gone' && b.state !== 'wait') : [];
    const [body, head, tail, teeth, eyes, nose, feet, stick, muzzle, ears] = this.beaverParts;
    const m = this.m, q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler(), base = new THREE.Matrix4(), local = new THREE.Matrix4(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const put = (im: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0) => {
      local.compose(v.set(x, y, z), q2.setFromEuler(e.set(rx, ry, rz)), sc.set(sx, sy, sz));
      im.setMatrixAt(i, m.multiplyMatrices(base, local));
    };
    list.forEach((b, i) => {
      const walking = b.state === 'walk' || b.state === 'leave', chew = b.state === 'chew', ph = this.bt * 11 + i * 1.7;
      const bob = walking ? Math.abs(Math.sin(ph)) * 0.06 : 0, roll = walking ? Math.sin(ph) * 0.12 : 0;
      // The beaver's own frame: +x is where it faces.
      q.setFromEuler(e.set(roll, -b.heading, 0, 'YXZ'));
      const size = b.baby ? 0.85 : 1.6;
      // They come up out of a burrow and go down one again at the end (owner, 2026-12-25: nothing should pop in or vanish).
      const left = b.state === 'leave' ? Math.hypot((b.baby ? d!.beavers[0] : b).to.x - b.x, (b.baby ? d!.beavers[0] : b).to.z - b.z) - (b.baby ? 2 : 0.9) : 9;
      const up = Math.max(0, Math.min(1, b.state === 'walk' ? b.t / 0.7 : 1, left / 1.8)), down = (1 - up) * 0.85 * size;
      if (up < 1 && Math.random() < dt * 24) this.dust(b.x + (Math.random() - 0.5), b.y + 0.1, b.z + (Math.random() - 0.5), 0x6b5440, 0.5, 1.6, new THREE.Vector3((Math.random() - 0.5) * 2, 1 + Math.random(), (Math.random() - 0.5) * 2), 0.9, 0.7);
      if (up < 1 && Math.random() < dt * 8) this.clod(b.x, b.y, b.z, 0x5b4634, 0.5);
      base.compose(v.set(b.x, b.y + bob - down, b.z), q, sc.set(size, size, size));
      const nod = chew ? Math.sin(this.bt * 18) * 0.25 : 0;
      // A tail slap (owner, 2026-12-22): one that sees the camera come close lifts its tail and brings it down hard.
      const slapK = this.tailSlap(i, b, dt);
      // A hunched, pear-shaped body (rump high and round, sloping to the shoulders), the head low in front of it.
      put(body, i, -0.05, 0.36, 0, 0.52, 0.36, 0.36, 0, 0, -0.18);
      put(head, i, 0.44, 0.38 - nod * 0.3, 0, 0.22, 0.2, 0.21, 0, 0, -0.15 - nod);
      put(muzzle, i, 0.6, 0.33 - nod * 0.33, 0, 0.12, 0.1, 0.13, 0, 0, -nod);
      put(ears, 2 * i, 0.4, 0.56 - nod * 0.3, 0.14, 0.04, 0.05, 0.03);
      put(ears, 2 * i + 1, 0.4, 0.56 - nod * 0.3, -0.14, 0.04, 0.05, 0.03);
      put(tail, i, -0.72, 0.06 + 0.25 * slapK, 0, 0.36, 0.035, 0.18, 0, 0, (walking ? Math.sin(ph * 0.5) * 0.15 : 0.06) - 1.1 * slapK);
      put(teeth, i, 0.68, 0.24 - nod * 0.36, 0, 0.025, 0.07, 0.06);
      put(eyes, 2 * i, 0.56, 0.45 - nod * 0.3, 0.12, 0.03, 0.03, 0.03);
      put(eyes, 2 * i + 1, 0.56, 0.45 - nod * 0.3, -0.12, 0.03, 0.03, 0.03);
      put(nose, i, 0.71, 0.36 - nod * 0.34, 0, 0.045, 0.035, 0.06);
      for (let k = 0; k < 4; k++) {
        const front = k < 2, fx = front ? 0.25 : -0.3, fz = k % 2 ? 0.2 : -0.2, step = walking ? Math.sin(ph + (k === 0 || k === 3 ? 0 : Math.PI)) * 0.08 : 0;
        put(feet, 4 * i + k, fx + step, 0.04, fz, front ? 0.08 : 0.15, 0.05, front ? 0.06 : 0.09);
      }
      if (b.state === 'leave') put(stick, i, 0.72, 0.4, 0, 0.04, 1.3, 0.04, Math.PI / 2, 0, 0);
      else put(stick, i, 0, 0, 0, 0, 0, 0);
    });
    const counts = [1, 1, 1, 1, 2, 1, 4, 1, 1, 2];
    this.beaverParts.forEach((im, k) => { im.count = list.length * counts[k]; im.instanceMatrix.needsUpdate = true; });
  }

  /**
   * The eruption: the volcano pushes up (easing out, rumbling), then a column of ash boils up from its crater with fire
   * fountaining under it and its lava channels glowing; the bombs fly glowing, trailing fire and smoke.
   */
  private drawEruption(dt: number, d: Eruption | null) {
    const v = this.volcano;
    if (v && !this.rew) {                                          // (Rebuild sinks it again: rewindStep)
      v.t += dt;
      // Slowly at first, a peak breaking the surface and growing, slowing as it reaches its height.
      const k = Math.min(1, v.t / v.rise), e = k * k * (3 - 2 * k), up = (v.tall + 1) * e;
      v.mesh.position.y = v.base - v.tall - 1 + up + (k < 1 ? (Math.random() - 0.5) * 0.12 : 0);
      if (k < 1) {
        // All round where it comes up: the sea boils white and steams, or earth and stones pour off it.
        const h = Math.min(1, up / v.tall), r = 3 + (v.foot - 3) * (0.35 * h + 0.65 * h ** 1.9);
        for (let i = 0, n = dt * (18 + 40 * e); i < n || Math.random() < n - i; i++) {
          const a = Math.random() * 2 * Math.PI, s = r * (0.95 + Math.random() * 0.2), x = v.top.x + Math.cos(a) * s, z = v.top.z + Math.sin(a) * s, big = 2 + 0.12 * r;
          if (v.sea) this.dust(x, v.base + 0.4, z, i % 3 ? 0xf2f6f8 : 0xcfdadf, big, big * 2.6, new THREE.Vector3(Math.cos(a) * 2, 1 + Math.random() * 3, Math.sin(a) * 2), 2.4 + Math.random() * 1.5, 0.5);
          else this.dust(x, v.base + 0.6, z, i % 2 ? 0x8a7d6c : 0x6c5f50, big, big * 2.4, new THREE.Vector3(Math.cos(a) * 3, 1 + Math.random() * 2, Math.sin(a) * 3), 2.6 + Math.random(), 0.55);
        }
        // Its top smokes more and more before it blows.
        if (v.mesh.position.y + v.tall > v.base + 2 && Math.random() < dt * 10 * k) this.plume.emit({ p: new THREE.Vector3(v.top.x, v.mesh.position.y + v.tall, v.top.z), v: new THREE.Vector3(1, 3 + Math.random() * 2, 0), size: 2.5, grow: 9, life: 5, alpha: 0.5 * k, color: 0x77716c, drag: 0.2, fadeIn: 0.15 });
      }
      if (v.blown >= 0) this.crown(v, dt);
      const mat = v.mesh.material as THREE.MeshStandardMaterial;
      if (v.ash > 0) {
        v.ash -= dt;
        mat.emissiveIntensity = Math.min(1.6, mat.emissiveIntensity + dt);
        const top = v.top;
        const left = Math.min(1, v.ash / 4);                       // it dies down, not all at once
        for (let i = 0, n = 26 * dt * left * (this.view.graphics === 'simple' ? 0.6 : 1); i < n || Math.random() < n - i; i++) {
          this.plume.emit({ p: new THREE.Vector3(top.x + (Math.random() - 0.5) * 3, top.y + 1, top.z + (Math.random() - 0.5) * 3), v: new THREE.Vector3((Math.random() - 0.5) * 3 + 1, 9 + Math.random() * 6, (Math.random() - 0.5) * 3),
            size: 5, grow: 22 + Math.random() * 10, life: 7 + Math.random() * 3, alpha: 0.85, color: Math.random() < 0.5 ? 0x2e2b2a : 0x4a4542, drag: 0.35, fadeIn: 0.06, spin: 0.1 });
        }
        for (let i = 0; i < 40 * dt * left; i++) {
          const o = new THREE.Vector3((Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3);
          this.fire.emit({ p: top.clone().add(o), v: new THREE.Vector3(o.x * 2, 8 + Math.random() * 8, o.z * 2), size: 3, grow: 1.5, life: 0.6 + Math.random() * 0.5, alpha: 0.7, color: 0xffd070, end: 0xc02000, rise: -14, fadeIn: 0.05 });
        }
        // Ash falling over the run, once the cloud has spread (a few seconds after it blows): fine gray flakes drifting down.
        const spread = Math.min(1, Math.max(0, (ERUPTION.ash - v.ash - 2.5) / 3));
        if (spread > 0 && this.run) for (let i = 0, n = 25 * dt * spread; i < n || Math.random() < n - i; i++) {
          const c = this.view.target, a = Math.random() * 2 * Math.PI, r = Math.sqrt(Math.random()) * 28, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
          this.smoke.emit({ p: new THREE.Vector3(x, c.y + 6 + Math.random() * 14, z), v: new THREE.Vector3(0.6 + Math.random() * 0.4, -1.6 - Math.random(), (Math.random() - 0.5) * 0.6), size: 0.12 + Math.random() * 0.1, grow: 0.05, life: 6, alpha: 0.8, color: Math.random() < 0.5 ? 0x8d8984 : 0x6c6965, drag: 0, fadeIn: 0.2 });
        }
      } else if (mat.emissiveIntensity > 0.4 && !(d && !d.done)) mat.emissiveIntensity = Math.max(0.4, mat.emissiveIntensity - dt * 0.2);
    }
    let n = 0;
    if (d) for (const b of d.bombs) {
      const p = d.bombAt(b);
      if (!p) continue;
      this.m.compose(new THREE.Vector3(p.x, p.y, p.z), this.q.setFromAxisAngle(Y_AXIS, this.bt * 5 + n), new THREE.Vector3(b.size, b.size, b.size));
      this.bombMesh.setMatrixAt(n++, this.m);
      if (Math.random() < dt * 60) this.fire.emit({ p: new THREE.Vector3(p.x, p.y, p.z), v: new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)), size: b.size * 3, grow: b.size, life: 0.35, alpha: 0.8, color: 0xffc060, end: 0xd03008 });
      if (Math.random() < dt * 36) this.dust(p.x, p.y, p.z, 0x3a3532, b.size * 1.5, 3 + Math.random() * 2, new THREE.Vector3(0, 0.5, 0), 2.5 + Math.random(), 0.55, 0, { drag: 0.5 });
    }
    this.bombMesh.count = n; this.bombMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * The end of the eruption: the volcano's whole top goes up in a huge fireball that billows, reddens and rolls up into a
   * mushroom of black smoke, with burning rocks flung out of it and a shock wave racing over the ground or the sea.
   */
  private fireball(x: number, y: number, z: number) {
    const v = new THREE.Vector3(), few = this.view.graphics === 'simple' ? 0.6 : 1, at = () => new THREE.Vector3(x, y - 3, z);
    for (let i = 0; i < 90 * few; i++) {
      v.randomDirection(); v.y = Math.abs(v.y) * 1.1 + 0.1;
      const sp = 13 + Math.random() * 24;
      this.fire.emit({ p: at(), v: v.clone().multiplyScalar(sp), size: 8, grow: 20 + Math.random() * 12, most: 32, life: 1.4 + Math.random() * 1.6, alpha: 0.13, color: i % 3 ? 0xffb050 : 0xffe0a0, end: 0x8a2000, drag: 1.9, rise: 5, fadeIn: 0.04, spin: 0.5 });
    }
    // The smoke comes out of it as it cools: a rolling cap on a stem.
    for (let i = 0; i < 70 * few; i++) {
      const a = Math.random() * 2 * Math.PI, stem = i % 3 === 0;
      this.later.push({ t: 0.35 + Math.random() * 0.6, f: () => this.plume.emit({
        p: new THREE.Vector3(x + Math.cos(a) * (stem ? 2 : 7), y + (stem ? Math.random() * 10 - 6 : 5), z + Math.sin(a) * (stem ? 2 : 7)), v: new THREE.Vector3(Math.cos(a) * (stem ? 1 : 9), 5 + Math.random() * 7, Math.sin(a) * (stem ? 1 : 9)),
        size: 8, grow: 22 + Math.random() * 10, life: 8 + Math.random() * 5, alpha: 0.85, color: i % 2 ? 0x2a2624 : 0x463f3a, drag: 0.55, fadeIn: 0.12, spin: 0.15 }) });
    }
    // Burning rocks, each trailing fire for as long as it flies (drawn only; those that hit the run are the bombs).
    for (let i = 0; i < 26 * few; i++) {
      if (this.chunks.length >= MAX_CHUNKS) this.chunks.shift();
      const a = Math.random() * 2 * Math.PI, sp = 8 + Math.random() * 14;
      const c = { p: new THREE.Vector3(x, y - 2, z), v: new THREE.Vector3(Math.cos(a) * sp, 10 + Math.random() * 14, Math.sin(a) * sp), axis: new THREE.Vector3().randomDirection(), spin: 2 + Math.random() * 4, angle: 0, size: 0.8 + Math.random() * 1.6, life: 9, landed: false, color: 0x3a302b };
      this.chunks.push(c); this.burning.push({ c, t: 1.6 + Math.random() });
    }
    this.shock(x, this.volcano?.base ?? y, z);
    this.shake = Math.max(this.shake, 1.6);
    this.flash.position.set(x, y + 6, z); this.flash.intensity = 1500;
    if (this.volcano) { this.volcano.blown = 0; this.volcano.ash = Math.max(this.volcano.ash, 5); }
  }
  /** Rocks thrown out of the fireball that are still alight. */
  private burning: { c: { p: THREE.Vector3; size: number; landed: boolean }; t: number }[] = [];

  /** What the fireball leaves of the volcano: its top third gone, a jagged, glowing rim round a wide crater, smoking on until Rebuild. */
  private crown(v: NonNullable<DisasterView['volcano']>, dt: number) {
    const pos = v.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, cut = v.tall * 0.62;
    if (v.blown === 0) for (let i = 0; i < pos.count; i++) {        // hidden by the flash
      const y = pos.getY(i); if (y <= cut) continue;
      const x = pos.getX(i), z = pos.getZ(i), a = Math.atan2(z, x), jag = 1.4 * Math.sin(a * 5) + 0.9 * Math.sin(a * 11 + 1);
      const over = (y - cut) / (v.tall - cut), rim = v.foot * 0.2;
      // The slope above the cut folds in and down, into a bowl.
      const r = Math.max(0.3, Math.hypot(x, z)), to = rim * (1 - over) + 0.3;
      pos.setXYZ(i, (x / r) * Math.min(r, to), cut + jag * Math.max(0, 1 - over * 3) - over * v.tall * 0.12, (z / r) * Math.min(r, to));
    }
    if (v.blown === 0) { pos.needsUpdate = true; v.mesh.geometry.computeVertexNormals(); v.mesh.geometry.computeBoundingSphere(); v.top.y = v.base + cut; }
    v.blown += dt;
    if (this.rew) return;
    if (Math.random() < dt * 3) this.plume.emit({ p: new THREE.Vector3(v.top.x + (Math.random() - 0.5) * 5, v.top.y - 1, v.top.z + (Math.random() - 0.5) * 5), v: new THREE.Vector3(1.2, 3 + Math.random() * 2, 0.3), size: 4, grow: 14, life: 7, alpha: 0.35, color: 0x5b5551, drag: 0.15, fadeIn: 0.2 });
    this.burning = this.burning.filter(b => (b.t -= dt) > 0 && !b.c.landed);
    for (const b of this.burning) if (Math.random() < dt * 28) this.fire.emit({ p: b.c.p.clone(), v: new THREE.Vector3(0, 0.5, 0), size: b.c.size * 2.2, grow: b.c.size, life: 0.6, alpha: 0.6, color: 0xffc060, end: 0xd03008 });
  }

  /** A lava flow starts along `pts` (half a meter apart, on the ground). */
  private lavaFlow(pts: P3[], speed: number) {
    // A pool on the flat: drawn as a short, wide splash of lava instead of a line.
    if (pts.length < 3) { const a = Math.random() * 2 * Math.PI, p0 = pts[0]; pts = [0, 1, 2, 3].map(i => ({ x: p0.x + Math.cos(a) * i * 0.5, y: p0.y, z: p0.z + Math.sin(a) * i * 0.5 })); }
    const n = pts.length, pos = new Float32Array(n * 2 * 3), col = new Float32Array(n * 2 * 3), idx: number[] = [];
    const W = ERUPTION_MORE.width;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let dx = b.x - a.x, dz = b.z - a.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      // Wider where it is slow and pools (the end), a little ragged along its edges.
      const w = W * (0.7 + 0.3 * Math.sin(i * 1.3) * Math.sin(i * 0.37)) * (1 + 0.6 * (i / Math.max(1, n - 1)) ** 3);
      for (let s = 0; s < 2; s++) {
        const sx = pts[i].x - dz * w * (s ? 1 : -1), sz = pts[i].z + dx * w * (s ? 1 : -1), y = this.run ? groundAt(this.run, sx, sz) : pts[i].y;
        pos.set([sx, y + 0.08, sz], (2 * i + s) * 3);
      }
      if (i > 0) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx);
    const mesh = new THREE.Mesh(g, this.lavaMat); mesh.frustumCulled = false; mesh.renderOrder = 2;
    this.group.add(mesh);
    this.lavas.push({ mesh, pts, at: this.lavaT, speed });
  }

  /** The lava runs on, glowing at its front and where fresh, smoking, and cools to black over ERUPTION_MORE.cool seconds. */
  private lavaOn(dt: number) {
    this.lavaT += dt;
    if (!this.lavas.length) return;
    const hot = new THREE.Color(0xffc040), red = new THREE.Color(0xd03a0c), dull = new THREE.Color(0x4a1606), rock = new THREE.Color(0x231f1d), k = new THREE.Color(), C = ERUPTION_MORE.cool;
    for (const l of this.lavas) {
      const age = this.lavaT - l.at, reach = Math.min(l.pts.length, Math.floor((age * l.speed) / 0.5) + 1);
      const col = l.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
      for (let i = 0; i < l.pts.length; i++) {
        const a = age - (i * 0.5) / l.speed, u = Math.max(0, a) / C, flick = 0.9 + 0.1 * Math.sin(this.lavaT * 6 + i * 0.8);
        // White-yellow when fresh, red within a couple of seconds, a dull glow under a darkening crust, then black rock.
        if (u < 0.1) k.copy(hot).lerp(red, u / 0.1).multiplyScalar(flick); else if (u < 0.5) k.copy(red).lerp(dull, (u - 0.1) / 0.4).multiplyScalar(flick); else k.copy(dull).lerp(rock, Math.min(1, (u - 0.5) / 0.5));
        for (let s = 0; s < 2; s++) col.setXYZ(2 * i + s, k.r, k.g, k.b);
      }
      col.needsUpdate = true;
      l.mesh.geometry.setDrawRange(0, Math.max(0, (reach - 1) * 6));
      // The front: fire and smoke where it runs on; smoke and heat off what is still hot.
      if (reach < l.pts.length || age < 1) {
        const f = l.pts[reach - 1];
        if (Math.random() < dt * 20) this.fire.emit({ p: new THREE.Vector3(f.x + (Math.random() - 0.5), f.y + 0.2, f.z + (Math.random() - 0.5)), v: new THREE.Vector3(0, 1.2, 0), size: 0.9, grow: 0.4, life: 0.5, alpha: 0.7, color: 0xffc060, end: 0xc02008 });
      }
      if (age < C * 0.6 && Math.random() < dt * 3) {
        const p = l.pts[Math.floor(Math.random() * reach)];
        this.dust(p.x, p.y + 0.3, p.z, 0x5a5450, 0.8, 4, new THREE.Vector3(0.3, 1.2, 0), 3, 0.35, 0, { drag: 0.3 });
      }
    }
  }

  /** Moves the whole pieces on: waiting, whirling, flying, settling flat. */
  private fall(dt: number, d: Disaster | null) {
    const storm = d instanceof TornadoStorm && !d.done ? d : null, base = storm?.base, run = this.run;
    const q = new THREE.Quaternion(), p = new THREE.Vector3(), a = new THREE.Vector3();
    for (const f of this.fallers) {
      const g = f.group;
      if (f.phase === 'wait') { if ((f.wait -= dt) <= 0) f.phase = 'fly'; continue; }
      if (f.phase === 'held') {
        const o = f.hold!, h = o.by.held.get(o.piece);
        if (!h || h.v) {                                              // let go
          if (h?.v) f.v.set(h.v.x, h.v.y, h.v.z); else f.v.set(0, 0, 0);
          if (h?.spin) f.w.set(h.spin.x, h.spin.y, h.spin.z); else f.w.multiplyScalar(h?.v && f.v.lengthSq() > 1 ? 1 : 0.1);
          if (f.v.x || f.v.z) f.dir.set(f.v.x, 0, f.v.z).normalize();
          if (f.parts) { this.letGo(f); continue; }
          f.phase = 'fly'; continue;
        }
        // Drawn in to the carrier's point over the first moments, so nothing jumps when it is taken.
        o.off ??= new THREE.Vector3(g.position.x - h.x, g.position.y - h.y, g.position.z - h.z);
        o.t += dt;
        g.position.set(h.x, h.y, h.z).addScaledVector(o.off, Math.max(0, 1 - o.t / 0.5) ** 2);
        if (h.turn) g.quaternion.slerp(q.set(h.turn[0], h.turn[1], h.turn[2], h.turn[3]), Math.min(1, dt * 8));
        continue;
      }
      if (f.phase === 'lift') {
        if (f.drop && (!base || (f.whirl -= dt) <= 0)) {
          // Carried off whole: it drifts out of the funnel to its spot, turning upright, and is set down there.
          f.qFrom.copy(g.quaternion); f.pFrom.copy(g.position);
          f.qTo.setFromAxisAngle(a.set(0, 1, 0), f.drop.yaw).multiply(f.home.q);
          let low = Infinity;
          for (const pt of f.pts) low = Math.min(low, p.copy(pt).applyQuaternion(f.qTo).y);
          f.pTo.set(f.drop.x, (run ? groundAt(run, f.drop.x, f.drop.z) : 0) - low + 0.02, f.drop.z);
          f.k = 0; f.phase = 'carry'; continue;
        }
        if (!f.drop && (!base || (f.whirl -= dt) <= 0)) {
          const t = new THREE.Vector3(-Math.sin(f.at), 0, Math.cos(f.at)), out = new THREE.Vector3(Math.cos(f.at), 0, Math.sin(f.at));
          f.v.copy(t.multiplyScalar(7 + Math.random() * 4)).addScaledVector(out, 3).setY(2 + Math.random() * 2);
          f.dir.copy(out); if (f.parts) { f.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(6); this.letGo(f); continue; } f.phase = 'fly'; continue;
        }
        if (!base) continue;
        f.orbit += ((1.5 + (g.position.y - base.y) * 0.2) - f.orbit) * Math.min(1, dt * 1.5);
        f.at += dt * (TORNADO_STORM.swirl / Math.max(1.5, f.orbit));
        g.position.set(base.x + Math.cos(f.at) * f.orbit, Math.min(base.y + 12, g.position.y + dt * 3), base.z + Math.sin(f.at) * f.orbit);
        g.quaternion.premultiply(q.setFromAxisAngle(a.set(0.3, 1, 0.2).normalize(), dt * 2.5));
        continue;
      }
      if (f.phase === 'carry') {
        f.k = Math.min(1, f.k + dt / 2.6);
        const e = f.k * f.k * (3 - 2 * f.k), turn = Math.min(1, f.k * 1.4);
        g.position.lerpVectors(f.pFrom, f.pTo, e); g.position.y += Math.sin(Math.PI * e) * 3;
        g.quaternion.slerpQuaternions(f.qFrom, f.qTo, turn * turn * (3 - 2 * turn));
        if (f.k >= 1) {
          f.phase = 'rest';
          const y = run ? groundAt(run, f.pTo.x, f.pTo.z) : 0;
          for (let i = 0; i < 6; i++) { const a2 = Math.random() * 2 * Math.PI; this.dust(f.pTo.x + Math.cos(a2), y + 0.2, f.pTo.z + Math.sin(a2), 0x9a8a72, 0.8, 2.5, new THREE.Vector3(Math.cos(a2) * 1.5, 0.4, Math.sin(a2) * 1.5), 1.6, 0.35); }
        }
        continue;
      }
      if (f.phase === 'fly') {
        f.v.y -= FALL * dt; g.position.addScaledVector(f.v, dt);
        const ang = f.w.length() * dt;
        if (ang > 0) g.quaternion.premultiply(q.setFromAxisAngle(a.copy(f.w).normalize(), ang));
        const ground = run ? groundAt(run, g.position.x, g.position.z) : 0;
        let low = Infinity;
        for (const pt of f.pts) low = Math.min(low, p.copy(pt).applyQuaternion(g.quaternion).y);
        if (g.position.y + low > ground + 0.02) continue;
        // Touched down: lie flat the way it landed, its longest side level.
        const ax = a.copy(f.axis).applyQuaternion(g.quaternion), flat = new THREE.Vector3(ax.x, 0, ax.z);
        if (flat.length() < 0.35) flat.copy(f.dir).multiplyScalar(Math.sign(ax.y) || 1);
        f.qTo.setFromUnitVectors(ax.clone().normalize(), flat.normalize()).multiply(g.quaternion);
        let lowTo = Infinity;
        for (const pt of f.pts) lowTo = Math.min(lowTo, p.copy(pt).applyQuaternion(f.qTo).y);
        f.qFrom.copy(g.quaternion); f.pFrom.copy(g.position);
        f.pTo.set(g.position.x + f.v.x * 0.05, ground - lowTo + 0.02, g.position.z + f.v.z * 0.05);
        f.k = 0; f.phase = 'settle';
        // A puff of dust where it hits the ground (not under water).
        if (!(d instanceof Flood || d instanceof Tsunami)) for (let i = 0; i < 5; i++) {
          const a = Math.random() * 2 * Math.PI;
          this.dust(g.position.x + Math.cos(a) * 0.8, ground + 0.3, g.position.z + Math.sin(a) * 0.8, 0x9a8a72, 1, 3 + Math.random() * 2, new THREE.Vector3(Math.cos(a) * 2.5, 0.5 + Math.random(), Math.sin(a) * 2.5), 2 + Math.random(), 0.45);
        }
        continue;
      }
      if (f.phase === 'settle') {
        f.k = Math.min(1, f.k + dt / 0.3);
        const e = 1 - (1 - f.k) ** 2;
        g.quaternion.slerpQuaternions(f.qFrom, f.qTo, e); g.position.lerpVectors(f.pFrom, f.pTo, e);
        if (f.k >= 1) f.phase = 'rest';
      }
    }
    if (this.fallers.some(f => f.gone)) this.fallers = this.fallers.filter(f => !f.gone);
  }

  /**
   * A lightning bolt from the cloud base down to the point. Its path is made by splitting a straight line again and again
   * and nudging each new midpoint sideways (so it is jagged at every scale), and forks branch off it, thinner, ending in
   * mid-air. It is drawn as a thin white-hot core in a blue-white glow. It grows down from the cloud in a blink (the
   * leader), then flashes full and flickers a few times (return strokes) and fades.
   */
  private strike(x: number, y: number, z: number, far = false, from: THREE.Vector3 | null = null) {
    this.clearBolt();
    const g = new THREE.Group();
    const jagged = (a: THREE.Vector3, b: THREE.Vector3, depth: number, rough: number) => {
      let pts = [a.clone(), b.clone()];
      for (let d = 0; d < depth; d++) {
        const next: THREE.Vector3[] = [pts[0]];
        for (let i = 1; i < pts.length; i++) {
          const p = pts[i - 1], q = pts[i], len = p.distanceTo(q), m = p.clone().lerp(q, 0.4 + Math.random() * 0.2);
          m.add(new THREE.Vector3((Math.random() - 0.5) * len * rough, (Math.random() - 0.5) * len * rough * 0.4, (Math.random() - 0.5) * len * rough));
          next.push(m, q);
        }
        pts = next;
      }
      return pts;
    };
    const tube = (pts: THREE.Vector3[], r: number, glowR: number) => {
      const path = new THREE.CurvePath<THREE.Vector3>();
      for (let i = 1; i < pts.length; i++) path.add(new THREE.LineCurve3(pts[i - 1], pts[i]));
      const n = pts.length - 1;
      const core = new THREE.Mesh(new THREE.TubeGeometry(path, n, r, 4, false), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }));
      const halo = new THREE.Mesh(new THREE.TubeGeometry(path, n, glowR, 6, false), new THREE.MeshBasicMaterial({ color: 0xdde8ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
      g.add(core, halo);
      return [core, halo];
    };
    // A far one comes from a cloud base higher up and is drawn thicker, so it reads at that distance.
    const W = from ? 2 : far ? 4 : 1, top = from ?? new THREE.Vector3(x + (Math.random() - 0.5) * 10 * W, y + (far ? 110 : 42), z + (Math.random() - 0.5) * 10 * W), end = new THREE.Vector3(x, y, z);
    const main = jagged(top, end, 7, 0.55);
    const parts = [tube(main, 0.05 * W, 0.16 * W)];
    // Forks: off the upper two thirds, heading down and out, a third to a half as long as what is left below them.
    const forks = 4 + Math.floor(Math.random() * 4);
    for (let k = 0; k < forks; k++) {
      const i = Math.floor((0.05 + 0.6 * Math.random()) * main.length), s0 = main[i], left = s0.y - y;
      const dir = new THREE.Vector3((Math.random() - 0.5) * 1.6, -1, (Math.random() - 0.5) * 1.6).normalize();
      const pts = jagged(s0, s0.clone().addScaledVector(dir, left * (0.3 + Math.random() * 0.25)), 5, 0.6);
      parts.push(tube(pts, 0.022 * W, 0.08 * W));
      if (!far && Math.random() < 0.5) { const j = Math.floor(pts.length * (0.3 + Math.random() * 0.4)), d2 = new THREE.Vector3((Math.random() - 0.5) * 2, -1, (Math.random() - 0.5) * 2).normalize(); parts.push(tube(jagged(pts[j], pts[j].clone().addScaledVector(d2, left * 0.15), 4, 0.6), 0.014, 0.05)); }
    }
    g.userData.parts = parts; g.userData.far = far;
    if (far) { this.bolt = g; this.boltT = 0; this.group.add(g); return; }
    // Sparks where it lands.
    for (let i = 0; i < 14; i++) {
      const spark = new THREE.Mesh(new THREE.SphereGeometry(0.06, 4, 3), new THREE.MeshBasicMaterial({ color: 0xfff4c0 }));
      spark.position.copy(end); spark.userData.v = new THREE.Vector3((Math.random() - 0.5) * 8, 2 + Math.random() * 6, (Math.random() - 0.5) * 8);
      g.add(spark);
    }
    g.userData.parts = parts; g.userData.top = top.y; g.userData.end = end.y;
    // A burst of white-blue light where it lands, then smoke from what it hit, and a scorch on the ground below.
    for (let i = 0; i < 10; i++) this.fire.emit({ p: end, v: new THREE.Vector3().randomDirection().multiplyScalar(2), size: 3, grow: 1, life: 0.3 + Math.random() * 0.2, alpha: 0.5, color: 0xe8f0ff, end: 0xffa050 });
    for (let i = 0; i < 12; i++) this.dust(x, y + 0.3, z, 0x4a4542, 0.8, 4 + Math.random() * 3, new THREE.Vector3((Math.random() - 0.5) * 1.5 + 0.4, 1.5 + Math.random() * 1.5, (Math.random() - 0.5) * 1.5), 4 + Math.random() * 2, 0.5, 0.15 + i * 0.25, { drag: 0.3 });
    if (this.run && this.patches.length < MAX_PATCHES) { const gy = groundAt(this.run, x, z); if (y - gy < 6) this.patches.push(new THREE.Vector3(x, gy + 0.03, z)); }
    this.bolt = g; this.boltT = 0;
    this.group.add(g);
  }

  private clearBolt() {
    if (!this.bolt) return;
    this.group.remove(this.bolt);
    this.bolt.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); });
    this.bolt = null;
  }

  /** The soft edge of a crater's glow (one for all of them). */
  private ember = softDisc(0.7);
  /**
   * A crater draped over the ground: a bowl inside a raised, ragged rim (the ground itself cannot be dug, so the bowl's
   * floor sits at ground level and the rim stands up round it), scorched rays of thrown dirt fading out into the grass,
   * the meteor half buried in the middle still glowing, and smoke that keeps rising for a while.
   */
  private crater(run: Run, x: number, z: number, r: number) {
    const g = new THREE.Group(), RINGS = 26, SEG = 72, OUT = 2.8, rimH = 0.28 * r;
    const wob: number[] = [], rays: number[] = [];
    const ph = [0, 1, 2, 3].map(() => Math.random() * 2 * Math.PI);
    for (let s = 0; s <= SEG; s++) {
      const a = (s / SEG) * 2 * Math.PI;
      wob.push(1 + 0.09 * Math.sin(3 * a + ph[0]) + 0.06 * Math.sin(7 * a + ph[1]) + 0.04 * Math.sin(13 * a + ph[2]));
      rays.push(Math.max(0, Math.sin(9 * a + ph[3])) ** 4 * 0.7 + Math.max(0, Math.sin(5 * a + ph[1])) ** 6 * 0.5 + 0.25);
    }
    const pos: number[] = [], col: number[] = [], idx: number[] = [], c = new THREE.Color();
    const char = new THREE.Color(0x1c1714), soil = new THREE.Color(0x46372b), rim = new THREE.Color(0x6f604f), scorch = new THREE.Color(0x2c2622), dust = new THREE.Color(0x7d705f);
    for (let i = 0; i <= RINGS; i++) {
      const u0 = (i / RINGS) ** 1.3 * OUT;
      for (let s = 0; s <= SEG; s++) {
        const a = (s / SEG) * 2 * Math.PI, u = u0 / wob[s], ray = rays[s];
        let h: number, alpha = 1;
        if (u < 1) { h = rimH * u ** 2.2 + 0.02; c.copy(char).lerp(soil, Math.min(1, u * 1.3)); if (u > 0.75) c.lerp(rim, (u - 0.75) * 4); }
        else if (u < 1.55) { const k = (u - 1) / 0.55; h = rimH * (1 - k * k * (3 - 2 * k)) * (0.85 + 0.3 * ray) + 0.03; c.copy(rim).lerp(dust, k * 0.6); }
        else { const k = (u - 1.55) / (OUT - 1.55); h = 0.03; c.copy(scorch).lerp(dust, ray * 0.6); alpha = Math.max(0, Math.min(1, (ray * 1.3 - k) * 1.6)) * (1 - k); }
        const px = Math.cos(a) * u0 * r, pz = Math.sin(a) * u0 * r;
        const grit = 0.82 + Math.random() * 0.3;                     // earth is never one colour: clods, stones, ash
        pos.push(px, groundAt(run, x + px, z + pz) + h + (u < 1.55 ? (Math.random() - 0.5) * 0.06 * r : 0), pz); col.push(c.r * grit, c.g * grit, c.b * grit, alpha);
      }
    }
    for (let i = 0; i < RINGS; i++) for (let s = 0; s < SEG; s++) {
      const a = i * (SEG + 1) + s, b = a + SEG + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    geo.setIndex(idx); geo.computeVertexNormals();
    const bowl = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 1, flatShading: true, polygonOffset: true, polygonOffsetFactor: -2 }));
    bowl.receiveShadow = true; bowl.castShadow = false;
    // The meteor, half sunk in the middle, its cracks glowing and cooling.
    const y0 = groundAt(run, x, z);
    const stone = new THREE.Mesh(lumpy(0.55 + 0.15 * r / 3, 1, 0.25), new THREE.MeshStandardMaterial({ color: 0x2b2522, roughness: 0.9, emissive: 0xff5a10, emissiveIntensity: 1.6, flatShading: true }));
    stone.position.set(0, 0.12, 0); stone.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3); stone.castShadow = true;
    const glow = new THREE.Mesh(new THREE.CircleGeometry(r * 0.5, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff6a20, transparent: true, opacity: 0.8, depthWrite: false, alphaMap: this.ember, blending: THREE.AdditiveBlending }));
    glow.position.y = 0.06;
    const mid = new THREE.Group(); mid.position.y = y0; mid.add(stone, glow);
    // Rocks thrown out onto the rim and beyond.
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x6e6258, roughness: 1, flatShading: true });
    for (let k = 0; k < 18; k++) {
      const a = Math.random() * 2 * Math.PI, d = r * (1.1 + Math.random() * 1.4), sz = 0.1 + Math.random() * 0.22;
      const rock = new THREE.Mesh(lumpy(sz, 0, 0.3), rockMat);
      rock.position.set(Math.cos(a) * d, groundAt(run, x + Math.cos(a) * d, z + Math.sin(a) * d) + sz * 0.4 + (d < r * 1.55 ? rimH * 0.5 : 0), Math.sin(a) * d);
      rock.rotation.set(Math.random() * 3, Math.random() * 3, 0); rock.castShadow = true;
      g.add(rock);
    }
    g.add(bowl, mid); g.position.set(x, 0, z);
    g.userData = { glow, stone, age: 0, smoke: 0, r, y: y0 };
    this.group.add(g); this.craters.push(g);
  }

  /** A crater cools: the glow and the stone's cracks fade, and smoke keeps rising from it for a while. */
  private cool(c: THREE.Object3D, dt: number) {
    const u = c.userData; u.age += dt;
    const k = Math.max(0, 1 - u.age / 25);
    (u.glow.material as THREE.MeshBasicMaterial).opacity = 0.1 + 0.7 * k;
    (u.stone.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.15 + 1.45 * k;
    if (u.age < 18 && (u.smoke -= dt) < 0) {
      u.smoke = 0.18;
      const k2 = Math.min(1, u.age / 12);
      this.dust(c.position.x + (Math.random() - 0.5) * u.r * 0.8, u.y + 0.4, c.position.z + (Math.random() - 0.5) * u.r * 0.8, k2 < 0.3 ? 0x3c3733 : 0x8a847e,
        0.8, 4 + Math.random() * 3, new THREE.Vector3(0.5 + Math.random() * 0.4, 1.4 + Math.random(), (Math.random() - 0.5) * 0.4), 5, 0.55 * (1 - k2 * 0.6), 0, { drag: 0.1, fadeIn: 0.2 });
    }
  }

  /** How lit the scene is for smoke and cloud: darker in a storm, bright in a lightning flash. */
  private light() { return Math.max(0.25, 1 - 0.62 * this.view.dark) + 1.2 * this.view.flash; }

  /** Moves everything on by `dt` seconds of screen time. */
  update(dt: number, d: Disaster | null) {
    this.blow = null; if (this.spent > 0) this.spent = 0; else this.nextBreaks();
    this.freshIn -= dt;
    if (this.fresh && this.run && this.freshIn <= 0) { this.fresh = false; this.freshIn = 0.3; this.wreck.setTrack(this.run.swept, this.view.brokenNow); }
    if (!this.rew) for (const c of this.view.crashes()) this.crash(c);
    this.candy.update(dt, d);
    this.creatures.update(dt, d);
    this.world.update(dt, d);
    // The meteor, while it is falling.
    const falling = d instanceof Meteor && d.t < METEOR.fall;
    this.rock.visible = this.trail.visible = falling;
    if (falling) {
      const p = d.rock, dir = new THREE.Vector3(d.from.x - d.at.x, d.from.y - d.at.y, d.from.z - d.at.z).normalize();
      this.rock.position.set(p.x, p.y, p.z); this.rock.rotation.x += dt * 3; this.rock.rotation.y += dt * 2;
      this.trail.visible = false;
      // Its tail: fire streaming off it, and a trail of smoke left hanging in the air behind.
      for (let i = 0; i < 6; i++) {
        const o = new THREE.Vector3().randomDirection().multiplyScalar(0.5);
        this.fire.emit({ p: this.rock.position.clone().add(o), v: dir.clone().multiplyScalar(6 + Math.random() * 6).add(o), size: 2.6, grow: 0.8, life: 0.25 + Math.random() * 0.25, alpha: 0.85, color: 0xfff0c8, end: 0xff5010, fadeIn: 0.05 });
      }
      if (Math.random() < 0.9) this.dust(p.x, p.y, p.z, 0x5a524c, 1.4, 4.5 + Math.random() * 2, dir.clone().multiplyScalar(1.5), 4 + Math.random() * 2, 0.55, 0, { drag: 0.6 });
    }
    this.flash.intensity *= Math.exp(-dt * 4);
    // A storm darkens the sky, holds, and clears; a bolt flickers for a moment and lights everything up.
    if (this.darkFor > 0) {
      this.darkT += dt;
      const up = Math.min(1, this.darkT / 0.6), down = Math.min(1, Math.max(0, (this.darkFor - this.darkT) / 0.8));
      this.view.dark = Math.min(up, down);
      if (this.darkT >= this.darkFor) { this.darkFor = 0; this.view.dark = 0; }
    } else if (d instanceof TornadoStorm) this.view.dark = d.done ? 0 : 0.5 * d.level;     // a tornado comes with a dark sky
    else if (this.volcano) this.view.dark = 0.4 * Math.min(1, Math.max(0, this.volcano.ash) / 2, this.volcano.ash > 0 ? 1 : 0);   // and the ash dims it
    this.flashK *= Math.exp(-dt * 6);
    this.view.flash = this.flashK > 0.01 ? this.flashK : 0;
    if (this.bolt) {
      // The leader grows down for 0.1 s, then return strokes: full, dim, full, dim, full, fading by 0.7 s.
      this.boltT += dt;
      const t = this.boltT, grow = Math.min(1, t / 0.1);
      const strokes = t < 0.1 ? 0.5 : t < 0.18 ? 1 : t < 0.24 ? 0.25 : t < 0.32 ? 1 : t < 0.4 ? 0.3 : Math.max(0, 1 - (t - 0.4) / 0.3);
      for (const [core, halo] of this.bolt.userData.parts as THREE.Mesh[][]) {
        const n = core.geometry.index!.count;
        core.geometry.setDrawRange(0, Math.ceil(n * grow)); halo.geometry.setDrawRange(0, Math.ceil(halo.geometry.index!.count * grow));
        (core.material as THREE.MeshBasicMaterial).opacity = strokes; (halo.material as THREE.MeshBasicMaterial).opacity = 0.4 * strokes;
      }
      const lit = this.bolt.userData.far ? 0.35 * strokes : strokes;
      if (t > 0.1 && this.flashK < lit) this.flashK = lit;
      for (const o of this.bolt.children) if (o.userData.v) { const v = o.userData.v as THREE.Vector3; v.y -= 20 * dt; o.position.addScaledVector(v, dt); o.visible = t > 0.1 && t < 0.9; }
      if (t > 1) this.clearBolt();
    }
    // Sheet lightning: a faint flicker inside the clouds with the distant thunder.
    if (this.sheetT >= 0) { this.sheetT += dt; const t = this.sheetT; this.view.flash = Math.max(this.view.flash, t < 0.08 ? 0.25 : t > 0.15 && t < 0.22 ? 0.18 : 0); if (t > 0.3) this.sheetT = -1; }
    for (const c of this.craters) this.cool(c, dt);
    const light = this.light();
    this.smoke.scale = this.fire.scale = this.plume.scale = this.view.graphics === 'simple' ? 0.5 : 1;
    this.smoke.update(dt, this.view.camera, light); this.fire.update(dt, this.view.camera, 1);
    this.plume.mesh.visible = this.plume.count > 0; if (this.plume.count) this.plume.update(dt, this.view.camera, light);
    this.later = this.later.filter(l => (l.t -= dt) > 0 || (l.f(), false));

    // Debris: thrown, tumbling, a bounce on the ground, then it sinks away.
    if (d instanceof TornadoStorm) this.sweepScenery(d);
    else if (d instanceof Flood && !d.done) this.floodScenery(d);
    for (const f of this.faults) { f.t += dt; f.mesh.geometry.setDrawRange(0, Math.min(f.n, Math.ceil((f.t / 0.45) * f.n / 6) * 6)); }
    this.drawBeavers(dt, d instanceof Beavers ? d : null);
    this.drawEruption(dt, d instanceof Eruption ? d : null);
    if (!this.rew) this.lavaOn(dt);
    this.burnOn(dt, d);
    this.drawWave(d instanceof Tsunami && !d.done ? d : null);
    if (this.rew) this.rewindStep(dt); else { this.fall(dt, d); if (this.run) this.wreck.setGround(this.run.terrain); this.wreck.step(dt); }
    this.flyBirds(dt);
    this.view.dark = Math.max(this.view.dark, this.world.dark);
    this.moveShock(dt);
    this.rainOn(dt);
    this.view.sky?.setStorm(this.view.dark);
    // A tornado's chunks circle its funnel, closing in and climbing, then are flung out to fall.
    let k = 0;
    const storm = d instanceof TornadoStorm && !d.done ? d : null, base = storm?.base;
    for (const c of this.chunks) if (!c.from) c.from = c.p.clone();
    for (const c of this.rew ? [] : this.chunks) {
      if (!c.whirl) continue;
      c.whirl -= dt;
      if (!base || c.whirl <= 0) {
        const out = new THREE.Vector3(-Math.sin(c.at!), 0, Math.cos(c.at!)).multiplyScalar(7 + Math.random() * 5).add(new THREE.Vector3(Math.cos(c.at!), 0, Math.sin(c.at!)).multiplyScalar(3));
        c.v.set(out.x, 2 + Math.random() * 3, out.z); c.whirl = 0; c.landed = false;
        continue;
      }
      const ground = base.y, top = 6 + c.size * 20;
      c.orbit! += ((1.2 + (c.p.y - ground) * 0.18) - c.orbit!) * Math.min(1, dt * 2);
      c.at! += dt * (TORNADO_STORM.swirl / Math.max(1, c.orbit!)) * 1.2;
      c.p.set(base.x + Math.cos(c.at!) * c.orbit!, Math.min(ground + top, c.p.y + dt * (3 + c.size * 4)), base.z + Math.sin(c.at!) * c.orbit!);
      c.angle += c.spin * 2 * dt;
    }
    for (const c of this.rew ? [] : this.chunks) {
      if (c.whirl) continue;
      c.life -= dt;
      const floor = (this.run ? groundAt(this.run, c.p.x, c.p.z) : 0) + c.size * 0.6;
      if (!c.landed) {
        c.v.y -= FALL * dt; c.p.addScaledVector(c.v, dt); c.angle += c.spin * dt;
        if (c.p.y < floor) { c.p.y = floor; if (c.v.y < -3) { c.v.y *= -0.3; c.v.x *= 0.5; c.v.z *= 0.5; c.spin *= 0.5; } else c.landed = true; }
      }
    }
    for (const c of this.chunks) {
      this.q.setFromAxisAngle(c.axis, c.angle);
      this.m.compose(c.p, this.q, new THREE.Vector3(c.size * (c.long ?? 1), c.size * 0.7, c.size));
      this.chunkMesh.setColorAt(k, this.col.setHex(c.color));
      this.chunkMesh.setMatrixAt(k++, this.m);
    }
    this.chunkMesh.count = k;
    this.chunkMesh.instanceMatrix.needsUpdate = true;
    if (this.chunkMesh.instanceColor) this.chunkMesh.instanceColor.needsUpdate = true;

    // The tornado's funnel follows its base, turning and snaking. It forms by reaching down out of the cloud over its
    // first seconds (dust already whirling on the ground below), and lifts back into the cloud as it ends.
    if (d instanceof TornadoStorm && d.level > 0) {
      const b = d.base, lv = d.level, t = d.t, T = TORNADO_STORM.secs;
      const form = Math.min(1, t / 2.4), reach = Math.min(1 - Math.pow(1 - form, 2), Math.max(0, (T - t) / 1.2));
      this.funnel.visible = true; this.funnel.position.set(b.x, b.y, b.z); this.funnel.scale.set(0.6 + 0.4 * reach, 1, 0.6 + 0.4 * reach);
      for (const m of this.shells) { m.uniforms.uTime.value = t; m.uniforms.uLevel.value = Math.min(1, lv * 1.5); m.uniforms.uReach.value = 0.2 + 0.8 * reach; m.uniforms.uLight.value = this.light(); }
      this.funnel.rotation.z = Math.sin(t * 0.7) * 0.05; this.funnel.rotation.x = Math.cos(t * 0.5) * 0.05;
      // Dust and debris thrown up and round at its foot (more once the funnel touches down), and the cloud it hangs from.
      this.emitT += dt;
      while (this.emitT > 0.022) {
        this.emitT -= 0.022;
        // The debris cloud at its foot thickens as it goes: wider, taller and darker with each thing it has torn up.
        const thick = Math.min(1, t / T + this.fallers.length * 0.08), a = Math.random() * 2 * Math.PI, r = (1 + Math.random() * 2.5) * (1 + 0.6 * thick), foot = 0.35 + 0.65 * reach;
        if (Math.random() < foot) this.smoke.emit({ p: new THREE.Vector3(b.x + Math.cos(a) * r, b.y + 0.3, b.z + Math.sin(a) * r), v: new THREE.Vector3(Math.cos(a) * 2.5, (1 + Math.random() * 2.5) * foot * (1 + thick), Math.sin(a) * 2.5),
          size: 2 * lv, grow: (6 + Math.random() * 4) * lv * foot * (1 + 0.5 * thick), life: 1.8 + Math.random(), alpha: (0.7 + 0.2 * thick) * lv, color: Math.random() < 0.5 + 0.3 * thick ? 0x6a5a48 : 0x948470, drag: 0.8, orbit: { cx: b.x, cz: b.z, w: 2.2 } });
        // Wisps torn off the column's sides, whirling round it and climbing, so its outline is never clean.
        if (reach > 0.6 && Math.random() < 0.3) {
          const k = 0.08 + Math.random() * 0.5, a3 = Math.random() * 2 * Math.PI, fr = TORNADO_STORM.core * 0.55, r3 = (fr + (9 - fr) * Math.pow(k, 2.6)) * (0.9 + Math.random() * 0.4);
          this.smoke.emit({ p: new THREE.Vector3(b.x + Math.cos(a3) * r3, b.y + TORNADO_STORM.top * k, b.z + Math.sin(a3) * r3), v: new THREE.Vector3(0, 2.5, 0),
            size: 1.5 + 3 * k, grow: 3, life: 1.2, alpha: 0.4 * lv, color: k < 0.2 ? 0x6e6152 : 0x777b82, fadeIn: 0.3, drag: 0.5, orbit: { cx: b.x, cz: b.z, w: 2.6 } });
        }
        // The wall cloud: dark, slowly turning puffs over the funnel's wide top, hiding where the column meets the sky.
        if (Math.random() < 0.5) {
          const a2 = Math.random() * 2 * Math.PI, r2 = 3 + Math.random() * 13;
          this.smoke.emit({ p: new THREE.Vector3(b.x + Math.cos(a2) * r2, b.y + TORNADO_STORM.top * (0.72 + Math.random() * 0.25), b.z + Math.sin(a2) * r2), v: new THREE.Vector3(0, -0.2, 0),
            size: 9 + Math.random() * 4, grow: 14, life: 2.6, alpha: 0.85 * Math.min(1, lv * 1.5), color: Math.random() < 0.5 ? 0x50545c : 0x5e626a, fadeIn: 0.3, orbit: { cx: b.x, cz: b.z, w: 0.35 }, spin: 0.05 });
        }
      }
    } else this.funnel.visible = false;

    // The flood's water, a wide disc over the run that rises, ripples a little, and drains.
    if (d instanceof Flood && d.rise > 0.002) {
      this.water.visible = true;
      this.water.position.set(d.centre.x, d.surface + 0.03 * Math.sin(d.t * 2), d.centre.z);
      this.water.scale.setScalar(d.extent);
      const nm = (this.water.material as THREE.MeshStandardMaterial).normalMap!;
      nm.offset.set(d.t * 0.012, d.t * 0.02);
    } else this.water.visible = false;
    // Hailstones, where the physics has them; a melting one shrinks.
    let n = 0;
    if (d instanceof Hail) for (const h of d.stones) {
      const p = h.body.translation(), r = h.body.rotation(), s = (h.r / HAIL.r) * (h.hit >= 0 ? Math.max(0.2, 1 - (h.age - h.hit) / HAIL.melt) : 1);
      this.m.compose(new THREE.Vector3(p.x, p.y, p.z), this.q.set(r.x, r.y, r.z, r.w), new THREE.Vector3(s, s, s));
      this.hail.setMatrixAt(n++, this.m);
    }
    this.hail.count = n; this.hail.instanceMatrix.needsUpdate = true;
    // The drawn hail: streaks round the camera's target while it falls, on the same slant as the real stones.
    const ahead = d instanceof TornadoStorm && d.t > TORNADO_MORE.hailAt && d.t < TORNADO_MORE.hailAt + TORNADO_MORE.hail;
    // Hail ahead of the tornado: a short burst, leaving a scatter of ice in front of the funnel.
    if (ahead && this.run && this.ice.length < MAX_ICE && Math.random() < dt * 30) {
      const b = d.base, a = Math.random() * 2 * Math.PI, r = 4 + Math.random() * 22, x = b.x + d.dir.x * 10 + Math.cos(a) * r, z = b.z + d.dir.z * 10 + Math.sin(a) * r;
      this.ice.push({ p: new THREE.Vector3(x, groundAt(this.run, x, z) + 0.05, z), s: 0.08 + Math.random() * 0.1 });
    }
    const storming = (d instanceof Hail && d.t < HAIL.secs) || ahead;
    // On Snow a hailstorm comes as a blizzard (owner, 2026-12-22): driven nearly sideways, with snow blowing through.
    const blizzard = storming && d instanceof Hail && this.view.skinId === 'snow', slant = blizzard ? 1.1 : 0.28;
    if (blizzard && this.run) {
      this.snowT += dt;
      while (this.snowT > 0.03) {
        this.snowT -= 0.03;
        const c = this.view.target, a = Math.random() * 2 * Math.PI, r = Math.sqrt(Math.random()) * 30, x = c.x + Math.cos(a) * r - 12, z = c.z + Math.sin(a) * r;
        this.dust(x, groundAt(this.run, x, z) + 0.5 + Math.random() * 6, z, 0xf4f7fa, 2 + Math.random() * 2, 5, new THREE.Vector3(9 + Math.random() * 4, -0.6, (Math.random() - 0.5) * 2), 2.4, 0.38 * Math.min(1, d.t / 2), 0, { drag: 0.2 });
      }
    }
    if (storming) {
      const c = this.view.target, R = 32, top = c.y + 30, fall = 26 * dt;
      this.streakAt.forEach((p, i) => {
        if (!(p.x === p.x) || p.y < groundAt(this.run!, p.x, p.z)) {
          const a = Math.random() * 2 * Math.PI, r = Math.sqrt(Math.random()) * R;
          p.set(c.x + Math.cos(a) * r, (p.x === p.x ? top : c.y - 5 + Math.random() * 35), c.z + Math.sin(a) * r);
        } else { p.y -= fall; p.x += fall * slant; }
        this.q.setFromAxisAngle(Z_AXIS, Math.atan(slant));
        this.m.compose(p, this.q, ONE); this.streaks.setMatrixAt(i, this.m);
      });
      this.streaks.count = STREAKS; this.streaks.instanceMatrix.needsUpdate = true;
    } else this.streaks.count = 0;
    if ((d instanceof Hail || d instanceof TornadoStorm) && d.done && this.iceMelt < 0) this.iceMelt = 0;
    if (this.iceMelt >= 0) this.iceMelt += dt;
    const melt = this.iceMelt < 0 ? 1 : Math.max(0, 1 - this.iceMelt / 20);
    this.ice.forEach((c, i) => { this.m.compose(c.p, this.q.identity(), new THREE.Vector3(c.s * melt, c.s * 0.6 * melt, c.s * melt)); this.iceOnGround.setMatrixAt(i, this.m); });
    this.iceOnGround.count = melt > 0 ? this.ice.length : 0; this.iceOnGround.instanceMatrix.needsUpdate = true;
    if (melt <= 0 && this.ice.length) { this.ice = []; this.iceMelt = -1; }

    this.quakeLooks(dt, d);
    this.shake *= Math.exp(-dt * 3);
    const quake = d instanceof Earthquake ? d.level * 0.7 : d instanceof TornadoStorm ? d.level * 0.12 : d instanceof Eruption && !d.done ? d.level * 0.5 : 0;
    this.view.shake = Math.max(quake, this.world.shake, this.shake > 0.02 ? this.shake : 0);
  }

  /** Pieces drawn swaying just before they come down, with their pivot (the bottom of their middle). */
  private swaying = new Map<number, { meshes: THREE.Mesh[]; pivot: THREE.Vector3; axis: THREE.Vector3 }>();
  /** The ground wave: where it started and how long ago (null: none running). */
  private groundWave: { x: number; z: number; t: number } | null = null;
  private seaRest: number | null = null;
  private snowT = 0;
  /** Lava flows: a strip draped on the ground along each, glowing where it is fresh and cooling to black rock. */
  private lavaMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  private lavas: { mesh: THREE.Mesh; pts: P3[]; at: number; speed: number }[] = [];
  private lavaT = 0;
  private tideRest: number | null = null;
  private seaT = 0;
  /**
   * The earthquake as seen (owner, 2026-12-22): a piece about to come down sways on its base first; a wave runs out across
   * the ground from the fault, raising a ring of dust; the sea sloshes up and down its shores and settles.
   */
  private quakeLooks(dt: number, d: Disaster | null) {
    const q = d instanceof Earthquake && !d.done ? d : null;
    // Sway: the last AFTERSHOCK.wobble seconds before each piece's fall, growing, back and forth at 2.5 a second.
    const want = new Set<number>();
    if (q) for (const l of q.leaning) {
      const u = l.at - q.t;
      if (u <= 0 || u > AFTERSHOCK.wobble) continue;
      want.add(l.piece);
      let s = this.swaying.get(l.piece);
      if (!s) {
        const meshes = this.view.meshesOf(l.piece);
        if (!meshes.length) continue;
        const box = new THREE.Box3();
        for (const m of meshes) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox!); }
        const pivot = box.getCenter(new THREE.Vector3()); pivot.y = box.min.y;
        const a = Math.random() * Math.PI * 2;
        s = { meshes, pivot, axis: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)) };
        this.swaying.set(l.piece, s);
      }
      const k = 1 - u / AFTERSHOCK.wobble, ang = 0.06 * k * Math.sin(2 * Math.PI * 2.5 * q.t);
      this.q.setFromAxisAngle(s.axis, ang);
      const off = s.pivot.clone().sub(s.pivot.clone().applyQuaternion(this.q));
      for (const m of s.meshes) { m.quaternion.copy(this.q); m.position.copy(off); m.updateMatrix(); }
    }
    for (const [piece, s] of this.swaying) if (!want.has(piece)) { for (const m of s.meshes) { m.quaternion.identity(); m.position.set(0, 0, 0); m.updateMatrix(); } this.swaying.delete(piece); }
    // The ground wave: once, from the fault's middle as the main shock starts; a ring of dust running out at 14 m/s to 70.
    if (q && q.t < 0.2 && !this.groundWave) { const f = q.focus ?? this.view.target; this.groundWave = { x: f.x, z: f.z, t: 0 }; }
    if (!q) this.groundWave = null;
    const w = this.groundWave;
    if (w && this.run && w.t < 5) {
      const r0 = w.t * 14; w.t += dt; const r1 = w.t * 14;
      if (r1 > 4) {
        const n = Math.round((r1 * r1 - r0 * r0) * 0.035) + (Math.random() < 0.5 ? 1 : 0);
        for (let i = 0; i < n; i++) {
          const a = Math.random() * 2 * Math.PI, r = r0 + Math.random() * (r1 - r0), x = w.x + Math.cos(a) * r, z = w.z + Math.sin(a) * r;
          this.dust(x, groundAt(this.run, x, z) + 0.2, z, 0xa8977d, 1, 3.5, new THREE.Vector3(Math.cos(a) * 1.5, 1.4, Math.sin(a) * 1.5), 2.2, 0.28 * Math.max(0, 1 - r / 70));
        }
      }
    }
    // The sea sloshes: up and down its shores, every 3 s, dying away over 12 s from the first jolt.
    const sea = this.view.scene.getObjectByName('sea');
    if (sea) {
      if (q && q.t < 0.2 && this.seaRest === null) { this.seaRest = sea.position.y; this.seaT = 0; }
      if (this.seaRest !== null) {
        this.seaT += dt;
        const k = Math.min(1, this.seaT / 1.5) * Math.exp(-Math.max(0, this.seaT - 1.5) / 4);
        sea.position.y = this.seaRest + 0.35 * k * Math.sin(2 * Math.PI * this.seaT / 3);
        if (this.seaT > 16) { sea.position.y = this.seaRest; this.seaRest = null; }
      }
    }
  }

  /**
   * Rebuild played backward (owner, 2026-12-22): whatever fell flies back up to where it stood, rubble flies back into
   * the pieces it came from, craters and cracks close, fire goes out. The game lays the track again once `rewinding`
   * is over (then clear() takes the copies away and the real pieces are there in their place).
   */
  private rew: { t: number; secs: number; f: { p: THREE.Vector3; q: THREE.Quaternion }[]; c: { p: THREE.Vector3; size: number }[] } | null = null;
  /** Whether anything a disaster left is lying about, worth playing backward on a Rebuild. */
  get wreckage(): boolean { return this.lavas.length > 0 || this.fallers.length > 0 || this.wreck.parts.length > 0 || this.chunks.length > 0 || this.craters.length > 0 || this.faults.length > 0 || !!this.volcano; }
  get rewinding(): boolean { return !!this.rew; }
  /** How far a rewind has got, 0 to 1. */
  get rewound(): number { return this.rew ? this.rew.t / this.rew.secs : 0; }
  rewind(secs: number) {
    this.nextBreaks(true);
    this.rew = {
      t: 0, secs,
      f: this.fallers.map(f => ({ p: f.group.position.clone(), q: f.group.quaternion.clone() })),
      c: this.chunks.map(c => ({ p: c.p.clone(), size: c.size })),
    };
    this.flames = []; this.later = [];
    this.funnel.visible = false; this.water.visible = false; this.hail.count = 0; this.streaks.count = 0; this.clearBolt();
  }
  private rewindStep(dt: number) {
    const r = this.rew!;
    r.t = Math.min(r.secs, r.t + dt);
    const k = r.t / r.secs;
    this.creatures.rewind(k); this.wreck.gather(k);
    for (const l of this.lavas) l.mesh.geometry.setDrawRange(0, Math.min(l.mesh.geometry.drawRange.count, Math.floor((l.pts.length - 1) * (1 - k)) * 6));   // the lava runs back up into its bombs
    this.fallers.forEach((f, i) => {
      // Each starts a little after the last-fallen (the far ends of a long collapse first), and comes back up in an arc.
      const lag = 0.3 * (1 - i / Math.max(1, this.fallers.length)), u = Math.min(1, Math.max(0, (k - lag) / (1 - lag)));
      const e = u * u * (3 - 2 * u), from = r.f[i];
      f.group.position.lerpVectors(from.p, f.home.p, e); f.group.position.y += Math.sin(Math.PI * e) * Math.min(1.2, 0.3 * from.p.distanceTo(f.home.p));
      f.group.quaternion.slerpQuaternions(from.q, f.home.q, e);
    });
    this.chunks.forEach((c, i) => {
      const from = r.c[i]; if (!from || !c.from) return;
      const e = k * k * (3 - 2 * k);
      c.p.lerpVectors(from.p, c.from, e); c.p.y += Math.sin(Math.PI * e) * Math.min(1.5, 0.3 * from.p.distanceTo(c.from));
      c.size = from.size * (1 - 0.6 * e); c.angle -= c.spin * dt;
    });
    for (const c of this.craters) c.scale.setScalar(Math.max(0.001, 1 - k));
    for (const f of this.faults) { const m = f.mesh.material as THREE.MeshBasicMaterial; m.transparent = true; m.opacity = 1 - k; }
    if (this.volcano) { this.volcano.ash = 0; this.volcano.mesh.position.y = this.volcano.base - (this.volcano.tall + 15) * k * k; }
    this.patchMesh.count = k < 0.5 ? this.patchMesh.count : 0;
    if (r.t >= r.secs) this.rew = null;
  }

  /**
   * A disaster begins at (x, z) (owner, 2026-12-22: the world reacts, subtly): a few birds burst out of the trees near it
   * and fly off away from it, climbing. Only where there are trees with birds in them (not the Moon, Jupiter or Candy).
   */
  flush(x: number, z: number) {
    const skin = this.view.skinId;
    if (skin === 'moon' || skin === 'jupiter' || skin === 'candy') return;
    const trees = this.view.scenery.props().filter(pr => pr.group === 'tree' && Math.hypot(pr.x - x, pr.z - z) < 35);
    if (!trees.length) return;
    const flocks = Math.min(3, trees.length);
    for (let f = 0; f < flocks; f++) {
      const tr = trees[Math.floor(Math.random() * trees.length)], away = Math.atan2(tr.z - z, tr.x - x) + (Math.random() - 0.5) * 0.8;
      const n = 3 + Math.floor(Math.random() * 3), wait = f * 0.4 + Math.random() * 0.3;
      for (let i = 0; i < n && this.birds.length < MAX_BIRDS; i++) {
        const a = away + (Math.random() - 0.5) * 0.5, sp = 7 + Math.random() * 3;
        this.birds.push({
          p: new THREE.Vector3(tr.x + (Math.random() - 0.5) * tr.r, tr.y + tr.h * (0.6 + Math.random() * 0.3), tr.z + (Math.random() - 0.5) * tr.r),
          v: new THREE.Vector3(Math.cos(a) * sp, 3 + Math.random() * 2, Math.sin(a) * sp), t: 0, wait: wait + Math.random() * 0.25, ph: Math.random() * 6, s: 1.3 + Math.random() * 0.6,
        });
      }
    }
  }
  private flyBirds(dt: number) {
    let n = 0;
    const fwd = new THREE.Vector3(), sc = new THREE.Vector3();
    this.birds = this.birds.filter(b => b.t < 9);
    for (const b of this.birds) {
      if (b.wait > 0) { b.wait -= dt; continue; }
      b.t += dt;
      b.v.y += (0.6 - b.v.y) * Math.min(1, dt * 0.6);            // climbing steeply at first, then levelling off
      b.p.addScaledVector(b.v, dt);
      fwd.copy(b.v).setY(0).normalize();
      this.q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), fwd);
      const flap = Math.sin(b.t * 22 + b.ph), fade = Math.min(1, Math.max(0, (9 - b.t) / 2));
      sc.set(b.s * fade, b.s * fade * flap, b.s * fade);
      this.m.compose(b.p, this.q, sc); this.birdMesh.setMatrixAt(n++, this.m);
    }
    this.birdMesh.count = n; this.birdMesh.instanceMatrix.needsUpdate = true;
  }

  /** Takes everything away (Rebuild, or the run changed). */
  clear() {
    this.rew = null; this.birds = []; this.birdMesh.count = 0; this.rainFor = 0; this.dry = -1; this.puddles = []; if (this.rain) this.rain.geometry.setDrawRange(0, 0); if (this.puddleMesh) this.puddleMesh.count = 0; for (const p of this.rainAt) p.x = NaN; this.shockT = -1; if (this.shockRing) this.shockRing.visible = false;
    this.candy.clear(); this.creatures.clear(); this.world.clear();
    for (const sw of this.swaying.values()) for (const m of sw.meshes) { m.quaternion.identity(); m.position.set(0, 0, 0); m.updateMatrix(); }
    this.swaying.clear(); this.groundWave = null;
    for (const l of this.lavas) { this.group.remove(l.mesh); l.mesh.geometry.dispose(); }
    this.burning = [];
    this.lavas = [];
    const sea = this.view.scene.getObjectByName('sea');
    if (sea && this.seaRest !== null) sea.position.y = this.seaRest;
    this.seaRest = null;
    this.chunks = []; this.chunkMesh.count = 0;
    for (const f of this.fallers) { this.group.remove(f.group); for (const m of f.mats) m.dispose(); for (const g of f.geos ?? []) g.dispose(); }
    this.fallers = []; for (const l of this.over.values()) for (const o of l) { o.removeFromParent(); this.wreck.own(o); }
    this.over.clear(); this.queue = []; this.view.standing.clear(); this.spent = 0;
    this.wreck.clear3d(); this.piers = []; this.blow = null; this.explosions = 0;
    if (this.gone.size) this.view.scenery.restore();
    for (const f of this.faults) { this.group.remove(f.mesh); f.mesh.geometry.dispose(); (f.mesh.material as THREE.Material).dispose(); }
    this.faults = [];
    this.cut = null;
    this.flames = []; this.patches = []; this.patchFrom.clear(); this.charring = []; this.patchMesh.count = 0;
    this.gone.clear(); this.taken = 0;
    for (const c of this.craters) { this.group.remove(c); c.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); }); }
    this.craters = [];
    this.smoke.clear(); this.fire.clear(); this.plume.clear(); this.plume.mesh.visible = false; this.later = [];
    if (this.volcano) { this.group.remove(this.volcano.mesh); this.volcano.mesh.geometry.dispose(); (this.volcano.mesh.material as THREE.Material).dispose(); this.volcano = null; }
    this.bombMesh.count = 0;
    this.rock.visible = this.trail.visible = false; this.flash.intensity = 0;
    this.shake = 0; this.view.shake = 0;
    this.funnel.visible = false; this.water.visible = false; this.hail.count = 0; this.streaks.count = 0; this.ice = []; this.iceOnGround.count = 0; this.iceMelt = -1;
    this.clearBolt(); this.sheetT = -1; this.darkFor = 0; this.flashK = 0; this.view.dark = 0; this.view.flash = 0;
  }
}
