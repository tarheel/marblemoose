import type { View } from './view';
import type { Run } from './core/run';
import { makeTerrain, type Terrain } from './core/terrain';
import { FrameLog, FrameCost, FrameNotes, StallLog, audioCount, probeAudio, formatReport, type SceneResult, type ReportInfo } from './perf';

/**
 * Test scenes: three fixed runs played one after another, 20 seconds each, with a race and a camera that moves the same
 * way every time, so the numbers from one device can be set beside another's. Each is checked by test/testScenes.test.ts
 * to build in full (the rules refuse some pieces back to back).
 */
export interface TestScene { name: string; about: string; ids: string[]; map: 'flat' | 'mountain'; marbles: number }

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
];

/** Seconds each scene is measured for, and the second before that, not measured, while it appears and the race lines up. */
export const SCENE_SECS = 20;
export const SETTLE_SECS = 1;

/** Where the camera is `t` seconds into a scene: half a turn round the run's middle, rising and falling a little. */
export function cameraAt(t: number, radius: number): { theta: number; phi: number; radius: number } {
  const u = t / SCENE_SECS;
  return { theta: 0.65 + Math.PI * u, phi: 0.95 - 0.18 * Math.sin(2 * Math.PI * u), radius: radius * (0.8 + 0.15 * Math.cos(2 * Math.PI * u)) };
}

/** What the game lends the test scenes: a way to show a run with no saving, start a race, and put everything back. */
export interface TestHost {
  view: View;
  /** Shows these pieces on this ground. Nothing is saved and nothing goes on the Undo list. */
  show(ids: string[], terrain: Terrain): Run;
  /** Lines up n racers and starts the race (the same spots every time). */
  race(n: number): void;
  /** Puts back the player's own run, ground, camera and look, as they were before the first scene. */
  restore(): void;
  /** The device lines of the result screen. */
  info(): ReportInfo;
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

  start() {
    if (this.active) return;
    this.active = true; this.results = []; this.k = -1;
    this.bar.hidden = false; this.sheet.hidden = true;
    probeAudio();
    this.lastBeat = performance.now(); this.maxGap = 0;
    this.beatTimer = window.setInterval(() => this.beat(), 10);
    this.next();
  }

  private next() {
    this.k++;
    if (this.k >= TEST_SCENES.length) { this.finish(false); return; }
    const sc = TEST_SCENES[this.k], v = this.host.view, k = this.k, t0 = performance.now();
    const run = this.host.show(sc.ids, makeTerrain(sc.map));
    v.frame(run);
    this.radius = v.cam.radius;
    this.t = 0; this.log = new FrameLog(); this.stalls = new StallLog(); this.hadPrev = false;
    this.label.textContent = `Test scene ${this.k + 1} of ${TEST_SCENES.length}: ${sc.about}`;
    // The scene is measured once it is ready: built, and its shaders prepared (see View.warm). That time is reported on
    // its own; before, a long first frame could run past the settling second and count as a stall in the scene.
    this.ready = false; this.shownAt = -1;
    const go = () => {
      if (!this.active || this.k !== k || this.ready) return;
      this.readyMs = performance.now() - t0; this.ready = true;
      this.host.race(sc.marbles);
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
    this.gap = this.maxGap; this.maxGap = 0;
    const a = this.audioAt, g = this.audioGap;
    g.buffers = audioCount.buffers - a.buffers; g.decodes = audioCount.decodes - a.decodes; g.decoded = audioCount.decoded - a.decoded; g.reverbs = audioCount.reverbs - a.reverbs; g.ms = audioCount.ms - a.ms;
    a.buffers = audioCount.buffers; a.decodes = audioCount.decodes; a.decoded = audioCount.decoded; a.reverbs = audioCount.reverbs; a.ms = audioCount.ms;
  }

  /** Before a frame is drawn: places the camera on its path. */
  before() {
    if (!this.active) return;
    const v = this.host.view, c = cameraAt(Math.max(0, this.t - SETTLE_SECS), this.radius);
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
    if (this.t - dt >= SETTLE_SECS) {      // frames that began once the scene had settled
      const info = this.host.view.renderer.info.render;
      this.log.add(dt * 1000, info.calls, info.triangles, cost);
      if (this.hadPrev) this.stalls.add(this.t - SETTLE_SECS, dt * 1000, this.prevCost, this.prevNotes, this.gap, this.audioGap);
    }
    // This callback's costs and notes wait for the next frame, which shows how long the gap after them was.
    if (cost) { const p = this.prevCost; p.phys = cost.phys; p.draw = cost.draw; p.other = cost.other; p.total = cost.total; }
    this.prevNotes.copy(this.notes); this.notes.clear(); this.hadPrev = true;
    const left = Math.ceil(SETTLE_SECS + SCENE_SECS - this.t);
    if (left >= 0) this.label.dataset.left = `${left} s`;
    if (this.t >= SETTLE_SECS + SCENE_SECS) { this.results.push(this.result()); this.next(); }
  }

  private finish(cancelled: boolean) {
    if (!this.active) return;
    this.active = false; this.bar.hidden = true;
    clearInterval(this.beatTimer);
    if (cancelled && this.log.frames > 0) this.results.push(this.result());
    this.host.restore();
    this.text.textContent = formatReport(this.results, this.host.info(), cancelled);
    this.sheet.hidden = false;
  }

  private result(): SceneResult {
    return { ...this.log.result(TEST_SCENES[this.k].name), stalls: this.stalls.list(), stallCount: this.stalls.count, readyMs: this.readyMs };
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
