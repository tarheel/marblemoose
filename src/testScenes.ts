import type { View, Probe } from './view';
import type { Run } from './core/run';
import { makeTerrain, type Terrain } from './core/terrain';
import { FrameLog, FrameCost, FrameNotes, StallLog, audioCount, probeAudio, formatReport, thousands, wrap, type SceneResult, type ReportInfo, type Quality } from './perf';
import { PARTS_FALLBACK, type RealParts, type RealSkin } from './real/index';
import { skinOf, type SkinId } from './core/scenery';
import { DISASTERS, offered, type DisasterKind } from './core/disasters';

/**
 * Test scenes: four fixed runs played one after another, 20 seconds each, with a race and a camera that moves the same
 * way every time, so the numbers from one device can be set beside another's. Each is checked by test/testScenes.test.ts
 * to build in full (the rules refuse some pieces back to back).
 */
export interface TestScene {
  name: string; about: string; ids: string[]; map: 'flat' | 'mountain' | 'island' | 'summit'; marbles: number;
  /** How high the run starts (else the usual 10). */
  start?: number;
  /** Passers-by brought at the start of the race, the same ones every time, by this seed (else they come by chance, as in play). */
  passers?: number;
}

export const TEST_SCENES: TestScene[] = [
  { name: 'Small', about: 'a short plain track', map: 'flat', marbles: 10, ids: ['start', 'straight', 'curve-l', 'chute', 'curve-r', 'finish'] },
  {
    name: 'Medium', about: 'ten machines on flat ground', map: 'flat', marbles: 10,
    ids: ['start', 'toilet', 'drums', 'lift', 'plinko', 'frog', 'lift', 'trampoline', 'susan', 'lift', 'gumball', 'wheel', 'dominoes', 'well', 'finish'],
  },
  {
    name: 'Large', about: 'a long run on the Mountain', map: 'mountain', marbles: 10,
    ids: ['start', 'frog', 'frog', 'lift', 'rough', 'susan', 'tornado', 'long', 'chute', 'spiral-r', 'rough', 'plinko', 'camelback', 'toilet', 'uturn-r', 'drop', 'uturn-r', 'lift', 's-r', 'camelback', 'lift', 'long', 'rough', 'wave', 'long', 'lift', 'curve-r', 'long', 'wheel', 'spiral-l', 'long', 'rough', 'lift', 'toilet', 'pileup', 'lift', 'tornado', 'curve-l', 'long', 'toilet', 'spiral-l', 'long', 'volcano', 'lift', 'finish'],
  },
  {
    // Added 2026-12-25 (see docs/handoffs/TUNNELS.md): what the first three do not have.
    name: 'Tunnels', about: 'two tunnels and towers on the Mountain', map: 'summit', marbles: 10, start: 18, passers: 5,
    ids: ['start', 'chute', 'chute', 'chute', 'chute', 'uturn-r', 'drop', 'uturn-l', 's-r', 'long', 'curve-r', 'curve-r', 'lift', 'station', 'rail-long', 'rail-down', 'rail-l', 'rail-r', 'rail-up', 'rail', 'rail-down', 'rail-up', 'rail-down', 'rail', 'rail-down', 'station-end', 'finish'],
  },
];

/**
 * The disaster test (owner, 2026-12-22: frame rate during disasters had never been measured). Each disaster this
 * scenery offers starts one second into a race of ten on the Medium scene, always with the same seed (so the same
 * pieces are hit, the same way), and the camera does what the game does for it; each is measured for `DISASTER_SECS`.
 * First comes the same race with no disaster, to compare with. The tsunami needs the Island and the eruption a
 * mountain, so those play on `DISASTER_ISLAND` (the Medium scene's first machines: the Island has no room for all
 * ten before the finish) and on the Medium scene on the Mountain.
 */
export const DISASTER_SECS = 18;
export const DISASTER_SEED = 2026;
export const DISASTER_ISLAND: TestScene = { name: 'Island', about: 'six machines on the Island', map: 'island', marbles: 10, ids: ['start', 'toilet', 'drums', 'lift', 'plinko', 'frog', 'finish'] };
export const DISASTER_BASE = 'No disaster';
/** The scene a disaster is measured on. */
export function disasterScene(kind: DisasterKind): TestScene {
  const M = TEST_SCENES[1];
  if (kind === 'tsunami') return DISASTER_ISLAND;
  if (kind === 'eruption' || kind === 'avalanche') return { ...M, about: 'ten machines on the Mountain', map: 'mountain' };
  return M;
}
/** The disasters the test plays on this scenery (Flood is no longer offered anywhere), and those it leaves out. */
export function disasterKinds(skin: string): { play: DisasterKind[]; skip: DisasterKind[] } {
  const all = DISASTERS.map(d => d.id).filter(k => k !== 'flood');
  const fits = (k: DisasterKind) => offered(k, disasterScene(k).map, skin);
  return { play: all.filter(fits), skip: all.filter(k => !fits(k)) };
}
export interface DisasterRow { result: SceneResult; lowestSec: number }
export function formatDisasters(rows: DisasterRow[], skipped: string[], info: ReportInfo, cancelled = false): string {
  const pad = (t: string, n: number) => (t.length >= n ? t : t + ' '.repeat(n - t.length)), ms1 = (x: number) => x.toFixed(1);
  const lines = [
    `marblemoose disaster test${cancelled ? ' (stopped early)' : ''}`,
    `${pad('Disaster', 13)}${pad('fps', 5)}${pad('lowest s', 10)}${pad('1% low', 8)}${pad('slowest', 9)}${pad('phys', 6)}${pad('draw', 6)}${pad('draws', 7)}triangles`,
  ];
  for (const { result: r, lowestSec } of rows) {
    lines.push(`${pad(r.name, 13)}${pad(String(Math.round(r.fps)), 5)}${pad(lowestSec < 0 ? '-' : String(lowestSec), 10)}${pad(String(Math.round(r.low1)), 8)}${pad(Math.round(r.worstMs) + ' ms', 9)}${pad(ms1(r.physMs), 6)}${pad(ms1(r.drawMs), 6)}${pad(String(Math.round(r.calls)), 7)}${thousands(r.tris)}`);
  }
  if (skipped.length) lines.push(...wrap(`Not offered on this scenery, so not measured: ${skipped.join(', ')}.`, 66));
  lines.push(...wrap(`How to read it: each disaster starts one second into a race of ten and is measured for ${DISASTER_SECS} seconds, with the camera doing what the game does. fps is the average; lowest s is the fewest frames drawn in any one second; 1% low is the frame rate of the slowest 1% of frames; slowest is the longest single frame. phys and draw are average ms per frame for the physics and for drawing. "${DISASTER_BASE}" is the same race with nothing happening, to compare with. The tsunami plays on the Island and the eruption and the avalanche on the Mountain.`, 66));
  const stalls = rows.filter(r => r.result.stalls?.length);
  lines.push('', 'Stalls (frames over 100 ms; the longest of each)');
  if (!stalls.length) lines.push('None.');
  for (const { result: r } of stalls) { const st = r.stalls![0]; lines.push(`${pad(r.name, 13)}at ${st.at.toFixed(1)} s, ${Math.round(st.ms)} ms${st.programs ? `, ${st.programs} new shader${st.programs > 1 ? 's' : ''}` : ''}${(r.stallCount ?? 0) > 1 ? ` (${r.stallCount} in all)` : ''}`); }
  lines.push(
    '',
    ...(info.sound ? [`Sound ${info.sound}`] : []),
    `Graphics: ${info.graphics}`,
    `Pixels: ${info.canvas.w} x ${info.canvas.h}, screen pixel ratio ${+info.pixelRatio.toFixed(2)}, drawn at ${+info.drawRatio.toFixed(2)}`,
    `Device: ${info.device}`,
    `Graphics chip: ${info.gpu}`,
    `Version: ${info.version}, ${info.date}`,
  );
  return lines.join('\n');
}

/** Seconds each scene is measured for, and the second before that, not measured, while it appears and the race lines up. */
export const SCENE_SECS = 20;
export const SETTLE_SECS = 1;

/**
 * "What costs what": the Medium scene played fifteen times (and then the Tunnels scene seven, for what only it has), six seconds each, every other time with one thing left out of the picture
 * each time (View.probe). The first is the picture as it is; the frame rate gained by leaving a thing out is what that
 * thing costs on this device.
 */
export const COST_SECS = 6;
export const COSTS: { name: string; probe: Probe }[] = [
  { name: 'No shadows at all', probe: 'no-shadows' },
  { name: 'No scenery shadows', probe: 'no-scenery-shadows' },
  { name: 'No scenery', probe: 'no-scenery' },
  { name: 'No sky', probe: 'no-sky' },
  { name: 'Old look of the scenery', probe: 'old-meadow' },
  { name: 'No machines', probe: 'no-pieces' },
  { name: 'Softer picture (1x)', probe: 'soft-pixels' },
];
/** What only the Tunnels scene has: played on it after the others, the same way (2026-12-25). */
export const TUNNEL_COSTS: { name: string; probe: Probe; scene?: TestScene }[] = [
  { name: 'No tunnel ghosts', probe: 'no-ghosts' },
  { name: 'No towers', probe: 'no-towers' },
  { name: 'No passers-by', probe: 'no-passers' },
  // Added 2026-12-25: the owner's iPad played the Tunnels scene at 38 to 40 with each of the three above costing
  // nothing, so these two say whether it is the tunnels and the Mountain (the same run on flat land has neither) or
  // the Mountain alone (the ten-machine scene on it has no tunnel). On flat land the run must start at 40 to fit, so
  // its supports are taller than on the Mountain.
  { name: 'Same run on flat land', probe: 'none', scene: { ...TEST_SCENES[3], about: 'the Tunnels run on flat land', map: 'flat', start: 40 } },
  { name: 'Machines on Mountain', probe: 'none', scene: { ...TEST_SCENES[1], about: 'ten machines on the Mountain', map: 'summit' } },
];
/**
 * What the Mountain's ground costs (2026-12-25: the ten machines ran at 54 on flat land and 44 on the Mountain on the
 * owner's iPad): played on `MOUNTAIN_SCENE` after the others, the same way.
 */
export const MOUNTAIN_SCENE: TestScene = { ...TEST_SCENES[1], about: 'ten machines on the Mountain', map: 'summit' };
export const MOUNTAIN_COSTS: { name: string; probe: Probe }[] = [
  { name: 'Ground one color', probe: 'ground-plain' },
  { name: 'Ground grass only', probe: 'ground-grass' },
  { name: 'Ground depth first', probe: 'ground-depth' },
  // Cheaper versions of the ground, to see which is worth its change of look (the three above are only yardsticks).
  { name: 'Ground plain light', probe: 'ground-lambert' },
  { name: 'Ground rock one side', probe: 'ground-rock1' },
  { name: 'Ground plain photos', probe: 'ground-aniso1' },
  { name: 'Softer (Mountain)', probe: 'soft-pixels' },
  { name: 'Half shadows (Mtn)', probe: 'half-shadows' },
  { name: 'No shadows (Mountain)', probe: 'no-shadows' },
  { name: 'No scenery (Mountain)', probe: 'no-scenery' },
];
export const MOUNTAIN_BASE = 'Mountain, all on';
/** The name of the cost test's plain plays (everything on), one before and one after every play with a thing left out; and of those on the Tunnels scene. */
export const COST_BASE = 'Everything on';
export const TUNNEL_BASE = 'Tunnels, all on';
const isPlain = (name: string) => name === COST_BASE || name === TUNNEL_BASE || name === MOUNTAIN_BASE;
/**
 * The chip timing test: a still picture of the Medium and of the Large scene, each drawn in short bursts with one thing
 * left out at a time, the chip made to finish every picture (one pixel read back) before the next is sent. The time
 * per picture is then the chip's own, not rounded to the screen's 60 a second as a frame rate is. Each thing is timed
 * `CHIP_ROUNDS` times, in turn with everything on, with a rest at a very soft picture before every burst.
 */
export const CHIP: { name: string; probe: Probe }[] = [
  ...COSTS,
  { name: 'Shadows every other time', probe: 'half-shadows' },
  { name: 'Small shadow map (1024)', probe: 'small-shadow-map' },
  { name: 'No light from the sky', probe: 'no-env' },
  { name: 'No tone mapping', probe: 'no-tone' },
];
export const CHIP_ROUNDS = 5;
export const CHIP_BURST = 10;
export const CHIP_REST = 20;
export interface ChipRow { scene: string; name: string; ms: number[] }
const median = (a: number[]) => { const b = a.slice().sort((x, y) => x - y); return b.length ? (b[(b.length - 1) >> 1] + b[b.length >> 1]) / 2 : NaN; };
export function formatChip(rows: ChipRow[], info: ReportInfo, cancelled = false): string {
  const pad = (s: string, n: number) => (s.length >= n ? s : s + ' '.repeat(n - s.length));
  const lines = [`marblemoose chip timing${cancelled ? ' (stopped early)' : ''}`];
  for (const scene of [...new Set(rows.map(r => r.scene))]) {
    const mine = rows.filter(r => r.scene === scene), base = mine.find(r => r.name === COST_BASE), b = base ? median(base.ms) : NaN;
    lines.push(`${scene} scene`, `${pad('Left out', 26)}${pad('ms', 7)}${pad('saves', 8)}${pad('share', 7)}each round`);
    if (base) lines.push(`${pad(COST_BASE, 26)}${pad(b.toFixed(1), 7)}${pad('', 15)}${base.ms.map(x => x.toFixed(1)).join(' ')}`);
    for (const r of mine) {
      if (r === base || !r.ms.length) continue;
      const m = median(r.ms), d = b - m;
      lines.push(`${pad(r.name, 26)}${pad(m.toFixed(1), 7)}${pad(d.toFixed(1), 8)}${pad(isNaN(d) ? '' : Math.round(100 * d / b) + '%', 7)}${r.ms.map(x => x.toFixed(1)).join(' ')}`);
    }
    lines.push('');
  }
  lines.push(
    ...wrap('How to read it: ms is how long the graphics chip took over one still picture (the middle of its rounds; each round is a burst of ten pictures after a rest), saves is how much of that goes away with the thing left out, and share is that as a part of the whole picture. A 60-a-second screen allows 16.7 ms. A saving counts when it is bigger than the spread between the rounds of the same row.', 66),
    '',
    `Graphics: ${info.graphics}`,
    `Pixels: ${info.canvas.w} x ${info.canvas.h}, screen pixel ratio ${+info.pixelRatio.toFixed(2)}, drawn at ${+info.drawRatio.toFixed(2)}`,
    `Device: ${info.device}`,
    `Graphics chip: ${info.gpu}`,
    `Version: ${info.version}, ${info.date}`,
  );
  return lines.join('\n');
}
interface Step {
  scene: TestScene; name: string; about: string; secs: number; probe: Probe; parts?: Partial<RealParts>;
  /** The steady test: no race and a camera that does not move; the pixel ratio to draw at; the scene kept as it is, not built again. */
  still?: boolean; ratio?: number; keep?: boolean;
  /** The chip timing test: bursts are timed on this scene instead of frames counted. */
  chip?: boolean;
  /** The disaster test: the disaster started one second into the race (the camera then does what the game does). */
  disaster?: DisasterKind;
}
/**
 * The steady test: the ten-machine scene with no race and a still camera, so every picture is the same work, held for
 * `STEADY_SECS` at each of these pixel ratios with a rest between. If the frame rate of an unchanging picture drops
 * part-way and the graphics chip's time for it rises, the device slowed itself down; nothing in the game changed.
 */
export const STEADY_SECS = 45;
export const STEADY_REST = 8;
export const STEADY_RATIOS = [1.5, 1.25, 1];

/**
 * The cost test's result. A device's speed drifts by itself (an iPad that has warmed up slows its chip), by more than
 * the things measured, so the scene is played plain between every two plays with a thing left out and each of those is
 * compared only with the plain plays just before and after it. `rows` are in the order played: plain, thing, plain, ...
 */
export function formatCosts(rows: SceneResult[], info: ReportInfo, cancelled = false): string {
  const pad = (s: string, n: number) => (s.length >= n ? s : s + ' '.repeat(n - s.length));
  const lines = [
    `marblemoose what costs what${cancelled ? ' (stopped early)' : ''}`,
    `${pad('Left out', 22)}${pad('fps', 5)}${pad('plain', 9)}${pad('gain', 6)}${pad('idle', 6)}${pad('draws', 7)}triangles`,
  ];
  rows.forEach((s, i) => {
    if (isPlain(s.name)) return;
    const a = rows[i - 1], b = rows[i + 1], near = [a, b].filter(r => r && isPlain(r.name)) as SceneResult[];
    const base = near.length ? near.reduce((t, r) => t + r.fps, 0) / near.length : NaN, gain = Math.round(s.fps - base);
    const span = near.map(r => Math.round(r.fps)).join('-');
    lines.push(`${pad(s.name, 22)}${pad(String(Math.round(s.fps)), 5)}${pad(span, 9)}${pad(isNaN(base) ? '' : (gain > 0 ? '+' : '') + gain, 6)}${pad(s.idleMs.toFixed(1), 6)}${pad(String(Math.round(s.calls)), 7)}${thousands(s.tris)}`);
  });
  for (const base of [COST_BASE, TUNNEL_BASE, MOUNTAIN_BASE]) {
    const first = rows.find(r => r.name === base);
    if (first) lines.push(`${pad(base, 22)}${pad(String(Math.round(first.fps)), 5)}${pad('', 15)}${pad(first.idleMs.toFixed(1), 6)}${pad(String(Math.round(first.calls)), 7)}${thousands(first.tris)}`);
    const plain = rows.filter(r => r.name === base).map(r => Math.round(r.fps));
    if (plain.length) lines.push(`${base}, each time it was played: ${plain.join(' ')}`);
  }
  lines.push(
    ...wrap('How to read it: the ten-machine scene (and for tunnel ghosts, towers and passers-by the Tunnels scene) is played with one thing left out, and with everything on just before and just after (plain: those two frame rates). The last two rows are other scenes played between plays of the Tunnels scene: its run on flat land (no tunnels, no Mountain) and the ten machines on the Mountain (no tunnels); their gain is how much faster they are than the Tunnels scene. The rows after those are the ten machines on the Mountain with its ground drawn in one plain color, with grass alone (no rock or snow), and with its depth drawn first (so ground hidden behind a nearer slope is not shaded), then three cheaper versions of that ground (plain diffuse light; rock laid on from one side, not two; its photos read without the extra samples for slanted ground), the softer picture and the shadow map drawn every other picture, and last no shadows and no scenery there. Gain is the frame rate won by leaving the thing out, against the middle of its two plain plays, so the biggest gain is the most expensive thing on this device. If the plain numbers differ a lot from each other, the device itself was speeding up and slowing down (heat, other apps) and gains smaller than that difference mean nothing. A screen that tops out at 60 hides gains above it.', 66),
    '',
    ...(info.sound ? [`Sound ${info.sound}`] : []),
    `Graphics: ${info.graphics}`,
    `Pixels: ${info.canvas.w} x ${info.canvas.h}, screen pixel ratio ${+info.pixelRatio.toFixed(2)}, drawn at ${+info.drawRatio.toFixed(2)}`,
    `Device: ${info.device}`,
    `Graphics chip: ${info.gpu}`,
    `Version: ${info.version}, ${info.date}`,
  );
  return lines.join('\n');
}

/** Where the camera is `t` seconds into a scene: half a turn round the run's middle, rising and falling a little. */
export function cameraAt(t: number, radius: number): { theta: number; phi: number; radius: number } {
  const u = t / SCENE_SECS;
  return { theta: 0.65 + Math.PI * u, phi: 0.95 - 0.18 * Math.sin(2 * Math.PI * u), radius: radius * (0.8 + 0.15 * Math.cos(2 * Math.PI * u)) };
}

/** What the game lends the test scenes: a way to show a run with no saving, start a race, and put everything back. */
export interface TestHost {
  view: View;
  /** Shows these pieces on this ground. Nothing is saved and nothing goes on the Undo list. */
  show(ids: string[], terrain: Terrain, start?: number): Run;
  /** Lines up n racers and starts the race (the same spots every time). */
  race(n: number): void;
  /** Puts back the player's own run, ground, camera and look, as they were before the first scene. */
  restore(): void;
  /** The device lines of the result screen. */
  info(): ReportInfo;
  /** Starts a disaster as the game does, with this seed. */
  disaster(kind: DisasterKind, seed: number): void;
  /** The scenery the tests play on. */
  skin(): string;
}

/**
 * Seconds each play of the Scenery parts measurement is measured: the Small scene's camera path, sped up to fit (as the
 * cost test does). Meadow's: 17 plays (each part between two with everything on), about three minutes with the getting ready.
 * Added by the terrain and scenery thread (2026-12-18).
 */
export const PARTS_SECS = 8;
const PARTS_BASE = PARTS_FALLBACK[0].name;

/**
 * The Scenery parts report (for the skin named `skin`): each part's frame rate against the plays with everything on just before and after it (the
 * same reading as the cost test), then any shaders prepared while measuring and the longest stalls.
 */
export function formatParts(rows: SceneResult[], info: ReportInfo, cancelled: boolean, loaded: boolean, compiles: number[] = [], skin = 'Meadow'): string {
  const pad = (t: string, n: number) => (t.length >= n ? t : t + ' '.repeat(n - t.length));
  const lines = [
    `marblemoose ${skin} parts, Small scene at Nice${cancelled ? ' (stopped early)' : ''}`,
    ...(loaded ? [] : [`The realistic ${skin} did not arrive within 60 s: every row is the old look.`]),
    `${pad('Changed', 25)}${pad('fps', 5)}${pad('all on', 8)}${pad('gain', 6)}${pad('idle', 6)}${pad('draws', 6)}triangles`,
  ];
  rows.forEach((r, i) => {
    if (r.name === PARTS_BASE) return;
    const near = [rows[i - 1], rows[i + 1]].filter(q => q && q.name === PARTS_BASE) as SceneResult[];
    const base = near.length ? near.reduce((t, q) => t + q.fps, 0) / near.length : NaN, gain = Math.round(r.fps - base);
    lines.push(`${pad(r.name, 25)}${pad(String(Math.round(r.fps)), 5)}${pad(near.map(q => Math.round(q.fps)).join('-'), 8)}${pad(isNaN(base) ? '' : (gain > 0 ? '+' : '') + gain, 6)}${pad(r.idleMs.toFixed(1), 6)}${pad(String(Math.round(r.calls)), 6)}${thousands(r.tris)}`);
  });
  const first = rows.find(r => r.name === PARTS_BASE);
  if (first) lines.push(`${pad(PARTS_BASE, 25)}${pad(String(Math.round(first.fps)), 5)}${pad('', 14)}${pad(first.idleMs.toFixed(1), 6)}${pad(String(Math.round(first.calls)), 6)}${thousands(first.tris)}`);
  const plain = rows.filter(r => r.name === PARTS_BASE).map(r => Math.round(r.fps));
  if (plain.length) lines.push(`All on, each time it was played: ${plain.join(' ')}`);
  lines.push(...wrap(`How to read it: the Small scene at Nice, played with one part of the realistic ${skin} changed, and with everything on just before and after (all on: those two frame rates). Gain is the frame rate won by the change, so the biggest gain is the part that costs most on this device. "Everything old" is the look before the trial; "Props as merged" is the props as the trial first drew them. If the all-on numbers differ a lot from each other, the device itself was speeding up and slowing down, and smaller gains mean nothing. idle: ms a frame waited on the graphics chip or the screen.`, 66));
  const late = rows.map((r, i) => compiles[i] ? `${r.name} ${compiles[i]}` : '').filter(Boolean);
  lines.push('', late.length ? `Shaders prepared while measuring: ${late.join(', ')}.` : 'No shader was prepared while measuring.');
  const stalls = rows.filter(r => r.stalls?.length && r.name !== PARTS_BASE);
  if (stalls.length) {
    lines.push('', 'Stalls (frames over 100 ms; the longest of each play)');
    for (const r of stalls) { const st = r.stalls![0]; lines.push(`${pad(r.name, 25)}at ${st.at.toFixed(1)} s, ${Math.round(st.ms)} ms${st.programs ? `, ${st.programs} new shader${st.programs > 1 ? 's' : ''}` : ''}`); }
  }
  lines.push(
    '',
    `Graphics: ${info.graphics}`,
    `Pixels: ${info.canvas.w} x ${info.canvas.h}, screen pixel ratio ${+info.pixelRatio.toFixed(2)}, drawn at ${+info.drawRatio.toFixed(2)}`,
    `Device: ${info.device}`,
    `Graphics chip: ${info.gpu}`,
    `Version: ${info.version}, ${info.date}`,
  );
  return lines.join('\n');
}

/**
 * Runs the scenes. The game's frame loop calls `before(now)` before drawing (it moves the camera) and `after(dt)` after
 * (it logs the frame). While it runs, a bar across the top says which scene is playing and has a Stop button; the rest
 * of the screen takes no touches, so the camera and the run cannot be changed under it.
 */
export class TestScenes {
  active = false;
  private k = 0;
  private t = 0;
  private log = new FrameLog();
  private results: SceneResult[] = [];
  private radius = 40;
  private bar: HTMLElement;
  private label: HTMLElement;
  private sheet: HTMLElement;
  private text: HTMLElement;
  private shownAt = 0;
  /**
   * The stall log (see StallLog). A long frame is the gap between two pictures, so it holds the frame callback before
   * it: that callback's costs and notes are kept (`prevCost`, `prevNotes`) until the next frame shows how long the gap was.
   */
  private stalls = new StallLog();
  /** What the game did in this frame callback; the frame loop writes it (events, new shaders). */
  readonly notes = new FrameNotes();
  private prevNotes = new FrameNotes();
  private prevCost = { phys: 0, draw: 0, other: 0, total: 0 };
  private hadPrev = false;
  /** A timer every 10 ms while the scenes run: the longest gap between its ticks is how long the page was held. */
  private beatTimer = 0;
  private lastBeat = 0;
  private maxGap = 0;
  /** The longest gap of the frame now starting, and the sound counts over it (taken in `begin`). */
  private gap = 0;
  private audioAt = { ...audioCount };
  private audioGap = { ...audioCount };

  constructor(private host: TestHost) {
    this.bar = document.createElement('div'); this.bar.className = 'testing'; this.bar.hidden = true;
    const strip = document.createElement('div'); strip.className = 'toy testing-bar';
    this.label = document.createElement('span');
    const stop = document.createElement('button'); stop.type = 'button'; stop.className = 'toy'; stop.textContent = 'Stop';
    stop.addEventListener('click', () => this.finish(true));
    strip.append(this.label, stop); this.bar.appendChild(strip);

    this.sheet = document.createElement('div'); this.sheet.className = 'sheet'; this.sheet.hidden = true;
    const panel = document.createElement('div'); panel.className = 'toy panel results'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Test results');
    const h = document.createElement('h2'); h.textContent = 'Test results';
    this.text = document.createElement('pre'); this.text.className = 'report';
    const row = document.createElement('div'); row.className = 'row end';
    const copy = document.createElement('button'); copy.type = 'button'; copy.className = 'toy'; copy.textContent = 'Copy';
    copy.addEventListener('click', () => this.copy(copy));
    const close = document.createElement('button'); close.type = 'button'; close.className = 'toy done'; close.textContent = 'Close';
    close.addEventListener('click', () => { this.sheet.hidden = true; });
    row.append(copy, close); panel.append(h, this.text, row); this.sheet.appendChild(panel);
    document.body.append(this.bar, this.sheet);
  }

  /** Frames drawn in each second since the test began, with the scene playing and the sound work started in it. */
  private secs: { fps: number; step: number; sound: number; ratio: number; gpu: number }[] = [];
  private secAt = 0;
  private secFrames = 0;
  private secSound = 0;
  private timeline(): string[] {
    let fps = '', sound = '', sharp = '', gpu = '', any = false, moved = false;
    this.secs.forEach((x, i) => {
      const bar = i && x.step !== this.secs[i - 1].step ? '| ' : '';
      fps += bar + x.fps + ' '; sound += bar + x.sound + ' '; if (x.sound) any = true;
      gpu += bar + (x.gpu < 0 ? '-' : Math.round(x.gpu)) + ' ';
      sharp += bar + +x.ratio.toFixed(2) + ' '; if (!this.costs && x.ratio !== this.secs[0].ratio) moved = true;
    });
    return ['', ...wrap(`Second by second (frames drawn in each second of the whole test, a bar where the next scene begins): ${fps.trim()}`, 66),
      ...wrap(`Graphics chip's time for one picture in each of those seconds (ms, measured once a second; 16.7 is the most a 60-a-second screen allows): ${gpu.trim()}`, 66),
      ...(moved ? wrap(`Sharpness in each of those seconds (pixel ratio drawn at; Auto adjusts it): ${sharp.trim()}`, 66) : []),
      ...(any ? wrap(`Sound work started in each of those seconds (buffers made, recordings decoded, reverbs set up): ${sound.trim()}`, 66) : [])];
  }

  /** The scenes to play: the test scenes, or the cost test's scenes with a thing left out each time. */
  private steps: Step[] = [];
  private costs = false;
  /** True while the cost test plays: it sets the picture's sharpness itself, so nothing else may. */
  get costing(): boolean { return this.active && (this.costs || this.parts || this.steady || this.chip); }
  /** True while the disaster test plays. */
  private disasters = false;
  private skipped: string[] = [];
  /** Whether the camera is the game's own this frame (a disaster test step): the game should not leave it to the test. */
  get ownCamera(): boolean { return this.active && !!this.steps[this.k]?.disaster; }
  private steady = false;

  /** The steady test (see STEADY_RATIOS). */
  /* ---------- Chip timing ---------- */
  private chip = false;
  private chipRows: ChipRow[] = [];
  private chipAt = -1;               // which burst of the scene is next; -1 before the first
  private chipPixel = new Uint8Array(4);
  startChip() {
    if (this.active) return;
    this.costs = false; this.parts = false; this.steady = false; this.chip = true; this.disasters = false; this.chipRows = [];
    this.steps = [TEST_SCENES[1], TEST_SCENES[2]].map(sc => ({ scene: sc, name: sc.name, about: `timing the ${sc.name.toLowerCase()} scene`, secs: 1e9, probe: 'none' as Probe, still: true, chip: true }));
    this.begin0();
    this.next();
  }
  /**
   * Called once per frame callback; returns whether the scene is done. Each thing is timed like this: a rest at a
   * very soft picture (`CHIP_REST` frames, so the device has no reason to slow its chip: a base iPad does after 15 s
   * a little over budget), then the thing is left out and two ordinary frames are drawn at the level's own sharpness
   * (so its shaders and shadow map exist), then a burst: the same picture `CHIP_BURST` times, waiting for the chip
   * after each, timed as one span (a phone's clock ticks in whole milliseconds).
   */
  private chipStep(): boolean {
    const v = this.host.view, list = [{ name: COST_BASE, probe: 'none' as Probe }, ...CHIP], n = list.length, scene = this.steps[this.k].name;
    if (this.chipAt < 0) { this.chipAt = 0; this.chipPhase = 0; }
    const ph = this.chipPhase++;
    if (ph === 0) { v.probe('none'); v.setSharpness(0.5); return false; }
    if (ph < this.chipRest) return false;
    const what = list[this.chipAt % n];
    if (ph === this.chipRest) { v.setSharpness(v.sharpest); v.probe(what.probe); return false; }
    if (ph < this.chipRest + 2) return false;
    const gl = v.renderer.getContext(), draw = () => { v.render(0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.chipPixel); };
    draw();
    const t = performance.now();
    for (let i = 0; i < CHIP_BURST; i++) draw();
    let row = this.chipRows.find(r => r.scene === scene && r.name === what.name);
    if (!row) this.chipRows.push(row = { scene, name: what.name, ms: [] });
    row.ms.push((performance.now() - t) / CHIP_BURST);
    this.chipAt++; this.chipPhase = 0;
    this.label.dataset.left = `${Math.round(100 * this.chipAt / (n * this.chipRounds))}%`;
    if (this.chipAt < n * this.chipRounds) return false;
    v.probe('none'); v.setSharpness(v.sharpest); this.chipAt = -1;
    return true;
  }
  private chipPhase = 0;
  /** Rounds and rest frames; fewer in the dev script, where software drawing takes a third of a second a picture. */
  chipRounds = CHIP_ROUNDS;
  chipRest = CHIP_REST;

  startSteady() {
    if (this.active) return;
    this.costs = false; this.parts = false; this.steady = true; this.chip = false; this.disasters = false;
    const M = TEST_SCENES[1];
    this.steps = STEADY_RATIOS.flatMap((r, i): Step[] => [
      ...(i ? [{ scene: M, name: 'Rest', about: 'a rest', secs: STEADY_REST, probe: 'none' as Probe, still: true, ratio: 0.5, keep: true }] : []),
      { scene: M, name: `Sharpness ${r}`, about: `a still picture at sharpness ${r}`, secs: STEADY_SECS, probe: 'none' as Probe, still: true, ratio: r, keep: i > 0 },
    ]);
    this.begin0();
    this.next();
  }

  /**
   * The graphics chip's time for one picture, sampled once a second by the frame loop: after drawing it asks the chip
   * for one pixel of the picture back (which waits until the chip has finished it) and times the wait. `gpuDue` says a sample is wanted this frame.
   */
  gpuDue = false;
  private gpuMs = -1;
  gpu(ms: number) { this.gpuMs = ms; this.gpuDue = false; }

  private formatSteady(info: ReportInfo, cancelled: boolean): string {
    const pad = (x: string, n: number) => (x.length >= n ? x : x + ' '.repeat(n - x.length));
    const avg = (a: number[]) => (a.length ? a.reduce((t, x) => t + x, 0) / a.length : NaN), f = (x: number, d = 0) => (isNaN(x) ? '-' : x.toFixed(d));
    const lines = [
      `marblemoose steady test${cancelled ? ' (stopped early)' : ''}`,
      `${pad('Step', 16)}${pad('fps first 10 s', 16)}${pad('last 10 s', 11)}${pad('lowest', 8)}${pad('chip ms first', 15)}${pad('last', 6)}highest`,
    ];
    this.steps.forEach((st, k) => {
      if (st.name === 'Rest') return;
      const rows = this.secs.filter(x => x.step === k).slice(1), fps = rows.map(x => x.fps), gpu = rows.map(x => x.gpu).filter(x => x >= 0);
      if (!rows.length) return;
      lines.push(`${pad(st.name, 16)}${pad(f(avg(fps.slice(0, 10))), 16)}${pad(f(avg(fps.slice(-10))), 11)}${pad(String(Math.min(...fps)), 8)}${pad(f(avg(gpu.slice(0, 10)), 1), 15)}${pad(f(avg(gpu.slice(-10)), 1), 6)}${gpu.length ? Math.max(...gpu).toFixed(1) : '-'}`);
    });
    lines.push(
      ...wrap('How to read it: one scene with no race and a camera that does not move, so every picture is the same work, held for 45 seconds at each sharpness with a rest between. Chip ms is how long the graphics chip took over one picture, measured once a second (a 60-a-second screen allows 16.7). If the frame rate falls and the chip ms rises part-way through a step, the device slowed its own chip down: nothing in the picture changed.', 66),
      '',
      ...(info.sound ? [`Sound ${info.sound}`] : []),
      `Graphics: ${info.graphics}`,
      `Device: ${info.device}`,
      `Graphics chip: ${info.gpu}`,
      `Version: ${info.version}, ${info.date}`,
    );
    return lines.join('\n');
  }

  /** The disaster test (see DISASTER_SECS). */
  startDisasters() {
    if (this.active) return;
    this.costs = false; this.parts = false; this.steady = false; this.chip = false; this.disasters = true;
    const { play, skip } = disasterKinds(this.host.skin()), name = (k: DisasterKind) => DISASTERS.find(d => d.id === k)!.name;
    this.skipped = skip.map(name);
    this.steps = [
      { scene: TEST_SCENES[1], name: DISASTER_BASE, about: 'the race alone', secs: DISASTER_SECS, probe: 'none' },
      ...play.map((k): Step => ({ scene: disasterScene(k), name: name(k), about: `the ${name(k).toLowerCase()}`, secs: DISASTER_SECS, probe: 'none', disaster: k })),
    ];
    this.begin0();
    this.next();
  }

  start(costs = false) {
    if (this.active) return;
    this.costs = costs; this.parts = false; this.steady = false; this.chip = false; this.disasters = false;
    const M = TEST_SCENES[1], T = TEST_SCENES[3], plain: Step = { scene: M, name: COST_BASE, about: 'everything on', secs: COST_SECS, probe: 'none' }, plainT: Step = { ...plain, scene: T, name: TUNNEL_BASE, about: 'tunnels, everything on' };
    const plainM: Step = { ...plain, scene: MOUNTAIN_SCENE, name: MOUNTAIN_BASE, about: 'the Mountain, everything on' };
    this.steps = costs
      ? [plain, ...COSTS.flatMap(c => [{ scene: M, name: c.name, about: c.name.toLowerCase(), secs: COST_SECS, probe: c.probe }, plain]),
        plainT, ...TUNNEL_COSTS.flatMap(c => [{ scene: c.scene ?? T, name: c.name, about: c.scene ? c.scene.about : `tunnels, ${c.name.toLowerCase()}`, secs: COST_SECS, probe: c.probe }, plainT]),
        plainM, ...MOUNTAIN_COSTS.flatMap(c => [{ scene: MOUNTAIN_SCENE, name: c.name, about: `the Mountain, ${c.name.toLowerCase()}`, secs: COST_SECS, probe: c.probe }, plainM])]
      : TEST_SCENES.map(sc => ({ scene: sc, name: sc.name, about: sc.about, secs: SCENE_SECS, probe: 'none' as Probe }));
    this.begin0();
    this.next();
  }

  /* ---------- Scenery parts (added by the terrain and scenery thread, 2026-12-18; see docs/handoffs/SCENERY.md). ---------- */
  private parts = false;
  /** The graphics level before the Scenery parts run, put back afterward; and whether the realistic look had arrived when it was measured. */
  private levelBefore: Quality = 'simple';
  private partsLoaded = true;
  /** The skin measured, by name. */
  private partsSkin = 'Meadow';

  /**
   * "Scenery parts": the Small scene at Nice, on the skin shown (`skin`), with one part of its realistic look changed
   * each time (the `parts` list in its src/real/<skin>.ts), with everything on just before and after each, as the cost
   * test does, so the device's own drift cannot pass for a cost. Waits (up to 60 s) for the look's files first. Each
   * play's shaders are prepared before it is measured, and the report says if any were prepared while measuring.
   */
  startParts(skin: SkinId = 'meadow') {
    if (this.active) return;
    const v = this.host.view, S = TEST_SCENES[0];
    this.costs = false; this.parts = true; this.steady = false; this.chip = false; this.disasters = false; this.levelBefore = v.graphics; this.partsSkin = skinOf(skin).name;
    v.setQuality('nice');
    const step = (run: RealSkin['parts'], i: number): Step => ({ scene: S, name: run[i].name, about: run[i].name.toLowerCase(), secs: PARTS_SECS, probe: 'none', parts: run[i].parts });
    this.begin0();
    this.label.textContent = `Getting the ${this.partsSkin} look ready`;
    const t0 = performance.now();
    const wait = () => {
      if (!this.active) return;
      if (v.real.settled() || performance.now() - t0 > 60000) {
        this.partsLoaded = v.real.on;
        // The skin's own list, known once its look has loaded.
        const run = v.real.partsRun();
        this.steps = [step(run, 0), ...run.slice(1).flatMap((_, i) => [step(run, i + 1), step(run, 0)])];
        this.next(); return;
      }
      setTimeout(wait, 250);
    };
    wait();
  }

  private begin0() {
    this.active = true; this.results = []; this.k = -1; this.compiles = [];
    this.secs = []; this.secAt = performance.now(); this.secFrames = 0;
    this.bar.hidden = false; this.sheet.hidden = true;
    probeAudio();
    this.secSound = audioCount.buffers + audioCount.decodes + audioCount.reverbs;
    this.lastBeat = performance.now(); this.maxGap = 0;
    this.beatTimer = window.setInterval(() => this.beat(), 10);
  }
  /** Shaders prepared during each play's measured frames (should be none: each is prepared before it is measured). */
  private compiles: number[] = [];
  private compiled = 0;

  private next() {
    this.k++;
    if (this.k >= this.steps.length) { this.finish(false); return; }
    const step = this.steps[this.k], sc = step.scene, v = this.host.view, k = this.k, t0 = performance.now();
    if (step.keep) {
      // The steady test's later steps: the same scene, untouched; only the sharpness changes.
      this.t = 0; this.log = new FrameLog(); this.stalls = new StallLog(); this.hadPrev = false; this.compiled = 0;
      this.label.textContent = `Steady test ${this.k + 1} of ${this.steps.length}: ${step.about}`;
      if (step.ratio) v.setSharpness(step.ratio);
      this.readyMs = 0; this.ready = true; this.shownAt = -1;
      return;
    }
    v.probe('none');
    if (this.parts) v.real.setParts(step.parts ?? {});
    const run = this.host.show(sc.ids, makeTerrain(sc.map), sc.start);
    v.probe(step.probe);
    v.frame(run);
    if (step.ratio) v.setSharpness(step.ratio);
    this.radius = v.cam.radius;
    this.t = 0; this.log = new FrameLog(); this.stalls = new StallLog(); this.hadPrev = false; this.compiled = 0;
    this.label.textContent = `${this.disasters ? 'Disaster test' : this.chip ? 'Chip timing' : this.costs ? 'Cost test' : this.steady ? 'Steady test' : this.parts ? `${this.partsSkin} parts` : 'Test scene'} ${this.k + 1} of ${this.steps.length}: ${step.about}`;
    // The scene is measured once it is ready: built, and its shaders prepared (see View.warm). That time is reported on
    // its own; before, a long first frame could run past the settling second and count as a stall in the scene.
    this.ready = false; this.shownAt = -1;
    const go = () => {
      if (!this.active || this.k !== k || this.ready) return;
      this.readyMs = performance.now() - t0; this.ready = true;
      if (!step.still) this.host.race(sc.marbles);
      if (sc.passers !== undefined) v.life.stage(sc.passers, v.focus);
      if (step.disaster) this.host.disaster(step.disaster, DISASTER_SEED);
    };
    v.warm().then(go, go);
    setTimeout(go, 5000);           // never wait longer than this
  }
  /** Whether the scene showing is ready to measure, and how long it took to get ready (ms). */
  private ready = false;
  private readyMs = 0;

  private beat() {
    const t = performance.now();
    if (t - this.lastBeat > this.maxGap) this.maxGap = t - this.lastBeat;
    this.lastBeat = t;
  }

  /**
   * At the very start of a frame callback: closes the gap since the last one. Takes the longest time the page was held
   * in it (the heartbeat) and the sound work done in it.
   */
  begin() {
    if (!this.active) return;
    this.beat();
    // The second-by-second line: every frame callback counts, the building and settling ones too.
    const now = performance.now(), sound = audioCount.buffers + audioCount.decodes + audioCount.reverbs;
    this.secFrames++;
    while (now - this.secAt >= 1000) {
      this.secs.push({ fps: this.secFrames, step: this.k, sound: sound - this.secSound, ratio: this.host.view.renderer.getPixelRatio(), gpu: this.gpuMs });
      this.gpuMs = -1; this.gpuDue = true;
      this.secFrames = 0; this.secAt += 1000; this.secSound = sound;
    }
    this.gap = this.maxGap; this.maxGap = 0;
    const a = this.audioAt, g = this.audioGap;
    g.buffers = audioCount.buffers - a.buffers; g.decodes = audioCount.decodes - a.decodes; g.decoded = audioCount.decoded - a.decoded; g.reverbs = audioCount.reverbs - a.reverbs; g.ms = audioCount.ms - a.ms;
    a.buffers = audioCount.buffers; a.decodes = audioCount.decodes; a.decoded = audioCount.decoded; a.reverbs = audioCount.reverbs; a.ms = audioCount.ms;
  }

  /** Before a frame is drawn: places the camera on its path. */
  before() {
    if (!this.active || this.ownCamera) return;
    const v = this.host.view, step = this.steps[this.k], secs = step?.secs ?? SCENE_SECS, c = cameraAt(step?.still ? 0 : Math.max(0, this.t - SETTLE_SECS) * SCENE_SECS / secs, this.radius);
    v.goal = null; v.radiusGoal = null; v.ride = null;
    v.cam.theta = c.theta; v.cam.phi = c.phi; v.cam.radius = c.radius;
    v.target.copy(v.focus);
  }

  /** After a frame is drawn: counts it, and moves on when the scene's time is up. `dt` is the frame's real time in seconds. */
  after(dt: number, cost?: FrameCost) {
    if (!this.active) return;
    if (!this.ready) { this.notes.clear(); return; }
    if (this.shownAt < 0) { this.shownAt = 0; this.notes.clear(); return; }       // the frame the race started in is not one of its frames
    this.t += dt;
    if (this.steps[this.k].chip) {
      this.notes.clear();
      if (this.t >= SETTLE_SECS && this.chipStep()) this.next();
      return;
    }
    if (this.t - dt >= SETTLE_SECS) {      // frames that began once the scene had settled
      const info = this.host.view.renderer.info.render;
      this.log.add(dt * 1000, info.calls, info.triangles, cost);
      this.compiled += this.notes.programs;
      if (this.hadPrev) this.stalls.add(this.t - SETTLE_SECS, dt * 1000, this.prevCost, this.prevNotes, this.gap, this.audioGap);
    }
    // This callback's costs and notes wait for the next frame, which shows how long the gap after them was.
    if (cost) { const p = this.prevCost; p.phys = cost.phys; p.draw = cost.draw; p.other = cost.other; p.total = cost.total; }
    this.prevNotes.copy(this.notes); this.notes.clear(); this.hadPrev = true;
    const secs = this.steps[this.k].secs, left = Math.ceil(SETTLE_SECS + secs - this.t);
    if (left >= 0) this.label.dataset.left = `${left} s`;
    if (this.t >= SETTLE_SECS + secs) { this.results.push(this.result()); this.next(); }
  }

  private finish(cancelled: boolean) {
    if (!this.active) return;
    this.active = false; this.bar.hidden = true;
    clearInterval(this.beatTimer);
    if (cancelled && this.log.frames > 0 && !this.chip) this.results.push(this.result());
    this.chipAt = -1;
    this.host.view.probe('none');
    const info = this.host.info();
    if (this.parts) { this.host.view.real.setParts({}); this.host.view.setQuality(this.levelBefore); }
    this.host.restore();
    this.text.textContent = this.disasters ? formatDisasters(this.results.map((r, i) => ({ result: r, lowestSec: this.lowestSec(i) })), this.skipped, info, cancelled) + '\n' : this.chip ? formatChip(this.chipRows, info, cancelled) : (this.steady ? this.formatSteady(info, cancelled) : this.costs ? formatCosts(this.results, info, cancelled) : this.parts ? formatParts(this.results, info, cancelled, this.partsLoaded, this.compiles, this.partsSkin) : formatReport(this.results, info, cancelled)) + '\n' + this.timeline().join('\n');
    this.sheet.hidden = false;
  }

  /** The fewest frames drawn in a whole second of step k's measured time (the first second, still settling, left out); -1 if none. */
  private lowestSec(k: number): number {
    const f = this.secs.filter(x => x.step === k).slice(1, -1).map(x => x.fps);
    return f.length ? Math.min(...f) : -1;
  }

  private result(): SceneResult {
    this.compiles.push(this.compiled);
    return { ...this.log.result(this.steps[this.k].name), stalls: this.stalls.list(), stallCount: this.stalls.count, readyMs: this.readyMs };
  }

  private async copy(b: HTMLButtonElement) {
    const text = this.text.textContent ?? '';
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch { /* older browsers: select it and copy */ }
    if (!ok) {
      const r = document.createRange(); r.selectNodeContents(this.text);
      const sel = getSelection(); sel?.removeAllRanges(); sel?.addRange(r);
      try { ok = document.execCommand('copy'); } catch { ok = false; }
    }
    b.textContent = ok ? 'Copied' : 'Select and copy';
    setTimeout(() => { b.textContent = 'Copy'; }, 2000);
  }
}
