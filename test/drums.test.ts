import { expect, test } from 'vitest';
import { rapier, play, clean, CLEAN } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { DRUM_PADS, BOUNCERS, TRAMP, resetPieceCache } from '../src/core/pieces';
import { WORLDS, MR } from '../src/core/constants';

/** Drops one marble through a drum set and reports where each bounce landed, relative to the middle of the pad it hit. */
async function bounces(g: number, id = 'drums') {
  const R = await rapier();
  const run = new Run(['start'], 12); run.append(id, null, true);
  const spec = run.machines.find(m => m.kind === 'drums')!, sim = new Sim(R);
  if (spec.kind !== 'drums') throw new Error('no drums');
  sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  const m = sim.spawn()!, hits: { pad: number; off: number; side: number }[] = [];
  let was = 0;
  for (let t = 0; t < 40 * Math.sqrt(9.81 / g); t += STEP) {
    sim.step();
    const p = m.body.translation(), vy = m.body.linvel().y, last = spec.pads[spec.pads.length - 1];
    if (was < -0.3 * sim.scale && vy > 0 && p.y < spec.floorY - 0.3 && p.y > last.y - 0.1) hits.push({ pad: hits.length, off: p.x - spec.pads[hits.length]?.x, side: p.z - spec.pads[hits.length]?.z });
    was = vy;
    if (p.y < last.y - 1.5) break;
  }
  return hits;
}

test('a marble dropped from rest hits every drum once, near its middle, on every world, curving round the kit', async () => {
  for (const id of Object.keys(BOUNCERS)) for (const w of Object.values(WORLDS)) {
    const hits = await bounces(w.g, id);
    expect(hits.length, `${id} on ${w.label}: ${JSON.stringify(hits)}`).toBe(BOUNCERS[id].pads.length);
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

test('on the trampoline every marble bounces on the spot, is thrown over the net, and gets home', async () => {
  for (const ids of [['start', 'straight', 'trampoline', 'straight', 'finish'], ['start', 'lift', 'trampoline', 'drums', 'curve-r', 'finish']]) {
    for (const w of Object.values(WORLDS)) {
      const out = await play(ids, w.g, 8, 24), about = `${ids.join(' ')} on ${w.label}: ${JSON.stringify(out)}`;
      expect(clean(out), about).toEqual(CLEAN(8));
      // boing0 and boing1 are the bounces on the spot, boing2 the big throw: once each per marble.
      for (let k = 0; k <= TRAMP.bounces; k++) expect(out.events['boing' + k], `boing ${k}, ${about}`).toBe(8);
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
 * Re-measuring a layout: VITE_CALIBRATE=drums npx vitest run test/drums.test.ts
 * Moves every pad after the first out of the way, then brings them back one at a time to
 * where a marble on Earth comes down (x and z: the side leans curve its path), and prints the numbers for DRUM_PADS and DRUM_TRAY.
 */
test.skipIf(!import.meta.env.VITE_CALIBRATE)('measure where the pads belong', async () => {
  const R = await rapier(), id = import.meta.env.VITE_CALIBRATE === '1' ? 'drums' : import.meta.env.VITE_CALIBRATE, { pads: PADS, tray: TRAY } = BOUNCERS[id];
  const flight = async () => {
    resetPieceCache();
    const run = new Run(['start'], 12); run.append(id, null, true);
    const spec = run.machines.find(m => m.kind === 'drums')!, sim = new Sim(R);
    if (spec.kind !== 'drums') throw new Error('no drums');
    sim.setTrack(run.swept, run.extras, run.finish, run.machines);
    const m = sim.spawn()!, path: { x: number; y: number; z: number; vy: number }[] = [], hits: number[] = [];
    for (let t = 0; t < 40; t += STEP) {
      sim.step();
      const p = m.body.translation(), q = { x: p.x - spec.wait.x, y: p.y - spec.floorY, z: p.z - spec.wait.z, vy: m.body.linvel().y };
      if (path.length && path[path.length - 1].vy < -0.3 && q.vy > 0 && q.y < -0.3) hits.push(path.length);
      path.push(q);
      if (p.y < 0.4) break;
    }
    /** Where the marble is when it comes down through height y after its nth bounce. */
    return (n: number, y: number) => { for (let i = (hits[n] ?? 1e9) + 2; i < path.length; i++) if (path[i].vy < 0 && path[i].y <= y) return path[i]; return { x: NaN, z: NaN }; };
  };
  for (let k = 1; k < PADS.length; k++) { PADS[k].x = 99 + k; PADS[k].z = 0; }
  TRAY.from = 150; TRAY.to = 152.6;
  for (let k = 1; k < PADS.length; k++) { const q = (await flight())(k - 1, PADS[k].y + MR); PADS[k].x = +q.x.toFixed(2); PADS[k].z = +q.z.toFixed(2); }
  const last = PADS[PADS.length - 1], lands = (await flight())(PADS.length - 1, last.y - TRAY.below + 0.35);
  console.log('CAL', id, 'pads x, z', JSON.stringify(PADS.map(p => [p.x, p.z])), '| marble reaches tray height at', lands.x.toFixed(2), lands.z.toFixed(2));
  resetPieceCache();
});
