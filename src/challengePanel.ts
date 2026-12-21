import * as THREE from 'three';
import type { Run } from './core/run';
import type { Cat } from './core/pieces';
import { CHAPTERS, LEVELS, goalText, missText, isRaceGoal, met, places, price, refuse, spent, stars, unlocked, type Goal, type Level, type Point, type Progress, type RaceResult } from './core/challenge';
import { ChallengeView } from './challenge3d';
import { Guide, botFace, voice, readAloud } from './guide';

/** What challenge mode needs from the game (main.ts gives it these). */
export interface ChallengeGame {
  /** Puts the player's own run aside (unsaved) and lays out the level: its land and `start` (or just the start piece). */
  enter(l: Level, start: { ids: string[]; colors: (number | null)[] } | null): void;
  /** Leaves the level and puts the player's own run back. */
  leave(): void;
  run(): Run;
  racing(): boolean;
  home(): number;
  /** How much the player has turned or moved the camera (pixels) and zoomed it (log), all told. */
  looked(): { around: number; zoom: number };
  /** Takes the marbles off (as Reset does). */
  resetRace(): void;
  tab(): string;
  card(id: string): HTMLElement | undefined;
  tabEl(cat: Cat): HTMLElement | null;
  /** Where a point in the world is on the screen, if in view. */
  toScreen(x: number, y: number, z: number): { x: number; y: number } | null;
  /** Points the camera so the start and these points are all in view. */
  frame(points: THREE.Vector3[]): void;
  say(text: string, hold?: number): void;
  /** Hides scenery (trees, rocks) standing round these spots, so rings, the circle and the level's trees are clear. */
  clearScenery(spots: { x: number; z: number; r: number }[]): void;
  scene: THREE.Scene;
}

const KEY = 'marblemoose.challenge';
function loadProgress(): Progress {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '');
    if (p && typeof p === 'object') return { stars: p.stars ?? {}, runs: p.runs ?? {} };
  } catch { /* nothing saved yet */ }
  return { stars: {}, runs: {} };
}

const ICON: Record<Goal['kind'], string> = { use: '🧩', ring: '💍', circle: '🎯', pieces: '🔢', coins: '🪙', home: '🔵', fast: '⏱️' };
const STAR = (on: boolean) => `<i class="star${on ? ' on' : ''}" aria-hidden="true">★</i>`;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const button = (text: string, cls: string, f: () => void) => { const b = el('button', 'toy ' + cls, text); b.type = 'button'; b.addEventListener('click', f); return b; };
/** A sheet over the game, like Saves and Disasters. */
function sheet(id: string, label: string): { box: HTMLElement; panel: HTMLElement } {
  const box = el('div', 'sheet challenge-sheet'); box.id = id; box.hidden = true;
  const panel = el('div', 'toy panel'); panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', label);
  box.appendChild(panel); document.body.appendChild(box);
  return { box, panel };
}

let current: Challenges | null = null;
/** Opens level `n` (1 is the first level of chapter 1), showing its goal card. For the splash screen's "Show me how". */
export function openChallengeLevel(n: number) { current?.openLevel(LEVELS[n - 1] ?? LEVELS[0]); }

/**
 * Challenge mode: the level map, the goal card shown before a level, the goal bar while building (each goal ticks green
 * when met, the coins left, Hint and Exit), the result card after a race, and Marblebot's guidance in chapter 1. The
 * rules are in core/challenge.ts; the rings and circle are drawn by challenge3d.ts.
 */
export class Challenges {
  /** The level being played, or null in free play. */
  level: Level | null = null;
  private progress = loadProgress();
  private view: ChallengeView;
  readonly guide: Guide;
  private map = sheet('ch-map', 'Challenges');
  private card = sheet('ch-card', 'Level goals');
  private result = sheet('ch-result', 'How you did');
  private bar: HTMLElement;
  private chips: HTMLElement;
  private coins: HTMLElement;
  private tries = 0;
  /** The run last told it misses a goal, so it is said once. */
  private told = '';
  /** The race under way: game time when the gate opened, and the winner's time. */
  private race: { open: number | null; winner: number | null } | null = null;

  constructor(private g: ChallengeGame) {
    current = this;
    this.view = new ChallengeView(g.scene);
    this.guide = new Guide({
      level: () => this.level, state: () => ({ run: g.run(), racing: g.racing(), home: g.home(), looked: g.looked() }), tab: g.tab, card: g.card, tabEl: g.tabEl,
      spot: p => this.spot(p),
    });
    const bar = this.bar = el('div', 'challenge-bar'); bar.hidden = true;
    const title = button('', 'ch-title', () => this.level && this.showCard(this.level)); title.id = 'ch-title';
    this.chips = el('div', 'ch-chips');
    this.coins = el('div', 'toy ch-coins'); this.coins.setAttribute('aria-live', 'polite');
    const hint = button('Hint', 'ch-hint', () => this.hint()); hint.id = 'ch-hint';
    const exit = button('Exit', 'ch-exit', () => this.exit()); exit.id = 'ch-exit';
    bar.append(title, this.coins, hint, exit, this.chips);
    document.body.appendChild(bar);
    // The bar starts just right of the Paint button and its pots (two columns of them on a short screen), whatever
    // their real width, so the two never overlap (owner, 2026-12-20: the Paint button and the level overlapped).
    const toggle = document.getElementById('paint-toggle'), pots = document.getElementById('paints');
    if (toggle && pots && typeof ResizeObserver !== 'undefined') {
      const place = () => {
        let right = toggle.getBoundingClientRect().right;
        for (const p of pots.children) { const r = p.getBoundingClientRect(); if (r.width && r.top < bar.getBoundingClientRect().bottom + 8) right = Math.max(right, r.right); }
        bar.style.left = Math.ceil(right + 24) + 'px';
      };
      const watch = new ResizeObserver(place); watch.observe(toggle); watch.observe(pots); watch.observe(bar);
      window.addEventListener('resize', place);
    }
    for (const s of [this.map, this.card, this.result]) s.box.addEventListener('click', e => { if (e.target === s.box) s.box.hidden = true; });
  }

  /* The level map */
  openMap() {
    const p = this.map.panel;
    p.replaceChildren(el('h2', '', 'Challenges'));
    const total = LEVELS.reduce((n, l) => n + (this.progress.stars[l.id] ?? 0), 0);
    p.appendChild(el('p', 'ch-total', `${total} of ${LEVELS.length * 3} stars`));
    for (const c of CHAPTERS) {
      const sec = el('section', 'ch-chapter');
      sec.append(el('h3', '', `${c.n}. ${c.name}`), el('p', 'ch-blurb', c.blurb));
      const row = el('div', 'ch-levels');
      LEVELS.forEach((l, ix) => {
        if (l.chapter !== c.n) return;
        const open = unlocked(this.progress, ix), got = this.progress.stars[l.id] ?? 0;
        const b = button('', 'ch-level' + (open ? '' : ' locked') + (l === this.level ? ' here' : ''), () => {
          if (!open) { this.g.say('Finish the level before it first.'); return; }
          this.map.box.hidden = true; this.openLevel(l);
        });
        b.innerHTML = `<b>${l.id}</b><span>${l.name}</span><span class="stars">${[0, 1, 2].map(k => STAR(k < got)).join('')}</span>${open ? '' : '<i class="lock" aria-hidden="true"></i>'}`;
        b.setAttribute('aria-disabled', String(!open));
        row.appendChild(b);
      });
      sec.appendChild(row); p.appendChild(sec);
    }
    p.appendChild(el('p', 'ch-soon', 'More chapters are coming: toys, trains, coasters, space and disasters.'));
    const row = el('div', 'row end');
    if (this.level) row.appendChild(button('Back to free play', '', () => { this.map.box.hidden = true; this.exit(); }));
    row.appendChild(button('Close', 'done', () => { this.map.box.hidden = true; }));
    p.appendChild(row);
    this.map.box.hidden = false;
  }

  /** Starts a level: lays it out (with the run last built in it, if any) and shows its goal card. */
  openLevel(l: Level) {
    this.guide.stop();
    this.result.box.hidden = this.map.box.hidden = true;
    const ix = LEVELS.indexOf(l);
    if (!unlocked(this.progress, ix)) { this.openMap(); return; }
    this.level = l; this.tries = 0; this.race = null;
    document.body.classList.add('challenge');
    this.g.enter(l, this.progress.runs[l.id] ?? null);
    const p = places(l);
    this.view.show(p);
    this.g.clearScenery([...p.rings.map(r => ({ x: r.x, z: r.z, r: r.r + 3 })), ...(p.circle ? [{ x: p.circle.x, z: p.circle.z, r: p.circle.r + 3 }] : []), ...p.zones.map(z => ({ x: z.x, z: z.z, r: z.r + 2 }))]);
    this.g.frame([...p.rings.map(r => new THREE.Vector3(r.x, r.y, r.z)), ...(p.circle ? [new THREE.Vector3(p.circle.x, p.circle.y, p.circle.z)] : []), ...p.zones.map(z => new THREE.Vector3(z.x, z.y, z.z))]);
    (this.bar.querySelector('#ch-title') as HTMLElement).textContent = `Level ${l.id}`;
    this.bar.hidden = false;
    this.update();
    this.showCard(l);
  }

  private showCard(l: Level) {
    const p = this.card.panel, first = !this.guide.active && this.g.run().ids.length <= 1;
    p.replaceChildren();
    const head = el('div', 'ch-head');
    head.innerHTML = botFace();
    const words = el('div');
    words.append(el('h2', '', `${l.id}  ${l.name}`), el('p', 'ch-blurb', l.blurb));
    head.appendChild(words); p.appendChild(head);
    const list = (goals: Goal[]) => { const ul = el('ul', 'ch-goals'); for (const g of goals) { const li = el('li'); li.append(el('span', 'icon', ICON[g.kind]), el('span', '', goalText(l, g))); ul.appendChild(li); } return ul; };
    p.append(el('h3', '', 'To pass'), list(l.goals));
    if (l.bonus.length) p.append(el('h3', '', 'For more stars'), list(l.bonus));
    const coins = el('p', 'ch-coinline'); coins.innerHTML = `<span class="icon">🪙</span> You have <b>${l.coins}</b> coins. Each piece shows its price.`;
    p.appendChild(coins);
    const row = el('div', 'row end');
    row.appendChild(button('🔊 Read it to me', '', () => this.read(l)));
    row.appendChild(button(first ? 'Start!' : 'Back to building', 'done', () => {
      this.card.box.hidden = true; voice.stop();
      if (first && l.guide) this.guide.start(l.guide);
    }));
    p.appendChild(row);
    this.card.box.hidden = false;
    if (voice.readAloud) this.read(l);                              // the player asked for read-aloud: each card is read out
  }

  private read(l: Level) {
    const words = [`${l.name}.`, l.blurb, 'To pass:', ...l.goals.map(g => goalText(l, g) + '.'), ...(l.bonus.length ? ['For more stars:', ...l.bonus.map(g => goalText(l, g) + '.')] : []), `You have ${l.coins} coins.`];
    readAloud(words);
  }

  private hint() {
    const l = this.level; if (!l) return;
    this.g.say(this.tries >= 1 || !l.guide ? (l.hint ?? 'Look at the goals at the top. Each turns green when it is done.') : 'Try it first! Press GO when your run is done.', 5000);
  }

  /** Leaves the level for free play. */
  exit() {
    if (!this.level) return;
    this.guide.stop();
    this.level = null; this.race = null;
    this.bar.hidden = true; this.result.box.hidden = this.card.box.hidden = true;
    this.view.show(null);
    document.body.classList.remove('challenge');
    this.g.leave();
  }

  /** The run changed: tick goals, show coins left, keep the level's run for next time. */
  update() {
    const l = this.level; if (!l) return;
    const run = this.g.run(), p = places(l);
    this.chips.replaceChildren(...[...l.goals.map(g => [g, false] as const), ...l.bonus.map(g => [g, true] as const)].map(([g, bonus]) => {
      const done = !isRaceGoal(g) && met(l, g, run, null);
      const c = el('span', 'toy ch-chip' + (done ? ' met' : '') + (bonus ? ' bonus' : ''));
      c.append(el('span', 'icon', done ? '✅' : bonus ? '⭐' : ICON[g.kind]), el('span', '', goalText(l, g)));
      return c;
    }));
    const left = l.coins - spent(run.ids);
    this.coins.innerHTML = `<span class="icon">🪙</span><b>${left}</b> left`;
    this.coins.classList.toggle('broke', left <= 0);
    const rings = p.rings.map((_, k) => met(l, { kind: 'ring', ring: k }, run, null));
    const inCircle = met(l, { kind: 'circle' }, run, null);
    this.view.setMet(rings, inCircle, run.ended && !!p.circle && !inCircle);
    // A finished run that misses a goal: Marblebot says so at once (in a guided level its own step does).
    const miss = missText(l, run), key = run.ids.join(' ');
    if (miss && key !== this.told && !this.guide.active) this.guide.start([{ say: '', until: { goals: true } }], true);
    this.told = miss ? key : '';
    this.progress.runs[l.id] = { ids: run.ids.slice(), colors: run.colors.slice() };
    this.save();
  }

  /** Why a run with a piece added (or swapped) is not allowed in this level, as a strip tag and a sentence. */
  refusal(next: Run, before: readonly string[]): { tag: string; say: string } | null {
    if (!this.level) return null;
    const r = refuse(this.level, next, before);
    if (r === 'coins') return { tag: 'coins', say: 'Not enough coins. Delete a piece to get coins back.' };
    if (r === 'keep') return { tag: 'tree', say: 'The tree is in the way. Try a turn.' };
    return null;
  }
  /** The level's price for a piece, for its card. */
  price(id: string) { return price(id); }
  allowed(): Set<string> | null { return this.level ? new Set(this.level.pieces) : null; }

  /* The race */
  /** GO was pressed. False (with a word to the player) if the level wants something first. */
  go(): boolean {
    if (!this.level) return true;
    if (!this.g.run().ended) { this.g.say('Add a Finish first.'); return false; }
    if (this.g.racing()) { this.g.say('Wait for this race to finish.'); return false; }
    this.race = { open: null, winner: null };
    return true;
  }
  /** The marbles were taken off before the race ended (Reset, or a change in the middle): nothing to judge. */
  cancelRace() { this.race = null; }
  gateOpened(clock: number) { if (this.race && this.race.open === null) this.race.open = clock; }
  firstHome(clock: number) { if (this.race && this.race.winner === null) this.race.winner = clock - (this.race.open ?? clock); }
  /** Every marble is home or out: judge the race. */
  raceOver(home: number) {
    const l = this.level, race = this.race;
    if (!l || !race) return;
    this.race = null; this.tries++;
    const run = this.g.run(), r: RaceResult = { home, winner: race.winner };
    const got = stars(l, run, r), best = Math.max(got, this.progress.stars[l.id] ?? 0);
    this.progress.stars[l.id] = best; this.save();
    this.showResult(l, run, r, got);
  }

  private showResult(l: Level, run: Run, r: RaceResult, got: number) {
    const p = this.result.panel;
    p.replaceChildren();
    const head = el('div', 'ch-head');
    head.innerHTML = botFace();
    const words = el('div');
    const title = got === 3 ? 'Amazing!' : got ? 'You did it!' : 'So close!', blurb = got ? `Level ${l.id} passed.` : 'Change your run and try again.';
    words.append(el('h2', '', title), el('p', 'ch-blurb', blurb));
    head.appendChild(words); p.appendChild(head);
    const starRow = el('div', 'ch-bigstars');
    starRow.innerHTML = [0, 1, 2].map(k => `<i class="star${k < got ? ' on' : ''}" style="animation-delay:${0.25 + k * 0.35}s">★</i>`).join('');
    p.appendChild(starRow);
    const ul = el('ul', 'ch-goals');
    for (const [g, bonus] of [...l.goals.map(g => [g, false] as const), ...l.bonus.map(g => [g, true] as const)]) {
      const ok = met(l, g, run, r), li = el('li', ok ? 'met' : 'missed');
      let extra = '';
      if (g.kind === 'home') extra = ` (${r.home} made it)`;
      if (g.kind === 'fast' && r.winner !== null) extra = ` (${r.winner.toFixed(1)} s)`;
      li.append(el('span', 'icon', ok ? '✅' : '❌'), el('span', '', goalText(l, g) + extra + (bonus ? '  ⭐' : '')));
      ul.appendChild(li);
    }
    p.appendChild(ul);
    const row = el('div', 'row end'), ix = LEVELS.indexOf(l), next = LEVELS[ix + 1];
    const said = [title, blurb, ...[...l.goals, ...l.bonus].map(g => goalText(l, g) + (met(l, g, run, r) ? '. Done.' : '. Not yet.'))];
    row.appendChild(button('🔊 Read it to me', '', () => readAloud(said)));
    row.appendChild(button('Levels', '', () => { this.result.box.hidden = true; this.openMap(); }));
    row.appendChild(button(got ? 'Keep building' : 'Try again', '', () => { this.result.box.hidden = true; this.g.resetRace(); }));
    if (got && next) row.appendChild(button('Next level', 'done', () => { this.result.box.hidden = true; this.openLevel(next); }));
    p.appendChild(row);
    this.result.box.hidden = false;
    if (voice.readAloud) readAloud(said);
  }

  /** Each frame: the rings' glow and the circle's bobbing arrow. */
  frameTick(dt: number) { if (this.level) this.view.update(dt); }

  private spot(pt: Point): { x: number; y: number } | null {
    const l = this.level; if (!l) return null;
    const p = places(l);
    if ('ring' in pt) { const r = p.rings[pt.ring]; return r ? this.g.toScreen(r.x, r.y + r.r + 0.3, r.z) : null; }
    if ('circle' in pt) return p.circle ? this.g.toScreen(p.circle.x, p.circle.y + 0.5, p.circle.z) : null;
    if ('zone' in pt) { const z = p.zones[pt.zone]; return z ? this.g.toScreen(z.x, z.y + 4, z.z) : null; }
    if ('piece' in pt) {
      const lines = this.g.run().centerOf(pt.piece), line = lines[0]; if (!line?.length) return null;
      const k = Math.floor(line.length / 6) * 3;
      return this.g.toScreen(line[k], line[k + 1] + 0.4, line[k + 2]);
    }
    return null;
  }

  private save() { try { localStorage.setItem(KEY, JSON.stringify(this.progress)); } catch { /* storage full or blocked: progress lasts the visit */ } }
}
