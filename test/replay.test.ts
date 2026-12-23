import { describe, expect, it } from 'vitest';
import { FinishReplay, REPLAY } from '../src/replay';

const body = (x: number) => ({ translation: () => ({ x, y: 0, z: 0 }), rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }) });

describe('finish replay', () => {
  it('keeps the seconds before the winner got home and a little after, then plays them back blended', () => {
    const r = new FinishReplay();
    let t = 0;
    for (; t < 10; t += 0.1) r.record(t, [{ racer: 2, body: body(t) }, { racer: 5, body: body(t - 1) }]);
    expect(r.ready).toBe(false);
    r.home(t, 2);
    for (const end = t + REPLAY.after + 0.2; t < end; t += 0.1) r.record(t, [{ racer: 2, body: body(t) }, { racer: 5, body: body(t - 1) }]);
    expect(r.ready).toBe(true);
    expect(r.winner).toBe(2);
    expect(r.start).toBeGreaterThan(10 - REPLAY.before - 0.2);
    expect(r.start).toBeLessThan(10 - REPLAY.before + 0.2);
    const mid = (r.start + r.end) / 2, at = r.at(mid);
    expect(at.get(2)![0]).toBeCloseTo(mid, 1);
    expect(at.get(5)![0]).toBeCloseTo(mid - 1, 1);
    r.clear();
    expect(r.ready).toBe(false);
  });
});
