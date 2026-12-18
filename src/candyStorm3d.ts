/**
 * Drawing the candy storm (logic in core/candyStorm.ts): every sweet is a model you can name at a glance (peppermint
 * swirls, sugared gumdrops, striped jawbreakers, wrapped bonbons, swirl lollipops, candy canes), its colours in the
 * model itself so it reads the same at Simple, Nice and Best, and no textures. Each model is one instanced mesh (a few
 * colourways each), so the whole storm is about ten draws. The giant jawbreaker at the end is one mesh of its own.
 */
import * as THREE from 'three';
import { CANDY_KINDS, CANDY_STORM, type CandyKind, type CandyStorm } from './core/candyStorm';
import type { Disaster } from './core/disasters';

const MOST = CANDY_STORM.most, SHARDS = 48;
const GIANT_BANDS = [0xff3b8d, 0xffd23f, 0x3fb8ff, 0xffffff, 0x7ad14a, 0xff7a1a, 0xb44dff, 0xffffff, 0xff3b8d];
const WHITE = new THREE.Color(0xffffff);

/** Gives a geometry a colour per face (it is un-indexed first so neighbouring faces can differ). */
function paint(geo: THREE.BufferGeometry, color: (x: number, y: number, z: number, face: number) => THREE.ColorRepresentation): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, c = new Float32Array(p.count * 3), col = new THREE.Color();
  for (let f = 0; f < p.count / 3; f++) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 3; k++) { x += p.getX(f * 3 + k) / 3; y += p.getY(f * 3 + k) / 3; z += p.getZ(f * 3 + k) / 3; }
    col.set(color(x, y, z, f));
    for (let k = 0; k < 3; k++) col.toArray(c, (f * 3 + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let n = 0;
  for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const p of parts) {
    pos.set(p.attributes.position.array as Float32Array, o * 3);
    nor.set(p.attributes.normal.array as Float32Array, o * 3);
    col.set(p.attributes.color.array as Float32Array, o * 3);
    o += p.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** A swirl: alternating colours by angle, twisting outward from the middle (a peppermint or a lollipop face). */
const swirl = (a: number[], n: number, twist: number) => (x: number, _y: number, z: number) => {
  const ang = Math.atan2(z, x) + Math.hypot(x, z) * twist;
  return a[((Math.floor(((ang / (2 * Math.PI)) + 1) * n) % n) + n) % a.length];
};

/** A peppermint: a flat round sweet with a pinwheel of colour on both faces, its rim white. */
function mint(color: number): THREE.BufferGeometry {
  const s = swirl([color, 0xffffff], 8, 0);
  return paint(new THREE.CylinderGeometry(0.26, 0.26, 0.13, 32, 1), (x, y, z) => Math.abs(y) > 0.06 && Math.hypot(x, z) < 0.235 ? s(x, y, z) : 0xffffff);
}

/** A gumdrop: a sugared dome on a flat base (its colour per sweet; the sugar is pale crystals all over). */
function drop(): THREE.BufferGeometry {
  const prof = [[0, -0.2], [0.27, -0.2], [0.27, -0.15], [0.24, 0.0], [0.18, 0.13], [0.09, 0.21], [0, 0.23]];
  const g = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 24).toNonIndexed();
  g.computeVertexNormals();   // faceted on purpose: sugar crystals catching the light
  return paint(g, (_x, _y, _z, f) => ((f * 2654435761) >>> 0) % 5 < 2 ? 0xffffff : 0xc4c4c4);
}

/** A jawbreaker: a round ball in bright bands, top to bottom. */
function jaw(bands: number[], r = 0.24, seg = 24): THREE.BufferGeometry {
  return paint(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)), (_x, y) => bands[Math.min(bands.length - 1, Math.floor(((y / r) + 1) / 2 * bands.length))]);
}

/** A wrapped bonbon: a round sweet in shiny striped paper, twisted shut at both ends (along its own y). */
function bonbon(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(0.17, 18, 12); body.scale(1, 1.2, 1);
  const ends = [1, -1].map(s => {
    const c = new THREE.ConeGeometry(0.15, 0.2, 10, 1, true);
    c.translate(0, -0.1, 0); c.rotateX(s > 0 ? Math.PI : 0); c.translate(0, s * 0.22, 0);   // tip at the twist, flaring out
    return c;
  });
  const knot = [1, -1].map(s => { const k = new THREE.CylinderGeometry(0.035, 0.035, 0.08, 8); k.translate(0, s * 0.2, 0); return k; });
  const stripes = (x: number, _y: number, z: number) => (Math.floor((Math.atan2(z, x) / Math.PI + 1) * 6) % 2 ? 0xffffff : 0xd8d8d8);
  return join([paint(body, stripes), ...ends.map(e => paint(e, () => 0xffffff)), ...knot.map(k => paint(k, () => 0xbbbbbb))]);
}

/** A lollipop: a swirl disc on a white stick (along its own y, head up). */
function pop(colors: number[]): THREE.BufferGeometry {
  // Rings of small faces, so the colours can wind round in a real spiral (a fan of long wedges cannot).
  const s = swirl(colors, colors.length * 2, 22), faces = [1, -1].map(side => {
    const f = new THREE.RingGeometry(0, 0.21, 48, 7);
    if (side < 0) f.rotateY(Math.PI);
    f.translate(0, 0.24, side * 0.045);
    return paint(f, (x, y) => s(x, 0, y - 0.24));
  });
  const rim = new THREE.CylinderGeometry(0.21, 0.21, 0.09, 48, 1, true); rim.rotateX(Math.PI / 2); rim.translate(0, 0.24, 0);
  const stick = new THREE.CylinderGeometry(0.025, 0.025, 0.5, 8); stick.translate(0, -0.2, 0);
  return join([...faces, paint(rim, () => colors[0]), paint(stick, () => 0xfaf6ee)]);
}

/** A candy cane: a striped tube with a hook at the top (along its own y). */
function cane(color: number): THREE.BufferGeometry {
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.5, 0), new THREE.Vector3(0, 0.1, 0), new THREE.Vector3(0, 0.3, 0),
    new THREE.Vector3(0.06, 0.42, 0), new THREE.Vector3(0.15, 0.45, 0), new THREE.Vector3(0.23, 0.4, 0), new THREE.Vector3(0.25, 0.3, 0),
  ]);
  const tube = new THREE.TubeGeometry(path, 40, 0.06, 10, false);
  // Stripes wind round it: by how far along (u) plus the angle round it (v).
  const g = tube.toNonIndexed(), u2 = g.attributes.uv, c = new Float32Array(g.attributes.position.count * 3), col = new THREE.Color();
  for (let f = 0; f < c.length / 9; f++) {
    let u = 0, v = 0;
    for (let k = 0; k < 3; k++) { u += u2.getX(f * 3 + k) / 3; v += u2.getY(f * 3 + k) / 3; }
    col.set(Math.floor(u * 12 + v) % 2 ? color : 0xffffff);
    for (let k = 0; k < 3; k++) col.toArray(c, (f * 3 + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** The colourways of each kind; a sweet picks one by its number. `tint`: colours laid over the model per sweet instead. */
const MODELS: Record<CandyKind, { geos: THREE.BufferGeometry[]; tint?: number[] }> = {
  mint: { geos: [mint(0xe8202a), mint(0x1fa84a)] },
  drop: { geos: [drop()], tint: [0xff3b5c, 0xffb21f, 0x3ccf4e, 0x9a4dff, 0xff7a1a, 0xffe14a] },
  jaw: { geos: [jaw([0xff3b8d, 0xffd23f, 0x3fb8ff, 0x7ad14a, 0xff7a1a, 0xb44dff]), jaw([0xffffff, 0xff4f9a, 0xffffff, 0x4fc3ff, 0xffffff, 0xffd84f])] },
  bonbon: { geos: [bonbon()], tint: [0xffc83a, 0xff4f6d, 0x3fa8ff, 0xc45cff, 0x37c98b] },
  pop: { geos: [pop([0xff3b5c, 0xffd23f, 0x3fb8ff, 0x7ad14a]), pop([0xe8202a, 0xffffff])] },
  cane: { geos: [cane(0xe8202a), cane(0x1fa84a)] },
};

export class CandyStormView {
  readonly group = new THREE.Group();
  private meshes: { kind: CandyKind; way: number; mesh: THREE.InstancedMesh }[] = [];
  private giant: THREE.Mesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private spin = 0;
  private shardMesh: THREE.InstancedMesh;
  private shards: { p: THREE.Vector3; v: THREE.Vector3; floor: number; turn: THREE.Euler; s: number }[] = [];
  constructor() {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0 });
    for (const kind of CANDY_KINDS) MODELS[kind].geos.forEach((geo, way) => {
      const mesh = new THREE.InstancedMesh(geo, mat, MOST);
      mesh.count = 0; mesh.castShadow = true; mesh.frustumCulled = false;
      if (MODELS[kind].tint) mesh.setColorAt(0, WHITE);
      this.meshes.push({ kind, way, mesh });
      this.group.add(mesh);
    });
    this.giant = new THREE.Mesh(jaw(GIANT_BANDS, CANDY_STORM.giant.r, 48), mat);
    this.shardMesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.25, flatShading: true }), SHARDS);
    this.shardMesh.count = 0; this.shardMesh.castShadow = true; this.shardMesh.frustumCulled = false; this.shardMesh.setColorAt(0, WHITE);
    this.group.add(this.shardMesh);
    this.giant.castShadow = true; this.giant.visible = false;
    this.group.add(this.giant);
  }

  update(dt: number, d: Disaster | null) {
    const storm = d && d.kind === ('candy' as Disaster['kind']) ? d as unknown as CandyStorm : null;
    for (const o of this.meshes) o.mesh.count = 0;
    this.giant.visible = false;
    const sc = storm ? storm.scale : 0;
    // The shards: thrown, bouncing once, lying; gone with the rest of the sweets.
    this.shards.forEach((h, i) => {
      if (h.p.y > h.floor || h.v.y > 0) { h.v.y -= 20 * dt; h.p.addScaledVector(h.v, dt); h.turn.x += dt * 8; h.turn.y += dt * 5; }
      if (h.p.y < h.floor) { h.p.y = h.floor; h.v.multiplyScalar(0.3); h.v.y = Math.abs(h.v.y) > 1.5 ? -h.v.y : 0; }
      this.m.compose(h.p, this.q.setFromEuler(h.turn), this.s.setScalar(h.s * sc));
      this.shardMesh.setMatrixAt(i, this.m);
    });
    this.shardMesh.count = sc > 0 ? this.shards.length : 0; this.shardMesh.instanceMatrix.needsUpdate = true;
    if (!storm) { this.shards = []; return; }
    for (const w of storm.sweets) {
      const model = MODELS[w.kind], way = w.color % model.geos.length, o = this.meshes.find(x => x.kind === w.kind && x.way === way)!;
      const t = w.body.translation(), r = w.body.rotation(), k = w.size * sc;
      this.m.compose(this.p.set(t.x, t.y, t.z), this.q.set(r.x, r.y, r.z, r.w), this.s.set(k, k, k));
      const i = o.mesh.count++;
      o.mesh.setMatrixAt(i, this.m);
      if (model.tint) o.mesh.setColorAt(i, this.c.set(model.tint[Math.floor(w.color / model.geos.length) % model.tint.length]));
    }
    for (const o of this.meshes) {
      o.mesh.instanceMatrix.needsUpdate = true;
      if (o.mesh.instanceColor) o.mesh.instanceColor.needsUpdate = true;
    }
    // The giant, on its slanting fall (spinning).
    const f = storm.falling;
    if (f) {
      this.spin += dt * 2.5;
      this.giant.visible = true; this.giant.position.set(f.x, f.y, f.z); this.giant.rotation.set(this.spin, this.spin * 0.6, 0); this.giant.scale.setScalar(1);
    }
  }

  /** The giant jawbreaker shatters where it lands (at height y): shards of its bands thrown out, lying on the ground at `floor`. */
  burst(x: number, y: number, z: number, floor: number, r: number) {
    for (let i = 0; i < SHARDS; i++) {
      const a = Math.random() * 2 * Math.PI, sp = 3 + Math.random() * 6 * (r / 3);
      this.shards[i] = { p: new THREE.Vector3(x, y, z), v: new THREE.Vector3(Math.cos(a) * sp, 4 + Math.random() * 7, Math.sin(a) * sp), floor: floor + 0.1, turn: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0), s: 0.15 + Math.random() * 0.25 };
      this.shardMesh.setColorAt(i, this.c.set(GIANT_BANDS[i % GIANT_BANDS.length]));
    }
    if (this.shardMesh.instanceColor) this.shardMesh.instanceColor.needsUpdate = true;
  }

  clear() { for (const o of this.meshes) o.mesh.count = 0; this.giant.visible = false; this.shards = []; this.shardMesh.count = 0; }
}
