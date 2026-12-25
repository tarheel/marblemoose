/**
 * When the animals of the night are heard (owner, 2026-12-24: the night was "excessive"). Crickets sing in spells with
 * longer rests between, as real ones do, and anything else (an owl, frogs) calls once every few minutes. This only
 * keeps the time; Sound.night in src/audio.ts plays it.
 */

/** Seconds, each drawn at random from [least, most]. */
export const CRICKETS_SING: [number, number] = [10, 22];
export const CRICKETS_REST: [number, number] = [25, 60];
export const FIRST_CALL: [number, number] = [60, 150];
export const NEXT_CALL: [number, number] = [180, 420];

export class NightAnimals {
  /** How strongly the crickets sing now: 0 while they rest, else 0.6 to 1, a little different each spell. */
  crickets = 0;
  private turnIn: number;
  private callIn: number;
  constructor(private rand: () => number = Math.random) {
    this.turnIn = this.pick([3, 10]);
    this.callIn = this.pick(FIRST_CALL);
  }
  private pick([a, b]: [number, number]) { return a + (b - a) * this.rand(); }
  /** Moves time on by `dt` seconds of darkness; true when another animal calls. */
  step(dt: number): boolean {
    this.turnIn -= dt;
    if (this.turnIn <= 0) {
      this.crickets = this.crickets ? 0 : this.pick([0.6, 1]);
      this.turnIn = this.pick(this.crickets ? CRICKETS_SING : CRICKETS_REST);
    }
    this.callIn -= dt;
    if (this.callIn > 0) return false;
    this.callIn = this.pick(NEXT_CALL);
    return true;
  }
}
