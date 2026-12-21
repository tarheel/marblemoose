import * as THREE from 'three';
import { MR } from './core/constants';

/*
 * The transporter beam at the black hole and the white hole (hole3d.ts): a marble turns to light in a glittering column
 * and is gone, then the same at the other end the other way round. Drawing only; when is up to Hole (core/hole.ts).
 * Plain blending, not additive, so it shows against a bright sky as well as over the dark funnel.
 */
const WIDE = 0.42, SPARKS = 34;
const ramp = (u: number, a: number, b: number) => { const t = Math.max(0, Math.min(1, (u - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How bright the column is, how much of the marble is light, over a beam (`u` 0 to 1). */
export function beamLevels(way: -1 | 1, u: number): { column: number; light: number } {
  const v = way < 0 ? u : 1 - u;           // 0 when the marble is all there, 1 when it is all gone
  const column = Math.min(ramp(v, 0, 0.18), 1 - ramp(v, 0.88, 1));
  // Going, it rises first and turns to light at the top; coming, it turns solid where it stands.
  return { column, light: way < 0 ? Math.min(ramp(v, 0.45, 0.72), 1 - ramp(v, 0.76, 0.98)) : Math.min(ramp(v, 0.08, 0.38), 1 - ramp(v, 0.45, 0.85)) };
}

export class BeamColumn {
  readonly group = new THREE.Group();
  private mats: THREE.MeshBasicMaterial[] = [];
  private ball: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private sparks: THREE.InstancedMesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  private o = new THREE.Object3D();
  /** `at`: the marble's middle; the column stands round it, from just under it. */
  constructor(at: { x: number; y: number; z: number }, private high: number) {
    const HIGH = high;
    this.group.position.set(at.x, at.y - MR, at.z); this.group.visible = false;
    // Two columns, one inside the other, solid light at the foot and fading out at the top.
    for (const [r, a, color] of [[WIDE, 0.5, 0x7fdcff], [WIDE * 0.55, 0.75, 0xf2fdff]] as const) {
      const g = new THREE.CylinderGeometry(r, r, HIGH, 28, 8, true), p = g.getAttribute('position'), col = new Float32Array(p.count * 4);
      for (let i = 0; i < p.count; i++) { const h = p.getY(i) / HIGH + 0.5; col.set([1, 1, 1, a * (1 - h) ** 1.4], 4 * i); }
      g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.translate(0, HIGH / 2, 0);
      const m = new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 60; this.mats.push(m); this.group.add(mesh);
    }
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false }));
    this.ball.position.y = MR; this.ball.renderOrder = 61; this.group.add(this.ball);
    this.sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.055), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false }), SPARKS);
    this.sparks.frustumCulled = false; this.sparks.renderOrder = 62; this.group.add(this.sparks);
  }
  /** The beam at `u` of the way through, or null for none, with the marble `up` over its foot; `clock` drives the glitter. */
  draw(way: -1 | 1, u: number | null, clock: number, up = 0) {
    this.group.visible = u !== null; if (u === null) return;
    const { column, light } = beamLevels(way, u);
    for (const m of this.mats) m.opacity = column * (0.85 + 0.15 * Math.sin(clock * 40));
    this.ball.material.opacity = light; this.ball.position.y = MR + up; this.ball.scale.setScalar(MR * (1.08 + 0.35 * light));
    // Glitter: each spark drifts (up as a marble goes, down as one comes), blinking on and off.
    this.sparks.material.opacity = Math.min(1, column * 1.3);
    for (let k = 0; k < SPARKS; k++) {
      const a = k * 2.4 + clock * (k % 2 ? 1.5 : -1.5), r = WIDE * (0.25 + 0.75 * ((k * 0.618) % 1)), f = (k * 0.377 + clock * (0.5 + 0.3 * (k % 3)) ) % 1;
      this.o.position.set(Math.cos(a) * r, this.high * 0.8 * (way < 0 ? f : 1 - f), Math.sin(a) * r);
      this.o.scale.setScalar(Math.max(0, Math.sin(clock * 22 + k * 1.9)) * (0.5 + 0.7 * ((k * 0.271) % 1)));
      this.o.updateMatrix(); this.sparks.setMatrixAt(k, this.o.matrix);
    }
    this.sparks.instanceMatrix.needsUpdate = true;
  }
}
