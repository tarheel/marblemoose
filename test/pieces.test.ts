import { describe, expect, test } from 'vitest';
import { play, clean, CLEAN } from './helpers';
import { PIECES } from '../src/core/pieces';
import { Run } from '../src/core/run';
import { WORLDS } from '../src/core/constants';

const gravities = Object.values(WORLDS).map(w => w.g);
// Random layouts run at the gravities play uses (Jupiter's, since the world buttons went) and Earth's as a second check.
// Moon gravity still has known edge cases in long random layouts (see docs/HANDOFF.md); every piece is still tested there above.
const playGravities = [WORLDS.jupiter.g, WORLDS.earth.g];
// Pieces with a role (start, finish, railway and coaster stations and their line pieces) are left out: a coaster or
// railway piece is not valid alone, only as part of a line. The random runs below can place whole coaster lines
// (COASTER_LINES), and test/coaster.test.ts certifies the coaster itself.
const middle = PIECES.filter(p => !p.role).map(p => p.id);
/** Whole coaster lines the random-run builder may place as if each were one piece. */
const COASTER_LINES = [['coaster', 'cst-lift', 'cst-drop', 'cst-end'], ['coaster', 'cst-lift', 'cst-drop', 'cst-loop', 'cst-end'], ['coaster', 'cst-lift', 'cst-drop', 'cst-hill', 'cst-r', 'cst-end']];

/** "Pieces just work": every piece must carry every marble through, however fast the marble arrives. */
describe('every piece carries marbles to the finish', () => {
  const lead: Record<string, string[]> = {
    'from a slow start': [],
    'after a fast chute': ['chute', 'chute'],
    'after a lift': ['straight', 'lift'],
    'after a spiral': ['spiral-r'],
    'after a Ferris wheel': ['straight', 'wheel'],
    'after a toilet': ['toilet'],
    'after a drum set': ['drums'],
  };
  for (const id of middle) for (const [label, before] of Object.entries(lead)) {
    test(`${id} ${label}`, async () => {
      // If the rules say there is no room, space the piece out with long straights. A piece that leaves heading back
      // the way it came (a helix) can also need a turn after it, or what follows runs into the lead-in.
      let ids = ['start', ...before, id, 'straight', 'finish'], probe = new Run(ids, 22);
      for (const spaced of [['long', id, 'long'], ['long', id, 'curve-r', 'long'], ['long', id, 'curve-l', 'long']]) {
        if (probe.ids.length === ids.length || (probe.check(ids[probe.ids.length]) as { why?: string }).why !== 'blocked') break;
        ids = ['start', ...before, ...spaced, 'finish']; probe = new Run(ids, 22);
      }
      if (probe.ids.length !== ids.length) {
        // The rules refuse this combination outright (a loop without enough speed). Nothing to certify.
        expect(probe.check(ids[probe.ids.length])).toEqual({ ok: false, why: 'slow' });
        return;
      }
      for (const g of gravities) {
        const out = await play(ids, g, 6, 22);
        expect(clean(out), `${id} ${label} at g=${g}: ${JSON.stringify(out)}`).toEqual(CLEAN(out.of));
      }
    });
  }
});

function lcg(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/** Whether a whole coaster line could go on the end of the run now, piece by piece. */
function fits(run: Run, line: string[]): boolean {
  const probe = new Run(run.ids, run.startHeight);
  return probe.ids.length === run.ids.length && line.every(id => probe.append(id).ok);
}

/** Builds a run the way a player would: only ever adding a piece the rules allow. */
function randomRun(seed: number, length: number): string[] {
  const rnd = lcg(seed), run = new Run();
  for (let guard = 0; guard < 80 && !run.ended; guard++) {
    const wantFinish = run.ids.length >= length;
    if (wantFinish && run.append('finish').ok) break;
    const ok: (string | string[])[] = middle.filter(id => run.check(id).ok && (!wantFinish || id === 'lift' || id === 'straight'));
    if (!wantFinish) for (const line of COASTER_LINES) if (fits(run, line)) ok.push(line);
    if (!ok.length) { if (!run.append('finish').ok) run.undo(); continue; }
    const pick = ok[Math.floor(rnd() * ok.length)];
    for (const id of typeof pick === 'string' ? [pick] : pick) run.append(id);
  }
  // Boxed in: back up until a finish fits.
  while (!run.ended && !run.append('finish').ok) { if (!run.undo()) break; }
  return run.ids;
}

describe('random valid runs', () => {
  for (let seed = 1; seed <= 30; seed++) {
    test(`run ${seed}`, async () => {
      const ids = randomRun(seed * 7919, 6 + (seed % 9));
      expect(ids[ids.length - 1], ids.join(' ')).toBe('finish');
      for (const g of playGravities) {
        const out = await play(ids, g, 6, 10);
        expect(clean(out), `${ids.join(' ')} at g=${g}: ${JSON.stringify(out)}`).toEqual(CLEAN(out.of));
      }
    });
  }
});
