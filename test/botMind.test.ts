import { describe, it, expect } from 'vitest';
import { BotMind, GAP, CHATTER_GAP } from '../src/core/botMind';
import { LINES, TAPS, UNFINISHED_ONLY } from '../src/botLines';

const seq = (k = 1) => { let s = k; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; };

describe('Marblebot speaks rarely and never repeats itself', () => {
  it('keeps GAP seconds between unprompted lines, and never says a line twice', () => {
    const m = new BotMind(() => 0);                                 // always within the odds
    const said: string[] = [];
    for (let t = 0; t < 4000; t += 5) { const l = m.line('loop', t); if (l) said.push(l); }
    expect(new Set(said).size).toBe(said.length);
    expect(said.length).toBe(LINES.loop.filter(Boolean).length);
    const m2 = new BotMind(() => 0);
    expect(m2.line('big', 0)).not.toBe(undefined);
    const t1 = [0, 10, 20, 30, 40].map(t => m2.line('first', t)).filter(Boolean);
    expect(t1.length).toBe(0);                                      // all within GAP of the first big line (if it spoke)
    expect(GAP).toBeGreaterThanOrEqual(45);
  });
  it('is quiet while the player is busy', () => {
    const m = new BotMind(() => 0);
    m.touched(100); m.touched(101);
    expect(m.line('loop', 102)).toBeNull();
    expect(m.line('loop', 107)).not.toBeNull();
  });
  it('speaks about one reaction in three', () => {
    const m = new BotMind(seq(7));
    let spoke = 0, n = 0;
    for (let t = 0; n < 300; t += GAP, n++) { if (m.line('disaster', t) || m.line('big', t + 1)) spoke++; }
    expect(spoke).toBeLessThan(20);                                 // decks run out: each line once a visit
  });
  it('tells a running bit once a visit, and chatter rarely', () => {
    const m = new BotMind(() => 0);
    expect(m.line('joke', 0)).not.toBeNull();
    expect(m.line('joke', 1000)).toBeNull();
    expect(m.line('ten', 1000 + GAP)).not.toBeNull();
    expect(m.line('twenty', 1000 + 2 * GAP)).toBeNull();           // within CHATTER_GAP
    expect(m.line('twenty', 1000 + GAP + CHATTER_GAP)).not.toBeNull();
  });
  it('never wonders what goes next once the run has its finish, and still may later', () => {
    const all = Object.values(LINES).flat() as (string | null)[];
    for (const l of UNFINISHED_ONLY) expect(all).toContain(l);       // (a reworded line must be reworded in both places)
    for (let k = 1; k < 40; k++) {
      const m = new BotMind(seq(k)), ended: string[] = [], open: string[] = [];
      let t = 0;
      for (; t < 20 * CHATTER_GAP; t += CHATTER_GAP) { const l = m.line('idle', t, false, true); if (l) ended.push(l); }
      expect(ended.filter(l => UNFINISHED_ONLY.has(l))).toEqual([]);
      expect(ended.length).toBe(LINES.idle.filter(l => l && !UNFINISHED_ONLY.has(l)).length);
      for (const end = t + 10 * CHATTER_GAP; t < end; t += CHATTER_GAP) { const l = m.line('idle', t); if (l) open.push(l); }
      expect(open).toEqual([...UNFINISHED_ONLY]);
    }
  });
  it('always reacts to a tap, gets dizzy after four quick taps, counts to seven, and speaks only now and then', () => {
    const m = new BotMind(seq(3));
    const r = [0, 0.3, 0.6, 0.9].map(t => m.tap(t));
    expect(r[3].id).toBe('dizzy');
    expect(r.filter(x => x.say).length).toBe(1);
    for (const t of [10, 13]) m.tap(t);
    expect(m.tap(20).id).toBe('count');
    const ids = new Set<string>();
    for (let t = 100; t < 400; t += 3) ids.add(m.tap(t).id);
    expect(ids.size).toBeGreaterThanOrEqual(TAPS.length - 1);
  });
});
