import * as THREE from 'three';
import { Run } from './core/run';
import type { Cat } from './core/pieces';
import { CHAPTERS, LEVELS, LeadCount, ghostHint, ghostWords, GHOST_TIP, nearMiss, tipText, styled, goalText, missText, isRaceGoal, met, places, price, refuse, spent, stars, unlocked, type Goal, type Level, type Point, type Progress, type RaceResult, type Look } from './core/challenge';
import { ChallengeView } from './challenge3d';
import { Guide, botFace, voice, readAloud } from './guide';
import { LANDS, planetSvg } from './planetMap';
import { seen, markSeen } from './onboard';
import { earnedPrizes, prizes, prizeSpec, progressChanged } from './core/marbles';
import { unlock } from './unlocks';
import { ballFor } from './marbleBall';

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
  looked(): { around: number; zoom: number; slide: number };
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
  /** Shows the ghost hand for a camera gesture (onboard.ts), when a camera step has waited a while. */
  ghost(look: Look): void;
  /** Puts a prize just won (a design, color or material id) on the player's racer and makes that racer theirs. */
  raceWith(id: string): void;
}

const KEY = 'marblemoose.challenge';
function loadProgress(): Progress {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '');
    if (p && typeof p === 'object') return { stars: p.stars ?? {}, runs: p.runs ?? {} };
  } catch { /* nothing saved yet */ }
  return { stars: {}, runs: {} };
}

const ICON: Record<Goal['kind'], string> = { use: '🧩', ring: '💍', circle: '🎯', pieces: '🔢', coins: '🪙', home: '🔵', fast: '⏱️', lead: '🔀', slow: '🐢' };
/** A goal's chip on the level's bar: its icon and a few characters; tapping it says the whole goal. One row fits. */
function shortText(l: Level, g: Goal): string {
  switch (g.kind) {
    case 'use': return g.n && g.n > 1 ? '×' + g.n : '';
    case 'ring': return (l.rings?.length ?? 0) > 1 ? String(g.ring + 1) : '';
    case 'circle': return '';
    case 'pieces': case 'coins': return '≤' + g.max;
    case 'home': return String(g.n);
    case 'fast': return g.secs + 's';
    case 'lead': return '×' + g.n;
    case 'slow': return g.secs + 's+';
  }
}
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
  /** Races in this level that passed nothing: after two, Hint shows a ghost piece (ghostHint). */
  private fails = 0;
  /** Lead changes in the race under way (the style star's lead goals). */
  private leads = new LeadCount();
  /** The run last told it misses a goal, so it is said once. */
  private told = '';
  /** The race under way: game time when the gate opened, and the winner's time. */
  private race: { open: number | null; winner: number | null } | null = null;

  constructor(private g: ChallengeGame) {
    current = this;
    // Prizes already earned before prizes existed (or on another visit) are given quietly.
    for (const id of earnedPrizes(this.progress.stars, LEVELS)) unlock(id);
    this.view = new ChallengeView(g.scene);
    this.guide = new Guide({
      level: () => this.level, state: () => ({ run: g.run(), racing: g.racing(), home: g.home(), looked: g.looked() }), tab: g.tab, card: g.card, tabEl: g.tabEl,
      spot: p => this.spot(p), ghost: g.ghost,
    });
    const bar = this.bar = el('div', 'challenge-bar'); bar.hidden = true;
    const title = button('', 'ch-title', () => this.level && this.showCard(this.level)); title.id = 'ch-title';
    this.chips = el('div', 'ch-chips');
    this.coins = el('div', 'toy ch-coins'); this.coins.setAttribute('aria-live', 'polite');
    const hint = button('Hint', 'ch-hint', () => this.hint()); hint.id = 'ch-hint';
    const exit = button('Exit', 'ch-exit', () => this.exit()); exit.id = 'ch-exit';
    bar.append(title, this.coins, this.chips, hint, exit);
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
    if (!this.level) this.guide.stop();               // Marblebot's free-play hello, if it is still going
    const p = this.map.panel;
    p.replaceChildren();
    const total = LEVELS.reduce((n, l) => n + (this.progress.stars[l.id] ?? 0), 0);
    // Marblebot's planet: each chapter's land comes back to life as its levels are passed (planetMap.ts).
    const alive = LANDS.map((_, k) => { const ls = LEVELS.filter(l => l.chapter === k + 1); return ls.length ? ls.filter(l => (this.progress.stars[l.id] ?? 0) > 0).length / ls.length : 0; });
    const fresh = alive.findIndex((t, k) => t >= 1 && !seen('revived-' + (k + 1)));
    if (fresh >= 0) markSeen('revived-' + (fresh + 1));
    const head = el('div', 'ch-planet');
    head.innerHTML = planetSvg(alive, fresh);
    const words = el('div');
    const lands = alive.filter(t => t >= 1).length;
    words.append(el('h2', '', 'Challenges'), el('p', 'ch-blurb', "This is Marblebot's home planet. Pass levels to bring each land back to life!"),
      el('p', 'ch-total', `${lands} of ${LANDS.length} lands alive · ${total} of ${LEVELS.length * 3} stars`));
    if (fresh >= 0) { const msg = `${LANDS[fresh].name} is alive again!`; words.appendChild(el('p', 'ch-fresh', '🎉 ' + msg)); voice.speak(msg); }
    head.appendChild(words); p.appendChild(head);
    for (const c of CHAPTERS) {
      const sec = el('section', 'ch-chapter'), land = LANDS[c.n - 1];
      const h = el('h3', '', `${c.n}. ${c.name}`);
      if (land) { const tag = el('span', 'ch-land', land.name); tag.style.setProperty('--land', land.ground); h.appendChild(tag); }
      sec.append(h, el('p', 'ch-blurb', c.blurb));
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
    this.level = l; this.tries = 0; this.fails = 0; this.race = null; this.view.setGhost(null);
    document.body.classList.add('challenge');
    this.g.enter(l, this.progress.runs[l.id] ?? null);
    const p = places(l);
    this.view.show(p);
    this.g.clearScenery([...p.rings.map(r => ({ x: r.x, z: r.z, r: r.r + 3 })), ...(p.circle ? [{ x: p.circle.x, z: p.circle.z, r: p.circle.r + 3 }] : []), ...p.zones.map(z => ({ x: z.x, z: z.z, r: z.r + 2 }))]);
    this.g.frame([...p.rings.map(r => new THREE.Vector3(r.x, r.y, r.z)), ...(p.circle ? [new THREE.Vector3(p.circle.x, p.circle.y, p.circle.z)] : []), ...p.zones.map(z => new THREE.Vector3(z.x, z.y, z.z))]);
    const title = this.bar.querySelector('#ch-title') as HTMLElement;
    title.textContent = l.id; title.setAttribute('aria-label', `Level ${l.id}: show the goals`);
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
    if (l.style?.length) p.append(el('h3', '', '✨ Style star: do any one'), list(l.style));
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
    const words = [`${l.name}.`, l.blurb, 'To pass:', ...l.goals.map(g => goalText(l, g) + '.'), ...(l.bonus.length ? ['For more stars:', ...l.bonus.map(g => goalText(l, g) + '.')] : []),
      ...(l.style?.length ? ['Style star. Do any one:', ...l.style.map(g => goalText(l, g) + '.')] : []), `You have ${l.coins} coins.`];
    readAloud(words);
  }

  private hint() {
    const l = this.level; if (!l) return;
    // After two races that passed nothing, a ghost piece where a piece should go. If one change fixes the run (the
    // near-miss tip Marblebot gives), the ghost shows that change; otherwise the next piece of the level's own solution.
    const run = this.g.run(), m = this.fails >= 2 ? nearMiss(l, run) : null;
    let ghost: { run: Run; at: number; id: string; words: string } | null = null;
    if (m && m.how !== 'delete') {
      const ids = m.how === 'swap' ? [...run.ids.slice(0, m.at), m.id!, ...run.ids.slice(m.at + 1)] : [...run.ids.slice(0, m.at + 1), m.id!, ...run.ids.slice(m.at + 1)];
      ghost = { run: new Run(ids, run.startHeight, [], run.terrain), at: m.how === 'swap' ? m.at : m.at + 1, id: m.id!, words: `${tipText(m)} ${GHOST_TIP}` };
    } else if (this.fails >= 2 && !m) {
      const gh = ghostHint(l, run);
      if (gh) ghost = { run: gh.ghost, at: gh.at, id: gh.id, words: ghostWords(gh.id, gh.wrong !== null) };
    }
    if (ghost) {
      const lines = ghost.run.centerOf(ghost.at);
      this.view.setGhost(lines);
      this.ghostKey = run.ids.join(' ');
      const pts: THREE.Vector3[] = [];
      for (const line of lines) for (let k = 0; k + 2 < line.length; k += 9) pts.push(new THREE.Vector3(line[k], line[k + 1], line[k + 2]));
      if (pts.length) this.g.frame(pts);
      this.g.say(ghost.words, 7000);
      const c = this.g.card(ghost.id); c?.classList.add('hinted'); setTimeout(() => c?.classList.remove('hinted'), 6000);
      return;
    }
    this.g.say(this.tries >= 1 || !l.guide ? (l.hint ?? 'Look at the goals at the top. Each turns green when it is done.') : 'Try it first! Press GO when your run is done.', 5000);
  }
  /** The run the ghost piece was shown for: it goes once the run changes. */
  private ghostKey = '';

  /** Leaves the level for free play. */
  exit() {
    if (!this.level) return;
    this.guide.stop();
    this.level = null; this.race = null; this.view.setGhost(null);
    this.bar.hidden = true; this.result.box.hidden = this.card.box.hidden = true;
    this.view.show(null);
    document.body.classList.remove('challenge');
    this.g.leave();
  }

  /** The run changed: tick goals, show coins left, keep the level's run for next time. */
  update() {
    const l = this.level; if (!l) return;
    const run = this.g.run(), p = places(l);
    // One row of small chips (owner, 2026-12-20: the goals wrapped onto two lines and hid behind Paint): an icon and a
    // number each, the whole goal said when tapped. Bonus goals are yellow, style goals purple.
    const all = [...l.goals.map(g => [g, ''] as const), ...l.bonus.map(g => [g, 'bonus'] as const), ...(l.style ?? []).map(g => [g, 'style'] as const)];
    this.chips.replaceChildren(...all.map(([g, kind], k) => {
      const done = !isRaceGoal(g) && met(l, g, run, null), words = goalText(l, g);
      const c = button('', 'ch-chip' + (done ? ' met' : '') + (kind ? ' ' + kind : ''), () => this.g.say((kind === 'bonus' ? 'For a star: ' : kind === 'style' ? 'Style star: ' : '') + words + (done ? '. Done!' : '.'), 3500));
      if (kind && (k === 0 || all[k - 1][1] !== kind)) c.classList.add('first-' + kind);
      c.setAttribute('aria-label', words + (done ? ', done' : ''));
      // A piece to use shows the piece's own picture from its card on the strip.
      const glyph = g.kind === 'use' && !done ? this.g.card(g.id)?.querySelector('svg')?.cloneNode(true) as SVGElement | undefined : undefined;
      if (glyph) { glyph.classList.add('ch-glyph'); c.append(glyph); } else c.append(el('span', 'icon', done ? '✅' : ICON[g.kind]));
      const t = shortText(l, g); if (t) c.append(el('span', 'ch-short', t));
      if (kind === 'style') c.prepend(el('span', 'ch-tag', '✨'));
      else if (kind === 'bonus') c.prepend(el('span', 'ch-tag', '⭐'));
      return c;
    }));
    if (this.ghostKey && this.ghostKey !== run.ids.join(' ')) { this.ghostKey = ''; this.view.setGhost(null); }
    const left = l.coins - spent(run.ids);
    this.coins.innerHTML = `<span class="icon">🪙</span><b>${left}</b>`;
    this.coins.setAttribute('aria-label', `${left} coins left`);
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
    this.race = { open: null, winner: null }; this.leads = new LeadCount();
    return true;
  }
  /** The marbles were taken off before the race ended (Reset, or a change in the middle): nothing to judge. */
  cancelRace() { this.race = null; }
  /** Each frame of a race: the racer in the lead (or -1), for the style star's lead-change goals. */
  leader(racer: number, dt: number, anyHome: boolean) { if (this.race && this.race.open !== null) this.leads.tick(racer, dt, anyHome); }
  gateOpened(clock: number) { if (this.race && this.race.open === null) this.race.open = clock; }
  firstHome(clock: number) { if (this.race && this.race.winner === null) this.race.winner = clock - (this.race.open ?? clock); }
  /** Every marble is home or out: judge the race. */
  raceOver(home: number) {
    const l = this.level, race = this.race;
    if (!l || !race) return;
    this.race = null; this.tries++;
    const run = this.g.run(), r: RaceResult = { home, winner: race.winner, leads: this.leads.changes };
    const got = stars(l, run, r), best = Math.max(got, this.progress.stars[l.id] ?? 0);
    if (!got) this.fails++;
    this.progress.stars[l.id] = best; this.save();
    const won = earnedPrizes(this.progress.stars, LEVELS).filter(id => unlock(id));
    this.showResult(l, run, r, got, won);
  }

  private showResult(l: Level, run: Run, r: RaceResult, got: number, won: string[] = []) {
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
    for (const [g, kind] of [...l.goals.map(g => [g, ''] as const), ...l.bonus.map(g => [g, 'bonus'] as const), ...(l.style ?? []).map(g => [g, 'style'] as const)]) {
      const ok = met(l, g, run, r), li = el('li', ok ? 'met' : 'missed');
      let extra = '';
      if (g.kind === 'home') extra = ` (${r.home} made it)`;
      if ((g.kind === 'fast' || g.kind === 'slow') && r.winner !== null) extra = ` (${r.winner.toFixed(1)} s)`;
      if (g.kind === 'lead') extra = ` (${r.leads ?? 0} this time)`;
      // A style goal missed is not a failure (any one of them will do): it shows quietly, with no cross.
      li.append(el('span', 'icon', ok ? '✅' : kind === 'style' ? '✨' : '❌'), el('span', '', goalText(l, g) + extra + (kind === 'bonus' ? '  ⭐' : kind === 'style' ? '  (style star)' : '')));
      ul.appendChild(li);
    }
    p.appendChild(ul);
    if (got && got < 3 && l.style?.length && !styled(l, run, r)) p.appendChild(el('p', 'ch-blurb', '✨ One more star for style: ' + l.style.map(g => goalText(l, g).toLowerCase()).join(', or ') + '.'));
    const news = prizes().filter(x => won.includes(x.id));
    for (const x of news) {
      const box = el('div', 'ch-prize'), ball = ballFor(prizeSpec(x.id));
      ball.classList.add('ch-prize-ball');
      const words = el('div');
      words.append(el('strong', '', `New marble: ${x.name}!`), el('span', '', x.what === 'design' ? ' A prize design.' : x.what === 'color' ? ' A prize color.' : ' A prize material.'));
      const go = button('Race with it', 'done', () => { this.g.raceWith(x.id); go.disabled = true; go.textContent = 'Yours!'; });
      box.append(ball, words, go); p.appendChild(box);
    }
    if (!got && this.fails >= 2 && ghostHint(l, run)) p.appendChild(el('p', 'ch-blurb ch-stuck', 'Stuck? Tap Hint and Marblebot will show you a piece.'));
    const row = el('div', 'row end'), ix = LEVELS.indexOf(l), next = LEVELS[ix + 1];
    const said = [title, blurb, ...news.map(x => `New marble: ${x.name}!`), ...[...l.goals, ...l.bonus, ...(l.style ?? [])].map(g => goalText(l, g) + (met(l, g, run, r) ? '. Done.' : '. Not yet.'))];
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

  private save() { try { localStorage.setItem(KEY, JSON.stringify(this.progress)); } catch { /* storage full or blocked: progress lasts the visit */ } progressChanged(); }
  /** Reads the stars again after the account copy brought more from another device (src/cloud/progress.ts). */
  reloadProgress() { this.progress = loadProgress(); for (const id of earnedPrizes(this.progress.stars, LEVELS)) unlock(id); }
}
