import type { WorldName } from './core/constants';

/** What gets stored. `v` lets a later version (or a server) read old saves and convert them. */
export interface SavedRun { ids: string[]; world: WorldName; count: number }
export interface Slot extends SavedRun { name: string; savedAt: number }
interface Store { v: 2; current: SavedRun | null; slots: Slot[]; next: number }

const KEY = 'marblemoose.v2';
const MAX_SLOTS = 12;

function read(): Store {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && raw.v === 2 && Array.isArray(raw.slots)) return raw as Store;
  } catch { /* storage may be missing or blocked; the game works without it */ }
  return { v: 2, current: null, slots: [], next: 1 };
}
function write(s: Store) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* same */ } }

export const loadCurrent = () => read().current;
export function saveCurrent(run: SavedRun) { const s = read(); s.current = run; write(s); }
export const listSlots = () => read().slots;
export function addSlot(run: SavedRun): Slot | null {
  const s = read();
  if (s.slots.length >= MAX_SLOTS) return null;
  const slot: Slot = { ...run, ids: [...run.ids], name: 'Run ' + s.next, savedAt: Date.now() };
  s.next++; s.slots.push(slot); write(s);
  return slot;
}
export function removeSlot(savedAt: number) { const s = read(); s.slots = s.slots.filter(x => x.savedAt !== savedAt); write(s); }
