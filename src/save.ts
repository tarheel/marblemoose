import type { WorldName } from './core/constants';
import type { SavedMap } from './core/terrain';

/** What gets stored. `v` lets a later version (or a server) read old saves and convert them. */
/** `colors` runs alongside `ids`: a paint color per piece, or null for the automatic rainbow. Older saves have none. */
/** `map` is the ground it was built on (see terrain.ts); missing means Flat, so older saves load unchanged. */
export interface SavedRun { ids: string[]; colors?: (number | null)[]; world: WorldName; count: number; map?: SavedMap; /** The start's height; missing means 10, as before it could move. */ start?: number }
/**
 * `cid`, `pid` and `bid` are for cloud saves (src/cloud): an id made on this device, the player it was
 * saved for, and the server's id for it once uploaded. Slots saved with no player signed in have none.
 */
export interface Slot extends SavedRun { name: string; savedAt: number; cid?: string; pid?: string; bid?: string; shared?: string }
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
  const slot: Slot = { ...run, ids: [...run.ids], colors: [...(run.colors ?? [])], name: 'Run ' + s.next, savedAt: Date.now() };
  s.next++; s.slots.push(slot); write(s);
  return slot;
}
/** Is this run in My runs already, piece for piece, with the same paint, land and start? (How many marbles race does not matter.) */
export function isSaved(run: SavedRun): boolean {
  const same = (r: SavedRun) => JSON.stringify([r.ids, r.ids.map((_, i) => r.colors?.[i] ?? null), r.map?.id ?? 'flat', r.map?.seed ?? 0, r.start ?? 10]);
  const now = same(run);
  return listSlots().some(s => same(s) === now);
}
export function removeSlot(savedAt: number) { const s = read(); s.slots = s.slots.filter(x => x.savedAt !== savedAt); write(s); }
/** Change a saved slot's cloud fields (never its run). */
export function patchSlot(savedAt: number, patch: Pick<Partial<Slot>, 'cid' | 'pid' | 'bid' | 'shared'>) {
  const s = read(); const slot = s.slots.find(x => x.savedAt === savedAt);
  if (slot) { Object.assign(slot, patch); write(s); }
}
