import { expect, test } from 'vitest';
import { play, clean, CLEAN } from './helpers';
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
