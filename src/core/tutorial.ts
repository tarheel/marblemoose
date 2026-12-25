import type { GuideStep, Level } from './challenge';

/*
 * The tutorial behind the splash's "Show me how" (owner, 2026-12-21: opening level 1-1 was "weird"; it "should lead to a
 * more legit tutorial"). Marblebot has the player build a real run with a loop in it, race it, paint a piece, take that
 * back, and move the view, on a practice run of its own: the player's run is put aside as a level does, and comes back
 * after. Only the piece asked for goes on, so a small child cannot get lost.
 */

/** The practice run. Not in LEVELS: `lesson` turns the coins, goals, hints and stars off. */
export const TUTORIAL: Level = {
  id: '0-0', chapter: 0, name: 'Tutorial', blurb: '', lesson: true,
  pieces: ['straight', 'long', 'curve-l', 'curve-r', 'chute', 'loop', 'lift', 'finish'], coins: 999, goals: [], bonus: [],
  solution: ['start', 'chute', 'chute', 'loop', 'lift', 'finish'],
};

/** The piece the tutorial has the player swap in for the loop, and then take back with Undo. */
export const SWAP_IN = 'straight';

/** How the view is moved on this device: by mouse, by touch, or by touch with Settings "One finger pans". */
export type Hands = 'mouse' | 'touch' | 'touch-pan';
const TURN: Record<Hands, string> = { mouse: 'Drag to look around your run.', touch: 'Drag one finger to look around your run.', 'touch-pan': 'Drag two fingers to look around your run.' };
const SLIDE: Record<Hands, string> = { mouse: 'Hold Shift and drag to move the view.', touch: 'Drag two fingers to move the view.', 'touch-pan': 'Drag one finger to move the view.' };
const ZOOM: Record<Hands, string> = { mouse: 'Turn the mouse wheel to zoom in and out.', touch: 'Pinch two fingers to zoom in and out.', 'touch-pan': 'Pinch two fingers to zoom in and out.' };

export const tutorialSteps = (hands: Hands): GuideStep[] => [
  { say: "Hi, I'm Marblebot! Let's build a marble run with a loop!", until: { next: "Let's go!" } },
  { say: 'Tap Chute. It\'s steep, so marbles go fast.', point: { card: 'chute' }, until: { has: 'chute' }, cheer: 'Nice!' },
  { say: 'A loop needs lots of speed. Tap Chute again.', point: { card: 'chute' }, until: { has: 'chute', n: 2 }, cheer: 'Now it\'s fast!' },
  { say: 'The tabs hold different kinds of pieces. Open Thrills and tap Loop.', point: { card: 'loop' }, until: { has: 'loop' }, cheer: 'Loop the loop!' },
  { say: 'Now the run is close to the ground. Open Lifts and tap Air lift to blow the marbles back up.', point: { card: 'lift' }, until: { has: 'lift' }, cheer: 'Whoosh!' },
  { say: 'Every run ends with a Finish. Open Track and tap Finish.', point: { card: 'finish' }, until: { ended: true }, cheer: 'You built a run!' },
  { say: 'Press GO to start.', point: { el: '#go' }, until: { race: true } },
  { say: 'Watch them race! The camera follows the leader.', until: { over: true }, cheer: 'They made it home!' },
  { say: 'You can change any piece. Tap the loop to choose it.', point: { piece: 3 }, until: { selected: true }, whole: true },
  { say: 'Tap a color to paint it.', point: { el: '#paints' }, until: { painted: true }, cheer: 'Pretty!' },
  // Fixing a mistake (beta test 2): swap the chosen piece for another, then take it back with Undo.
  { say: 'A piece from below swaps in for the chosen one. Tap Straight to try it.', point: { card: SWAP_IN }, until: { has: SWAP_IN }, cheer: 'Swapped!', hold: true },
  { say: 'Oh no, the loop is gone! Tap Undo to take back the last thing you did.', point: { el: '#back' }, until: { tapped: 'back' }, cheer: 'The loop is back!', hold: true },
  { say: TURN[hands], until: { look: 'around' }, cheer: 'You can look from any side!' },
  { say: SLIDE[hands], until: { look: 'slide' }, cheer: 'Smooth!' },
  { say: ZOOM[hands], until: { look: 'zoom' }, cheer: 'Good zooming!' },
  { say: 'Lost? Tap Reset to see the whole run again.', point: { el: '#view-all' }, until: { tapped: 'view-all' }, cheer: 'There it is!' },
];

/** True when `next` is the built tutorial run with one piece swapped for SWAP_IN (the swap step allows it). */
export const swapsIn = (before: readonly string[], next: readonly string[]) =>
  before.length === TUTORIAL.solution.length && next.length === before.length &&
  next.filter((id, k) => id !== before[k]).length === 1 && next.some((id, k) => id !== before[k] && id === SWAP_IN);

/** The piece the tutorial wants next on a run this long, or undefined once it is built. */
export const wanted = (built: number): string | undefined => TUTORIAL.solution[built];
