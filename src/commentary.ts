/**
 * Marblebot calls the race (owner, game designer doc, 2026-12-20: "race commentary at big moments"; showing the
 * sportscasters themselves comes later). A short line at the big moments only: the start, a lead change, a photo
 * finish coming, the winner of a photo finish, a comeback. Lines are spoken one sentence at a time (each sentence is
 * its own recording in public/voice, so a racer's name and a place can be put together), and shown in the hint.
 *
 * Not annoying (the owner's rule for Marblebot): no line twice in a row, a lead change is called at most every
 * LEAD_EVERY seconds, nothing else at most every GAP seconds, and the start is called only in some races.
 * Every template here, filled with every racer's name, is recorded (tools/voice/lines.test.ts).
 */

export const START = ["And they're off!", 'Here they go!', 'Off they go!', 'The race is on!'];
export const LEAD = ['{name} takes the lead!', '{name} is out in front!', '{name} goes ahead!', 'Now {name} is winning!', 'Here comes {name}!', '{name} grabs the lead!'];
/** Said after a lead line now and then, when the leader changed in a place worth naming. */
export const PLACES: Record<string, string> = {
  loop: 'In the loop!', corkscrew: 'Through the corkscrew!', 'spiral-l': 'Down the spiral!', 'spiral-r': 'Down the spiral!',
  'helix-l': 'Round the helix!', 'helix-r': 'Round the helix!', drop: 'Off the big drop!', chute: 'Down the chute!',
  wave: 'Over the bumps!', camelback: 'Over the wave slide!', rough: 'Over the cobbles!', 's-l': 'Through the slide!', 's-r': 'Through the slide!',
  'uturn-l': 'Round the bend!', 'uturn-r': 'Round the bend!', lanes: 'In the split lanes!', plinko: 'Through the plinko!',
};
export const CLOSE = ["It's going to be close!", 'Neck and neck!', 'Too close to call!'];
export const PHOTO = ['Photo finish! {name} wins by a whisker!', 'Photo finish! {name} wins by a nose!', 'What a finish! {name} just wins it!'];
export const COMEBACK = ['What a comeback by {name}!', '{name} came all the way from the back!'];
/** Said after the photo-finish line when the winner is the player's own marble. */
export const YOURS = 'Your marble won!';

/** Real seconds between any two calls, and between two lead changes called. */
export const GAP = 2.5, LEAD_EVERY = 6;

export type Moment = 'start' | 'lead' | 'close' | 'photo' | 'comeback';

export class Commentary {
  /** Off in Settings ("Race commentary"), or while a challenge level or a test plays. */
  on = true;
  private lastAt = -Infinity;
  private leadAt = -Infinity;
  private last = new Map<Moment, string>();

  constructor(private rand: () => number = Math.random) {}

  /** A new race. */
  reset() { this.leadAt = -Infinity; }

  /**
   * The sentences to say for a moment, or null to stay quiet. `now` is in real seconds; `name` the racer's name;
   * `piece` the id of the piece where it happened (for a lead change).
   */
  line(m: Moment, now: number, name = '', piece = ''): string[] | null {
    if (!this.on) return null;
    const big = m === 'photo' || m === 'close' || m === 'comeback';     // the finish is never kept waiting
    if (!big && now - this.lastAt < GAP) return null;
    if (m === 'lead' && now - this.leadAt < LEAD_EVERY) return null;
    if (m === 'start' && this.rand() < 1 / 3) return null;              // not every race
    const list = m === 'start' ? START : m === 'lead' ? LEAD : m === 'close' ? CLOSE : m === 'photo' ? PHOTO : COMEBACK;
    const t = this.pick(m, list);
    const out = [fill(t, name)];
    if (m === 'lead') { this.leadAt = now; const at = PLACES[piece]; if (at && this.rand() < 0.5) out.push(at); }
    this.lastAt = now;
    return out;
  }

  /** A template from the list, never the one used last time for this moment. */
  private pick(m: Moment, list: string[]) {
    const prev = this.last.get(m);
    const pool = list.length > 1 ? list.filter(t => t !== prev) : list;
    const t = pool[Math.min(pool.length - 1, Math.floor(this.rand() * pool.length))];
    this.last.set(m, t);
    return t;
  }
}

export const fill = (t: string, name: string) => t.replace('{name}', name);

/** Every line commentary can say, for the given racer names (for recording). */
export function allLines(names: string[]): string[] {
  const out = new Set<string>([...START, ...CLOSE, ...Object.values(PLACES), YOURS]);
  for (const n of names) for (const t of [...LEAD, ...PHOTO, ...COMEBACK]) out.add(fill(t, n));
  return [...out];
}
