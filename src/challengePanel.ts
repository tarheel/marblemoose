import * as THREE from 'three';
import { Run } from './core/run';
import { pieceDef, type Cat } from './core/pieces';
import { CHAPTERS, LEVELS, LeadCount, buildDone, levelTitle, styled, goalText, isRaceGoal, met, places, price, refuse, spent, stars, unlocked, type Goal, type Level, type Progress, type RaceResult, type Look } from './core/challenge';
import { hintFor } from './core/hints';
import { TUTORIAL, tutorialSteps, wanted, swapsIn, type Hands } from './core/tutorial';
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
  /** Brings the whole run into view. */
  whole(): void;
  /** Is a piece of the run chosen? */
  selected(): boolean;
  /** Marks pieces red for a while (what a hint is about). */
  warn(pieces: number[]): void;
  /** How the view is moved on this device (the tutorial's words). */
  hands(): Hands;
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
/** Opens the tutorial (the splash screen's "Show me how"). */
export function openTutorial() { current?.openTutorial(); }

/**
 * Challenge mode: the level map, the goal card shown before a level, the bar while building (which level, the coins
 * left, Goal, Hint and Levels), the result card after a race, and the tutorial's practice run (core/tutorial.ts). The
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
  private title: HTMLElement;
  private goal: HTMLButtonElement;
  private coins: HTMLElement;
  /** The run last raced in this level and how it went: a hint takes it into account. */
  private last: { key: string; race: RaceResult } | null = null;
  /** Races in this level that passed nothing: after two, the result card mentions Hint. */
  private fails = 0;
  /** Lead changes in the race under way (the style star's lead goals). */
  private leads = new LeadCount();
  /** The race under way: game time when the gate opened, and the winner's time. */
  private race: { open: number | null; winner: number | null; struck?: boolean } | null = null;

  constructor(private g: ChallengeGame) {
    current = this;
    // Prizes already earned before prizes existed (or on another visit) are given quietly.
    for (const id of earnedPrizes(this.progress.stars, LEVELS)) unlock(id);
    this.view = new ChallengeView(g.scene);
    this.guide = new Guide({
      state: () => ({ run: g.run(), racing: g.racing(), home: g.home(), looked: g.looked(), selected: g.selected() }), tab: g.tab, card: g.card, tabEl: g.tabEl,
      spot: p => this.spot(p), ghost: g.ghost, whole: g.whole,
    });
    const bar = this.bar = el('div', 'challenge-bar'); bar.hidden = true;
    // Which level it is, the coins left, and three buttons (owner, 2026-12-21: a chip for each goal was too busy).
    this.title = el('span', 'toy ch-title'); this.title.id = 'ch-title';
    this.coins = el('div', 'toy ch-coins'); this.coins.setAttribute('aria-live', 'polite');
    this.goal = button('Goal', 'ch-goal', () => this.level && this.showCard(this.level)); this.goal.id = 'ch-goal';
    const hint = button('Hint', 'ch-hint', () => this.hint()); hint.id = 'ch-hint';
    const levels = button('Levels', 'ch-levels-open', () => this.openMap()); levels.id = 'ch-levels';
    const skip = button('Skip tutorial', 'ch-skip', () => this.exit()); skip.id = 'ch-skip';
    bar.append(this.title, this.coins, this.goal, hint, levels, skip);
    document.body.appendChild(bar);
    // The bar stands on the top row just right of the Menu button (and the music note beside it), whatever its real width (Paint, which it once had to
    // keep clear of, moved down beside the piece tabs on 2026-12-21).
    const menu = document.getElementById('sound-toggle') ?? document.getElementById('menu-open');
    if (menu && typeof ResizeObserver !== 'undefined') {
      const place = () => { const r = menu.getBoundingClientRect(); if (r.width) bar.style.left = Math.ceil(r.right + 16) + 'px'; };
      const watch = new ResizeObserver(place); watch.observe(menu);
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
    // Only lands with levels are counted; the rest stay gray on the planet, for chapters still to come.
    const lands = alive.filter(t => t >= 1).length, made = LANDS.filter((_, k) => LEVELS.some(l => l.chapter === k + 1)).length;
    words.append(el('h2', '', 'Challenges'), el('p', 'ch-blurb', "This is Marblebot's home planet. Pass levels to bring each land back to life!"),
      el('p', 'ch-total', `${lands} of ${made} lands alive · ${total} of ${LEVELS.length * 3} stars`));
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
    p.appendChild(el('p', 'ch-soon', 'More lands are coming: toys, trains, coasters, space, and disasters.'));
    const row = el('div', 'row end');
    if (this.level) row.appendChild(button('Back to free play', '', () => { this.map.box.hidden = true; this.exit(); }));
    row.appendChild(button(this.level ? 'Back to the level' : 'Close', 'done', () => { this.map.box.hidden = true; }));
    p.appendChild(row);
    this.map.box.hidden = false;
  }

  /** Starts a level: lays it out (with the run last built in it, if any) and shows its goal card. */
  openLevel(l: Level) {
    this.guide.stop();
    this.result.box.hidden = this.map.box.hidden = true;
    const ix = LEVELS.indexOf(l);
    if (!unlocked(this.progress, ix)) { this.openMap(); return; }
    this.level = l; this.last = null; this.fails = 0; this.race = null; this.view.setGhost(null);
    document.body.classList.add('challenge');
    this.g.enter(l, this.progress.runs[l.id] ?? null);
    const p = places(l);
    this.view.show(p);
    this.g.clearScenery([...p.rings.map(r => ({ x: r.x, z: r.z, r: r.r + 3 })), ...(p.circle ? [{ x: p.circle.x, z: p.circle.z, r: p.circle.r + 3 }] : []), ...p.zones.map(z => ({ x: z.x, z: z.z, r: z.r + 2 }))]);
    this.g.frame([...p.rings.map(r => new THREE.Vector3(r.x, r.y, r.z)), ...(p.circle ? [new THREE.Vector3(p.circle.x, p.circle.y, p.circle.z)] : []), ...p.zones.map(z => new THREE.Vector3(z.x, z.y, z.z))]);
    this.title.textContent = levelTitle(l);
    this.bar.hidden = false;
    this.update();
    this.showCard(l);
  }

  /** The tutorial: Marblebot has the player build, race and look round a practice run, then offers a challenge or free play. */
  openTutorial() {
    if (this.level) this.exit();
    this.guide.stop(); this.map.box.hidden = true;
    this.level = TUTORIAL; this.race = null;
    document.body.classList.add('challenge', 'lesson');
    this.g.enter(TUTORIAL, null);
    this.g.frame([new THREE.Vector3(16, 0, 0)]);
    this.title.textContent = 'Tutorial';
    this.bar.hidden = false;
    markSeen('hello');                                    // it has met Marblebot now
    this.guide.start(tutorialSteps(this.g.hands()), () => this.tutorialDone());
  }
  private tutorialDone() {
    const p = this.card.panel;
    p.replaceChildren();
    const head = el('div', 'ch-head'), words = el('div'), title = 'You know how to build!', blurb = 'Try a challenge, or build a run of your own.';
    head.innerHTML = botFace(true);
    words.append(el('h2', '', title), el('p', 'ch-blurb', blurb));
    head.appendChild(words);
    const row = el('div', 'row end'), leave = () => { this.card.box.hidden = true; this.exit(); };
    row.append(button('Challenges', '', () => { leave(); this.openMap(); }), button('Build my own', 'done', leave));
    p.append(head, row);
    this.card.box.hidden = false;
    voice.speak(title); voice.speak(blurb);
  }

  private showCard(l: Level) {
    const p = this.card.panel, run = this.g.run(), first = run.ids.length <= 1;
    p.replaceChildren();
    const head = el('div', 'ch-head');
    head.innerHTML = botFace(true);
    const words = el('div');
    words.append(el('p', 'ch-where', levelTitle(l)), el('h2', '', l.name), el('p', 'ch-blurb', l.blurb));
    head.appendChild(words); p.appendChild(head);
    const list = (goals: Goal[]) => { const ul = el('ul', 'ch-goals'); for (const g of goals) { const done = !isRaceGoal(g) && met(l, g, run, null), li = el('li', done ? 'met' : ''); li.append(el('span', 'icon', done ? '✅' : ICON[g.kind]), el('span', '', goalText(l, g))); ul.appendChild(li); } return ul; };
    p.append(el('h3', '', 'To pass'), list(l.goals));
    if (l.bonus.length) p.append(el('h3', '', 'For more stars'), list(l.bonus));
    if (l.style?.length) p.append(el('h3', '', '✨ Style star: do any one'), list(l.style));
    const coins = el('p', 'ch-coinline'); coins.innerHTML = `<span class="icon">🪙</span> You have <b>${l.coins}</b> coins. Each piece shows its price.`;
    p.appendChild(coins);
    const row = el('div', 'row end');
    row.appendChild(button('🔊 Read it to me', '', () => this.read(l)));
    row.appendChild(button(first ? 'Start!' : 'Back to building', 'done', () => {
      this.card.box.hidden = true; voice.stop();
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

  /** Only when asked (owner, 2026-12-21): what to do next with the run as it stands (core/hints.ts), a ghost piece where it goes. */
  private hint() {
    const l = this.level; if (!l) return;
    if (this.g.racing()) { this.g.say('Wait for this race to finish.'); return; }
    const run = this.g.run(), key = run.ids.join(' '), h = hintFor(l, run, this.last?.key === key ? this.last.race : null);
    this.g.warn(h.red);
    if (h.ghost) {
      const lines = h.ghost.run.centerOf(h.ghost.at), pts: THREE.Vector3[] = [];
      this.view.setGhost(lines); this.ghostKey = key;
      for (const line of lines) for (let k = 0; k + 2 < line.length; k += 9) pts.push(new THREE.Vector3(line[k], line[k + 1], line[k + 2]));
      if (pts.length) this.g.frame(pts);
      document.querySelectorAll('.piece.hinted').forEach(p => p.classList.remove('hinted'));     // the hint before this one
      const c = this.g.card(h.ghost.id); c?.classList.add('hinted'); setTimeout(() => c?.classList.remove('hinted'), 8000);
    } else this.view.setGhost(null);
    this.g.say(h.parts.join(' '), 8000);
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
    document.body.classList.remove('challenge', 'lesson');
    this.g.leave();
  }

  /** The run changed: tick goals, show coins left, keep the level's run for next time. */
  update() {
    const l = this.level; if (!l || l.lesson) return;
    const run = this.g.run(), p = places(l);
    // Goal turns green once every main goal about the run is met; its card ticks them one by one.
    const ready = buildDone(l, run);
    this.goal.classList.toggle('met', ready); this.goal.textContent = ready ? 'Goal ✓' : 'Goal';
    this.goal.setAttribute('aria-label', ready ? 'Goal, ready to race' : 'Goal');
    if (this.ghostKey && this.ghostKey !== run.ids.join(' ')) { this.ghostKey = ''; this.view.setGhost(null); }
    const left = l.coins - spent(run.ids);
    this.coins.innerHTML = `<span>Coins remaining:</span><b>${left} of ${l.coins}</b>`;
    this.coins.classList.toggle('broke', left <= 0);
    const rings = p.rings.map((_, k) => met(l, { kind: 'ring', ring: k }, run, null));
    const inCircle = met(l, { kind: 'circle' }, run, null);
    this.view.setMet(rings, inCircle, run.ended && !!p.circle && !inCircle);
    this.dropLine(run, p);
    this.progress.runs[l.id] = { ids: run.ids.slice(), colors: run.colors.slice() };
    this.save();
  }

  /**
   * The drop line under the finish, so a slanted camera cannot fool the eye about the circle: from the Finish, or from
   * where a Finish added now would sit (if one fits), straight down to the ground.
   */
  private dropLine(run: Run, p: ReturnType<typeof places>) {
    const c = p.circle;
    if (!c) { this.view.setDrop(null, 0, false); return; }
    let f = run.finish;
    if (!f && run.check('finish').ok) f = new Run([...run.ids, 'finish'], run.startHeight, [], run.terrain).finish;
    if (!f) { this.view.setDrop(null, 0, false); return; }
    this.view.setDrop({ x: f.x, y: f.y, z: f.z }, run.terrain.height(f.x, f.z), Math.hypot(f.x - c.x, f.z - c.z) <= c.r);
  }

  /** The level's circle (its edge), rings and trees as points (x, y, z in a row), for the camera's whole view. */
  framePoints(): number[] {
    const l = this.level; if (!l || l.lesson) return [];
    const p = places(l), out: number[] = [];
    if (p.circle) { const c = p.circle; out.push(c.x - c.r, c.y, c.z - c.r, c.x + c.r, c.y, c.z + c.r); }
    for (const r of p.rings) out.push(r.x, r.y, r.z);
    for (const z of p.zones) out.push(z.x - z.r, z.y, z.z - z.r, z.x + z.r, z.y, z.z + z.r);
    return out;
  }

  /** Why a run with a piece added (or swapped) is not allowed in this level, as a strip tag and a sentence. */
  refusal(next: Run, before: readonly string[]): { tag: string; say: string } | null {
    if (!this.level) return null;
    if (this.level.lesson) {
      // The tutorial's run is built one asked-for piece at a time.
      const want = wanted(before.length), ok = (next.ids.length === before.length + 1 && next.ids[before.length] === want) || swapsIn(before, next.ids);
      return ok ? null : { tag: 'later', say: want ? `Not yet! Tap ${pieceDef(want)?.name ?? want} first.` : 'Not now. You can change everything in your own run.' };
    }
    const r = refuse(this.level, next, before);
    if (r === 'coins') return { tag: 'coins', say: 'Not enough coins. Remove a piece to get coins back.' };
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
  /** The level's disaster, once, when its time in the race comes (core/challenge.ts Level.disaster). */
  due(clock: number) {
    const d = this.level?.disaster, r = this.race;
    if (!d || !r || r.open === null || r.struck || clock - r.open < d.at) return null;
    r.struck = true;
    return d;
  }
  gateOpened(clock: number) { if (this.race && this.race.open === null) this.race.open = clock; }
  firstHome(clock: number) { if (this.race && this.race.winner === null) this.race.winner = clock - (this.race.open ?? clock); }
  /** Every marble is home or out: judge the race. */
  raceOver(home: number) {
    const l = this.level, race = this.race;
    if (!l || !race) return;
    this.race = null;
    if (l.lesson) return;
    const run = this.g.run(), r: RaceResult = { home, winner: race.winner, leads: this.leads.changes };
    this.last = { key: run.ids.join(' '), race: r };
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
    head.innerHTML = botFace(true);
    const words = el('div');
    const title = got === 3 ? 'Amazing!' : got ? 'You did it!' : 'So close!', blurb = got ? `${levelTitle(l)} passed.` : 'Change your run and try again.';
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
    if (!got && this.fails >= 2) p.appendChild(el('p', 'ch-blurb ch-stuck', 'Stuck? Tap Hint and Marblebot will show you a piece.'));
    const row = el('div', 'row end'), ix = LEVELS.indexOf(l), next = LEVELS[ix + 1];
    const said = [title, blurb, ...news.map(x => `New marble: ${x.name}!`), ...[...l.goals, ...l.bonus, ...(l.style ?? [])].map(g => goalText(l, g) + (met(l, g, run, r) ? '. Done.' : '. Not yet.'))];
    // One button (owner, 2026-12-21): on to the next level, or back to this one to try again. A tap outside the card stays here.
    if (!got) row.appendChild(button('Try again', 'done', () => { this.result.box.hidden = true; this.g.resetRace(); }));
    else if (next) row.appendChild(button('Next level', 'done', () => { this.result.box.hidden = true; this.openLevel(next); }));
    else row.appendChild(button('Levels', 'done', () => { this.result.box.hidden = true; this.openMap(); }));
    p.appendChild(row);
    this.result.box.hidden = false;
    if (voice.readAloud) readAloud(said);
  }

  /** Each frame: the rings' glow and the circle's bobbing arrow. */
  frameTick(dt: number) { if (this.level) this.view.update(dt); }

  /** Where a piece of the run is on the screen (Marblebot's hand). */
  private spot(piece: number): { x: number; y: number } | null {
    const line = this.g.run().centerOf(piece)[0]; if (!line?.length) return null;
    const k = Math.floor(line.length / 6) * 3;
    return this.g.toScreen(line[k], line[k + 1] + 0.4, line[k + 2]);
  }

  private save() { try { localStorage.setItem(KEY, JSON.stringify(this.progress)); } catch { /* storage full or blocked: progress lasts the visit */ } progressChanged(); }
  /** Reads the stars again after the account copy brought more from another device (src/cloud/progress.ts). */
  reloadProgress() { this.progress = loadProgress(); for (const id of earnedPrizes(this.progress.stars, LEVELS)) unlock(id); }
}
