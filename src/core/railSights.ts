/*
 * Railway sights: rail pieces that are a plain straight rail with something beside or over it, which reacts to the trains
 * going by (owner, 2026-12-21: "a variety of more interesting train features. Different kinds of crossing gates").
 *
 * The trains and their physics are the plain Rail's: a sight is drawn, never felt. What a sight needs from the core is its
 * room (blobs, in the piece's own frame: +X along the line, +Z to its right, Y up from the rails' tops) and when it should
 * move, worked out here from where the trains are round their loop, so the rules can be tested without drawing anything.
 */
import type { Blob } from './pieces';

/** The sights, by piece id. */
export type SightKind = 'xing' | 'gates' | 'wigwag' | 'signal' | 'tower' | 'bridge';
export const SIGHT_OF: Record<string, SightKind> = {
  'rail-xing': 'xing', 'rail-gates': 'gates', 'rail-wigwag': 'wigwag', 'rail-signal': 'signal', 'rail-tower': 'tower', 'rail-bridge': 'bridge',
};

/** Each sight piece is a straight rail this long (Rail's length; the old gates' wide road and keeper's hut need more). */
export const SIGHT_LEN: Record<SightKind, number> = { xing: 4, gates: 6, wigwag: 4, signal: 4, tower: 4, bridge: 4 };

/**
 * Sizes, in a frame centered on the piece's middle (+X along the line, +Z to its right). A road crosses at the middle: `half` its half width (along the line), out to `end` either side.
 * Cars stop with their middle at `stop` from the line's middle while the crossing is shut.
 */
export const SIGHT = {
  /** Barriers and lights: a mast at two opposite corners of the road (`mast` along, `side` across), a striped boom on each. */
  xing: { half: 0.8, end: 3.4, stop: 2.45, mast: 1.0, side: 1.95, pivot: 0.75, boom: 1.75 },
  /** Old wooden gates, one at each corner of a wide road, each half the road (and half the railway) long. */
  gates: { half: 1.75, end: 3.4, stop: 2.45, side: 1.85, gate: 1.72, hut: { u: -2.45, v: -2.75, w: 1.0, d: 0.9 } },
  /** A wigwag: a disc that swings like a pendulum under an arm over the road, at the same two corners as the barriers. */
  wigwag: { half: 0.8, end: 3.4, stop: 2.45, mast: 1.0, side: 1.95, arm: 1.55, rod: 0.62, disc: 0.27 },
  /** Semaphore signals: one on each track's right, just where its trains come onto the piece (`at` from that end). */
  signal: { at: 0.55, side: 1.75, high: 2.5, arm: 0.72 },
  /** A water tower on the left, its spout reaching over the left-hand track. */
  tower: { v: -2.75, r: 0.72, legs: 1.55, tank: 1.15, pivot: -1.95, spout: 1.3 },
  /** A steel truss either side of the line, `side` from its middle, `high` over the rails. */
  bridge: { side: 1.62, high: 2.05, low: -0.22 },
} as const;

/** Room each sight takes besides the line's own, in the piece's own frame (its start at X 0). */
export function sightBlobs(kind: SightKind): Blob[] {
  const out: Blob[] = [], MID = SIGHT_LEN[kind] / 2, b = (x: number, y: number, z: number, r: number) => out.push({ x: x + MID, y, z, r });
  const road = (half: number, end: number) => {
    for (const s of [-1, 1]) for (const v of [2.2, end - 0.55]) for (const u of half > 1 ? [-half / 2, half / 2] : [0]) b(u, 0, s * v, half > 1 ? 0.95 : 0.8);
  };
  if (kind === 'xing' || kind === 'wigwag') {
    const S = SIGHT[kind];
    road(S.half, S.end);
    for (const s of [-1, 1]) b(-s * S.mast, 1.0, s * S.side, 0.8);
  } else if (kind === 'gates') {
    const S = SIGHT.gates;
    road(S.half, S.end);
    for (const su of [-1, 1]) for (const sv of [-1, 1]) b(su * S.half, 0.5, sv * S.side, 0.6);
    b(S.hut.u, 0.6, S.hut.v, 1.0);
  } else if (kind === 'signal') {
    const S = SIGHT.signal;
    for (const [u, v] of [[S.at - MID, S.side], [MID - S.at, -S.side]]) { b(u, 0.9, v, 0.55); b(u, 2.1, v + Math.sign(v) * 0.3, 0.6); }
  } else if (kind === 'tower') {
    const S = SIGHT.tower;
    b(0, 0.8, S.v, 1.0); b(0, 2.1, S.v, 1.1);
  } else if (kind === 'bridge') {
    const S = SIGHT.bridge;
    for (const s of [-1, 1]) for (const u of [-1.4, 0, 1.4]) b(u, 1.4, s * S.side, 0.55);
    for (const u of [-1, 1]) b(u, S.high, 0, 0.8);
  }
  return out;
}

/** Where a sight piece is on a train loop: each time the loop passes it, from `a` to `b` along the loop, and which way (`out`: on the right-hand track, heading along the piece). */
export interface Pass { a: number; b: number; out: boolean }
/** A train on the loop, from the back of its car (`tail`) to the front of its engine (`head`); the loop runs head first. */
export interface Span { tail: number; head: number }

/**
 * The passes of a closed track over piece `piece`: runs of its points that belong to the piece. `cum` are the points' distances
 * along the loop (as `Loop.cum`), `right` whether each point is on the right-hand side of the piece.
 */
export function passesOf(piece: number[], cum: ArrayLike<number>, right: (i: number) => boolean, which: number): Pass[] {
  const out: Pass[] = [], n = piece.length;
  for (let i = 0; i < n; i++) {
    if (piece[i] !== which || piece[(i - 1 + n) % n] === which) continue;
    let j = i; while (piece[(j + 1) % n] === which && j - i < n) j++;
    out.push({ a: cum[i], b: cum[j % n] + (j >= n ? cum[n] : 0), out: right(Math.floor((i + j) / 2) % n) });
  }
  return out;
}

/** Whether a train overlaps the stretch from `lo` to `hi` along a loop of length L. */
export function overlaps(t: Span, lo: number, hi: number, L: number): boolean {
  for (const k of [-L, 0, L]) if (t.tail + k < hi && lo < t.head + k) return true;
  return false;
}

/** How far a train's head is short of `at` (0 to L): how far it must go to reach it. */
export function short(t: Span, at: number, L: number): number { return (((at - t.head) % L) + L) % L; }

/**
 * Whether a crossing should be shut: a train's front is within `warn` of the piece, or the train is on the piece or not yet
 * `clear` beyond it. Trains go one way round the loop, so one that has gone by is never counted again until it comes round.
 */
export function shut(trains: Span[], passes: Pass[], L: number, warn: number, clear: number): boolean {
  return trains.some(t => passes.some(p => overlaps(t, p.a - warn, p.b + clear, L)));
}

/** Timings, in seconds and units along the loop (trains run at 2 units a second). */
export const XING_TIME = {
  /** Barriers and wigwags: lights from `warn` out; barriers start down `delay` later and take `move`. */
  warn: 7, clear: 0.6, delay: 0.9, move: 1.3,
  /** Old gates are swung by hand, slowly, and must be shut to the road well before a train arrives: they cross the tracks. */
  gatesWarn: 11, gatesClear: 1.2, gatesMove: 2.6, gatesCarSafe: 21,
  /** A car sets off over the crossing only if no train is within this of it: enough to cross before anything moves. */
  carSafe: 16, carSpeed: 1.3,
};

/** A signal clears for a train whose front is within `warn` of it, and goes back to danger as soon as that front passes. */
export function signalClear(trains: Span[], at: number, L: number, warn = 10): boolean {
  return trains.some(t => short(t, at, L) < warn);
}
