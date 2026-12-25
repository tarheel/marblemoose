/*
 * The coaster's looks and sounds (build step 4) read the ride; they never change it. These check
 * that what they read is right: the non-allocating rail frame matches the physics' car pose, the
 * thrills and brakes are where the track says, and the sounds come at the right moments (no
 * screams on the empty haul back, chain clacks only on a lift hill).
 */
import { describe, expect, test } from 'vitest';
import { Run } from '../src/core/run';
import { coasterTrack, PITCH, COASTER, type CoasterTrack } from '../src/core/coaster';
import type { Coaster } from '../src/core/machines';
import { railFrame, frame, RideNotes, CoasterSounds, rideEye, rideEyeBuf, RIDE, photoMoment, PHOTO, carS, type CoasterVoice } from '../src/coasterRide';
import { Coaster as CoasterMachine } from '../src/core/machines';
import { FLAG_LOOP } from '../src/core/coaster';

const line = (ids: string[]): CoasterTrack => {
  const l = new Run(ids).lines.find(x => x.kind === 'coaster')!;
  return coasterTrack(l.center, l.flags, l.to >= 0);
};
const LOOP = ['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-loop', 'cst-track', 'cst-end', 'straight', 'finish'];
const TURNS = ['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-hill', 'cst-l', 'cst-track', 'cst-r', 'cst-end', 'straight', 'finish'];

describe('coaster looks', () => {
  test('the rail frame is the car pose, without new objects', () => {
    for (const ids of [LOOP, TURNS]) {
      const tr = line(ids), o = frame();
      for (let s = -1; s < tr.length + 1; s += 0.37) {
        const p = tr.carPose(s);
        railFrame(tr, s, o);
        expect(Math.hypot(o.x - p.x, o.y - p.y, o.z - p.z)).toBeLessThan(1e-9);
        expect(Math.hypot(o.ux - p.up.x, o.uy - p.up.y, o.uz - p.up.z)).toBeLessThan(1e-9);
        expect(Math.hypot(o.fx - p.fwd.x, o.fy - p.fwd.y, o.fz - p.fwd.z)).toBeLessThan(1e-9);
      }
    }
  });

  test('thrills on the drop and in the loop, none on the lift; brakes into the end station', () => {
    const tr = line(LOOP), notes = new RideNotes(tr);
    expect(notes.thrills.length).toBeGreaterThanOrEqual(2);
    expect(notes.thrills.some(z => z.loop)).toBe(true);
    // Nothing on the lift: it climbs.
    for (const z of notes.thrills) for (let s = z.a; s <= z.b; s += 0.1) expect(notes.chainAt(s)).toBe(false);
    const lift = notes.thrills[0];
    expect(lift.size).toBeGreaterThan(3);                           // the first drop falls about 5
    const end = notes.brakes[notes.brakes.length - 1];
    expect(end.b).toBeGreaterThan(tr.s1 - 0.5);
    expect(end.a).toBeLessThan(tr.s1 - 1);
    // Turns lean opposite ways.
    const t2 = line(TURNS), n2 = new RideNotes(t2);
    let lo = 0, hi = 0;
    for (let i = 0; i < t2.n; i++) { lo = Math.min(lo, n2.side[i]); hi = Math.max(hi, n2.side[i]); }
    expect(lo).toBeLessThan(-0.2); expect(hi).toBeGreaterThan(0.2);
  });

  test('sounds: bell at dispatch, chain only on the lift, screams on drops and the loop only, none on the haul back', () => {
    const tr = line(LOOP), notes = RideNotes.of(tr);
    const fake = { phase: 'wait', creep: -1, bar: [COASTER.bar.open, COASTER.bar.open], ride: tr, at: tr.s0, s() { return this.at; }, wreck: { size: 0 } };
    const heard: Record<string, number> = {}, when: [string, number][] = [];
    let now = 0;
    const note = (k: string) => { heard[k] = (heard[k] ?? 0) + 1; when.push([k, fake.at]); };
    const voice: CoasterVoice = { chain: () => note('chain'), roar: () => {}, scream: () => note('scream'), hiss: () => note('hiss'), ratchet: () => note('ratchet'), clunk: () => note('clunk'), puff: () => note('puff'), bell: () => note('bell') };
    const ears = new CoasterSounds(), m = fake as unknown as Coaster, dt = 1 / 60;
    const tick = () => { now += dt; ears.update(m, now, 1, voice); };
    tick();
    // The harnesses come down, and the train leaves.
    for (let k = 0; k < 80; k++) { fake.bar = fake.bar.map(a => Math.max(0.4, a - 1.4 * dt)); tick(); }
    expect(heard.ratchet).toBeGreaterThan(4); expect(heard.clunk).toBe(2);
    fake.phase = 'out';
    let loud = 0;
    for (let t = 0; t <= tr.duration; t += dt) { fake.at = tr.sAt(t); now += dt; loud = Math.max(loud, ears.update(m, now, 1, voice)); }
    expect(heard.bell).toBe(1);
    expect(loud).toBeGreaterThan(0.6);
    const chain = when.filter(w => w[0] === 'chain').map(w => w[1]);
    expect(chain.length).toBeGreaterThan(15);
    for (const s of chain) expect(notes.chainAt(s + PITCH / 2) || notes.chainAt(s - PITCH / 2)).toBe(true);
    // Each car screams once per thrill: two riders a car.
    expect(heard.scream).toBe(notes.thrills.length * 4);
    expect(heard.hiss).toBeGreaterThanOrEqual(1);
    // The empty haul back: fast, and nobody screams.
    const before = heard.scream;
    fake.phase = 'stop'; tick(); fake.phase = 'tip'; tick();
    fake.bar = [COASTER.bar.open, COASTER.bar.open]; tick();
    expect(heard.puff).toBe(2);
    fake.phase = 'back';
    for (let s = tr.s1; s > tr.s0 - PITCH; s -= 14 * dt) { fake.at = s; tick(); }
    expect(heard.scream).toBe(before);
  });

  test('the ride view rolls only a little in banked turns, and goes round a loop with the car', () => {
    const b = rideEyeBuf(), F = frame();
    const t = line(TURNS);
    let most = 0, bank = 0;
    for (let s = t.s0; s < t.s1; s += 0.2) {
      expect(rideEye({ ride: t, s: () => s } as unknown as Coaster, b)).toBe(true);
      // Roll: how far up leans out of the upright plane the view looks along.
      const dx = b.look[0] - b.eye[0], dz = b.look[2] - b.eye[2], h = Math.hypot(dx, dz);
      if (h > 0.3) most = Math.max(most, Math.abs(Math.asin((b.up[0] * -dz + b.up[2] * dx) / h)));
      railFrame(t, s + PITCH / 2, F); bank = Math.max(bank, Math.acos(Math.min(1, F.uy)));
    }
    expect(bank).toBeGreaterThan(0.9);                 // the turns bank steeply...
    expect(most).toBeLessThan(0.45);                   // ...the view rolls far less
    const l = line(LOOP);
    let top = 0;
    for (let i = 0; i < l.n; i++) if (l.flags[i] & FLAG_LOOP && l.P[3 * i + 1] > l.P[3 * top + 1]) top = i;
    rideEye({ ride: l, s: () => top * l.ds - PITCH / 2 } as unknown as Coaster, b);
    expect(b.up[1]).toBeLessThan(-0.5);
  });

  test('the ride view sits in the front seat: over the front car, clear of its walls and the loop, rising clear of the tip at the End station', () => {
    const b = rideEyeBuf(), C = COASTER.car, w = C.tub.halfWide + C.thick;
    for (const ids of [LOOP, TURNS]) {
      const tr = line(ids);
      let nearLoop = Infinity;
      for (let s = tr.s0; s <= tr.s1; s += 0.1) {
        expect(rideEye({ ride: tr, s: () => s, phase: 'out', t: 0 } as unknown as Coaster, b)).toBe(true);
        // In the front car's frame: over its tub, behind its riders' heads, well above the end walls' tops.
        const p = tr.carPose(s + PITCH / 2), f = p.fwd, u = p.up, r = { x: f.y * u.z - f.z * u.y, y: f.z * u.x - f.x * u.z, z: f.x * u.y - f.y * u.x };
        const d = [b.eye[0] - p.x, b.eye[1] - p.y, b.eye[2] - p.z], lx = d[0] * f.x + d[1] * f.y + d[2] * f.z, ly = d[0] * u.x + d[1] * u.y + d[2] * u.z, lz = d[0] * r.x + d[1] * r.y + d[2] * r.z;
        expect(lx).toBeGreaterThan(C.tub.x0); expect(lx).toBeLessThan(0.6);
        expect(Math.abs(lz)).toBeLessThan(0.35);
        expect(ly).toBeGreaterThan(C.floor + C.wall + C.ends + 0.25);
        // Never near the rails anywhere else (a loop's far side, the track below or beside).
        for (let v = s - 12; v <= s + 12; v += 0.2) {
          if (Math.abs(v - s - PITCH / 2) < 2) continue;
          const q = tr.railAt(v); nearLoop = Math.min(nearLoop, Math.hypot(b.eye[0] - q.x, b.eye[1] - q.y, b.eye[2] - q.z));
        }
      }
      expect(nearLoop).toBeGreaterThan(1.4);
    }
    // At the End station the eye rises while the train stops, and stays clear of everything the tipping car sweeps (its open
    // harness flap reaches furthest from the hinge, about 2.9 with its padding).
    const tr = line(LOOP), s = tr.s1, fake = { ride: tr, s: () => s, phase: 'stop', t: 0 } as { ride: CoasterTrack; s: () => number; phase: string; t: number };
    rideEye(fake as unknown as Coaster, b); const low = b.eye[1];
    fake.t = COASTER.stop; rideEye(fake as unknown as Coaster, b);
    expect(b.eye[1] - low).toBeCloseTo(RIDE.lift, 5);
    fake.phase = 'tip';
    const H = CoasterMachine.barHinge, open = COASTER.bar.open, tipTip = { y: H.y + CoasterMachine.barLen * Math.sin(open), z: -(H.z + CoasterMachine.barLen * Math.cos(Math.PI - open)) };
    const hinge = { y: C.floor - C.thick - 0.01, z: w + 0.01 }, sweep = Math.hypot(tipTip.y - hinge.y, tipTip.z - hinge.z) + COASTER.bar.thick + 0.07;
    for (fake.t = 0; fake.t < 4; fake.t += 0.25) {
      rideEye(fake as unknown as Coaster, b);
      for (const k of [0, 1]) {
        const p = tr.carPose(s + (k === 0 ? PITCH / 2 : -PITCH / 2)), u = p.up, f = p.fwd, r = { x: f.y * u.z - f.z * u.y, y: f.z * u.x - f.x * u.z, z: f.x * u.y - f.y * u.x };
        const d = [b.eye[0] - p.x, b.eye[1] - p.y, b.eye[2] - p.z], ly = d[0] * u.x + d[1] * u.y + d[2] * u.z, lz = d[0] * r.x + d[1] * r.y + d[2] * r.z;
        expect(Math.hypot(ly - hinge.y, lz - hinge.z), `car ${k}`).toBeGreaterThan(sweep);
      }
    }
  });
});


test('the ride photo is taken only on a tall drop, from in front of the riders', () => {
  const tr = line(LOOP), notes = RideNotes.of(tr), at = (s: number, phase = 'out') => photoMoment({ phase, ride: tr, s: () => s } as unknown as Coaster);
  let seen = 0;
  for (let s = tr.s0; s < tr.s1; s += 0.2) {
    const spots = at(s); if (!spots) continue;
    seen++;
    const z = notes.thrills[notes.thrill(carS(s, 0))];
    expect(z.loop).toBe(false); expect(z.size).toBeGreaterThanOrEqual(PHOTO.tall);
    const f = railFrame(tr, carS(s, 0), frame());
    expect(f.fy).toBeLessThan(-0.4);
    for (const { eye, look } of spots) expect((eye[0] - look[0]) * f.fx + (eye[1] - look[1]) * f.fy + (eye[2] - look[2]) * f.fz).toBeGreaterThan(2);
    expect(at(s, 'back')).toBeNull();
  }
  expect(seen).toBeGreaterThan(0);
});
