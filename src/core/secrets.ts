/**
 * Toys with secrets (owner, 2026-12-21; brainstorm doc https://claude.ai/artifact/UFdmmE6FC8f5PkwfQsMipM): hidden things
 * pieces do now and then, for a player to stumble on. Quiet surprises: Louis dropped the Secrets book (2026-12-22).
 *
 * Rules (from the doc): a secret never changes who wins. Secrets are drawing and sound only: they never move a marble or
 * change a mechanism's timing, so races and challenge levels play exactly as before. Learnable triggers (three marbles at
 * once, midnight) beat pure chance; every secret is rare (RARE below: 1 in 100).
 *
 * This file is the catalog and the record of finds (pure, no drawing). src/secrets3d.ts watches the game and plays them,
 * src/ridePhotoCard.ts shows ride photos.
 */

/** How a secret is set off (the doc's Trigger column). */
export type Trigger = 'crowd' | 'count' | 'marble' | 'clock' | 'world' | 'tap' | 'chance' | 'combo';

export interface Secret {
  id: string;
  /** The pieces it belongs to, by piece id (the book's page); empty for secrets of the whole world. */
  pieces: string[];
  /** Its name in the book once found. */
  name: string;
  /** What the book says about it once found. */
  line: string;
  /** A nudge toward it (the book's silhouette, Marblebot's riddle). Never the answer. */
  hint: string;
  trigger: Trigger;
  /** False until it is built: the book lists only secrets that can happen. */
  built: boolean;
}

const S = (id: string, pieces: string[], trigger: Trigger, name: string, line: string, hint: string, built = false): Secret => ({ id, pieces, trigger, name, line, hint, built });

export const SECRETS: Secret[] = [
  // Toys
  S('duck-tune', ['duck'], 'crowd', 'Quacking song', 'Three marbles aboard, and the duck quacks a song.', 'I heard the duck knows a song. It just needs a crowd.', true),
  S('duck-duckling', ['duck'], 'count', 'Little duckling', 'Every 100th marble, a duckling paddles along.', 'Is the duck a mom? Keep sending marbles.', true),
  S('duck-sleepy', ['duck'], 'clock', 'Sleepy duck', 'At night the duck wears a sleeping cap.', 'Ducks get sleepy too. When?', true),
  S('claw-toy', ['claw'], 'chance', 'Lucky grab', 'Sometimes the claw grabs a toy too.', 'Those toys in the claw machine... does anyone ever win one?', true),
  S('claw-close', ['claw'], 'chance', 'So close', 'When the claw drops a marble, it flashes SO CLOSE.', 'The claw machine hates to miss.', true),
  S('claw-coin', ['claw'], 'tap', 'Insert coin', 'Tap the claw machine for its jingle.', 'Arcade machines like a tap.', true),
  S('gumball-bubble', ['gumball'], 'count', 'Real gumball', 'Every 100th marble, the hand gets a real gumball and blows a bubble.', 'Somewhere in there is a real gumball.', true),
  S('toilet-royal', ['toilet'], 'marble', 'Royal flush', 'The poop marble gets a royal flush.', 'The toilet has a favorite marble.', true),
  S('toilet-plunger', ['toilet'], 'crowd', 'Plunger time', 'Five marbles at once, and out comes the plunger.', 'What if the toilet gets too full?', true),
  S('toilet-lid', ['toilet'], 'clock', 'Lid down at night', 'At night someone put the lid down.', 'Who puts the lid down? And when?', true),
  S('drums-solo', ['drums'], 'crowd', 'Drum solo', 'Four marbles quickly, and the drums play a solo.', 'The drums want a big crowd.', true),
  S('drums-beat', ['drums'], 'world', 'On the beat', 'With music on, the drums hit on the beat.', 'The drums listen to the music.'),
  S('drums-rimshot', ['drums'], 'count', 'Ba-dum-tss', 'The last marble of a race gets a rimshot.', 'Who gets the joke drum?', true),
  S('frog-fly', ['frog'], 'chance', 'Snack time', 'Between loads, the frog catches a fly.', 'The frog looks hungry between loads.', true),
  S('frog-chorus', ['frog'], 'clock', 'Frog chorus', 'At night, frogs croak back from the grass.', 'Frogs sing at a certain time.', true),
  S('frog-burp', ['frog'], 'crowd', 'Big burp', 'A full mouth ends in a big burp.', 'What if the frog eats a lot?', true),
  S('tramp-judges', ['trampoline'], 'chance', 'The judges', 'Judges hold up scores after a throw.', 'Who is scoring those jumps?', true),
  S('tramp-moon', ['trampoline'], 'world', 'Moon boing', 'On the Moon the boings go low and slow.', 'Try the trampoline somewhere far away.', true),
  S('volcano-big', ['volcano'], 'crowd', 'Big eruption', 'Three in the crater makes a big eruption.', 'The volcano wants more marbles.', true),
  S('volcano-sweets', ['volcano'], 'world', 'Sweet volcano', 'In Candy, it erupts sprinkles. At night, a marshmallow toasts.', 'The volcano changes with the land.', true),
  S('volcano-ring', ['volcano'], 'tap', 'Smoke ring', 'Tap the volcano: a smoke ring.', 'Poke the volcano. Gently.', true),
  S('well-echo', ['well'], 'tap', 'Echo', 'Tap the well and hear the echo.', 'Shout into the well. Well, tap it.', true),
  S('hole-stretch', ['hole'], 'chance', 'Spaghetti marble', 'A marble comes out stretched, then snaps back.', 'Black holes stretch things. Sometimes you can see it.', true),
  S('hole-sock', ['hole'], 'chance', 'Lost sock', 'A leaf or a lost sock gets swallowed.', 'Where do lost socks go?', true),
  S('hole-wormhole', ['hole'], 'combo', 'Wormhole', 'Two black holes shimmer together.', 'What if there were two black holes?', true),
  S('susan-whirl', ['susan'], 'tap', 'Dinner bell', 'Tap the empty Lazy Susan: it whirls and rings.', 'Spin the table when nobody is eating.', true),
  S('dominoes-word', ['dominoes'], 'count', 'Domino words', 'Fallen dominoes spell a word. A new one every few times.', 'Look at the dominoes after they fall.', true),
  S('dominoes-wobble', ['dominoes'], 'chance', 'Wobbly domino', 'One domino wobbles and wobbles before it falls.', 'Do all the dominoes fall right away?'),
  S('pileup-jam', ['pileup'], 'crowd', 'Traffic jam', 'A full pen makes a traffic jam.', 'Fill the pile-up all the way.', true),
  S('pileup-guard', ['pileup'], 'chance', 'Crossing guard', 'A crossing guard waves them through.', 'Who keeps the pile-up safe?', true),
  S('pinball-extra', ['pinball'], 'crowd', 'Extra ball', 'All three bumpers in one go: EXTRA BALL. The table keeps a high score.', 'Hit every bumper in one go.', true),
  S('pinball-tilt', ['pinball'], 'tap', 'Tilt', 'Tap the pinball table twice: TILT!', 'Real pinball players shake the table.', true),
  S('plinko-center', ['plinko'], 'chance', 'Dead center', 'The middle slot gets a fanfare.', 'Aim for the middle.', true),
  S('plinko-giggle', ['plinko'], 'chance', 'Ticklish pegs', 'The pegs giggle when they wiggle.', 'Are the pegs ticklish?', true),
  // Lifts
  S('twister-cow', ['tornado'], 'chance', 'Flying cow', 'Sometimes the Twister picks up a cow.', 'Have you seen a cow fly?', true),
  S('twister-rainbow', ['tornado'], 'crowd', 'Rainbow twister', 'Five marbles inside turn the Twister rainbow.', 'Crowd the Twister.', true),
  S('jack-head', ['jack'], 'chance', 'Surprise head', 'Sometimes a different head pops out.', 'Is it always the clown in that box?', true),
  S('jack-slow', ['jack'], 'tap', 'Music box', 'Tap the crank for a slow tune.', 'Turn the crank yourself.', true),
  S('rocket-flag', ['rocket'], 'count', 'Astronaut', 'An astronaut waves, and every 100th launch plants a flag.', 'Count the rocket launches.', true),
  S('rocket-alien', ['rocket'], 'world', 'Alien hitchhiker', 'On the Moon, the alien rides the rocket.', 'Somebody on the Moon wants a ride.', true),
  S('rocket-helmet', ['rocket'], 'marble', 'Space helmet', 'Face marbles wear a space helmet.', 'Who needs a helmet in space?', true),
  S('treb-cabbage', ['trebuchet'], 'chance', 'Test cabbage', 'Sometimes it throws a test cabbage first.', 'Do they practice with marbles?', true),
  S('treb-huzzah', ['trebuchet'], 'chance', 'Huzzah', 'A perfect throw gets a "Huzzah!"', 'Knights cheer for good throws.', true),
  S('wheel-full', ['wheel'], 'crowd', 'Full wheel', 'Every bucket full: the waltz jumps up, and the lights flash.', 'Fill every seat on the big wheel.', true),
  S('wheel-lights', ['wheel'], 'clock', 'Night lights', 'At night, lights chase round the wheel.', 'Fairs look different at night.', true),
  S('hamster-snack', ['hamster'], 'count', 'Snack break', 'Between races, the hamster eats a seed.', 'Hamsters get hungry. When do they eat?', true),
  S('hamster-wave', ['hamster'], 'tap', 'Hamster hello', 'Tap the hamster wheel: the hamster waves.', 'Say hi to the hamster.', true),
  S('gondola-rider', ['gondola'], 'chance', 'Passenger', 'Sometimes a cabin carries a passenger.', 'Who else rides the gondola?', true),
  S('gondola-yodel', ['gondola'], 'chance', 'Yodel', 'Someone yodels at the top.', 'Listen at the top station.', true),
  S('lift-sock', ['lift'], 'chance', 'Sucked up', 'A leaf or sock gets sucked up too.', 'The air lift sucks up more than marbles.', true),
  S('lift-hiccup', ['lift'], 'crowd', 'Hiccup', 'A crowd makes the air lift hiccup.', 'Send lots of marbles up at once.', true),
  // Track and thrills
  // Not built any more: a marble has no face to pull, so its picture showed nothing (owner, 2026-12-21).
  S('drop-photo', ['drop'], 'chance', 'Ride photo', 'A camera flashes on the Big drop. Look for the photo.', 'Smile on the way down.'),
  S('loop-wheee', ['loop'], 'crowd', 'Wheee', 'Three in the loop at once shout "wheee".', 'Fill the loop.', true),
  S('spin-dizzy', ['corkscrew', 'helix-l', 'helix-r', 'spiral-l', 'spiral-r'], 'marble', 'Dizzy', 'Face marbles come out dizzy.', 'All that spinning...', true),
  S('lanes-five', ['lanes'], 'crowd', 'High five', 'Side by side down the lanes: high five.', 'Race two marbles side by side.', true),
  S('cobbles-gnome', ['rough'], 'count', 'Garden gnome', 'Every 100th marble, a gnome fixes a cobble.', 'Who fixes the cobbles?', true),
  S('bumps-ooh', ['wave', 'camelback'], 'crowd', 'Ooh ooh', 'Marbles hum over the bumps.', 'Listen to the bumps.', true),
  S('chute-whistle', ['chute'], 'chance', 'Falling whistle', 'A long fall whistles.', 'Long falls make a sound.', true),
  S('start-bugle', ['start'], 'chance', 'Bugle call', 'Some races start with a bugle.', 'Listen before the lights.', true),
  S('finish-tie', ['finish'], 'chance', 'Dead heat', 'An exact tie gets its own trophy.', 'What if two marbles tie?', true),
  // Trains and coaster
  S('bridge-troll', ['rail-bridge'], 'chance', 'Troll', 'A troll peeks out from under the bridge.', 'Who lives under the bridge?', true),
  S('signal-bird', ['rail-signal'], 'chance', 'Bird on the signal', 'A bird sits on the signal arm.', 'Something likes to sit on the signal.', true),
  S('tank-rainbow', ['rail-tower'], 'chance', 'Steam rainbow', 'The tank overfills and makes a rainbow.', 'Watch the water tank closely.', true),
  S('gates-cows', ['rail-gates'], 'chance', 'Cows at the gate', 'Cows wait at the old gates.', 'Who else waits at the old gates?', true),
  S('xing-icecream', ['rail-xing'], 'count', 'Ice cream truck', 'The car honks, and every 100th car is an ice cream truck.', 'Count the cars at the crossing.', true),
  S('ghost-train', ['station', 'station-end'], 'clock', 'Ghost train', 'At midnight, a ghost train runs one lap.', 'Trains are spooky at midnight.', true),
  S('gold-engine', ['station', 'station-end'], 'count', 'Gold engine', 'Every 100th lap, the engine turns gold.', 'Count the train laps.', true),
  S('coaster-photo', ['coaster'], 'chance', 'Coaster photo', 'A camera flashes on the coaster. Look for the photo.', 'Smile on the coaster.', true),
  S('coaster-ooh', ['cst-loop'], 'crowd', 'Loop cheer', 'A full train through the loop: the crowd cheers.', 'Fill the coaster for the loop.', true),
  // Across pieces and the world
  S('duck-toilet', ['duck', 'toilet'], 'combo', 'Two ducks', 'Duck after the toilet: a second duck rides out.', 'Ducks like bathrooms.', true),
  S('frog-prince', ['frog', 'well'], 'combo', 'Frog prince', 'Frog next to the well wears a crown.', 'Frogs and wells, like in the story.', true),
  S('fire-twister', ['volcano', 'tornado'], 'combo', 'Fire twister', 'Twister after the volcano glows orange.', 'What if a twister meets a volcano?', true),
  S('warp-rocket', ['hole', 'rocket'], 'combo', 'Warp speed', 'Rocket after the black hole leaves stars.', 'Rockets and black holes...', true),
  S('toy-box', [], 'combo', 'Toy box', 'Every toy in one run: Marblebot dances.', 'Every single toy. One run.', true),
  S('pizza-toast', ['volcano'], 'marble', 'Toasted pizza', 'The pizza marble gets toasted in the volcano.', 'Some marbles like it hot.', true),
  S('cat-duck', ['duck'], 'marble', 'Nervous duck', 'The duck panics when a cat marble comes near.', 'What scares a duck?', true),
  S('creature-ride', ['gondola', 'wheel'], 'world', 'Rare rider', 'The rare creature sometimes takes a ride.', 'Even rare creatures like rides.'),
  S('full-moon', [], 'clock', 'Full moon', 'On a real full moon, a wolf howls far off.', 'Listen on the night of a full moon.', true),
  S('noon-bell', ['wheel'], 'clock', 'Noon bell', 'At noon, the big wheel\'s bell rings twelve times.', 'Something rings at lunchtime.', true),
  S('bot-dizzy', [], 'tap', 'Dizzy Marblebot', 'Tap Marblebot ten times: it spins.', 'Marblebot is a bit ticklish.', true),
];

export const SECRET_BY_ID = new Map(SECRETS.map(s => [s.id, s]));

/** The secrets the book lists: those that can happen. */
export const builtSecrets = () => SECRETS.filter(s => s.built);

/** Prize steps: finding this many unlocks a prize marble (the marble picker gives them out). */
export const PRIZE_AT = [10, 25];

interface Stored { found: Record<string, number>; best: Record<string, number>; counts: Record<string, number> }
const KEY = 'marblemoose.secrets';

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const storage = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

/**
 * What the player has found (saved on this device), plus a few numbers secrets keep between visits: high scores and
 * running counts (the 100th lap). Saving fails quietly: then finds last the visit.
 */
export class SecretLog {
  private data: Stored = { found: {}, best: {}, counts: {} };
  constructor(private store: Store | null = storage()) {
    try {
      const raw = JSON.parse(this.store?.getItem(KEY) ?? 'null') as Partial<Stored> | null;
      if (raw && typeof raw === 'object') this.data = { found: { ...raw.found }, best: { ...raw.best }, counts: { ...raw.counts } };
    } catch { /* a fresh book */ }
  }
  private save() { try { this.store?.setItem(KEY, JSON.stringify(this.data)); } catch { /* lasts the visit */ } }

  has(id: string) { return id in this.data.found; }
  /** Marks a secret found; true if it is new. */
  find(id: string, when = Date.now()): boolean {
    if (this.has(id) || !SECRET_BY_ID.has(id)) return false;
    this.data.found[id] = when; this.save(); return true;
  }
  /** How many built secrets are found. */
  get count() { return builtSecrets().filter(s => this.has(s.id)).length; }
  /** Ids found, oldest first. */
  get found() { return Object.entries(this.data.found).sort((a, b) => a[1] - b[1]).map(([id]) => id); }

  best(key: string) { return this.data.best[key] ?? 0; }
  /** Keeps the higher of the old best and `n`; true if `n` beat it. */
  beat(key: string, n: number) { if (n <= this.best(key)) return false; this.data.best[key] = n; this.save(); return true; }

  /** Adds one to a running count and returns it. */
  bump(key: string) { return this.add(key, 1); }
  /** Adds `n` to a running count and returns the new total. */
  add(key: string, n: number) { const t = (this.data.counts[key] ?? 0) + n; this.data.counts[key] = t; this.save(); return t; }
  /** A running count so far. */
  counts(key: string) { return this.data.counts[key] ?? 0; }
}

/** True one time in `n` (a rare chance). */
export const oneIn = (n: number, rnd: () => number = Math.random) => rnd() * n < 1;
/**
 * How rare a secret is (Louis, 2026-12-25: "like 1 in 100 times"): every secret that happens by itself or by chance comes
 * up about once in this many chances, so it stays a surprise and never feels like part of the piece. Secrets a player sets
 * off on purpose (a tap, ten taps, every toy in one run) and ones that are rare by the clock (midnight, a full moon, noon)
 * are not held back by it. Counts (the 100th rider, lap, coin, car) are this many too.
 */
export const RARE = 100;
export const rare = (rnd: () => number = Math.random) => oneIn(RARE, rnd);

/** The midnight window for the ghost train: from 12:00 to 12:15 AM, the player's own clock. */
export const isMidnight = (d: Date) => d.getHours() === 0 && d.getMinutes() < 15;
/** A full moon on the player's date: within a day of the middle of the moon's 29.53-day round (from the new moon of 6 Jan 2000). */
export function isFullMoon(d: Date): boolean {
  const SYN = 29.530588853, days = (d.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000, age = ((days % SYN) + SYN) % SYN;
  return Math.abs(age - SYN / 2) < 1;
}
/** Night for the secrets: 9 PM to 6 AM on the player's clock. */
export const isNight = (d: Date) => d.getHours() >= 21 || d.getHours() < 6;
/** Several things within `secs` of each other: `times` keeps the recent ones (now pushed), true when there are `n`. */
export function burst(times: number[], now: number, secs: number, n: number): boolean {
  times.push(now);
  while (times.length && times[0] < now - secs) times.shift();
  return times.length >= n;
}

/** The word the dominoes spell on their `round`th fall (a new one every three), fitted to `n` dominoes. */
export const DOMINO_WORDS = ['WOW', 'YAY', 'HI', 'BOOM', 'COOL', 'OOPS', 'TA-DA', 'MARBLE', 'HOORAY', 'AWESOME'];
export function dominoWord(round: number, n: number): string {
  const fits = DOMINO_WORDS.filter(w => w.length <= n);
  return fits.length ? fits[Math.floor(round / 3) % fits.length] : '';
}

/** Three judges' scores for a trampoline throw: mostly good, a 10 now and then (one in four), never under 6. */
export function judgeScores(rnd: () => number = Math.random): number[] {
  if (rnd() < 0.25) return [10, 10, 10];
  return [0, 1, 2].map(() => Math.round((7 + rnd() * 2.9) * 10) / 10);
}
