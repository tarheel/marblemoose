import * as THREE from 'three';
import { CANDY_PROPS, CANDY_TINTS, candyMaterial } from './candy3d';
import { unicornBody, unicornLeg, unicornWing, unicornMaterial, UNICORN } from './candyUnicorn3d';

/**
 * The realistic Candy's own sky objects (RealSkin.extras.add): a rainbow whose feet stand on the far land, and now and
 * then a winged unicorn flying across in front of the camera.
 *
 * The sky group is carried with the camera, but these belong to the world: each mesh sets its own world matrix just
 * before it is drawn (onBeforeRender, after three has worked out matrices and before it uses them), so the rainbow
 * stands at a fixed compass direction with its feet on the ground, and a unicorn flies a straight line through the
 * world while the camera moves. Per frame: a few matrix products, no allocation.
 */

const tmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3(), e: new THREE.Euler(), d: new THREE.Vector3() };

/** Where the rainbow stands: compass direction from the camera, distance (just past the fog's far end, so its feet melt into the far land), radius. */
const BOW = { dir: new THREE.Vector3(-0.6, 0, -0.8).normalize(), at: 620, r: 300, width: 48, sink: 25 };

function rainbow(): THREE.Mesh {
  const ring = new THREE.RingGeometry(BOW.r - BOW.width, BOW.r, 96, 6, 0, Math.PI);
  const pos = ring.getAttribute('position'), col = new Float32Array(pos.count * 3), c = new THREE.Color();
  const bands = [0xff6b6b, 0xffa94d, 0xffe066, 0x8ce99a, 0x74c0fc, 0xb197fc].map(h => new THREE.Color(h));
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i)), f = Math.min(0.999, Math.max(0, (BOW.r - r) / BOW.width)) * (bands.length - 1), k = Math.floor(f);
    c.copy(bands[k]).lerp(bands[Math.min(bands.length - 1, k + 1)], f - k);
    col[3 * i] = c.r; col[3 * i + 1] = c.g; col[3 * i + 2] = c.b;
  }
  ring.setAttribute('color', new THREE.BufferAttribute(col, 3));
  // Depth-tested (near ground and anything built hide it), written no depth, not fogged, drawn after the sky photo.
  const mesh = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.45, depthWrite: false, fog: false, side: THREE.DoubleSide }));
  mesh.renderOrder = 5; mesh.frustumCulled = false;
  const face = Math.atan2(BOW.dir.x, BOW.dir.z);
  mesh.onBeforeRender = (_r, _s, cam) => {
    const e = cam.position;
    tmp.p.set(e.x + BOW.dir.x * BOW.at, -BOW.sink, e.z + BOW.dir.z * BOW.at);
    tmp.q.setFromEuler(tmp.e.set(0, face, 0));
    mesh.matrixWorld.compose(tmp.p, tmp.q, tmp.s.set(1, 1, 1));
  };
  return mesh;
}

/** A flight: from `a` to `b` (world), starting at `t0` (s), lasting `secs`. */
interface Flight { a: THREE.Vector3; b: THREE.Vector3; t0: number; secs: number }

/** How often a unicorn flies past (seconds between flights), how long a flight takes, its size. */
const FLY = { every: [28, 50] as [number, number], secs: 13, scale: 1.6, ahead: 38, up: 7, span: 70 };

function unicorns(): THREE.Object3D[] {
  const mat = unicornMaterial(), wingMat = mat.clone(); wingMat.side = THREE.DoubleSide; wingMat.userData.keep = true;
  const body = new THREE.Mesh(unicornBody(), mat);
  const legs = UNICORN.legs.map(() => new THREE.Mesh(unicornLegGeo, mat));
  const wings = UNICORN.wings.map(() => new THREE.Mesh(unicornWingGeo, wingMat));
  const all = [body, ...legs, ...wings];
  for (const m of all) { m.frustumCulled = false; m.visible = true; }
  let flight: Flight | null = null, next = 6 + Math.random() * 10, frame = -1, shown = false;
  const base = new THREE.Matrix4(), local = new THREE.Matrix4(), hide = new THREE.Matrix4().makeScale(0, 0, 0);
  // Worked out once a frame (by whichever part is drawn first), then each part puts itself in place.
  const plan = (cam: THREE.Camera) => {
    const t = performance.now() / 1000, f = Math.floor(t * 120);
    if (f === frame) return;
    frame = f;
    if (debug.flyNow) { debug.flyNow = false; flight = null; next = 0; }
    if (!flight && t > next) {
      // A line across the view, some way ahead of the camera and above the ground it looks at.
      // Partway along the camera's line of sight to the ground, so it crosses the middle of the picture, in front of the run.
      cam.getWorldDirection(tmp.d);
      const toGround = tmp.d.y < -0.05 ? Math.min(400, cam.position.y / -tmp.d.y) : FLY.ahead * 2;
      const mid = cam.position.clone().addScaledVector(tmp.d, toGround * 0.6);
      mid.y = Math.max(mid.y, FLY.up);
      const flat = new THREE.Vector3(tmp.d.x, 0, tmp.d.z).normalize(), side = new THREE.Vector3(-flat.z, 0, flat.x), dir = Math.random() < 0.5 ? 1 : -1;
      const span = Math.max(FLY.span, toGround * 1.4);
      flight = { a: mid.clone().addScaledVector(side, -span / 2 * dir), b: mid.clone().addScaledVector(side, span / 2 * dir), t0: t, secs: FLY.secs };
      flight.a.y -= 2; flight.b.y += 3;
    }
    shown = false;
    if (flight) {
      const k = (t - flight.t0) / flight.secs;
      if (k >= 1) { flight = null; next = t + FLY.every[0] + Math.random() * (FLY.every[1] - FLY.every[0]); return; }
      shown = true;
      tmp.p.lerpVectors(flight.a, flight.b, k); tmp.p.y += Math.sin(t * 2.4) * 0.6;
      tmp.d.subVectors(flight.b, flight.a);
      tmp.q.setFromEuler(tmp.e.set(-Math.atan2(tmp.d.y, Math.hypot(tmp.d.x, tmp.d.z)) + Math.sin(t * 4.8) * 0.05, Math.atan2(tmp.d.x, tmp.d.z), 0, 'YXZ'));
      base.compose(tmp.p, tmp.q, tmp.s.setScalar(FLY.scale));
    }
  };
  const t = () => performance.now() / 1000;
  body.onBeforeRender = (_r, _s, cam) => { plan(cam); body.matrixWorld.copy(shown ? base : hide); };
  legs.forEach((leg, i) => {
    leg.onBeforeRender = (_r, _s, cam) => {
      plan(cam);
      if (!shown) { leg.matrixWorld.copy(hide); return; }
      // Galloping through the air: front legs tucked forward, back legs trailing, a slow paddle.
      const a = UNICORN.legs[i], front = a[2] > 0, swing = (front ? -0.9 : 0.7) + Math.sin(t() * 4.8 + (i % 2) * 0.6) * 0.25;
      local.compose(tmp.p.set(a[0], a[1], a[2]), tmp.q.setFromEuler(tmp.e.set(swing, 0, 0)), tmp.s.set(1, 1, 1));
      leg.matrixWorld.multiplyMatrices(base, local);
    };
  });
  wings.forEach((wing, i) => {
    wing.onBeforeRender = (_r, _s, cam) => {
      plan(cam);
      if (!shown) { wing.matrixWorld.copy(hide); return; }
      const a = UNICORN.wings[i], s = i === 0 ? 1 : -1, flap = Math.sin(t() * 4.8) * 0.75 + 0.25;
      local.compose(tmp.p.set(a[0], a[1], a[2]), tmp.q.setFromEuler(tmp.e.set(0, 0, s * flap)), tmp.s.set(s * 1.7, 1, 1.4));
      wing.matrixWorld.multiplyMatrices(base, local);
    };
  });
  return all;
}

/** For pictures and checks: `flyNow` true starts a flight on the next frame drawn. */
export const debug = { flyNow: false };

const unicornLegGeo = unicornLeg(), unicornWingGeo = unicornWing();

/**
 * Giant sweets all round the horizon, so the land feels heaped with candy as far as the eye can see: lollipops, canes,
 * bouquets and gumdrops 15 to 40 times their size, 240 to 480 from the middle, half lost in the pink haze. They stand
 * on no particular ground (the land out there is level, but at a different height on each map), so their feet are sunk
 * deep enough for every map. One draw per kind, no shadows.
 */
const GIANTS = { n: 64, near: 240, far: 480, sink: 55 };
function giants(atlas: THREE.Texture | null): THREE.Object3D[] {
  const kinds: [string, number, [number, number]][] = [['lollipop', 18, [22, 40]], ['cotton', 14, [20, 34]], ['cane', 16, [22, 38]], ['gumdrop', 16, [40, 80]]];
  let x = 11;
  const r = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; };
  const out: THREE.Object3D[] = [];
  for (const [kind, n, [s0, s1]] of kinds) {
    const mesh = new THREE.InstancedMesh(CANDY_PROPS[kind](), candyMaterial(kind, atlas), n);
    const tints = CANDY_TINTS[kind];
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, d = GIANTS.near + r() * (GIANTS.far - GIANTS.near), s = s0 + r() * (s1 - s0);
      tmp.m.compose(tmp.p.set(Math.cos(a) * d, -GIANTS.sink, Math.sin(a) * d), tmp.q.setFromEuler(tmp.e.set((r() - 0.5) * 0.15, r() * 6.28, (r() - 0.5) * 0.15)), tmp.s.setScalar(s));
      mesh.setMatrixAt(i, tmp.m);
      if (tints) mesh.setColorAt(i, new THREE.Color(tints[Math.floor(r() * tints.length)]));
    }
    mesh.frustumCulled = false;
    // Their places are in the world, not round the camera: undo the sky group's carrying.
    mesh.onBeforeRender = () => { mesh.matrixWorld.identity(); };
    out.push(mesh);
  }
  return out;
}

/** Everything Candy adds to the sky: the rainbow, giant sweets on the horizon and the flying unicorns. */
export function candySky(atlas: THREE.Texture | null): THREE.Object3D[] {
  return [rainbow(), ...giants(atlas), ...unicorns()];
}
