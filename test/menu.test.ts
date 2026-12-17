import { describe, expect, it } from 'vitest';
import { PIECES, CATEGORIES, catOf } from '../src/core/pieces';

// The piece menu's tabs (src/pieceMenu.ts): every piece is under one of them, and none is empty.
describe('piece menu categories', () => {
  const known = new Set(CATEGORIES.map(c => c.id));
  const shown = PIECES.filter(p => p.role !== 'start');

  it('puts every piece under a known tab', () => {
    for (const p of shown) expect(known.has(catOf(p)), p.id).toBe(true);
  });

  it('has no empty tab', () => {
    for (const c of CATEGORIES) expect(shown.some(p => catOf(p) === c.id), c.id).toBe(true);
  });

  it('keeps each line under its own tab', () => {
    for (const p of shown) {
      if (p.role !== 'rail' && p.role !== 'station') continue;
      expect(catOf(p), p.id).toBe(p.line === 'coaster' ? 'coaster' : 'trains');
    }
  });

  it('falls back by role and line for a piece with no category', () => {
    const draw = () => {};
    expect(catOf({ id: 'x', name: 'X', icon: 'top', draw })).toBe('toys');
    expect(catOf({ id: 'x', name: 'X', icon: 'top', role: 'rail', draw })).toBe('trains');
    expect(catOf({ id: 'x', name: 'X', icon: 'top', role: 'rail', line: 'coaster', draw })).toBe('coaster');
  });
});
