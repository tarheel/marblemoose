import * as THREE from 'three';
import type { Machine, Feeder } from './core/machines';
import { Toilet, Drums, Wheel, Trains } from './core/machines';
import { trainsView } from './rails3d';
import { BUCKET, FEED } from './core/pieces';
import { PAINTS } from './core/constants';

/** The moving and decorative parts of a mechanism. The fixed solid parts marbles touch are drawn with the track. */
export interface MachineView { group: THREE.Group; update(clock: number): void }

const INK = 0x1b2238;
const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
const mat = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra });
const glass = () => mat(0xdff3ff, { transparent: true, opacity: 0.22, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false });

/** A rod from a to b. */
function strut(a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material): THREE.Mesh {
  const len = a.distanceTo(b), m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 10), material);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  m.castShadow = true;
  return m;
}

/** The feeder at the end of a queue: a slotted drum in a glass case, and the trapdoor on its far side. */
function feederView(f: Feeder, floorY: number, color: number): MachineView {
  const F = FEED, group = new THREE.Group();
  group.position.set(f.cx, floorY, f.cz); group.rotation.y = -Math.atan2(f.uz, f.ux);   // local +X is the way the track runs
  const drum = new THREE.Group(), paint = mat(color), y0 = 0.08, low = F.slotHigh - y0;
  // Lower half: two side pieces and a web between the slots. Upper half: solid, with a stripe so its turning shows.
  const mouth = Math.asin(F.slotHalf / F.drumR), lobe = new THREE.Shape();
  lobe.absarc(0, 0, F.drumR, mouth, Math.PI - mouth, false); lobe.closePath();
  const lobeGeo = new THREE.ExtrudeGeometry(lobe, { depth: low, bevelEnabled: false, curveSegments: 20 });
  lobeGeo.rotateX(-Math.PI / 2);                                                       // stand it up: the outline's Y runs toward -Z
  for (const side of [1, -1]) { const m = new THREE.Mesh(lobeGeo, paint); m.position.y = y0; m.scale.z = side; m.castShadow = true; drum.add(m); }
  const web = new THREE.Mesh(new THREE.BoxGeometry(2 * (F.slotAt - 0.22), low, 2 * F.slotHalf), paint); web.position.y = y0 + low / 2; drum.add(web);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(F.drumR, F.drumR, F.high - F.slotHigh, 32), paint); cap.position.y = (F.high + F.slotHigh) / 2; cap.castShadow = true; drum.add(cap);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2 * F.drumR - 0.06, 0.03, 0.14), mat(0xfffdf6)); stripe.position.y = F.high + 0.01; drum.add(stripe);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), mat(INK)); knob.position.y = F.high + 0.06; drum.add(knob);
  // The glass case: straight sides by the queue, a half round on the far side.
  const outer = F.wallR + 0.03, back = F.ahead - F.dropAt + 0.45, pane = glass();
  const round = new THREE.Mesh(new THREE.CylinderGeometry(outer, outer, F.high, 24, 1, true, 0, Math.PI), pane); round.position.y = F.high / 2;
  group.add(drum, round);
  for (const z of [F.drumR + 0.03, -F.drumR - 0.03]) { const side = new THREE.Mesh(new THREE.PlaneGeometry(back - 0.17, F.high), pane); side.position.set(-(back + 0.17) / 2, F.high / 2, z); group.add(side); }
  // The trapdoor: the far half of the floor. It slides away forward, like a drawer.
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.05, 2 * F.wallR), mat(INK));
  door.rotation.z = -F.tip; door.castShadow = true; group.add(door);
  let slid = 0;
  return {
    group,
    update() {
      drum.rotation.y = -f.phase;
      slid += ((f.open ? 1 : 0) - slid) * 0.45;
      door.position.set(0.28 + 0.62 * slid, -0.045, 0);
    },
  };
}

/** A white-gloved hand on a striped sleeve. Its origin is the wrist; the fingers point along -Y. */
function glove(): THREE.Group {
  const g = new THREE.Group(), white = mat(0xffffff, { roughness: 0.7 });
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), white); palm.scale.set(1, 1.1, 0.6); palm.position.y = -0.2;
  g.add(palm);
  for (let k = 0; k < 4; k++) {
    const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.2, 4, 8), white);
    finger.position.set(-0.13 + k * 0.087, -0.47 + (k === 0 || k === 3 ? 0.04 : 0), 0); g.add(finger);
  }
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.14, 4, 8), white); thumb.position.set(0.22, -0.18, 0); thumb.rotation.z = 0.9; g.add(thumb);
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.06, 8, 18), white); cuff.rotation.x = Math.PI / 2; g.add(cuff);
  g.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = true; });
  return g;
}

function toiletView(t: Toilet, color: number): MachineView {
  const s = t.spec, group = new THREE.Group();
  group.position.set(s.c.x, s.c.y, s.c.z); group.rotation.y = -s.yaw;      // local +X is the way the track runs
  const seat = new THREE.Mesh(new THREE.TorusGeometry(s.rimR - 0.02, 0.1, 10, 36), mat(color));
  seat.rotation.x = Math.PI / 2; seat.position.y = 0.32; seat.castShadow = true;
  const water = new THREE.Mesh(new THREE.CircleGeometry(s.rimR - 0.12, 32), mat(0x4db8ff, { transparent: true, opacity: 0.55, roughness: 0.1, depthWrite: false }));
  water.rotation.x = -Math.PI / 2;
  const swirl = new THREE.Mesh(new THREE.RingGeometry(0.25, s.rimR - 0.3, 24, 1, 0, 4.2), mat(0xffffff, { transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
  swirl.rotation.x = -Math.PI / 2;
  // The handle on the front of the tank, and where its tip is when it is up.
  const HX = s.rimR - 0.08, HY = 1.9, HZ = -0.75;
  const pivot = new THREE.Group(); pivot.position.set(HX, HY, HZ);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.6), mat(0xc9ccd6, { metalness: 0.6, roughness: 0.3 }));
  handle.position.z = 0.25; pivot.add(handle);
  // The hand lives in the tank. It comes up through a hatch in the lid, reaches over the front, and pushes the handle down.
  const TOP = 2.3, HOLE = new THREE.Vector3(s.rimR + 0.3, TOP, HZ + 0.45);
  const hatch = new THREE.Mesh(new THREE.CircleGeometry(0.3, 20), mat(INK)); hatch.rotation.x = -Math.PI / 2; hatch.position.copy(HOLE).y += 0.012;
  const hand = glove(), sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1, 12), mat(color)); sleeve.castShadow = true;
  hand.visible = sleeve.visible = false;
  const wrist = new THREE.Vector3(), root = HOLE.clone().setY(TOP - 0.5);
  const above = new THREE.Vector3(HOLE.x, TOP + 0.95, HOLE.z), over = new THREE.Vector3(HX - 0.2, HY + 0.75, HZ + 0.4), grip = new THREE.Vector3(HX - 0.1, HY + 0.52, HZ + 0.45);
  const ease = (u: number) => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };
  group.add(seat, water, swirl, pivot, hatch, sleeve, hand);
  return {
    group,
    update(clock) {
      const going = t.flushing > 0, u = t.reach, P = Toilet.PULL;
      // Water sits near the rim, and drops away down the funnel while it flushes.
      const level = going ? -0.85 : -0.22;
      water.position.y += (level - water.position.y) * 0.12; swirl.position.y = water.position.y + 0.01;
      const k = 1 - Math.min(1, Math.max(0, (-0.22 - water.position.y) / 0.7)) * 0.55;
      water.scale.setScalar(k); swirl.scale.setScalar(k);
      swirl.rotation.z = going ? clock * 9 : clock * 0.4;
      // Up out of the tank, over to the handle, push, and back the way it came.
      const push = u > 0 ? ease((u - (P - 0.08)) / 0.08) * (1 - ease((u - P - 0.1) / 0.1)) : 0;
      pivot.rotation.x += ((going || push > 0.5 ? 0.9 : 0) - pivot.rotation.x) * 0.3;
      hand.visible = sleeve.visible = u > 0;
      if (u > 0) {
        const out = u < P ? u / P : (1 - u) / (1 - P);                           // 0 in the tank .. 1 at the handle
        const a = ease(out / 0.45), b = ease((out - 0.45) / 0.4);
        wrist.lerpVectors(root, above, a).lerp(over, b).lerp(grip, ease((out - 0.85) / 0.15));
        wrist.y -= 0.22 * push;
        hand.position.copy(wrist);
        hand.rotation.set(0, 0, 0.5 * b * (1 - push));                           // tips forward over the edge, then flat onto the handle
        const from = HOLE.clone().setY(TOP - 0.3), len = from.distanceTo(wrist);
        sleeve.position.copy(from).add(wrist).multiplyScalar(0.5);
        sleeve.scale.set(1, Math.max(0.05, len), 1);
        sleeve.quaternion.setFromUnitVectors(UP, wrist.clone().sub(from).normalize());
      }
    },
  };
}

function drumsView(d: Drums, color: number): MachineView {
  const s = d.spec, group = new THREE.Group(), heads: THREE.Object3D[] = [];
  const steel = mat(0xc9ccd6, { metalness: 0.6, roughness: 0.3 }), last = s.pads.length - 1;
  s.pads.forEach((p, i) => {
    const stand = new THREE.Group(); stand.position.set(p.x, p.y, p.z); stand.rotation.y = -s.yaw;
    const part = new THREE.Group(); part.rotation.z = -p.tilt;                 // the first drum leans forward
    if (i < last) {
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r * 0.94, 0.5, 28), mat(i % 2 ? PAINTS[(i * 3) % PAINTS.length] : color));
      shell.position.y = -0.27; shell.castShadow = true;
      const head = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.97, p.r * 0.97, 0.04, 28), mat(0xfff6e0, { roughness: 0.8 }));
      head.position.y = -0.02;
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(p.r, 0.04, 8, 28), steel); hoop.rotation.x = Math.PI / 2; hoop.position.y = -0.02;
      part.add(shell, head, hoop);
    } else {
      const cymbal = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r * 0.2, 0.05, 28), mat(0xe8c14a, { metalness: 0.75, roughness: 0.3 }));
      cymbal.position.y = -0.025; cymbal.castShadow = true;
      part.add(cymbal);
    }
    stand.add(part); group.add(stand); heads.push(part);
    group.add(strut(new THREE.Vector3(p.x, 0, p.z), new THREE.Vector3(p.x, p.y - (i < last ? 0.5 : 0.05), p.z), i < last ? 0.07 : 0.05, steel));
  });
  const feed = feederView(d.feed, s.floorY, color);
  group.add(feed.group);
  return {
    group,
    update(clock) {
      feed.update(clock);
      heads.forEach((part, i) => {
        const since = clock - d.hitAt[i], ring = Math.exp(-since * (i === last ? 3 : 10));
        if (i === last) { part.rotation.z = 0.3 * ring * Math.sin(since * 26); part.rotation.x = 0.2 * ring * Math.cos(since * 21); }
        else part.scale.y = 1 - 0.22 * ring * Math.cos(since * 30);
      });
    },
  };
}

function wheelView(w: Wheel, color: number): MachineView {
  const s = w.spec, group = new THREE.Group(), R = s.radius, B = BUCKET;
  const frame = new THREE.Group();
  frame.position.set(s.c.x, s.c.y, s.c.z); frame.rotation.y = -s.yaw;      // local X runs along the wheel, local Z is the axle
  const steel = mat(0xf4f1e8), paint = mat(color), wide = B.halfWide + 0.2;
  const spinner = new THREE.Group();
  for (const z of [-wide, wide]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.07, 10, 72), paint); rim.position.z = z; rim.castShadow = true; spinner.add(rim);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(R * 0.55, 0.045, 8, 48), steel); inner.position.z = z; spinner.add(inner);
    for (let k = 0; k < s.seats; k++) {
      const a = (k / s.seats) * Math.PI * 2;
      spinner.add(strut(new THREE.Vector3(0, 0, z), new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, z), 0.04, steel));
    }
  }
  for (let k = 0; k < s.seats; k++) {
    const a = (k / s.seats) * Math.PI * 2;                                    // the axle each bucket hangs from
    spinner.add(strut(new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, -wide), new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, wide), 0.035, steel));
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 2 * wide + 0.3, 20), mat(INK)); hub.rotation.x = Math.PI / 2; hub.castShadow = true;
  spinner.add(hub);
  const ground = -s.c.y;
  for (const z of [-wide - 0.25, wide + 0.25]) for (const x of [-R * 0.5, R * 0.5]) frame.add(strut(new THREE.Vector3(0, 0, z), new THREE.Vector3(x, ground, z * 1.6), 0.1, paint));
  frame.add(spinner);
  // Buckets hang level, and tip over sideways at the top. They are the same boxes the marbles ride in.
  const buckets: THREE.Group[] = [], qy = new THREE.Quaternion().setFromAxisAngle(UP, -s.yaw), tipQ = new THREE.Quaternion();
  for (let k = 0; k < s.seats; k++) {
    const b = new THREE.Group(), m = mat(PAINTS[k % PAINTS.length]), wy = B.wall / 2 - B.floor;
    const add = (hx: number, hy: number, hz: number, x: number, y: number, z: number) => { const part = new THREE.Mesh(new THREE.BoxGeometry(2 * hx, 2 * hy, 2 * hz), m); part.position.set(x, y, z); part.castShadow = true; b.add(part); };
    add(B.halfLen + 0.05, 0.03, B.halfWide + 0.05, 0, -B.floor - 0.03, 0);
    add(0.03, B.wall / 2, B.halfWide + 0.05, B.halfLen + 0.03, wy, 0);
    add(0.03, B.wall / 2, B.halfWide + 0.05, -B.halfLen - 0.03, wy, 0);
    add(B.halfLen + 0.05, B.wall / 2, 0.03, 0, wy, B.halfWide + 0.03);
    add(B.halfLen + 0.05, B.wall / 2, 0.03, 0, wy, -B.halfWide - 0.03);
    buckets.push(b); group.add(b);
  }
  const feed = feederView(w.feed, s.floorY, color);
  group.add(frame, feed.group);
  return {
    group,
    update(clock) {
      feed.update(clock);
      spinner.rotation.z = w.angle;
      buckets.forEach((b, k) => {
        const at = w.seat(k);
        b.position.set(at.x, at.y, at.z);
        b.quaternion.copy(qy).multiply(tipQ.setFromAxisAngle(X, -w.tip[k]));
      });
    },
  };
}

export function buildMachineView(m: Machine, color: number): MachineView {
  if (m instanceof Toilet) return toiletView(m, color);
  if (m instanceof Drums) return drumsView(m, color);
  if (m instanceof Trains) return trainsView(m);
  return wheelView(m as Wheel, color);
}
