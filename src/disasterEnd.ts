import { PIECES } from './core/pieces';

/**
 * When a disaster is over (owner, 2026-12-22): a small card that says what it destroyed and offers See replay, Rebuild
 * and Close. And the tape the replay needs: every marble's place and turn while the disaster ran, by the disaster's own
 * clock, so the replay can show them doing it again while the disaster plays out again from the same seed.
 */

<<<<<<< HEAD
/** The pieces destroyed, in words: "Loop, Frog, and 2 Straights" (most common first, then in run order). */
=======
/** The pieces destroyed, in words: "2 Straights, Loop, and Bullfrog" (most common first, then in run order). */
>>>>>>> origin/main
export function destroyedWords(ids: string[], pieces: Iterable<number>): string {
  const count = new Map<string, number>();
  for (const p of [...new Set(pieces)].sort((a, b) => a - b)) {
    const def = PIECES.find(d => d.id === ids[p]);
    if (!def) continue;
    count.set(def.name, (count.get(def.name) ?? 0) + 1);
  }
  const parts = [...count].sort((a, b) => b[1] - a[1]).map(([name, n]) => n === 1 ? name : `${n} ${plural(name)}`);
  if (parts.length < 2) return parts.join('');
  return `${parts.slice(0, -1).join(', ')}${parts.length > 2 ? ',' : ''} and ${parts[parts.length - 1]}`;
}
function plural(name: string): string {
  if (/s$/i.test(name)) return name;
  if (/[^aeiou]y$/i.test(name)) return name.slice(0, -1) + 'ies';
  return name + 's';
}

export interface EndChoices { replay(): void; rebuild(): void }

/** The card. `show` puts it up; any of its buttons takes it down. */
export class DisasterEnd {
  private card: HTMLElement;
  private title: HTMLElement;
  private text: HTMLElement;
  private replayButton: HTMLButtonElement;
  constructor(choices: EndChoices) {
    const c = this.card = document.createElement('div');
    c.className = 'toy disaster-end'; c.id = 'disaster-end'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'Disaster over'); c.hidden = true;
    this.title = document.createElement('h3');
    this.text = document.createElement('p');
    const row = document.createElement('div'); row.className = 'row';
    const button = (label: string, id: string, f: () => void, cls = '') => {
      const b = document.createElement('button'); b.type = 'button'; b.className = `toy ${cls}`.trim(); b.id = id; b.textContent = label;
      b.addEventListener('click', () => { this.hide(); f(); });
      row.appendChild(b); return b;
    };
    this.replayButton = button('See replay', 'disaster-replay', () => choices.replay());
    button('Rebuild', 'disaster-rebuild', () => choices.rebuild(), 'done');
    button('Close', 'disaster-close-end', () => { /* just closes */ });
    c.append(this.title, this.text, row);
    document.body.appendChild(c);
  }
  get shown() { return !this.card.hidden; }
  show(name: string, destroyed: string, canReplay: boolean, creature = false) {
    this.title.textContent = name === 'UFO' ? 'The UFO has flown off' : name === 'Beavers' ? 'The beavers have gone' : `The ${name.toLowerCase()} ${creature ? 'has gone' : 'is over'}`;
    this.text.textContent = destroyed ? `Destroyed: ${destroyed}.` : 'Nothing was destroyed.';
    this.replayButton.hidden = !canReplay;
    this.card.hidden = false;
  }
  hide() { this.card.hidden = true; }
}

type Pose = { racer: number; p: { x: number; y: number; z: number }; q: { x: number; y: number; z: number; w: number } };
type Body = { translation(): { x: number; y: number; z: number }; rotation(): { x: number; y: number; z: number; w: number } };

/**
 * Every marble's place and turn while a disaster ran, a frame per frame drawn, by the disaster's clock. Each marble has
 * its own number on the tape (the same marble keeps it), with its racer for the look of its mesh.
 */
export class DisasterTape {
  private frames: { t: number; m: Float32Array }[] = [];
  private ids = new Map<object, number>();
  private racers: number[] = [];
  /** At most this many seconds (a long disaster's tail is not needed). */
  static MOST = 40;
  clear() { this.frames = []; this.ids.clear(); this.racers = []; }
  get length() { return this.frames.length; }
  get end() { return this.frames.length ? this.frames[this.frames.length - 1].t : 0; }
  record(t: number, marbles: { racer: number; body: Body }[]) {
    if (t > DisasterTape.MOST) return;
    if (this.frames.length && t <= this.frames[this.frames.length - 1].t) return;
    const m = new Float32Array(marbles.length * 8);
    marbles.forEach((x, i) => {
      let id = this.ids.get(x);
      if (id === undefined) { id = this.racers.length; this.ids.set(x, id); this.racers.push(x.racer); }
      const p = x.body.translation(), r = x.body.rotation();
      m.set([id, p.x, p.y, p.z, r.x, r.y, r.z, r.w], i * 8);
    });
    this.frames.push({ t, m });
  }
  /** Each marble on the tape at time `t` (the nearest frame at or before it), keyed by its number on the tape. */
  at(t: number): Map<number, Pose> {
    const out = new Map<number, Pose>(), f = this.frames;
    if (!f.length) return out;
    let lo = 0, hi = f.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (f[mid].t <= t) lo = mid; else hi = mid - 1; }
    const m = f[lo].m;
    for (let j = 0; j < m.length; j += 8) out.set(m[j], { racer: this.racers[m[j]], p: { x: m[j + 1], y: m[j + 2], z: m[j + 3] }, q: { x: m[j + 4], y: m[j + 5], z: m[j + 6], w: m[j + 7] } });
    return out;
  }
}
