/**
 * Measuring how well the game draws: a frame meter for the on-screen readout, a log for the test scenes, and the rule
 * that lets the Auto graphics level step down on a slow device. Everything here except `FpsReadout` is plain numbers,
 * so it can be tested without a page. Nothing here makes new objects per frame: the meters write into fixed arrays.
 */

/** The three levels the picture can be drawn at (see View.setQuality). 'auto' in Settings resolves to one of them. */
export type Quality = 'simple' | 'nice' | 'best';

/**
 * Times of recent frames, kept in a ring. Feed it once per drawn frame with the frame's time (ms, as requestAnimationFrame
 * gives it) and what the renderer drew. It answers frames per second over about the last second, and the slowest frame
 * in the last three seconds.
 */
export class FrameMeter {
  /** Time of each frame and how long since the one before it, in ms. 1024 frames is 3 s even at 240 frames a second. */
  private at = new Float64Array(1024);
  private dt = new Float32Array(1024);
  private n = 0;
  private head = 0;
  private last = -1;
  /** Draw calls and triangles of the last frame drawn. */
  calls = 0;
  tris = 0;

  frame(now: number, calls = 0, tris = 0) {
    if (this.last >= 0) {
      const d = now - this.last;
      // A gap of over a second is the page being hidden or paused by the browser, not a slow frame.
      if (d > 0 && d < 1000) {
        this.at[this.head] = now; this.dt[this.head] = d;
        this.head = (this.head + 1) & 1023; if (this.n < 1024) this.n++;
      }
    }
    this.last = now; this.calls = calls; this.tris = tris;
  }

  /** Frames per second over the frames of about the last second (0 if there are none yet). */
  fps(now = this.last): number {
    let sum = 0, k = 0;
    for (let i = 0; i < this.n; i++) {
      const j = (this.head - 1 - i) & 1023;
      if (this.at[j] <= now - 1000) break;
      sum += this.dt[j]; k++;
    }
    return sum > 0 ? (1000 * k) / sum : 0;
  }

  /** The longest frame of the last three seconds, in ms. */
  worst(now = this.last): number {
    let w = 0;
    for (let i = 0; i < this.n; i++) {
      const j = (this.head - 1 - i) & 1023;
      if (this.at[j] <= now - 3000) break;
      if (this.dt[j] > w) w = this.dt[j];
    }
    return w;
  }
}

/** What one test scene measured. */
export interface SceneResult {
  name: string;
  frames: number;
  /** Frames per second over the whole scene. */
  fps: number;
  /** The slowest frame, ms. */
  worstMs: number;
  /** "1% low": the frame rate of the slowest 1% of frames, averaged. */
  low1: number;
  /** Draw calls a frame, on average and at most; triangles at most. */
  calls: number;
  callsMax: number;
  tris: number;
}

/** Every frame of one test scene, for the result screen. Room for 30 s at 240 frames a second; more is not kept. */
export class FrameLog {
  private dt = new Float32Array(7200);
  private n = 0;
  private callSum = 0;
  private callMax = 0;
  private triMax = 0;

  add(dtMs: number, calls: number, tris: number) {
    if (this.n >= this.dt.length || !(dtMs > 0)) return;
    this.dt[this.n++] = dtMs;
    this.callSum += calls; if (calls > this.callMax) this.callMax = calls; if (tris > this.triMax) this.triMax = tris;
  }

  get frames() { return this.n; }

  result(name: string): SceneResult {
    const n = this.n;
    if (!n) return { name, frames: 0, fps: 0, worstMs: 0, low1: 0, calls: 0, callsMax: 0, tris: 0 };
    let sum = 0, worst = 0;
    for (let i = 0; i < n; i++) { sum += this.dt[i]; if (this.dt[i] > worst) worst = this.dt[i]; }
    // Once, at the end: the slowest 1% (at least one frame), averaged.
    const sorted = Array.from(this.dt.subarray(0, n)).sort((a, b) => b - a), k = Math.max(1, Math.floor(n / 100));
    let slow = 0;
    for (let i = 0; i < k; i++) slow += sorted[i];
    return { name, frames: n, fps: (1000 * n) / sum, worstMs: worst, low1: (1000 * k) / slow, calls: this.callSum / n, callsMax: this.callMax, tris: this.triMax };
  }
}

/**
 * The Auto graphics rule. Auto starts at 'nice'. While a race is running it skips the first `WARM` seconds (new pieces
 * and marbles appearing, the first frames of new materials) and then averages the frame rate over the next `WATCH`
 * seconds of racing. Under `FLOOR` frames a second, it steps down to 'simple'. Either way it has then decided, and it
 * never moves again in this session, so the picture does not flip back and forth while the child plays.
 */
export class AutoGraphics {
  static readonly WARM = 1.5;
  static readonly WATCH = 4;
  static readonly FLOOR = 45;
  /** null while still watching; then the level for the rest of the session. */
  decided: Quality | null = null;
  private warm = 0;
  private time = 0;
  private frames = 0;

  /** The level to draw at now. */
  get level(): Quality { return this.decided ?? 'nice'; }

  /**
   * One drawn frame: how long it took (seconds), and whether a race was running in it. Returns 'simple' on the one frame
   * where it decides to step down, and null otherwise.
   */
  feed(dt: number, racing: boolean): Quality | null {
    if (this.decided || !racing || !(dt > 0) || dt > 0.5) return null;    // a frame over half a second is the page being hidden
    if (this.warm < AutoGraphics.WARM) { this.warm += dt; return null; }
    this.time += dt; this.frames++;
    if (this.time < AutoGraphics.WATCH) return null;
    const fps = this.frames / this.time;
    this.decided = fps < AutoGraphics.FLOOR ? 'simple' : 'nice';
    return this.decided === 'simple' ? 'simple' : null;
  }
}

/** A count in thousands, with one decimal under 10k ("8.2k", "45k"). */
export function thousands(n: number): string {
  if (n < 1000) return String(Math.round(n));
  return n < 10000 ? (n / 1000).toFixed(1) + 'k' : Math.round(n / 1000) + 'k';
}

/** The corner readout's text. */
export function readoutText(fps: number, worstMs: number, calls: number, tris: number): string {
  return `${Math.round(fps)} fps · slowest ${Math.round(worstMs)} ms · ${calls} draws · ${thousands(tris)} triangles`;
}

/** What the result screen shows besides the scenes. */
export interface ReportInfo {
  loadMs: number;
  /** The screen's pixels per page pixel, and the number the picture is drawn at (capped by the Graphics level). */
  pixelRatio: number;
  drawRatio: number;
  canvas: { w: number; h: number };
  graphics: string;
  device: string;
  gpu: string;
  version: string;
  date: string;
}

/** The result screen's text: one line a scene and a few lines about the device. This is also what Copy copies. */
export function formatReport(scenes: SceneResult[], info: ReportInfo, cancelled = false): string {
  const pad = (s: string, n: number) => (s.length >= n ? s : s + ' '.repeat(n - s.length));
  const lines = [
    `marblemoose test scenes${cancelled ? ' (stopped early)' : ''}`,
    `${pad('Scene', 8)}${pad('fps', 6)}${pad('slowest', 10)}${pad('1% low', 8)}${pad('draws', 7)}triangles`,
  ];
  for (const s of scenes) {
    lines.push(`${pad(s.name, 8)}${pad(String(Math.round(s.fps)), 6)}${pad(Math.round(s.worstMs) + ' ms', 10)}${pad(String(Math.round(s.low1)), 8)}${pad(String(Math.round(s.calls)), 7)}${thousands(s.tris)}`);
  }
  lines.push(
    '',
    `Load time: ${(info.loadMs / 1000).toFixed(1)} s (page open to first picture)`,
    `Graphics: ${info.graphics}`,
    `Pixels: ${info.canvas.w} x ${info.canvas.h}, screen pixel ratio ${+info.pixelRatio.toFixed(2)}, drawn at ${+info.drawRatio.toFixed(2)}`,
    `Device: ${info.device}`,
    `Graphics chip: ${info.gpu}`,
    `Version: ${info.version}, ${info.date}`,
  );
  return lines.join('\n');
}

/**
 * The small frame rate readout in a corner. It never takes touches (they go to the game under it) and it changes its
 * text twice a second, not every frame.
 */
export class FpsReadout {
  readonly el: HTMLElement;
  private next = 0;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'fps'; this.el.hidden = true; this.el.setAttribute('aria-hidden', 'true');
    // Just after the game's picture, so every button and sheet draws over it.
    const scene = document.querySelector('canvas');
    if (scene) scene.after(this.el); else document.body.prepend(this.el);
  }

  set shown(on: boolean) { this.el.hidden = !on; }

  update(now: number, meter: FrameMeter) {
    if (this.el.hidden || now < this.next) return;
    this.next = now + 500;
    this.el.textContent = readoutText(meter.fps(now), meter.worst(now), meter.calls, meter.tris);
  }
}
