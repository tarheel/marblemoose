/**
 * The live race order: one row per racer, a place number, the racer's color and name. While the race runs the rows
 * follow how far along the run each marble is; a marble home keeps its finishing place, and one that falls out drops
 * to the bottom, faded. Racers home are marked plainly (a green row and a checkered flag), set apart from those still
 * running by a line (owner, 2026-12-21). After the race the final order stays up until the next GO, a Stop or a change to the run.
 */
import { RACERS } from './core/constants';

type Entry = { racer: number; far: number; place: number; out: boolean; flash: number };

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
/** Seconds a row flashes when its racer takes the lead (as long as the .flash animation in style.css). */
const FLASH = 1;
const ORD = (n: number) => n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;

export class RaceBoard {
  private entries = new Map<number, Entry>();
  private rows = new Map<number, HTMLLIElement>();
  private homeCount = 0;
  private drawnKey = '';
  private since = 0;
  /** The racer the player picked (starred in the list), or -1. */
  mine = -1;

  constructor(private box: HTMLElement) {}

  /** Racers that were just let go (the field of a new race, or more joining it). */
  add(racers: number[]) {
    for (const r of racers) {
      if (r < 0 || this.entries.has(r)) continue;
      this.entries.set(r, { racer: r, far: -Infinity, place: 0, out: false, flash: 0 });
      const li = document.createElement('li'), n = document.createElement('b'), dot = document.createElement('i'), name = document.createElement('span');
      dot.style.background = hex(RACERS[r % RACERS.length].color); name.textContent = RACERS[r % RACERS.length].name;
      li.append(n, dot, name);
      this.rows.set(r, li);
    }
    this.drawnKey = ''; this.since = 1; this.box.hidden = this.entries.size === 0;
  }

  /** How far along the run a racer is (bigger is further). */
  progress(racer: number, far: number) { const e = this.entries.get(racer); if (e && !e.place && !e.out) e.far = far; }

  /** A racer got home: it keeps this place. */
  home(racer: number) {
    const e = this.entries.get(racer);
    if (!e || e.place) return;
    e.place = ++this.homeCount; e.out = false; this.since = 1;
  }

  /** The lead changed hands: the new leader's row flashes for a moment (race drama). */
  flash(racer: number) { const e = this.entries.get(racer); if (e) { e.flash = FLASH; this.since = 1; } }

  /** A racer left the race without getting home (fell off, or into water). */
  out(racer: number) { const e = this.entries.get(racer); if (e && !e.place) e.out = true; }

  /** Empty, hidden: before the first race, after Stop, or when the run changes. */
  clear() {
    this.entries.clear(); this.rows.clear(); this.homeCount = 0; this.drawnKey = '';
    this.box.replaceChildren(); this.box.hidden = true;
  }

  get empty() { return this.entries.size === 0; }

  /** Redraws, at most a few times a second (a list jumping every frame is hard to read). */
  draw(dt: number) {
    this.since += dt;
    for (const e of this.entries.values()) if (e.flash > 0) e.flash -= dt;
    if (this.since < 0.25 || !this.entries.size) return;
    this.since = 0;
    const order = [...this.entries.values()].sort((a, b) =>
      (a.place ? 0 : a.out ? 2 : 1) - (b.place ? 0 : b.out ? 2 : 1) || (a.place - b.place) || (b.far - a.far));
    const key = this.mine + ':' + order.map(e => `${e.racer}${e.place ? 'h' : e.out ? 'o' : ''}${e.flash > 0 ? 'f' : ''}`).join(',');
    if (key === this.drawnKey) return;
    this.drawnKey = key;
    order.forEach((e, i) => {
      const li = this.rows.get(e.racer)!;
      // The first row still running, under rows already home, gets the line between them.
      const split = !e.place && i > 0 && !!order[i - 1].place;
      li.className = (e.place ? 'home' + (e.place === 1 ? ' first' : '') : e.out ? 'out' : 'running') + (split ? ' split' : '') + (e.racer === this.mine ? ' mine' : '') + (e.flash > 0 ? ' flash' : '');
      (li.firstChild as HTMLElement).textContent = e.out ? '–' : e.place ? ORD(e.place) : String(i + 1);
    });
    this.box.replaceChildren(...order.map(e => this.rows.get(e.racer)!));
  }
}
