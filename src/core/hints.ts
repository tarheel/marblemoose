import { Run } from './run';
import { buildDone, goalText, isRaceGoal, met, missReason, places, refuse, spent, stars, styled, type Level, type RaceResult } from './challenge';
import { pieceDef, pieceGeom } from './pieces';

/*
 * What the Hint button works out (owner, 2026-12-21: hints "seem to be wrong sometimes"). The old hint was the next piece
 * of the level's own solution, so a player who was building another good way was told to undo it. Now a hint starts from
 * the player's own run: a search finds pieces that finish it with every goal about the run met, within the coins and
 * clear of the trees. Only a run that cannot be finished that way is told to go back, and then only as far as needed.
 */

/** How far a piece's end is from its start, on the ground: at most this much closer to a target per piece. */
const reachCache = new Map<string, number>();
const reach = (id: string) => {
  let r = reachCache.get(id);
  if (r === undefined) { const e = pieceGeom(id).exit; reachCache.set(id, r = Math.hypot(e.x, e.z)); }
  return r;
};

/** A finished run a hint may lead to: every goal about the run met, and in a level won on time, known to be fast enough. */
export const wins = (l: Level, run: Run) => buildDone(l, run) && (!l.ways || l.ways.some(w => w.length === run.ids.length && w.every((id, k) => id === run.ids[k])));

/**
 * The fewest pieces that finish `run` with every goal about it met, or null if there are none within `depth` pieces.
 * `nodes` bounds the search (a tried piece is one), so it stays well under a frame or two on an old iPad.
 */
export function finishFrom(l: Level, run: Run, depth = 7, nodes = 2500): string[] | null {
  const work = new Run(run.ids, run.startHeight, [], run.terrain);
  if (work.ids.length !== run.ids.length) return null;
  if (work.ended) return wins(l, work) ? [] : null;
  if (l.ways) {
    // The shortest known way that starts as this run does.
    const w = l.ways.filter(w => w.length > run.ids.length && run.ids.every((id, k) => id === w[k])).sort((a, b) => a.length - b.length)[0];
    return w ? w.slice(run.ids.length) : null;
  }
  // The level's own way first, joined wherever the run has got to: quick, and the best way there is.
  for (const way of [l.solution, l.styleRun ?? []]) {
    if (way.length > run.ids.length && run.ids.every((id, k) => id === way[k])) return way.slice(run.ids.length);
  }
  const p = places(l), strip = l.pieces.filter(id => id !== 'start' && id !== 'finish'), far = Math.max(...strip.map(reach));
  const uses = l.goals.flatMap(g => (g.kind === 'use' ? [g] : [])), rings = l.goals.flatMap(g => (g.kind === 'ring' ? [g] : []));
  let left = nodes;
  const out: string[] = [];
  const add = (id: string) => {
    left--;
    const before = work.ids.slice();
    if (!work.append(id).ok) return false;
    if (refuse(l, work, before)) { work.undo(); return false; }
    out.push(id); return true;
  };
  const drop = () => { work.undo(); out.pop(); };
  /** Can `n` more pieces still do it? Counts pieces still to use, and the way to the rings and the circle. */
  const hopeless = (n: number) => {
    let need = 0;
    for (const g of uses) need += Math.max(0, (g.n ?? 1) - work.ids.filter(x => x === g.id).length);
    if (need > n) return true;
    const e = work.end, d = (q: { x: number; z: number }) => Math.hypot(q.x - e.x, q.z - e.z);
    for (const g of rings) { const r = p.rings[g.ring]; if (r && !met(l, g, work, null) && d(r) > (n + 0.5) * far) return true; }
    return !!p.circle && d(p.circle) - p.circle.r > (n + 1) * far;
  };
  const go = (n: number): boolean => {
    if (left <= 0) return false;
    if (n === 0) { if (!add('finish')) return false; if (buildDone(l, work)) return true; drop(); return false; }
    if (hopeless(n)) return false;
    for (const id of strip) if (add(id)) { if (go(n - 1)) return true; drop(); if (left <= 0) return false; }
    return false;
  };
  for (let n = 0; n <= depth && left > 0; n++) if (go(n)) return out;
  return null;
}

/**
 * One change to a finished run that does not win which would make it one that does: swap a piece for another on the strip,
 * remove one, or insert one after it (tap it and then a piece, Remove, or the + after it). Changes near the finish come
 * first, as they are the easiest to see. Null when no single change does it.
 */
export interface NearMiss { at: number; how: 'swap' | 'delete' | 'add'; id?: string }
export function nearMiss(l: Level, run: Run): NearMiss | null {
  if (!run.ended || wins(l, run)) return null;
  const strip = l.pieces.filter(p => p !== 'start' && p !== 'finish'), ids = run.ids;
  const ok = (next: string[]) => {
    if (spent(next) > l.coins) return false;
    const r = new Run(next, run.startHeight, [], run.terrain);
    return r.ids.length === next.length && !refuse(l, r, next) && wins(l, r);
  };
  for (let k = ids.length - 2; k >= 1; k--) for (const p of strip) if (p !== ids[k] && ok([...ids.slice(0, k), p, ...ids.slice(k + 1)])) return { at: k, how: 'swap', id: p };
  for (let k = ids.length - 2; k >= 1; k--) if (ok([...ids.slice(0, k), ...ids.slice(k + 1)])) return { at: k, how: 'delete' };
  for (let k = ids.length - 2; k >= 0; k--) for (const p of strip) if (ok([...ids.slice(0, k + 1), p, ...ids.slice(k + 1)])) return { at: k, how: 'add', id: p };
  return null;
}
/** A piece's name with a or an ("a Long", "an Air lift"; a name that is already plural, like Bumps, has none). */
const aName = (id: string) => { const n = pieceDef(id)?.name ?? id; return /s$/.test(n) ? n : (/^[AEIO]/i.test(n) ? 'an ' : 'a ') + n; };

/** What the Hint button shows: Marblebot's words, the pieces to mark red, and a ghost piece (where it goes in `ghost.run`). */
export interface Hint { parts: string[]; red: number[]; ghost: { run: Run; at: number; id: string } | null }

const NEXT = (id: string) => `Try ${aName(id)} next. Look for the glowing ghost!`;
const BACK = (id: string) => `Take off the red pieces first. Then try ${aName(id)}.`;
const SWAP = (id: string) => `Tap the red piece. Then tap ${pieceDef(id)?.name ?? id} to replace it.`;
const AFTER = (id: string) => `Tap the red piece, then the + after it. Then tap ${pieceDef(id)?.name ?? id}.`;
const REMOVE = 'Tap the red piece and remove it.';
export const READY = 'Press GO to start.';
const SLOW = 'That was too slow.', QUICK = 'That was too quick.', PASSED = 'You passed! For another star, try this.', ALL = 'You have every star here! Tap Levels to pick another.', LOST = 'Start again with a new idea. Tap Undo to go back.';
/** A hint's words as the voice says them: a sentence at a time (voice.ts puts the clips together). */
export const sentences = (s: string) => s.split(/(?<=[.!?])\s+/);
/** Every sentence a level's hints can say (for the voice tool to record). */
export function hintLines(l: Level): string[] {
  const strip = l.pieces.filter(p => p !== 'start');
  const all = [READY, SLOW, QUICK, PASSED, ALL, LOST, REMOVE, ...l.goals.filter(g => !isRaceGoal(g)).map(g => missReason(l, g)), ...strip.flatMap(id => (id === 'finish' ? [NEXT(id), BACK(id)] : [NEXT(id), BACK(id), SWAP(id), AFTER(id)]))];
  return [...new Set(all.flatMap(sentences))];
}

/** The hint for the run as it stands. `last`: how the last race of this very run went, or null if it has not raced. */
export function hintFor(l: Level, run: Run, last: RaceResult | null): Hint {
  const say = (...parts: string[]): Hint => ({ parts, red: [], ghost: null });
  const why: string[] = [];
  if (run.ended) {
    if (buildDone(l, run)) {
      const got = last ? stars(l, run, last) : 0;
      if (!last) return say(READY);
      if (got === 3) return say(ALL);
      if (got) {
        const more = l.bonus.find(g => !met(l, g, run, last)) ?? (l.style && !styled(l, run, last) ? l.style[0] : undefined);
        return more ? say(PASSED, goalText(l, more) + '.') : say(ALL);
      }
      if (wins(l, run)) return say(READY);                              // a good run with bad luck: race it again
      if (l.goals.some(g => g.kind === 'fast' && !met(l, g, run, last))) why.push(SLOW);
      if (l.goals.some(g => g.kind === 'slow' && !met(l, g, run, last))) why.push(QUICK);
      if (l.disaster && l.goals.some(g => g.kind === 'home' && !met(l, g, run, last))) why.push(SLOW);
    } else why.push(missReason(l, l.goals.find(g => !isRaceGoal(g) && !met(l, g, run, null))!));
    const m = nearMiss(l, run);
    if (m) {
      const ids = m.how === 'delete' ? null : m.how === 'swap' ? [...run.ids.slice(0, m.at), m.id!, ...run.ids.slice(m.at + 1)] : [...run.ids.slice(0, m.at + 1), m.id!, ...run.ids.slice(m.at + 1)];
      return {
        parts: [...why, m.how === 'swap' ? SWAP(m.id!) : m.how === 'delete' ? REMOVE : AFTER(m.id!)], red: [m.at],
        ghost: ids && { run: new Run(ids, run.startHeight, [], run.terrain), at: m.how === 'swap' ? m.at : m.at + 1, id: m.id! },
      };
    }
  }
  // On from here if it can be done; else back, a piece at a time, to the last place it can be done from.
  for (let k = run.ids.length - (run.ended ? 1 : 0); k >= 1; k--) {
    const to = new Run(run.ids.slice(0, k), run.startHeight, [], run.terrain), rest = finishFrom(l, to);
    if (!rest?.length) continue;
    const next = rest[0], red = run.ids.map((_, i) => i).slice(k);
    return { parts: red.length ? [...why, BACK(next)] : [NEXT(next)], red, ghost: { run: new Run([...to.ids, next], run.startHeight, [], run.terrain), at: k, id: next } };
  }
  return say(...why, LOST);
}
