/**
 * Drawing disasters (the logic is in core/disasters.ts): the meteor and its trail, the flash, shock ring, smoke and crater
 * where it lands, and the debris of broken pieces. Debris is for show only: it never touches a marble. Kept cheap for an
 * iPad: one instanced mesh for every chunk, a handful of meshes for the rest, nothing that lives long.
 */
import * as THREE from 'three';
import type { Run } from './core/run';
import { BEAVERS, Beavers, TSUNAMI, Tsunami, Wildfire, Disaster, DisasterEvent, Earthquake, Flood, HAIL, Hail, METEOR, Meteor, TORNADO_STORM, TornadoStorm, groundAt, middleOf, pointsOf } from './core/disasters';
import type { View } from './view';
import type { Terrain } from './core/terrain';
import { plastic } from './looks';

/** Rubble stays until Rebuild; past this many chunks the oldest go. */
const MAX_CHUNKS = 900;
/** The tsunami's grid: squares from the front back toward the sea, and across. */
const WAVE_U = 48, WAVE_V = 36, WAVE_BACK = 80, WAVE_WIDE = 110;
/** Wildfire: flames (unlit cones) and burnt patches on the ground. */
const MAX_FLAMES = 160, MAX_PATCHES = 60;
/** Scenery props a disaster may take out of the instanced scenery to move: each one is a draw of its own. */
const TAKE = 14;
const Y_AXIS = new THREE.Vector3(0, 1, 0), Z_AXIS = new THREE.Vector3(0, 0, 1), ONE = new THREE.Vector3(1, 1, 1);
/** Drawn-only hail: streaks in the air at once, and stones lying on the ground. */
const STREAKS = 500, MAX_ICE = 500;
/** Debris falls faster than it would on Earth, so a wreck reads quickly. */
const FALL = 18;

/**
 * A broken piece coming down whole: a copy of its drawn meshes in a group turned about the piece's middle. It waits its
 * beat, tips and falls (or whirls round a tornado first), and when it touches the ground it settles flat, the way it
 * landed, and lies there until Rebuild. `pts` are a few of its points about the middle, to find its lowest; `axis` is its
 * longest direction, which ends up level.
 */
interface Faller {
  group: THREE.Group; pts: THREE.Vector3[]; axis: THREE.Vector3; mats: THREE.Material[]; geos?: THREE.BufferGeometry[];
  phase: 'wait' | 'lift' | 'fly' | 'settle' | 'rest'; wait: number;
  v: THREE.Vector3; w: THREE.Vector3; dir: THREE.Vector3;
  qFrom: THREE.Quaternion; qTo: THREE.Quaternion; pFrom: THREE.Vector3; pTo: THREE.Vector3; k: number;
  whirl: number; orbit: number; at: number;
}

interface Chunk {
  p: THREE.Vector3; v: THREE.Vector3; axis: THREE.Vector3; spin: number; angle: number; size: number; life: number; landed: boolean; color: number;
  /** A tornado's: seconds left whirling up round the funnel, the radius and angle it circles at, and how long it is (a length of tube, not a lump). */
  whirl?: number; orbit?: number; at?: number; long?: number;
}

export class DisasterView {
  private group = new THREE.Group();
  private chunks: Chunk[] = [];
  private fallers: Faller[] = [];
  /** The beavers, drawn in parts, each part one instanced mesh: body, head, tail, teeth, eyes (two each), nose, feet (four each), stick. */
  private beaverParts: THREE.InstancedMesh[] = [];
  /** Wildfire: flames burning till `until` (on the fire's clock), burnt patches, pieces charring, and the clock. */
  private flameMesh: THREE.InstancedMesh;
  private flames: { p: THREE.Vector3; s: number; until: number; ph: number; c: number }[] = [];
  private patchMesh: THREE.InstancedMesh;
  private patches: THREE.Vector3[] = [];
  private charring: { mats: THREE.MeshStandardMaterial[]; from: THREE.Color[]; t: number; burn: number; piece: number }[] = [];
  private fireT = 0;
  /** The tsunami's water: a grid laid out from its front back toward the sea, its heights set every frame. */
  private wave: THREE.Mesh;
  private smokeT = 0;
  private bt = 0;
  /** Scenery props this disaster has taken (moved as fallers) or hidden; at most TAKE taken, each is its own draw. */
  private gone = new Set<number>();
  private taken = 0;
  private postGeo = new THREE.CylinderGeometry(0.08, 0.08, 1, 12);       // as the drawn support posts (view.ts), in the kit's cream plastic
  private chunkMesh: THREE.InstancedMesh;
  private rock: THREE.Group;
  private trail: THREE.Mesh;
  private flash = new THREE.PointLight(0xffb060, 0, 60, 1.5);
  private ring: THREE.Mesh;
  private ringT = -1;
  private puffs: { mesh: THREE.Mesh; v: THREE.Vector3; t: number; slow?: boolean }[] = [];
  private craters: THREE.Object3D[] = [];
  private shake = 0;
  /** A storm: how long the sky stays dark and how far into it we are; the bolt and how long it has shown. */
  private darkFor = 0;
  private darkT = 0;
  private flashK = 0;
  private bolt: THREE.Group | null = null;
  /** The tornado: a funnel of gray bands that widen upward and turn, and a skirt of dust at the bottom. */
  private funnel: THREE.Group;
  private bands: THREE.Mesh[] = [];
  private dust: THREE.Mesh[] = [];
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
  /** Storm clouds overhead while the sky is dark: flattened gray puffs, more see-through the lighter the sky. */
  private clouds = new THREE.Group();
  private cloudMat = new THREE.MeshStandardMaterial({ color: 0x4a4f5a, transparent: true, opacity: 0, depthWrite: false, roughness: 1 });
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private col = new THREE.Color();

  constructor(private view: View) {
    view.scene.add(this.group);
    this.chunkMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.6, flatShading: true }), MAX_CHUNKS);
    this.chunkMesh.count = 0; this.chunkMesh.castShadow = true; this.chunkMesh.frustumCulled = false;
    this.group.add(this.chunkMesh);

    // The meteor: a dark lumpy rock glowing orange, inside a soft glow, with a fiery tail behind it.
    this.rock = new THREE.Group();
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 1), new THREE.MeshStandardMaterial({ color: 0x4a3328, emissive: 0xff4a10, emissiveIntensity: 0.7, roughness: 0.9, flatShading: true }));
    const glow = new THREE.Mesh(new THREE.SphereGeometry(2, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.rock.add(stone, glow);
    this.trail = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1, 14, 1, true).translate(0, -0.5, 0),
      new THREE.MeshBasicMaterial({ color: 0xff7a20, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.rock.visible = this.trail.visible = false;
    this.group.add(this.rock, this.trail, this.flash);

    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    this.ring.visible = false;
    this.group.add(this.ring);

    for (let i = 0; i < 26; i++) {
      const a = Math.random() * 2 * Math.PI, r = Math.sqrt(Math.random()) * 45, puff = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), this.cloudMat);
      puff.position.set(Math.cos(a) * r, (Math.random() - 0.5) * 3, Math.sin(a) * r); puff.scale.set(9 + Math.random() * 8, 2.5 + Math.random() * 2, 9 + Math.random() * 8);
      this.clouds.add(puff);
    }
    this.clouds.visible = false;
    this.group.add(this.clouds);

    this.funnel = new THREE.Group();
    const H = TORNADO_STORM.top, bandMat = (k: number) => new THREE.MeshStandardMaterial({ color: k % 2 ? 0x8f949c : 0xb7bcc4, transparent: true, opacity: 0.55, depthWrite: false, roughness: 1 });
    for (let i = 0; i < 18; i++) {
      const y = (i + 0.5) * (H / 18), r = TORNADO_STORM.core * 0.5 + Math.pow(y / H, 1.6) * 8;
      const band = new THREE.Mesh(new THREE.TorusGeometry(r, 0.35 + r * 0.12, 6, 20), bandMat(i));
      band.rotation.x = Math.PI / 2; band.position.y = y; band.userData.r = r; band.userData.k = i;
      this.funnel.add(band); this.bands.push(band);
    }
    for (let i = 0; i < 8; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color: 0xa89a86, transparent: true, opacity: 0.5, depthWrite: false, roughness: 1 }));
      puff.userData.a = (i / 8) * 2 * Math.PI; this.funnel.add(puff); this.dust.push(puff);
    }
    this.funnel.visible = false;
    this.group.add(this.funnel);

    this.water = new THREE.Mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2f7fd8, transparent: true, opacity: 0.55, roughness: 0.15, metalness: 0.1, depthWrite: false }));
    this.water.visible = false; this.water.renderOrder = 1000;
    this.group.add(this.water);
    this.hail = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(HAIL.r, 1), new THREE.MeshStandardMaterial({ color: 0xeaf6ff, roughness: 0.25, transparent: true, opacity: 0.9 }), HAIL.most);
    this.hail.count = 0; this.hail.frustumCulled = false; this.hail.castShadow = true;
    this.group.add(this.hail);
    this.streaks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 1.1, 0.06), new THREE.MeshBasicMaterial({ color: 0xf2f8ff, transparent: true, opacity: 0.55, depthWrite: false }), STREAKS);
    this.streaks.count = 0; this.streaks.frustumCulled = false;
    for (let i = 0; i < STREAKS; i++) this.streakAt.push(new THREE.Vector3());
    this.iceOnGround = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xf4fbff, roughness: 0.3 }), MAX_ICE);
    this.iceOnGround.count = 0; this.iceOnGround.frustumCulled = false; this.iceOnGround.receiveShadow = true;
    this.group.add(this.streaks, this.iceOnGround);
    this.flameMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(0.5, 1, 7).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }), MAX_FLAMES);
    this.flameMesh.count = 0; this.flameMesh.frustumCulled = false;
    this.patchMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3 }), MAX_PATCHES);
    this.patchMesh.count = 0; this.patchMesh.frustumCulled = false; this.patchMesh.receiveShadow = true;
    this.group.add(this.flameMesh, this.patchMesh);
    {
      const g = new THREE.PlaneGeometry(1, 1, WAVE_U, WAVE_V), n = g.getAttribute('position').count;
      g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
      this.wave = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.8, roughness: 0.15, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false }));
      this.wave.visible = false; this.wave.frustumCulled = false; this.group.add(this.wave);
    }
    const part = (geo: THREE.BufferGeometry, color: number, per = 1, rough = 0.8) => {
      const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color, roughness: rough, flatShading: true }), BEAVERS.most * per);
      im.count = 0; im.frustumCulled = false; im.castShadow = true; this.group.add(im); this.beaverParts.push(im);
    };
    part(new THREE.SphereGeometry(1, 12, 9), 0x8a5a32);              // body
    part(new THREE.SphereGeometry(1, 12, 9), 0x9b6a3e);              // head
    part(new THREE.BoxGeometry(1, 1, 1), 0x4a3426, 1, 0.6);          // tail
    part(new THREE.BoxGeometry(1, 1, 1), 0xfff6e0, 1, 0.3);          // teeth
    part(new THREE.SphereGeometry(1, 8, 6), 0x111111, 2, 0.2);       // eyes
    part(new THREE.SphereGeometry(1, 8, 6), 0x2a1a12, 1, 0.4);       // nose
    part(new THREE.SphereGeometry(1, 8, 6), 0x5e3c22, 4);            // feet
    part(new THREE.CylinderGeometry(1, 1, 1, 6), 0xb88a50, 1);       // the stick it takes home
  }

  /** Reacts to what the disaster just did. */
  private run: Run | null = null;
  /** The ground an earthquake has cut (null: the run's own), and the fault lines drawn racing across it. */
  private cut: Terrain | null = null;
  private faults: { mesh: THREE.Mesh; t: number; n: number }[] = [];
  handle(e: DisasterEvent, run: Run, d: Disaster | null = null) {
    this.run = this.cut ? Object.create(run, { terrain: { value: this.cut } }) as Run : run;
    run = this.run;
    if (e.type === 'break') this.broke(run, e.piece, e.wave ?? 0, e.toward ?? -1, d);
    else if (e.type === 'dark') { this.darkFor = e.secs; this.darkT = 0; }
    else if (e.type === 'strike') { this.strike(e.x, e.y, e.z); this.shake = Math.max(this.shake, 0.6); this.flash.position.set(e.x, e.y + 3, e.z); this.flash.intensity = 500; }
    else if (e.type === 'far') this.sheetT = 0;
    else if (e.type === 'crack') this.faultLine(run, e.points);
    else if (e.type === 'ignite') this.ignite(run, e.piece, e.burn);
    else if (e.type === 'fire') this.fireT = 0;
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
      for (let i = 1; i < pts.length; i++) for (let k = 0; k < 3; k++) {
        const u = (k + Math.random()) / 3, x = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * u, z = pts[i - 1].z + (pts[i].z - pts[i - 1].z) * u;
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: 0x9a8a76, transparent: true, opacity: 0.7, depthWrite: false, roughness: 1 }));
        mesh.position.set(x, groundAt(run, x, z) + 0.5, z); mesh.scale.setScalar(1);
        this.group.add(mesh);
        this.puffs.push({ mesh, v: new THREE.Vector3((Math.random() - 0.5) * 2, 2.5 + Math.random() * 2, (Math.random() - 0.5) * 2), t: 0 });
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
      // A few trees near the shaking topple, one after another.
      const near = this.view.scenery.props().filter(pr => pr.group === 'tree')
        .map(pr => ({ pr, k: Math.hypot(pr.x - this.view.target.x, pr.z - this.view.target.z) })).filter(o => o.k < 30).sort((a, b) => a.k - b.k);
      near.slice(0, 5).forEach((o, i) => { const a = Math.random() * 2 * Math.PI; this.knock(o.pr.id, new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), 1 + i * 1.5, 0.3); });
    }
    else if (e.type === 'hail') { this.iceMelt = -1; for (const p of this.streakAt) p.set(NaN, 0, 0); }
    else if (e.type === 'hailstone') {
      // A stone that lands near the ground leaves ice there, with a few drawn ones bouncing round it.
      const g = groundAt(run, e.x, e.z);
      if (e.y - g < 1.2 && this.ice.length < MAX_ICE) for (let k = 0; k < 3; k++) this.ice.push({ p: new THREE.Vector3(e.x + (Math.random() - 0.5) * 1.6, g + 0.05, e.z + (Math.random() - 0.5) * 1.6), s: 0.12 + Math.random() * 0.14 });
    }
    else if (e.type === 'impact') {
      const y = groundAt(run, e.x, e.z);
      this.flash.position.set(e.x, e.y + 2, e.z); this.flash.intensity = 400;
      this.ring.position.set(e.x, Math.max(y + 0.05, e.y - 0.5), e.z); this.ringT = 0; this.ring.visible = true;
      this.shake = 1.2;
      this.crater(run, e.x, e.z, e.r + 0.8);
      // Trees in the blast are knocked flat, away from the crater; anything small in it is gone.
      for (const pr of this.view.scenery.props()) {
        const dx = pr.x - e.x, dz = pr.z - e.z, dist = Math.hypot(dx, dz);
        if (dist > e.r * 2.2 + pr.r) continue;
        if (pr.group === 'tree') this.knock(pr.id, new THREE.Vector3(dx, 0, dz), 0, dist < e.r + 0.8 ? 3 : 1.2);
        else if (pr.group !== 'rock' || dist < e.r + 0.8) this.vanish(pr.id);
      }
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * 2 * Math.PI, mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: 0x8a817a, transparent: true, opacity: 0.7, depthWrite: false, roughness: 1 }));
        mesh.position.set(e.x, e.y, e.z); mesh.scale.setScalar(0.8);
        this.group.add(mesh);
        this.puffs.push({ mesh, v: new THREE.Vector3(Math.cos(a) * 3.5, 2 + Math.random() * 2, Math.sin(a) * 3.5), t: 0 });
      }
    }
  }

  /**
   * How a broken piece goes. The meteor smashes the piece it lands on; everything else comes down whole: knocked away
   * from the blast, struck and toppled by lightning, lifted by the tornado, or tipping toward the gap when what held it
   * up broke. A piece with nothing of its own to draw (railway and coaster lines) falls apart as before.
   */
  private broke(run: Run, piece: number, wave: number, toward: number, d: Disaster | null) {
    const c = middleOf(run, piece), dir = new THREE.Vector3();
    if (wave === 0 && d instanceof Meteor && piece === d.target) { this.debris(run, piece); return; }
    if (wave > 0 && toward >= 0) { const t = middleOf(run, toward); dir.set(t.x - c.x, 0, t.z - c.z); }
    else if (d instanceof Meteor) dir.set(c.x - d.at.x, 0, c.z - d.at.z);
    if (dir.lengthSq() < 1e-4) { const a = Math.random() * 2 * Math.PI; dir.set(Math.cos(a), 0, Math.sin(a)); }
    dir.normalize();
    const lift = wave === 0 && d instanceof TornadoStorm ? d : null;
    const made = this.whole(piece, dir, wave, lift, wave === 0 ? (d instanceof Meteor ? 4 : 1.5) : 0.6);
    if (!made) { if (lift) this.lifted(run, piece, lift); else this.debris(run, piece); return; }
    for (const post of this.view.postsOf(piece)) {
      const g = new THREE.Group(), m = new THREE.Mesh(this.postGeo, plastic(0xf4f1e8));
      m.scale.set(1, post.h, 1); m.castShadow = true; g.add(m); g.position.set(post.x, post.y, post.z);
      const half = post.h / 2;
      this.addFaller(g, [new THREE.Vector3(0, -half, 0), new THREE.Vector3(0, half, 0)], new THREE.Vector3(0, 1, 0), [], dir, wave, lift, 0.3);
    }
    if (d && !(d instanceof Meteor) && wave === 0 && !lift) this.debris(run, piece, 4);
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

  /** Makes the whole-piece copy of a piece and sets it going. False if the piece has nothing drawn of its own. */
  private whole(piece: number, dir: THREE.Vector3, wave: number, lift: TornadoStorm | null, push: number): boolean {
    const meshes = this.view.meshesOf(piece);
    if (!meshes.length) return false;
    const all: THREE.Vector3[] = [], v = new THREE.Vector3();
    for (const m of meshes) {
      const pos = m.geometry.getAttribute('position'), idx = m.geometry.getIndex();
      const n = idx ? idx.count : pos.count, step = Math.max(1, Math.floor(n / 150));
      for (let i = 0; i < n; i += step) { const k = idx ? idx.getX(i) : i; all.push(v.fromBufferAttribute(pos, k).clone()); }
    }
    if (!all.length) return false;
    const box = new THREE.Box3().setFromPoints(all), mid = box.getCenter(new THREE.Vector3());
    const group = new THREE.Group(), mats: THREE.Material[] = [];
    group.position.copy(mid);
    for (const m of meshes) {
      const mat = (m.material as THREE.MeshStandardMaterial).clone();
      mat.opacity = Math.min(1, mat.opacity + 0.2); mats.push(mat);
      const copy = new THREE.Mesh(m.geometry, mat);
      copy.position.copy(mid).negate(); copy.castShadow = true; group.add(copy);
      // What rides on the drawn mesh (a toy part's floor, rails, lip or flag; fixed3d.ts) comes along, sharing its shapes and materials.
      for (const c of m.children) copy.add(c.clone());
    }
    const pts = all.filter((_, i) => i % Math.max(1, Math.floor(all.length / 80)) === 0).map(p => p.sub(mid));
    // The longest direction: a few rounds of power iteration on the points' spread.
    let axis = new THREE.Vector3(1, 0.3, 0.2);
    for (let r = 0; r < 8; r++) {
      const next = new THREE.Vector3();
      for (const p of pts) next.addScaledVector(p, p.dot(axis));
      if (next.lengthSq() < 1e-9) break;
      axis = next.normalize();
    }
    this.addFaller(group, pts, axis, mats, dir, wave, lift, push);
    return true;
  }

  private addFaller(group: THREE.Group, pts: THREE.Vector3[], axis: THREE.Vector3, mats: THREE.Material[], dir: THREE.Vector3, wave: number, lift: TornadoStorm | null, push: number) {
    this.group.add(group);
    const up = new THREE.Vector3(0, 1, 0), b = lift?.base;
    this.fallers.push({
      group, pts, axis, mats, phase: lift ? 'lift' : 'wait', wait: wave * 0.35,
      v: dir.clone().multiplyScalar(push).setY(wave === 0 ? 1.5 : 0.3), w: new THREE.Vector3().crossVectors(up, dir).multiplyScalar(1.4 + Math.random() * 1.2 + (wave === 0 ? 1 : 0)),
      dir: dir.clone(), qFrom: new THREE.Quaternion(), qTo: new THREE.Quaternion(), pFrom: new THREE.Vector3(), pTo: new THREE.Vector3(), k: 0,
      whirl: 2.5 + Math.random() * 2, orbit: b ? Math.hypot(group.position.x - b.x, group.position.z - b.z) : 0, at: b ? Math.atan2(group.position.z - b.z, group.position.x - b.x) : 0,
    });
  }

  /** A piece catches: flames all along it and on the grass under it, a burnt patch, and it starts to char. Trees nearby burn black. */
  private ignite(run: Run, piece: number, burn: number) {
    const pts = pointsOf(run, piece), step = Math.max(1, Math.floor(pts.length / 10)), T = this.fireT;
    for (let i = 0; i < pts.length; i += step) {
      const q = pts[i], g = groundAt(run, q.x, q.z);
      if (this.flames.length < MAX_FLAMES) this.flames.push({ p: new THREE.Vector3(q.x, q.y - 0.4, q.z), s: 0.5 + Math.random() * 0.4, until: T + burn + 0.1, ph: Math.random() * 9, c: Math.random() });
      if (i % (2 * step) === 0) {
        if (this.flames.length < MAX_FLAMES) this.flames.push({ p: new THREE.Vector3(q.x + (Math.random() - 0.5) * 1.5, g, q.z + (Math.random() - 0.5) * 1.5), s: 0.8 + Math.random() * 0.6, until: T + burn + 2 + Math.random() * 2, ph: Math.random() * 9, c: Math.random() });
        if (this.patches.length < MAX_PATCHES) this.patches.push(new THREE.Vector3(q.x, g + 0.03, q.z).setComponent(1, g + 0.03));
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
          if (this.flames.length < MAX_FLAMES) this.flames.push({ p: new THREE.Vector3(pr.x, pr.y + pr.h * 0.4, pr.z), s: pr.h * 0.5, until: T + 2.5, ph: Math.random() * 9, c: Math.random() });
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
    this.flames.forEach((f, i) => {
      const k = Math.min(1, (f.until - T) / 0.6), w = 1 + 0.25 * Math.sin(T * 13 + f.ph), h = (1 + 0.35 * Math.sin(T * 9 + f.ph * 2)) * k;
      this.m.compose(v.copy(f.p), q.setFromAxisAngle(Y_AXIS, f.ph + T * 2), sc.set(f.s * w * k, f.s * 1.8 * h, f.s * w * k));
      this.flameMesh.setMatrixAt(i, this.m);
      this.flameMesh.setColorAt(i, this.col.setHSL(0.05 + 0.08 * (0.5 + 0.5 * Math.sin(T * 7 + f.ph)) * f.c, 1, 0.55));
    });
    this.flameMesh.count = this.flames.length; this.flameMesh.instanceMatrix.needsUpdate = true;
    if (this.flameMesh.instanceColor) this.flameMesh.instanceColor.needsUpdate = true;
    this.patches.forEach((p, i) => { this.m.compose(p, q.identity(), sc.set(1.3, 1, 1.3)); this.patchMesh.setMatrixAt(i, this.m); });
    this.patchMesh.count = this.patches.length; this.patchMesh.instanceMatrix.needsUpdate = true;
    for (const c of this.charring) {
      c.t += dt;
      const k = Math.min(1, c.t / c.burn);
      c.mats.forEach((m, i) => m.color.copy(c.from[i]).lerp(dark, k * 0.85));
    }
    // Smoke from the flames, every so often.
    if (this.flames.length && (this.smokeT -= dt) < 0 && d instanceof Wildfire) {
      this.smokeT = 0.25;
      const f = this.flames[Math.floor(Math.random() * this.flames.length)];
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: 0x55504c, transparent: true, opacity: 0.4, depthWrite: false, roughness: 1 }));
      mesh.position.copy(f.p).y += f.s * 1.5; mesh.scale.setScalar(0.6);
      this.group.add(mesh);
      this.puffs.push({ mesh, v: new THREE.Vector3(0.5 + Math.random() * 0.4, 1.8 + Math.random(), (Math.random() - 0.5) * 0.4), t: 0, slow: true });
    }
  }

  /** The tsunami: a wall of water with a white crest at its front, rolling in; then it sinks back to the sea. */
  private drawWave(d: Tsunami | null) {
    this.wave.visible = !!d;
    if (!d) return;
    const g = this.wave.geometry, pos = g.getAttribute('position') as THREE.BufferAttribute, col = g.getAttribute('color') as THREE.BufferAttribute;
    const F = d.front, dx = d.dir.x, dz = d.dir.z, c = d.centre, water = new THREE.Color(0x2f86c8), foam = new THREE.Color(0xf2fbff), k = new THREE.Color();
    const coming = d.t < TSUNAMI.come, behind = d.sea + (d.line - d.sea) * d.full;
    for (let j = 0, i = 0; j <= WAVE_V; j++) for (let q = 0; q <= WAVE_U; q++, i++) {
      // q = 0 at the far back, WAVE_U at the very lip of the front (3 past the crest).
      const u = -WAVE_BACK + (WAVE_BACK + 3) * (q / WAVE_U) ** 0.6, v = (j / WAVE_V - 0.5) * WAVE_WIDE;
      const x = c.x + dx * (F + u) - dz * v, z = c.z + dz * (F + u) + dx * v;
      const crest = coming ? TSUNAMI.crest * Math.exp(-(((u + 0.8) / 2.6) ** 2)) * (1 + 0.15 * Math.sin(v * 0.7 + d.t * 3)) : 0;
      let y = behind + crest;
      if (u > 0) y = behind + crest - (u / 3) ** 1.5 * (behind + crest - d.sea + 1.5);
      pos.setXYZ(i, x, y, z);
      const f = coming ? Math.max(0, 1 - Math.abs(u + 0.5) / 2.2) : 0;
      k.copy(water).lerp(foam, f); col.setXYZ(i, k.r, k.g, k.b);
    }
    pos.needsUpdate = true; col.needsUpdate = true; g.computeVertexNormals();
  }

  /**
   * The beavers: round brown bodies with a big head, two white teeth, a flat tail, waddling (a bob and a roll) as they
   * walk, nodding fast while they chew, and carrying a stick as they leave.
   */
  private drawBeavers(dt: number, d: Beavers | null) {
    this.bt += dt;
    const list = d ? d.beavers.filter(b => b.state !== 'gone' && b.state !== 'wait') : [];
    const [body, head, tail, teeth, eyes, nose, feet, stick] = this.beaverParts;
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
      base.compose(v.set(b.x, b.y + bob, b.z), q, sc.set(1.6, 1.6, 1.6));
      const nod = chew ? Math.sin(this.bt * 18) * 0.25 : 0;
      put(body, i, 0, 0.36, 0, 0.5, 0.36, 0.38);
      put(head, i, 0.48, 0.5 - nod * 0.3, 0, 0.26, 0.24, 0.25, 0, 0, -nod);
      put(tail, i, -0.62, 0.12, 0, 0.5, 0.06, 0.3, 0, 0, walking ? Math.sin(ph * 0.5) * 0.3 : 0.15);
      put(teeth, i, 0.7, 0.4 - nod * 0.35, 0, 0.04, 0.12, 0.1);
      put(eyes, 2 * i, 0.64, 0.6 - nod * 0.3, 0.1, 0.045, 0.05, 0.045);
      put(eyes, 2 * i + 1, 0.64, 0.6 - nod * 0.3, -0.1, 0.045, 0.05, 0.045);
      put(nose, i, 0.73, 0.52 - nod * 0.33, 0, 0.06, 0.05, 0.06);
      for (let k = 0; k < 4; k++) {
        const fx = k < 2 ? 0.25 : -0.22, fz = k % 2 ? 0.22 : -0.22, step = walking ? Math.sin(ph + (k === 0 || k === 3 ? 0 : Math.PI)) * 0.08 : 0;
        put(feet, 4 * i + k, fx + step, 0.06, fz, 0.12, 0.07, 0.09);
      }
      if (b.state === 'leave') put(stick, i, 0.72, 0.4, 0, 0.04, 1.3, 0.04, Math.PI / 2, 0, 0);
      else put(stick, i, 0, 0, 0, 0, 0, 0);
    });
    const counts = [1, 1, 1, 1, 2, 1, 4, 1];
    this.beaverParts.forEach((im, k) => { im.count = list.length * counts[k]; im.instanceMatrix.needsUpdate = true; });
  }

  /** Moves the whole pieces on: waiting, whirling, flying, settling flat. */
  private fall(dt: number, d: Disaster | null) {
    const storm = d instanceof TornadoStorm && !d.done ? d : null, base = storm?.base, run = this.run;
    const q = new THREE.Quaternion(), p = new THREE.Vector3(), a = new THREE.Vector3();
    for (const f of this.fallers) {
      const g = f.group;
      if (f.phase === 'wait') { if ((f.wait -= dt) <= 0) f.phase = 'fly'; continue; }
      if (f.phase === 'lift') {
        if (!base || (f.whirl -= dt) <= 0) {
          const t = new THREE.Vector3(-Math.sin(f.at), 0, Math.cos(f.at)), out = new THREE.Vector3(Math.cos(f.at), 0, Math.sin(f.at));
          f.v.copy(t.multiplyScalar(7 + Math.random() * 4)).addScaledVector(out, 3).setY(2 + Math.random() * 2);
          f.dir.copy(out); f.phase = 'fly'; continue;
        }
        f.orbit += ((1.5 + (g.position.y - base.y) * 0.2) - f.orbit) * Math.min(1, dt * 1.5);
        f.at += dt * (TORNADO_STORM.swirl / Math.max(1.5, f.orbit));
        g.position.set(base.x + Math.cos(f.at) * f.orbit, Math.min(base.y + 12, g.position.y + dt * 3), base.z + Math.sin(f.at) * f.orbit);
        g.quaternion.premultiply(q.setFromAxisAngle(a.set(0.3, 1, 0.2).normalize(), dt * 2.5));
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
        continue;
      }
      if (f.phase === 'settle') {
        f.k = Math.min(1, f.k + dt / 0.3);
        const e = 1 - (1 - f.k) ** 2;
        g.quaternion.slerpQuaternions(f.qFrom, f.qTo, e); g.position.lerpVectors(f.pFrom, f.pTo, e);
        if (f.k >= 1) f.phase = 'rest';
      }
    }
  }

  /**
   * The tornado tears a piece up: lengths of tube in its paint, and bits of its posts, caught in the funnel. They whirl up
   * round it for a few seconds (in update) and then fly out and fall, landing as rubble.
   */
  private lifted(run: Run, piece: number, d: TornadoStorm) {
    const pts = pointsOf(run, piece), color = run.colorOf(piece), n = Math.min(14, Math.max(7, Math.round(pts.length / 2))), b = d.base;
    for (let i = 0; i < n; i++) {
      if (this.chunks.length >= MAX_CHUNKS) this.chunks.shift();
      const at = pts[Math.floor((i + Math.random()) * pts.length / n) % pts.length], post = i % 4 === 3;
      this.chunks.push({
        p: new THREE.Vector3(at.x, at.y, at.z), v: new THREE.Vector3(),
        axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        spin: 2 + Math.random() * 4, angle: Math.random() * 6, size: post ? 0.12 : 0.28 + Math.random() * 0.22, life: 0, landed: false,
        color: post ? 0xe8e4da : color,
        whirl: 2.5 + Math.random() * 2.5, orbit: Math.hypot(at.x - b.x, at.z - b.z), at: Math.atan2(at.z - b.z, at.x - b.x), long: post ? 5 : 2 + Math.random() * 1.5,
      });
    }
  }

  /** A broken piece falls apart: chunks in its paint from all along it, thrown out and tumbling. */
  private debris(run: Run, piece: number, few = 0) {
    const pts = pointsOf(run, piece), color = run.colorOf(piece), n = few || Math.min(12, Math.max(6, Math.round(pts.length / 2)));
    for (let i = 0; i < n; i++) {
      if (this.chunks.length >= MAX_CHUNKS) this.chunks.shift();
      const at = pts[Math.floor((i + Math.random()) * pts.length / n) % pts.length];
      this.chunks.push({
        p: new THREE.Vector3(at.x + (Math.random() - 0.5) * 0.6, at.y + (Math.random() - 0.5) * 0.4, at.z + (Math.random() - 0.5) * 0.6),
        v: new THREE.Vector3((Math.random() - 0.5) * 6, 1.5 + Math.random() * 4, (Math.random() - 0.5) * 6),
        axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        spin: 3 + Math.random() * 6, angle: 0, size: 0.18 + Math.random() * 0.3, life: 3 + Math.random(), landed: false, color: i % 3 === 2 ? 0xe8e4da : color,
      });
    }
  }

  /**
   * A lightning bolt from the cloud base down to the point. Its path is made by splitting a straight line again and again
   * and nudging each new midpoint sideways (so it is jagged at every scale), and forks branch off it, thinner, ending in
   * mid-air. It is drawn as a thin white-hot core in a blue-white glow. It grows down from the cloud in a blink (the
   * leader), then flashes full and flickers a few times (return strokes) and fades.
   */
  private strike(x: number, y: number, z: number) {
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
    const top = new THREE.Vector3(x + (Math.random() - 0.5) * 10, y + 42, z + (Math.random() - 0.5) * 10), end = new THREE.Vector3(x, y, z);
    const main = jagged(top, end, 7, 0.55);
    const parts = [tube(main, 0.05, 0.16)];
    // Forks: off the upper two thirds, heading down and out, a third to a half as long as what is left below them.
    const forks = 4 + Math.floor(Math.random() * 4);
    for (let k = 0; k < forks; k++) {
      const i = Math.floor((0.05 + 0.6 * Math.random()) * main.length), s0 = main[i], left = s0.y - y;
      const dir = new THREE.Vector3((Math.random() - 0.5) * 1.6, -1, (Math.random() - 0.5) * 1.6).normalize();
      const pts = jagged(s0, s0.clone().addScaledVector(dir, left * (0.3 + Math.random() * 0.25)), 5, 0.6);
      parts.push(tube(pts, 0.022, 0.08));
      if (Math.random() < 0.5) { const j = Math.floor(pts.length * (0.3 + Math.random() * 0.4)), d2 = new THREE.Vector3((Math.random() - 0.5) * 2, -1, (Math.random() - 0.5) * 2).normalize(); parts.push(tube(jagged(pts[j], pts[j].clone().addScaledVector(d2, left * 0.15), 4, 0.6), 0.014, 0.05)); }
    }
    // Sparks where it lands.
    for (let i = 0; i < 14; i++) {
      const spark = new THREE.Mesh(new THREE.SphereGeometry(0.06, 4, 3), new THREE.MeshBasicMaterial({ color: 0xfff4c0 }));
      spark.position.copy(end); spark.userData.v = new THREE.Vector3((Math.random() - 0.5) * 8, 2 + Math.random() * 6, (Math.random() - 0.5) * 8);
      g.add(spark);
    }
    g.userData.parts = parts; g.userData.top = top.y; g.userData.end = end.y;
    this.bolt = g; this.boltT = 0;
    this.group.add(g);
  }

  private clearBolt() {
    if (!this.bolt) return;
    this.group.remove(this.bolt);
    this.bolt.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); });
    this.bolt = null;
  }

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
    const char = new THREE.Color(0x231c19), soil = new THREE.Color(0x5b4534), rim = new THREE.Color(0x8c7459), scorch = new THREE.Color(0x3b322b), dust = new THREE.Color(0xa39280);
    for (let i = 0; i <= RINGS; i++) {
      const u0 = (i / RINGS) ** 1.3 * OUT;
      for (let s = 0; s <= SEG; s++) {
        const a = (s / SEG) * 2 * Math.PI, u = u0 / wob[s], ray = rays[s];
        let h: number, alpha = 1;
        if (u < 1) { h = rimH * u ** 2.2 + 0.02; c.copy(char).lerp(soil, Math.min(1, u * 1.3)); if (u > 0.75) c.lerp(rim, (u - 0.75) * 4); }
        else if (u < 1.55) { const k = (u - 1) / 0.55; h = rimH * (1 - k * k * (3 - 2 * k)) * (0.85 + 0.3 * ray) + 0.03; c.copy(rim).lerp(dust, k * 0.6); }
        else { const k = (u - 1.55) / (OUT - 1.55); h = 0.03; c.copy(scorch).lerp(dust, ray * 0.6); alpha = Math.max(0, Math.min(1, (ray * 1.3 - k) * 1.6)) * (1 - k); }
        const px = Math.cos(a) * u0 * r, pz = Math.sin(a) * u0 * r;
        pos.push(px, groundAt(run, x + px, z + pz) + h, pz); col.push(c.r, c.g, c.b, alpha);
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
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 + 0.15 * r / 3, 0), new THREE.MeshStandardMaterial({ color: 0x2b2522, roughness: 0.9, emissive: 0xff5a10, emissiveIntensity: 1.6, flatShading: true }));
    stone.position.set(0, 0.12, 0); stone.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3); stone.castShadow = true;
    const glow = new THREE.Mesh(new THREE.CircleGeometry(r * 0.5, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff6a20, transparent: true, opacity: 0.8, depthWrite: false }));
    glow.position.y = 0.06;
    const mid = new THREE.Group(); mid.position.y = y0; mid.add(stone, glow);
    // Rocks thrown out onto the rim and beyond.
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x6e6258, roughness: 1, flatShading: true });
    for (let k = 0; k < 18; k++) {
      const a = Math.random() * 2 * Math.PI, d = r * (1.1 + Math.random() * 1.4), sz = 0.1 + Math.random() * 0.22;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(sz, 0), rockMat);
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
      u.smoke = 0.7;
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: u.age < 4 ? 0x5a5450 : 0x9a948e, transparent: true, opacity: 0.4, depthWrite: false, roughness: 1 }));
      mesh.position.set(c.position.x + (Math.random() - 0.5) * u.r, u.y + 0.5, c.position.z + (Math.random() - 0.5) * u.r);
      mesh.scale.setScalar(0.6);
      this.group.add(mesh);
      this.puffs.push({ mesh, v: new THREE.Vector3(0.6 + Math.random() * 0.4, 1.6 + Math.random(), (Math.random() - 0.5) * 0.4), t: 0, slow: true });
    }
  }

  /** Moves everything on by `dt` seconds of screen time. */
  update(dt: number, d: Disaster | null) {
    // The meteor, while it is falling.
    const falling = d instanceof Meteor && d.t < METEOR.fall;
    this.rock.visible = this.trail.visible = falling;
    if (falling) {
      const p = d.rock, dir = new THREE.Vector3(d.from.x - d.at.x, d.from.y - d.at.y, d.from.z - d.at.z).normalize();
      this.rock.position.set(p.x, p.y, p.z); this.rock.rotation.x += dt * 3; this.rock.rotation.y += dt * 2;
      this.trail.position.copy(this.rock.position);
      this.trail.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
      this.trail.scale.set(1, 6 + 10 * Math.min(1, d.t / 0.6), 1);
    }
    this.flash.intensity *= Math.exp(-dt * 4);
    // A storm darkens the sky, holds, and clears; a bolt flickers for a moment and lights everything up.
    if (this.darkFor > 0) {
      this.darkT += dt;
      const up = Math.min(1, this.darkT / 0.6), down = Math.min(1, Math.max(0, (this.darkFor - this.darkT) / 0.8));
      this.view.dark = Math.min(up, down);
      if (this.darkT >= this.darkFor) { this.darkFor = 0; this.view.dark = 0; }
    }
    this.clouds.visible = this.view.dark > 0.01;
    if (this.clouds.visible) { this.clouds.position.set(this.view.target.x, this.view.target.y + 30, this.view.target.z); this.clouds.rotation.y += dt * 0.02; this.cloudMat.opacity = 0.85 * this.view.dark; }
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
      if (t > 0.1 && this.flashK < strokes) this.flashK = strokes;
      for (const o of this.bolt.children) if (o.userData.v) { const v = o.userData.v as THREE.Vector3; v.y -= 20 * dt; o.position.addScaledVector(v, dt); o.visible = t > 0.1 && t < 0.9; }
      if (t > 1) this.clearBolt();
    }
    // Sheet lightning: a faint flicker inside the clouds with the distant thunder.
    if (this.sheetT >= 0) { this.sheetT += dt; const t = this.sheetT; this.view.flash = Math.max(this.view.flash, t < 0.08 ? 0.25 : t > 0.15 && t < 0.22 ? 0.18 : 0); if (t > 0.3) this.sheetT = -1; }
    if (this.ringT >= 0) {
      this.ringT += dt;
      const k = this.ringT / 0.9;
      this.ring.scale.setScalar(1 + k * 14);
      (this.ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.8 * (1 - k));
      if (k >= 1) { this.ringT = -1; this.ring.visible = false; }
    }
    for (const c of this.craters) this.cool(c, dt);
    this.puffs = this.puffs.filter(p => {
      p.t += dt; const life = p.slow ? 6 : 2.5;
      if (!p.slow) p.v.multiplyScalar(Math.exp(-dt * 1.2));
      p.mesh.position.addScaledVector(p.v, dt); p.mesh.scale.setScalar(p.slow ? 0.6 + p.t * 0.7 : 0.8 + p.t * 1.6);
      const mat = p.mesh.material as THREE.MeshStandardMaterial; mat.opacity = Math.max(0, (p.slow ? 0.35 : 0.7) * (1 - p.t / life));
      if (p.t < life) return true;
      this.group.remove(p.mesh); p.mesh.geometry.dispose(); mat.dispose();
      return false;
    });

    // Debris: thrown, tumbling, a bounce on the ground, then it sinks away.
    if (d instanceof TornadoStorm) this.sweepScenery(d);
    else if (d instanceof Flood && !d.done) this.floodScenery(d);
    for (const f of this.faults) { f.t += dt; f.mesh.geometry.setDrawRange(0, Math.min(f.n, Math.ceil((f.t / 0.45) * f.n / 6) * 6)); }
    this.drawBeavers(dt, d instanceof Beavers ? d : null);
    this.burnOn(dt, d);
    this.drawWave(d instanceof Tsunami && !d.done ? d : null);
    this.fall(dt, d);
    this.view.sky?.setStorm(this.view.dark);
    // A tornado's chunks circle its funnel, closing in and climbing, then are flung out to fall.
    let k = 0;
    const storm = d instanceof TornadoStorm && !d.done ? d : null, base = storm?.base;
    for (const c of this.chunks) {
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
    for (const c of this.chunks) {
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

    // The tornado's funnel follows its base, turning, with each band wobbling a little off the axis.
    if (d instanceof TornadoStorm && d.level > 0) {
      const b = d.base, lv = d.level, t = d.t;
      this.funnel.visible = true; this.funnel.position.set(b.x, b.y, b.z); this.funnel.scale.set(0.3 + 0.7 * lv, lv, 0.3 + 0.7 * lv);
      for (const band of this.bands) {
        const k = band.userData.k as number;
        band.position.x = Math.sin(t * 1.3 + k * 0.4) * k * 0.08; band.position.z = Math.cos(t * 1.1 + k * 0.35) * k * 0.08;
        band.rotation.z = t * (4 - k * 0.12);
      }
      for (const p of this.dust) {
        const a = (p.userData.a as number) + t * 3, r = 2.5 + Math.sin(t * 2 + a) * 0.6;
        p.position.set(Math.cos(a) * r, 0.6 + Math.sin(t * 5 + a) * 0.3, Math.sin(a) * r); p.scale.setScalar(1 + 0.4 * Math.sin(t * 3 + a));
      }
    } else this.funnel.visible = false;

    // The flood's water, a wide disc over the run that rises, ripples a little, and drains.
    if (d instanceof Flood && d.rise > 0.002) {
      this.water.visible = true;
      this.water.position.set(d.centre.x, d.surface + 0.03 * Math.sin(d.t * 2), d.centre.z);
      this.water.scale.setScalar(d.extent);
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
    const storming = d instanceof Hail && d.t < HAIL.secs;
    if (storming) {
      const c = this.view.target, R = 32, top = c.y + 30, fall = 26 * dt;
      this.streakAt.forEach((p, i) => {
        if (!(p.x === p.x) || p.y < groundAt(this.run!, p.x, p.z)) {
          const a = Math.random() * 2 * Math.PI, r = Math.sqrt(Math.random()) * R;
          p.set(c.x + Math.cos(a) * r, (p.x === p.x ? top : c.y - 5 + Math.random() * 35), c.z + Math.sin(a) * r);
        } else { p.y -= fall; p.x += fall * 0.28; }
        this.q.setFromAxisAngle(Z_AXIS, 0.27);
        this.m.compose(p, this.q, ONE); this.streaks.setMatrixAt(i, this.m);
      });
      this.streaks.count = STREAKS; this.streaks.instanceMatrix.needsUpdate = true;
    } else this.streaks.count = 0;
    if (d instanceof Hail && d.done && this.iceMelt < 0) this.iceMelt = 0;
    if (this.iceMelt >= 0) this.iceMelt += dt;
    const melt = this.iceMelt < 0 ? 1 : Math.max(0, 1 - this.iceMelt / 20);
    this.ice.forEach((c, i) => { this.m.compose(c.p, this.q.identity(), new THREE.Vector3(c.s * melt, c.s * 0.6 * melt, c.s * melt)); this.iceOnGround.setMatrixAt(i, this.m); });
    this.iceOnGround.count = melt > 0 ? this.ice.length : 0; this.iceOnGround.instanceMatrix.needsUpdate = true;
    if (melt <= 0 && this.ice.length) { this.ice = []; this.iceMelt = -1; }

    this.shake *= Math.exp(-dt * 3);
    const quake = d instanceof Earthquake ? d.level * 0.7 : d instanceof TornadoStorm ? d.level * 0.12 : 0;
    this.view.shake = Math.max(quake, this.shake > 0.02 ? this.shake : 0);
  }

  /** Takes everything away (Rebuild, or the run changed). */
  clear() {
    this.chunks = []; this.chunkMesh.count = 0;
    for (const f of this.fallers) { this.group.remove(f.group); for (const m of f.mats) m.dispose(); for (const g of f.geos ?? []) g.dispose(); }
    this.fallers = [];
    if (this.gone.size) this.view.scenery.restore();
    for (const f of this.faults) { this.group.remove(f.mesh); f.mesh.geometry.dispose(); (f.mesh.material as THREE.Material).dispose(); }
    this.faults = [];
    this.cut = null;
    this.flames = []; this.patches = []; this.charring = []; this.flameMesh.count = 0; this.patchMesh.count = 0;
    this.gone.clear(); this.taken = 0;
    for (const c of this.craters) { this.group.remove(c); c.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); }); }
    this.craters = [];
    for (const p of this.puffs) { this.group.remove(p.mesh); p.mesh.geometry.dispose(); (p.mesh.material as THREE.Material).dispose(); }
    this.puffs = [];
    this.rock.visible = this.trail.visible = this.ring.visible = false; this.ringT = -1; this.flash.intensity = 0;
    this.shake = 0; this.view.shake = 0;
    this.funnel.visible = false; this.water.visible = false; this.hail.count = 0; this.streaks.count = 0; this.ice = []; this.iceOnGround.count = 0; this.iceMelt = -1;
    this.clearBolt(); this.sheetT = -1; this.darkFor = 0; this.flashK = 0; this.view.dark = 0; this.view.flash = 0;
  }
}
