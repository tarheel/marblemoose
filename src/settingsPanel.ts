/**
 * The settings sheet: a gear button opens it, Done or a tap outside closes it. It is built from
 * sections, each with a heading, so later settings (disasters, terrain maps, a gallery) can be
 * added with one more `section()` call and a few controls.
 */
export class SettingsPanel {
  private sheet: HTMLElement;
  private body: HTMLElement;
  /** Called after the sheet opens and after it closes. */
  onOpen = () => {};
  onClose = () => {};

  constructor() {
    this.sheet = document.getElementById('settings')!;
    this.body = document.getElementById('settings-body')!;
    document.getElementById('settings-open')!.addEventListener('click', () => this.open());
    document.getElementById('settings-done')!.addEventListener('click', () => this.close());
    this.sheet.addEventListener('click', e => { if (e.target === this.sheet) this.close(); });
    window.addEventListener('keydown', e => { if (e.key === 'Escape' && !this.sheet.hidden) this.close(); });
  }

  get isOpen() { return !this.sheet.hidden; }
  open() { this.sheet.hidden = false; this.onOpen(); }
  close() { this.sheet.hidden = true; this.onClose(); }

  /** A new section with a heading, added after the ones already there. Returns the element to put controls in. */
  section(id: string, title: string): HTMLElement {
    const s = document.createElement('section'); s.className = 'set'; s.dataset.section = id;
    const h = document.createElement('h3'); h.textContent = title; s.appendChild(h);
    this.body.appendChild(s);
    return s;
  }

  /** A row of big buttons, one of which is chosen (`even`: all on one line, in equal shares). Returns a function that marks a different one chosen. */
  choices(parent: HTMLElement, label: string, options: { id: string; label: string }[], current: string, pick: (id: string) => void, even = false) {
    const box = document.createElement('div'); box.className = 'choices' + (even ? ' even' : ''); box.setAttribute('role', 'group'); box.setAttribute('aria-label', label);
    if (even) box.style.setProperty('--cols', String(options.length));
    const mark = (id: string) => box.querySelectorAll<HTMLButtonElement>('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
    for (const o of options) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'toy choice'; b.dataset.id = o.id; b.textContent = o.label;
      b.addEventListener('click', () => { mark(o.id); pick(o.id); });
      box.appendChild(b);
    }
    mark(current); parent.appendChild(box);
    return mark;
  }

  /** A labeled slider from 0 to 1. `change` is called as it moves. */
  slider(parent: HTMLElement, id: string, label: string, value: number, change: (v: number) => void) {
    const row = document.createElement('label'); row.className = 'slide';
    const name = document.createElement('span'); name.textContent = label;
    const input = document.createElement('input'); input.type = 'range'; input.id = id; input.min = '0'; input.max = '100'; input.step = '5';
    input.value = String(Math.round(value * 100));
    input.addEventListener('input', () => change(+input.value / 100));
    row.append(name, input); parent.appendChild(row);
    return input;
  }

  /** A labeled on/off switch. */
  toggle(parent: HTMLElement, id: string, label: string, on: boolean, change: (on: boolean) => void) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'toy switch'; b.id = id; b.textContent = label;
    b.setAttribute('aria-pressed', String(on));
    b.addEventListener('click', () => { const v = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(v)); change(v); });
    parent.appendChild(b);
    return b;
  }
}
