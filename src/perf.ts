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

/**
 * Where one frame's time went, written by the frame loop (fixed fields, nothing made per frame). All times in ms.
 * `phys` is the physics stepping loop, `draw` is `view.render` (the CPU side of drawing), `other` is the rest of the frame
 * callback, `total` is the whole callback. The sums are for the on-screen readout, which reads and clears them.
 */
export class FrameCost {
  phys = 0; steps = 0; draw = 0; other = 0; total = 0;
  /** True when the step loop stopped at its cap of 8 steps: the game is then running in slow motion. */
  capped = false;
  /** Sums since the readout last cleared them. */
  sPhys = 0; sSteps = 0; sDraw = 0; sOther = 0; sTotal = 0; sInterval = 0; sCapped = 0; sFrames = 0;

  /** Called once at the end of a frame, with the real time since the last frame (ms). */
  set(phys: number, steps: number, draw: number, total: number, capped: boolean, intervalMs: number) {
    this.phys = phys; this.steps = steps; this.draw = draw; this.total = total; this.other = Math.max(0, total - phys - draw); this.capped = capped;
    if (!(intervalMs > 0 && intervalMs < 1000)) return;      // a hidden page is not a frame
    this.sPhys += phys; this.sSteps += steps; this.sDraw += draw; this.sOther += this.other; this.sTotal += total; this.sInterval += intervalMs;
    if (capped) this.sCapped++;
    this.sFrames++;
  }

  clear() { this.sPhys = this.sSteps = this.sDraw = this.sOther = this.sTotal = this.sInterval = this.sCapped = this.sFrames = 0; }
}

/** A frame longer than this (ms) is a stall: a freeze a child sees. The test scenes log each one. */
export const STALL_MS = 100;
/** How many stalls each scene keeps (the longest). */
export const STALL_KEEP = 8;

/**
 * What happened in one frame callback, for naming the cause of a stall the frame after it. The frame loop fills it
 * while the test scenes run; fixed fields, nothing made per frame. Event types are kept by reference (at most four).
 */
export class FrameNotes {
  readonly events: string[] = ['', '', '', ''];
  nEvents = 0;
  /** More different event types than fit. */
  moreEvents = false;
  /** Shader programs, textures and shapes the renderer took on while drawing this frame (first use of a material or object). */
  programs = 0; textures = 0; geometries = 0;
  event(type: string) {
    for (let i = 0; i < this.nEvents; i++) if (this.events[i] === type) return;
    if (this.nEvents < this.events.length) this.events[this.nEvents++] = type; else this.moreEvents = true;
  }
  clear() { this.nEvents = 0; this.moreEvents = false; this.programs = this.textures = this.geometries = 0; }
  copy(o: FrameNotes) {
    for (let i = 0; i < o.nEvents; i++) this.events[i] = o.events[i];
    this.nEvents = o.nEvents; this.moreEvents = o.moreEvents; this.programs = o.programs; this.textures = o.textures; this.geometries = o.geometries;
  }
}

/**
 * Sound work seen across the page, counted by `probeAudio` (which wraps the browser's audio calls once): buffers made,
 * recordings handed to the decoder and decodes finished, reverbs set up (a ConvolverNode's impulse, which the browser
 * prepares on the spot), and the ms spent inside those calls. Only ever counted up; the test scenes read differences.
 */
export const audioCount = { buffers: 0, decodes: 0, decoded: 0, reverbs: 0, ms: 0 };
let probed = false;
/** Starts counting sound work in `audioCount`. Safe to call more than once, and where there is no Web Audio. */
export function probeAudio() {
  if (probed || typeof window === 'undefined') return;
  probed = true;
  const Base = (window as unknown as { BaseAudioContext?: typeof BaseAudioContext }).BaseAudioContext;
  const proto = Base?.prototype;
  if (!proto) return;
  const create = proto.createBuffer;
  proto.createBuffer = function (this: BaseAudioContext, ...a: Parameters<BaseAudioContext['createBuffer']>) {
    const t = performance.now(); audioCount.buffers++;
    try { return create.apply(this, a); } finally { audioCount.ms += performance.now() - t; }
  };
  const decode = proto.decodeAudioData;
  proto.decodeAudioData = function (this: BaseAudioContext, data: ArrayBuffer, ok?: DecodeSuccessCallback | null, fail?: DecodeErrorCallback | null) {
    audioCount.decodes++;
    const t = performance.now();
    const done = ok ? (b: AudioBuffer) => { audioCount.decoded++; ok(b); } : ok;
    try {
      const p = decode.call(this, data, done, fail);
      if (!ok && p && typeof p.then === 'function') p.then(() => { audioCount.decoded++; }, () => {});
      return p;
    } finally { audioCount.ms += performance.now() - t; }
  } as typeof proto.decodeAudioData;
  const Conv = (window as unknown as { ConvolverNode?: typeof ConvolverNode }).ConvolverNode;
  const d = Conv && Object.getOwnPropertyDescriptor(Conv.prototype, 'buffer');
  if (d?.set && d.get) {
    const set = d.set;
    Object.defineProperty(Conv!.prototype, 'buffer', {
      configurable: true, enumerable: d.enumerable, get: d.get,
      set(this: ConvolverNode, b: AudioBuffer | null) { const t = performance.now(); if (b) audioCount.reverbs++; try { set.call(this, b); } finally { audioCount.ms += performance.now() - t; } },
    });
  }
}

/** One stall: when it came, how long it was, where the frame before it spent its time, and what happened then. */
export interface Stall {
  /** Seconds into the scene. */
  at: number;
  /** The long frame, ms (from one picture to the next). */
  ms: number;
  /** The game's own work in the frame callback before the long gap, ms. */
  phys: number; draw: number; other: number;
  /** The rest of the long frame: the page waiting, or busy outside the game's frame. */
  idle: number;
  /**
   * The longest time a timer firing every 10 ms could not run during the long frame (ms): how long the page itself was
   * held. Near the frame's length, something on the page held it (the game, memory clean-up, sound being prepared);
   * small, the page was free and the wait was for the graphics chip or the screen.
   */
  busy: number;
  events: string[]; nEvents: number; moreEvents: boolean;
  programs: number; textures: number; geometries: number;
  /** Sound work during the long frame (see audioCount). */
  buffers: number; decodes: number; decoded: number; reverbs: number; audioMs: number;
}

const emptyStall = (): Stall => ({ at: 0, ms: 0, phys: 0, draw: 0, other: 0, idle: 0, busy: 0, events: ['', '', '', ''], nEvents: 0, moreEvents: false, programs: 0, textures: 0, geometries: 0, buffers: 0, decodes: 0, decoded: 0, reverbs: 0, audioMs: 0 });

/** The longest stalls of one scene: the `STALL_KEEP` longest, in fixed storage (a longer one replaces the shortest kept). */
export class StallLog {
  private rows: Stall[] = Array.from({ length: STALL_KEEP }, emptyStall);
  private n = 0;
  /** Stalls seen, kept or not. */
  count = 0;

  /**
   * A frame of `ms` (its interval), `at` seconds into the scene, after a frame callback that cost `cost` with `notes`;
   * `busy` and the sound counts (`audio`, differences over the long frame) as in Stall. Frames under STALL_MS are ignored.
   */
  add(at: number, ms: number, cost: { phys: number; draw: number; other: number; total: number }, notes: FrameNotes, busy: number, audio: typeof audioCount) {
    if (!(ms > STALL_MS)) return;
    this.count++;
    let k = this.n;
    if (k >= STALL_KEEP) {
      k = 0;
      for (let i = 1; i < STALL_KEEP; i++) if (this.rows[i].ms < this.rows[k].ms) k = i;
      if (this.rows[k].ms >= ms) return;
    } else this.n++;
    const r = this.rows[k];
    r.at = at; r.ms = ms; r.phys = cost.phys; r.draw = cost.draw; r.other = cost.other; r.idle = Math.max(0, ms - cost.total); r.busy = busy;
    for (let i = 0; i < notes.nEvents; i++) r.events[i] = notes.events[i];
    r.nEvents = notes.nEvents; r.moreEvents = notes.moreEvents; r.programs = notes.programs; r.textures = notes.textures; r.geometries = notes.geometries;
    r.buffers = audio.buffers; r.decodes = audio.decodes; r.decoded = audio.decoded; r.reverbs = audio.reverbs; r.audioMs = audio.ms;
  }

  /** The kept stalls, longest first (copies). */
  list(): Stall[] {
    return this.rows.slice(0, this.n).map(r => ({ ...r, events: r.events.slice(0, r.nEvents) })).sort((a, b) => b.ms - a.ms);
  }
}

/** What most likely held a stall: the game's own frame, the page (busy outside the frame), or the graphics chip and screen. */
export function heldBy(s: Stall): 'game' | 'page' | 'graphics' {
  if (s.phys + s.draw + s.other >= s.ms / 2) return 'game';
  return s.busy >= s.ms / 2 ? 'page' : 'graphics';
}

/** A stall's notes in words (empty if nothing was noticed). */
export function stallNotes(s: Stall): string {
  const out: string[] = [];
  if (s.programs) out.push(`${s.programs} new shader${s.programs > 1 ? 's' : ''}`);
  if (s.textures) out.push(`${s.textures} new texture${s.textures > 1 ? 's' : ''}`);
  if (s.geometries) out.push(`${s.geometries} new shape${s.geometries > 1 ? 's' : ''}`);
  if (s.buffers) out.push(`${s.buffers} sound buffer${s.buffers > 1 ? 's' : ''}`);
  if (s.reverbs) out.push(`${s.reverbs} reverb${s.reverbs > 1 ? 's' : ''}`);
  if (s.decodes || s.decoded) out.push(`decodes ${s.decodes} begun, ${s.decoded} done`);
  if (s.audioMs >= 1) out.push(`sound calls ${Math.round(s.audioMs)} ms`);
  if (s.nEvents) out.push('events: ' + s.events.slice(0, s.nEvents).join(', ') + (s.moreEvents ? ', more' : ''));
  return out.join('; ');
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
  /** Per frame, on average: physics ms, physics steps, drawing ms (CPU side), other ms, and idle ms (the frame interval less the frame callback). */
  physMs: number;
  steps: number;
  drawMs: number;
  otherMs: number;
  idleMs: number;
  /** Frames where the step loop hit its cap of 8 steps (the game ran in slow motion). */
  capped: number;
  /** The longest frames over STALL_MS, longest first (see StallLog), and how many there were in all. */
  stalls?: Stall[];
  stallCount?: number;
  /** How long the scene took to get ready before it was measured: built, and its shaders prepared (ms). */
  readyMs?: number;
}

/** Every frame of one test scene, for the result screen. Room for 30 s at 240 frames a second; more is not kept. */
export class FrameLog {
  private dt = new Float32Array(7200);
  private n = 0;
  private callSum = 0;
  private callMax = 0;
  private triMax = 0;
  private physSum = 0;
  private stepSum = 0;
  private drawSum = 0;
  private otherSum = 0;
  private cbSum = 0;
  private cappedN = 0;

  /** One frame: its interval (ms), what was drawn, and where its time went (`cost`, left out where only the interval matters). */
  add(dtMs: number, calls: number, tris: number, cost?: FrameCost) {
    if (this.n >= this.dt.length || !(dtMs > 0)) return;
    this.dt[this.n++] = dtMs;
    if (cost) {
      this.physSum += cost.phys; this.stepSum += cost.steps; this.drawSum += cost.draw; this.otherSum += cost.other; this.cbSum += cost.total;
      if (cost.capped) this.cappedN++;
    }
    this.callSum += calls; if (calls > this.callMax) this.callMax = calls; if (tris > this.triMax) this.triMax = tris;
  }

  get frames() { return this.n; }

  result(name: string): SceneResult {
    const n = this.n;
    if (!n) return { name, frames: 0, fps: 0, worstMs: 0, low1: 0, calls: 0, callsMax: 0, tris: 0, physMs: 0, steps: 0, drawMs: 0, otherMs: 0, idleMs: 0, capped: 0 };
    let sum = 0, worst = 0;
    for (let i = 0; i < n; i++) { sum += this.dt[i]; if (this.dt[i] > worst) worst = this.dt[i]; }
    // Once, at the end: the slowest 1% (at least one frame), averaged.
    const sorted = Array.from(this.dt.subarray(0, n)).sort((a, b) => b - a), k = Math.max(1, Math.floor(n / 100));
    let slow = 0;
    for (let i = 0; i < k; i++) slow += sorted[i];
    return { name, frames: n, fps: (1000 * n) / sum, worstMs: worst, low1: (1000 * k) / slow, calls: this.callSum / n, callsMax: this.callMax, tris: this.triMax,
      physMs: this.physSum / n, steps: this.stepSum / n, drawMs: this.drawSum / n, otherMs: this.otherSum / n,
      idleMs: Math.max(0, sum / n - this.cbSum / n), capped: this.cappedN };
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

/**
 * Sharpness that adjusts itself (Auto graphics). A screen shows a new picture 60 times a second (120 on some), so a
 * picture that takes a little too long misses its turn and waits for the next: a scene just over the limit runs at
 * 35, not 55. On a base iPad the limit is the number of pixels, so this trims the pixel ratio a step when a second of
 * play falls under `LOW` of the screen's rate twice running (a base iPad's smooth is 55 to 57 on a 60 screen, and a scene over the limit drops to 35 to 48), down to `FLOOR`, and tries a step back up after
 * `wait` good seconds. A step up that fails within `SOON` seconds doubles the wait (up to `MAX_WAIT`), so the picture
 * settles instead of pumping. A frame over half a second (the page hidden) voids its second.
 */
export class Sharpness {
  static readonly FLOOR = 1;
  static readonly STEP = 0.125;
  static readonly LOW = 0.915;
  static readonly HIGH = 0.93;
  /** Under this share of the screen's rate for two seconds running is a slow spell: the device has slowed its own chip. */
  static readonly SPELL = 0.7;
  /** What a spell is broken with: this pixel ratio for this many seconds. A base iPad's chip came back to full speed
   *  within a second of the load dropping (the steady test's rests), and not at all while the load stayed. */
  static readonly DIP = 0.5;
  static readonly DIP_SECS = 1;
  /** The least time between two dips (seconds); it doubles each time, so a device that keeps falling back is not kept flickering. */
  static readonly DIP_GAP = 30;
  static readonly FIRST_WAIT = 16;
  static readonly MAX_WAIT = 512;
  static readonly SOON = 4;
  /** The pixel ratio to draw at now. */
  ratio: number;
  private t = 0;
  private n = 0;
  private at = [0, 0, 0];          // frames near 120, 60 and 30 a second in this window
  private low = 0;
  private good = 0;
  private slow = 0;
  /** The frame rate smoothed over the last few seconds; one second alone wobbles by more than the gap between the bars. */
  private avg = 0;
  /** Whether it has had to step down since the last reset: this device cannot hold the level's own sharpness for long. */
  stepped = false;
  private dip = 0;                 // seconds left of a dip
  private sinceDip = 1e9;
  private dipGap = 0;
  private wait = Sharpness.FIRST_WAIT;
  private sinceRaise = 1e9;
  /** The screen's rate: the highest seen so far. */
  private hz = 30;

  /** `cap` is the most it may climb to on this screen, and `start` (the graphics level's own sharpness) where it begins. */
  constructor(public cap: number, start = cap) { this.ratio = Math.min(cap, start); }

  /** A new level or screen: start again from the level's own sharpness. */
  reset(cap: number, start = cap) { this.cap = cap; this.ratio = Math.min(cap, start); this.void(); this.low = this.good = this.slow = 0; this.avg = 0; this.wait = Sharpness.FIRST_WAIT; this.sinceRaise = 1e9; this.dip = 0; this.sinceDip = 1e9; this.dipGap = 0; this.stepped = false; }
  /** Leaves the next `secs` seconds out: a scene just built is slow for a moment whatever the sharpness. */
  hold(secs: number) { this.held = secs; this.void(); this.low = this.good = this.slow = 0; this.avg = 0; }
  private held = 0;
  private void() { this.t = 0; this.n = 0; this.at[0] = this.at[1] = this.at[2] = 0; }

  /** One drawn frame and how long it took (seconds). Returns the new pixel ratio on the frame it changes, else null. */
  feed(dt: number): number | null {
    if (!(dt > 0) || dt > 0.5) { this.void(); return null; }
    if (this.dip > 0) {                              // a dip ends: back to the sharpness chosen, and a moment to settle
      if ((this.dip -= dt) > 0) return null;
      this.dip = 0; this.held = Math.max(this.held, 1); this.void();
      return this.ratio;
    }
    if (this.held > 0) { this.held -= dt; return null; }
    this.t += dt; this.n++; this.at[dt < 0.0125 ? 0 : dt < 0.025 ? 1 : 2]++;
    if (this.t < 1) return null;
    // The screen's rate is the fastest that a fifth of the frames kept: a scene missing every other turn still shows it.
    // It is remembered: once a screen has shown 60, a second of nothing but missed turns (32 fps) is a slow device,
    // not a 30-a-second screen. Only a screen never seen above 30 (Low Power Mode) is taken for one.
    const fifth = this.n / 5, seen = this.at[0] >= fifth ? 120 : this.at[0] + this.at[1] >= fifth ? 60 : 30, fps = this.n / this.t;
    if (seen > this.hz) this.hz = seen;
    const hz = this.hz;
    this.void(); this.sinceRaise++; this.sinceDip++;
    const avg = this.avg = this.avg ? this.avg * 0.75 + fps * 0.25 : fps;
    // A slow spell. Measured on a base iPad with a still picture: after some seconds a little short of the screen's
    // rate the device halves its chip's speed and stays there until the load drops. So drop two steps at once, and
    // never climb back to the sharpness it began at.
    if (fps < Sharpness.SPELL * hz) {
      if (++this.slow >= 2) {
        this.slow = this.low = this.good = 0; this.avg = 0; this.stepped = true;
        this.cap = Math.max(Sharpness.FLOOR, Math.min(this.cap, this.ratio - Sharpness.STEP));
        const dip = this.sinceDip >= this.dipGap;
        if (dip) { this.dip = Sharpness.DIP_SECS; this.sinceDip = 0; this.dipGap = this.dipGap ? this.dipGap * 2 : Sharpness.DIP_GAP; }
        // Straight after a step up, the step below is known to be good: go back to it, not past it.
        if (this.ratio > Sharpness.FLOOR) this.ratio = Math.max(Sharpness.FLOOR, this.ratio - (this.sinceRaise <= Sharpness.SOON ? 1 : 2) * Sharpness.STEP);
        else if (!dip) return null;
        return dip ? Sharpness.DIP : this.ratio;
      }
    } else this.slow = 0;
    if (avg < Sharpness.LOW * hz) {
      this.good = 0;
      if (++this.low < 2) return null;
      this.low = 0; this.avg = 0; this.stepped = true;
      if (this.sinceRaise <= Sharpness.SOON) this.wait = Math.min(Sharpness.MAX_WAIT, this.wait * 2);
      if (this.ratio <= Sharpness.FLOOR) return null;
      this.ratio = Math.max(Sharpness.FLOOR, this.ratio - Sharpness.STEP);
      return this.ratio;
    }
    this.low = 0;
    if (avg < Sharpness.HIGH * hz) { this.good = 0; return null; }
    if (++this.good < this.wait || this.ratio >= this.cap) return null;
    this.good = 0; this.sinceRaise = 0; this.avg = 0;
    this.ratio = Math.min(this.cap, this.ratio + Sharpness.STEP);
    return this.ratio;
  }
  /** Whether it has gone as low as it will. */
  get floored(): boolean { return this.ratio <= Sharpness.FLOOR; }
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

/** The readout's second line: average ms per frame since the last readout. */
export function costText(c: FrameCost): string {
  const n = c.sFrames || 1;
  return `physics ${(c.sPhys / n).toFixed(1)} (${(c.sSteps / n).toFixed(1)} steps) · drawing ${(c.sDraw / n).toFixed(1)} · other ${(c.sOther / n).toFixed(1)} · idle ${Math.max(0, (c.sInterval - c.sTotal) / n).toFixed(1)} ms${c.sCapped ? ` · slow-mo ${c.sCapped}` : ''}`;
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
  /** Sound on or off and the music chosen, for example "on, music: Matches the land" (sound work is a suspect in stalls). */
  sound?: string;
}

const ms1 = (n: number) => n.toFixed(1);

/** Splits text at spaces into lines of at most `w` characters (a longer word stands alone). */
export function wrap(text: string, w: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && line.length + 1 + word.length > w) { out.push(line); line = word; } else line = line ? line + ' ' + word : word;
  }
  if (line) out.push(line);
  return out;
}

/** One plain sentence, wrapped for the result screen, saying how to read the second table. */
const HOW_TO_READ = [
  'How to read it: physics is the time spent moving the marbles,',
  'drawing is the time the game spends getting the picture ready,',
  'other is the rest of the game, and idle is time spent waiting',
  'for the screen to finish drawing, so when idle is the biggest',
  'number the screen itself is the limit, not the game; slow-mo',
  'counts the frames where the game could not keep up with the',
  'marbles and ran in slow motion.',
];

/** One plain sentence, wrapped, saying how to read the stalls table. */
const HOW_TO_READ_STALLS = [
  'How to read it: each row is one freeze, when it came (seconds',
  'into the scene) and how long the picture stood still (ms);',
  'physics, drawing and other are the game\'s work just before it,',
  'idle is the rest, and busy is how long the page could not do',
  'anything else, so "held by" says game when the game\'s own work',
  'was most of it, page when the page was busy outside the game',
  '(memory clean-up, sound being prepared), and graphics when the',
  'page was free and the wait was for the graphics chip; the line',
  'under a row says what happened just before (new shaders mean a',
  'look being drawn for the first time).',
];

/** The result screen's text: one line a scene, a second table of where the time goes, and a few lines about the device. This is also what Copy copies. */
export function formatReport(scenes: SceneResult[], info: ReportInfo, cancelled = false): string {
  const pad = (s: string, n: number) => (s.length >= n ? s : s + ' '.repeat(n - s.length));
  const lines = [
    `marblemoose test scenes${cancelled ? ' (stopped early)' : ''}`,
    ...(info.sound ? [`Sound ${info.sound}`] : []),
    `${pad('Scene', 8)}${pad('fps', 6)}${pad('slowest', 10)}${pad('1% low', 8)}${pad('draws', 7)}triangles`,
  ];
  for (const s of scenes) {
    lines.push(`${pad(s.name, 8)}${pad(String(Math.round(s.fps)), 6)}${pad(Math.round(s.worstMs) + ' ms', 10)}${pad(String(Math.round(s.low1)), 8)}${pad(String(Math.round(s.calls)), 7)}${thousands(s.tris)}`);
  }
  lines.push(
    '',
    "Where each frame's time goes (average ms per frame)",
    `${pad('Scene', 8)}${pad('physics', 9)}${pad('steps', 7)}${pad('drawing', 9)}${pad('other', 7)}${pad('idle', 7)}slow-mo`,
  );
  for (const s of scenes) {
    lines.push(`${pad(s.name, 8)}${pad(ms1(s.physMs), 9)}${pad(s.steps.toFixed(1), 7)}${pad(ms1(s.drawMs), 9)}${pad(ms1(s.otherMs), 7)}${pad(ms1(s.idleMs), 7)}${s.capped}`);
  }
  lines.push(...HOW_TO_READ, '', 'Stalls (frames over 100 ms)');
  const stalls = scenes.filter(s => s.stalls?.length);
  if (!stalls.length) lines.push('None.');
  else {
    lines.push(`${pad('Scene', 8)}${pad('at s', 6)}${pad('frame', 7)}${pad('phys', 6)}${pad('draw', 6)}${pad('other', 6)}${pad('idle', 6)}${pad('busy', 6)}held by`);
    for (const s of stalls) {
      for (const st of s.stalls!) {
        lines.push(`${pad(s.name, 8)}${pad(st.at.toFixed(1), 6)}${pad(String(Math.round(st.ms)), 7)}${pad(ms1(st.phys), 6)}${pad(ms1(st.draw), 6)}${pad(ms1(st.other), 6)}${pad(String(Math.round(st.idle)), 6)}${pad(String(Math.round(st.busy)), 6)}${heldBy(st)}`);
        const note = stallNotes(st);
        if (note) lines.push(...wrap(note, 66 - 4).map(l => '    ' + l));
      }
      if ((s.stallCount ?? 0) > s.stalls!.length) lines.push(`    (${s.name}: ${s.stallCount} in all, the ${s.stalls!.length} longest shown)`);
    }
    lines.push(...HOW_TO_READ_STALLS);
  }
  const ready = scenes.filter(s => s.readyMs !== undefined);
  if (ready.length) lines.push(...wrap(`Getting ready (building the scene and preparing its shaders, before it is measured): ${ready.map(s => `${s.name} ${(s.readyMs! / 1000).toFixed(1)} s`).join(', ')}`, 66));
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

  update(now: number, meter: FrameMeter, cost?: FrameCost) {
    if (this.el.hidden) { cost?.clear(); return; }
    if (now < this.next) return;
    this.next = now + 500;
    let text = readoutText(meter.fps(now), meter.worst(now), meter.calls, meter.tris);
    if (cost && cost.sFrames > 0) text += '\n' + costText(cost);
    cost?.clear();
    this.el.textContent = text;
  }
}
