import * as THREE from 'three';
import type { MachineView } from './machines3d';
import { feederView, mat, strut } from './machines3d';
import { bakeInto } from './looks';
import { Trampoline } from './core/trampoline';
import { TRAMP } from './core/pieces';

type Ground = (x: number, z: number) => number;

/**
 * A backyard trampoline: a black mat on a ring of springs, a round steel frame with a soft safety pad over the springs in
 * the piece's color, bent legs down to the ground, and a safety net on curved poles round it. The mat dips and wobbles
 * when a marble lands, and for the big throw it leans forward and springs up with it.
 */
export function trampolineView(t: Trampoline, color: number, ground: Ground): MachineView {
  const s = t.spec, c = s.mat, r = s.r, T = TRAMP, group = new THREE.Group();
  const steel = mat(0xc9ced8, { metalness: 0.4, roughness: 0.3 }), black = mat(0x1d1f26, { roughness: 0.85 }), pad = mat(color, { roughness: 0.55 });
  const frame = new THREE.Group(); frame.position.set(c.x, c.y, c.z); frame.rotation.y = -s.yaw; group.add(frame);
  // The steel ring and the safety pad lying over it and the springs' outer ends.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r + 0.02, 0.045, 8, 64), steel); ring.rotation.x = Math.PI / 2; ring.position.y = -0.06; frame.add(ring);
  const padRing = new THREE.Mesh(new THREE.RingGeometry(r * 0.9, r + 0.08, 64, 1), pad); padRing.rotation.x = -Math.PI / 2; padRing.position.y = -0.005; frame.add(padRing);
  const padEdge = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.08, r + 0.08, 0.07, 64, 1, true), pad); padEdge.position.y = -0.04; frame.add(padEdge);
  // The mat and its springs ride on their own group, which moves with the mat.
  const moving = new THREE.Group(); frame.add(moving);
  const matR = r * 0.78, mesh = new THREE.Mesh(new THREE.CylinderGeometry(matR, matR, 0.02, 48), black); mesh.position.y = -0.012; mesh.receiveShadow = true; moving.add(mesh);
  const stripe = new THREE.Mesh(new THREE.RingGeometry(matR * 0.55, matR * 0.6, 48), mat(0xf4f4f4)); stripe.rotation.x = -Math.PI / 2; stripe.position.y = 0.0; moving.add(stripe);
  // The springs all ride up and down together: one group, its springs one mesh.
  const springs = new THREE.Group(), SPR = 40; springs.position.y = -0.015; frame.add(springs);
  for (let k = 0; k < SPR; k++) {
    const a = (k / SPR) * Math.PI * 2, len = r * 0.9 - matR + 0.03, sp = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, len, 6), steel);
    sp.rotation.z = Math.PI / 2; sp.rotation.y = -a; sp.position.set(Math.cos(a) * (matR + len / 2 - 0.01), 0, Math.sin(a) * (matR + len / 2 - 0.01));
    springs.add(sp);
  }
  // Legs: four bent W legs, in pairs, down to the ground.
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4, ca = Math.cos(a), sa = Math.sin(a);
    const top = new THREE.Vector3(ca * (r + 0.02), -0.06, sa * (r + 0.02));
    const wx = c.x + (ca * Math.cos(s.yaw) - sa * Math.sin(s.yaw)) * (r + 0.05), wz = c.z + (ca * Math.sin(s.yaw) + sa * Math.cos(s.yaw)) * (r + 0.05);
    const foot = new THREE.Vector3(ca * (r + 0.05), ground(wx, wz) - c.y, sa * (r + 0.05));
    frame.add(strut(top, foot, 0.05, steel));
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.5), steel); shoe.position.copy(foot).setY(foot.y + 0.03); shoe.rotation.y = -a; frame.add(shoe);
  }
  // The safety net: curved poles from the frame up past the net, foam-wrapped, and a see-through dark net between them.
  const POLES = 8, high = s.net + 0.12, foam = mat(0x2a2d36, { roughness: 0.7 });
  for (let k = 0; k < POLES; k++) {
    const a = (k / POLES) * Math.PI * 2 + Math.PI / POLES, ca = Math.cos(a), sa = Math.sin(a), R0 = r + 0.12;
    const pts = [new THREE.Vector3(ca * R0, -0.08, sa * R0), new THREE.Vector3(ca * (R0 + 0.06), high * 0.5, sa * (R0 + 0.06)), new THREE.Vector3(ca * R0, high, sa * R0), new THREE.Vector3(ca * (R0 - 0.08), high + 0.12, sa * (R0 - 0.08))];
    frame.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.045, 8, false), foam));
  }
  const net = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.1, r + 0.12, s.net, 48, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x30343f, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, roughness: 0.9 }));
  net.position.y = s.net / 2; net.renderOrder = 2; frame.add(net);
  const lines = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.CylinderGeometry(r + 0.11, r + 0.11, s.net, 36, 6, true), 1), new THREE.LineBasicMaterial({ color: 0x1b1d24, transparent: true, opacity: 0.45 }));
  lines.position.y = s.net / 2; frame.add(lines);
  const band = new THREE.Mesh(new THREE.TorusGeometry(r + 0.1, 0.035, 6, 48), pad); band.rotation.x = Math.PI / 2; band.position.y = s.net; frame.add(band);
  // Everything else on the frame is still: one mesh per look (the net's lines are not a mesh and stay as they are).
  bakeInto(springs, [...springs.children]);
  bakeInto(frame, frame.children.filter(o => o !== moving && o !== springs && o !== lines));
  const feed = feederView(t.feed, s.floorY, color);
  group.add(feed.group);
  const lean = new THREE.Vector3(Math.sin(T.tilt), Math.cos(T.tilt), 0);
  return {
    group,
    update(clock) {
      feed.update(clock);
      // The mat follows the physics: up its leaning line and tipped forward. Between throws it dips and wobbles where a marble landed.
      const since = clock - t.hitAt, k = Math.exp(-since * 5), dip = t.phase === 'rest' ? 0.22 * t.hitStrength * k * Math.max(-0.4, Math.cos(since * 13)) : 0;
      moving.position.copy(lean).multiplyScalar(T.stroke * t.lift); moving.position.y -= dip;
      moving.rotation.z = -T.tilt * t.lean;
      // Springs stretch toward the mat as it dips or lifts.
      const dy = moving.position.y;
      springs.position.y = -0.015 + dy * 0.5;
    },
  };
}
