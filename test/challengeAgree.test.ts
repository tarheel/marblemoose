import { describe, expect, it } from 'vitest';
import { Run } from '../src/core/run';
import { LEVELS, levelTerrain, met, isRaceGoal, refuse, places, stars, buildDone, missText, stepDone, RING_HOLE, nearMiss, missHelp, tipLines, tipText, LOOKED, type Level, type NearMiss } from '../src/core/challenge';
import { raceLevel } from './helpers';

// What the player is told while building must agree with how the race is judged. The owner found the guide cheering
// "You made it around!" for a finish beside the circle (1-2: Left, Right, Long, Finish), then the race failed it for not
// being in the circle. These tests build many runs per level, right and wrong, the way the strip allows them, and check
// that the guide's cheer, its "not quite" line, the green goal chips and the stars after a race all say the same thing.

/** Builds `ids` as the strip would let a player: each piece must pass the run's rules and the level's limits. Null if refused. */
function build(l: Level, ids: string[]): Run | null {
  const run = new Run(['start'], undefined, [], levelTerrain(l));
  for (const id of ids.slice(1)) {
    const before = run.ids.slice();
    if (!run.append(id).ok) return null;
    if (refuse(l, run, before)) return null;
  }
  return run;
}

/** Runs one change away from the solution (a piece swapped, added or taken out), and random runs from the level's pieces. */
function variants(l: Level, seed: number, random: number): string[][] {
  const sol = l.solution, out: string[][] = [];
  for (let i = 1; i < sol.length; i++) {
    out.push([...sol.slice(0, i), ...sol.slice(i + 1)]);
    for (const id of l.pieces) { out.push([...sol.slice(0, i), id, ...sol.slice(i + 1)]); out.push([...sol.slice(0, i), id, ...sol.slice(i)]); }
  }
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < random; k++) {
    const run = new Run(['start'], undefined, [], levelTerrain(l));
    for (let n = 0; n < 12 && !run.ended; n++) {
      const fits = l.pieces.filter(id => { const before = run.ids.slice(); if (!run.append(id).ok) return false; const ok = !refuse(l, run, before); run.undo(); return ok; });
      if (!fits.length) break;
      // Lean toward finishing, as a player does once the run is long.
      const fin = fits.includes('finish') && rand() < 0.12 + n * 0.04;
      run.append(fin ? 'finish' : fits[Math.floor(rand() * fits.length)]);
    }
    out.push(run.ids.slice());
  }
  return out;
}

const PERFECT = { home: 10, winner: 0 };
/** The run after a near-miss tip is done (with the edit bar's Swap, Delete or Add after). */
const applyTip = (ids: string[], m: NearMiss) => m.how === 'swap' ? [...ids.slice(0, m.at), m.id!, ...ids.slice(m.at + 1)]
  : m.how === 'delete' ? [...ids.slice(0, m.at), ...ids.slice(m.at + 1)] : [...ids.slice(0, m.at + 1), m.id!, ...ids.slice(m.at + 1)];

describe('challenge: what the player is told agrees with the race', () => {
  it("1-2: the owner's Left, Right, Long, Finish is not cheered, is told why, and fails the race", () => {
    const l = LEVELS.find(x => x.id === '1-2')!, run = build(l, ['start', 'curve-l', 'curve-r', 'long', 'finish'])!;
    expect(run).toBeTruthy();
    expect(buildDone(l, run)).toBe(false);
    expect(missText(l, run)).toMatch(/not in the circle/);
    expect(stars(l, run, PERFECT)).toBe(0);
    for (const s of l.guide!) if (s.until && 'goals' in s.until) expect(stepDone(l, s.until, { run, racing: false, home: 0 })).toBe(false);
  });

  it("1-2: the near-miss tip for the owner's run points at a piece, and doing it passes the race", async () => {
    const l = LEVELS.find(x => x.id === '1-2')!, run = build(l, ['start', 'curve-l', 'curve-r', 'long', 'finish'])!;
    const h = missHelp(l, run)!, m = nearMiss(l, run)!;
    expect(h.parts[0]).toMatch(/not in the circle/);
    expect(h.parts[1]).toMatch(/^So close!/);
    expect(h.at).toBe(m.at);
    const fixed = build(l, applyTip(run.ids, m))!;
    expect(fixed && buildDone(l, fixed)).toBe(true);
    const race = await raceLevel(l, 5, fixed.ids);
    expect(stars(l, fixed, race)).toBeGreaterThan(0);
  }, 120000);

  it('camera steps wait for a real look around or zoom', () => {
    const l = LEVELS.find(x => x.id === '1-2')!, run = build(l, ['start'])!;
    const step = l.guide!.find(s => s.until && 'look' in s.until)!;
    expect(step).toBeTruthy();
    const at = (around: number, zoom: number) => stepDone(l, step.until, { run, racing: false, home: 0, looked: { around, zoom } });
    expect(at(0, 0)).toBe(false);
    expect(at(LOOKED.around - 1, 0)).toBe(false);
    expect(at(LOOKED.around, 0)).toBe(true);
    const z = LEVELS.find(x => x.id === '1-4')!.guide!.find(s => s.until && 'look' in s.until)!;
    expect(stepDone(l, z.until, { run, racing: false, home: 0, looked: { around: 999, zoom: 0 } })).toBe(false);
    expect(stepDone(l, z.until, { run, racing: false, home: 0, looked: { around: 0, zoom: LOOKED.zoom } })).toBe(true);
  });

  it('guide steps only cheer for something the game can count, and point at pieces on the strip', () => {
    for (const l of LEVELS) for (const s of l.guide ?? []) {
      if (s.cheer) expect(s.until && !('next' in s.until), `${l.id}: "${s.cheer}"`).toBe(true);
      if (s.point && 'card' in s.point) expect(l.pieces, `${l.id}`).toContain(s.point.card);
      if (s.until && 'has' in s.until) expect(l.pieces, `${l.id}`).toContain(s.until.has);
      if (s.point && 'ring' in s.point) expect(s.point.ring).toBeLessThan(l.rings?.length ?? 0);
      if (s.point && 'circle' in s.point) expect(l.circle, l.id).toBeTruthy();
      if (s.point && 'zone' in s.point) expect(s.point.zone).toBeLessThan(l.zones?.length ?? 0);
    }
  });

  for (const l of LEVELS) {
    it(`${l.id} ${l.name}: cheer, "not quite", goal chips and stars agree on hundreds of runs`, () => {
      const p = places(l);
      let built = 0, finished = 0, pass = 0, fail = 0, tips = 0;
      for (const ids of variants(l, 17 + l.id.charCodeAt(2), 150)) {
        const run = build(l, ids);
        if (!run) continue;
        built++;
        const done = buildDone(l, run), miss = missText(l, run), win = stars(l, run, PERFECT);
        // The guide cheers exactly when a perfect race would pass, and says what is wrong exactly when it would not.
        expect({ ids: ids.join(' '), cheer: done }).toEqual({ ids: ids.join(' '), cheer: win > 0 });
        if (run.ended) { finished++; expect({ ids: ids.join(' '), miss: miss !== null }).toEqual({ ids: ids.join(' '), miss: !done }); if (done) pass++; else fail++; }
        else expect(miss).toBe(null);
        // A guide step that waits for the goals agrees with the chips: every main goal chip green.
        for (const s of l.guide ?? []) if (s.until && 'goals' in s.until) expect(stepDone(l, s.until, { run, racing: false, home: 0 })).toBe(done);
        // Green rings and circles look right: the finish tub's middle is in the circle when it counts, and a track whose
        // middle passes close to a ring's middle always counts (one that only grazes it does not; a run that stops inside
        // the ring has not gone through yet).
        const f = run.finish;
        if (p.circle && f) expect(Math.hypot(f.x - p.circle.x, f.z - p.circle.z) <= p.circle.r).toBe(met(l, { kind: 'circle' }, run, null));
        p.rings.forEach((r, k) => {
          let near = Infinity;
          for (let i = 0; i < run.ids.length; i++) for (const line of run.centerOf(i)) for (let j = 0; j < line.length; j += 3) near = Math.min(near, Math.hypot(line[j] - r.x, line[j + 1] - r.y, line[j + 2] - r.z));
          const ok = met(l, { kind: 'ring', ring: k }, run, null);
          if (run.ended && near < RING_HOLE * 0.5) expect({ ids: ids.join(' '), ring: k, ok }).toEqual({ ids: ids.join(' '), ring: k, ok: true });
          if (ok) expect(near).toBeLessThan(RING_HOLE + 0.1);
        });
        // A near-miss tip, when there is one, is a recorded line and really fixes the build.
        if (run.ended && !done) {
          const m = nearMiss(l, run);
          if (m) {
            tips++;
            expect(tipLines(l)).toContain(tipText(m));
            const fixed = build(l, applyTip(run.ids, m));
            expect({ ids: ids.join(' '), tip: tipText(m), fixed: !!fixed && buildDone(l, fixed) }).toEqual({ ids: ids.join(' '), tip: tipText(m), fixed: true });
          }
        } else expect(nearMiss(l, run)).toBe(null);
        // Bonus goals never count without the main goals.
        expect(win === 0 || l.goals.every(g => isRaceGoal(g) || met(l, g, run, null))).toBe(true);
      }
      // Enough of both kinds to mean something.
      expect(built).toBeGreaterThan(40);
      expect(finished).toBeGreaterThan(10);
      expect(pass, `${l.id}: no other run passes`).toBeGreaterThan(0);
      expect(fail, `${l.id}: no finished run fails`).toBeGreaterThan(0);
      expect(tips, `${l.id}: no near miss has a tip`).toBeGreaterThan(0);
    });

    it(`${l.id} ${l.name}: other runs that pass while building also pass the race, and runs that miss fail it`, async () => {
      const runs = variants(l, 91 + l.id.charCodeAt(2), 0).map(ids => build(l, ids)).filter((r): r is Run => !!r && r.ended);
      const good = runs.filter(r => buildDone(l, r) && r.ids.join() !== l.solution.join()).slice(0, 2), bad = runs.filter(r => !buildDone(l, r)).slice(0, 1);
      for (const r of [...good, ...bad]) {
        const race = await raceLevel(l, 3, r.ids), got = stars(l, r, race);
        const raceGoals = l.goals.filter(isRaceGoal).every(g => met(l, g, r, race));
        expect({ ids: r.ids.join(' '), passed: got > 0 }).toEqual({ ids: r.ids.join(' '), passed: buildDone(l, r) && raceGoals });
        if (buildDone(l, r)) expect({ ids: r.ids.join(' '), home: race.home >= 8 }).toEqual({ ids: r.ids.join(' '), home: true });
      }
    }, 240000);
  }
});
