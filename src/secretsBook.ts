import { builtSecrets, SECRET_BY_ID, type SecretLog } from './core/secrets';
import { pieceDef } from './core/pieces';

/**
 * The Secrets book (owner, 2026-12-21): every secret that can happen, a page entry per piece; ones not found yet show as
 * "? ? ?" with a hint, found ones with their name and a line. The book's button appears in the top bar once the first
 * secret is found, so the book is itself a surprise. Also here: the "Secret found!" note and the ride photo card.
 */

const BOOK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4.5h6.5A2.5 2.5 0 0 1 13 7v13a2 2 0 0 0-2-2H4z"/><path d="M20 4.5h-6.5A2.5 2.5 0 0 0 11 7v13a2 2 0 0 1 2-2h7z"/><path d="M15.5 9.5l.7 1.4 1.5.2-1.1 1 .3 1.5-1.4-.7-1.4.7.3-1.5-1.1-1 1.5-.2z" class="star"/></svg>';

export class SecretsBook {
  private button: HTMLButtonElement;
  private sheet: HTMLElement;
  private list: HTMLElement;
  private count: HTMLElement;
  private waiting: string[] = [];
  private note: HTMLElement | null = null;
  private noteTimer = 0;
  private photoCard: HTMLElement | null = null;
  private photoTimer = 0;
  private pending: HTMLCanvasElement | null = null;

  constructor(private log: SecretLog) {
    this.button = document.createElement('button');
    this.button.className = 'toy secrets-open'; this.button.id = 'secrets-open';
    this.button.setAttribute('aria-label', 'Secrets book'); this.button.title = 'Secrets you have found';
    this.button.innerHTML = BOOK_ICON + 'Secrets';
    this.button.hidden = log.count === 0;
    const watch = document.getElementById('watch-open');
    if (watch?.parentElement) watch.parentElement.insertBefore(this.button, watch.nextSibling); else document.body.appendChild(this.button);

    this.sheet = document.createElement('div'); this.sheet.className = 'sheet'; this.sheet.id = 'secrets'; this.sheet.hidden = true;
    const panel = document.createElement('div'); panel.className = 'toy panel secrets-book'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Secrets book');
    const h = document.createElement('h2'); h.textContent = 'Secrets book';
    this.count = document.createElement('p'); this.count.className = 'sb-count';
    this.list = document.createElement('div'); this.list.className = 'sb-list';
    const row = document.createElement('div'); row.className = 'row end';
    const close = document.createElement('button'); close.className = 'toy'; close.textContent = 'Close';
    close.addEventListener('click', () => { this.sheet.hidden = true; });
    row.appendChild(close);
    panel.append(h, this.count, this.list, row); this.sheet.appendChild(panel);
    this.sheet.addEventListener('click', e => { if (e.target === this.sheet) this.sheet.hidden = true; });
    document.body.appendChild(this.sheet);
    this.button.addEventListener('click', () => { this.draw(); this.sheet.hidden = false; });
  }

  /** Lists every secret that can happen, grouped by the piece it belongs to. */
  private draw() {
    const all = builtSecrets(), found = all.filter(s => this.log.has(s.id)).length;
    this.count.textContent = `${found} of ${all.length} found`;
    const groups = new Map<string, typeof all>();
    for (const s of all) { const key = s.pieces[0] ?? ''; groups.set(key, [...(groups.get(key) ?? []), s]); }
    this.list.replaceChildren(...[...groups].map(([piece, list]) => {
      const sec = document.createElement('section');
      const t = document.createElement('h3'); t.textContent = piece ? pieceDef(piece)?.name ?? piece : 'All over';
      sec.appendChild(t);
      for (const s of list) {
        const got = this.log.has(s.id), card = document.createElement('div');
        card.className = 'sb-card' + (got ? ' found' : '');
        const name = document.createElement('b'); name.textContent = got ? s.name : '? ? ?';
        const line = document.createElement('span'); line.textContent = got ? s.line : s.hint;
        card.append(name, line); sec.appendChild(card);
      }
      return sec;
    }));
  }

  /** A secret was found for the first time: the button shows, and a note says so (after the race if one is on). */
  found(id: string, racing: boolean) {
    this.button.hidden = false;
    this.waiting.push(id);
    if (!racing) this.flush();
  }

  /** Shows the notes held back during a race (the race is over). */
  flush() {
    if (!this.waiting.length || this.note) return;
    const id = this.waiting.shift()!, s = SECRET_BY_ID.get(id); if (!s) return;
    const note = document.createElement('div'); note.className = 'toy secret-note'; note.setAttribute('role', 'status');
    const head = document.createElement('b'); head.textContent = 'Secret found!';
    const what = document.createElement('span'); what.textContent = s.name;
    note.append(head, what);
    note.addEventListener('click', () => { this.hideNote(); this.draw(); this.sheet.hidden = false; });
    document.body.appendChild(note); this.note = note;
    this.button.classList.add('sparkle');
    this.noteTimer = window.setTimeout(() => this.hideNote(), 3500);
  }
  private hideNote() {
    clearTimeout(this.noteTimer); this.note?.remove(); this.note = null; this.button.classList.remove('sparkle');
    if (this.waiting.length) window.setTimeout(() => this.flush(), 300);
  }

  /** A ride photo was taken: kept until the race is over, then shown as a print (tap to put it away). */
  photo(shot: HTMLCanvasElement) { this.pending = shot; }
  /** The race is over: show the ride photo, if one was taken. */
  showPhoto() {
    const shot = this.pending; if (!shot) return; this.pending = null;
    this.hidePhoto();
    const card = document.createElement('figure'); card.className = 'toy ride-photo'; card.setAttribute('role', 'status');
    const head = document.createElement('p'); head.className = 'rp-head'; head.textContent = 'Ride photo!';
    shot.className = 'rp-shot';
    card.append(head, shot);
    card.addEventListener('click', () => this.hidePhoto());
    document.body.appendChild(card); this.photoCard = card;
    this.photoTimer = window.setTimeout(() => this.hidePhoto(), 7000);
  }
  private hidePhoto() { clearTimeout(this.photoTimer); this.photoCard?.remove(); this.photoCard = null; }
}
