import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Machine, Feeder } from './core/machines';
import { Well, Toilet, Drums, Wheel, Trains, Gumball, Tornado, Susan, Gate, Frog, Volcano, Pileup, Dominoes, Pegs, Coaster, Trebuchet, Gondola, Duck, Jack } from './core/machines';
import { Rocket, Claw } from './core/machines';
import { ROCKET, CLAW } from './core/pieces';
import { trainsView } from './rails3d';
import { coasterView } from './coaster3d';
import type { VehicleGhost } from './tunnels3d';
import type { Placed } from './core/machines';
import { holeView } from './hole3d';
import { trampolineView } from './trampoline3d';
import { Trampoline } from './core/trampoline';
import { Hole } from './core/hole';
import { Pinball } from './core/pinball';
import { pinballView } from './pinball3d';
import { BUCKET, FEED, TANK, GUMBALL, SUSAN, FROG, VOLCANO, DOMINO, HOLD, TREB, Hold, GONDOLA, DUCK, gondolaPath, JACK, jackHat } from './core/pieces';
import { PAINTS, MR } from './core/constants';
import { chrome, paint, paint as kitPaint, plastic, rubber, steel, wood, clear, lathe, roundedBox, dome, ball, post, part, kept, merged, bake, bakeInto, dropBaked, rod as kitRod, type Piece } from './looks';

/** The moving and decorative parts of a mechanism. The fixed solid parts marbles touch are drawn with the track. */
/** `vehicles`: a line's trains or cars, for their ghosts in a tunnel (tunnels3d.ts). */
/** A group marked `userData.unit` comes off whole when a disaster breaks the piece: 'soft' (rubber or fur, it bounces) or 'fuel' (it explodes where it lands). */
/** `parts`: moving parts other code may decorate (the toys' secrets swap the jack-in-the-box's head). */
export interface MachineView { group: THREE.Group; update(clock: number): void; vehicles?: VehicleGhost[]; parts?: Record<string, THREE.Object3D>; crashes?(): Crash[] }
/** A train's engine or wagon, or a coaster's car, has just hit the ground hard after running off a broken line: its drawing, where and how fast, and where on the line it belongs. */
export interface Crash { obj: THREE.Object3D; kind: 'engine' | 'wagon' | 'car'; at: Placed; v: { x: number; y: number; z: number }; home(): Placed }

const INK = 0x1b2238;
const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
export const mat = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra });
const glass = () => mat(0xdff3ff, { transparent: true, opacity: 0.22, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false });

/** A rod from a to b. */
/** The ground's height at a spot (see terrain.ts): legs and stands reach down to it. */
type Ground = (x: number, z: number) => number;

export function strut(a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material): THREE.Mesh {
  const len = a.distanceTo(b), m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 10), material);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  m.castShadow = true;
  return m;
}

/**
 * The feeder at the end of a queue: a slotted drum in a glass case, and the trapdoor on its far side. Drawn as a toy
 * (looks.ts): the drum in glossy paint with its edges rounded inward (never past the solid drum), a cream stripe and a
 * turned chrome boss on top so its turning shows, the case framed top and bottom by chrome rims that run inside the
 * fixed wall round it, and a steel drawer for the trapdoor.
 */
export function feederView(f: Feeder, floorY: number, color: number): MachineView {
  const F = FEED, group = new THREE.Group();
  group.position.set(f.cx, floorY, f.cz); group.rotation.y = -Math.atan2(f.uz, f.ux);   // local +X is the way the track runs
  const drum = new THREE.Group(), body = paint(color), y0 = 0.08, low = F.slotHigh - y0, b = 0.03;
  // Lower half: two side pieces and a web between the slots. Their edges are bevelled inward: the outline shrinks by the
  // bevel and the bevel grows it back, so nothing reaches past the solid pieces in core/machines.ts.
  const lobeGeo = kept('feeder-lobe', () => {
    const mouth = Math.asin(F.slotHalf / F.drumR), lobe = new THREE.Shape();
    lobe.absarc(0, 0, F.drumR, mouth, Math.PI - mouth, false); lobe.closePath();
    const g = new THREE.ExtrudeGeometry(lobe, { depth: low - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 16 });
    g.rotateX(-Math.PI / 2); g.translate(0, b, 0);                                       // stand it up: the outline's Y runs toward -Z
    return g;
  });
  for (const side of [1, -1]) { const m = part(lobeGeo, body, 0, y0); m.scale.z = side; drum.add(m); }
  drum.add(part(roundedBox(2 * (F.slotAt - 0.22), low, 2 * F.slotHalf, 0.03), body, 0, y0 + low / 2));
  // Upper half: a turned cap, its top edge rounded in. A cream stripe across it and a chrome boss in the middle.
  const R0 = F.drumR, top = F.high;
  drum.add(part(lathe([[0, F.slotHigh], [R0 - 0.03, F.slotHigh], [R0, F.slotHigh + 0.03], [R0, top - 0.07], [R0 - 0.012, top - 0.025], [R0 - 0.05, top - 0.002], [R0 - 0.08, top], [0, top]], 32), body));
  drum.add(part(roundedBox(2 * R0 - 0.16, 0.05, 0.15, 0.022), plastic(0xfff6df), 0, top + 0.01));
  // The boss is round about the drum's axis, so it is drawn still, with the rims (it looks the same turning or not).
  const boss = part(lathe([[0, 0], [0.15, 0], [0.155, 0.02], [0.13, 0.05], [0.07, 0.075], [0.05, 0.1], [0.07, 0.14], [0.06, 0.17], [0, 0.18]], 20), chrome(), 0, top);
  // The glass case: straight sides by the queue, a half round on the far side (unchanged), with chrome rims top and bottom.
  const outer = F.wallR + 0.03, back = F.ahead - F.dropAt + 0.45, pane = glass();
  const round = new THREE.Mesh(new THREE.CylinderGeometry(outer, outer, F.high, 24, 1, true, 0, Math.PI), pane); round.position.y = F.high / 2;
  group.add(drum, round, boss);
  const panes: THREE.Mesh[] = [round];
  for (const z of [F.drumR + 0.03, -F.drumR - 0.03]) { const side = new THREE.Mesh(new THREE.PlaneGeometry(back - 0.17, F.high), pane); side.position.set(-(back + 0.17) / 2, F.high / 2, z); group.add(side); panes.push(side); }
  // Each rim: a half ring over the round wall and a bar along each side wall, all inside the fixed walls' thickness.
  const rims = merged('feeder-rims', () => {
    const t = 0.026, ring = new THREE.TorusGeometry(outer - 0.005, t, 6, 24, Math.PI), bar = new THREE.CylinderGeometry(t, t, back, 6), out: Piece[] = [];
    for (const y of [0.02, F.high]) {
      out.push({ geo: ring, at: [0, y, 0], turn: [Math.PI / 2, 0, -Math.PI / 2] });                // the arc on the +X side, laid flat
      for (const z of [outer - 0.005, 0.005 - outer]) out.push({ geo: bar, at: [-back / 2, y, z], turn: [0, 0, Math.PI / 2] });   // from the ring's ends back
    }
    return out;
  });
  const rimMesh = part(rims, chrome()); group.add(rimMesh);
  // Drawn in a few meshes: the drum one per material (paint, cream), the still glass one, the rims and boss one.
  bakeInto(drum, [...drum.children]);
  bakeInto(group, [...panes, rimMesh, boss]);
  // The trapdoor: the far half of the floor. It slides away forward, like a drawer.
  const door = part(roundedBox(0.6, 0.05, 2 * F.wallR, 0.02), steel(0x7d8696));
  door.rotation.z = -F.tip; group.add(door);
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

/**
 * A big white cartoon glove. Its origin is the wrist; the fingers point along -Y, spread along X,
 * and `curl(k)` bends them round toward +Z (the palm's side), as a hand closing on a bar that runs along X.
 */
function glove(): { group: THREE.Group; curl(k: number): void } {
  const g = new THREE.Group(), white = mat(0xffffff, { roughness: 0.7 }), fingers: THREE.Group[] = [];
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), white); palm.scale.set(1.05, 1.1, 0.6); palm.position.y = -0.2;
  g.add(palm);
  for (let k = 0; k < 4; k++) {
    // Each finger bends at its knuckle.
    const knuckle = new THREE.Group(); knuckle.position.set(-0.13 + k * 0.087, -0.34 + (k === 0 || k === 3 ? 0.03 : 0), 0);
    const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.2, 4, 8), white); finger.position.y = -0.13;
    knuckle.add(finger); g.add(knuckle); fingers.push(knuckle);
  }
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.14, 4, 8), white); thumb.position.set(0.22, -0.18, 0.04); thumb.rotation.z = 0.9; g.add(thumb);
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.06, 8, 18), white); cuff.rotation.x = Math.PI / 2; g.add(cuff);
  g.traverse(o => { if (o instanceof THREE.Mesh) o.castShadow = true; });
  return { group: g, curl(k) { for (const f of fingers) f.rotation.x = -1.9 * k; } };
}

/**
 * The toilet's moving and decorative parts, drawn as a toy (looks.ts; the porcelain bowl and tank are in fixed3d.ts): a
 * seat in the piece's paint, a porcelain lid with rounded edges, and a chrome flush lever on a round chrome plate.
 */
function toiletView(t: Toilet, color: number): MachineView {
  const s = t.spec, group = new THREE.Group(), white = plastic(0xfbfbfb), shine = chrome();
  group.position.set(s.c.x, s.c.y, s.c.z); group.rotation.y = -s.yaw;      // local +X is the way the track runs; the tank is at +X
  // A seat on the rim, flat and a little wider than the bowl, in the paint, and a lid on the tank.
  const seat = part(new THREE.TorusGeometry(s.rimR - 0.02, 0.15, 16, 64), plastic(color));
  seat.rotation.x = Math.PI / 2; seat.scale.z = 0.35; seat.position.y = 0.34;
  const lid = part(roundedBox(TANK.deep + 0.14, 0.12, 2 * TANK.half + 0.14, 0.05), white, s.rimR + TANK.deep / 2, TANK.top + 0.06, 0);
  const water = new THREE.Mesh(new THREE.CircleGeometry(s.rimR - 0.12, 32), mat(0x4db8ff, { transparent: true, opacity: 0.5, roughness: 0.1, depthWrite: false }));
  water.rotation.x = -Math.PI / 2; water.userData.air = 'water';
  const swirl = new THREE.Mesh(new THREE.RingGeometry(0.25, s.rimR - 0.3, 24, 1, 0, 4.2), mat(0xffffff, { transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
  swirl.rotation.x = -Math.PI / 2;
  // The flush lever, on the front of the tank near its corner. It points in along the face (+Z) and swings down.
  // It stands out from the tank on a short stem, so the hand can get its fingers round it.
  const LX = s.rimR - 0.3, LY = TANK.top - 0.4, LZ = -TANK.half + 0.2, LEN = 0.75;
  const pivot = new THREE.Group(); pivot.position.set(LX, LY, LZ);
  const plate = part(lathe([[0, -0.025], [0.16, -0.025], [0.16, 0.0], [0.13, 0.025], [0, 0.03]], 24), shine, s.rimR - 0.02, LY, LZ); plate.rotation.z = Math.PI / 2;
  const stem = part(post(0.05, 0.3, 12), shine, s.rimR - 0.16, LY, LZ); stem.rotation.z = Math.PI / 2;
  const arm = part(roundedBox(0.1, 0.1, LEN, 0.04), shine, 0, 0, LEN / 2);
  const knob = part(ball(0.1, 16), shine, 0, 0, LEN);
  pivot.add(arm, knob);
  // The hand lives in the tank. It comes up through a hatch in the lid, reaches over the front, takes hold of the lever, pulls it down, lets go, and goes back.
  const TOP = TANK.top + 0.12, HOLE = new THREE.Vector3(s.rimR + TANK.deep / 2, TOP, LZ + 0.3), HAND = 1.4;
  const hatch = new THREE.Mesh(new THREE.CircleGeometry(0.36, 24), mat(INK)); hatch.rotation.x = -Math.PI / 2; hatch.position.copy(HOLE).y += 0.012;
  const hatchRim = part(new THREE.TorusGeometry(0.37, 0.03, 8, 36), shine); hatchRim.rotation.x = Math.PI / 2; hatchRim.position.copy(HOLE).y += 0.012;
  const hand = glove(); hand.group.scale.setScalar(HAND);
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 1, 14), mat(color)); sleeve.castShadow = true;
  hand.group.visible = sleeve.visible = false;
  const ease = (u: number) => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };
  const tip = new THREE.Vector3(), wrist = new THREE.Vector3(), root = HOLE.clone().setY(TOP - 0.8), above = new THREE.Vector3(HOLE.x - 0.3, TOP + 1.3, HOLE.z);
  // The hand hangs just in front of the lever near its end, fingers down past it; closing them hooks them under it, toward the tank.
  const onKnob = (out: THREE.Vector3, angle: number) => { tip.set(0, -(LEN - 0.12) * Math.sin(angle), (LEN - 0.12) * Math.cos(angle)).add(pivot.position); return out.copy(tip).add(new THREE.Vector3(-0.13 * HAND, 0.4 * HAND, 0)); };
  group.add(seat, lid, water, swirl, plate, stem, pivot, hatch, hatchRim, sleeve, hand.group);
  let lever = 0;
  return {
    group,
    update(clock) {
      const u = t.reach, swirling = t.swirling > 0, draining = t.flushing > 0;
      // Water sits near the rim; it spins while it swirls, and drops away down the drain.
      const level = draining ? -0.75 : -0.22;
      water.position.y += (level - water.position.y) * 0.06; swirl.position.y = water.position.y + 0.01;
      const k = 1 - Math.min(1, Math.max(0, (-0.22 - water.position.y) / 0.6)) * 0.55;
      water.scale.setScalar(k); swirl.scale.setScalar(k);
      swirl.rotation.z = swirling || draining ? clock * 4 : clock * 0.3;
      // The hand's visit, by how far through it is: up and over, down onto the knob, close, pull, hold, let go, back.
      const grip = ease((u - 0.38) / 0.08) * (1 - ease((u - 0.68) / 0.06));
      const pull = u > 0 ? ease((u - 0.47) / 0.08) * (1 - ease((u - 0.7) / 0.08)) : 0;
      lever += (pull * 0.75 - lever) * (pull > 0 ? 1 : 0.25);          // held down by the hand; springs back when let go
      pivot.rotation.x = lever;
      hand.group.visible = sleeve.visible = u > 0;
      if (u > 0) {
        const near = onKnob(new THREE.Vector3(), lever), hover = near.clone().add(new THREE.Vector3(0, 0.45, 0));
        if (u < 0.38) {
          const a = ease(u / 0.2), b = ease((u - 0.2) / 0.18);
          wrist.lerpVectors(root, above, a).lerp(hover, b);
          if (u > 0.3) wrist.lerp(near, ease((u - 0.3) / 0.08));
        } else if (u < 0.74) wrist.copy(near);
        else { const back = ease((u - 0.74) / 0.26); wrist.copy(near).lerp(hover, ease(back * 3)).lerp(above, ease(back * 2 - 0.5)).lerp(root, ease(back * 2 - 1)); }
        hand.group.position.copy(wrist);
        hand.group.rotation.set(0, Math.PI / 2, 0);              // fingers spread along the lever, closing round it
        hand.curl(grip);
        const from = HOLE.clone().setY(TOP - 0.4), len = from.distanceTo(wrist);
        sleeve.position.copy(from).add(wrist).multiplyScalar(0.5);
        sleeve.scale.set(1, Math.max(0.05, len), 1);
        sleeve.quaternion.setFromUnitVectors(UP, wrist.clone().sub(from).normalize());
      }
    },
  };
}

/**
 * The kit, in the order a marble plays it. Each pad is the drum's top; what hangs below it is for looks.
 * shell: how deep the drum is; wrap: its finish ('paint' takes the piece's color).
 */
const KIT: ({ kind: 'drum'; shell: number; wrap: 'wood' | 'chrome' | 'paint' | 'pearl' } | { kind: 'hihat' | 'crash' })[] = [
  { kind: 'hihat' },
  { kind: 'drum', shell: 0.3, wrap: 'chrome' },     // snare
  { kind: 'drum', shell: 0.45, wrap: 'paint' },     // high tom
  { kind: 'drum', shell: 0.5, wrap: 'paint' },      // mid tom
  { kind: 'drum', shell: 0.8, wrap: 'paint' },      // floor tom
  { kind: 'crash' },
];

/**
 * A gumball machine, drawn as a polished toy (looks.ts): a glass globe under a domed lid with a chrome finial, a chrome
 * collar, a rounded body in glossy paint on a plinth with rubber feet, and on its front a chrome plate held by four
 * screws, with the coin slot and a chrome dial. A hand on a sleeve comes out of a hatch in the front holding a quarter,
 * puts it in, turns the dial a full turn, and goes back in.
 * The body keeps the old box's size exactly: it hides the feeder and the top of the chute. Built in the feeder's
 * frame: +X along the track, +Z the front, Y=0 at the feeder's floor.
 */
function gumballView(g: Gumball, color: number): MachineView {
  const s = g.spec, group = new THREE.Group(), shine = chrome(), body = paint(color);
  group.position.set(s.wait.x, s.floorY, s.wait.z); group.rotation.y = -s.yaw;
  const c = Math.cos(s.yaw), sn = Math.sin(s.yaw), dx = s.globe.x - s.wait.x, dz = s.globe.z - s.wait.z;
  const gx = dx * c + dz * sn, gz = -dx * sn + dz * c, gy = s.globe.y - s.floorY, R = s.globe.r;
  // The globe, under a domed lid with a finial, on a chrome collar.
  const glass = new THREE.Mesh(new THREE.SphereGeometry(R, 40, 28), clear(0xdff3ff, 0.22));
  glass.position.set(gx, gy, gz); glass.renderOrder = 3; group.add(glass);
  // The lid sits where the old cap did (0.5 wide at its foot, from just inside the glass) and rounds over to the finial.
  const lidAt = gy + R - 0.2;
  group.add(part(lathe([[0, 0], [0.5, 0], [0.52, 0.05], [0.5, 0.12], [0.44, 0.24], [0.32, 0.33], [0.16, 0.38], [0, 0.4]]), body, gx, lidAt, gz));
  group.add(part(post(0.06, 0.14, 16), shine, gx, lidAt + 0.44, gz), part(ball(0.14), shine, gx, lidAt + 0.6, gz));
  group.add(part(lathe([[R * 0.7, -0.11], [R * 0.72, -0.07], [R * 0.7, 0.0], [R * 0.64, 0.07], [R * 0.62, 0.11]], 40), shine, gx, gy - R * 0.8, gz));
  // The body: from under the globe down past the feeder and the top of the chute, wide enough to hide the feeder.
  const top = gy - R * 0.8 - 0.1, bottom = -GUMBALL.drop - 0.25, x0 = Math.min(gx - R * 0.75, -1.2), x1 = 0.75, z0 = gz - R * 0.75, z1 = 0.75;
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, my = (top + bottom) / 2;
  group.add(part(roundedBox(x1 - x0, top - bottom, z1 - z0, 0.12), body, mx, my, mz));
  // The plinth, in the same paint, on four rubber feet that tuck under its corners.
  group.add(part(roundedBox(x1 - x0 + 0.3, 0.14, z1 - z0 + 0.3, 0.05), body, mx, bottom + 0.07, mz));
  for (const fx of [x0 - 0.02, x1 + 0.02]) for (const fz of [z0 - 0.02, z1 + 0.02]) {
    const foot = part(dome(0.1, 16), rubber(), fx, bottom, fz); foot.scale.y = -0.6; group.add(foot);
  }
  // On the front: a chrome plate with a screw in each corner, the coin slot, and the dial below it.
  group.add(part(roundedBox(0.7, 1.0, 0.06, 0.025), shine, -0.3, my + 0.1, z1 + 0.03));
  for (const sx of [-0.27, 0.27]) for (const sy of [-0.42, 0.42]) {
    const screw = part(dome(0.035, 12), steel(), -0.3 + sx, my + 0.1 + sy, z1 + 0.06); screw.rotation.x = Math.PI / 2; group.add(screw);
  }
  group.add(part(roundedBox(0.06, 0.26, 0.03, 0.012), plastic(INK), -0.3, my + 0.4, z1 + 0.065));
  const dialAt = new THREE.Vector3(-0.3, my - 0.1, z1 + 0.1);
  const dial = new THREE.Group(); dial.position.copy(dialAt); group.add(dial);
  // The disc: 0.26 round and 0.08 thick as before, its face bevelled; the handle across it with a round boss in the middle.
  const disc = part(lathe([[0, -0.04], [0.26, -0.04], [0.26, 0.02], [0.23, 0.04], [0, 0.04]], 32), shine); disc.rotation.x = Math.PI / 2; dial.add(disc);
  const handle = part(roundedBox(0.46, 0.1, 0.1, 0.045), shine, 0, 0, 0.08); dial.add(handle);
  const boss = part(dome(0.07, 16), shine, 0, 0, 0.13); boss.rotation.x = Math.PI / 2; dial.add(boss);
  // The hand lives in the machine, holding a quarter. It comes out of a round hatch in the front, beside the plate, on a
  // sleeve in the paint, and goes back in when it has turned the dial.
  const hatchAt = new THREE.Vector3(0.36, my - 0.05, z1);
  const hatch = new THREE.Mesh(new THREE.CircleGeometry(0.29, 24), mat(INK)); hatch.position.copy(hatchAt).z += 0.012; group.add(hatch);
  const hatchRim = part(new THREE.TorusGeometry(0.3, 0.03, 8, 36), shine); hatchRim.position.copy(hatchAt).z += 0.012; group.add(hatchRim);
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 1, 14), body); sleeve.castShadow = true; sleeve.visible = false; group.add(sleeve);
  const hand = glove(); hand.group.scale.setScalar(1.1); hand.group.visible = false; group.add(hand.group);
  const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 20), mat(0xc9ccd2, { metalness: 0.6, roughness: 0.3 })); coin.rotation.z = Math.PI / 2; group.add(coin);
  // The still parts one mesh per look, and the dial (disc, handle, boss) one.
  bakeInto(group, group.children.filter(o => o !== dial && o !== sleeve && o !== hand.group && o !== coin)); bakeInto(dial, [...dial.children]);
  const ease = (u: number) => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };
  const slotAt = new THREE.Vector3(-0.3, (top + bottom) / 2 + 0.4, z1 + 0.05);
  // Inside, the wrist waits behind the hatch with the fingers pointing out of it; just outside, it has come clear of it.
  const inside = hatchAt.clone().setZ(z1 - 0.7), outside = hatchAt.clone().add(new THREE.Vector3(0, 0.15, 0.6)), from = hatchAt.clone().setZ(z1 - 0.05);
  const OUT = 0.12, BACK = 0.4;   // how much of the visit the hand takes to come out of the hatch, and (of the going) to get back in
  // Where the wrist is to hold the end of the dial's handle at angle a, fingers pointing in along the handle.
  const grip = (a: number) => dialAt.clone().add(new THREE.Vector3(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.16));
  const wrist = new THREE.Vector3();
  return {
    group,
    update() {
      const u = g.reach, [t0, t1] = Gumball.TURN;
      dial.rotation.z = -g.dial * Math.PI * 2;
      hand.group.visible = sleeve.visible = u > 0; coin.visible = u > 0 && u < Gumball.COIN;
      if (u <= 0) return;
      if (u < Gumball.COIN) {
        // Out of the hatch with the coin pinched in its fingers, over to the slot, and pushing it in.
        wrist.lerpVectors(inside, outside, ease(u / OUT)).lerp(slotAt.clone().add(new THREE.Vector3(0, 0.42, 0.35)), ease((u - OUT) / (0.24 - OUT)));
        wrist.lerp(slotAt.clone().add(new THREE.Vector3(0, 0.42, 0.05)), ease((u - 0.24) / 0.08));
        hand.curl(0.35);
      } else if (u < t0) {
        const k = ease((u - Gumball.COIN) / (t0 - Gumball.COIN));
        wrist.copy(slotAt).add(new THREE.Vector3(0, 0.42, 0.05)).lerp(grip(0), k);
        hand.curl(k * 0.8);
        hand.group.rotation.set(-0.5 * (1 - k), 0, -k * Math.PI / 2);
      } else if (u < t1) {
        // Holding the end of the dial's handle and turning it round: the hand goes round with it.
        const a = -g.dial * Math.PI * 2;
        wrist.copy(grip(a));
        hand.curl(0.8);
        hand.group.rotation.set(0, 0, a - Math.PI / 2);
      } else {
        // Letting go, back in front of the hatch, and in through it, the fingers turning to point out of it again.
        const go = (u - t1) / (1 - t1), k = ease(go / (1 - BACK)), into = ease((go - (1 - BACK)) / BACK);
        wrist.copy(grip(0)).lerp(outside, k).lerp(inside, into);
        hand.curl(0.8 * (1 - ease((u - t1) / 0.1)));
        hand.group.rotation.set(-0.5 * k - (Math.PI / 2 - 0.5) * into, 0, -(1 - k) * Math.PI / 2);
      }
      hand.group.position.copy(wrist);
      if (u < Gumball.COIN) hand.group.rotation.set(-Math.PI / 2 + (Math.PI / 2 - 0.5) * ease(u / (OUT + 0.04)), 0, 0);
      coin.position.copy(wrist).add(new THREE.Vector3(0, -0.5, 0.05).applyAxisAngle(X, hand.group.rotation.x + 0.5));     // pinched in the fingers as they turn
      // The sleeve, from just inside the hatch to the wrist.
      const len = from.distanceTo(wrist);
      sleeve.position.copy(from).add(wrist).multiplyScalar(0.5);
      sleeve.scale.set(1, Math.max(0.05, len), 1);
      sleeve.quaternion.setFromUnitVectors(UP, wrist.clone().sub(from).normalize());
    },
  };
}

/**
 * A tornado: a funnel cloud of gray bands round the spiral tube, narrow at the bottom and wide at
 * the top, under a dark storm cloud, with bits of debris (and a cow) whirling round it. It always
 * turns a little; while marbles ride it, it spins up, darkens, and the debris flies. Drawn as a toy (looks.ts): the cloud
 * one puffy shape, leaves in glossy plastic and splinters in wood (one instanced shape each), and a rounded toy cow; the
 * funnel's bands alternate pale and slate.
 */
function tornadoView(t: Tornado): MachineView {
  const s = t.spec, group = new THREE.Group();
  group.position.set(s.c.x, s.c.y, s.c.z);
  // The funnel: bands of wind, alternately pale and slate like a swirled candy, soft and a little glossy, sharing two
  // materials (their see-through amount moves with the wind, the same for all).
  const BANDS = 14, bands: THREE.Mesh[] = [];
  const windMats = [0xdde5ef, 0x6c7688].map(color => new THREE.MeshStandardMaterial({ color, roughness: 0.45, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false }));
  for (let i = 0; i < BANDS; i++) {
    const u = i / (BANDS - 1), r0 = 0.5 + s.radius * 0.6 + u * 1.6, r1 = r0 + 1.6 / BANDS;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, s.high / BANDS + 0.05, 24, 1, true, 0, Math.PI * 1.4), windMats[i % 2]);
    band.position.y = -0.6 + (u * (s.high + 1.2)); band.renderOrder = 3; band.userData.air = 'dust'; group.add(band); bands.push(band);
  }
  // The storm cloud on top: big soft lumps round a core, as one shape (still a little see-through: the spiral's top,
  // where marbles leave it, runs into it).
  const cloud = new THREE.Group(); cloud.position.y = s.high + 1.1; group.add(cloud);
  const grayCloud = new THREE.MeshStandardMaterial({ color: 0x5d6470, roughness: 1, transparent: true, opacity: 0.85 });
  cloud.add(new THREE.Mesh(merged('twister-cloud', () => {
    const out: Piece[] = [{ geo: ball(1.6, 16), at: [0, 0.2, 0], size: [1, 0.6, 1] }];
    for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2, r = 1.1 + (k % 3) * 0.25; out.push({ geo: ball(r, 16), at: [Math.cos(a) * 1.8, (k % 2) * 0.3, Math.sin(a) * 1.8], size: [1, 0.55, 1] }); }
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2 + 0.4; out.push({ geo: ball(0.8, 12), at: [Math.cos(a) * 1.0, 0.55 + (k % 2) * 0.15, Math.sin(a) * 1.0], size: [1, 0.75, 1] }); }
    return out;
  }), grayCloud)); cloud.children[0].userData.air = 'cloud';
  // Debris: leaves and splinters (one instanced shape each, moved every frame as the pieces were), and one small toy cow.
  const debris: { k: number; leaf: boolean; r: number; y: number; a: number; w: number }[] = [];
  const leaves = new THREE.InstancedMesh(kept('twister-leaf', () => new THREE.SphereGeometry(0.1, 8, 4).scale(1, 0.25, 0.6)), plastic(0x5aa83a), 5);
  const splinters = new THREE.InstancedMesh(roundedBox(0.3, 0.05, 0.07, 0.02, 1), wood(0x9a6a44), 5);
  leaves.castShadow = splinters.castShadow = true; leaves.frustumCulled = splinters.frustumCulled = false;
  group.add(leaves, splinters);
  for (let k = 0; k < 10; k++) debris.push({ k: k >> 1, leaf: k % 2 === 1, r: 1.4 + (k % 4) * 0.35, y: 0.5 + ((k * 0.37) % 1) * s.high, a: k * 1.3, w: 2 + (k % 3) });
  // The cow, as before about half a unit long, facing +X: a rounded white body with black patches, a head with a pink
  // muzzle, ears and little horns, black legs with rounded hooves, and a tail.
  const cow = new THREE.Group();
  const cowPart = (key: string, list: () => Piece[], m: THREE.Material) => cow.add(part(merged('twister-cow-' + key, list), m));
  cowPart('white', () => [
    { geo: roundedBox(0.5, 0.26, 0.26, 0.09, 2) },
    { geo: roundedBox(0.18, 0.18, 0.18, 0.07, 2), at: [0.3, 0.07, 0] },
    { geo: ball(0.045, 8), at: [0.29, 0.13, 0.1], size: [0.6, 0.5, 1.4] }, { geo: ball(0.045, 8), at: [0.29, 0.13, -0.1], size: [0.6, 0.5, 1.4] },
  ], plastic(0xffffff));
  cowPart('black', () => [
    { geo: ball(0.1, 10), at: [0.06, 0.09, 0.07], size: [1.1, 0.5, 0.9] }, { geo: ball(0.08, 10), at: [-0.14, 0.02, -0.1], size: [1, 0.8, 0.5] },
    ...[[0.17, 0.09], [0.17, -0.09], [-0.17, 0.09], [-0.17, -0.09]].map(([x, z]) => ({ geo: roundedBox(0.06, 0.18, 0.06, 0.025, 1), at: [x, -0.2, z] as [number, number, number] })),
    { geo: ball(0.022, 6), at: [0.39, 0.11, 0.06] }, { geo: ball(0.022, 6), at: [0.39, 0.11, -0.06] },
    { geo: kept('twister-tail', () => new THREE.CapsuleGeometry(0.015, 0.16, 2, 6)), at: [-0.27, -0.02, 0], turn: [0, 0, -0.5] },
  ], plastic(INK));
  cowPart('pink', () => [{ geo: roundedBox(0.07, 0.1, 0.13, 0.035, 1), at: [0.41, 0.03, 0] }, { geo: ball(0.05, 8), at: [-0.08, -0.13, 0], size: [1, 0.6, 1] }], plastic(0xf2a0b0));
  cowPart('horns', () => [{ geo: kept('twister-horn', () => new THREE.ConeGeometry(0.025, 0.07, 6)), at: [0.3, 0.18, 0.06] }, { geo: kept('twister-horn', () => new THREE.ConeGeometry(0.025, 0.07, 6)), at: [0.3, 0.18, -0.06] }], plastic(0xfff1c9));
  cow.userData.unit = 'soft'; group.add(cow);
  const cowAt = { r: 2.1, y: s.high * 0.6, a: 0, w: 1.3 };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), at = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), none = new THREE.Vector3(0, 0, 0);
  let spin = 0, last = 0;
  return {
    group,
    update(clock) {
      const dt = Math.min(0.1, Math.max(0, clock - last)); last = clock;
      const w = t.wind, speed = 0.4 + 5 * w;
      spin += speed * dt;
      for (const m of windMats) m.opacity = 0.22 + 0.3 * w;
      bands.forEach((b, i) => { b.rotation.y = spin * (1 + i * 0.04); b.position.x = Math.sin(clock * 0.9 + i * 0.4) * 0.15 * (i / BANDS); });
      cloud.rotation.y = spin * 0.3;
      for (const d of debris) {
        d.a += d.w * (0.2 + 2.2 * w) * dt;
        const y = d.y + Math.sin(d.a * 0.7) * 0.6 * w, shown = w > 0.05 || d.r < 1.6;
        m4.compose(at.set(Math.cos(d.a) * d.r, y, Math.sin(d.a) * d.r), q.setFromEuler(e.set(d.a * 1.3, d.a, d.a * 0.7)), shown ? one : none);
        (d.leaf ? leaves : splinters).setMatrixAt(d.k, m4);
      }
      leaves.instanceMatrix.needsUpdate = splinters.instanceMatrix.needsUpdate = true;
      cowAt.a += cowAt.w * (0.2 + 2.2 * w) * dt;
      cow.position.set(Math.cos(cowAt.a) * cowAt.r, cowAt.y + Math.sin(cowAt.a * 0.7) * 0.6 * w, Math.sin(cowAt.a) * cowAt.r);
      cow.rotation.set(cowAt.a * 1.3, cowAt.a, cowAt.a * 0.7);
      cow.visible = w > 0.15;
    },
  };
}

/**
 * The volcano's mountain, drawn over the plain cone marbles roll on (which is felt but not drawn): low-poly rock in facets,
 * charcoal at the top, brown and gray lower down, mossy at the foot. Its crater rim is broken and craggy, standing tall on
 * the far side round the crater's dead lip and low where the track comes in, and three streams of lava run down its sides.
 * Away from the rim the rock stays within a few hundredths of the real cone, so a rolling marble never sinks into it.
 */
function volcanoMountain(v: Volcano): { mesh: THREE.Group; glow: THREE.MeshStandardMaterial } {
  const c = v.spec.c, V = VOLCANO, yaw = v.spec.yaw, rim = c.y + V.deep, mesh = new THREE.Group();
  const hash = (i: number, j: number) => { const x = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return x - Math.floor(x); };
  const N = 40, RINGS = 8, rs = Array.from({ length: RINGS + 1 }, (_, i) => V.crater + 0.03 + ((V.foot + 0.04 - V.crater - 0.03) * i) / RINGS);
  const cone = (r: number) => rim - (V.high * (r - V.crater)) / (V.foot - V.crater);
  // How tall the broken rim stands, by angle in the piece's own frame (0 toward the exit): up to the lip on the far side.
  const lipAt = (local: number) => { const k = Math.min(1, Math.max(0, (Math.cos(local) - Math.cos(1.4)) / (Math.cos(0.9) - Math.cos(1.4)))); return k * k * (3 - 2 * k) * (V.lip + 0.05); };
  const height = (i: number, j: number) => {
    const r = rs[i], local = (j / N) * Math.PI * 2 - Math.PI, near = Math.max(0, 1 - (r - V.crater) / 0.5);
    const crag = i === 0 ? 0.06 + 0.12 * hash(j, 7) : 0;                    // the rim's teeth
    const bump = (hash(i, j) - 0.5) * (i === RINGS ? 0 : 0.05);            // facets, kept close to the cone
    return cone(r) + lipAt(local) * near * near + crag * (Math.abs(local) > 2.4 ? 0.3 : 1) + bump + 0.015;
  };
  const top = new THREE.Color(0x3a302c), mid = new THREE.Color(0x6e5646), low = new THREE.Color(0x7a7066), moss = new THREE.Color(0x5f7a3c);
  const pos: number[] = [], col: number[] = [], P = (i: number, j: number) => {
    const local = (j / N) * Math.PI * 2 - Math.PI, a = local + yaw, r = rs[i] + (i > 0 && i < RINGS ? (hash(j, i + 3) - 0.5) * 0.06 : 0);
    return [c.x + Math.cos(a) * r, height(i, j), c.z + Math.sin(a) * r];
  };
  const shade = (i: number, j: number) => {
    const u = i / RINGS, k = hash(i + 11, j) * 0.12, cl = u < 0.35 ? top.clone().lerp(mid, u / 0.35) : u < 0.8 ? mid.clone().lerp(low, (u - 0.35) / 0.45) : low.clone().lerp(moss, (u - 0.8) / 0.2);
    return cl.multiplyScalar(0.94 + k);
  };
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < N; j++) {
    const a = P(i, j), b = P(i, j + 1), d = P(i + 1, j), e = P(i + 1, j + 1), s1 = shade(i, j), s2 = shade(i, j + 0.5);
    pos.push(...a, ...d, ...b, ...b, ...d, ...e);
    for (let k = 0; k < 3; k++) col.push(s1.r, s1.g, s1.b);
    for (let k = 0; k < 3; k++) col.push(s2.r, s2.g, s2.b);
  }
  // The inside of the broken rim, down to the crater's own rim, dark.
  const inner = new THREE.Color(0x2a211e);
  for (let j = 0; j < N; j++) {
    const a0 = (j / N) * Math.PI * 2 - Math.PI + yaw, a1 = ((j + 1) / N) * Math.PI * 2 - Math.PI + yaw, r = V.crater - 0.04, t0 = P(0, j), t1 = P(0, j + 1);
    const q0 = [c.x + Math.cos(a0) * r, Math.min(t0[1], rim), c.z + Math.sin(a0) * r], q1 = [c.x + Math.cos(a1) * r, Math.min(t1[1], rim), c.z + Math.sin(a1) * r];
    pos.push(...q0, ...t0, ...q1, ...q1, ...t0, ...t1);
    for (let k = 0; k < 6; k++) col.push(inner.r, inner.g, inner.b);
  }
  // A craggy ring of rocks round the moat, over its plain outer wall (open where the track leaves).
  const foot = rim - V.high, far = foot - V.below, gate = Math.asin((0.5 + 0.05) / V.out) + 0.03, M = 72;
  const moat = (local: number) => far - V.drop * (1 - Math.abs(local) / Math.PI) - V.tilt * (V.out - V.foot);
  const stone = new THREE.Color(0x6a5f58), mossy = new THREE.Color(0x667a45);
  for (let j = 0; j < M; j++) {
    const l0 = (j / M) * Math.PI * 2 - Math.PI, l1 = ((j + 1) / M) * Math.PI * 2 - Math.PI;
    if (Math.abs((l0 + l1) / 2) < gate) continue;
    const prof = (local: number, k: number) => {
      const yb = moat(local) - 0.06, yt = yb + V.wall + 0.04 + 0.14 * hash(k, 91), a = local + yaw, jag = (q: number) => 0.12 * (hash(k, q) - 0.5);
      return [[V.out - 0.01, yb], [V.out - 0.01, yt], [V.out + 0.3 + jag(1), yt - 0.14], [V.out + 0.7 + jag(2), yb - 0.3 + jag(3)], [V.out + 1.1 + jag(4), yb - 0.95]]
        .map(([r, y]) => [c.x + Math.cos(a) * r, y, c.z + Math.sin(a) * r]);
    };
    const A = prof(l0, j), B = prof(l1, (j + 1) % M);
    for (let q = 0; q < 4; q++) {
      pos.push(...A[q], ...B[q], ...A[q + 1], ...A[q + 1], ...B[q], ...B[q + 1]);
      const cl = (q < 2 ? top.clone().lerp(mid, 0.5) : q === 2 ? mid.clone().lerp(stone, 0.5) : stone.clone().lerp(mossy, 0.25)).multiplyScalar(0.85 + 0.25 * hash(j, q + 20));
      for (let k = 0; k < 6; k++) col.push(cl.r, cl.g, cl.b);
    }
  }
  // The mountain's foot, down the step to the moat's floor.
  for (let j = 0; j < N; j++) {
    const t0 = P(RINGS, j), t1 = P(RINGS, j + 1), l0 = (j / N) * Math.PI * 2 - Math.PI, l1 = ((j + 1) / N) * Math.PI * 2 - Math.PI, r = V.foot + 0.05;
    const q0 = [c.x + Math.cos(l0 + yaw) * r, moat(l0) + V.tilt * (V.out - V.foot) + 0.01, c.z + Math.sin(l0 + yaw) * r], q1 = [c.x + Math.cos(l1 + yaw) * r, moat(l1) + V.tilt * (V.out - V.foot) + 0.01, c.z + Math.sin(l1 + yaw) * r];
    pos.push(...t0, ...q0, ...t1, ...t1, ...q0, ...q1);
    const cl = moss.clone().lerp(low, 0.5).multiplyScalar(0.9 + 0.15 * hash(j, 55));
    for (let k = 0; k < 6; k++) col.push(cl.r, cl.g, cl.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const rock = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, side: THREE.DoubleSide }));
  rock.castShadow = true; rock.receiveShadow = true; mesh.add(rock);
  // Lava streams: ribbons from the rim, winding a little on the way down, narrowing and fading to a dull red.
  const glow = new THREE.MeshStandardMaterial({ color: 0xff6a1a, emissive: 0xff3a00, emissiveIntensity: 0.9, roughness: 0.5, vertexColors: true });
  const lp: number[] = [], lc: number[] = [], hot = new THREE.Color(0xffd040), cool = new THREE.Color(0x8a1a08);
  for (const [start, len] of [[0.45, 1], [-1.0, 0.8], [2.0, 0.65]] as [number, number][]) {
    const STEPS = 14;
    for (let s = 0; s < STEPS; s++) {
      const row = (k: number) => {
        const u = (k / STEPS) * len, r = V.crater + 0.04 + (V.foot - V.crater - 0.1) * u, local = start + 0.18 * Math.sin(u * 7 + start * 3), a = local + yaw;
        const w = 0.09 * (1 - 0.6 * u), ux = Math.cos(a), uz = Math.sin(a), y = cone(r) + lipAt(local) * Math.max(0, 1 - (r - V.crater) / 0.5) ** 2 + 0.05;
        return { L: [c.x + ux * r - uz * w, y, c.z + uz * r + ux * w], R: [c.x + ux * r + uz * w, y, c.z + uz * r - ux * w], col: hot.clone().lerp(cool, u / len) };
      };
      const p0 = row(s), p1 = row(s + 1);
      lp.push(...p0.L, ...p1.L, ...p0.R, ...p0.R, ...p1.L, ...p1.R);
      for (const q of [p0, p1, p0, p0, p1, p1]) lc.push(q.col.r, q.col.g, q.col.b);
    }
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3)); lg.computeVertexNormals();
  mesh.add(new THREE.Mesh(lg, Object.assign(glow, { side: THREE.DoubleSide })));
  return { mesh, glow };
}

/** The volcano's fire: lava glowing in the crater, smoke while it rumbles, and a fountain of sparks when it blows. */
function volcanoView(v: Volcano): MachineView {
  const c = v.spec.c, V = VOLCANO, group = new THREE.Group();
  const mountain = volcanoMountain(v);
  group.add(mountain.mesh);
  const lavaMat = mat(0xff5a1f, { emissive: 0xff3300, emissiveIntensity: 0.6, roughness: 0.4 });
  const lava = new THREE.Mesh(new THREE.CircleGeometry(V.crater - 0.02, 28), lavaMat);
  lava.rotation.x = -Math.PI / 2; lava.position.set(c.x, c.y + 0.015, c.z); group.add(lava);
  // The crater's glow: an additive halo, not a light (adding a light makes every material recompile its shaders, a freeze).
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), light = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 12), lightMat); light.scale.y = 0.6; light.position.set(c.x, c.y + 0.5, c.z); group.add(light);
  const smokeMat = new THREE.MeshStandardMaterial({ color: 0x8a8a8a, transparent: true, opacity: 0.5, depthWrite: false, roughness: 1 });
  const sparkMat = mat(0xffb020, { emissive: 0xff6a00, emissiveIntensity: 1.5 });
  const puffs = Array.from({ length: 14 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), smokeMat.clone()); m.visible = false; group.add(m); return { m, t: 99, x: 0, z: 0 }; });
  const sparks = Array.from({ length: 24 }, (_, k) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), sparkMat); m.visible = false; group.add(m); const a = (k / 24) * Math.PI * 2 + k; return { m, vx: Math.cos(a) * (0.8 + (k % 5) * 0.3), vz: Math.sin(a) * (0.8 + (k % 5) * 0.3), vy: 4 + (k % 7) * 0.5 }; });
  let last = 0, next = 0;
  return {
    group,
    update(clock: number) {
      const dt = Math.min(0.1, Math.max(0, clock - last)); last = clock;
      const heat = Math.max(v.shake, 0.15);
      lavaMat.emissiveIntensity = 0.5 + 1.8 * heat + 0.2 * Math.sin(clock * 9);
      lightMat.opacity = 0.3 * heat;
      mountain.glow.emissiveIntensity = 0.7 + 1.3 * heat + 0.15 * Math.sin(clock * 3);
      mountain.mesh.position.y = v.shake > 0.4 ? 0.012 * Math.sin(clock * 47) : 0;
      lava.position.y = c.y + 0.015 + (v.shake > 0 ? 0.02 * Math.sin(clock * 40) : 0);
      // Smoke: a slow trickle always, thick while it rumbles and blows.
      next -= dt * (v.shake > 0 ? 9 : 0.8);
      if (next <= 0) { next = 1; const p = puffs.find(q => q.t > 3) ?? puffs[0]; p.t = 0; p.x = c.x + (Math.random() - 0.5) * 0.4; p.z = c.z + (Math.random() - 0.5) * 0.4; }
      for (const p of puffs) {
        p.t += dt; p.m.visible = p.t < 3;
        if (!p.m.visible) continue;
        p.m.position.set(p.x + p.t * 0.25, c.y + V.deep + 0.3 + p.t * 1.1, p.z);
        p.m.scale.setScalar(0.6 + p.t * 0.8);
        (p.m.material as THREE.MeshStandardMaterial).opacity = 0.5 * (1 - p.t / 3);
      }
      // Sparks fly for a moment after each eruption.
      const t = v.since, on = t < 1.4;
      for (const s of sparks) {
        s.m.visible = on;
        if (on) s.m.position.set(c.x + s.vx * t, c.y + V.deep + s.vy * t - 4.9 * t * t, c.z + s.vz * t);
      }
    },
  };
}

/**
 * The trebuchet: a wooden frame of two A-shaped trestles holding the axle, the arm (on the far side of the feeder, the cup
 * reaching back to it on a short crossbar), a painted counterweight box that hangs from the short end and stays upright,
 * and a spoked winding wheel on the axle. The cup is drawn over the arm's physics shapes. A pennant flies from the frame.
 * Drawn as a toy (looks.ts): varnished wood with rounded ends, steel axle, hub and bands, the cup and counterweight in
 * glossy paint with rounded edges (inside the physics shapes), and the target's striped rim as two shapes.
 */
function trebuchetView(t: Trebuchet, color: number, ground: Ground): MachineView {
  const s = t.spec, T = TREB, group = new THREE.Group(), frame = new THREE.Group();
  frame.position.set(s.pivot.x, s.pivot.y, s.pivot.z); frame.rotation.y = -s.yaw;   // local X along the axle (the track's way), Z to the right
  const oak = wood(), dark = wood(0x8a5a32), body = paint(color), iron = steel(0x9aa1ad);
  const beamX = 0.5, cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Trestles: legs splayed across, from the axle down to the ground, with a crossbar. One beyond the arm, one behind the feeder.
  for (const x of [beamX + 0.38, -1.55]) {
    const foot = (dz: number) => ground(s.pivot.x + x * cy - dz * sy, s.pivot.z + x * sy + dz * cy) - s.pivot.y;
    for (const dz of [-1.3, 1.3]) frame.add(kitRod(V(x, 0, 0), V(x, foot(dz), dz), 0.09, oak));
    const low = Math.max(foot(-1.3), foot(1.3)), k = Math.min(0.9, 2.2 / Math.max(2.2, -low));
    frame.add(kitRod(V(x, low * k, -1.3 * k), V(x, low * k, 1.3 * k), 0.06, dark));
  }
  const axle = part(post(0.09, 2.7, 16), iron, (beamX + 0.5 - 1.7) / 2); axle.rotation.z = Math.PI / 2; frame.add(axle);
  // Round steel caps on the axle's ends.
  for (const x of [(beamX + 0.5 - 1.7) / 2 - 1.36, (beamX + 0.5 - 1.7) / 2 + 1.36]) { const cap = part(dome(0.13, 16), iron, x); cap.rotation.z = x < 0 ? Math.PI / 2 : -Math.PI / 2; frame.add(cap); }
  // A pennant on a pole above the far trestle.
  frame.add(kitRod(V(beamX + 0.38, 0, 0), V(beamX + 0.38, 1.6, 0), 0.03, dark), part(ball(0.06, 12), chrome(), beamX + 0.38, 1.66, 0));
  const flagShape = new THREE.Shape(); flagShape.moveTo(0, 0); flagShape.lineTo(0, -0.34); flagShape.lineTo(0.6, -0.17); flagShape.closePath();
  const flag = new THREE.Mesh(new THREE.ShapeGeometry(flagShape), mat(0xff4f9a, { side: THREE.DoubleSide })); flag.position.set(beamX + 0.38, 1.6, 0); flag.rotation.y = -Math.PI / 2; frame.add(flag);
  // The arm: local Y out along the long end, Z the way it swings.
  const arm = new THREE.Group(); frame.add(arm);
  arm.add(part(roundedBox(0.18, T.arm + T.cw + 0.3, 0.26, 0.06), oak, beamX, (T.arm - T.cw) / 2, 0));
  const b = T.arm + MR;
  // The cup, each wall a rounded box no bigger than the physics shape it stands for.
  const box = (hx: number, hy: number, hz: number, x: number, y: number, z: number, m: THREE.Material) => arm.add(part(roundedBox(2 * hx, 2 * hy, 2 * hz, 0.03), m, x, y, z));
  box(0.36, 0.08, 0.34, 0, b + 0.08, 0.24, body);                 // the cup: floor,
  box(0.36, 0.33, 0.06, 0, b - 0.25, -0.06, body);                // back wall,
  for (const side of [-1, 1]) box(0.04, 0.27, 0.2, side * 0.32, b - 0.27, 0.08, body);
  box((beamX - 0.36) / 2 + 0.04, 0.07, 0.09, (beamX + 0.36) / 2, b - 0.05, 0, dark);   // and the crossbar to the beam
  const hub = part(lathe([[0, -0.15], [0.15, -0.15], [0.17, -0.12], [0.17, 0.12], [0.15, 0.15], [0, 0.15]], 24), iron, beamX); hub.rotation.z = Math.PI / 2; arm.add(hub);
  // The winding wheel, on the axle behind the arm; it turns with it. Rim, spokes and handles are one shape.
  const wheel = new THREE.Group(); wheel.position.x = -1.2; frame.add(wheel);
  wheel.add(part(merged('treb-wheel', () => {
    const out: Piece[] = [{ geo: new THREE.TorusGeometry(0.55, 0.05, 8, 32), turn: [0, Math.PI / 2, 0] }];
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2, h = a + 0.26;
      out.push({ geo: new THREE.CapsuleGeometry(0.03, 0.55, 3, 8), at: [0, Math.cos(a) * 0.275, Math.sin(a) * 0.275], turn: [a, 0, 0] });
      out.push({ geo: new THREE.CapsuleGeometry(0.035, 0.24, 3, 8), at: [0, Math.cos(h) * 0.72, Math.sin(h) * 0.72], turn: [h, 0, 0] });
    }
    return out;
  }), dark));
  // The counterweight: a painted box with steel bands and hangers, hanging from the short end, upright whatever the arm does.
  const cw = new THREE.Group(); frame.add(cw);
  cw.add(part(roundedBox(0.62, 0.7, 0.7, 0.08), body, 0, -0.55, 0));
  cw.add(part(merged('treb-bands', () => {
    const out: Piece[] = [];
    for (const y of [-0.35, -0.75]) out.push({ geo: roundedBox(0.66, 0.06, 0.74, 0.025, 2), at: [0, y, 0] });
    for (const dz of [-0.25, 0.25]) out.push({ geo: new THREE.CapsuleGeometry(0.025, Math.hypot(0.22, dz), 3, 8), at: [0, -0.11, dz / 2], turn: [Math.atan2(-dz, 0.22), 0, 0] });   // from the hook (0, 0, 0) to (0, -0.22, dz)
    return out;
  }), iron));
  // A red and white striped rim round the funnel, like a target: the red segments as one shape, the white as another.
  const F = T.funnel, rimRing = new THREE.Group(); rimRing.position.set(s.funnel.x, s.funnel.y + 0.04, s.funnel.z);
  for (const red of [true, false]) rimRing.add(part(merged(`treb-rim:${Math.round(F.r * 1000)}:${red}`, () => {
    const out: Piece[] = [];
    for (let k = red ? 0 : 1; k < 16; k += 2) out.push({ geo: new THREE.TorusGeometry(F.r + 0.06, 0.08, 10, 8, (Math.PI * 2) / 16), turn: [Math.PI / 2, 0, (k / 16) * Math.PI * 2] });
    return out;
  }), plastic(red ? 0xff3b30 : 0xffffff)));
  // One mesh per look for the still frame, the arm, the counterweight and the rim (the flag waves on its own).
  bakeInto(frame, frame.children.filter(o => o !== arm && o !== wheel && o !== cw && o !== flag));
  bakeInto(arm, [...arm.children]); bakeInto(cw, [...cw.children]); bakeInto(rimRing, [...rimRing.children]);
  const feed = feederView(t.feed, s.floorY, color);
  group.add(frame, feed.group, rimRing);
  return {
    group,
    update(clock) {
      feed.update(clock);
      const a = t.angle;
      arm.rotation.x = Math.PI / 2 - a;
      wheel.rotation.x = Math.PI / 2 - a;
      cw.position.set(beamX, Math.sin(a + Math.PI) * T.cw, Math.cos(a + Math.PI) * T.cw);
      flag.rotation.x = 0.15 * Math.sin(clock * 3.1);
    },
  };
}

/**
 * The jack-in-the-box: a painted box with a lid and a crank on its right side; inside, a clown on a big spring, wearing
 * the hat the marbles ride in (drawn over the hat's physics shapes, see-through, with stripes). The crank turns while the
 * tune plays; the lid flies open, the clown shoots up leaning forward, bobs, and sinks back.
 */
function jackView(j: Jack, color: number, ground: Ground): MachineView {
  const s = j.spec, J = JACK, group = new THREE.Group(), sn = Math.sin(J.lean), cs = Math.cos(J.lean);
  group.position.set(s.hat.x, s.hat.y, s.hat.z); group.rotation.y = -s.yaw;          // local X forward, Y up, Z right; the origin is the hat's floor at rest
  const paint = mat(color, { roughness: 0.45 }), trim = mat(0xffd23f, { roughness: 0.4 }), dark = mat(INK);
  const toLocal = (p: { x: number; y: number; z: number }) => { const dx = p.x - s.hat.x, dz = p.z - s.hat.z, c = Math.cos(s.yaw), n = Math.sin(s.yaw); return new THREE.Vector3(dx * c + dz * n, p.y - s.hat.y, -dx * n + dz * c); };
  const hinge = toLocal(j.hinge), gate = toLocal(s.gate), rimUp = hinge.y - 0.05, W = J.wall;
  // The box: from behind the hat's back wall to in front of its front wall at the rim, and well below the floor (room for the spring).
  const x0 = hinge.x - 0.12, x1 = hinge.x + j.lidLong - 0.08, y0 = -(J.x + W) * sn - J.floor - 1.25, y1 = rimUp, zw = J.z + W + 0.16;
  const panel = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; group.add(o); return o; };
  panel(x1 - x0, 0.1, 2 * zw, (x0 + x1) / 2, y0 - 0.05, 0, paint);                            // bottom
  for (const z of [-zw, zw]) panel(x1 - x0, y1 - y0, 0.08, (x0 + x1) / 2, (y0 + y1) / 2, z, paint);     // sides
  panel(0.08, y1 - y0, 2 * zw, x1, (y0 + y1) / 2, 0, paint);                                    // front
  const under = gate.y - 0.12;                                                                // the back: below the track coming in, and either side of it
  panel(0.08, under - y0, 2 * zw, x0, (y0 + under) / 2, 0, paint);
  for (const z of [-1, 1]) panel(0.08, y1 - under, zw - 0.62, x0, (under + y1) / 2, z * (zw + 0.62) / 2, paint);
  // Four legs down to the ground.
  const legM = mat(0xffd23f, { roughness: 0.5 }), cy = Math.cos(s.yaw), sy = Math.sin(s.yaw);
  for (const lx of [x0 + 0.15, x1 - 0.15]) for (const lz of [-zw + 0.15, zw - 0.15]) {
    const g0 = ground(s.hat.x + lx * cy - lz * sy, s.hat.z + lx * sy + lz * cy) - s.hat.y;
    if (g0 < y0 - 0.1) group.add(strut(new THREE.Vector3(lx, y0 - 0.1, lz), new THREE.Vector3(lx, g0, lz), 0.07, legM));
  }
  // Yellow trim round the top edge and big dots on the sides.
  for (const z of [-zw, zw]) panel(x1 - x0 + 0.1, 0.1, 0.12, (x0 + x1) / 2, y1 - 0.05, z, trim);
  panel(0.12, 0.1, 2 * zw + 0.1, x1, y1 - 0.05, 0, trim);
  const dots = [0xff4f9a, 0x2ec4ff, 0x3ddc84, 0xffd23f];
  for (const [k, [u, v]] of [[0.25, 0.3], [0.7, 0.62], [0.35, 0.8], [0.75, 0.22]].entries()) for (const z of [-1, 1]) {
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.17, 20), mat(dots[k], { roughness: 0.4 }));
    dot.position.set(x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, z * (zw + 0.045)); dot.rotation.y = z > 0 ? 0 : Math.PI; group.add(dot);
  }
  const still = [...group.children];
  // The crank, on the right side: a disc and a handle.
  const crank = new THREE.Group(); crank.position.set((x0 + x1) / 2, (y0 + y1) / 2, zw + 0.06); group.add(crank);
  const hubM = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 18), trim); hubM.rotation.x = Math.PI / 2; crank.add(hubM);
  const armM = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.62, 0.06), trim); armM.position.set(0, 0.28, 0.06); crank.add(armM);
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.32, 12), mat(0xff3b30)); knob.rotation.x = Math.PI / 2; knob.position.set(0, 0.56, 0.2); crank.add(knob);
  // The lid, hinged along the back edge.
  const lid = new THREE.Group(); lid.position.copy(hinge); group.add(lid);
  const lidM = new THREE.Mesh(new THREE.BoxGeometry(j.lidLong, 0.1, 2 * zw + 0.06), paint); lidM.position.set(j.lidLong / 2, 0.05, 0); lidM.castShadow = true; lid.add(lidM);
  const lidTrim = new THREE.Mesh(new THREE.BoxGeometry(j.lidLong + 0.04, 0.04, 2 * zw + 0.1), trim); lidTrim.position.set(j.lidLong / 2, 0.11, 0); lid.add(lidTrim);
  // The clown: hat, head, ruff and spring, moving up the hat's line.
  const clown = new THREE.Group(); group.add(clown);
  const hatSide = mat(0xffffff, { transparent: true, opacity: 0.28, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false });
  const stripe = mat(color, { transparent: true, opacity: 0.55, roughness: 0.3, side: THREE.DoubleSide, depthWrite: false });
  const shear = new THREE.Matrix4().makeShear(0, 0, sn / cs, 0, 0, 0);
  const wallAt = (hx: number, hz: number, x: number, z: number, m: THREE.Material, from = -J.floor, to = rimUp) => {
    // An upright wall on the floor, leaning with the line, its top level: a box sheared forward.
    const g = new THREE.BoxGeometry(2 * hx, to - from, 2 * hz); g.translate(0, (to - from) / 2 + from, 0); g.applyMatrix4(shear);
    const o = new THREE.Mesh(g, m); o.position.set(x, 0, z); o.renderOrder = 2; clown.add(o); return o;
  };
  const X = J.x, Z = J.z;
  // The hat's walls: the physics' own shapes (all but the hidden skirt), see-through.
  for (const pts of jackHat(rimUp, gate.y - 0.05).slice(1, -1)) {
    const g = new ConvexGeometry(Array.from({ length: pts.length / 3 }, (_, k) => new THREE.Vector3(pts[3 * k], pts[3 * k + 1], pts[3 * k + 2])));
    const o = new THREE.Mesh(g, hatSide); o.renderOrder = 2; clown.add(o);
  }
  // Stripes round the hat, and a band near its top.
  for (const z of [-1, 1]) for (let k = -2; k <= 2; k++) wallAt(0.07, 0.01, k * 0.26, z * (Z + W + 0.01), stripe, -J.floor - X * sn + 0.1, rimUp - 0.3);
  for (const z of [-1, 1]) wallAt(X + W + 0.02, 0.012, 0, z * (Z + W + 0.02), mat(0xff3b30, { roughness: 0.4 }), rimUp - 0.28, rimUp - 0.12);
  const floorM = new THREE.Mesh(new THREE.BoxGeometry(2 * (X + W), J.floor, 2 * (Z + W)), mat(color, { roughness: 0.4 }));
  floorM.position.set(0, -J.floor / 2, 0); floorM.rotation.z = -J.lean; clown.add(floorM);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.06, 32), mat(color, { roughness: 0.4 })); brim.position.set(0.0, -J.floor - 0.03, 0); brim.rotation.z = -J.lean; clown.add(brim);
  // The head under the hat (round face toward the front, red nose, rosy cheeks, a smile, fluffy hair either side).
  const head = new THREE.Group(); head.userData.unit = 'soft'; head.rotation.z = -J.lean; head.position.set(-0.55 * sn, -J.floor - 0.55 * cs, 0); clown.add(head);
  const ball = (r: number, m: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), m); b.position.set(x, y, z); b.scale.set(sx, sy, sz); b.castShadow = true; head.add(b); return b; };
  ball(0.52, mat(0xfff1dc, { roughness: 0.6 }), 0, 0, 0);
  ball(0.11, mat(0xff2d2d, { roughness: 0.3 }), 0.52, 0.0, 0);
  for (const z of [-1, 1]) {
    ball(0.075, dark, 0.44, 0.17, z * 0.17);
    ball(0.1, mat(0xff9fb4, { roughness: 0.7 }), 0.42, -0.08, z * 0.28, 0.4, 1, 1);
    ball(0.2, mat(0xff8a1f, { roughness: 0.9 }), -0.1, 0.05, z * 0.5, 1, 1, 0.8);
    ball(0.16, mat(0xff8a1f, { roughness: 0.9 }), -0.25, -0.15, z * 0.45);
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 8, 20, Math.PI), mat(0xd9314a)); smile.position.set(0.47, -0.16, 0); smile.rotation.set(0, Math.PI / 2, Math.PI); head.add(smile);
  const ruff = new THREE.Group(); ruff.position.set(0, -0.6, 0); head.add(ruff);
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2, b = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), mat(k % 2 ? 0xffffff : 0x2ec4ff, { roughness: 0.6 })); b.scale.set(1, 0.45, 1); b.position.set(Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42); ruff.add(b); }
  // The spring: a coil from the box's floor up to the ruff, stretching as the clown rises.
  const coilPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 160; i++) { const a = (i / 160) * Math.PI * 2 * 7; coilPts.push(new THREE.Vector3(Math.cos(a) * 0.3, i / 160, Math.sin(a) * 0.3)); }
  const coil = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 320, 0.035, 6), mat(0xc9ccd2, { metalness: 0.5, roughness: 0.3 })); group.add(coil);
  // Drawn in few meshes: the box, legs, trim and dots one per look, and each moving part (crank, lid, the hat with its
  // floor and brim, the head with its ruff) one per material.
  bakeInto(group, still); bakeInto(crank, [...crank.children]); bakeInto(lid, [...lid.children]);
  bakeInto(head, [...head.children]); bakeInto(clown, clown.children.filter(o => o !== head));
  const neck = new THREE.Vector3(), base = new THREE.Vector3(0.1, y0 + 0.02, 0);
  return {
    group,
    parts: { head },
    update(clock) {
      // The clown bounces on its spring (drawn only), the head wobbles side to side and the lid shudders as it slams open.
      const up = j.rise + (j.phase === 'bob' ? Jack.bounce(j.clock) : 0);
      clown.position.set(up * sn, up * cs, 0);
      const boing = j.phase === 'bob' ? Math.exp(-j.clock * 2.4) : 0;
      head.rotation.x = 0.28 * Math.sin(j.clock * 11) * boing;
      head.scale.set(1, 1 + 0.12 * Math.sin(j.clock * 18) * boing, 1);
      lid.rotation.z = j.lid + (j.phase === 'pop' || j.phase === 'bob' ? -0.18 * Math.sin((j.phase === 'pop' ? j.clock : j.clock + Jack.pop()) * 30) * Math.exp(-(j.phase === 'pop' ? j.clock : j.clock + Jack.pop()) * 7) : 0);
      crank.rotation.z = j.phase === 'tune' ? -j.clock * 5 : crank.rotation.z;
      // The coil runs from its base on the box's floor to under the ruff.
      neck.set(clown.position.x - 0.55 * sn - 0.6 * sn - J.floor * sn, clown.position.y - J.floor - 0.55 * cs - 0.6 * cs, 0);
      const len = Math.max(0.05, neck.distanceTo(base));
      coil.position.copy(base); coil.scale.set(1, len, 1);
      coil.quaternion.setFromUnitVectors(UP, neck.clone().sub(base).normalize());
      void clock;
    },
  };
}

/**
 * Plinko's pegs, which slide from side to side to free a jam. Drawn as a toy (looks.ts): turned plastic pegs with a
 * rounded top, no wider than the physics peg, a bright color for each row, all of them one instanced shape.
 */
function pegsView(p: Pegs): MachineView {
  const s = p.spec, group = new THREE.Group(), r = s.r, h = s.high;
  const geo = lathe([[0, 0], [r, 0], [r, h - 0.05], [r - 0.012, h - 0.018], [r - 0.035, h], [0, h]], 12);
  const pegs = new THREE.InstancedMesh(geo, plastic(0xffffff), s.pegs.length), ROW = [0xff3b30, 0xff9f1a, 0xffd23f, 0x3ddc84, 0x2ec4ff, 0xa66bff];
  const m4 = new THREE.Matrix4(), c = new THREE.Color();
  // Rows alternate: one peg, then two (core/pieces.ts plinko()).
  let row = 0, inRow = 0;
  s.pegs.forEach((at, k) => {
    if (inRow === (row % 2 ? 2 : 1)) { row++; inRow = 0; }
    inRow++;
    pegs.setMatrixAt(k, m4.makeTranslation(at.x, at.y, at.z)); pegs.setColorAt(k, c.setHex(ROW[row % ROW.length]));
  });
  pegs.castShadow = true; group.add(pegs);
  return { group, update() { group.position.set(-Math.sin(s.yaw) * p.shift, 0, Math.cos(s.yaw) * p.shift); } };
}

/**
 * The gate across a holding pen: a striped board that drops into the floor to open (the pile-up's and the dominoes').
 * Drawn as a toy (looks.ts): a white board with rounded edges banded in red (two shapes), no bigger than the old board
 * (inside the gate's physics wall), between two painted posts with rounded edges and chrome caps.
 */
function penGateView(s: Hold & { yaw: number }, isOpen: () => boolean): MachineView {
  const group = new THREE.Group(), board = new THREE.Group(), stripes = 8, wide = 2 * s.halfWide, step = wide / stripes;
  group.position.set(s.gate.x, s.gate.y, s.gate.z); group.rotation.y = -s.yaw; group.add(board);
  // A white board 0.08 thick with red bands 0.1 thick round it (the old board's thickness, inside the physics wall).
  const red = merged(`pen-gate:${Math.round(wide * 1000)}`, () => {
    const out: Piece[] = [];
    for (let k = 1; k < stripes; k += 2) out.push({ geo: roundedBox(0.1, 0.46, step, 0.025, 1), at: [0, 0.25, (k + 0.5) * step - s.halfWide] });
    return out;
  });
  board.add(part(roundedBox(0.08, 0.44, wide, 0.035, 2), plastic(0xffffff), 0, 0.25), part(red, plastic(0xe63946)));
  bakeInto(board, [...board.children]);         // white and red: one mesh, the colors in it
  const z = s.halfWide + 0.08;
  group.add(part(merged(`pen-posts:${Math.round(z * 1000)}`, () => [-1, 1].map(side => ({ geo: roundedBox(0.16, 1.25, 0.1, 0.04, 2), at: [0, 0.02, side * z] as [number, number, number] }))), paint(0x30343f)));
  group.add(part(merged(`pen-caps:${Math.round(z * 1000)}`, () => [-1, 1].map(side => ({ geo: ball(0.075, 12), at: [0, 0.67, side * z] as [number, number, number] }))), chrome()));
  let down = isOpen() ? 1 : 0;
  return { group, update() { down += ((isOpen() ? 1 : 0) - down) * 0.3; board.position.y = -0.52 * down; } };
}

/**
 * The pile-up gate: the board, and a light that is red while it holds marbles and green while it is open. Drawn as a
 * toy: a painted post with a rounded end, a rounded lamp housing with a hood over each lamp.
 */
function pileupView(p: Pileup): MachineView {
  const s = p.spec, gate = penGateView(s, () => p.gate.open), group = new THREE.Group(), z = -s.halfWide - 0.35, dark = plastic(0x22252b);
  gate.group.add(part(post(0.06, 2.0, 16), paint(0x30343f), 0, 0.6, z));
  gate.group.add(part(ball(0.06, 12), paint(0x30343f), 0, -0.4, z));
  gate.group.add(part(roundedBox(0.26, 0.75, 0.36, 0.07), dark, 0, 1.75, z));
  gate.group.add(part(merged('pileup-hoods', () => [0, 1].map(k => ({ geo: new THREE.CylinderGeometry(0.17, 0.17, 0.12, 16, 1, true, Math.PI, Math.PI), at: [-0.16, 1.93 - k * 0.34, 0] as [number, number, number], turn: [0, 0, Math.PI / 2] as [number, number, number] }))), dark, 0, 0, z));
  const lamps = [0xff3b30, 0x2fd36b].map((c, k) => {
    const m = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: c, emissiveIntensity: 0, roughness: 0.3 });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), m); lamp.position.set(-0.1, 1.92 - k * 0.34, z); gate.group.add(lamp);
    return { m, c };
  });
  group.add(gate.group);
  return { group, update(clock) { gate.update(clock); lamps.forEach((l, k) => { const on = k ? p.gate.open : p.waiting; l.m.color.setHex(on ? l.c : 0x333333); l.m.emissiveIntensity = on ? 1.2 : 0; }); } };
}

/**
 * The dominoes on their glass deck, the flap that starts them, and the button the last one lands on. Drawn as a toy
 * (looks.ts): glossy dominoes with rounded edges (inside their physics boxes), varnished wood rails, steel legs, a
 * yellow plastic flap with rounded edges on a painted frame, and a round red button in a chrome cup.
 */
function dominoesView(d: Dominoes): MachineView {
  const s = d.spec, D = DOMINO, n = s.tiles.length, group = new THREE.Group(), gate = penGateView(s, () => d.gate.open), fixed = new THREE.Group();
  group.add(gate.group, fixed);
  fixed.position.set(s.deck.x, s.deck.y, s.deck.z); fixed.rotation.y = -s.yaw;
  const long = D.hinge.back + D.turn + D.lane + 0.3, half = D.lane + 0.35, dark = paint(0x2a3045), iron = steel(), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(long, 0.08, 2 * half), glass()); deck.position.set(long / 2, -0.04, 0); fixed.add(deck);
  for (const side of [-1, 1]) fixed.add(part(roundedBox(long, 0.1, 0.06, 0.025), wood(), long / 2, -0.04, side * (half + 0.03)));
  // Legs, down to the pen's walls and floor.
  for (const x of [0.75, long - 0.1]) for (const side of [-1, 1]) fixed.add(kitRod(V(x, -0.05, side * (half + 0.16)), V(x, -1.3, side * (half + 0.16)), 0.045, iron));
  // The button at the end of the row. It goes down when the last domino lands on it.
  const last = D.hinge.back - 0.05 + D.last - 0.38;
  fixed.add(part(lathe([[0, 0], [0.22, 0], [0.22, 0.03], [0.2, 0.06], [0.16, 0.065], [0.16, 0.04], [0, 0.04]], 24), chrome(), last, 0, D.lane));
  const button = part(lathe([[0, -0.04], [0.15, -0.04], [0.15, 0.0], [0.13, 0.025], [0.07, 0.038], [0, 0.04]], 24), mat(0xff3b30, { emissive: 0xff3b30, emissiveIntensity: 0.2, roughness: 0.26 }), last, 0.08, D.lane);
  fixed.add(button);
  // A red rod along the rail, from the button to the gate.
  fixed.add(kitRod(V(last, 0.06, half + 0.1), V(D.hinge.back - 0.05 + HOLD.gate, 0.06, half + 0.1), 0.03, plastic(0xff3b30)));
  // The flap: a frame across the track, a crossbar that reaches over to the first domino, and a paddle in the track.
  const hinge = new THREE.Group(), flap = new THREE.Group(), up = D.hinge.up, paddle = up + D.deck + 0.05;
  hinge.position.set(s.hinge.x, s.hinge.y, s.hinge.z); hinge.rotation.y = -s.yaw; hinge.add(flap); group.add(hinge);
  const z0 = -D.lane - D.wide / 2, z1 = 0.62;
  hinge.add(kitRod(V(0, 0, z0 - 0.15), V(0, 0, z1), 0.04, dark));
  for (const z of [z0 - 0.15, z1]) hinge.add(kitRod(V(0, 0, z), V(0, -paddle - 0.35, z), 0.05, dark));
  const yellow = plastic(0xffd23f);
  const bit = (x: number, y: number, z: number, w: number, h: number) => flap.add(part(roundedBox(0.06, h, w, 0.025), yellow, x, y, z));
  bit(0, -(up - D.high + 0.05) / 2, 0, 0.09, up - D.high + 0.05);
  bit(0, -up + D.high - 0.05, (-D.lane - D.wide / 2 + 0.05) / 2, D.lane + D.wide / 2 + 0.05, 0.1);       // the crossbar
  bit(0, -(up - D.high + paddle) / 2, 0, 0.09, paddle - up + D.high);
  bit(0, -paddle + 0.12, 0, 0.42, 0.24);                                                                  // the paddle
  // Dominoes, all in one draw each for bodies and pips.
  const bodies = new THREE.InstancedMesh(roundedBox(D.thick, D.high, D.wide, 0.025, 1), plastic(0xffffff), n);
  const spots: number[] = [], faces: number[] = [];
  const dot = (y: number, z: number, r: number, side: number) => {
    const at = spots.length / 3, K = 10; spots.push(side * (D.thick / 2 + 0.003), y, z);
    for (let k = 0; k < K; k++) { const a = (k / K) * 2 * Math.PI; spots.push(side * (D.thick / 2 + 0.003), y + Math.sin(a) * r, z + Math.cos(a) * r); }
    for (let k = 0; k < K; k++) side > 0 ? faces.push(at, at + 1 + ((k + 1) % K), at + 1 + k) : faces.push(at, at + 1 + k, at + 1 + ((k + 1) % K));
  };
  for (const side of [-1, 1]) { for (const [y, z] of [[0.2, -0.12], [0.14, 0], [0.08, 0.12], [-0.08, -0.12], [-0.08, 0.12], [-0.2, -0.12], [-0.2, 0.12]]) dot(y, z, 0.035, side); }
  // The line across each face between its two halves, as real dominoes have.
  for (const side of [-1, 1]) {
    const at = spots.length / 3, x = side * (D.thick / 2 + 0.003), w = D.wide / 2 - 0.05;
    spots.push(x, -0.012, -w, x, -0.012, w, x, 0.012, w, x, 0.012, -w);
    side > 0 ? faces.push(at, at + 1, at + 2, at, at + 2, at + 3) : faces.push(at, at + 2, at + 1, at, at + 3, at + 2);
  }
  const pipGeo = new THREE.BufferGeometry(); pipGeo.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3)); pipGeo.setIndex(faces); pipGeo.computeVertexNormals();
  const pips = new THREE.InstancedMesh(pipGeo, mat(0x1b2238, { side: THREE.DoubleSide }), n);
  const c = new THREE.Color();
  for (let k = 0; k < n; k++) bodies.setColorAt(k, c.setHSL((k / n) * 0.85, 0.85, 0.6));
  bodies.castShadow = true; bodies.frustumCulled = pips.frustumCulled = false;
  group.add(bodies, pips);
  // The deck, rails, legs and button's cup, the flap's frame, and the flap: one mesh per look each.
  bakeInto(fixed, fixed.children.filter(o => o !== button)); bakeInto(hinge, hinge.children.filter(o => o !== flap)); bakeInto(flap, [...flap.children]);
  const m4 = new THREE.Matrix4(), at = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  return {
    group,
    update(clock) {
      gate.update(clock);
      flap.rotation.z = d.flap;
      button.position.y = d.phase === 'open' ? 0.05 : 0.08;
      d.tiles.forEach((b, k) => {
        const p = b.translation(), r = b.rotation();
        m4.compose(at.set(p.x, p.y, p.z), q.set(r.x, r.y, r.z, r.w), one); bodies.setMatrixAt(k, m4); pips.setMatrixAt(k, m4);
      });
      bodies.instanceMatrix.needsUpdate = pips.instanceMatrix.needsUpdate = true;
    },
  };
}

/** The bullfrog: a fat green body on a lily pad, bulging eyes on top, the jaw the marbles ride in, and legs that kick on each hop. */
/** A smooth lumpy blob for living things: a unit sphere with a little noise pushed along its normals and vertex colors that fade from `top` to `under`, blotched with `spot`. Scale it to size. */
function organic(top: number, under: number, spot: number, seed = 0, lump = 0.045): THREE.Mesh {
  const g = new THREE.SphereGeometry(1, 40, 28), pos = g.attributes.position, colors: number[] = [], v = new THREE.Vector3(), c0 = new THREE.Color(top), c1 = new THREE.Color(under), c2 = new THREE.Color(spot), c = new THREE.Color();
  const n = (x: number, y: number, z: number) => Math.sin(x * 7.1 + y * 3.3 + seed) * Math.cos(z * 6.3 - y * 2.1 + seed * 1.7) + 0.5 * Math.sin(x * 13 + z * 11 + seed) * Math.cos(y * 12 - seed);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const bump = n(v.x, v.y, v.z) * lump; pos.setXYZ(i, v.x * (1 + bump), v.y * (1 + bump), v.z * (1 + bump));
    const blotch = Math.max(0, Math.sin(v.x * 5.3 + seed) * Math.sin(v.z * 6.1 - seed) * Math.cos(v.y * 4.2) - 0.1) * 3, side = THREE.MathUtils.smoothstep(v.y, -0.55, 0.0);
    c.copy(c1).lerp(c0, side).lerp(c2, Math.min(1, blotch) * side * 0.85); colors.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38 })); m.castShadow = true; return m;
}

/** The bullfrog: a glossy mottled green body, a wide flat head with golden bulging eyes, a pale throat that pulses, folded hind legs with webbed feet, the jaw the marbles ride in, and legs that kick on each hop. */
function frogView(f: Frog): MachineView {
  const s = f.spec, F = FROG, group = new THREE.Group(), frog = new THREE.Group();
  const skin = mat(0x4f9d2d, { roughness: 0.4 }), mouth = mat(0xd9576b, { roughness: 0.6 });
  const gold = mat(0xe8b923, { roughness: 0.2 }), black = mat(0x0b0b0b, { roughness: 0.2 }), tan = mat(0xa9a35a, { roughness: 0.5 }), web = new THREE.MeshStandardMaterial({ color: 0x6fae45, roughness: 0.5, side: THREE.DoubleSide });
  const TOP = 0x5f9a2b, UNDER = 0xe3e9a8, SPOT = 0x41762a;
  group.add(frog); frog.userData.unit = 'soft';
  // The lily pad it sits on, which stays put.
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.05, 28, 1, false, 0.4, Math.PI * 2 - 0.8), mat(0x3e8e3e, { roughness: 0.8 }));
  pad.position.set(s.c.x, s.c.y - 0.12, s.c.z); group.add(pad);
  const place = (o: THREE.Object3D, sx: number, sy: number, sz: number, x: number, y: number, z: number, parent: THREE.Object3D = frog) => { o.scale.set(sx, sy, sz); o.position.set(x, y, z); parent.add(o); return o; };
  // A limb part between two points.
  const seg = (a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material, parent: THREE.Object3D) => {
    const len = a.distanceTo(b), o = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 6, 12), m);
    o.position.copy(a).add(b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize()); o.castShadow = true; parent.add(o); return o;
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Body and head (the mouth faces -x in the frog's own frame, its hinge F.behind toward -x). Body plump, head wide and flat.
  place(organic(TOP, UNDER, SPOT, 1), 0.85, 0.62, 0.8, 0.4, 0.62, 0);
  place(organic(TOP, UNDER, SPOT, 2, 0.03), 0.88, 0.3, 0.78, -0.88, 1.1, 0);
  const sac = place(organic(0xc9d484, 0xe9eeb0, 0xc9d484, 3, 0.02), 0.6, 0.3, 0.55, -0.78, 0.9, 0);               // the throat, which pulses
  // Eyes: a bulging socket, a golden eye with a black bar of a pupil, and a lid over the top; the eardrum behind.
  for (const side of [-1, 1]) {
    place(new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), skin), 0.22, 0.16, 0.22, -0.55, 1.3, side * 0.5);          // the socket
    place(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), gold), 0.2, 0.19, 0.2, -0.62, 1.48, side * 0.55);           // the eye, bulging out of it
    const pupil = place(new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), black), 0.12, 0.035, 0.04, -0.62, 1.66, side * 0.59); pupil.rotation.y = side * 0.5;   // a horizontal bar, on the eye's top
    const brow = new THREE.Mesh(new THREE.TorusGeometry(1, 0.12, 8, 24, Math.PI), skin); place(brow, 0.2, 0.2, 0.2, -0.62, 1.5, side * 0.55); brow.rotation.set(Math.PI / 2, 0, 0); brow.position.y = 1.5;   // a ridge behind the eye
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 20), tan); place(drum, 1, 1, 1, -0.08, 1.05, side * 0.74); drum.rotation.x = Math.PI / 2 - side * 0.0;
    place(new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), black), 0.025, 0.025, 0.025, -1.58, 1.2, side * 0.14);   // nostrils
  }
  // Hind legs: a thigh up and out, a shin folded back along the body, and a long webbed foot with four toes. A pivot at the hip, so a kick stretches them.
  const legs: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(0.8, 0.65, side * 0.62); frog.add(leg);
    const hip = V(0, 0, 0), knee = V(-0.55, -0.1, side * 0.4), ankle = V(0.25, -0.5, side * 0.3), toe = V(-0.25, -0.55, side * 0.5);
    seg(hip, knee, 0.22, skin, leg); seg(knee, ankle, 0.14, skin, leg); seg(ankle, toe, 0.1, skin, leg);
    place(new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), skin), 0.26, 0.2, 0.2, -0.25, -0.05, side * 0.2, leg);       // the muscle of the thigh
    for (let k = 0; k < 4; k++) { const tip = V(-0.62, -0.58, side * (0.28 + k * 0.18)); seg(toe, tip, 0.04, skin, leg); }
    const webM = new THREE.Mesh(new THREE.CircleGeometry(0.4, 8, 0, Math.PI), web); webM.position.copy(toe).add(V(-0.12, 0.0, side * 0.12)); webM.rotation.x = -Math.PI / 2; webM.scale.set(0.75, 1, 1); leg.add(webM);
    legs.push(leg);
  }
  // Front legs, planted, with a hand of four fingers.
  for (const side of [-1, 1]) {
    const arm = new THREE.Group(); arm.position.set(-0.05, 0.7, side * 0.55); frog.add(arm);
    const elbow = V(0.35, -0.3, side * 0.25), wrist = V(-0.2, -0.55, side * 0.15);
    seg(V(0, 0, 0), elbow, 0.12, skin, arm); seg(elbow, wrist, 0.09, skin, arm);
    for (let k = 0; k < 4; k++) seg(wrist, V(-0.5, -0.6, side * (0.0 + (k - 1.5) * 0.12 + side * 0.1)), 0.035, skin, arm);
  }
  // The jaw, hinged at the throat; it is what the marbles sit in.
  const jaw = new THREE.Group(); jaw.position.set(-F.behind, 0, 0); frog.add(jaw);
  const box = (hx: number, hy: number, hz: number, x: number, y: number, z: number, m: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(2 * hx, 2 * hy, 2 * hz), m); b.position.set(x, y, z); b.castShadow = true; jaw.add(b); };
  box(F.long / 2, 0.04, F.wide + 0.04, -F.long / 2, -0.04, 0, mouth);
  // Rounded outside (looks only; the jaw's solid is a plain box): a half-egg under the floor, rolled rails along the sides' tops and the lip's.
  const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), skin);
  shell.scale.set(F.long / 2 + 0.1, 0.32, F.wide + 0.12); shell.position.set(-F.long / 2, -0.08, 0); shell.castShadow = true; jaw.add(shell);
  const rail = (len: number, x: number, y: number, z: number, alongX: boolean) => {
    const r = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, len, 6, 12), skin); r.position.set(x, y, z); if (alongX) r.rotation.z = Math.PI / 2; else r.rotation.x = Math.PI / 2; r.castShadow = true; jaw.add(r);
  };
  for (const side of [-1, 1]) {
    box(F.long / 2, F.sides / 2 - 0.04, 0.05, -F.long / 2, F.sides / 2 - 0.04, side * (F.wide + 0.05), skin);
    rail(F.long, -F.long / 2, F.sides - 0.04, side * (F.wide + 0.05), true);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), skin);      // domed outside, so the wall is not a flat slab
    cheek.scale.set(F.long / 2 + 0.05, F.sides / 2, 0.16); cheek.position.set(-F.long / 2, F.sides / 2 - 0.05, side * (F.wide + 0.1)); cheek.castShadow = true; jaw.add(cheek);
  }
  box(0.06, F.lip / 2 - 0.04, F.wide + 0.1, -F.long - 0.04, F.lip / 2 - 0.04, 0, skin);
  rail(2 * F.wide + 0.1, -F.long - 0.04, F.lip - 0.04, 0, false);
  // The same shapes and materials, merged: what moves with the body one mesh per look (the throat, legs and jaw move on
  // their own), each hind leg and the jaw one per material.
  bakeInto(frog, frog.children.filter(o => o !== sac && o !== jaw && !legs.includes(o as THREE.Group)));
  for (const l of legs) bakeInto(l, [...l.children]);
  bakeInto(jaw, [...jaw.children]);
  frog.userData.crown = new THREE.Vector3(-0.62, 1.74, 0);      // where a crown sits, between the eyes (the toys' secrets)
  return {
    group,
    parts: { head: frog },
    update(clock) {
      frog.position.set(s.c.x, s.c.y + f.lift, s.c.z); frog.rotation.y = -s.yaw + f.turn;
      jaw.rotation.z = f.jaw;
      const kick = f.hopping >= 0 ? Math.sin(Math.PI * Math.min(1, f.hopping * 1.6)) : 0;
      for (const l of legs) { l.scale.set(1 + 0.35 * kick, 1 + 0.2 * kick, 1); l.rotation.z = -0.35 * kick; }
      const breath = 1 + 0.12 * Math.sin(clock * 3.2) + 0.25 * kick;                    // the throat pulses, harder when it hops
      sac.scale.set(0.6 * breath, 0.3 * breath, 0.55 * breath);
    },
  };
}

/**
 * The race start: a striped barrier across the pen that swings up out of the way, and a start light on a post beside it:
 * red, red, green. Drawn as a toy (looks.ts): a rounded red and white barrier on a chrome hub, a painted post on a round
 * foot, and a rounded lamp housing with a hood over each lamp.
 */
function gateView(g: Gate): MachineView {
  const s = g.spec, group = new THREE.Group();
  group.position.set(s.gate.x, s.gate.y, s.gate.z); group.rotation.y = -s.yaw;
  // The barrier pivots at one end, like a level crossing's. Its stripes, as two shapes: the red ones and the white ones.
  const pivot = new THREE.Group(); pivot.position.set(0, 0.55, -s.halfWide - 0.15); group.add(pivot);
  const stripes = 6, len = 2 * s.halfWide + 0.2, step = len / stripes;
  const bar = (red: boolean) => merged(`gate-bar:${Math.round(len * 1000)}:${red}`, () => {
    const out: Piece[] = [];
    for (let k = 0; k < stripes; k++) if ((k % 2 === 0) === red) out.push({ geo: roundedBox(0.1, 0.16, step - 0.004, 0.04, 2), at: [0, 0, (k + 0.5) * step] });
    return out;
  });
  pivot.add(part(bar(true), plastic(0xe63946)), part(bar(false), plastic(0xffffff)));
  const hub = part(lathe([[0, -0.09], [0.11, -0.09], [0.12, -0.06], [0.12, 0.06], [0.11, 0.09], [0, 0.09]], 20), chrome()); hub.rotation.z = Math.PI / 2; pivot.add(hub);
  const z = -s.halfWide - 0.3, dark = plastic(0x22252b);
  group.add(part(lathe([[0, 0], [0.2, 0], [0.21, 0.03], [0.17, 0.07], [0.09, 0.1], [0.07, 0.14], [0, 0.14]], 20), paint(0x30343f), 0, 0, z));
  group.add(part(post(0.06, 1.9, 16), paint(0x30343f), 0, 0.95, z));
  group.add(part(roundedBox(0.22, 0.85, 0.3, 0.07), dark, 0, 1.9, z));
  // A hood over each lamp, toward the pen, as one shape.
  group.add(part(merged('gate-hoods', () => [0, 1, 2].map(k => ({ geo: new THREE.CylinderGeometry(0.12, 0.12, 0.12, 16, 1, true, Math.PI, Math.PI), at: [-0.14, 2.15 - k * 0.25 + 0.01, 0] as [number, number, number], turn: [0, 0, Math.PI / 2] as [number, number, number] }))), dark, 0, 0, z));
  const lamps = [0xff3b30, 0xff3b30, 0x2fd36b].map((c, k) => {
    const m = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: c, emissiveIntensity: 0, roughness: 0.3 });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10), m); lamp.position.set(-0.12, 2.15 - k * 0.25, z); group.add(lamp);
    return { m, c };
  });
  let up = 0;
  return {
    group,
    update() {
      up += ((g.open ? 1 : 0) - up) * 0.2;
      pivot.rotation.x = -up * 1.45;
      const lit = g.lamp;
      lamps.forEach((l, k) => { const on = lit === 2 ? k === 2 : k <= lit && k < 2; l.m.color.setHex(on ? l.c : 0x333333); l.m.emissiveIntensity = on ? 1.2 : 0; });
    },
  };
}

/**
 * A lazy Susan: a turned wooden turntable with dividers in the piece's color and a bowl of fruit in the middle, on a
 * pedestal. Drawn as a toy (looks.ts): the table's top is a shallow cone just under the pockets' leaning floors (so
 * marbles sit on it, never in it), its rounded edge banded in the paint; the dividers glossy painted boards with rounded
 * edges, no thicker or taller than their physics boxes; a turned hub, a porcelain bowl with a rolled rim, and a turned
 * pedestal on a round foot.
 */
function susanView(su: Susan, color: number, ground: Ground): MachineView {
  const s = su.spec, S = SUSAN, group = new THREE.Group(), table = new THREE.Group();
  const oak = wood(), dark = wood(0x8a5a32), body = paint(color);
  group.position.set(s.c.x, s.c.y, s.c.z); group.add(table);
  // The top of each pocket's floor (core Susan: a box 0.06 thick, its middle 0.09 down at radius 1.21, leaning outward
  // by `lean`) is at about -0.06 - 0.182 (r - 1.21). The drawn top follows that line 0.01 below it, out to the edge.
  const floorAt = (r: number) => -0.07 - Math.tan(S.lean) * (r - (0.72 + S.fence - 0.1) / 2), E = S.fence - 0.1;
  const top = part(lathe([[0, -0.3], [E - 0.08, -0.3], [E - 0.02, -0.28], [E, -0.24], [E, floorAt(E) - 0.03], [E - 0.02, floorAt(E - 0.02)], [0.72, floorAt(0.72)], [0, floorAt(0.72)]], 48), oak);
  top.receiveShadow = true; table.add(top);
  // A painted band round the edge, below the floor's edge (marbles roll off over it at the gap).
  table.add(part(lathe([[E - 0.01, -0.27], [E + 0.012, -0.265], [E + 0.02, -0.245], [E + 0.02, -0.2], [E + 0.012, -0.185], [E - 0.01, -0.18]], 48), body));
  // The dividers, as one shape: from inside the table up to the physics box's top (0.32), 0.05 thick as it is.
  const mid = (0.72 + E) / 2, len = E - 0.72, low = floorAt(E) - 0.01;
  table.add(part(merged(`susan-dividers:${Math.round(len * 1000)}`, () => Array.from({ length: S.pockets }, (_, k) => {
    const b = ((k + 0.5) / S.pockets) * Math.PI * 2;
    return { geo: roundedBox(len, 0.32 - low, 0.05, 0.022, 2), at: [mid * Math.cos(b), (0.32 + low) / 2, -mid * Math.sin(b)] as [number, number, number], turn: [0, b, 0] as [number, number, number] };
  })), body));
  // The hub (its physics: a cylinder 0.72 round up to 0.35), turned, its top edge rounded in; the bowl on it.
  table.add(part(lathe([[0, -0.1], [0.72, -0.1], [0.72, 0.29], [0.705, 0.33], [0.67, 0.35], [0, 0.35]], 40), oak));
  table.add(part(lathe([[0.4, 0.352], [0.66, 0.352], [0.66, 0.362], [0.4, 0.362], [0.4, 0.352]], 40), body));
  table.add(part(lathe([[0, 0.35], [0.17, 0.35], [0.21, 0.38], [0.35, 0.46], [0.45, 0.57], [0.5, 0.68], [0.53, 0.72], [0.52, 0.745], [0.49, 0.745], [0.47, 0.7], [0.42, 0.62], [0.3, 0.54], [0, 0.52]], 32), plastic(0xfffaf0)));
  // The bowl of fruit (looks only): an apple, an orange, a pear, a lemon, a bunch of grapes and bananas, each lumpy and glossy like the real thing.
  const stem = mat(0x6b4a2b, { roughness: 0.8 }), leafM = new THREE.MeshStandardMaterial({ color: 0x4f9d2d, roughness: 0.5, side: THREE.DoubleSide });
  const fruitAt = (o: THREE.Object3D, sx: number, sy: number, sz: number, x: number, y: number, z: number, ry = 0, rz = 0) => { o.scale.set(sx, sy, sz); o.position.set(x, y, z); o.rotation.set(0, ry, rz); table.add(o); return o; };
  const bit = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, rz = 0, parent: THREE.Object3D = table) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = true; parent.add(o); return o; };
  fruitAt(organic(0xd22b2f, 0xe9c34a, 0x8f1519, 11, 0.02), 0.19, 0.17, 0.19, -0.14, 0.86, 0.1);                       // apple, with a stem and a leaf
  bit(new THREE.CylinderGeometry(0.01, 0.012, 0.09, 6), stem, -0.14, 1.04, 0.1, 0.1, 0); bit(new THREE.SphereGeometry(0.06, 10, 6), leafM, -0.09, 1.04, 0.13, 0, -0.4).scale.set(1, 0.12, 0.5);
  fruitAt(organic(0xf28a1a, 0xf6ab45, 0xd9700f, 12, 0.035), 0.18, 0.17, 0.18, 0.2, 0.82, -0.12);                      // orange, with a navel
  bit(new THREE.SphereGeometry(0.02, 8, 6), mat(0xb35a0e), 0.2, 0.98, -0.12);
  const pear = organic(0xb7c93a, 0xe4e08a, 0x8a9a2a, 13, 0.025); fruitAt(pear, 0.17, 0.15, 0.17, 0.0, 0.82, -0.28);   // pear: a fat bottom and a narrower top
  fruitAt(organic(0xb7c93a, 0xe4e08a, 0x8a9a2a, 14, 0.02), 0.11, 0.13, 0.11, 0.0, 0.97, -0.28); bit(new THREE.CylinderGeometry(0.008, 0.01, 0.08, 6), stem, 0.0, 1.1, -0.28);
  const lemon = organic(0xf4d52b, 0xf8e46a, 0xd8b81a, 15, 0.02); fruitAt(lemon, 0.2, 0.14, 0.14, -0.28, 0.8, -0.1, 0.5);      // lemon: pointed ends
  bit(new THREE.SphereGeometry(0.03, 8, 6), mat(0xe0c020), -0.44, 0.82, -0.18); bit(new THREE.SphereGeometry(0.03, 8, 6), mat(0xe0c020), -0.13, 0.78, -0.03);
  // Bananas: three curved yellow tubes, brown at the ends, joined at a stalk (each kind one shape).
  const bunch = (tips: boolean) => merged('susan-bananas:' + tips, () => [0, 1, 2].map(k => {
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0.0, 0, 0), new THREE.Vector3(0.18, 0.07, 0.02), new THREE.Vector3(0.36, 0.05, 0.0), new THREE.Vector3(0.5, -0.02, -0.04)]);
    const g = tips ? new THREE.SphereGeometry(0.035, 8, 6).translate(0.5, -0.02, -0.04) : new THREE.TubeGeometry(curve, 16, 0.05, 8);
    return { geo: g, at: [-0.05, 0.92 + k * 0.05, 0.2 - k * 0.04] as [number, number, number], turn: [0.2 * k, 0.9 + 0.12 * k, 0] as [number, number, number] };
  }));
  table.add(part(bunch(false), plastic(0xf6d02f)), part(bunch(true), stem));
  // Grapes: a cluster of small purple balls hanging over the bowl's rim, as one shape.
  table.add(part(merged('susan-grapes', () => [[0.38, 0.62, 0.22], [0.44, 0.56, 0.3], [0.34, 0.54, 0.3], [0.4, 0.46, 0.26], [0.46, 0.64, 0.14], [0.34, 0.66, 0.1], [0.4, 0.5, 0.36], [0.3, 0.46, 0.2]]
    .map(([x, y, z]) => ({ geo: ball(0.07, 12), at: [x, y + 0.12, z] as [number, number, number] }))), plastic(0x5a2a82)));
  // A turned pedestal down to the ground, which does not turn: a collar under the table, a tapered column, a round foot.
  const h = s.c.y - 0.3 - ground(s.c.x, s.c.z);
  if (h > 0.2) {
    const col = part(kept('susan-column', () => new THREE.CylinderGeometry(0.2, 0.3, 1, 24, 1, true)), dark, 0, -0.3 - h / 2);
    col.scale.y = h; group.add(col);
    group.add(part(lathe([[0, 0], [0.2, 0], [0.24, 0.04], [0.38, 0.08], [0.42, 0.13], [0.42, 0.16], [0, 0.16]], 32), dark, 0, -0.3 - 0.16));
    group.add(part(lathe([[0, 0], [0.62, 0], [0.64, 0.03], [0.6, 0.08], [0.44, 0.14], [0.34, 0.2], [0.3, 0.26], [0, 0.26]], 32), body, 0, -0.3 - h - 0.02));
  }
  // The turning table with its fruit, and the still pedestal: one mesh per look each.
  bakeInto(table, [...table.children]); bakeInto(group, group.children.filter(o => o !== table));
  const feed = feederView(su.feed, s.floorY, color);
  const all = new THREE.Group(); all.add(group, feed.group);
  return { group: all, update(clock) { feed.update(clock); table.rotation.y = -s.yaw + su.angle; } };
}

function drumsView(d: Drums, color: number, ground: Ground): MachineView {
  const s = d.spec, group = new THREE.Group(), heads: THREE.Object3D[] = [], still: THREE.Object3D[] = [];
  const steel = mat(0xdfe3ea, { metalness: 0.3, roughness: 0.3 }), brass = mat(0xe8c14a, { metalness: 0.45, roughness: 0.3 });
  const finish = { wood: mat(0xa0582c, { roughness: 0.45 }), chrome: mat(0xe9edf3, { metalness: 0.35, roughness: 0.15 }), paint: mat(color, { roughness: 0.25 }), pearl: mat(0xf7f2e6, { roughness: 0.2 }) };
  s.pads.forEach((p, i) => {
    const kit = KIT[i] ?? { kind: 'drum', shell: 0.5, wrap: 'paint' };
    const stand = new THREE.Group(); stand.position.set(p.x, p.y, p.z); stand.rotation.y = -s.yaw;
    const part = new THREE.Group(); part.rotation.set(p.side, 0, -p.tilt);     // leaning forward (the hi-hat) and to the side (to curve the marble's path)
    let bottom = 0.5;
    if (kit.kind === 'drum') {
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, kit.shell, 32), finish[kit.wrap]);
      shell.position.y = -0.03 - kit.shell / 2; shell.castShadow = true;
      const head = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.97, p.r * 0.97, 0.04, 32), mat(0xfff6e0, { roughness: 0.8 }));
      head.position.y = -0.02;
      part.add(shell, head);
      for (const y of [-0.02, -0.04 - kit.shell]) { const hoop = new THREE.Mesh(new THREE.TorusGeometry(p.r + 0.01, 0.035, 8, 32), steel); hoop.rotation.x = Math.PI / 2; hoop.position.y = y; part.add(hoop); }
      // Tuning lugs round the shell.
      const lugs = Math.round(p.r * 12);
      for (let k = 0; k < lugs; k++) {
        const a = (k / lugs) * Math.PI * 2, lug = new THREE.Mesh(new THREE.BoxGeometry(0.05, Math.min(0.2, kit.shell * 0.5), 0.07), steel);
        lug.position.set(Math.cos(a) * (p.r + 0.025), -0.03 - kit.shell / 2, Math.sin(a) * (p.r + 0.025)); lug.rotation.y = -a; part.add(lug);
      }
      bottom = kit.shell + 0.05;
    } else if (kit.kind === 'hihat') {
      // Two cymbals face to face on a rod; the marble lands on the top one.
      const top = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r * 0.25, 0.05, 32), brass); top.position.y = -0.025; top.castShadow = true;
      const low = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.25, p.r, 0.05, 32), brass); low.position.y = -0.16;
      const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 10), mat(INK)); nut.position.y = 0.02;
      part.add(top, low, nut);
      bottom = 0.2;
    } else {
      const cymbal = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r * 0.2, 0.05, 32), brass);
      cymbal.position.y = -0.025; cymbal.castShadow = true;
      const bell = new THREE.Mesh(new THREE.SphereGeometry(p.r * 0.22, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), brass); bell.position.y = -0.01;
      part.add(cymbal, bell);
      bottom = 0.05;
    }
    bakeInto(part, [...part.children]);     // each drum or cymbal moves as one: one mesh per material
    stand.add(part); group.add(stand); heads.push(part);
    // A stand down to the ground: tripod legs for the hi-hat and crash, a single post for the drums.
    const g0 = ground(p.x, p.z), foot = new THREE.Vector3(p.x, g0, p.z), under = new THREE.Vector3(p.x, p.y - bottom, p.z);
    still.push(strut(foot, under, kit.kind === 'drum' ? 0.07 : 0.04, steel));
    if (kit.kind !== 'drum') for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.4, ox = p.x + Math.cos(a) * 0.45, oz = p.z + Math.sin(a) * 0.45, out = new THREE.Vector3(ox, ground(ox, oz), oz);
      still.push(strut(out, new THREE.Vector3(p.x, g0 + Math.min(0.9, (p.y - g0) * 0.3), p.z), 0.03, steel));
    }
  });
  // The rest of the kit, for looks: a kick drum under the two toms, its front head facing out with a big dot in the piece's
  // color, a pedal behind it, and the drummer's stool in the middle of the curve. Built in the kit's own frame: from the
  // feeder's waiting spot, +X along the track, +Z the front (the side the curve bulges toward).
  const kit = new THREE.Group(); kit.position.set(s.wait.x, 0, s.wait.z); kit.rotation.y = -s.yaw; group.add(kit);
  const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), groundAt = (x: number, z: number) => ground(s.wait.x + x * cy - z * sy, s.wait.z + x * sy + z * cy);
  const local = (p: { x: number; z: number }) => ({ x: (p.x - s.wait.x) * cy + (p.z - s.wait.z) * sy, z: -(p.x - s.wait.x) * sy + (p.z - s.wait.z) * cy });
  if (s.pads.length >= 4) {
    const a = local(s.pads[2]), b = local(s.pads[3]), KR = 0.62, KD = 0.75;
    const kx = (a.x + b.x) / 2, kz = (a.z + b.z) / 2 - 0.15, ky = Math.min(s.pads[2].y - 0.45, s.pads[3].y - 0.5) - 0.15 - KR;
    const kick = new THREE.Group(); kick.position.set(kx, ky, kz); kit.add(kick);
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(KR, KR, KD, 40), finish.paint); shell.rotation.x = Math.PI / 2; shell.castShadow = true; kick.add(shell);
    const face = new THREE.Mesh(new THREE.CircleGeometry(KR * 0.97, 40), mat(0xfff6e0, { roughness: 0.8 })); face.position.z = KD / 2 + 0.005; kick.add(face);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(KR * 0.45, 32), finish.paint); dot.position.z = KD / 2 + 0.01; kick.add(dot);
    const port = new THREE.Mesh(new THREE.CircleGeometry(KR * 0.15, 20), mat(INK)); port.position.set(KR * 0.55, -KR * 0.4, KD / 2 + 0.012); kick.add(port);
    for (const z of [-KD / 2, KD / 2]) { const hoop = new THREE.Mesh(new THREE.TorusGeometry(KR + 0.01, 0.045, 8, 40), finish.wood); hoop.position.z = z; kick.add(hoop); }
    // Spurs down to the ground at the front, and the pedal at the back.
    for (const side of [-1, 1]) {
      const top = new THREE.Vector3(kx + side * KR * 0.8, ky - KR * 0.4, kz + KD * 0.3), fx = kx + side * (KR + 0.25), fz = kz + KD * 0.5;
      kit.add(strut(top, new THREE.Vector3(fx, groundAt(fx, fz), fz), 0.025, steel));
    }
    const bottom = ky - KR, gk = groundAt(kx, kz);
    if (bottom - gk > 0.1) kit.add(strut(new THREE.Vector3(kx, bottom, kz), new THREE.Vector3(kx, gk, kz), 0.07, steel));
    const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.5), steel); pedal.position.set(kx, bottom + 0.02, kz - KD / 2 - 0.3); pedal.rotation.x = 0.25; kit.add(pedal);
    const beater = strut(new THREE.Vector3(kx, bottom + 0.1, kz - KD / 2 - 0.12), new THREE.Vector3(kx, ky - 0.05, kz - KD / 2 - 0.08), 0.015, steel); kit.add(beater);
    // Toms' arms from the kick up to the toms.
    for (const t of [a, b]) kit.add(strut(new THREE.Vector3(kx + (t.x - kx) * 0.3, ky + KR * 0.9, kz), new THREE.Vector3(t.x, ky + KR + 0.35, t.z), 0.03, steel));
    // The stool: a round padded seat on a post, in the middle of the curve.
    const sx = kx, sz = Math.min(...s.pads.map(p => local(p).z)) - 0.75, seatY = ky + 0.1;
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.3, 0.16, 28), mat(0x23252d, { roughness: 0.6 })); seat.position.set(sx, seatY, sz); seat.castShadow = true; kit.add(seat);
    const gs = groundAt(sx, sz);
    kit.add(strut(new THREE.Vector3(sx, seatY - 0.08, sz), new THREE.Vector3(sx, gs, sz), 0.05, steel));
    for (let k = 0; k < 3; k++) { const ang = (k / 3) * Math.PI * 2, fx = sx + Math.cos(ang) * 0.4, fz = sz + Math.sin(ang) * 0.4; kit.add(strut(new THREE.Vector3(sx, gs + Math.min(0.5, (seatY - gs) * 0.25), sz), new THREE.Vector3(fx, groundAt(fx, fz), fz), 0.03, steel)); }
  }
  // The stands and the rest of the kit never move: baked into one mesh per look.
  group.add(...still); bakeInto(group, [...still, kit]);
  const feed = feederView(d.feed, s.floorY, color);
  group.add(feed.group);
  return {
    group,
    update(clock) {
      feed.update(clock);
      heads.forEach((part, i) => {
        const kind = (KIT[i] ?? { kind: 'drum' }).kind, since = clock - d.hitAt[i];
        if (kind === 'crash') { const ring = Math.exp(-since * 3); part.rotation.z = -s.pads[i].tilt + 0.3 * ring * Math.sin(since * 26); part.rotation.x = s.pads[i].side + 0.2 * ring * Math.cos(since * 21); }
        else if (kind === 'hihat') { const ring = Math.exp(-since * 14); part.position.y = -0.06 * ring; part.rotation.x = s.pads[i].side + 0.08 * ring * Math.sin(since * 40); }
        else { const ring = Math.exp(-since * 10); part.scale.y = 1 - 0.22 * ring * Math.cos(since * 30); }
      });
    },
  };
}

/** A round bar from a to b, as one part of a merged shape. */
function bar(a: THREE.Vector3, b: THREE.Vector3, radius: number, segments: number): Piece {
  const d = b.clone().sub(a), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()));
  const m = a.clone().add(b).multiplyScalar(0.5);
  return { geo: new THREE.CylinderGeometry(radius, radius, d.length(), segments), at: [m.x, m.y, m.z], turn: [e.x, e.y, e.z] };
}

function wheelView(w: Wheel, color: number, ground: Ground): MachineView {
  const s = w.spec, group = new THREE.Group(), R = s.radius, B = BUCKET;
  const frame = new THREE.Group();
  frame.position.set(s.c.x, s.c.y, s.c.z); frame.rotation.y = -s.yaw;      // local X runs along the wheel, local Z is the axle
  // Drawn as a toy (looks.ts): everything that turns together is one shape per material, so the wheel is a few draws
  // (it was about forty meshes, and the hamster wheel's rungs another forty-eight). Glossy painted rims with hub caps, cream
  // spokes, inner rings and bucket axles, a chrome hub, painted legs on turned feet.
  const wide = B.halfWide + 0.2, hamster = s.look === 'hamster', cream = plastic(0xf4f1e8), coat = paint(color);
  const spinner = new THREE.Group(), key = `${hamster ? 'h' : 'f'}:${R.toFixed(3)}:${s.seats}:${wide.toFixed(3)}`;
  const rimAt = (a: number, z: number) => new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, z), angle = (k: number, n = s.seats) => (k / n) * Math.PI * 2;
  spinner.add(part(merged('wheel-rims:' + key, () => [
    ...[-wide, wide].map((z): Piece => ({ geo: new THREE.TorusGeometry(R, 0.07, 10, 72), at: [0, 0, z] })),
    ...[-1, 1].map((z): Piece => ({ geo: post(0.22, 0.04, 24), at: [0, 0, z * (wide + 0.17)], turn: [Math.PI / 2, 0, 0] })),       // hub caps
  ]), coat));
  spinner.add(part(merged('wheel-spokes:' + key, () => {
    const out: Piece[] = [];
    for (const z of [-wide, wide]) {
      if (!hamster) out.push({ geo: new THREE.TorusGeometry(R * 0.55, 0.045, 8, 48), at: [0, 0, z] });
      // A Ferris wheel has spokes on both sides; a hamster wheel only on the back, leaving its front open for the hamster.
      if (!hamster || z < 0) for (let k = 0; k < s.seats; k++) out.push(bar(new THREE.Vector3(0, 0, z), rimAt(angle(k), z), 0.04, 8));
    }
    // The wire rungs the hamster runs on.
    if (hamster) for (let k = 0; k < 48; k++) out.push(bar(rimAt(angle(k, 48), -wide), rimAt(angle(k, 48), wide), 0.018, 6));
    for (let k = 0; k < s.seats; k++) out.push(bar(rimAt(angle(k), -wide), rimAt(angle(k), wide), 0.035, 8));    // the axle each bucket hangs from
    return out;
  }), cream));
  const h = wide + 0.15;
  spinner.add(part(kept('wheel-hub:' + h.toFixed(3), () => lathe([[0, -h], [0.27, -h], [0.34, -h + 0.07], [0.34, h - 0.07], [0.27, h], [0, h]], 24).clone().rotateX(Math.PI / 2)), chrome()));
  // Four legs from the axle down to the ground under each foot (the frame is turned by -yaw, as pieces are placed).
  const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), stands: [THREE.Vector3, THREE.Vector3][] = [];
  for (const z of [-wide - 0.25, wide + 0.25]) for (const x of [-R * 0.5, R * 0.5]) {
    const fz = z * 1.6, foot = ground(s.c.x + x * cy - fz * sy, s.c.z + x * sy + fz * cy) - s.c.y;
    stands.push([new THREE.Vector3(0, 0, z), new THREE.Vector3(x, foot, fz)]);
  }
  frame.add(part(merged('wheel-legs:' + key + ':' + stands.map(([, b]) => b.y.toFixed(3)).join(','), () => [
    ...stands.map(([a, b]) => bar(a, b, 0.1, 12)),
    ...stands.map(([, b]): Piece => ({ geo: lathe([[0, -0.02], [0.2, -0.02], [0.2, 0.03], [0.13, 0.1], [0.1, 0.16], [0, 0.16]], 16), at: [b.x, b.y, b.z] })),
  ]), coat));
  frame.add(spinner);
  // Buckets hang level, and tip over sideways at the top. They are the same boxes the marbles ride in: an opaque floor, a rim
  // round the top and posts at the corners in the bucket's color (all inside the old walls), and clear walls between them so a
  // marble riding inside shows. All the buckets are two instanced shapes, each bucket its own color.
  const qy = new THREE.Quaternion().setFromAxisAngle(UP, -s.yaw), tipQ = new THREE.Quaternion();
  const hl = B.halfLen, hw = B.halfWide, top = B.wall - B.floor, wy = B.wall / 2 - B.floor, low = B.wall - 0.06;
  const bkey = `${hl}:${hw}:${B.wall}:${B.floor}`;
  const shell = new THREE.InstancedMesh(merged('bucket-shell:' + bkey, () => [
    { geo: roundedBox(2 * (hl + 0.05), 0.06, 2 * (hw + 0.05), 0.02, 1), at: [0, -B.floor - 0.03, 0] },
    ...[1, -1].map((z): Piece => ({ geo: roundedBox(2 * (hl + 0.05), 0.06, 0.06, 0.025, 1), at: [0, top - 0.03, z * (hw + 0.03)] })),
    ...[1, -1].map((x): Piece => ({ geo: roundedBox(0.06, 0.06, 2 * (hw + 0.05), 0.025, 1), at: [x * (hl + 0.03), top - 0.03, 0] })),
    ...[1, -1].flatMap(x => [1, -1].map((z): Piece => ({ geo: new THREE.BoxGeometry(0.06, B.wall, 0.06), at: [x * (hl + 0.03), wy, z * (hw + 0.03)] }))),
  ]), plastic(0xffffff), s.seats);
  const sides = new THREE.InstancedMesh(merged('bucket-sides:' + bkey, () => [
    ...[1, -1].map((z): Piece => ({ geo: new THREE.BoxGeometry(2 * hl, low, 0.04), at: [0, -B.floor + low / 2, z * (hw + 0.03)] })),
    ...[1, -1].map((x): Piece => ({ geo: new THREE.BoxGeometry(0.04, low, 2 * hw), at: [x * (hl + 0.03), -B.floor + low / 2, 0] })),
  ]), clear(0xffffff, 0.38, true), s.seats);
  for (let k = 0; k < s.seats; k++) { const c = new THREE.Color(PAINTS[k % PAINTS.length]); shell.setColorAt(k, c); sides.setColorAt(k, c); }
  sides.renderOrder = 2;        // no shadows, as before (the buckets were all see-through)
  shell.frustumCulled = sides.frustumCulled = false;       // they move about; their bounds would go stale
  group.add(shell, sides);
  const at4 = new THREE.Matrix4(), at3 = new THREE.Vector3(), q4 = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  // The hamster, running flat out at the bottom of the wheel (it is what turns it, of course). Looks only. It is big, leans
  // into the run, pumps all four legs fast, bobs, flaps its ears and tongue, and kicks up dust, speed streaks and sweat, so
  // it reads as frantic from a normal camera height and not only from a low one.
  const pet = new THREE.Group(), torso = Object.assign(new THREE.Group(), { userData: { unit: 'soft' } }), legs: THREE.Object3D[] = [], arms: THREE.Object3D[] = [], ears: THREE.Object3D[] = [];
  let tongue: THREE.Object3D | null = null, streaks: THREE.Mesh[] = [], puffs: THREE.Mesh[] = [], drops: THREE.Mesh[] = [];
  if (hamster) {
    const fur = mat(0xd9923f, { roughness: 0.9 }), patch = mat(0xa8602a, { roughness: 0.9 }), cream = mat(0xfff1dc, { roughness: 0.9 }), pinkM = mat(0xf2a0b0), dark = mat(INK), white = mat(0xffffff, { roughness: 0.3 });
    const blob = (parent: THREE.Object3D, m: THREE.Material, r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
    // A limb that swings about its top: a pivot group with a capsule hanging from it and a paw or foot at the end.
    const limb = (x: number, y: number, z: number, len: number, rad: number, paw: number) => {
      const g = new THREE.Group(); g.position.set(x, y, z);
      const bone = new THREE.Mesh(new THREE.CapsuleGeometry(rad, len, 4, 8), fur); bone.position.y = -len / 2; bone.castShadow = true; g.add(bone);
      blob(g, pinkM, paw, 1.5, 0.7, 1, 0.05, -len - rad * 0.6, 0);
      torso.add(g); return g;
    };
    // Body: plump, with a darker back and a cream belly, a stub of a tail.
    blob(torso, fur, 0.3, 1.4, 1.05, 1.1, 0, 0.38, 0); blob(torso, patch, 0.24, 1.2, 0.5, 0.8, -0.05, 0.6, 0); blob(torso, cream, 0.26, 1.2, 0.8, 1, 0.04, 0.27, 0);
    blob(torso, pinkM, 0.06, 1, 1, 1, -0.45, 0.4, 0);
    // Head: round, with cream cheek pouches, big eyes with highlights, a pink nose, whiskers, ears and a panting mouth.
    const head = new THREE.Group(); head.position.set(0.4, 0.5, 0); torso.add(head);
    blob(head, fur, 0.23, 1.1, 1, 1.05, 0, 0, 0); blob(head, cream, 0.15, 1, 0.9, 0.9, 0.1, -0.06, 0.15); blob(head, cream, 0.15, 1, 0.9, 0.9, 0.1, -0.06, -0.15);
    blob(head, cream, 0.11, 1.1, 0.8, 1, 0.22, -0.07, 0);
    for (const z of [0.12, -0.12]) { blob(head, white, 0.07, 0.7, 1, 1, 0.19, 0.08, z); blob(head, dark, 0.045, 0.7, 1, 1, 0.23, 0.08, z); blob(head, white, 0.015, 1, 1, 1, 0.26, 0.1, z - 0.01 * Math.sign(z)); }
    blob(head, pinkM, 0.04, 1, 0.8, 1, 0.34, 0.01, 0);
    for (const z of [0.1, -0.1]) for (const dy of [0.02, -0.03]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.28, 4), dark); w.rotation.x = Math.PI / 2; w.rotation.z = dy * 6; w.position.set(0.28, -0.03 + dy, z * 1.9); head.add(w);
    }
    for (const z of [0.15, -0.15]) { const ear = new THREE.Group(); ear.position.set(-0.04, 0.2, z); blob(ear, pinkM, 0.1, 0.55, 1, 1, 0, 0.05, 0); head.add(ear); ears.push(ear); }
    const mouth = blob(head, dark, 0.06, 1, 0.55, 1, 0.3, -0.1, 0); mouth.scale.set(1.2, 0.5, 1);
    tongue = blob(head, pinkM, 0.045, 1.3, 0.5, 0.9, 0.34, -0.14, 0);
    // Legs and arms: all four pump, the front pair opposite the back pair.
    legs.push(limb(-0.18, 0.2, 0.17, 0.16, 0.06, 0.1), limb(-0.18, 0.2, -0.17, 0.16, 0.06, 0.1));
    arms.push(limb(0.22, 0.24, 0.16, 0.14, 0.045, 0.06), limb(0.22, 0.24, -0.16, 0.14, 0.045, 0.06));
    pet.add(torso);
    // What moves with the torso (body, and the head's face, eyes, cheeks, nose, whiskers and mouth): one mesh per look.
    bakeInto(torso, [...torso.children.filter(o => o !== head && !legs.includes(o) && !arms.includes(o)), ...head.children.filter(o => o !== tongue && !ears.includes(o))]);
    // Speed streaks behind, dust puffs off its feet and sweat flying off its head.
    const streakM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false });
    for (let k = 0; k < 4; k++) { const st = new THREE.Mesh(new THREE.BoxGeometry(1, 0.025, 0.025), streakM.clone()); st.userData.air = 'dust'; st.position.set(-0.8, 0.25 + k * 0.17, (k % 2 ? 1 : -1) * (0.15 + 0.04 * k)); pet.add(st); streaks.push(st); }
    const dustM = new THREE.MeshBasicMaterial({ color: 0xf1e3c8, transparent: true, opacity: 0.6, depthWrite: false });
    for (let k = 0; k < 5; k++) { const d = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), dustM.clone()); d.userData.air = 'dust'; pet.add(d); puffs.push(d); }
    const dropM = new THREE.MeshBasicMaterial({ color: 0x7fd1ff, transparent: true, opacity: 0.85, depthWrite: false });
    for (let k = 0; k < 3; k++) { const d = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), dropM.clone()); d.userData.air = 'dust'; d.scale.set(0.8, 1.3, 0.8); pet.add(d); drops.push(d); }
    pet.scale.setScalar(3.1); pet.position.set(0, -R + 0.05, 0);
    pet.rotation.y = Math.PI;              // facing against the way the rungs pass underneath
    frame.add(pet);
  }
  const feed = feederView(w.feed, s.floorY, color);
  group.add(frame, feed.group);
  let lastAngle = w.angle, stride = 0;
  // The toys' secrets (src/secretsToys.ts): the hamster waves while `wave.userData.until` (seconds, performance.now) is ahead.
  const wave = new THREE.Object3D(); wave.userData.until = 0;
  return {
    group,
    parts: hamster ? { torso, wave, frame } : { frame },
    update(clock) {
      feed.update(clock);
      spinner.rotation.z = w.angle;
      if (hamster) {
        // The legs go at about five strides a second whenever the wheel turns, however slowly; paused, they stop with it.
        const moving = Math.abs(w.angle - lastAngle) > 1e-6 || stride === 0; lastAngle = w.angle;
        if (moving) stride = clock * 30;
        legs.forEach((l, i) => { l.rotation.z = Math.sin(stride + (i % 2 ? Math.PI : 0)) * 1.0; });
        arms.forEach((l, i) => { l.rotation.z = Math.sin(stride + Math.PI * 0.5 + (i % 2 ? Math.PI : 0)) * 1.1; });
        if (wave.userData.until > performance.now() / 1000) arms[0].rotation.z = 2.5 + 0.45 * Math.sin(performance.now() / 1000 * 14);
        const bob = Math.abs(Math.sin(stride * 0.5));
        torso.position.y = bob * 0.07; torso.rotation.z = -0.2 + Math.sin(stride) * 0.04;       // leaning into the run, shaking
        ears.forEach((e, i) => { e.rotation.z = -0.5 + Math.sin(stride * 0.5 + i) * 0.45; });
        if (tongue) tongue.position.y = -0.14 + Math.sin(stride) * 0.025;
        streaks.forEach((st, k) => { const u = ((clock * 3.2 + k * 0.37) % 1); st.scale.x = 0.5 + 0.9 * u; st.position.x = -0.7 - u * 0.5; (st.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - u); });
        puffs.forEach((d, k) => { const u = ((clock * 2.4 + k * 0.2) % 1); d.position.set(-0.1 - u * 0.7, 0.06 + u * 0.22, (k % 2 ? 1 : -1) * (0.15 + 0.05 * k)); d.scale.setScalar(0.6 + u * 1.4); (d.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - u); });
        drops.forEach((d, k) => { const u = ((clock * 1.8 + k * 0.34) % 1); d.position.set(0.3 - u * 0.5, 0.75 + Math.sin(u * Math.PI) * 0.45, (k - 1) * 0.2); (d.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - u * u); });
      }
      for (let k = 0; k < s.seats; k++) {
        const at = w.seat(k);
        at4.compose(at3.set(at.x, at.y, at.z), q4.copy(qy).multiply(tipQ.setFromAxisAngle(X, -w.tip[k])), one);
        shell.setMatrixAt(k, at4); sides.setMatrixAt(k, at4);
      }
      shell.instanceMatrix.needsUpdate = sides.instanceMatrix.needsUpdate = true;
    },
  };
}

/**
 * The rocket: a white body with stripes and fins in the piece's color, a red nose, and a glass band round its cargo bay
 * so the marble can be seen riding; the hatches slide inside it. It stands on a launch pad beside a red lattice tower
 * with three countdown lamps. Flames and smoke on lift-off, a smaller flame as it lands.
 */
function rocketView(r: Rocket, color: number): MachineView {
  const s = r.spec, K = ROCKET, B = K.bay, group = new THREE.Group(), feed = feederView(r.feed, s.floorY, color);
  group.add(feed.group);
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw), world = (x: number, y: number, z: number) => new THREE.Vector3(s.pad.x + x * c - z * n, s.pad.y + y, s.pad.z + x * n + z * c);
  const base = new THREE.Group(); base.position.copy(world(0, 0, 0)); base.rotation.y = -s.yaw; group.add(base);
  const white = mat(0xf7f7f7, { roughness: 0.35 }), paint = mat(color, { roughness: 0.4 }), red = mat(0xe63946, { roughness: 0.4 }), steel = mat(0x8d99ae, { metalness: 0.5, roughness: 0.4 }), dark = mat(0x30343f);
  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
  // The pad: a concrete slab with a flame trench, under where the engine sits.
  const H = K.hull, low = -1.35;
  add(base, new THREE.BoxGeometry(2.4, 0.2, 2.0), mat(0xb8b8b0, { roughness: 0.9 }), 0, low - 0.1, -0.25);
  add(base, new THREE.BoxGeometry(0.9, 0.06, 0.9), mat(0x3a3a3a), 0, low + 0.01, 0);
  // The tower on the rocket's left, up to the top of its flight, with braces and the countdown lamps.
  const tz = -H - 0.55, top = K.rise + B.high + 0.8, tower = mat(0xd62828, { roughness: 0.5 });
  for (const dx of [-0.25, 0.25]) for (const dz of [-0.25, 0.25]) base.add(strut(new THREE.Vector3(dx, low, tz + dz), new THREE.Vector3(dx, top, tz + dz), 0.035, tower));
  for (let y = low + 0.4; y < top; y += 0.6) {
    base.add(strut(new THREE.Vector3(-0.25, y, tz + 0.25), new THREE.Vector3(0.25, y + 0.6, tz + 0.25), 0.02, tower));
    base.add(strut(new THREE.Vector3(-0.25, y, tz - 0.25), new THREE.Vector3(0.25, y + 0.6, tz - 0.25), 0.02, tower));
  }
  // An arm from the tower to the chute out at the top.
  base.add(strut(new THREE.Vector3(0.25, K.rise - 0.4, tz + 0.25), new THREE.Vector3(H + 0.5, K.rise - 0.4, -0.2), 0.035, tower));
  // The pad and the tower never move: baked into one mesh per look (the lamps, which light one by one, stay apart).
  bakeInto(base, [...base.children]);
  const lamps = [0, 1, 2].map(k => {
    const m = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: k < 2 ? 0xff3b30 : 0xffc94d, emissiveIntensity: 0, roughness: 0.3 });
    add(base, new THREE.SphereGeometry(0.1, 14, 10), m, 0.3, 0.9 - k * 0.28, tz + 0.3);
    return m;
  });
  // The rocket itself, in its own frame (the bay floor's middle at the origin).
  const ship = new THREE.Group(); base.add(ship); ship.userData.unit = 'fuel';
  const band = B.high + 0.1;
  add(ship, new THREE.CylinderGeometry(H, H, 0.35, 32), white, 0, -0.05 - 0.175, 0);                     // below the bay
  add(ship, new THREE.CylinderGeometry(H, H * 0.92, 0.75, 32), white, 0, -0.4 - 0.375, 0);                // engine section
  add(ship, new THREE.CylinderGeometry(H * 1.01, H * 1.01, 0.12, 32), paint, 0, -0.75, 0);                // stripe
  const glassBand = new THREE.Mesh(new THREE.CylinderGeometry(H, H, band, 32, 1, true), glass()); glassBand.position.y = band / 2 - 0.05; ship.add(glassBand);
  add(ship, new THREE.CylinderGeometry(H, H, 0.5, 32), white, 0, band - 0.05 + 0.25, 0);                  // above the bay
  add(ship, new THREE.CylinderGeometry(H * 1.01, H * 1.01, 0.1, 32), paint, 0, band + 0.25, 0);
  add(ship, new THREE.ConeGeometry(H, 1.2, 32), red, 0, band + 0.45 + 0.6, 0);                            // nose
  const porthole = add(ship, new THREE.CircleGeometry(0.16, 20), mat(0x8fd3ff, { emissive: 0x2a6f9a, emissiveIntensity: 0.4 }), 0, band + 0.2, H + 0.005);
  porthole.rotation.y = 0;
  add(ship, new THREE.TorusGeometry(0.17, 0.025, 8, 20), steel, 0, band + 0.2, H + 0.01);
  // The bay's floor, inside the glass, and the two hatches (drawn on the hull's ends, sliding down inside it).
  add(ship, new THREE.BoxGeometry(2 * B.half, 0.05, 2 * B.wide), dark, 0, -0.03, 0).rotation.z = -Math.atan(B.slope);
  // Each hatch is drawn as a curved panel of the hull over the bay's end (the solid slab is just inside it).
  const hatch = (a: number) => {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(H + 0.01, H + 0.01, B.high + 0.1, 16, 1, true, a - 0.5, 1.0), mat(color, { roughness: 0.4, side: THREE.DoubleSide }));
    h.castShadow = true; ship.add(h); return h;
  };
  // (A cylinder's angle 0 faces +z and turns toward +x.)
  const back = hatch(-Math.PI / 2), front = hatch(Math.PI / 2);
  // Fins and the engine bell.
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4, fin = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.65, 0.05), paint);
    fin.position.set(Math.cos(a) * (H + 0.2), -1.0, Math.sin(a) * (H + 0.2)); fin.rotation.y = -a; fin.castShadow = true; ship.add(fin);
  }
  add(ship, new THREE.CylinderGeometry(0.22, 0.38, 0.3, 20, 1, true), steel, 0, -1.3, 0);
  // Everything on the rocket that moves only with it is one mesh per material (the hatches slide, so they stay apart).
  bakeInto(ship, ship.children.filter(o => o !== back && o !== front));
  // Flame and smoke.
  const flameMat = new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0xff6a00, emissiveIntensity: 1.6, transparent: true, opacity: 0.85, depthWrite: false });
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.7, 16, 1, true), flameMat); flame.rotation.x = Math.PI; ship.add(flame);
  // The flame's glow on the pad: a soft additive halo, not a light (a new light would make every material in the scene
  // recompile its shaders, which froze the game for a moment when a rocket was added).
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xff8a1f, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 12), glowMat); glow.position.y = -1.6; glow.scale.set(1, 0.6, 1); ship.add(glow);
  const smokeMat = new THREE.MeshStandardMaterial({ color: 0xdedede, transparent: true, opacity: 0.6, depthWrite: false, roughness: 1 });
  // The puffs are instanced: they start together, so they share one age and one fading material. Two sets, the puffs
  // beyond the flame's glow and those before it, so the glow lies over the far ones and under the near ones as it did.
  const puffGeo = new THREE.SphereGeometry(0.3, 10, 8), far = new THREE.InstancedMesh(puffGeo, smokeMat, 16), near = new THREE.InstancedMesh(puffGeo, smokeMat, 16);
  far.visible = near.visible = false; base.add(far, near);
  const puffs = Array.from({ length: 16 }, (_, k) => { const a = (k / 16) * Math.PI * 2; return { t: 99, vx: Math.cos(a), vz: Math.sin(a) }; });
  const pp = new THREE.Vector3(), ps = new THREE.Vector3(), pq = new THREE.Quaternion(), gone = new THREE.Matrix4().makeScale(0, 0, 0);
  // Drawn farthest first, as separate see-through meshes are sorted, from where the camera was at the last picture.
  const eye = new THREE.Vector3(), look = new THREE.Vector3(0, 0, -1), wp = new THREE.Vector3(), order: { k: number; d: number; m: THREE.Matrix4 }[] = puffs.map((_, k) => ({ k, d: 0, m: new THREE.Matrix4() }));
  far.onBeforeRender = near.onBeforeRender = (_r, _s, cam) => { cam.getWorldPosition(eye); cam.getWorldDirection(look); };
  let last = 0, wasPhase = r.phase;
  return {
    group,
    parts: { ship },
    update(clock: number) {
      feed.update(clock);
      const dt = Math.min(0.1, Math.max(0, clock - last)); last = clock;
      ship.position.y = r.lift;
      back.position.y = (B.high + 0.1) / 2 - 0.05 - Rocket.SLIDE * r.back;
      front.position.y = (B.high + 0.1) / 2 - 0.05 - Rocket.SLIDE * r.front;
      back.visible = r.back < 0.98; front.visible = r.front < 0.98;
      // Countdown lamps: red, red, then yellow at lift-off; all off once it is away.
      const k = r.phase === 'count' ? Math.floor((r.clock / Rocket.COUNT) * 3) : r.phase === 'rise' && r.clock < 0.4 ? 2 : -1;
      lamps.forEach((m, i) => { m.color.setHex(i <= k ? 0xffffff : 0x333333); m.emissiveIntensity = i <= k ? 1.3 : 0; });
      // Flame: full on the way up, a short landing burn near the end of the way down.
      const burn = r.phase === 'rise' ? Math.max(0.3, 1 - r.clock / (Rocket.flight().t1 + Rocket.flight().t2) * 0.7) : r.phase === 'fall' && r.clock > Rocket.FALL * 0.55 ? 0.45 : 0;
      flame.visible = burn > 0;
      if (burn > 0) { const f = burn * (0.85 + 0.15 * Math.sin(clock * 47)); flame.scale.set(f, f * (1 + 0.2 * Math.sin(clock * 31)), f); flame.position.y = -1.45 - 0.85 * f; }
      glowMat.opacity = 0.35 * burn; glow.visible = burn > 0;
      // A cloud of smoke rolls out over the pad at lift-off and touchdown.
      if (r.phase !== wasPhase && (r.phase === 'rise' || r.phase === 'open')) for (const p of puffs) p.t = 0;
      wasPhase = r.phase;
      let shown = false;
      puffs.forEach((p, k) => {
        p.t += dt; const o = order[k]; o.k = k;
        if (!(p.t < 2.2)) { o.m.copy(gone); o.d = -Infinity; return; }
        shown = true;
        const d = 0.4 + 1.6 * (1 - Math.exp(-p.t * 2));
        pp.set(p.vx * d, low + 0.15 + p.t * 0.35, p.vz * d);
        o.m.compose(pp, pq, ps.setScalar(0.7 + p.t * 0.9));
        o.d = wp.copy(pp).applyMatrix4(base.matrixWorld).sub(eye).dot(look);
        smokeMat.opacity = 0.6 * (1 - p.t / 2.2);
      });
      far.visible = near.visible = false;
      if (shown) {
        const g = wp.setFromMatrixPosition(glow.matrixWorld).sub(eye).dot(look);
        far.count = near.count = 0;
        for (const o of [...order].sort((a, b) => b.d - a.d)) {
          if (o.d === -Infinity) continue;
          const set = o.d > g ? far : near; set.setMatrixAt(set.count++, o.m);
        }
        for (const set of [far, near]) if (set.count) { set.visible = true; set.instanceMatrix.needsUpdate = true; set.computeBoundingSphere(); }
      }
    },
  };
}

/** A small seeded random number source, so a cabinet's pile of prizes is the same every time it is drawn. */
function seeded(seed: number) { let x = (seed * 2654435761) >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }

const PLUSH_FUR = [0xb07a4f, 0xf4f1ea, 0xffd23f, 0xff9fb8, 0x8fd16a, 0x7cc6ff, 0xc39bff, 0xff8f5a, 0x9a9a9a, 0x3a3a46];
/**
 * A stuffed toy for the claw crane's pit, sitting with its legs out in front (+x), its head big and low on its body as
 * plush toys have, arms forward, a lighter muzzle and tummy. `kind`: 0 bear, 1 bunny, 2 duck, 3 pig, 4 cat, 5 frog,
 * 6 penguin, 7 monkey. About 0.75 tall at size 1; its bottom is at y = 0.
 */
function plush(kind: number, fur: number, size: number): THREE.Group {
  const g = new THREE.Group(), body = mat(fur, { roughness: 0.95 }), light = mat(new THREE.Color(fur).lerp(new THREE.Color(0xffffff), 0.55).getHex(), { roughness: 0.95 });
  const eye = mat(0x111111, { roughness: 0.2 }), shine = mat(0xffffff, { roughness: 0.2 });
  const ball = (r: number, m: THREE.Material, sx: number, sy: number, sz: number, px: number, py: number, pz: number) => { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), m); b.scale.set(sx, sy, sz); b.position.set(px, py, pz); b.castShadow = true; g.add(b); return b; };
  const k = kind % 8;
  const belly = k === 6 ? mat(0xffffff, { roughness: 0.9 }) : light;
  ball(0.19, body, 1, 1.1, 1, 0, 0.2, 0);                                // body, a little pear-shaped
  ball(0.13, belly, 0.5, 1.1, 1, 0.12, 0.2, 0);                          // tummy patch
  const hy = 0.5, hr = k === 6 ? 0.17 : 0.2;
  ball(hr, body, 1, k === 5 ? 0.8 : 0.95, 1.1, 0.02, hy, 0);            // head, big
  for (const side of [-1, 1]) {
    // Eyes: a frog's stand on top of its head.
    if (k === 5) { ball(0.07, body, 1, 1, 1, 0.07, hy + 0.13, side * 0.1); ball(0.035, eye, 1, 1, 1, 0.12, hy + 0.15, side * 0.1); }
    else { ball(0.032, eye, 1, 1.2, 1, 0.19, hy + 0.04, side * 0.08); ball(0.01, shine, 1, 1, 1, 0.215, hy + 0.06, side * 0.075); }
    ball(0.07, body, 1.6, 0.8, 0.9, 0.13, 0.06, side * 0.12);            // legs out in front
    ball(0.05, light, 0.4, 1, 1, 0.24, 0.06, side * 0.12);               // foot pads
    ball(0.055, body, 1.5, 0.8, 0.8, 0.12, 0.28, side * 0.17).rotation.y = side * 0.5;   // arms forward
    if (k === 0 || k === 7) { ball(0.065, body, 0.6, 1, 1, -0.02, hy + 0.17, side * 0.14); ball(0.04, light, 0.4, 1, 1, 0.01, hy + 0.17, side * 0.14); }   // round ears
    if (k === 7) ball(0.06, light, 0.5, 1, 1, 0, hy, side * 0.21);                                // a monkey's side ears
    if (k === 1) ball(0.05, body, 0.6, 2.8, 0.8, -0.03, hy + 0.27, side * 0.08).rotation.x = side * 0.25;   // long ears
    if (k === 3 || k === 4) { const e = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.12, 4), body); e.position.set(0, hy + 0.2, side * 0.1); e.rotation.x = side * 0.3; g.add(e); }   // pointed ears
    if (k === 6) ball(0.06, body, 0.4, 1.6, 1, 0, 0.25, side * 0.19);                            // flippers
  }
  if (k === 2) ball(0.075, mat(0xff8a1f, { roughness: 0.6 }), 1.4, 0.45, 1.1, 0.2, hy - 0.04, 0);       // a duck's bill
  else if (k === 6) ball(0.04, mat(0xff9a1f, { roughness: 0.6 }), 1.6, 0.6, 1, 0.18, hy - 0.03, 0);     // a penguin's beak
  else if (k === 5) { const smile = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.012, 6, 12, Math.PI), eye); smile.position.set(0.18, hy - 0.04, 0); smile.rotation.set(Math.PI, Math.PI / 2, 0); g.add(smile); }
  else {
    ball(0.08, light, 0.8, 0.7, 1.1, 0.15, hy - 0.06, 0);                       // muzzle
    ball(0.028, k === 3 ? mat(0xff6f91) : eye, 1, 0.8, 1.2, 0.225, hy - 0.03, 0);                 // nose
  }
  if (k === 4 || k === 7) { const tail = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.025, 6, 12, Math.PI * 1.3), body); tail.position.set(-0.2, 0.15, 0); tail.rotation.y = Math.PI / 2; g.add(tail); }
  g.scale.setScalar(size);
  return g;
}

/** A plastic capsule egg, two halves of different colors, about 0.3 tall; its middle at y = 0. */
function prizeEgg(top: number, bottom: number): THREE.Group {
  const g = new THREE.Group();
  for (const [c, up] of [[top, 1], [bottom, -1]] as const) {
    const half = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 8, 0, Math.PI * 2, up > 0 ? 0 : Math.PI / 2, Math.PI / 2), mat(c, { roughness: 0.25, metalness: 0.05 }));
    half.scale.y = 1.3; half.castShadow = true; g.add(half);
  }
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.008, 6, 20), mat(0xffffff, { roughness: 0.3 })); band.rotation.x = Math.PI / 2; g.add(band);
  return g;
}

/** A small toy: 0 a striped ball, 1 a letter block, 2 a ring, 3 a little rocket. Its middle at y = 0. */
function prizeToy(kind: number, color: number): THREE.Group {
  const g = new THREE.Group(), m = mat(color, { roughness: 0.4 }), white = mat(0xffffff, { roughness: 0.4 });
  if (kind === 0) {
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), m));
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.025, 6, 20), white); stripe.rotation.x = Math.PI / 2; g.add(stripe);
  } else if (kind === 1) {
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), m));
    for (const [x, y, z] of [[0.101, 0, 0], [0, 0.101, 0], [0, 0, 0.101]]) { const dot = new THREE.Mesh(new THREE.BoxGeometry(x ? 0.01 : 0.1, y ? 0.01 : 0.1, z ? 0.01 : 0.1), white); dot.position.set(x, y, z); g.add(dot); }
  } else if (kind === 2) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.045, 8, 20), m); ring.rotation.x = Math.PI / 2; g.add(ring);
  } else {
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.22, 10), white); g.add(hull);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.1, 10), m); nose.position.y = 0.16; g.add(nose);
    for (let k = 0; k < 3; k++) { const fin = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.08, 0.06), m); const a = (k / 3) * Math.PI * 2; fin.position.set(Math.cos(a) * 0.06, -0.08, Math.sin(a) * 0.06); fin.rotation.y = -a; g.add(fin); }
  }
  g.traverse(o => { o.castShadow = true; });
  return g;
}

/**
 * The claw crane: an arcade cabinet in the piece's color, glass on every side, a marquee of chasing lights on top, and a
 * pile of stuffed toys in the corners of the pit. Rails under the roof carry a bridge and a trolley; a cable hangs from
 * the trolley to the claw. The claw's head and fingers are drawn where the machine has them.
 */
function clawView(cl: Claw, color: number, ground: Ground): MachineView {
  const s = cl.spec, C = CLAW, H = C.cab, group = new THREE.Group(), feed = feederView(cl.feed, s.floorY, color);
  group.add(feed.group);
  const cab = new THREE.Group(); cab.position.set(s.hole.x, s.hole.y, s.hole.z); cab.rotation.y = -s.yaw; group.add(cab);
  // The kit's materials (glossier); the gold is tinted chrome, as the trains' brass.
  const paint = kitPaint(color), white = plastic(0xfdfdfd), gold = chrome(0xffc94d), shiny = chrome(), dark = plastic(0x30343f);
  const box = (parent: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; parent.add(b); return b; };
  const x0 = -H.back, x1 = H.front, mid = (x0 + x1) / 2, len = x1 - x0, roof = H.glass;
  // The ground under a spot in the cabinet's frame, measured from the hole.
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw), under = (x: number, z: number) => ground(s.hole.x + x * c - z * n, s.hole.z + x * n + z * c) - s.hole.y;
  const lowest = (pts: [number, number][]) => Math.min(...pts.map(([x, z]) => under(x, z))) - 0.05;
  // Corner posts from the ground up to the roof, and the cabinet's base: solid panels from under the pit down to the
  // ground on the sides and back, and on the front either side of the track out (which leaves through the middle).
  const xa = x0 - 0.06, xb = x1 + 0.06, za = H.half + 0.06, base = -0.2;
  for (const x of [xa, xb]) for (const z of [-za, za]) { const g = under(x, z) - 0.05; box(cab, 0.12, roof - g, 0.12, paint, x, (roof + g) / 2, z); }
  const panel = (w: number, d: number, x: number, z: number, pts: [number, number][]) => { const g = lowest(pts); return box(cab, w, base - g, d, paint, x, (base + g) / 2, z); };
  for (const z of [-za, za]) panel(len + 0.12, 0.06, mid, z, [[xa, z], [mid, z], [xb, z]]);
  panel(0.06, 2 * za, xa, 0, [[xa, -za], [xa, 0], [xa, za]]);
  const gap = 0.45, wing = za - gap;
  for (const side of [-1, 1]) panel(0.06, wing, xb, side * (gap + wing / 2), [[xb, side * gap], [xb, side * za]]);
  box(cab, 0.06, 0.8, 2 * gap, paint, xb, -0.6, 0);
  // On the front: a coin box with two glowing slots on one side, and the prize door on the other.
  box(cab, 0.04, 0.42, 0.34, shiny, xb + 0.04, -0.7, -0.8);
  for (const z of [-0.88, -0.72]) box(cab, 0.03, 0.1, 0.025, mat(0xff3b3b, { emissive: 0xff2020, emissiveIntensity: 0.8 }), xb + 0.07, -0.62, z);
  box(cab, 0.04, 0.36, 0.42, dark, xb + 0.04, -0.75, 0.75);
  box(cab, 0.05, 0.06, 0.46, shiny, xb + 0.05, -0.55, 0.75);
  // The roof: a frame round a glass top, so the claw can be watched from above.
  for (const z of [-H.half - 0.06, H.half + 0.06]) box(cab, len + 0.24, 0.18, 0.12, paint, mid, roof + 0.09, z);
  for (const x of [x0 - 0.06, x1 + 0.06]) box(cab, 0.12, 0.18, 2 * H.half + 0.24, paint, x, roof + 0.09, 0);
  const lid = new THREE.Mesh(new THREE.PlaneGeometry(len, 2 * H.half), glass()); lid.rotation.x = -Math.PI / 2; lid.position.set(mid, roof + 0.17, 0); cab.add(lid);
  // The marquee: a board along the top front with a ring of lamps that chase round it.
  const sign = box(cab, 0.08, 0.5, 2 * H.half - 0.2, white, x1 + 0.1, roof + 0.45, 0);
  void sign;
  // Lamp k is lit when (k + step) % 3 is 0, so the lamps with the same k % 3 light together: three shapes, one for each
  // third, each lamp's color written into the shape and its glow (the material's glow is multiplied by that color).
  const bulbs: THREE.MeshStandardMaterial[] = [], lamps: THREE.Mesh[] = [];
  const bulbColors = [0xff4f9a, 0xffd23f, 0x2ec4ff, 0x3ddc84], bulbGeo = new THREE.SphereGeometry(0.05, 10, 8), tint = new THREE.Color();
  for (let p = 0; p < 3; p++) {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.3, vertexColors: true });
    m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vColor.rgb;'); };
    m.customProgramCacheKey = () => 'glow-by-vertex-color';
    const parts: THREE.BufferGeometry[] = [];
    for (let k = p; k < 12; k += 3) {
      const z = -H.half + 0.25 + (k * (2 * H.half - 0.5)) / 11, g = bulbGeo.clone().translate(x1 + 0.16, roof + 0.45 + (k % 2 ? 0.14 : -0.14), z);
      tint.setHex(bulbColors[k % 4]);
      const n = g.getAttribute('position').count, c = new Float32Array(3 * n);
      for (let i = 0; i < n; i++) { c[3 * i] = tint.r; c[3 * i + 1] = tint.g; c[3 * i + 2] = tint.b; }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3)); parts.push(g);
    }
    const lamp = new THREE.Mesh(mergeGeometries(parts)!, m); cab.add(lamp); lamps.push(lamp); bulbs.push(m);
    for (const g of parts) g.dispose();
  }
  bulbGeo.dispose();
  // A big star on the marquee.
  const star = new THREE.Shape();
  for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 + Math.PI / 2, rr = k % 2 ? 0.08 : 0.19; if (k) star.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else star.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  const starMesh = new THREE.Mesh(new THREE.ShapeGeometry(star), mat(0xffd23f, { emissive: 0xffb000, emissiveIntensity: 0.6, side: THREE.DoubleSide }));
  starMesh.position.set(x1 + 0.15, roof + 0.45, 0); starMesh.rotation.y = Math.PI / 2; cab.add(starMesh);
  // Controls at the front: a joystick and a big button, on a ledge beside the prize chute.
  const ledge = box(cab, 0.35, 0.08, 0.7, paint, x1 + 0.2, -0.2, H.half - 0.45); void ledge;
  // The joystick leans the way the claw is going.
  const joystick = new THREE.Group(), stickParts = new THREE.Group(); joystick.position.set(x1 + 0.2, -0.16, H.half - 0.6); cab.add(joystick);
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.22, 8), dark); stick.position.y = 0.11; stickParts.add(stick);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), plastic(0xe63946)); knob.position.y = 0.23; stickParts.add(knob);
  joystick.add(bake(stickParts)); stick.geometry.dispose(); knob.geometry.dispose();     // stick and knob, one shape
  const button = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 16), mat(0xe63946, { emissive: 0xff0000, emissiveIntensity: 0.3 })); button.position.set(x1 + 0.2, -0.14, H.half - 0.3); cab.add(button);
  // The prizes: a full jumble of stuffed toys, small enough to pile under the claw, with plastic eggs and little toys, round the walls of the pit. Drawing
  // only. They leave clear the bowl round the hole and the lane from the feeder, where marbles roll, and stay under the
  // claw's shut fingers wherever it can go (it keeps to within 0.35 of the middle rail, and opens them only over the bowl).
  const floorAt = (x: number, z: number) => Math.max(0, Math.hypot(x, z) - C.pit.hole) * C.pit.slope;
  const rnd = seeded(s.piece * 31 + 7), placed: { x: number; z: number; r: number; top: number; high: number }[] = [];
  const reach = (x: number, z: number, r: number) => Math.abs(z) - r < 0.35 + 0.34 && x + r > -0.4 - 0.34;
  const EGG = [0xff5fa2, 0x5fd3ff, 0xffe066, 0x8ee07a, 0xc08cff, 0xff9a4d];
  const put = (item: THREE.Object3D, r: number, high: number, tries = 80) => {
    for (let t = 0; t < tries; t++) {
      const x = -H.back + r + 0.03 + rnd() * (H.back + H.part - 2 * r - 0.06), z = (rnd() * 2 - 1) * (H.half - r - 0.03);
      if (Math.hypot(x, z) < 0.62 + r * 0.5 || (x < 0.1 && Math.abs(z) < 0.5 + r * 0.4)) continue;
      // Rest on the floor, or partly on whatever it overlaps (a jumble, not a stack).
      let y = floorAt(x, z) - 0.02;
      for (const o of placed) { const d = Math.hypot(o.x - x, o.z - z); if (d < (o.r + r) * 0.85) y = Math.max(y, o.top - high * 0.6 - (d / (o.r + r)) * 0.2); }
      if (y + high > (reach(x, z, r) ? 1.08 : 1.8)) continue;
      item.position.set(x, y, z); cab.add(item); placed.push({ x, z, r, top: y + high, high });
      return true;
    }
    return false;
  };
  for (let k = 0; k < 40; k++) {
    // A stuffed toy, as many as find room (about two dozen), sitting, slumped back, or lying on its back, side or front.
    const size = 0.75 + rnd() * 0.45, kind = (k * 5 + Math.floor(rnd() * 3)) % 8, fur = PLUSH_FUR[Math.floor(rnd() * PLUSH_FUR.length)];
    const toy = plush(kind, kind === 6 ? 0x2b2f3a : kind === 5 ? 0x7ccf5a : kind === 2 ? 0xffd23f : fur, size), pose = rnd();
    const holder = new THREE.Group(), tilt = new THREE.Group(); holder.add(tilt); tilt.add(toy);
    let high = 0.75 * size;
    if (pose > 0.45 && pose < 0.65) { tilt.rotation.z = 0.55; high = 0.68 * size; }
    else if (pose >= 0.65 && pose < 0.8) { tilt.rotation.z = 1.35; tilt.position.y = 0.17 * size; high = 0.45 * size; }
    else if (pose >= 0.8) { tilt.rotation.x = (rnd() < 0.5 ? -1 : 1) * 1.4; tilt.position.y = 0.2 * size; high = 0.48 * size; }
    holder.rotation.y = rnd() * Math.PI * 2;
    put(holder, 0.27 * size, high, 200);
  }
  for (let k = 0; k < 14; k++) {
    const egg = new THREE.Group(), e = prizeEgg(EGG[k % EGG.length], EGG[(k * 2 + 3) % EGG.length]);
    e.position.y = 0.13; e.rotation.set(rnd() * 1.6 - 0.8, 0, rnd() * 1.6 - 0.8); egg.add(e);
    put(egg, 0.14, 0.27);
  }
  for (let k = 0; k < 10; k++) {
    const toy = new THREE.Group(), t = prizeToy(k % 4, EGG[(k * 3 + 1) % EGG.length]);
    t.position.y = 0.13; t.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3); toy.add(t);
    put(toy, 0.15, 0.27);
  }
  // Rails under the roof, the bridge across them, the trolley, and the cable down to the claw (all in world space below).
  for (const z of [-H.half + 0.1, H.half - 0.1]) box(cab, len, 0.05, 0.06, shiny, mid, roof - 0.05, z);
  const bridge = box(cab, 0.1, 0.06, 2 * H.half - 0.2, shiny, 0, roof - 0.1, 0);
  const trolley = box(cab, 0.22, 0.12, 0.22, dark, 0, roof - 0.16, 0);
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), dark); group.add(cable);
  // Everything in the cabinet that stays put (the cabinet, marquee, controls' ledge and button, rails and the pile of
  // prizes, several hundred meshes) baked into one shape per look; the lamps, the bridge, the trolley and the joystick move.
  const moving = new Set<THREE.Object3D>([bridge, trolley, joystick, ...lamps]), still = new THREE.Group();
  for (const o of [...cab.children]) if (!moving.has(o)) still.add(o);
  const baked = bake(still); baked.userData.prizes = placed.map(p => ({ x: p.x, y: p.top - p.high / 2, z: p.z, r: Math.max(p.r, p.high / 2) * 1.3 })); cab.add(baked);
  dropBaked(still, baked);
  // The claw: a gold head with its cap (one shape), and three chrome fingers with hooks, each finger's shaft and hook one
  // shape drawn three times (instanced) and its gold knuckle the same, placed each frame where the machine has the finger.
  const headGeo = new THREE.CylinderGeometry(C.finger.at + 0.06, C.finger.at + 0.02, 0.16, 20), capGeo = new THREE.SphereGeometry(0.1, 14, 10).translate(0, 0.08, 0);
  const head = new THREE.Mesh(mergeGeometries([headGeo, capGeo])!, gold); head.castShadow = true; group.add(head);
  headGeo.dispose(); capGeo.dispose();
  const shaftGeo = new THREE.BoxGeometry(0.05, C.finger.len, 0.08).translate(0, -C.finger.len / 2, 0), hookGeo = new THREE.BoxGeometry(C.finger.hook + 0.02, 0.05, 0.08).translate(-C.finger.hook / 2 + 0.02, -C.finger.len + 0.025, 0);
  const fingers = new THREE.InstancedMesh(mergeGeometries([shaftGeo, hookGeo])!, shiny, 3), knuckles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.04, 10, 8), gold, 3);
  shaftGeo.dispose(); hookGeo.dispose();
  fingers.castShadow = true; fingers.frustumCulled = knuckles.frustumCulled = false; group.add(fingers, knuckles);
  const fm = new THREE.Matrix4(), fp = new THREE.Vector3(), fq = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  const inv = new THREE.Vector3(), was = { a: 0, side: 0 };
  return {
    group,
    update(clock: number) {
      feed.update(clock);
      const h = cl.head;
      head.position.set(h.x, h.y + 0.08, h.z);     // the cap is 0.08 above the head's middle, in the same shape
      for (let k = 0; k < 3; k++) {
        const p = cl.finger(k); fm.compose(fp.set(p.at.x, p.at.y, p.at.z), fq.set(p.q.x, p.q.y, p.q.z, p.q.w), one);
        fingers.setMatrixAt(k, fm); knuckles.setMatrixAt(k, fm);
      }
      fingers.instanceMatrix.needsUpdate = knuckles.instanceMatrix.needsUpdate = true;
      // The trolley over the head, in the cabinet's frame; the cable between them.
      inv.set(h.x - s.hole.x, 0, h.z - s.hole.z);
      const a = inv.x * c + inv.z * n, side = -inv.x * n + inv.z * c;
      bridge.position.x = a; trolley.position.set(a, roof - 0.16, side);
      // The joystick leans the way the claw is going along the rails (towards the cabinet's back is "up").
      const va = a - was.a, vs = side - was.side; was.a = a; was.side = side;
      const lean = (v: number) => Math.max(-0.4, Math.min(0.4, v * 40));
      joystick.rotation.z += (-lean(va) - joystick.rotation.z) * 0.3; joystick.rotation.x += (lean(vs) - joystick.rotation.x) * 0.3;
      const topY = s.hole.y + roof - 0.22, bottom = h.y + 0.2;
      cable.position.set(h.x, (topY + bottom) / 2, h.z); cable.scale.y = Math.max(0.01, topY - bottom);
      // Chasing lamps, faster while the claw is working.
      const busy = cl.phase !== 'home', step = Math.floor(clock * (busy ? 8 : 3));
      bulbs.forEach((m, k) => { const on = (k + step) % 3 === 0; m.emissiveIntensity = on ? 1.4 : 0.1; });
    },
  };
}

/** The see-through bucket a marble rides in (the Ferris wheel's), drawn with a solid outline. The -z side is `low` high. */
function bucketMesh(B: { halfLen: number; halfWide: number; wall: number; floor: number }, tint: number, opacity = 0.38, low = B.wall): THREE.Group {
  const b = new THREE.Group(), wy = B.wall / 2 - B.floor;
  const m = mat(tint, { transparent: true, opacity, roughness: 0.15, depthWrite: false, side: THREE.DoubleSide });
  const edge = new THREE.LineBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(0.7) });
  // The five sides as one shape and their edges as one set of lines (two draws).
  const boxes: THREE.BufferGeometry[] = [], edges: THREE.BufferGeometry[] = [];
  const add = (hx: number, hy: number, hz: number, x: number, y: number, z: number) => {
    const box = new THREE.BoxGeometry(2 * hx, 2 * hy, 2 * hz);
    edges.push(new THREE.EdgesGeometry(box).translate(x, y, z)); boxes.push(box.translate(x, y, z));
  };
  add(B.halfLen + 0.05, 0.03, B.halfWide + 0.05, 0, -B.floor - 0.03, 0);
  add(0.03, B.wall / 2, B.halfWide + 0.05, B.halfLen + 0.03, wy, 0);
  add(0.03, B.wall / 2, B.halfWide + 0.05, -B.halfLen - 0.03, wy, 0);
  add(B.halfLen + 0.05, B.wall / 2, 0.03, 0, wy, B.halfWide + 0.03);
  add(B.halfLen + 0.05, low / 2, 0.03, 0, low / 2 - B.floor, -B.halfWide - 0.03);
  const part = new THREE.Mesh(mergeGeometries(boxes)!, m); part.renderOrder = 2;
  b.add(part, new THREE.LineSegments(mergeGeometries(edges)!, edge));
  return b;
}

/**
 * One ski-resort gondola cabin, drawn round the bucket the marbles ride in (pivot at the origin, the inner side at -z):
 * a rounded belly in its paint, tall windows with corner posts, a roof with a big hatch in it (marbles drop in through
 * it at the bottom station and pour out past its rim at the top), a door on the outer side, and skis in racks on both
 * ends. As kept shapes, one per material, in the cabin's own frame, for drawing every cabin of every gondola at once
 * (instanced): `paint` (belly, corner posts, roof; each cabin's paint is its instance color), `white` (middle posts, belt
 * stripe, the dome over the hanger's mount), `dark` (door line, ski racks), `glass` (the windows), and one `ski` with
 * where the eight go and their colors.
 */
function cabinShapes() {
  const B = BUCKET, hx = B.halfLen + 0.04, hz = B.halfWide + 0.04, bot = -B.floor - 0.12, belt = -B.floor + 0.14, top = B.wall - B.floor;
  const post = () => new THREE.CylinderGeometry(0.03, 0.03, top - belt + 0.02, 8);
  const paint = merged('gondola-cabin-paint', () => {
    // The roof: a rounded frame round a hatch big enough for a marble.
    const shape = new THREE.Shape(), hole = new THREE.Path(), rr = (path: THREE.Path | THREE.Shape, w: number, d: number, r: number) => {
      path.moveTo(-w + r, -d); path.lineTo(w - r, -d); path.quadraticCurveTo(w, -d, w, -d + r); path.lineTo(w, d - r); path.quadraticCurveTo(w, d, w - r, d);
      path.lineTo(-w + r, d); path.quadraticCurveTo(-w, d, -w, d - r); path.lineTo(-w, -d + r); path.quadraticCurveTo(-w, -d, -w + r, -d);
    };
    rr(shape, hx + 0.03, hz + 0.03, 0.12); rr(hole, 0.34, 0.27, 0.1); shape.holes.push(hole);
    const roof = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2, curveSegments: 6 });
    return [
      { geo: new RoundedBoxGeometry(2 * hx + 0.04, belt - bot, 2 * hz + 0.04, 3, 0.07), at: [0, (bot + belt) / 2, 0] },
      ...[[hx, hz], [hx, -hz], [-hx, hz], [-hx, -hz]].map(([x, z]) => ({ geo: post(), at: [x, (belt + top) / 2, z] as [number, number, number] })),
      { geo: roof, at: [0, top + 0.01, 0], turn: [-Math.PI / 2, 0, 0] },
    ];
  });
  const white = merged('gondola-cabin-white', () => [
    ...[[0, hz], [0, -hz]].map(([x, z]) => ({ geo: post(), at: [x, (belt + top) / 2, z] as [number, number, number] })),
    { geo: new RoundedBoxGeometry(2 * hx + 0.06, 0.035, 2 * hz + 0.06, 2, 0.015), at: [0, belt - 0.02, 0] },
    { geo: new THREE.SphereGeometry(0.11, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), at: [0, top + 0.07, -hz + 0.02], size: [1.4, 0.7, 0.7] },
  ]);
  const dark = merged('gondola-cabin-dark', () => [
    { geo: new THREE.BoxGeometry(0.02, top - bot - 0.1, 0.01), at: [0.25, (bot + top) / 2, hz + 0.035] },
    ...[-1, 1].map(side => ({ geo: new THREE.BoxGeometry(0.04, 0.04, 0.5), at: [side * (hx + 0.06), belt - 0.05, 0] as [number, number, number] })),
  ]);
  const glass = merged('gondola-cabin-glass', () => [
    { geo: new THREE.PlaneGeometry(2 * hx, top - belt), at: [0, (belt + top) / 2, hz] },
    { geo: new THREE.PlaneGeometry(2 * hx, top - belt), at: [0, (belt + top) / 2, -hz] },
    { geo: new THREE.PlaneGeometry(2 * hz, top - belt), at: [hx, (belt + top) / 2, 0], turn: [0, Math.PI / 2, 0] },
    { geo: new THREE.PlaneGeometry(2 * hz, top - belt), at: [-hx, (belt + top) / 2, 0], turn: [0, Math.PI / 2, 0] },
  ]);
  const ski = kept('gondola-ski', () => new RoundedBoxGeometry(0.025, 0.62, 0.05, 2, 0.012));
  const colors = [0xff4f9a, 0x2ec4ff, 0xffd23f, 0x3ddc84], skis: { at: THREE.Matrix4; color: number }[] = [];
  for (const side of [-1, 1]) for (const [k, z] of [[0, -0.15], [1, -0.08], [2, 0.08], [3, 0.15]] as const) {
    const o = new THREE.Object3D(); o.position.set(side * (hx + 0.09), belt + 0.13, z); o.rotation.z = side * 0.06; o.updateMatrix();
    skis.push({ at: o.matrix.clone(), color: colors[(k + (side > 0 ? 1 : 0)) % 4] });
  }
  return { paint, white, dark, glass, ski, skis };
}

/**
 * The gondola, drawn as a ski-resort gondola: a haul rope round two bullwheels, each under a terminal's roof, a steel
 * tower with wheel trains halfway up, and enclosed cabins on curved hangers. The rope runs inside the cabins' path, so
 * the hangers (up from the roof's inner edge, then curving in to the grip) stay clear of the feeder at the bottom.
 *
 * Drawn in few calls: everything that stays put is baked into one shape per look (bake), and the cabins' parts, grips
 * and hanger segments are instanced, each instance placed every frame exactly where its own mesh used to be.
 */
function gondolaView(g: Gondola, color: number, ground: Ground): MachineView {
  const s = g.spec, G = GONDOLA, group = new THREE.Group(), still = new THREE.Group();
  const paint = kitPaint(color), steelM = steel(0x9aa4b1), dark = plastic(INK), white = plastic(0xfafafa), snow = mat(0xffffff, { roughness: 0.9 });
  const IN = 0.95, c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
  const world = (x: number, y: number, z: number) => new THREE.Vector3(s.o.x + x * c - z * sn, s.o.y + y, s.o.z + x * sn + z * c);
  const local = (o: THREE.Object3D, x: number, y: number, z: number) => { o.position.copy(world(x, y, z)); o.rotation.y = -s.yaw; still.add(o); return o; };
  const cableAt = (u: number) => { const p = gondolaPath(u); return world(p.x + Math.sin(p.yaw) * IN, p.y + G.cable, p.z - Math.cos(p.yaw) * IN); };
  const pts: THREE.Vector3[] = [];
  for (let u = 0; u < g.length; u += 0.25) pts.push(cableAt(u));
  still.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), pts.length * 2, 0.035, 6, true), dark));
  // Terminals: each bullwheel on a steel column, under a housing in the piece's paint with a snowy roof.
  const rc = G.r - IN, tx = G.foot + G.climb + G.top;
  for (const [x, y] of [[0, 0], [tx, G.rise]]) {
    const hub = world(x, y + G.cable, 0), wheel = new THREE.Mesh(new THREE.CylinderGeometry(rc + 0.06, rc + 0.06, 0.12, 32), steelM);
    wheel.position.copy(hub); wheel.castShadow = true; still.add(wheel);
    for (let k = 0; k < 3; k++) { const spoke = local(new THREE.Mesh(new THREE.BoxGeometry(2 * rc, 0.05, 0.06), steelM), x, y + G.cable + 0.07, 0); spoke.rotation.y = -s.yaw + (k * Math.PI) / 3; }
    still.add(strut(world(x, y + G.cable + 0.2, 0), new THREE.Vector3(hub.x, ground(hub.x, hub.z), hub.z), 0.14, steelM));
    // The housing over the wheel, and its roof: a low gable with snow on it.
    const w = 2 * rc + 0.5, hy = y + G.cable + 0.3;
    local(new THREE.Mesh(new RoundedBoxGeometry(w, 0.34, w, 3, 0.06), paint), x, hy, 0).castShadow = true;
    local(new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.05, w + 0.04), white), x, hy - 0.16, 0);
    const cap = new THREE.Group();
    for (const side of [-1, 1]) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.07, (w / 2 + 0.15) / Math.cos(0.5)), dark); slab.position.set(0, 0.13, side * (w / 4 + 0.07)); slab.rotation.x = side * 0.5; slab.castShadow = true; cap.add(slab);
      const lay = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.05, (w / 2 + 0.08) / Math.cos(0.5)), snow); lay.position.set(0, 0.18, side * (w / 4 + 0.05)); lay.rotation.x = side * 0.5; cap.add(lay);
    }
    local(cap, x, hy + 0.17, 0);
  }
  // The top terminal's canopy: a wide snowy roof over where the cabins tip, on the column, so riders stay dry.
  const long = G.top + 0.6, wide = 2 * G.r + 1.2, canopy = new THREE.Group();
  for (const side of [-1, 1]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(long, 0.08, wide / 2 / Math.cos(0.3)), paint); slab.position.set(0, 0.5 * (wide / 2) * Math.tan(0.3), side * wide / 4); slab.rotation.x = side * 0.3; slab.castShadow = true; canopy.add(slab);
    const lay = new THREE.Mesh(new THREE.BoxGeometry(long - 0.1, 0.06, wide / 2 / Math.cos(0.3) - 0.1), snow); lay.position.set(0, 0.5 * (wide / 2) * Math.tan(0.3) + 0.06, side * wide / 4); lay.rotation.x = side * 0.3; canopy.add(lay);
  }
  local(canopy, tx - G.top / 2 + 0.2, G.rise + G.cable + 0.95, 0);
  still.add(strut(world(tx - G.top / 2 + 0.2, G.rise + G.cable + 0.95, 0), world(tx, G.rise + G.cable + 0.6, 0), 0.06, steelM));
  // A steel tower halfway up: a tapered column, a cross arm in the piece's paint, and a train of small wheels under each rope.
  const mx = G.foot + G.climb / 2, my = G.rise / 2 + G.cable, foot = world(mx, 0, 0), slope = Math.atan2(G.rise, G.climb);
  const colH = my - 0.25 - (ground(foot.x, foot.z) - s.o.y);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.16, colH, 12), steelM); column.castShadow = true;
  column.position.copy(world(mx, my - 0.25 - colH / 2, 0)); still.add(column);
  local(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 2 * rc + 0.5), paint), mx, my - 0.25, 0).castShadow = true;
  for (const side of [-1, 1]) {
    const train = new THREE.Group();
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.05), steelM); beam.position.y = -0.13; train.add(beam);
    for (let k = 0; k < 4; k++) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 14), dark); wheel.rotation.x = Math.PI / 2; wheel.position.set(-0.33 + k * 0.22, -0.08, 0); train.add(wheel);
    }
    train.rotation.z = slope;
    const t = local(train, mx, my, side * rc); t.rotation.set(0, -s.yaw, 0); t.rotateZ(slope);
    still.add(strut(world(mx, my - 0.25, side * rc), world(mx, my - 0.14, side * rc), 0.03, steelM));
  }
  // A little ladder up the column.
  for (let y = 0.6; y < colH - 0.4; y += 0.3) local(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.02), steelM), mx + 0.16, ground(foot.x, foot.z) - s.o.y + y, 0);
  const baked = bake(still); group.add(baked); dropBaked(still, baked);
  // Cabins, each in its own paint, on a curved hanger from the roof's inner edge up and over to its grip on the rope:
  // each part instanced over the cabins (the hanger's six segments too).
  const ARM = 6, top = BUCKET.wall - BUCKET.floor + 0.06, n = g.cabins, cab = cabinShapes();
  // Every cabin stays within reach of the rope's loop: one sphere round that (and a cabin's size) lets the instanced
  // parts be left out when the whole gondola is out of view, as its separate meshes were.
  const reach = new THREE.Box3().setFromPoints(pts).expandByScalar(G.cable + 1.2), round = reach.getBoundingSphere(new THREE.Sphere());
  const many = (geo: THREE.BufferGeometry, m: THREE.Material, count: number, cast: boolean) => {
    const im = new THREE.InstancedMesh(geo, m, count); im.castShadow = cast; im.boundingSphere = round.clone(); group.add(im); return im;
  };
  const glassMat = mat(0xbfe6ff, { transparent: true, opacity: 0.28, roughness: 0.05, depthWrite: false, side: THREE.DoubleSide });
  const bodies = many(cab.paint, kitPaint(0xffffff), n, true), whites = many(cab.white, white, n, true), darks = many(cab.dark, dark, n, true);
  const panes = many(cab.glass, glassMat, n, false); panes.renderOrder = 2;
  const skis = many(cab.ski, plastic(0xffffff), 8 * n, true);
  const grips = many(kept('gondola-grip', () => new RoundedBoxGeometry(0.3, 0.13, 0.12, 2, 0.04)), dark, n, false);
  const arms = many(kept('gondola-arm', () => new THREE.CylinderGeometry(0.032, 0.032, 1, 8)), steelM, ARM * n, false);
  const tint = new THREE.Color();
  for (let k = 0; k < n; k++) {
    bodies.setColorAt(k, tint.setHex(PAINTS[k % PAINTS.length]));
    cab.skis.forEach((ski, i) => skis.setColorAt(8 * k + i, tint.setHex(ski.color)));
  }
  const feed = feederView(g.feed, s.floorY, color), qy = new THREE.Quaternion(), qx = new THREE.Quaternion();
  const mount = new THREE.Vector3(), bend = new THREE.Vector3(), grip = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const bez = (t: number, out: THREE.Vector3) => out.set(0, 0, 0).addScaledVector(mount, (1 - t) * (1 - t)).addScaledVector(bend, 2 * t * (1 - t)).addScaledVector(grip, t * t);
  const pos = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), M = new THREE.Matrix4(), M2 = new THREE.Matrix4();
  const d = new THREE.Vector3(), rp = new THREE.Vector3(), rq = new THREE.Quaternion(), rs = new THREE.Vector3(), turn = new THREE.Euler();
  group.add(feed.group);
  return {
    group,
    update(clock) {
      feed.update(clock);
      for (let k = 0; k < n; k++) {
        const at = g.cabin(k), inX = Math.sin(at.yaw), inZ = -Math.cos(at.yaw);
        pos.set(at.x, at.y, at.z);
        q.copy(qy.setFromAxisAngle(UP, -at.yaw)).multiply(qx.setFromAxisAngle(X, at.tip));
        M.compose(pos, q, one);
        bodies.setMatrixAt(k, M); whites.setMatrixAt(k, M); darks.setMatrixAt(k, M); panes.setMatrixAt(k, M);
        for (let i = 0; i < 8; i++) skis.setMatrixAt(8 * k + i, M2.multiplyMatrices(M, cab.skis[i].at));
        mount.set(0, top + 0.04, -BUCKET.halfWide - 0.02).applyQuaternion(q).add(pos);
        grip.set(at.x + inX * IN, at.y + G.cable, at.z + inZ * IN);
        bend.set(mount.x, grip.y - 0.1, mount.z);
        // Each segment of the hanger as the old rods were set: a unit cylinder from a to b.
        for (let i = 0; i < ARM; i++) {
          bez(i / ARM, a); bez((i + 1) / ARM, b);
          d.subVectors(b, a); rp.copy(a).addScaledVector(d, 0.5); rs.set(1, Math.max(1e-3, d.length()), 1); rq.setFromUnitVectors(UP, d.normalize());
          arms.setMatrixAt(ARM * k + i, M2.compose(rp, rq, rs));
        }
        grips.setMatrixAt(k, M2.compose(rp.set(grip.x, grip.y - 0.02, grip.z), rq.setFromEuler(turn.set(0, -at.yaw, 0)), one));
      }
      for (const im of [bodies, whites, darks, panes, skis, grips, arms]) im.instanceMatrix.needsUpdate = true;
    },
  };
}

/**
 * The rubber duck: a yellow duck whose back is the clear hollow marbles ride in, on the water of a bath. It bobs as it
 * paddles, its feet paddle under the water, and it leans over to its left to tip the marbles out.
 */
function duckView(d: Duck, color: number): MachineView {
  const s = d.spec, D = DUCK, group = new THREE.Group(), duck = new THREE.Group(), body = new THREE.Group();
  const yellow = mat(0xffd21f, { roughness: 0.35 }), orange = mat(0xff8a1c, { roughness: 0.4 }), black = mat(0x111111, { roughness: 0.2 }), white = mat(0xffffff, { roughness: 0.3 });
  const ball = (r: number, m: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number, parent: THREE.Object3D = body) => {
    const b = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 18), m); b.scale.set(sx, sy, sz); b.position.set(x, y, z); b.castShadow = true; parent.add(b); return b;
  };
  // The body sits low, so a marble in the hollow shows over its back; the hollow's walls are yellow glass.
  ball(1, yellow, 0.88, 0.42, 0.7, -0.02, -0.46, 0);
  ball(0.3, yellow, 1, 1.2, 1, -0.78, -0.12, 0).rotation.z = 0.6;                  // the tail, turned up
  ball(0.36, yellow, 1, 0.55, 0.45, 0.62, -0.05, 0);                              // the chest, up to the neck
  ball(0.34, yellow, 1, 1, 1, 0.74, 0.42, 0);                                     // the head
  ball(0.14, orange, 1.5, 0.45, 1.05, 1.06, 0.36, 0);                             // the bill
  for (const side of [-1, 1]) {
    ball(0.07, white, 1, 1, 1, 0.95, 0.55, side * 0.16);
    ball(0.045, black, 1, 1, 1, 1.0, 0.56, side * 0.17);
    ball(0.3, yellow, 1.3, 0.55, 0.35, -0.1, -0.2, side * 0.62).rotation.z = 0.2;  // wings
  }
  const bucket = bucketMesh(D, 0xffe27a, 0.42, D.lip); body.add(bucket);
  bakeInto(body, body.children.filter(o => o !== bucket));          // the body, head, bill, eyes and wings: one mesh per material
  // The feet paddle each on its own: one instanced shape, each foot's place written from its stand-in every frame.
  const feet: THREE.Mesh[] = [];
  for (const side of [-1, 1]) feet.push(ball(0.13, orange, 1.4, 0.3, 1, -0.1, -0.82, side * 0.25));
  const paddles = new THREE.InstancedMesh(feet[0].geometry, orange, 2); paddles.castShadow = true; body.add(paddles);
  feet.forEach((f, i) => { body.remove(f); f.updateMatrix(); paddles.setMatrixAt(i, f.matrix); });
  duck.add(body); group.add(duck); duck.userData.unit = 'soft';
  // The water in the bath, from its back wall to where it narrows into the track, with a few soap bubbles on it.
  const len = D.back + D.reach + D.ahead, water = new THREE.Mesh(new THREE.PlaneGeometry(len, 2 * D.half - 0.08),
    mat(0x58b6ec, { transparent: true, opacity: 0.45, roughness: 0.05, depthWrite: false, side: THREE.DoubleSide }));
  water.rotation.x = -Math.PI / 2; water.renderOrder = 3; water.userData.air = 'water';
  const bath = new THREE.Group(); bath.position.set(s.dock.x, s.dock.y - D.water, s.dock.z); bath.rotation.y = -s.yaw;
  water.position.x = len / 2 - D.back; bath.add(water);
  const foam = mat(0xffffff, { transparent: true, opacity: 0.85, roughness: 0.2 });
  for (const [x, z, r] of [[-0.9, 1.3, 0.12], [-0.7, 1.4, 0.08], [1.4, -1.38, 0.1], [2.6, 1.35, 0.13], [2.8, 1.42, 0.07], [4.0, -1.3, 0.09]]) ball(r, foam, 1, 0.7, 1, x, 0, z, bath);
  // A white rolled rim along the top of the bath's sides and back, so the clear bath reads as a bathtub.
  const enamel = mat(0xfbfbf7, { roughness: 0.25 }), top = D.water - D.sink + 0.32 + D.side, run = D.back + D.reach + D.ahead, fall = D.slope * run;
  for (const side of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, Math.hypot(run, fall), 4, 10), enamel);
    rim.rotation.z = Math.PI / 2 - Math.atan2(fall, run); rim.position.set(run / 2 - D.back, top - fall / 2, side * (D.half + 0.02)); bath.add(rim);
  }
  const backRim = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 2 * D.half, 4, 10), enamel);
  backRim.rotation.x = Math.PI / 2; backRim.position.set(-D.back, D.water - D.sink + 0.32 + 0.55, 0); bath.add(backRim);
  bakeInto(bath, [...bath.children]);
  group.add(bath);
  const feed = feederView(d.feed, s.floorY, color);
  group.add(feed.group);
  const qy = new THREE.Quaternion().setFromAxisAngle(UP, -s.yaw), qx = new THREE.Quaternion();
  return {
    group,
    parts: { duck },
    update(clock) {
      feed.update(clock);
      const p = d.pivot();
      duck.position.set(p.x, p.y, p.z);
      duck.quaternion.copy(qy).multiply(qx.setFromAxisAngle(X, -d.roll));
      // Drawing only: a gentle rock while it paddles, and its feet going round.
      const moving = d.phase === 'out' || d.phase === 'back';
      body.rotation.z = moving ? 0.04 * Math.sin(d.paddle * 5) : 0.03 * Math.sin(clock * 1.7);
      feet.forEach((f, i) => { f.position.x = -0.1 + (moving ? 0.12 * Math.sin(d.paddle * 9 + i * Math.PI) : 0); f.updateMatrix(); paddles.setMatrixAt(i, f.matrix); });
      paddles.instanceMatrix.needsUpdate = true; paddles.computeBoundingSphere();
    },
  };
}

export function buildMachineView(m: Machine, color: number, ground: Ground = () => 0): MachineView {
  if (m instanceof Toilet) return toiletView(m, color);
  if (m instanceof Drums) return drumsView(m, color, ground);
  if (m instanceof Trampoline) return trampolineView(m, color, ground);
  if (m instanceof Trains) return trainsView(m, color);   // -1: not painted, traditional liveries
  if (m instanceof Coaster) return coasterView(m, color);
  if (m instanceof Gumball) return gumballView(m, color);
  if (m instanceof Tornado) return tornadoView(m);
  if (m instanceof Susan) return susanView(m, color, ground);
  if (m instanceof Gate) return gateView(m);
  if (m instanceof Pegs) return pegsView(m);
  if (m instanceof Pileup) return pileupView(m);
  if (m instanceof Dominoes) return dominoesView(m);
  if (m instanceof Frog) return frogView(m);
  if (m instanceof Pinball) return pinballView(m);
  if (m instanceof Volcano) return volcanoView(m);
  if (m instanceof Well) return { group: new THREE.Group(), update() {} };      // the water is drawn with the piece (src/water3d.ts)
  if (m instanceof Hole) return holeView(m);
  if (m instanceof Trebuchet) return trebuchetView(m, color, ground);
  if (m instanceof Rocket) return rocketView(m, color);
  if (m instanceof Claw) return clawView(m, color, ground);
  if (m instanceof Gondola) return gondolaView(m, color, ground);
  if (m instanceof Duck) return duckView(m, color);
  if (m instanceof Jack) return jackView(m, color, ground);
  return wheelView(m as Wheel, color, ground);
}
