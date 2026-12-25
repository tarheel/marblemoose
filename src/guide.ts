import { stepDone, type GuideStep, type GuideState, type Point, type Look } from './core/challenge';
import type { Cat } from './core/pieces';
import { botFaceHtml } from './botFace';

/** What the guide needs from the game. */
export interface GuideGame {
  /** The game as a step sees it. */
  state(): GuideState;
  tab(): string;
  card(id: string): HTMLElement | undefined;
  tabEl(cat: Cat): HTMLElement | null;
  /** Where a piece of the run is on the screen, if in view. */
  spot(piece: number): { x: number; y: number } | null;
  /** Shows the ghost hand for a camera gesture (onboard.ts). */
  ghost?(look: Look): void;
  /** Brings the whole run into view. */
  whole?(): void;
}

/** Marblebot's face: a robot whose head is a big glass marble. Drawn small in the speech bubble. */
/** Marblebot's face, the Earth marble head (drawn in brand.ts with the logo). A new copy each call, so its ids stay apart. */
export const botFace = botFaceHtml;

/** How long a camera step waits (ms) before the ghost hand shows the gesture. */
const GHOST_AFTER = 7000;

const $ = (sel: string) => document.querySelector<HTMLElement>(sel);

/**
 * Every line Marblebot says goes through here. main.ts plugs in the voice (src/voice.ts); until then, and in tests, it does nothing.
 * `speakAll` says lines one after another; `stop` stops talking.
 */
export const voice: { speak: (text: string) => void; speakAll: (texts: string[]) => void; stop: () => void; readAloud: boolean } = { speak: () => {}, speakAll: () => {}, stop: () => {}, readAloud: false };

/**
 * The player asked to hear words on screen (Read it to me, or a tap on a bubble or message): from then on, this visit,
 * Marblebot also reads out what comes up on screen (level cards, results, messages), even with its talking set to Off
 * or the sound off (owner, 2026-12-20: "when a player asks for read-aloud, say what is on screen too", for weaker readers).
 */
export function readAloud(texts: string[]) { voice.readAloud = true; voice.speakAll(texts.filter(t => t.trim())); }

/**
 * Marblebot talks the player through something (the tutorial, a new player's first hello): a speech bubble at the top, and a bouncing hand with a glowing ring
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
    b.innerHTML = `${botFace()}<div class="words"><p></p><div class="btns"></div></div>`;
    this.text = b.querySelector('p')!;
    this.text.addEventListener('click', () => readAloud([this.text.textContent ?? '']));   // tap the words to hear them
    this.buttons = b.querySelector('.btns')!;
    const h = this.hand = document.createElement('div');
    h.className = 'guide-hand'; h.hidden = true; h.setAttribute('aria-hidden', 'true');
    // A pointing hand, fingertip at the top middle of its box.
    h.innerHTML = `<svg viewBox="0 0 64 64"><path d="M27 4c3 0 5 2 5 5v17l2-1c2-1 5 0 6 2 2-1 5 0 6 2 2-1 5 1 5 3v13c0 8-6 15-14 15h-4c-5 0-9-2-12-6L11 40c-2-2-2-5 0-7 2-2 5-2 7 0l4 4V9c0-3 2-5 5-5z" fill="#fffdf6" stroke="#1b2238" stroke-width="3.5" stroke-linejoin="round"/></svg>`;
    const r = this.ring = document.createElement('div');
    r.className = 'guide-ring'; r.hidden = true;
    document.body.append(b, h, r);
    document.addEventListener('click', e => { const id = (e.target as HTMLElement | null)?.closest?.('button')?.id; if (id && this.at >= 0) this.tapped.push(id); }, true);
  }

  get active() { return this.at >= 0 && !this.closed; }

  /** The player pressed OK on this step's words: they stay away, with the hand, until the step is done and the next one shows. */
  private closed = false;
  private close() {
    if (this.at >= this.steps.length - 1) { this.stop(); return; }
    this.closed = true;
    this.bubble.hidden = this.hand.hidden = this.ring.hidden = true;
    document.body.classList.remove('guided', 'guide-high');
  }

  /** The tutorial: what to do once the last step is done. It has no OK button (its bar has Skip tutorial), and steps back if the player undoes what a step built. */
  private lesson: (() => void) | null = null;

  start(steps: GuideStep[], lesson: (() => void) | null = null) {
    this.stop();
    if (!steps.length) return;
    this.steps = steps; this.lesson = lesson;
    this.bubble.hidden = false;
    this.go(0);
    const loop = () => { this.tick(); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.at = -1;
    cancelAnimationFrame(this.raf);
    this.bubble.hidden = this.hand.hidden = this.ring.hidden = true;
    document.body.classList.remove('guided', 'guide-high');
  }

  private go(i: number) {
    if (i >= this.steps.length) { const after = this.lesson; this.stop(); after?.(); return; }
    this.at = i; this.closed = false; document.body.classList.add('guided'); this.cheering = 0; this.began = performance.now(); this.ghosted = false; this.tapped.length = 0; this.builtAt = this.g.state().run.ids.length; this.lookedAt = this.g.state().looked;
    const s = this.steps[i];
    if (s.whole) this.g.whole?.();
    this.text.classList.remove('done');
    this.showing = ''; this.show(s.say);
    const items: HTMLElement[] = [];
    const btn = (label: string, cls: string, f: () => void) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'toy ' + cls; b.textContent = label;
      b.addEventListener('click', f); return b;
    };
    if (s.until && 'next' in s.until) items.push(btn(s.until.next, 'next', () => this.go(this.at + 1)));
    if (!this.lesson) items.push(btn('OK', 'skip', () => this.close()));
    // A camera step may not suit the device or the hands: it can be passed over.
    else if (s.until && 'look' in s.until) items.push(btn('Next', 'skip', () => this.go(this.at + 1)));
    this.buttons.replaceChildren(...items);
  }

  /** The rules for each kind of step are in core/challenge.ts (stepDone), where the tests check them. */
  private done(u: GuideStep['until']): boolean {
    const s = this.g.state(), now = s.looked, from = this.lookedAt;
    if (!now || !from) return stepDone(u, { ...s, tapped: this.tapped });
    const looked: GuideState['looked'] = {};
    for (const k of Object.keys(now) as (keyof typeof now)[]) looked[k] = (now[k] ?? 0) - (from[k] ?? 0);
    return stepDone(u, { ...s, looked, tapped: this.tapped });
  }
  /** Buttons pressed (by id) since the step began, for steps that wait for one. */
  private tapped: string[] = [];
  /** When the step began, and whether its ghost hand has played (a camera step shows it once after a wait). */
  private began = 0;
  private ghosted = false;
  /** The camera's looking count when the step began (camera steps count from there). */
  private lookedAt: GuideState['looked'];
  /** The words showing. */
  private showing = '';
  private show(text: string) {
    if (text === this.showing) return;
    this.showing = text; this.text.textContent = text; voice.speak(text);
  }

  private target(p: Point | undefined): HTMLElement | { x: number; y: number } | null {
    const g = this.g;
    if (!p) return null;
    if ('card' in p) { const c = g.card(p.card); if (!c) return null; const cat = c.dataset.cat as Cat; return g.tab() === cat ? c : g.tabEl(cat); }
    if ('tab' in p) return g.tabEl(p.tab);
    if ('el' in p) return $(p.el === '#go' && $('.mp-sheet:not([hidden]) .mp-start') ? '.mp-start' : p.el);
    return g.spot(p.piece);
  }

  private tick() {
    if (this.at < 0) return;
    const s = this.steps[this.at];
    if (this.cheering) { if (performance.now() > this.cheering) this.go(this.at + 1); return; }
    // In the tutorial, a piece taken away again (Undo, Remove) or a race stopped takes it back to that step.
    if (this.lesson && !s.hold) {
      const back = this.steps.findIndex((x, k) => k < this.at && !x.hold && !!x.until && ('has' in x.until || 'ended' in x.until || ('race' in x.until && k === this.at - 1)) && !this.done(x.until));
      if (back >= 0) { this.go(back); return; }
    }
    // The player may be ahead of the guide (built on without pressing OK): skip steps already done.
    const next = this.steps[this.at + 1];
    if (next && !(next.until && 'next' in next.until) && this.done(next.until)) { this.go(this.at + 1); return; }
    if (s.until && 'next' in s.until && this.g.state().run.ids.length !== this.builtAt) { this.go(this.at + 1); return; }
    if (this.done(s.until)) {
      if (s.cheer && !this.closed) { this.show(s.cheer); this.text.classList.add('done'); this.cheering = performance.now() + 2200; this.hand.hidden = this.ring.hidden = true; return; }
      this.go(this.at + 1); return;
    }
    if (this.closed) return;
    // A camera step with no looking for a while: show the gesture once (the ghost hand).
    if (s.until && 'look' in s.until && !this.ghosted && performance.now() - this.began > (this.lesson ? 500 : GHOST_AFTER)) { this.ghosted = true; this.g.ghost?.(s.until.look); }
    // A race (free play lets an unfinished run race): words about building wait, out of the way of the marbles. Words about
    // the race, or about a piece of the run to tap, stand at the top, so they do not cover it.
    const racing = this.g.state().racing, about = !!s.until && ('race' in s.until || 'over' in s.until || 'home' in s.until);
    this.bubble.hidden = racing && !about;
    document.body.classList.toggle('guide-high', racing || (!!s.point && 'piece' in s.point));
    this.place(this.bubble.hidden ? null : this.target(s.point));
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
    // Select marbles (after GO) covers the page: pointing at its Start, the hand and ring come in front of it.
    this.hand.style.zIndex = this.ring.style.zIndex = t instanceof HTMLElement && t.closest('.mp-sheet') ? '36' : '';
    this.hand.style.transform = `translate(${x - size / 2}px, ${top}px)${down ? ' rotate(180deg)' : ''}`;
    if (rect) {
      const pad = 6;
      this.ring.hidden = false;
      Object.assign(this.ring.style, { transform: `translate(${rect.left - pad}px, ${rect.top - pad}px)`, width: `${rect.width + 2 * pad}px`, height: `${rect.height + 2 * pad}px` });
    } else this.ring.hidden = true;
  }
}
