import { describe, expect, test } from 'vitest';
import { RaceDrama, DRAMA, trackLeft, type DramaEvent, type Runner } from '../src/core/drama';
import { Commentary, allLines, LEAD, PLACES } from '../src/commentary';
import { RACERS } from '../src/core/constants';

const F = 1 / 60;
/** Runs the drama for `secs` with racers placed by `at(t)`; collects what it said. */
function play(d: RaceDrama, secs: number, at: (t: number) => Runner[], t0 = 0) {
  const out: DramaEvent[] = [];
  for (let t = t0; t < t0 + secs; t += F) out.push(...d.update(F, at(t)));
  return out;
}
const r = (racer: number, far: number, left = 100, speed = 5): Runner => ({ racer, far, left, speed });

describe('race drama', () => {
  test('a lead change counts once the new leader holds it, and not in the scramble after the gate', () => {
    const d = new RaceDrama(); d.add([0, 1]); d.start();
    // Swapping every frame during the first second: no lead change told.
    expect(play(d, 1.4, t => [r(0, Math.round(t * 60) % 2 ? 10 : 9), r(1, Math.round(t * 60) % 2 ? 9 : 10)]).filter(e => e.type === 'lead')).toEqual([]);
    play(d, 1, () => [r(0, 20), r(1, 19)]);
    expect(d.leader).toBe(0);
    // Blue passes for a tenth of a second: not a lead change; then for good.
    expect(play(d, 0.1, () => [r(0, 30), r(1, 31)])).toEqual([]);
    play(d, 0.2, () => [r(0, 32), r(1, 31)]);
    const ev = play(d, 1, () => [r(0, 40), r(1, 41)]);
    expect(ev).toEqual([{ type: 'lead', racer: 1, from: 0 }]);
    expect(d.changes).toBe(1);
  });

  test('a close finish slows time, and the second home within 0.2 s makes a photo finish', () => {
    const d = new RaceDrama(); d.add([0, 1, 2]); d.start();
    play(d, 2, () => [r(0, 50, 20), r(1, 49, 21), r(2, 10, 80)]);
    const ev = play(d, 0.1, () => [r(0, 60, 3, 5), r(1, 59, 3.5, 5), r(2, 10, 80)]);
    expect(ev).toContainEqual({ type: 'close', a: 0, b: 1 });
    expect(d.slowing).toBe(true);
    let s = 1; for (let i = 0; i < 60; i++) s = d.ease(F);
    expect(s).toBeCloseTo(DRAMA.slow);
    expect(d.home(0)).toEqual([]);
    play(d, 0.1, () => [r(1, 61, 0.5, 5), r(2, 10, 80)]);
    const won = d.home(1);
    expect(won).toHaveLength(1);
    expect(won[0]).toMatchObject({ type: 'won', racer: 0, second: 1, photo: true });
    expect(d.slowing).toBe(false);
    for (let i = 0; i < 60; i++) s = d.ease(F);
    expect(s).toBe(1);
  });

  test('a clear winner is decided 0.2 s after it gets home, and a win from the back is a comeback', () => {
    const d = new RaceDrama(); d.add([0, 1, 2, 3, 4]); d.start();
    play(d, 3, () => [r(0, 10), r(1, 20), r(2, 30), r(3, 40), r(4, 50)]);       // Red last
    play(d, 3, () => [r(0, 90), r(1, 20), r(2, 30), r(3, 40), r(4, 50)]);       // Red in front
    expect(d.home(0)).toEqual([]);
    const ev = play(d, 0.3, () => [r(1, 20), r(2, 30), r(3, 40), r(4, 50)]);
    expect(ev).toEqual([{ type: 'won', racer: 0, second: -1, gap: Infinity, photo: false, comeback: true }]);
    expect(d.home(4)).toEqual([]);
  });

  test('track left to the finish', () => {
    const P = new Float32Array([0, 0, 0, 3, 4, 0, 3, 4, 2]);
    expect([...trackLeft(P, 3)]).toEqual([7, 2, 0]);
  });
});

describe('commentary', () => {
  test('not twice in a row, lead changes spaced out, quiet when off', () => {
    let k = 0; const seq = [0.9, 0.1, 0.5, 0.2, 0.7, 0.3, 0.6, 0.8];
    const c = new Commentary(() => seq[k++ % seq.length]);
    const a = c.line('lead', 10, 'Red', 'loop');
    expect(a).not.toBeNull();
    expect(c.line('lead', 12, 'Blue')).toBeNull();          // too soon after the last call
    expect(c.line('close', 12.1)).not.toBeNull();          // the finish never waits
    const b = c.line('lead', 17, 'Red');
    expect(b![0]).not.toBe(a![0]);
    c.on = false;
    expect(c.line('photo', 30, 'Red')).toBeNull();
  });

  test('every line it can say is in the recording list', () => {
    const lines = allLines(RACERS.map(x => x.name));
    expect(lines).toContain('Red takes the lead!');
    expect(lines).toContain(PLACES.loop);
    expect(lines.length).toBeGreaterThan(RACERS.length * LEAD.length);
  });
});
