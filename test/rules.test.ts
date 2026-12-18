import { expect, test } from 'vitest';
import { Run, DEMO_RUN } from '../src/core/run';
import { PIECES } from '../src/core/pieces';
import { makeTerrain } from '../src/core/terrain';

test('a run always begins with the start piece and cannot lose it', () => {
  const run = new Run();
  expect(run.ids).toEqual(['start']);
  expect(run.undo()).toBe(false);
  expect(run.check('start').ok).toBe(false);
});

test('height runs out, and a lift buys it back', () => {
  const run = new Run();
  expect(run.append('spiral-l').ok).toBe(true);
  expect(run.check('spiral-l')).toEqual({ ok: false, why: 'low' });
  expect(run.append('lift').ok).toBe(true);
  expect(run.check('spiral-l').ok).toBe(true);
});

test('however low a run comes down, an air lift and a Twister still fit', () => {
  // Louis's dead end: two chutes and a straight left the run just off the ground, too low even for a lift.
  const stuck = new Run(['start', 'chute', 'chute', 'straight']);
  expect(stuck.ids.length).toBe(4);
  expect(stuck.check('straight')).toEqual({ ok: false, why: 'low' });
  expect(stuck.check('lift').ok).toBe(true);
  expect(stuck.check('tornado').ok).toBe(true);
  // Down from a lift's top with each kind of piece, as far as it goes, then straights until the ground: a lift fits there.
  const downs = PIECES.filter(p => p.cat !== 'lifts' && !p.role).map(p => p.id);
  for (const first of downs) {
    const run = new Run(['start', 'lift']);
    while (run.ids.length < 40 && run.append(first).ok);
    while (run.ids.length < 60 && run.append('straight').ok);
    if (run.check('straight').ok || (run.check('straight') as { why: string }).why !== 'low') continue;
    expect(run.check('lift').ok, `after ${run.ids.join(' ')}`).toBe(true);
  }
});

test('on hilly ground a lift is not refused for ground it rises over (a dead end found by tools/chaos)', () => {
  // Come down low on Rolling hills, near a gentle rise ahead: an air lift and a Twister must still fit.
  const run = new Run(['start', 'camelback', 'straight', 'straight'], 10, [], makeTerrain('hills'));
  expect(run.ids.length).toBe(4);
  expect(run.check('lift')).toEqual({ ok: true });
  expect(run.check('tornado')).toEqual({ ok: true });
  // A lift still may not go into the ground: every point of it clears the ground under that point.
  const after = new Run([...run.ids, 'lift'], 10, [], makeTerrain('hills'));
  expect(after.ids.length).toBe(5);
});

test('pieces may not run into what is already built', () => {
  // Two U-turns the same way bring the track back underneath the start. A lift there would
  // rise straight through the first U-turn.
  const run = new Run(['start', 'uturn-l', 'uturn-l']);
  expect(run.check('lift')).toEqual({ ok: false, why: 'blocked' });
  expect(run.check('curve-r').ok).toBe(true);
});

test('a track may cross over one far enough below it', () => {
  const run = new Run(['start', 'curve-l', 'curve-l', 'curve-l']);
  expect(run.check('long').ok).toBe(true);
});

test('nothing in the way means room: a gumball, well or black hole fits straight after a board or plain track', () => {
  // The gumball's globe hangs back over the joint, and a board's room once kept its full width down its narrowing:
  // padded room met by a hair, and the player saw "no room" with nothing in front of the last piece.
  for (const lead of [['dominoes'], ['pileup'], ['long', 'long'], ['long', 'curve-l'], ['lift'], ['claw']]) expect(new Run(['start', ...lead]).check('gumball').ok, lead.join(' ')).toBe(true);
  for (const id of ['well', 'hole']) for (const lead of ['dominoes', 'pileup']) expect(new Run(['start', lead]).check(id).ok, `${lead} ${id}`).toBe(true);
});

test('nothing goes on after the finish, and undo reopens the run', () => {
  const run = new Run(['start', 'straight', 'finish']);
  expect(run.ended).toBe(true);
  for (const p of PIECES) expect(run.check(p.id).ok).toBe(false);
  expect(run.check('straight')).toEqual({ ok: false, why: 'ended' });
  run.undo();
  expect(run.check('straight').ok).toBe(true);
});

test('the finish tub needs room underneath', () => {
  const run = new Run(['start', 'spiral-l', 'straight', 'straight']);
  expect(run.check('finish')).toEqual({ ok: false, why: 'low' });
});

test('rebuilding from saved ids gives the same run', () => {
  const a = new Run(['start', 'chute', 'uturn-r', 'lift', 'wave', 'finish']);
  const b = new Run(a.ids);
  expect(b.ids).toEqual(a.ids);
  expect(Array.from(b.path.P)).toEqual(Array.from(a.path.P));
});

test('the demo run obeys the rules', () => {
  expect(new Run(DEMO_RUN).ids).toEqual(DEMO_RUN);
});

test('each piece keeps its own paint, through undo and a rebuild', () => {
  const run = new Run(['start', 'straight'], undefined, [null, 0xff0000]);
  run.append('curve-l', 0x00ff00);
  expect(run.colors).toEqual([null, 0xff0000, 0x00ff00]);
  expect(run.colorOf(1)).toBe(0xff0000);
  expect(run.colorOf(0)).not.toBe(run.colorOf(3));        // unpainted pieces cycle through the rainbow
  expect(run.paint(0, 0x0000ff)).toBe(true);
  expect(run.paint(0, 0x0000ff)).toBe(false);             // already that color
  expect(run.paint(9, 0x0000ff)).toBe(false);             // no such piece
  run.undo();
  expect(run.colors).toEqual([0x0000ff, 0xff0000]);
  expect(new Run(run.ids, undefined, run.colors).colors).toEqual(run.colors);
});

// The volcano's clear screen stands well above its cone. A loop or corkscrew straight into a volcano used to pass through
// it, and every marble stopped against it. The screen now takes room (thin blobs: they refuse track, not other pieces' room).
test('the volcano screen takes room: a loop or corkscrew straight into a volcano is refused, ordinary pieces are not', () => {
  for (const lead of [['pileup', 'drop', 'corkscrew'], ['chute', 'chute', 'loop']]) {
    const ids = ['start', ...lead, 'volcano'];
    expect(new Run(ids, 26).ids.length, ids.join(' ')).toBe(ids.length - 1);
  }
  for (const before of ['straight', 'curve-l', 'chute', 'plinko', 'frog', 'pinball']) {
    const ids = ['start', before, 'volcano', 'straight', 'finish'];
    expect(new Run(ids, 26).ids, ids.join(' ')).toEqual(ids);
  }
});
