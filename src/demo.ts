/**
 * Watch mode (owner, 2026-12-20: "sometimes kids just want to watch marbles race"). Tap Watch and the game picks an
 * interesting run from its library (src/demoRuns.json, made and proved by tools/demo), shows it on its own land and
 * scenery, gives a quick camera tour from the start to the finish naming the best pieces, then races ten marbles
 * down it with the camera following the leader. When they are all home it shows the winners for a moment and starts
 * the next one, on and on, until Stop. The player's own run is put aside and comes back afterward; nothing is saved.
 *
 * main.ts does the loading, racing and putting back (`DemoHost`); this file only runs the show.
 */
import type { Run } from './core/run';
import type { View } from './view';
import { pieceDef } from './core/pieces';
import { nextDemo, type DemoRun } from './core/demo';
import LIBRARY from './demoRuns.json';

export interface DemoHost {
  /** Puts the player's run aside (the first time) and shows this demo's run, land and scenery. Returns the run shown. */
  show(d: DemoRun): Run;
  /** Puts the player's own run back as it was. */
  restore(): void;
  /** Starts a race of ten from the start's pen (as GO does). */
  go(): void;
  /** Whether marbles are still racing. */
  racing(): boolean;
  /** The camera follows the leader (true) or is left alone (false). */
  follow(on: boolean): void;
  /** A message in the bubble at the top (Marblebot says it). */
  say(text: string, hold?: number): void;
  view: View;
}

type Phase = 'tour' | 'ready' | 'race' | 'after' | 'off';
/** A stop on the tour: where to look, for how long, and what to say. */
interface Stop { x: number; y: number; z: number; secs: number; name: string | null; size: number }

/** Pieces worth naming on the tour (plain track is passed quickly and quietly). */
const PLAIN = new Set(['start', 'straight', 'long', 'curve-l', 'curve-r', 'uturn-l', 'uturn-r', 's-l', 's-r', 'chute', 'finish',
  'rail', 'rail-long', 'rail-l', 'rail-r', 'cst-track', 'cst-l', 'cst-r']);

export const DEMO_TIMES = {
  /** A plain piece on the tour, and one worth naming. */
  plain: 0.45, named: 1.7,
  /** About the longest a tour takes. */
  tour: 16,
  /** The look at the whole run before the race. */
  ready: 2.6,
  /** After the last marble is home, before the next demo. */
  after: 5,
  /** The most a race may take before the next demo starts anyway. */
  longest: 150,
};

export class Demo {
  private phase: Phase = 'off';
  private t = 0;
  private stops: Stop[] = [];
  private at = 0;
  private recent: number[] = [];
  private run: Run | null = null;
  readonly library = LIBRARY as DemoRun[];
  /** Called when watching starts and stops (main.ts shows and hides its controls). */
  onChange: (on: boolean) => void = () => {};

  constructor(private host: DemoHost) {}

  get on() { return this.phase !== 'off'; }

  /** Starts watching (or moves on to another run if already watching). */
  start() {
    if (!this.library.length) { this.host.say('No runs to watch yet.'); return; }
    const was = this.on;
    const i = nextDemo(this.library, this.recent);
    this.recent = [...this.recent, i].slice(-Math.min(8, this.library.length - 1));
    this.run = this.host.show(this.library[i]);
    this.stops = this.tour(this.run);
    this.at = 0; this.t = 0; this.phase = 'tour';
    this.host.follow(false);
    const v = this.host.view, s = this.stops[0];
    // Begin close by the start, looking down the run a little from the side.
    v.focus.set(s.x, s.y, s.z); v.target.copy(v.focus);
    Object.assign(v.cam, { theta: v.cam.theta, phi: 1.0, radius: 16 }); v.goal = null; v.radiusGoal = null;
    this.host.say('Watch this run!', 1800);
    if (!was) this.onChange(true);
  }

  /** Stops watching and puts the player's run back. */
  stop() {
    if (!this.on) return;
    this.phase = 'off'; this.run = null;
    this.host.restore();
    this.onChange(false);
  }

  /** Skips to the next run. */
  next() { if (this.on) this.start(); }

  /** The tour's stops: each piece's middle, in order. */
  private tour(run: Run): Stop[] {
    const out: Stop[] = [];
    run.placements.forEach((p, ix) => {
      const lines = run.centerOf(ix);
      let x = 0, y = 0, z = 0, n = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const l of lines) for (let k = 0; k + 2 < l.length; k += 3) {
        x += l[k]; y += l[k + 1]; z += l[k + 2]; n++;
        x0 = Math.min(x0, l[k]); x1 = Math.max(x1, l[k]); y0 = Math.min(y0, l[k + 1]); y1 = Math.max(y1, l[k + 1]); z0 = Math.min(z0, l[k + 2]); z1 = Math.max(z1, l[k + 2]);
      }
      if (!n) return;
      const id = p.geom.def.id, plain = PLAIN.has(id);
      const name = plain ? null : pieceDef(id)?.name ?? null;
      out.push({ x: x / n, y: y / n, z: z / n, secs: plain ? DEMO_TIMES.plain : DEMO_TIMES.named, name, size: Math.hypot(x1 - x0, y1 - y0, z1 - z0) });
    });
    // A long run's tour is quicker, so it never takes much more than `tour` seconds.
    const total = out.reduce((s, o) => s + o.secs, 0), k = Math.max(0.6, Math.min(1, DEMO_TIMES.tour / total));
    for (const o of out) o.secs *= k;
    return out;
  }

  /** Each frame, with the frame's time in seconds. */
  tick(dt: number) {
    if (!this.on || !this.run) return;
    const v = this.host.view;
    this.t += dt;
    if (this.phase === 'tour') {
      v.cam.theta += dt * 0.12;                                       // a slow turn as the camera travels
      const s = this.stops[this.at];
      if (!s) { this.phase = 'ready'; this.t = 0; v.frame(this.run, true); this.host.say('Ready, set, go!', 2400); return; }
      if (this.t === dt) {
        v.focus.set(s.x, s.y, s.z);
        v.zoomTo(Math.min(40, Math.max(14, s.size * 1.4 + 10)));
        if (s.name) this.host.say(s.name + '!', 1500);
      }
      if (this.t >= s.secs) { this.at++; this.t = 0; }
    } else if (this.phase === 'ready') {
      if (this.t >= DEMO_TIMES.ready) { this.phase = 'race'; this.t = 0; this.host.go(); this.host.follow(true); }
    } else if (this.phase === 'race') {
      if ((this.t > 3 && !this.host.racing()) || this.t > DEMO_TIMES.longest) { this.phase = 'after'; this.t = 0; v.frame(this.run, true); }
    } else if (this.phase === 'after') {
      if (this.t >= DEMO_TIMES.after) this.start();
    }
  }
}
