import * as THREE from 'three';
import { CANDY_PROPS, CANDY_TINTS, candyMaterial } from './candy3d';
import { unicornBody, unicornHead, unicornTail, unicornLeg, unicornWing, unicornMaterial, UNICORN } from './candyUnicorn3d';
import { planFlight, flightAt, newFlightPose, FLIGHT, type Flight, type FlightPose } from './candyFlight';

/**
 * The realistic Candy's own sky objects (RealSkin.extras.add): a rainbow whose feet stand on the far land, and now and
 * then a winged unicorn flying across in front of the camera.
 *
 * The sky group is carried with the camera, but these belong to the world: each mesh sets its own world matrix just
 * before it is drawn (onBeforeRender, after three has worked out matrices and before it uses them), so the rainbow
 * stands at a fixed compass direction with its feet on the ground, and a unicorn flies its curve through the
 * world while the camera moves (its flight: src/candyFlight.ts). Per frame: a few matrix products, no allocation.
 */

const tmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3(), e: new THREE.Euler(), d: new THREE.Vector3() };

/** Where the rainbow stands: compass direction from the camera, distance (just past the fog's far end, so its feet melt into the far land), radius. */
const BOW = { dir: new THREE.Vector3(-0.6, 0, -0.8).normalize(), at: 620, r: 300, width: 48, sink: 25 };

function rainbow(tick: (cam: THREE.Camera) => void): THREE.Mesh {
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
    tick(cam);
    const e = cam.position;
    tmp.p.set(e.x + BOW.dir.x * BOW.at, -BOW.sink, e.z + BOW.dir.z * BOW.at);
    tmp.q.setFromEuler(tmp.e.set(0, face, 0));
    mesh.matrixWorld.compose(tmp.p, tmp.q, tmp.s.set(1, 1, 1));
  };
  return mesh;
}

/**
 * The flying unicorns: now and then one flies across the view (src/candyFlight.ts plans the flight and works out its
 * pose; tested there). Parts: body, head (neck, head, horn, mane), tail, four legs, two wings, each its own mesh placed
 * just before it is drawn. Between flights every part is hidden (no draws): the rainbow, drawn every frame, keeps the
 * clock and starts the next flight (`tick`).
 */
function unicorns(): { objects: THREE.Object3D[]; tick: (cam: THREE.Camera) => void } {
  const mat = unicornMaterial(), wingMat = mat.clone(); wingMat.side = THREE.DoubleSide; wingMat.userData.keep = true;
  const body = new THREE.Mesh(unicornBody(false, false), mat), head = new THREE.Mesh(unicornHeadGeo, mat), tail = new THREE.Mesh(unicornTailGeo, mat);
  const legs = UNICORN.legs.map(() => new THREE.Mesh(unicornLegGeo, mat));
  const wings = UNICORN.wings.map(() => new THREE.Mesh(unicornWingGeo, wingMat));
  const all = [body, head, tail, ...legs, ...wings];
  for (const m of all) { m.frustumCulled = false; m.visible = false; }
  let flight: Flight | null = null, t0 = 0, next = 6 + Math.random() * 10, frame = -1, shown = false;
  const pose = newFlightPose(), base = new THREE.Matrix4(), local = new THREE.Matrix4(), hide = new THREE.Matrix4().makeScale(0, 0, 0);
  const rnd = () => Math.random(), look = { x: 0, y: 0 };
  // Worked out once a frame (by whichever is drawn first), then each part puts itself in place.
  const plan = (cam: THREE.Camera) => {
    const t = performance.now() / 1000, f = Math.floor(t * 120);
    if (f === frame) return;
    frame = f;
    if (debug.flyNow) { debug.flyNow = false; flight = null; next = 0; }
    if (!flight && t > next) {
      cam.getWorldDirection(tmp.d);
      const pc = cam as THREE.PerspectiveCamera;
      // (Where the line of sight shows: the view's camera is shifted up the picture, clear of the strip.)
      const P = cam.projectionMatrix.elements; look.x = -P[8]; look.y = -P[9];
      flight = planFlight(cam.position, tmp.d, THREE.MathUtils.degToRad(pc.fov ?? 50), pc.aspect ?? 1.5, rnd, look); t0 = t;
    }
    shown = false;
    if (flight) {
      const k = t - t0;
      if (k >= flight.secs) { flight = null; next = t + FLY.every[0] + Math.random() * (FLY.every[1] - FLY.every[0]); }
      else {
        shown = true;
        flightAt(flight, k, pose);
        tmp.p.set(pose.x, pose.y, pose.z);
        tmp.q.setFromEuler(tmp.e.set(pose.pitch, pose.yaw, pose.roll, 'YXZ'));
        base.compose(tmp.p, tmp.q, tmp.s.setScalar(Math.max(1e-4, pose.scale)));
      }
    }
    // Drawn from the next frame on while a flight is on; nothing drawn between flights.
    for (const m of all) m.visible = shown;
    debug.flying = shown; debug.pose = pose;
  };
  /** Puts part `m` at `at` in the body's frame, turned (x, y, z order) and scaled. */
  const place = (m: THREE.Mesh, at: readonly number[], rx: number, ry: number, rz: number, sx = 1, sy = 1, sz = 1) => {
    local.compose(tmp.p.set(at[0], at[1], at[2]), tmp.q.setFromEuler(tmp.e.set(rx, ry, rz, 'XYZ')), tmp.s.set(sx, sy, sz));
    m.matrixWorld.multiplyMatrices(base, local);
  };
  body.onBeforeRender = (_r, _s, cam) => { plan(cam); body.matrixWorld.copy(shown ? base : hide); };
  head.onBeforeRender = (_r, _s, cam) => { plan(cam); if (!shown) { head.matrixWorld.copy(hide); return; } place(head, UNICORN.head, pose.head, 0, 0); };
  tail.onBeforeRender = (_r, _s, cam) => { plan(cam); if (!shown) { tail.matrixWorld.copy(hide); return; } place(tail, UNICORN.tail, pose.tail, pose.tailSway, 0); };
  legs.forEach((leg, i) => {
    leg.onBeforeRender = (_r, _s, cam) => {
      plan(cam);
      if (!shown) { leg.matrixWorld.copy(hide); return; }
      // A flying gallop: front legs folded forward, hind legs trailing, swinging with the beat, the pairs a little apart.
      const a = UNICORN.legs[i], front = a[2] > 0, st = (i % 2 ? 1 : -1) * pose.legStagger;
      place(leg, a, (front ? pose.legFront : pose.legBack) + st, 0, 0);
    };
  });
  wings.forEach((wing, i) => {
    wing.onBeforeRender = (_r, _s, cam) => {
      plan(cam);
      if (!shown) { wing.matrixWorld.copy(hide); return; }
      // Up and down from the shoulder; on the upstroke folded in (shorter), swept back and feathered.
      const a = UNICORN.wings[i], s = i === 0 ? 1 : -1, fold = pose.fold;
      place(wing, a, pose.twist, s * FLIGHT.sweep * fold, s * pose.wing, s * 1.7 * (1 - FLIGHT.fold * fold), 1, 1.4 * (1 - 0.15 * fold));
    };
  });
  return { objects: all, tick: plan };
}

/** For pictures and checks: `flyNow` true starts a flight on the next frame drawn; `flying` and `pose` say where it is. */
export const debug: { flyNow: boolean; flying: boolean; pose: FlightPose | null } = { flyNow: false, flying: false, pose: null };

/** How often a unicorn flies past (seconds between flights). */
const FLY = { every: [28, 50] as [number, number] };

const unicornLegGeo = unicornLeg(), unicornWingGeo = unicornWing(), unicornHeadGeo = unicornHead(), unicornTailGeo = unicornTail();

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
  const fly = unicorns();
  return [rainbow(fly.tick), ...giants(atlas), ...fly.objects];
}
