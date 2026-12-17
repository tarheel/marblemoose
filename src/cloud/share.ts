/** Sharing a saved run to the gallery under a three-word name picked from the word lists. */
import { patchSlot, Slot } from '../save';
import { gql, player, wordLists } from './api';
import { pushPending } from './sync';
import { button, el, makeSheet } from './ui';
import { listSlots } from '../save';

const PUBLISH = `mutation($b: ID!, $n: [String!]!) { publishBuild(buildId: $b, name: $n) { error build { id name } } }`;

export async function share(slot: Slot, say: (t: string, hold?: number) => void, after: () => void) {
  const me = player();
  if (!me) { say('Ask a grown-up to pick who is playing.'); return; }
  if (!me.canPublish) { say('Ask a grown-up to turn sharing on.'); return; }
  if (!slot.bid) {
    await pushPending();
    slot = listSlots().find(s => s.savedAt === slot.savedAt) ?? slot;
    if (!slot.bid) { say('Could not reach the internet. Try again later.'); return; }
  }
  const words = await wordLists();
  if (!words) { say('Could not reach the internet. Try again later.'); return; }

  const sh = makeSheet('share', 'Share your run', 'wide');
  sh.onClose = () => sh.sheet.remove();
  sh.body.append(el('p', 'note', 'Pick a name. Everyone can play shared runs and give them a +1.'));
  const cols = [words.buildName1, words.buildName2, words.buildName3];
  const picked = ['', '', ''];
  const shown = el('p', 'big name-preview', '…');
  const go = button('Share', () => void send());
  go.disabled = true;
  const update = () => {
    shown.textContent = picked.map(w => w || '?').join(' ');
    go.disabled = picked.some(w => !w);
    columns.querySelectorAll<HTMLButtonElement>('button').forEach(b => b.setAttribute('aria-pressed', String(picked[+b.dataset.col!] === b.textContent)));
  };
  const columns = el('div', 'word-columns');
  cols.forEach((list, ci) => {
    const col = el('div', 'word-column');
    for (const w of list) {
      const b = button(w, () => { picked[ci] = w; update(); }, 'word');
      b.dataset.col = String(ci); col.append(b);
    }
    columns.append(col);
  });
  const scrollTo = () => columns.querySelectorAll<HTMLElement>('.word-column').forEach((col, ci) => {
    const b = [...col.querySelectorAll<HTMLButtonElement>('button')].find(x => x.textContent === picked[ci]);
    if (b) col.scrollTop = b.offsetTop - col.clientHeight / 2 + b.offsetHeight / 2;
  });
  const dice = button('🎲 Pick for me', async () => {
    const d = await gql<{ buildNameSuggestions: string[][] }>(`{ buildNameSuggestions(count: 1) }`);
    const n = d?.buildNameSuggestions[0];
    if (n) { n.forEach((w, i) => (picked[i] = w)); update(); scrollTo(); }
  });
  const msg = el('p', 'note');
  const row = el('div', 'row'); row.append(dice, go);
  sh.body.append(shown, columns, row, msg);
  sh.open();

  async function send() {
    go.disabled = true; msg.textContent = 'Sharing…';
    const d = await gql<{ publishBuild: { error: string | null; build: { name: string } | null } }>(PUBLISH, { b: slot.bid, n: picked });
    const r = d?.publishBuild;
    if (r?.build) {
      patchSlot(slot.savedAt, { shared: r.build.name });
      sh.close(); say(`Shared as ${r.build.name}!`, 4000); after();
      return;
    }
    go.disabled = false;
    msg.textContent = r?.error === 'NAME_TAKEN' ? 'That name is taken. Change a word, or roll the dice.'
      : r?.error === 'SHARING_OFF' ? 'Ask a grown-up to turn sharing on.'
      : r?.error === 'LIMIT' ? 'That is the most runs one player can share. A grown-up can unshare some.'
      : r?.error === 'RATE_LIMITED' ? 'That is a lot of sharing for one day. Try again tomorrow.'
      : 'That did not work. Try again later.';
  }
}
