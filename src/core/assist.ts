import { PIECES, type PieceDef } from './pieces';
import type { Run } from './run';

/**
 * Help for the smallest builders (owner, 2026-12-21, from the game designer doc): "Surprise me" adds a random piece that
 * fits, and "Marblebot, finish it" adds the fewest pieces that let the run end in a Finish, so a child can always get to
 * the race. Pure rules: they try pieces on the run (appending and undoing) and say what to add; main.ts adds them.
 */

/** Pieces a surprise may be: not the start or the finish, and not a station (starting a railway is a big step). */
const SURPRISES = PIECES.filter(p => p.role !== 'start' && p.role !== 'finish' && p.role !== 'station');
/** Toys and thrills are what makes a surprise fun, so they come up more often. */
const weight = (p: PieceDef) => (p.cat === 'toys' || p.cat === 'thrills' ? 3 : 1);

/** A random piece that fits on the end of the run now, or null if none does (or the run is finished). */
export function surprisePiece(run: Run, rand: () => number = Math.random): string | null {
  if (run.ended) return null;
  const fits = SURPRISES.filter(p => run.check(p.id).ok);
  if (!fits.length) return null;
  let r = rand() * fits.reduce((n, p) => n + weight(p), 0);
  for (const p of fits) if ((r -= weight(p)) < 0) return p.id;
  return fits[fits.length - 1].id;
}

/** What "finish it" tries, in order: plain track first, a chute for speed, a lift for height, turns round things. */
const PLAIN = ['straight', 'chute', 'long', 'lift', 'curve-l', 'curve-r', 'uturn-l', 'uturn-r'];
/** On a railway or the coaster, its own pieces: the end station first. */
const lineSteps = (line: 'rail' | 'coaster') => PIECES.filter(p => p.line === line && p.role === 'rail').sort((a, b) => Number(!!b.ends) - Number(!!a.ends)).map(p => p.id);

/**
 * The fewest pieces (up to `most`) to add so the run ends in a Finish, the Finish included; null if none is found.
 * Searched breadth first, so the shortest way wins, and plain track before turns.
 */
export function finishPieces(run: Run, most = 4): string[] | null {
  if (run.ended) return null;
  const path: string[] = [];
  const dive = (left: number): boolean => {
    if (run.check('finish').ok) { path.push('finish'); return true; }
    if (!left) return false;
    const line = run.onLine;
    for (const id of line ? lineSteps(line) : PLAIN) {
      if (!run.append(id).ok) continue;
      path.push(id);
      if (dive(left - 1)) { run.undo(); return true; }
      path.pop(); run.undo();
    }
    return false;
  };
  for (let depth = 0; depth < most; depth++) { path.length = 0; if (dive(depth)) return path.slice(); }
  return null;
}
