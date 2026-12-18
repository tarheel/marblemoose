import type { GuideStep, Point, Until } from './core/challenge';
import type { Cat } from './core/pieces';

/** What the guide needs from the game. */
export interface GuideGame {
  ids(): readonly string[];
  ended(): boolean;
  racing(): boolean;
  home(): number;
  tab(): string;
  card(id: string): HTMLElement | undefined;
  tabEl(cat: Cat): HTMLElement | null;
  /** Where a ring, the circle or a zone is on the screen, if in view. */
  spot(p: Point): { x: number; y: number } | null;
}

/** Marblebot's face: a robot whose head is a big glass marble. Drawn small in the speech bubble. */
export const BOT_FACE = `<svg class="face" viewBox="0 0 100 100" aria-hidden="true">
  <line x1="50" y1="4" x2="50" y2="16" stroke="#46506a" stroke-width="4" stroke-linecap="round"/><circle cx="50" cy="5" r="5" fill="#ff5a5a"/>
  <defs><radialGradient id="bot-glass" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#e8f6ff"/><stop offset=".45" stop-color="#5cb8ff"/><stop offset="1" stop-color="#1d5fb8"/></radialGradient></defs>
  <circle cx="50" cy="56" r="40" fill="url(#bot-glass)" stroke="#1b2238" stroke-width="3"/>
  <path d="M22 70c10-22 34-30 58-18" fill="none" stroke="#ffd34d" stroke-width="5" stroke-linecap="round" opacity=".8"/>
  <rect x="27" y="40" width="46" height="22" rx="11" fill="#1b2238"/>
  <circle cx="40" cy="51" r="5" fill="#7cf3ff"/><circle cx="60" cy="51" r="5" fill="#7cf3ff"/>
  <path d="M38 72 Q50 81 62 72" fill="none" stroke="#1b2238" stroke-width="4" stroke-linecap="round"/>
  <ellipse cx="36" cy="32" rx="9" ry="5" fill="#fff" opacity=".7"/></svg>`;

const $ = (sel: string) => document.querySelector<HTMLElement>(sel);

/**
 * Every line Marblebot says goes through here, so a voice can be plugged in later (Louis wants the robot to speak).
 * Set `voice.speak` to read lines aloud; by default it does nothing.
 */
export const voice: { speak: (text: string) => void } = { speak: () => {} };

/**
 * Marblebot talks the player through a level: a speech bubble at the top, and a bouncing hand with a glowing ring
 * pointing at what to press. Each step waits for the player to do it, cheers for a moment and moves on. Steps are data
 * (GuideStep in core/challenge.ts). Adapted from the first tutorial's bubble and hand.
 */
export class Guide {
  private bubble: HTMLElement;
  private text: HTMLParagraphElement;
  private buttons: HTMLElement;
  private hand: HTMLElement;
  private ring: HTMLElement;
  private steps: GuideStep[] = [];
  private at = -1;
  private cheering = 0;
  private raf = 0;
  /** The run's length when the step began: a step that only tells moves on once the player builds. */
  private builtAt = 0;

  constructor(private g: GuideGame) {
    const b = this.bubble = document.createElement('div');
    b.className = 'toy guide-bubble'; b.hidden = true; b.setAttribute('role', 'status'); b.setAttribute('aria-live', 'polite');
    b.innerHTML = `${BOT_FACE}<div class="words"><p></p><div class="btns"></div></div>`;
    this.text = b.querySelector('p')!;
    this.buttons = b.querySelector('.btns')!;
    const h = this.hand = document.createElement('div');
    h.className = 'guide-hand'; h.hidden = true; h.setAttribute('aria-hidden', 'true');
    // A pointing hand, fingertip at the top middle of its box.
    h.innerHTML = `<svg viewBox="0 0 64 64"><path d="M27 4c3 0 5 2 5 5v17l2-1c2-1 5 0 6 2 2-1 5 0 6 2 2-1 5 1 5 3v13c0 8-6 15-14 15h-4c-5 0-9-2-12-6L11 40c-2-2-2-5 0-7 2-2 5-2 7 0l4 4V9c0-3 2-5 5-5z" fill="#fffdf6" stroke="#1b2238" stroke-width="3.5" stroke-linejoin="round"/></svg>`;
    const r = this.ring = document.createElement('div');
    r.className = 'guide-ring'; r.hidden = true;
    document.body.append(b, h, r);
  }

  get active() { return this.at >= 0; }

  start(steps: GuideStep[]) {
    this.stop();
    if (!steps.length) return;
    this.steps = steps;
    document.body.classList.add('guided');
    this.bubble.hidden = false;
    this.go(0);
    const loop = () => { this.tick(); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.at = -1;
    cancelAnimationFrame(this.raf);
    this.bubble.hidden = this.hand.hidden = this.ring.hidden = true;
    document.body.classList.remove('guided');
  }

  private go(i: number) {
    if (i >= this.steps.length) { this.stop(); return; }
    this.at = i; this.cheering = 0; this.builtAt = this.g.ids().length;
    const s = this.steps[i];
    this.text.textContent = s.say; this.text.classList.remove('done');
    voice.speak(s.say);
    const items: HTMLElement[] = [];
    const btn = (label: string, cls: string, f: () => void) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'toy ' + cls; b.textContent = label;
      b.addEventListener('click', f); return b;
    };
    if (s.until && 'next' in s.until) items.push(btn(s.until.next, 'next', () => this.go(this.at + 1)));
    items.push(btn(i === this.steps.length - 1 && !(s.until && 'next' in s.until) ? 'OK' : 'Hide', 'skip', () => this.stop()));
    this.buttons.replaceChildren(...items);
  }

  private done(u: Until | undefined): boolean {
    const g = this.g;
    if (!u) return false;
    if ('has' in u) return g.ids().filter(x => x === u.has).length >= (u.n ?? 1);
    if ('race' in u) return g.racing() || g.home() > 0;
    if ('home' in u) return g.home() >= u.home;
    if ('finished' in u) return g.ended();
    return false;
  }

  private target(p: Point | undefined): HTMLElement | { x: number; y: number } | null {
    const g = this.g;
    if (!p) return null;
    if ('card' in p) { const c = g.card(p.card); if (!c) return null; const cat = c.dataset.cat as Cat; return g.tab() === cat ? c : g.tabEl(cat); }
    if ('tab' in p) return g.tabEl(p.tab);
    if ('button' in p) return $(p.button === 'go' ? '#go' : '#ch-exit');
    return g.spot(p);
  }

  private tick() {
    if (this.at < 0) return;
    const s = this.steps[this.at];
    if (this.cheering) { if (performance.now() > this.cheering) this.go(this.at + 1); return; }
    // The player may be ahead of the guide (built on without pressing OK): skip steps already done.
    const next = this.steps[this.at + 1];
    if (next && !(next.until && 'next' in next.until) && this.done(next.until)) { this.go(this.at + 1); return; }
    if (s.until && 'next' in s.until && this.g.ids().length !== this.builtAt) { this.go(this.at + 1); return; }
    if (this.done(s.until)) {
      if (s.cheer) { voice.speak(s.cheer); this.text.textContent = s.cheer; this.text.classList.add('done'); this.cheering = performance.now() + 1000; this.hand.hidden = this.ring.hidden = true; return; }
      this.go(this.at + 1); return;
    }
    this.place(this.target(s.point));
  }

  /** Puts the hand (and a glowing ring, for a button) on the target. Below the screen's middle the hand points down. */
  private place(t: HTMLElement | { x: number; y: number } | null) {
    let x: number, y: number, rect: DOMRect | null = null;
    if (!t) { this.hand.hidden = this.ring.hidden = true; return; }
    if (t instanceof HTMLElement) {
      if (t.hidden || !t.isConnected) { this.hand.hidden = this.ring.hidden = true; return; }
      rect = t.getBoundingClientRect();
      if (!rect.width) { this.hand.hidden = this.ring.hidden = true; return; }
      x = rect.left + rect.width / 2; y = rect.top + rect.height / 2;
    } else ({ x, y } = t);
    const size = 68, down = y > innerHeight * 0.45, gap = rect ? rect.height / 2 + 4 : 10;
    const top = down ? y - gap - size : y + gap;
    this.hand.hidden = false;
    this.hand.style.transform = `translate(${x - size / 2}px, ${top}px)${down ? ' rotate(180deg)' : ''}`;
    if (rect) {
      const pad = 6;
      this.ring.hidden = false;
      Object.assign(this.ring.style, { transform: `translate(${rect.left - pad}px, ${rect.top - pad}px)`, width: `${rect.width + 2 * pad}px`, height: `${rect.height + 2 * pad}px` });
    } else this.ring.hidden = true;
  }
}
