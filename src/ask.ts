/**
 * A small yes-or-no dialog over everything else, for a step that throws work away.
 * Resolves true only when the player taps the action button; Cancel, Escape and a tap outside all mean no.
 */
export function ask(question: string, yes: string, no = 'Cancel'): Promise<boolean> {
  return new Promise(done => {
    const d = document.createElement('dialog'); d.className = 'toy ask-box';
    const p = document.createElement('p'); p.textContent = question;
    const row = document.createElement('div'); row.className = 'ask-row';
    const nb = document.createElement('button'); nb.type = 'button'; nb.className = 'toy'; nb.textContent = no;
    const yb = document.createElement('button'); yb.type = 'button'; yb.className = 'toy ask-yes'; yb.textContent = yes;
    row.append(nb, yb); d.append(p, row); document.body.appendChild(d);
    const close = (v: boolean) => { d.close(); d.remove(); done(v); };
    nb.addEventListener('click', () => close(false));
    yb.addEventListener('click', () => close(true));
    d.addEventListener('cancel', e => { e.preventDefault(); close(false); });
    d.addEventListener('click', e => { if (e.target === d) close(false); });   // the backdrop
    d.showModal(); nb.focus();
  });
}
