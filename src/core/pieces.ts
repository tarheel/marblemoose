import { Turtle, RawPt } from './turtle';
import { STD_SLOPE, R, MR, WALL, LIFT_RISE, FLOW_RISE, FLOW_SETTLE, FLOW_NONE, FLOW_BRAKE, OPEN_MAX } from './constants';
import { sweep } from './sweep';
import { RAIL, HOPPER, STATION, halfWidth } from './rails';
import { COASTER, CHUTE, PLATFORM, stationLayout, endLayout } from './coaster';
import { SIGHT_OF, SIGHT_LEN, sightBlobs } from './railSights';
export { HOPPER };

/** A solid shape. `hidden` shapes are felt but not drawn (the view draws something nicer in their place). `bounce` makes a springy, slippery surface. */
/** `clear`: drawn as thin glass, whatever the piece's paint. `solid`: drawn opaque in its own color. */
export interface MeshData { verts: number[]; idx: number[]; color: number; hidden?: boolean; bounce?: boolean; slick?: boolean; kick?: boolean; clear?: boolean; solid?: boolean; decor?: boolean; water?: boolean }
export interface Vec { x: number; y: number; z: number }

/** A funnel-shaped bowl whose drain is closed by a plug. `c` is on the bowl's axis at rim height. */
interface Bowl { c: Vec; rimR: number; plugY: number; plugR: number }
/** A railway's loading gate at the end of the track (`gate`, the track heading `yaw` there), the funnel under it (middle of its rim `c`), and the track samples marbles queue on. */
export interface Loader { gate: Vec; yaw: number; c: Vec; rimR: number; queue: [number, number] }

/**
 * A feeder at the end of a stretch of track (see FEED). `wait` is where the middle of a marble
 * sits when it is over the trapdoor, `wall` is a point further on in the same direction (it
 * gives the heading), and `floorY` is the height of the floor.
 */
interface Feed { wait: Vec; wall: Vec; floorY: number }

/** A pen with a gate across its front: the floor's middle at the gate, how far back the pen reaches, half its width. */
export interface Hold { gate: Vec; back: number; halfWide: number }

/**
 * The moving part of a mechanism piece, in the piece's own coordinates.
 * `out` is the sample where the track picks up again after the mechanism.
 */
export type MachineSpec =
  | ({ kind: 'toilet'; out: number } & Bowl)
  /** The race start's gate across its pen, where racers line up (`spots`, in the order of RACERS). */
  | { kind: 'gate'; gate: Vec; halfWide: number; spots: Vec[]; pen: { x0: number; x1: number; halfWide: number }; out: number }
  /** A lazy Susan: a turntable (middle `c`, pocket floors at `c.y`) that turns an eighth at a time. A feeder drops each marble into the pocket under it; half a turn later the marble rolls out through a gap in the fence. */
  | ({ kind: 'susan'; c: Vec; out: number } & Feed)
  /**
   * A bullfrog: its lower jaw is a box marbles drop into (the floor's top at `c.y`, the mouth's lip toward the incoming
   * track). With a mouthful it hops round to face the other way, drops its jaw to spit them onto a tray, and hops back.
   * `gate` is on the track just before its end: a barrier there holds the queue while the frog is busy.
   */
  | { kind: 'frog'; c: Vec; gate: Vec; out: number }
  /** A volcano: `c` is the middle of the crater's floor. */
  | { kind: 'volcano'; c: Vec; out: number }
  /** The wishing well's water: `c` the middle of its surface (radius `r`), `hole` the middle of the funnel's hole. Only a force on the marbles in it. */
  | { kind: 'well'; c: Vec; hole: Vec; r: number; out: number }
  /**
   * A black hole and its white hole: `c` is the middle of the black hole's drain, where it opens under the funnel; marbles that
   * fall through wait in the closed chamber below it (its floor `deep` under `c`). One at a time, each is taken from the chamber
   * and put down at `exit`, in the white hole, rolling gently toward `ahead`. The one piece allowed to move a marble (agreed).
   */
  | { kind: 'hole'; c: Vec; deep: number; exit: Vec; ahead: Vec; out: number }
  /** A trebuchet: a feeder drops each marble into the cup of an arm on an axle at `pivot` (along the track); it throws it into the funnel whose rim's middle is `funnel`. */
  | ({ kind: 'trebuchet'; pivot: Vec; funnel: Vec; gate: Vec; out: number } & Feed)
  /** A rocket: a feeder drops each marble into its cargo bay (`pad` is the bay floor's middle, on the pad); it flies up `rise` and lets the marble out at the top. */
  | ({ kind: 'rocket'; pad: Vec; rise: number; out: number } & Feed)
  /** A claw crane: a feeder drops each marble into a pit, where it settles on the rim of a hole (`hole`); the claw lifts it out and drops it into the funnel `prize` (its throat's top); `top` is the claw head's height while it carries a marble. */
  | ({ kind: 'claw'; hole: Vec; prize: Vec; top: number; out: number } & Feed)
  /** A jack-in-the-box: `hat` is the middle of the top of the hat's floor at rest (it moves up a line leaning JACK.lean forward); `gate` is on the track in, before its end. */
  | { kind: 'jack'; hat: Vec; gate: Vec; tray: [Vec, Vec]; out: number }
  /** The pile-up gate: holds everyone in a covered pen until the whole field has caught up. */
  | ({ kind: 'pileup'; out: number } & Hold)
  /**
   * Dominoes: the same pen, but a row of dominoes on a deck above it works the gate. A marble coming in swings a flap
   * (`hinge` is the middle of its pivot), which tips the first domino; the last one knocks the gate open.
   * `tiles` stand on the deck (`y` is its top), each falling toward `a` (an angle in plan, from the piece's heading toward +Z).
   */
  | ({ kind: 'dominoes'; hinge: Vec; deck: Vec; tiles: (Vec & { a: number })[]; out: number } & Hold)
  /** Plinko's pegs (their feet). Still, unless a marble on the board (from `top`, `long` along, falling `fall` a unit) has stopped: then they slide side to side until it goes. */
  | { kind: 'pegs'; pegs: Vec[]; r: number; high: number; top: Vec; long: number; fall: number; halfWide: number; out: number }
  /** The pinball table (its bumpers, lanes and slingshots are part of the board; the machine works its flippers and lights). `o`: the middle of the board where its slope starts; `slope`: its drop per unit. Layout in PINBALL. */
  | { kind: 'pinball'; o: Vec; slope: number; out: number }
  /** A tornado round a rising spiral of tube: no moving parts (the air in the tube does the work), but it knows where it is, for the picture and the sound. */
  | { kind: 'tornado'; c: Vec; high: number; radius: number; out: number }
  /** A gumball machine: marbles wait on a spiral in a glass globe (`globe` is its middle and radius), and a feeder lets one go each time the hand turns the dial. */
  | ({ kind: 'gumball'; globe: Vec & { r: number }; out: number } & Feed)
  /**
   * A backyard trampoline: a feeder drops each marble onto the middle of a round mat (`mat` is the middle of its top, radius
   * `r`) inside a safety net `net` high. It bounces on the spot, then the mat springs it up and forward over the net into a basket.
   */
  | ({ kind: 'trampoline'; mat: Vec; r: number; net: number; out: number } & Feed)
  | ({ kind: 'drums'; pads: (Vec & { r: number; tilt: number; side: number })[]; out: number } & Feed)
  | ({ kind: 'wheel'; look: 'ferris' | 'hamster'; c: Vec; radius: number; seats: number; out: number } & Feed)
  /** A gondola (cable car): cabins on a cable loop (see gondolaPath; `o` is its origin, the bottom bullwheel's middle at the cabins' pivot height). A feeder drops a marble into each cabin at the bottom; at the top it tips into a tray. */
  | ({ kind: 'gondola'; o: Vec; out: number } & Feed)
  /** A rubber duck in a bath: a feeder drops marbles into the hollow in its back while it is docked (`dock`, the hollow's pivot), it paddles `reach` forward, wobbles them off into the bath, and paddles back. */
  | ({ kind: 'duck'; dock: Vec; reach: number; out: number } & Feed)
  /**
   * Trains going round a finished railway line. `loop` is its track (world coordinates), `stops` where on it
   * the two apexes are, `hopper` the first station's hopper. Made by the run, not by one piece.
   */
  | { kind: 'train'; loop: number[]; pieces: number[]; stops: number[]; loader: Loader; out: number }
  /**
   * The ridden coaster on one line: its track (`pts`, world coordinates, with FLAG_CHAIN/FLAG_LOOP per point), whether the
   * end station is built, the station's gate (the end of the marble track in, heading the piece's yaw) and chute, and the
   * marble track samples marbles queue on. Made by the run, not by one piece.
   */
  | { kind: 'coaster'; pts: number[]; pieces: number[]; flags: number[]; finished: boolean; gate: Vec; chute: Vec; queue: [number, number]; out: number };

/**
 * Room a piece takes up, for the no-overlap rule. A `thin` blob stands for a thin wall in the air (the volcano's clear screen):
 * it keeps other pieces' track out, but other pieces' room may reach it (their own walls keep their marbles off it).
 */
export interface Blob { x: number; y: number; z: number; r: number; thin?: boolean }
export interface FinishZone { x: number; y: number; z: number; r: number; rim: number }

export interface PieceDef {
  id: string;
  name: string;
  /**
   * 'station' starts a railway line. 'rail' pieces (the far station included) can only go on a line,
   * and only they can: while a line is unfinished, the strip shows nothing else.
   */
  role?: 'start' | 'finish' | 'station' | 'rail';
  /**
   * Which kind of line a 'station' starts or a 'rail' piece belongs to: a railway, or the ridden
   * rollercoaster. `ends` marks the piece that finishes a line (the far station, the end station).
   */
  line?: 'rail' | 'coaster';
  ends?: boolean;
  /**
   * Which tab of the piece menu it is under (see CATEGORIES). Give every new piece one. Left out, it falls back (catOf):
   * a station or rail piece goes under Trains or Coaster by its `line`, anything else under Toys.
   */
  cat?: Cat;
  /** Sample spacing, for pieces with bends too tight for the usual one. */
  ds?: number;
  /** Which way to draw the palette icon: looking down, or from the side. */
  icon: 'top' | 'side';
  /** A hand-drawn icon, for pieces whose centerline says little about them. */
  glyph?: string;
  machine?: MachineSpec['kind'];
  draw(t: Turtle): void;
  /** Adds fixed parts and room the centerline alone does not give. Returns the lowest point it built, if any. */
  build?(geom: PieceGeom, samples: RawPt[]): number | void;
}

/** The piece menu's tabs. Lifts carry marbles up (they leave higher than they came in); toys are the other machines. */
export type Cat = 'track' | 'thrills' | 'lifts' | 'toys' | 'trains' | 'coaster';
/** The tabs in order, with a name and a small line drawing (56 by 56, in the piece icons' style). */
export const CATEGORIES: { id: Cat; name: string; glyph: string }[] = [
  { id: 'track', name: 'Track', glyph: '<path class="line" d="M6 46h14c10 0 10-14 18-20s12-6 12-18"/><circle class="dot" cx="8" cy="46" r="5"/>' },
  { id: 'thrills', name: 'Thrills', glyph: '<path class="line" d="M4 48h18c12 0 16-10 16-20s-6-16-12-16-12 6-12 16 6 20 20 20h12"/><circle class="dot" cx="6" cy="48" r="5"/>' },
  { id: 'lifts', name: 'Lifts', glyph: '<path class="line" d="M28 50V10M14 24l14-14 14 14"/><circle class="dot" cx="28" cy="38" r="5"/>' },
  { id: 'toys', name: 'Toys', glyph: '<path class="line" d="M28 6l6 14 15 1-12 10 4 15-13-8-13 8 4-15L7 21l15-1z"/><circle class="dot" cx="28" cy="27" r="4"/>' },
  { id: 'trains', name: 'Trains', glyph: '<path class="line" d="M6 40V22h14v-8h10v26zM30 26h20v14H6M12 14V8M4 50h48"/><circle class="dot" cx="14" cy="44" r="5"/><circle class="dot" cx="40" cy="44" r="5"/>' },
  { id: 'coaster', name: 'Coaster', glyph: '<path class="line" d="M4 48c6-36 14-36 18-14s10 20 14-6 8-16 16 0M4 52h48"/><circle class="dot" cx="11" cy="24" r="5"/>' },
];
/** The tab a piece is under: its own `cat`, or the fallback described at PieceDef.cat. */
export function catOf(def: PieceDef): Cat {
  if (def.cat) return def.cat;
  if (def.role === 'rail' || def.role === 'station') return def.line === 'coaster' ? 'coaster' : 'trains';
  return 'toys';
}

export interface PieceGeom {
  /** For the first station: its loading gate and funnel, in the piece's own coordinates (queue filled in by the run). */
  loader?: Omit<Loader, 'queue'>;
  /** For a coaster station: where its gate is (the end of the marble track in, heading +X), and the middle of the chute's rim. */
  coasterGate?: Vec & { chute: Vec };
  def: PieceDef;
  samples: RawPt[];
  exit: { x: number; y: number; z: number; yaw: number };
  /** Solid shapes besides the track itself, in the piece's own coordinates. */
  extras: MeshData[];
  /** Extra space the piece takes up, for the no-overlap rule. */
  blobs: Blob[];
  finish?: FinishZone;
  machine?: MachineSpec;
  /** Lowest point of the piece below its entry. */
  lowest: number;
  /** The least v*v/g a marble must arrive with for the piece to work. 0 if any speed will do. */
  minQ: number;
}

const P_STD = -Math.atan(STD_SLOPE);
const HALF = Math.PI / 2;

/** A tub that catches marbles at the end of a run: low rim on the near side, tall backboard on the far side. */
function tub(cx: number, rim: number, radius: number, depth: number): MeshData {
  const SEG = 36, ROWS = 5, verts: number[] = [], idx: number[] = [];
  const floor = rim - depth;
  verts.push(cx, floor - 0.12, 0);                       // dished floor: center is the lowest point
  for (let k = 0; k < SEG; k++) {
    const a = (k / SEG) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const far = (1 + c) / 2, t = Math.min(1, Math.max(0, (far - 0.3) / 0.5));
    const top = rim + 2.6 * t * t * (3 - 2 * t);
    for (let r = 0; r <= ROWS; r++) verts.push(cx + c * radius, floor + ((top - floor) * r) / ROWS, s * radius);
  }
  const at = (k: number, r: number) => 1 + (k % SEG) * (ROWS + 1) + r;
  for (let k = 0; k < SEG; k++) {
    idx.push(0, at(k + 1, 0), at(k, 0));
    for (let r = 0; r < ROWS; r++) idx.push(at(k, r), at(k + 1, r), at(k, r + 1), at(k + 1, r), at(k + 1, r + 1), at(k, r + 1));
  }
  return { verts, idx, color: 0xffd23f };
}

const TUB_R = 2.0, TUB_DEPTH = 1.2;

/** Spins a profile of [radius, height] points round a vertical axis. `skip` leaves holes. */
function revolve(profile: [number, number][], cx: number, cz: number, color: number, skip?: (angle: number, row: number) => boolean): MeshData {
  const SEG = 32, verts: number[] = [], idx: number[] = [], rows = profile.length;
  for (let k = 0; k < SEG; k++) {
    const a = (k / SEG) * Math.PI * 2;
    for (const [r, y] of profile) verts.push(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r);
  }
  const at = (k: number, r: number) => (k % SEG) * rows + r;
  for (let k = 0; k < SEG; k++) for (let r = 0; r < rows - 1; r++) {
    if (skip && skip(((k + 0.5) / SEG) * Math.PI * 2, r)) continue;
    idx.push(at(k, r), at(k + 1, r), at(k, r + 1), at(k + 1, r), at(k + 1, r + 1), at(k, r + 1));
  }
  return { verts, idx, color };
}

function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: number): MeshData {
  const verts = [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1];
  const idx = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 6, 2, 3, 7, 6, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3];
  return { verts, idx, color };
}

/** A springy drum head: a round dish, very slightly hollow so marbles are steered back toward its middle. `tilt` leans it forward. */
function dish(cx: number, cy: number, cz: number, r: number, tilt: number, side = 0): MeshData {
  // A leaning head is left flat, so every marble leaves it the same way wherever it lands on it. `tilt` leans it forward
  // (about the across axis), then `side` leans it toward +z (about the along axis).
  const RINGS = 5, SEG = 20, HOLLOW = tilt || side ? 0 : 0.06, verts: number[] = [], idx: number[] = [], ca = Math.cos(tilt), sa = Math.sin(tilt), cs = Math.cos(side), ss = Math.sin(side);
  const put = (x: number, y: number, z: number) => { const y1 = -x * sa + y * ca; verts.push(cx + x * ca + y * sa, cy + y1 * cs - z * ss, cz + y1 * ss + z * cs); };
  put(0, 0, 0);
  for (let i = 1; i <= RINGS; i++) for (let k = 0; k < SEG; k++) {
    const rr = (r * i) / RINGS, a = (k / SEG) * Math.PI * 2;
    put(Math.cos(a) * rr, HOLLOW * rr * rr, Math.sin(a) * rr);
  }
  const at = (i: number, k: number) => 1 + (i - 1) * SEG + (k % SEG);
  for (let k = 0; k < SEG; k++) {
    idx.push(0, at(1, k + 1), at(1, k));
    for (let i = 1; i < RINGS; i++) idx.push(at(i, k), at(i, k + 1), at(i + 1, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k));
  }
  return { verts, idx, color: 0xfff6e0, hidden: true, bounce: true };
}

/**
 * A catching tray running forward from x0 to x1: a shallow V that gathers marbles to its middle
 * line and slopes down to the open front end, with walls on the other three sides.
 */
/** A V-bottomed catch tray from x0 to x1, falling from y0 to y1, with a mouth half a unit either side of zc at its far end. `back` false leaves its near end open. */
function tray(x0: number, x1: number, zc: number, halfW: number, y0: number, y1: number, color: number, back = true, taper = 0, wallH = 0.55, mouth = 0.5): MeshData {
  // With `taper`, the last stretch that long narrows to the trough's width, so a marble rolling along the side is led
  // into the track instead of meeting the edge of its mouth.
  if (taper) return taperedTray(x0, x1, zc, halfW, y0, y1, color, back, taper, wallH);
  const N = 6, V = 0.32, WALL = wallH, verts: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const x = x0 + ((x1 - x0) * i) / N, y = y0 + ((y1 - y0) * i) / N;
    verts.push(x, y + V + WALL, zc - halfW, x, y + V, zc - halfW, x, y, zc, x, y + V, zc + halfW, x, y + V + WALL, zc + halfW);
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) {
    const a = i * 5 + k, b = a + 1, c = a + 5, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const wall = (x: number, za: number, zb: number, yFloor: number) => {
    const base = verts.length / 3;
    verts.push(x, yFloor + V + WALL, za, x, yFloor + V + WALL, zb, x, yFloor - 0.05, za, x, yFloor - 0.05, zb);
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  };
  if (back) {                                                   // back, never taller than a plain tray's (the track can run in over it)
    const base = verts.length / 3, h = V + Math.min(WALL, 0.55);
    verts.push(x0, y0 + h, zc - halfW, x0, y0 + h, zc + halfW, x0, y0 - 0.05, zc - halfW, x0, y0 - 0.05, zc + halfW);
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  wall(x1, zc - halfW, zc - mouth, y1);                        // front, either side of the mouth
  wall(x1, zc + mouth, zc + halfW, y1);
  return { verts, idx, color };
}

/**
 * A tray that narrows over its last `taper` into the track. Its V-shaped floor turns into the trough's round one as it
 * narrows, so the two match where they meet, and it runs on 0.3 past the end, falling away just outside the track: a
 * marble rolling in the corner between the V and the wall reached the end of the tray beside the round trough and went
 * out through the seam between the tray's open end and the track (the bullfrog's pond, after a coaster).
 */
function taperedTray(x0: number, x1: number, zc: number, halfW: number, y0: number, y1: number, color: number, back: boolean, taper: number, wallH: number): MeshData {
  const N = 12, M = 4, V = 0.32, past = 0.3, verts: number[] = [], idx: number[] = [], row = 2 * M + 3;
  const section = (x: number, y: number, k: number) => {
    const hw = halfW + (R - halfW) * k, e = k * k * (3 - 2 * k);
    const floor = (u: number) => { const z = Math.abs(u) * hw; return (1 - e) * V * Math.abs(u) + e * (R - Math.sqrt(Math.max(0, R * R - z * z))); };
    verts.push(x, y + floor(1) + wallH, zc - hw);
    for (let j = -M; j <= M; j++) verts.push(x, y + floor(j / M), zc + (j / M) * hw);
    verts.push(x, y + floor(1) + wallH, zc + hw);
  };
  for (let i = 0; i <= N; i++) {
    const x = x0 + ((x1 - x0) * i) / N;
    section(x, y0 + ((y1 - y0) * i) / N, Math.min(1, Math.max(0, (x - (x1 - taper)) / taper)));
  }
  section(x1 + past, y1 - past * 0.6, 1);       // falls away faster than any track out, so it stays outside it
  for (let i = 0; i <= N; i++) for (let k = 0; k < row - 1; k++) {
    const a = i * row + k, b = a + 1, c = a + row, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  if (back) {                                                   // back, never taller than a plain tray's (the track can run in over it)
    const base = verts.length / 3, h = V + Math.min(wallH, 0.55);
    verts.push(x0, y0 + h, zc - halfW, x0, y0 + h, zc + halfW, x0, y0 - 0.05, zc - halfW, x0, y0 - 0.05, zc + halfW);
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  return { verts, idx, color };
}

/** Half the width of the far station's tray. The car is 1.4 long. */
const TRAIN_TRAY = 1.25;

/* The toilet's bowl, whose drain is closed by a plug, and the tank behind it (sizes from the bowl's rim). */
export const TANK = { deep: 1.0, half: 1.0, top: 1.9 };
const BOWL_R = 1.3, BOWL_DEEP = 0.9, THROAT = 0.5, TOILET_DROP = R + WALL + 0.05 + BOWL_DEEP + THROAT + 0.1;

/** The toilet's clear splash guard: from the seat (`seat` above the rim) up to `top`, leaning in by `lip`; `hole` is half the width of the gap the track's tube comes through. */
const GUARD = { seat: 0.3, top: 1.25, lip: 0.3, hole: 0.6 };
function splashGuard(cx: number, rim: number): MeshData {
  const N = 96, gap = Math.asin(GUARD.hole / BOWL_R), verts: number[] = [], idx: number[] = [];
  for (let j = 0; j < N; j++) {
    const a = (j / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    verts.push(cx + c * BOWL_R, rim + GUARD.seat, s * BOWL_R, cx + c * BOWL_R, rim + GUARD.top, s * BOWL_R, cx + c * (BOWL_R - GUARD.lip), rim + GUARD.top, s * (BOWL_R - GUARD.lip));
  }
  for (let j = 0; j < N; j++) {
    const a = 3 * j, b = 3 * ((j + 1) % N), mid = ((j + 0.5) / N) * Math.PI * 2;
    if (Math.abs(mid - Math.PI) > gap) idx.push(a, b, a + 1, a + 1, b, b + 1);     // the wall, except where the tube comes in
    idx.push(a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);                             // the lip, all the way round (it is above the tube)
  }
  return { verts, idx, color: 0xcfe8ff };
}

/*
 * Drum set. A feeder (see FEED) lets marbles go one at a time. Each drops from rest onto the
 * hi-hat (which leans forward) and bounces on round the kit. Each head also leans a little to
 * the side (`side`, toward +z), which turns the marble: the path curves out toward the front and
 * back again, round the drummer's stool. Pads are placed relative to the spot the marble drops
 * from, at the feeder's floor height. The x and z positions are where the physics engine
 * actually lands a marble (test/drums.test.ts re-measures them and fails if they drift).
 */
export const DRUM_PADS = [
  { x: 0, z: 0, y: -0.99, r: 0.6, tilt: 0.3, side: 0.21 },          // hi-hat: leans forward and to the front, to start the curve
  { x: 1.3, z: 0.89, y: -1.13, r: 0.6, tilt: 0, side: -0.105 },     // snare
  { x: 2.61, z: 1.35, y: -1.27, r: 0.52, tilt: 0, side: -0.105 },   // high tom
  { x: 3.81, z: 1.36, y: -1.41, r: 0.56, tilt: 0, side: -0.105 },   // mid tom
  { x: 4.93, z: 0.95, y: -1.55, r: 0.66, tilt: 0, side: -0.105 },   // floor tom
  { x: 5.89, z: 0.23, y: -1.69, r: 0.62, tilt: 0, side: 0.175 },    // crash: leans back toward the middle, to send it straight on
];
/** The catch tray after the last pad: where it starts and ends (x, relative to the waiting spot), how far below the last pad its floor starts, and how far it falls along its length. */
export const DRUM_TRAY = { from: 6.45, to: 9.5, below: 0.75, fall: 0.6 };

/**
 * The backyard trampoline (see src/core/trampoline.ts). Lengths from the marble waiting in the feeder (x along the track),
 * heights from the feeder's floor. The mat's middle is right under the trapdoor, `drop` below it; `r` its radius, `net` how
 * high the safety net stands above it. A marble bounces `bounces` times on the spot; as it comes down again the mat leans
 * `tilt` forward and springs up `stroke` at `speed` (on Earth), throwing it over the net into the basket.
 * `basket`: where the catch basket starts and ends, how far below the mat its floor starts, how far it falls, its half width.
 */
export const TRAMP = { drop: 2.8, r: 1.35, net: 0.9, bounces: 2, tilt: 0.25, stroke: 0.5, speed: 2.9, trigger: 0.12,
  basket: { from: 3.4, to: 8.6, below: 0.9, fall: 0.6, half: 1.0 } };

/**
 * The Plinko board: a sloping board with staggered rows of pegs, between walls. Every gap is a
 * little wider than a marble; where a row's end would leave a pocket against a wall, the wall has
 * a wedge instead, so nothing can sit there. It narrows gently into the track at the bottom.
 * Lengths along the board from the end of the track in; `slope` is drop per unit.
 */
export const PLINKO = { lid: 0.58, back: -0.3, start: 0.35, rows: 6, first: 1.0, every: 0.65, apart: 0.8, peg: 0.07, high: 0.35, halfWide: 1.3, slope: 0.75, narrow: 1.8, wall: 0.6, below: 0.15 };

/**
 * The wishing well: a funnel shaped like a coin funnel (height falls off as 1/r, so it steepens toward the middle).
 * The track ends over its rim, tangent to the circle the marbles first run round, and they spiral in, jostling,
 * to a hole two marbles wide in the middle. They drop through it into a tray that carries on as track.
 * `r`: from the middle to the track's line; `rim`: the funnel's outer edge, where a wall goes round;
 * `gap`: from the track's bottom down to the funnel's edge; `k`: the funnel's 1/r coefficient.
 */
export const WELL = { r: 1.9, rim: 2.45, hole: 0.5, k: 0.7, gap: 0.6, wall: 0.55, high: 1.3, lip: 0.3, tube: 0.6, drop: 0.35, tray: 0.35, out: 1.5 };
const wellDepth = () => WELL.k * (1 / WELL.hole - 1 / WELL.rim);

/**
 * Water in the wishing well, for looks only (`decor` and `water`: marbles pass through it, and the view draws a rippling surface and
 * splashes where a marble goes under). Its surface meets the funnel at the radius `WELL_WATER_R`, so the marbles circling the rim
 * run dry and sink into it as they near the hole. The first vertex is its middle, which the view reads for the pool.
 */
export const WELL_WATER_R = 1.6;
function wellWater(geom: PieceGeom, c: { x: number; z: number }, yAt: (r: number) => number) {
  const N = 48, y = yAt(WELL_WATER_R) + 0.02, verts = [c.x, y, c.z], idx: number[] = [];
  for (let j = 0; j < N; j++) { const a = (j / N) * Math.PI * 2; verts.push(c.x + Math.cos(a) * (WELL_WATER_R + 0.01), y, c.z + Math.sin(a) * (WELL_WATER_R + 0.01)); }
  for (let j = 0; j < N; j++) idx.push(0, 1 + j, 1 + ((j + 1) % N));
  geom.extras.push({ verts, idx, color: 0x3fa8e0, decor: true, water: true });
}

/** Round post (or rope or handle) between two heights, for looks only. */
function rod(cx: number, cz: number, r: number, y0: number, y1: number, color: number, sides = 10): MeshData {
  const verts: number[] = [], idx: number[] = [];
  for (let j = 0; j < sides; j++) { const a = (j / sides) * Math.PI * 2; verts.push(cx + Math.cos(a) * r, y0, cz + Math.sin(a) * r, cx + Math.cos(a) * r, y1, cz + Math.sin(a) * r); }
  for (let j = 0; j < sides; j++) { const a = 2 * j, b = 2 * ((j + 1) % sides); idx.push(a, b, a + 1, a + 1, b, b + 1); }
  return { verts, idx, color, solid: true, decor: true };
}

/**
 * The wishing well's roof, bucket and crank, for looks only (`decor`: marbles pass through them). Two posts stand
 * outside the rim on the sides away from the track, a gabled roof over them, and a bucket hangs from the axle on a rope,
 * clear above the rim wall so nothing a marble could touch is in the funnel.
 */
function wellRoof(geom: PieceGeom, c: { x: number; z: number }, yRim: number) {
  const W = WELL, px = W.rim + 0.12, top = yRim + W.high + 1.35, beam = top - 0.15;
  const decor = (m: MeshData) => geom.extras.push({ ...m, solid: true, decor: true });
  for (const sgn of [-1, 1]) decor(rod(c.x + sgn * px, c.z, 0.1, yRim - 0.05, top, 0x8a5a2b));
  // The axle between the posts, with the crank handle out past one of them.
  const axle = box(c.x - px - 0.3, c.x + px + 0.3, beam - 0.07, beam + 0.07, c.z - 0.07, c.z + 0.07, 0x6b4423); decor(axle);
  decor(box(c.x + px + 0.3, c.x + px + 0.38, beam - 0.45, beam + 0.07, c.z - 0.04, c.z + 0.04, 0x6b4423));
  decor(box(c.x + px + 0.3, c.x + px + 0.38, beam - 0.5, beam - 0.42, c.z - 0.04, c.z + 0.2, 0xd9a441));
  // The gabled roof, ridge along the axle: two sloping tiles and a ridge cap.
  const hw = 1.5, ov = 0.4, rise = 0.95, y0 = top - 0.02, x0 = c.x - px - ov, x1 = c.x + px + ov;
  const slope = (side: number): MeshData => {
    const zo = c.z + side * hw, zr = c.z, t = 0.07;
    const verts = [x0, y0, zo, x1, y0, zo, x1, y0 + rise, zr, x0, y0 + rise, zr, x0, y0 + t, zo, x1, y0 + t, zo, x1, y0 + rise + t, zr, x0, y0 + rise + t, zr];
    const idx = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 6, 2, 3, 7, 6, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3];
    return { verts, idx, color: 0xc4533a, solid: true, decor: true, clear: true };     // see-through, so the spiral can still be watched from above
  };
  geom.extras.push(slope(-1), slope(1));
  decor(box(x0 - 0.03, x1 + 0.03, y0 + rise - 0.05, y0 + rise + 0.14, c.z - 0.12, c.z + 0.12, 0x8f3a28));
  // The bucket: a rope from the axle, a bail, and a wooden pail with a metal band.
  const bz = c.z + 0.55, bt = yRim + W.high + 0.55;
  decor(rod(c.x, bz, 0.025, bt + 0.25, beam, 0xe8d9a8, 6));
  decor(rod(c.x, bz, 0.26, bt - 0.4, bt, 0xa8743a, 14));
  decor(rod(c.x, bz, 0.275, bt - 0.2, bt - 0.14, 0x555b66, 14));
  decor(rod(c.x, bz, 0.275, bt - 0.36, bt - 0.3, 0x555b66, 14));
}

/** The wishing well's funnel, wall, drain tube and tray. */
function well(geom: PieceGeom, samples: RawPt[]): number {
  const W = WELL, out = samples.findIndex(s => s.brk), E = samples[out - 1], X = samples[out];
  const c = { x: X.x - W.out, z: X.z }, yRim = E.y - R - W.gap, yAt = (r: number) => yRim - W.k * (1 / r - 1 / W.rim);
  const N = 48, rings: number[] = [];
  for (let i = 0; i <= 16; i++) rings.push(W.hole * Math.pow(W.rim / W.hole, i / 16));
  const verts: number[] = [], idx: number[] = [];
  for (const r of rings) for (let j = 0; j < N; j++) { const a = (j / N) * Math.PI * 2; verts.push(c.x + Math.cos(a) * r, yAt(r), c.z + Math.sin(a) * r); }
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < N; j++) {
    const a = i * N + j, b = i * N + ((j + 1) % N), d = a + N, e = b + N;
    idx.push(a, d, b, b, d, e);
  }
  geom.extras.push({ verts, idx, color: 0x7fb7d9 });
  // The wall round the rim, and the drain tube under the hole: open cylinders.
  const cyl = (r: number, y0: number, y1: number): MeshData => {
    const v: number[] = [], ix: number[] = [];
    for (let j = 0; j < N; j++) { const a = (j / N) * Math.PI * 2; v.push(c.x + Math.cos(a) * r, y0, c.z + Math.sin(a) * r, c.x + Math.cos(a) * r, y1, c.z + Math.sin(a) * r); }
    for (let j = 0; j < N; j++) { const a = 2 * j, b = 2 * ((j + 1) % N); ix.push(a, b, a + 1, a + 1, b, b + 1); }
    return { verts: v, idx: ix, color: 0xb9a27a };
  };
  // The wall is low only where the track comes in over it (from straight behind the entry round to just past it), tall elsewhere with a lip, so fast marbles can't ride out.
  const low = (a: number) => { const d = Math.atan2(Math.sin(a), Math.cos(a)) * 180 / Math.PI; return d > -152 && d < -84; };
  const wv: number[] = [], wi: number[] = [];
  for (let j = 0; j < N; j++) {
    const a = (j / N) * Math.PI * 2, h = low(a) ? W.wall : W.high, cx = Math.cos(a), sz = Math.sin(a);
    wv.push(c.x + cx * W.rim, yRim - 0.05, c.z + sz * W.rim, c.x + cx * W.rim, yRim + h, c.z + sz * W.rim, c.x + cx * (W.rim - (low(a) ? 0 : W.lip)), yRim + h, c.z + sz * (W.rim - (low(a) ? 0 : W.lip)));
  }
  for (let j = 0; j < N; j++) { const a = 3 * j, b = 3 * ((j + 1) % N); wi.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2); }
  geom.extras.push({ verts: wv, idx: wi, color: 0xb9a27a, solid: true });
  const yHole = yAt(W.hole);
  geom.extras.push({ ...cyl(W.hole, yHole - W.tube, yHole + 0.02), clear: true });
  // The tray: from behind the drain to where the track starts again, narrowing into it. Marbles leave the drain still
  // circling, and one rode up the side of a square mouth and over the edge of the trough.
  const y0 = X.y - R + W.tray;
  geom.extras.push(tray(c.x - 0.75, X.x, c.z, 0.95, y0, X.y - R, 0xfdfdfd, true, 1.8));
  // Room for the funnel, kept low enough that the track coming in over the rim clears it.
  for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; geom.blobs.push({ x: c.x + Math.cos(a) * 1.6, y: yRim - 0.75, z: c.z + Math.sin(a) * 1.6, r: 1.1 }); }
  geom.blobs.push({ x: c.x, y: yHole - 0.4, z: c.z, r: 0.9 }, { x: c.x + 0.6, y: y0, z: c.z, r: 1.0 });
  geom.blobs.push({ x: c.x, y: yRim - 2.5, z: c.z, r: W.rim + 0.1 });     // under the whole funnel: no support posts through it
  wellWater(geom, c, yAt);
  geom.machine = { kind: 'well', c: { x: c.x, y: yAt(WELL_WATER_R) + 0.02, z: c.z }, hole: { x: c.x, y: yAt(W.hole), z: c.z }, r: WELL_WATER_R, out };
  wellRoof(geom, c, yRim);
  return y0 - 0.2;
}

/**
 * Split lanes: off the track onto a covered board, where a wedge splits it into two lanes. The left lane is steep
 * and fast; the right one is shallow and ribbed, and ends in a step down. A long gentle taper merges them into the
 * track. Which lane a marble takes is down to the pack, so this is where leads change hands.
 * Lengths along the board from the end of the track in; slopes are drop per unit.
 */
export const LANES = { back: -0.3, start: 0.35, split: 0.9, len: 4.6, merge: 3.0, halfWide: 1.3, fast: 0.38, slow: 0.16, wall: 0.6, lid: 0.58, below: 0.15, rib: 0.035, ribHalf: 0.27, ribEvery: 0.5 };
const lanesLength = () => LANES.start + LANES.split + LANES.len + LANES.merge;

function lanes(geom: PieceGeom, samples: RawPt[]): number {
  const P = LANES, out = samples.findIndex(s => s.brk), E = samples[out - 1], X = samples[out], L = X.x - E.x;
  const x0 = E.x + P.start + P.split, x1 = x0 + P.len;
  // The shared floor and the fast lane. Under the track's end it slopes a little, so a marble knocked back beside the track never comes to rest there.
  const yL = (x: number) => { const u = x - E.x - P.start; return E.y - R - P.below - u * (u > 0 ? P.fast : 0.1); };
  const yR = (x: number) => x < x0 || x > x1 ? yL(x) : yL(x0) - (x - x0) * P.slow;                     // the slow lane, up on its shelf
  const half = (x: number) => { const k = (x - E.x - (L - P.merge)) / P.merge; return k <= 0 ? P.halfWide : P.halfWide + (R - P.halfWide) * Math.min(1, k); };
  const verts: number[] = [], idx: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], v = verts, ix = idx) => { const n = v.length / 3; v.push(...a, ...b, ...c, ...d); ix.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  const merge = [0, 0.25, 0.5, 0.75].map(u => E.x + L - P.merge * (1 - u));
  const xs = [E.x + P.back, E.x + P.start, x0, (x0 + x1) / 2, x1 - 1e-3, x1, ...merge.filter(x => x > x1 + 0.01), E.x + L + 0.05];
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i], b = xs[i + 1], m = (a + b) / 2, lane = m > x0 && m < x1;
    if (b - a < 0.01) continue;
    // Floor: in one piece outside the lanes, in two halves beside the divider.
    if (!lane) quad([a, yL(a), -half(a)], [a, yL(a), half(a)], [b, yL(b), half(b)], [b, yL(b), -half(b)]);
    else {
      quad([a, yL(a), -half(a)], [a, yL(a), 0], [b, yL(b), 0], [b, yL(b), -half(b)]);
      quad([a, yR(a), 0], [a, yR(a), half(a)], [b, yR(b), half(b)], [b, yR(b), 0]);
    }
    quad([a, yL(a), -half(a)], [b, yL(b), -half(b)], [b, yL(b) + P.wall, -half(b)], [a, yL(a) + P.wall, -half(a)]);
    quad([a, yL(a), half(a)], [b, yL(b), half(b)], [b, yR(b) + P.wall, half(b)], [a, yR(a) + P.wall, half(a)]);
  }
  quad([x1, yL(x1), 0], [x1, yL(x1), P.halfWide], [x1, yR(x1 - 1e-3), P.halfWide], [x1, yR(x1 - 1e-3), 0]);     // the step down off the slow lane
  const a = xs[0];
  quad([a, yL(a), -P.halfWide], [a, yL(a), P.halfWide], [a, E.y - R - 0.04, P.halfWide], [a, E.y - R - 0.04, -P.halfWide]);
  geom.extras.push({ verts, idx, color: 0xfdfdfd });
  // The clear cover, over the higher of the two floors.
  const cv: number[] = [], ci: number[] = [], drop = yR(x1 - 1e-3) - yL(x1);
  const top = (x: number) => Math.max(yL(x), yR(x), x > x1 ? yR(x1 - 1e-3) - (x - x1) : -Infinity) + P.lid;     // past the step it comes down gently, not as a wall
  const cx = [E.x + P.start + 0.45, ...xs.slice(2), x1 + drop / 2, x1 + drop + 0.05].sort((p, q) => p - q);
  for (let i = 0; i + 1 < cx.length; i++) { const p = cx[i], q = cx[i + 1]; if (q - p < 0.01) continue; quad([p, top(p), -half(p)], [p, top(p), half(p)], [q, top(q), half(q)], [q, top(q), -half(q)], cv, ci); }
  // A hood over the landing, as on the other covered boards: from over the track's end down to the cover, with the back
  // wall going on up to it either side of the track. A marble arriving fast and hopping cannot leave over a wall.
  const h0 = a, h1 = cx[0], back = E.y - R - 0.04;
  const hood = Math.max(...samples.slice(0, out).filter(q => q.x >= h0 - 0.25).map(q => q.y), E.y) + (E.tube ? R + WALL + 0.05 : 0.6 - R);
  quad([h0, hood, -P.halfWide], [h0, hood, P.halfWide], [h1, top(h1), P.halfWide], [h1, top(h1), -P.halfWide], cv, ci);
  for (const side of [-1, 1]) {
    quad([h0, back, side * (R + 0.08)], [h0, back, side * P.halfWide], [h0, hood, side * P.halfWide], [h0, hood, side * (R + 0.08)], cv, ci);
    quad([h0, yL(h0), side * P.halfWide], [h1, yL(h1), side * P.halfWide], [h1, top(h1), side * P.halfWide], [h0, hood, side * P.halfWide], cv, ci);
  }
  geom.extras.push({ verts: cv, idx: ci, color: 0xcfeaff, clear: true });
  // The divider, pointed at the back so it splits the pack, and low bumps across the slow lane (gentler than its slope, so none can stop a marble).
  const dv: number[] = [], di: number[] = [], t = 0.06;
  // Its point is a little to the slow side: a marble arriving dead on the middle line would otherwise balance on it.
  prism([[x0, 0.07], [x0 + 0.35, -t], [x1, -t], [x1 + 0.35, 0], [x1, t], [x0 + 0.35, t]], yL, x => yR(Math.min(x, x1 - 1e-3)) + P.lid - 0.06, dv, di);
  for (let x = x0 + 0.6; x < x1 - 0.4; x += P.ribEvery) {
    const n = dv.length / 3, w = P.ribHalf, z0 = t, z1 = P.halfWide;
    dv.push(x - w, yR(x - w), z0, x, yR(x) + P.rib, z0, x + w, yR(x + w), z0, x - w, yR(x - w), z1, x, yR(x) + P.rib, z1, x + w, yR(x + w), z1);
    di.push(n, n + 3, n + 1, n + 1, n + 3, n + 4, n + 1, n + 4, n + 2, n + 2, n + 4, n + 5);
  }
  geom.extras.push({ verts: dv, idx: di, color: 0xff9f1a, solid: true });
  for (let x = E.x + 1; x < X.x; x += 1.1) geom.blobs.push({ x, y: yL(x) + 0.2, z: 0, r: P.halfWide + 0.2 });
  return yL(X.x) - 0.1;
}

/** From the end of the track in to where it starts again below the board. */
function plinkoLength() { const P = PLINKO; return P.start + P.first + (P.rows - 1) * P.every + 0.5 + P.narrow; }

/** A closed prism standing on a floor: its outline in plan (x, z pairs), from height y0 to y1. */
function prism(outline: number[][], y0: (x: number) => number, y1: (x: number) => number, verts: number[], idx: number[]) {
  const n = outline.length, base = verts.length / 3;
  for (const [x, z] of outline) verts.push(x, y0(x), z, x, y1(x), z);
  for (let k = 0; k < n; k++) {
    const a = base + 2 * k, b = base + 2 * ((k + 1) % n);
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  for (let k = 1; k + 1 < n; k++) idx.push(base + 1, base + 2 * k + 1, base + 2 * k + 3, base + 1, base + 2 * k + 3, base + 2 * k + 1);   // the top
}

/** A floor from x0 to x1 across -half..half, on the plain floor y(x), raised by lump(x, z), as a fine grid of triangles (one winding each). */
function lumpyFloor(x0: number, x1: number, y: (x: number) => number, half: number, lump: (x: number, z: number) => number, verts: number[], idx: number[]) {
  const nx = Math.ceil((x1 - x0) / 0.08), nz = Math.ceil((2 * half) / 0.08), base = verts.length / 3;
  for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) {
    const x = x0 + ((x1 - x0) * i) / nx, z = -half + (2 * half * k) / nz;
    verts.push(x, y(x) + lump(x, z), z);
  }
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    const a = base + i * (nz + 1) + k, b = a + 1, c = a + nz + 1, d = c + 1;
    idx.push(a, b, d, a, d, c);
  }
}

/** What a covered board needs to know: lengths along it from the end of the track in, its slope (drop per unit), half its width, and how the end narrows into the track. */
interface BoardDims { back: number; start: number; slope: number; below: number; halfWide: number; narrow: number; wall: number; lid: number; /** Where the cover starts, if not where the slope does: the hood runs from the track's end to here, and must clear a marble riding up the track's wall. */ cover?: number;
  /** Lumps on the floor between where the slope starts and where the narrowing starts: height above the plain board at (x, z), along from the track's end and across. Must be 0 at both ends of that stretch and at the walls. */ lumps?: (u: number, z: number) => number }

/**
 * A covered board the track drops onto: level under the track's end, then sloping, with walls, a clear cover, and
 * an end that narrows into the track again. Returns the board's height and half-width along it.
 */
/** How far apart the room balls stand along a board's narrowing (see board). */
const NARROW_STEP = 0.5;

function board(geom: PieceGeom, samples: RawPt[], P: BoardDims) {
  const out = samples.findIndex(s => s.brk), E = samples[out - 1], X = samples[out], L = X.x - E.x;
  // Under the track's end it slopes only a little: enough that a marble knocked back beside the track never comes to rest there.
  const yB = (x: number) => { const u = x - E.x - P.start; return E.y - R - P.below - u * (u > 0 ? P.slope : 0.1); };
  const half = (x: number) => { const u = x - E.x, k = (u - (L - P.narrow)) / P.narrow; return u <= L - P.narrow ? P.halfWide : P.halfWide + (R - P.halfWide) * Math.min(1, k); };
  const verts: number[] = [], idx: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => { const n = verts.length / 3; verts.push(...a, ...b, ...c, ...d); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  const xs = [E.x + P.back, E.x + P.start, ...[0, 0.33, 0.66].map(u => E.x + L - P.narrow * (1 - u)), E.x + L + 0.05];
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i], b = xs[i + 1];
    if (P.lumps && i === 1) { const v: number[] = [], ix: number[] = []; lumpyFloor(a, b, yB, P.halfWide, (x, z) => P.lumps!(x - E.x, z), v, ix); geom.extras.push({ verts: v, idx: ix, color: 0xc8a978, solid: true }); }
    else quad([a, yB(a), -half(a)], [a, yB(a), half(a)], [b, yB(b), half(b)], [b, yB(b), -half(b)]);
    for (const side of [-1, 1]) quad([a, yB(a), side * half(a)], [b, yB(b), side * half(b)], [b, yB(b) + P.wall, side * half(b)], [a, yB(a) + P.wall, side * half(a)]);
  }
  const a = xs[0], top = E.y - R - 0.04;    // the back wall stops just under the track that feeds the board
  quad([a, yB(a), -P.halfWide], [a, yB(a), P.halfWide], [a, top, P.halfWide], [a, top, -P.halfWide]);
  geom.extras.push({ verts, idx, color: 0xfdfdfd });
  // A clear cover, as on a real board, from where the slope starts (just past where the marbles land) to the bottom.
  const cv: number[] = [], ci: number[] = [], lid = (x: number) => yB(x) + P.lid, cx = [E.x + (P.cover ?? P.start), ...xs.slice(2)];
  for (let i = 0; i + 1 < cx.length; i++) {
    const p = cx[i], q = cx[i + 1], n = cv.length / 3;
    cv.push(p, lid(p), -half(p), p, lid(p), half(p), q, lid(q), half(q), q, lid(q), -half(q));
    ci.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  // A hood over the landing, from over the track's end (high enough for a marble to come in under it) down to the
  // cover, so one that bounces back hard can only go back up the track, never out over the board's back.
  const h0 = a, h1 = cx[0], n = cv.length / 3;
  const hood = Math.max(...samples.slice(0, out).filter(q => q.x >= a - 0.25).map(q => q.y), E.y) + (E.tube ? R + WALL + 0.05 : 0.6 - R);    // clear of the track (or its tube) wherever it runs under
  cv.push(h0, hood, -P.halfWide, h0, hood, P.halfWide, h1, lid(h1), P.halfWide, h1, lid(h1), -P.halfWide);
  ci.push(n, n + 1, n + 2, n, n + 2, n + 3);
  // The back wall goes on up to the hood either side of where the track comes in.
  for (const side of [-1, 1]) { const m = cv.length / 3, z0 = side * (R + 0.08), z1 = side * P.halfWide; cv.push(a, top, z0, a, top, z1, a, hood, z1, a, hood, z0); ci.push(m, m + 1, m + 2, m, m + 2, m + 3); }
  for (const side of [-1, 1]) { const m = cv.length / 3; cv.push(a, yB(a), side * P.halfWide, h1, yB(h1), side * P.halfWide, h1, lid(h1), side * P.halfWide, a, hood, side * P.halfWide); ci.push(m, m + 1, m + 2, m, m + 2, m + 3); }
  geom.extras.push({ verts: cv, idx: ci, color: 0xcfeaff, clear: true });
  // Room: balls along the board. Along the narrowing they shrink with it and stand closer, so its tail (no wider than a
  // track there) takes no more room than a track does: a piece whose room hangs back over the joint, like the
  // gumball's globe, fits on straight after it as it does after plain track.
  const narrowFrom = E.x + L - P.narrow;
  for (let x = E.x + 1; x < Math.min(X.x, narrowFrom); x += 1.1) geom.blobs.push({ x, y: yB(x) + 0.2, z: 0, r: P.halfWide + 0.2 });
  for (let x = narrowFrom + NARROW_STEP / 2; x < X.x; x += NARROW_STEP) geom.blobs.push({ x, y: yB(x) + 0.2, z: 0, r: half(x - NARROW_STEP / 2) + 0.2 });
  return { E, X, L, out, yB, half };
}

/** The Plinko board's fixed parts: the board, its walls and wedges, and the pegs. */
function plinko(geom: PieceGeom, samples: RawPt[]): number {
  const P = PLINKO, { E, X, L, out, yB } = board(geom, samples, P), pegs: Vec[] = [];
  // The pegs (which the machine moves when marbles jam) and wall wedges.
  const pv: number[] = [], pi: number[] = [], down = (x: number) => yB(x) - 0.02, up = (x: number) => yB(x) + P.high;
  for (let r = 0; r < P.rows; r++) {
    // Rows alternate: one peg in the middle with a wedge off each wall, then two pegs. Every gap is half again a marble's width.
    const x = E.x + P.start + P.first + r * P.every, zs = r % 2 ? [-P.apart / 2, P.apart / 2] : [0];
    for (const z of zs) pegs.push({ x, y: yB(x), z });
    if (!(r % 2)) for (const side of [-1, 1]) {
      const tip = side * (P.apart - P.peg), wall = side * P.halfWide;
      prism(side > 0 ? [[x - 0.3, wall], [x + 0.3, wall], [x, tip]] : [[x - 0.3, wall], [x, tip], [x + 0.3, wall]], down, up, pv, pi);
    }
  }
  geom.extras.push({ verts: pv, idx: pi, color: 0xe8c14a, solid: true, slick: true });
  geom.machine = { kind: 'pegs', pegs, r: P.peg, high: P.high, top: { x: E.x, y: yB(E.x), z: 0 }, long: L, fall: P.slope, halfWide: P.halfWide, out };
  return yB(X.x) - 0.1;
}

/**
 * The volcano: a cone with a crater on top, and a moat round its foot that slopes down both ways to the exit.
 * The track ends at the crater's rim; marbles drop in; a blast of steam throws them up and outward (like the
 * tornado's wind, it pushes); they land on the cone and roll down into the moat. A lip round the far side of the rim
 * stops fast marbles skipping the crater; the moat's tall outer wall has a lip so none bounce out.
 * `gap`: the crater's rim below the track's bottom; `deep`: the crater; `high`: the cone from rim to foot;
 * the moat from `foot` out to `out`, its floor `below` the foot at the back and `drop` lower again at the exit.
 */
export const VOLCANO = { crater: 0.55, gap: 0.5, deep: 0.35, dome: 0.12, lip: 0.75, high: 1.5, foot: 2.2, out: 3.1, below: 0.15, drop: 1.0, tilt: 0.1, wall: 1.2, overhang: 0.3, exit: 0.2, fall: 0.12 };
/** `fall`: how far the lead-in from the moat's opening to the track falls. */
const volcanoDrop = () => { const V = VOLCANO; return V.gap + V.high + V.below + V.drop + V.tilt * (V.out - V.foot) + V.fall; };

function volcano(geom: PieceGeom, samples: RawPt[]): number {
  const V = VOLCANO, out = samples.findIndex(s => s.brk), E = samples[out - 1], X = samples[out];
  const c = { x: E.x + V.crater, z: 0 }, rim = E.y - R - V.gap, foot = rim - V.high, far = foot - V.below;
  const moat = (r: number, a: number) => far - V.drop * (1 - Math.abs(a) / Math.PI) - V.tilt * (r - V.foot);    // a = 0 toward the exit
  const N = 64, ang = (j: number) => -Math.PI + (j / N) * 2 * Math.PI, P = (r: number, a: number, y: number) => [c.x + Math.cos(a) * r, y, c.z + Math.sin(a) * r];
  const cone: number[] = [], ci: number[] = [];
  const ring = (rs: number[], ys: (r: number, a: number) => number, v: number[], ix: number[], closed = true) => {
    const base = v.length / 3;
    for (const r of rs) for (let j = 0; j <= N; j++) v.push(...P(r, ang(j), ys(r, ang(j))));
    for (let i = 0; i + 1 < rs.length; i++) for (let j = 0; j < N; j++) {
      const a = base + i * (N + 1) + j, b = a + 1, d = a + N + 1, e = d + 1;
      ix.push(a, d, b, b, d, e);
    }
    void closed;
  };
  // The cone, from the crater's rim to its foot; the crater's wall, down to below the piston.
  ring([V.crater, (V.crater + V.foot) / 2, V.foot], r => rim - V.high * (r - V.crater) / (V.foot - V.crater), cone, ci);
  geom.extras.push({ verts: cone, idx: ci, color: 0x7a4a2a, solid: true, hidden: true });     // the volcano's view draws a rugged mountain over it
  // The crater: a wall down from the rim and a domed floor (so a marble in the middle is still thrown off to one
  // side), both slick; and round its far side a low, dead lip, so a fast marble that would skip the crater stops
  // in it instead of bouncing back. (A lip leaning in over the crater caught the eruption too.)
  const cw: number[] = [], cwi: number[] = [], floor = rim - V.deep;
  for (let j = 0; j <= N; j++) { const a = ang(j); cw.push(...P(V.crater, a, rim), ...P(V.crater, a, floor - 0.45)); }
  for (let j = 0; j < N; j++) { const a = 2 * j; cwi.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  // The floor is a solid body the volcano machine adds (a thin mesh floor let a crowd of fast marbles through).
  geom.extras.push({ verts: cw, idx: cwi, color: 0x3a2418, solid: true, slick: true });
  const lv: number[] = [], li: number[] = [];
  for (let j = 0; j < N; j++) {
    const a0 = ang(j), a1 = ang(j + 1); if (Math.abs((a0 + a1) / 2) > 1.2) continue;
    const n = lv.length / 3;
    lv.push(...P(V.crater, a0, rim - 0.02), ...P(V.crater, a1, rim - 0.02), ...P(V.crater - 0.05, a1, rim + V.lip), ...P(V.crater - 0.05, a0, rim + V.lip));
    li.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  geom.extras.push({ verts: lv, idx: li, color: 0x5a3420, solid: true });
  // The moat: its floor, the step down from the cone's foot, and the outer wall, open at the exit.
  const mv: number[] = [], mi: number[] = [];
  ring([V.foot, V.out], moat, mv, mi);
  const wall = (r: number, y0: (a: number) => number, y1: (a: number) => number, skip: (a: number) => boolean) => {
    for (let j = 0; j < N; j++) {
      const a0 = ang(j), a1 = ang(j + 1); if (skip((a0 + a1) / 2)) continue;
      const n = mv.length / 3; mv.push(...P(r, a0, y0(a0)), ...P(r, a1, y0(a1)), ...P(r, a1, y1(a1)), ...P(r, a0, y1(a0))); mi.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
  };
  const gate = Math.asin((R + 0.05) / V.out);       // the opening in the outer wall, as wide as the track
  wall(V.foot, a => moat(V.foot, a), () => foot, () => false);
  wall(V.out, a => moat(V.out, a), a => moat(V.out, a) + V.wall, a => Math.abs(a) < gate);
  // The lip round the top of the outer wall, leaning in.
  for (let j = 0; j < N; j++) {
    const a0 = ang(j), a1 = ang(j + 1); if (Math.abs((a0 + a1) / 2) < gate) continue;
    const r = V.out, q = V.out - V.overhang, y0 = moat(r, a0) + V.wall, y1 = moat(r, a1) + V.wall, n = mv.length / 3;
    mv.push(...P(r, a0, y0), ...P(r, a1, y1), ...P(q, a1, y1), ...P(q, a0, y0)); mi.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  // A clear screen above the outer wall, up past the crater's rim: marbles knocked sideways in mid-air hit it and
  // drop into the moat. It has a notch where the track comes in over the back.
  const gv: number[] = [], gi: number[] = [], screen = rim + 2.4;
  for (let j = 0; j < N; j++) {
    const a0 = ang(j), a1 = ang(j + 1), m = (a0 + a1) / 2; if (Math.PI - Math.abs(m) < 0.3) continue;
    const r = V.out - V.overhang, y0 = moat(V.out, a0) + V.wall, y1 = moat(V.out, a1) + V.wall, n = gv.length / 3;
    gv.push(...P(r, a0, y0), ...P(r, a1, y1), ...P(r, a1, screen), ...P(r, a0, screen)); gi.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  geom.extras.push({ verts: gv, idx: gi, color: 0xcfeaff, clear: true });
  // Room for the screen. It stands well above the cone, so a piece just before the volcano could pass through it: a loop or a
  // corkscrew straight into a volcano ran its marbles into the screen, and all of them stopped there. The blobs keep away from
  // the notch, so the track coming in over the back (straight, or round a curve or a U-turn) still has room.
  for (let a = -Math.PI + 0.55; a <= Math.PI - 0.55 + 1e-9; a += (Math.PI - 0.55) / 9) {
    const r = V.out - V.overhang;
    for (let y = moat(V.out, a) + V.wall + 0.3; y < screen; y += 0.7) geom.blobs.push({ x: c.x + Math.cos(a) * r, y, z: c.z + Math.sin(a) * r, r: 0.15, thin: true });
  }
  // A short lead-in from the opening to the track. It falls, and its floor curves from flat at the moat into the
  // trough's own shape at the track. It was level and flat: a slow marble beside the middle line stopped on it against
  // the trough's rising edge, with nothing to push it on, and stayed there for good.
  const y = moat(V.out, 0), x0 = c.x + V.out - 0.15, x1 = X.x + 0.05, w = R + 0.05, A = 8, B = 12, a0 = mv.length / 3;
  for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) {
    const x = x0 + ((x1 - x0) * i) / A, k = Math.min(1, (x - x0) / (X.x - x0)), z = -w + (2 * w * j) / B, sz = Math.min(R, Math.abs(z));
    mv.push(x, y - V.fall * k + k * (R - Math.sqrt(R * R - sz * sz)), z);
  }
  for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const a = a0 + i * (B + 1) + j, b = a + B + 1; mi.push(a, b, a + 1, a + 1, b, b + 1); }
  for (const side of [-1, 1]) { const m = mv.length / 3; mv.push(x0, y - 0.05, side * w, x1, y - 0.05 - V.fall, side * w, x1, y + V.wall, side * w, x0, y + V.wall, side * w); mi.push(m, m + 1, m + 2, m, m + 2, m + 3); }
  geom.extras.push({ verts: mv, idx: mi, color: 0x5e524b, solid: true });     // rock, the mountain's foot (it was the piece's paint, and read as a dish)
  // Room: the cone and moat, kept low enough for the track coming in over the back.
  for (let k = 0; k < 12; k++) { const a = (k / 12) * 2 * Math.PI; geom.blobs.push({ x: c.x + Math.cos(a) * 2.2, y: foot - 0.4, z: c.z + Math.sin(a) * 2.2, r: 0.9 }); }
  geom.blobs.push({ x: c.x, y: foot - 1.5, z: c.z, r: V.out + 0.1 }, { x: c.x, y: rim - 1.2, z: c.z, r: 1.3 });
  geom.machine = { kind: 'volcano', c: { x: c.x, y: floor, z: c.z }, out };
  return moat(V.out, 0) - 0.3;
}

/**
 * Black hole and white hole. The track ends over the rim of a dark funnel, as the wishing well's does (same shape, which is
 * well proven for every lead-in): marbles spiral in and drop through a hole two marbles wide into a closed chamber. From there
 * the machine (`Hole` in hole.ts) moves them, one at a time, to the white hole further on, where each appears in a glowing ring
 * and rolls off down a tray into the track. `ahead`: from the funnel's outer edge to the white hole; `deep`: how far under the
 * hole the chamber's floor is; `below`: from the funnel's edge down to the white hole's tray; `fall`: how far the tray falls.
 */
export const HOLE = { r: 1.9, rim: 2.45, hole: 0.5, k: 0.7, gap: 0.6, wall: 0.55, high: 1.3, lip: 0.3, deep: 0.85, ahead: 6.0, below: 0.25, back: 0.6, run: 1.8, fall: 0.45, halfWide: 0.6 };
/** Where the track starts again, from the end of the track in: along, down, and across. */
const holeJump = () => { const H = HOLE; return { x: 0.15 + H.rim + H.ahead + H.run, y: -(H.gap + H.below + H.fall), z: H.r }; };

function blackHole(geom: PieceGeom, samples: RawPt[]): number {
  const H = HOLE, out = samples.findIndex(s => s.brk), E = samples[out - 1], X = samples[out];
  const c = { x: E.x + 0.15, z: X.z }, yRim = E.y - R - H.gap, yAt = (r: number) => yRim - H.k * (1 / r - 1 / H.rim);
  const N = 48, rings: number[] = [];
  for (let i = 0; i <= 16; i++) rings.push(H.hole * Math.pow(H.rim / H.hole, i / 16));
  const verts: number[] = [], idx: number[] = [];
  for (const r of rings) for (let j = 0; j < N; j++) { const a = (j / N) * Math.PI * 2; verts.push(c.x + Math.cos(a) * r, yAt(r), c.z + Math.sin(a) * r); }
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < N; j++) {
    const a = i * N + j, b = i * N + ((j + 1) % N), d = a + N, e = b + N;
    idx.push(a, d, b, b, d, e);
  }
  geom.extras.push({ verts, idx, color: 0x2a1d4a, solid: true });
  // The wall round the rim: low where the track comes in over it, tall with a lip elsewhere (as the well's).
  const low = (a: number) => { const d = Math.atan2(Math.sin(a), Math.cos(a)) * 180 / Math.PI; return d > -152 && d < -84; };
  const wv: number[] = [], wi: number[] = [];
  for (let j = 0; j < N; j++) {
    const a = (j / N) * Math.PI * 2, h = low(a) ? H.wall : H.high, cx = Math.cos(a), sz = Math.sin(a);
    wv.push(c.x + cx * H.rim, yRim - 0.05, c.z + sz * H.rim, c.x + cx * H.rim, yRim + h, c.z + sz * H.rim, c.x + cx * (H.rim - (low(a) ? 0 : H.lip)), yRim + h, c.z + sz * (H.rim - (low(a) ? 0 : H.lip)));
  }
  for (let j = 0; j < N; j++) { const a = 3 * j, b = 3 * ((j + 1) % N); wi.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2); }
  geom.extras.push({ verts: wv, idx: wi, color: 0x3b2c66, solid: true });
  // The chamber under the hole: an open cylinder down to the floor the machine adds (a solid body, so a crowd cannot push through it).
  const yHole = yAt(H.hole), floor = yHole - H.deep, cv: number[] = [], ci: number[] = [];
  for (let j = 0; j < N; j++) { const a = (j / N) * Math.PI * 2; cv.push(c.x + Math.cos(a) * H.hole, floor - 0.2, c.z + Math.sin(a) * H.hole, c.x + Math.cos(a) * H.hole, yHole + 0.02, c.z + Math.sin(a) * H.hole); }
  for (let j = 0; j < N; j++) { const a = 2 * j, b = 2 * ((j + 1) % N); ci.push(a, b, a + 1, a + 1, b, b + 1); }
  geom.extras.push({ verts: cv, idx: ci, color: 0x0c0818, solid: true });
  // The white hole's tray: from just behind the ring to where the track starts again, narrowing into it.
  const sx = c.x + H.rim + H.ahead, x0 = sx - H.back, y0 = X.y - R + H.fall, y1 = X.y - R;
  geom.extras.push(tray(x0, X.x, c.z, H.halfWide, y0, y1, 0xfdfdfd, true, 0.8));
  // A marble sits in the tray's V with its middle this far over the V's bottom.
  const sit = MR * Math.hypot(H.halfWide, 0.32) / H.halfWide + 0.02, floorAt = (x: number) => y0 + ((y1 - y0) * (x - x0)) / (X.x - x0);
  // Room: the funnel (low enough that the track coming in over the rim clears it), the chamber, the white hole and its tray.
  for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; geom.blobs.push({ x: c.x + Math.cos(a) * 1.6, y: yRim - 0.75, z: c.z + Math.sin(a) * 1.6, r: 1.1 }); }
  geom.blobs.push({ x: c.x, y: yHole - 0.4, z: c.z, r: 0.9 }, { x: c.x, y: floor, z: c.z, r: 0.8 });
  geom.blobs.push({ x: c.x, y: yRim - 2.5, z: c.z, r: H.rim + 0.1 });     // under the whole funnel: no support posts through it
  geom.blobs.push({ x: sx, y: y0 + 0.5, z: c.z, r: 0.9 }, { x: (sx + X.x) / 2 + 0.3, y: y0, z: c.z, r: 1.0 });
  geom.machine = { kind: 'hole', c: { x: c.x, y: yHole, z: c.z }, deep: H.deep, exit: { x: sx, y: floorAt(sx) + sit, z: c.z }, ahead: { x: sx + 1, y: floorAt(sx + 1) + sit, z: c.z }, out };
  return floor - 0.3;
}

/**
 * The trebuchet. A feeder at the end of the track drops one marble at a time into the cup at the end of the arm. The arm
 * turns on an axle that runs along the track, so it swings in the upright plane across it: cocked, the cup hangs low
 * under the feeder (`rest`, an angle from the piece's right, counterclockwise seen from behind); it swings out to the
 * left, up and over, and stops dead at `stop`, and the marble flies on out of the cup, to the right, into a funnel.
 * `arm`: from the axle to the middle of a marble in the cup. `q`: the throw, as v*v/g. `drop`: from the feeder's waiting
 * spot down to a marble in the cup; `side`: how far right of the feeder that marble sits (it lands just left of it and
 * rolls into the cup's corner). The funnel is where the marble has fallen `fall` from the top of its flight, so it comes
 * down steeply: rim radius `r`, `deep` from rim to throat, throat radius `throat`; `aim` is how far past its middle the
 * marble is meant to come down; its clear screen is `low` high on the near side and `screen` on the far side. `fit` corrects for where the
 * engine actually lands a marble (measured: see test/throwers.test.ts). `cw`: the counterweight's arm (drawing only).
 * `meter`: how far before the feeder a barrier holds the queue back, so only a few press on the feeder's drum.
 */
export const TREB = {
  arm: 3.0, rest: (250 * Math.PI) / 180, stop: (150 * Math.PI) / 180, q: 8.5, drop: 1.1, side: 0.1,
  funnel: { fall: 2.0, r: 1.6, deep: 1.1, throat: 0.5, aim: 0.75, screen: 2.0, low: 0.5 },
  fit: { z: 0.15, y: 0 }, cw: 1.1, meter: 1.0,
};

/** Where things are, relative to the end of the track in (heading +x, the feeder's waiting spot `wait`, then the cup, the axle and the funnel). */
export function trebuchetLayout(feedAhead: number, waitY: number) {
  const T = TREB, F = T.funnel, g = 9.81, k = 0.12;   // Earth's gravity and marble drag: the flight is the same on every world
  // A marble in the cup sits against its back wall, MR ahead of the arm's line (ahead: the way the cup swings, which is
  // (sin a, -cos a) across and up at angle a).
  const rest = { x: feedAhead, y: waitY - T.drop, z: T.side };
  const pivot = { x: rest.x, y: rest.y + MR * Math.cos(T.rest) - T.arm * Math.sin(T.rest), z: rest.z - MR * Math.sin(T.rest) - T.arm * Math.cos(T.rest) };
  const launch = { y: pivot.y + T.arm * Math.sin(T.stop) - MR * Math.cos(T.stop), z: pivot.z + T.arm * Math.cos(T.stop) + MR * Math.sin(T.stop) };
  // The flight, with the engine's drag (velocity scaled down by 1/(1 + k dt) each step), from the launch point.
  const v = Math.sqrt(T.q * g), dt = 1 / 600, path: { y: number; z: number }[] = [];
  // The cup's point the marble sits at moves along the swing at arm * omega = v, and inward at MR * omega.
  const vin = (v * MR) / T.arm;
  let z = launch.z, y = launch.y, vz = v * Math.sin(T.stop) - vin * Math.cos(T.stop), vy = -v * Math.cos(T.stop) - vin * Math.sin(T.stop), land = { y: 0, z: 0 };
  let top = -Infinity;
  for (let t = 0; t < 5; t += dt) {
    path.push({ y, z }); top = Math.max(top, y);
    if (y < top - F.fall) { land = { y, z }; break; }
    vy -= g * dt; vz /= 1 + k * dt; vy /= 1 + k * dt; z += vz * dt; y += vy * dt;
  }
  // The cone's surface under the landing marble, and so its rim.
  const slope = F.deep / (F.r - F.throat), surf = land.y + T.fit.y - MR * Math.sqrt(1 + slope * slope);
  const cz = land.z - F.aim - T.fit.z, rim = surf + slope * (F.r - F.aim), throatY = rim - F.deep;
  return { rest, pivot, launch, path, land, funnel: { x: rest.x, y: rim, z: cz }, throatY, start: throatY - 0.35 };
}

function trebuchet(geom: PieceGeom, L: ReturnType<typeof trebuchetLayout>) {
  const F = TREB.funnel, c = L.funnel;
  // The funnel: a cone, and a throat down into the clear tube the track out starts with. The machine adds solid blocks
  // under the cone, where marbles land hard.
  geom.extras.push(revolve([[F.r + 0.05, c.y + 0.05], [F.r, c.y], [F.throat, L.throatY], [F.throat, L.start - 0.25]], c.x, c.z, 0xfdfdfd));
  // A clear screen above the rim, low on the side the marble flies in over, tall on the far side.
  const N = 32, sv: number[] = [], si: number[] = [];
  for (let k = 0; k <= N; k++) {
    const a = (k / N) * Math.PI * 2, x = c.x + Math.cos(a) * F.r, z = c.z + Math.sin(a) * F.r, h = F.low + (F.screen - F.low) * (1 + Math.sin(a)) / 2;
    sv.push(x, c.y - 0.02, z, x, c.y + h, z);
    if (k < N) si.push(2 * k, 2 * k + 2, 2 * k + 1, 2 * k + 1, 2 * k + 2, 2 * k + 3);
  }
  geom.extras.push({ verts: sv, idx: si, color: 0xcfeaff, clear: true });
  // Room: the arm's swing, the counterweight's, the flight and the funnel.
  const p = L.pivot;
  for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; geom.blobs.push({ x: p.x, y: p.y + Math.sin(a) * TREB.arm, z: p.z + Math.cos(a) * TREB.arm, r: 0.6 }); }
  geom.blobs.push({ x: p.x, y: p.y, z: p.z, r: TREB.cw + 0.5 });
  for (let i = 0; i < L.path.length; i += 40) geom.blobs.push({ x: p.x, y: L.path[i].y, z: L.path[i].z, r: 0.5 });
  geom.blobs.push({ x: c.x, y: c.y - 0.4, z: c.z, r: F.r + 0.2 }, { x: c.x, y: c.y + 1.0, z: c.z + 0.6, r: 1.2 });
  return Math.min(L.rest.y - 0.6, p.y - TREB.cw - 0.5);
}

/**
 * The jack-in-the-box. The track comes in through an air brake and a gate, and ends at a slot in the back of the clown's
 * hat, which stands in the box under the lid. The hat is a kinematic body that moves only along a line leaning `lean`
 * forward from upright: a floor square to that line and four walls along it, cut level at the top (`rim`, under the
 * lid). Its floor falls toward the front, so marbles that drop in gather there. The first one starts the tune; when it
 * ends the gate shuts, the lid flies open and the hat shoots `rise` up the line, faster and faster, and stops dead:
 * the marbles fly on out of its mouth (the walls run the way they go, so nothing touches them) in an arc forward, and
 * land in a tall clear catch tray that narrows into the track out. `q`: the throw, as v*v/g. Sizes: `x`, `z` half the
 * floor along and across; `wall`, `floor` thicknesses; `slot` half the width of the slot in the back wall; the back
 * wall stands `gap` in front of the track's end; the floor's back edge is `sill` below the slot's bottom. The tray is
 * placed where marbles have fallen `fall` from the top of their flight, centered `aim` past the forecast landing.
 */
export const JACK = {
  lean: (25 * Math.PI) / 180, x: 0.6, z: 0.6, wall: 0.1, floor: 0.12, slot: 0.55, gap: 0.1, sill: 0.7, lid: 0.3, rise: 4.4, q: 7, flare: (18 * Math.PI) / 180,
  tray: { fall: 1.6, half: 1.5, back: 2.0, ahead: 2.4, taper: 1.9, wall: 2.6, fall2: 0.35 }, aim: 0, fit: -0.1,
};

/** Where things are, relative to the end of the track in (its trough's axis): the hat's floor (top, middle) at rest, the throw, and the tray. */
export function jackLayout() {
  const J = JACK, sn = Math.sin(J.lean), cs = Math.cos(J.lean), d = { x: sn, y: cs }, t = { x: cs, y: -sn };
  const slotY = -R - 0.05;                                         // the slot's bottom, just under the trough's bottom
  const B = { x: J.gap, y: slotY };                                // the back wall's inner face, at the slot's bottom
  const back = { x: B.x - (J.sill / cs) * sn, y: B.y - J.sill };  // ...and down at the floor's back edge
  const O = { x: back.x + J.x * t.x, y: back.y + J.x * t.y };      // the floor's middle (its top)
  const rim = R * Math.cos(OPEN_MAX) + J.lid - 0.05;               // the walls' level tops, just under the lid (which clears the open trough's walls)
  // The throw: from a little in front of the floor's middle (marbles gather at the front), up the line.
  const g = 9.81, k = 0.12, v = Math.sqrt(J.q * g), dt = 1 / 600, path: { x: number; y: number }[] = [];
  let x = O.x + 0.25 * t.x + (MR + 0.1) * d.x + J.rise * d.x, y = O.y + 0.25 * t.y + (MR + 0.1) * d.y + J.rise * d.y, vx = v * d.x, vy = v * d.y, top = -Infinity, land = { x: 0, y: 0 };
  for (let s = 0; s < 5; s += dt) {
    path.push({ x, y }); top = Math.max(top, y);
    if (y < top - J.tray.fall) { land = { x, y }; break; }
    vy -= g * dt; vx /= 1 + k * dt; vy /= 1 + k * dt; x += vx * dt; y += vy * dt;
  }
  const mid = land.x + J.aim + J.fit, floorY = land.y - MR - 0.2;
  return { d, t, O, rim, slotY, path, land, tray: { x0: mid - J.tray.back, x1: mid + J.tray.ahead + J.tray.taper, y0: floorY, y1: floorY - J.tray.fall2 } };
}

/**
 * The hat's solid parts, as point lists for convex hulls, in the piece's own directions (x forward, y up, z right) from the
 * middle of the top of its floor: the floor, the front wall, the sides, and the back either side of the slot and under it.
 * Walls rise along the hat's line, cut level `rimUp` above the floor's middle; the front wall (and the sides' front edges)
 * lean `flare` further forward: in flight, gravity bends the marbles toward the front, and a front wall along the line
 * dragged them back as they slid out along it (they fell back in). `slotFoot`: the slot's bottom, above the floor's middle.
 */
export function jackHat(rimUp: number, slotFoot: number): number[][] {
  const J = JACK, sn = Math.sin(J.lean), cs = Math.cos(J.lean), W = J.wall, X = J.x, Z = J.z;
  const d = [sn, cs], d2 = [Math.sin(J.lean + J.flare), Math.cos(J.lean + J.flare)];
  const P = (u: number, h: number, w: number) => [u * cs + h * sn, -u * sn + h * cs, w];
  const up = (q: number[], dir: number[], to: number) => { const k = (to - q[1]) / dir[1]; return [q[0] + k * dir[0], to, q[2]]; };
  const wall = (us: [number, number], ws: [number, number], to: number, front: boolean) => {
    const pts: number[] = [];
    for (const u of us) for (const w of ws) { const foot = P(u, -J.floor, w); pts.push(...foot, ...up(foot, front && u === us[1] ? d2 : d, to)); }
    return pts;
  };
  // A skirt hanging below the back of the floor, in the back wall's plane (hidden): as the hat rises it slides past the end
  // of the track in and keeps the queue there, so nothing rolls off into the empty box while the hat is up, even if the
  // gate could not come down (a stream pressing on it never leaves it a gap). It slides in its own plane: it pinches nothing.
  const skirt = () => { const pts: number[] = []; for (const u of [-X - W, -X]) for (const w of [-Z - W, Z + W]) for (const h of [-J.floor, -J.floor - J.rise + J.sill / cs - 0.6]) pts.push(...P(u, h, w)); return pts; };
  const floor: number[] = [];
  for (const u of [-X - W, X + W]) for (const w of [-Z - W, Z + W]) for (const h of [0, -J.floor]) floor.push(...P(u, h, w));
  const front: number[] = [];
  for (const u of [X, X + W]) for (const w of [-Z - W, Z + W]) { const foot = P(u, -J.floor, w); front.push(...foot, ...up(foot, d2, rimUp)); }
  return [floor, front, wall([-X - W, X + W], [Z, Z + W], rimUp, true), wall([-X - W, X + W], [-Z - W, -Z], rimUp, true),
    wall([-X - W, -X], [-Z - W, -J.slot], rimUp, false), wall([-X - W, -X], [J.slot, Z + W], rimUp, false), wall([-X - W, -X], [-J.slot, J.slot], slotFoot, false), skirt()];
}

function jack(geom: PieceGeom, samples: RawPt[]): number {
  const J = JACK, out = samples.findIndex(s => s.brk), E = samples[out - 1], X = samples[out], L = jackLayout(), T = L.tray;
  const at = (p: { x: number; y: number }) => ({ x: E.x + p.x, y: E.y + p.y, z: E.z });
  // The catch tray: tall clear walls, narrowing into the track out, its floor the V a tray has. The machine adds solid slabs under it where marbles land.
  geom.extras.push({ ...tray(E.x + T.x0, X.x, E.z, J.tray.half, E.y + T.y0, X.y - R, 0x7fb7d9, true, J.tray.taper, J.tray.wall), clear: true });
  // A clear plate across the top of the narrows, as on the bullfrog's pond: bouncing marbles flew out over it.
  geom.extras.push({ ...box(X.x - 0.04, X.x, X.y + 0.6, X.y - R + J.tray.wall, -R - 0.1, R + 0.1, 0xcfe8ff), clear: true });
  // Room: the box, the hat's way up, the flight and the tray.
  const O = at(L.O);
  geom.blobs.push({ x: O.x, y: O.y - 0.2, z: E.z, r: 1.3 }, { x: O.x + 0.3, y: O.y - 1.1, z: E.z, r: 1.1 });
  for (let s = 1; s <= J.rise + 1.8; s += 0.8) geom.blobs.push({ x: O.x + s * L.d.x, y: O.y + s * L.d.y + 0.6, z: E.z, r: 1.0 });
  for (let i = 0; i < L.path.length; i += 40) geom.blobs.push({ ...at(L.path[i]), r: 0.6 });
  for (let x = T.x0 + 0.8; x < T.x1 - J.tray.taper; x += 1.0) for (const z of [-0.8, 0.8]) geom.blobs.push({ x: E.x + x, y: E.y + T.y0 + 0.7, z: E.z + z, r: 1.0 });
  // Where the tray's floor runs straight (its middle line), for the solid slabs the machine puts under it.
  const xb = X.x - J.tray.taper, yb = E.y + T.y0 + ((X.y - R - (E.y + T.y0)) * (xb - (E.x + T.x0))) / (X.x - (E.x + T.x0));
  geom.machine = { kind: 'jack', hat: O, gate: { x: E.x - 0.5, y: E.y - R, z: E.z }, tray: [{ x: E.x + T.x0, y: E.y + T.y0, z: E.z }, { x: xb, y: yb, z: E.z }], out };
  return Math.min(O.y - 1.6, E.y + T.y1 - 0.4);
}

/**
 * Pinball: a covered pinball table. Marbles land at the top, run through three rollover lanes (each lights when a
 * marble rolls through it; light all three for a jackpot), bounce off three pop bumpers (springy: restitution 0.7, no
 * friction; they shake from side to side, as Plinko's pegs do, if marbles ever stop among them), and come down to two flippers over the drain. Above each flipper a slingshot (a springy wedge) turns
 * marbles running down the side wall in toward the middle.
 * - The flippers (src/core/pinball.ts) lie across the table and slope down toward the drain between their tips, so a
 *   marble on one rolls off its tip into the drain. Sometimes one swings up and knocks the marble back up the table;
 *   each marble is knocked back at most twice, so every marble gets home.
 * - Nothing can be pinched by a flipper: behind its pivot the slingshot and the filler under it meet the pivot's round
 *   end, which a flipper turning never leaves; under a flipper at rest the filler's face opens away from it at `gape`,
 *   too narrow there for a marble, so one that got in while it was up is squeezed out past the tip as it comes down.
 * - Every gap, bumper to bumper, bumper to wall and between the lane posts, is about two marbles or more. The first
 *   bumper is off the middle line every marble arrives on (a fast one bounced straight back up the track).
 * All positions are [along from where the slope starts, across]; z > 0 is the right side, the left mirrors it.
 * `flip`: pivot `u` along and `z` across, `len` pivot to tip, round ends `r0` and `r1`, `high` tall; at rest each
 * points `rest` below straight across, and swings `swing` up. `sling`: the slingshot's corner on the wall and its
 * point, along from the pivot. `gape`: the filler's face under a flipper, this much steeper than the flipper.
 * `drain`: half the drain's width where the filler under the flippers ends.
 */
export const PINBALL = { back: -0.3, start: 0.35, len: 5.6, slope: 0.33, below: 0.15, halfWide: 1.8, narrow: 2.2, wall: 0.6, lid: 0.58,
  r: 0.3, high: 0.4, at: [[2.1, -0.8], [2.1, 0.8], [3.05, 0.12], [4.25, -0.1]] as number[][],
  lanes: { z: 0.62, u0: 0.6, u1: 1.3, half: 0.07, lights: [-1.21, 0, 1.21] },
  flip: { u: 5.6, z: 1.45, len: 0.9, r0: 0.14, r1: 0.07, high: 0.3, rest: (27 * Math.PI) / 180, swing: (50 * Math.PI) / 180 },
  sling: { top: [-1.6, 1.8], point: [-0.95, 1.12] }, gape: (18 * Math.PI) / 180, drain: 0.55 };
const pinballLength = () => PINBALL.start + PINBALL.len + PINBALL.narrow;

/** A pinball flipper's direction at rest, [along, across], from its pivot to its tip. `side` 1 is the right flipper (z > 0), -1 the left. */
export const flipperRest = (side: number) => [Math.sin(PINBALL.flip.rest), -side * Math.cos(PINBALL.flip.rest)];

/**
 * The fixed parts of the table round one flipper, as outlines in plan ([along from the slope's start, across]):
 * the slingshot, from the wall in to its point and back to the pivot's round end; and the filler under the flipper,
 * from the pivot down to the drain and back up the narrowing wall. Each is convex.
 */
export function pinballSides(side: number) {
  const P = PINBALL, F = P.flip, W = P.halfWide, u = F.u, z = F.z * side, ring = F.r0 + 0.005;
  // Points on the pivot's round end that the flipper never sweeps (behind it at every angle it turns through).
  const at = (deg: number) => [u + ring * Math.cos((deg * Math.PI) / 180), z + side * ring * Math.sin((deg * Math.PI) / 180)];
  const B = at(120), C = at(40), wallAt = [u, side * W];
  const slant = [Math.sin(F.rest + P.gape), -side * Math.cos(F.rest + P.gape)], k = (Math.abs(C[1]) - P.drain) / Math.cos(F.rest + P.gape);
  const Fd = [C[0] + k * slant[0], C[1] + k * slant[1]], X = [u + P.narrow, side * R];
  const sling = [[u + P.sling.top[0], side * P.sling.top[1]], [u + P.sling.point[0], side * P.sling.point[1]], B, wallAt];
  const under = [wallAt, C, Fd, X];
  return side > 0 ? { sling, under } : { sling: sling.reverse(), under: under.reverse() };
}

function pinball(geom: PieceGeom, samples: RawPt[]): number {
  const P = PINBALL, { E, X, yB, out } = board(geom, samples, P), v: number[] = [], ix: number[] = [];
  const x0 = E.x + P.start, floor = (x: number) => yB(x) - 0.02, top = (x: number) => yB(x) + P.lid - 0.02;
  const plan = (o: number[][]) => o.map(([u, z]) => [x0 + u, z]);
  // (The pop bumpers belong to the machine, which shakes them if marbles jam among them.)
  // Slingshots: springy wedges from the side walls to just behind the flippers.
  for (const side of [-1, 1]) prism(plan(pinballSides(side).sling), floor, top, v, ix);
  geom.extras.push({ verts: v, idx: ix, color: 0xff4f8b, solid: true, kick: true });
  // The rollover lanes' posts: slim, pointed at both ends, floor to cover, slick.
  const pv: number[] = [], pi: number[] = [], L = P.lanes;
  for (const z of [-L.z, L.z]) prism(plan([[L.u0, z], [L.u0 + 0.15, z - L.half], [L.u1 - 0.15, z - L.half], [L.u1, z], [L.u1 - 0.15, z + L.half], [L.u0 + 0.15, z + L.half]]), floor, top, pv, pi);
  geom.extras.push({ verts: pv, idx: pi, color: 0xffd23f, solid: true, slick: true });
  // The fillers under the flippers, down to the drain.
  const fv: number[] = [], fi: number[] = [];
  for (const side of [-1, 1]) prism(plan(pinballSides(side).under), floor, top, fv, fi);
  geom.extras.push({ verts: fv, idx: fi, color: 0x3b2f7a, solid: true });
  geom.machine = { kind: 'pinball', o: { x: x0, y: yB(x0), z: 0 }, slope: P.slope, out };
  return yB(X.x) - 0.1;
}

/**
 * Rocky road (id rough): a wide covered board like a dry creek bed. Boulders stand in it, round and slick, from the floor
 * to the cover, each on a low round mound; pebbles are scattered between. A marble that hits a boulder glances off or
 * bounces back up the slope, and pebbles and mounds make every marble wobble and wander.
 * - Pebbles and mounds are low and long: the steepest one gets along the board (`high` * pi / 2 / `long`, and the same
 *   for a mound) is well under the board's `slope`, so the floor falls everywhere along the board. There is no hollow a
 *   marble can stop in, and no face it can stop against.
 * - Where two bumps overlap the floor is the higher of the two, which leaves a crease between them. A crease next to a
 *   boulder held marbles for good (they leaned on the boulder with a foot in the crease), so no pebble comes within
 *   `clear` of a boulder's middle: round a boulder there is only its own mound, falling away from it on every side.
 * - Every gap, boulder to boulder and boulder to wall, is about two marbles or more: two marbles side by side can lean
 *   on each other across a narrower gap and stay there. The first boulder is off the middle line every marble arrives on.
 * - The board is wider than the pinball board, so its narrowing is longer too (keep tapers gentle: marbles arch across).
 * Pebbles: rows `every` apart along the board, `pitch` apart across, every other row offset by half a pitch.
 * `rocks`: [along from where the slope starts, across].
 */
export const ROUGH = { back: -0.3, start: 0.35, len: 6.6, slope: 0.25, below: 0.15, halfWide: 2.0, narrow: 3.4, wall: 0.6, lid: 0.58, high: 0.055, long: 0.55, wide: 0.24,
  every: 0.45, pitch: 0.55, rock: 0.26, mound: 0.85, moundHigh: 0.09, clear: 0.78, rocks: [[1.0, 0.35], [2.15, -0.85], [2.15, 0.85], [3.3, 0.0], [4.45, -0.85], [4.45, 0.85], [5.6, 0.1]] };
const roughLength = () => ROUGH.start + ROUGH.len + ROUGH.narrow;

/** The cobbles' middles, [along from where the slope starts, across]: a staggered grid, less those that come within `clear` of a boulder. */
export function cobbleSpots(): number[][] {
  const P = ROUGH, out: number[][] = [];
  for (let u = P.long, r = 0; u <= P.len - P.long + 1e-6; u += P.every, r++) {
    const n = r % 2 ? 6 : 7;
    for (let k = 0; k < n; k++) {
      const z = (k - (n - 1) / 2) * P.pitch;
      if (Math.abs(z) + P.wide > P.halfWide - 0.05) continue;
      // The nearest point of the cobble's outline to each boulder's middle.
      const near = P.rocks.some(([ru, rz]) => Array.from({ length: 32 }, (_, j) => (j / 32) * 2 * Math.PI).some(a => Math.hypot(u + Math.cos(a) * P.long - ru, z + Math.sin(a) * P.wide - rz) < P.clear) || Math.hypot((u - ru) / P.long, (z - rz) / P.wide) < 1);
      if (!near) out.push([u, z]);
    }
  }
  return out;
}
let spots: number[][] | null = null;

/** How high the cobbles are at (u along from the track's end, z across): the highest of the cobbles and the boulders' round mounds there. */
export function cobbles(u: number, z: number): number {
  const P = ROUGH, bell = (r: number, h: number) => (r < 1 ? h * Math.cos((Math.PI / 2) * r) ** 2 : 0);
  let h = 0;
  u -= P.start;
  for (const [x, zc] of (spots ??= cobbleSpots())) h = Math.max(h, bell(Math.hypot((u - x) / P.long, (z - zc) / P.wide), P.high));
  for (const [x, zc] of P.rocks) h = Math.max(h, bell(Math.hypot(u - x, z - zc) / P.mound, P.moundHigh));
  return h;
}

/** A lumpy stone round (x, y, z): an upright egg no wider than `r` and `h` from its middle to its top and bottom, its surface pushed in by up to a tenth in a pattern set by `seed`. */
function stone(x: number, y: number, z: number, r: number, h: number, seed: number, verts: number[], idx: number[]) {
  const rings = 9, around = 16, base = verts.length / 3;
  const dent = (i: number, j: number) => 1 - 0.1 * (0.5 + 0.5 * Math.sin(1.7 * i + 2.3 * j + 1.3 * seed) * Math.cos(0.9 * j - 1.1 * i + seed));
  for (let i = 0; i <= rings; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / rings, rr = Math.cos(a) * r, yy = y + Math.sin(a) * h;
    for (let j = 0; j < around; j++) { const b = (2 * Math.PI * j) / around, d = i === 0 || i === rings ? 1 : dent(i, j); verts.push(x + Math.cos(b) * rr * d, yy, z + Math.sin(b) * rr * d); }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < around; j++) {
    const a = base + i * around + j, b = base + i * around + ((j + 1) % around), c = a + around, d = b + around;
    idx.push(a, c, b, b, c, d);
  }
}

function rough(geom: PieceGeom, samples: RawPt[]): number {
  const P = ROUGH, lid = P.lid + Math.max(P.high, P.moundHigh);
  spots = null;
  const { E, X, yB } = board(geom, samples, { ...P, lid, lumps: cobbles });
  // Each boulder is felt as an upright round post from the floor to the cover (a marble meets a smooth upright face,
  // so it can never be wedged under a bulge) and drawn as a lumpy stone inside that post.
  const v: number[] = [], ix: number[] = [], sv: number[] = [], si: number[] = [];
  P.rocks.forEach(([u, z], n) => {
    const x = E.x + P.start + u, y0 = yB(x) - 0.02, y1 = yB(x) + lid - 0.02;
    prism(Array.from({ length: 14 }, (_, k) => [x + Math.cos((k / 14) * Math.PI * 2) * P.rock, z - Math.sin((k / 14) * Math.PI * 2) * P.rock]), q => yB(q) - 0.02, q => yB(q) + lid - 0.02, v, ix);
    stone(x, (y0 + y1) / 2, z, P.rock - 0.015, (y1 - y0) / 2, n, sv, si);
  });
  geom.extras.push({ verts: v, idx: ix, color: 0x8a8f99, hidden: true, slick: true });
  geom.extras.push({ verts: sv, idx: si, color: 0x8d8a84, solid: true, slick: true });
  return yB(X.x) - 0.1;
}

/**
 * The holding pen of the pile-up gate and the dominoes: a covered board with a gate across it `gate` along from the
 * track's end, then a long gentle narrowing, the same as the race start's (a short steep one jams).
 * The track steepens on its way in: on the standard slope, two slow marbles side by side can lean on each other and stand still.
 */
export const HOLD = { back: -0.3, start: 0.1, len: 2.55, slope: 0.3, below: 0.15, halfWide: 1.3, narrow: 3.0, wall: 0.6, lid: 0.7, cover: 0.5, gate: 2.5 };
const holdLength = () => HOLD.start + HOLD.len + HOLD.narrow;

function hold(geom: PieceGeom, samples: RawPt[]): Hold & { E: RawPt; out: number; low: number } {
  const { E, X, yB, out } = board(geom, samples, HOLD), x = E.x + HOLD.gate;
  return { gate: { x, y: yB(x), z: 0 }, back: HOLD.gate + 0.3, halfWide: HOLD.halfWide, E, out, low: yB(X.x) - 0.1 };
}

/**
 * The dominoes: their size (height, thickness, width), spacing, and the deck they stand on, `deck` above the track's
 * line where the pen begins. They run forward along the left edge (`lane` from the
 * middle), round one wide half circle, and back along the right. (Tighter turns wedged: the inner edges of neighbors met.) The flap hangs from `hinge` (that far back from the track's end, and that far above the deck).
 * The deck starts over the last of the track in, so its underside must clear the top of the trough there: at 0.4 a fast
 * marble riding up the trough's wall ran into its back edge and stopped dead under the flap, and the queue behind it
 * stood still for good.
 */
export const DOMINO = { high: 0.55, thick: 0.08, wide: 0.42, gap: 0.25, lane: 0.85, deck: 0.95, hinge: { back: 0.9, up: 1.0 }, first: 0.13, turn: 2.2, last: -0.2 };

/** Where the dominoes stand: evenly spaced along a U. `x0` is the flap's hinge, `x` the track's end. */
function dominoRow(x0: number, x: number, y: number): (Vec & { a: number })[] {
  const D = DOMINO, r = D.lane, path: { len: number; at(s: number): { x: number; z: number; a: number } }[] = [];
  const a = x0 + D.first, b = x + D.turn, e = x + D.last;
  path.push({ len: b - a, at: s => ({ x: a + s, z: -r, a: 0 }) });
  path.push({ len: Math.PI * r, at: s => ({ x: b + Math.sin(s / r) * r, z: -Math.cos(s / r) * r, a: s / r }) });
  path.push({ len: b - e, at: s => ({ x: b - s, z: r, a: Math.PI }) });
  const total = path.reduce((t, p) => t + p.len, 0), n = Math.round(total / D.gap), out: (Vec & { a: number })[] = [];
  for (let k = 0; k <= n; k++) {
    let s = (total * k) / n, i = 0;
    while (i < path.length - 1 && s > path[i].len) s -= path[i++].len;
    out.push({ ...path[i].at(s), y });
  }
  return out;
}

function dominoes(geom: PieceGeom, samples: RawPt[]): number {
  const D = DOMINO, { E, out, low, ...pen } = hold(geom, samples), y = E.y + D.deck, x0 = E.x - D.hinge.back;
  geom.machine = { kind: 'dominoes', ...pen, hinge: { x: x0, y: y + D.hinge.up, z: 0 }, deck: { x: x0 + 0.05, y, z: 0 }, tiles: dominoRow(x0, E.x, y), out };
  for (let x = x0 + 0.5; x < E.x + D.turn + D.lane; x += 0.8) for (const z of [-0.75, 0.75]) geom.blobs.push({ x, y: y + 0.4, z, r: 0.7 });
  return low;
}

/**
 * The bullfrog's jaw, in its own frame (hinge at the throat, the mouth toward -x): `long` along, `wide` across (halves),
 * the lip's height, the sides' height (as tall as the throat: a full mouthful thrown about by the hops went over lower
 * sides), the frog's middle `behind` the hinge; `drop` from the track's bottom to the jaw's floor;
 * the tray under the spit, `under` the jaw's floor.
 */
/** The pond under the bullfrog: how far back it reaches past the end of the track, half its width, how long it takes to narrow into the track, and how high its clear sides are. */
export const FROG_POND = { behind: 0.5, half: 2.4, taper: 3.5, wall: 3.0 };
export const FROG = { long: 1.3, wide: 0.55, lip: 0.45, sides: 1.3, behind: 0.4, drop: 0.62, gap: 0.05, under: 1.75, tray: 2.0, fall: 0.3 };

/**
 * The race start: a pen behind the start of the track, its floor sloping down into the track. Racers
 * line up in two rows of five behind a gate; the pen narrows into the track beyond the gate, so when
 * it lifts they all jostle in together. Lengths from the start of the track, back the way it comes.
 */
export const PEN = { back: 4.6, gate: 3.1, narrow: 3.0, halfWide: 1.3, slope: 0.3, wall: 0.6, rows: [3.45, 3.95], across: 0.5 };   // a long, gentle narrowing: a short steep one jams

/**
 * The lazy Susan: how far its pockets' middles are from the middle, the radius of its fence, how far a
 * marble falls from the feeder into a pocket, how many pockets, how far their floors lean outward,
 * and where the track starts again beyond the gap in the fence.
 */
export const SUSAN = { pocket: 1.2, fence: 1.8, drop: 0.7, pockets: 8, lean: 0.18, out: 2.7, gap: 0.33 };

/** The tornado's spiral: its radius and how steeply it climbs (rise per unit along it), and how far in the climb starts. Two turns climb about as high as an air lift. */
export const TORNADO = { radius: 1.1, grade: 0.55, lead: 1.6 };

/** The gumball machine: the spiral's radius and slope, how far below the feeder's floor its catch tray starts, how far it falls, how far beyond the waiting spot it ends, and how much less room than the glass the globe takes (see its room below). */
export const GUMBALL = { spiral: 0.95, slope: 0.26, drop: 0.9, fall: 0.5, tray: 1.9, glassRoom: 0.15 };

/** Pieces that bounce marbles off a row of pads, from a feeder: their pads and catch tray. */
export const BOUNCERS: Record<string, { pads: typeof DRUM_PADS; tray: typeof DRUM_TRAY }> = {
  drums: { pads: DRUM_PADS, tray: DRUM_TRAY },
};

/*
 * The feeder: how marbles are handed to a mechanism one at a time, each from a standstill. The
 * track ends at an upright drum with two marble-sized slots cut in its lower half. The marble
 * at the front of the queue rolls into the slot facing it; the drum makes a half turn and
 * carries it round to a trapdoor; the trapdoor opens. Marbles queueing behind can push and
 * pile up as they like: the drum just turns past them.
 */
export const FEED = {
  ahead: 0.83,       // from the end of the track to the middle of the marble waiting over the trapdoor
  floor: R + 0.09,   // the floor's depth below the track's axis, measured at the trapdoor's near edge
  slope: 0.12,       // the fixed half of the floor slopes down toward the trapdoor, so a marble never stops short of the slot
  rest: MR - 0.04,   // height of that marble's middle above the floor (the trapdoor leans toward the wall, so it settles there)
  drumR: 0.5, high: 1.0,
  slotAt: 0.28, slotHalf: 0.23,   // where a marble sits in a slot, and half the slot's width
  ease: 0.035,                    // how much wider each side of a slot's mouth is at the rim
  slotHigh: 0.76,                 // slots are open to this height: enough for a marble riding high on its neighbors to get in, too little for a second one on top
  wallR: 0.53, wallT: 0.06, dropAt: 0.31, tip: 0.12,
};

/** The fixed parts of a feeder: the floor on the near side, and a wall round the drum. `ux, uz` is the way the track is heading at its end, E. */
function feederShell(E: Vec, ux: number, uz: number, floorY: number): MeshData[] {
  const F = FEED, mid = F.ahead - F.dropAt, cx = E.x + ux * mid, cz = E.z + uz * mid, out = F.wallR + F.wallT;
  const slab = (a0: number, a1: number, s0: number, s1: number, y0: number, y1: number, hidden: boolean): MeshData => {
    // a along the heading from E, s across it
    const xs = [E.x + ux * a0 - uz * s0, E.x + ux * a1 - uz * s1], zs = [E.z + uz * a0 + ux * s0, E.z + uz * a1 + ux * s1];
    return { ...box(Math.min(...xs), Math.max(...xs), y0, y1, Math.min(...zs), Math.max(...zs), 0xfdfdfd), hidden };
  };
  // The far half of the wall is a half cylinder. Only its inside face matters.
  const SEG = 16, h = Math.atan2(uz, ux), verts: number[] = [], idx: number[] = [];
  for (let k = 0; k <= SEG; k++) {
    const a = h - HALF + (Math.PI * k) / SEG, x = cx + Math.cos(a) * F.wallR, z = cz + Math.sin(a) * F.wallR;
    verts.push(x, floorY - 0.06, z, x, floorY + F.high, z);
    if (k < SEG) idx.push(2 * k, 2 * k + 2, 2 * k + 1, 2 * k + 1, 2 * k + 2, 2 * k + 3);
  }
  // The fixed half of the floor: a slab whose top slopes down toward the trapdoor.
  // (It and the side walls reach back under the end of the track, which is cut off at a slant, so there is no gap to fall through.)
  const ramp = slab(-0.45, mid - 0.02, -out, out, floorY - 0.06, floorY, false);
  for (let i = 0; i < 8; i++) {
    const along = (ramp.verts[3 * i] - E.x) * ux + (ramp.verts[3 * i + 2] - E.z) * uz;
    ramp.verts[3 * i + 1] += (mid - 0.02 - along) * F.slope;
  }
  return [
    ramp,
    // Side walls, no wider apart than the track, so a marble cannot tuck in beside the drum where no slot can reach it.
    slab(-0.45, mid - 0.17, -out, -F.drumR, floorY - 0.06, floorY + F.high, true),
    slab(-0.45, mid - 0.17, F.drumR, out, floorY - 0.06, floorY + F.high, true),
    slab(mid - 0.17, mid, -out, -F.wallR, floorY - 0.06, floorY + F.high, true),
    slab(mid - 0.17, mid, F.wallR, out, floorY - 0.06, floorY + F.high, true),
    { verts, idx, color: 0xfdfdfd, hidden: true },
  ];
}

/*
 * Ferris wheel. The track turns right into the bottom of the wheel and stops over the path of
 * the buckets. The wheel turns in the upright plane that runs along the piece's heading, so its
 * top moves forward. Buckets tip marbles out sideways at the top into a tray, and the track
 * carries on from there.
 */
const WHEEL_R = 4.0, WHEEL_ASIDE = 1.2;      // the track out runs this far to the side of the wheel, clear of the buckets

/** The Ferris and hamster wheels' path. */
function wheelPath(t: Turtle) {
  // In along the piece's heading, then a right turn into the bottom of the wheel, in a clear tube marbles queue in.
  t.run(0.6); t.tube = true; t.turn(-HALF, 1.0, 0.2, 0.5).run(0.5, 0.2, 0.45); t.tube = false;
  // The track picks up beside the top of the wheel, facing the original way again.
  // (Heading is now "right", so "forward" here is across the wheel and "side" is back along the piece.)
  const rise = -FEED.floor - 0.4 + 2 * WHEEL_R - 1.52;
  t.jump(FEED.ahead - WHEEL_ASIDE, rise, -1.5, 0.3);
  t.yaw -= HALF;
  // Marbles tipped out of a car can leave the tray still drifting sideways: a short clear tube straightens them out.
  t.tube = true; t.run(1.2); t.tube = false; t.run(0.6);
}
export const WHEEL_SEATS = 8;
/** Half-sizes of a bucket's inside (along the wheel, across it), its wall height, and how far its floor hangs below the pivot. */
export const BUCKET = { halfLen: 0.5, halfWide: 0.4, wall: 0.48, floor: 0.28 };

/*
 * Gondola (a cable car). The track ends at a feeder over the bottom bullwheel. Cabins (the Ferris wheel's buckets, on a
 * cable) come round under it one after another, and the feeder drops a marble into one as it passes. The cabins climb a
 * steep cable to the top station, tip sideways into a tray on the outside of the loop as they cross it, and come back
 * down the other side. All in the piece's frame, from `o`: the bottom bullwheel's middle, at the height of the cabins'
 * pivots. `r` is the loop's half width; the cabins run level for `foot`, climb `rise` over `climb`, and run level for `top`
 * at the top station, where they tip between `tip` and `untip` along it. `aside` is how far outside the up cable the
 * tray's middle is, `below` how far its floor starts under the cabins' pivots and `fall` how much it falls.
 */
export const GONDOLA = { r: 1.4, foot: 0.8, rise: 8.0, climb: 6.5, top: 3.4, gap: 2.4, tip: [0.9, 1.8], untip: [2.4, 3.3], aside: 1.2, below: 1.5, fall: 0.45, tray: 0.6, cable: 1.6, speed: 1.6 };

type PathBit = { len: number; at(u: number): { x: number; y: number; z: number; yaw: number } };
let gondolaBits: PathBit[] | null = null;
function gondolaPieces(): PathBit[] {
  if (gondolaBits) return gondolaBits;
  const G = GONDOLA, r = G.r, tx = G.foot + G.climb + G.top;
  const line = (a: Vec, b: Vec): PathBit => {
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), yaw = Math.atan2(b.z - a.z, b.x - a.x);
    return { len, at: u => ({ x: a.x + ((b.x - a.x) * u) / len, y: a.y + ((b.y - a.y) * u) / len, z: a.z + ((b.z - a.z) * u) / len, yaw }) };
  };
  // Round a bullwheel (level), from angle a0 down to a1: the loop goes round anticlockwise seen from below, so it heads +x on the +z side.
  const arc = (cx: number, cy: number, a0: number, a1: number): PathBit => ({
    len: r * (a0 - a1),
    at: u => { const a = a0 - u / r; return { x: cx + r * Math.cos(a), y: cy, z: r * Math.sin(a), yaw: Math.atan2(-Math.cos(a), Math.sin(a)) }; },
  });
  const P = (x: number, y: number, z: number) => ({ x, y, z });
  gondolaBits = [
    arc(0, 0, Math.PI, HALF),                                                   // from under the feeder, round to the up cable
    line(P(0, 0, r), P(G.foot, 0, r)),
    line(P(G.foot, 0, r), P(G.foot + G.climb, G.rise, r)),
    line(P(G.foot + G.climb, G.rise, r), P(tx, G.rise, r)),                    // the top station, where cabins tip
    arc(tx, G.rise, HALF, -HALF),
    line(P(tx, G.rise, -r), P(G.foot + G.climb, G.rise, -r)),
    line(P(G.foot + G.climb, G.rise, -r), P(G.foot, 0, -r)),
    line(P(G.foot, 0, -r), P(0, 0, -r)),
    arc(0, 0, -HALF, -Math.PI),
  ];
  return gondolaBits;
}
/** Once round the gondola's loop. */
export function gondolaLength(): number { return gondolaPieces().reduce((t, b) => t + b.len, 0); }
/** Where a cabin's pivot is at distance `s` round the loop from the loading spot under the feeder, which way it is heading, and how far it is tipped (toward the outside of the loop). */
export function gondolaPath(s: number): { x: number; y: number; z: number; yaw: number; tip: number } {
  const bits = gondolaPieces(), L = gondolaLength(), G = GONDOLA;
  let u = ((s % L) + L) % L, i = 0;
  while (i < bits.length - 1 && u > bits[i].len) u -= bits[i++].len;
  const at = bits[i].at(Math.min(u, bits[i].len));
  const ease = (v: number) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };
  const tip = i === 3 ? 2.1 * ease((u - G.tip[0]) / (G.tip[1] - G.tip[0])) * (1 - ease((u - G.untip[0]) / (G.untip[1] - G.untip[0]))) : 0;
  return { ...at, tip };
}

/**
 * The way into the gondola's and the duck's feeders: a clear tube that steepens into the feeder, a little steeper than the
 * drum set's. On the drum set's standard slope a slow pack (a chute after a low start, on Earth) wedged for good in front
 * of the drum, two riding high on one beneath; the drum set and the lazy Susan still do in that layout. With 0.25, about
 * 330 races after 29 lead-ins at three heights each had no jam.
 */
function feedEntry(t: Turtle) { t.run(0.4); t.tube = true; t.run(0.5, 0.25).run(0.5, 0.25, 0.45); t.tube = false; }

function gondolaDraw(t: Turtle) {
  feedEntry(t);
  const G = GONDOLA, ox = FEED.ahead + G.r, tx = ox + G.foot + G.climb + G.top;
  const trayEnd = tx + G.tray, up = -FEED.floor - 0.4 + G.rise - G.below - G.fall + R;
  t.jump(trayEnd, up, G.r + G.aside, 0.3);
  // Marbles tipped out of a cabin can leave the tray still drifting sideways: a short clear tube straightens them out.
  t.tube = true; t.run(1.2); t.tube = false; t.run(0.6);
}

function gondola(geom: PieceGeom, samples: RawPt[]): number {
  const G = GONDOLA, out = samples.findIndex(s => s.brk), E = samples[out - 1], X = samples[out];
  const floorY = E.y - FEED.floor, wait = { x: E.x + FEED.ahead, y: floorY + FEED.rest, z: 0 }, wall = { ...wait, x: wait.x + 0.25 };
  const o = { x: wait.x + G.r, y: floorY - 0.4, z: 0 }, topY = o.y + G.rise, x0 = o.x + G.foot + G.climb;
  geom.extras.push(...feederShell(E, 1, 0, floorY));
  geom.blobs.push({ x: wait.x - FEED.dropAt, y: floorY + 0.5, z: 0, r: 0.8 });
  // The tray at the top station, beside and partly under the cabins on the up side, narrowing into the track again: a
  // marble rolling along the tray's outer edge slipped past a square mouth and off (after a Ferris wheel, at Jupiter's gravity).
  geom.extras.push(tray(x0 + G.tray, X.x, G.r + G.aside, 0.95, topY - G.below, X.y - R, 0xfdfdfd, true, 1.2));
  geom.blobs.push({ x: x0 + G.top / 2, y: topY - G.below + 0.2, z: G.r + G.aside, r: 1.1 });
  // Room for the cabins all the way round, and the cable above them.
  const L = gondolaLength();
  for (let s = 0; s < L; s += 0.6) {
    const p = gondolaPath(s);
    geom.blobs.push({ x: o.x + p.x, y: o.y + p.y, z: o.z + p.z, r: 0.75 }, { x: o.x + p.x, y: o.y + p.y + G.cable * 0.8, z: o.z + p.z * 0.6, r: 0.6 });
  }
  geom.machine = { kind: 'gondola', o, wait, wall, floorY, out };
  return o.y - 0.6;
}

/*
 * Rubber duck. The track ends at a feeder over the end of a bath. A rubber duck waits under it with a hollow in its back
 * (the Ferris wheel's bucket, with a low lip on its left side). Once a marble or two are in, it paddles forward `reach`,
 * wobbles over to its left so they roll off over the lip into the bath, and paddles back. The bath's floor slopes down
 * and narrows into the track. `drop`: the hollow's pivot below the feeder's floor; `sink`: the bath's floor below that;
 * `half` the bath's half width, `taper` how long it takes to narrow, `wall` its clear sides; `water` the water's
 * surface below the pivot (drawing only).
 */
export const DUCK = { halfLen: 0.5, halfWide: 0.47, wall: 0.48, lip: 0.1, floor: 0.28, drop: 0.95, reach: 3.4, sink: 1.25, back: 1.2, ahead: 1.1, half: 1.6, taper: 1.8, side: 1.3, slope: 0.12, water: 0.3 };

const duckTub = () => DUCK.back + DUCK.reach + DUCK.ahead + DUCK.taper;

function duckDraw(t: Turtle) {
  feedEntry(t);
  const D = DUCK, x0 = FEED.ahead - D.back, x1 = x0 + duckTub(), y0 = -FEED.floor - D.drop - D.sink;
  t.jump(x1, y0 - D.slope * duckTub() + R, 0, 0.3);
  // A short clear tube: a marble can reach the end of the bath still rolling from side to side (as out of the frog's pond).
  t.tube = true; t.run(0.8); t.tube = false; t.run(0.6);
}

function duck(geom: PieceGeom, samples: RawPt[]): number {
  const D = DUCK, out = samples.findIndex(s => s.brk), E = samples[out - 1], X = samples[out];
  const floorY = E.y - FEED.floor, wait = { x: E.x + FEED.ahead, y: floorY + FEED.rest, z: 0 }, wall = { ...wait, x: wait.x + 0.25 };
  const dock = { x: wait.x, y: floorY - D.drop, z: 0 }, x0 = wait.x - D.back, y0 = dock.y - D.sink;
  geom.extras.push(...feederShell(E, 1, 0, floorY));
  geom.blobs.push({ x: wait.x - FEED.dropAt, y: floorY + 0.5, z: 0, r: 0.8 });
  // The bath: clear, wide, and narrowing into the track at its far end. Anything that leaves the duck lands in it.
  geom.extras.push({ ...tray(x0, X.x, 0, D.half, y0, X.y - R, 0x7fb7d9, true, D.taper, D.side), clear: true });
  // The tray's back wall is kept low (a track can run in over a tray); the bath's goes up as high as its sides. A marble
  // left behind on top of the others as the duck set off slid off its tail and out over the low one (Moon).
  geom.extras.push({ ...box(x0 - 0.06, x0, y0, y0 + 0.32 + D.side, -D.half, D.half, 0x7fb7d9), clear: true });
  for (let x = x0 + 0.8; x < X.x - 0.5; x += 1.2) for (const z of [-0.9, 0.9]) geom.blobs.push({ x, y: y0 + 0.8, z, r: 1.0 });
  geom.machine = { kind: 'duck', dock, reach: D.reach, wait, wall, floorY, out };
  return y0 - 0.2;
}

/** Into a feeder, and out again after the catch tray beyond the last pad. */
function bouncerPath(t: Turtle, id: string) {
  const { pads, tray } = BOUNCERS[id], last = pads[pads.length - 1], mouth = -FEED.floor + last.y - tray.below - tray.fall + R;
  // Marbles queue in a clear tube, which steepens so the one in front rolls into the feeder briskly. The trampolines
  // take longer per marble, so their queue gets a longer tube: a marble arriving fast cannot bounce off the queue and out.
  t.run(0.4); t.tube = true; t.run(id === 'trampoline' ? 1.9 : 0.5).run(0.5, STD_SLOPE, 0.45); t.tube = false;
  t.jump(FEED.ahead + tray.to, mouth, 0, 0.3);
  // After big bounces a marble can come out of the tray still swaying from side to side: a clear tube calms it.
  if (id === 'trampoline') { t.tube = true; t.run(1.4); t.tube = false; t.run(0.6); } else t.run(1.4);
}

/** Into a feeder over the trampoline, and out again after the basket beyond its net. */
function trampolinePath(t: Turtle) {
  const B = TRAMP.basket, mouth = -FEED.floor - TRAMP.drop - B.below - B.fall + R;
  // The same way in as the drum set's (the feeder's meter is placed for it): a long clear queue tube, so a marble
  // arriving fast cannot bounce off the queue and out. A clear tube after the basket calms a marble still swaying.
  t.run(0.4); t.tube = true; t.run(1.9).run(0.5, STD_SLOPE, 0.45); t.tube = false;
  t.jump(FEED.ahead + B.to, mouth, 0, 0.3);
  t.tube = true; t.run(1.4); t.tube = false; t.run(0.6);
}

/** In along a trough, up a clear tube on a stream of air, over the top, and out along a trough. */
function liftPath(t: Turtle, h: number) {
  t.run(1.0);
  t.tube = true; t.run(0.6);
  t.flow = FLOW_RISE; t.pitchArc(1.3, P_STD, HALF).rise(h).pitchArc(1.1, HALF, HALF / 2);
  t.flow = FLOW_SETTLE; t.pitchArc(1.1, HALF / 2, P_STD).run(1.0);
  t.tube = false; t.flow = FLOW_NONE; t.run(1.2);
}

/**
 * Onto a covered board: a short clear tube, steepening. Closed, so a marble arriving on the hop cannot land on top of
 * the cover; steep, because on the standard slope two slow marbles side by side can lean on each other and stand still.
 */
function boardEntry(t: Turtle): Turtle { t.run(0.2); t.tube = true; t.run(0.8, STD_SLOPE, 0.45); t.tube = false; return t; }

/**
 * Wave slide (id camelback): three drops, each shorter and gentler than the one before, with gentle stretches between, all in a
 * clear tube so fast marbles float over the bends at the top of each drop. It never climbs. It had two low hills, and
 * any dip a marble must climb out of is a place where one can stop for good: in a pack, a marble that runs into a
 * slower one keeps about a third of its speed, and the last one has nobody behind to push it. Even hills climbing only
 * 0.3 and 0.2 left a racer sitting in a dip now and then. The gentle stretches slope as much as plain track does.
 */
function camelback(t: Turtle) {
  // From one gentle stretch to the next, through a drop as steep as `peak` in the middle.
  const drop = (len: number, peak: number, s1 = STD_SLOPE) => { t.run(len / 2, STD_SLOPE, peak).run(len / 2, peak, s1); };
  t.run(0.6); t.tube = true;
  drop(4, 1.0); t.run(2.0);              // the first drop, and a gentle stretch
  drop(3, 0.9); t.run(1.6);
  drop(3, 0.7);
  t.run(0.6); t.tube = false; t.run(0.6);
}


/*
 * The ridden coaster's pieces (docs/COASTER.md, Part B). Each draws the coaster's single track with real
 * slopes, starting and ending level, so any piece joins any other. The track is kept apart from marble
 * track (the `rail` flag), as railway lines are.
 */

/**
 * A crest from level down to `pitch` (radians, positive), shaped so that a car on top at speed `q`
 * (v*v/g) is pressed into its seat with `press` of its weight all the way down: the bend eases off
 * as the track steepens and the car speeds up. Returns each short arc as [radius, pitch from, pitch to].
 */
function crestArcs(q: number, press: number, pitch: number): [number, number, number][] {
  const out: [number, number, number][] = [], h = 0.1;
  let p = 0;
  while (p > -pitch + 1e-6) {
    const k = Math.max(0.03, (Math.cos(p) - press) / q), dp = Math.min(k * h, p + pitch);
    out.push([dp / k > 0.05 ? 1 / k : 0.05 / dp, p, p - dp]);
    q += 2 * Math.sin(-(p - dp / 2)) * (dp / k); p -= dp;
  }
  return out;
}
/** The same crest climbed from the other side: from `pitch` up to level. */
const crestUp = (arcs: [number, number, number][]) => arcs.slice().reverse().map(([r, a, b]) => [r, -b, -a] as [number, number, number]);

/** Draws a coaster piece twice if need be: once with no straight to measure the fixed parts, then with enough straight to rise or fall `want`. */
function coasterFit(draw: (t: Turtle, straight: number) => void, want: number, pitch: number, t: Turtle) {
  const probe = new Turtle(); draw(probe, 0);
  draw(t, Math.max(0, (want - Math.abs(probe.y)) / Math.tan(pitch)));
}

/** Lift hill: a chain carries the train up `rise`, at `pitch`, and over a gentle crest, then lets it go on the level. */
function coasterLift(t: Turtle) {
  const L = COASTER.lift;
  coasterFit((u, plan) => { u.onRails(); u.chain = true; u.run(0.3, 0, 0).pitchArc(L.foot, 0, L.pitch).run(plan, -Math.tan(L.pitch), -Math.tan(L.pitch)).pitchArc(L.crest, L.pitch, 0); u.chain = false; u.run(0.6, 0, 0); },
    L.rise, L.pitch, t);
}
/** A railway hill, up (`dir` 1) or down (-1): level, the grade easing in, a straight climb, easing out, level. */
/** A sight's rail: a plain straight (see railSights.ts). */
const sightDraw = (id: string) => (t: Turtle) => { t.onRails().run(SIGHT_LEN[SIGHT_OF[id]], 0, 0); };

function railHill(t: Turtle, dir: number) {
  const H = RAIL.hill, g = -dir * H.grade;
  t.onRails().run(H.flat, 0, 0).run(H.ease, 0, g).run(H.straight, g, g).run(H.ease, g, 0).run(H.flat, 0, 0);
}
/** Drop: over a crest shaped for the speed it is taken at, straight down at `pitch`, and a pull-out to the level. */
function coasterDrop(t: Turtle) {
  const D = COASTER.drop, arcs = crestArcs(D.q, D.press, D.pitch);
  coasterFit((u, plan) => { u.onRails().run(0.3, 0, 0); for (const [r, a, b] of arcs) u.pitchArc(r, a, b); u.run(plan, Math.tan(D.pitch), Math.tan(D.pitch)).pitchArc(D.pull, -D.pitch, 0).run(0.6, 0, 0); },
    D.fall, D.pitch, t);
}
/** Hill: up `rise` and down again, over a crest shaped like the drop's, for a slower car. */
function coasterHill(t: Turtle) {
  const H = COASTER.hill, down = crestArcs(H.q, H.press, H.pitch), up = crestUp(down), tan = Math.tan(H.pitch);
  const draw = (u: Turtle, plan: number) => {
    u.onRails().run(0.6, 0, 0).pitchArc(H.foot, 0, H.pitch).run(plan, -tan, -tan);
    for (const [r, a, b] of up) u.pitchArc(r, a, b);
    for (const [r, a, b] of down) u.pitchArc(r, a, b);
    u.run(plan, tan, tan).pitchArc(H.foot, -H.pitch, 0).run(0.6, 0, 0);
  };
  // The top is the highest point: measure it with no straights, then add straights for the rest of the rise.
  const probe = new Turtle(); draw(probe, 0);
  const top = Math.max(...probe.pts.map(p => p.y));
  draw(t, Math.max(0, (H.rise - top) / Math.sin(H.pitch) * Math.cos(H.pitch)));
}

/**
 * Room for a station's platform, as drawn in coaster3d.ts (`PLATFORM`): the deck and the bench on it, the posts along its
 * back, the roof, and the Coaster station's sign. The rails here run straight and level along +X from `rail`; the train
 * stands with its middle at `mid` along them. The legs under the deck take no room: like every support in the game
 * they are left out wherever something built is in the way. None of this reaches the train's own space or the
 * station's own tracks, and the next piece along the line is not checked against it (two coaster pieces in a row may
 * touch), so only other things built nearby can clash with it.
 */
function stationRoom(geom: PieceGeom, rail: Vec, mid: number, first: boolean) {
  const P = PLATFORM, [a, b] = P.span(first), x0 = rail.x + mid + a, x1 = rail.x + mid + b, y = rail.y, z = rail.z;
  const row = (from: number, to: number, step: number, at: (x: number) => Blob) => {
    const n = Math.max(1, Math.ceil((to - from) / step));
    for (let k = 0; k <= n; k++) geom.blobs.push(at(from + ((to - from) * k) / n));
  };
  // Two rows of small blobs each, so their room hugs the thin deck (and the bench on it) and the roof without reaching past them.
  for (const across of [P.inner + 0.4, P.outer - 0.4]) row(x0 + 0.25, x1 - 0.25, 0.5, x => ({ x, y: y + P.top, z: z - across, r: 0.42 }));   // deck and bench
  for (const across of [P.eave + 0.35, P.back - 0.38]) {
    const up = P.roof + (P.pitch * (across - P.eave)) / (P.back - P.eave);
    row(x0 - 0.05, x1 + 0.05, 0.5, x => ({ x, y: y + up, z: z - across, r: 0.4 }));                                            // roof
  }
  const half = (x1 - x0) / 2;
  for (const u of [-1, 0, 1]) for (let h = P.top + 0.05; h < P.roof; h += 0.25) geom.blobs.push({ x: (x0 + x1) / 2 + u * (half - 0.2), y: y + h, z: z - (P.back - 0.12), r: 0.06 });   // posts
  if (first) for (const u of [-1, 0, 1]) geom.blobs.push({ x: (x0 + x1) / 2 + u * 0.9, y: y + P.roof + P.sign.up, z: z - P.sign.out, r: 0.55 }); // sign
}

/** Fixed parts and room for a coaster piece. Returns the lowest point it built. */
/**
 * A station's loading chute, just beyond the end of its marble track in (`E`): a clear, straight-sided tube (`H`: radius `r`,
 * its middle `ahead` of the track's end, its rim `below` the track's bottom, `long` deep, its wall `stop` high above the rim),
 * open at the back where the track comes in (the opening starts just under the track) and walled all round elsewhere. Clear
 * cheeks run from the sides of the track's tube to the edges of the opening: the tube is wider than the chute, and a fast
 * marble knocked sideways at the gate fell out through the gap beside it. The coaster's station and the railway's share it.
 */
function stationChute(geom: PieceGeom, E: RawPt, H: { r: number; ahead: number; below: number; long: number; stop: number }) {
  const cx = E.x + H.ahead, rim = E.y - (R + WALL) - H.below, out = rim - H.long;
  geom.extras.push({ ...revolve([[H.r, rim + H.stop], [H.r, rim + WALL - 0.02], [H.r, rim], [H.r, out]], cx, 0, 0xcfeaff, (a, row) => row === 0 && Math.abs(a - Math.PI) < 1.1), clear: true });
  const wx = cx - 0.9 * H.r * Math.cos(1.3), wz = 0.9 * H.r * Math.sin(1.3), tz = R + WALL + 0.02, top = rim + H.stop;   // ends inside the chute's wall, so no seam of two open edges
  for (const sz of [-1, 1]) geom.extras.push({ verts: [E.x - 0.3, rim - 0.1, sz * tz, wx, rim - 0.1, sz * wz, wx, top, sz * wz, E.x - 0.3, top, sz * tz], idx: [0, 1, 2, 0, 2, 3], color: 0xcfeaff, clear: true });
  return { cx, rim };
}

function coasterBuild(def: PieceDef, geom: PieceGeom, samples: RawPt[]): number {
  const C = COASTER, rails = samples.filter(s => s.rail);
  let low = Infinity;
  // Room for the train: blobs along the track, toward where the car sits. In a loop the car is on the inside;
  // elsewhere it sits above the rails, or leans into a bend.
  rails.forEach((s, i) => {
    low = Math.min(low, s.y - C.base);
    if (i % 3 && i !== rails.length - 1) return;
    const a = rails[Math.max(0, i - 4)], b = rails[Math.min(rails.length - 1, i + 4)];
    let ux = 0, uy = 1, uz = 0;
    // Toward the middle of the bend, from three points: the middle of the chord minus this point.
    const mx = (a.x + b.x) / 2 - s.x, my = (a.y + b.y) / 2 - s.y, mz = (a.z + b.z) / 2 - s.z, ml = Math.hypot(mx, my, mz);
    if (s.roll && ml > 1e-4) { ux = mx / ml; uy = my / ml; uz = mz / ml; }
    else if (Math.hypot(mx, mz) > 0.02) {
      // A bend in plan: the car may lean anywhere from upright to steeply into it, depending on its speed. Room for both.
      const hx = mx / Math.hypot(mx, mz), hz = mz / Math.hypot(mx, mz), lean = { x: hx * 0.95, y: 0.3, z: hz * 0.95 };
      geom.blobs.push({ x: s.x + lean.x * C.room.up, y: s.y + lean.y * C.room.up, z: s.z + lean.z * C.room.up, r: C.room.r });
    }
    geom.blobs.push({ x: s.x + ux * C.room.up, y: s.y + uy * C.room.up, z: s.z + uz * C.room.up, r: C.room.r });
  });
  if (def.role === 'station') {
    // The chute just beyond the end of the marble track in, over where a car's tub stops: open at the back
    // where the track comes in, walled all round elsewhere.
    const E = samples[samples.findIndex(s => s.brk) - 1], { cx, rim } = stationChute(geom, E, CHUTE);
    geom.coasterGate = { x: E.x, y: E.y, z: 0, chute: { x: cx, y: rim, z: 0 } };
    geom.blobs.push({ x: cx, y: rim - 0.4, z: 0, r: 0.8 });
    stationRoom(geom, rails[0], stationLayout().sDispatch, true);
  }
  if (def.ends) {
    // The tray beside the stopping place, on the right, reaching in under the cars to catch anything that falls between or
    // beside them while they tip. Both cars tip over their right-hand edges into it; it
    // narrows into marble track again, heading the way the line was heading. Its walls stay below the lowest
    // the tipping cars' edges go.
    const X = samples[samples.findIndex(s => s.brk)], E = endLayout(), y0 = rails[0].y - C.end.trayBelow;
    geom.extras.push(tray(E.tray0, X.x, E.aside, C.end.trayHalf, y0, X.y - R, 0xfdfdfd, true, C.end.trayTaper));
    // A clear screen along the tray's far side: marbles poured from a tipping car can fly further than the tray is wide.
    const zf = E.aside + C.end.trayHalf, yb = (x: number) => y0 + ((X.y - R - y0) * (x - E.tray0)) / (X.x - E.tray0) + 0.6, x1 = X.x - 0.3;
    geom.extras.push({ verts: [E.tray0, yb(E.tray0), zf, x1, yb(x1), zf, x1, yb(x1) + C.end.screen, zf, E.tray0, yb(E.tray0) + C.end.screen, zf], idx: [0, 1, 2, 0, 2, 3], color: 0xcfeaff, clear: true });
    for (let x = E.tray0 + 0.6; x < X.x; x += 1.1) geom.blobs.push({ x, y: y0 + 0.1, z: E.aside + 0.6, r: 1.0 });
    stationRoom(geom, rails[0], E.stop - rails[0].x, false);
  }
  return low;
}

/**
 * For the rocket and the claw crane: how much further on than usual their feeders stand from the end of the track. The
 * feeder's flat floor then reaches back past the trough's end, so marbles pressed against the drum two abreast sit on the
 * floor, low enough for a slot. Right at the trough's end they rode up its walls, pushed by the queue, perched against
 * the drum above its slots, and the drum could not take either (a stream of 25 after a big drop, claw crane, Jupiter).
 */
export const FEED_LEAD = 0.25;

/**
 * A flat-floored chute from x0 to x1 (piece coordinates, heading +x), its floor falling from y0 to y1, `half` wide either
 * side of z = 0, with walls `wall` high, and a back wall at x0 if `back`.
 */
function chute(x0: number, x1: number, y0: number, y1: number, half: number, wall: number, color: number, back: boolean): MeshData {
  const verts: number[] = [], idx: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => { const n = verts.length / 3; verts.push(...a, ...b, ...c, ...d); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  quad([x0, y0, -half], [x0, y0, half], [x1, y1, half], [x1, y1, -half]);
  for (const z of [-half, half]) quad([x0, y0 - 0.05, z], [x1, y1 - 0.05, z], [x1, y1 + wall, z], [x0, y0 + wall, z]);
  if (back) quad([x0, y0 - 0.05, -half], [x0, y0 - 0.05, half], [x0, y0 + wall, half], [x0, y0 + wall, -half]);
  return { verts, idx, color };
}

/**
 * The rocket. Marbles come in through an air brake to a feeder, which drops them one at a time onto a short chute into
 * the rocket's cargo bay through its open back hatch. The bay's floor slopes forward, so the marble rolls to the front
 * hatch and rests there. The back hatch slides up, a countdown, and the rocket (a solid moving body, with the marble
 * riding in it) flies straight up `rise`, speeding up at `boost` times Earth's pull and slowing at `brake` (less than one,
 * so the marble stays on the floor), and stops beside the top of its tower. The front hatch slides down and the marble
 * rolls out onto a chute that leads into the track. The hatch closes, the rocket comes back down to its pad and opens
 * its back hatch for the next one.
 * `bay`: half its length, half its width, its height, and the floor's forward slope. `hull`: the body's radius (drawing,
 * and room). `door`: hatch thickness; `gap`: between a hatch and the chute beyond it. `pad`: the chute in, from the
 * feeder's waiting spot to the back hatch, and how far below the feeder's floor it starts. `out`: the chute out's length.
 */
export const ROCKET = { bay: { half: 0.62, wide: 0.3, high: 0.66, slope: 0.15 }, hull: 0.66, door: 0.04, gap: 0.03, rise: 5.5, boost: 1.2, brake: 0.6,
  pad: { behind: 0.35, ahead: 0.42, below: 0.5, slope: 0.25 }, out: 0.8, wall: 0.5 };

/** Where things are, relative to the end of the track in: the bay floor's middle on the pad, and the start of the track out (its trough's axis). */
export function rocketLayout() {
  const K = ROCKET, B = K.bay, wait = FEED.ahead + FEED_LEAD, floorY = -FEED.floor;
  const x0 = wait - K.pad.behind, x1 = wait + K.pad.ahead, y0 = floorY - K.pad.below, y1 = y0 - K.pad.slope * (x1 - x0);
  const back = B.half + K.door + K.gap;                                    // from the bay's middle to either chute's end
  const pad = { x: x1 + back, y: y1 - 0.03 - B.slope * B.half };            // the chute ends just above the floor's back edge
  const top = pad.y + K.rise - B.slope * B.half - 0.03, ox = pad.x + back;  // the chute out starts just below the floor's front edge
  const exit = { x: ox + K.out, y: top - K.pad.slope * K.out - 0.02 + R };
  return { chute: { x0, x1, y0, y1 }, pad, top, ox, exit };
}

function rocket(geom: PieceGeom, samples: RawPt[]): number {
  const K = ROCKET, out = samples.findIndex(s => s.brk), E = samples[out - 1], X = samples[out], L = rocketLayout();
  const floorY = E.y - FEED.floor, wait = { x: E.x + FEED.ahead + FEED_LEAD, y: floorY + FEED.rest, z: E.z }, wallAt = { ...wait, x: wait.x + 0.25 };
  geom.extras.push(...feederShell({ ...E, x: E.x + FEED_LEAD }, 1, 0, floorY));
  geom.blobs.push({ x: wait.x - FEED.dropAt, y: floorY + 0.5, z: E.z, r: 0.8 });
  const c = L.chute, half = K.bay.wide;
  geom.extras.push(chute(E.x + c.x0, E.x + c.x1, E.y + c.y0, E.y + c.y1, half, K.wall, 0xfdfdfd, true));
  // The chute out, from beside the top of the tower into the track; it runs on a little way inside the trough.
  const ox = E.x + L.ox, top = E.y + L.top, ex = X.x + 0.1, ey = top - K.pad.slope * (ex - ox);
  geom.extras.push(chute(ox, ex, top, ey, half, K.wall, 0xfdfdfd, false));
  const pad = { x: E.x + L.pad.x, y: E.y + L.pad.y, z: E.z };
  // Room: the rocket's flight, its pad and engine below, and the tower beside it.
  for (let h = -1.0; h <= K.rise + 1.6; h += 0.8) geom.blobs.push({ x: pad.x, y: pad.y + h, z: pad.z, r: K.hull + 0.3 });
  for (let h = -0.6; h <= K.rise + 0.6; h += 1.0) geom.blobs.push({ x: pad.x, y: pad.y + h, z: pad.z - K.hull - 0.6, r: 0.5 });
  geom.blobs.push({ x: (ox + X.x) / 2, y: top, z: E.z, r: 0.7 }, { x: (E.x + c.x0 + pad.x) / 2, y: E.y + c.y0, z: E.z, r: 0.7 });
  geom.machine = { kind: 'rocket', pad, rise: K.rise, wait, wall: wallAt, floorY, out };
  return pad.y - 1.5;
}

/**
 * The claw crane: an arcade cabinet. A feeder drops each marble into the prize pit, a floor that slopes down from the
 * cabinet's walls to a small hole in its middle, where the marble settles. The claw (three fingers, each with a hook at
 * its tip, on a head that a trolley moves about) comes over it, goes down with its fingers open, and closes them: the
 * hooks meet under the marble and lift it off the hole's rim. It rises, carries the marble over a low glass partition to
 * the prize chute, a funnel in the cabinet's front compartment, and opens. The track starts again under the funnel.
 * `pit`: from the feeder's waiting spot to the hole (`ahead`), the hole's radius, how far below the feeder's floor the
 * pit floor is where the marble drops (`drop`), and the floor's slope. `prize`: from the hole to the funnel's middle,
 * the funnel's throat radius (the trough's) and slope, and how far its throat starts below the hole's rim. `cab`: the
 * cabinet, from the hole: how far back and forward, half its width, the partition's place and the glass heights.
 * `finger`: from the head's axis to a finger's hinge, the finger's length, the hook's reach inward, how far the fingers
 * swing out to open. `lift`: the head's height while it carries a marble, over the hole's rim.
 */
export const CLAW = {
  pit: { ahead: 0.75, hole: 0.15, drop: 0.4, slope: 0.15, cup: 0.1 },
  prize: { ahead: 1.6, slope: 0.3, below: 0.1, tube: 0.25 },
  cab: { back: 1.05, front: 2.35, half: 1.15, part: 0.95, partHigh: 0.3, glass: 2.3 },
  finger: { at: 0.26, len: 0.52, hook: 0.13, open: 0.45, below: 0.08 },
  lift: 1.7,
};

/** Where things are, relative to the end of the track in: the hole (its rim's middle), the funnel's throat, and the start of the track out (its trough's axis). */
export function clawLayout() {
  const C = CLAW, wait = FEED.ahead + FEED_LEAD, floorY = -FEED.floor;
  const hole = { x: wait + C.pit.ahead, y: floorY - C.pit.drop - C.pit.slope * (C.pit.ahead - C.pit.hole) };
  const prize = { x: hole.x + C.prize.ahead, y: hole.y - C.prize.below };
  return { hole, prize, start: prize.y - C.prize.tube - 0.1 };
}

/** A floor round a hole of radius r0 at (cx, y0), sloping up at `slope` out to the box x0..x1, z0..z1 (the box's edge is its outline). */
function slopedFloor(cx: number, y0: number, r0: number, slope: number, x0: number, x1: number, z0: number, z1: number, color: number): MeshData {
  const N = 64, M = 8, verts: number[] = [], idx: number[] = [];
  for (let k = 0; k <= N; k++) {
    const a = (k / N) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
    // Where a ray from the middle leaves the box.
    const d = Math.min(c > 1e-9 ? (x1 - cx) / c : c < -1e-9 ? (x0 - cx) / c : Infinity, s > 1e-9 ? z1 / s : s < -1e-9 ? z0 / s : Infinity);
    for (let j = 0; j <= M; j++) { const r = r0 + ((d - r0) * j) / M; verts.push(cx + c * r, y0 + slope * (r - r0), s * r); }
  }
  for (let k = 0; k < N; k++) for (let j = 0; j < M; j++) { const a = k * (M + 1) + j, b = a + M + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  return { verts, idx, color };
}

function claw(geom: PieceGeom, samples: RawPt[]): number {
  const C = CLAW, out = samples.findIndex(s => s.brk), E = samples[out - 1], L = clawLayout();
  const floorY = E.y - FEED.floor, wait = { x: E.x + FEED.ahead + FEED_LEAD, y: floorY + FEED.rest, z: E.z }, wallAt = { ...wait, x: wait.x + 0.25 };
  geom.extras.push(...feederShell({ ...E, x: E.x + FEED_LEAD }, 1, 0, floorY));
  geom.blobs.push({ x: wait.x - FEED.dropAt, y: floorY + 0.5, z: E.z, r: 0.8 });
  const hole = { x: E.x + L.hole.x, y: E.y + L.hole.y, z: E.z }, prize = { x: E.x + L.prize.x, y: E.y + L.prize.y, z: E.z };
  const H = C.cab, x0 = hole.x - H.back, xp = hole.x + H.part, x1 = hole.x + H.front;
  // The pit's floor, and the cup under the hole (deeper than a marble sinks into it: the marble rests on the rim).
  geom.extras.push(slopedFloor(hole.x, hole.y, C.pit.hole, C.pit.slope, x0, xp, -H.half, H.half, 0xfdfdfd));
  geom.extras.push(revolve([[C.pit.hole, hole.y], [C.pit.hole, hole.y - C.pit.cup], [0.001, hole.y - C.pit.cup]], hole.x, hole.z, 0xfdfdfd));
  // The prize compartment's floor, sloping steeply to the funnel, and the funnel's throat down into the clear tube the track out starts with.
  geom.extras.push(slopedFloor(prize.x, prize.y, R, C.prize.slope, xp, x1, -H.half, H.half, 0xfdfdfd));
  geom.extras.push(revolve([[R, prize.y], [R, E.y + L.start - 0.25]], prize.x, prize.z, 0xfdfdfd));
  // The cabinet's glass: the sides and front full height, the back (where the feeder stands) only below the feeder and
  // beside it; and the partition between the pit and the prize compartment, low enough for the claw to carry a marble over.
  const top = hole.y + H.glass, low = hole.y - 0.2, floorAt = (x: number, z: number) => Math.max(0, Math.hypot(x - hole.x, z) - C.pit.hole) * C.pit.slope + hole.y;
  for (const side of [-1, 1]) geom.extras.push({ ...box(x0 - 0.04, x1 + 0.04, low, top, side * H.half - (side > 0 ? 0 : 0.04), side * H.half + (side > 0 ? 0.04 : 0), 0xcfeaff), clear: true });
  geom.extras.push({ ...box(x1, x1 + 0.04, prize.y - 0.2, top, -H.half, H.half, 0xcfeaff), clear: true });
  geom.extras.push({ ...box(x0 - 0.04, x0, low, floorY - 0.1, -H.half, H.half, 0xcfeaff), clear: true });
  for (const side of [-1, 1]) geom.extras.push({ ...box(x0 - 0.04, x0, low, top, side > 0 ? FEED.wallR + 0.12 : -H.half, side > 0 ? H.half : -FEED.wallR - 0.12, 0xcfeaff), clear: true });
  geom.extras.push({ ...box(xp - 0.02, xp + 0.02, prize.y - 0.2, floorAt(xp, 0) + H.partHigh, -H.half, H.half, 0xcfeaff), clear: true });
  // Room: the cabinet, its marquee on top, and its legs below.
  for (let x = x0 + 0.5; x < x1; x += 0.9) for (const z of [-0.6, 0.6]) for (const dy of [0.2, 1.2, 2.2]) geom.blobs.push({ x, y: hole.y + dy, z: hole.z + z, r: 0.75 });
  geom.blobs.push({ x: (x0 + x1) / 2, y: hole.y - 0.6, z: hole.z, r: 1.0 });
  geom.machine = { kind: 'claw', hole, prize, top: hole.y + C.lift, wait, wall: wallAt, floorY, out };
  return hole.y - 0.9;
}

export const PIECES: PieceDef[] = [
  { id: 'start', name: 'Start', role: 'start', icon: 'top', machine: 'gate', draw: t => { t.run(1.6); } },
  { id: 'straight', name: 'Straight', cat: 'track', icon: 'top', draw: t => { t.run(5); } },
  { id: 'long', name: 'Long', cat: 'track', icon: 'top', draw: t => { t.run(10); } },
  { id: 'curve-l', name: 'Left', cat: 'track', icon: 'top', draw: t => { t.run(0.4).turn(HALF, 2.4).run(0.4); } },
  { id: 'curve-r', name: 'Right', cat: 'track', icon: 'top', draw: t => { t.run(0.4).turn(-HALF, 2.4).run(0.4); } },
  { id: 'uturn-l', name: 'U-turn left', cat: 'track', icon: 'top', draw: t => { t.run(0.4).turn(Math.PI, 2.2).run(0.4); } },
  { id: 'uturn-r', name: 'U-turn right', cat: 'track', icon: 'top', draw: t => { t.run(0.4).turn(-Math.PI, 2.2).run(0.4); } },
  { id: 's-l', name: 'Slide left', cat: 'track', icon: 'top', draw: t => { t.run(0.3).turn(0.7, 3).turn(-0.7, 3).run(0.3); } },
  { id: 's-r', name: 'Slide right', cat: 'track', icon: 'top', draw: t => { t.run(0.3).turn(-0.7, 3).turn(0.7, 3).run(0.3); } },
  { id: 'spiral-l', name: 'Spiral left', cat: 'thrills', icon: 'top', draw: t => { t.run(0.4).turn(4 * Math.PI, 2.6, 0.17).run(2.4); } },
  { id: 'spiral-r', name: 'Spiral right', cat: 'thrills', icon: 'top', draw: t => { t.run(0.4).turn(-4 * Math.PI, 2.6, 0.17).run(2.4); } },
  { id: 'chute', name: 'Chute', cat: 'track', icon: 'side', draw: t => { t.run(0.6).run(3.0, STD_SLOPE, 0.95).run(0.9, 0.95, 0.95).run(2.4, 0.95, STD_SLOPE).run(1.0); } },
  { id: 'wave', name: 'Bumps', cat: 'thrills', icon: 'side', draw: t => {
      t.run(0.6).run(1.4, STD_SLOPE, 0.45).run(1.4, 0.45, 0.02).run(1.4, 0.02, 0.45).run(1.4, 0.45, 0.02).run(1.4, 0.02, 0.45).run(1.4, 0.45, STD_SLOPE).run(0.6);
    } },
  // A clear tube just after the loop: at Jupiter's gravity a marble still swinging sideways out of the loop now and then
  // climbed the open trough there or at the start of the next piece (about 1 race in 60, tools/chaos 2026-12-20; 0 in 720 after).
  { id: 'loop', name: 'Loop', cat: 'thrills', icon: 'side', ds: 0.08, draw: t => { t.run(0.6).loop(0.75, 1.3); t.tube = true; t.run(1.0); t.tube = false; t.run(0.2); } },
  // In a clear tube: a marble that comes in fast floats off the top, and a pack knocks marbles about at this speed.
  { id: 'drop', name: 'Big drop', cat: 'thrills', icon: 'side', draw: t => { t.run(0.6); t.tube = true; t.run(2.4, STD_SLOPE, 1.5).run(1.6, 1.5, 1.5).run(3.0, 1.5, STD_SLOPE); t.tube = false; t.run(1.0); } },
  { id: 'camelback', name: 'Wave slide', cat: 'thrills', icon: 'side',
    glyph: '<path class="line" d="M4 8c8 0 8 16 14 18l8 2c6 2 6 10 11 11l6 1c4 1 4 6 8 7l7 1"/><circle class="dot" cx="6" cy="8" r="4"/>',
    draw: camelback },
  { id: 'corkscrew', name: 'Corkscrew', cat: 'thrills', icon: 'side', ds: 0.08,
    glyph: '<path class="line" d="M4 44h8c10 0 14-30 6-30s-4 30 8 30c10 0 14-30 6-30s-4 30 8 30h12"/><circle class="dot" cx="6" cy="44" r="4"/>',
    // All in a clear tube, from its very first point: in a pack, marbles bunch up where the first loop starts to climb,
    // and one riding on the others fell off an open entry, or struck the rim of a tube that began a little way in.
    draw: t => { t.tube = true; t.run(0.6).loop(0.6, 1.4).loop(0.6, 1.4).run(0.6); t.tube = false; t.run(0.6); } },
  { id: 'helix-l', name: 'Helix left', cat: 'thrills', icon: 'top', draw: t => { t.run(0.4).turn(3 * Math.PI, 1.4, 0.35).run(0.4); } },
  { id: 'helix-r', name: 'Helix right', cat: 'thrills', icon: 'top', draw: t => { t.run(0.4).turn(-3 * Math.PI, 1.4, 0.35).run(0.4); } },
  { id: 'lift', name: 'Air lift', cat: 'lifts', icon: 'side', draw: t => {
      // Measure the fixed parts first, then add exactly enough straight tube to rise by LIFT_RISE.
      const probe = new Turtle();
      liftPath(probe, 0);
      liftPath(t, LIFT_RISE - probe.y);
    } },
  { id: 'toilet', name: 'Toilet', cat: 'toys', icon: 'side', machine: 'toilet',
    glyph: '<path class="line" d="M12 8h12v20M12 28h26c0 9-6 14-13 14h-3c-5 0-10-5-10-14zM22 42v7h12"/><circle class="dot" cx="31" cy="24" r="4"/>',
    // The last of the track in is a clear tube that runs through the bowl's splash guard, so nothing can come back out
    // over the track's sides.
    draw: t => { t.run(0.8); t.tube = true; t.run(0.6); t.tube = false; t.jump(BOWL_R, -TOILET_DROP, 0, 0.3); t.tube = true; t.pitchArc(1.0, -HALF, P_STD).run(0.5); t.tube = false; t.run(1.4); } },
  { id: 'drums', name: 'Drum set', cat: 'toys', icon: 'side', machine: 'drums',
    glyph: '<ellipse class="line" cx="28" cy="24" rx="17" ry="6"/><path class="line" d="M11 24v14c0 5 34 5 34 0V24M43 6l-10 14M13 6l10 14"/><circle class="dot" cx="28" cy="12" r="4"/>',
    draw: t => bouncerPath(t, 'drums') },
  { id: 'trampoline', name: 'Trampoline', cat: 'toys', icon: 'side', machine: 'trampoline',
    glyph: '<ellipse class="line" cx="28" cy="34" rx="20" ry="6"/><path class="line" d="M10 36l-3 12M46 36l3 12M28 28V8M8 34V16M48 34V16"/><circle class="dot" cx="28" cy="10" r="4"/>',
    draw: t => trampolinePath(t) },
  { id: 'plinko', name: 'Plinko', cat: 'toys', icon: 'top',
    glyph: '<path class="line" d="M10 6v34l14 12h8l14-12V6"/><circle class="dot" cx="20" cy="14" r="2.5"/><circle class="dot" cx="36" cy="14" r="2.5"/><circle class="dot" cx="28" cy="22" r="2.5"/><circle class="dot" cx="20" cy="30" r="2.5"/><circle class="dot" cx="36" cy="30" r="2.5"/>',
    draw: t => {
      // Off the end of the track onto the board; the track starts again where the board's narrowing ends, its trough's bottom just under the board.
      const P = PLINKO, L = plinkoLength();
      boardEntry(t).jump(L, -P.below - (L - P.start) * P.slope - 0.03, 0, 0.3); t.tube = true; t.run(1.0, 0.6, 0.35); t.tube = false; t.run(0.6, 0.35, STD_SLOPE);      // a short clear tube: a marble can leave the board hopping. Steep, or pairs stop in it
    },
    build: (geom, samples) => plinko(geom, samples) },
  { id: 'well', name: 'Wishing well', cat: 'toys', icon: 'top',
    glyph: '<circle class="line" cx="28" cy="26" r="20"/><path class="line" d="M28 26c0-4 6-5 8-1s-2 11-9 11-13-6-12-14 10-15 19-13 16 12 13 21"/><path class="line" d="M2 6h26"/><circle class="dot" cx="28" cy="26" r="3"/>',
    draw: t => {
      // Over the rim, tangent to the marbles' first lap; the track starts again under the middle, carrying on the same way.
      // The way in is a short clear tube: a fast marble that collides with another over the well can be knocked back onto
      // the track, and an open end let it fall off the side.
      const W = WELL;
      t.tube = true; t.run(0.3); t.tube = false;
      t.jump(0.15 + W.out, -R - W.gap - wellDepth() - W.tube - W.drop - W.tray, W.r, 0.3).run(1.4);
    },
    build: (geom, samples) => well(geom, samples) },
  { id: 'lanes', name: 'Split lanes', cat: 'thrills', icon: 'top',
    glyph: '<path class="line" d="M4 24h10l8-12h18M22 36h18M14 24l8 12M40 12l8 12h6M40 36l8-12"/><path class="line" d="M24 31l3 3m3-3l3 3m3-3l3 3"/>',
    draw: t => {
      const P = LANES, L = lanesLength();
      boardEntry(t).jump(L, -P.below - (L - P.start) * P.fast - 0.03, 0, 0.3).run(1.4);
    },
    build: (geom, samples) => lanes(geom, samples) },
  { id: 'frog', name: 'Bullfrog', cat: 'toys', icon: 'top', machine: 'frog',
    glyph: '<ellipse class="line" cx="30" cy="30" rx="16" ry="12"/><circle class="line" cx="22" cy="17" r="5"/><circle class="line" cx="38" cy="17" r="5"/><circle class="dot" cx="22" cy="17" r="2"/><circle class="dot" cx="38" cy="17" r="2"/><path class="line" d="M18 34q12 8 24 0M14 40l-8 8M46 40l8 8"/>',
    draw: t => {
      // Track up to the barrier and the frog's mouth; it starts again past the frog, from the tray it spits onto.
      // The lip is just past the track's end; the frog's middle is behind the hinge; turned round, the hinge is
      // that far past the middle, and the tray runs on from there.
      const F = FROG;
      // The queue's track starts with an air brake. Marbles that come in fast (after a big drop or chutes) hit the queue
      // at the barrier hard enough to ride up over it and off the open track, or are thrown over the jaw's sides off the
      // mouthful. Slowed to the speed a slow lead-in gives, they do neither.
      t.tube = true; t.run(0.1); t.flow = FLOW_BRAKE; t.run(0.7); t.flow = FLOW_NONE; t.run(0.1); t.tube = false;
      // The track out starts with a short clear tube (with the plate above its mouth, see below): on the Moon a marble
      // knocked up where the pond narrows hopped out of an open trough.
      t.run(0.7).jump(F.gap + F.long + 2 * F.behind + F.tray, -F.drop - F.under - F.fall, 0, 0.3);
      t.tube = true; t.run(0.8); t.tube = false; t.run(0.6);
    } },
  { id: 'volcano', name: 'Volcano', cat: 'toys', icon: 'top',
    glyph: '<path class="line" d="M6 50L22 20h12l16 30z"/><path class="line" d="M24 14c-2-4 1-7 4-6 1-4 7-4 8 0 4 0 5 5 1 7"/><path class="line" d="M26 20l2 6 3-6"/>',
    draw: t => {
      // The track ends at the crater's rim; it starts again at the moat's opening, beyond the cone.
      const V = VOLCANO;
      t.run(0.3).jump(V.crater + V.out + V.exit, -volcanoDrop(), 0, 0.3).run(1.4);
    },
    build: (geom, samples) => volcano(geom, samples) },
  { id: 'hole', name: 'Black hole', cat: 'toys', icon: 'top',
    glyph: '<circle class="dot" cx="16" cy="32" r="7"/><path class="line" d="M16 18c9 0 14 7 14 14s-6 13-14 13S3 39 4 31"/><circle class="line" cx="43" cy="20" r="6"/><path class="line" d="M43 8v4M43 28v4M31 20h4M51 20h4M35 12l3 3M48 25l3 3M51 12l-3 3M35 28l3-3"/>',
    draw: t => {
      // Over the black hole's rim, tangent to the marbles' first lap (as the wishing well); the track starts again past the
      // white hole, carrying on the same way. The way in is a short clear tube, for the well's reason.
      const J = holeJump();
      t.tube = true; t.run(0.3); t.tube = false;
      t.jump(J.x, J.y, J.z, 0.3).run(1.4);
    },
    build: (geom, samples) => blackHole(geom, samples) },
  { id: 'trebuchet', name: 'Trebuchet', cat: 'lifts', icon: 'side',
    glyph: '<path class="line" d="M14 50l12-26 12 26M8 50h40M8 40L44 14"/><rect class="line" x="40" y="15" width="9" height="10"/><circle class="dot" cx="9" cy="40" r="4"/>',
    draw: t => {
      // In through an air brake (fast marbles are slowed to the speed of a slow lead-in), then a clear tube to the feeder.
      t.tube = true; t.run(0.1); t.flow = FLOW_BRAKE; t.run(0.7); t.flow = FLOW_NONE; t.run(0.4).run(0.5, STD_SLOPE, 0.45); t.tube = false;
      // The track starts again under the funnel, heading straight down in a clear tube, and turns to run on the way it came in.
      const L = trebuchetLayout(FEED.ahead, -FEED.floor + FEED.rest);
      t.jump(FEED.ahead, L.start, L.funnel.z, 0.3); t.tube = true; t.pitchArc(1.0, -HALF, P_STD).run(0.5); t.tube = false; t.run(1.4);
    },
    build: (geom, samples) => {
      const out = samples.findIndex(s => s.brk), E = samples[out - 1], floorY = E.y - FEED.floor;
      const L = trebuchetLayout(FEED.ahead, floorY + FEED.rest - E.y), at = (v: { x: number; y: number; z: number }) => ({ x: E.x + v.x, y: E.y + v.y, z: E.z + v.z });
      const wait = { x: E.x + FEED.ahead, y: floorY + FEED.rest, z: E.z }, wall = { ...wait, x: wait.x + 0.25 };
      geom.extras.push(...feederShell(E, 1, 0, floorY));
      geom.blobs.push({ x: wait.x - FEED.dropAt, y: floorY + 0.5, z: E.z, r: 0.8 });
      const placed = { ...L, rest: at(L.rest), pivot: at(L.pivot), funnel: at(L.funnel), throatY: E.y + L.throatY, start: E.y + L.start, path: L.path.map(q => ({ y: E.y + q.y, z: E.z + q.z })) };
      const low = trebuchet(geom, placed);
      geom.machine = { kind: 'trebuchet', wait, wall, floorY, pivot: placed.pivot, funnel: placed.funnel, gate: { x: E.x - TREB.meter, y: E.y - R + TREB.meter * 0.2, z: E.z }, out };
      return low;
    } },
  { id: 'jack', name: 'Jack-in-the-box', cat: 'lifts', icon: 'side',
    glyph: '<rect class="line" x="12" y="30" width="30" height="20"/><path class="line" d="M12 30L4 18M27 30v-6"/><circle class="line" cx="27" cy="16" r="7"/><path class="line" d="M42 38h6v6"/><circle class="dot" cx="27" cy="17" r="2.5"/>',
    draw: t => {
      // In through an air brake and a clear tube; the last of the track is open, so the lid can close just over it.
      t.tube = true; t.run(0.1); t.flow = FLOW_BRAKE; t.run(0.7); t.flow = FLOW_NONE; t.run(0.9); t.tube = false; t.run(0.6);
      // The track out starts at the end of the catch tray, with a short clear tube.
      const L = jackLayout(), T = L.tray;
      t.jump(T.x1, T.y1 + R, 0, 0.3); t.tube = true; t.run(0.8); t.tube = false; t.run(0.6);
    },
    build: (geom, samples) => jack(geom, samples) },
  { id: 'pinball', name: 'Pinball', cat: 'toys', icon: 'top',
    glyph: '<path class="line" d="M8 6v30l14 14h12l14-14V6"/><circle class="line" cx="20" cy="16" r="4"/><circle class="line" cx="36" cy="16" r="4"/><circle class="line" cx="28" cy="25" r="4"/><path class="line" d="M11 31l10 5M45 31l-10 5M8 26l5 3M48 26l-5 3"/>',
    draw: t => {
      const P = PINBALL, L = pinballLength();
      boardEntry(t).jump(L, -P.below - (L - P.start) * P.slope - 0.03, 0, 0.3); t.tube = true; t.run(1.0, 0.6, 0.35); t.tube = false; t.run(0.6, 0.35, STD_SLOPE);      // a short clear tube: a marble can leave the board hopping. Steep, or pairs stop in it
    },
    build: (geom, samples) => pinball(geom, samples) },
  { id: 'rough', name: 'Cobbles', cat: 'thrills', icon: 'top',
    glyph: '<path class="line" d="M8 6v30l14 14h12l14-14V6"/><ellipse class="line" cx="18" cy="13" rx="4" ry="6"/><ellipse class="line" cx="38" cy="13" rx="4" ry="6"/><ellipse class="line" cx="28" cy="22" rx="4" ry="6"/><ellipse class="line" cx="18" cy="31" rx="4" ry="6"/><ellipse class="line" cx="38" cy="31" rx="4" ry="6"/>',
    draw: t => {
      const P = ROUGH, L = roughLength();
      boardEntry(t).jump(L, -P.below - (L - P.start) * P.slope - 0.03, 0, 0.3); t.tube = true; t.run(1.0, 0.6, 0.35); t.tube = false; t.run(0.6, 0.35, STD_SLOPE);      // a short clear tube: a marble can leave the board hopping
    },
    build: (geom, samples) => rough(geom, samples) },
  { id: 'pileup', name: 'Pile-up', cat: 'toys', icon: 'top',
    glyph: '<path class="line" d="M4 12h26v32H4M30 12l20 10M30 44l20-10"/><path class="line" d="M30 8v40"/><circle class="dot" cx="24" cy="18" r="4"/><circle class="dot" cx="24" cy="28" r="4"/><circle class="dot" cx="24" cy="38" r="4"/><circle class="dot" cx="14" cy="23" r="4"/><circle class="dot" cx="14" cy="33" r="4"/>',
    draw: t => { boardEntry(t).jump(holdLength(), -HOLD.below - (holdLength() - HOLD.start) * HOLD.slope - 0.03, 0, 0.3).run(1.4); },
    build: (geom, samples) => { const { E: _, out, low, ...pen } = hold(geom, samples); geom.machine = { kind: 'pileup', ...pen, out }; return low; } },
  { id: 'dominoes', name: 'Dominoes', cat: 'toys', icon: 'side',
    glyph: '<path class="line" d="M6 46h44M10 46V18h5v28M20 46V18h5v28M30 45l6-27 5 1-6 27M38 45l11-21 4 2-10 20"/>',
    // The steepening way in is a clear tube, as on the other covered boards, so the pen's hood is built clear of its top. With
    // an open end the hood sat just over the trough, and a fast marble floating along the trough's cover came to rest on it.
    draw: t => { t.run(0.6); t.tube = true; t.run(0.8, STD_SLOPE, 0.45); t.tube = false; t.jump(holdLength(), -HOLD.below - (holdLength() - HOLD.start) * HOLD.slope - 0.03, 0, 0.3).run(1.4); },
    build: (geom, samples) => dominoes(geom, samples) },
  { id: 'susan', name: 'Lazy Susan', cat: 'toys', icon: 'top', machine: 'susan',
    glyph: '<circle class="line" cx="28" cy="28" r="20"/><circle class="line" cx="28" cy="28" r="7"/><path class="line" d="M28 8v13M28 35v13M8 28h13M35 28h13"/><circle class="dot" cx="16" cy="16" r="3"/>',
    draw: t => {
      t.run(0.4); t.tube = true; t.run(0.5).run(0.5, STD_SLOPE, 0.45); t.tube = false;     // queue in a clear tube for the feeder
      t.jump(FEED.ahead + SUSAN.pocket + SUSAN.out, -FEED.floor - SUSAN.drop - 0.3, 0, 0.3).run(1.4);
    } },
  { id: 'tornado', name: 'Twister', cat: 'lifts', icon: 'side', machine: 'tornado',
    glyph: '<path class="line" d="M8 8h40M12 16h32M17 24h22M21 32h14M24 40h8M27 48h3"/><circle class="dot" cx="40" cy="20" r="3"/>',
    draw: t => {
      // Into a clear tube, then round and round and up on the air, two whole turns, out at the top heading the way it came in.
      t.run(0.3); t.tube = true; t.run(TORNADO.lead - 0.7);         // into the tube early: a marble arriving fast cannot hop out first
      // The air starts a little before the climb, or a slow marble could come to rest in the dip at its foot.
      t.flow = FLOW_RISE; t.run(0.4).turn(4 * Math.PI, TORNADO.radius, -TORNADO.grade, 0.8);
      t.flow = FLOW_SETTLE; t.run(2.1, -0.1, STD_SLOPE);      // as long as an air lift's, so marbles leave as calmly
      t.tube = false; t.flow = FLOW_NONE; t.run(1.2);
    } },
  { id: 'gumball', name: 'Gumball', cat: 'toys', icon: 'side', machine: 'gumball',
    glyph: '<circle class="line" cx="28" cy="18" r="13"/><path class="line" d="M17 30h22l3 18H14zM24 40h8"/><circle class="dot" cx="24" cy="16" r="3"/><circle class="dot" cx="32" cy="20" r="3"/>',
    draw: t => {
      // Single file round a spiral ramp inside the globe (one whole turn, so it leaves heading the way it came in), then into the feeder.
      t.run(0.3); t.tube = true; t.turn(2 * Math.PI, GUMBALL.spiral, GUMBALL.slope, 0.6).run(0.5).run(0.5, STD_SLOPE, 0.45); t.tube = false;
      t.jump(FEED.ahead + GUMBALL.tray, -FEED.floor - GUMBALL.drop - GUMBALL.fall + R, 0, 0.3).run(1.4);
    } },
  { id: 'wheel', name: 'Ferris wheel', cat: 'lifts', icon: 'side', machine: 'wheel',
    glyph: '<circle class="line" cx="28" cy="24" r="17"/><path class="line" d="M28 7v34M11 24h34M16 12l24 24M40 12L16 36M28 24L16 50M28 24l12 26"/><circle class="dot" cx="28" cy="41" r="4"/>',
    draw: wheelPath },
  { id: 'hamster', name: 'Hamster wheel', cat: 'lifts', icon: 'side', machine: 'wheel',
    glyph: '<circle class="line" cx="28" cy="24" r="18"/><circle class="line" cx="28" cy="24" r="14"/><ellipse class="dot" cx="28" cy="35" rx="7" ry="4"/><path class="line" d="M16 42l-6 10M40 42l6 10"/>',
    draw: wheelPath },
  { id: 'rocket', name: 'Rocket', cat: 'lifts', icon: 'side',
    glyph: '<path class="line" d="M28 4c8 6 10 16 10 26v12H18V30c0-10 2-20 10-26zM18 34l-8 10v4h8M38 34l8 10v4h-8M23 48l-2 6M33 48l2 6"/><circle class="dot" cx="28" cy="22" r="4"/>',
    draw: t => {
      // In through an air brake (fast marbles are slowed to the speed of a slow lead-in), then a clear tube to the feeder.
      t.tube = true; t.run(0.1); t.flow = FLOW_BRAKE; t.run(0.7); t.flow = FLOW_NONE; t.run(0.4).run(0.5, STD_SLOPE, 0.45); t.tube = false;
      // The track starts again at the end of the chute out, beside the top of the tower, heading on the same way.
      const L = rocketLayout();
      t.jump(L.exit.x, L.exit.y, 0, 0.2).run(1.4);
    },
    build: (geom, samples) => rocket(geom, samples) },
  { id: 'claw', name: 'Claw crane', cat: 'toys', icon: 'top',
    glyph: '<path class="line" d="M6 6h44M28 6v16M20 30l8-8 8 8M20 30l-2 8 4 4M36 30l2 8-4 4"/><circle class="dot" cx="28" cy="38" r="4"/><path class="line" d="M6 50h44"/>',
    draw: t => {
      // In through an air brake (fast marbles are slowed to the speed of a slow lead-in), then a clear tube to the feeder.
      t.tube = true; t.run(0.1); t.flow = FLOW_BRAKE; t.run(0.7); t.flow = FLOW_NONE; t.run(0.4).run(0.5, STD_SLOPE, 0.45); t.tube = false;
      // The track starts again under the prize funnel, heading straight down in a clear tube, and turns to run on the way it came in.
      const L = clawLayout();
      t.jump(L.prize.x, L.start, 0, 0.3); t.tube = true; t.pitchArc(1.0, -HALF, P_STD).run(0.5); t.tube = false; t.run(1.4);
    },
    build: (geom, samples) => claw(geom, samples) },
  { id: 'gondola', name: 'Gondola', cat: 'lifts', icon: 'side',
    glyph: '<path class="line" d="M4 48L52 10"/><path class="line" d="M30 29v6"/><rect class="line" x="21" y="35" width="18" height="14" rx="3"/><path class="line" d="M21 41h18"/><circle class="dot" cx="30" cy="45" r="3"/>',
    draw: gondolaDraw, build: (geom, samples) => gondola(geom, samples) },
  { id: 'duck', name: 'Rubber duck', cat: 'toys', icon: 'side',
    glyph: '<path class="line" d="M10 34h26c6 0 10-4 10-10M10 34c0 8 6 12 16 12h8c8 0 12-6 12-12"/><circle class="line" cx="40" cy="18" r="8"/><path class="line" d="M48 18l7 2-7 3"/><circle class="dot" cx="41" cy="16" r="2"/><path class="line" d="M4 52q6-4 12 0t12 0 12 0 12 0"/>',
    draw: duckDraw, build: (geom, samples) => duck(geom, samples) },
  { id: 'finish', name: 'Finish', cat: 'track', role: 'finish', icon: 'top', draw: t => { t.run(1.6); } },
  // Railway. The first station takes marbles off the track; the far station puts them back on.
  { id: 'station', name: 'Station', cat: 'trains', role: 'station', line: 'rail', icon: 'top',
    glyph: '<path class="line" d="M8 22h40M12 22v22M44 22v22M6 44h44M14 22l14-12 14 12"/><circle class="dot" cx="28" cy="34" r="4"/>',
    draw: t => {
      // The marble track in, where marbles queue for the gate at its end. An air brake at the start of its tube (the bullfrog's)
      // slows fast arrivals, which would otherwise ram the queue two abreast, and two abreast can drop into the chute together and wedge.
      t.run(HOPPER.run - HOPPER.tube); t.tube = true; t.run(0.1); t.flow = FLOW_BRAKE; t.run(0.7); t.flow = FLOW_NONE; t.run(HOPPER.tube - 0.8); t.tube = false;
      t.rail = true; t.jump(RAIL.hopper + RAIL.turn - t.x, -RAIL.dropA - t.y);   // the middle of the line starts at the middle of the turnaround loop
      t.run(RAIL.spread, 0, 0);
    } },
  { id: 'rail', name: 'Rail', cat: 'trains', role: 'rail', line: 'rail', icon: 'top', draw: t => { t.onRails().run(4, 0, 0); } },
  { id: 'rail-long', name: 'Long rail', cat: 'trains', role: 'rail', line: 'rail', icon: 'top', draw: t => { t.onRails().run(8, 0, 0); } },
  { id: 'rail-l', name: 'Left', cat: 'trains', role: 'rail', line: 'rail', icon: 'top', draw: t => { t.onRails().run(0.4, 0, 0).turn(HALF, RAIL.curve, 0).run(0.4, 0, 0); } },
  { id: 'rail-r', name: 'Right', cat: 'trains', role: 'rail', line: 'rail', icon: 'top', draw: t => { t.onRails().run(0.4, 0, 0).turn(-HALF, RAIL.curve, 0).run(0.4, 0, 0); } },
  // Hills: a gentle climb or descent of RAIL.hill.rise, easing in and out of the grade so marbles riding a car feel no jolt.
  { id: 'rail-up', name: 'Hill up', cat: 'trains', role: 'rail', line: 'rail', icon: 'side', draw: t => { railHill(t, 1); } },
  { id: 'rail-down', name: 'Hill down', cat: 'trains', role: 'rail', line: 'rail', icon: 'side', draw: t => { railHill(t, -1); } },
  // Sights: a plain straight rail with something beside or over it that reacts to the trains going by (railSights.ts). Drawn only.
  { id: 'rail-xing', name: 'Crossing', cat: 'trains', role: 'rail', line: 'rail', icon: 'top', draw: sightDraw('rail-xing'),
    glyph: '<path class="line" d="M4 46h48M4 53h48M12 53V10M6 4l12 12M18 4L6 16M12 32h40"/><circle class="dot" cx="12" cy="24" r="4"/>' },
  { id: 'rail-gates', name: 'Old gates', cat: 'trains', role: 'rail', line: 'rail', icon: 'top', draw: sightDraw('rail-gates'),
    glyph: '<path class="line" d="M8 52V12M8 18h42v20H8M8 38l42-20M4 52h48"/><circle class="dot" cx="29" cy="28" r="5"/>' },
  { id: 'rail-wigwag', name: 'Wigwag', cat: 'trains', role: 'rail', line: 'rail', icon: 'side', draw: sightDraw('rail-wigwag'),
    glyph: '<path class="line" d="M10 53V8h28M34 8l-6 22M14 44q14 10 28 0M4 53h48"/><circle class="dot" cx="27" cy="34" r="7"/>' },
  { id: 'rail-signal', name: 'Signal', cat: 'trains', role: 'rail', line: 'rail', icon: 'side', draw: sightDraw('rail-signal'),
    glyph: '<path class="line" d="M20 53V6M20 16l24-12M12 53h16M26 40h26"/><circle class="dot" cx="20" cy="24" r="4"/>' },
  { id: 'rail-tower', name: 'Water tank', cat: 'trains', role: 'rail', line: 'rail', icon: 'side', draw: sightDraw('rail-tower'),
    glyph: '<rect class="line" x="10" y="8" width="24" height="18" rx="3"/><path class="line" d="M13 26l-4 27M31 26l4 27M14 40h16M34 18h10l6 10M4 53h48"/>' },
  { id: 'rail-bridge', name: 'Bridge', cat: 'trains', role: 'rail', line: 'rail', icon: 'side', draw: sightDraw('rail-bridge'),
    glyph: '<path class="line" d="M4 44h48M4 44l8-26h32l8 26M12 18l8 26 8-26 8 26 8-26M8 52h40"/>' },
  { id: 'station-end', name: 'Station', cat: 'trains', role: 'rail', line: 'rail', ends: true, icon: 'top',
    glyph: '<path class="line" d="M8 22h40M12 22v22M44 22v22M6 44h44M14 22l14-12 14 12"/><path class="line" d="M22 34h12M30 30l4 4-4 4"/>',
    draw: t => {
      t.onRails().run(RAIL.spread, 0, 0);                                 // the line ends at the middle of this station's turnaround loop
      t.rail = false; t.jump(RAIL.turn + RAIL.exitAhead, -RAIL.dropB, 0, 0.3).run(1.4);   // marble track again, beyond the loop's apex
    } },
  // The ridden coaster. The station takes marbles off the track (in this step they wait at its gate); the end
  // station puts them back on. Hidden from the strip unless the address has ?coaster (see main.ts).
  { id: 'coaster', name: 'Coaster station', cat: 'coaster', role: 'station', line: 'coaster', icon: 'top', ds: COASTER.ds,
    glyph: '<path class="line" d="M4 44h48M8 44c6-30 14-30 18-10s10 20 14-6 8-18 12-4"/><circle class="dot" cx="12" cy="20" r="4"/>',
    draw: t => {
      const S = stationLayout(), St = COASTER.station;
      // The marble track in, where marbles queue for the gate at its end: a clear tube, which starts with the bullfrog's air
      // brake, so a fast crowd arrives at the gate no faster than a slow lead-in would bring it.
      t.run(St.run - St.tube); t.tube = true; t.run(0.1); t.flow = FLOW_BRAKE; t.run(0.7); t.flow = FLOW_NONE; t.run(St.tube - 0.8); t.tube = false;
      t.rail = true; t.jump(S.railStart - t.x, S.railY - t.y); t.run(S.railEnd - S.railStart, 0, 0);   // the coaster's track, below
    } },
  { id: 'cst-track', name: 'Track', cat: 'coaster', role: 'rail', line: 'coaster', icon: 'top', ds: COASTER.ds, draw: t => { t.onRails().run(COASTER.track, 0, 0); } },
  { id: 'cst-lift', name: 'Lift hill', cat: 'coaster', role: 'rail', line: 'coaster', icon: 'side', ds: COASTER.ds, draw: coasterLift },
  { id: 'cst-drop', name: 'Drop', cat: 'coaster', role: 'rail', line: 'coaster', icon: 'side', ds: COASTER.ds, draw: coasterDrop },
  { id: 'cst-hill', name: 'Hill', cat: 'coaster', role: 'rail', line: 'coaster', icon: 'side', ds: COASTER.ds, draw: coasterHill },
  { id: 'cst-l', name: 'Left', cat: 'coaster', role: 'rail', line: 'coaster', icon: 'top', ds: COASTER.ds, draw: t => { t.onRails().run(0.4, 0, 0).turn(HALF, COASTER.turn, 0, COASTER.turnRamp).run(0.4, 0, 0); } },
  { id: 'cst-r', name: 'Right', cat: 'coaster', role: 'rail', line: 'coaster', icon: 'top', ds: COASTER.ds, draw: t => { t.onRails().run(0.4, 0, 0).turn(-HALF, COASTER.turn, 0, COASTER.turnRamp).run(0.4, 0, 0); } },
  { id: 'cst-loop', name: 'Loop', cat: 'coaster', role: 'rail', line: 'coaster', icon: 'side', ds: COASTER.ds, draw: t => { t.onRails().run(0.6, 0, 0).loop(COASTER.loop.r, COASTER.loop.drift, 0).run(1.2, 0, 0); } },
  { id: 'cst-end', name: 'End station', cat: 'coaster', role: 'rail', line: 'coaster', ends: true, icon: 'top', ds: COASTER.ds,
    glyph: '<path class="line" d="M4 30h34M38 22v16M42 22v16"/><path class="line" d="M24 40h22l-4 8H28z"/><circle class="dot" cx="16" cy="26" r="4"/>',
    draw: t => {
      const E = endLayout(), C = COASTER.end;
      t.onRails().run(E.railEnd, 0, 0);                                                       // brakes, the stopping place, and a little track beyond
      // Marble track again, beside the end of the tray: the tray narrows into it, and its first stretch is a short clear tube,
      // which calms a marble still hopping from the pour.
      t.rail = false; t.jump(E.tray1 - t.x, -C.outBelow, C.trayAside, 0.3); t.tube = true; t.run(0.9); t.tube = false; t.run(0.5);
    } },
];

/**
 * How firmly the forecast must have a marble pressed onto the track at the top of a loop, in
 * units of its weight. Set well above zero: it puts the "too slow" line between one chute and
 * two, and leaves room for the forecast being off.
 */
const LOOP_GRIP = 0.43;

/** The slowest arrival (as v*v/g) that still carries a marble all the way round the piece's loops. */
function minEntrySpeed(samples: RawPt[]): number {
  const n = samples.length, P = new Float32Array(3 * n);
  samples.forEach((s, i) => { P[3 * i] = s.x; P[3 * i + 1] = s.y; P[3 * i + 2] = s.z; });
  const path = { n, P, tube: Uint8Array.from(samples, s => +s.tube), flow: Uint8Array.from(samples, s => s.flow), piece: new Uint16Array(n),
    brk: Uint8Array.from(samples, s => +s.brk), roll: Uint8Array.from(samples, s => +s.roll), qset: Float32Array.from(samples, s => s.q) };
  const holds = (q0: number) => { const sw = sweep(path, q0); for (let i = 0; i < n; i++) if (sw.roll[i] && sw.press[i] < LOOP_GRIP) return false; return true; };
  let lo = 0.1, hi = 40;
  for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; if (holds(mid)) hi = mid; else lo = mid; }
  return hi;
}

const cache = new Map<string, PieceGeom>();

export function pieceDef(id: string): PieceDef | undefined { return PIECES.find(p => p.id === id); }

export function pieceGeom(id: string): PieceGeom {
  const hit = cache.get(id);
  if (hit) return hit;
  const def = pieceDef(id);
  if (!def) throw new Error('Unknown piece: ' + id);
  const t = new Turtle();
  def.draw(t);
  const samples = t.resampled(def.ds), last = samples[samples.length - 1];
  const geom: PieceGeom = { def, samples, exit: { x: last.x, y: last.y, z: last.z, yaw: t.yaw }, extras: [], blobs: [], lowest: 0, minQ: 0 };
  let low = Infinity;
  for (const s of samples) low = Math.min(low, s.y - (s.rail ? RAIL.base : R + WALL));
  // A railway takes up room for both tracks and a train on each, and in a station for its turnaround loop.
  const rails = def.line === 'rail' ? samples.filter(s => s.rail) : [];
  if (def.line === 'coaster') low = Math.min(low, coasterBuild(def, geom, samples));
  rails.forEach((s, i) => {
    if (i % 5 && i !== rails.length - 1) return;
    const along = i * (def.ds ?? 0.2), left = (rails.length - 1 - i) * (def.ds ?? 0.2);
    const w = def.role === 'station' ? halfWidth(along, Infinity, false) : def.id === 'station-end' ? halfWidth(left, Infinity, false) : RAIL.apart;
    geom.blobs.push({ x: s.x, y: s.y + RAIL.lift, z: s.z, r: w + 0.7 });
  });
  if (SIGHT_OF[def.id]) geom.blobs.push(...sightBlobs(SIGHT_OF[def.id]));      // a sight's road, masts or tower
  if (def.role === 'station' && def.line === 'rail') {
    // The chute just beyond the end of the track, over the loop's apex: the coaster station's chute, with its door.
    const E = samples[samples.findIndex(s => s.brk) - 1], H = HOPPER, { cx, rim } = stationChute(geom, E, H);
    geom.loader = { gate: { x: E.x, y: E.y, z: 0 }, yaw: 0, c: { x: cx, y: rim, z: 0 }, rimR: H.r + 0.1 };
    geom.blobs.push({ x: cx, y: rim - 0.4, z: 0, r: 0.8 });
  }
  if (def.id === 'station-end') {
    // The tray beyond the loop's apex. A car tips over its outside edge into it; it leads into the track again.
    const X = samples[samples.findIndex(s => s.brk)], C = rails[rails.length - 1], apex = C.x + RAIL.turn;
    // Its back wall stays below the lowest the tipping car's edge goes, so nothing is ever caught between them.
    geom.extras.push(tray(apex + 0.6, X.x, 0, TRAIN_TRAY, C.y - 0.8, X.y - R, 0xfdfdfd, true, 1.0));      // wider than the car is long, so marbles pouring from its ends land well inside
    geom.blobs.push({ x: (apex + X.x) / 2 + 0.3, y: C.y - 0.8, z: 0, r: 1.1 });
  }
  if ((def.role === 'station' && def.line === 'rail') || def.id === 'station-end') {
    // Room for the platform and the station house, on the left of the loop.
    const c = def.role === 'station' ? rails[0] : rails[rails.length - 1], flip = def.role === 'station' ? 1 : -1, P = STATION.platform, H = STATION.house;
    for (const u of [P.u0 + 0.6, (P.u0 + P.u1) / 2, P.u1 - 0.6]) geom.blobs.push({ x: c.x + flip * u, y: c.y + 0.6, z: c.z + (P.v0 + P.v1) / 2, r: 0.7 });
    for (const u of [H.u0 + 0.7, H.u1 - 0.7]) geom.blobs.push({ x: c.x + flip * u, y: c.y + 0.9, z: c.z + (H.v0 + H.v1) / 2, r: 1.1 });
  }
  if (rails.length && def.role !== 'rail' || def.id === 'station-end') {
    // The far half of the turnaround loop, round the apex.
    const c = def.id === 'station-end' ? rails[rails.length - 1] : rails[0], dir = def.id === 'station-end' ? 1 : -1;
    geom.blobs.push({ x: c.x + dir * RAIL.turn * 0.6, y: c.y + RAIL.lift, z: c.z, r: RAIL.turn + 0.5 });
  }
  if (def.role === 'finish') {
    const rim = last.y - (R + WALL) - 0.05, cx = last.x + TUB_R;
    geom.extras.push(tub(cx, rim, TUB_R, TUB_DEPTH));
    geom.finish = { x: cx, y: rim - TUB_DEPTH, z: 0, r: TUB_R, rim };
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      for (const dy of [-0.6, 1.0, 2.4]) geom.blobs.push({ x: cx + Math.cos(a) * 1.5, y: rim + dy, z: Math.sin(a) * 1.5, r: 0.9 });
    }
    low = Math.min(low, rim - TUB_DEPTH - 0.12);
  }
  if (def.machine) {
    const out = samples.findIndex(s => s.brk), E = samples[out - 1], X = samples[out];
    if (def.machine === 'toilet') {
      const cx = E.x + BOWL_R, rim = E.y - (R + WALL) - 0.05, plugY = rim - BOWL_DEEP - 0.04;     // at the bottom of the bowl, where the swirl can reach a marble
      // Rim wall with a gap where the track pours in, the funnel, and the throat the plug closes.
      geom.extras.push(revolve([[BOWL_R, rim + 0.3], [BOWL_R, rim], [0.5, rim - BOWL_DEEP], [0.5, plugY - 0.12]], cx, 0, 0xfdfdfd,
        (a, row) => row === 0 && Math.abs(a - Math.PI) < 0.5));
      geom.extras.push(box(cx + BOWL_R, cx + BOWL_R + TANK.deep, rim - 0.3, rim + TANK.top, -TANK.half, TANK.half, 0xfdfdfd));   // the tank, which also stops fast marbles
      // A clear splash guard on the seat, leaning in at the top, with a hole just big enough for the tube the track comes in by.
      // A fast marble hitting the heap in the bowl can be thrown up a long way, and one carried round by the water can climb
      // the wall; both went over the low rim. Cheeks either side of the tube close the corners between it and the guard.
      geom.extras.push({ ...splashGuard(cx, rim), clear: true });
      for (const side of [-1, 1]) geom.extras.push({ ...box(E.x - 0.3, cx - Math.sqrt(BOWL_R * BOWL_R - GUARD.hole * GUARD.hole) + 0.06, rim - 0.15, rim + GUARD.top, side * GUARD.hole - 0.02, side * GUARD.hole + 0.02, 0xfdfdfd), clear: true });
      geom.machine = { kind: 'toilet', c: { x: cx, y: rim, z: 0 }, rimR: BOWL_R, plugY, plugR: 0.52, out };
      geom.blobs.push({ x: cx, y: rim - 0.5, z: 0, r: 1.5 }, { x: cx + BOWL_R + 0.5, y: rim + 0.8, z: 0, r: 1.4 }, { x: cx, y: rim + 0.9, z: 0, r: 1.2 }, { x: cx + BOWL_R + 0.5, y: rim + 2.6, z: 0, r: 1.1 });
    } else if (def.machine === 'gate') {
      // The pen, built behind the start of the track (which is at x = 0, the trough's bottom R below its axis).
      const P = PEN, floor = (x: number) => -R + Math.max(0, -x - 0.05) * P.slope, verts: number[] = [], idx: number[] = [], wv: number[] = [], wi: number[] = [];
      const quad = (a: number[], b: number[], c: number[], d: number[], v = verts, ix = idx) => { const n = v.length / 3; v.push(...a, ...b, ...c, ...d); ix.push(n, n + 1, n + 2, n, n + 2, n + 3); };
      // Where the pen meets the track it is the trough's width; it widens to the full pen by the gate.
      const half = (x: number) => (x >= 0 ? R : x <= -P.narrow ? P.halfWide : R + (P.halfWide - R) * (-x / P.narrow));
      const xs = [0.1, 0, -P.narrow * 0.25, -P.narrow * 0.5, -P.narrow * 0.75, -P.narrow, -P.back];
      for (let i = 0; i + 1 < xs.length; i++) {
        const a = xs[i], b = xs[i + 1], ya = floor(a), yb = floor(b);
        quad([a, ya, -half(a)], [a, ya, half(a)], [b, yb, half(b)], [b, yb, -half(b)]);
        for (const side of [-1, 1]) quad([a, ya, side * half(a)], [b, yb, side * half(b)], [b, yb + P.wall, side * half(b)], [a, ya + P.wall, side * half(a)], wv, wi);
      }
      const bk = -P.back, yb = floor(bk);
      quad([bk, yb, -P.halfWide], [bk, yb, P.halfWide], [bk, yb + P.wall, P.halfWide], [bk, yb + P.wall, -P.halfWide], wv, wi);
      geom.extras.push({ verts, idx, color: 0xfdfdfd });
      // The walls are slick. Marbles squeezed into the narrowing can arch across it, three abreast, and with grippy walls
      // the arch held for good (about one race in a hundred, on every world). With no grip at the walls, the arch's ends slip.
      geom.extras.push({ verts: wv, idx: wi, color: 0xfdfdfd, slick: true });
      const spots: Vec[] = [];
      for (const back of P.rows) for (let k = -2; k <= 2; k++) spots.push({ x: -back, y: floor(-back) + MR + 0.03, z: k * P.across });
      geom.blobs.push({ x: -P.back / 2, y: floor(-P.back / 2), z: 0, r: P.halfWide + 0.3 });
      geom.machine = { kind: 'gate', gate: { x: -P.gate, y: floor(-P.gate), z: 0 }, halfWide: P.halfWide, spots, pen: { x0: -P.back, x1: -P.gate + 0.3, halfWide: P.halfWide }, out: samples.length - 1 };
    } else if (def.machine === 'susan') {
      const S = SUSAN, floorY = E.y - FEED.floor, wait = { x: E.x + FEED.ahead, y: floorY + FEED.rest, z: 0 }, wall = { ...wait, x: wait.x + 0.25 };
      geom.extras.push(...feederShell(E, 1, 0, floorY));
      const c = { x: wait.x + S.pocket, y: floorY - S.drop, z: 0 };
      // The fence round the table, with a gap where it faces on along the track.
      geom.extras.push(revolve([[S.fence, c.y + 0.5], [S.fence, c.y - 0.35]], c.x, 0, 0xfdfdfd, a => Math.min(a, 2 * Math.PI - a) < S.gap));
      geom.extras.push(tray(c.x + S.fence - 0.12, X.x, 0, 0.55, c.y - 0.3, X.y - R, 0xfdfdfd, false));     // open at the back, where marbles roll in from the table
      geom.blobs.push({ ...c, r: S.fence + 0.3 }, { x: c.x, y: c.y + 0.9, z: 0, r: 1.4 });
      low = Math.min(low, c.y - 0.6);
      geom.machine = { kind: 'susan', c, wait, wall, floorY, out };
    } else if (def.machine === 'frog') {
      const F = FROG, floorY = E.y - R - F.drop, c = { x: E.x + F.gap + F.long + F.behind, y: floorY, z: 0 };
      const spat = c.x + F.behind, y0 = floorY - F.under;           // where the hinge is once the frog has turned round
      // The frog sits over a clear pond: a wide tray reaching back under the end of the track and out to either side, so a
      // marble that leaves the frog any way but the spit (thrown off the mouthful, off the lip as it hops, or dropped
      // from the end of the track as it turns away) lands in it and goes on. Its floor near the spit is where the old
      // narrow tray's was (the open jaw must clear a marble lying there), and it narrows into the track: spat marbles
      // reach the far end still rolling from side to side, and one at the edge of a square mouth rode over the side of
      // the trough where it starts.
      const back = E.x - FROG_POND.behind, yBack = y0 + ((y0 - (X.y - R)) * (spat - 1.2 - back)) / (X.x - (spat - 1.2));
      geom.extras.push({ ...tray(back, X.x, 0, FROG_POND.half, yBack, X.y - R, 0x7fb7d9, true, FROG_POND.taper, FROG_POND.wall), clear: true });
      // A tall clear back wall either side of the track coming in. When the frog had to go with a marble left on its lip
      // (the queue backed up past the barrier), the hop threw that marble back and out sideways, over the low back edge
      // of the pond and down to the ground.
      for (const side of [-1, 1]) geom.extras.push({ ...box(back - 0.04, back, yBack, yBack + FROG_POND.wall, side > 0 ? R + 0.2 : -FROG_POND.half, side > 0 ? FROG_POND.half : -R - 0.2, 0xcfe8ff), clear: true });
      for (let x = back + 0.8; x < X.x - 0.5; x += 1.2) for (const z of [-1.4, 0, 1.4]) geom.blobs.push({ x, y: yBack + 0.6, z, r: 1.1 });
      // A clear plate across the top of the narrows, as high as the pond's walls, from just above the trough: spat marbles
      // that bounced up, and marbles flicked by the closing jaw, flew out over the narrows and off the trough beyond. A
      // marble riding up the trough's wall clears its bottom edge.
      geom.extras.push({ ...box(X.x - 0.04, X.x, X.y + 0.6, X.y - R + FROG_POND.wall, -R - 0.1, R + 0.1, 0xcfe8ff), clear: true });
      // A hidden plate hanging from the track's end, down past the top of the lip when the frog squats. Without it a slow
      // marble could sit on the lip, wedged under the end of the track, and be crushed between them as the frog rose.
      geom.extras.push({ ...box(E.x - 0.04, E.x, floorY + F.lip - 0.4, E.y - R, -F.wide - 0.08, F.wide + 0.08, 0xfdfdfd), hidden: true });
      geom.blobs.push({ x: c.x, y: floorY + 0.6, z: 0, r: F.long + F.behind + 0.5 }, { x: spat + 0.8, y: y0, z: 0, r: 1.1 });
      low = Math.min(low, y0 - 0.2);
      geom.machine = { kind: 'frog', c, gate: { x: E.x - 0.55, y: E.y - R, z: 0 }, out };
    } else if (def.machine === 'tornado') {
      // The middle of the spiral: one radius to the left of where it starts climbing.
      const rising = samples.filter(s => s.flow === FLOW_RISE), a = rising[0], b = rising[rising.length - 1];
      const c = { x: TORNADO.lead, y: a.y, z: a.z - TORNADO.radius };
      geom.blobs.push({ x: c.x, y: (a.y + b.y) / 2, z: c.z, r: TORNADO.radius + 1.2 });
      geom.machine = { kind: 'tornado', c, high: b.y - a.y, radius: TORNADO.radius, out: samples.length - 1 };
    } else if (def.machine === 'gumball') {
      const floorY = E.y - FEED.floor, wait = { x: E.x + FEED.ahead, y: floorY + FEED.rest, z: 0 }, wall = { ...wait, x: wait.x + 0.25 };
      geom.extras.push(...feederShell(E, 1, 0, floorY));
      const y0 = floorY - GUMBALL.drop;
      geom.extras.push(tray(wait.x - 0.7, X.x, 0, 0.6, y0, y0 - GUMBALL.fall, 0xfdfdfd));
      // The globe sits round the spiral: its middle over the spiral's middle (one radius to the left of where it starts).
      const first = samples[2], globe = { x: first.x, y: first.y - (2 * Math.PI * GUMBALL.spiral * GUMBALL.slope) / 2, z: first.z - GUMBALL.spiral, r: GUMBALL.spiral + 0.75 };
      // The globe's room is the glass less GUMBALL.glassRoom: marbles never touch the glass, and everything else's room is
      // padded at least that much past its solid parts. At the full radius the globe, which hangs back over the joint
      // round the end of the incoming track, just touched the room of the track or board before it, so a Gumball was
      // refused straight after a Long, a Dominoes or a Pile-up with nothing in the way.
      geom.blobs.push({ ...globe, r: globe.r - GUMBALL.glassRoom }, { x: wait.x, y: floorY - 0.4, z: 0, r: 1.0 }, { x: (wait.x + X.x) / 2, y: y0, z: 0, r: 0.9 });
      geom.machine = { kind: 'gumball', globe, wait, wall, floorY, out };
    } else if (def.machine === 'drums') {
      const floorY = E.y - FEED.floor, wait = { x: E.x + FEED.ahead, y: floorY + FEED.rest, z: 0 }, wall = { ...wait, x: wait.x + 0.25 };
      geom.extras.push(...feederShell(E, 1, 0, floorY));
      geom.blobs.push({ x: wait.x - FEED.dropAt, y: floorY + 0.5, z: 0, r: 0.8 });
      const B = BOUNCERS[def.id], pads = B.pads.map(p => ({ x: wait.x + p.x, y: floorY + p.y, z: p.z, r: p.r, tilt: p.tilt, side: p.side }));
      for (const p of pads) {
        geom.extras.push(dish(p.x, p.y, p.z, p.r, p.tilt, p.side));
        geom.blobs.push({ x: p.x, y: p.y - 0.25, z: p.z, r: p.r + 0.15 }, { x: p.x, y: p.y + 0.9, z: p.z, r: 0.8 });
        low = Math.min(low, p.y - 0.6);
      }
      const last = pads[pads.length - 1], y0 = last.y - B.tray.below;
      geom.extras.push(tray(wait.x + B.tray.from, wait.x + B.tray.to, 0, 0.95, y0, y0 - B.tray.fall, 0xfdfdfd));
      for (let x = B.tray.from; x <= B.tray.to; x += 0.9) geom.blobs.push({ x: wait.x + x, y: y0 + 0.2, z: 0, r: 1.0 });
      geom.machine = { kind: 'drums', wait, wall, floorY, pads, out };
    } else if (def.machine === 'trampoline') {
      const T = TRAMP, B = T.basket, floorY = E.y - FEED.floor, wait = { x: E.x + FEED.ahead, y: floorY + FEED.rest, z: 0 }, wall = { ...wait, x: wait.x + 0.25 };
      geom.extras.push(...feederShell(E, 1, 0, floorY));
      const mat = { x: wait.x, y: floorY - T.drop, z: 0 }, y0 = mat.y - B.below;
      geom.extras.push(tray(wait.x + B.from, wait.x + B.to, 0, B.half, y0, y0 - B.fall, 0xfdfdfd, true, 1.2, 0.7));
      // Room for the trampoline and its net, the bounces above it, the throw's arc, and the basket.
      geom.blobs.push({ x: wait.x - FEED.dropAt, y: floorY + 0.5, z: 0, r: 0.8 }, { ...mat, r: T.r + 0.4 }, { x: mat.x, y: mat.y + 1.2, z: 0, r: T.r + 0.2 });
      for (let x = 1.2; x <= B.from; x += 0.9) geom.blobs.push({ x: wait.x + x, y: floorY + 0.6, z: 0, r: 1.0 });
      for (let x = B.from; x <= B.to; x += 0.9) geom.blobs.push({ x: wait.x + x, y: y0 + 0.4, z: 0, r: 1.2 });
      low = Math.min(low, mat.y - 0.6);
      geom.machine = { kind: 'trampoline', mat, r: T.r, net: T.net, wait, wall, floorY, out };
    } else {
      // E is the end of the queue tube, heading right (+z). The floor that holds the waiting marble is just past it.
      const floorY = E.y - FEED.floor, wait = { x: E.x, y: floorY + FEED.rest, z: E.z + FEED.ahead }, wall = { ...wait, z: wait.z + 0.25 };
      const c = { x: E.x, y: floorY - 0.4 + WHEEL_R, z: wait.z }, top = c.y + WHEEL_R;
      geom.extras.push(...feederShell(E, 0, 1, floorY));
      geom.blobs.push({ x: E.x, y: floorY + 0.5, z: wait.z - FEED.dropAt, r: 0.8 });
      // The tray at the top, beside and partly under the buckets, leading into the track again.
      // Its mouth is a little narrower than the clear tube it leads into, so the front walls cover the tube's thin open
      // end: with the mouth as wide as the tube, a marble at the side of the mouth caught the tube's rim and went down
      // outside it (about one race in ten at Jupiter's gravity, tools/chaos 2026-12-20).
      geom.extras.push(tray(c.x - 1.1, X.x, c.z - WHEEL_ASIDE, 0.95, top - 1.5, X.y - R, 0xfdfdfd, true, 0, 0.55, 0.36));
      geom.machine = { kind: 'wheel', look: def.id === 'hamster' ? 'hamster' : 'ferris', c, radius: WHEEL_R, seats: WHEEL_SEATS, wait, wall, floorY, out };
      // Keep other track out of the buckets' way, but let it pass close beside the wheel.
      for (let k = 0; k < 44; k++) { const a = (k / 44) * Math.PI * 2; geom.blobs.push({ x: c.x + Math.cos(a) * WHEEL_R, y: c.y + Math.sin(a) * WHEEL_R, z: c.z, r: 0.45 }); }
      geom.blobs.push({ x: c.x, y: c.y, z: c.z + 0.4, r: 1.2 }, { x: c.x - 0.2, y: top - 1.2, z: c.z - WHEEL_ASIDE, r: 1.1 });
      low = Math.min(low, c.y - WHEEL_R - 0.45);
    }
  }
  const built = def.build?.(geom, samples);
  if (typeof built === 'number') low = Math.min(low, built);
  geom.lowest = low;
  if (samples.some(s => s.roll && !s.rail)) geom.minQ = minEntrySpeed(samples);     // a coaster loop has its own rule (see Run.check)
  cache.set(id, geom);
  return geom;
}

/** Forgets worked-out piece shapes. For tests that try different layouts. */
export function resetPieceCache() { cache.clear(); }
