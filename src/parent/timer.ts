/**
 * The play timer. It counts time while the page is on screen; when the time is used up it waits for the
 * race in progress to end, then covers the game with a break screen that only a grown-up can lift.
 * Kept in storage, so reloading the page neither resets it nor lifts the break.
 */
import { button, el, grownUpGate } from '../cloud/ui';

export const TIMER_CHOICES = [0, 15, 30, 45, 60];
const KEY = 'marblemoose.timer';
interface State { minutes: number; usedMs: number; locked: boolean }

function read(): State {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && typeof raw === 'object') return { minutes: TIMER_CHOICES.includes(raw.minutes) ? raw.minutes : 0, usedMs: +raw.usedMs || 0, locked: !!raw.locked };
  } catch { /* defaults */ }
  return { minutes: 0, usedMs: 0, locked: false };
}

export class PlayTimer {
  private s = read();
  private last = performance.now();
  private cover: HTMLElement | null = null;

  constructor(private racing: () => boolean) {
    if (this.s.locked) this.lock();
    window.setInterval(() => this.tick(), 1000);
    document.addEventListener('visibilitychange', () => { this.last = performance.now(); });
  }

  get minutes() { return this.s.minutes; }

  /** Start a new timer of `m` minutes (0 is off). */
  set(m: number) { this.s = { minutes: m, usedMs: 0, locked: false }; this.save(); }

  describe(): string {
    if (!this.s.minutes) return 'The timer is off.';
    const left = Math.max(0, Math.ceil((this.s.minutes * 60000 - this.s.usedMs) / 60000));
    return `About ${left} minute${left === 1 ? '' : 's'} left.`;
  }

  private save() { try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch { /* fine */ } }

  private tick() {
    const now = performance.now(), dt = Math.min(5000, now - this.last);
    this.last = now;
    if (!this.s.minutes || this.s.locked || document.visibilityState !== 'visible') return;
    this.s.usedMs += dt;
    if (this.s.usedMs >= this.s.minutes * 60000 && !this.racing()) { this.s.locked = true; this.lock(); }
    this.save();
  }

  private lock() {
    if (this.cover) return;
    const c = el('div', 'break-cover');
    c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'Time for a break');
    const card = el('div', 'toy break-card');
    card.append(el('div', 'break-moon', '🌙'), el('h2', '', 'Time for a break!'), el('p', '', 'Your runs are saved. Ask a grown-up when it is time to play again.'));
    const row = el('div', 'row');
    row.append(button('Grown-ups', async () => {
      if (!(await grownUpGate())) return;
      row.replaceChildren(
        button('15 more minutes', () => { this.s = { minutes: this.s.minutes || 15, usedMs: Math.max(0, (this.s.minutes || 15) - 15) * 60000, locked: false }; this.unlock(); }),
        button('Turn the timer off', () => { this.s = { minutes: 0, usedMs: 0, locked: false }; this.unlock(); }),
      );
    }));
    card.append(row); c.append(card);
    document.body.append(c);
    this.cover = c;
  }

  private unlock() {
    this.save();
    this.cover?.remove(); this.cover = null;
  }
}
