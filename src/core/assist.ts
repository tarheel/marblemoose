import { PIECES, catOf, type PieceDef } from './pieces';
import type { Run } from './run';

/**
 * Help for the smallest builders (owner, 2026-12-21, from the game designer doc): "Random piece" adds a random piece that
 * fits, and "Finish it for me" adds the fewest pieces that let the run end in a Finish, so a child can always get to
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

/** The order the Suggestions tab draws from: the fun pieces first, then plain track, lifts, and the lines. */
const IDEA_CATS = ['toys', 'thrills', 'track', 'lifts', 'trains', 'coaster'] as const;

/**
 * A few pieces that fit on the end of the run now, for the piece menu's Suggestions tab (owner, beta test: "a Suggested section").
 * The Finish comes first once the run has a few pieces; a lift moves up when little else fits (the run is getting low);
 * then one from each kind in turn, so the list is varied. Which one of a kind is chosen moves on as the run grows, so
 * the ideas change after each piece but stay put while nothing changes. Empty when the run is finished.
 */
export function ideaPieces(run: Run, most = 5): string[] {
  if (run.ended) return [];
  const out: string[] = [], step = run.ids.length;
  if (step >= 4 && run.check('finish').ok) out.push('finish');
  const fits = SURPRISES.filter(p => run.check(p.id).ok);
  const byCat = new Map<string, PieceDef[]>();
  for (const p of fits) { const c = catOf(p); if (!byCat.has(c)) byCat.set(c, []); byCat.get(c)!.push(p); }
  const low = fits.filter(p => catOf(p) !== 'lifts').length < 4;
  const cats: string[] = low ? ['lifts', ...IDEA_CATS.filter(c => c !== 'lifts')] : [...IDEA_CATS];
  for (let round = 0; out.length < most && round < most; round++) {
    for (const c of cats) {
      const list = byCat.get(c);
      if (!list || round >= list.length || out.length >= most) continue;
      out.push(list[(step * 7 + round) % list.length].id);
    }
  }
  return [...new Set(out)];
}
