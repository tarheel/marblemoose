import { expect, test } from 'vitest';
import { Run } from '../src/core/run';
import { Loop, layTracks } from '../src/core/rails';
import { TRAIN } from '../src/core/machines';
import { SIGHT_OF, XING_TIME, passesOf, shut, signalClear, type Span } from '../src/core/railSights';

const SIGHTS = Object.keys(SIGHT_OF);

test('each railway sight goes on a line like a rail, and the trains run as they would on plain rail', () => {
  for (const id of SIGHTS) {
    const run = new Run(['start', 'station', 'rail', id, 'rail', 'station-end', 'straight', 'finish']);
    expect(run.ids, id).toEqual(['start', 'station', 'rail', id, 'rail', 'station-end', 'straight', 'finish']);
    expect(run.lines[0].to, id).toBeGreaterThan(0);
  }
  // All six in one line.
  const all = new Run(['start', 'station', ...SIGHTS, 'station-end', 'straight', 'finish']);
  expect(all.ids.length).toBe(SIGHTS.length + 5);
});

test('a sight is passed twice round its loop, once each way, and a crossing shuts only while a train is near', () => {
  const run = new Run(['start', 'station', 'rail-long', 'rail-xing', 'rail-long', 'station-end', 'straight', 'finish']);
  const line = run.lines[0], track = layTracks(line).tracks[0], loop = new Loop(track.pts), pc = run.ids.indexOf('rail-xing');
  const c = line.center, i = line.piece.indexOf(pc), j = line.piece.lastIndexOf(pc);
  const mx = (c[3 * i] + c[3 * j]) / 2, mz = (c[3 * i + 2] + c[3 * j + 2]) / 2, yaw = Math.atan2(c[3 * j + 2] - c[3 * i + 2], c[3 * j] - c[3 * i]);
  const passes = passesOf(track.piece, loop.cum, k => (track.pts[3 * k] - mx) * -Math.sin(yaw) + (track.pts[3 * k + 2] - mz) * Math.cos(yaw) > 0, pc);
  expect(passes.length).toBe(2);
  expect(passes.map(p => p.out).sort()).toEqual([false, true]);
  for (const p of passes) expect(p.b - p.a).toBeCloseTo(4, 0);
  const L = loop.length, at = (head: number): Span => ({ tail: head - (TRAIN.car + TRAIN.gap + TRAIN.engine), head });
  const p = passes[0];
  expect(shut([at(p.a - 20)], passes, L, XING_TIME.warn, XING_TIME.clear)).toBe(false);
  expect(shut([at(p.a - 5)], passes, L, XING_TIME.warn, XING_TIME.clear)).toBe(true);       // coming
  expect(shut([at(p.b + 2)], passes, L, XING_TIME.warn, XING_TIME.clear)).toBe(true);       // its tail still on the crossing
  expect(shut([at(p.b + 8)], passes, L, XING_TIME.warn, XING_TIME.clear)).toBe(false);      // gone by
  expect(shut([at(p.a - 5 + L)], passes, L, XING_TIME.warn, XING_TIME.clear)).toBe(true);   // the same, one lap on
  // A signal clears for a train coming, and goes back to danger once its front has passed.
  expect(signalClear([at(p.a - 6)], p.a + 0.5, L)).toBe(true);
  expect(signalClear([at(p.a + 1)], p.a + 0.5, L)).toBe(false);
});

test('old gates are shut to the road before a train can reach them, and cars only set off with time to cross', () => {
  // Gates take gatesMove to swing; a train at full speed covers gatesWarn in more than that, with room to spare.
  expect(XING_TIME.gatesWarn / TRAIN.speed).toBeGreaterThan(XING_TIME.gatesMove * 1.5);
  // A car crossing from its stop line to beyond the far gate, before anything moves.
  const cross = (2.45 + 1.85 + 0.4) / XING_TIME.carSpeed;
  expect((XING_TIME.gatesCarSafe - XING_TIME.gatesWarn) / TRAIN.speed).toBeGreaterThan(cross);
  expect((XING_TIME.carSafe - XING_TIME.warn) / TRAIN.speed + XING_TIME.delay).toBeGreaterThan((2.45 + 1.95 + 0.4) / XING_TIME.carSpeed);
});
