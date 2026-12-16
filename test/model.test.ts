import { expect, test } from 'vitest';
import { rapier, play } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { pieceGeom } from '../src/core/pieces';

/**
 * Banking and the "too slow" rule both rest on a forecast of marble speed. This checks the
 * forecast against the physics engine itself, so a change to either shows up here.
 */
test('the speed forecast matches the physics engine', async () => {
  const R = await rapier();
  const runs = [['start', 'long', 'long', 'long', 'long', 'finish'], ['start', 'chute', 'chute', 'long', 'finish'], ['start', 'chute', 'spiral-l', 'straight', 'finish'],
    ['start', 'spiral-r', 'straight', 'finish'], ['start', 'chute', 'uturn-l', 'uturn-r', 'curve-l', 'curve-r', 'finish'], ['start', 'long', 'curve-l', 'uturn-r', 'long', 'finish'],
    ['start', 'chute', 'chute', 'loop', 'long', 'finish'], ['start', 'chute', 'chute', 'chute', 'long', 'finish']];
  const report: string[] = [];
  let worst = 0;
  for (const ids of runs) {
    const run = new Run(ids, 30), sw = run.swept, sim = new Sim(R);
    expect(run.ids, ids.join(' ')).toEqual(ids);
    sim.setTrack(sw, run.extras, run.finish);
    const m = sim.spawn()!;
    let next = 1;
    for (let t = 0; t < 90 && next < run.placements.length - 1; t += STEP) {
      sim.step();
      const end = run.placements[next].to;
      if (m.at < end) continue;
      const v = m.body.linvel(), got = (v.x * v.x + v.y * v.y + v.z * v.z) / 9.81, miss = Math.abs(Math.sqrt(sw.q[end]) - Math.sqrt(got));
      worst = Math.max(worst, miss);
      report.push(`${ids[next]} forecast ${sw.q[end].toFixed(2)} got ${got.toFixed(2)}`);
      next++;
    }
    expect(next, 'marble should pass every piece: ' + ids.join(' ')).toBe(run.placements.length - 1);
  }
  // Compared as speed (the square root of q), in units where 1.0 is about 3 board units a second on Earth.
  expect(worst, report.join('\n')).toBeLessThan(0.45);
});

test('the loop needs speed: one chute is not enough, two are', async () => {
  const need = pieceGeom('loop').minQ;
  expect(need).toBeGreaterThan(3.9);
  expect(need).toBeLessThan(4.5);
  expect(new Run(['start']).check('loop')).toEqual({ ok: false, why: 'slow' });
  expect(new Run(['start', 'chute'], 30).check('loop')).toEqual({ ok: false, why: 'slow' });
  expect(new Run(['start', 'chute', 'chute'], 30).check('loop').ok).toBe(true);
  for (const g of [9.81, 1.62, 24.79]) {
    for (const ids of [['start', 'chute', 'chute', 'loop', 'straight', 'finish'], ['start', 'chute', 'chute', 'chute', 'loop', 'curve-l', 'finish'], ['start', 'long', 'chute', 'chute', 'loop', 'wave', 'finish']]) {
      const out = await play(ids, g, 6, 30);
      expect(out, `${ids.join(' ')} at g=${g}`).toMatchObject({ home: 6, strays: 0, bad: false });
    }
  }
  // Slower than the rule allows still gets round: the rule has slack in it.
  for (const g of [9.81, 1.62, 24.79]) {
    const run = new Run(['start', 'chute'], 30);
    run.append('loop', null, true); run.append('straight', null, true); run.append('finish', null, true);
    const R = await rapier(), sim = new Sim(R);
    sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish);
    sim.spawn();
    for (let t = 0; t < 60 * Math.sqrt(9.81 / g) && !sim.home; t += STEP) sim.step();
    expect(sim.home, `one chute, forced loop, g=${g}`).toBe(1);
  }
});

/**
 * On a straight crest after a fast lead-in (the top of a chute after a big drop) a marble is thrown up off the floor. With
 * no sideways push there, banking took its side from the sign of a rounding error and tilted the trough up to 60 degrees.
 * A stretch that is straight in plan (and well clear of any turn, since banking is smoothed along the track) stays level.
 */
test('straight stretches are not banked, however fast marbles arrive', () => {
  const leads = [['drop'], ['drop', 'drop'], ['chute', 'chute'], ['chute', 'chute', 'chute'], ['drop', 'chute'], ['curve-l', 'drop'], ['uturn-r', 'chute', 'chute']];
  const straight = ['straight', 'long', 'chute', 'wave', 'drop', 'camelback'];
  let checked = 0;
  for (const lead of leads) for (const id of straight) {
    const ids = ['start', ...lead, id, 'straight'], run = new Run(ids, 34);
    if (run.ids.length !== ids.length) continue;
    const sw = run.swept;
    for (let i = 10; i < sw.n - 10; i++) {
      let plain = true;
      for (let k = i - 10; k <= i + 10 && plain; k++) if (Math.abs(sw.kh[k]) > 1e-3 || sw.brk[k]) plain = false;
      if (!plain) continue;
      checked++;
      expect(Math.abs(sw.bank[i]) * 180 / Math.PI, `${ids.join(' ')}: sample ${i} (${ids[sw.piece[i]]}, q ${sw.q[i].toFixed(2)})`).toBeLessThan(3);
    }
  }
  expect(checked).toBeGreaterThan(500);
});
