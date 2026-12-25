import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { eraseSaved, PREFIX } from '../src/freshStart';

describe('reset to new player', () => {
  it('erases every entry of the game and no other', () => {
    const m = new Map([['marblemoose.v2', '1'], ['other-site', '2'], ['marblemoose.settings', '3'], ['marblemoose-recovered', '4'], ['zz', '5']]);
    eraseSaved({ get length() { return m.size; }, key: i => [...m.keys()][i] ?? null, removeItem: k => { m.delete(k); } });
    expect([...m.keys()]).toEqual(['other-site', 'zz']);
  });

  it('knows every key the game saves under', () => {
    const files = readdirSync('src', { recursive: true }).filter(f => f.endsWith('.ts'));
    const found: string[] = [];
    for (const f of files) {
      const text = readFileSync(`src/${f}`, 'utf8');
      // What each setItem names: a string, or a constant (KEY, Rare.RECENT) given its value in the same file.
      for (const [, arg] of text.matchAll(/\.setItem\(\s*([^,]+?)\s*,/g)) {
        const name = arg.split('.').pop()!;
        const key = /^['"]/.test(arg) ? arg.slice(1, -1) : text.match(new RegExp(`\\b${name}\\s*=\\s*'([^']+)'`))?.[1];
        if (!key) throw new Error(`${f}: which key does setItem(${arg}) save under?`);
        found.push(key);
      }
    }
    expect(found.length).toBeGreaterThan(10);
    expect(found.filter(k => !k.startsWith(PREFIX))).toEqual([]);
  });
});
