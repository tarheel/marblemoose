/**
 * What the rare creatures' hand-lettered signs say (src/core/rare.ts picks one when a creature holds a sign up). All
 * caps, each about 40 characters or less (the sign wraps to up to four lines).
 *
 * 2026-12-20: these are the owner's own examples, standing in until the sign-text thread's longer list is approved;
 * that list replaces them here.
 */

/** Any creature may hold these up. */
export const SIGNS: string[] = [
  "HELP I'M TRAPPED IN THIS GAME",
  "JET FUEL CAN'T MELT STEEL BEAMS",
  'P = NP',
  'ANGELA LANSBURY DESERVED AN EMMY',
  'DO IT FOR HARAMBE',
  'THE 1985 NBA DRAFT LOTTERY WAS RIGGED',
];

/** Only this creature holds these up (by creature id, see RARE in src/core/rare.ts). */
export const OWN_SIGNS: Record<string, string[]> = {
  bigfoot: ['BIGFOOT IS REAL'],
  yeti: [],
  greenalien: [],
  jovian: [],
  chupacabra: [],
  gingerbread: [],
};

/**
 * Signs weighted above the rest in a creature's own list (picked this many times as often). Written as pairs, not as
 * an object with the sign as a key: the build scrambles strings but leaves object keys readable, and checks that no
 * sign text is left in the shipped code (tools/build/obfuscate.ts).
 */
export const SIGN_WEIGHT: Record<string, number> = Object.fromEntries([['BIGFOOT IS REAL', 3]]);

/** How often a creature picks from its own list (when it has one), and how many recent signs are not shown again. */
export const SIGN_RULES = { own: 1 / 3, recent: 30 };

/**
 * Picks a sign for creature `id`, avoiding the `recent` ones (most recent last) while others are left; `rnd` gives
 * 0 to 1. Returns the text; the caller adds it to `recent`.
 */
export function pickSign(id: string, recent: readonly string[], rnd: () => number): string {
  const own = OWN_SIGNS[id] ?? [];
  const avoid = new Set(recent.slice(-SIGN_RULES.recent));
  const fresh = (list: string[]) => { const f = list.filter(t => !avoid.has(t)); return f.length ? f : list; };
  const pool = own.length && (rnd() < SIGN_RULES.own || !SIGNS.length) ? fresh(own) : fresh(SIGNS);
  let total = 0;
  for (const t of pool) total += SIGN_WEIGHT[t] ?? 1;
  let k = rnd() * total;
  for (const t of pool) { k -= SIGN_WEIGHT[t] ?? 1; if (k <= 0) return t; }
  return pool[pool.length - 1];
}
