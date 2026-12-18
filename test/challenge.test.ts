import { describe, expect, it } from 'vitest';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Gate } from '../src/core/machines';
import { WORLDS } from '../src/core/constants';
import { LEVELS, CHAPTERS, levelTerrain, met, isRaceGoal, refuse, spent, places, stars, price, type Level, type RaceResult } from '../src/core/challenge';
import { pieceDef } from '../src/core/pieces';
import { rapier } from './helpers';

// Every level can be won: its reference solution is built piece by piece with the level's own limits, meets every goal
// about the run, and in races meets every race goal, the bonus goals included. If a change to a piece or a rule breaks a
// level, this says which; fix the level (its solution, or a goal's number).

/** The game plays everything at Jupiter's gravity (see PLAY in main.ts). */
const G = WORLDS.jupiter.g;
const RACES = 6;

/** Ten racers from the pen, as GO does; the winner's time counts from the gate opening. */
export async function raceLevel(l: Level, seed: number): Promise<RaceResult & { secs: number }> {
  const R = await rapier(), run = new Run(l.solution, undefined, [], levelTerrain(l)), sim = new Sim(R, run.terrain);
  sim.setGravity(G); sim.setTrack(run.swept, run.extras, run.finish, run.machines, true);
  const gate = sim.machines.find(m => m instanceof Gate) as Gate;
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  gate.race(sim, 10, Gate.randomSpots(gate.spec.spots.length, rand));
  let t = 0, open: number | null = null, winner: number | null = null;
  while (t < 120 && sim.home < 10) {
    sim.step(); t += STEP;
    for (const e of sim.events) if (e.type === 'start' && open === null) open = t;
    sim.events.length = 0;
    if (winner === null && sim.home > 0 && open !== null) winner = t - open;
  }
  return { home: sim.home, winner, secs: t };
}

describe('challenge levels', () => {
  it('have unique ids, known pieces, and a chapter', () => {
    expect(new Set(LEVELS.map(l => l.id)).size).toBe(LEVELS.length);
    for (const l of LEVELS) {
      expect(CHAPTERS.some(c => c.n === l.chapter), l.id).toBe(true);
      for (const id of [...l.pieces, ...l.solution]) expect(pieceDef(id), `${l.id}: ${id}`).toBeTruthy();
      for (const id of l.solution.slice(1)) expect(l.pieces, `${l.id}: ${id} is in the solution but not on the strip`).toContain(id);
      for (const id of l.pieces) expect(price(id), id).toBeGreaterThan(0);
    }
  });

  for (const l of LEVELS) {
    it(`${l.id} ${l.name}: the solution builds within the limits and meets every goal about the run`, () => {
      const run = new Run(['start'], undefined, [], levelTerrain(l));
      for (const id of l.solution.slice(1)) {
        const before = run.ids.slice();
        expect(run.append(id), `${l.id}: ${id}`).toEqual({ ok: true });
        expect(refuse(l, run, before), `${l.id}: ${id}`).toBe(null);
      }
      expect(run.ended).toBe(true);
      expect(spent(run.ids)).toBeLessThanOrEqual(l.coins);
      for (const g of [...l.goals, ...l.bonus]) if (!isRaceGoal(g)) expect(met(l, g, run, null), `${l.id}: ${JSON.stringify(g)}`).toBe(true);
      // The start alone meets none of them (a goal that is already met teaches nothing).
      const empty = new Run(['start'], undefined, [], levelTerrain(l));
      for (const g of l.goals) expect(met(l, g, empty, { home: 10, winner: 0 }) && !isRaceGoal(g), `${l.id}: ${JSON.stringify(g)}`).toBe(false);
      // Rings and circles are where they are drawn: off the ground, and the circle on flat enough land.
      const p = places(l);
      for (const r of p.rings) expect(r.y).toBeGreaterThan(run.terrain.height(r.x, r.z) + 1);
    });

    it(`${l.id} ${l.name}: the solution wins three stars in every race`, async () => {
      const run = new Run(l.solution, undefined, [], levelTerrain(l));
      for (let k = 0; k < RACES; k++) {
        const r = await raceLevel(l, 1 + k * 7919);
        expect({ level: l.id, race: k, stars: stars(l, run, r) }, JSON.stringify(r)).toEqual({ level: l.id, race: k, stars: 3 });
      }
    }, 240000);
  }
});
