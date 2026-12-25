/**
 * What Marblebot says, by moment, in its own voice (the character bible, 2026-12-21:
 * https://claude.ai/artifact/TuinLaJe3xjzYDE1V54Hie). A retired marble-sorting robot, named after marble 3000, the one
 * that got away (it has a tiny chip on one side). Curious, easily amazed, earnest, a little dramatic, kind. It counts
 * everything, treats marbles like pets, is scared of the black hole, loves the toilet piece far too much, tells short bad
 * jokes, and secretly loves disasters.
 *
 * Rules for every line: 12 words or fewer a sentence, two sentences at most; words a 5-year-old knows; one exclamation
 * mark at most; never "wrong", "fail", "lose", "lost", "bad", "easy" or "stupid".
 *
 * Every line here is recorded in Marblebot's voice (tools/voice: the lines test picks up quoted text in src/).
 * Marblebot does not call races (owner dropped race commentary, 2026-12-21); the winner's line is in main.ts.
 * Edit freely: the owner has not reviewed the bible yet.
 */

/** Things it may say while the player builds, by moment. `null` cards are silence: some moments it only acts. */
export const LINES = {
  /** The first piece of a new run. */
  first: ['Ooh, a start!', 'Here we go.', 'Track! I love track.', null],
  /** A loop or corkscrew goes in. */
  loop: ['A loop! My favorite shape.', 'Upside down? Brave marbles.', 'Round and round. I approve.', null, null],
  /** A big toy goes in (a volcano, a rocket, the claw crane...). */
  big: ['Whoa. That is a big one.', 'Oh, I have to see this.', 'My sensors are tingling.', 'Awesomeness at 97 percent.', null, null],
  /** The finish goes in. */
  finish: ['A finish! Now we can race.', 'The marbles will be so happy.', 'Done? Press GO when you are ready.', null],
  /** The run reaches 10, 20, 30 pieces. */
  ten: ['Ten pieces. I counted.'],
  twenty: ['Twenty pieces. I counted twice.'],
  thirty: ['Thirty pieces! Margin of error: also awesome.'],
  /** The toilet flushes. */
  toilet: ['Magnificent.', 'Every time. Every time it gets me.', 'The finest machine ever built.', null],
  /** A marble goes into the black hole. */
  hole: ['I can\'t look.', 'They come back, right?', 'They always come back. Right?', null, null],
  /** A disaster starts. */
  disaster: ['Oh no!', 'The Great Clatter all over again!', 'Oh no. Oh, wow.', null, null],
  /** The player has done nothing for a while. */
  idle: ['Have you seen a marble with a chip on it? Just asking.', 'Hmm. What goes next, I wonder?', 'I will just polish this marble.', null],
  /** Running bits: at most once a visit each. */
  joke: ['Why did the marble cross the track? It was on a roll. Beep boop!'],
  chip: ['Is that... no. No chip.'],
} satisfies Record<string, (string | null)[]>;

export type Moment = keyof typeof LINES;

/** Lines about building on: left out once the run has its finish (owner, 2026-12-24). */
export const UNFINISHED_ONLY: ReadonlySet<string> = new Set(['Hmm. What goes next, I wonder?']);

/** Moments that are reactions (spoken about one time in three) and chatter (rare, only when nothing else happens). */
export const REACTIONS: readonly Moment[] = ['loop', 'big', 'toilet', 'hole', 'disaster', 'finish', 'first'];
export const CHATTER: readonly Moment[] = ['idle', 'ten', 'twenty', 'thirty'];
/** Running bits: at most once a visit. */
export const BITS: readonly Moment[] = ['joke', 'chip'];

/**
 * Tap reactions (the bible: kids will tap it constantly, so about ten reactions and a rare one). Each is a
 * move the 3D robot makes (bot3d.ts) and, sometimes, a short line.
 */
export const TAPS = [
  { id: 'wave', say: 'Hello!' },
  { id: 'spin', say: 'Whee! My clouds are swirling.' },
  { id: 'salute', say: 'Marblebot 3000, reporting for duty.' },
  { id: 'laugh', say: 'Beep boop! That tickles.' },
  { id: 'juggle', say: 'One, two... oops. Still practicing.' },
  { id: 'hop', say: 'Boing!' },
  { id: 'nod', say: 'Yes. Very yes.' },
  { id: 'heart', say: 'I like you too.' },
  { id: 'flex', say: 'Strong robot arms. For carrying marbles.' },
  { id: 'joke', say: 'What is a marble\'s favorite game? Roll call. Beep boop!' },
] as const;

/** On the seventh tap of a visit, always: it counted. */
export const SEVENTH_TAP = { id: 'count', say: 'Seven taps. I counted.' } as const;

/** The rare one: it takes out a magnifying glass and checks the nearest marble for a chip. */
export const RARE_TAP = { id: 'magnify', say: 'Let me check this one. Hmm. No chip.' } as const;

export type TapId = (typeof TAPS)[number]['id'] | typeof RARE_TAP.id | typeof SEVENTH_TAP.id | 'dizzy';

/** Four quick taps in a row make its head spin too fast: it gets dizzy. */
export const DIZZY_TAP = { id: 'dizzy', say: 'Whoa. Too much spinning.' } as const;

/** Pieces that are big toys (a `big` reaction when placed). */
export const BIG_TOYS = new Set(['volcano', 'rocket', 'claw', 'wheel', 'hamster', 'trebuchet', 'gondola', 'station', 'pinball', 'gumball', 'toilet', 'hole', 'jack', 'duck', 'trampoline', 'drums', 'dominoes', 'well', 'frog', 'tornado', 'susan']);
/** Pieces that make a loop (a `loop` reaction). */
export const LOOPS = new Set(['loop', 'corkscrew', 'cst-loop', 'helix-l', 'helix-r', 'spiral-l', 'spiral-r']);
