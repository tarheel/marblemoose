/**
 * Draws the sandstorm (core/world/sandstorm.ts): a billowing brown wall as high as a hill rolls over the land toward the
 * run; once it is on you the air is thick with orange dust (the view's fog, and a shell of dust over the sky), sand
 * streams past low and fast, and tumbleweeds bowl along with it.
 */
import * as THREE from 'three';
import type { Disaster } from '../core/disasters';
import { SANDSTORM, type Sandstorm } from '../core/world/sandstorm';
import { NOISE, day, type Stage, type WorldView } from './stage';

const WIDE = 420, HIGH = 46, GRAINS = 420, WEEDS = 6;

/** `cut` above 0: only how near it is is drawn, where it is thicker than that, so what is inside or behind it stays hidden and what stands in front shows. */
function wallMaterial(opacity: number, back: number, cut = 0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uK: { value: 1 }, uLight: { value: 1 }, uOpacity: { value: opacity }, uBack: { value: back }, uLow: { value: new THREE.Color(0x8f5a2c) }, uTop: { value: new THREE.Color(0xe2ad6c) }, uCut: { value: cut } },
    vertexShader: NOISE + /* glsl */`uniform float uTime, uBack; varying vec2 vUv; varying float vB; varying vec3 vP;
      void main() {
        vUv = uv;
        // Across the way (x), up (y): the front bows, its ends trailing; billows push out of it and roll over the top.
        vec3 p = position; float c = (uv.x - 0.5) * 2.0;
        float b = fbm3(vec3(p.x * 0.045 + uBack, p.y * 0.06 - uTime * 0.16, uTime * 0.12 + uBack));
        float s = fbm3(vec3(p.x * 0.14, p.y * 0.16 - uTime * 0.3, uTime * 0.2 + 7.0 + uBack));
        vB = b * 0.65 + s * 0.35;
        p.z += (b - 0.35) * 26.0 * (0.35 + 0.65 * uv.y) + (s - 0.5) * 8.0 - c * c * 70.0 - uv.y * uv.y * 10.0 - uBack;
        p.y *= 0.72 + 0.5 * vnoise(vec3(p.x * 0.03 + uBack, uTime * 0.1, 3.0));
        vP = p;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: NOISE + /* glsl */`uniform float uTime, uK, uLight, uOpacity, uCut; uniform vec3 uLow, uTop; varying vec2 vUv; varying float vB; varying vec3 vP;
      void main() {
        float n = fbm3(vec3(vP.x * 0.11, vP.y * 0.13 - uTime * 0.35, uTime * 0.15 + vP.z * 0.05));
        float d = vB * 0.6 + n * 0.4;
        float top = 1.0 - smoothstep(0.5 + 0.4 * n, 0.72 + 0.35 * n, vUv.y), ends = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
        float a = top * ends * uOpacity * uK * smoothstep(0.1, 0.4, d + 0.25);
        if (a < max(0.01, uCut)) discard;
        // The billows' bulges catch the light, the folds between are dark; darker and redder toward the ground.
        vec3 col = mix(uLow, uTop, clamp(vUv.y * 0.7 + (d - 0.45) * 2.4, 0.0, 1.0)) * (0.68 + 0.62 * smoothstep(0.25, 0.75, d)) * uLight;
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: cut > 0, colorWrite: cut === 0, side: THREE.DoubleSide,
  });
}

/** A tumbleweed: a loose ball of bent twigs. */
function weed(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 34; i++) {
    const g = new THREE.TorusGeometry(0.55 + Math.random() * 0.4, 0.02, 4, 14, 2 + Math.random() * 3);
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)), new THREE.Vector3(1, 1, 1)));
    parts.push(g.toNonIndexed());
  }
  const out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal']) out.setAttribute(k, new THREE.Float32BufferAttribute(parts.flatMap(p => Array.from(p.getAttribute(k).array)), 3));
  return out;
}

export class SandstormView implements WorldView {
  private wall = new THREE.Group();
  private mats = [wallMaterial(0.9, 22), wallMaterial(1, 0), wallMaterial(1, 0, 0.7)];
  private dome: THREE.Mesh;
  private grains: THREE.InstancedMesh;
  private grainAt = Array.from({ length: GRAINS }, () => new THREE.Vector3(NaN, 0, 0));
  private weeds: THREE.InstancedMesh;
  private weedAt = Array.from({ length: WEEDS }, () => ({ p: new THREE.Vector3(NaN, 0, 0), vy: 0, up: 0, size: 1, roll: 0 }));
  private due = 0;
  private on = false;
  dark = 0;
  shake = 0;
  constructor(private s: Stage) {
    for (const [i, m] of this.mats.entries()) { const o = new THREE.Mesh(new THREE.PlaneGeometry(WIDE, HIGH, 90, 26).translate(0, HIGH / 2 - 6, 0), m); o.frustumCulled = false; o.renderOrder = -0.9 + 0.1 * i; this.wall.add(o); }
    this.wall.visible = false;
    // Dust over the sky: a shell round the camera, drawn before every other see-through thing.
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(620, 24, 16), new THREE.MeshBasicMaterial({ color: 0xb06a30, transparent: true, opacity: 0, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -1; this.dome.visible = false;
    this.grains = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.018, 0.018), new THREE.MeshBasicMaterial({ color: 0xf0c890, transparent: true, opacity: 0.5, depthWrite: false }), GRAINS);
    this.weeds = new THREE.InstancedMesh(weed(), new THREE.MeshStandardMaterial({ color: 0x9a7444, roughness: 1, side: THREE.DoubleSide }), WEEDS);
    for (const o of [this.grains, this.weeds]) { o.count = 0; o.frustumCulled = false; }
    this.grains.renderOrder = 1002; this.weeds.castShadow = true;
    s.group.add(this.wall, this.dome, this.grains, this.weeds);
  }
  update(dt: number, d: Disaster | null) {
    const w = d && d.kind === 'sandstorm' && !d.done ? d as unknown as Sandstorm : null, s = this.s;
    if (!w) { if (this.on) this.clear(); return; }
    this.on = true;
    const S = SANDSTORM, dir = w.dir, c = w.centre, front = w.front, cam = s.view.camera.position, t = w.t, lv = w.level, light = s.lit() * day(s);
    const land = s.height(c.x, c.z), px = c.x + dir.x * front, pz = c.z + dir.z * front;
    // The wall, until it has gone well past the camera.
    const past = front - ((cam.x - c.x) * dir.x + (cam.z - c.z) * dir.z);
    this.wall.visible = t < S.come;
    this.wall.position.set(px, land, pz); this.wall.rotation.y = Math.atan2(dir.x, dir.z);
    for (const m of this.mats) { m.uniforms.uTime.value = t; m.uniforms.uK.value = Math.min(1, t / 0.8) * Math.max(0, Math.min(1, (8 - past) / 14)); m.uniforms.uLight.value = light; }
    // In it: thick orange air, thicker in the gusts.
    const k = Math.max(0, Math.min(1, (past + 8) / 22)) * lv, thick = k * (0.86 + 0.14 * Math.min(1, w.gust / 1.6));
    s.view.haze.k = thick;
    this.dome.visible = k > 0; this.dome.position.copy(cam);
    const dm = this.dome.material as THREE.MeshBasicMaterial; dm.opacity = Math.min(1, k * 1.5); dm.color.copy(s.view.haze.color).multiplyScalar(day(s));
    this.dark = 0.3 * k * k; this.shake = 0.05 * k * Math.max(0, w.gust - 1);
    // Clouds of dust thrown up at the wall's foot, and streaming by, low and fast, in the storm.
    this.due += dt * (t < S.come ? 45 : 60 * lv);
    while (this.due > 1) {
      this.due--;
      if (t < S.come && Math.random() < 0.5) {
        const v = (Math.random() - 0.5) * 110, x = px - dir.z * v, z = pz + dir.x * v;
        s.dust(x, s.height(x, z) + 1.5, z, 0xa06f3e, 5, 14 + Math.random() * 6, new THREE.Vector3(dir.x * 14, 3 + Math.random() * 3, dir.z * 14), 1.8, 0.6, 0, { drag: 0.5 });
      } else if (k > 0.1) {
        const T = s.view.target, u = -26 + Math.random() * 40, v = (Math.random() - 0.5) * 56, x = T.x + dir.x * u - dir.z * v, z = T.z + dir.z * u + dir.x * v, sp = (15 + Math.random() * 9) * w.gust ** 0.5;
        s.dust(x, s.height(x, z) + 0.4 + Math.random() ** 2 * 16, z, Math.random() < 0.5 ? 0xe6b57c : 0xc08850, 2.5, 8 + Math.random() * 5, new THREE.Vector3(dir.x * sp, 0.4, dir.z * sp), 1.5 + Math.random() * 0.8, 0.42 * k, 0, { drag: 0, fadeIn: 0.35 });
      }
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-dir.z, dir.x)), one = new THREE.Vector3(1, 1, 1), T = s.view.target;
    const blow = 26 * w.gust * lv * dt, show = k > 0.15;
    this.grains.count = show ? GRAINS : 0;
    if (show) this.grainAt.forEach((g, i) => {
      g.x += dir.x * blow; g.z += dir.z * blow;
      const u = (g.x - T.x) * dir.x + (g.z - T.z) * dir.z;
      if (!(u < 24)) { const u0 = g.x === g.x ? -24 : -24 + Math.random() * 48, v = (Math.random() - 0.5) * 48; g.set(T.x + dir.x * u0 - dir.z * v, T.y - 10 + Math.random() * 24, T.z + dir.z * u0 + dir.x * v); }
      this.grains.setMatrixAt(i, m.compose(g, q, one));
    });
    this.grains.instanceMatrix.needsUpdate = true;
    // Tumbleweeds, bounding along the ground.
    this.weeds.count = t > S.come * 0.6 ? WEEDS : 0;
    const e = new THREE.Euler(), sc = new THREE.Vector3();
    this.weedAt.forEach((o, i) => {
      const u = (o.p.x - T.x) * dir.x + (o.p.z - T.z) * dir.z;
      if (!(u < 45)) { const v = (Math.random() - 0.5) * 34, u0 = -30 - i * 9; o.p.set(T.x + dir.x * u0 - dir.z * v, 0, T.z + dir.z * u0 + dir.x * v); o.up = 0; o.vy = 0; o.size = 0.7 + Math.random() * 0.6; }
      const go = (8 + (i % 3) * 2) * w.gust * lv * dt;
      o.p.x += dir.x * go; o.p.z += dir.z * go; o.roll += go / o.size;
      o.vy -= 14 * dt; o.up += o.vy * dt;
      if (o.up < 0) { o.up = 0; o.vy = lv > 0.3 ? 2 + Math.random() * 4 : 0; }
      e.set(dir.z * o.roll, i, -dir.x * o.roll); q.setFromEuler(e);
      this.weeds.setMatrixAt(i, m.compose(sc.set(o.p.x, s.height(o.p.x, o.p.z) + o.size * 0.85 + o.up, o.p.z), q, new THREE.Vector3(o.size, o.size, o.size)));
    });
    this.weeds.instanceMatrix.needsUpdate = true;
  }
  clear() {
    this.on = false; this.wall.visible = this.dome.visible = false; this.grains.count = this.weeds.count = 0; this.s.view.haze.k = 0; this.dark = this.shake = 0;
    for (const g of this.grainAt) g.x = NaN; for (const o of this.weedAt) o.p.x = NaN;
  }
}
