/** Small DOM helpers for the cloud screens, in the game's own look (.sheet, .toy, .panel). */
import { ask } from '../ask';

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

export function button(label: string, click: () => void, cls = 'toy'): HTMLButtonElement {
  const b = el('button', cls, label); b.type = 'button';
  b.addEventListener('click', click);
  return b;
}

/** A button that asks in a dialog first (ask.ts): "Delete player?" and so on. */
export function sureButton(label: string, click: () => void, question = `${label}?`): HTMLButtonElement {
  return button(label, async () => { if (await ask(question, label)) click(); });
}

export interface Sheet { sheet: HTMLElement; panel: HTMLElement; body: HTMLElement; title: HTMLElement; open(): void; close(): void; onClose: () => void }

/** A dialog sheet with a heading, a body and a Close button, added to the page hidden. */
export function makeSheet(id: string, title: string, extraClass = ''): Sheet {
  const sheet = el('div', 'sheet'); sheet.id = id; sheet.hidden = true;
  const panel = el('div', `toy panel cloud ${extraClass}`); panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', title);
  const h = el('h2', '', title), body = el('div', 'cloud-body');
  const row = el('div', 'row end');
  const s: Sheet = {
    sheet, panel, body, title: h,
    open() { sheet.hidden = false; },
    close() { sheet.hidden = true; s.onClose(); },
    onClose: () => {},
  };
  row.append(button('Close', () => s.close()));
  panel.append(h, body, row); sheet.append(panel);
  sheet.addEventListener('click', e => { if (e.target === sheet) s.close(); });
  document.body.append(sheet);
  return s;
}

/**
 * The grown-ups gate: a multiplication question. It stops a young child, not an adult (see the design).
 * Resolves true when answered right.
 */
export function grownUpGate(): Promise<boolean> {
  return new Promise(resolve => {
    const a = 6 + Math.floor(Math.random() * 4), b = 6 + Math.floor(Math.random() * 4);
    const s = makeSheet('gate', 'For grown-ups', 'gate');
    const q = el('p', 'question', `What is ${a} × ${b}?`);
    // Number buttons, not a text box: typed text makes the iPad offer "Undo Typing" whenever it is moved afterwards.
    let typed = '';
    const answer = el('output', 'answer'); answer.setAttribute('aria-label', 'Answer');
    const wrong = el('p', 'note', ''); wrong.hidden = true;
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true; document.removeEventListener('keydown', onKey, true); s.sheet.remove(); resolve(ok);
    };
    const show = (t: string) => { typed = t.slice(0, 3); answer.textContent = typed; };
    const digit = (d: string) => { wrong.hidden = true; show(typed + d); };
    const erase = () => show(typed.slice(0, -1));
    const check = () => {
      if (!typed) return;
      if (Number(typed) === a * b) finish(true);
      else { wrong.textContent = 'Not quite.'; wrong.hidden = false; show(''); }
    };
    // A real keyboard still works. Enter means OK, unless Close is focused.
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) digit(e.key);
      else if (e.key === 'Backspace') erase();
      else if (e.key === 'Enter' && (!(document.activeElement instanceof HTMLButtonElement) || pad.contains(document.activeElement))) check();
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    const pad = el('div', 'pad');
    for (const d of ['1', '2', '3', '4', '5', '6', '7', '8', '9']) pad.append(button(d, () => digit(d)));
    const back = button('⌫', erase); back.setAttribute('aria-label', 'Erase');
    pad.append(back, button('0', () => digit('0')), button('OK', check));
    s.body.append(q, answer, wrong, pad);
    s.onClose = () => finish(false);
    document.addEventListener('keydown', onKey, true);
    s.open(); s.panel.tabIndex = -1; s.panel.focus();
  });
}
