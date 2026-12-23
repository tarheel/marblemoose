import { describe, expect, it } from 'vitest';
import { Run, DEMO_RUN } from '../src/core/run';
import { NEW_START_HEIGHT } from '../src/core/constants';
import { surprisePiece, finishPieces, ideaPieces } from '../src/core/assist';

// Surprise me and Finish it (core/assist.ts): what they add always goes on, and Finish it always ends the run.
const ends = (run: Run, ids: string[]) => { for (const id of ids) if (!run.append(id).ok) return false; return run.ended; };

describe('help for small builders', () => {
  it('a surprise always fits, and many surprises in a row build a run that Finish it can end', () => {
    let s = 11;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    let ended = 0;
    for (let k = 0; k < 12; k++) {
      const run = new Run(['start'], NEW_START_HEIGHT);
      for (let n = 0; n < 6; n++) { const id = surprisePiece(run, rand); if (!id) break; expect(run.append(id).ok, `${run.ids.join(' ')} + ${id}`).toBe(true); }
      const f = finishPieces(run);
      if (f && ends(run, f)) ended++;
    }
    expect(ended).toBeGreaterThanOrEqual(10);
  });

  it('Finish it ends a blank run, a run without its finish, and a run that has come down low', () => {
    for (const ids of [['start'], DEMO_RUN.slice(0, -1), ['start', 'chute', 'chute', 'chute', 'chute']]) {
      const run = new Run(ids, NEW_START_HEIGHT), f = finishPieces(run);
      expect(f, ids.join(' ')).toBeTruthy();
      expect(f!.length).toBeLessThanOrEqual(4);
      expect(ends(run, f!), `${ids.join(' ')} + ${f!.join(' ')}`).toBe(true);
    }
    expect(finishPieces(new Run(DEMO_RUN))).toBe(null);                 // already finished
    expect(surprisePiece(new Run(DEMO_RUN))).toBe(null);
  });

  it('Finish it closes a railway first', () => {
    const run = new Run(['start', 'station', 'rail', 'rail'], NEW_START_HEIGHT);
    expect(run.onLine).toBe('rail');
    const f = finishPieces(run);
    expect(f).toBeTruthy();
    expect(ends(run, f!)).toBe(true);
  });
});

describe('Suggestions tab', () => {
  it('offers a few pieces that all fit, from different kinds, and the same ones until the run changes', () => {
    const run = new Run(['start'], NEW_START_HEIGHT);
    for (let n = 0; n < 5; n++) {
      const ideas = ideaPieces(run);
      expect(ideas.length).toBeGreaterThanOrEqual(3);
      expect(ideas.length).toBeLessThanOrEqual(5);
      for (const id of ideas) expect(run.check(id).ok, id).toBe(true);
      expect(ideaPieces(run)).toEqual(ideas);
      const next = ideas.find(id => id !== 'finish')!;
      expect(run.append(next).ok).toBe(true);
    }
  });
  it('puts the Finish first once it fits on a run of a few pieces, and offers nothing on a finished run', () => {
    const run = new Run(['start', 'straight', 'chute', 'straight'], NEW_START_HEIGHT);
    if (run.check('finish').ok) expect(ideaPieces(run)[0]).toBe('finish');
    run.append('finish');
    expect(ideaPieces(run)).toEqual([]);
  });
});
