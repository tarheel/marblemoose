import { Run } from './run';
import { pieceDef, catOf, type Cat } from './pieces';
import { FLAT, terrainOf, type Terrain } from './terrain';
import { WORLDS } from './constants';
import type { SkinId } from './scenery';
import type { DisasterKind } from './disasters';

/*
 * Challenge mode: levels with goals. No drawing here, so tests can check every level in Node.
 *
 * A level sets the land, the pieces that may be used, a coin budget (each piece has a price), and goals. Goals about the
 * run itself (use a loop, go through the ring, finish in the circle) are judged while building; goals about the race
 * (marbles home, the winner's time) when it ends. Star 1 is every main goal; each bonus goal met adds a star. A level with
 * no bonus goals gives all three stars when it is passed.
 *
 * Every level carries a reference solution: a run that meets all its goals. Rings and target circles are placed from it
 * (a ring sits in the middle of one of its pieces, the circle under its finish), so they always line up with the pieces as
 * they are drawn now. test/challenge.test.ts builds each solution, checks the build goals and races it.
 */

/** A piece's price in coins. Plain track is cheap, thrills and lifts cost more, mechanisms most. */
const PRICES: Record<string, number> = {
  start: 0, finish: 1, straight: 1, long: 2, 'curve-l': 1, 'curve-r': 1, 'uturn-l': 1, 'uturn-r': 1, 's-l': 1, 's-r': 1,
  chute: 2, wave: 2, 'spiral-l': 3, 'spiral-r': 3, 'helix-l': 3, 'helix-r': 3, loop: 3, drop: 3, camelback: 3,
  corkscrew: 4, lift: 3,
};
const CAT_PRICE: Record<Cat, number> = { track: 1, thrills: 3, lifts: 4, toys: 4, trains: 2, coaster: 2 };
export function price(id: string): number {
  if (id in PRICES) return PRICES[id];
  const def = pieceDef(id);
  return def ? CAT_PRICE[catOf(def)] : 0;
}
export const spent = (ids: readonly string[]) => ids.reduce((n, id) => n + price(id), 0);

/** A gold ring the track must pass through: in the middle of piece `piece` of the level's solution. */
export interface RingSpec { piece: number; /** The ring's radius, if bigger than RING_R (a gentler ring). */ r?: number }
/** Something the run must keep clear of, standing on the ground (drawn as a big tree). */
export interface Zone { x: number; z: number; r: number; look: 'tree' }
/** How tall a zone's tree stands: track may pass over it above this. */
export const zoneTop = (z: Zone) => 3 + 2.7 * z.r;

export type Goal =
  | { kind: 'use'; id: string; n?: number }
  | { kind: 'ring'; ring: number }
  | { kind: 'circle' }
  | { kind: 'pieces'; max: number }
  | { kind: 'coins'; max: number }
  | { kind: 'home'; n: number }
  | { kind: 'fast'; secs: number }
  /** Style goals (the style star): the lead changed hands this many times in the race; the winner took at least this long. */
  | { kind: 'lead'; n: number }
  | { kind: 'slow'; secs: number };

/** Where the guide's hand points: a piece's card, a tab, a part of the page (a selector), or a piece of the run. */
export type Point = { card: string } | { tab: Cat } | { el: string } | { piece: number };
/** What a guide step waits for. */
export type Until = { has: string; n?: number } | { race: true } | { home: number } | { next: string } | { look: Look }
  /** Free play (Marblebot's first hello, onboard.ts): the run has this many pieces besides the start, or has a finish. */
  | { built: number } | { ended: true }
  /** A button pressed (its id), such as the camera's Reset. */
  | { tapped: string }
  /** The race is over, with marbles home; a piece of the run is chosen; a piece is painted (core/tutorial.ts). */
  | { over: true } | { selected: true } | { painted: true };
/** The camera gestures a guide step can ask for: turn (orbit or twist), slide (pan) and zoom (pinch). */
export type Look = 'around' | 'zoom' | 'slide';
export interface GuideStep { say: string; point?: Point; until?: Until; cheer?: string; /** Brings the whole run into view as the step begins. */ whole?: boolean; /** The tutorial's pieces may change during this step (a swap, then Undo) without taking the player back to the step that added them. */ hold?: boolean }

export interface Level {
  id: string;
  chapter: number;
  name: string;
  /** One line for the goal card, under the title. */
  blurb: string;
  map?: { id: string; seed?: number };
  /** The pieces on the strip. The start is always there. */
  pieces: string[];
  coins: number;
  goals: Goal[];
  bonus: Goal[];
  /**
   * The style star (owner, 2026-12-20: star 3 as a style goal, not just thrift): meeting any one of these adds a star,
   * up to three, on a passed race. So a player who spends freely but makes an exciting race can still get three.
   */
  style?: Goal[];
  /** A run that earns the style star (test/challenge.test.ts races it), so every style goal is known to be reachable. */
  styleRun?: string[];
  rings?: RingSpec[];
  /** A target circle under the solution's finish (radius in world units). */
  circle?: number;
  zones?: Zone[];
  solution: string[];
  /**
   * For a level won or lost on time: the runs known to win it, each raced (test/hints.test.ts races them). A hint leads
   * only to one of these, since a run that meets every goal while building can still be too slow.
   */
  ways?: string[][];
  /** The practice run "Show me how" opens (core/tutorial.ts): not a level. No coins, goals, hints or stars. */
  lesson?: boolean;
  /**
   * The scenery a level plays in, and so its gravity (chapter 8, Space: the Moon). Left out, a level plays in the player's
   * own scenery at the usual pace.
   */
  skin?: SkinId;
  /**
   * A disaster that strikes in every race (chapter 9, Disaster zone): `at` seconds after the gate opens, it goes for the
   * last piece before the Finish, so marbles still on the way are lost. The race is to get them home first.
   */
  disaster?: { kind: DisasterKind; at: number };
}

export interface Chapter { n: number; name: string; blurb: string }
export const CHAPTERS: Chapter[] = [
  { n: 1, name: 'First runs', blurb: 'Short runs, turns, and gold rings.' },
  { n: 2, name: 'Need for speed', blurb: 'Loops, drops, and fast races.' },
  { n: 3, name: 'Tight spots', blurb: 'Puzzles: find the one piece that fits.' },
  { n: 4, name: 'Going up', blurb: 'Lifts take your run up high.' },
  { n: 5, name: 'Toy box', blurb: 'Toys in your run, and long races.' },
  { n: 6, name: 'All aboard', blurb: 'Trains carry your marbles.' },
  { n: 7, name: 'Coaster park', blurb: 'Roller coasters: lift hill first, then the thrills.' },
  { n: 8, name: 'Space', blurb: 'Races on the Moon, in slow motion.' },
  { n: 9, name: 'Disaster zone', blurb: 'Get your marbles home before disaster strikes!' },
];

const TRACK = ['straight', 'long', 'curve-l', 'curve-r', 'finish'];

export const LEVELS: Level[] = [
  {
    id: '1-1', chapter: 1, name: 'Reach the circle', blurb: 'Build a run that ends in the glowing circle.',
    pieces: ['straight', 'finish'], coins: 3, circle: 2.2,
    goals: [{ kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [],
    solution: ['start', 'straight', 'finish'],
  },
  {
    id: '1-2', chapter: 1, name: 'Around the tree', blurb: 'A big tree is in the way. Turn to get around it.',
    pieces: TRACK, coins: 8, circle: 3.0, zones: [{ x: 12, z: 0, r: 3.5, look: 'tree' }],
    goals: [{ kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'coins', max: 6 }],
    solution: ['start', 'curve-l', 'straight', 'curve-r', 'long', 'finish'],
  },
  {
    id: '1-3', chapter: 1, name: 'Gold ring', blurb: 'Send the track through the gold ring.',
    pieces: TRACK, coins: 7,
    // Chapter 1's rings are bigger than the usual RING_R (beta test 2: 1-3 passed for 34 of 936 short runs, 53 now).
    rings: [{ piece: 3, r: 2.4 }],
    goals: [{ kind: 'ring', ring: 0 }, { kind: 'home', n: 8 }], bonus: [{ kind: 'coins', max: 5 }, { kind: 'pieces', max: 4 }],
    solution: ['start', 'straight', 'curve-r', 'long', 'finish'],
    style: [{ kind: 'slow', secs: 6.5 }], styleRun: ['start', 'straight', 'curve-r', 'long', 'long', 'finish'],
  },
  {
    id: '1-4', chapter: 1, name: 'Too low!', blurb: 'The circle is far away. Lift the marbles up to get there.',
    pieces: [...TRACK, 'chute', 'lift'], coins: 16, circle: 2.6,
    goals: [{ kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'coins', max: 14 }],
    solution: ['start', 'long', 'long', 'long', 'lift', 'long', 'long', 'finish'],
    style: [{ kind: 'use', id: 'chute' }], styleRun: ['start', 'chute', 'long', 'long', 'lift', 'long', 'long', 'finish'],
  },
  {
    id: '1-5', chapter: 1, name: 'Big build', blurb: 'Through both rings, then end in the circle.',
    pieces: [...TRACK, 'uturn-l', 'uturn-r', 'chute', 'lift'], coins: 12, circle: 3.5,
    // Bigger rings (beta test 2): 32 of the 103,147 runs of up to eight track pieces pass, twice as many as with RING_R.
    rings: [{ piece: 2, r: 2.4 }, { piece: 6, r: 2.4 }],
    goals: [{ kind: 'ring', ring: 0 }, { kind: 'ring', ring: 1 }, { kind: 'circle' }, { kind: 'home', n: 8 }],
    bonus: [{ kind: 'coins', max: 10 }, { kind: 'pieces', max: 7 }],
    solution: ['start', 'curve-l', 'long', 'curve-r', 'straight', 'curve-r', 'long', 'finish'],
  },
  {
    id: '2-1', chapter: 2, name: 'Loop the loop', blurb: 'Put a loop in your run.',
    pieces: [...TRACK, 'chute', 'loop', 'lift'], coins: 14,
    goals: [{ kind: 'use', id: 'loop' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'coins', max: 11 }, { kind: 'pieces', max: 5 }],
    solution: ['start', 'chute', 'chute', 'loop', 'lift', 'finish'],
    style: [{ kind: 'slow', secs: 11 }], styleRun: ['start', 'lift', 'chute', 'chute', 'loop', 'lift', 'finish'],
  },
  {
    id: '2-2', chapter: 2, name: 'Big drop', blurb: 'Use a Big drop, then a corkscrew.',
    pieces: [...TRACK, 'chute', 'drop', 'corkscrew', 'lift'], coins: 16,
    goals: [{ kind: 'use', id: 'drop' }, { kind: 'use', id: 'corkscrew' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'coins', max: 12 }],
    solution: ['start', 'lift', 'drop', 'corkscrew', 'straight', 'finish'],
    style: [{ kind: 'slow', secs: 12 }], styleRun: ['start', 'lift', 'drop', 'corkscrew', 'lift', 'straight', 'finish'],
  },
  {
    id: '2-3', chapter: 2, name: 'Fast lane', blurb: 'Get to the far circle, fast!',
    pieces: [...TRACK, 'chute', 'drop', 'lift', 'wave'], coins: 14, circle: 2.6,
    // Times measured 2026-12-21 over every run of up to five pieces: plain track to the circle wins in 5 to 6 s, a Chute
    // first in about 4.5 s; the Air lift and Big drop way takes about 7.4 s (so it no longer passes).
    goals: [{ kind: 'circle' }, { kind: 'fast', secs: 6 }, { kind: 'home', n: 8 }], bonus: [{ kind: 'fast', secs: 4.8 }],
    solution: ['start', 'chute', 'straight', 'long', 'finish'],
    style: [{ kind: 'use', id: 'wave' }], styleRun: ['start', 'chute', 'wave', 'straight', 'finish'],
    ways: [
      'start chute long straight finish', 'start chute straight long finish', 'start chute straight straight straight finish',
      'start chute straight wave finish', 'start chute wave straight finish', 'start long chute straight finish',
      'start long straight chute finish', 'start straight chute long finish', 'start straight chute straight straight finish',
      'start straight chute wave finish', 'start straight long chute finish', 'start straight straight chute straight finish',
      'start straight straight straight chute finish', 'start straight straight straight wave finish', 'start straight straight wave straight finish',
      'start straight wave chute finish', 'start straight wave long finish', 'start straight wave straight straight finish',
      'start straight wave wave finish', 'start wave chute straight finish', 'start wave long straight finish',
      'start wave straight chute finish', 'start wave straight long finish', 'start wave straight straight straight finish',
      'start wave straight wave finish', 'start wave wave straight finish',
    ].map(w => w.split(' ')),
  },
  {
    id: '2-4', chapter: 2, name: 'Ring after the loop', blurb: 'Loop the loop, then fly through the ring.',
    pieces: [...TRACK, 'chute', 'loop', 'lift', 'drop'], coins: 16,
    rings: [{ piece: 6 }],
    goals: [{ kind: 'use', id: 'loop' }, { kind: 'ring', ring: 0 }, { kind: 'home', n: 8 }], bonus: [{ kind: 'coins', max: 14 }],
    solution: ['start', 'chute', 'chute', 'loop', 'lift', 'curve-l', 'long', 'finish'],
    style: [{ kind: 'slow', secs: 13 }], styleRun: ['start', 'chute', 'chute', 'loop', 'lift', 'curve-l', 'long', 'long', 'finish'],
  },
  {
    id: '2-5', chapter: 2, name: 'Thrill ride', blurb: 'A loop and a corkscrew, and still fast.',
    pieces: [...TRACK, 'uturn-l', 'uturn-r', 'chute', 'drop', 'loop', 'corkscrew', 'lift', 'wave'], coins: 24,
    goals: [{ kind: 'use', id: 'loop' }, { kind: 'use', id: 'corkscrew' }, { kind: 'fast', secs: 18 }, { kind: 'home', n: 8 }],
    bonus: [{ kind: 'fast', secs: 15.5 }, { kind: 'coins', max: 21 }],
    solution: ['start', 'chute', 'chute', 'loop', 'lift', 'lift', 'drop', 'corkscrew', 'finish'],
    style: [{ kind: 'use', id: 'wave' }], styleRun: ['start', 'chute', 'chute', 'loop', 'lift', 'wave', 'lift', 'drop', 'corkscrew', 'finish'],
  },
  // Chapter 3, Tight spots (owner, 2026-12-24: puzzle levels from the game designer study). Each level is built round one
  // idea, found by counting every run the level allows: a tight spot leaves only one or two kinds of answer. Counts as
  // built (finished runs, runs that meet the build goals): 3-1 8,445 / 17, all a turn back past the pen; 3-2 278 / 4, a
  // Slide or a Left, U-turn, Left weave; 3-3 734 / 5, a Spiral then a turn, or a turn and a Helix back; 3-4 about 11 in a
  // sample of 50,000, all an Air lift before the hedge; 3-5 about 8 in a sample of 74,000, all speed first, then the loop
  // straight into the ring.
  {
    id: '3-1', chapter: 3, name: 'Behind you', blurb: 'The circle is behind the start. Turn around!',
    pieces: [...TRACK, 'uturn-l', 'uturn-r', 's-l', 's-r'], coins: 6, circle: 2.0,
    zones: [{ x: 5, z: -9, r: 3, look: 'tree' }, { x: 5, z: 9, r: 3, look: 'tree' }, { x: -11, z: 1.5, r: 2.2, look: 'tree' }, { x: -11, z: -10.5, r: 2.2, look: 'tree' }],
    goals: [{ kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 4 }],
    solution: ['start', 'uturn-l', 'long', 'long', 'finish'],
  },
  {
    id: '3-2', chapter: 3, name: 'Squeeze', blurb: 'Two trees, one narrow gap. Which piece fits through?',
    pieces: [...TRACK, 's-l', 's-r', 'uturn-l', 'uturn-r'], coins: 4, circle: 2.5,
    zones: [{ x: 13, z: 3.2, r: 2.2, look: 'tree' }, { x: 14, z: -6.5, r: 2.2, look: 'tree' }],
    goals: [{ kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 3 }],
    solution: ['start', 'straight', 's-l', 'finish'],
  },
  {
    id: '3-3', chapter: 3, name: 'Down the stairs', blurb: 'The ring is close, but way down low.',
    pieces: [...TRACK, 'spiral-l', 'spiral-r', 'helix-l', 'helix-r', 'chute'], coins: 6,
    rings: [{ piece: 2 }],
    goals: [{ kind: 'ring', ring: 0 }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 3 }],
    solution: ['start', 'spiral-r', 'curve-l', 'finish'],
  },
  {
    id: '3-4', chapter: 3, name: 'Over the hedge', blurb: 'A row of trees blocks the way. Find a way past.',
    pieces: [...TRACK, 'uturn-l', 'uturn-r', 'chute', 'lift'], coins: 8, circle: 2.5,
    zones: [-14, -7, 0, 7, 14].map(z => ({ x: 20, z, r: 3.5, look: 'tree' as const })),
    goals: [{ kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 4 }],
    solution: ['start', 'lift', 'long', 'long', 'finish'],
  },
  {
    id: '3-5', chapter: 3, name: 'Loop, then ring', blurb: 'Loop the loop, then straight through the low ring.',
    pieces: [...TRACK, 'chute', 'loop', 'lift', 'drop'], coins: 12,
    rings: [{ piece: 5 }],
    goals: [{ kind: 'use', id: 'loop' }, { kind: 'ring', ring: 0 }, { kind: 'home', n: 8 }], bonus: [],
    solution: ['start', 'lift', 'chute', 'chute', 'loop', 'straight', 'finish'],
  },
  {
    // Only left pieces, and the circle off to the right: the run goes round to the left and comes back under its own
    // track (1,021 finished runs, 6 in the circle, all that one idea). A tree behind the pen stops the way round the back.
    id: '3-6', chapter: 3, name: 'Only lefts', blurb: 'Only left turns, but the circle is on your right.',
    pieces: ['straight', 'long', 'curve-l', 'uturn-l', 'finish'], coins: 7, circle: 2.5,
    zones: [{ x: -4, z: 1, r: 2.5, look: 'tree' }],
    goals: [{ kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 5 }],
    solution: ['start', 'straight', 'curve-l', 'uturn-l', 'long', 'finish'],
  },
  {
    // The toys finally matter: 9 coins buy two toys and the Finish, and only the slow ones (Gondola, Ferris wheel) make the
    // winner take 18 seconds. Winner's times over 6 races each (2026-12-24): two Gondolas 20.4 to 21.6 s, Gondola and
    // Ferris wheel 19.5 to 21.8, two Ferris wheels 18.2 to 19.8; one slow toy and a quick one 13.4 to 16.6; one slow toy
    // and track for the rest of the coins at most 17.0.
    id: '3-7', chapter: 3, name: 'Make it last', blurb: 'Make the race last. Which toys are slow?',
    pieces: [...TRACK, 'lanes', 'pileup', 'plinko', 'gondola', 'wheel'], coins: 9,
    goals: [{ kind: 'slow', secs: 18 }, { kind: 'home', n: 8 }], bonus: [],
    solution: ['start', 'gondola', 'gondola', 'finish'],
    ways: [['start', 'gondola', 'gondola', 'finish'], ['start', 'gondola', 'wheel', 'finish'], ['start', 'wheel', 'gondola', 'finish']],
  },
  // Chapter 4, Going up (the challenge plan's chapter of lifts and height; owner, 2026-12-24: build the planned chapters).
  // Rings high in the sky: an Air lift climbs the most for its coins (8 up for 3), a Gondola 5 for 4.
  {
    id: '4-1', chapter: 4, name: 'Up to the ring', blurb: 'The ring is high in the sky. Go up to it!',
    pieces: [...TRACK, 'lift', 'chute'], coins: 10, rings: [{ piece: 3 }],
    goals: [{ kind: 'ring', ring: 0 }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 4 }],
    solution: ['start', 'lift', 'lift', 'long', 'finish'],
  },
  {
    id: '4-2', chapter: 4, name: 'Gondola ride', blurb: 'Ride the gondola up, then go through the ring.',
    pieces: [...TRACK, 'lift', 'gondola'], coins: 10, rings: [{ piece: 3 }],
    goals: [{ kind: 'use', id: 'gondola' }, { kind: 'ring', ring: 0 }, { kind: 'home', n: 8 }], bonus: [{ kind: 'coins', max: 8 }],
    solution: ['start', 'straight', 'gondola', 'long', 'finish'],
  },
  {
    id: '4-3', chapter: 4, name: 'Up and back', blurb: 'Up through the ring, then back to the circle.',
    pieces: [...TRACK, 'lift', 'uturn-l', 'uturn-r', 'chute', 'spiral-l', 'spiral-r'], coins: 14, circle: 2.5, rings: [{ piece: 3 }],
    goals: [{ kind: 'ring', ring: 0 }, { kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 6 }],
    solution: ['start', 'lift', 'lift', 'uturn-l', 'chute', 'chute', 'finish'],
  },
  {
    id: '4-4', chapter: 4, name: 'Sky high', blurb: 'The highest ring yet. Which lift climbs the most?',
    pieces: [...TRACK, 'lift', 'gondola', 'wheel'], coins: 12, rings: [{ piece: 4 }],
    goals: [{ kind: 'ring', ring: 0 }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 5 }],
    solution: ['start', 'lift', 'lift', 'lift', 'straight', 'finish'],
  },
  {
    id: '4-5', chapter: 4, name: 'Big build: up and down', blurb: 'A high ring, a low ring, and the circle.',
    pieces: [...TRACK, 'lift', 'chute', 'drop', 'uturn-l', 'uturn-r', 'spiral-l', 'spiral-r'], coins: 18, circle: 2.5, rings: [{ piece: 3 }, { piece: 6 }],
    goals: [{ kind: 'ring', ring: 0 }, { kind: 'ring', ring: 1 }, { kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'coins', max: 15 }],
    solution: ['start', 'lift', 'lift', 'long', 'drop', 'curve-r', 'long', 'finish'],
  },
  // Chapter 5, Toy box (the challenge plan's chapter of toys and long races). Lead changes stay out of the goals: with
  // these toys a race has 0 to 3 of them whatever is built (measured 2026-12-24), so that goal would be luck.
  {
    id: '5-1', chapter: 5, name: 'Toy time', blurb: 'Put a trampoline and a plinko in your run. Toys drop low, so a lift helps.',
    pieces: [...TRACK, 'trampoline', 'plinko', 'drums', 'lift'], coins: 12,
    goals: [{ kind: 'use', id: 'trampoline' }, { kind: 'use', id: 'plinko' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 4 }],
    solution: ['start', 'trampoline', 'lift', 'plinko', 'finish'],
  },
  {
    id: '5-2', chapter: 5, name: 'Black hole', blurb: 'Into the black hole, out the white hole, then on to the circle.',
    pieces: [...TRACK, 'hole', 'chute'], coins: 9, circle: 2.5,
    goals: [{ kind: 'use', id: 'hole' }, { kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 4 }],
    solution: ['start', 'hole', 'curve-r', 'long', 'finish'],
  },
  {
    id: '5-3', chapter: 5, name: 'Splash!', blurb: 'The duck, the bullfrog, and the wishing well.',
    pieces: [...TRACK, 'duck', 'frog', 'well', 'lanes', 'lift'], coins: 17,
    goals: [{ kind: 'use', id: 'duck' }, { kind: 'use', id: 'frog' }, { kind: 'use', id: 'well' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 5 }],
    solution: ['start', 'duck', 'lift', 'frog', 'well', 'finish'],
  },
  {
    // Winner's times (6 races each): four slow toys 35.9 to 41.2 s, three and two Longs 30.5 to 35.7; lighter runs pass too.
    id: '5-4', chapter: 5, name: 'Long race', blurb: 'Make the race last 25 seconds. Toys help!',
    pieces: [...TRACK, 'gondola', 'wheel', 'pileup', 'plinko', 'lanes'], coins: 17,
    goals: [{ kind: 'slow', secs: 25 }, { kind: 'home', n: 8 }], bonus: [{ kind: 'slow', secs: 33 }],
    solution: ['start', 'gondola', 'gondola', 'gondola', 'gondola', 'finish'],
    ways: [
      'start gondola gondola gondola gondola finish', 'start gondola gondola wheel wheel finish', 'start wheel gondola wheel gondola finish',
      'start gondola wheel wheel wheel finish', 'start gondola gondola gondola long long finish', 'start gondola gondola wheel long long finish',
    ].map(w => w.split(' ')),
  },
  {
    id: '5-5', chapter: 5, name: 'Big build: fair ride', blurb: 'Ride the Ferris wheel, go through the ring, and land in the circle.',
    pieces: [...TRACK, 'wheel', 'gondola', 'trampoline', 'plinko', 'uturn-l', 'uturn-r'], coins: 12, circle: 2.5, rings: [{ piece: 3 }],
    goals: [{ kind: 'use', id: 'wheel' }, { kind: 'ring', ring: 0 }, { kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'coins', max: 10 }],
    solution: ['start', 'straight', 'wheel', 'curve-r', 'long', 'finish'],
  },
  // Chapter 6, All aboard (the challenge plan's railway chapter). A line starts at a Station and ends at the other Station.
  {
    id: '6-1', chapter: 6, name: 'All aboard', blurb: 'Take the train to the circle: a station, rails, and the station at the end.',
    pieces: [...TRACK, 'station', 'rail', 'rail-long', 'station-end'], coins: 8, circle: 2.5,
    goals: [{ kind: 'use', id: 'station' }, { kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 4 }],
    solution: ['start', 'station', 'rail-long', 'station-end', 'finish'],
  },
  {
    id: '6-2', chapter: 6, name: 'Round the bend', blurb: 'Take the train round the bend to the circle.',
    pieces: [...TRACK, 'station', 'rail', 'rail-long', 'rail-l', 'rail-r', 'station-end'], coins: 10, circle: 2.5,
    goals: [{ kind: 'use', id: 'station' }, { kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 5 }],
    solution: ['start', 'station', 'rail-l', 'rail-long', 'station-end', 'finish'],
  },
  {
    id: '6-3', chapter: 6, name: 'Up the hill', blurb: 'The circle is far away. Take the train up the hills.',
    pieces: [...TRACK, 'station', 'rail', 'rail-long', 'rail-up', 'rail-down', 'station-end'], coins: 10, circle: 2.5,
    goals: [{ kind: 'use', id: 'rail-up' }, { kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 5 }],
    solution: ['start', 'station', 'rail-up', 'rail-up', 'station-end', 'finish'],
  },
  {
    id: '6-4', chapter: 6, name: 'Railway sights', blurb: 'Give your train a crossing and a bridge.',
    pieces: [...TRACK, 'station', 'rail', 'rail-long', 'rail-xing', 'rail-bridge', 'rail-signal', 'station-end'], coins: 10,
    goals: [{ kind: 'use', id: 'rail-xing' }, { kind: 'use', id: 'rail-bridge' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 5 }],
    solution: ['start', 'station', 'rail-xing', 'rail-bridge', 'station-end', 'finish'],
  },
  {
    id: '6-5', chapter: 6, name: 'Big build: long line', blurb: 'A long train ride, then on to the circle.',
    pieces: [...TRACK, 'station', 'rail', 'rail-long', 'rail-l', 'rail-r', 'rail-up', 'rail-down', 'station-end'], coins: 14, circle: 2.5,
    goals: [{ kind: 'use', id: 'station' }, { kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'coins', max: 12 }],
    solution: ['start', 'station', 'rail-long', 'rail-l', 'rail-long', 'station-end', 'curve-r', 'finish'],
  },
  // Chapter 7, Coaster park (the challenge plan's coaster chapter). Like chapter 2, order matters: a coaster's loop and hill
  // need the speed of the lift hill and its drop first ("too slow" otherwise).
  {
    id: '7-1', chapter: 7, name: 'First coaster', blurb: 'Build a roller coaster to the circle.',
    pieces: [...TRACK, 'coaster', 'cst-track', 'cst-lift', 'cst-drop', 'cst-end'], coins: 8, circle: 2.5,
    goals: [{ kind: 'use', id: 'coaster' }, { kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 4 }],
    solution: ['start', 'coaster', 'cst-track', 'cst-end', 'finish'],
  },
  {
    id: '7-2', chapter: 7, name: 'Lift hill', blurb: 'Up the lift hill, then down the big drop!',
    pieces: [...TRACK, 'coaster', 'cst-track', 'cst-lift', 'cst-drop', 'cst-end'], coins: 10,
    goals: [{ kind: 'use', id: 'cst-drop' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 5 }],
    solution: ['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-end', 'finish'],
  },
  {
    id: '7-3', chapter: 7, name: 'Coaster loop', blurb: 'Put a loop in your coaster.',
    pieces: [...TRACK, 'coaster', 'cst-track', 'cst-lift', 'cst-drop', 'cst-loop', 'cst-hill', 'cst-end'], coins: 12,
    goals: [{ kind: 'use', id: 'cst-loop' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 6 }],
    solution: ['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-loop', 'cst-end', 'finish'],
  },
  {
    id: '7-4', chapter: 7, name: 'Turn and loop', blurb: 'A turn and a loop, then on to the circle.',
    pieces: [...TRACK, 'coaster', 'cst-track', 'cst-lift', 'cst-drop', 'cst-loop', 'cst-l', 'cst-r', 'cst-end'], coins: 15, circle: 2.5,
    goals: [{ kind: 'use', id: 'cst-loop' }, { kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 8 }],
    solution: ['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-r', 'cst-loop', 'cst-end', 'curve-l', 'finish'],
  },
  {
    id: '7-5', chapter: 7, name: 'Big build: thrill coaster', blurb: 'A camel hill and both turns, then the circle.',
    pieces: [...TRACK, 'coaster', 'cst-track', 'cst-lift', 'cst-drop', 'cst-loop', 'cst-hill', 'cst-l', 'cst-r', 'cst-end'], coins: 20, circle: 2.5,
    goals: [{ kind: 'use', id: 'cst-hill' }, { kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 10 }],
    solution: ['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-hill', 'cst-l', 'cst-track', 'cst-r', 'cst-end', 'straight', 'finish'],
  },
  // Chapter 8, Space (the challenge plan's chapter on the Moon): every level plays in the Moon scenery at the Moon's gravity,
  // so the marbles float along slowly.
  {
    id: '8-1', chapter: 8, name: 'Moon run', blurb: 'On the Moon, marbles roll slowly. Get to the circle.', skin: 'moon',
    pieces: [...TRACK], coins: 6, circle: 2.5,
    goals: [{ kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 4 }],
    solution: ['start', 'straight', 'curve-r', 'long', 'finish'],
  },
  {
    id: '8-2', chapter: 8, name: 'Slow-motion drop', blurb: 'A big drop and a corkscrew, in slow motion.', skin: 'moon',
    pieces: [...TRACK, 'chute', 'drop', 'corkscrew', 'lift'], coins: 16,
    goals: [{ kind: 'use', id: 'drop' }, { kind: 'use', id: 'corkscrew' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 5 }],
    solution: ['start', 'lift', 'drop', 'corkscrew', 'straight', 'finish'],
  },
  {
    id: '8-3', chapter: 8, name: 'Moon hole', blurb: 'A black hole on the Moon. Where does it come out?', skin: 'moon',
    pieces: [...TRACK, 'hole', 'chute'], coins: 9, circle: 2.5,
    goals: [{ kind: 'use', id: 'hole' }, { kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 4 }],
    solution: ['start', 'hole', 'curve-l', 'long', 'finish'],
  },
  {
    id: '8-4', chapter: 8, name: 'Moon loop', blurb: 'Loop the loop on the Moon.', skin: 'moon',
    pieces: [...TRACK, 'chute', 'loop', 'lift'], coins: 13,
    goals: [{ kind: 'use', id: 'loop' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 6 }],
    solution: ['start', 'lift', 'chute', 'chute', 'loop', 'straight', 'finish'],
  },
  {
    // No Rocket in this chapter: it carries a few marbles a trip, and at the Moon's gravity the race took two minutes.
    id: '8-5', chapter: 8, name: 'Big build: space loop', blurb: 'A loop, then a black hole, then the circle.', skin: 'moon',
    pieces: [...TRACK, 'hole', 'loop', 'lift', 'chute'], coins: 16, circle: 2.5,
    goals: [{ kind: 'use', id: 'loop' }, { kind: 'use', id: 'hole' }, { kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 6 }],
    solution: ['start', 'lift', 'chute', 'chute', 'loop', 'hole', 'finish'],
  },
  // Chapter 9, Disaster zone (the challenge plan's last chapter): a disaster strikes the end of the run at a set time in
  // every race (Level.disaster), and only marbles already home are safe. The ways are every run to the circle that got 9
  // or 10 home in each of 3 races (2026-12-25); runs that wander with turns get none home before it lands.
  {
    id: '9-1', chapter: 9, name: 'Meteor coming!', blurb: 'A meteor will hit the end of your run! Get 8 marbles home first.',
    pieces: [...TRACK, 'wave', 'chute', 'lift'], coins: 8, circle: 2.5, disaster: { kind: 'meteor', at: 3 },
    goals: [{ kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 4 }],
    solution: ['start', 'wave', 'wave', 'long', 'finish'],
    ways: [
      'start straight straight straight straight wave finish',
      'start straight straight straight straight chute finish',
      'start straight straight straight chute straight finish',
      'start straight straight long long finish',
      'start straight straight long wave finish',
      'start straight straight long chute finish',
      'start straight straight wave straight straight finish',
      'start straight straight wave long finish',
      'start straight straight wave wave finish',
      'start straight straight chute straight straight finish',
      'start straight straight chute long finish',
      'start straight long straight long finish',
      'start straight long straight wave finish',
      'start straight long straight chute finish',
      'start straight long chute straight finish',
      'start straight wave straight straight straight finish',
      'start straight wave straight long finish',
      'start straight wave straight wave finish',
      'start straight wave long straight finish',
      'start straight wave wave straight finish',
      'start straight chute straight straight straight finish',
      'start straight chute straight long finish',
      'start straight chute long straight finish',
      'start long straight straight long finish',
      'start long straight straight wave finish',
      'start long straight straight chute finish',
      'start long straight chute straight finish',
      'start long long long finish',
      'start long long wave finish',
      'start long long chute finish',
      'start long wave straight straight finish',
      'start long wave long finish',
      'start long wave wave finish',
      'start long chute straight straight finish',
      'start long chute long finish',
      'start wave straight straight straight straight finish',
      'start wave straight straight long finish',
      'start wave straight straight wave finish',
      'start wave straight long straight finish',
      'start wave straight wave straight finish',
      'start wave long straight straight finish',
      'start wave long long finish',
      'start wave long wave finish',
      'start wave wave straight straight finish',
      'start wave wave long finish',
      'start wave wave wave finish',
      'start chute straight straight straight straight finish',
      'start chute straight straight long finish',
      'start chute straight long straight finish',
      'start chute long straight straight finish',
      'start chute long long finish',
    ].map(w => w.split(' ')),
  },
  {
    // Lightning strikes the end of the run 5 seconds in (and takes a moment to hit). Of 88 runs to the circle, the 13 that
    // got 9 or 10 home in each of 3 races all turn first and then go fast (a Wave or a Chute); plain track is too slow.
    id: '9-2', chapter: 9, name: 'Lightning!', blurb: 'Lightning is coming. Turn, then go fast!',
    pieces: [...TRACK, 'wave', 'chute', 'lift'], coins: 8, circle: 2.5, disaster: { kind: 'lightning', at: 5 },
    goals: [{ kind: 'circle' }, { kind: 'home', n: 8 }], bonus: [{ kind: 'pieces', max: 4 }],
    solution: ['start', 'curve-r', 'wave', 'long', 'finish'],
    ways: [
      'start curve-r straight straight wave finish',
      'start curve-r straight straight chute finish',
      'start curve-r straight wave straight finish',
      'start curve-r straight chute straight finish',
      'start curve-r long wave finish',
      'start curve-r long chute finish',
      'start curve-r wave straight straight finish',
      'start curve-r wave long finish',
      'start curve-r wave wave finish',
      'start curve-r wave chute finish',
      'start curve-r chute straight straight finish',
      'start curve-r chute long finish',
      'start curve-r chute wave finish',
    ].map(w => w.split(' ')),
  },
];

export const levelById = (id: string) => LEVELS.find(l => l.id === id);
/**
 * The gravity a level races at. Levels play at Jupiter's strength (the brisk pace every piece is tested at); a level on
 * the Moon plays at the Moon's, sped up by the same factor as the free-play sceneries (main.ts gravityOf), so it keeps the
 * true ratio: about a sixth.
 */
/** The seed for a level's disaster: the same every race, so the same run meets the same disaster. */
export const STRIKE_SEED = 7;
export const levelGravity = (l: Level) => (l.skin === 'moon' ? WORLDS.moon.g * (WORLDS.jupiter.g / WORLDS.earth.g) : WORLDS.jupiter.g);
export const levelTerrain = (l: Level): Terrain => (l.map ? terrainOf({ id: l.map.id, seed: l.map.seed ?? 1 }) : FLAT);

/** Rings, the target circle and zones in the world, worked out from the level's solution. */
export interface Places {
  rings: { x: number; y: number; z: number; yaw: number; pitch: number; r: number; /** The ground's height under the ring. */ ground: number }[];
  circle: { x: number; y: number; z: number; r: number } | null;
  zones: (Zone & { y: number })[];
}
const placesCache = new Map<string, Places>();
export const RING_R = 1.6;
export function places(l: Level): Places {
  const hit = placesCache.get(l.id);
  if (hit) return hit;
  const run = new Run(l.solution, undefined, [], levelTerrain(l));
  const rings = (l.rings ?? []).map(s => {
    const line = run.centerOf(s.piece)[0] ?? [];
    const n = line.length / 3, k = Math.floor(n / 2), a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1);
    const dx = line[3 * b] - line[3 * a], dy = line[3 * b + 1] - line[3 * a + 1], dz = line[3 * b + 2] - line[3 * a + 2];
    return { x: line[3 * k], y: line[3 * k + 1], z: line[3 * k + 2], yaw: Math.atan2(dz, dx), pitch: Math.atan2(dy, Math.hypot(dx, dz)), r: s.r ?? RING_R, ground: run.terrain.height(line[3 * k], line[3 * k + 2]) };
  });
  const f = run.finish;
  const p: Places = { rings, circle: l.circle && f ? { x: f.x, y: run.terrain.height(f.x, f.z), z: f.z, r: l.circle } : null, zones: (l.zones ?? []).map(z => ({ ...z, y: run.terrain.height(z.x, z.z) })) };
  placesCache.set(l.id, p);
  return p;
}

/** How a race went, for the race goals. Times are seconds of game time from the gate opening. */
/** `leads`: how many times the lead changed hands (LeadCount); missing where nobody counted. */
export interface RaceResult { home: number; winner: number | null; leads?: number }

/** How far from a ring's middle the track's middle may cross it: the ring's hole less the track's half width, so a track that counts is drawn inside the ring. */
export const ringHole = (ring: { r: number }) => ring.r - 0.5;
export const RING_HOLE = ringHole({ r: RING_R });
/** Does the track's middle cross the ring's disk, inside its hole? (Crossing near the ring is not enough.) */
const throughRing = (run: Run, ring: Places['rings'][number]) => {
  const ax = Math.cos(ring.pitch) * Math.cos(ring.yaw), ay = Math.sin(ring.pitch), az = Math.cos(ring.pitch) * Math.sin(ring.yaw);
  const side = (x: number, y: number, z: number) => (x - ring.x) * ax + (y - ring.y) * ay + (z - ring.z) * az;
  for (let i = 0; i < run.ids.length; i++) for (const line of run.centerOf(i)) {
    for (let k = 3; k < line.length; k += 3) {
      const a = side(line[k - 3], line[k - 2], line[k - 1]), b = side(line[k], line[k + 1], line[k + 2]);
      if (a === b || (a > 0 && b > 0) || (a < 0 && b < 0)) continue;
      const t = a / (a - b), x = line[k - 3] + t * (line[k] - line[k - 3]), y = line[k - 2] + t * (line[k + 1] - line[k - 2]), z = line[k - 1] + t * (line[k + 2] - line[k - 1]);
      if (Math.hypot(x - ring.x, y - ring.y, z - ring.z) < ringHole(ring)) return true;
    }
  }
  return false;
};

/** Is this goal met? Race goals are false until there is a race to judge. */
export function met(l: Level, g: Goal, run: Run, race: RaceResult | null): boolean {
  const ids = run.ids;
  switch (g.kind) {
    case 'use': return ids.filter(x => x === g.id).length >= (g.n ?? 1);
    case 'ring': { const r = places(l).rings[g.ring]; return !!r && throughRing(run, r); }
    case 'circle': {
      const c = places(l).circle, f = run.finish;
      return !!c && !!f && Math.hypot(f.x - c.x, f.z - c.z) <= c.r;
    }
    // Limits only count once the run is finished, so an empty run does not look done.
    case 'pieces': return run.ended && ids.length - 1 <= g.max;
    case 'coins': return run.ended && spent(ids) <= g.max;
    case 'home': return !!race && race.home >= g.n;
    case 'fast': return !!race && race.winner !== null && race.winner <= g.secs;
    case 'lead': return !!race && (race.leads ?? 0) >= g.n;
    case 'slow': return !!race && race.winner !== null && race.winner >= g.secs;
  }
}
export const isRaceGoal = (g: Goal) => g.kind === 'home' || g.kind === 'fast' || g.kind === 'lead' || g.kind === 'slow';

/** Every main goal about the run is met, and the run is finished. What a hint leads to. */
export const buildDone = (l: Level, run: Run) => run.ended && l.goals.every(g => isRaceGoal(g) || met(l, g, run, null));

/** What is wrong with a finished run that misses this goal, without what to do about it (the Hint button's tip follows it). */
export function missReason(l: Level, g: Goal): string {
  switch (g.kind) {
    case 'circle': return 'Oops, the finish isn\'t in the circle.';
    case 'ring': return (l.rings?.length ?? 0) > 1 ? `The track missed ring ${g.ring + 1}.` : 'The track missed the ring.';
    case 'use': return `You still need ${goalText(l, g).replace(/^Use /, '')}.`;
    default: return `${goalText(l, g)}: not yet.`;
  }
}

/** The game as a guide step sees it. */
/** `looked`: how much the player has moved the camera since the step began (pixels turned or moved, log of the zoom). */
export interface GuideState { run: Run; racing: boolean; home: number; selected?: boolean; looked?: Partial<Record<Look, number>>; tapped?: readonly string[] }
/** A camera step is done after this much looking: a real swipe or slide, or a pinch to about half or double. */
export const LOOKED: Record<Look, number> = { around: 150, zoom: 0.5, slide: 150 };
/** Has the player done what a guide step waits for? (A step that only tells, `next`, is never done by itself.) */
export function stepDone(u: Until | undefined, s: GuideState): boolean {
  if (!u) return false;
  if ('built' in u) return s.run.ids.length - 1 >= u.built;
  if ('ended' in u) return s.run.ended;
  if ('tapped' in u) return !!s.tapped?.includes(u.tapped);
  if ('has' in u) return s.run.ids.filter(x => x === u.has).length >= (u.n ?? 1);
  if ('race' in u) return s.racing || s.home > 0;
  if ('home' in u) return s.home >= u.home;
  if ('over' in u) return s.home > 0 && !s.racing;
  if ('selected' in u) return !!s.selected;
  if ('painted' in u) return s.run.colors.some(c => c !== null);
  if ('look' in u) return (s.looked?.[u.look] ?? 0) >= LOOKED[u.look];
  return false;
}

/** A level's place, in words: "Chapter 1, Level 2". */
export const levelTitle = (l: Level) => { const [c, n] = l.id.split('-'); return `Chapter ${c}, Level ${n}`; };

/** A goal in words, as the goal card lists it. */
export function goalText(l: Level, g: Goal): string {
  switch (g.kind) {
    case 'use': { const n = (pieceDef(g.id)?.name ?? g.id).toLowerCase(), many = /s$/.test(n);
      return g.n && g.n > 1 ? `Use ${g.n} ${n}${many ? '' : 's'}` : `Use ${many ? '' : /^[aeiou]/.test(n) ? 'an ' : 'a '}${n}`; }
    case 'ring': return (l.rings?.length ?? 0) > 1 ? `Through ring ${g.ring + 1}` : 'Through the ring';
    case 'circle': return 'Finish in the circle';
    case 'pieces': return `${g.max} pieces or fewer`;
    case 'coins': return `Spend ${g.max} coins or fewer`;
    case 'home': return `${g.n} marbles home`;
    case 'fast': return `Winner home in ${g.secs} seconds`;
    case 'lead': return `The lead changes ${g.n} times`;
    case 'slow': return `Make the race last ${g.secs} seconds`;
  }
}

/** Stars for a finished race: 0 if a main goal was missed, else 1, plus 2 shared out over the bonus goals met (3 if there are none). */
export function stars(l: Level, run: Run, race: RaceResult): number {
  if (!run.ended || !l.goals.every(g => met(l, g, run, race))) return 0;
  if (!l.bonus.length) return 3;
  const thrift = 1 + Math.round((2 * l.bonus.filter(g => met(l, g, run, race)).length) / l.bonus.length);
  return Math.min(3, thrift + (styled(l, run, race) ? 1 : 0));
}
/** Is any of the level's style goals met (the style star)? */
export const styled = (l: Level, run: Run, race: RaceResult | null) => !!l.style?.some(g => met(l, g, run, race));

/**
 * Counts how many times the lead changes hands in a race, from the leader each frame (main.ts: the marble furthest
 * along). The first second after the gate opens is the scramble out of the pen and does not count, and a new leader must
 * hold the lead for `HOLD` seconds, so two marbles side by side do not count as dozens of changes. Once a marble is
 * home the race is decided and counting stops.
 */
export class LeadCount {
  static readonly HOLD = 0.5;
  static readonly SETTLE = 1;
  changes = 0;
  private leader = -1;
  private maybe = -1;
  private held = 0;
  private t = 0;
  private done = false;
  /** One frame: the leading racer (or -1), the frame's game time, and whether anyone is home yet. */
  tick(racer: number, dt: number, anyHome: boolean) {
    if (this.done) return;
    if (anyHome) { this.done = true; return; }
    this.t += dt;
    if (racer < 0 || this.t < LeadCount.SETTLE) return;
    if (racer === this.leader) { this.maybe = -1; return; }
    if (racer !== this.maybe) { this.maybe = racer; this.held = 0; }
    this.held += dt;
    // The first marble to hold the lead is the leader; each one after that to take and hold it is a change.
    if (this.held >= LeadCount.HOLD) { if (this.leader >= 0) this.changes++; this.leader = racer; this.maybe = -1; }
  }
}

/**
 * What stops a piece going on in a level, besides the run's own rules: coins, and keep-out zones. `next` is the run as it
 * would be with the piece; `before` the run as it is (coins are what the change adds).
 */
export function refuse(l: Level, next: Run, before: readonly string[]): 'coins' | 'keep' | null {
  const cost = spent(next.ids);
  if (cost > l.coins && cost > spent(before)) return 'coins';
  for (const z of l.zones ?? []) {
    for (let i = 1; i < next.ids.length; i++) for (const line of next.centerOf(i)) for (let k = 0; k < line.length; k += 3) {
      const dx = line[k] - z.x, dz = line[k + 2] - z.z;
      if (dx * dx + dz * dz < z.r * z.r && line[k + 1] < next.terrain.height(z.x, z.z) + zoneTop(z)) return 'keep';
    }
  }
  return null;
}

/** The player's progress: stars per level and the run last built in each. Kept on the device. */
export interface Progress { stars: Record<string, number>; runs: Record<string, { ids: string[]; colors: (number | null)[] }> }
/** Levels open strictly in order: a level opens once the one before it has a star. */
export function unlocked(p: Progress, ix: number): boolean { return ix === 0 || (p.stars[LEVELS[ix - 1]?.id] ?? 0) > 0; }
