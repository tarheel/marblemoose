import { expect, test } from 'vitest';
import { rapier, play, clean, CLEAN } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { DRUM_PADS, DRUM_TRAY, resetPieceCache } from '../src/core/pieces';
import { WORLDS, MR } from '../src/core/constants';

/** Drops one marble through a drum set and reports where each bounce landed, relative to the middle of the pad it hit. */
async function bounces(g: number) {
  const R = await rapier();
  const run = new Run(['start'], 12); run.append('drums', null, true);
  const spec = run.machines[0], sim = new Sim(R);
  if (spec.kind !== 'drums') throw new Error('no drums');
  sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  const m = sim.spawn()!, hits: { pad: number; off: number; side: number }[] = [];
  let was = 0;
  for (let t = 0; t < 40 * Math.sqrt(9.81 / g); t += STEP) {
    sim.step();
    const p = m.body.translation(), vy = m.body.linvel().y, last = spec.pads[spec.pads.length - 1];
    if (was < -0.3 * sim.scale && vy > 0 && p.y < spec.floorY - 0.3 && p.y > last.y - 0.1) hits.push({ pad: hits.length, off: p.x - spec.pads[hits.length]?.x, side: p.z - spec.wait.z });
    was = vy;
    if (p.y < last.y - 1.5) break;
  }
  return hits;
}

test('a marble dropped from rest hits every drum once, near its middle, on every world', async () => {
  for (const w of Object.values(WORLDS)) {
    const hits = await bounces(w.g);
    expect(hits.length, `${w.label}: ${JSON.stringify(hits)}`).toBe(DRUM_PADS.length);
    for (const h of hits) {
      // The pads sit where the engine lands a marble. If this fails, the engine or the tuning moved: re-measure DRUM_PADS.
      expect(Math.abs(h.off), `${w.label} pad ${h.pad} lands ${h.off.toFixed(2)} from its middle`).toBeLessThan(0.15);
      expect(Math.abs(h.side), `${w.label} pad ${h.pad} drifts ${h.side.toFixed(2)} sideways`).toBeLessThan(0.25);
    }
  }
});

test('in a stream of marbles, slow or fast, every marble plays every drum', async () => {
  for (const ids of [['start', 'straight', 'drums', 'straight', 'finish'], ['start', 'chute', 'chute', 'drums', 'straight', 'finish'], ['start', 'toilet', 'lift', 'drums', 'curve-l', 'finish']]) {
    for (const w of Object.values(WORLDS)) {
      const out = await play(ids, w.g, 8, 22), about = `${ids.join(' ')} on ${w.label}: ${JSON.stringify(out)}`;
      expect(clean(out), about).toEqual(CLEAN(8));
      for (let k = 0; k < DRUM_PADS.length; k++) expect(out.events['drum' + k], `pad ${k}, ${about}`).toBe(8);
    }
  }
});

test('two drum sets in a row both work', async () => {
  for (const w of Object.values(WORLDS)) {
    const out = await play(['start', 'lift', 'drums', 'drums', 'finish'], w.g, 6, 22);
    expect(clean(out), `${w.label}: ${JSON.stringify(out)}`).toEqual(CLEAN(6));
    expect(out.events.drum5, `${w.label}: ${JSON.stringify(out)}`).toBe(12);
  }
});

/*
 * Re-measuring the drum layout: VITE_CALIBRATE=1 npx vitest run test/drums.test.ts
 * Moves every pad after the first out of the way, then brings them back one at a time to
 * where a marble on Earth comes down, and prints the numbers for DRUM_PADS and DRUM_TRAY.
 */
test.skipIf(!import.meta.env.VITE_CALIBRATE)('measure where the pads belong', async () => {
  const R = await rapier();
  const flight = async () => {
    resetPieceCache();
    const run = new Run(['start'], 12); run.append('drums', null, true);
    const spec = run.machines[0], sim = new Sim(R);
    if (spec.kind !== 'drums') throw new Error('no drums');
    sim.setTrack(run.swept, run.extras, run.finish, run.machines);
    const m = sim.spawn()!, path: { x: number; y: number; vy: number }[] = [], hits: number[] = [];
    for (let t = 0; t < 40; t += STEP) {
      sim.step();
      const p = m.body.translation(), q = { x: p.x - spec.wait.x, y: p.y - spec.floorY, vy: m.body.linvel().y };
      if (path.length && path[path.length - 1].vy < -0.3 && q.vy > 0 && q.y < -0.3) hits.push(path.length);
      path.push(q);
      if (p.y < 0.4) break;
    }
    /** Where the marble is when it comes down through height y after its nth bounce. */
    return (n: number, y: number) => { for (let i = (hits[n] ?? 1e9) + 2; i < path.length; i++) if (path[i].vy < 0 && path[i].y <= y) return path[i].x; return NaN; };
  };
  for (let k = 1; k < DRUM_PADS.length; k++) DRUM_PADS[k].x = 99 + k;
  DRUM_TRAY.from = 150; DRUM_TRAY.to = 152.6;
  for (let k = 1; k < DRUM_PADS.length; k++) DRUM_PADS[k].x = +(await flight())(k - 1, DRUM_PADS[k].y + MR).toFixed(2);
  const last = DRUM_PADS[DRUM_PADS.length - 1], lands = (await flight())(DRUM_PADS.length - 1, last.y - DRUM_TRAY.below + 0.35);
  console.log('CAL pads x', JSON.stringify(DRUM_PADS.map(p => p.x)), '| marble reaches tray height at x', lands.toFixed(2));
  resetPieceCache();
});
