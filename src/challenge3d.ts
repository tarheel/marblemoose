import * as THREE from 'three';
import type { Places } from './core/challenge';

const GOLD = 0xffc21a, GREEN = 0x3ccf5a, RED = 0xff4a3d;

/**
 * Drawing for challenge mode (core/challenge.ts): gold rings the track must pass through, the glowing target circle on
 * the ground with an arrow bobbing over it, and big trees standing where the run may not go. Drawing only: none of it is
 * solid, and marbles never touch it. Rings and the circle turn green once that goal is met.
 */
export class ChallengeView {
  readonly group = new THREE.Group();
  private rings: THREE.Mesh[] = [];
  /** Each ring's pole and the spot on the ground under it, colored with the ring. */
  private stands: THREE.Mesh[][] = [];
  private circle: { disk: THREE.Mesh; edge: THREE.Mesh; arrow: THREE.Mesh; pillar: THREE.Mesh; y: number } | null = null;
  /** The drop line: from where the finish is (or would go) straight down to a spot on the ground. */
  private drop: { line: THREE.LineSegments; spot: THREE.Mesh } | null = null;
  private t = 0;
  /** The ghost-piece hint: a glowing see-through track where the next piece of the solution goes. */
  private ghost: THREE.Group | null = null;

  constructor(scene: THREE.Scene) {
    this.group.name = 'challenge';
    scene.add(this.group);
  }

  /** Shows a level's rings, circle and trees; null clears them. */
  show(p: Places | null) {
    for (const c of [...this.group.children]) {
      this.group.remove(c);
      c.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    }
    this.rings = []; this.stands = []; this.circle = null; this.ghost = null; this.drop = null;
    if (!p) return;
    for (const r of p.rings) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r.r, 0.14, 12, 48), glow(GOLD));
      const d = new THREE.Vector3(Math.cos(r.pitch) * Math.cos(r.yaw), Math.sin(r.pitch), Math.cos(r.pitch) * Math.sin(r.yaw));
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize());
      ring.position.set(r.x, r.y, r.z);
      ring.castShadow = true;
      this.group.add(ring); this.rings.push(ring);
      // A ring floating in the air is hard to judge (beta test 2): a thin pole down to the ground and a glowing spot
      // there show where it stands and how high it is.
      const bottom = r.y - r.r * Math.cos(r.pitch), tall = bottom - r.ground;
      const stand: THREE.Mesh[] = [];
      if (tall > 0.3) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, tall, 8), glow(GOLD, 0.7));
        pole.position.set(r.x, r.ground + tall / 2, r.z);
        this.group.add(pole); stand.push(pole);
      }
      const spot = new THREE.Mesh(new THREE.RingGeometry(r.r * 0.55, r.r * 0.75, 40), glow(GOLD, 0.6));
      const shade = new THREE.Mesh(new THREE.CircleGeometry(r.r * 0.75, 40), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }));
      for (const m of [shade, spot]) { m.rotation.x = -Math.PI / 2; m.position.set(r.x, r.ground + (m === spot ? 0.07 : 0.06), r.z); m.renderOrder = 2; this.group.add(m); }
      stand.push(spot);
      this.stands.push(stand);
    }
    if (p.circle) {
      const c = p.circle, y = c.y + 0.06;
      const disk = new THREE.Mesh(new THREE.CircleGeometry(c.r, 40), glow(GOLD, 0.28));
      const edge = new THREE.Mesh(new THREE.RingGeometry(c.r - 0.22, c.r, 48), glow(GOLD, 0.95));
      for (const m of [disk, edge]) { m.rotation.x = -Math.PI / 2; m.position.set(c.x, y + (m === edge ? 0.01 : 0), c.z); m.renderOrder = 2; this.group.add(m); }
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.3, 20), glow(GOLD));
      arrow.rotation.x = Math.PI;                                    // pointing down at the circle
      arrow.position.set(c.x, y + 6, c.z);
      this.group.add(arrow);
      // A soft column of light standing on the circle, so from a low or slanted camera it is still plain whether the
      // finish is over it: the finish sits inside the light or outside it.
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(c.r, c.r, PILLAR_H, 40, 1, true), pillarMaterial(GOLD));
      pillar.position.set(c.x, y + PILLAR_H / 2, c.z); pillar.renderOrder = 1;
      this.group.add(pillar);
      this.circle = { disk, edge, arrow, pillar, y };
      // The drop line and its spot on the ground (placed by setDrop).
      const line = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.45, gapSize: 0.3, transparent: true, opacity: 0.95, depthTest: false }));
      const spot = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.7, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: false, side: THREE.DoubleSide }));
      spot.rotation.x = -Math.PI / 2;
      line.renderOrder = spot.renderOrder = 4; line.visible = spot.visible = false;
      this.group.add(line, spot);
      this.drop = { line, spot };
    }
    for (const z of p.zones) this.group.add(tree(z.x, z.z, z.r, z.y));
  }

  /**
   * Marks met goals green: `rings[k]` for each ring, `circle` for the circle. `missed`: the run is finished and its
   * finish is not in the circle, so the circle turns red (from the usual camera a finish just beside it can look like a hit).
   */
  setMet(rings: boolean[], circle: boolean, missed = false) {
    this.rings.forEach((m, k) => { for (const x of [m, ...(this.stands[k] ?? [])]) paint(x, rings[k] ? GREEN : GOLD); });
    if (this.circle) {
      const col = circle ? GREEN : missed ? RED : GOLD;
      for (const m of [this.circle.disk, this.circle.edge, this.circle.arrow]) paint(m, col);
      (this.circle.pillar.material as THREE.ShaderMaterial).uniforms.color.value.setHex(col);
    }
  }

  /**
   * The drop line: a dashed line from `at` (the finish, or where a Finish added now would sit) straight down to the
   * ground at `ground`, with a spot there. Green when the spot is in the circle. Null hides it.
   */
  setDrop(at: { x: number; y: number; z: number } | null, ground: number, inside: boolean) {
    const d = this.drop; if (!d) return;
    d.line.visible = d.spot.visible = !!at;
    if (!at) return;
    const top = at.y, bottom = ground + 0.08;
    d.line.geometry.setAttribute('position', new THREE.Float32BufferAttribute([at.x, top, at.z, at.x, bottom, at.z], 3));
    d.line.geometry.computeBoundingSphere();
    d.line.computeLineDistances();
    d.spot.position.set(at.x, bottom, at.z);
    const col = inside ? GREEN : 0xffffff;
    (d.line.material as THREE.LineDashedMaterial).color.setHex(col);
    (d.spot.material as THREE.MeshBasicMaterial).color.setHex(col);
  }

  /**
   * Shows the ghost piece: the hint piece's track (its middle line, from Run.centerOf) as a glowing see-through tube with
   * a soft wide halo, pulsing. Null takes it away.
   */
  setGhost(lines: number[][] | null) {
    if (this.ghost) {
      this.group.remove(this.ghost);
      this.ghost.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
      this.ghost = null;
    }
    if (!lines?.length) return;
    const g = this.ghost = new THREE.Group();
    for (const line of lines) {
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k + 2 < line.length; k += 3) pts.push(new THREE.Vector3(line[k], line[k + 1], line[k + 2]));
      if (pts.length < 2) continue;
      const curve = new THREE.CatmullRomCurve3(pts), n = Math.max(8, pts.length * 2);
      for (const [r, o] of [[0.42, 0.75], [1.0, 0.25]] as const) {
        const m = new THREE.Mesh(new THREE.TubeGeometry(curve, n, r, 12, false), new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: o, depthWrite: false }));
        m.renderOrder = 3; m.userData.base = o; g.add(m);
      }
    }
    this.group.add(g);
  }

  update(dt: number) {
    this.t += dt;
    if (this.ghost) for (const m of this.ghost.children) ((m as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = m.userData.base * (0.65 + 0.35 * Math.sin(this.t * 5));
    if (this.circle) this.circle.arrow.position.y = this.circle.y + 5.5 + Math.sin(this.t * 3) * 0.5;
    for (const r of this.rings) (r.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.55 + Math.sin(this.t * 4) * 0.2;
  }
}

/** How tall the circle's column of light stands. */
const PILLAR_H = 26;
/** See-through light that fades out going up; drawn from both sides, never hiding what is behind it. */
function pillarMaterial(color: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) } },
    vertexShader: 'varying float vUp; void main() { vUp = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 color; varying float vUp; void main() { gl_FragColor = vec4(color, 0.32 * pow(1.0 - vUp, 1.6)); }',
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
}

function glow(color: number, opacity = 1): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.3, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
}
function paint(m: THREE.Mesh, color: number) {
  const mat = m.material as THREE.MeshStandardMaterial;
  mat.color.setHex(color); mat.emissive.setHex(color);
}

/** A big round-topped tree filling a zone of radius r, standing on the ground at height y. */
function tree(x: number, z: number, r: number, y: number): THREE.Group {
  const g = new THREE.Group(), h = 3 + r * 1.6;                 // its top is near zoneTop in core/challenge.ts
  const bark = new THREE.MeshStandardMaterial({ color: 0x7a4b25, roughness: 0.9 });
  const leaf = new THREE.MeshStandardMaterial({ color: 0x2f8f3a, roughness: 0.8, flatShading: true });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.16, r * 0.22, h, 10), bark);
  trunk.position.y = h / 2; trunk.castShadow = true; g.add(trunk);
  const blobs: [number, number, number, number][] = [[0, h, 0, r * 0.75], [r * 0.45, h - r * 0.35, r * 0.2, r * 0.55], [-r * 0.4, h - r * 0.3, -r * 0.25, r * 0.55], [0, h + r * 0.55, 0, r * 0.5]];
  for (const [bx, by, bz, br] of blobs) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(br, 1), leaf);
    b.position.set(bx, by, bz); b.castShadow = true; g.add(b);
  }
  g.position.set(x, y, z);
  return g;
}
