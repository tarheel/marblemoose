import { expect, test } from 'vitest';
import { play, pace, clean, CLEAN } from './helpers';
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
