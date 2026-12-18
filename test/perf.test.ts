import { describe, expect, test } from 'vitest';
import { FrameMeter, FrameLog, FrameCost, FrameNotes, StallLog, STALL_KEEP, heldBy, stallNotes, wrap, costText, AutoGraphics, Sharpness, formatReport, readoutText, thousands, type SceneResult } from '../src/perf';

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

describe('stall log', () => {
  const quiet = { buffers: 0, decodes: 0, decoded: 0, reverbs: 0, ms: 0 };
  const cost = (phys: number, draw: number, other: number) => ({ phys, draw, other, total: phys + draw + other });

  test('frame notes keep each event type once, at most four, and say when there were more', () => {
    const n = new FrameNotes();
    for (const t of ['drum', 'drum', 'boing', 'coin', 'drum', 'flush', 'plop', 'croak']) n.event(t);
    expect(n.events.slice(0, n.nEvents)).toEqual(['drum', 'boing', 'coin', 'flush']);
    expect(n.moreEvents).toBe(true);
    const m = new FrameNotes(); m.copy(n);
    expect(m.events.slice(0, m.nEvents)).toEqual(['drum', 'boing', 'coin', 'flush']);
    n.clear();
    expect(n.nEvents).toBe(0); expect(n.moreEvents).toBe(false);
    // The copy keeps its own values after the original is cleared and refilled.
    n.event('pop');
    expect(m.events[0]).toBe('drum');
  });

  test('ignores frames of 100 ms or less, and keeps the longest few, longest first', () => {
    const log = new StallLog(), notes = new FrameNotes();
    log.add(1, 100, cost(1, 1, 1), notes, 0, quiet);
    log.add(1, 16.7, cost(1, 1, 1), notes, 0, quiet);
    expect(log.list()).toEqual([]);
    for (let i = 0; i < 20; i++) log.add(i, 101 + i * 10, cost(1, 2, 3), notes, 0, quiet);
    const l = log.list();
    expect(log.count).toBe(20);
    expect(l.length).toBe(STALL_KEEP);
    expect(l.map(s => s.ms)).toEqual([291, 281, 271, 261, 251, 241, 231, 221]);
    expect(l[0].at).toBe(19);
    // A shorter one than all kept is counted but not kept.
    log.add(30, 150, cost(1, 2, 3), notes, 0, quiet);
    expect(log.count).toBe(21);
    expect(log.list().map(s => s.ms)).not.toContain(150);
  });

  test('a stall keeps the costs and notes of the frame before it, and the sound work during it', () => {
    const log = new StallLog(), notes = new FrameNotes();
    notes.event('drum'); notes.event('flush'); notes.programs = 3; notes.geometries = 12;
    log.add(7.3, 1409, cost(0.4, 1.2, 0.3), notes, 1400, { buffers: 2, decodes: 5, decoded: 1, reverbs: 1, ms: 12.4 });
    notes.clear();                                        // the log has its own copy
    const [s] = log.list();
    expect(s).toMatchObject({ at: 7.3, ms: 1409, phys: 0.4, draw: 1.2, other: 0.3, busy: 1400, programs: 3, geometries: 12, buffers: 2, decodes: 5, decoded: 1, reverbs: 1 });
    expect(s.idle).toBeCloseTo(1409 - 1.9, 6);
    expect(s.events).toEqual(['drum', 'flush']);
    expect(stallNotes(s)).toBe('3 new shaders; 12 new shapes; 2 sound buffers; 1 reverb; decodes 5 begun, 1 done; sound calls 12 ms; events: drum, flush');
  });

  test('what held a stall: the game, the page, or the graphics chip', () => {
    const log = new StallLog(), notes = new FrameNotes();
    log.add(1, 600, cost(1, 400, 1), notes, 600, quiet);      // a long draw: the game (a shader being prepared, say)
    log.add(2, 500, cost(1, 2, 1), notes, 480, quiet);        // short frame code, but the page could not run: the page
    log.add(3, 400, cost(1, 2, 1), notes, 30, quiet);         // the page was free: the graphics chip or the screen
    const [a, b, c] = log.list();
    expect([heldBy(a), heldBy(b), heldBy(c)]).toEqual(['game', 'page', 'graphics']);
    expect(stallNotes(c)).toBe('');
  });

  test('wrap splits at spaces', () => {
    expect(wrap('one two three four', 9)).toEqual(['one two', 'three', 'four']);
    expect(wrap('', 9)).toEqual([]);
  });

  test('the report has a stalls table, the sound line and the time each scene took to get ready', () => {
    const base: SceneResult = { name: 'Medium', frames: 1200, fps: 57, worstMs: 1409, low1: 7, calls: 900, callsMax: 950, tris: 340000, physMs: 0.5, steps: 2, drawMs: 3, otherMs: 0.3, idleMs: 13, capped: 0 };
    const log = new StallLog(), notes = new FrameNotes();
    notes.event('drum'); notes.programs = 3;
    log.add(7.31, 1409, cost(0.4, 1.2, 0.3), notes, 1400, quiet);
    const info = { loadMs: 0, pixelRatio: 2, drawRatio: 2, canvas: { w: 1, h: 1 }, graphics: 'Best, running Best', device: '', gpu: '', version: '', date: '', sound: 'on, music: Matches the land' };
    const text = formatReport([{ ...base, name: 'Small', stalls: [], stallCount: 0, readyMs: 200 }, { ...base, stalls: log.list(), stallCount: 11, readyMs: 1460 }], info);
    const lines = text.split('\n'), at = lines.indexOf('Stalls (frames over 100 ms)');
    expect(lines[1]).toBe('Sound on, music: Matches the land');
    expect(at).toBeGreaterThan(0);
    const head = lines[at + 1], row = lines[at + 2];
    expect(head).toBe('Scene   at s  frame  phys  draw  other idle  busy  held by');
    expect(row).toBe('Medium  7.3   1409   0.4   1.2   0.3   1407  1400  page');
    for (const col of ['at s', 'frame', 'phys', 'draw', 'other', 'idle', 'busy', 'held by']) {
      const x = head.indexOf(col);
      expect(row[x]).not.toBe(' '); expect(row[x - 1]).toBe(' ');
    }
    expect(lines[at + 3]).toBe('    3 new shaders; events: drum');
    expect(text).toContain('(Medium: 11 in all, the 1 longest shown)');
    expect(text).toContain('How to read it: each row is one freeze');
    expect(text).toMatch(/Small 0\.2 s, Medium 1\.5 s/);
    expect(Math.max(...lines.map(l => l.length))).toBeLessThanOrEqual(66);
    // No stalls at all: says so.
    expect(formatReport([base], info).split('\n')).toContain('None.');
  });
});

describe('self-adjusting sharpness', () => {
  /** Feeds `secs` seconds of frames; `fpsAt(ratio)` is what the device manages at a pixel ratio. A missed refresh waits for the next. */
  const play = (s: Sharpness, secs: number, fpsAt: (r: number) => number, hz = 60) => {
    for (let t = 0, acc = 0; t < secs;) {
      acc += hz / fpsAt(s.ratio);                  // refreshes this frame needs, on average
      const k = Math.max(1, Math.floor(acc)); acc -= k;
      s.feed(k / hz); t += k / hz;
    }
  };
  test('a fast device stays at full sharpness', () => {
    const s = new Sharpness(1.5); play(s, 60, () => 60);
    expect(s.ratio).toBe(1.5);
  });
  test('a device over the limit at full sharpness steps down until it is smooth, and settles', () => {
    const s = new Sharpness(1.5), fpsAt = (r: number) => (r > 1.3 ? 36 : 60);
    play(s, 12, fpsAt);
    expect(s.ratio).toBe(1.25);
    const seen = new Set<number>(); let low = 0;
    for (let k = 0; k < 600; k++) { play(s, 1, fpsAt); seen.add(s.ratio); if (s.ratio > 1.3) low++; }
    expect([...seen].every(r => r >= 1.25 && r <= 1.375)).toBe(true);
    expect(low).toBeLessThan(40);          // tries going back up, less and less often
  });
  test('never goes under the floor, and a screen capped at 30 is not mistaken for a slow device', () => {
    const s = new Sharpness(1.5); play(s, 60, () => 20);
    expect(s.ratio).toBe(Sharpness.FLOOR); expect(s.floored).toBe(true);
    const lp = new Sharpness(1.5); play(lp, 30, () => 30, 30);
    expect(lp.ratio).toBe(1.5);
  });
  test('a device whose smooth is 56 on a 60 screen is left alone, and gets its sharpness back', () => {
    const s = new Sharpness(1.5); play(s, 30, () => 56);
    expect(s.ratio).toBe(1.5);
    const t = new Sharpness(1.5); play(t, 6, () => 50); expect(t.ratio).toBeLessThan(1.5);
    play(t, 60, () => 56); expect(t.ratio).toBe(1.5);
  });
  test('seconds a little short of smooth, as a base iPad showed before its slow spell, step down before the spell', () => {
    // The steady test at 1.5 on a base iPad: these seconds, then 33 a second from the 18th on.
    const s = new Sharpness(2, 1.5);
    for (const fps of [54, 56, 53, 53, 55, 55, 54, 51, 54, 51, 54, 51]) { if (s.ratio < 1.5) break; play(s, 1, () => fps); }
    expect(s.ratio).toBe(1.375);
    // And the same device at 1.25 (56 or so, a 55 now and then) is left alone.
    const t = new Sharpness(1.25); const at = [58, 56, 57, 56, 56, 56, 57, 55, 56, 57, 55, 57, 56, 56, 56, 57, 56, 56, 55, 55, 57, 55, 55, 55, 57];
    for (const fps of at) play(t, 1, () => fps);
    expect(t.ratio).toBe(1.25);
  });
  test('nine seconds at 53 to 54, as the same iPad showed before a spell at 1.38, step down', () => {
    const s = new Sharpness(2, 1.375); let secs = 0;
    for (const fps of [57, 55, 55, 56, 56, 57, 55, 57, 54, 53, 54, 53, 54, 53, 54, 55, 54]) { if (s.ratio < 1.375) break; play(s, 1, () => fps); secs++; }
    expect(s.ratio).toBe(1.25); expect(secs).toBeLessThanOrEqual(13);
  });
  test('a slow spell drops two steps at once and the sharpness it began at is not tried again', () => {
    const s = new Sharpness(2, 1.5); play(s, 5, () => 57);
    play(s, 3, r => (r >= 1.5 ? 33 : 57));
    expect(s.ratio).toBe(1.25);
    play(s, 2000, () => 57);
    expect(s.ratio).toBe(1.375);
    s.reset(2, 1.5); play(s, 2000, () => 60); expect(s.ratio).toBe(2);
  });
  test('the seconds after a scene is built do not count', () => {
    const s = new Sharpness(1.5); s.hold(3); play(s, 3, () => 30); play(s, 10, () => 57);
    expect(s.ratio).toBe(1.5);
  });
  test('a spell where every frame misses its turn is slow, not a 30-a-second screen, and nothing steps up in it', () => {
    const s = new Sharpness(2, 1.5); play(s, 5, () => 55);
    const fpsAt = (r: number) => (r > 1.3 ? 32 : 56);
    const seen: number[] = []; for (let k = 0; k < 8; k++) { play(s, 1, fpsAt); seen.push(s.ratio); }
    expect(Math.max(...seen)).toBeLessThanOrEqual(1.5);
    expect(s.ratio).toBe(1.25);
  });
  test('a spell is broken with one second at a very soft picture, then the lowered sharpness; not again for a while', () => {
    const s = new Sharpness(2, 1.25); const out: number[] = [];
    const run = (secs: number, fps: number) => { for (let t = 0; t < secs; t += 1 / fps) { const r = s.feed(1 / fps); if (r !== null) out.push(r); } };
    run(5, 57); run(2.1, 35);
    expect(out).toEqual([Sharpness.DIP]); expect(s.ratio).toBe(1);
    run(1.1, 60);
    expect(out).toEqual([Sharpness.DIP, 1]);
    run(10, 35);                                   // slow again at the floor, too soon for another dip: nothing changes
    expect(out).toEqual([Sharpness.DIP, 1]);
    run(25, 35);                                   // half a minute on, it tries once more
    expect(out.slice(0, 3)).toEqual([Sharpness.DIP, 1, Sharpness.DIP]);
  });
  test('a hidden page moves nothing', () => {
    const s = new Sharpness(1.5);
    for (let i = 0; i < 50; i++) s.feed(0.8);
    expect(s.ratio).toBe(1.5);
  });
});
