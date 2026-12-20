import './splash.css';
import { logoSvg, marbleSvg } from './brand';

/**
 * The splash screen: the logo over the game, three lines on how to play, Play, "Show me how" (challenge mode's first level, which Marblebot guides)
 * and Watch (Watch mode, demo.ts: races to sit back and watch).
 * It shows each time the game opens, before the game has finished loading, so the buttons wait until it has. Its
 * first tap also lets the browser play sound (main.ts unlocks sound on any touch). The "?" button brings it back.
 */
export class Splash {
  readonly el: HTMLElement;
  private play: HTMLButtonElement;
  private how: HTMLButtonElement;
  private watch: HTMLButtonElement;
  private acts: { play(): void; tutorial(): void; watch(): void } | null = null;

  constructor() {
    const el = this.el = document.createElement('div');
    el.className = 'splash'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Welcome');
    el.innerHTML = `<div class="splash-card toy">
      ${logoSvg()}
      <ol class="splash-how">
        <li><span class="ico card-ico" aria-hidden="true"><svg viewBox="0 0 56 56"><path d="M10 42h12c10 0 10-14 18-20s8-6 8-12"/><circle cx="10" cy="42" r="5"/></svg></span>Tap pieces at the bottom to build a run.</li>
        <li><span class="ico go-ico" aria-hidden="true">GO</span>Press GO to drop the marbles.</li>
        <li><span class="ico tap-ico" aria-hidden="true"><svg viewBox="0 0 100 100">${marbleSvg('splash-m', '#ff5fa2', '#a8205e')}</svg></span>Tap a piece of your run to change it.</li>
      </ol>
      <div class="splash-buttons">
        <button type="button" class="toy splash-how-btn" disabled>Show me how</button>
        <button type="button" class="toy splash-watch-btn" disabled>Watch</button>
        <button type="button" class="splash-play" disabled>Loading…</button>
      </div>
    </div>`;
    this.how = el.querySelector('.splash-how-btn')!;
    this.watch = el.querySelector('.splash-watch-btn')!;
    this.watch.addEventListener('click', () => { if (this.acts) { this.hide(); this.acts.watch(); } });
    this.play = el.querySelector('.splash-play')!;
    this.play.addEventListener('click', () => { if (this.acts) { this.hide(); this.acts.play(); } });
    this.how.addEventListener('click', () => { if (this.acts) { this.hide(); this.acts.tutorial(); } });
    document.body.appendChild(el);
  }

  /** The game has loaded: the buttons work now. */
  ready(acts: { play(): void; tutorial(): void; watch(): void }) {
    this.acts = acts;
    this.play.disabled = this.how.disabled = this.watch.disabled = false;
    this.play.textContent = 'Play';
  }
  get shown() { return !this.el.hidden; }
  show() { this.el.hidden = false; this.el.classList.remove('leaving'); }
  hide() { this.el.hidden = true; }
}
