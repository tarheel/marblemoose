import { expect, test } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP, type Marble } from '../src/core/sim';
import { Trebuchet, Jack, Gate } from '../src/core/machines';
import { TREB, JACK, jackLayout } from '../src/core/pieces';
import { WEASEL, readMidi, RANGES } from '../src/music';
import { WORLDS, G0 } from '../src/core/constants';

declare const process: { env: Record<string, string | undefined> };

/**
 * Throws marbles one at a time with the trebuchet and reports where each first came down, relative to the funnel's middle:
 * how far past it (across the track, the way it is thrown), how far along the track, and how far below the rim.
 */
async function throws(g: number, n: number) {
  const R = await rapier(), run = new Run(['start', 'straight', 'trebuchet', 'straight', 'finish'], 16), sim = new Sim(R);
  sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  const tr = sim.machines.find(m => m instanceof Trebuchet) as Trebuchet, f = tr.spec.funnel, c = Math.cos(tr.spec.yaw), s = Math.sin(tr.spec.yaw);
  const landed: { past: number; along: number; below: number }[] = [], flying = new Map<Marble, number>();
  let spawned = 0, was = '';
  for (let t = 0; t < 30 * n * Math.sqrt(G0 / g) && sim.home < n; t += STEP) {
    if (spawned < n && t > spawned * 4 * Math.sqrt(G0 / g) && sim.spawn()) spawned++;
    const cup = tr.phase === 'throw' ? tr.inCup(sim) : [];
    sim.step(); sim.events.length = 0;
    if (was === 'throw' && tr.phase === 'hold') for (const m of cup) flying.set(m, 0);
    was = tr.phase;
    for (const [m, prev] of flying) {
      const v = m.body.linvel(), sp = Math.hypot(v.x, v.y, v.z);
      if (prev > 0 && sp < 0.7 * prev) {
        const p = m.body.translation(), dx = p.x - f.x, dz = p.z - f.z;
        landed.push({ past: -dx * s + dz * c, along: dx * c + dz * s, below: f.y - p.y });
        flying.delete(m);
      } else flying.set(m, sp);
    }
  }
  return { landed, home: sim.home };
}

test('the trebuchet throws every marble the same way, into the funnel, on every world', async () => {
  for (const w of Object.values(WORLDS)) {
    const { landed, home } = await throws(w.g, 3);
    // VITE_CALIBRATE=trebuchet prints where marbles land, for TREB.fit (the funnel is placed by a forecast of the flight).
    if (process.env.VITE_CALIBRATE === 'trebuchet') console.log(w.label, JSON.stringify(landed));
    expect(home, w.label).toBe(3);
    expect(landed.length, w.label).toBe(3);
    for (const l of landed) {
      expect(Math.abs(l.past - TREB.funnel.aim), `${w.label}: ${JSON.stringify(l)}`).toBeLessThan(0.35);
      expect(Math.abs(l.along), `${w.label}: ${JSON.stringify(l)}`).toBeLessThan(0.1);
      expect(Math.abs(l.past - landed[0].past), `${w.label}: throws differ`).toBeLessThan(0.08);
    }
  }
});

/** Races ten into a jack-in-the-box and reports where each thrown marble first came down, relative to where the tray expects them (along the track, and across). */
async function pops(g: number, lead: string[]) {
  const R = await rapier(), ids = ['start', ...lead, 'jack', 'straight', 'finish'], run = new Run(ids, 16), sim = new Sim(R);
  sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  (sim.machines.find(m => m instanceof Gate) as Gate).race(sim, 10);
  const jk = sim.machines.find(m => m instanceof Jack) as Jack, L = jackLayout(), c = Math.cos(jk.spec.yaw), sn = Math.sin(jk.spec.yaw);
  // The expected landing, in the world: the layout is relative to the end of the track in, which is JACK's hat less its offset.
  const at = L.land.x + JACK.fit - L.O.x, land = { x: jk.spec.hat.x + at * c, z: jk.spec.hat.z + at * sn };
  const landed: { along: number; across: number; pop: number; up: number }[] = [], flying = new Map<Marble, number>();
  let was = '';
  for (let t = 0; t < 120 * Math.sqrt(G0 / g) && sim.home < 10; t += STEP) {
    const hat = jk.phase === 'pop' ? jk.inHat(sim) : [];
    sim.step(); sim.events.length = 0;
    if (was === 'pop' && jk.phase === 'bob') for (const m of hat) flying.set(m, 0);
    was = jk.phase;
    for (const [m, prev] of flying) {
      const v = m.body.linvel(), sp = Math.hypot(v.x, v.y, v.z);
      if (prev > 0 && sp < 0.7 * prev) {
        const p = m.body.translation(), dx = p.x - land.x, dz = p.z - land.z;
        landed.push({ along: dx * c + dz * sn, across: -dx * sn + dz * c, pop: jk.pops, up: p.y - jk.spec.hat.y });
        flying.delete(m);
      } else flying.set(m, sp);
    }
  }
  return { landed, home: sim.home, pops: jk.pops, thrown: jk.thrown };
}

test('the jack-in-the-box throws every marble in the hat into the tray, on every world', async () => {
  for (const w of Object.values(WORLDS)) {
    const out = await pops(w.g, ['straight']);
    if (process.env.VITE_CALIBRATE === 'jack') console.log(w.label, JSON.stringify(out));
    expect(out.home, w.label).toBe(10);
    expect(out.landed.length, w.label).toBe(out.thrown);
    expect(out.thrown, w.label).toBeGreaterThanOrEqual(8);
    for (const l of out.landed) {
      expect(Math.abs(l.along), `${w.label}: ${JSON.stringify(l)}`).toBeLessThan(2.2);
      expect(Math.abs(l.across), `${w.label}: ${JSON.stringify(l)}`).toBeLessThan(0.9);
    }
  }
});

test('the jack-in-the-box tune: "Pop!" starts bar seven, every note in C and in the bells\' range', () => {
  for (const ev of [WEASEL.ev, WEASEL.low]) {
    const { notes, steps } = readMidi(ev);
    expect(steps).toBe(8 * WEASEL.meter);
    for (const n of notes) for (const m of n.midis) {
      expect([0, 2, 4, 5, 7, 9, 11]).toContain(m % 12);
      expect(m).toBeGreaterThanOrEqual(RANGES.bell[0]); expect(m).toBeLessThanOrEqual(RANGES.bell[1]);
    }
  }
  const pop = readMidi(WEASEL.ev).notes.find(n => n.at === WEASEL.pop);
  expect(WEASEL.pop).toBe(6 * WEASEL.meter);
  expect(pop?.midis).toEqual([81]);
  // The tune reaches "Pop!" just as the lid flies open: Jack.TUNE seconds on Earth.
  expect((WEASEL.pop * 60) / WEASEL.bpm / 4).toBeCloseTo(Jack.TUNE, 1);
});
