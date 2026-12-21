/**
 * Race drama (owner's decisions on the game designer doc, 2026-12-20): the moments worth a fuss in a race.
 * - The lead changes hands: a new marble has stayed in front for a moment (the race board flashes its row, a crowd
 *   goes "ooh", Marblebot may call it).
 * - A photo finish is coming: the first two are about to reach the finish close together. Time slows down until it is
 *   decided, so it can be watched.
 * - The winner is decided: the second marble home came within PHOTO seconds of the first (a photo finish), or did not.
 *   Also whether the winner came from the back (a comeback).
 *
 * Pure and fed each frame with where the racers are (no drawing, sound or page), so tests can drive it. Times are the
 * physics clock's seconds unless named "real".
 */

/** A racer still on the run (not home, not out). */
export interface Runner {
  racer: number;
  /** How far along the run (sim.ts `along`: bigger is further; -Infinity when unknown). */
  far: number;
  /** Track left to the finish (Infinity when not on the track). */
  left: number;
  /** Its speed. */
  speed: number;
}

export type DramaEvent =
  /** A new leader: `from` is the one it passed (-1 for none). */
  | { type: 'lead'; racer: number; from: number }
  /** A photo finish is coming between `a` (in front) and `b`: slow motion starts. */
  | { type: 'close'; a: number; b: number }
  /** The winner is decided. `second` and `gap` when the next marble came home within DRAMA.photo seconds (a photo finish). */
  | { type: 'won'; racer: number; second: number; gap: number; photo: boolean; comeback: boolean };

export const DRAMA = {
  /** Seconds after the gate opens before a lead change counts (the field is still sorting itself out). */
  settle: 1.5,
  /** A new leader must stay in front this long. */
  hold: 0.4,
  /** At most one lead change is told in this long (a pack swapping places is one fuss, not five). */
  leadEvery: 1.2,
  /** Slow motion starts when the leader is this close to the finish (seconds at its speed)... */
  armEta: 0.9,
  /** ...and the next marble is this close behind it (seconds). */
  armGap: 0.15,
  /** A second marble home within this of the first is a photo finish (the doc: "within 0.2 s"). */
  photo: 0.2,
  /** How fast time runs during the slow motion. */
  slow: 0.3,
  /** At most this long (physics seconds) of slow motion. */
  slowMax: 1.4,
  /** Real seconds to ease into slow motion, or back out of it. */
  ease: 0.3,
  /** A comeback: the winner was once at least this far down the order (a share of the field), in a field of 4 or more. */
  back: 0.6,
};

export class RaceDrama {
  /** The racer in front, or -1. */
  leader = -1;
  /** How many times the lead changed hands this race. */
  changes = 0;
  /** True from 'close' until the winner is decided or the slow motion runs out. */
  slowing = false;
  /** How fast time should run now (1, or less during a photo finish): ease() moves `scale` toward it. */
  scale = 1;
  private started = false;
  private t = 0;
  private cand = -1;
  private candFor = 0;
  private sinceLead = Infinity;
  private slowFor = 0;
  private closeSaid = false;
  private first: { racer: number; t: number } | null = null;
  private decided = false;
  private homes = 0;
  private field = new Set<number>();
  private worst = new Map<number, number>();

  /** A new race (GO with the track empty), a Stop, or a change to the run. */
  reset() {
    this.leader = -1; this.changes = 0; this.slowing = false; this.started = false; this.t = 0;
    this.cand = -1; this.candFor = 0; this.sinceLead = Infinity; this.slowFor = 0; this.closeSaid = false;
    this.first = null; this.decided = false; this.homes = 0; this.field.clear(); this.worst.clear();
  }

  /** Racers let go (the field of a race, or more joining it). */
  add(racers: number[]) { for (const r of racers) if (r >= 0) this.field.add(r); }

  /** The gate opened: the race is on. */
  start() { if (!this.started) { this.started = true; this.t = 0; } }

  /** True once a racer is home (the lead can no longer change). */
  get over() { return !!this.first; }

  /**
   * One frame: `dt` physics seconds went by, `runners` are the racers still on the run. Returns what just happened.
   */
  update(dt: number, runners: Runner[]): DramaEvent[] {
    const out: DramaEvent[] = [];
    if (!this.started) return out;
    this.t += dt; this.sinceLead += dt;
    const order = runners.filter(r => r.far > -Infinity).sort((a, b) => b.far - a.far);
    const settled = this.t >= DRAMA.settle;

    // How far down the order each racer has been (for a comeback), once the start has sorted itself out.
    if (settled && !this.first) order.forEach((r, i) => { const place = this.homes + i + 1; if (place > (this.worst.get(r.racer) ?? 0)) this.worst.set(r.racer, place); });

    // The lead.
    const top = order[0];
    if (!this.first && top) {
      if (top.racer === this.leader) this.cand = -1;
      else if (!settled || this.leader < 0) { this.leader = top.racer; this.cand = -1; }
      else {
        if (top.racer === this.cand) this.candFor += dt; else { this.cand = top.racer; this.candFor = dt; }
        if (this.candFor >= DRAMA.hold) {
          const from = this.leader;
          this.leader = top.racer; this.cand = -1; this.changes++;
          if (this.sinceLead >= DRAMA.leadEvery) out.push({ type: 'lead', racer: top.racer, from });
          this.sinceLead = 0;
        }
      }
    }

    // A photo finish coming: the two nearest the finish, by time at their own speed.
    if (!this.first && !this.slowing && !this.closeSaid && order.length >= 2) {
      const eta = order.map(r => ({ r: r.racer, s: Number.isFinite(r.left) ? r.left / Math.max(0.3, r.speed) : Infinity })).sort((a, b) => a.s - b.s);
      if (eta[0].s < DRAMA.armEta && eta[1].s - eta[0].s < DRAMA.armGap) {
        this.slowing = true; this.closeSaid = true; this.slowFor = 0;
        out.push({ type: 'close', a: eta[0].r, b: eta[1].r });
      }
    }
    if (this.slowing) { this.slowFor += dt; if (this.slowFor > DRAMA.slowMax) this.slowing = false; }

    // The winner is decided when no second marble came home in time (or nobody else is left to).
    if (this.first && !this.decided && (this.t - this.first.t > DRAMA.photo || !runners.length)) out.push(this.decide(-1, Infinity));
    return out;
  }

  /** A racer got home. */
  home(racer: number): DramaEvent[] {
    if (racer < 0) return [];
    this.homes++;
    if (!this.first) {
      this.first = { racer, t: this.t };
      if (this.leader !== racer) this.leader = racer;
      return [];
    }
    if (this.decided) return [];
    const gap = this.t - this.first.t;
    return [this.decide(racer, gap)];
  }

  private decide(second: number, gap: number): DramaEvent {
    this.decided = true; this.slowing = false;
    const racer = this.first!.racer, photo = gap <= DRAMA.photo;
    const n = this.field.size, worst = this.worst.get(racer) ?? 1;
    const comeback = n >= 4 && worst >= Math.max(3, Math.ceil(n * DRAMA.back));
    return { type: 'won', racer, second: photo ? second : -1, gap: photo ? gap : Infinity, photo, comeback };
  }

  /** Eases the time scale toward slow motion or back; `real` is real seconds. Returns the scale for this frame. */
  ease(real: number) {
    const want = this.slowing ? DRAMA.slow : 1, step = ((1 - DRAMA.slow) / DRAMA.ease) * real;
    this.scale = this.scale < want ? Math.min(want, this.scale + step) : Math.max(want, this.scale - step);
    return this.scale;
  }
}

/** For each sample of a run's path, the length of track left from there to its end (jumps between stretches count straight). */
export function trackLeft(P: ArrayLike<number>, n: number): Float32Array {
  const left = new Float32Array(Math.max(0, n));
  for (let i = n - 2; i >= 0; i--) {
    const dx = P[3 * i + 3] - P[3 * i], dy = P[3 * i + 4] - P[3 * i + 1], dz = P[3 * i + 5] - P[3 * i + 2];
    left[i] = left[i + 1] + Math.hypot(dx, dy, dz);
  }
  return left;
}
