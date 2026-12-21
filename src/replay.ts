/**
 * The finish replay (owner, beta test: "a finish-line moment, slow motion or replay of the last meter"): the last few
 * seconds before the winner got home, kept as every racer's place and turn, to play back slowly after the race.
 * Recording is cheap (a few numbers per marble per frame) and only the last BEFORE seconds are kept until the winner is
 * home; then AFTER more seconds go in and the clip is ready. Drawing it is main.ts's job (its own marble meshes).
 */
export const REPLAY = { before: 3.5, after: 1.5, speed: 0.35 };

type Body = { translation(): { x: number; y: number; z: number }; rotation(): { x: number; y: number; z: number; w: number } };
/** One frame: the sim clock, then per racer [racer, x, y, z, qx, qy, qz, qw]. */
type Frame = { t: number; m: Float32Array };

export class FinishReplay {
  private frames: Frame[] = [];
  private won = -1;
  /** The racer that won, once the clip is ready. */
  winner = -1;
  private winnerNow = -1;
  /** The finished clip, or null. */
  clip: Frame[] | null = null;

  clear() { this.frames = []; this.won = -1; this.clip = null; this.winner = -1; this.winnerNow = -1; }

  record(t: number, marbles: { racer: number; body: Body }[]) {
    if (this.clip) return;
    if (this.frames.length && t <= this.frames[this.frames.length - 1].t) return;
    const m = new Float32Array(marbles.length * 8);
    marbles.forEach((x, i) => {
      const p = x.body.translation(), r = x.body.rotation();
      m.set([x.racer, p.x, p.y, p.z, r.x, r.y, r.z, r.w], i * 8);
    });
    this.frames.push({ t, m });
    if (this.won < 0) { while (this.frames.length > 2 && this.frames[0].t < t - REPLAY.before) this.frames.shift(); }
    else if (t >= this.won + REPLAY.after) { this.clip = this.frames; this.frames = []; this.winner = this.winnerNow; }
  }

  /** The first marble got home now (sim clock `t`). */
  home(t: number, racer: number) { if (this.won < 0 && !this.clip) { this.won = t; this.winnerNow = racer; } }

  /** Ready to play (the race may still be going). */
  get ready() { return !!this.clip && this.clip.length > 2; }
  get start() { return this.clip?.[0].t ?? 0; }
  get end() { return this.clip?.[this.clip.length - 1].t ?? 0; }

  /** Every racer's place and turn at clip time `t` (blended between frames), keyed by racer. */
  at(t: number): Map<number, number[]> {
    const out = new Map<number, number[]>(), c = this.clip;
    if (!c?.length) return out;
    let i = 0;
    while (i < c.length - 2 && c[i + 1].t < t) i++;
    const a = c[i], b = c[Math.min(c.length - 1, i + 1)], k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
    const of = (f: Frame) => { const m = new Map<number, Float32Array>(); for (let j = 0; j < f.m.length; j += 8) m.set(f.m[j], f.m.subarray(j + 1, j + 8)); return m; };
    const A = of(a), B = of(b);
    for (const [r, pa] of A) {
      const pb = B.get(r) ?? pa, v: number[] = [];
      for (let j = 0; j < 3; j++) v.push(pa[j] + (pb[j] - pa[j]) * k);
      v.push(...(k < 0.5 ? pa : pb).subarray(3, 7));   // the turn: the nearer frame's (60 a second, too close to see)
      out.set(r, v);
    }
    return out;
  }
}
