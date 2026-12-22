/**
 * Draws the UFO (core/world/ufo.ts): a riveted metal saucer with a ring of lights chasing round its rim, three round pods
 * underneath, and a green pilot in a glass dome, next to the marble it keeps. Its beam is two cones of moving light with
 * dust and sparks rising in it, a bright patch on the ground, and the disasters' one point light shining down it.
 */
import * as THREE from 'three';
import type { Disaster } from '../core/disasters';
import { UFO, type Ufo } from '../core/world/ufo';
import type { WorldEvent } from '../core/world/list';
import { NOISE, type Stage, type WorldView } from './stage';
import { softDisc } from '../fx3d';

const LIGHTS = 20, RIM = 5.2, TINT = 0x7dffd8;

/** Metal plates: seams round and across, rivets along them, a little wear. As a colour map and its bump. */
function plates(): THREE.Texture {
  const W = 1024, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d')!;
  x.fillStyle = '#d9dde2'; x.fillRect(0, 0, W, H);
  let s = 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 24; i++) for (let j = 0; j < 4; j++) { const v = 205 + r() * 34; x.fillStyle = `rgb(${v},${v + 2},${v + 5})`; x.fillRect(i * W / 24, j * H / 4, W / 24, H / 4); }
  for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '70,74,80' : '255,255,255'},${0.04 + r() * 0.08})`; x.fillRect(r() * W, r() * H, 10 + r() * 60, 1); }
  x.strokeStyle = 'rgba(58,62,70,0.85)'; x.lineWidth = 2;
  for (let j = 1; j < 4; j++) { x.beginPath(); x.moveTo(0, j * H / 4); x.lineTo(W, j * H / 4); x.stroke(); }
  for (let j = 0; j < 4; j++) for (let i = 0; i < 24; i += j === 3 ? 2 : 1) { const u = i * W / 24; x.beginPath(); x.moveTo(u, j * H / 4); x.lineTo(u, (j + 1) * H / 4); x.stroke(); }
  x.fillStyle = 'rgba(80,84,92,0.9)';
  for (let j = 1; j < 4; j++) for (let i = 0; i < 120; i++) { x.beginPath(); x.arc((i + 0.5) * W / 120, j * H / 4 + 6, 1.6, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

function beamMaterial(opacity: number, twist: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uK: { value: 0 }, uColor: { value: new THREE.Color(TINT) }, uOpacity: { value: opacity }, uTwist: { value: twist } },
    vertexShader: /* glsl */`varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: NOISE + /* glsl */`uniform float uTime, uK, uOpacity, uTwist; uniform vec3 uColor; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        float face = abs(dot(normalize(vN), normalize(vV))), a = vUv.x * 6.2831853;
        // Soft at its edges, streaked along its length, with rings of brighter light climbing it.
        float n = fbm3(vec3(cos(a + uTwist * uTime) * 3.0, sin(a + uTwist * uTime) * 3.0, vUv.y * 1.5 - uTime * 0.9));
        float ring = pow(0.5 + 0.5 * sin((vUv.y * 7.0 - uTime * 1.6) * 6.2831853), 6.0);
        float reach = smoothstep(1.0 - uK - 0.05, 1.0 - uK + 0.05, vUv.y);
        float k = pow(face, 1.6) * (0.35 + 0.65 * n + 0.35 * ring) * (0.45 + 0.55 * vUv.y) * uOpacity * reach * min(1.0, uK * 3.0);
        gl_FragColor = vec4(uColor * k, k);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
}

export class UfoView implements WorldView {
  private ship = new THREE.Group();
  private hull = new THREE.Group();
  private lights: THREE.InstancedMesh;
  private pilot = new THREE.Group();
  private hatch: THREE.MeshBasicMaterial;
  private beam = new THREE.Group();
  private cones: THREE.ShaderMaterial[];
  private spot: THREE.Mesh;
  private col = new THREE.Color();
  private lightWas: number;
  private lit = false;
  shake = 0;
  constructor(private s: Stage) {
    const metal = new THREE.MeshStandardMaterial({ map: plates(), color: 0xe6eaf0, metalness: 0.75, roughness: 0.32 });
    metal.bumpMap = metal.map; metal.bumpScale = 1.5;
    const dark = new THREE.MeshStandardMaterial({ color: 0x3b4048, metalness: 0.6, roughness: 0.45 });
    const add = (g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
    const lathe = (p: [number, number][], seg = 72) => new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), seg);
    // The hull: a shallow dish above, a deeper one below, a dark band at the rim where the lights sit.
    add(this.hull, lathe([[RIM, 0.16], [4.6, 0.42], [3.6, 0.72], [2.6, 0.95], [2.1, 1.02], [1.95, 1.0]]), metal);
    add(this.hull, lathe([[1.7, -1.18], [1.9, -1.2], [2.4, -1.12], [3.2, -0.86], [4.2, -0.5], [RIM, -0.16]]), metal);
    add(this.hull, lathe([[RIM - 0.05, -0.18], [RIM + 0.14, -0.12], [RIM + 0.2, 0], [RIM + 0.14, 0.12], [RIM - 0.05, 0.18]]), dark);
    add(this.hull, new THREE.TorusGeometry(2.02, 0.11, 10, 64).rotateX(Math.PI / 2), dark, 0, 1.03);
    add(this.hull, new THREE.TorusGeometry(1.75, 0.12, 10, 64).rotateX(Math.PI / 2), dark, 0, -1.2);
    for (let k = 0; k < 3; k++) { const a = k * 2 * Math.PI / 3; add(this.hull, new THREE.SphereGeometry(0.62, 24, 16), metal, Math.cos(a) * 3, -0.95, Math.sin(a) * 3); }
    this.lights = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 12, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), LIGHTS);
    const m = new THREE.Matrix4();
    for (let k = 0; k < LIGHTS; k++) { const a = k / LIGHTS * 2 * Math.PI; this.lights.setMatrixAt(k, m.makeTranslation(Math.cos(a) * (RIM + 0.24), 0, Math.sin(a) * (RIM + 0.24))); this.lights.setColorAt(k, this.col.set(0xffffff)); }
    this.hull.add(this.lights);
    this.hatch = new THREE.MeshBasicMaterial({ color: 0x0c1614, toneMapped: false });
    add(this.hull, new THREE.CircleGeometry(1.7, 40).rotateX(Math.PI / 2), this.hatch, 0, -1.17).castShadow = false;
    // The cabin floor, the pilot (a round green head with great dark eyes, two feelers) and the glass over them.
    add(this.ship, new THREE.CylinderGeometry(1.95, 1.95, 0.06, 40), dark, 0, 0.98);
    const skin = new THREE.MeshStandardMaterial({ color: 0x86cf55, roughness: 0.55 }), eye = new THREE.MeshStandardMaterial({ color: 0x07080a, roughness: 0.08 });
    add(this.pilot, new THREE.SphereGeometry(0.3, 20, 14).scale(0.9, 1.1, 0.8), new THREE.MeshStandardMaterial({ color: 0xb9c3cf, metalness: 0.5, roughness: 0.4 }), 0, 0.26);
    add(this.pilot, new THREE.SphereGeometry(0.42, 28, 20).scale(0.92, 1, 1.05), skin, 0, 0.84);
    for (const z of [-1, 1]) {
      const e = add(this.pilot, new THREE.SphereGeometry(0.17, 18, 14).scale(0.5, 1.15, 0.85), eye, 0.32, 0.86, z * 0.18); e.rotation.x = z * 0.35;
      const f = add(this.pilot, new THREE.CylinderGeometry(0.018, 0.022, 0.32, 8), skin, 0, 1.33, z * 0.14); f.rotation.x = z * 0.35;
      add(this.pilot, new THREE.SphereGeometry(0.055, 12, 8), skin, 0, 1.49, z * 0.2);
    }
    this.pilot.position.set(-0.45, 1, 0); this.pilot.scale.setScalar(1.15);
    this.ship.add(this.pilot);
    const glass = add(this.ship, new THREE.SphereGeometry(1.95, 48, 20, 0, 2 * Math.PI, 0, Math.PI / 2).scale(1, 0.98, 1), new THREE.MeshStandardMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.2, roughness: 0.03, metalness: 0.1, depthWrite: false }), 0, 1.03);
    glass.castShadow = false; glass.renderOrder = 990;
    this.ship.add(this.hull);
    this.ship.visible = false;
    // The beam, unit high, standing on the ground; scaled to reach the hatch.
    this.cones = [beamMaterial(0.34, 0.15), beamMaterial(0.26, -0.35)];
    this.cones.forEach((mat, k) => { const w = k ? 0.55 : 1, o = new THREE.Mesh(new THREE.CylinderGeometry(UFO.high * 0.9 * w, UFO.low * w, 1, 48, 1, true).translate(0, 0.5, 0), mat); o.renderOrder = 1003 + k; this.beam.add(o); });
    this.spot = new THREE.Mesh(new THREE.CircleGeometry(UFO.low * 1.15, 40, 0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: TINT, transparent: true, opacity: 0, alphaMap: softDisc(0.45), blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
    this.spot.position.y = 0.12;
    this.beam.add(this.spot);
    this.beam.visible = false;
    s.group.add(this.ship, this.beam);
    this.lightWas = s.light.color.getHex();
  }

  handle(e: WorldEvent, d: Disaster | null) {
    if (e.what === 'caught') for (let i = 0; i < 6; i++) this.s.fire.emit({ p: new THREE.Vector3(e.x, e.y, e.z), v: new THREE.Vector3().randomDirection().multiplyScalar(2), size: 0.5, grow: 0.1, life: 0.4, alpha: 0.9, color: 0xeafff8, end: TINT });
    if (e.what === 'depart' && d) { const p = (d as unknown as Ufo).ship; for (let i = 0; i < 16; i++) this.s.fire.emit({ p: new THREE.Vector3(p.x, p.y - 1, p.z), v: new THREE.Vector3().randomDirection().multiplyScalar(5), size: 1.4, grow: 0.2, life: 0.6, alpha: 0.6, color: 0xeafff8, end: TINT }); }
  }

  update(dt: number, d: Disaster | null) {
    const u = d && d.kind === 'ufo' && !d.done ? d as unknown as Ufo : null, s = this.s;
    this.ship.visible = !!u; this.beam.visible = false; this.shake = 0;
    if (!u) { if (this.lit) { this.lit = false; s.light.color.setHex(this.lightWas); s.light.intensity = 0; } return; }
    const p = u.ship, lean = u.lean, t = u.t;
    this.ship.position.set(p.x, p.y, p.z); this.ship.rotation.set(lean.z, 0, -lean.x);
    this.hull.rotation.y = t * 0.7;
    // Lights chasing round the rim: white, amber, red, with a bright one running.
    for (let k = 0; k < LIGHTS; k++) {
      const run = 0.5 + 0.5 * Math.cos((k / LIGHTS * 4 - t * 1.6) * 2 * Math.PI);
      this.lights.setColorAt(k, this.col.setHex([0xff5a3c, 0xffc23c, 0x58f0ff, 0xffffff][k % 4]).multiplyScalar(0.25 + 1.6 * run ** 3));
    }
    if (this.lights.instanceColor) this.lights.instanceColor.needsUpdate = true;
    // The pilot watches the beam, then bounces with joy at the marble it got; it mostly faces us.
    const got = u.aboard.length > 0;
    const cam = this.s.view.camera.position, you = Math.atan2(-(cam.z - p.z), cam.x - p.x);
    this.pilot.rotation.set(0, you + Math.sin(t * 1.3) * (got ? 0.15 : 0.6), got ? 0.05 * Math.sin(t * 9) : 0);
    this.pilot.position.y = 1 + (got ? Math.abs(Math.sin(t * 6)) * 0.08 : 0);
    const b = u.beam;
    this.hatch.color.setHex(0x0c1614).lerp(this.col.setHex(0xd8fff2), b);
    if (b <= 0) { if (this.lit) s.light.intensity = 0; return; }
    this.lit = true;
    this.beam.visible = true;
    this.beam.position.set(p.x, u.foot, p.z); this.beam.scale.set(1, Math.max(1, p.y - 1.2 - u.foot), 1);
    this.spot.position.y = 0.15 / this.beam.scale.y;
    for (const m of this.cones) { m.uniforms.uTime.value = t; m.uniforms.uK.value = b; }
    (this.spot.material as THREE.MeshBasicMaterial).opacity = 0.4 * b;
    s.light.color.setHex(TINT); s.light.position.set(p.x, p.y - 2.2, p.z); s.light.intensity = 260 * b;
    // Moon dust drawn up off the ground, and motes of light rising.
    if (Math.random() < dt * 14) { const a = Math.random() * 7, r = Math.random() * UFO.low; s.dust(p.x + Math.cos(a) * r, u.foot + 0.3, p.z + Math.sin(a) * r, 0x9fb5ae, 0.6, 2.4, new THREE.Vector3(-Math.cos(a) * r * 0.2, 2.2, -Math.sin(a) * r * 0.2), 2.6, 0.22, 0, { drag: 0 }); }
    for (let n = dt * 40; n > 0 && Math.random() < n; n--) { const a = Math.random() * 7, r = Math.sqrt(Math.random()) * UFO.low * 0.85, h = Math.random() * (p.y - u.foot) * 0.7; s.fire.emit({ p: new THREE.Vector3(p.x + Math.cos(a) * r * 0.8, u.foot + h, p.z + Math.sin(a) * r * 0.8), v: new THREE.Vector3(-Math.cos(a) * 0.3, 3.5, -Math.sin(a) * 0.3), size: 0.12, grow: 0.06, life: 1.2, alpha: 0.9, color: 0xeafff8, end: TINT }); }
  }
  clear() { this.ship.visible = this.beam.visible = false; if (this.lit) { this.lit = false; this.s.light.color.setHex(this.lightWas); } }
}
