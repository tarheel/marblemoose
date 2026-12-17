import { expect, test } from 'vitest';
import { Run } from '../src/core/run';
import { Sim, STEP, along } from '../src/core/sim';
import { Trains, TRAIN } from '../src/core/machines';
import { Loop, layTracks, RAIL } from '../src/core/rails';
import { PIECES, pieceGeom } from '../src/core/pieces';
import { rapier, play, clean, CLEAN } from './helpers';
import { WORLDS, G0 } from '../src/core/constants';

const rail = PIECES.filter(p => p.role === 'rail').map(p => p.id);

test('a station starts a railway: only rail pieces go on until the far station, then only the others', () => {
  const run = new Run(['start', 'straight', 'station']);
  expect(run.onRails).toBe(true);
  for (const p of PIECES) if (p.role !== 'rail' && p.role !== 'start') expect(run.check(p.id), p.id).toEqual({ ok: false, why: 'rails' });
  expect(run.check('station-end')).toEqual({ ok: false, why: 'short' });        // no rail laid yet
  expect(run.append('rail').ok).toBe(true);
  expect(run.check('station-end').ok).toBe(true);
  expect(run.append('station-end').ok).toBe(true);
  expect(run.onRails).toBe(false);
  for (const id of rail) expect(run.check(id), id).toEqual({ ok: false, why: 'unknown' });
  expect(run.check('straight').ok).toBe(true);
  run.undo();
  expect(run.onRails).toBe(true);
  expect(run.lines[0].to).toBe(-1);
});

test('railway lines are rebuilt exactly from saved ids, and undo takes their rail away', () => {
  const ids = ['start', 'station', 'rail-l', 'rail', 'rail-r', 'station-end', 'curve-r', 'station', 'rail-long', 'station-end', 'finish'];
  const a = new Run(ids, 26), b = new Run(a.ids, 26);
  expect(a.ids).toEqual(ids);
  expect(a.lines.length).toBe(2);
  expect(b.lines.map(l => l.center)).toEqual(a.lines.map(l => l.center));
  expect(a.machines.filter(m => m.kind === 'train').length).toBe(2);
  const before = new Run(ids.slice(0, 4), 26).lines[0].center;
  a.undo(); a.undo(); a.undo(); a.undo(); a.undo(); a.undo(); a.undo();
  expect(a.lines[0].center).toEqual(before);
});

test('rails keep clear of the ground and of what is already built', () => {
  // From 10 up, a station leaves the rails about 7 up; two stations' worth of drop is too much from low down.
  const low = new Run(['start', 'spiral-l', 'straight']);
  expect(low.check('station')).toEqual({ ok: false, why: 'low' });
  // Four left curves would bring the line back through its own first station.
  const square = new Run(['start', 'station', 'rail-l', 'rail-l', 'rail-l']);
  expect(square.check('rail-l')).toEqual({ ok: false, why: 'blocked' });
  // A railway may not run through marble track.
  const cross = new Run(['start', 'straight', 'uturn-l', 'lift', 'uturn-l', 'station']);
  expect(cross.ids.length).toBeLessThan(6);
});

test('hills climb and descend RAIL.hill.rise, never steeper than 1 in 4, so a line can gain height', () => {
  const ends = (ids: string[]) => { const r = new Run(ids, 10); expect(r.ids).toEqual(ids); const c = r.lines[0].center; return { a: c[1], b: c[c.length - 2], out: r.end.y }; };
  const flat = ends(['start', 'station', 'rail', 'station-end']);
  const up = ends(['start', 'station', 'rail-up', 'rail-up', 'rail-up', 'station-end']), down = ends(['start', 'station', 'rail-down', 'station-end']);
  expect(up.b - up.a).toBeCloseTo(3 * RAIL.hill.rise, 2);
  expect(down.b - down.a).toBeCloseTo(-RAIL.hill.rise, 2);
  expect(up.out - flat.out, 'the marble track out of the far station is that much higher too').toBeCloseTo(3 * RAIL.hill.rise, 2);
  for (const id of ['rail-up', 'rail-down']) {
    const s = pieceGeom(id).samples;
    for (let i = 1; i < s.length; i++) expect(Math.abs(s[i].y - s[i - 1].y) / Math.hypot(s[i].x - s[i - 1].x, s[i].z - s[i - 1].z), id).toBeLessThan(0.251);
    expect(s[1].y - s[0].y, 'level where it joins').toBeCloseTo(0, 3);
  }
  // Rails keep clear of the ground on the way down.
  expect(new Run(['start', 'station', 'rail-down', 'rail-down', 'rail-down', 'rail-down'], 10).check('rail-down')).toEqual({ ok: false, why: 'low' });
});

test('every curve trains take is gentle: no radius under 1.4 anywhere on a loop', () => {
  for (const ids of [['start', 'station', 'rail', 'station-end'], ['start', 'station', 'rail-l', 'rail-r', 'rail-r', 'rail-l', 'station-end'], ['start', 'station', 'rail-r', 'rail-long', 'rail-r', 'station-end'], ['start', 'station', 'rail-up', 'rail-l', 'rail-down', 'rail-r', 'rail-up', 'station-end']]) {
    const run = new Run(ids, 20);
    expect(run.ids).toEqual(ids);
    const loop = new Loop(layTracks(run.lines[0]).tracks[0].pts);
    expect(loop.tightest(), ids.join(' ')).toBeGreaterThan(1.4);
  }
});

test('trains go round, stop at both stations, and never come close to the one in front', async () => {
  const R = await rapier();
  const lines = [['start', 'station', 'rail', 'station-end'], ['start', 'station', ...Array(8).fill('rail-long'), 'station-end']];
  const counts: number[] = [];
  for (const ids of lines) for (const w of Object.values(WORLDS)) {
    const run = new Run(ids, 20), sim = new Sim(R);
    sim.setGravity(w.g);
    sim.setTrack(run.swept, run.extras, run.finish, run.machines);
    const tr = sim.machines.find(m => m instanceof Trains) as Trains;
    if (w === WORLDS.earth) counts.push(tr.count);
    expect(tr.count % 2).toBe(0);
    const stops = tr.spec.stops.map(i => tr.loop.cum[i]), seen = [0, 0], dwell = [0, 0];
    let closest = Infinity, wasAt = 0, travelled = 0, last = tr.carAt(0).s;
    const secs = tr.period * Math.sqrt(G0 / w.g);
    for (let t = 0; t < secs; t += STEP) {
      sim.step();
      for (let k = 0; k < tr.count; k++) {
        const L = tr.loop.length, ahead = (((tr.carAt((k + 1) % tr.count).s - tr.carAt(k).s) % L) + L) % L;
        closest = Math.min(closest, ahead - (TRAIN.car + TRAIN.gap + TRAIN.engine));
      }
      const c = tr.carAt(0);
      if (c.stopped) { dwell[c.station] += STEP * Math.sqrt(w.g / G0); expect(c.s).toBeCloseTo(stops[c.station], 6); if (wasAt !== c.station) seen[c.station]++; }
      wasAt = c.stopped ? c.station : -1;
      travelled += (((c.s - last) % tr.loop.length) + tr.loop.length) % tr.loop.length; last = c.s;
      // The solid body is where the timetable says.
      const body = (tr as unknown as { bodies: { car: { translation(): { x: number; z: number } } }[] }).bodies[0].car.translation(), pose = tr.poses()[0].car;
      expect(Math.hypot(body.x - pose.x, body.z - pose.z)).toBeLessThan(0.05);
    }
    const label = `${ids.length} pieces on ${w.label}`;
    expect(seen, label).toEqual([seen[0] ? 1 : 0, 1]);   // it starts stopped at the first station; it may just get back there as the period ends
    dwell.forEach((d, i) => expect(d, label).toBeCloseTo(TRAIN.dwell[i], 1));
    expect(travelled, label).toBeCloseTo(tr.loop.length, 0);
    expect(closest, label).toBeGreaterThan(TRAIN.clear - 0.1);
  }
  expect(counts[0], 'a short line gets one pair').toBe(2);
  expect(counts[1], 'a very long line gets more').toBeGreaterThan(2);
});

test('marbles queue for the gate, ride the train, are tipped out at the far station, and carry on home', async () => {
  // One line straight after the start (so the queue backs up into it), one after an air lift with curves, one over hills.
  for (const ids of [['start', 'station', 'rail', 'station-end', 'straight', 'finish'], ['start', 'straight', 'lift', 'station', 'rail-l', 'rail-long', 'station-end', 'curve-r', 'finish'], ['start', 'station', 'rail-down', 'rail-r', 'rail-up', 'rail-up', 'station-end', 'finish']]) {
    for (const w of Object.values(WORLDS)) {
      const out = await play(ids, w.g, 10, 16);
      expect(clean(out), `${ids.length} pieces on ${w.label}: ${JSON.stringify(out)}`).toEqual(CLEAN(10));
    }
  }
}, 900_000);

test('big fields after fast lead-ins: cars overfill without spilling, and the chute never jams', async () => {
  // The gate cannot shut inside a touching stream, so these cars get more than TRAIN.load. Found by wide checks (tools/dev/checks/train_lines.test.ts).
  for (const [ids, g, n] of [[['start', 'plinko', 'station', 'rail-r', 'station-end', 'finish'], WORLDS.jupiter.g, 25], [['start', 'chute', 'station', 'rail', 'rail-r', 'station-end', 'straight', 'finish'], WORLDS.earth.g, 25], [['start', 'lift', 'curve-l', 'station', 'rail-r', 'station-end', 'curve-l', 'finish'], WORLDS.moon.g, 10]] as [string[], number, number][]) {
    const out = await play(ids, g, n, 22);
    expect(clean(out), `${ids.join(' ')} at g=${g}: ${JSON.stringify(out)}`).toEqual(CLEAN(n));
  }
}, 600_000);

test('a car tips over its outside edge at the far station, and is back down before it leaves', () => {
  expect(Trains.tipAt(0)).toBe(0);
  const P = TRAIN.tip;
  expect(Trains.tipAt(P.from + P.up + P.hold / 2)).toBeCloseTo(P.angle, 6);
  expect(Trains.tipAt(P.from + P.up + P.hold + P.down)).toBe(0);
  expect(P.from + P.up + P.hold + P.down).toBeLessThan(TRAIN.dwell[1]);
  expect(P.angle, 'past upright, so its side slopes down and marbles roll off it').toBeGreaterThan(Math.PI / 2);
});

test('the camera follows a marble riding a train, not the one waiting at the gate', async () => {
  const R = await rapier(), run = new Run(['start', 'straight', 'station', 'rail', 'station-end', 'straight', 'finish'], 16), sim = new Sim(R);
  sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  const tr = sim.machines.find(m => m instanceof Trains) as Trains;
  let spawned = 0, sawRider = false;
  for (let t = 0; t < 60 && sim.home < 8; t += STEP) {
    if (spawned < 8 && t >= spawned * 0.5 && sim.spawn()) spawned++;
    sim.step();
    const riding = sim.marbles.filter(m => !m.home && m.at < 0 && tr.poses().some(p => Math.hypot(m.body.translation().x - p.car.x, m.body.translation().z - p.car.z) < 0.8));
    const q = tr.spec.loader.queue, waiting = sim.marbles.filter(m => m.at >= q[0] && m.at <= q[1]), past = sim.marbles.some(m => m.at > q[1]);
    if (riding.length && waiting.length && !past) {
      sawRider = true;
      const lead = sim.marbles.reduce((a, b) => (along(b) > along(a) ? b : a));
      expect(waiting, 'the leader is not one still waiting at the gate').not.toContain(lead);
    }
  }
  expect(sawRider).toBe(true);
}, 120_000);

test('engines chuff, steam and whistle only while marbles are waiting for, riding, or just off a train', async () => {
  const R = await rapier(), run = new Run(['start', 'straight', 'station', 'rail', 'station-end', 'straight', 'finish'], 16), sim = new Sim(R);
  sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  const tr = sim.machines.find(m => m instanceof Trains) as Trains;
  const count = (secs: number) => { const n = { chuff: 0, whistle: 0 }; for (let t = 0; t < secs; t += STEP) { sim.step(); for (const e of sim.events) if (e.type === 'chuff' || e.type === 'whistle') n[e.type]++; sim.events.length = 0; } return n; };
  expect(count(30), 'nobody about: silent').toEqual({ chuff: 0, whistle: 0 });
  expect(tr.active).toBe(false);
  for (let k = 0; k < 3; k++) { sim.spawn(); count(0.6); }
  let busy = { chuff: 0, whistle: 0 };
  for (let t = 0; t < 90 && sim.home < 3; t += 1) { const n = count(1); busy.chuff += n.chuff; busy.whistle += n.whistle; }
  expect(sim.home).toBe(3);
  expect(busy.chuff).toBeGreaterThan(20);
  expect(busy.whistle).toBeGreaterThan(0);
  count(TRAIN.linger + 1);
  expect(tr.active).toBe(false);
  expect(count(20), 'everyone home: quiet again').toEqual({ chuff: 0, whistle: 0 });
}, 120_000);
