import { describe, expect, it } from 'vitest';
import { Run } from '../src/core/run';
import { LEVELS, CHAPTERS, levelTerrain, met, isRaceGoal, refuse, spent, places, stars, price, styled, buildDone, LeadCount, ghostHint } from '../src/core/challenge';
import { pieceDef } from '../src/core/pieces';
import { raceLevel } from './helpers';

// Every level can be won: its reference solution is built piece by piece with the level's own limits, meets every goal
// about the run, and in races meets every race goal, the bonus goals included. If a change to a piece or a rule breaks a
// level, this says which; fix the level (its solution, or a goal's number).

const RACES = 6;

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

    if (l.style?.length) it(`${l.id} ${l.name}: the style star can be earned (its pinned run passes and is stylish in every race)`, async () => {
      const ids = l.styleRun!;
      expect(ids, `${l.id}: a level with style goals pins a run that meets one`).toBeTruthy();
      const run = new Run(['start'], undefined, [], levelTerrain(l));
      for (const id of ids.slice(1)) { const before = run.ids.slice(); expect(run.append(id), `${l.id}: ${id}`).toEqual({ ok: true }); expect(refuse(l, run, before)).toBe(null); }
      expect(spent(run.ids)).toBeLessThanOrEqual(l.coins);
      expect(buildDone(l, run)).toBe(true);
      for (let k = 0; k < 3; k++) {
        const r = await raceLevel(l, 3 + k * 7919, ids);
        expect({ level: l.id, race: k, styled: styled(l, run, r), passed: stars(l, run, r) > 0 }, JSON.stringify(r)).toEqual({ level: l.id, race: k, styled: true, passed: true });
      }
    }, 240000);
  }
});

describe('style star and hints', () => {
  it('a style goal adds one star to a passed race, never past three, and nothing to a failed one', () => {
    const l = LEVELS.find(x => x.id === '2-1')!, sol = new Run(l.solution, undefined, [], levelTerrain(l)), big = new Run(l.styleRun!, undefined, [], levelTerrain(l));
    expect(stars(l, big, { home: 10, winner: 12 })).toBe(2);            // no thrift, style: 1 + 1
    expect(stars(l, big, { home: 10, winner: 9 })).toBe(1);             // no thrift, no style
    expect(stars(l, sol, { home: 10, winner: 12 })).toBe(3);            // thrift and style: still 3
    expect(stars(l, big, { home: 2, winner: 12 })).toBe(0);             // failed
  });

  it('lead changes: the scramble out of the pen and a marble alongside for a moment do not count', () => {
    const c = new LeadCount(), dt = 1 / 60;
    for (let t = 0; t < 1; t += dt) c.tick(Math.floor(t * 20) % 3, dt, false);   // the first second: anything goes
    for (let t = 0; t < 1; t += dt) c.tick(0, dt, false);
    for (let t = 0; t < 0.3; t += dt) c.tick(1, dt, false);                     // too short to count
    for (let t = 0; t < 1; t += dt) c.tick(0, dt, false);
    expect(c.changes).toBe(0);
    for (let t = 0; t < 1; t += dt) c.tick(2, dt, false);
    expect(c.changes).toBe(1);
    c.tick(0, 1, true);                                                          // someone is home: decided
    for (let t = 0; t < 2; t += dt) c.tick(0, dt, false);
    expect(c.changes).toBe(1);
  });

  it('the ghost-piece hint is the next piece of the solution, where it goes, and fits there', () => {
    for (const l of LEVELS) {
      const t = levelTerrain(l);
      for (let k = 1; k < l.solution.length; k++) {
        const run = new Run(l.solution.slice(0, k), undefined, [], t), h = ghostHint(l, run)!;
        expect(h, `${l.id} after ${k}`).toBeTruthy();
        expect([h.at, h.id, h.wrong]).toEqual([k, l.solution[k], null]);
        expect(h.ghost.centerOf(h.at).length).toBeGreaterThan(0);
      }
      expect(ghostHint(l, new Run(l.solution, undefined, [], t))).toBe(null);
    }
    // A run that goes another way: the hint says which piece to change.
    const l = LEVELS.find(x => x.id === '1-2')!, wrong = new Run(['start', 'curve-l', 'curve-r', 'long', 'finish'], undefined, [], levelTerrain(l));
    expect(ghostHint(l, wrong)).toMatchObject({ at: 2, id: 'straight', wrong: 2 });
  });
});
