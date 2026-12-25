/**
 * Erases everything the game keeps on this device, to see it as a new player does (owner, 2026-12-24; a debug tool).
 * Other pages on the same address (github.io) share the browser's storage, so only the game's own entries go: every key
 * the game saves under begins with PREFIX, and a new one must too (test/freshStart.test.ts reads the source to check).
 */
export const PREFIX = 'marblemoose';

type Keys = Pick<Storage, 'length' | 'key' | 'removeItem'>;

export function eraseSaved(store: Keys) {
  const ours: string[] = [];
  for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k?.startsWith(PREFIX)) ours.push(k); }
  for (const k of ours) store.removeItem(k);
}

/** Erases, then loads the page again: at the plain address a player opens, or at this same one to keep the debug tools. */
function startFresh(keepAddress: boolean) {
  // The page runs on for a moment before it goes, and must not save anything back (the rare creature's clock does, as it plays).
  Storage.prototype.setItem = () => {};
  for (const store of [() => localStorage, () => sessionStorage]) try { eraseSaved(store()); } catch { /* storage blocked: nothing is kept there */ }
  if (keepAddress) location.reload(); else location.replace(location.pathname);
}

/** The button for the debug tools, and the question it asks first (put `ask` below the row the button is in). */
export function freshStartButton(): { button: HTMLButtonElement; ask: HTMLElement } {
  const make = (id: string, text: string, click: () => void) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'toy'; b.id = id; b.textContent = text;
    b.addEventListener('click', click);
    return b;
  };
  const ask = document.createElement('div'); ask.id = 'fresh-ask'; ask.hidden = true;
  const note = document.createElement('p'); note.className = 'set-note';
  note.textContent = 'This erases everything the game has saved on this device: runs, stars, marbles, secrets, and settings. It can\'t be undone. A new player sees no debug tools, gallery, or parent corner, so the first choice opens the game without ?debug.';
  const row = document.createElement('div'); row.className = 'row';
  row.append(
    make('fresh-go', 'Erase, open as a new player', () => startFresh(false)),
    make('fresh-debug', 'Erase, keep debug tools', () => startFresh(true)),
    make('fresh-no', 'Cancel', () => { ask.hidden = true; }),
  );
  ask.append(note, row);
  const button = make('fresh-start', 'Reset to new player', () => { ask.hidden = !ask.hidden; if (!ask.hidden) ask.scrollIntoView({ block: 'nearest' }); });
  return { button, ask };
}
