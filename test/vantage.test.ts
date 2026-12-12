import { expect, test } from 'vitest';
import { Run, DEMO_RUN } from '../src/core/run';
import { blocked, pickVantage, eyeAt } from '../src/core/vantage';

/** A marble sitting in the trough at a given sample. */
function marbleAt(run: Run, i: number) { const P = run.swept.P; return { x: P[3 * i], y: P[3 * i + 1] - 0.28, z: P[3 * i + 2] }; }

test('a marble out in the open is not blocked', () => {
  const run = new Run(['start', 'long', 'long']);
  const i = 40, at = marbleAt(run, i);
  expect(blocked(run.swept, run.occluders, eyeAt(at, { theta: 0.6, phi: 0.9 }, 30), at, i)).toBe(false);
});

test('a marble behind another part of the run is blocked, and a clear angle is found', () => {
  const run = new Run(DEMO_RUN);
  const sw = run.swept, spiral = run.placements[5];
  // Low on the spiral, with the upper loop and the lift tower around it.
  const i = spiral.to - 30, at = marbleAt(run, i);
  let found = 0;
  for (let k = 0; k < 18; k++) {
    const now = { theta: (k / 18) * Math.PI * 2, phi: 1.25 };
    if (!blocked(sw, run.occluders, eyeAt(at, now, 30), at, i)) continue;
    found++;
    const better = pickVantage(sw, run.occluders, at, i, now, 30);
    expect(better, `from theta ${now.theta.toFixed(2)}`).not.toBeNull();
    expect(blocked(sw, run.occluders, eyeAt(at, better!, 30), at, i)).toBe(false);
    expect(better!.phi).toBeLessThanOrEqual(now.phi);
  }
  expect(found).toBeGreaterThan(0);
});

test('a clear view is left alone', () => {
  const run = new Run(['start', 'long', 'long']);
  const i = 40, at = marbleAt(run, i), now = { theta: 0.6, phi: 0.9 };
  expect(pickVantage(run.swept, run.occluders, at, i, now, 30)).toEqual(now);
});
