import * as THREE from 'three';

/** A round pool: where its surface is and how wide (the wishing well's water). */
export interface Pool { x: number; y: number; z: number; r: number }

/**
 * The wishing well's water, for looks only (marbles do not feel it): a see-through surface with rings travelling outward and a
 * foamy edge, so a marble going down the funnel is seen through blue water as it sinks, and when one goes under, a ring spreads
 * across the surface and a few drops jump. It reads the marbles' drawn positions, so it needs no help from the physics.
 */
export class WaterEffects {
  readonly group = new THREE.Group();
  /** Called with a strength 0..1 when a marble goes under (for a splash sound). */
  onSplash: ((strength: number) => void) | null = null;
  private pools: Pool[] = [];
  private mats: THREE.ShaderMaterial[] = [];
  private last = new WeakMap<THREE.Object3D, number>();
  private rings: { mesh: THREE.Mesh; age: number }[] = [];
  private drops: { mesh: THREE.Mesh; age: number; vx: number; vy: number; vz: number }[] = [];

  constructor() {
    const ringGeo = new THREE.RingGeometry(0.82, 1, 40); ringGeo.rotateX(-Math.PI / 2);
    for (let k = 0; k < 10; k++) {
      const mesh = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      mesh.visible = false; this.group.add(mesh); this.rings.push({ mesh, age: 9 });
    }
    const dropGeo = new THREE.SphereGeometry(0.05, 8, 6);
    for (let k = 0; k < 24; k++) {
      const mesh = new THREE.Mesh(dropGeo, new THREE.MeshBasicMaterial({ color: 0xcfeeff, transparent: true, opacity: 0.9, depthWrite: false }));
      mesh.visible = false; this.group.add(mesh); this.drops.push({ mesh, age: 9, vx: 0, vy: 0, vz: 0 });
    }
  }

  /** The surface mesh for a pool (a flat fan of triangles round its middle, from the piece's geometry), animated by `update`. */
  surface(geo: THREE.BufferGeometry, pool: Pool): THREE.Mesh {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uC: { value: new THREE.Vector2(pool.x, pool.z) }, uR: { value: pool.r } },
      vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vW; uniform float uTime; uniform vec2 uC; uniform float uR;
        void main() {
          float d = length(vW.xz - uC) / uR;
          float ring = 0.5 + 0.5 * sin(d * 26.0 - uTime * 2.6 + sin(atan(vW.z - uC.y, vW.x - uC.x) * 3.0 + uTime) * 0.6);
          float glint = pow(ring, 6.0) * (1.0 - d * 0.6);
          vec3 deep = vec3(0.10, 0.42, 0.75), light = vec3(0.45, 0.80, 0.98);
          vec3 col = mix(deep, light, 0.25 + 0.35 * ring) + glint * 0.35;
          float foam = smoothstep(0.88, 1.0, d);
          col = mix(col, vec3(0.95, 0.99, 1.0), foam * 0.75);
          gl_FragColor = vec4(col, 0.5 + 0.2 * foam + 0.1 * ring);
        }`,
    });
    this.mats.push(mat); this.pools.push(pool);
    const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 3; return mesh;
  }

  /** Forgets every pool (the run changed). */
  clear() { this.pools = []; this.mats = []; for (const r of this.rings) { r.age = 9; r.mesh.visible = false; } for (const d of this.drops) { d.age = 9; d.mesh.visible = false; } }

  update(dt: number, simClock: number, marbles: Iterable<THREE.Object3D>) {
    for (const m of this.mats) m.uniforms.uTime.value = simClock;
    if (this.pools.length) for (const o of marbles) {
      const p = o.position, was = this.last.get(o);
      this.last.set(o, p.y);
      if (was === undefined) continue;
      for (const w of this.pools) {
        const inside = Math.hypot(p.x - w.x, p.z - w.z) < w.r;
        if (inside && was > w.y && p.y <= w.y) this.splash(w, p.x, p.z, Math.min(1, 0.4 + (was - p.y) * 6));
      }
    }
    for (const r of this.rings) if (r.age < 1.2) {
      r.age += dt; const u = Math.min(1, r.age / 1.2);
      r.mesh.scale.setScalar(0.12 + 0.75 * u); (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - u) * (1 - u); r.mesh.visible = u < 1;
    }
    for (const d of this.drops) if (d.age < 0.8) {
      d.age += dt; d.vy -= 9 * dt; d.mesh.position.x += d.vx * dt; d.mesh.position.y += d.vy * dt; d.mesh.position.z += d.vz * dt;
      (d.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * Math.max(0, 1 - d.age / 0.8); d.mesh.visible = d.age < 0.8;
    }
  }

  private splash(w: Pool, x: number, z: number, strength: number) {
    const ring = this.rings.reduce((a, b) => (b.age > a.age ? b : a));
    ring.age = 0; ring.mesh.position.set(x, w.y + 0.015, z); ring.mesh.visible = true;
    let made = 0;
    for (const d of this.drops) if (d.age >= 0.8 && made < 5) {
      const a = Math.random() * Math.PI * 2, s = (0.4 + Math.random() * 0.8) * (0.5 + strength);
      d.age = 0; d.vx = Math.cos(a) * s * 0.6; d.vz = Math.sin(a) * s * 0.6; d.vy = 1.4 + Math.random() * 1.4 * strength;
      d.mesh.position.set(x, w.y + 0.05, z); d.mesh.visible = true; made++;
    }
    this.onSplash?.(strength * 0.5);
  }
}
