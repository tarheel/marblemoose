import type { View } from './view';
import type { Run } from './core/run';
import { makeTerrain, type Terrain } from './core/terrain';
import { FrameLog, FrameCost, formatReport, type SceneResult, type ReportInfo } from './perf';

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
    this.next();
  }

  private next() {
    this.k++;
    if (this.k >= TEST_SCENES.length) { this.finish(false); return; }
    const sc = TEST_SCENES[this.k], v = this.host.view;
    const run = this.host.show(sc.ids, makeTerrain(sc.map));
    v.frame(run);
    this.radius = v.cam.radius;
    this.t = 0; this.log = new FrameLog();
    this.host.race(sc.marbles);
    this.label.textContent = `Test scene ${this.k + 1} of ${TEST_SCENES.length}: ${sc.about}`;
    this.shownAt = -1;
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
    if (this.shownAt < 0) { this.shownAt = 0; return; }       // the frame the scene appeared in is not one of its frames
    this.t += dt;
    if (this.t > SETTLE_SECS) {
      const info = this.host.view.renderer.info.render;
      this.log.add(dt * 1000, info.calls, info.triangles, cost);
    }
    const left = Math.ceil(SETTLE_SECS + SCENE_SECS - this.t);
    if (left >= 0) this.label.dataset.left = `${left} s`;
    if (this.t >= SETTLE_SECS + SCENE_SECS) { this.results.push(this.log.result(TEST_SCENES[this.k].name)); this.next(); }
  }

  private finish(cancelled: boolean) {
    if (!this.active) return;
    this.active = false; this.bar.hidden = true;
    if (cancelled && this.log.frames > 0) this.results.push(this.log.result(TEST_SCENES[this.k].name));
    this.host.restore();
    this.text.textContent = formatReport(this.results, this.host.info(), cancelled);
    this.sheet.hidden = false;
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
