import { afterEach, describe, expect, test, vi } from 'vitest';
import { apply, local } from '../src/cloud/progress';

function fakeStore(init: Record<string, string>) {
  const box = new Map(Object.entries(init));
  vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); } });
  return box;
}

describe('account copy of progress', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  test('what this device sends, and the merge written back', () => {
    const box = fakeStore({
      'marblemoose.challenge': JSON.stringify({ stars: { '1-1': 3, '1-2': 1 }, runs: { '1-1': { ids: ['start'], colors: [null] } } }),
      'marblemoose.unlocks': JSON.stringify(['earth']),
      'marblemoose.lineup': JSON.stringify([{ design: 'cat', color: 'red', material: 'glass' }]),
      'marblemoose.lineupAt': '100',
    });
    expect(local()).toEqual({ stars: { '1-1': 3, '1-2': 1 }, unlocks: ['earth'], lineup: [{ design: 'cat', color: 'red', material: 'glass' }], lineupAt: 100 });
    // An older lineup from the account is not taken; better stars and new prizes are.
    expect(apply({ stars: { '1-1': 2, '1-2': 3 }, unlocks: ['earth', 'diamond'], lineup: [{ design: 'poop', color: 'red', material: 'mud' }], lineupAt: 50 })).toEqual({ stars: true, lineup: false });
    const ch = JSON.parse(box.get('marblemoose.challenge')!);
    expect(ch.stars).toEqual({ '1-1': 3, '1-2': 3 });
    expect(ch.runs['1-1'].ids).toEqual(['start']);
    expect(JSON.parse(box.get('marblemoose.unlocks')!).sort()).toEqual(['diamond', 'earth']);
    // A newer lineup is.
    expect(apply({ stars: {}, unlocks: [], lineup: [{ design: 'frog', color: 'green', material: 'wood' }], lineupAt: 200 })).toEqual({ stars: false, lineup: true });
    expect(local().lineup![0].design).toBe('frog');
  });

  test('a fresh device sends nothing but an empty record', () => {
    fakeStore({});
    expect(local()).toEqual({ stars: {}, unlocks: [], lineupAt: 0 });
  });
});
