/**
 * Select marbles: the player's lineup and each racer's look (owner chose layout C of the mock, 2026-12-20:
 * https://claude.ai/artifact/XG9MnuZcixL2srX8bGNyPF).
 *
 * On top, the racers in this race, each with a star (yours) and a remove button, then one Add square. Below, the
 * selected racer: a big preview and three rows, Design, Color and Made of. Each row shows only the current pick; tapping
 * it opens all the options, and picking one closes it again. One row is open at a time. Locked prizes show as dark
 * shapes; tapping one says how to win it. Every change is kept at once (no Save button).
 *
 * It opens when GO is pressed in free play (owner, 2026-12-21): Start, the big green button, drops the marbles; Back (or a
 * tap outside) goes back to building.
 */
import './marbles.css';
import { COLORS, DESIGNS, MATERIALS, racerName, setLineup, saveLineup, lineup, winnable, type Prize, type Spec, type DesignGroup } from './core/marbles';
import { LEVELS } from './core/challenge';
import { ballFor } from './marbleBall';
import { isOpen, howToWin, isSecret } from './unlocks';

/** Prizes for chapters not made yet are left out, unless already won. */
const shown = (x: { id: string; prize?: Prize }) => !x.prize || isOpen(x.id, x.prize) || winnable(x.prize, LEVELS);

export type PickerHost = {
  count(): number; setCount(n: number): void;
  mine(): number; setMine(i: number): void;
  /** The lineup changed: redraw the marbles and the pick dots. */
  changed(): void;
  /** Start the race with this lineup. */
  start(): void;
};

const TABS: [DesignGroup, string][] = [['classic', 'Classic'], ['patterns', 'Patterns'], ['faces', 'Faces'], ['animals', 'Animals'], ['silly', 'Silly'], ['prizes', 'Prizes']];
type Row = 'design' | 'color' | 'material' | null;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e;
};
const btn = (cls: string, label: string, on: () => void) => {
  const b = el('button', cls); b.type = 'button'; b.setAttribute('aria-label', label); b.addEventListener('click', on); return b;
};
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke-width="2.5"/></svg>';
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,2 15,9 22,9.5 16.5,14 18.5,21 12,17 5.5,21 7.5,14 2,9.5 9,9"/></svg>';
const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M8 8l8 8M16 8l-8 8"/></svg>';
const CHEV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

export class MarblePicker {
  readonly sheet = el('div', 'sheet mp-sheet');
  private panel = el('div', 'toy panel mp-panel');
  private specs: Spec[] = [];
  private sel = 0;
  private row: Row = null;
  private tab: DesignGroup = 'faces';
  private msg = '';

  constructor(private host: PickerHost) {
    this.sheet.hidden = true;
    this.panel.setAttribute('role', 'dialog'); this.panel.setAttribute('aria-label', 'Select marbles');
    this.sheet.append(this.panel);
    this.sheet.addEventListener('click', e => { if (e.target === this.sheet) this.close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !this.sheet.hidden && !document.querySelector('dialog[open]')) this.close(); });
    document.body.append(this.sheet);
  }

  get isOpen() { return !this.sheet.hidden; }

  /** Opens on racer `i` (yours, if none is given). */
  open(i = this.host.mine()) {
    this.specs = lineup();
    this.sel = Math.max(0, Math.min(i, this.host.count() - 1));
    this.row = null; this.msg = 'Tap Design, Color or Made of to change it.';
    this.sheet.hidden = false;
    this.draw();
  }

  close() { this.sheet.hidden = true; this.row = null; }

  /** Puts the specs in place and tells the game. */
  private commit() {
    this.specs = setLineup(this.specs);
    saveLineup();
    this.host.changed();
  }

  /** Changes the selected racer, unless another racer already looks like that. */
  private change(patch: Partial<Spec>, said?: string) {
    const next = { ...this.specs[this.sel], ...patch }, name = racerName(next);
    const clash = this.specs.findIndex((s, j) => j !== this.sel && j < this.host.count() && racerName(s) === name);
    if (clash >= 0) { this.msg = `${name} is already racing. Pick another color or design.`; this.draw(); return; }
    // A racer further down the lineup (not in this race) with that look swaps places with this one.
    const later = this.specs.findIndex((s, j) => j !== this.sel && racerName(s) === name);
    if (later >= 0) this.specs[later] = { ...this.specs[this.sel] };
    this.specs[this.sel] = next;
    this.row = null; this.msg = said ?? `Now racing: ${name}.`;
    this.commit(); this.draw();
  }

  private add() {
    const n = this.host.count(); if (n >= 10) return;
    this.host.setCount(n + 1); this.sel = n; this.row = null;
    this.msg = `${racerName(this.specs[n])} joins the race. Change it if you like.`;
    this.draw();
  }

  private remove(i: number) {
    const n = this.host.count(); if (n <= 1) return;
    const gone = racerName(this.specs[i]), mine = this.host.mine();
    this.specs.push(this.specs.splice(i, 1)[0]);              // to the end of the lineup, out of this race
    this.commit();
    this.host.setCount(n - 1);
    this.host.setMine(mine === i ? -1 : mine > i ? mine - 1 : mine);
    this.sel = Math.min(this.sel > i ? this.sel - 1 : this.sel, n - 2);
    this.msg = `${gone} sits this race out.`;
    this.draw();
  }

  private surprise() {
    const n = this.host.count(), used = new Set<string>(), out: Spec[] = [];
    const designs = DESIGNS.filter(d => isOpen(d.id, d.prize)), colors = COLORS.filter(c => isOpen(c.id, c.prize)), mats = MATERIALS.filter(m => isOpen(m.id, m.prize));
    const any = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
    for (let t = 0; out.length < n && t < 500; t++) {
      const d = any(designs), s: Spec = { design: d.id, color: any(colors).id, material: Math.random() < 0.6 ? any(['glass', 'steel', 'bubble'] as const) : any(mats).id };
      if (!used.has(racerName(s))) { used.add(racerName(s)); out.push(s); }
    }
    this.specs = [...out, ...this.specs.filter(s => !used.has(racerName(s)))];
    this.row = null; this.msg = 'Surprise! A brand new lineup.';
    this.commit(); this.draw();
  }

  /** Says how to win a locked prize, over the picker. */
  private showLock(kind: string, name: string, how: string, s: Spec, dark: boolean) {
    const d = document.createElement('dialog'); d.className = 'toy mp-lock';
    const ok = btn('toy mp-ok', 'OK', () => { d.close(); d.remove(); }); ok.textContent = 'OK';
    d.append(ballFor(s, dark), el('span', 'mp-kind', kind), el('h3', '', name), el('p', '', how), ok);
    d.addEventListener('cancel', e => { e.preventDefault(); d.close(); d.remove(); });
    d.addEventListener('click', e => { if (e.target === d) { d.close(); d.remove(); } });
    document.body.append(d); d.showModal(); ok.focus();
  }

  private draw() {
    const n = this.host.count(), cur = this.specs[this.sel], curD = DESIGNS.find(d => d.id === cur.design)!, own = curD.own !== undefined;
    const curM = MATERIALS.find(m => m.id === cur.material) ?? MATERIALS[0], mine = this.host.mine();

    const top = el('div', 'mp-top');
    const title = el('h2', '', 'Select marbles');
    const surprise = btn('toy', 'Surprise me', () => this.surprise()); surprise.textContent = 'Surprise me';
    const back = btn('toy', 'Back', () => this.close()); back.textContent = 'Back';
    const start = btn('toy mp-start', 'Start the race', () => { this.close(); this.host.start(); });
    start.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>Start';
    top.append(title, surprise, back, start);

    const tray = el('div', 'mp-tray'); tray.setAttribute('role', 'group'); tray.setAttribute('aria-label', 'Racing today');
    for (let i = 0; i < n; i++) {
      const s = this.specs[i], name = racerName(s), card = el('div', 'mp-slot' + (i === this.sel ? ' on' : ''));
      const pickB = btn('mp-slot-pick', `Change ${name}`, () => { this.sel = i; this.row = null; this.msg = `Changing ${name}.`; this.draw(); });
      pickB.append(ballFor(s), el('span', 'mp-name', name));
      const star = btn('mp-star' + (i === mine ? ' mine' : ''), `${name} is mine`, () => {
        this.host.setMine(i === mine ? -1 : i);
        this.msg = i === mine ? 'No marble is yours now.' : `${name} is yours. The camera will follow it.`; this.draw();
      });
      star.innerHTML = STAR; star.setAttribute('aria-pressed', String(i === mine));
      card.append(pickB, star);
      if (n > 1) { const x = btn('mp-x', `Take ${name} out of the race`, () => this.remove(i)); x.innerHTML = CROSS; card.append(x); }
      tray.append(card);
    }
    if (n < 10) { const a = btn('mp-add', 'Add a marble', () => this.add()); a.append(el('b', '', '+'), el('span', '', 'Add')); tray.append(a); }
    const trayBox = el('div', 'mp-traybox');
    trayBox.append(el('div', 'mp-traylabel', `Racing today: ${n} of 10`), tray);

    const edit = el('div', 'mp-edit');
    const prev = el('div', 'mp-preview');
    prev.append(ballFor(cur), el('div', 'mp-bigname', racerName(cur)));
    if (this.sel === mine) prev.append(el('div', 'mp-yours', 'Yours. The camera follows it.'));
    const rows = el('div', 'mp-rows');

    const rowB = (which: Exclude<Row, null>, label: string, pic: HTMLElement, value: string, sub = '', off = false) => {
      const open = this.row === which;
      const b = btn('mp-row' + (open ? ' open' : '') + (off ? ' off' : ''), `${label}: ${value}`, () => {
        if (off) { this.msg = `${curD.name} only comes in its own colors.`; this.draw(); return; }
        this.row = open ? null : which; this.draw();
      });
      b.setAttribute('aria-expanded', String(open));
      const v = el('span', 'mp-val', value); if (sub) v.append(el('small', '', ' · ' + sub));
      const act = el('span', 'mp-act', off ? '' : open ? 'Close' : 'Change');
      const ch = el('span', 'mp-chev'); ch.innerHTML = off ? '' : CHEV;
      b.append(el('span', 'mp-label', label), pic, v, act, ch);
      return b;
    };

    // Design
    rows.append(rowB('design', 'Design', ballFor({ ...cur, material: 'glass' }), curD.name));
    if (this.row === 'design') {
      const box = el('div', 'mp-options');
      const tabs = el('div', 'mp-tabs');
      for (const [id, name] of TABS) {
        const t = btn('mp-tab' + (id === this.tab ? ' on' : ''), name, () => { this.tab = id; this.draw(); }); t.textContent = name;
        t.setAttribute('aria-pressed', String(id === this.tab)); tabs.append(t);
      }
      const grid = el('div', 'mp-grid');
      for (const d of DESIGNS.filter(x => x.group === this.tab && shown(x))) {
        const locked = !isOpen(d.id, d.prize), secret = locked && isSecret(d.prize), label = secret ? '???' : d.name;
        const look: Spec = { design: d.id, color: own ? (d.pick ?? 'red') : cur.color, material: locked ? 'glass' : cur.material };
        const b = btn('mp-cell' + (d.id === cur.design ? ' on' : ''), label + (locked ? ', locked' : ''), () => {
          if (locked) return this.showLock(secret ? 'Secret prize' : 'Prize marble', label, howToWin(d.prize!), look, true);
          this.change({ design: d.id, color: own && d.pick ? d.pick : cur.color });
        });
        const pic = el('span', 'mp-pic'); pic.append(ballFor(look, locked));
        if (locked) { const l = el('span', 'mp-lockdot'); l.innerHTML = LOCK; pic.append(l); }
        b.append(pic, el('span', 'mp-cellname', label)); grid.append(b);
      }
      box.append(tabs, grid); rows.append(box);
    }

    // Color
    const sw = el('span', 'mp-swatch');
    sw.style.background = own ? 'conic-gradient(#8a5a2b,#ffc93c,#ff4b5c,#2f9e44,#1e90ff,#8a5a2b)' : '#' + (COLORS.find(c => c.id === cur.color)?.hex ?? 0xffffff).toString(16).padStart(6, '0');
    rows.append(rowB('color', 'Color', sw, own ? 'Its own colors' : (COLORS.find(c => c.id === cur.color)?.name ?? ''), '', own));
    if (this.row === 'color') {
      const box = el('div', 'mp-options mp-colors');
      for (const c of COLORS.filter(shown)) {
        const locked = !isOpen(c.id, c.prize), h = '#' + c.hex.toString(16).padStart(6, '0');
        const b = btn('mp-color' + (c.id === cur.color ? ' on' : ''), c.name + (locked ? ', locked' : ''), () => {
          if (locked) return this.showLock('Prize color', c.name, howToWin(c.prize!), { design: 'swirl', color: c.id, material: 'steel' }, false);
          this.change({ color: c.id });
        });
        b.style.background = h; if (locked) b.innerHTML = LOCK;
        box.append(b);
      }
      rows.append(box);
    }

    // Made of
    const hint = (h: string) => h === 'Squishy' ? h.toLowerCase() : h.toLowerCase() + ' weight';
    rows.append(rowB('material', 'Made of', ballFor({ design: 'solid', color: 'white', material: cur.material }), curM.name, hint(curM.hint)));
    if (this.row === 'material') {
      const box = el('div', 'mp-options mp-mats');
      for (const m of MATERIALS.filter(shown)) {
        const locked = !isOpen(m.id, m.prize), secret = locked && isSecret(m.prize), name = secret ? '???' : m.name;
        const look: Spec = { design: 'solid', color: secret ? 'black' : 'white', material: secret ? 'stone' : m.id };
        const b = btn('mp-mat' + (m.id === cur.material ? ' on' : '') + (locked ? ' locked' : ''), name + (locked ? ', locked' : ''), () => {
          if (locked) return this.showLock(secret ? 'Secret material' : 'Prize material', name, howToWin(m.prize!) + (secret ? ' Silly materials still finish the race.' : ''), look, false);
          this.change({ material: m.id }, `${racerName(cur)} is now made of ${m.name.toLowerCase()}.`);
        });
        const words = el('span', 'mp-matwords'); words.append(el('b', '', name), el('small', '', locked ? (secret ? 'Secret' : 'Prize') : m.hint));
        b.append(ballFor(look), words);
        if (locked) { const l = el('span', 'mp-lockdot'); l.innerHTML = LOCK; b.append(l); }
        box.append(b);
      }
      rows.append(box);
    }

    rows.append(el('p', 'mp-msg', this.msg));
    edit.append(prev, rows);
    this.panel.replaceChildren(top, trayBox, edit);
  }
}
