/**
 * Prizes the player has won: prize designs, colors and materials (src/core/marbles.ts `prize`). Kept on this device for
 * now; the owner wants them in the account too once sign-in ships (marbles plan, step 4).
 */
import { progressChanged, type Prize } from './core/marbles';

const KEY = 'marblemoose.unlocks';

function read(): Set<string> {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return new Set(Array.isArray(v) ? v.filter(x => typeof x === 'string') : []); } catch { return new Set(); }
}

/** Whether a prize (by its design, color or material id) is won. Anything that is not a prize is always open. */
export function isOpen(id: string, prize: Prize | undefined): boolean { return !prize || read().has(id); }

/** Marks a prize as won. Returns true if it was new. */
export function unlock(id: string): boolean {
  const s = read(); if (s.has(id)) return false;
  s.add(id); try { localStorage.setItem(KEY, JSON.stringify([...s])); } catch { /* not kept */ }
  progressChanged();
  return true;
}

/** How to win a prize, as Marblebot would say it. */
export function howToWin(p: Prize): string {
  if ('chapter' in p) return `Finish chapter ${p.chapter}.`;
  if ('stars' in p) return `Get three stars on every level in chapter ${p.stars}.`;
  if ('starsOn' in p) return `Get three stars on any ${p.starsOn} levels.`;
  return `A secret. Marblebot says: ${p.secret}`;
}

export const isSecret = (p: Prize | undefined) => !!p && 'secret' in p;
