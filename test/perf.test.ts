import { describe, expect, test } from 'vitest';
import { FrameMeter, FrameLog, FrameCost, costText, AutoGraphics, formatReport, readoutText, thousands } from '../src/perf';

/** Feeds a meter frames `ms` apart for `secs` seconds, starting at `t0`. Returns the time of the last frame. */
function run(m: FrameMeter, ms: number, secs: number, t0 = 0): number {
  let t = t0;
  for (; t < t0 + secs * 1000; t += ms) m.frame(t, 12, 3400);
  return t - ms;
}

describe('frame meter', () => {
  test('frames per second over the last second, and the slowest frame of the last three', () => {
    const m = new FrameMeter();
    let t = run(m, 1000 / 60, 5);
    expect(m.fps()).toBeCloseTo(60, 0);
    expect(m.worst()).toBeCloseTo(1000 / 60, 1);
    // One slow frame shows as the slowest for three seconds, then drops out.
    t += 120; m.frame(t);
    t = run(m, 1000 / 60, 2, t + 1000 / 60);
    expect(m.worst()).toBeCloseTo(120, 0);
    t = run(m, 1000 / 60, 1.5, t + 1000 / 60);
    expect(m.worst()).toBeCloseTo(1000 / 60, 1);
    // The rate follows a change within about a second.
    t = run(m, 1000 / 30, 1.2, t + 1000 / 30);
    expect(m.fps()).toBeCloseTo(30, 0);
    expect(m.calls).toBe(12);
    expect(m.tris).toBe(3400);
  });

  test('a long gap (the page hidden) is not counted as a slow frame', () => {
    const m = new FrameMeter();
    const t = run(m, 1000 / 60, 2);
    m.frame(t + 5000);
    m.frame(t + 5000 + 1000 / 60);
    expect(m.worst()).toBeLessThan(20);
  });

  test('empty meter reads zero', () => {
    const m = new FrameMeter();
    expect(m.fps()).toBe(0);
    expect(m.worst()).toBe(0);
  });

  test('the ring keeps working long after it has wrapped', () => {
    const m = new FrameMeter();
    run(m, 1000 / 240, 30);
    expect(m.fps()).toBeCloseTo(240, -1);
  });
});

describe('frame log', () => {
  test('average, slowest, 1% low and draw counts', () => {
    const log = new FrameLog();
    for (let i = 0; i < 990; i++) log.add(10, 20, 1000);
    for (let i = 0; i < 9; i++) log.add(50, 30, 2000);
    log.add(100, 40, 5000);
    const r = log.result('Small');
    expect(r.frames).toBe(1000);
    expect(r.fps).toBeCloseTo((1000 * 1000) / (990 * 10 + 9 * 50 + 100), 3);
    expect(r.worstMs).toBe(100);
    // The slowest 10 frames: 9 of 50 ms and one of 100 ms.
    expect(r.low1).toBeCloseTo(10000 / 550, 3);
    expect(r.calls).toBeCloseTo((990 * 20 + 9 * 30 + 40) / 1000, 3);
    expect(r.callsMax).toBe(40);
    expect(r.tris).toBe(5000);
  });

  test('an empty log and a log with fewer than 100 frames', () => {
    expect(new FrameLog().result('x').fps).toBe(0);
    const log = new FrameLog();
    log.add(10, 1, 1); log.add(40, 1, 1);
    expect(log.result('x').low1).toBeCloseTo(25, 5);
  });
});

describe('auto graphics', () => {
  const feed = (a: AutoGraphics, fps: number, secs: number, racing = true) => {
    const out: (string | null)[] = [];
    for (let t = 0; t < secs; t += 1 / fps) out.push(a.feed(1 / fps, racing));
    return out;
  };

  test('starts at nice and keeps it on a fast device', () => {
    const a = new AutoGraphics();
    expect(a.level).toBe('nice');
    expect(feed(a, 60, 10).every(x => x === null)).toBe(true);
    expect(a.decided).toBe('nice');
  });

  test('steps down to simple once on a slow device, and never moves again', () => {
    const a = new AutoGraphics();
    const out = feed(a, 30, 10);
    expect(out.filter(x => x === 'simple').length).toBe(1);
    expect(a.level).toBe('simple');
    feed(a, 120, 20);
    expect(a.level).toBe('simple');
  });

  test('only frames while a race runs count, and the first moments of a race are skipped', () => {
    const a = new AutoGraphics();
    feed(a, 20, 30, false);
    expect(a.decided).toBeNull();
    // A slow start (new pieces appearing) is not held against it.
    feed(a, 10, AutoGraphics.WARM - 0.05);
    feed(a, 60, AutoGraphics.WATCH + 0.5);
    expect(a.decided).toBe('nice');
  });

  test('a frame over half a second (the page hidden) is ignored', () => {
    const a = new AutoGraphics();
    feed(a, 60, AutoGraphics.WARM + 1);
    a.feed(3, true);
    feed(a, 60, AutoGraphics.WATCH);
    expect(a.decided).toBe('nice');
  });

  test('just under the floor steps down, just over keeps nice', () => {
    const slow = new AutoGraphics(); feed(slow, AutoGraphics.FLOOR - 2, 8);
    const ok = new AutoGraphics(); feed(ok, AutoGraphics.FLOOR + 2, 8);
    expect(slow.level).toBe('simple');
    expect(ok.level).toBe('nice');
  });
});

describe('text', () => {
  test('thousands and the readout', () => {
    expect(thousands(950)).toBe('950');
    expect(thousands(8240)).toBe('8.2k');
    expect(thousands(45400)).toBe('45k');
    expect(readoutText(59.6, 18.2, 42, 120400)).toBe('60 fps · slowest 18 ms · 42 draws · 120k triangles');
  });

  test('the report has a line per scene and the device lines', () => {
    const text = formatReport(
      [{ name: 'Small', frames: 1200, fps: 59.8, worstMs: 33.4, low1: 41.2, calls: 61.3, callsMax: 70, tris: 52000, physMs: 4.14, steps: 2.04, drawMs: 6.25, otherMs: 1, idleMs: 5.3, capped: 3 }],
      { loadMs: 2345, pixelRatio: 2, drawRatio: 1.5, canvas: { w: 2048, h: 1536 }, graphics: 'Auto, running Nice', device: 'iPad; CPU OS 17_0', gpu: 'Apple GPU', version: '20261217.abc123', date: '2026-12-17' },
    );
    const lines = text.split('\n');
    expect(lines[2]).toBe('Small   60    33 ms     41      61     52k');
    expect(text).toContain('Load time: 2.3 s');
    expect(text).toContain('Pixels: 2048 x 1536, screen pixel ratio 2, drawn at 1.5');
    expect(text).toContain('Graphics: Auto, running Nice');
    expect(text).toContain('Device: iPad; CPU OS 17_0');
    expect(text).toContain('Version: 20261217.abc123');
    expect(formatReport([], { loadMs: 0, pixelRatio: 1, drawRatio: 1, canvas: { w: 1, h: 1 }, graphics: '', device: '', gpu: '', version: '', date: '' }, true)).toContain('stopped early');
  });

  test('the second table lines up with its header and shows the averages', () => {
    const text = formatReport(
      [{ name: 'Small', frames: 1200, fps: 59.8, worstMs: 33.4, low1: 41.2, calls: 61.3, callsMax: 70, tris: 52000, physMs: 4.14, steps: 2.04, drawMs: 6.25, otherMs: 1, idleMs: 5.3, capped: 3 },
       { name: 'Large', frames: 400, fps: 21, worstMs: 620, low1: 4, calls: 359, callsMax: 400, tris: 857000, physMs: 31.2, steps: 7.6, drawMs: 12, otherMs: 3.04, idleMs: 0, capped: 150 }],
      { loadMs: 0, pixelRatio: 1, drawRatio: 1, canvas: { w: 1, h: 1 }, graphics: '', device: '', gpu: '', version: '', date: '' },
    );
    const lines = text.split('\n'), at = lines.indexOf("Where each frame's time goes (average ms per frame)");
    expect(at).toBeGreaterThan(0);
    const head = lines[at + 1], small = lines[at + 2], large = lines[at + 3];
    expect(head).toBe('Scene   physics  steps  drawing  other  idle   slow-mo');
    expect(small).toBe('Small   4.1      2.0    6.3      1.0    5.3    3');
    expect(large).toBe('Large   31.2     7.6    12.0     3.0    0.0    150');
    // Every column starts where its header does.
    for (const col of ['physics', 'steps', 'drawing', 'other', 'idle', 'slow-mo']) {
      const x = head.indexOf(col);
      expect(small[x]).not.toBe(' '); expect(small[x - 1]).toBe(' ');
      expect(large[x]).not.toBe(' '); expect(large[x - 1]).toBe(' ');
    }
    // The sentence is plain and every line is short enough for the sheet.
    expect(text).toContain('How to read it');
    expect(Math.max(...lines.map(l => l.length))).toBeLessThanOrEqual(66);
    expect(lines.every(l => !l.includes('NaN'))).toBe(true);
  });
});

describe('frame cost', () => {
  const cost = (phys: number, steps: number, draw: number, total: number, capped = false) => { const c = new FrameCost(); c.set(phys, steps, draw, total, capped, 16.7); return c; };

  test('the log averages physics, steps, drawing, other and idle, and counts capped frames', () => {
    const log = new FrameLog();
    log.add(20, 10, 1000, cost(4, 2, 6, 12));            // other 2, idle 8
    log.add(20, 10, 1000, cost(8, 4, 8, 14, true));      // other -2 -> 0 (clamped), idle 6
    log.add(20, 10, 1000, cost(6, 3, 7, 16));            // other 3, idle 4
    const r = log.result('X');
    expect(r.physMs).toBeCloseTo(6, 6);
    expect(r.steps).toBeCloseTo(3, 6);
    expect(r.drawMs).toBeCloseTo(7, 6);
    expect(r.otherMs).toBeCloseTo((2 + 0 + 3) / 3, 6);
    expect(r.idleMs).toBeCloseTo(20 - 14, 6);
    expect(r.capped).toBe(1);
  });

  test('a frame without a cost still counts for the rest, and idle never goes below zero', () => {
    const log = new FrameLog();
    log.add(10, 1, 1);
    log.add(10, 1, 1, cost(1, 1, 1, 50));
    const r = log.result('X');
    expect(r.frames).toBe(2);
    expect(r.idleMs).toBe(0);
    expect(new FrameLog().result('none').capped).toBe(0);
  });

  test('the readout sums since it was last cleared, and skips a hidden page', () => {
    const c = new FrameCost();
    c.set(2, 1, 5, 9, false, 16);
    c.set(4, 3, 7, 13, true, 16);
    c.set(50, 8, 50, 200, true, 5000);                    // the page was hidden: not a frame
    expect(c.sFrames).toBe(2);
    expect(costText(c)).toBe('physics 3.0 (2.0 steps) · drawing 6.0 · other 2.0 · idle 5.0 ms · slow-mo 1');
    c.clear();
    expect(c.sFrames).toBe(0);
  });
});
