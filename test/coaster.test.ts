import { expect, test } from 'vitest';
import { Run } from '../src/core/run';
import { Sim, STEP, along } from '../src/core/sim';
import { Coaster, CoasterPhase, Gate, Pileup } from '../src/core/machines';
import { COASTER, PITCH, PLATFORM, FLAG_LOOP, coasterTrack, type CoasterTrack } from '../src/core/coaster';
import { PIECES, pieceGeom } from '../src/core/pieces';
import { rapier, race, play, clean, CLEAN } from './helpers';
import { WORLDS, G0, MR, R, WALL } from '../src/core/constants';

/*
 * The ridden coaster (docs/COASTER.md). Build step 2: the line, its pieces and rules, the speed forecast, and an empty
 * train going out and back (`runEmpty`: normally a train never leaves empty). Build step 3: loading, riding, unloading.
 */

const coaster = PIECES.filter(p => p.line === 'coaster' && p.role === 'rail').map(p => p.id);

/** Lines every test below builds. Each must be allowed by the rules, piece by piece. */
const LINES: Record<string, string[]> = {
  'lift, drop': ['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-end', 'straight', 'finish'],
  'hill and both turns': ['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-hill', 'cst-l', 'cst-track', 'cst-r', 'cst-end', 'straight', 'finish'],
  'loop': ['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-loop', 'cst-track', 'cst-end', 'straight', 'finish'],
  'two lift hills': ['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-r', 'cst-lift', 'cst-drop', 'cst-loop', 'cst-end', 'straight', 'finish'],
  'after a chute': ['start', 'chute', 'coaster', 'cst-l', 'cst-lift', 'cst-drop', 'cst-hill', 'cst-end', 'straight', 'finish'],
  'after an air lift': ['start', 'straight', 'lift', 'coaster', 'cst-track', 'cst-lift', 'cst-drop', 'cst-r', 'cst-loop', 'cst-end', 'curve-l', 'finish'],
};
const HEIGHT = 12;

const trackOf = (run: Run, k = 0) => { const l = run.lines.filter(x => x.kind === 'coaster')[k]; return coasterTrack(l.center, l.flags, l.to >= 0); };
const machine = (sim: Sim) => sim.machines.find(m => m instanceof Coaster) as Coaster;

test('a coaster station starts a coaster line: only coaster pieces go on until the end station, then only the others', () => {
  const run = new Run(['start', 'straight', 'coaster']);
  expect(run.onLine).toBe('coaster');
  expect(run.onRails).toBe(true);
  for (const p of PIECES) if (!(p.line === 'coaster' && p.role === 'rail') && p.role !== 'start') expect(run.check(p.id), p.id).toEqual({ ok: false, why: 'coaster' });
  expect(run.check('cst-end')).toEqual({ ok: false, why: 'short' });            // no track laid yet
  expect(run.append('cst-track').ok).toBe(true);
  expect(run.check('cst-end').ok).toBe(true);
  expect(run.append('cst-end').ok).toBe(true);
  expect(run.onLine).toBe(null);
  for (const id of coaster) expect(run.check(id), id).toEqual({ ok: false, why: 'unknown' });
  expect(run.check('straight').ok).toBe(true);
  run.undo();
  expect(run.onLine).toBe('coaster');
  expect(run.lines[0].to).toBe(-1);
  // Railways and coasters do not mix.
  const rail = new Run(['start', 'station']);
  for (const id of coaster) expect(rail.check(id), id).toEqual({ ok: false, why: 'rails' });
  expect(rail.check('coaster')).toEqual({ ok: false, why: 'rails' });
});

test('coaster lines are rebuilt exactly from saved ids, and undo takes their track away', () => {
  for (const ids of Object.values(LINES)) {
    const a = new Run(ids, HEIGHT), b = new Run(a.ids, HEIGHT);
    expect(a.ids, ids.join(' ')).toEqual(ids);
    expect(b.lines.map(l => l.center)).toEqual(a.lines.map(l => l.center));
    expect(a.machines.filter(m => m.kind === 'coaster').length).toBe(1);
    const k = ids.indexOf('cst-end'), before = new Run(ids.slice(0, k), HEIGHT).lines[0];
    while (a.ids.length > k) a.undo();
    expect(a.lines[0].center).toEqual(before.center);
    expect(a.lines[0].flags).toEqual(before.flags);
  }
});

test('too slow: hills and loops need a drop first, and a lift hill may go anywhere', () => {
  const at = (ids: string[]) => new Run(ids, HEIGHT);
  expect(at(['start', 'coaster']).check('cst-hill')).toEqual({ ok: false, why: 'slow' });
  expect(at(['start', 'coaster']).check('cst-loop')).toEqual({ ok: false, why: 'slow' });
  expect(at(['start', 'coaster', 'cst-lift']).check('cst-loop')).toEqual({ ok: false, why: 'slow' });     // the lift alone leaves at chain speed
  expect(at(['start', 'coaster', 'cst-lift']).check('cst-hill')).toEqual({ ok: false, why: 'slow' });
  expect(at(['start', 'coaster', 'cst-lift', 'cst-drop']).check('cst-loop').ok).toBe(true);
  expect(at(['start', 'coaster', 'cst-lift', 'cst-drop']).check('cst-hill').ok).toBe(true);
  // A long flat stretch runs out of the station's push.
  const flat = at(['start', 'coaster', 'cst-track', 'cst-track', 'cst-track', 'cst-track']);
  expect(flat.ids.length).toBe(6);
  expect(flat.check('cst-track')).toEqual({ ok: false, why: 'slow' });
  // A lift hill goes anywhere on a line: first, after a loop, after a turn, after another lift, last before the end station.
  for (const ids of [['start', 'coaster'], ['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-loop'], ['start', 'coaster', 'cst-r'], ['start', 'coaster', 'cst-lift'], ['start', 'coaster', 'cst-track', 'cst-track', 'cst-track', 'cst-track']]) {
    expect(at(ids).ids, ids.join(' ')).toEqual(ids);
    expect(at(ids).check('cst-lift'), ids.join(' ')).toEqual({ ok: true });
  }
});

test('coaster track keeps clear of the ground, the sky and what is already built', () => {
  // A station puts the coaster's rails about 3.7 below the marble track coming in.
  expect(new Run(['start'], 3.6).check('coaster')).toEqual({ ok: false, why: 'low' });
  expect(new Run(['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-drop'], HEIGHT).check('cst-drop')).toEqual({ ok: false, why: 'low' });
  expect(new Run(['start', 'coaster', 'cst-lift', 'cst-lift', 'cst-lift'], 30).ids.length).toBeLessThan(5);    // 40 is the ceiling
  expect(new Run(['start', 'coaster', 'cst-lift', 'cst-lift', 'cst-lift'], 30).check('cst-lift')).not.toEqual({ ok: true });
  const high = new Run(['start', 'coaster', 'cst-lift', 'cst-lift'], 30);
  expect(high.check('cst-lift')).toEqual({ ok: false, why: 'high' });
  // Turning back round would bring the line through its own station.
  const square = new Run(['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-l', 'cst-l', 'cst-track', 'cst-track', 'cst-track', 'cst-l'], HEIGHT);
  expect(square.ids.length).toBe(10);
  expect(square.check('cst-track')).toEqual({ ok: false, why: 'blocked' });
  // Marble track may not run through the coaster: here an air lift would rise through the coaster's track (found by search;
  // nothing but the coaster's room is in its way).
  const cross = new Run(['start', 'coaster', 'cst-track', 'cst-end', 'uturn-l', 'long', 'uturn-l'], HEIGHT);
  expect(cross.ids.length).toBe(7);
  expect(cross.check('lift')).toEqual({ ok: false, why: 'blocked' });
});

test('the room a line takes covers everywhere the train goes, the loop included', () => {
  for (const [label, ids] of Object.entries(LINES)) {
    const run = new Run(ids, HEIGHT), tr = trackOf(run), line = run.lines[0];
    const blobs = run.placements.slice(line.from, line.to + 1).flatMap(p => pieceGeom(p.geom.def.id).blobs.map(b => {
      const c = Math.cos(p.at.yaw), s = Math.sin(p.at.yaw);
      return { x: p.at.x + b.x * c - b.z * s, y: p.at.y + b.y, z: p.at.z + b.x * s + b.z * c, r: b.r };
    }));
    const C = COASTER.car, w = C.tub.halfWide + C.thick, top = C.floor + C.wall, back = C.tub.x0 - C.thick, front = C.seat.x1;
    let worst = 0;
    for (let s = tr.s0 - PITCH; s <= tr.s1; s += 0.2) {        // from where loading starts to the stop
      const p = tr.carPose(s), u = p.up, f = p.fwd, r = { x: f.y * u.z - f.z * u.y, y: f.z * u.x - f.x * u.z, z: f.x * u.y - f.y * u.x };
      for (const [a, b, c] of [[back, 0, -w], [back, 0, w], [front, 0, -w], [front, 0, w], [back, top + C.ends, -w], [back, top + C.ends, w], [front, top + C.cowl, -w], [front, top + C.cowl, w], [C.tub.x1 + C.thick, top + C.ends, -w], [C.tub.x1 + C.thick, top + C.ends, w], [0, top / 2, 0]]) {
        const x = p.x + f.x * a + u.x * b + r.x * c, y = p.y + f.y * a + u.y * b + r.y * c, z = p.z + f.z * a + u.z * b + r.z * c;
        let best = Infinity;
        for (const bl of blobs) best = Math.min(best, Math.hypot(x - bl.x, y - bl.y, z - bl.z) - bl.r);
        worst = Math.max(worst, best);
      }
    }
    expect(worst, `${label}: a corner of a car is this far outside the line's room`).toBeLessThan(0.15);
  }
});

/**
 * A station's platform as drawn (coaster3d.ts): boxes in the station's own frame (along the track from where the train's
 * middle stands, across to the right, up from the rails). The deck with its bench, the roof, its three posts, the sign.
 */
function platformBoxes(first: boolean): [number, number, number, number, number, number][] {
  const P = PLATFORM, [a, b] = P.span(first), half = (b - a) / 2, mid = (a + b) / 2, postX = -(P.back - 0.12), out: [number, number, number, number, number, number][] = [
    [a, b, -P.outer, -P.inner, P.top - 0.06, P.top + 0.25],
  ];
  // The roof slopes up from the eave (with a fascia 0.12 deep there) to the back: four strips across, each as high as the roof is there.
  for (let k = 0; k < 4; k++) {
    const o0 = P.eave + ((P.back - P.eave) * k) / 4, o1 = P.eave + ((P.back - P.eave) * (k + 1)) / 4, h = (o: number) => P.roof + (P.pitch * (o - P.eave)) / (P.back - P.eave);
    out.push([a - 0.2, b + 0.2, -o1, -o0, h(o0) - (k === 0 ? 0.12 : 0), h(o1) + 0.06]);
  }
  for (const u of [-1, 0, 1]) { const x = mid + u * (half - 0.2); out.push([x - 0.05, x + 0.05, postX - 0.05, postX + 0.05, P.top, P.roof + 0.25]); }
  if (first) out.push([mid - P.sign.wide / 2, mid + P.sign.wide / 2, -P.sign.out - 0.02, -P.sign.out + 0.02, P.roof + P.sign.up - P.sign.high / 2, P.roof + P.sign.up + P.sign.high / 2]);
  return out;
}
/** A point in a station's frame: `s` is where the train's middle stands there (the line's s0 or s1). */
function stationFrame(tr: CoasterTrack, s: number) {
  const o = tr.railAt(s), f = tr.carPose(s).fwd, l = Math.hypot(f.x, f.z), fx = f.x / l, fz = f.z / l;
  return (x: number, y: number, z: number) => { const dx = x - o.x, dz = z - o.z; return [dx * fx + dz * fz, dx * -fz + dz * fx, y - o.y]; };
}
/** The same run with the stations' platform room taken out again (blobs left of the rails at a Coaster or End station). */
function withoutPlatforms(run: Run): Run {
  const r = new Run(run.ids, run.startHeight) as unknown as { blobs: { x: number; z: number; piece: number }[]; placements: Run['placements']; ids: string[] };
  r.blobs = r.blobs.filter(b => {
    if (!['coaster', 'cst-end'].includes(r.ids[b.piece])) return true;
    const at = r.placements[b.piece].at, dx = b.x - at.x, dz = b.z - at.z;
    return -dx * Math.sin(at.yaw) + dz * Math.cos(at.yaw) > -0.9;
  });
  return r as unknown as Run;
}
const boxGap = (p: number[], b: number[]) => Math.hypot(Math.max(b[0] - p[0], 0, p[0] - b[1]), Math.max(b[2] - p[1], 0, p[1] - b[3]), Math.max(b[4] - p[2], 0, p[2] - b[5]));

test('station platforms and roofs take room: a piece that would pass through one is refused, the usual next pieces are not', () => {
  // Found by search: each was allowed before the platforms took room, and its track really passes through the drawn platform.
  const crossing: [string, number, string[], string, boolean][] = [
    ['the Coaster station\'s roof', 11, ['start', 'straight', 'coaster', 'cst-r', 'cst-end', 'uturn-r', 'lift'], 'long', true],
    ['the End station\'s deck', 12, ['start', 'lift', 'coaster', 'cst-track', 'cst-end', 'straight', 'helix-l', 'lift'], 'curve-r', false],
    ['the End station\'s roof', 17, ['start', 'straight', 'coaster', 'cst-r', 'cst-end', 'lift', 'uturn-l', 'long'], 's-l', false],
  ];
  for (const [label, h, ids, next, first] of crossing) {
    const run = new Run(ids, h);
    expect(run.ids, label).toEqual(ids);
    expect(run.check(next), label).toEqual({ ok: false, why: 'blocked' });
    expect(withoutPlatforms(run).check(next), label).toEqual({ ok: true });
    // How close the piece's track comes to the platform as drawn: inside the trough's width means it passes through.
    const tr = trackOf(run), to = stationFrame(tr, first ? tr.s0 : tr.s1), at = run.end, c = Math.cos(at.yaw), sn = Math.sin(at.yaw);
    let near = Infinity;
    for (const smp of pieceGeom(next).samples) {
      const p = to(at.x + smp.x * c - smp.z * sn, at.y + smp.y, at.z + smp.x * sn + smp.z * c);
      for (const b of platformBoxes(first)) near = Math.min(near, boxGap(p, b));
    }
    expect(near, label).toBeLessThan(R + WALL);
  }
  // The usual next pieces: the line's first piece after a Coaster station (after any lead-in), the marble track into the
  // station, and every ordinary piece after an End station, painted or not.
  const leads = [[], ['straight'], ['chute'], ['curve-l'], ['curve-r'], ['uturn-l'], ['uturn-r'], ['s-l'], ['spiral-l'], ['helix-r'], ['drop'], ['straight', 'lift'], ['plinko'], ['well']];
  for (const lead of leads) {
    const run = new Run(['start', ...lead], 22);
    expect(run.check('coaster'), lead.join(' ')).toEqual({ ok: true });
    run.append('coaster', 0xff0000);
    for (const id of ['cst-track', 'cst-lift', 'cst-l', 'cst-r']) expect(run.check(id), `${lead.join(' ')} coaster ${id}`).toEqual({ ok: true });
  }
  // The rocket is left out: its flight, about 7 high, really does pass through the End station's roof posts when it is
  // placed right beside the station after a U-turn.
  const ordinary = PIECES.filter(p => !p.role && p.id !== 'rocket').map(p => p.id);
  for (const [label, ids] of Object.entries(LINES)) for (const paint of [false, true]) {
    const k = ids.indexOf('cst-end'), run = new Run(['start'], HEIGHT);
    for (const id of ids.slice(1, k + 1)) expect(run.append(id, paint ? 0x33aa55 : null).ok, `${label} ${id}`).toBe(true);
    // Anything refused here for room is refused without the platforms too (the End station's own track out, say).
    const bare = withoutPlatforms(run);
    for (const id of ordinary) expect(run.check(id), `${label}: ${id} after the End station`).toEqual(bare.check(id));
    for (const first of ['straight', 'curve-l', 'curve-r', 'uturn-l', 'uturn-r']) {
      const two = new Run([...run.ids, first], HEIGHT), bare2 = withoutPlatforms(two);
      expect(two.ids.length, `${label} ${first}`).toBe(run.ids.length + 1);
      // The gondola is long and climbs 8: after a U-turn left its cabins climb back past the End station, through the room
      // its platform and roof take (within about 0.75 of them). Refusing it there is right.
      // The jack-in-the-box after a U-turn left stands right against the End station's deck. Measured (2026-12-17) on the
      // three lines that allow it there: nothing passes through the platform as drawn, but its catch tray's clear wall
      // comes within 0.16 of the deck, the hat within 0.35 and the lid within 0.26, and the throw passes 0.25 from a roof
      // post. The clown and the throw stay well under the roof. Closer than the 0.18 slack every track blob has: refused.
      const tight = (id: string) => (id === 'gondola' || id === 'jack') && first === 'uturn-l';
      for (const id of ordinary) if (!tight(id)) expect(two.check(id), `${label}: ${first}, ${id} after the End station`).toEqual(bare2.check(id));
    }
  }
  // The room covers the platform as drawn, and keeps clear of the train's own space at both stations (open harness flaps included).
  for (const [label, ids] of Object.entries(LINES)) {
    const run = new Run(ids, HEIGHT), tr = trackOf(run), line = run.lines[0];
    for (const [ix, first] of [[line.from, true], [line.to, false]] as [number, boolean][]) {
      const pl = run.placements[ix], c = Math.cos(pl.at.yaw), sn = Math.sin(pl.at.yaw);
      const room = pieceGeom(pl.geom.def.id).blobs.filter(b => b.z < -0.9).map(b => ({ x: pl.at.x + b.x * c - b.z * sn, y: pl.at.y + b.y, z: pl.at.z + b.x * sn + b.z * c, r: b.r }));
      expect(room.length, label).toBeGreaterThan(20);
      const at = first ? tr.s0 : tr.s1, to = stationFrame(tr, at), local = room.map(b => [...to(b.x, b.y, b.z), b.r]);
      // Every drawn box's corners and middle are in the room (within the slack every marble track blob has, 0.18).
      for (const b of platformBoxes(first)) for (const x of [b[0], (b[0] + b[1]) / 2, b[1]]) for (const y of [b[2], b[3]]) for (const z of [b[4], b[5]]) {
        let best = Infinity;
        for (const q of local) best = Math.min(best, Math.hypot(x - q[0], y - q[1], z - q[2]) - q[3]);
        expect(best, `${label}: platform point ${[x, y, z].map(v => v.toFixed(2))} is outside the room`).toBeLessThan(0.12);
      }
      // No room blob reaches the train standing there (loading: from one car pitch back; at the End station, as it stops).
      const C = COASTER.car, w = C.tub.halfWide + C.thick, top = C.floor + C.wall;
      for (let s = at - (first ? PITCH : 1.5); s <= at + 0.01; s += 0.25) {
        const p = tr.carPose(s), u = p.up, f = p.fwd, r = { x: f.y * u.z - f.z * u.y, y: f.z * u.x - f.x * u.z, z: f.x * u.y - f.y * u.x };
        for (const [a, b, cc] of [[C.tub.x0 - C.thick, 0, -w], [C.seat.x1, 0, -w], [C.tub.x0 - C.thick, top + C.ends, -w], [C.seat.x1, top + C.cowl, -w], [0, Coaster.barHinge.y + Coaster.barLen + 0.1, -(w + 0.1)]]) {
          const x = p.x + f.x * a + u.x * b + r.x * cc, y = p.y + f.y * a + u.y * b + r.y * cc, z = p.z + f.z * a + u.z * b + r.z * cc;
          for (const q of room) expect(Math.hypot(x - q.x, y - q.y, z - q.z), `${label}: station room touches the train`).toBeGreaterThan(q.r);
        }
      }
    }
  }
});

test('the forecast: every allowed line keeps apparent gravity above the floor and is fast enough over every loop top', () => {
  for (const [label, ids] of Object.entries(LINES)) {
    const run = new Run(ids, HEIGHT);
    expect(run.ids, label).toEqual(ids);
    const tr = trackOf(run);
    expect(tr.problems, label).toEqual([]);
    expect(tr.duration, label).toBeGreaterThan(3);
    const i0 = Math.round(tr.s0 / tr.ds), i1 = Math.round(tr.s1 / tr.ds);
    let least = Infinity, fastest = 0;
    for (let i = i0; i <= i1; i++) { least = Math.min(least, tr.felt[i]); fastest = Math.max(fastest, tr.q[i]); }
    expect(least, `${label}: least apparent gravity`).toBeGreaterThanOrEqual(COASTER.floor);
    expect(fastest, `${label}: the speed cap`).toBeLessThanOrEqual(COASTER.cap + 1e-9);
    // Loop tops.
    let loops = 0;
    for (let i = 1; i < tr.n; i++) {
      if (!(tr.flags[i] & FLAG_LOOP) || tr.flags[i - 1] & FLAG_LOOP) continue;
      let top = i; for (let j = i; j < tr.n && tr.flags[j] & FLAG_LOOP; j++) if (tr.P[3 * j + 1] > tr.P[3 * top + 1]) top = j;
      const k = Math.hypot(tr.K[3 * top], tr.K[3 * top + 1], tr.K[3 * top + 2]);
      expect(tr.q[top] * k, `${label}: v*v/r over a loop top, in g`).toBeGreaterThanOrEqual(COASTER.loopTop);
      expect(tr.U[3 * top + 1], `${label}: upside down at the top`).toBeLessThan(-0.9);
      loops++;
    }
    expect(loops, label).toBe(ids.filter(id => id === 'cst-loop').length);
    // The train sets off from a standstill and comes to rest at the end station.
    expect(tr.q[i0]).toBe(0);
    expect(tr.q[i1]).toBe(0);
  }
});

test('turns are banked: the car leans into a bend, and harder the faster it goes', () => {
  const tr = trackOf(new Run(LINES['hill and both turns'], HEIGHT));
  let lean = 0;
  for (let i = 0; i < tr.n; i++) if (Math.abs(tr.K[3 * i + 1]) < 0.05 && Math.hypot(tr.K[3 * i], tr.K[3 * i + 2]) > 0.3) lean = Math.max(lean, Math.acos(Math.min(1, tr.U[3 * i + 1])));
  expect(lean).toBeGreaterThan(0.6);
});

/** Steps a sim with an empty coaster through two whole cycles, checking as it goes. */
async function ride(ids: string[], g: number) {
  const R = await rapier(), run = new Run(ids, HEIGHT), sim = new Sim(R);
  sim.setGravity(g);
  sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  const co = machine(sim), tr = co.track, rate = Math.sqrt(g / G0);
  co.runEmpty = true;
  const cycle = COASTER.wait + tr.duration + COASTER.stop + 1 + Coaster.tipTime;
  const phases: CoasterPhase[] = [co.phase];
  let worstEnds = 0, prev = co.poses(), prevS = co.s(), worstDot = 1, worstBody = 0, worstTrack = 0, worstSpeed = 0, maxTip = 0, fastBack = 0;
  const bodies = (co as unknown as { bodies: { translation(): { x: number; y: number; z: number }; rotation(): { x: number; y: number; z: number; w: number } }[] }).bodies;
  const back = (tr.s1 - co.sLoad) / Math.min(COASTER.back.speed, (tr.s1 - co.sLoad) / COASTER.back.ramp) + COASTER.back.ramp;
  for (let t = 0; phases.length < 11 && t < (2 * (cycle + back) + 12) / rate; t += STEP) {
    sim.step();
    if (co.phase !== phases[phases.length - 1]) phases.push(co.phase);
    const now = co.poses(), s = co.s();
    for (let k = 0; k < 2; k++) {
      // The solid body is where the machine put it last step (kinematic bodies move on the next world step).
      const b = bodies[k].translation(), r = bodies[k].rotation();
      worstBody = Math.max(worstBody, Math.hypot(b.x - prev[k].x, b.y - prev[k].y, b.z - prev[k].z));
      const pq = prev[k].q, dot = Math.abs(r.w * pq.w + r.x * pq.x + r.y * pq.y + r.z * pq.z);
      worstBody = Math.max(worstBody, 1 - dot);
      // No flips: consecutive turns differ by a small angle, and the body's quaternion stays on one side.
      const q0 = prev[k].q, q1 = now[k].q, d = q0.w * q1.w + q0.x * q1.x + q0.y * q1.y + q0.z * q1.z;
      if (co.phase !== 'tip') worstDot = Math.min(worstDot, Math.abs(d));
      if (co.phase !== 'tip') {
        // The car sits on the track: its middle is on the rails, between the rails under its two ends.
        const cs = s + (k === 0 ? PITCH / 2 : -PITCH / 2), a = tr.railAt(cs);
        worstTrack = Math.max(worstTrack, Math.hypot(now[k].x - a.x, now[k].y - a.y, now[k].z - a.z));
        // ...and its ends are near the rails there too (the car rolls about its heartline, so not exactly).
        for (const e of [-1, 1]) {
          const b = COASTER.car.bogie, f = now[k].q, at = tr.railAt(cs + e * b);
          const fx = 1 - 2 * (f.y * f.y + f.z * f.z), fy = 2 * (f.x * f.y + f.w * f.z), fz = 2 * (f.x * f.z - f.w * f.y);
          worstEnds = Math.max(worstEnds, Math.hypot(now[k].x + e * b * fx - at.x, now[k].y + e * b * fy - at.y, now[k].z + e * b * fz - at.z));
        }
      }
    }
    if (co.phase === 'tip') {
      // How far the front car is turned from how it stands untipped at the stop.
      const a = now[0].q, b = tr.carPose(tr.s1 + PITCH / 2).q;
      maxTip = Math.max(maxTip, 2 * Math.acos(Math.min(1, Math.abs(a.w * b.w + a.x * b.x + a.y * b.y + a.z * b.z))));
    }
    // Speed going out agrees with the forecast (in Earth units).
    if (co.phase === 'out' && phases[phases.length - 1] === 'out' && s > prevS) {
      const v = (s - prevS) / (STEP * rate), want = Math.sqrt(tr.qAt((s + prevS) / 2) * G0);
      if (want > 1.5) worstSpeed = Math.max(worstSpeed, Math.abs(v - want) / want);
    }
    if (co.phase === 'back') fastBack = Math.max(fastBack, (prevS - s) / (STEP * rate));
    prev = now.map(p => ({ ...p })); prevS = s;
  }
  return { worstEnds, phases, worstDot, worstBody, worstTrack, worstSpeed, maxTip, fastBack, tr, co };
}

test('an empty train goes out, stops, tips, and is hauled back fast, twice over, on every world', async () => {
  for (const [label, ids] of Object.entries(LINES)) for (const w of Object.values(WORLDS)) {
    const name = `${label} on ${w.label}`;
    const r = await ride(ids, w.g);
    expect(r.phases.slice(0, 11), name).toEqual(['wait', 'out', 'stop', 'tip', 'back', 'wait', 'out', 'stop', 'tip', 'back', 'wait']);
    expect(r.worstBody, `${name}: bodies follow the machine`).toBeLessThan(1e-3);
    expect(r.worstTrack, `${name}: cars on the track`).toBeLessThan(1e-6);
    expect(r.worstEnds, `${name}: car ends near the rails (it rolls and pitches about its heartline, not its wheels, so in loops and where the banking changes fastest its ends are up to about 0.45 off the drawn rails)`).toBeLessThan(0.5);
    expect(r.worstDot, `${name}: no flips between steps`).toBeGreaterThan(0.99);
    expect(r.worstSpeed, `${name}: speed matches the forecast`).toBeLessThan(0.05);
    expect(r.maxTip, `${name}: the cars tip`).toBeGreaterThan(COASTER.tip.angle - 0.05);
    expect(r.fastBack, `${name}: hauled back fast`).toBeGreaterThan(Math.min(COASTER.back.speed, (r.tr.s1 - r.co.sLoad) / COASTER.back.ramp) - 0.1);
    expect(r.fastBack, name).toBeLessThan(COASTER.back.speed + 1e-6);
  }
}, 300_000);

test('the train keeps the timetable: out takes the forecast time, scaled by gravity, and stops exactly at the end station', async () => {
  const R = await rapier();
  for (const w of Object.values(WORLDS)) {
    const run = new Run(LINES.loop, HEIGHT), sim = new Sim(R);
    sim.setGravity(w.g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
    const co = machine(sim);
    co.runEmpty = true;
    let t = 0, left = -1, stopped = -1;
    while (stopped < 0 && t < 60) { sim.step(); t += STEP; if (left < 0 && co.phase === 'out') left = t; if (co.phase === 'stop') stopped = t; }
    expect(left * Math.sqrt(w.g / G0)).toBeCloseTo(COASTER.wait, 1);
    expect((stopped - left) * Math.sqrt(w.g / G0), w.label).toBeCloseTo(co.track.duration, 1);
    expect(co.s()).toBe(co.track.s1);
  }
});

test('rebuilding mid-ride carries on smoothly; undoing the end station sends the train home to wait', async () => {
  const R = await rapier(), ids = LINES['hill and both turns'], run = new Run(ids, HEIGHT), sim = new Sim(R);
  sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  let co = machine(sim);
  co.runEmpty = true;
  while (!(co.phase === 'out' && co.t > co.track.duration / 2)) sim.step();
  // Adding a piece after the line rebuilds every machine: the train carries on exactly where it was.
  const before = co.poses()[0], phase = co.phase, t = co.t;
  expect(run.append('straight').ok).toBe(false);          // the run is finished; take the finish off and add a straight
  run.undo(); run.append('straight');
  sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  co = machine(sim);
  expect(co.phase).toBe(phase); expect(co.t).toBe(t);
  const after = co.poses()[0];
  expect(Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z)).toBeLessThan(1e-9);
  for (let k = 0; k < 30; k++) sim.step();
  // Undo back into the line: it is unfinished now, so the train is hauled home and waits there.
  while (run.ids[run.ids.length - 1] !== 'cst-r') run.undo();
  expect(run.onLine).toBe('coaster');
  const wasAt = co.s();
  sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  co = machine(sim);
  expect(['back', 'wait']).toContain(co.phase);
  let last = co.s(), jumps = 0;
  expect(Math.abs(last - Math.min(wasAt, co.track.length))).toBeLessThan(2.5);
  for (let k = 0; k < 120 * 10; k++) { sim.step(); const s = co.s(); if (Math.abs(s - last) > 0.5) jumps++; last = s; }
  expect(jumps).toBe(0);
  expect(co.phase).toBe('wait');
  expect([co.sLoad, co.track.s0], 'in the station, at one of the two loading places').toContain(co.s());
  for (let k = 0; k < 120 * 5; k++) sim.step();
  expect(co.phase, 'an unfinished line never leaves').toBe('wait');
  // Finish it again: it runs.
  run.append('cst-end');
  sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  co = machine(sim);
  for (let k = 0; k < 120 * (COASTER.wait + 1); k++) sim.step();
  expect(co.phase).toBe('out');
});

test('on an unfinished line, marbles load into both cars and the rest wait at the gate or on the chute door, held; none is lost', async () => {
  const ids = LINES['after a chute'], run = new Run(ids.slice(0, ids.indexOf('cst-end')), HEIGHT), R = await rapier(), sim = new Sim(R);
  sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  const co = machine(sim), q = co.spec.queue;
  let spawned = 0;
  for (let t = 0; t < 50; t += STEP) { if (spawned < 14 && t >= spawned * 0.5 && sim.spawn()) spawned++; sim.step(); }
  expect(spawned).toBe(14);
  expect(co.phase, 'an unfinished line never leaves').toBe('wait');
  const aboard = co.aboard(sim);
  expect(aboard.size, 'both cars loaded').toBeGreaterThanOrEqual(8);
  expect(co.door, 'the chute door is shut').toBe(0);
  for (const m of sim.marbles) {
    if (aboard.has(m)) { expect(m.held).toBe(true); continue; }
    // In the queue for the gate, or waiting in the chute on its shut door.
    const p = m.body.translation(), c = co.spec.chute, inChute = Math.hypot(p.x - c.x, p.z - c.z) < 0.6 && p.y < c.y + 0.6 && p.y > c.y - 1;
    if (!inChute) { expect(m.at, 'in the queue for the gate').toBeGreaterThanOrEqual(q[0]); expect(m.at).toBeLessThanOrEqual(q[1]); }
    expect(m.held).toBe(true);
    const v = m.body.linvel();
    expect(Math.hypot(v.x, v.y, v.z)).toBeLessThan(0.3);
  }
});

test('coaster pieces are drawn level at both ends, so any joins any', () => {
  for (const id of ['coaster', ...coaster]) {
    const r = pieceGeom(id).samples.filter(s => s.rail), a = r[0], b = r[1], y = r[r.length - 2], z = r[r.length - 1];
    expect(Math.abs(b.y - a.y), id).toBeLessThan(1e-6);
    expect(Math.abs(z.y - y.y), id).toBeLessThan(1e-6);
  }
});

/*
 * Build step 3: loading, riding, unloading. Every marble must board at the Coaster station, ride the whole line, be
 * tipped out into the End station's tray and go on home: in a race of ten, and in streams of 1, 5, 12 and 25.
 */

/** Lines the riding tests build, each with the height it starts from. */
const RIDES: Record<string, [string[], number]> = {
  'lift, drop': [LINES['lift, drop'], HEIGHT],
  'hill and both turns': [LINES['hill and both turns'], HEIGHT],
  'loop': [LINES.loop, HEIGHT],
  'two lift hills': [LINES['two lift hills'], HEIGHT],
  'after a chute': [LINES['after a chute'], HEIGHT],
  'after a big drop': [['start', 'drop', 'coaster', 'cst-lift', 'cst-drop', 'cst-r', 'cst-end', 'straight', 'finish'], 20],
  'after an air lift': [LINES['after an air lift'], HEIGHT],
  'then a pile-up gate': [['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-end', 'pileup', 'straight', 'finish'], HEIGHT],
  'then dominoes': [['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-l', 'cst-end', 'dominoes', 'straight', 'finish'], HEIGHT],
};

for (const [label, [ids, h]] of Object.entries(RIDES)) for (const w of Object.values(WORLDS)) {
  test(`marbles ride ${label} on ${w.label}: a race of ten and streams of 1, 5, 12 and 25, all home`, async () => {
    const r = await race(ids, w.g, 10, h);
    expect({ home: r.home, strays: r.strays, bad: r.bad }, `race: ${JSON.stringify(r)}`).toEqual(CLEAN(10));
    for (const n of [1, 5, 12, 25]) {
      const out = await play(ids, w.g, n, h);
      expect(clean(out), `${n} marbles: ${JSON.stringify(out)}`).toEqual(CLEAN(n));
    }
  }, 600_000);
}

/** Starts a race on a fresh sim and returns it with the coaster. */
async function racing(ids: string[], g: number, h = HEIGHT) {
  const R = await rapier(), run = new Run(ids, h), sim = new Sim(R);
  expect(run.ids).toEqual(ids);
  sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  (sim.machines.find(m => m instanceof Gate) as Gate).race(sim, 10);
  return { run, sim, co: machine(sim) };
}
const stepFor = (sim: Sim, secs: number, until: () => boolean = () => false) => { for (let t = 0; t < secs * Math.sqrt(G0 / sim.g) && !until(); t += STEP) sim.step(); };

test('two races in a row through the same coaster: the train is back and ready for the second', async () => {
  for (const w of [WORLDS.jupiter, WORLDS.earth]) {
    const { sim, co } = await racing(LINES.loop, w.g);
    stepFor(sim, 200, () => sim.home === 10);
    expect(sim.home, w.label).toBe(10);
    stepFor(sim, 30, () => co.phase === 'wait' && co.bay === 0);
    expect(co.phase).toBe('wait');
    sim.clearMarbles();
    (sim.machines.find(m => m instanceof Gate) as Gate).race(sim, 10);
    stepFor(sim, 200, () => sim.home === 10);
    expect(sim.home, `second race on ${w.label}`).toBe(10);
    expect(sim.marbles.filter(m => !m.home).length).toBe(0);
  }
}, 600_000);

test('riders stay in their tubs between the stations: no marble is ever more than a little outside its tub', async () => {
  const C = COASTER.car, worst: Record<string, number> = {};
  for (const name of ['loop', 'hill and both turns', 'two lift hills']) for (const w of Object.values(WORLDS)) {
    const { sim, co } = await racing(LINES[name], w.g);
    const bodies = (co as unknown as { bodies: { translation(): { x: number; y: number; z: number }; rotation(): { x: number; y: number; z: number; w: number } }[] }).bodies;
    const riders = new Map<object, number>();
    let most = 0, rode = 0;
    for (let t = 0; t < 200 * Math.sqrt(G0 / w.g) && sim.home < 10; t += STEP) {
      sim.step();
      if (co.phase === 'wait' && co.creep < 0) { riders.clear(); for (const [m, k] of co.aboard(sim)) riders.set(m, k); continue; }
      if (co.phase !== 'out') continue;
      if (riders.size) rode = Math.max(rode, riders.size);
      for (const [m, k] of riders as Map<typeof sim.marbles[0], number>) {
        // The marble's middle in its car's frame, and how far it is outside the space a marble's middle has in the tub.
        const c = bodies[k].translation(), r = bodies[k].rotation(), p = m.body.translation(), v = { x: p.x - c.x, y: p.y - c.y, z: p.z - c.z };
        const q = { w: r.w, x: -r.x, y: -r.y, z: -r.z }, tx = 2 * (q.y * v.z - q.z * v.y), ty = 2 * (q.z * v.x - q.x * v.z), tz = 2 * (q.x * v.y - q.y * v.x);
        const lx = v.x + q.w * tx + q.y * tz - q.z * ty, ly = v.y + q.w * ty + q.z * tx - q.x * tz, lz = v.z + q.w * tz + q.x * ty - q.y * tx;
        const T = C.tub, dx = Math.max(0, T.x0 + MR - lx, lx - (T.x1 - MR)), dz = Math.max(0, Math.abs(lz) - (T.halfWide - MR)), dy = Math.max(0, C.floor + MR - ly, ly - (C.floor + C.wall - MR));
        most = Math.max(most, Math.hypot(dx, dy, dz));
      }
    }
    expect(sim.home, `${name} on ${w.label}`).toBe(10);
    expect(rode, 'someone rode').toBeGreaterThan(0);
    worst[`${name} on ${w.label}`] = most;
  }
  for (const [k, v] of Object.entries(worst)) expect(v, `${k}: furthest a rider's middle got outside the space it has in its tub (measured up to about 0.1)`).toBeLessThan(0.15);
}, 600_000);

test('the harness comes down before the train leaves, lifts at the end station before tipping, and never presses on a marble', async () => {
  const { sim, co } = await racing(LINES.loop, WORLDS.jupiter.g);
  const bars = (co as unknown as { bars: { translation(): { x: number; y: number; z: number }; rotation(): { x: number; y: number; z: number; w: number } }[] }).bars;
  let leftDown = 0, tippedUp = 0, deepest = 0, tips = 0;
  for (let t = 0; t < 120 && sim.home < 10; t += STEP) {
    const was = co.phase;
    sim.step();
    if (was === 'wait' && co.phase === 'out') leftDown = Math.max(...co.bar);
    if (co.phase === 'tip' && co.t < Coaster.tipTime) { tips++; tippedUp = Math.max(tippedUp, COASTER.bar.open - Math.min(...co.bar)); }
    // How far any marble's middle is inside the harness's plate (its underside is the plate's local y = 0).
    for (let k = 0; k < 4; k++) {
      const c = bars[k].translation(), r = bars[k].rotation(), q = { w: r.w, x: -r.x, y: -r.y, z: -r.z };
      for (const m of sim.marbles) {
        const p = m.body.translation(), v = { x: p.x - c.x, y: p.y - c.y, z: p.z - c.z };
        const tx = 2 * (q.y * v.z - q.z * v.y), ty = 2 * (q.z * v.x - q.x * v.z), tz = 2 * (q.x * v.y - q.y * v.x);
        const lx = v.x + q.w * tx + q.y * tz - q.z * ty, ly = v.y + q.w * ty + q.z * tx - q.x * tz, lz = v.z + q.w * tz + q.x * ty - q.y * tx;
        if (Math.abs(lx) < C_W && lz < 0 && lz > -Coaster.barLen && ly < MR && ly > -MR) deepest = Math.max(deepest, MR - Math.abs(ly));
      }
    }
  }
  expect(sim.home).toBe(10);
  expect(leftDown, 'both harnesses down (or resting just above a marble) as the train leaves').toBeLessThan(0.3);
  expect(tips).toBeGreaterThan(0);
  expect(tippedUp, 'harnesses right up while the cars tip').toBeLessThan(1e-6);
  expect(deepest, 'never pressed into a marble').toBeLessThan(0.03);
}, 300_000);
const C_W = COASTER.car.tub.halfWide + COASTER.car.thick;

test('rebuilding while marbles are aboard, queued or in the tray loses and strands none', async () => {
  for (const w of [WORLDS.jupiter, WORLDS.earth]) {
    const ids = LINES['hill and both turns'], { run, sim, co } = await racing(ids, w.g);
    const rebuild = () => sim.setTrack(run.swept, run.extras, run.finish, run.machines);
    const coaster = () => machine(sim);
    // While some are aboard and some are queued: add and take away a piece after the line.
    stepFor(sim, 60, () => coaster().phase === 'wait' && coaster().aboard(sim).size > 2);
    run.undo(); run.append('curve-l'); run.append('finish'); rebuild();
    stepFor(sim, 1);
    run.undo(); run.undo(); run.append('finish'); rebuild();
    // Mid-ride: rebuild the run behind the line.
    stepFor(sim, 60, () => coaster().phase === 'out' && coaster().t > 3);
    expect(coaster().aboard(sim).size).toBeGreaterThan(0);
    run.undo(); run.append('finish'); rebuild();
    // While the tray has marbles in it.
    stepFor(sim, 60, () => coaster().phase === 'tip' && coaster().t > 2.5);
    run.undo(); run.append('finish'); rebuild();
    stepFor(sim, 240, () => sim.home === 10);
    expect({ world: w.label, home: sim.home }).toEqual({ world: w.label, home: 10 });
    expect(co).not.toBe(coaster());
  }
}, 600_000);

test('deleting the end station mid-ride brings the riders home to the station; finishing the line again sends them on', async () => {
  const ids = LINES.loop, { run, sim } = await racing(ids, WORLDS.jupiter.g);
  const rebuild = () => sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  stepFor(sim, 60, () => machine(sim).phase === 'out' && machine(sim).t > 2);
  const riding = machine(sim).aboard(sim).size;
  expect(riding).toBeGreaterThan(0);
  const tail = run.ids.slice(run.ids.indexOf('cst-end'));
  while (run.ids.length > ids.indexOf('cst-end')) run.undo();
  rebuild();
  stepFor(sim, 60, () => machine(sim).phase === 'wait');
  expect(machine(sim).phase).toBe('wait');
  expect(machine(sim).aboard(sim).size, 'riders came home aboard').toBe(riding);
  stepFor(sim, 10);
  expect(machine(sim).phase, 'an unfinished line keeps them in the station').toBe('wait');
  for (const id of tail) run.append(id);
  rebuild();
  stepFor(sim, 240, () => sim.home === 10);
  expect(sim.home).toBe(10);
}, 300_000);

test('the camera follows a marble riding the coaster, not one waiting at the gate; a pile-up gate after the line waits for riders', async () => {
  const { sim, co } = await racing(RIDES['then a pile-up gate'][0], WORLDS.earth.g);
  const pile = sim.machines.find(m => m instanceof Pileup) as Pileup;
  let sawRider = false, opened = false;
  for (let t = 0; t < 200 && sim.home < 10; t += STEP) {
    sim.step();
    // On the first ride nobody is further on than the riders: the one the camera follows (the leader) is aboard.
    const riding = [...co.aboard(sim).keys()];
    if (co.phase === 'out' && riding.length && sim.home === 0 && !sim.marbles.some(m => !riding.includes(m) && m.reach > co.spec.queue[1])) {
      sawRider = true;
      const lead = sim.marbles.filter(m => !m.home).reduce((a, b) => (along(b) > along(a) ? b : a));
      expect(riding, 'the leader is riding').toContain(lead);
    }
    if (pile.gate.open && !opened) { opened = true; expect(sim.marbles.filter(m => co.aboard(sim).has(m)).length, 'nobody still aboard when the pile-up gate opens').toBe(0); }
  }
  expect(sawRider).toBe(true);
  expect(sim.home).toBe(10);
}, 300_000);
