/**
 * The marble catalog and the player's lineup (owner, 2026-12-20; plan: "Starter marbles and the Select marbles picker").
 *
 * A racer is three separate choices: a design (the picture on the ball), a color, and a material (what it is made of,
 * which sets its weight: MARBLE_KINDS in constants.ts). Designs drawn over the color (faces, cats, patterns) take any
 * color; designs with their own colors (Poop, Pizza, Panda, prizes) ignore it. Prize designs, colors and materials are
 * won in challenges; the picker shows them locked until then (see `prize`).
 *
 * The lineup is always ten racers with different names, written into RACERS in place, so the sim, the view, the race
 * board and Marblebot all read the player's marbles without knowing about this file. A race of n marbles uses the first n.
 */
import { RACERS, MARBLE_KINDS, type MarbleKind, type Racer } from './constants';

export type ColorId = string;
export type DesignGroup = 'classic' | 'patterns' | 'faces' | 'animals' | 'silly' | 'prizes';

/** A way to win a prize. `chapter`: finish that chapter. `stars`: three stars on every level of that chapter. `secret`: a hint only. */
export type Prize = { chapter: number } | { stars: number } | { starsOn: number } | { secret: string };

export const COLORS: { id: ColorId; name: string; hex: number; prize?: Prize }[] = [
  { id: 'red', name: 'Red', hex: 0xff3b30 }, { id: 'orange', name: 'Orange', hex: 0xff9f1a }, { id: 'yellow', name: 'Yellow', hex: 0xffe14d },
  { id: 'lime', name: 'Lime', hex: 0xa3e635 }, { id: 'green', name: 'Green', hex: 0x2fd36b }, { id: 'teal', name: 'Teal', hex: 0x14c4c4 },
  { id: 'sky', name: 'Sky', hex: 0x7cc8ff }, { id: 'blue', name: 'Blue', hex: 0x1e90ff }, { id: 'purple', name: 'Purple', hex: 0x7a4dff },
  { id: 'pink', name: 'Pink', hex: 0xff7ad9 }, { id: 'brown', name: 'Brown', hex: 0x9a5b2e }, { id: 'white', name: 'White', hex: 0xf4f1ea },
  { id: 'black', name: 'Black', hex: 0x30343f },
  { id: 'silver', name: 'Silver', hex: 0xc9d0d8, prize: { starsOn: 5 } },
];

/**
 * The designs. `own` is set for a design with its own colors (the color choice does not apply) and is the color its
 * racer shows as a dot on the race board. `pick` is the color the picker suggests for a design that takes any.
 */
export const DESIGNS: { id: string; name: string; group: DesignGroup; own?: number; pick?: ColorId; prize?: Prize }[] = [
  { id: 'swirl', name: 'Swirl', group: 'classic', pick: 'blue' }, { id: 'solid', name: 'Solid', group: 'classic', pick: 'green' },
  { id: 'catseye', name: "Cat's eye", group: 'classic', pick: 'teal' },
  { id: 'stripes', name: 'Stripes', group: 'patterns', pick: 'red' }, { id: 'dots', name: 'Dots', group: 'patterns', pick: 'purple' },
  { id: 'checkers', name: 'Checkers', group: 'patterns', pick: 'black' }, { id: 'twotone', name: 'Two-tone', group: 'patterns', pick: 'sky' },
  { id: 'stars', name: 'Stars', group: 'patterns', pick: 'blue' }, { id: 'hearts', name: 'Hearts', group: 'patterns', pick: 'pink' },
  { id: 'zebra', name: 'Zebra', group: 'patterns', pick: 'white' }, { id: 'leopard', name: 'Leopard', group: 'patterns', pick: 'yellow' },
  { id: 'rainbow', name: 'Rainbow', group: 'patterns', own: 0xffe14d }, { id: 'tiedye', name: 'Tie-dye', group: 'patterns', own: 0xff4fa3 },
  { id: 'smiley', name: 'Smiley', group: 'faces', pick: 'yellow' }, { id: 'laugh', name: 'Big laugh', group: 'faces', pick: 'yellow' },
  { id: 'cool', name: 'Cool', group: 'faces', pick: 'orange' }, { id: 'tongue', name: 'Silly', group: 'faces', pick: 'yellow' },
  { id: 'hearteyes', name: 'Heart eyes', group: 'faces', pick: 'yellow' }, { id: 'wow', name: 'Wow', group: 'faces', pick: 'yellow' },
  { id: 'grumpy', name: 'Grumpy', group: 'faces', pick: 'red' }, { id: 'sleepy', name: 'Sleepy', group: 'faces', pick: 'sky' },
  { id: 'wink', name: 'Wink', group: 'faces', pick: 'yellow' }, { id: 'nervous', name: 'Nervous', group: 'faces', pick: 'yellow' },
  { id: 'cat', name: 'Cat', group: 'animals', pick: 'orange' }, { id: 'puppy', name: 'Puppy', group: 'animals', pick: 'white' },
  { id: 'bunny', name: 'Bunny', group: 'animals', pick: 'pink' },
  { id: 'panda', name: 'Panda', group: 'animals', own: 0xf4f1ea }, { id: 'frog', name: 'Frog', group: 'animals', own: 0x46c35a },
  { id: 'tiger', name: 'Tiger', group: 'animals', own: 0xff9a1f }, { id: 'ladybug', name: 'Ladybug', group: 'animals', own: 0xff2d2d },
  { id: 'piggy', name: 'Piggy', group: 'animals', own: 0xffa8c5 },
  { id: 'poop', name: 'Poop', group: 'silly', own: 0x8a5a2b }, { id: 'eyeball', name: 'Eyeball', group: 'silly', own: 0xfbf7f2 },
  { id: 'donut', name: 'Donut', group: 'silly', own: 0xff7ab8 }, { id: 'pizza', name: 'Pizza', group: 'silly', own: 0xffc93c },
  { id: 'watermelon', name: 'Watermelon', group: 'silly', own: 0xff4b5c }, { id: 'alien', name: 'Alien', group: 'silly', own: 0x8ee66b },
  { id: 'earth', name: 'Earth', group: 'prizes', own: 0x1f6fd1, prize: { chapter: 1 } },
  { id: 'comet', name: 'Comet', group: 'prizes', own: 0xffb02e, prize: { chapter: 2 } },
  { id: 'lava', name: 'Lava', group: 'prizes', own: 0xff7a1a, prize: { chapter: 3 } },
  { id: 'frozenbug', name: 'Frozen bug', group: 'prizes', own: 0xcdeeff, prize: { chapter: 4 } },
  { id: 'galaxy', name: 'Galaxy', group: 'prizes', own: 0x5a2fb0, prize: { chapter: 5 } },
  { id: 'disco', name: 'Disco', group: 'prizes', own: 0xd1d8df, prize: { chapter: 6 } },
  { id: 'hologram', name: 'Hologram', group: 'prizes', own: 0xb3c7ff, prize: { chapter: 7 } },
  { id: 'gold', name: 'Gold', group: 'prizes', own: 0xf5c518, prize: { chapter: 8 } },
  { id: 'glow', name: 'Glow', group: 'prizes', own: 0x9dff4f, prize: { stars: 2 } },
  { id: 'ghost', name: 'Ghost', group: 'prizes', own: 0xf3f6ff, prize: { secret: 'Look for it in the dark.' } },
  { id: 'jupiter', name: 'Jupiter', group: 'prizes', own: 0xc98d5a, prize: { secret: 'Try winning somewhere very heavy.' } },
  { id: 'marblebot', name: 'Mini Marblebot', group: 'prizes', own: 0xb9c3cf, prize: { secret: 'Be the best at everything.' } },
];

/** The materials, in the picker's order. Their weights and clacks are MARBLE_KINDS. */
export const MATERIALS: { id: MarbleKind; name: string; hint: string; prize?: Prize }[] = [
  { id: 'glass', name: 'Glass', hint: 'Normal' }, { id: 'steel', name: 'Steel', hint: 'Heavy' }, { id: 'bubble', name: 'Bubble', hint: 'Light' },
  { id: 'wood', name: 'Wood', hint: 'Light' }, { id: 'stone', name: 'Stone', hint: 'Heavy' },
  { id: 'diamond', name: 'Diamond', hint: 'Normal', prize: { stars: 1 } }, { id: 'ice', name: 'Ice', hint: 'Normal', prize: { stars: 4 } },
  { id: 'cheese', name: 'Cheese', hint: 'Light', prize: { secret: 'The Moon might know.' } },
  { id: 'slime', name: 'Slime', hint: 'Squishy', prize: { secret: 'Get really, really stuck.' } },
  { id: 'mud', name: 'Mud', hint: 'Squishy', prize: { secret: 'Lose a race to a storm.' } },
];

/** What the player picks for one racer. */
export type Spec = { design: string; color: ColorId; material: MarbleKind };

const designOf = (id: string) => DESIGNS.find(d => d.id === id);
const colorOf = (id: ColorId) => COLORS.find(c => c.id === id);

/** A racer's name: "Red" for a plain swirl, "Orange Cat" for a design over a color, "Poop" for a design with its own colors. */
export function racerName(s: Spec): string {
  const d = designOf(s.design), c = colorOf(s.color);
  if (!d) return c?.name ?? 'Marble';
  if (d.own !== undefined) return d.name;
  if (d.id === 'swirl') return c?.name ?? d.name;
  return `${c?.name ?? ''} ${d.name}`.trim();
}

/** The racer for a spec (the shape RACERS holds). */
export function racerOf(s: Spec): Racer {
  const d = designOf(s.design), c = colorOf(s.color);
  return { name: racerName(s), color: d?.own ?? c?.hex ?? 0xffffff, kind: s.material, design: s.design, colorId: s.color };
}

/** A spec that names a known design, color and material. */
export function validSpec(s: unknown): s is Spec {
  if (!s || typeof s !== 'object') return false;
  const o = s as Spec;
  return !!designOf(o.design) && !!colorOf(o.color) && o.material in MARBLE_KINDS;
}

/**
 * The default lineup: today's ten racers, unchanged in name and weight, so saved races, results and Marblebot's
 * recorded lines still match. Silver stays here as the default racer it always was; as a color to pick it is a prize.
 */
export const DEFAULT_LINEUP: Spec[] = [
  { design: 'swirl', color: 'red', material: 'glass' }, { design: 'swirl', color: 'blue', material: 'steel' },
  { design: 'swirl', color: 'yellow', material: 'bubble' }, { design: 'swirl', color: 'green', material: 'glass' },
  { design: 'swirl', color: 'pink', material: 'bubble' }, { design: 'swirl', color: 'silver', material: 'steel' },
  { design: 'swirl', color: 'purple', material: 'glass' }, { design: 'swirl', color: 'orange', material: 'glass' },
  { design: 'swirl', color: 'black', material: 'steel' }, { design: 'swirl', color: 'teal', material: 'bubble' },
];

/**
 * Makes a full lineup of ten from the player's picks: drops unknown and repeated looks, then fills the rest from the
 * default lineup (skipping any that would repeat a name). The first `specs.length` racers are the player's, in order.
 */
export function fullLineup(specs: readonly unknown[]): Spec[] {
  const out: Spec[] = [], names = new Set<string>();
  const add = (s: Spec) => { const n = racerName(s); if (names.has(n) || out.length >= 10) return; names.add(n); out.push({ ...s }); };
  for (const s of specs) if (validSpec(s)) add(s);
  for (const s of DEFAULT_LINEUP) add(s);
  for (const c of COLORS) if (!c.prize) add({ design: 'solid', color: c.id, material: 'glass' });   // only if a lineup used up the defaults' names
  return out;
}

/** Puts a lineup in place: RACERS (the same array, so every module sees it) becomes these ten racers. Returns the specs used. */
export function setLineup(specs: readonly unknown[]): Spec[] {
  const full = fullLineup(specs);
  RACERS.splice(0, RACERS.length, ...full.map(racerOf));
  return full;
}

/** The current lineup as specs (what is saved). */
export function lineup(): Spec[] {
  return RACERS.map(r => ({ design: r.design ?? 'swirl', color: r.colorId ?? 'white', material: r.kind }));
}

const KEY = 'marblemoose.lineup';
/** When the lineup was last changed here: the account keeps the newer one. */
const CHANGED_AT = 'marblemoose.lineupAt';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Saves the lineup on this device. */
export function saveLineup(store: Store | undefined = globalThis.localStorage) {
  try { store?.setItem(KEY, JSON.stringify(lineup())); store?.setItem(CHANGED_AT, String(Date.now())); } catch { /* private mode or full: the lineup just is not kept */ }
  progressChanged();
}

/** Tells the account copy (src/cloud/progress.ts) that the player's progress changed on this device. */
export function progressChanged() {
  try { globalThis.dispatchEvent?.(new Event('marblemoose:progress')); } catch { /* no window (tests) */ }
}

/** Puts the saved lineup in place, if there is one (else the default). */
export function loadLineup(store: Store | undefined = globalThis.localStorage): Spec[] {
  let saved: unknown = null;
  try { saved = JSON.parse(store?.getItem(KEY) ?? 'null'); } catch { saved = null; }
  return setLineup(Array.isArray(saved) ? saved : []);
}

/** Every prize in the catalog: its id, where it sits (design, color or material) and how it is won. */
export function prizes(): { id: string; name: string; what: 'design' | 'color' | 'material'; prize: Prize }[] {
  return [
    ...DESIGNS.filter(d => d.prize).map(d => ({ id: d.id, name: d.name, what: 'design' as const, prize: d.prize! })),
    ...COLORS.filter(c => c.prize).map(c => ({ id: c.id, name: c.name, what: 'color' as const, prize: c.prize! })),
    ...MATERIALS.filter(m => m.prize).map(m => ({ id: m.id, name: m.name, what: 'material' as const, prize: m.prize! })),
  ];
}

/**
 * The prizes a challenge record has earned (best stars per level id). A chapter is finished when every one of its levels
 * has a star; `stars` wants three on every level of the chapter. A chapter with no levels yet earns nothing. Of the
 * secrets only Mini Marblebot is earned here (three stars on every level); the others are won in free play.
 */
export function earnedPrizes(stars: Record<string, number>, levels: readonly { id: string; chapter: number }[]): string[] {
  const got = (id: string) => stars[id] ?? 0;
  const of = (n: number) => levels.filter(l => l.chapter === n);
  const all = (n: number, min: number) => of(n).length > 0 && of(n).every(l => got(l.id) >= min);
  const threes = levels.filter(l => got(l.id) >= 3).length;
  return prizes().filter(({ id, prize: p }) =>
    'chapter' in p ? all(p.chapter, 1)
      : 'stars' in p ? all(p.stars, 3)
        : 'starsOn' in p ? threes >= p.starsOn
          : id === 'marblebot' && levels.length > 0 && threes === levels.length).map(x => x.id);
}

/**
 * Whether a prize can be won with the levels there are: a prize for a chapter not made yet cannot, so the picker leaves
 * it out until the chapter is there. Secrets always can.
 */
export function winnable(p: Prize, levels: readonly { chapter: number }[]): boolean {
  if ('chapter' in p) return levels.some(l => l.chapter === p.chapter);
  if ('stars' in p) return levels.some(l => l.chapter === p.stars);
  if ('starsOn' in p) return levels.length >= p.starsOn;
  return true;
}

/** A racer showing off a prize: the prize on the player's racer, keeping what does not clash. */
export function withPrize(s: Spec, id: string): Spec {
  const p = prizes().find(x => x.id === id);
  if (!p) return s;
  if (p.what === 'design') return { ...s, design: id };
  if (p.what === 'color') return { ...s, color: id, design: designOf(s.design)?.own !== undefined ? 'swirl' : s.design };
  return { ...s, material: id as MarbleKind };
}

/** How a prize is shown on its own: a prize design on red glass, a prize color as a steel swirl, a prize material as a white swirl. */
export function prizeSpec(id: string): Spec {
  const what = prizes().find(x => x.id === id)?.what;
  if (what === 'color') return { design: 'swirl', color: id, material: 'steel' };
  if (what === 'material') return { design: 'swirl', color: 'white', material: id as MarbleKind };
  return { design: id, color: 'red', material: 'glass' };
}

/** Every name a racer can have (Marblebot has each one recorded on its own, to say before or after a phrase). */
export function allRacerNames(): string[] {
  const out = new Set<string>();
  for (const d of DESIGNS) for (const c of COLORS) out.add(racerName({ design: d.id, color: c.id, material: 'glass' }));
  return [...out];
}
