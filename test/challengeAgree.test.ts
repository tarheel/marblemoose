import { describe, expect, it } from 'vitest';
import { Run } from '../src/core/run';
import { LEVELS, levelTerrain, met, isRaceGoal, refuse, places, stars, buildDone, missReason, ringHole, type Level } from '../src/core/challenge';
import { hintFor, hintLines, nearMiss, sentences, wins, READY, type NearMiss } from '../src/core/hints';
import { raceLevel } from './helpers';

// What the player is told must agree with how the race is judged. The owner once found Marblebot cheering for a finish
// beside the circle (1-2: Left, Right, Long, Finish), then the race failed it; later (2026-12-21) that hints "seem to be
// wrong sometimes": they pointed at the level's own solution whatever the player had built. These tests build many runs per
// level, right and wrong, the way the strip allows them, and check that the goal ticks, the stars after a race and the
// hints all say the same thing, and that following the hints always ends in a run that passes.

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
/** The best race for a level: every marble home, and the winner as quick as it can be, or as slow as a level asks. */
const perfect = (l: { goals: { kind: string; secs?: number }[] }) => ({ home: 10, winner: Math.max(0, ...l.goals.flatMap(g => (g.kind === 'slow' ? [g.secs!] : []))) });
/** The run after a near-miss tip is done (with the edit bar's Swap, Delete or Add after). */
const applyTip = (ids: string[], m: NearMiss) => m.how === 'swap' ? [...ids.slice(0, m.at), m.id!, ...ids.slice(m.at + 1)]
  : m.how === 'delete' ? [...ids.slice(0, m.at), ...ids.slice(m.at + 1)] : [...ids.slice(0, m.at + 1), m.id!, ...ids.slice(m.at + 1)];

/** Follows hints, one after another, as a player would; the run it ends in, or a word on where that went wrong. */
function follow(l: Level, ids: string[]): Run | string {
  let run = build(l, ids)!;
  for (let k = 0; k < 16; k++) {
    const h = hintFor(l, run, null);
    if (h.parts[0] === READY) return run;
    for (const p of h.parts.flatMap(sentences)) if (!hintLines(l).includes(p)) return `not a recorded line: ${p}`;
    let next: string[];
    const m = run.ended ? nearMiss(l, run) : null;
    if (m) next = applyTip(run.ids, m);
    else if (!h.ghost) return `no way on: ${h.parts.join(' ')}`;
    else next = [...run.ids.slice(0, h.ghost.at), h.ghost.id];
    if (h.ghost && !(h.ghost.run.ids[h.ghost.at] === h.ghost.id && h.ghost.run.centerOf(h.ghost.at).length)) return 'the ghost is not the hinted piece';
    const to = build(l, next);
    if (!to) return `refused: ${next.join(' ')}`;
    run = to;
  }
  return 'never done';
}

describe('challenge: what the player is told agrees with the race', () => {
  it("1-2: the owner's Left, Right, Long, Finish does not count, its hint says why, and doing the hint passes the race", async () => {
    const l = LEVELS.find(x => x.id === '1-2')!, run = build(l, ['start', 'curve-l', 'curve-r', 'long', 'finish'])!;
    expect(buildDone(l, run)).toBe(false);
    expect(stars(l, run, PERFECT)).toBe(0);
    const h = hintFor(l, run, null), m = nearMiss(l, run)!;
    expect(h.parts[0]).toMatch(/isn.t in the circle/);
    expect(h.red).toEqual([m.at]);
    const fixed = build(l, applyTip(run.ids, m))!;
    expect(fixed && buildDone(l, fixed)).toBe(true);
    expect(stars(l, fixed, await raceLevel(l, 5, fixed.ids))).toBeGreaterThan(0);
  }, 120000);

  it('a hint goes on from the way the player is building, not only the level\'s own', () => {
    const l = LEVELS.find(x => x.id === '1-2')!, run = build(l, ['start', 'curve-r'])!;          // the other way round the tree
    const h = hintFor(l, run, null);
    expect(l.solution[1]).toBe('curve-l');
    expect(h.red).toEqual([]);
    expect(h.ghost!.at).toBe(2);
  });

  it('a finished run is told to race; after the race the hint depends on how it went', () => {
    const l = LEVELS.find(x => x.id === '2-3')!, slow = build(l, ['start', 'straight', 'straight', 'straight', 'long', 'finish'])!;
    expect(buildDone(l, slow)).toBe(true);
    expect(hintFor(l, slow, null).parts).toEqual([READY]);
    const h = hintFor(l, slow, { home: 10, winner: 6.4 });
    expect(h.parts[0]).toMatch(/too slow/);
    expect(h.ghost).toBeTruthy();
    const good = build(l, l.solution)!;
    expect(hintFor(l, good, { home: 10, winner: 4.5 }).parts[0]).toMatch(/every star/);
    expect(hintFor(l, good, { home: 10, winner: 5.2 }).parts[0]).toMatch(/another star/);
  });

  const fast = LEVELS.find(l => l.ways)!;
  it(`${fast.id}: every known way passes its race`, async () => {
    for (const ids of fast.ways!) {
      const run = build(fast, ids)!;
      expect(run && wins(fast, run), ids.join(' ')).toBe(true);
      expect(stars(fast, run, await raceLevel(fast, 41, ids)), ids.join(' ')).toBeGreaterThan(0);
    }
    expect(fast.ways!.map(w => w.join(' '))).toContain(fast.solution.join(' '));
  }, 120000);

  for (const l of LEVELS) {
    it(`${l.id} ${l.name}: goal ticks, stars and hints agree on hundreds of runs`, () => {
      const p = places(l);
      let built = 0, finished = 0, pass = 0, fail = 0, tips = 0;
      for (const ids of variants(l, 17 + l.id.charCodeAt(2), 150)) {
        const run = build(l, ids);
        if (!run) continue;
        built++;
        const done = buildDone(l, run), win = stars(l, run, perfect(l));
        // The Goal button turns green exactly when a perfect race would pass.
        expect({ ids: ids.join(' '), green: done }).toEqual({ ids: ids.join(' '), green: win > 0 });
        if (run.ended) { finished++; if (done) pass++; else fail++; }
        // Green rings and circles look right: the finish tub's middle is in the circle when it counts, and a track whose
        // middle passes close to a ring's middle always counts (one that only grazes it does not; a run that stops inside
        // the ring has not gone through yet).
        const f = run.finish;
        if (p.circle && f) expect(Math.hypot(f.x - p.circle.x, f.z - p.circle.z) <= p.circle.r).toBe(met(l, { kind: 'circle' }, run, null));
        p.rings.forEach((r, k) => {
          let near = Infinity;
          for (let i = 0; i < run.ids.length; i++) for (const line of run.centerOf(i)) for (let j = 0; j < line.length; j += 3) near = Math.min(near, Math.hypot(line[j] - r.x, line[j + 1] - r.y, line[j + 2] - r.z));
          const ok = met(l, { kind: 'ring', ring: k }, run, null);
          if (run.ended && near < ringHole(r) * 0.5) expect({ ids: ids.join(' '), ring: k, ok }).toEqual({ ids: ids.join(' '), ring: k, ok: true });
          if (ok) expect(near).toBeLessThan(ringHole(r) + 0.1);
        });
        // A one-change tip really fixes the build; and following the hints from a run (a sample of them) ends in one that wins.
        if (run.ended && !done) {
          const m = nearMiss(l, run);
          if (m) {
            tips++;
            const fixed = build(l, applyTip(run.ids, m));
            expect({ ids: ids.join(' '), fixed: !!fixed && wins(l, fixed) }).toEqual({ ids: ids.join(' '), fixed: true });
          }
          if (finished % 12 === 0) expect(hintFor(l, run, null).parts[0]).toBe(missReason(l, l.goals.find(g => !isRaceGoal(g) && !met(l, g, run, null))!));
        }
        if (built % 12 === 0) {
          const end = follow(l, run.ids);
          expect({ ids: ids.join(' '), hints: typeof end === 'string' ? end : wins(l, end) || end.ids.join(' ') === ids.join(' ') }).toEqual({ ids: ids.join(' '), hints: true });
        }
        // Bonus goals never count without the main goals.
        expect(win === 0 || l.goals.every(g => isRaceGoal(g) || met(l, g, run, null))).toBe(true);
      }
      // Enough of both kinds to mean something.
      expect(built).toBeGreaterThan(40);
      expect(finished).toBeGreaterThan(10);
      expect(pass, `${l.id}: no other run passes`).toBeGreaterThan(0);
      // A level won only in the race (3-7, Make it last) has no build goal to miss, so every finished run is ready to race.
      if (l.goals.some(g => !isRaceGoal(g))) {
        expect(fail, `${l.id}: no finished run fails`).toBeGreaterThan(0);
        expect(tips, `${l.id}: no near miss has a tip`).toBeGreaterThan(0);
      }
    });

    it(`${l.id} ${l.name}: other runs that pass while building also pass the race, and runs that miss fail it`, async () => {
      const runs = variants(l, 91 + l.id.charCodeAt(2), 0).map(ids => build(l, ids)).filter((r): r is Run => !!r && r.ended);
      const good = runs.filter(r => buildDone(l, r) && r.ids.join() !== l.solution.join()).slice(0, 2), bad = runs.filter(r => !buildDone(l, r)).slice(0, 1);
      for (const r of [...good, ...bad]) {
        const race = await raceLevel(l, 3, r.ids), got = stars(l, r, race);
        const raceGoals = l.goals.filter(isRaceGoal).every(g => met(l, g, r, race));
        expect({ ids: r.ids.join(' '), passed: got > 0 }).toEqual({ ids: r.ids.join(' '), passed: buildDone(l, r) && raceGoals });
        // (In a level with a disaster, a slow run that is built right still loses marbles: that is the level.)
        if (buildDone(l, r) && !l.disaster) expect({ ids: r.ids.join(' '), home: race.home >= 8 }).toEqual({ ids: r.ids.join(' '), home: true });
      }
    }, 240000);
  }
});
