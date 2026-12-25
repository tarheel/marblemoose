import * as THREE from 'three';
import type { Run } from './core/run';
import { layTracks, Loop, type Line } from './core/rails';
import { SIGHT_OF, SIGHT, SIGHT_LEN, XING_TIME, passesOf, shut, short, signalClear, type Pass, type Span, type SightKind } from './core/railSights';
import { overlaps } from './core/railSights';
import { cow as toyCow, sphere as ballOf, mat as matte, box as boxOf, free as freeAll } from './secretKit';
import { plastic, paint, steel, wood, roundedBox, post, lathe, ball, merged, kept, part, type Piece } from './looks';

/*
 * Railway sights drawn (see core/railSights.ts): crossings with barriers, old wooden gates or a wigwag, each with a toy car
 * that waits its turn; semaphore signals; a water tower; a truss bridge. Built with the line (rails3d.ts buildRails) and
 * moved by the line's trains (rails3d.ts trainsView), which call `animateSights` with where each train is round the loop.
 * Each sight is built in a frame centered on its piece's middle: +X along the line, +Z to its right, Y 0 at the rails' tops.
 * Every shape is kept (made once, shared by all), and lamps light by swapping between two shared materials.
 */

/** Where trains are, for one line: from rails3d's trainsView. Null while the line has no trains. */
type Animate = (trains: Span[], L: number, clock: number) => void;
const animators = new Map<number, Animate[]>();

/** Sounds the sights make; main.ts plugs the game's sound in. */
export const sightSound: {
  bell: (() => void) | null; troll?: (() => void) | null; found?: ((id: string) => void) | null;
  /** The toys' secrets (src/secrets3d.ts): sounds, and a running count kept with the finds. */
  chirp?: () => void; steam?: () => void; honk?: () => void; iceCream?: () => void; moo?: () => void; count?: (key: string) => number;
} = { bell: null };

/** Called by a line's trains each frame: moves that line's sights. `from` is the line's first station. */
export function animateSights(from: number, trains: Span[], L: number, clock: number) {
  for (const a of animators.get(from) ?? []) a(trains, L, clock);
}

const glow = (color: number, on: boolean) => {
  const m = new THREE.MeshStandardMaterial({ color: on ? color : new THREE.Color(color).multiplyScalar(0.35).getHex(), emissive: on ? color : 0x000000, emissiveIntensity: on ? 1.6 : 0, roughness: 0.3 });
  m.userData.keep = true; return m;
};
const RED_ON = glow(0xff2a1a, true), RED_OFF = glow(0xff2a1a, false), GREEN_ON = glow(0x2aff6a, true);
const ASPHALT_MAT = new THREE.MeshStandardMaterial({ color: 0x45484f, roughness: 0.92 }); ASPHALT_MAT.userData.keep = true;
const WATER = new THREE.MeshStandardMaterial({ color: 0x7cc4ff, transparent: true, opacity: 0.6, roughness: 0.1 }); WATER.userData.keep = true;

const WHITE = 0xf6f3ea, RED = 0xd23a2c, INK = 0x24262c, LINE_PAINT = 0xf2efe4, PIER = 0xece5d3, PIER_CAP = 0x3a8a50;
const CAR_COLORS = [0xf2c230, 0x2f74c8, 0xd23a2c, 0x3a9a5a, 0xf08a24, 0x8a4fc8];
const ACROSS: [number, number, number] = [Math.PI / 2, 0, 0];      // a post (cylinder) turned to lie along Z

/** A thin bar from a to b (any direction), as a merged part. */
function bar(a: THREE.Vector3, b: THREE.Vector3, t: number, d = t): Piece {
  const len = a.distanceTo(b), mid = a.clone().add(b).multiplyScalar(0.5), dir = b.clone().sub(a).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir), e = new THREE.Euler().setFromQuaternion(q);
  return { geo: kept(`sight-bar:${t}:${d}`, () => new THREE.BoxGeometry(1, t, d)), at: [mid.x, mid.y, mid.z], turn: [e.x, e.y, e.z], size: [len, 1, 1] };
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Builds the sights on one line into `group`, and registers their movement with the line's trains. */
export function buildSights(run: Run, line: Line, group: THREE.Group, ground: (x: number, z: number) => number, has: (piece: number) => boolean = () => true, moves = true) {
  const list: Animate[] = [];
  if (moves) animators.set(line.from, list);          // (a copy to topple stands still)
  const c = line.center, seen = new Set<number>();
  const closed = line.to >= 0, track = closed ? layTracks(line).tracks[0] : null, loop = track ? new Loop(track.pts) : null;
  for (const pc of line.piece) {
    if (seen.has(pc) || !has(pc)) continue;
    seen.add(pc);
    const kind = SIGHT_OF[run.placements[pc]?.geom.def.id ?? ''];
    if (!kind) continue;
    let i0 = -1, i1 = -1;
    line.piece.forEach((p, i) => { if (p === pc) { if (i0 < 0) i0 = i; i1 = i; } });
    const ax = c[3 * i0], az = c[3 * i0 + 2], bx = c[3 * i1], bz = c[3 * i1 + 2];
    const yaw = Math.atan2(bz - az, bx - ax), tx = Math.cos(yaw), tz = Math.sin(yaw);
    const g = new THREE.Group();
    g.position.set((ax + bx) / 2, (c[3 * i0 + 1] + c[3 * i1 + 1]) / 2, (az + bz) / 2);
    g.rotation.y = -yaw;
    group.add(g);
    // The ground under a point of the sight, in the sight's own frame: how far below its rails.
    const below = (x: number, z: number) => g.position.y - ground(g.position.x + x * tx - z * tz, g.position.z + x * tz + z * tx);
    const passes: Pass[] = track && loop ? passesOf(track.piece, loop.cum, i => (track.pts[3 * i] - g.position.x) * -tz + (track.pts[3 * i + 2] - g.position.z) * tx > 0, pc) : [];
    const make = BUILD[kind](g, below, pc);
    if (make) list.push((trains, L, clock) => make(trains, passes, L, clock));
  }
}

type Move = (trains: Span[], passes: Pass[], L: number, clock: number) => void;
type Below = (x: number, z: number) => number;
const BUILD: Record<SightKind, (g: THREE.Group, below: Below, seed: number) => Move | null> = {
  xing: (g, below, seed) => barriers(g, below, seed),
  gates: (g, below, seed) => oldGates(g, below, seed),
  wigwag: (g, below, seed) => wigwag(g, below, seed),
  signal: g => signals(g),
  tower: (g, below) => tower(g, below),
  bridge: g => { bridge(g); return troll(g); },
};

/** A cream pier with green ends (as the railway's) from `top` down to the ground, if there is a gap. */
function stand(g: THREE.Group, below: Below, x: number, z: number, top: number, w = 0.32) {
  const h = below(x, z) + top;
  if (h < 0.25) return;
  const p = part(kept(`sight-pier:${w}`, () => new THREE.BoxGeometry(w, 1, w)), plastic(PIER)); p.scale.y = h; p.position.set(x, top - h / 2, z); g.add(p);
  for (const y of [top - 0.05, top - h + 0.05]) { const cap = part(roundedBox(w + 0.1, 0.09, w + 0.1, 0.03, 1), plastic(PIER_CAP)); cap.position.set(x, y, z); g.add(cap); }
}

/** A road across the line, `half` wide each way along it, out to `end` either side, with a crossing deck between the rails. */
function road(g: THREE.Group, below: Below, half: number, end: number) {
  const w = 2 * half, key = `sight-road:${half}:${end}`;
  // The deck over the ties, so only the rails' tops show; and the road itself on each side, with a dashed middle and edge lines.
  g.add(part(merged(key, () => [
    { geo: roundedBox(w, 0.085, 3.1, 0.02, 1), at: [0, -0.0725, 0] },
    ...[-1, 1].map((s): Piece => ({ geo: roundedBox(w, 0.24, end - 1.5, 0.06, 2), at: [0, -0.15, s * (1.5 + end) / 2] })),
  ]), ASPHALT_MAT));
  g.add(part(merged(key + ':paint', () => {
    const out: Piece[] = [];
    for (const s of [-1, 1]) {
      for (let z = 1.75; z < end - 0.2; z += 0.5) out.push({ geo: roundedBox(0.06, 0.01, 0.26, 0.004, 1), at: [0, -0.026, s * z] });
      for (const x of [-1, 1]) out.push({ geo: roundedBox(0.05, 0.01, end - 1.65, 0.004, 1), at: [x * (half - 0.1), -0.026, s * (1.55 + end) / 2] });
      out.push({ geo: roundedBox(w - 0.3, 0.01, 0.08, 0.004, 1), at: [0, -0.026, s * 1.62] });      // the stop lines
    }
    return out;
  }), plastic(LINE_PAINT)));
  for (const s of [-1, 1]) for (const x of [-half + 0.25, half - 0.25]) stand(g, below, x, s * (end - 0.45), -0.27);
}

/** A toy car: body, glass and wheels, its +X forward, standing on the road. */
function car(color: number): THREE.Group {
  const c = new THREE.Group();
  c.add(part(merged('sight-car-body', () => [
    { geo: roundedBox(0.74, 0.19, 0.4, 0.07, 2), at: [0, 0.18, 0] },
    { geo: roundedBox(0.4, 0.2, 0.36, 0.08, 2), at: [-0.05, 0.34, 0] },
  ]), plastic(color)));
  c.add(part(merged('sight-car-glass', () => [
    { geo: roundedBox(0.03, 0.13, 0.3, 0.012, 1), at: [0.15, 0.35, 0], turn: [0, 0, -0.35] },
    ...[-1, 1].map((z): Piece => ({ geo: roundedBox(0.3, 0.11, 0.02, 0.01, 1), at: [-0.06, 0.36, z * 0.18] })),
  ]), plastic(0xa9dcf5)));
  c.add(part(merged('sight-car-wheels', () => [0.23, -0.23].flatMap(x => [-1, 1].map((z): Piece => ({ geo: post(0.085, 0.07, 16), at: [x, 0.085, z * 0.19], turn: ACROSS })))), paint(INK)));
  c.add(part(merged('sight-car-lamps', () => [-1, 1].map((z): Piece => ({ geo: ball(0.035, 8), at: [0.36, 0.2, z * 0.12] }))), plastic(0xfff3c4)));
  return c;
}

/**
 * A car that drives over a crossing and back, waiting at the stop line while `go` says no: drives to the road's end, parks a
 * moment, turns round and comes back. Returns its step.
 */
function driver(g: THREE.Group, half: number, end: number, stop: number, seed: number) {
  const body = car(CAR_COLORS[seed % CAR_COLORS.length]); g.add(body);
  const lane = Math.min(0.42, half * 0.45), far = end - 0.45, S = XING_TIME.carSpeed;
  let z = far * (seed % 2 ? 1 : -1), dir = Math.sign(z), phase: 'drive' | 'wait' | 'park' | 'turn' = 'park', t = 1 + (seed % 3), last = -1;
  const place = (turned = 0) => {
    // Driving on the right: heading +Z the right is -X. Turning, it swings across from one lane to the other.
    const x0 = -dir * lane, x = turned ? x0 + (dir * lane * 2) * (0.5 - 0.5 * Math.cos(Math.PI * turned)) : x0;
    body.position.set(x, 0, z);
    body.rotation.y = -Math.atan2(dir, 0) + Math.PI * turned;
  };
  place();
  // The toys' secrets: a car kept waiting sometimes (1 in 100) honks as it sets off; every 100th trip over a crossing is an ice cream truck.
  let cone: THREE.Group | null = null;
  return (go: boolean, clock: number) => {
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, clock - last)); last = clock;
    if (phase === 'park') {
      t -= dt;
      if (t <= 0) {
        phase = 'turn'; t = 0;
        if (cone) { body.remove(cone); freeAll(cone); cone = null; }
        const n = sightSound.count?.('xing-cars') ?? 0;
        if (n > 0 && n % 100 === 0) {
          cone = new THREE.Group();
          const c = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 12), matte(0xd9a35b)); c.rotation.x = Math.PI; c.position.y = 0.62; cone.add(c);
          cone.add(ballOf(0.17, matte(0xff9ec4), 0, 0.88, 0), ballOf(0.13, matte(0xfff3d6), 0, 1.05, 0), ballOf(0.04, matte(0xd4261c), 0, 1.2, 0));
          body.add(cone); sightSound.iceCream?.(); sightSound.found?.('xing-icecream');
        }
      }
      place(); return;
    }
    if (phase === 'turn') { t += dt / 1.1; if (t >= 1) { dir = -dir; phase = 'drive'; place(); } else place(t); return; }
    const before = dir * z < -stop + 0.01;                           // still short of its stop line
    if (phase === 'wait') { if (go) { phase = 'drive'; if (Math.random() < 0.01) sightSound.honk?.(); } else return; }
    const next = z + dir * S * dt;
    if (before && dir * next >= -stop && !go) { z = -dir * stop; phase = 'wait'; place(); return; }
    z = next;
    if (dir * z >= far) { z = dir * far; phase = 'park'; t = 1.5 + ((seed * 7 + Math.floor(clock)) % 5) * 0.6; }
    place();
  };
}

/** Shared by the three crossings: shut or open, and whether a car may set off over it now (no train for `carSafe`). */
function crossingState(warn: number, clear: number, carSafe: number) {
  return (trains: Span[], passes: Pass[], L: number) => ({ shut: shut(trains, passes, L, warn, clear), carGo: !shut(trains, passes, L, carSafe, clear + 0.5) });
}

/** Moves a value toward a goal at a fixed rate a second. */
const toward = (v: number, goal: number, rate: number, dt: number) => (v < goal ? Math.min(goal, v + rate * dt) : Math.max(goal, v - rate * dt));

/** Crossing lights: two red lamps either side of a mast, each lamp a lens on both faces. Returns the two lens meshes. */
function lampPair(g: THREE.Group, x: number, y: number, z: number): [THREE.Mesh, THREE.Mesh] {
  g.add(part(merged('sight-lamp-pair', () => [
    { geo: roundedBox(0.62, 0.06, 0.06, 0.02, 1), at: [0, 0, 0] },
    ...[-1, 1].map((s): Piece => ({ geo: post(0.11, 0.1, 20), at: [s * 0.24, 0, 0], turn: ACROSS })),
    ...[-1, 1].flatMap(s => [-1, 1].map((f): Piece => ({ geo: lathe([[0.115, 0], [0.125, 0.06]], 16), at: [s * 0.24, 0, f * 0.05], turn: [f * Math.PI / 2, 0, 0] }))),   // hoods, open in front
  ]), paint(INK)).translateX(x).translateY(y).translateZ(z));
  const lens = (s: number) => { const m = part(merged('sight-lens', () => [-1, 1].map((f): Piece => ({ geo: post(0.08, 0.02, 18), at: [0, 0, f * 0.055], turn: ACROSS }))), RED_OFF); m.castShadow = false; m.position.set(x + s * 0.24, y, z); g.add(m); return m; };
  return [lens(-1), lens(1)];
}

/** A crossbuck: two white boards with red edges in an X, facing along Z. */
function crossbuck(g: THREE.Group, x: number, y: number, z: number) {
  g.add(part(merged('sight-buck-red', () => [-1, 1].map((s): Piece => ({ geo: roundedBox(0.92, 0.17, 0.03, 0.02, 1), at: [0, 0, 0], turn: [0, 0, s * Math.PI / 4] }))), plastic(RED)).translateX(x).translateY(y).translateZ(z));
  g.add(part(merged('sight-buck-white', () => [-1, 1].map((s): Piece => ({ geo: roundedBox(0.84, 0.11, 0.05, 0.015, 1), at: [0, 0, 0], turn: [0, 0, s * Math.PI / 4] }))), plastic(WHITE)).translateX(x).translateY(y).translateZ(z));
}

/** A mast: a gray steel pole on a footing, `high` tall. */
function mast(g: THREE.Group, below: Below, x: number, z: number, high: number) {
  g.add(part(kept(`sight-mast:${high}`, () => new THREE.CylinderGeometry(0.055, 0.065, high, 14).translate(0, high / 2 - 0.3, 0)), steel(0xb9bec6)).translateX(x).translateZ(z));
  g.add(part(roundedBox(0.34, 0.12, 0.34, 0.04, 1), paint(0x8d8f93)).translateX(x).translateY(-0.24).translateZ(z));
  stand(g, below, x, z, -0.3);
}

/** Barriers and lights: a striped boom on each of two masts, lights that flash in turn, a bell; a car waits its turn. */
function barriers(g: THREE.Group, below: Below, seed: number): Move {
  const S = SIGHT.xing, T = XING_TIME;
  road(g, below, S.half, S.end);
  const booms: THREE.Group[] = [], lenses: THREE.Mesh[][] = [];
  for (const s of [1, -1]) {
    const x = -s * S.mast, z = s * S.side;
    mast(g, below, x, z, 2.35);
    crossbuck(g, x, 1.68, z);
    lenses.push(lampPair(g, x, 1.2, z));
    // The boom: a pivot on the mast's road side, striped red and white, a weight behind; it lies across the road when down.
    const holder = new THREE.Group(); holder.position.set(x, S.pivot, z - s * 0.13); holder.rotation.y = s > 0 ? 0 : Math.PI; g.add(holder);
    holder.add(part(roundedBox(0.2, 0.2, 0.1, 0.03, 1), paint(INK)));
    const boom = new THREE.Group(); holder.add(boom); booms.push(boom);
    const n = Math.round(S.boom / 0.25);
    boom.add(part(merged('sight-boom-red', () => Array.from({ length: Math.ceil(n / 2) }, (_, k): Piece => ({ geo: roundedBox(0.25, 0.075, 0.05, 0.015, 1), at: [0.18 + 0.25 * 2 * k, 0, -0.07] }))), plastic(RED)));
    boom.add(part(merged('sight-boom-white', () => Array.from({ length: Math.floor(n / 2) }, (_, k): Piece => ({ geo: roundedBox(0.25, 0.075, 0.05, 0.015, 1), at: [0.18 + 0.25 * (2 * k + 1), 0, -0.07] }))), plastic(WHITE)));
    boom.add(part(merged('sight-boom-weight', () => [{ geo: roundedBox(0.26, 0.16, 0.08, 0.03, 1), at: [-0.2, 0, -0.07] }, { geo: roundedBox(0.4, 0.04, 0.04, 0.01, 1), at: [0, 0, -0.07] }]), paint(INK)));
  }
  const state = crossingState(T.warn, T.clear, T.carSafe), drive = driver(g, S.half, S.end, S.stop, seed);
  let down = 0, since = -1, last = -1, first = true;
  const up = Math.PI / 2 - 0.08;
  booms.forEach(b => { b.rotation.z = up; });
  return (trains, passes, L, clock) => {
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, clock - last)); last = clock;
    const st = state(trains, passes, L);
    if (st.shut && since < 0) { since = 0; sightSound.bell?.(); } else if (!st.shut) since = -1; else since += dt;
    // Barriers start down a moment after the lights, and rise as soon as the train has gone.
    down = first ? (st.shut ? 1 : 0) : toward(down, st.shut && since >= T.delay ? 1 : 0, 1 / T.move, dt);
    first = false;
    const e = down * down * (3 - 2 * down);
    for (const b of booms) b.rotation.z = up * (1 - e);
    const flash = Math.floor(clock * 2.4) % 2;
    for (const pair of lenses) pair.forEach((m, k) => { m.material = st.shut && flash === k ? RED_ON : RED_OFF; });
    drive(st.carGo && !st.shut && down === 0, clock);
  };
}

/**
 * Old crossing gates: four white wooden gates, one at each corner of a wide road, worked from a keeper's hut. While no train is
 * near they shut the railway off (meeting in its middle); when one comes they swing slowly round to shut the road.
 */
function oldGates(g: THREE.Group, below: Below, seed: number): Move {
  const S = SIGHT.gates, T = XING_TIME, L0 = S.gate;
  road(g, below, S.half, S.end);
  const gates: { obj: THREE.Group; open: number; shut: number }[] = [];
  for (const su of [-1, 1]) for (const sv of [-1, 1]) {
    const x = su * S.half, z = sv * S.side;
    // The hinge post, white with a black cap, and a lamp on the gate's top.
    g.add(part(merged('sight-gatepost', () => [{ geo: roundedBox(0.16, 1.3, 0.16, 0.03, 1), at: [0, 0.4, 0] }]), plastic(WHITE)).translateX(x).translateZ(z));
    g.add(part(merged('sight-gatepost-cap', () => [{ geo: lathe([[0.11, 0], [0.11, 0.05], [0.05, 0.14], [0, 0.16]], 12), at: [0, 1.05, 0] }]), paint(INK)).translateX(x).translateZ(z));
    stand(g, below, x, z, -0.27, 0.26);
    const obj = new THREE.Group(); obj.position.set(x, 0, z); g.add(obj);
    obj.add(part(merged('sight-gate-white', () => [
      ...[0.3, 0.62, 0.95].map((y): Piece => ({ geo: roundedBox(L0 - 0.1, y === 0.95 ? 0.08 : 0.06, 0.05, 0.02, 1), at: [(L0 + 0.1) / 2, y, 0] })),
      ...[0.1, L0 / 2, L0 - 0.04].map((x): Piece => ({ geo: roundedBox(0.06, 0.72, 0.05, 0.02, 1), at: [x, 0.63, 0] })),
      bar(V(0.12, 0.3, 0), V(L0 / 2, 0.95, 0), 0.05),
      ...Array.from({ length: 7 }, (_, k): Piece => ({ geo: roundedBox(0.03, 0.62, 0.03, 0.01, 1), at: [0.1 + ((k + 1) * (L0 - 0.14)) / 8, 0.63, 0] })),   // the palings
    ]), plastic(WHITE)));
    obj.add(part(merged('sight-gate-disc', () => [{ geo: post(0.2, 0.07, 24), at: [L0 / 2, 0.62, 0], turn: ACROSS }]), plastic(RED)));
    const lamp = part(ball(0.06, 10), RED_ON); lamp.position.set(L0 / 2, 1.06, 0); lamp.castShadow = false; obj.add(lamp);
    // Turned to point to the line's middle (road open) or across the road (road shut), the short way round.
    const open = Math.atan2(-sv, 0), shutA = Math.atan2(0, -su);
    let d = shutA - open; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    gates.push({ obj, open: -open, shut: -(open + d) });
  }
  // The keeper's hut: brick, a pitched roof, a door onto the road and a window toward the line.
  const H = S.hut, hut = new THREE.Group(); hut.position.set(H.u, -0.27, H.v); g.add(hut);
  hut.add(part(roundedBox(H.w, 0.85, H.d, 0.05, 2), plastic(0xb04a38)).translateY(0.425));
  hut.add(part(merged('sight-hut-trim', () => [
    { geo: roundedBox(H.w + 0.06, 0.08, H.d + 0.06, 0.03, 1), at: [0, 0.86, 0] },
    { geo: roundedBox(0.36, 0.3, 0.03, 0.02, 1), at: [0, 0.5, H.d / 2 + 0.01] },
    { geo: roundedBox(0.03, 0.3, 0.32, 0.02, 1), at: [H.w / 2 + 0.01, 0.5, 0] },
  ]), plastic(0xfbf1d8)));
  hut.add(part(merged('sight-hut-glass', () => [
    { geo: roundedBox(0.28, 0.22, 0.03, 0.01, 1), at: [0, 0.5, H.d / 2 + 0.02] },
    { geo: roundedBox(0.03, 0.22, 0.24, 0.01, 1), at: [H.w / 2 + 0.02, 0.5, 0] },
  ]), plastic(0xa9dcf5)));
  hut.add(part(roundedBox(0.04, 0.5, 0.3, 0.015, 1), plastic(0x3a8a50)).translateX(-H.w / 2 - 0.01).translateY(0.26));     // the door, onto the road
  const roof = new THREE.Shape(); roof.moveTo(-H.d / 2 - 0.15, 0); roof.lineTo(H.d / 2 + 0.15, 0); roof.lineTo(0, 0.45); roof.closePath();
  hut.add(part(kept('sight-hut-roof', () => { const r = new THREE.ExtrudeGeometry(roof, { depth: H.w + 0.24, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 }); r.translate(0, 0.9, -(H.w + 0.24) / 2); r.rotateY(Math.PI / 2); return r; }), plastic(0x3f5e9c)));
  hut.add(part(roundedBox(0.14, 0.34, 0.14, 0.03, 1), plastic(0xb04a38)).translateX(0.25).translateY(1.25).translateZ(-0.15));
  stand(g, below, H.u, H.v, -0.27, 0.6);
  const state = crossingState(T.gatesWarn, T.gatesClear, T.gatesCarSafe), drive = driver(g, S.half, S.end, S.stop, seed);
  // The toys' secrets: sometimes, while the gates are shut to the road, a cow or two waits there too.
  let cows: THREE.Group | null = null, cowT = 0;
  let swung = 0, last = -1, rang = false, first = true;
  const put = () => { const e = swung * swung * (3 - 2 * swung); for (const q of gates) q.obj.rotation.y = q.open + (q.shut - q.open) * e; };
  put();
  return (trains, passes, L, clock) => {
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, clock - last)); last = clock;
    const st = state(trains, passes, L);
    if (st.shut && !rang) {
      rang = true; sightSound.bell?.();
      if (!cows && Math.random() < 0.01) {
        cows = new THREE.Group(); const sd = Math.random() < 0.5 ? -1 : 1;
        for (let k = 0; k < (Math.random() < 0.5 ? 1 : 2); k++) { const c = toyCow(); c.scale.setScalar(0.55); c.position.set((k ? 0.5 : -0.45), -0.27, sd * (S.stop + 0.6 + k * 0.9)); c.rotation.y = sd > 0 ? Math.PI / 2 : -Math.PI / 2; cows.add(c); }
        cows.userData.sd = sd; g.add(cows); cowT = 0; sightSound.moo?.(); sightSound.found?.('gates-cows');
      }
    } else if (!st.shut) rang = false;
    if (cows) {
      // They wait, heads turning, while the gates are shut; once they open, they amble off down the road.
      cowT += dt;
      cows.children.forEach((c, k) => { c.rotation.z = 0.03 * Math.sin(cowT * 2 + k); });
      if (!st.shut && swung < 0.05) {
        const sd = cows.userData.sd as number;
        cows.children.forEach(c => { c.rotation.y = sd > 0 ? -Math.PI / 2 : Math.PI / 2; c.position.z += sd * dt * 0.6; });
        if (cows.children.every(c => Math.abs(c.position.z) > S.end - 0.2)) { g.remove(cows); freeAll(cows); cows = null; }
      }
    }
    // Built with a train near, they are already shut to the road: they never swing across a train.
    swung = first ? (st.shut ? 1 : 0) : toward(swung, st.shut ? 1 : 0, 1 / T.gatesMove, dt);
    first = false;
    put();
    drive(st.carGo && !st.shut && swung === 0, clock);
  };
}

/** A wigwag: a red-lamped disc that swings like a pendulum under an arm while a train is near, with a bell on top. */
function wigwag(g: THREE.Group, below: Below, seed: number): Move {
  const S = SIGHT.wigwag, T = XING_TIME;
  road(g, below, S.half, S.end);
  const discs: { obj: THREE.Group; lamp: THREE.Mesh }[] = [];
  for (const s of [1, -1]) {
    const x = -s * S.mast, z = s * S.side, top = 2.15;
    mast(g, below, x, z, top + 0.3);
    crossbuck(g, x, 1.1, z);
    // The arm out over the road edge, with the motor box at its end and a bell on the mast's top.
    const holder = new THREE.Group(); holder.position.set(x, top, z); holder.rotation.y = s > 0 ? 0 : Math.PI; g.add(holder);
    holder.add(part(merged('sight-wig-arm', () => [
      { geo: roundedBox(0.62, 0.07, 0.07, 0.02, 1), at: [0.28, 0, 0] },
      bar(V(0, -0.35, 0), V(0.4, -0.02, 0), 0.04),
      { geo: roundedBox(0.22, 0.2, 0.2, 0.04, 1), at: [0.55, -0.03, 0] },
    ]), paint(INK)));
    holder.add(part(merged('sight-wig-bell', () => [{ geo: lathe([[0, 0.2], [0.07, 0.19], [0.13, 0.1], [0.15, 0], [0.13, -0.01], [0, 0]], 18), at: [0, 0.08, 0] }]), steel(0xe0b85a)));
    const disc = new THREE.Group(); disc.position.set(0.55, -0.1, 0); holder.add(disc);
    disc.add(part(merged('sight-wig-rod', () => [{ geo: roundedBox(0.04, S.rod, 0.03, 0.01, 1), at: [0, -S.rod / 2, 0] }]), paint(INK)));
    disc.add(part(merged('sight-wig-disc-red', () => [{ geo: post(S.disc, 0.035, 28), at: [0, -S.rod - S.disc + 0.05, 0], turn: ACROSS }]), plastic(RED)));
    disc.add(part(merged('sight-wig-disc-white', () => [{ geo: post(S.disc - 0.06, 0.05, 28), at: [0, -S.rod - S.disc + 0.05, 0], turn: ACROSS }]), plastic(WHITE)));
    const lamp = part(merged('sight-wig-lamp', () => [-1, 1].map((f): Piece => ({ geo: post(0.07, 0.03, 16), at: [0, -S.rod - S.disc + 0.05, f * 0.035], turn: ACROSS }))), RED_OFF); lamp.castShadow = false; disc.add(lamp);
    discs.push({ obj: disc, lamp });
  }
  const state = crossingState(T.warn, T.clear, T.carSafe), drive = driver(g, S.half, S.end, S.stop, seed);
  let swing = 0, phase = 0, last = -1, rang = false;
  return (trains, passes, L, clock) => {
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, clock - last)); last = clock;
    const st = state(trains, passes, L);
    if (st.shut && !rang) { rang = true; sightSound.bell?.(); } else if (!st.shut) rang = false;
    // It swings up to full sweep while a train is near, and dies down after: a pendulum about 0.8 s a beat.
    swing = toward(swing, st.shut ? 1 : 0, st.shut ? 1.5 : 0.6, dt);
    phase += dt * Math.PI * 1.25;
    if (swing === 0) phase = 0;
    const a = 0.6 * swing * Math.sin(phase);
    for (const d of discs) { d.obj.rotation.z = a; d.lamp.material = st.shut ? RED_ON : RED_OFF; }
    drive(st.carGo && !st.shut && swing === 0, clock);
  };
}

/**
 * Semaphore signals, one on the right of each track where its trains come onto the piece: a red arm with a white stripe at
 * danger (level, a red lamp) that rises to clear (a green lamp) for an oncoming train, and drops back once its engine passes.
 */
function signals(g: THREE.Group): Move {
  const S = SIGHT.signal, half = SIGHT_LEN.signal / 2;
  const posts: { arm: THREE.Group; lamp: THREE.Mesh; out: boolean; up: number }[] = [];
  for (const out of [true, false]) {
    const x = out ? S.at - half : half - S.at, z = out ? S.side : -S.side;
    // Facing the oncoming train: out on the right-hand track, trains come from -X.
    const holder = new THREE.Group(); holder.position.set(x, 0, z); holder.rotation.y = out ? 0 : Math.PI; g.add(holder);
    holder.add(part(merged('sight-signal-post', () => [
      { geo: post(0.05, S.high, 12), at: [0, S.high / 2 - 0.3, 0] },
      { geo: ball(0.07, 12), at: [0, S.high - 0.24, 0] },
      ...[-1, 1].map((k): Piece => ({ geo: roundedBox(0.02, S.high - 0.6, 0.02, 0.006, 1), at: [0.12, (S.high - 0.6) / 2 - 0.2, k * 0.09] })),     // the ladder
      ...Array.from({ length: 9 }, (_, k): Piece => ({ geo: roundedBox(0.02, 0.02, 0.18, 0.006, 1), at: [0.12, -0.05 + k * 0.22, 0] })),
    ]), plastic(WHITE)));
    holder.add(part(merged('sight-signal-base', () => [
      { geo: roundedBox(0.3, 0.12, 0.3, 0.04, 1), at: [0, -0.24, 0] },
      { geo: roundedBox(0.14, 0.16, 0.14, 0.03, 1), at: [-0.04, S.high - 0.68, 0] },              // the lamp box
    ]), paint(INK)));
    const lamp = part(ball(0.045, 10), RED_ON); lamp.position.set(-0.115, S.high - 0.68, 0); lamp.castShadow = false; holder.add(lamp);
    const arm = new THREE.Group(); arm.position.set(-0.07, S.high - 0.45, 0); holder.add(arm);
    arm.add(part(merged('sight-signal-arm', () => [{ geo: roundedBox(0.03, 0.12, S.arm, 0.015, 1), at: [0, 0, S.arm / 2 + 0.03] }]), plastic(RED)));
    arm.add(part(merged('sight-signal-stripe', () => [{ geo: roundedBox(0.035, 0.124, 0.07, 0.01, 1), at: [0, 0, S.arm - 0.15] }]), plastic(WHITE)));
    arm.add(part(merged('sight-signal-spectacle', () => [{ geo: roundedBox(0.03, 0.2, 0.14, 0.02, 1), at: [0, -0.06, -0.06] }]), paint(INK)));
    posts.push({ arm, lamp, out, up: 0 });
  }
  // The toys' secrets: a bird likes to sit on the out signal's arm; it flies off when the arm goes up, and comes back later.
  const bird = new THREE.Group(), feathers = matte(0x5a7fc4);
  bird.add(ballOf(0.07, feathers, 0, 0, 0, 1.3, 1, 1), ballOf(0.05, feathers, 0.08, 0.05, 0), ballOf(0.04, matte(0xf28c38), -0.01, -0.01, 0, 1, 0.7, 0.9));
  bird.add(ballOf(0.015, matte(0x111111), 0.11, 0.07, 0.03), boxOf(0.03, 0.01, 0.04, matte(0xf2a33a), 0.13, 0.05, 0));
  const wings = [-1, 1].map(sd => { const w = boxOf(0.1, 0.01, 0.08, feathers, -0.02, 0.02, sd * 0.06); bird.add(w); return w; });
  const perch = posts.find(p => p.out)!;
  let perched = Math.random() < 0.01, away = 0, flight = -1;
  const sit = () => { perch.arm.add(bird); bird.position.set(0, 0.1, S.arm - 0.12); bird.rotation.set(0, -Math.PI / 2, 0); bird.scale.setScalar(1.4); bird.visible = true; };
  if (perched) sit(); else { bird.visible = false; perch.arm.add(bird); }
  let last = -1;
  return (trains, passes, L, clock) => {
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, clock - last)); last = clock;
    if (perched && perch.up > 0.25) { perched = false; flight = 0; sightSound.chirp?.(); sightSound.found?.('signal-bird'); }
    if (flight >= 0) {
      flight += dt; bird.position.y = 0.1 + flight * 1.5; bird.position.x = -flight * 1.2; wings.forEach((w, k) => { w.rotation.x = (k ? 1 : -1) * Math.sin(flight * 30) * 0.9; });
      if (flight > 2) { flight = -1; bird.visible = false; away = 25 + Math.random() * 30; }
    } else if (!perched && !bird.visible) { away -= dt; if (away <= 0 && perch.up < 0.05) { if (Math.random() < 0.01) { perched = true; sit(); } else away = 20; } }
    for (const p of posts) {
      const pass = passes.find(q => q.out === p.out);
      const clear = !!pass && signalClear(trains, pass.a + S.at, L);
      p.up = toward(p.up, clear ? 1 : 0, clear ? 1.2 : 2.5, dt);
      p.arm.rotation.x = -(Math.PI / 4) * p.up * p.up * (3 - 2 * p.up);
      p.lamp.material = p.up > 0.5 ? GREEN_ON : RED_ON;
    }
  };
}

/** A wooden water tower on the left; its spout swings down over each engine going by on the left-hand track, and pours. */
function tower(g: THREE.Group, below: Below): Move {
  const S = SIGHT.tower, top = S.legs + S.tank;
  const t = new THREE.Group(); t.position.set(0, -0.27, S.v); g.add(t);
  t.add(part(lathe([[0, 0], [S.r, 0], [S.r, S.tank], [0, S.tank]], 28), wood(0x9a6a40)).translateY(S.legs));
  t.add(part(merged('sight-tower-hoops', () => [0.15, 0.55, 0.95].map((y): Piece => ({ geo: post(S.r + 0.02, 0.05, 28), at: [0, S.legs + y, 0] }))), paint(INK)));
  t.add(part(lathe([[0, 0], [S.r + 0.12, 0], [S.r + 0.12, 0.02], [0.12, 0.47], [0, 0.5]], 28), plastic(0x3f5e9c)).translateY(top));
  t.add(part(merged('sight-tower-legs', () => {
    const out: Piece[] = [], k = S.r * 0.75;
    const feet = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => V(a * (k + 0.18), 0, b * (k + 0.18))), tops = feet.map(f => V(Math.sign(f.x) * k, S.legs, Math.sign(f.z) * k));
    for (let i = 0; i < 4; i++) {
      out.push(bar(feet[i], tops[i], 0.1));
      const j = (i + 1) % 4;
      out.push(bar(feet[i].clone().lerp(tops[i], 0.15), tops[j].clone().lerp(feet[j], 0.15), 0.04), bar(feet[j].clone().lerp(tops[j], 0.15), tops[i].clone().lerp(feet[i], 0.15), 0.04));
    }
    out.push({ geo: roundedBox(2 * k + 0.4, 0.08, 2 * k + 0.4, 0.03, 1), at: [0, S.legs - 0.04, 0] });
    return out;
  }), wood(0x6e4a2c)));
  stand(g, below, 0, S.v, -0.27, 0.9);
  // The spout: a pipe on a pivot at the tank's side toward the line, its far end turned down; stowed it points up.
  const pivot = new THREE.Group(); pivot.position.set(0, 1.95, S.pivot); g.add(pivot);
  pivot.add(part(merged('sight-spout', () => [
    { geo: post(0.07, S.spout, 14), at: [0, 0, S.spout / 2], turn: ACROSS },
    { geo: post(0.07, 0.25, 14), at: [0, -0.1, S.spout] },
    { geo: post(0.1, 0.14, 14), at: [0, 0, 0], turn: [0, 0, Math.PI / 2] },
  ]), paint(INK)));
  pivot.add(part(merged('sight-spout-chain', () => [bar(V(0, 0, S.spout - 0.05), V(0, 0.75, -0.15), 0.015)]), steel()));
  const pour = part(kept('sight-pour', () => new THREE.CylinderGeometry(0.05, 0.035, 0.75, 10).translate(0, -0.6, S.spout)), WATER); pour.castShadow = false; pour.visible = false; pivot.add(pour);
  // The toys' secrets: now and then the tank overfills and the spray makes a little rainbow over the line.
  const bow = new THREE.Group();
  [0xff3b30, 0xff9500, 0xffcc00, 0x34c759, 0x007aff, 0xaf52de].forEach((c, k) => { const r = new THREE.Mesh(new THREE.TorusGeometry(0.9 - k * 0.07, 0.035, 6, 32, Math.PI), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false })); bow.add(r); });
  bow.position.set(0, 0.6, S.pivot + S.spout - 0.3); bow.visible = false; g.add(bow);
  let pouring = false, bowT = -1;
  let down = 0, last = -1;
  const STOW = -1.2;
  pivot.rotation.x = STOW;
  return (trains, passes, L, clock) => {
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, clock - last)); last = clock;
    // On the left-hand track (trains heading -X), the tower is at the pass's middle.
    const pass = passes.find(p => !p.out), at = pass ? (pass.a + pass.b) / 2 : 0;
    let want = false, under = false;
    for (const tr of trains) {
      if (!pass) break;
      const ahead = short(tr, at, L), mid = (((tr.head - 0.65 - at) % L) + L) % L;
      if (ahead < 3.2 || mid < 0.9 || ahead > L - 1.4) want = true;
      if (mid < 0.45 || mid > L - 0.45) under = true;
    }
    down = toward(down, want ? 1 : 0, 1.4, dt);
    pivot.rotation.x = STOW * (1 - down * down * (3 - 2 * down));
    pour.visible = under && down > 0.95;
    if (pour.visible && !pouring && bowT < 0 && Math.random() < 0.01) { bowT = 0; sightSound.steam?.(); sightSound.found?.('tank-rainbow'); }
    pouring = pour.visible;
    if (bowT >= 0) {
      bowT += dt; bow.visible = true;
      const o = bowT < 0.5 ? bowT / 0.5 : bowT < 2.5 ? 1 : Math.max(0, 1 - (bowT - 2.5) / 0.8);
      bow.children.forEach(r => { ((r as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.75 * o; });
      if (bowT > 3.3) { bowT = -1; bow.visible = false; }
    }
  };
}

/** A steel truss either side of the line, with bracing overhead: the trains run through it. Nothing moves. */
function bridge(g: THREE.Group) {
  const S = SIGHT.bridge, half = SIGHT_LEN.bridge / 2, top = S.high, low = S.low, inset = 0.6, panels = 4;
  g.add(part(merged('sight-bridge', () => {
    const out: Piece[] = [];
    for (const s of [-1, 1]) {
      const z = s * S.side, xs = Array.from({ length: panels + 1 }, (_, k) => -half + inset + (k * (2 * (half - inset))) / panels);
      out.push(bar(V(-half, low, z), V(half, low, z), 0.14, 0.12));                                     // bottom chord
      out.push(bar(V(xs[0], top, z), V(xs[panels], top, z), 0.14, 0.16));                               // top chord
      out.push(bar(V(-half, low, z), V(xs[0], top, z), 0.13, 0.14), bar(V(half, low, z), V(xs[panels], top, z), 0.13, 0.14));   // end posts
      for (let k = 1; k < panels; k++) out.push(bar(V(xs[k], low, z), V(xs[k], top, z), 0.08, 0.1));    // verticals
      for (let k = 0; k < panels; k++) {
        const a = k < panels / 2 ? V(xs[k], top, z) : V(xs[k + 1], top, z), b = k < panels / 2 ? V(xs[k + 1], low, z) : V(xs[k], low, z);
        out.push(bar(a, b, 0.07, 0.08));                                                                 // diagonals, sloping down to the middle
      }
    }
    // Overhead: a strut across at each panel point and an X in each panel; a portal plate at each end.
    const xs = Array.from({ length: panels + 1 }, (_, k) => -half + inset + (k * (2 * (half - inset))) / panels);
    for (const x of xs) out.push(bar(V(x, top, -S.side), V(x, top, S.side), 0.08, 0.1));
    for (let k = 0; k < panels; k++) { out.push(bar(V(xs[k], top, -S.side), V(xs[k + 1], top, S.side), 0.04), bar(V(xs[k], top, S.side), V(xs[k + 1], top, -S.side), 0.04)); }
    for (const x of [xs[0], xs[panels]]) out.push({ geo: roundedBox(0.06, 0.32, 2 * S.side - 0.1, 0.02, 1), at: [x, top - 0.2, 0] });
    // The deck under the tracks, between the bottom chords.
    out.push({ geo: roundedBox(2 * half, 0.1, 2 * S.side, 0.02, 1), at: [0, -0.47, 0] });
    return out;
  }), paint(0xb8402e)));
  // Rivet-like bosses where the diagonals meet the chords, in a darker steel.
  g.add(part(merged('sight-bridge-plates', () => {
    const out: Piece[] = [];
    const xs = Array.from({ length: panels + 1 }, (_, k) => -half + inset + (k * (2 * (half - inset))) / panels);
    for (const s of [-1, 1]) for (const x of xs) for (const y of [top, low]) out.push({ geo: roundedBox(0.22, 0.22, 0.03, 0.02, 1), at: [x, y, s * (S.side + 0.07)] });
    return out;
  }), paint(0x7a2a20)));
}

/**
 * Toys with secrets (src/core/secrets.ts, 'bridge-troll'): a troll lives under the bridge. When a train starts across, one
 * time in 100, he peeks out from under the deck on one side, says "heh", and ducks back. Drawing only.
 */
function troll(g: THREE.Group): Move {
  const S = SIGHT.bridge, skin = new THREE.MeshStandardMaterial({ color: 0x7d9a6a, roughness: 0.85 }), dark = new THREE.MeshStandardMaterial({ color: 0x222018, roughness: 0.4 });
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }), hair = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 1 });
  const ball = (r: number, m: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m); b.position.set(x, y, z); b.scale.set(sx, sy, sz); return b; };
  const who = new THREE.Group(), head = new THREE.Group(); who.add(head);
  head.add(ball(0.38, skin, 0, 0, 0, 1, 0.9, 1));
  head.add(ball(0.13, skin, 0, -0.04, 0.38, 0.8, 0.8, 1.5));                                       // the big nose
  for (const x of [-1, 1]) {
    head.add(ball(0.08, white, x * 0.14, 0.12, 0.3)); head.add(ball(0.04, dark, x * 0.14, 0.12, 0.37));
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.3, 8), skin); ear.position.set(x * 0.4, 0.1, 0); ear.rotation.z = -x * 1.2; head.add(ear);
    who.add(ball(0.11, skin, x * 0.36, -0.12, -0.2, 1.2, 0.7, 1));                                 // hands on the deck's edge
  }
  for (let k = 0; k < 5; k++) head.add(ball(0.07, hair, (k - 2) * 0.06, 0.36, -0.02 + (k % 2) * 0.05, 1, 1.6, 1));
  const grin = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.025, 6, 12, Math.PI), dark); grin.position.set(0, -0.17, 0.32); grin.rotation.z = Math.PI; head.add(grin);
  who.visible = false; g.add(who);
  let side = 1, peek = -1, was = false, last = -1, said = false;
  return (trains, passes, L, clock) => {
    const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, clock - last)); last = clock;
    const on = trains.some(t => passes.some(p => overlaps(t, p.a, p.b, L)));
    if (on && !was && peek < 0 && Math.random() < 0.01) { peek = 0; side = Math.random() < 0.5 ? -1 : 1; said = false; }
    was = on;
    if (peek < 0) { who.visible = false; return; }
    peek += dt;
    const out = peek < 0.6 ? peek / 0.6 : peek < 2.6 ? 1 : Math.max(0, 1 - (peek - 2.6) / 0.5), e = out * out * (3 - 2 * out);
    who.visible = e > 0.01;
    // Up from under the deck's edge, facing out; his head turns to watch the train go by.
    who.position.set(0.3, -0.25 - 0.8 * (1 - e), side * (S.side + 0.3));
    who.rotation.y = side > 0 ? 0 : Math.PI;
    head.rotation.y = 0.5 * Math.sin(peek * 1.4);
    if (!said && peek > 0.7) { said = true; sightSound.troll?.(); sightSound.found?.('bridge-troll'); }
    if (peek > 3.1) peek = -1;
  };
}
