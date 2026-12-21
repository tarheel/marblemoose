import { PIECES, CATEGORIES, Cat, catOf } from './core/pieces';

/** The tab each line's pieces are under, and the sentence for a tab that is locked while that line is unfinished. */
const LINE_TAB: Record<'rail' | 'coaster', Cat> = { rail: 'trains', coaster: 'coaster' };
const LOCKED: Record<'rail' | 'coaster', string> = { rail: 'Finish the train first.', coaster: 'Finish the coaster first.' };
/** The Ideas tab: a few pieces that fit now, from every kind (assist.ts ideaPieces). Not a category of its own. */
export type Tab = Cat | 'ideas';
const IDEAS_GLYPH = '<path class="line" d="M20 40c-6-4-9-10-9-16a17 17 0 0 1 34 0c0 6-3 12-9 16v6H20zM21 51h14"/><circle class="dot" cx="28" cy="24" r="5"/>';

/**
 * The piece menu: a row of category tabs over the strip of piece cards. Only the chosen tab's cards show.
 *
 * While a line (a railway or the coaster) is unfinished, its tab is chosen and the others are locked; when the line ends,
 * the tab that was open before it comes back. In Swap and Add after, `choose` limits the cards to the pieces that may go
 * there; tabs with none are dimmed. The caller still decides each card's look (dimmed, tagged): this only says which show.
 */
export class PieceMenu {
  readonly cards = new Map<string, HTMLButtonElement>();
  /** The chosen tab. */
  tab: Tab = 'track';
  private tabs = new Map<Tab, HTMLButtonElement>();
  /** The pieces the Ideas tab shows, or null when it is hidden (on a line, in Swap or Add after, in a level, finished). */
  private ideas: string[] | null = null;
  private counts = new Map<Tab, HTMLElement>();
  private line: 'rail' | 'coaster' | null = null;
  /** The tab open before the line started, and the one open before Swap or Add after. */
  private before: Tab = 'track';
  private adding: Tab = 'track';
  /** In Swap or Add after: the pieces that may go there. Null while adding to the end. */
  private choices: Set<string> | null = null;
  /** In a challenge level: the only pieces on the strip (tabs without any are hidden). Null shows them all. */
  private allow: Set<string> | null = null;
  private cureTimer = 0;

  constructor(private strip: HTMLElement, private bar: HTMLElement, icon: (id: string) => string,
    private o: { pick(id: string, b: HTMLButtonElement): void; say(text: string): void; shake(b: HTMLElement): void; refresh(): void }) {
    bar.setAttribute('role', 'tablist');
    for (const c of [{ id: 'ideas' as Tab, name: 'Ideas', glyph: IDEAS_GLYPH }, ...CATEGORIES]) {
      const t = document.createElement('button');
      t.type = 'button'; t.className = 'tab'; t.dataset.cat = c.id; t.setAttribute('role', 'tab'); t.setAttribute('aria-controls', strip.id);
      t.innerHTML = `<svg viewBox="0 0 56 56" aria-hidden="true">${c.glyph}</svg><span>${c.name}</span><i class="lock" aria-hidden="true"></i>`;
      const n = document.createElement('b'); n.className = 'count'; n.hidden = true; t.appendChild(n);
      t.addEventListener('click', () => this.tap(c.id, t));
      bar.appendChild(t); this.tabs.set(c.id, t); this.counts.set(c.id, n);
    }
    for (const p of PIECES) {
      if (p.role === 'start') continue;
      const b = document.createElement('button');
      b.className = 'piece'; b.type = 'button'; b.dataset.cat = catOf(p); b.dataset.role = p.role ?? '';
      b.innerHTML = `${icon(p.id)}<span>${p.name}</span>`;
      b.addEventListener('click', () => o.pick(p.id, b));
      strip.appendChild(b); this.cards.set(p.id, b);
    }
    this.draw();
  }

  private tap(cat: Tab, t: HTMLElement) {
    if (this.choices) {
      if (!this.has(cat)) { this.o.say('None of these fit there.'); this.o.shake(t); return; }
    } else if (this.line && cat !== LINE_TAB[this.line]) { this.o.say(LOCKED[this.line]); this.o.shake(t); return; }
    if (cat === this.tab) return;
    if (cat === 'ideas' && !this.ideas?.length) { this.o.say('Nothing fits here.'); this.o.shake(t); return; }
    this.tab = cat;
    this.strip.scrollLeft = 0;
    this.o.refresh();
  }

  /** Points at the piece that would cure a refusal (the Air lift for "too low"): opens its tab and makes its card glow
   * for a few seconds. Does nothing on a line, in Swap or Add after, or when a challenge level leaves the piece out. */
  point(id: string): boolean {
    const b = this.cards.get(id);
    if (!b || this.line || this.choices || (this.allow && !this.allow.has(id))) return false;
    const cat = this.tab === 'ideas' && this.ideas?.includes(id) ? 'ideas' : b.dataset.cat as Cat;
    if (cat !== this.tab) { this.tab = cat; this.strip.scrollLeft = 0; this.o.refresh(); }
    b.classList.remove('cure'); void b.offsetWidth; b.classList.add('cure');
    b.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    clearTimeout(this.cureTimer); this.cureTimer = window.setTimeout(() => b.classList.remove('cure'), 3600);
    return true;
  }

  /** Does a tab hold any of the Swap or Add after choices? */
  private has(cat: Tab): boolean { return [...this.choices ?? []].some(id => this.cards.get(id)?.dataset.cat === cat); }

  /** What the Ideas tab shows (null hides it; the Track tab opens instead if it was open). Call before toEnd. */
  setIdeas(ids: string[] | null) {
    this.ideas = ids;
    if (!ids && this.tab === 'ideas') this.tab = 'track';
    if (!ids && this.before === 'ideas') this.before = 'track';
  }

  /** Adding to the end: `line` is the run's unfinished line, if any. Chooses and locks tabs to match. */
  toEnd(line: 'rail' | 'coaster' | null) {
    if (this.choices) { this.choices = null; this.tab = this.adding; }
    if (line !== this.line) {
      if (line) { if (!this.line) this.before = this.tab; this.tab = LINE_TAB[line]; }
      else this.tab = this.before;
      this.line = line;
      this.strip.scrollLeft = 0;
    }
    this.draw();
  }

  /** Swap or Add after: only `ok` may go there. `own` is the chosen piece, whose tab opens first if it holds any. */
  choose(ok: Set<string>, own?: string) {
    const fresh = !this.choices;
    if (fresh) this.adding = this.tab;
    this.choices = ok;
    if (fresh || !this.has(this.tab)) {
      const mine = own ? this.cards.get(own)?.dataset.cat as Cat | undefined : undefined;
      this.tab = mine && this.has(mine) ? mine : CATEGORIES.find(c => this.has(c.id))?.id ?? this.tab;
      this.strip.scrollLeft = 0;
    }
    this.draw();
  }

  /** A challenge level's pieces (null: all of them). Opens the first tab that has any if the open one has none. */
  limit(allow: Set<string> | null) {
    this.allow = allow;
    if (!this.any(this.tab)) this.tab = CATEGORIES.find(c => this.any(c.id))?.id ?? 'track';
    this.strip.scrollLeft = 0;
    this.draw();
  }
  private any(cat: Tab): boolean { if (cat === 'ideas') return !!this.ideas && !this.allow && !this.line && !this.choices; return !this.allow || [...this.allow].some(id => this.cards.get(id)?.dataset.cat === cat); }

  /** Small counts on the tabs in Swap or Add after: how many choices fit, once they are known. Null hides them. */
  setCounts(fit: ((id: string) => boolean | undefined) | null) {
    for (const c of CATEGORIES) {
      const n = this.counts.get(c.id)!;
      if (!fit || !this.choices) { n.hidden = true; continue; }
      let k = 0, known = true;
      for (const id of this.choices) {
        if (this.cards.get(id)?.dataset.cat !== c.id) continue;
        const f = fit(id);
        if (f === undefined) known = false; else if (f) k++;
      }
      n.hidden = !known || !this.has(c.id); n.textContent = String(k);
    }
  }

  /** Is this card in the chosen tab (and, in Swap or Add after, one of the choices)? On a line, its station is not. */
  shows(id: string): boolean {
    const b = this.cards.get(id);
    if (this.tab === 'ideas') return !this.choices && !this.line && !!this.ideas?.includes(id);
    if (!b || b.dataset.cat !== this.tab || (this.allow && !this.allow.has(id))) return false;
    return this.choices ? this.choices.has(id) : !this.line || b.dataset.role === 'rail';
  }

  private draw() {
    this.bar.classList.toggle('choosing', !!this.choices);
    for (const [cat, t] of this.tabs) {
      const locked = !this.choices && !!this.line && cat !== LINE_TAB[this.line], none = !!this.choices && !this.has(cat);
      t.setAttribute('aria-selected', String(cat === this.tab));
      t.hidden = !this.any(cat);
      t.classList.toggle('locked', locked);
      t.classList.toggle('none', none);
      t.setAttribute('aria-disabled', String(locked || none));
      if (!this.choices) this.counts.get(cat)!.hidden = true;
    }
    for (const [id, b] of this.cards) b.hidden = !this.shows(id);
    // On a narrow screen the row scrolls: keep the chosen tab in sight (a line or Swap may have chosen it).
    if (this.bar.scrollWidth > this.bar.clientWidth) this.tabs.get(this.tab)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}
