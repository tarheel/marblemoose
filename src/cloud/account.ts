/**
 * Players and grown-ups. A parent signs in once with Google on this device and makes players; after
 * that a child just picks who is playing. Everything a grown-up controls is behind the gate.
 */
import { Player, forget, gql, player, readStore, refreshMe, writeStore } from './api';
import { googleButton } from './google';
import { button, el, grownUpGate, makeSheet, sureButton } from './ui';
import type { SettingsPanel } from '../settingsPanel';
import { parentCornerOn } from '../parent/flag';

const ERR: Record<string, string> = {
  NOT_INVITED: 'This email is not on the invite list yet.',
  SIGN_IN_FAILED: 'Google sign-in did not work. Try again.',
  RATE_LIMITED: 'Too many tries. Wait a while and try again.',
  NAME_TAKEN: 'Someone just took that name. Pick another.',
  LIMIT: 'That is the most players there can be.',
};
const sayErr = (code: string | null | undefined) => (code && ERR[code]) || 'That did not work. Try again later.';

export class Account {
  private section: HTMLElement;
  /** Called when the player changes (or signs in or out), so saves and the gallery can update. */
  onChange = () => {};

  constructor(panel: SettingsPanel, private say: (t: string, hold?: number) => void) {
    this.section = panel.section('players', 'Players');
    this.draw();
    panel.onOpen = (prev => () => { prev(); void refreshMe().then(() => this.draw()); })(panel.onOpen);
  }

  /** The Players section of Settings: who is playing, switch player, and the grown-ups button. */
  draw() {
    const s = this.section, store = readStore();
    s.querySelectorAll(':scope > :not(h3)').forEach(n => n.remove());
    const corner = parentCornerOn();
    if (!store.token) {
      if (corner) { s.append(el('p', 'note', 'A grown-up can sign in under For grown-ups, to save runs online and share them.')); return; }
      s.append(el('p', 'note', 'Grown-ups can sign in to save runs online and share them.'));
      s.append(button('Sign in (grown-ups)', () => void this.signIn()));
      return;
    }
    const me = player();
    s.append(el('p', 'note', me ? `Playing: ${me.username}` : 'Pick who is playing.'));
    const box = el('div', 'choices players');
    for (const p of store.players) {
      const b = button(p.username, () => { writeStore({ playerId: p.id }); this.draw(); this.onChange(); }, 'toy choice');
      b.setAttribute('aria-pressed', String(p.id === store.playerId));
      box.append(b);
    }
    if (store.players.length) s.append(box);
    if (!corner) s.append(button('Grown-ups', () => void this.grownUps()));
  }

  /** Sign-in. The parent corner calls it already past the grown-ups gate. */
  async signIn(skipGate = false) {
    if (!skipGate && !(await grownUpGate())) return;
    const sh = makeSheet('signin', 'Sign in');
    sh.body.append(el('p', 'note', 'Sign in with the grown-up\'s Google account. This iPad stays linked until you sign out, so children never need a password.'));
    const where = el('div', 'gbutton'); sh.body.append(where);
    const msg = el('p', 'note'); sh.body.append(msg);
    sh.onClose = () => sh.sheet.remove();
    sh.open();
    const ok = await googleButton(where, async idToken => {
      msg.textContent = 'Signing in…';
      const d = await gql<{ signInWithGoogle: { error: string | null; token: string | null } }>(
        `mutation($t: String!, $touch: Boolean!) { signInWithGoogle(idToken: $t, touch: $touch) { error token } }`,
        { t: idToken, touch: navigator.maxTouchPoints > 1 });
      const r = d?.signInWithGoogle;
      if (!r?.token) { msg.textContent = sayErr(r?.error); return; }
      writeStore({ token: r.token });
      await refreshMe();
      sh.close();
      this.draw(); this.onChange();
      if (!readStore().players.length) void this.grownUps(true);
    });
    if (!ok) msg.textContent = 'Google sign-in could not load. Check the internet connection.';
  }

  /** The grown-ups screen: players, sharing, shared runs, devices, sign out, delete. */
  async grownUps(skipGate = false) {
    if (!skipGate && !(await grownUpGate())) return;
    await refreshMe();
    if (!readStore().token) { this.draw(); return; }
    const sh = makeSheet('grownups', 'Grown-ups', 'wide');
    sh.onClose = () => { sh.sheet.remove(); this.draw(); this.onChange(); };
    const redraw = async () => {
      const d = await gql<{ me: { email: string; profiles: (Player & { publishedBuilds: { id: string; name: string; plusCount: number; playCount: number }[] })[]; devices: { id: string; kind: string; lastUsedAt: string; thisDevice: boolean }[] } | null }>(
        `{ me { email profiles { id username canPublish publishedBuilds { id name plusCount playCount } } devices { id kind lastUsedAt thisDevice } } }`);
      sh.body.textContent = '';
      if (!d?.me) { sh.body.append(el('p', 'note', 'Could not reach the server. Try again later.')); return; }
      const me = d.me;
      writeStore({ email: me.email, players: me.profiles.map(({ id, username, canPublish }) => ({ id, username, canPublish })) });
      sh.body.append(el('p', 'note', `Signed in as ${me.email}`));

      sh.body.append(el('h3', '', 'Players'));
      if (!me.profiles.length) sh.body.append(el('p', 'note', 'Make a player for each child. Names come from word lists, so nobody types anything.'));
      for (const p of me.profiles) {
        const card = el('div', 'player');
        const head = el('div', 'row');
        head.append(el('b', 'grow', p.username));
        const share = button(p.canPublish ? 'Sharing on' : 'Sharing off', async () => {
          const r = await gql(`mutation($p: ID!, $c: Boolean!) { updateProfile(profileId: $p, canPublish: $c) { error } }`, { p: p.id, c: !p.canPublish });
          if (r) void redraw();
        }, 'toy switch');
        share.setAttribute('aria-pressed', String(p.canPublish));
        head.append(share, sureButton('Delete player', async () => {
          const r = await gql(`mutation($p: ID!) { deleteProfile(profileId: $p) { error } }`, { p: p.id });
          if (r) void redraw();
        }));
        card.append(head);
        for (const b of p.publishedBuilds) {
          const row = el('div', 'row shared');
          row.append(el('span', 'grow', `${b.name} · +${b.plusCount} · ${b.playCount} plays`));
          row.append(button('Unshare', async () => {
            const r = await gql(`mutation($b: ID!) { unpublishBuild(buildId: $b) { error } }`, { b: b.id });
            if (r) void redraw();
          }));
          card.append(row);
        }
        sh.body.append(card);
      }
      if (me.profiles.length < 6) sh.body.append(await this.newPlayer(redraw));

      sh.body.append(el('h3', '', 'Devices'));
      for (const dv of me.devices) {
        const row = el('div', 'row');
        row.append(el('span', 'grow', `${dv.kind}${dv.thisDevice ? ' (this one)' : ''} · last used ${new Date(dv.lastUsedAt).toLocaleDateString()}`));
        if (!dv.thisDevice) row.append(sureButton('Remove', async () => {
          const r = await gql(`mutation($d: ID!) { revokeDevice(deviceId: $d) { error } }`, { d: dv.id });
          if (r) void redraw();
        }));
        sh.body.append(row);
      }
      const end = el('div', 'row');
      end.append(sureButton('Sign out on this iPad', async () => {
        await gql(`mutation { signOutDevice { error } }`);
        forget(); sh.close(); this.say('Signed out.');
      }));
      end.append(sureButton('Delete my account', () => void this.deleteAccount(sh.body)));
      sh.body.append(el('h3', '', 'This device'), end);
    };
    sh.open();
    await redraw();
  }

  /** "New player": a suggested name, a reroll, and Add. */
  private async newPlayer(after: () => void): Promise<HTMLElement> {
    const box = el('div', 'player new');
    box.append(el('h3', '', 'New player'));
    const name = el('b', 'big'), row = el('div', 'row');
    let pool: string[] = [], current = '';
    const next = async () => {
      if (!pool.length) {
        const d = await gql<{ usernameSuggestions: string[] }>(`{ usernameSuggestions(count: 6) }`);
        pool = d?.usernameSuggestions ?? [];
      }
      current = pool.shift() ?? '';
      name.textContent = current || '…';
    };
    const msg = el('p', 'note');
    row.append(name, button('🎲 Another', () => void next()), button('Add', async () => {
      if (!current) return;
      const d = await gql<{ createProfile: { error: string | null; profile: Player | null } }>(
        `mutation($u: String!) { createProfile(username: $u, canPublish: true) { error profile { id username canPublish } } }`, { u: current });
      const r = d?.createProfile;
      if (!r?.profile) { msg.textContent = sayErr(r?.error); if (r?.error === 'NAME_TAKEN') void next(); return; }
      if (!readStore().playerId) writeStore({ playerId: r.profile.id });
      after();
    }));
    box.append(row, msg);
    await next();
    return box;
  }

  private async deleteAccount(where: HTMLElement) {
    where.textContent = '';
    where.append(el('p', 'note', 'To delete this account and everything in it (players, saved and shared runs), sign in with Google once more.'));
    const g = el('div', 'gbutton'), msg = el('p', 'note');
    where.append(g, msg);
    await googleButton(g, async idToken => {
      const d = await gql<{ deleteAccount: { error: string | null } }>(`mutation($t: String!) { deleteAccount(idToken: $t) { error } }`, { t: idToken });
      if (!d || d.deleteAccount.error) { msg.textContent = sayErr(d?.deleteAccount.error); return; }
      forget();
      document.getElementById('grownups')?.remove();
      this.draw(); this.onChange();
      this.say('The account is deleted.');
    });
  }
}
