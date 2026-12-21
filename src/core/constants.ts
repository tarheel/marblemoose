/** Shared sizes and tuning. Lengths are in board units; a marble is 0.44 across. */
export const R = 0.5;            // inner radius of the track trough
export const WALL = 0.07;        // trough wall thickness
export const MR = 0.22;          // marble radius
export const DS = 0.2;           // spacing of samples along the track
export const G0 = 9.81;          // Earth gravity, the reference for everything scaled by gravity
export const STD_SLOPE = 0.15;   // every piece starts and ends at this downhill slope, so joints line up
export const DEG = Math.PI / 180;
export const OPEN_MAX = 65 * DEG;   // half-angle of the open top of a plain trough
export const OPEN_SLOT = 20 * DEG;  // half-angle left open under a full cover (too narrow for a marble)
export const BANK_MAX = 60 * DEG;
export const WALL_ARC = Math.PI - OPEN_MAX;   // the solid trough reaches this far round from its bottom

/** Marble drag at Earth gravity (1/s). Scaled by sqrt(g / G0) so runs behave the same on every world. */
export const LIN_DAMP = 0.12;
export const ANG_DAMP = 0.26;
/**
 * The speed forecast used for banking and for the "too slow" rule. Along the track,
 *   d(q)/ds = (10/7) * downhill slope
 *             - 2 * ROLL_LOSS * sqrt(q / G0)        rolling drag
 *             - TURN_LOSS * |sideways curvature| * q
 *             - CREST_LOSS * (curvature over a crest) * q
 *             - DIP_LOSS * (curvature through a dip) * q
 * where q = v*v/g. The losses are fitted to what the physics engine actually does, and
 * test/model.test.ts fails if the two drift apart.
 */
export const ROLL_LOSS = 0.23;
export const TURN_LOSS = 0.16;
export const CREST_LOSS = 0.4;
export const DIP_LOSS = 0.3;

/**
 * Covers for speed. In a pack, a fast marble that runs into a slower one can be thrown up out of an open trough, and the
 * faster they go the higher. After a big drop (q about 5 to 6) racers were knocked out of curves, U-turns and the foot of
 * a chute. So the trough starts to close over above FAST_Q and is fully covered from FAST_Q_FULL (two chutes give 4.75).
 */
export const FAST_Q = 3.6;
export const FAST_Q_FULL = 4.4;

export const SPAWN_SPEED = 1.2;                       // at Earth gravity
export const Q_START = (SPAWN_SPEED * SPAWN_SPEED) / G0;
export const Q_SETTLE = Q_START;                      // v*v/g handed on by a lift

export const START_HEIGHT = 10;   // where a run begins (older saves, challenge levels, tests)
/** Where a new run begins, and how far the player may move its start up or down (the Start piece's Higher and Lower). */
export const NEW_START_HEIGHT = 18, START_MIN = 6, START_MAX = 40, START_STEP = 2;
export const GROUND_CLEAR = 0.3;  // lowest a trough may hang above the ground
export const MAX_HEIGHT = 120, COASTER_CEILING = 40;   // high enough to build as tall as anyone likes (the owner asked for no cap, 2026-12-18)
export const LIFT_RISE = 8;

export const FLOW_NONE = 0, FLOW_RISE = 1, FLOW_SETTLE = 2, FLOW_BRAKE = 3;
export const BLOWER_SPEED = 9;    // air speed in a lift tube: fixed, so gravity changes how fast marbles rise
export const BLOWER_GRIP = 8;     // 1/s, how hard the air drags a marble toward its speed
export const FAN_G = 24.79;       // above this gravity the lift's air blows harder in step (sim.ts), so lifts still lift
/**
 * An air brake: a short clear tube where the air in front of a marble resists it, steeply more the faster it goes. Below
 * BRAKE_Q (as v*v/g; the speed marbles have after any slow lead-in) a marble hardly feels it, and it is not modeled; above,
 * the marble is pulled down toward that speed at BRAKE_GRIP (1/s on Earth, scaled like drag). It never speeds a marble up.
 */
export const BRAKE_Q = 1.6;
export const BRAKE_GRIP = 40;

export const WORLDS = {
  earth: { g: 9.81, label: 'Earth', shown: 10 },
  moon: { g: 1.62, label: 'Moon', shown: 2 },
  jupiter: { g: 24.79, label: 'Jupiter', shown: 25 },
} as const;
export type WorldName = keyof typeof WORLDS;

/** Colors a piece can be painted. With no paint chosen, pieces cycle through these in order. */
export const PAINTS = [0xffd23f, 0xff4f9a, 0x2ec4ff, 0xfdfdfd, 0x9a6bff, 0xff8a1f, 0x3ddc84, 0xff4a3d];

/**
 * What a racer is made of. All are the same size (0.44 across: mechanisms count marbles by where they are, and many
 * clearances are set for that size); they differ in mass. `heft` is a marble's mass compared with a plain glass one.
 * Moving air and water push every marble alike whatever it weighs, so a heavy one rises more slowly in an air lift or a
 * tornado, is braked less by an air brake and thrown less high by the volcano's steam; a light one the other way round.
 * In a knock the heavy one keeps more of its speed and pushes the light one aside.
 * - steel: a ball bearing, heavy and shiny. glass: the usual swirled marble. bubble: clear glass, hollow, light.
 * - The range is set by the volcano: its steam threw marbles of 1.25 and more too low to leave the crater now and then
 *   (and 1.3 often), and at 0.5 a light marble knocked by heavier ones was thrown clear of the moat. With drag scaled by
 *   mass as well, the trampoline lost marbles of 0.75 and less (they fell short of its tray).
 */
export const MARBLE_KINDS = {
  steel: { heft: 1.2, name: 'steel', sound: 'steel' },
  glass: { heft: 1, name: 'glass', sound: 'glass' },
  bubble: { heft: 0.65, name: 'bubble', sound: 'bubble' },
  // The newer materials (src/core/marbles.ts; owner, 2026-12-20). They keep the same grip and bounce, and weights inside
  // the 0.65 to 1.2 the pieces were checked for, so none of them can strand a marble that glass, steel or bubble would not.
  // `sound` is the clack they borrow until they have recordings of their own.
  wood: { heft: 0.8, name: 'wood', sound: 'bubble' },
  stone: { heft: 1.15, name: 'stone', sound: 'steel' },
  diamond: { heft: 1.05, name: 'diamond', sound: 'glass' },
  ice: { heft: 0.95, name: 'ice', sound: 'glass' },
  cheese: { heft: 0.8, name: 'cheese', sound: 'bubble' },
  slime: { heft: 0.9, name: 'slime', sound: 'bubble' },
  mud: { heft: 1.1, name: 'mud', sound: 'bubble' },
} as const;
export type MarbleKind = keyof typeof MARBLE_KINDS;

/**
 * One racer: its name (on the race board and in Marblebot's lines), its color, what it is made of, and its look
 * (`design` and `colorId`, see src/core/marbles.ts; absent means today's swirled marble).
 */
export type Racer = { name: string; color: number; kind: MarbleKind; design?: string; colorId?: string };

/**
 * The racers, in the order they line up (front row first). Always ten, all with different names: a race of n marbles
 * uses the first n. These ten are the default lineup; the player's own replaces them in place (setLineup in
 * src/core/marbles.ts), so every module that reads RACERS sees it. Kinds are mixed along both rows.
 */
export const RACERS: Racer[] = [
  { name: 'Red', color: 0xff3b30, kind: 'glass', design: 'swirl', colorId: 'red' }, { name: 'Blue', color: 0x1e90ff, kind: 'steel', design: 'swirl', colorId: 'blue' }, { name: 'Yellow', color: 0xffe14d, kind: 'bubble', design: 'swirl', colorId: 'yellow' }, { name: 'Green', color: 0x2fd36b, kind: 'glass', design: 'swirl', colorId: 'green' },
  { name: 'Pink', color: 0xff7ad9, kind: 'bubble', design: 'swirl', colorId: 'pink' }, { name: 'Silver', color: 0xffffff, kind: 'steel', design: 'swirl', colorId: 'silver' }, { name: 'Purple', color: 0x7a4dff, kind: 'glass', design: 'swirl', colorId: 'purple' }, { name: 'Orange', color: 0xff9f1a, kind: 'glass', design: 'swirl', colorId: 'orange' },
  { name: 'Black', color: 0x30343f, kind: 'steel', design: 'swirl', colorId: 'black' }, { name: 'Teal', color: 0x14c4c4, kind: 'bubble', design: 'swirl', colorId: 'teal' },
];
