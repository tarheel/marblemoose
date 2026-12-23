import * as THREE from 'three';
import type { MachineView } from './machines3d';
import { Hole } from './core/hole';
import { BeamColumn } from './beam3d';
import { MR } from './core/constants';
import { HOLE } from './core/pieces';

const glow = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1, roughness: 0.4, ...extra });

/**
 * The black hole's swirl and the white hole's ring. The black hole: glowing spiral arms on its dark funnel, turning
 * faster the nearer the middle, round a black disc over the drain that marbles vanish into. The white hole: a bright
 * ring standing over the tray, with rays, that flashes and throws sparkles each time a marble comes out of it. Marbles go
 * between them by transporter beam (beam3d.ts): a column of light at each end, one as they fade out, one as they fade in.
 */
export function holeView(h: Hole): MachineView {
  const s = h.spec, H = HOLE, group = new THREE.Group(), c = s.c;
  const yRim = c.y + H.k * (1 / H.hole - 1 / H.rim), yAt = (r: number) => yRim - H.k * (1 / r - 1 / H.rim);
  // The drain's mouth: pure black.
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(H.hole + 0.02, 32), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  mouth.rotation.x = -Math.PI / 2; mouth.position.set(c.x, c.y + 0.01, c.z); group.add(mouth);
  // Spiral arms lying on the funnel. Each ring of the swirl turns on its own, faster further in, so the arms wind up.
  const BANDS = 6, colors = [0xff8a3d, 0xff4fa3, 0x9b6bff], bands: { o: THREE.Group; w: number }[] = [];
  for (let b = 0; b < BANDS; b++) {
    const r0 = H.hole + 0.06 + ((H.rim - 0.15 - H.hole) * b) / BANDS, r1 = H.hole + 0.06 + ((H.rim - 0.15 - H.hole) * (b + 1)) / BANDS;
    const o = new THREE.Group(); o.position.set(c.x, 0, c.z); group.add(o);
    for (let arm = 0; arm < 3; arm++) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 12; i++) {
        const r = r1 - ((r1 - r0) * i) / 12, a = (arm * 2 * Math.PI) / 3 + b * 0.9 + 1.5 * (i / 12);
        pts.push(new THREE.Vector3(Math.cos(a) * r, yAt(r) + 0.025, Math.sin(a) * r));
      }
      const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.032, 5, false), glow(colors[(arm + b) % 3], { emissiveIntensity: 0.9 }));
      o.add(line);
    }
    bands.push({ o, w: 1.6 * Math.pow(H.rim / ((r0 + r1) / 2), 1.5) });
  }
  // Glows are additive halos, not lights: adding a light makes every material recompile its shaders (a freeze).
  const purpleMat = new THREE.MeshBasicMaterial({ color: 0xa070ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), purple = new THREE.Mesh(new THREE.SphereGeometry(1.3, 16, 12), purpleMat); purple.scale.y = 0.45; purple.position.set(c.x, yRim + 0.3, c.z); group.add(purple);
  // The white hole: a ring standing across the tray, a pale disc of light inside it, and rays round it.
  const e = s.exit, dx = s.ahead.x - e.x, dz = s.ahead.z - e.z, ring = new THREE.Group();
  ring.position.set(e.x - 0.12 * dx / Math.hypot(dx, dz), e.y + 0.25, e.z - 0.12 * dz / Math.hypot(dx, dz)); ring.rotation.y = Math.atan2(dx, dz); group.add(ring);
  const torus = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.08, 10, 40), glow(0xfff4c2, { emissiveIntensity: 1.2 }));
  ring.add(torus);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.57, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  ring.add(disc);
  const rays = new THREE.Group(); ring.add(rays);
  for (let k = 0; k < 10; k++) {
    const ray = new THREE.Mesh(new THREE.BoxGeometry(0.035, k % 2 ? 0.16 : 0.26, 0.02), glow(0xffe58a)), a = (k / 10) * Math.PI * 2, r = 0.78 + (k % 2 ? 0.08 : 0.13);
    ray.position.set(Math.cos(a) * r, Math.sin(a) * r, 0); ray.rotation.z = a - Math.PI / 2; rays.add(ray);
  }
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xfff2d0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), white = new THREE.Mesh(new THREE.SphereGeometry(1.0, 16, 12), whiteMat); ring.add(white);
  // Sparkles thrown out of the ring when a marble comes through.
  const sparkMat = glow(0xffffff, { emissiveIntensity: 1.6 });
  const sparks = Array.from({ length: 16 }, (_, k) => {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.05), sparkMat); m.visible = false; ring.add(m);
    const a = (k / 16) * Math.PI * 2 + k * 0.7; return { m, vx: Math.cos(a) * (0.9 + (k % 4) * 0.25), vy: Math.sin(a) * (0.9 + (k % 4) * 0.25), vz: 0.4 + (k % 3) * 0.3 };
  });
  const away = new BeamColumn({ x: c.x, y: c.y + MR, z: c.z }, Hole.RISE + 2.4), here = new BeamColumn(e, 3.4); group.add(away.group, here.group);
  let last = 0, spin = 0, wasCount = h.count, flash = 0, gulp = 0;
  return {
    group,
    update(clock: number) {
      const dt = Math.min(0.1, Math.max(0, clock - last)); last = clock;
      if (h.count !== wasCount) { wasCount = h.count; flash = 1; }
      if (h.out) gulp = Math.max(gulp, 1 - h.out.t / Hole.OUT);
      away.draw(-1, h.out ? h.out.t / Hole.OUT : null, clock, h.out?.m.beam ? h.out.m.beam.y - c.y - MR : 0); here.draw(1, h.in ? h.in.t / Hole.IN : null, clock);
      flash = Math.max(0, flash - dt * 2.2); gulp = Math.max(0, gulp - dt * 1.5);
      spin += dt;
      for (const b of bands) b.o.rotation.y = -spin * b.w * (1 + 2 * gulp) * 0.6;
      purpleMat.opacity = 0.08 * (1.5 + 2.5 * gulp + 0.3 * Math.sin(clock * 3));
      const pulse = 1 + 0.06 * Math.sin(clock * 4) + 0.35 * flash;
      torus.scale.setScalar(pulse); disc.scale.setScalar(pulse);
      (disc.material as THREE.MeshBasicMaterial).opacity = 0.3 + 0.6 * flash;
      rays.rotation.z = clock * 0.6; rays.scale.setScalar(1 + 0.5 * flash);
      whiteMat.opacity = 0.12 + 0.45 * flash;
      const t = (1 - flash) / 2.2 * 1.6;           // seconds since the flash, roughly, for the sparkles' flight
      for (const sp of sparks) {
        sp.m.visible = flash > 0.05;
        if (sp.m.visible) { sp.m.position.set(sp.vx * t, sp.vy * t - 1.5 * t * t, sp.vz * t); sp.m.rotation.set(clock * 5, clock * 3, 0); }
      }
    },
  };
}
