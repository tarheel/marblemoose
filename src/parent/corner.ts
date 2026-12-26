/**
 * The parent corner: one page for grown-ups, behind the multiplication question. What the game keeps,
 * sound, a play timer, the gallery and the account. Opened from the last section of Settings.
 */
import type { SettingsPanel } from '../settingsPanel';
import type { Cloud } from '../cloud';
import { button, el, grownUpGate, makeSheet } from '../cloud/ui';
import { PlayTimer, TIMER_CHOICES } from './timer';
import { parentCornerOn } from './flag';
import './parent.css';

export interface ParentGame {
  panel: SettingsPanel;
  cloud: Cloud | null;
  /** True while marbles are racing: the play timer lets a race finish before it pauses the game. */
  racing(): boolean;
}

const KEY = 'marblemoose.parent';
interface Prefs { hideGallery: boolean }
function readPrefs(): Prefs {
  try { const raw = JSON.parse(localStorage.getItem(KEY) || 'null'); if (raw && typeof raw === 'object') return { hideGallery: !!raw.hideGallery }; } catch { /* blocked storage: defaults */ }
  return { hideGallery: false };
}
function writePrefs(p: Prefs) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* fine */ } }

export function parentCorner(game: ParentGame) {
  // Off unless the address asks for it: then no section, no timer and no gallery switch take effect.
  if (!parentCornerOn()) return;
  const prefs = readPrefs();
  game.cloud?.setGalleryHidden(prefs.hideGallery);
  const timer = new PlayTimer(game.racing);

  const sec = game.panel.section('grownups', 'For grown-ups');
  sec.append(el('p', 'set-note', 'What the game keeps, sound, a play timer, the gallery, and signing in.'));
  sec.append(button('Open the grown-ups page', async () => {
    if (!(await grownUpGate())) return;
    game.panel.close();
    open();
  }));

  function open() {
    const sh = makeSheet('parent', 'For grown-ups', 'wide parent');
    sh.onClose = () => sh.sheet.remove();
    const body = sh.body;
    const h = (t: string) => body.append(el('h3', '', t));
    const p = (t: string) => { const x = el('p', 'note', t); body.append(x); return x; };

    h('What the game keeps');
    p('Nothing leaves this iPad unless a grown-up signs in. Runs and settings are kept in the browser on this device.');
    if (game.cloud) p('After a grown-up signs in, the server keeps: the grown-up\'s email (from Google), each player\'s name made from word lists (no real names, ages, or photos), the runs saved or shared, and each player\'s challenge stars, prize marbles, and lineup. No ads, no tracking, nothing sold.');
    p('The page loads its lettering from Google Fonts, so Google sees that the page was opened, as with most websites.');

    h('Sound');
    p('Music plays quietly all the time. Volumes are in Settings, under Sound and Music.');
    const row = el('div', 'row');
    const music = mirror('music-on', 'Music on', 'Music off');
    row.append(mirror('sound', 'All sound on', 'All sound off', () => music.sync()), music);
    body.append(row);

    h('Play timer');
    p('When time is up, the race in progress finishes, then the game pauses until a grown-up answers the question again. Time counts only while the game is on screen.');
    const choices = el('div', 'choices timer');
    const mark = () => choices.querySelectorAll<HTMLButtonElement>('button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.min! === timer.minutes)));
    for (const m of TIMER_CHOICES) {
      const b = button(m ? `${m} min` : 'Off', () => { timer.set(m); mark(); left.textContent = timer.describe(); }, 'toy choice');
      b.dataset.min = String(m); choices.append(b);
    }
    body.append(choices);
    const left = p(timer.describe());
    mark();

    if (game.cloud) {
      const cloud = game.cloud;
      h('The gallery');
      p('Shared runs can be seen and played by anyone with the game. Other people see only the player\'s word-list name (like BouncyOtter42), the run\'s three-word name, its pieces, and its +1s and plays. There is no chat and nowhere to type, so nobody can send a child a message. Anyone can report a run; reported runs are hidden until checked. Sign-in is by invitation for now.');
      const gal = button(prefs.hideGallery ? 'Gallery hidden' : 'Gallery shown', () => {
        prefs.hideGallery = !prefs.hideGallery; writePrefs(prefs); cloud.setGalleryHidden(prefs.hideGallery);
        gal.textContent = prefs.hideGallery ? 'Gallery hidden' : 'Gallery shown'; gal.setAttribute('aria-pressed', String(!prefs.hideGallery));
      }, 'toy switch');
      gal.setAttribute('aria-pressed', String(!prefs.hideGallery));
      body.append(gal);

      h('Account');
      if (cloud.signedIn()) {
        p('Players, who may share, shared runs, linked devices, signing out, and deleting the account.');
        body.append(button('Players and devices', () => { sh.close(); cloud.manage(); }));
      } else {
        p('Sign in with Google to save runs online and share them. This iPad stays linked, so children never type a password.');
        body.append(button('Sign in', () => { sh.close(); cloud.signIn(); }));
      }
    }

    h('Tip');
    p('In Safari, tap Share, then Add to Home Screen. The game opens full screen, and Safari won\'t clear saved runs after a week without a visit.');
    sh.open();
  }
}

/**
 * A button here that flips the same setting as a switch in the Settings sheet (by its id), so there is one
 * source of truth. It is disabled whenever that switch is (music, while all sound is off).
 */
function mirror(id: string, onText: string, offText: string, after = () => {}): HTMLButtonElement & { sync(): void } {
  const src = () => document.getElementById(id) as HTMLButtonElement | null;
  const b = button('', () => { src()?.click(); sync(); after(); }, 'toy switch') as HTMLButtonElement & { sync(): void };
  const sync = () => {
    const on = src()?.getAttribute('aria-pressed') === 'true';
    b.textContent = on ? onText : offText; b.setAttribute('aria-pressed', String(on)); b.disabled = !!src()?.disabled;
  };
  b.sync = sync; sync();
  return b;
}
