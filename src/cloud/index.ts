/**
 * The game's online side: players, cloud saves, sharing and the gallery. main.ts calls `startCloud`
 * once and a few hooks from the Saves sheet. With no server configured it returns null and the game
 * is unchanged. Nothing waits on the network at startup, and every call fails quietly.
 */
import { ask } from '../ask';
import type { SettingsPanel } from '../settingsPanel';
import { Slot, SavedRun } from '../save';
import { gql, player, readStore, refreshMe } from './api';
import { Account } from './account';
import { API_URL, GAME_VERSION, onlineOn } from './config';
import { FIELDS, Gallery, Shared } from './gallery';
import { share } from './share';
import { startProgressSync } from './progress';
import { claim, cloudOnly, deleteCloud, forgetSlot, pushPending } from './sync';
import { button, el } from './ui';
import './cloud.css';

/** What the cloud side needs from the game. */
export interface Game {
  /** Load a run into the builder (and keep it as the current run). */
  load(run: SavedRun): void;
  /** Whether the run in the builder may be replaced: asks the player if it is not saved. */
  mayReplace(): Promise<boolean>;
  /** The run in the builder now. */
  current(): SavedRun;
  say(text: string, hold?: number): void;
  panel: SettingsPanel;
  /** Redraw the Saves sheet's list. */
  redrawSaves(): void;
  /** Progress arrived from the player's other devices (src/cloud/progress.ts): read stars and the lineup again. */
  progressIn(what: { stars: boolean; lineup: boolean }): void;
}

export interface Cloud {
  /** A slot was just saved on this device. */
  saved(slot: Slot): void;
  /** A slot was just deleted on this device. */
  removed(slot: Slot): void;
  /** Extra buttons for a slot in the Saves sheet. */
  slotButtons(slot: Slot): HTMLElement[];
  /** Add the chosen player's runs saved on other devices to the Saves sheet's list. */
  addCloudSlots(list: HTMLElement): void;
  /** For the parent corner (already past the grown-ups gate): sign in, or manage players and devices. */
  signedIn(): boolean;
  signIn(): void;
  manage(): void;
  /** Hide or show the Gallery button on this device. */
  setGalleryHidden(hidden: boolean): void;
}

const ASIDE = 'marblemoose.aside';

export function startCloud(game: Game): Cloud | null {
  if (!API_URL || !onlineOn()) return null;
  const account = new Account(game.panel, game.say);
  const visitor = new Visitor(game);
  const gallery = new Gallery(b => visitor.start(b));
  const progress = startProgressSync(what => game.progressIn(what));
  account.onChange = () => { game.redrawSaves(); void pushPending(); progress.now(); };

  // A Gallery button in the My runs sheet, beside Save this run (fewer buttons on the main screen).
  const g = button('Gallery', () => { const saves = document.getElementById('saves'); if (saves) saves.hidden = true; gallery.open(); }); g.id = 'gallery-open';
  document.getElementById('save-now')?.after(g);

  // If the page was closed while visiting someone's run, bring back the player's own.
  visitor.restoreAside();
  // A link to one shared run: ?build=<id>
  const linked = new URLSearchParams(location.search).get('build');
  if (linked) void visitor.openById(linked);
  // Catch up quietly: refresh players, send anything not uploaded yet.
  void refreshMe().then(ok => { if (ok) { account.draw(); void pushPending(); progress.now(); } });
  window.addEventListener('online', () => void pushPending());

  return {
    signedIn: () => !!readStore().token,
    signIn: () => void account.signIn(true),
    manage: () => void account.grownUps(true),
    setGalleryHidden(hidden) { g.hidden = hidden; if (hidden) gallery.close(); },
    saved(slot) { void claim(slot).then(() => game.redrawSaves()); },
    removed(slot) { forgetSlot(slot); },
    slotButtons(slot) {
      const me = player();
      if (!me || !slot.pid || slot.pid !== me.id) return [];
      const b = button(slot.shared ? 'Shared' : 'Share', () => void share(slot, game.say, game.redrawSaves));
      if (slot.shared) b.title = slot.shared;
      return [b];
    },
    addCloudSlots(list) {
      if (!player()) return;
      const token = String(Math.random());
      list.dataset.cloud = token;
      void cloudOnly().then(builds => {
        if (list.dataset.cloud !== token || !builds.length) return;
        list.querySelectorAll('.cloud-slot').forEach(n => n.remove());
        const head = el('li', 'cloud-slot head'); head.append(el('span', 'name', 'Saved on other devices'));
        list.append(head);
        for (const b of builds) {
          const li = el('li', 'cloud-slot');
          const name = el('span', 'name', b.name ?? new Date(b.createdAt).toLocaleDateString());
          name.append(el('small', '', `${b.pieceCount - 1} pieces`));
          const open = button('Open', async () => { if (!(await game.mayReplace())) return; game.load(b.data); document.getElementById('saves')!.hidden = true; });
          const del = button('Delete', async () => {
            if (!(await ask('Delete this saved run?', 'Delete'))) return;
            if (await deleteCloud(b.id)) li.remove();
          });
          li.append(name, open, del); list.append(li);
        }
      });
    },
  };
}

/**
 * Playing someone else's shared run. The player's own run is put aside (also in storage, in case the
 * page closes) and comes back on Back.
 */
class Visitor {
  private bar: HTMLElement;
  private label: HTMLElement;
  private plus: HTMLButtonElement;
  private build: Shared | null = null;
  private played = false;

  constructor(private game: Game) {
    this.bar = el('div', 'toy visitor'); this.bar.hidden = true;
    this.label = el('span', 'grow');
    this.plus = button('+1', () => void this.togglePlus());
    this.bar.append(this.label, this.plus,
      button('Back', () => this.back()));
    document.body.append(this.bar);
    // A play counts at the first race (main.ts tells of each).
    document.addEventListener('race-start', () => {
      if (this.build && !this.played) { this.played = true; void gql(`mutation($b: ID!) { recordPlay(buildId: $b) { error } }`, { b: this.build.id }); }
    });
  }

  async openById(id: string) {
    const d = await gql<{ build: Shared | null }>(`query($id: ID!, $v: ID) { build(id: $id, viewerProfileId: $v) { ${FIELDS} } }`, { id, v: player()?.id ?? null });
    if (d?.build) this.start(d.build);
    else this.game.say('That shared run couldn\'t be found.');
  }

  start(b: Shared) {
    if (!this.build) {
      try { localStorage.setItem(ASIDE, JSON.stringify(this.game.current())); } catch { /* no storage: Back still works this session */ }
      this.aside = this.game.current();
    }
    this.build = b; this.played = false;
    this.game.load(b.data);
    this.label.textContent = `${b.name} by ${b.author}`;
    this.drawPlus();
    this.bar.hidden = false;
    document.body.classList.add('visiting');
    const fit = this.game.current().ids.length, all = b.data.ids.length;
    if (fit < all) this.game.say(b.gameVersion > GAME_VERSION ? 'Reload to get the newest pieces.' : `Made with an older version: ${fit - 1} of ${all - 1} pieces fit.`, 5000);
  }
  private aside: SavedRun | null = null;

  private drawPlus() {
    const b = this.build!;
    this.plus.textContent = `+1 · ${b.plusCount}`;
    this.plus.setAttribute('aria-pressed', String(!!b.plusedByMe));
  }

  private async togglePlus() {
    const b = this.build, me = player();
    if (!b) return;
    if (!me) { this.game.say(readStore().token ? 'Pick who\'s playing in Settings.' : 'Ask a grown-up to sign in first.'); return; }
    const m = b.plusedByMe ? 'removePlusOne' : 'plusOne';
    const d = await gql<Record<string, { error: string | null; build: { plusCount: number; plusedByMe: boolean } | null }>>(
      `mutation($b: ID!, $p: ID!) { ${m}(buildId: $b, profileId: $p) { error build { plusCount plusedByMe } } }`, { b: b.id, p: me.id });
    const r = d?.[m];
    if (r?.build) { b.plusCount = r.build.plusCount; b.plusedByMe = r.build.plusedByMe; this.drawPlus(); }
    else if (r?.error === 'INVALID') this.game.say('That one is from your own family.');
    else this.game.say('That didn\'t work. Try again later.');
  }

  private back() {
    const run = this.aside;
    this.end();
    if (run) this.game.load(run);
  }

  private end() {
    this.build = null; this.aside = null; this.bar.hidden = true;
    document.body.classList.remove('visiting');
    try { localStorage.removeItem(ASIDE); } catch { /* fine */ }
    if (new URLSearchParams(location.search).has('build')) history.replaceState(null, '', location.pathname);
  }

  restoreAside() {
    try {
      const raw = localStorage.getItem(ASIDE);
      if (!raw) return;
      localStorage.removeItem(ASIDE);
      const run = JSON.parse(raw) as SavedRun;
      if (Array.isArray(run.ids) && run.ids.length) this.game.load(run);
    } catch { /* nothing to restore */ }
  }
}

