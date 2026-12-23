import { SIGHT_OF } from '../src/core/railSights';
import { describe, expect, it, test } from 'vitest';
import { Run, EditResult } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Gate } from '../src/core/machines';
import { G0, WORLDS } from '../src/core/constants';
import { rapier } from './helpers';

// Deleting, swapping and inserting a piece in the middle of a run: the rest is re-laid by the same rules as adding,
// and a change that leaves a later piece without a place is refused with that piece and the reason.

const BASE = ['start', 'chute', 'curve-l', 'lift', 'spiral-l', 'straight', 'finish'];
/** Everything about a run that an edit could change, as text. */
const snap = (r: Run) => JSON.stringify({ ids: r.ids, colors: r.colors, P: Array.from(r.path.P), lines: r.lines, at: r.placements.map(p => [p.at, p.from, p.to, p.railFrom]), m: r.machines.length });
const ok = (r: EditResult) => { if (!r.ok) throw new Error(`refused: ${r.why} at ${r.at} (${r.id})`); return r.run; };
/** The edited run must be exactly the run built from scratch with the same pieces. */
const same = (r: Run) => expect(snap(r)).toBe(snap(new Run(r.ids, r.startHeight, r.colors)));

describe('delete in the middle', () => {
  const run = new Run(BASE);
  test.each([[1, 'first'], [2, 'middle'], [6, 'last']])('at %i (%s)', i => {
    const before = snap(run), out = ok(run.removeAt(i));
    expect(out.ids).toEqual(BASE.filter((_, k) => k !== i));
    same(out);
    expect(snap(run)).toBe(before);                                      // the original is untouched
  });
  test('the start cannot be deleted', () => {
    expect(run.deleteSpan(0)).toBeNull();
    expect(run.removeAt(0).ok).toBe(false);
  });
});

describe('swap in the middle', () => {
  const run = new Run(BASE);
  test.each([[1, 'straight'], [2, 'curve-r'], [5, 'long'], [6, 'straight']])('piece %i for %s', (i, id) => {
    const out = ok(run.replaceAt(i, id));
    expect(out.ids).toEqual(BASE.map((x, k) => (k === i ? id : x)));
    same(out);
  });
  test('choices: ordinary pieces (with the finish), never stations, the start or line pieces', () => {
    const ch = run.swapChoices(2);
    expect(ch).toContain('finish'); expect(ch).toContain('loop'); expect(ch).not.toContain('curve-l');
    for (const id of ['start', 'station', 'coaster', 'rail', 'cst-lift', 'station-end']) expect(ch).not.toContain(id);
    expect(run.swapChoices(0)).toEqual([]);
  });
});

describe('insert in the middle', () => {
  test('a piece goes in after the chosen one, in the given paint', () => {
    const run = new Run(BASE), out = ok(run.insertAfter(1, 'straight', 0xff0000));
    expect(out.ids).toEqual(['start', 'chute', 'straight', ...BASE.slice(2)]);
    expect(out.colors[2]).toBe(0xff0000);
    same(out);
    expect(run.insertChoices(1)).not.toContain('finish');
  });
  test('at the Finish it goes in front, and the Finish stays last', () => {
    const run = new Run(BASE), out = ok(run.insertAfter(6, 'straight'));
    expect(out.ids).toEqual([...BASE.slice(0, 6), 'straight', 'finish']);
    same(out);
    expect(run.insertChoices(6)).not.toContain('finish');
    expect(run.insertAfter(6, 'loop')).toMatchObject({ ok: false, at: 6, id: 'loop' });
  });
  test('after the last piece of an unfinished run it is plain adding', () => {
    const run = new Run(['start', 'chute', 'straight']);
    expect(run.insertChoices(2)).toEqual(expect.arrayContaining(['straight', 'finish', 'station', 'coaster']));
    expect(run.insertChoices(2)).not.toContain('rail');
    expect(ok(run.insertAfter(2, 'finish')).ids).toEqual(['start', 'chute', 'straight', 'finish']);
    expect(new Run(['start', 'straight', 'station', 'rail']).insertChoices(3)).toContain('station-end');
  });
});

describe('refusals', () => {
  test('taking out a lift: the next piece is too low, named by its place, and nothing changes', () => {
    const run = new Run(BASE), before = snap(run);
    const r = run.removeAt(3);
    expect(r).toEqual({ ok: false, why: 'low', at: 3, id: 'spiral-l' });
    expect(snap(run)).toBe(before);
  });
  test('a loop after the chutes that fed it is too slow', () => {
    const run = new Run(['start', 'chute', 'chute', 'loop', 'straight', 'finish'], 22);
    expect(run.ids.length).toBe(6);
    expect(run.removeAt(2)).toEqual({ ok: false, why: 'slow', at: 2, id: 'loop' });
    expect(run.replaceAt(1, 'straight')).toEqual({ ok: false, why: 'slow', at: 3, id: 'loop' });
  });
  test('a swap that would itself not fit is refused at its own place', () => {
    const run = new Run(['start', 'straight', 'straight', 'finish']);
    expect(run.replaceAt(1, 'loop')).toEqual({ ok: false, why: 'slow', at: 1, id: 'loop' });
    expect(run.replaceAt(1, 'finish')).toEqual({ ok: false, why: 'ended', at: 2, id: 'straight' });
  });
});

describe('lines', () => {
  const RAIL = ['start', 'straight', 'station', 'rail', 'rail-l', 'rail-long', 'station-end', 'straight', 'finish'];
  /** Started higher than play does, so height is never what refuses. */
  const COAST = ['start', 'chute', 'coaster', 'cst-lift', 'cst-drop', 'cst-loop', 'cst-r', 'cst-end', 'straight', 'finish'];
  test('both stations take the whole railway with them', () => {
    const run = new Run(RAIL);
    expect(run.ids).toEqual(RAIL);
    expect(run.deleteSpan(2)).toEqual([2, 7]);
    expect(run.deleteSpan(6)).toEqual([2, 7]);
    expect(run.deleteSpan(4)).toEqual([4, 5]);
    same(ok(run.removeAt(6)));
    expect(ok(run.removeAt(2)).ids).toEqual(['start', 'straight', 'straight', 'finish']);
  });
  test('a rail piece swaps only for another piece of its line, and stations not at all', () => {
    const SIGHTS = Object.keys(SIGHT_OF);      // crossings, signals and the like: straight rails too
    const run = new Run(RAIL);
    expect(run.swapChoices(4).sort()).toEqual(['rail', 'rail-down', 'rail-long', 'rail-r', 'rail-up', ...SIGHTS].sort());
    expect(run.swapChoices(2)).toEqual([]);
    expect(run.swapChoices(6)).toEqual([]);
    expect(run.replaceAt(4, 'straight').ok).toBe(false);
    expect(run.replaceAt(4, 'cst-l').ok).toBe(false);
    const out = ok(run.replaceAt(4, 'rail-r'));
    expect(out.lines[0]).toMatchObject({ kind: 'rail', from: 2, to: 6 });
    same(out);
    expect(run.insertChoices(3).sort()).toEqual(['rail', 'rail-down', 'rail-l', 'rail-long', 'rail-r', 'rail-up', ...SIGHTS].sort());
    expect(run.insertChoices(6)).toContain('straight');
  });
  test('a line keeps at least one piece between its stations', () => {
    const run = new Run(['start', 'straight', 'station', 'rail', 'station-end', 'straight', 'finish']);
    expect(run.removeAt(3)).toEqual({ ok: false, why: 'short', at: 3, id: 'station-end' });
  });
  test('coaster: taking out the drop leaves the loop too slow; the lift hill leaves the drop too low', () => {
    const run = new Run(COAST, 22);
    expect(run.ids).toEqual(COAST);
    expect(run.swapChoices(4)).not.toContain('rail');
    expect(run.removeAt(4)).toEqual({ ok: false, why: 'slow', at: 4, id: 'cst-loop' });
    expect(run.deleteSpan(7)).toEqual([2, 8]);
    same(ok(run.removeAt(6)));
    same(ok(run.removeAt(2)));
  });
  test('an unfinished line goes to the end of the run', () => {
    const run = new Run(['start', 'straight', 'station', 'rail', 'rail-l']);
    expect(run.deleteSpan(3)).toEqual([3, 4]);
    expect(run.deleteSpan(2)).toEqual([2, 5]);
  });
});

test('paint stays with its piece when something before it goes', () => {
  const colors = [null, 1, 2, 3, 4, 5, 6];
  const run = new Run(BASE, undefined, colors);
  expect(ok(run.removeAt(2)).colors).toEqual([null, 1, 3, 4, 5, 6]);
  expect(ok(run.replaceAt(2, 'curve-r')).colors).toEqual(colors);        // a swapped-in piece keeps the paint of the one it replaces
  const out = ok(run.removeAt(2));
  expect(new Run(out.ids, undefined, out.colors).colors).toEqual(out.colors);   // and a save of it loads the same
});

test('which changes count as in the middle', () => {
  expect(Run.midChange(['start', 'a', 'b'], ['start', 'a', 'b', 'c'])).toBe(false);
  expect(Run.midChange(['start', 'a', 'b'], ['start', 'a'])).toBe(false);
  expect(Run.midChange(['start', 'a', 'b'], ['start', 'a', 'b'])).toBe(false);
  expect(Run.midChange(['start', 'a', 'b'], ['start', 'b'])).toBe(true);
  expect(Run.midChange(['start', 'a', 'b'], ['start', 'a', 'c'])).toBe(true);
});

/** Races ten marbles down a run that is already built, at Jupiter's gravity (what play uses). */
async function raceOn(sim: Sim) {
  const gate = sim.machines.find(m => m instanceof Gate) as Gate;
  expect(gate.ready(sim)).toBe(true);
  gate.race(sim, 10);
  const scale = Math.sqrt(G0 / sim.g);
  let t = 0, lost = 0;
  while (t < 120 * scale && sim.home < 10) { sim.step(); t += STEP; sim.events.length = 0; }
  for (const m of sim.marbles) if (!m.home && m.body.translation().y < 0.4) lost++;
  return { home: sim.home, lost };
}
async function simFor(run: Run) {
  const sim = new Sim(await rapier());
  sim.setGravity(WORLDS.jupiter.g);
  sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  return sim;
}

describe('edited runs race', () => {
  const cases: [string, (r: Run) => EditResult][] = [
    ['curve swapped the other way', r => r.replaceAt(2, 'curve-r')],
    ['chute deleted', r => r.removeAt(1)],
    ['pile-up put in after the lift', r => r.insertAfter(3, 'pileup')],
  ];
  for (const [label, edit] of cases) it(`${label}: all ten home`, async () => {
    const run = ok(edit(new Run(BASE)));
    expect(await raceOn(await simFor(run))).toEqual({ home: 10, lost: 0 });
  });

  it('a change in the middle during a race sends everyone back, and the next race is clean', async () => {
    const run = new Run(BASE), sim = await simFor(run);
    (sim.machines.find(m => m instanceof Gate) as Gate).race(sim, 10);
    for (let t = 0; t < 4; t += STEP) sim.step();
    expect(sim.marbles.length).toBe(10);
    const next = ok(run.removeAt(2)), old = [...sim.machines];
    // What the game does for a change in the middle: take the marbles off, and build the mechanisms afresh.
    expect(Run.midChange(run.ids, next.ids)).toBe(true);
    sim.clearMarbles();
    sim.setTrack(next.swept, next.extras, next.finish, next.machines, true);
    expect(sim.marbles.length).toBe(0);
    expect(sim.machines.some(m => old.includes(m))).toBe(false);
    expect(await raceOn(sim)).toEqual({ home: 10, lost: 0 });
  });
});

// A piece added after a trebuchet, jack-in-the-box or bullfrog re-lays the track, and the rebuilt machine takes over the
// old one's state. It used to ask the old barrier (a collider that went with the old track) whether it was up: the
// physics engine failed for good, and the game froze (found by the owner: Clear, Trebuchet, Rocket).
test.each(['trebuchet', 'jack', 'frog'])('adding a piece after a %s keeps the physics working', async id => {
  const R = await rapier(), run = new Run(['start', id]), sim = new Sim(R);
  expect(run.ids).toEqual(['start', id]);
  sim.setGravity(WORLDS.jupiter.g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  for (let i = 0; i < 30; i++) sim.step();
  for (const next of ['rocket', 'straight']) {
    if (!run.append(next).ok) continue;
    sim.setTrack(run.swept, run.extras, run.finish, run.machines);
    for (let i = 0; i < 30; i++) sim.step();
  }
  expect(run.ids.length).toBeGreaterThan(2);
});
