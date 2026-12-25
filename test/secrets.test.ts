import { describe, expect, test } from 'vitest';
import { SECRETS, SecretLog, builtSecrets, dominoWord, judgeScores, isMidnight, isNight, burst, oneIn, rare, RARE, DOMINO_WORDS } from '../src/core/secrets';
import { pieceDef } from '../src/core/pieces';

/** A Storage stand-in, so the log can be saved and read back. */
function memory() { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; }

describe('toys with secrets', () => {
  test('the catalog: ids are unique, every piece named exists, every secret has a name, line and hint', () => {
    const ids = SECRETS.map(s => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of SECRETS) {
      for (const p of s.pieces) expect(pieceDef(p), `${s.id}: piece ${p}`).toBeTruthy();
      expect(s.name.length && s.line.length && s.hint.length, s.id).toBeTruthy();
    }
    expect(builtSecrets().length).toBeGreaterThan(0);
  });

  test('the log keeps finds, bests and counts, and reads them back', () => {
    const store = memory(), log = new SecretLog(store);
    expect(log.find('twister-cow')).toBe(true);
    expect(log.find('twister-cow')).toBe(false);                    // only new once
    expect(log.find('no-such-secret')).toBe(false);
    expect(log.beat('pinball', 500)).toBe(true); expect(log.beat('pinball', 200)).toBe(false);
    expect(log.bump('laps')).toBe(1); expect(log.bump('laps')).toBe(2);
    const again = new SecretLog(store);
    expect(again.has('twister-cow')).toBe(true); expect(again.best('pinball')).toBe(500); expect(again.bump('laps')).toBe(3);
    expect(again.count).toBe(1);
  });

  test('a log with broken or missing storage still works for the visit', () => {
    const bad = { getItem: () => '{not json', setItem: () => { throw new Error('full'); } };
    const log = new SecretLog(bad);
    expect(log.find('frog-fly')).toBe(true); expect(log.has('frog-fly')).toBe(true);
    expect(new SecretLog(null).count).toBe(0);
  });

  test('domino words fit the row and change every three falls', () => {
    for (let n = 2; n <= 14; n++) for (let r = 0; r < 40; r++) expect(dominoWord(r, n).length).toBeLessThanOrEqual(n);
    expect(dominoWord(0, 12)).toBe(dominoWord(2, 12));
    expect(dominoWord(0, 12)).not.toBe(dominoWord(3, 12));
    expect(DOMINO_WORDS.every(w => w === w.toUpperCase())).toBe(true);
  });

  test('judges score from 7 to 10, and sometimes all give 10', () => {
    let tens = 0, x = 1;
    const rnd = () => { x = (x * 16807) % 2147483647; return x / 2147483647; };
    for (let k = 0; k < 400; k++) {
      const s = judgeScores(rnd); expect(s).toHaveLength(3);
      for (const n of s) { expect(n).toBeGreaterThanOrEqual(7); expect(n).toBeLessThanOrEqual(10); }
      if (s.every(n => n === 10)) tens++;
    }
    expect(tens).toBeGreaterThan(50); expect(tens).toBeLessThan(150);
  });

  test('midnight is a quarter of an hour after 12:00 AM; chances are rare', () => {
    expect(isMidnight(new Date(2026, 11, 21, 0, 0))).toBe(true);
    expect(isMidnight(new Date(2026, 11, 21, 0, 14))).toBe(true);
    expect(isMidnight(new Date(2026, 11, 21, 0, 15))).toBe(false);
    expect(isMidnight(new Date(2026, 11, 21, 12, 5))).toBe(false);
    expect(oneIn(20, () => 0)).toBe(true); expect(oneIn(20, () => 0.06)).toBe(false);
    expect(RARE).toBe(100); expect(rare(() => 0.005)).toBe(true); expect(rare(() => 0.02)).toBe(false);
  });

  test('night is 9 PM to 6 AM; a burst needs n within the window', () => {
    expect(isNight(new Date(2026, 11, 21, 21, 0))).toBe(true);
    expect(isNight(new Date(2026, 11, 21, 5, 59))).toBe(true);
    expect(isNight(new Date(2026, 11, 21, 6, 0))).toBe(false);
    expect(isNight(new Date(2026, 11, 21, 20, 59))).toBe(false);
    const t: number[] = [];
    expect(burst(t, 0, 1.5, 3)).toBe(false); expect(burst(t, 1, 1.5, 3)).toBe(false); expect(burst(t, 3, 1.5, 3)).toBe(false);
    expect(burst(t, 3.5, 1.5, 3)).toBe(false); expect(burst(t, 4, 1.5, 3)).toBe(true);
  });

  test('running counts add up and are kept', () => {
    const store = new Map<string, string>(), mem = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    const log = new SecretLog(mem as unknown as Storage);
    expect(log.counts('duck-riders')).toBe(0);
    expect(log.add('duck-riders', 3)).toBe(3); expect(log.bump('duck-riders')).toBe(4);
    expect(new SecretLog(mem as unknown as Storage).counts('duck-riders')).toBe(4);
  });
});
