/** The gallery: shared runs from everyone, newest, most +1s, or a surprise. Browsing needs no sign-in. */
import { Run } from '../core/run';
import { SavedRun } from '../save';
import { gql, player } from './api';
import { drawRun } from './drawing';
import { button, el, makeSheet, Sheet } from './ui';

export interface Shared { id: string; name: string; author: string; plusCount: number; playCount: number; plusedByMe: boolean | null; data: SavedRun; gameVersion: string }
type Sort = 'NEWEST' | 'TOP' | 'RANDOM';

export const FIELDS = 'id name author plusCount playCount plusedByMe data gameVersion';
const LIST = `query($s: GallerySort!, $a: String, $v: ID) { gallery(sort: $s, first: 12, after: $a, viewerProfileId: $v) { next items { ${FIELDS} } } }`;

export class Gallery {
  private sheet: Sheet;
  private grid: HTMLElement;
  private more: HTMLButtonElement;
  private sort: Sort = 'NEWEST';
  private next: string | null = null;
  private tabs: HTMLButtonElement[] = [];

  constructor(private visit: (b: Shared) => void) {
    this.sheet = makeSheet('gallery', 'Gallery', 'gallery');
    const tabs = el('div', 'row sorts');
    for (const [s, label] of [['NEWEST', 'Newest'], ['TOP', 'Most +1s'], ['RANDOM', 'Surprise me']] as [Sort, string][]) {
      const b = button(label, () => void this.show(s)); b.dataset.sort = s;
      this.tabs.push(b); tabs.append(b);
    }
    this.grid = el('div', 'cards');
    this.more = button('More', () => void this.load(false));
    this.sheet.body.append(tabs, this.grid, this.more);
  }

  open() { this.sheet.open(); void this.show(this.sort); }
  close() { this.sheet.close(); }

  private async show(sort: Sort) {
    this.sort = sort; this.next = null;
    this.tabs.forEach(t => t.setAttribute('aria-pressed', String(t.dataset.sort === sort)));
    await this.load(true);
  }

  private async load(fresh: boolean) {
    if (fresh) { this.grid.textContent = ''; this.grid.append(el('p', 'note', 'Loading…')); }
    const d = await gql<{ gallery: { next: string | null; items: Shared[] } }>(LIST, { s: this.sort, a: fresh ? null : this.next, v: player()?.id ?? null });
    if (fresh) this.grid.textContent = '';
    if (!d) { this.grid.append(el('p', 'note', 'Couldn\'t reach the internet. Try again later.')); this.more.hidden = true; return; }
    if (fresh && !d.gallery.items.length) this.grid.append(el('p', 'note', 'Nothing shared yet. Save a run and share it!'));
    for (const b of d.gallery.items) this.grid.append(card(b, () => { this.close(); this.visit(b); }));
    this.next = d.gallery.next;
    this.more.hidden = !this.next;
  }
}

function card(b: Shared, open: () => void): HTMLElement {
  const c = el('button', 'toy card'); c.type = 'button';
  let pic = '';
  try { pic = drawRun(new Run(b.data.ids, b.data.start, b.data.colors ?? [])); } catch { /* a build this game cannot read: no picture */ }
  c.innerHTML = pic;
  c.append(el('b', 'name', b.name), el('span', 'by', b.author), el('span', 'counts', `+${b.plusCount} · ${b.playCount} plays`));
  c.addEventListener('click', open);
  return c;
}
