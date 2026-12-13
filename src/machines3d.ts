import * as THREE from 'three';
import type { Machine } from './core/machines';
import { Toilet, Drums, Wheel } from './core/machines';
import { PAINTS } from './core/constants';

/** The moving and decorative parts of a mechanism. The solid parts marbles touch are drawn with the track. */
export interface MachineView { group: THREE.Group; update(clock: number): void }

const INK = 0x1b2238;
const mat = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra });

/** A rod from a to b. */
function strut(a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material): THREE.Mesh {
  const len = a.distanceTo(b), m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 10), material);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  m.castShadow = true;
  return m;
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
  const pivot = new THREE.Group(); pivot.position.set(s.rimR - 0.04, 1.9, -0.75);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.6), mat(0xc9ccd6, { metalness: 0.6, roughness: 0.3 }));
  handle.position.z = 0.25; pivot.add(handle);
  // The count: how many marbles are waiting, out of how many it takes to flush.
  const cv = document.createElement('canvas'); cv.width = 192; cv.height = 96;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
  sign.scale.set(2.0, 1.0, 1); sign.position.set(s.rimR + 0.3, 3.1, 0);
  let shown = -1;
  const draw = (n: number) => {
    const c = cv.getContext('2d')!;
    c.clearRect(0, 0, 192, 96);
    c.fillStyle = '#fffdf6'; c.strokeStyle = '#1b2238'; c.lineWidth = 8;
    c.beginPath(); c.roundRect(6, 6, 180, 84, 22); c.fill(); c.stroke();
    c.fillStyle = '#1b2238'; c.font = '700 60px "Lilita One", "Arial Rounded MT Bold", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(`${n} of ${s.need}`, 96, 52);
    tex.needsUpdate = true;
  };
  group.add(seat, water, swirl, pivot, sign);
  return {
    group,
    update(clock) {
      const n = Math.min(t.count, s.need);
      if (n !== shown && !t.flushing) { shown = n; draw(n); }
      const going = t.flushing > 0;
      // Water sits near the rim, and drops away down the funnel while it flushes.
      const level = going ? -0.85 : -0.22;
      water.position.y += (level - water.position.y) * 0.12; swirl.position.y = water.position.y + 0.01;
      const k = 1 - Math.min(1, Math.max(0, (-0.22 - water.position.y) / 0.7)) * 0.55;
      water.scale.setScalar(k); swirl.scale.setScalar(k);
      swirl.rotation.z = going ? clock * 9 : clock * 0.4;
      pivot.rotation.x += ((going ? 0.9 : 0) - pivot.rotation.x) * 0.25;
    },
  };
}

function drumsView(d: Drums, color: number): MachineView {
  const s = d.spec, group = new THREE.Group(), parts: THREE.Object3D[] = [];
  const steel = mat(0xc9ccd6, { metalness: 0.6, roughness: 0.3 });
  s.pads.forEach((p, i) => {
    const part = new THREE.Group(); part.position.set(p.x, p.y, p.z);
    if (i < s.pads.length - 1) {
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r * 0.94, 0.6, 28), mat(color));
      shell.position.y = -0.32; shell.castShadow = true;
      const head = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.97, p.r * 0.97, 0.05, 28), mat(0xfff6e0, { roughness: 0.8 }));
      head.position.y = -0.025;
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(p.r, 0.04, 8, 28), steel); hoop.rotation.x = Math.PI / 2; hoop.position.y = -0.02;
      part.add(shell, head, hoop);
      group.add(strut(new THREE.Vector3(p.x, 0, p.z), new THREE.Vector3(p.x, p.y - 0.6, p.z), 0.07, steel));
    } else {
      const cymbal = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r * 0.2, 0.06, 28), mat(0xe8c14a, { metalness: 0.75, roughness: 0.3 }));
      cymbal.position.y = -0.03; cymbal.castShadow = true;
      part.add(cymbal);
      group.add(strut(new THREE.Vector3(p.x, 0, p.z), new THREE.Vector3(p.x, p.y - 0.05, p.z), 0.05, steel));
    }
    group.add(part); parts.push(part);
  });
  return {
    group,
    update(clock) {
      parts.forEach((part, i) => {
        const since = clock - d.hitAt[i], ring = Math.exp(-since * (i === parts.length - 1 ? 3 : 10));
        if (i === parts.length - 1) { part.rotation.z = 0.12 + 0.3 * ring * Math.sin(since * 26); part.rotation.x = 0.2 * ring * Math.cos(since * 21); }
        else part.scale.y = 1 - 0.22 * ring * Math.cos(since * 30);
      });
    },
  };
}

function wheelView(w: Wheel, color: number): MachineView {
  const s = w.spec, group = new THREE.Group(), R = s.radius;
  group.position.set(s.c.x, s.c.y, s.c.z); group.rotation.y = -s.yaw;      // local X runs along the track, local Z is the axle
  const steel = mat(0xf4f1e8), frame = mat(color);
  const spinner = new THREE.Group();
  for (const z of [-0.42, 0.42]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.08, 10, 64), frame); rim.position.z = z; rim.castShadow = true; spinner.add(rim);
    for (let k = 0; k < s.seats; k++) {
      const a = (k / s.seats) * Math.PI * 2;
      spinner.add(strut(new THREE.Vector3(0, 0, z), new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, z), 0.04, steel));
    }
  }
  for (let k = 0; k < s.seats; k++) {
    const a = (k / s.seats) * Math.PI * 2;
    spinner.add(strut(new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, -0.42), new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0.42), 0.035, steel));
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.2, 20), mat(INK)); hub.rotation.x = Math.PI / 2; hub.castShadow = true;
  spinner.add(hub);
  // Buckets hang level however the wheel turns, so they are moved each frame rather than spun with it.
  const cup = new THREE.SphereGeometry(0.4, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), buckets: THREE.Mesh[] = [];
  for (let k = 0; k < s.seats; k++) {
    const b = new THREE.Mesh(cup, mat(PAINTS[k % PAINTS.length], { side: THREE.DoubleSide }));
    b.castShadow = true; buckets.push(b); group.add(b);
  }
  const ground = -s.c.y;
  for (const z of [-0.7, 0.7]) for (const x of [-R * 0.55, R * 0.55]) group.add(strut(new THREE.Vector3(0, 0, z), new THREE.Vector3(x, ground, z * 1.5), 0.1, frame));
  group.add(spinner);
  return {
    group,
    update() {
      spinner.rotation.z = w.angle;
      buckets.forEach((b, k) => { const phi = w.angle + (k / s.seats) * Math.PI * 2; b.position.set(Math.cos(phi) * R, Math.sin(phi) * R + 0.1, 0); });
    },
  };
}

export function buildMachineView(m: Machine, color: number): MachineView {
  if (m instanceof Toilet) return toiletView(m, color);
  if (m instanceof Drums) return drumsView(m, color);
  return wheelView(m as Wheel, color);
}
