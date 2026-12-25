import { expect, test } from 'vitest';
import { play, pace, clean, CLEAN, rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Gate, Wheel } from '../src/core/machines';
import { WORLDS } from '../src/core/constants';
import { WALTZ, readPart } from '../src/audio';

test('one marble on its own is enough to flush the toilet', async () => {
  for (const w of Object.values(WORLDS)) {
    const out = await play(['start', 'straight', 'toilet', 'straight', 'finish'], w.g, 1, 16);
    expect(clean(out), `${w.label}: ${JSON.stringify(out)}`).toEqual(CLEAN(1));
    expect(out.events.flush, `${w.label}: ${JSON.stringify(out)}`).toBe(1);
  }
});

test('marbles wait for a Ferris wheel bucket, drop into it, ride over the top and carry on', async () => {
  for (const w of Object.values(WORLDS)) {
    const out = await play(['start', 'straight', 'wheel', 'straight', 'finish'], w.g, 8, 22);
    expect(clean(out), `${w.label}: ${JSON.stringify(out)}`).toEqual(CLEAN(8));
    expect(out.events.load, `${w.label}: ${JSON.stringify(out)}`).toBe(8);       // each one went through the trapdoor, one at a time
  }
});

test('a crowd of marbles gets through a feeder without jamming', async () => {
  // Twenty marbles arrive far faster than the drums can take them, so they pile up behind the feeder.
  const out = await play(['start', 'toilet', 'lift', 'drums', 'curve-l', 'finish'], WORLDS.earth.g, 20, 26);
  expect(clean(out), JSON.stringify(out)).toEqual(CLEAN(20));
  expect(out.events.drum5, JSON.stringify(out)).toBe(20);
});

test('the Ferris wheel tune is written in whole bars, and every part is the same length', () => {
  expect(readPart('E4/4 G4+C5/8 r/4')).toEqual({ steps: 16, notes: [{ at: 0, len: 4, freqs: [expect.closeTo(329.63, 1)], vel: 1 }, { at: 4, len: 8, freqs: [expect.closeTo(392, 1), expect.closeTo(523.25, 1)], vel: 1 }] });
  const lengths = WALTZ.parts.map(p => readPart(p.ev).steps);
  expect(lengths).toEqual([288, 288, 288]);                                     // 24 bars of three beats, in sixteenths
});

test('a feeder keeps a brisk pace through a burst of marbles', async () => {
  // Measured when this was written: 1.4 to 1.8 seconds a marble for the drums, 2.1 to 2.7 for the wheel (which waits for buckets).
  for (const w of Object.values(WORLDS)) {
    const drums = await pace(['start', 'straight', 'drums', 'straight', 'finish'], w.g, 10);
    expect(drums.home, `${w.label}: ${JSON.stringify(drums)}`).toBe(10);
    expect(drums.mean, `${w.label}: ${JSON.stringify(drums)}`).toBeLessThan(2.4);
    const wheel = await pace(['start', 'straight', 'wheel', 'straight', 'finish'], w.g, 10);
    expect(wheel.home, `${w.label}: ${JSON.stringify(wheel)}`).toBe(10);
    expect(wheel.mean, `${w.label}: ${JSON.stringify(wheel)}`).toBeLessThan(3.4);
  }
});

test('the Ferris wheel counts as busy (its music plays) only while it carries a marble, and a little after', async () => {
  const R = await rapier(), run = new Run(['start', 'straight', 'wheel', 'straight', 'finish'], 22), sim = new Sim(R);
  sim.setGravity(WORLDS.earth.g);
  sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  const wheel = () => sim.machines.find(m => m instanceof Wheel) as Wheel;
  for (let t = 0; t < 3; t += STEP) sim.step();
  expect(wheel().busy, 'a newly built wheel with nobody on it').toBe(false);
  sim.setTrack(run.swept, run.extras, run.finish, run.machines);           // what adding a piece does
  sim.step();
  expect(wheel().busy, 'rebuilding the track does not set it off').toBe(false);
  sim.spawn();
  let wasBusy = false, t = 0;
  for (; t < 60 && sim.home < 1; t += STEP) { sim.step(); wasBusy ||= wheel().busy; }
  expect(sim.home).toBe(1);
  expect(wasBusy).toBe(true);
  for (let k = 0; k < 4 / STEP; k++) sim.step();
  expect(wheel().busy, 'quiet again once the marble has gone').toBe(false);
});

test('a gumball machine takes a coin and a turn of the dial for each marble, and every marble gets home', async () => {
  for (const ids of [['start', 'straight', 'gumball', 'straight', 'finish'], ['start', 'lift', 'gumball', 'gumball', 'curve-l', 'finish']]) {
    for (const w of Object.values(WORLDS)) {
      const out = await play(ids, w.g, 6, 22), about = `${ids.join(' ')} on ${w.label}: ${JSON.stringify(out)}`, n = ids.filter(i => i === 'gumball').length;
      expect(clean(out), about).toEqual(CLEAN(6));
      expect(out.events.coin, about).toBe(6 * n);
      expect(out.events.crank, about).toBe(6 * n);
    }
  }
}, 600_000);

test('tornado, lazy Susan and hamster wheel each carry every marble home, alone and twice in a row', async () => {
  const runs = [
    ['start', 'straight', 'tornado', 'straight', 'finish'], ['start', 'chute', 'tornado', 'curve-l', 'tornado', 'chute', 'finish'],
    ['start', 'straight', 'susan', 'straight', 'finish'], ['start', 'chute', 'susan', 'susan', 'curve-r', 'finish'],
    ['start', 'straight', 'hamster', 'straight', 'finish'],
  ];
  for (const ids of runs) for (const w of Object.values(WORLDS)) {
    const out = await play(ids, w.g, 6, 16);
    expect(clean(out), `${ids.join(' ')} on ${w.label}: ${JSON.stringify(out)}`).toEqual(CLEAN(6));
  }
}, 900_000);

test('the bullfrog carries mouthfuls round, croaking on every hop, and spits every marble out', async () => {
  for (const w of Object.values(WORLDS)) for (const ids of [['start', 'straight', 'frog', 'straight', 'finish'], ['start', 'chute', 'frog', 'finish']]) {
    const out = await play(ids, w.g, 6, 16);
    expect(clean(out), `${ids.join(' ')} on ${w.label}: ${JSON.stringify(out)}`).toEqual(CLEAN(6));
    expect(out.events.spit, 'spits').toBeGreaterThanOrEqual(2);
    expect(out.events.croak, 'croaks').toBeGreaterThanOrEqual(6 * out.events.spit - 2);
  }
}, 900000);

test('pinball: bumpers ding, lanes light, flippers knock marbles back up the table, and every marble gets home', async () => {
  let flips = 0;
  for (const w of Object.values(WORLDS)) {
    const out = await play(['start', 'chute', 'pinball', 'finish'], w.g, 6, 16);
    expect(clean(out), `${w.label}: ${JSON.stringify(out)}`).toEqual(CLEAN(6));
    expect(out.events.bumper, 'dings').toBeGreaterThanOrEqual(4);
    expect(out.events.lane, 'lanes').toBeGreaterThanOrEqual(1);
    flips += out.events.flip ?? 0;
  }
  expect(flips, 'flips').toBeGreaterThanOrEqual(2);
}, 600000);

test('the volcano rumbles, erupts, and every marble lands on the cone and rolls round the moat home', async () => {
  for (const w of Object.values(WORLDS)) for (const ids of [['start', 'straight', 'volcano', 'straight', 'finish'], ['start', 'chute', 'volcano', 'finish']]) {
    const out = await play(ids, w.g, 6, 16);
    expect(clean(out), `${ids.join(' ')} on ${w.label}: ${JSON.stringify(out)}`).toEqual(CLEAN(6));
    expect(out.events.erupt, 'eruptions').toBeGreaterThanOrEqual(1);
  }
}, 900000);

test('rebuilding the track (what adding or changing a piece does) keeps every mechanism working', async () => {
  // Machines adopt their old selves' state. Asking an old barrier, whose collider went with the old track, crashed
  // Rapier ("unreachable") for the bullfrog, trebuchet and jack-in-the-box, and for any feeder's meter.
  for (const id of ['frog', 'trebuchet', 'jack', 'drums', 'susan', 'wheel', 'gumball', 'rocket', 'claw', 'gondola', 'duck']) {
    const R = await rapier(), run = new Run(['start', 'straight', id, 'straight', 'finish'], 22), sim = new Sim(R);
    sim.setGravity(WORLDS.earth.g);
    sim.setTrack(run.swept, run.extras, run.finish, run.machines);
    sim.spawn();
    for (let t = 0; t < 4; t += STEP) sim.step();
    sim.setTrack(run.swept, run.extras, run.finish, run.machines);
    for (let t = 0; t < 60 && sim.home < 1; t += STEP) sim.step();
    expect(sim.home, id).toBe(1);
  }
});

test('taking the marbles off at any moment (Stop) leaves every mechanism working', async () => {
  // A mechanism that remembers a marble must let go of it when it is taken off: asking a removed body where it is crashes
  // Rapier ("unreachable") and the game with it. The volcano mid-blast and the gumball machine's hand did (play-test,
  // 2026-12-24).
  for (const id of ['volcano', 'gumball', 'hole', 'trampoline', 'trebuchet', 'rocket', 'claw', 'duck', 'gondola', 'jack', 'frog']) {
    const R = await rapier(), run = new Run(['start', 'straight', id, 'straight', 'finish'], 22), sim = new Sim(R);
    sim.setGravity(WORLDS.jupiter.g);
    sim.setTrack(run.swept, run.extras, run.finish, run.machines);
    const gate = sim.machines.find(m => m instanceof Gate) as Gate;
    // Every quarter of a second through the first marbles' visit.
    for (let at = 2; at < 8; at += 0.25) {
      gate.race(sim, 6);
      for (let t = 0; t < at; t += STEP) sim.step();
      sim.clearMarbles();
      expect(() => { for (let t = 0; t < 1.2; t += STEP) sim.step(); }, `${id}, stopped at ${at} s`).not.toThrow();
    }
  }
}, 900000);
