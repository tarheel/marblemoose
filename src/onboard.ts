import './onboard.css';
import type { GuideStep, Look } from './core/challenge';

/**
 * Helping new players (owner, 2026-12-20, from the game designer doc): Marblebot's first hello on a blank run, the
 * gestures card under the ? button, and the ghost hand, a short moving picture of a gesture shown once when a player
 * seems not to know it. Wired up in main.ts (search for `onboard`); the ghost hand also plays in a level's camera steps
 * (guide.ts).
 */

/** Marblebot's first hello in free play, on a blank run (a new player's first Play). Same step rules as a level's guide. */
export const HELLO: GuideStep[] = [
  { say: "Hi! I'm Marblebot. Let's build a marble run! Tap a piece down here to add it.", point: { card: 'straight' }, until: { built: 1 }, cheer: 'Nice!' },
  { say: 'Keep adding pieces. Turns, chutes, toys, anything you like!', point: { tab: 'toys' }, until: { built: 4 }, cheer: 'Looking good!' },
  { say: 'When you are ready, add a Finish. That is where the marbles land.', point: { card: 'finish' }, until: { ended: true }, cheer: 'Great run!' },
  { say: 'Press GO to drop the marbles!', point: { button: 'go' }, until: { race: true } },
  { say: 'Go, marbles, go! Tap any piece of your run to change it.', until: { home: 1 } },
];

/** The kinds of gesture drawn: turn the view, slide it, zoom, twist. */
export type Gesture = 'turn' | 'slide' | 'zoom' | 'twist';

/** How a gesture is done, in words, with the camera setting (Settings: "One finger pans" swaps turn and slide). */
export function gestureWords(g: Gesture, oneFingerMoves: boolean): { title: string; how: string } {
  switch (g) {
    case 'turn': return { title: 'Look around', how: oneFingerMoves ? 'Drag with two fingers.' : 'Drag with one finger.' };
    case 'slide': return { title: 'Move the view', how: oneFingerMoves ? 'Drag with one finger.' : 'Drag with two fingers.' };
    case 'zoom': return { title: 'Zoom in and out', how: 'Pinch two fingers together or apart.' };
    case 'twist': return { title: 'Spin the view', how: 'Turn two fingers like a key.' };
  }
}
/** How many fingers a gesture's picture shows. */
const fingers = (g: Gesture, oneFingerMoves: boolean) => (g === 'turn' ? (oneFingerMoves ? 2 : 1) : g === 'slide' ? (oneFingerMoves ? 1 : 2) : 2);

/** A guide step's camera ask, as a gesture to show. */
export const gestureOf = (l: Look): Gesture => (l === 'around' ? 'turn' : l === 'zoom' ? 'zoom' : 'slide');

/**
 * A small looping picture of a gesture: a little marble run on a screen that turns, slides, zooms or spins as the
 * fingertips move over it. Pure HTML and CSS (onboard.css), so it plays on any device with no drawing cost.
 */
export function gestureArt(g: Gesture, oneFingerMoves: boolean): HTMLElement {
  const box = document.createElement('div');
  box.className = `gesture-art g-${g} f${fingers(g, oneFingerMoves)}`;
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = `<div class="g-screen"><div class="g-world"><svg viewBox="0 0 120 80">
      <ellipse cx="60" cy="66" rx="50" ry="9" fill="#7fcf6a"/>
      <path d="M22 20h22c10 0 10 14 20 18s20-2 30 6" fill="none" stroke="#ff5fa2" stroke-width="6" stroke-linecap="round"/>
      <path d="M26 24v40M58 38v26M88 46v18" stroke="#8a8f9e" stroke-width="2.5"/>
      <circle cx="24" cy="14" r="5" fill="#3d8bff" stroke="#1b2238" stroke-width="1.5"/>
      <path d="M86 52h16l-2 10h-12z" fill="#ffd23f" stroke="#1b2238" stroke-width="1.5"/>
    </svg></div></div><i class="g-tip a"></i><i class="g-tip b"></i>`;
  return box;
}

/** The gestures card: what each finger move does to the view, as a parent could show a child. Opened from the ? screen. */
export class GestureCard {
  readonly box: HTMLElement;
  private grid: HTMLElement;
  constructor(private oneFingerMoves: () => boolean) {
    const box = this.box = document.createElement('div');
    box.className = 'sheet gestures-sheet'; box.hidden = true;
    box.innerHTML = `<div class="toy panel" role="dialog" aria-label="Moving the view"><h2>Moving the view</h2>
      <div class="gestures"></div>
      <p class="g-more">On a computer: drag to look around, right-drag or Shift-drag to move, and the wheel zooms. The Camera buttons help too: Reset shows the whole run, and Follow during race keeps up with the leader.</p>
      <div class="row end"><button type="button" class="toy done">Got it</button></div></div>`;
    this.grid = box.querySelector('.gestures')!;
    box.querySelector('.done')!.addEventListener('click', () => this.close());
    box.addEventListener('click', e => { if (e.target === box) this.close(); });
    document.body.appendChild(box);
  }
  open() {
    const m = this.oneFingerMoves();
    this.grid.replaceChildren(...(['turn', 'slide', 'zoom', 'twist'] as Gesture[]).map(g => {
      const tile = document.createElement('div'); tile.className = 'g-tile';
      const w = gestureWords(g, m), t = document.createElement('b'), h = document.createElement('span');
      t.textContent = w.title; h.textContent = w.how;
      tile.append(gestureArt(g, m), t, h);
      return tile;
    }));
    this.box.hidden = false;
  }
  close() { this.box.hidden = true; }
  get shown() { return !this.box.hidden; }
}

/**
 * The ghost hand: a gesture's picture in the middle of the screen for a few seconds, with a line of words, not in the
 * way of touches. Shown when a player seems stuck on the camera (guide.ts: a camera step with no looking for a while;
 * main.ts: free play with no looking after building a while).
 */
export class GhostHand {
  private el: HTMLElement;
  private timer = 0;
  constructor(private oneFingerMoves: () => boolean) {
    const el = this.el = document.createElement('div');
    el.className = 'ghost-hand'; el.hidden = true; el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  show(g: Gesture, words?: string, ms = 5200) {
    const m = this.oneFingerMoves(), w = gestureWords(g, m), p = document.createElement('p');
    p.textContent = words ?? `${w.title}: ${w.how.toLowerCase()}`;
    this.el.replaceChildren(gestureArt(g, m), p);
    this.el.hidden = false; this.el.classList.remove('going');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { this.el.classList.add('going'); this.timer = window.setTimeout(() => this.hide(), 400); }, ms);
  }
  hide() { clearTimeout(this.timer); this.el.hidden = true; }
  get shown() { return !this.el.hidden; }
}

/** Once-per-device flags (localStorage), so a hello or hint is not repeated. */
const SEEN = 'marblemoose.seen';
export function seen(what: string): boolean {
  try { return (JSON.parse(localStorage.getItem(SEEN) ?? '[]') as string[]).includes(what); } catch { return false; }
}
export function markSeen(what: string) {
  try { const s = new Set(JSON.parse(localStorage.getItem(SEEN) ?? '[]') as string[]); s.add(what); localStorage.setItem(SEEN, JSON.stringify([...s])); } catch { /* fine without storage */ }
}
