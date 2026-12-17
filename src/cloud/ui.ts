/** Small DOM helpers for the cloud screens, in the game's own look (.sheet, .toy, .panel). */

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

/** A button that asks "Sure?" first, like Clear does. */
export function sureButton(label: string, click: () => void): HTMLButtonElement {
  let timer = 0;
  const b = button(label, () => {
    if (!b.classList.contains('ask')) {
      b.classList.add('ask'); b.textContent = 'Sure?';
      timer = window.setTimeout(() => { b.classList.remove('ask'); b.textContent = label; }, 2500);
      return;
    }
    clearTimeout(timer); b.classList.remove('ask'); b.textContent = label;
    click();
  });
  return b;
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
    const input = el('input'); input.type = 'text'; input.inputMode = 'numeric'; input.autocomplete = 'off'; input.setAttribute('aria-label', 'Answer');
    const wrong = el('p', 'note', ''); wrong.hidden = true;
    let done = false;
    const finish = (ok: boolean) => { if (done) return; done = true; s.sheet.remove(); resolve(ok); };
    const check = () => {
      if (Number(input.value.trim()) === a * b) finish(true);
      else { wrong.textContent = 'Not quite.'; wrong.hidden = false; input.value = ''; }
    };
    const go = button('OK', check);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') check(); });
    const row = el('div', 'row'); row.append(input, go);
    s.body.append(q, row, wrong);
    s.onClose = () => finish(false);
    s.open(); input.focus();
  });
}
