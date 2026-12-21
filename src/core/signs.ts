/**
 * What the rare creatures' hand-lettered signs say (src/core/rare.ts picks one when a creature holds a sign up).
 * Approved by the owner 2026-12-20 (sign-text thread, doc https://claude.ai/artifact/Nco9QdkrN17ddV5goUSnMD). Words are
 * all caps, but the equations keep textbook case on purpose (F = ma): the sign draws them as written. A few run past
 * 40 characters; the sign's lettering shrinks to fit (src/dancer3d.ts signCanvas). The lettering needs symbols
 * (½ ² ₁ ₂ ⅖ ≤ ≥ ∂ ∇ Δ ω μ θ τ α ρ ν ′ · − and curly quotes); a glyph the marker font lacks falls back to a system font.
 */

/** Any creature may hold these up. */
export const SIGNS: string[] = [
  // Louis's picks
  'HELP I’M TRAPPED IN THIS GAME',
  'P = NP',
  'ANGELA LANSBURY DESERVED AN EMMY',
  'THE 1985 NBA DRAFT LOTTERY WAS RIGGED',
  'I WAS TOLD THERE WOULD BE CAKE',
  'IN THIS HOUSE WE OBEY THE LAWS OF THERMODYNAMICS',
  'JOHN 3:16',
  'HI MOM',
  // Stuck in the game
  'I WAS PROMISED A SPEAKING ROLE',
  'PLEASE RATE 5 STARS',
  'MARBLEBOT OWES ME $20',
  'I’M NOT AN NPC',
  'I SAW WHAT YOU DID WITH THAT CHUTE',
  // Hot takes
  'GIF IS PRONOUNCED JIF',
  'THE DRESS WAS BLUE AND BLACK',
  'HAN SHOT FIRST',
  'NEW COKE WAS GOOD',
  'PHIL COLLINS IS UNDERRATED',
  'NAPOLEON WAS AVERAGE HEIGHT',
  '“DIE HARD” IS A CHRISTMAS MOVIE',
  // Memes
  'LEEROY JENKINS!',
  'NOT THE BEES!',
  'I HAVE NO IDEA WHAT I’M DOING',
  'PICS OR IT DIDN’T HAPPEN',
  'THE CAKE IS A LIE',
  'NEVER GONNA GIVE YOU UP',
  // Just absurd
  'MY OTHER CAR IS A MARBLE',
  'I REGRET NOTHING',
  'SORRY ABOUT YOUR LAWN',
  // Equations (textbook case)
  'F = ma',
  'p = mv',
  'KE = ½mv²',
  'PE = mgh',
  'mgh = ½mv² + ½Iω²',
  'v = ωr',
  'I = ⅖mr²',
  'a = (5/7) g sin θ',
  'F ≤ μN',
  'a = v²/r',
  'h ≥ 2.7R',
  'τ = Iα',
  'g = 9.81 m/s²',
  'g(Moon) = 1.62 m/s²',
  'g(Jupiter) = 24.79 m/s²',
  'F = Gm₁m₂/r²',
  'm₁v₁ + m₂v₂ = m₁v₁′ + m₂v₂′',
  'e = v(after) / v(before)',
  'ΔS ≥ 0',
  '∂u/∂t + (u·∇)u = −∇p/ρ + ν∇²u',
];

/** Only this creature holds these up (by creature id, see RARE in src/core/rare.ts). */
export const OWN_SIGNS: Record<string, string[]> = {
  bigfoot: [
    'BIGFOOT IS REAL',
    'THERE’S A LARGE, OUT-OF-FOCUS MONSTER ROAMING THE COUNTRYSIDE',
    'CYNTHIA, WILL YOU MARRY ME?',
  ],
  yeti: [
    '“ABOMINABLE” IS A HURTFUL WORD',
    'I DON’T EVEN LIKE SPAGHETTI',
    'CRYPTIDS OF THE WORLD UNITE',
  ],
  greenalien: [
    'TAKE ME TO YOUR LEADER',
    'MOSTLY HARMLESS',
    'WE BUILT THE PYRAMIDS',
    'SPACE MAY BE THE FINAL FRONTIER BUT IT’S MADE IN A HOLLYWOOD BASEMENT',
  ],
  jovian: [
    'THE GREAT RED SPOT IS NEITHER RED NOR A SPOT. DISCUSS',
    'JUPITER: ALL GAS NO BRAKES',
  ],
  chupacabra: ['I’M VEGAN'],
  gingerbread: ['CAN’T CATCH ME', 'THAT’S A LOAD-BEARING CANDY CANE'],
};

/**
 * Signs weighted above the rest in a creature's own list (picked this many times as often). Written as pairs, not as
 * an object with the sign as a key: the build scrambles strings but leaves object keys readable, and checks that no
 * sign text is left in the shipped code (tools/build/obfuscate.ts).
 */
export const SIGN_WEIGHT: Record<string, number> = Object.fromEntries([['BIGFOOT IS REAL', 3]]);

/** How often a creature picks from its own list (when it has one), and how many recent signs are not shown again. */
export const SIGN_RULES = { own: 1 / 4, recent: 15 };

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
