import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { addSlot, isSaved, type SavedRun } from '../src/save';

beforeEach(() => { const m = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }); });
afterEach(() => vi.unstubAllGlobals());

test('a run counts as saved only while it matches a save: pieces, paint, land and start', () => {
  const run: SavedRun = { ids: ['start', 'long', 'finish'], colors: [null, 5, null], world: 'jupiter', count: 5, map: { id: 'hills', seed: 0 }, start: 18 };
  expect(isSaved(run)).toBe(false);
  addSlot(run);
  expect(isSaved({ ...run, count: 9 })).toBe(true);
  expect(isSaved({ ...run, ids: ['start', 'long', 'loop', 'finish'] })).toBe(false);
  expect(isSaved({ ...run, colors: [null, 6, null] })).toBe(false);
  expect(isSaved({ ...run, map: { id: 'hills', seed: 4 } })).toBe(false);
  expect(isSaved({ ...run, start: 20 })).toBe(false);
});
