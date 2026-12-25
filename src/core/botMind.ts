import { LINES, UNFINISHED_ONLY, REACTIONS, CHATTER, BITS, TAPS, RARE_TAP, SEVENTH_TAP, DIZZY_TAP, type Moment, type TapId } from '../botLines';

/**
 * When Marblebot speaks, and what (the character bible's section on staying fun, not annoying, 2026-12-21). Most of its
 * personality is in what it does (bot3d.ts); talking is the exception. Pure: times are passed in, in seconds, and the
 * random numbers come from `rnd`, so the rules are tested (test/botMind.test.ts).
 *
 * - Reactions (a loop goes in, the toilet flushes, a disaster) are spoken about one time in three; chatter (idle,
 *   counting) at most once every CHATTER_GAP seconds. Either kind: no unprompted line within GAP seconds of the last.
 * - Quiet while the player is busy: two or more touches in the last BUSY seconds (the touch that placed the piece is one).
 * - Never the same line twice in a visit: each moment is a shuffled deck, some cards silent. Running bits once a visit.
 * - Tapping it always gets a move; a line only now and then (TAP_GAP), and each line once a visit.
 */
export const GAP = 45, CHATTER_GAP = 180, BUSY = 5, TAP_GAP = 8, SPEAK_ODDS = 1 / 3;

export class BotMind {
  private decks = new Map<Moment, (string | null)[]>();
  private said = new Set<string>();
  private bits = new Set<Moment>();
  private lastLine = -Infinity;
  private lastChatter = -Infinity;
  private touches: number[] = [];
  private taps: number[] = [];
  private tapCount = 0;
  private tapDeck: TapId[] = [];
  private recent: TapId[] = [];
  private lastTapLine = -Infinity;

  constructor(private rnd: () => number = Math.random) {}

  /** The player touched the screen at `now`. */
  touched(now: number) { this.touches.push(now); while (this.touches.length && this.touches[0] < now - BUSY) this.touches.shift(); }

  /** True if the player is busy (touched twice or more in the last BUSY seconds). */
  busy(now: number) { return this.touches.filter(t => t > now - BUSY).length >= 2; }

  /**
   * Moment `m` happened at `now`. The line to say, or null to only act. `quiet`: something else is going on (a race,
   * a line already playing, the guide): say nothing. `ended`: the run has its finish, so nothing about what goes next.
   */
  line(m: Moment, now: number, quiet = false, ended = false): string | null {
    if (quiet || now - this.lastLine < GAP || this.busy(now)) return null;
    const bit = BITS.includes(m), chatter = CHATTER.includes(m) || bit;
    if (bit && this.bits.has(m)) return null;
    if (chatter && now - this.lastChatter < CHATTER_GAP) return null;
    if (REACTIONS.includes(m) && this.rnd() >= SPEAK_ODDS) return null;
    const card = this.draw(m, ended);
    if (!card) return null;
    this.said.add(card); this.lastLine = now;
    if (chatter) this.lastChatter = now;
    if (bit) this.bits.add(m);
    return card;
  }

  /**
   * The next card of a moment's deck that has not been said this visit (null: a silent card, or none left). Lines that
   * do not suit a finished run (`ended`) stay in the deck for later.
   */
  private draw(m: Moment, ended: boolean): string | null {
    let deck = this.decks.get(m);
    if (!deck || !deck.length) {
      deck = this.shuffle(LINES[m].filter(l => l === null || !this.said.has(l)));
      if (!deck.some(l => l)) { this.decks.set(m, []); return null; }
      this.decks.set(m, deck);
    }
    let i = deck.length - 1;
    while (ended && i >= 0 && UNFINISHED_ONLY.has(deck[i] ?? '')) i--;
    if (i < 0) return null;
    const [card] = deck.splice(i, 1);
    return card && this.said.has(card) ? null : card;
  }

  /** The player tapped Marblebot at `now`: the move to make, and a line or null. */
  tap(now: number, quiet = false): { id: TapId; say: string | null } {
    this.tapCount++;
    this.taps.push(now); while (this.taps.length && this.taps[0] < now - 2.5) this.taps.shift();
    let pick: { id: TapId; say: string };
    if (this.tapCount === 7) pick = SEVENTH_TAP;
    else if (this.taps.length >= 4) { pick = DIZZY_TAP; this.taps.length = 0; }
    else if (this.tapCount >= 5 && this.rnd() < 1 / 25) pick = RARE_TAP;
    else {
      if (!this.tapDeck.length) this.tapDeck = this.shuffle(TAPS.map(t => t.id));
      let id = this.tapDeck.pop()!;
      // Not one of the last three again (a new deck may start with one just done).
      if (this.recent.includes(id) && this.tapDeck.length) { const other = this.tapDeck.findIndex(t => !this.recent.includes(t)); if (other >= 0) [id] = this.tapDeck.splice(other, 1, id); }
      pick = TAPS.find(t => t.id === id)!;
    }
    this.recent.push(pick.id); if (this.recent.length > 3) this.recent.shift();
    let say: string | null = null;
    if (!quiet && now - this.lastTapLine >= TAP_GAP && !this.said.has(pick.say)) { say = pick.say; this.said.add(say); this.lastTapLine = now; }
    return { id: pick.id, say };
  }

  private shuffle<T>(a: T[]): T[] {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
}
