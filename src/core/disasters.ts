/**
 * Disasters: what they hit and what they do to marbles. No drawing here (see disasters3d.ts), so tests run it in Node.
 *
 * A disaster never touches the run: breaking is physics state on the Sim (`Sim.breakPieces`), and laying the track again
 * mends everything (`Sim.rebuild`, or any change to the run). Design and the owner's answers: docs/handoffs/DISASTERS-DESIGN.md.
 *
 * Every piece-breaking disaster first picks one target piece, then builds its effect around it, so something is always
 * hit. The start and the finish never break. A hit on a railway or a coaster breaks the pieces hit; its
 * trains run off at the gap (`Wreck`, machines.ts).
 */
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import type { Run } from './run';
import type { Sim } from './sim';
import type { Blob } from './pieces';
import { G0, MR, R, WALL } from './constants';
import { cutCrater, cutTrench, type MapId, type Terrain } from './terrain';
import { candyStorm } from './candyStorm';
import { tunnelsOf } from './tunnels';
import { CREATURES, creatureAt, makeCreature, type Creature, type CreatureDid, type CreatureKind } from './creatures';
import { WORLD_DISASTERS, isWorld, worldOffered, type WorldEvent, type WorldKind } from './world/list';
import { startWorld } from './world';

export type DisasterKind = 'meteor' | 'lightning' | 'earthquake' | 'tornado' | 'flood' | 'hail' | 'beavers' | 'wildfire' | 'tsunami' | 'eruption' | 'candy' | CreatureKind | WorldKind;

/**
 * The picker's list, in the order shown. `breaks`: it needs something to hit; `aims`: the player may tap the piece it
 * goes for. Flood is no longer offered (owner, 2026-12-18: "not fun"); its class stays for the tests and old code.
 */
export const DISASTERS: { id: DisasterKind; name: string; breaks: boolean; aims: boolean }[] = [
  { id: 'meteor', name: 'Meteor', breaks: true, aims: true },
  { id: 'lightning', name: 'Lightning', breaks: true, aims: true },
  { id: 'earthquake', name: 'Earthquake', breaks: true, aims: true },
  { id: 'tornado', name: 'Tornado', breaks: true, aims: true },
  { id: 'hail', name: 'Hailstorm', breaks: false, aims: false },
  { id: 'beavers', name: 'Beavers', breaks: true, aims: true },
  { id: 'wildfire', name: 'Wildfire', breaks: true, aims: true },
  { id: 'tsunami', name: 'Tsunami', breaks: true, aims: true },
  { id: 'eruption', name: 'Eruption', breaks: true, aims: true },
  { id: 'candy', name: 'Candy storm', breaks: true, aims: true },
  ...CREATURES.map(c => ({ id: c.id, name: c.name, breaks: true, aims: true })),
  ...WORLD_DISASTERS,
];

/**
 * The warning each disaster brings (owner, 2026-12-22: a siren or alarm that matches the disaster type), as the name of a
 * recorded sound (public/sfx): the real warning for it where there is one. Kinds not listed bring none (animals, sweets,
 * and creatures that make their own warning).
 */
export const SIRENS: Partial<Record<DisasterKind, string>> = {
  meteor: 'klaxon', lightning: 'alertStorm', earthquake: 'alertQuake', tornado: 'sirenTornado', hail: 'alertHail',
  wildfire: 'sirenFire', tsunami: 'sirenTsunami', eruption: 'sirenVolcano',
  ufo: 'sirenTornado', avalanche: 'sirenVolcano', sandstorm: 'alertStorm', redstorm: 'alertHail', sinkhole: 'alertQuake',
};

/** Where a disaster can happen at all: fire needs something to burn, a tsunami a sea, an eruption a mountain or an island. */
export function offered(id: DisasterKind, terrain: MapId, skin: string): boolean {
  if (id === 'flood') return false;
  if (id === 'candy') return skin === 'candy';
  const creature = creatureAt(id); if (creature) return !creature.skin || creature.skin === skin;
  if (isWorld(id)) return worldOffered(id, terrain, skin);
  if (id === 'wildfire') return skin === 'meadow' || skin === 'desert';
  if (id === 'tsunami') return terrain === 'island';
  if (id === 'eruption') return terrain === 'island' || terrain === 'summit' || terrain === 'mountain';
  return true;
}

/** What a disaster did, for the drawing and the sounds. Emptied by the game every frame. */
export type DisasterEvent =
  | WorldEvent                                                         // one of the world disasters' own (world/list.ts)
  | { type: 'fall'; x: number; y: number; z: number }                 // the meteor appears
  | { type: 'impact'; x: number; y: number; z: number; r: number }    // and lands (r: the blast's reach)
  | { type: 'break'; piece: number; wave?: number; toward?: number }  // wave 0: hit; 1 to 3: fell after, that many beats later, toward the broken piece `toward`
  | { type: 'dark'; secs: number }                                     // the sky darkens for `secs`
  | { type: 'strike'; x: number; y: number; z: number; piece?: number; far?: boolean }   // a lightning bolt hits here (a piece, the ground, or far off)
  | { type: 'rain'; secs: number }                                     // rain for `secs`
  | { type: 'far' }                                                    // distant thunder and a flicker in the clouds
  | { type: 'quake'; secs: number }                                    // the ground starts shaking for `secs`
  | { type: 'funnel'; secs: number }                                   // a tornado comes down and starts across
  | { type: 'flood'; secs: number }                                    // water starts to rise
  | { type: 'hailstone'; strength: number; x: number; y: number; z: number; big?: boolean }  // a hailstone hit something (big: one of the last large ones)
  | { type: 'hail'; secs: number }                                     // a hailstorm starts
  | { type: 'wave'; secs: number }                                    // a tsunami rolls in from the sea
  | { type: 'drawback'; secs: number }                                // the sea draws back before a tsunami
  | { type: 'fire'; secs: number }                                    // a wildfire starts; it burns about this long
  | { type: 'ignite'; piece: number; burn: number }                  // a piece catches fire, and breaks `burn` seconds on
  | { type: 'chomp'; x: number; y: number; z: number }               // a beaver bites
  | { type: 'ember'; from: P3; to: P3; secs: number }                  // embers fly from a burning piece to light another
  | { type: 'lava'; pts: P3[]; speed: number }                         // lava starts to run along `pts`
  | { type: 'ashbolt'; x: number; y: number; z: number }               // lightning in a volcano's ash cloud
  | { type: 'timber'; id: number; x: number; z: number; dx: number; dz: number; h: number }  // a gnawed tree falls toward (dx, dz)
  | { type: 'slap'; x: number; y: number; z: number }                // a beaver's tail slaps a marble up
  | { type: 'crack'; points: { x: number; z: number }[] }             // a fault line races across the ground
  | { type: 'rise'; x: number; y: number; z: number; base: number; foot: number; secs: number }  // a volcano pushes up out of the ground (or sea) here: its top at y, its foot at height base, `foot` wide (radius)
  | { type: 'erupt'; x: number; y: number; z: number; secs: number }  // and blows: ash and fire from its top for `secs`
  | { type: 'fireball'; x: number; y: number; z: number }             // the volcano's top blows off (its top, as it was)
  | { type: 'bomb'; x: number; y: number; z: number; r: number }     // a lava bomb lands here (r: its blast's reach)
  | { type: 'creature'; what: CreatureDid; x: number; y: number; z: number; k: number }  // a giant creature did something (creatures/creature.ts); k: how big, 0 to 1
  | { type: 'dent'; x: number; z: number; r: number }                  // it left a dent here (a 'ground' event brings the ground)
  | { type: 'ground'; ground: Terrain }                                // the ground changed under it (a crater): this is the ground now
  | { type: 'open'; points: { x: number; z: number }[]; ground: Terrain; width: number };  // and opens: this is the ground now                                    // a hailstorm starts

/** Height of the ground under a run at a point. */
export function groundAt(run: Run, x: number, z: number): number { return run.terrain ? run.terrain.height(x, z) : 0; }

/** A small seeded random source (mulberry32), so tests repeat. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type P3 = { x: number; y: number; z: number };

/** The pieces a disaster may break: everything but the start and the finish. */
export function breakable(run: Run, broken?: ReadonlySet<number>): number[] {
  const out: number[] = [];
  run.placements.forEach((p, i) => { const role = p.geom.def.role; if (role !== 'start' && role !== 'finish' && !broken?.has(i)) out.push(i); });
  return out;
}

/**
 * The piece a disaster goes for: the one the player aimed at (`aim`, a piece index) if it may be hit (in `allowed`),
 * else one of `pool` at random. The random number is drawn either way, so the rest of the disaster is the same.
 */
export function choose(pool: number[], random: () => number, aim = -1, allowed: number[] = pool): number {
  const r = random();
  if (aim >= 0 && allowed.includes(aim)) return aim;
  return pool.length ? pool[Math.floor(r * pool.length)] : -1;
}

/** Points that say where a piece is: its track samples (every fourth) and the room it takes up. Never empty. */
export function pointsOf(run: Run, piece: number): P3[] {
  const p = run.placements[piece], sw = run.swept, out: P3[] = [];
  for (let i = p.from; i < Math.min(p.to, sw.n); i += 4) out.push({ x: sw.P[3 * i], y: sw.P[3 * i + 1], z: sw.P[3 * i + 2] });
  for (const b of run.occluders as (Blob & { piece?: number })[]) if (b.piece === piece) out.push({ x: b.x, y: b.y, z: b.z });
  if (!out.length) out.push({ x: p.at.x, y: p.at.y, z: p.at.z });
  return out;
}

/** The middle of a piece: the point of it nearest the average of its points. */
export function middleOf(run: Run, piece: number): P3 {
  const pts = pointsOf(run, piece);
  const c = pts.reduce((a, q) => ({ x: a.x + q.x / pts.length, y: a.y + q.y / pts.length, z: a.z + q.z / pts.length }), { x: 0, y: 0, z: 0 });
  let best = pts[0], bd = Infinity;
  for (const q of pts) { const d = (q.x - c.x) ** 2 + (q.y - c.y) ** 2 + (q.z - c.z) ** 2; if (d < bd) { bd = d; best = q; } }
  return best;
}

/**
 * Tunnels (docs/handoffs/TUNNELS.md, step 5): what the sky and the surface reach. A point of a piece inside a tunnel
 * (under the hill: `Tunnels.inside`; a cutting is open to the sky) is out of reach of meteors, lightning, tornadoes,
 * wildfire, hail, candy, lava bombs and beavers. A piece with any point outside is hit as before (it breaks whole, as
 * pieces always do), so a portal's piece, partly in the tunnel, can break; a piece wholly inside cannot. The ground and
 * water still reach in: the earthquake's crack, the flood and the tsunami go by all of a piece's points.
 */
export function inTunnel(run: Run, x: number, y: number, z: number): boolean {
  const tn = run.terrain.grid ? tunnelsOf(run) : null;
  return !!tn && tn.stretches.length > 0 && tn.inside(x, y, z);
}
const OPEN = new WeakMap<object, Map<number, P3[]>>();
/** The points of a piece (pointsOf) out of the tunnels, that the sky and the surface reach; empty if it is all inside one. */
export function openPointsOf(run: Run, piece: number): P3[] {
  const tn = run.terrain.grid ? tunnelsOf(run) : null;
  if (!tn || !tn.portals.length) return pointsOf(run, piece);
  let m = OPEN.get(run.swept);
  if (!m) OPEN.set(run.swept, m = new Map());
  let out = m.get(piece);
  if (!out) m.set(piece, out = pointsOf(run, piece).filter(q => !tn.inside(q.x, q.y, q.z)));
  return out;
}
/** The pieces the sky and the surface can hit: `breakable` without those wholly inside a tunnel. */
export function exposed(run: Run, broken?: ReadonlySet<number>): number[] {
  return breakable(run, broken).filter(i => openPointsOf(run, i).length > 0);
}
/** The middle of a piece's open part (middleOf, among its open points), or of all of it if none is open. */
export function openMiddleOf(run: Run, piece: number): P3 {
  const pts = openPointsOf(run, piece);
  if (!pts.length) return middleOf(run, piece);
  const c = pts.reduce((a, q) => ({ x: a.x + q.x / pts.length, y: a.y + q.y / pts.length, z: a.z + q.z / pts.length }), { x: 0, y: 0, z: 0 });
  let best = pts[0], bd = Infinity;
  for (const q of pts) { const d = (q.x - c.x) ** 2 + (q.y - c.y) ** 2 + (q.z - c.z) ** 2; if (d < bd) { bd = d; best = q; } }
  return best;
}
/** Is this marble inside a tunnel (out of reach of a blast, a jolt or the wind)? */
export function sheltered(run: Run, p: P3): boolean { return inTunnel(run, p.x, p.y, p.z); }

/**
 * The pieces hit that can break, each once: all but the start and the finish. Of a railway or a coaster only the pieces hit
 * (owner, 2026-12-25; until then one hit wrecked the whole line): its trains run on until they come to the gap.
 */
export function hits(run: Run, hit: Iterable<number>): number[] {
  const ok = new Set(breakable(run));
  return [...new Set(hit)].filter(i => ok.has(i)).sort((a, b) => a - b);
}

/** Which pieces are part of a railway or a coaster (their stations too). */
export function onLines(run: Run): Set<number> { return new Set(run.lines.flatMap(l => l.piece)); }

/**
 * What holds each piece up, by the rule the drawn posts use (view.ts): one post every 12 samples under open, level-ish
 * track at least 0.3 above the ground and not over other track. `posts` is how many it has, `high` how far its highest
 * point is above the ground, `rests` whether some of it lies on the ground (within 0.6).
 */
export function supportsOf(run: Run): { posts: number; high: number; rests: boolean }[] {
  const sw = run.swept, out = run.placements.map(() => ({ posts: 0, high: 0, rests: false }));
  for (let i = 0; i < sw.n; i++) {
    const c = 3 * i, s = out[sw.piece[i]];
    if (!s) continue;
    const foot = groundAt(run, sw.P[c], sw.P[c + 2]), h = sw.P[c + 1] - (R + WALL);
    s.high = Math.max(s.high, h - foot);
    if (h - foot < 0.6) s.rests = true;
    if (i < 4 || sw.tube[i] || i % 12 !== 4 || Math.abs(sw.T[c + 1]) > 0.5 || sw.roll[i]) continue;
    if (h - foot >= 0.3 && !run.postBlocked(sw.P[c], sw.P[c + 2], h, i)) s.posts++;
  }
  return out;
}
/** A piece's posts (by the same rule): where each stands, from its foot up to the track. */
export function postsUnder(run: Run, piece: number): { x: number; z: number; foot: number; top: number }[] {
  const sw = run.swept, p = run.placements[piece], out: { x: number; z: number; foot: number; top: number }[] = [];
  for (let i = Math.max(4, p.from); i < Math.min(p.to, sw.n); i++) {
    const c = 3 * i; if (sw.tube[i] || i % 12 !== 4 || Math.abs(sw.T[c + 1]) > 0.5 || sw.roll[i]) continue;
    const x = sw.P[c], z = sw.P[c + 2], foot = groundAt(run, x, z), top = sw.P[c + 1] - (R + WALL);
    if (top - foot >= 0.3 && !run.postBlocked(x, z, top, i)) out.push({ x, z, foot, top });
  }
  return out;
}

/**
 * Which pieces stand. A piece stands by itself if it is the start or the finish, a mechanism (its own tower or base), part of a railway or coaster (its own piers),
 * lies on the ground, or has two posts (or one, under 4 high). A stretch of pieces that cannot stand by themselves is
 * held up by standing pieces at its ends: one piece hanging off a standing one, or two between two standing ones.
 * Longer stretches, and broken pieces, do not stand.
 */
export function standing(run: Run, broken: ReadonlySet<number>, sup = supportsOf(run)): boolean[] {
  const n = run.placements.length, lines = onLines(run);
  const alone = run.placements.map((p, i) => !broken.has(i) && (lines.has(i) || p.geom.def.role === 'start' || p.geom.def.role === 'finish' || !!p.geom.def.machine
    || sup[i].rests || sup[i].posts >= 2 || (sup[i].posts === 1 && sup[i].high < 4)));
  const out = alone.slice();
  for (let i = 0; i < n;) {
    if (alone[i] || broken.has(i)) { i++; continue; }
    let j = i;
    while (j + 1 < n && !alone[j + 1] && !broken.has(j + 1)) j++;
    const left = i > 0 && alone[i - 1], right = j + 1 < n && alone[j + 1], len = j - i + 1;
    if ((len === 1 && (left || right)) || (len === 2 && left && right)) for (let k = i; k <= j; k++) out[k] = true;
    i = j + 1;
  }
  return out;
}

/**
 * The pieces that fall because `fresh` just broke: those that stood before and do not now. Each comes with its wave
 * (1 for a piece next to a broken one, more further on, at most 3) and the broken piece it tips toward.
 */
export function fallsAfter(run: Run, before: ReadonlySet<number>, fresh: number[]): { piece: number; wave: number; toward: number }[] {
  const sup = supportsOf(run), after = new Set([...before, ...fresh]);
  const was = standing(run, before, sup), now = standing(run, after, sup), out: { piece: number; wave: number; toward: number }[] = [];
  for (let i = 0; i < was.length; i++) {
    if (!was[i] || now[i] || after.has(i)) continue;
    let best = -1, bd = Infinity;
    for (const f of fresh) { const d = Math.abs(f - i); if (d < bd) { bd = d; best = f; } }
    out.push({ piece: i, wave: Math.min(3, Math.max(1, bd)), toward: best });
  }
  return out;
}

/**
 * A broken piece something carries whole: where its middle is now (`turn`: how it is turned from the way it was built, a
 * quaternion). Once `v` is set it is let go at that speed (and `spin`, radians a second) and falls like any other.
 */
export interface Held { x: number; y: number; z: number; turn?: readonly [number, number, number, number]; v?: P3; spin?: P3 }

/** A disaster in progress. Step it with the physics (after `sim.step`); it is over when `done`. */
export abstract class Disaster {
  abstract readonly kind: DisasterKind;
  t = 0;
  done = false;
  events: DisasterEvent[] = [];
  /** Every piece it has broken so far, and those that fell because of it (not in `hit`). */
  hit: number[] = [];
  fell: number[] = [];
  /** Broken pieces being carried, by piece (several at once is fine). Set one before `breakNow` breaks it, or in the same step. */
  readonly held = new Map<number, Held>();
  /** Marblebot says nothing when it starts. */
  get quiet(): boolean { return false; }
  constructor(protected run: Run, readonly random: () => number) {}
  abstract step(sim: Sim, dt: number): void;
  /** Takes out of the world anything it put there (hailstones). Call when it is dropped before it is done. */
  dispose(_sim: Sim) {}
  /** Where the camera should look while it happens, or null to leave the camera alone. */
  get focus(): P3 | null { return null; }
  /**
   * A good view of it, for the camera when it starts: how far away, how high (the view's phi: 0 straight down, about
   * 1.5 level), and optionally a place on the ground the camera should look toward (so what is coming is in view).
   */
  /** The camera for it: how far back, how high (phi), what to look toward; `near`: keep this distance (small things to watch), not the wide view of the whole run. */
  get shot(): { radius: number; phi: number; toward?: { x: number; z: number }; near?: boolean } { return { radius: 32, phi: 1.05 }; }
  protected breakNow(sim: Sim, pieces: number[]) {
    const fresh = hits(this.run, pieces).filter(p => !sim.broken.has(p));
    if (!fresh.length) return;
    const falls = fallsAfter(this.run, sim.broken, fresh), fell = hits(this.run, falls.map(f => f.piece)).filter(p => !fresh.includes(p));
    sim.breakPieces([...fresh, ...fell]);
    for (const p of fresh) { this.hit.push(p); this.events.push({ type: 'break', piece: p, wave: 0 }); }
    // What fell with them comes down too, a beat or a few later (the drawing waits; the physics does not).
    for (const p of fell) {
      const f = falls.find(q => q.piece === p) ?? { wave: 1, toward: fresh[0] };
      this.fell.push(p); this.events.push({ type: 'break', piece: p, wave: f.wave, toward: f.toward });
    }
  }
}

/**
 * Meteor: a rock comes in from far off on a shallow slant onto the target and lands METEOR.fall seconds after it appears
 * (owner, 2026-12-22: a longer view of it approaching; it comes in low enough to stay in the picture the camera takes,
 * which looks toward where it comes from). It leaves a real crater in the ground (`cutCrater`) until Rebuild. It breaks
 * the target, the pieces either side, and anything with a point within `blast` of where it lands, and the blast pushes
 * nearby marbles outward and up (an impulse, falling off with distance).
 */
export const METEOR = { fall: 4.5, high: 18, slant: 80, blast: 3, push: 5.5, shove: 9, after: 2, crater: 3.6, deep: 1.4, rim: 0.45 };

/**
 * The camera's tilt (from straight down) for a disaster that comes from the sky: low enough that the sky shows above
 * what it hits (owner, 2026-12-21: keep the sky in view while it happens).
 */
export const SKY_PHI = 1.38;

export class Meteor extends Disaster {
  readonly kind = 'meteor';
  readonly target: number;
  readonly at: P3;
  readonly from: P3;
  private landed = false;
  constructor(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1) {
    super(run, random);
    // It goes for a piece in the open (exposed). Aimed at one wholly in a tunnel, it lands on the hill over it.
    const pool = exposed(run, broken);
    this.target = choose(pool, random, aim, breakable(run, broken));
    const m = this.target >= 0 ? openMiddleOf(run, this.target) : null;
    this.at = !m ? { x: run.end.x, y: 0, z: run.end.z } : openPointsOf(run, this.target).length ? m : { x: m.x, y: groundAt(run, m.x, m.z), z: m.z };
    const a = random() * 2 * Math.PI;
    this.from = { x: this.at.x + Math.cos(a) * METEOR.slant, y: this.at.y + METEOR.high, z: this.at.z + Math.sin(a) * METEOR.slant };
    this.events.push({ type: 'fall', ...this.from });
  }
  get focus(): P3 | null { return this.done ? null : this.at; }
  get shot() { return { radius: 36, phi: SKY_PHI, toward: this.from }; }
  /** Where the rock is now (it speeds up as it falls). */
  get rock(): P3 {
    const k = Math.min(1, this.t / METEOR.fall), e = k * (0.4 + 0.6 * k);
    return { x: this.from.x + (this.at.x - this.from.x) * e, y: this.from.y + (this.at.y - this.from.y) * e, z: this.from.z + (this.at.z - this.from.z) * e };
  }
  step(sim: Sim, dt: number) {
    this.t += dt;
    if (!this.landed && this.t >= METEOR.fall) {
      this.landed = true;
      const M = METEOR, c = this.at, hit = new Set<number>();
      if (this.target >= 0) {
        // On the hill over a tunnel it hits only what is in the open within its blast (a crater on the hill, the tunnel whole).
        if (openPointsOf(this.run, this.target).length) { hit.add(this.target); hit.add(this.target - 1); hit.add(this.target + 1); }
        for (const i of breakable(this.run)) if (openPointsOf(this.run, i).some(q => Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z) < M.blast)) hit.add(i);
      }
      // The crater: real ground marbles can roll into (not over a tunnel, whose roof it could break through).
      const bore = this.run.ids.some((_, i) => !openPointsOf(this.run, i).length || openPointsOf(this.run, i).length < pointsOf(this.run, i).length);
      if (!bore && openPointsOf(this.run, Math.max(0, this.target)).length) {
        const ground = cutCrater(sim.terrain, c.x, c.z, M.crater, M.deep, M.rim);
        sim.setTerrain(ground);
        this.events.push({ type: 'ground', ground });
      }
      this.events.push({ type: 'impact', ...c, r: M.blast });
      this.breakNow(sim, [...hit].filter(i => i < this.run.placements.length && openPointsOf(this.run, i).length > 0));   // the target may be the last piece
      const k = Math.sqrt(sim.g / G0);
      for (const m of sim.marbles) {
        if (m.home) continue;
        const p = m.body.translation(), dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z, d = Math.hypot(dx, dy, dz);
        if (d > M.push * 1.0 || d < 1e-3 || sheltered(this.run, p)) continue;
        const s = M.shove * k * (1 - d / M.push) * m.body.mass(), h = Math.hypot(dx, dz) || 1;
        m.body.applyImpulse({ x: (dx / h) * s * 0.8, y: s * 0.6, z: (dz / h) * s * 0.8 }, true);
      }
    }
    if (this.t >= METEOR.fall + METEOR.after) this.done = true;
  }
}

/**
 * Lightning: the sky darkens, thunder rolls in the distance with a flicker in the clouds, and after LIGHTNING.wait seconds a bolt strikes one of the three highest pieces (by their
 * highest point) and shatters it. Marbles near the strike are jolted (a small impulse, up and away).
 */
/**
 * Lightning (owner, 2026-12-22: a rolling storm): the sky darkens and the rain comes, then three to five strikes walk
 * across the run from the target, `every` seconds apart, each `walk` further on in roughly one direction. The first hits
 * the target; each later one hits the highest piece in the open near where it lands, or about half the time the ground
 * (a tree there may catch fire, drawn). A strike jolts marbles near it, and every marble on the piece it hits hops (the
 * charge runs along it). Bolts far off in the distance flash too, their thunder late by the distance (drawn and heard only).
 */
export const LIGHTNING = { wait: 2.4, far: 0.5, jolt: 4, reach: 3, hop: 2.2, strikes: 3, more: 3, every: 0.9, spread: 0.7, walk: 4, step: 8, near: 5, distant: 3, away: 120, wide: 180, tail: 1.8 };

export interface Strike { t: number; at: P3; piece: number; far: boolean; done?: boolean }

export class Lightning extends Disaster {
  readonly kind = 'lightning';
  readonly target: number;
  readonly at: P3;
  /** Every strike, in time order, near and far. */
  readonly strikes: Strike[] = [];
  readonly secs: number;
  private far = false;
  constructor(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1) {
    super(run, random);
    const L = LIGHTNING, top = (i: number) => openPointsOf(run, i).reduce((a, q) => (q.y > a.y ? q : a));
    const all = exposed(run, broken), pool = [...all].sort((a, b) => top(b).y - top(a).y).slice(0, 3);
    this.target = choose(pool, random, aim, all);
    this.at = this.target >= 0 ? top(this.target) : { x: run.end.x, y: 0, z: run.end.z };
    // The storm walks on from the target, wandering a little.
    const n = L.strikes + Math.floor(random() * L.more), used = new Set([this.target]);
    let t = L.wait, heading = random() * 2 * Math.PI, x = this.at.x, z = this.at.z;
    this.strikes.push({ t, at: this.at, piece: this.target, far: false });
    for (let k = 1; k < n; k++) {
      heading += (random() - 0.5) * 1.0;
      const d = L.walk + random() * L.step;
      x += Math.cos(heading) * d; z += Math.sin(heading) * d; t += L.every + random() * L.spread;
      const near = all.filter(i => !used.has(i) && Math.hypot(top(i).x - x, top(i).z - z) < L.near).sort((a, b) => top(b).y - top(a).y);
      if (near.length && random() < 0.5) { used.add(near[0]); this.strikes.push({ t, at: top(near[0]), piece: near[0], far: false }); }
      else this.strikes.push({ t, at: { x, y: groundAt(run, x, z), z }, piece: -1, far: false });
    }
    const last = t;
    // Far bolts, never within 0.6 s of a near one (one bolt is drawn at a time).
    for (let k = 0; k < L.distant; k++) {
      const tf = 0.8 + random() * (last - 0.4), a = random() * 2 * Math.PI, r = L.away + random() * L.wide;
      if (this.strikes.some(q => Math.abs(q.t - tf) < 0.6)) continue;
      const fx = this.at.x + Math.cos(a) * r, fz = this.at.z + Math.sin(a) * r;
      this.strikes.push({ t: tf, at: { x: fx, y: groundAt(run, fx, fz), z: fz }, piece: -1, far: true });
    }
    this.strikes.sort((a, b) => a.t - b.t);
    this.secs = last + L.tail;
    this.events.push({ type: 'dark', secs: this.secs }, { type: 'rain', secs: this.secs });
  }
  get focus(): P3 | null { return this.done ? null : this.at; }
  get shot() { return { radius: 34, phi: SKY_PHI }; }
  step(sim: Sim, dt: number) {
    this.t += dt;
    const L = LIGHTNING;
    if (!this.far && this.t >= L.far) { this.far = true; this.events.push({ type: 'far' }); }
    for (const st of this.strikes) {
      if (st.done || this.t < st.t) continue;
      st.done = true;
      this.events.push({ type: 'strike', ...st.at, piece: st.piece, far: st.far });
      if (st.far) continue;
      if (st.piece >= 0) this.breakNow(sim, [st.piece]);
      const c = st.at, k = Math.sqrt(sim.g / G0);
      for (const m of sim.marbles) {
        if (m.home) continue;
        const p = m.body.translation(), d = Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z);
        if (sheltered(this.run, p)) continue;
        // Marbles on the piece it hit hop as the charge runs along it.
        if (st.piece >= 0 && m.at >= 0 && sim.pieceOf(m.at) === st.piece && d >= L.reach) { m.body.applyImpulse({ x: 0, y: L.hop * k * m.body.mass(), z: 0 }, true); continue; }
        if (d > L.reach) continue;
        const s = L.jolt * k * (1 - d / L.reach) * m.body.mass(), h = Math.hypot(p.x - c.x, p.z - c.z) || 1;
        m.body.applyImpulse({ x: ((p.x - c.x) / h) * s * 0.5, y: s, z: ((p.z - c.z) / h) * s * 0.5 }, true);
      }
    }
    if (this.t >= this.secs) this.done = true;
  }
}

/**
 * Earthquake: the ground shakes for QUAKE.secs. The track is fixed to the ground, so seen from the ground the shaking is a
 * sideways push on everything loose: each marble's velocity is nudged by minus the ground's acceleration every step (a
 * force, as gravity is). The ground sways back and forth at `hz` along a direction that turns slowly, swelling in and
 * dying away. About a third of the pieces (at least one) collapse, in `waves` during the shake.
 */
export const QUAKE = { secs: 4, hz: 3, strength: 0.28, share: 1 / 5, waves: [1, 2, 3] };
/**
 * Aftershocks (owner, 2026-12-22): one or two, `gap` (plus up to `spread`) after the quake and after each other, `secs`
 * long at `k` of its strength. Each may bring down one piece left beside a gap (`chance`), `lean` seconds after it starts
 * (the drawing wobbles it first). A piece is said to `wobble` for this long before any wave of the quake brings it down.
 */
export const AFTERSHOCK = { gap: 2, spread: 1.5, secs: 1.4, k: 0.5, chance: 0.75, lean: 0.8, wobble: 0.8 };
/**
 * The earthquake's fault line: a zigzag of `points` corners `length` long through one target piece, each corner nudged
 * up to `wiggle` sideways. It races across at `crack` seconds and opens at `open`, `width` across and `depth` deep,
 * kept `fromStart` from the start and `fromEnd` from the finish. At most `most` cracks stand at once (till Rebuild).
 */
export const FAULT = { points: 6, length: 34, wiggle: 3, crack: 1, open: 1.5, width: 5, depth: 6, fromStart: 14, fromEnd: 6, most: 3 };

const CRACKS = new WeakMap<Terrain, number>();
/** How many fault lines have been cut into this ground (0 for a map's own). */
export function cracksIn(ground: Terrain): number { return CRACKS.get(ground) ?? 0; }

/** Is (x, z) within `reach` of the polyline? */
function nearLine(pts: { x: number; z: number }[], x: number, z: number, reach: number): boolean {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz;
    const t = L ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L)) : 0;
    if ((a.x + t * dx - x) ** 2 + (a.z + t * dz - z) ** 2 < reach * reach) return true;
  }
  return false;
}

export class Earthquake extends Disaster {
  readonly kind = 'earthquake';
  readonly doomed: number[][];
  private wave = 0;
  private heading: number;
  /** The aftershocks: when each starts (s), and the piece it brings down once chosen (-1 none, -2 not chosen yet). */
  readonly after: { at: number; piece: number }[] = [];
  /** Pieces about to come down and when (for the drawing's wobble). */
  get leaning(): { piece: number; at: number }[] {
    const out: { piece: number; at: number }[] = [];
    this.doomed.forEach((w, k) => { for (const p of w) out.push({ piece: p, at: QUAKE.waves[k] }); });
    for (const a of this.after) if (a.piece >= 0) out.push({ piece: a.piece, at: a.at + AFTERSHOCK.lean });
    return out;
  }
  private rnd: () => number;
  constructor(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1) {
    super(run, random);
    this.rnd = random;
    // A piece wholly in a tunnel lies in the rock: the shaking does not bring it down (a crack through it does, below).
    const pool = exposed(run, broken);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    if (pool.includes(aim)) pool.unshift(...pool.splice(pool.indexOf(aim), 1));      // the aimed piece goes in the first wave
    const take = pool.slice(0, pool.length ? Math.max(1, Math.round(pool.length * QUAKE.share)) : 0);
    this.doomed = QUAKE.waves.map((_, w) => take.filter((_, k) => k % QUAKE.waves.length === w));
    this.heading = random() * Math.PI;
    this.fault = this.plan(random, broken, aim);
    this.events.push({ type: 'quake', secs: QUAKE.secs });
    const A = AFTERSHOCK, n = 1 + (random() < 0.5 ? 1 : 0);
    let t = QUAKE.secs;
    for (let k = 0; k < n; k++) { t += A.gap + random() * A.spread; this.after.push({ at: t, piece: -2 }); t += A.secs; }
  }
  get focus(): P3 | null {
    const f = this.fault;
    if (!f || this.done) return null;
    const m = f[Math.floor(f.length / 2)];
    return { x: m.x, y: groundAt(this.run, m.x, m.z), z: m.z };
  }
  get shot() { return { radius: 42, phi: 0.95 }; }
  /** The fault line, or null if none fits (no clear heading of eight, or too many cracks already). */
  readonly fault: { x: number; z: number }[] | null;
  private cracked = 0;
  private plan(random: () => number, broken?: ReadonlySet<number>, aim = -1): { x: number; z: number }[] | null {
    const pool = breakable(this.run, broken);
    if (!pool.length) return null;
    const start = pointsOf(this.run, 0)[0], end = this.run.end, F = FAULT;
    const ok = (p: { x: number; z: number }) => Math.hypot(p.x - start.x, p.z - start.z) > F.fromStart && Math.hypot(p.x - end.x, p.z - end.z) > F.fromEnd + F.width / 2;
    const far = pool.filter(p => ok(middleOf(this.run, p)));
    if (!far.length) return null;
    const mid = middleOf(this.run, choose(far, random, aim)), a0 = random() * Math.PI;
    // Try eight headings; trim each line's ends back while they come too near the start or the finish, and keep the longest.
    let best: { x: number; z: number }[] | null = null;
    for (let k = 0; k < 8; k++) {
      const a = a0 + (k * Math.PI) / 8, ux = Math.cos(a), uz = Math.sin(a), pts: { x: number; z: number }[] = [];
      for (let i = 0; i < F.points; i++) {
        const s = (i / (F.points - 1) - 0.5) * F.length, w = i === 0 || i === F.points - 1 ? 0 : (random() * 2 - 1) * F.wiggle;
        pts.push({ x: mid.x + ux * s - uz * w, z: mid.z + uz * s + ux * w });
      }
      const m = Math.floor(F.points / 2);
      pts[m] = { x: mid.x, z: mid.z };
      let lo = 0, hi = pts.length - 1;
      while (lo < m && !pts.slice(lo, m).every(ok)) lo++;
      while (hi > m && !pts.slice(m + 1, hi + 1).every(ok)) hi--;
      const kept = pts.slice(lo, hi + 1);
      if (kept.length >= 3 && (!best || kept.length > best.length)) best = kept;
    }
    return best;
  }
  /** How hard the ground is shaking now, 0 to 1 (the aftershocks weaker). */
  get level() {
    const t = this.t, T = QUAKE.secs, A = AFTERSHOCK;
    let lv = t >= T ? 0 : Math.min(1, t / 0.5) * Math.min(1, (T - t) / 1);
    for (const a of this.after) { const u = t - a.at; if (u > 0 && u < A.secs) lv = Math.max(lv, A.k * Math.min(1, u / 0.25) * Math.min(1, (A.secs - u) / 0.6)); }
    return lv;
  }
  /** When it is over: after the last aftershock. */
  get end() { const a = this.after[this.after.length - 1]; return a ? a.at + AFTERSHOCK.secs + 0.3 : QUAKE.secs + 0.5; }
  step(sim: Sim, dt: number) {
    this.t += dt;
    // Aftershocks: each rumbles, and may bring down one piece left standing beside a gap (it wobbles first).
    for (const a of this.after) {
      if (a.piece === -2 && this.t >= a.at) {
        this.events.push({ type: 'quake', secs: AFTERSHOCK.secs });
        const pool = exposed(this.run, sim.broken).filter(i => sim.broken.has(i - 1) || sim.broken.has(i + 1));
        a.piece = pool.length && this.rnd() < AFTERSHOCK.chance ? pool[Math.floor(this.rnd() * pool.length)] : -1;
      }
      if (a.piece >= 0 && this.t >= a.at + AFTERSHOCK.lean && !sim.broken.has(a.piece)) this.breakNow(sim, [a.piece]);
    }
    while (this.wave < this.doomed.length && this.t >= QUAKE.waves[this.wave]) this.breakNow(sim, this.doomed[this.wave++]);
    const f = this.fault, F = FAULT;
    // A ground already cut carries how many cracks it has (cracksIn); past FAULT.most the quake only shakes.
    if (f && this.cracked === 0 && this.t >= F.crack) { this.cracked = cracksIn(sim.terrain) < F.most ? 1 : 3; if (this.cracked === 1) this.events.push({ type: 'crack', points: f }); }
    if (f && this.cracked === 1 && this.t >= F.open) {
      this.cracked = 2;
      const ground = cutTrench(sim.terrain, f, F.width, F.depth);
      CRACKS.set(ground, cracksIn(sim.terrain) + 1);
      sim.setTerrain(ground);
      this.events.push({ type: 'open', points: f, ground, width: F.width });
      // Everything standing over the crack falls in.
      const over = breakable(this.run, sim.broken).filter(p => pointsOf(this.run, p).some(q => nearLine(f, q.x, q.z, F.width / 2 + R)));
      if (over.length) this.breakNow(sim, over);
    }
    const lv = this.level;
    if (lv > 0) {
      // The ground's acceleration: a sway along a slowly turning heading, plus a little across it.
      const w = 2 * Math.PI * QUAKE.hz, a = QUAKE.strength * sim.g * lv, h = this.heading + 0.6 * this.t;
      const along = a * Math.sin(w * this.t), across = 0.4 * a * Math.sin(1.7 * w * this.t + 1);
      const ax = along * Math.cos(h) - across * Math.sin(h), az = along * Math.sin(h) + across * Math.cos(h);
      for (const m of sim.marbles) {
        if (m.home) continue;
        const v = m.body.linvel();
        m.body.setLinvel({ x: v.x - ax * dt, y: v.y, z: v.z - az * dt }, true);
      }
    }
    if (this.t >= this.end) this.done = true;
  }
}

/**
 * Tornado: a funnel crosses the board in a straight line in TORNADO_STORM.secs, on a path through the target's middle, at
 * the halfway point. Every piece with a point within `core` of its axis (across the ground) when it passes breaks. Marbles
 * within `reach` are dragged toward the moving air: round the axis, in toward it, and up, strongest at the core. The air's
 * pull is a drag toward the air's velocity, as in the air lift; the updraft is set so that at the core it beats gravity on
 * every world, so marbles are lifted, swung round and flung out.
 */
export const TORNADO_STORM = { secs: 8, core: 2.2, reach: 7, swirl: 10, inflow: 2.5, top: 30 };
/**
 * Round 6 (owner, 2026-12-22): rain falls from the start for `rain` seconds and hail from `hailAt` for `hail` (both ahead
 * of the funnel); marbles high in the funnel are flung out at up to `fling` m/s, so they come down far off; and the target
 * piece is carried whole and set down upright `away` (plus up to `more`) off to one side of the path (`drop` below).
 */
export const TORNADO_MORE = { rain: 5, hailAt: 1, hail: 2.5, fling: 9, away: 14, more: 8 };

export class TornadoStorm extends Disaster {
  readonly kind = 'tornado';
  readonly target: number;
  readonly mid: P3;
  readonly dir: { x: number; z: number };
  readonly speed: number;
  /** Where the target piece is set down, whole and upright (turned by `yaw`): on land, off to a side of the path. Null: it falls as the others do. */
  readonly drop: { piece: number; x: number; z: number; yaw: number } | null = null;
  private points = new Map<number, P3[]>();
  private hailed = false;
  constructor(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1) {
    super(run, random);
    const pool = exposed(run, broken);
    this.target = choose(pool, random, aim);
    this.mid = this.target >= 0 ? openMiddleOf(run, this.target) : { x: run.end.x, y: 0, z: run.end.z };
    const a = random() * 2 * Math.PI;
    this.dir = { x: Math.cos(a), z: Math.sin(a) };
    let far = 10;
    for (const i of pool) { const pts = openPointsOf(run, i); this.points.set(i, pts); for (const q of pts) far = Math.max(far, Math.hypot(q.x - this.mid.x, q.z - this.mid.z)); }
    this.speed = (2 * (far + TORNADO_STORM.reach)) / TORNADO_STORM.secs;
    this.events.push({ type: 'funnel', secs: TORNADO_STORM.secs }, { type: 'rain', secs: TORNADO_MORE.rain });
    // Somewhere to set the target down: a few tries off either side, ahead of where it stood; never in the water, nor on the run.
    const M = TORNADO_MORE, side = random() < 0.5 ? -1 : 1, yaw = (random() - 0.5) * 2.4;
    for (let k = 0; k < 6 && this.target >= 0 && !this.drop; k++) {
      const s = (k % 2 ? -side : side), r = M.away + random() * M.more, ahead = 4 + random() * 8;
      const x = this.mid.x - this.dir.z * s * r + this.dir.x * ahead, z = this.mid.z + this.dir.x * s * r + this.dir.z * ahead;
      if (groundAt(run, x, z) <= run.terrain.water + 0.3) continue;
      if ([...this.points.values()].some(pts => pts.some(q => Math.hypot(q.x - x, q.z - z) < 4))) continue;
      this.drop = { piece: this.target, x, z, yaw };
    }
  }
  /** Where the funnel touches the ground now. */
  get base(): P3 {
    const s = (this.t - TORNADO_STORM.secs / 2) * this.speed, x = this.mid.x + this.dir.x * s, z = this.mid.z + this.dir.z * s;
    return { x, y: groundAt(this.run, x, z), z };
  }
  /** How strong it is now, 0 to 1: it forms, crosses, and lifts away. */
  get level() { const t = this.t, T = TORNADO_STORM.secs; return t >= T ? 0 : Math.min(1, t / 0.8, (T - t) / 0.8); }
  /** The camera watches the place it is heading for, leaning toward the funnel by at most 10 (not chasing it off to nowhere). */
  get focus(): P3 | null {
    if (this.done) return null;
    const b = this.base, dx = b.x - this.mid.x, dz = b.z - this.mid.z, k = Math.min(0.5, 10 / Math.max(1e-6, Math.hypot(dx, dz)));
    return { x: this.mid.x + dx * k, y: this.mid.y + 7, z: this.mid.z + dz * k };   // raised, to take in the funnel's top
  }
  /** Seen across its path, a little from ahead, so it comes in from the side of the picture and crosses it. */
  get shot() {
    const m = this.mid, d = this.dir;
    return { radius: 52, phi: 1.4, toward: { x: m.x + (-d.z - d.x * 0.6) * 10, y: m.y, z: m.z + (d.x - d.z * 0.6) * 10 } };
  }
  step(sim: Sim, dt: number) {
    this.t += dt;
    const S = TORNADO_STORM, b = this.base, lv = this.level;
    if (!this.hailed && this.t >= TORNADO_MORE.hailAt) { this.hailed = true; this.events.push({ type: 'hail', secs: TORNADO_MORE.hail }); }
    if (lv > 0.3) {
      const hit: number[] = [];
      for (const [i, pts] of this.points) if (!sim.broken.has(i) && pts.some(q => Math.hypot(q.x - b.x, q.z - b.z) < S.core)) hit.push(i);
      if (hit.length) this.breakNow(sim, hit);
    }
    if (lv > 0) {
      const k = 2.5 * sim.scale, up = (1.5 * sim.g) / k;
      for (const m of sim.marbles) {
        if (m.home) continue;
        const p = m.body.translation(), dx = p.x - b.x, dz = p.z - b.z, r = Math.hypot(dx, dz);
        if (r > S.reach || p.y > b.y + S.top || sheltered(this.run, p)) continue;
        const fall = lv * (r < S.core ? 1 : 1 - (r - S.core) / (S.reach - S.core)), ux = r > 1e-3 ? dx / r : 0, uz = r > 1e-3 ? dz / r : 0;
        const swirl = S.swirl * (r < S.core ? r / S.core : S.core / r);
        // High up, the swirl throws it out: it leaves the funnel fast and comes down far off.
        const high = Math.max(0, Math.min(1, (p.y - b.y) / S.top * 1.6 - 0.4)), out = TORNADO_MORE.fling * high - S.inflow * (1 - high);
        const ax = -uz * swirl + ux * out + this.dir.x * this.speed, az = ux * swirl + uz * out + this.dir.z * this.speed, ay = up * (r < S.core ? 1 : 0.4) * (1 - 0.6 * high);
        const v = m.body.linvel(), f = 1 - Math.exp(-k * fall * dt);
        m.body.setLinvel({ x: v.x + (ax - v.x) * f, y: v.y + (ay - v.y) * f, z: v.z + (az - v.z) * f }, true);
      }
    }
    if (this.t >= S.secs + 0.5) this.done = true;
  }
}

/**
 * Flood: water rises over `rise` seconds to a line just above one of the three lowest pieces, holds, and drains. Each piece
 * whose lowest point the water reaches washes out as it does. Marbles under the surface feel buoyancy a little stronger
 * than their weight (real glass sinks; the owner chose floating), drag toward the water's current, and bob on the surface.
 */
export const FLOOD = { rise: 3, hold: 4, drain: 3, over: 0.6, float: 1.25, current: 1.5, drag: 2.5 };

export class Flood extends Disaster {
  readonly kind = 'flood';
  readonly target: number;
  /** The water's surface when it is highest (a height, not a depth), and the ground it rises from (under the target). */
  readonly line: number;
  readonly ground: number;
  readonly flow: { x: number; z: number };
  readonly centre: P3;
  readonly extent: number;
  private lows = new Map<number, number>();
  constructor(run: Run, random: () => number, broken?: ReadonlySet<number>) {
    super(run, random);
    const pool = breakable(run, broken);
    for (const i of pool) this.lows.set(i, Math.min(...pointsOf(run, i).map(q => q.y)));
    const low3 = [...pool].sort((a, b) => this.lows.get(a)! - this.lows.get(b)!).slice(0, 3);
    this.target = low3.length ? low3[Math.floor(random() * low3.length)] : -1;
    const at = this.target >= 0 ? pointsOf(run, this.target).reduce((a, q) => (q.y < a.y ? q : a)) : { x: run.end.x, y: 0, z: run.end.z };
    // Under a target in a tunnel the water rises from the tunnel's floor, not the hilltop (so it does not drown the hill).
    const tn = run.terrain.grid ? tunnelsOf(run) : null;
    this.ground = tn ? tn.floorAt(run.terrain, at.x, at.y, at.z) : groundAt(run, at.x, at.z);
    this.line = Math.max(this.ground + 1, this.target >= 0 ? this.lows.get(this.target)! + FLOOD.over : this.ground + 1);
    const a = random() * 2 * Math.PI;
    this.flow = { x: Math.cos(a), z: Math.sin(a) };
    const all = run.placements.flatMap((_, i) => pointsOf(run, i));
    this.centre = all.reduce((c, q) => ({ x: c.x + q.x / all.length, y: 0, z: c.z + q.z / all.length }), { x: 0, y: 0, z: 0 });
    this.extent = Math.max(15, ...all.map(q => Math.hypot(q.x - this.centre.x, q.z - this.centre.z))) + 12;
    this.events.push({ type: 'flood', secs: FLOOD.rise + FLOOD.hold + FLOOD.drain });
  }
  /** The height of the water's surface now. */
  get surface() { return this.ground + (this.line - this.ground) * this.rise; }
  /** How far the water has risen, 0 to 1. */
  get rise() {
    const F = FLOOD, t = this.t, ease = (x: number) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
    return (t < F.rise ? ease(t / F.rise) : t < F.rise + F.hold ? 1 : 1 - ease((t - F.rise - F.hold) / F.drain));
  }
  step(sim: Sim, dt: number) {
    this.t += dt;
    const F = FLOOD, level = this.surface;
    if (this.t <= F.rise + F.hold) {
      const hit: number[] = [];
      for (const [i, low] of this.lows) if (!sim.broken.has(i) && low < level) hit.push(i);
      if (hit.length) this.breakNow(sim, hit);
    }
    // The flood raises the physics' water line (Sim.water): sim.ts floats every marble below it (lift and drag, the same
    // shape as FLOOD's numbers) and counts it out of the race. The flood adds its current on top.
    sim.water = this.rise > 0 ? Math.max(sim.terrain.water, level) : sim.terrain.water;
    if (this.rise > 0) {
      const k = F.drag * sim.scale, f = 1 - Math.exp(-k * dt);
      for (const m of sim.marbles) {
        if (m.home) continue;
        const p = m.body.translation(), wet = Math.min(1, Math.max(0, (level - p.y) / (2 * MR) + 0.5));
        if (wet <= 0) continue;
        // Drag toward the current (the lift is the sim's).
        const v = m.body.linvel(), cx = this.flow.x * F.current, cz = this.flow.z * F.current;
        m.body.setLinvel({ x: v.x + (cx - v.x) * f * wet, y: v.y, z: v.z + (cz - v.z) * f * wet }, true);
      }
    }
    if (this.t >= F.rise + F.hold + F.drain) { this.done = true; sim.water = sim.terrain.water; }
  }
  dispose(sim: Sim) { sim.water = sim.terrain.water; }
}

/**
 * Hailstorm: for HAIL.secs, hailstones fall over the run as real balls in the physics, bigger than a marble (so none fits
 * a slot, drain or feeder), and knock marbles about. Each melts away `melt` seconds after it first hits anything, so none
 * can clog a mechanism. They are not marbles: they never finish, count, or set off a mechanism.
 */
export const HAIL = { secs: 12, rate: 16, most: 60, r: 0.3, big: 0.45, above: 14, fall: 14, melt: 2.5 };
/**
 * It builds up (owner, 2026-12-22): the hail falls `from` times as thick and small at first, `to` times as thick and up to
 * `grow` times bigger by the end. Then `count` large stones (radius `r` plus up to `more`), `every` seconds apart from
 * `at`, each come down on a piece (the aimed one first) and bring it down: a bit of damage each, not one giant.
 */
export const HAIL_END = { from: 0.6, to: 1.4, grow: 1.5, count: 5, at: 9, every: 0.6, r: 0.75, more: 0.25 };

export interface Hailstone { body: RAPIER_NS.RigidBody; r: number; age: number; hit: number; vy: number; target?: number }

export class Hail extends Disaster {
  readonly kind = 'hail';
  get shot() { return { radius: 32, phi: SKY_PHI }; }
  stones: Hailstone[] = [];
  private spots: P3[];
  private top: number;
  private due = 0;
  /** The large stones at the end: when each falls, and the piece it comes down on. */
  readonly finale: { at: number; piece: number; dropped: boolean }[] = [];
  constructor(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1) {
    super(run, random);
    const pool = exposed(run, broken).filter(i => i > 0);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    if (pool.includes(aim)) pool.unshift(...pool.splice(pool.indexOf(aim), 1));
    pool.slice(0, HAIL_END.count).forEach((piece, k) => this.finale.push({ at: HAIL_END.at + k * HAIL_END.every, piece, dropped: false }));
    this.spots = exposed(run, broken).flatMap(i => openPointsOf(run, i));
    if (!this.spots.length) this.spots = pointsOf(run, 0);
    this.top = Math.max(...this.spots.map(q => q.y)) + HAIL.above;
    this.events.push({ type: 'dark', secs: HAIL.secs + 1.5 }, { type: 'hail', secs: HAIL.secs });
  }
  step(sim: Sim, dt: number) {
    this.t += dt;
    const R = sim.RAPIER;
    const E = HAIL_END, k = Math.min(1, this.t / HAIL.secs);
    if (this.t < HAIL.secs) {
      this.due += HAIL.rate * (E.from + (E.to - E.from) * k) * dt;
      while (this.due >= 1) {
        this.due -= 1;
        if (this.stones.length >= HAIL.most) continue;
        const s = this.spots[Math.floor(this.random() * this.spots.length)], r = (HAIL.r + (HAIL.big - HAIL.r) * this.random() ** 2) * (1 + (E.grow - 1) * k * k), vy = -HAIL.fall * sim.scale;
        // Wind-driven: they come in on a slant, all from the same side.
        const body = sim.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(s.x - 4 + (this.random() - 0.5) * 1.5, this.top + this.random() * 4, s.z + (this.random() - 0.5) * 1.5)
          .setLinvel(4 * sim.scale + (this.random() - 0.5) * 2, vy, (this.random() - 0.5) * 2).setAngvel({ x: this.random() * 6, y: 0, z: this.random() * 6 }).setCcdEnabled(true));
        sim.world.createCollider(R.ColliderDesc.ball(r).setDensity(0.9).setRestitution(0.45).setFriction(0.3), body);
        this.stones.push({ body, r, age: 0, hit: -1, vy });
      }
    }
    // The large stones: each dropped straight over its piece.
    for (const f of this.finale) {
      if (f.dropped || this.t < f.at) continue;
      f.dropped = true;
      if (sim.broken.has(f.piece)) continue;
      const q = openMiddleOf(this.run, f.piece), r = E.r + E.more * this.random(), vy = -HAIL.fall * 1.3 * sim.scale;
      const body = sim.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(q.x, q.y + HAIL.above + 2, q.z).setLinvel(0, vy, 0)
        .setAngvel({ x: this.random() * 4, y: 0, z: this.random() * 4 }).setCcdEnabled(true));
      sim.world.createCollider(R.ColliderDesc.ball(r).setDensity(0.9).setRestitution(0.3).setFriction(0.3), body);
      this.stones.push({ body, r, age: 0, hit: -1, vy, target: f.piece });
    }
    this.stones = this.stones.filter(h => {
      h.age += dt;
      const v = h.body.linvel();
      // A sudden change in its fall is a hit: the melting clock starts. A large one brings down the piece it was aimed at.
      if (h.hit < 0 && v.y - h.vy > 2.5) {
        h.hit = h.age; const p = h.body.translation();
        const big = h.target !== undefined;
        this.events.push({ type: 'hailstone', strength: big ? 1 : Math.min(1, (v.y - h.vy) / 12), x: p.x, y: p.y, z: p.z, big });
        if (big && !sim.broken.has(h.target!) && pointsOf(this.run, h.target!).some(q => Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < h.r + 2.5)) this.breakNow(sim, [h.target!]);
      }
      h.vy = v.y;
      const p = h.body.translation();
      if ((h.hit >= 0 && h.age - h.hit > HAIL.melt) || h.age > 12 || p.y < -5) { sim.world.removeRigidBody(h.body); return false; }
      return true;
    });
    if (this.t >= HAIL.secs && !this.stones.length && this.finale.every(f => f.dropped)) this.done = true;
  }
  dispose(sim: Sim) { for (const h of this.stones) sim.world.removeRigidBody(h.body); this.stones = []; }
}

/** Starts a disaster on a run laid in a sim. Pieces in `broken` (already down) are not aimed at. */
/**
 * Beavers: a few round beavers waddle in from far off, each to a piece it can reach (a support post's foot, or a part of
 * the track near the ground), gnaw it in `bites` bites a second apart, and the piece comes down (and what it held up,
 * by the toppling rule). Each then goes on to another piece, until `eat` pieces (or half of what stands) are eaten, and
 * waddles off. Drawn only, but a marble rolling on the ground next to one gets its tail slapped and pops up.
 */
export const BEAVERS = { most: 8, eat: 8, speed: 2.6, bite: 1, bites: 3, from: 24, start: 0.5, leave: 14, slap: 3.5, near: 1.6, secs: 30 };
/**
 * Round 6 (owner, 2026-12-22). A baby follows the first beaver about, `behind` back, and eats nothing. Now and then
 * (`chance`) the first beaver fells a tree instead of its first piece: only a tree tall enough to reach a piece
 * (its height at least `reach` times the distance) and no nearer than `close`. It takes `bites` bites and falls toward
 * that piece, bringing down whatever stands within `width` of where it lies.
 */
export const BEAVER_TREE = { behind: 1.1, chance: 0.25, reach: 1.15, close: 2.5, bites: 5, width: 1.2 };
/** A tree the game shows (scenery is drawing only, so the game hands the beavers its trees: Beavers.setTrees). */
export interface StandingTree { id: number; x: number; z: number; h: number }

export interface Beaver {
  x: number; y: number; z: number; heading: number; state: 'wait' | 'walk' | 'chew' | 'leave' | 'gone'; job: number; to: { x: number; z: number }; t: number; bites: number;
  /** The baby: follows the first beaver, smaller, and eats nothing. */
  baby?: boolean;
  /** A tree it is felling instead of a piece: which, and where it will lie (from its foot, `h` long toward the piece). */
  tree?: { id: number; x: number; z: number; h: number; dx: number; dz: number };
}

export class Beavers extends Disaster {
  readonly kind = 'beavers';
  readonly beavers: Beaver[] = [];
  /** The pieces still to be eaten, each with the spot a beaver gnaws it from. */
  private jobs: { piece: number; x: number; z: number }[] = [];
  private eaten = 0;
  private readonly cap: number;
  private readonly middle: P3;
  private slapped = new Map<unknown, number>();
  private brokenAtStart?: ReadonlySet<number>;
  constructor(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1) {
    super(run, random);
    this.brokenAtStart = broken;
    const pool = exposed(run, broken), sw = run.swept, B = BEAVERS;
    const spots: { piece: number; x: number; z: number }[] = [];
    for (const p of pool) {
      // A post's foot (where the drawn posts stand), or the lowest part of it if that is within reach of the ground.
      const pl = run.placements[p];
      let best: { x: number; z: number; h: number } | null = null;
      for (let i = pl.from; i < Math.min(pl.to, sw.n); i++) {
        const c = 3 * i, foot = groundAt(run, sw.P[c], sw.P[c + 2]), h = sw.P[c + 1] - (R + WALL) - foot;
        const post = i >= 4 && !sw.tube[i] && i % 12 === 4 && Math.abs(sw.T[c + 1]) <= 0.5 && !sw.roll[i] && h >= 0.3;
        const score = post ? 0 : h;
        if ((post || h < 2.2) && (!best || score < best.h)) best = { x: sw.P[c], z: sw.P[c + 2], h: score };
      }
      if (best) spots.push({ piece: p, x: best.x, z: best.z });
    }
    if (!spots.length && pool.length) { const p = pool[Math.floor(random() * pool.length)], m = middleOf(run, p); spots.push({ piece: p, x: m.x, z: m.z }); }
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
    if (pool.includes(aim) && !spots.some(q => q.piece === aim)) { const m = middleOf(run, aim); spots.push({ piece: aim, x: m.x, z: m.z }); }
    const mine = spots.findIndex(q => q.piece === aim);
    if (mine > 0) spots.unshift(...spots.splice(mine, 1));                          // the first beaver goes for the aimed piece
    this.cap = Math.max(1, Math.min(B.eat, Math.ceil(pool.length / 2)));
    this.jobs = spots;
    const all = pool.flatMap(p => pointsOf(run, p));
    this.middle = all.length ? all.reduce((a, q) => ({ x: a.x + q.x / all.length, y: 0, z: a.z + q.z / all.length }), { x: 0, y: 0, z: 0 }) : { x: run.end.x, y: 0, z: run.end.z };
    const n = Math.min(B.most, this.cap, spots.length);
    for (let i = 0; i < n; i++) {
      const job = this.jobs.shift()!;
      let ax = job.x - this.middle.x, az = job.z - this.middle.z;
      const L = Math.hypot(ax, az);
      if (L < 1) { const a = random() * 2 * Math.PI; ax = Math.cos(a); az = Math.sin(a); } else { ax /= L; az /= L; }
      const x = job.x + ax * B.from, z = job.z + az * B.from;
      this.beavers.push({ x, y: groundAt(run, x, z), z, heading: Math.atan2(-az, -ax), state: 'wait', job: job.piece, to: { x: job.x, z: job.z }, t: -i * B.start, bites: 0 });
    }
    if (!n) { this.done = true; return; }
    const mum = this.beavers[0], h = mum.heading;
    this.beavers.push({ x: mum.x - Math.cos(h) * BEAVER_TREE.behind, y: mum.y, z: mum.z - Math.sin(h) * BEAVER_TREE.behind, heading: h, state: 'wait', job: -1, to: { x: mum.x, z: mum.z }, t: mum.t - 0.3, bites: 0, baby: true });
    this.treeRoll = random();
  }
  private treeRoll = 1;
  /**
   * The trees standing round the run (call once, before the first step). Sometimes the first beaver goes for one of them
   * instead of its piece: a tree that would reach a piece if it fell, the nearest such one to where that beaver comes in.
   */
  setTrees(trees: StandingTree[]) {
    const T = BEAVER_TREE, b = this.beavers.find(o => !o.baby);
    if (!b || b.tree || this.treeRoll >= T.chance) return;
    let best: { tree: StandingTree; piece: number; q: P3; k: number } | null = null;
    for (const tree of trees) {
      for (const p of exposed(this.run, this.brokenAtStart)) for (const q of openPointsOf(this.run, p)) {
        const d = Math.hypot(q.x - tree.x, q.z - tree.z);
        if (d < T.close || tree.h < T.reach * d) continue;
        const k = Math.hypot(tree.x - b.x, tree.z - b.z);
        if (!best || k < best.k) best = { tree, piece: p, q, k };
      }
    }
    if (!best) return;
    const { tree, q } = best, L = Math.hypot(q.x - tree.x, q.z - tree.z);
    b.tree = { id: tree.id, x: tree.x, z: tree.z, h: tree.h, dx: (q.x - tree.x) / L, dz: (q.z - tree.z) / L };
    // It gnaws from the side away from where the tree will fall.
    b.job = best.piece; b.to = { x: tree.x - b.tree.dx * 0.7, z: tree.z - b.tree.dz * 0.7 };
  }
  /** Halfway between where they are heading and where they are, so the beavers walking in are in the picture too. */
  get focus(): P3 | null {
    if (this.done) return null;
    // On the beaver gnawing hardest (owner, 2026-12-25: the camera missed them bringing down a railway); else on those
    // walking in (not ones still waiting off in the woods, nor any leaving); else between them and the run.
    const grown = this.beavers.filter(b => !b.baby), chew = grown.filter(b => b.state === 'chew').sort((a, b) => b.bites - a.bites || b.t - a.t)[0];
    const walk = grown.filter(b => b.state === 'walk'), m = this.middle;
    let x: number, z: number;
    if (chew) { x = chew.to.x; z = chew.to.z; }
    else if (walk.length) { const bx = walk.reduce((a, b) => a + b.x, 0) / walk.length, bz = walk.reduce((a, b) => a + b.z, 0) / walk.length; x = bx * 0.7 + m.x * 0.3; z = bz * 0.7 + m.z * 0.3; }
    else { x = m.x; z = m.z; }
    return { x, y: groundAt(this.run, x, z), z };
  }
  /** From high up: they come out of the woods, and a low camera ends up behind the trees. */
  get shot() { return { radius: 44, phi: 0.72, near: true }; }
  /** Sends a beaver on to the next piece still standing, or away when enough is eaten. */
  private next(b: Beaver, sim: Sim) {
    while (this.jobs.length && sim.broken.has(this.jobs[0].piece)) this.jobs.shift();
    const busy = this.eaten + this.beavers.filter(o => o !== b && !o.baby && (o.state === 'walk' || o.state === 'chew')).length;
    const job = busy < this.cap && this.t < BEAVERS.secs - 8 ? this.jobs.shift() : undefined;
    if (job) { b.job = job.piece; b.to = { x: job.x, z: job.z }; b.state = 'walk'; return; }
    let ax = b.x - this.middle.x, az = b.z - this.middle.z;
    const L = Math.hypot(ax, az) || 1;
    ax /= L; az /= L;
    b.to = { x: b.x + ax * BEAVERS.leave, z: b.z + az * BEAVERS.leave }; b.state = 'leave';
  }
  step(sim: Sim, dt: number) {
    this.t += dt;
    const B = BEAVERS;
    for (const b of this.beavers) {
      b.t += dt;
      if (b.state === 'wait') { if (b.t >= 0) b.state = 'walk'; continue; }
      if (b.state === 'gone') continue;
      if (b.baby) {
        // Trots after its mother, a little behind; sits by her while she gnaws (nodding along), and goes when she goes.
        const mum = this.beavers[0];
        if (mum.state === 'gone') { b.state = 'gone'; continue; }
        const tx = mum.x - Math.cos(mum.heading) * BEAVER_TREE.behind, tz = mum.z - Math.sin(mum.heading) * BEAVER_TREE.behind, dx = tx - b.x, dz = tz - b.z, L = Math.hypot(dx, dz), go = B.speed * 1.3 * dt;
        if (L > 0.15) { b.heading = Math.atan2(dz, dx); const k = Math.min(1, go / L); b.x += dx * k; b.z += dz * k; b.y = groundAt(this.run, b.x, b.z); b.state = mum.state === 'leave' ? 'leave' : 'walk'; }
        else { b.heading = mum.heading; b.state = mum.state === 'chew' ? 'chew' : mum.state; }
        continue;
      }
      if (b.state === 'walk' || b.state === 'leave') {
        if (b.state === 'walk' && !b.tree && sim.broken.has(b.job)) { this.next(b, sim); continue; }
        const dx = b.to.x - b.x, dz = b.to.z - b.z, L = Math.hypot(dx, dz), go = B.speed * dt;
        if (L > 1e-6) b.heading = Math.atan2(dz, dx);
        if (L <= go + 0.9) {
          if (b.state === 'leave') { b.state = 'gone'; continue; }
          b.state = 'chew'; b.t = 0; b.bites = 0; continue;
        }
        b.x += (dx / L) * go; b.z += (dz / L) * go; b.y = groundAt(this.run, b.x, b.z);
        continue;
      }
      // Felling a tree: more bites, then it falls toward the piece and brings down what it lands on.
      if (b.tree) {
        const tr = b.tree;
        if (b.t >= B.bite * (b.bites + 1)) {
          b.bites++;
          this.events.push({ type: 'chomp', x: b.to.x, y: b.y, z: b.to.z });
          if (b.bites >= BEAVER_TREE.bites) {
            this.events.push({ type: 'timber', id: tr.id, x: tr.x, z: tr.z, dx: tr.dx, dz: tr.dz, h: tr.h });
            const line = [{ x: tr.x, z: tr.z }, { x: tr.x + tr.dx * tr.h, z: tr.z + tr.dz * tr.h }];
            const under = exposed(this.run, sim.broken).filter(p => openPointsOf(this.run, p).some(q => q.y - groundAt(this.run, q.x, q.z) < tr.h * 0.6 && nearLine(line, q.x, q.z, BEAVER_TREE.width)));
            if (under.length) { this.eaten += under.length; this.breakNow(sim, under); }
            b.tree = undefined; this.next(b, sim);
          }
        }
        continue;
      }
      // Chewing: a bite a second; the last one brings the piece down.
      if (sim.broken.has(b.job)) { this.next(b, sim); continue; }
      if (b.t >= B.bite * (b.bites + 1)) {
        b.bites++;
        this.events.push({ type: 'chomp', x: b.to.x, y: b.y, z: b.to.z });
        if (b.bites >= B.bites) { this.eaten++; this.breakNow(sim, [b.job]); this.next(b, sim); }
      }
    }
    // Tail slaps: a marble rolling on the ground beside a beaver pops up.
    for (const m of sim.marbles) {
      if (m.home) continue;
      const p = m.body.translation(), g = groundAt(this.run, p.x, p.z);
      if (p.y - g > MR + 0.6 || (this.slapped.get(m) ?? -9) > this.t - 1) continue;
      for (const b of this.beavers) {
        if (b.state === 'gone' || b.state === 'wait' || Math.hypot(p.x - b.x, p.z - b.z) > B.near) continue;
        const s = B.slap * m.body.mass();
        m.body.applyImpulse({ x: Math.cos(b.heading) * s * 0.3, y: s, z: Math.sin(b.heading) * s * 0.3 }, true);
        this.slapped.set(m, this.t); this.events.push({ type: 'slap', x: p.x, y: p.y, z: p.z });
        break;
      }
    }
    if (this.beavers.every(b => b.state === 'gone') || this.t > B.secs + 15) this.done = true;
  }
}

/**
 * Eruption (Mountain and Island only): the ground rumbles and a volcano pushes up out of the valley or the sea beside the
 * run (drawn only; nothing rolls there), then blows. Lava bombs arc from its top onto the run over the next seconds:
 * the first onto the target (or the aimed piece), the rest onto other pieces or the ground near them. Each breaks what
 * has a point within `blast` of where it lands and shoves nearby marbles, like a small meteor. Ash darkens the sky.
 */
export const ERUPTION = { rise: 8, blow: 8.6, first: 9.8, bombs: 7, every: 0.9, flight: 2.4, blast: 2.4, push: 5, shove: 7.5, away: 62, tall: 30, after: 4, ash: 13,
  // The end (owner, 2026-12-25: it appeared out of nowhere and then disappeared): it rises slowly, and `pause` after the last
  // bomb lands the whole top blows off in a huge fireball, throwing `volley` more bombs at once. What is left smokes on until Rebuild.
  pause: 0.8, volley: 3 };

/**
 * Round 6 (owner, 2026-12-22). Where a bomb lands, lava runs downhill from it at `speed` m/s for up to `flow`, following
 * the ground's steepest way down (a pool where it is flat), `width` across; a piece standing low in its way (its track
 * under `low` above the ground) catches fire as the lava reaches it and comes down `burn` seconds later. It glows, then
 * cools to black rock over `cool` seconds (drawn). Lightning flickers in the ash cloud `bolts` times, `every` apart.
 */
export const ERUPTION_MORE = { flow: 14, speed: 1.8, width: 1.4, low: 1.6, burn: 1.5, cool: 18, bolts: 5, every: 1.6 };
/** A lava flow: its path (on the ground, every half meter), and when it started. */
export interface LavaFlow { pts: P3[]; at: number }

export interface LavaBomb { from: P3; to: P3; launch: number; landed: boolean; size: number }

export class Eruption extends Disaster {
  readonly kind = 'eruption';
  readonly target: number;
  /** The volcano's top (where bombs come from) and the ground under it. */
  readonly vent: P3;
  readonly base: number;
  readonly bombs: LavaBomb[] = [];
  readonly flows: LavaFlow[] = [];
  private blown = false;
  /** When its top blows off in the fireball, and whether it has. */
  readonly end: number = 0;
  private ended = false;
  /** Pieces the lava has set alight, and when each comes down. */
  private burning: { piece: number; at: number }[] = [];
  private bolted = 0;
  /** The lava's way down from (x, z): steepest descent in half-meter steps, until flat, water, or `flow` long. */
  private flowFrom(x: number, z: number): P3[] {
    const M = ERUPTION_MORE, run = this.run, out: P3[] = [{ x, y: groundAt(run, x, z), z }], h = 0.5;
    for (let s = 0; s < M.flow; s += h) {
      const gx = groundAt(run, x + 0.3, z) - groundAt(run, x - 0.3, z), gz = groundAt(run, x, z + 0.3) - groundAt(run, x, z - 0.3), L = Math.hypot(gx, gz);
      if (L < 0.02 * 0.6) break;                                     // flat: it pools here
      x -= (gx / L) * h; z -= (gz / L) * h;
      const y = groundAt(run, x, z);
      if (y < run.terrain.water) break;                              // into the sea: it hisses out
      out.push({ x, y, z });
    }
    return out;
  }
  constructor(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1) {
    super(run, random);
    const E = ERUPTION, pool = exposed(run, broken);
    this.target = choose(pool, random, aim);
    const all = run.placements.flatMap((_, i) => pointsOf(run, i)), top = Math.max(...all.map(q => q.y));
    const c = all.reduce((a, q) => ({ x: a.x + q.x / all.length, y: 0, z: a.z + q.z / all.length }), { x: 0, y: 0, z: 0 });
    // Out beside the run, away from the start (toward the sea on Island, down the slope on the Mountain), give or take.
    const a = (Math.hypot(c.x, c.z) > 1 ? Math.atan2(c.z, c.x) : random() * 2 * Math.PI) + (random() - 0.5) * 1.2;
    let far = 0;
    for (const q of all) far = Math.max(far, Math.hypot(q.x - c.x, q.z - c.z));
    const d = Math.max(E.away, far + 30), vx = c.x + Math.cos(a) * d, vz = c.z + Math.sin(a) * d;
    this.base = Math.max(groundAt(run, vx, vz), Number.isFinite(run.terrain.water) ? run.terrain.water : -Infinity);
    this.vent = { x: vx, y: Math.max(this.base + E.tall, top + 8), z: vz };
    if (this.target < 0) { this.done = true; return; }
    const spots = [openMiddleOf(run, this.target)];
    for (let i = 1; i < E.bombs + E.volley; i++) {
      const p = openMiddleOf(run, pool[Math.floor(random() * pool.length)]);
      if (i % 2 === 0) { const r = 3 + random() * 8, b = random() * 2 * Math.PI; p.x += Math.cos(b) * r; p.z += Math.sin(b) * r; p.y = groundAt(run, p.x, p.z); }
      spots.push(p);
    }
    this.look = { x: (this.vent.x + 2 * spots[0].x) / 3, y: spots[0].y + 9, z: (this.vent.z + 2 * spots[0].z) / 3 };
    // One after another; then the last few all together, out of the fireball.
    this.end = E.first + (E.bombs - 1) * E.every + 0.3 + E.pause;
    spots.forEach((to, i) => { const late = random() * 0.3; this.bombs.push({ from: this.vent, to, launch: i < E.bombs ? E.first + i * E.every - E.flight + late : this.end + late, landed: false, size: 0.5 + random() * 0.4 + (i < E.bombs ? 0 : 0.3) }); });
    this.events.push({ type: 'rise', ...this.vent, base: this.base, foot: Math.min((this.vent.y - this.base) * 1.5, d * 0.55), secs: E.rise }, { type: 'quake', secs: E.rise + 0.5 });
  }
  /** The camera looks between the volcano and the run (two thirds of the way to the first bomb's target), toward the volcano. */
  private look: P3 = { x: 0, y: 0, z: 0 };
  get focus(): P3 | null { return this.done ? null : this.look; }
  get shot() { return { radius: 92, phi: 1.33, toward: this.vent }; }
  /** Where a bomb is now: flying in a high arc from the vent, or null before its launch. */
  bombAt(b: LavaBomb): P3 | null {
    const k = (this.t - b.launch) / ERUPTION.flight;
    if (k < 0 || k > 1) return null;
    const h = 18 + Math.hypot(b.to.x - b.from.x, b.to.z - b.from.z) * 0.2;
    return { x: b.from.x + (b.to.x - b.from.x) * k, y: b.from.y + (b.to.y - b.from.y) * k + 4 * h * k * (1 - k), z: b.from.z + (b.to.z - b.from.z) * k };
  }
  /** How hard the ground shakes while the volcano rises, 0 to 1. */
  get level() { return this.t < ERUPTION.blow + 0.6 ? 0.12 + 0.48 * Math.min(1, this.t / ERUPTION.blow) ** 2 : 0; }
  step(sim: Sim, dt: number) {
    this.t += dt;
    const E = ERUPTION;
    if (!this.blown && this.t >= E.blow) { this.blown = true; this.events.push({ type: 'erupt', ...this.vent, secs: E.ash }); }
    if (!this.ended && this.t >= this.end) { this.ended = true; this.events.push({ type: 'fireball', ...this.vent }); }
    const k = Math.sqrt(sim.g / G0);
    for (const b of this.bombs) {
      if (b.landed || this.t < b.launch + E.flight) continue;
      b.landed = true;
      const c = b.to, hit: number[] = [];
      if (b === this.bombs[0] && this.target >= 0) hit.push(this.target);
      for (const i of breakable(this.run, sim.broken)) if (openPointsOf(this.run, i).some(q => Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z) < E.blast)) hit.push(i);
      this.events.push({ type: 'bomb', ...c, r: E.blast });
      this.breakNow(sim, hit);
      const pts = this.flowFrom(c.x, c.z);
      if (pts.length > 1 || this.run.terrain.water < pts[0].y) { this.flows.push({ pts, at: this.t }); this.events.push({ type: 'lava', pts, speed: ERUPTION_MORE.speed }); }
      for (const m of sim.marbles) {
        if (m.home) continue;
        const p = m.body.translation(), dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z, d = Math.hypot(dx, dy, dz);
        if (d > E.push || d < 1e-3 || sheltered(this.run, p)) continue;
        const s = E.shove * k * (1 - d / E.push) * m.body.mass(), h = Math.hypot(dx, dz) || 1;
        m.body.applyImpulse({ x: (dx / h) * s * 0.8, y: s * 0.6, z: (dz / h) * s * 0.8 }, true);
      }
    }
    // The lava runs on, setting alight what stands low in its way; each comes down a moment later.
    const M = ERUPTION_MORE;
    for (const f of this.flows) {
      const reach = Math.min(f.pts.length, Math.floor(((this.t - f.at) * M.speed) / 0.5) + 1), lit = f.pts.slice(0, reach);
      for (const i of exposed(this.run, sim.broken)) {
        if (this.burning.some(b => b.piece === i)) continue;
        if (openPointsOf(this.run, i).some(q => q.y - groundAt(this.run, q.x, q.z) < M.low && lit.some(l => Math.hypot(l.x - q.x, l.z - q.z) < M.width))) {
          this.burning.push({ piece: i, at: this.t + M.burn });
          this.events.push({ type: 'ignite', piece: i, burn: M.burn });
        }
      }
    }
    const now = this.burning.filter(b => b.at <= this.t && !sim.broken.has(b.piece)).map(b => b.piece);
    if (now.length) this.breakNow(sim, now);
    // Lightning in the ash cloud, while it boils up.
    while (this.blown && this.bolted < M.bolts && this.t >= E.blow + 1 + this.bolted * M.every) {
      this.bolted++;
      const a = this.random() * 2 * Math.PI, r = 4 + this.random() * 8;
      this.events.push({ type: 'ashbolt', x: this.vent.x + Math.cos(a) * r, y: this.vent.y + 10 + this.random() * 12, z: this.vent.z + Math.sin(a) * r });
    }
    const last = this.bombs.reduce((t, b) => Math.max(t, b.launch + E.flight), 0);
    const flowing = this.flows.reduce((t, f) => Math.max(t, f.at + (f.pts.length * 0.5) / M.speed), 0), burnt = this.burning.reduce((t, b) => Math.max(t, b.at), 0);
    if (this.t >= Math.max(last, E.blow, Math.min(flowing, last + 6), burnt) + E.after) this.done = true;
  }
}

/**
 * Wildfire: a spark catches the target piece, and fire spreads from piece to piece. Each burning piece lights each
 * neighbour (next along the run, or with a point within `near` of one of its own) with chance `spread`, `catchMin` to
 * `catchMax` seconds after it caught; it burns `burn` seconds and breaks. At most half of what stands burns, and it
 * is all over within `most` seconds. The whole fire is planned when it starts, from the seed; stepping carries it out,
 * breaking in batches at most every `batch` seconds. Marbles are not touched.
 */
export const WILDFIRE = { spark: 0.6, spread: 0.75, near: 2.5, catchMin: 1.2, catchMax: 2.2, burn: 2.5, batch: 0.5, most: 14, after: 2 };
/**
 * Round 6 (owner, 2026-12-22): embers blown off a burning piece can light one across a gap, up to `ember` away, with
 * chance `jump` (they fly for `flight` seconds, drawn). Fire runs faster uphill: the wait before a higher piece catches
 * shrinks by `up` for each meter it climbs (to at most half), and grows by `down` a meter downhill (to at most `slow` times).
 */
export const WILDFIRE_MORE = { ember: 7, jump: 0.3, flight: 0.9, up: 0.18, down: 0.08, slow: 1.4 };

export class Wildfire extends Disaster {
  readonly kind = 'wildfire';
  /** When each piece catches (seconds from the start), in order. */
  readonly plan: { piece: number; at: number }[] = [];
  private lit = 0;
  private lastBreak = -9;
  private due: number[] = [];
  readonly target: number;
  /** Embers that jump a gap: from a burning piece to one not touching it, leaving at `at`. */
  readonly embers: { from: number; to: number; at: number }[] = [];
  private flown = 0;
  constructor(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1) {
    super(run, random);
    // Fire needs air: it neither starts in nor spreads through a piece wholly in a tunnel (it can jump past one, as
    // it jumps between any pieces near each other).
    const pool = exposed(run, broken), W = WILDFIRE;
    this.target = choose(pool, random, aim);
    if (this.target < 0) { this.done = true; return; }
    const pts = new Map(pool.map(p => [p, openPointsOf(run, p)]));
    const near = (a: number, b: number) => Math.abs(a - b) === 1 || pts.get(a)!.some(p => pts.get(b)!.some(q => (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2 < W.near * W.near));
    const cap = Math.max(1, Math.floor(pool.length / 2)), at = new Map<number, number>([[this.target, W.spark]]), M = WILDFIRE_MORE;
    const mid = new Map(pool.map(p => [p, openMiddleOf(run, p)]));
    const within = (a: number, b: number, r: number) => pts.get(a)!.some(p => pts.get(b)!.some(q => (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2 < r * r));
    // Spread in time order, like a fire: always take the earliest burning piece not yet spread from.
    const spreadFrom = new Set<number>();
    while (at.size < cap) {
      let from = -1, t = Infinity;
      for (const [p, when] of at) if (!spreadFrom.has(p) && when < t) { t = when; from = p; }
      if (from < 0) break;
      spreadFrom.add(from);
      for (const q of pool) {
        if (at.has(q) || at.size >= cap) continue;
        const close = near(from, q), jump = !close && within(from, q, M.ember);
        if (!close && !jump) continue;
        if (random() >= (close ? W.spread : M.jump)) continue;
        // Uphill it catches sooner, downhill later.
        const dy = mid.get(q)!.y - mid.get(from)!.y, slope = dy > 0 ? Math.max(0.5, 1 - M.up * dy) : Math.min(M.slow, 1 - M.down * dy);
        const when = t + (W.catchMin + random() * (W.catchMax - W.catchMin)) * slope + (jump ? M.flight : 0);
        if (when + W.burn <= W.most) { at.set(q, when); if (jump) this.embers.push({ from, to: q, at: when - M.flight }); }
      }
    }
    this.plan = [...at].map(([piece, when]) => ({ piece, at: when })).sort((a, b) => a.at - b.at);
    this.embers.sort((a, b) => a.at - b.at);
    this.events.push({ type: 'fire', secs: Math.min(W.most, this.plan[this.plan.length - 1].at + W.burn) + W.after });
    this.events.push({ type: 'dark', secs: Math.min(W.most, this.plan[this.plan.length - 1].at + W.burn) + W.after });
  }
  get focus(): P3 | null { return this.done || this.target < 0 ? null : openMiddleOf(this.run, this.target); }
  step(sim: Sim, dt: number) {
    this.t += dt;
    const W = WILDFIRE;
    while (this.flown < this.embers.length && this.embers[this.flown].at <= this.t) {
      const e = this.embers[this.flown++];
      if (!sim.broken.has(e.to)) this.events.push({ type: 'ember', from: openMiddleOf(this.run, e.from), to: openMiddleOf(this.run, e.to), secs: WILDFIRE_MORE.flight });
    }
    while (this.lit < this.plan.length && this.plan[this.lit].at <= this.t) {
      const { piece } = this.plan[this.lit++];
      if (!sim.broken.has(piece)) { this.events.push({ type: 'ignite', piece, burn: W.burn }); this.due.push(piece); }
    }
    const ready = this.due.filter(p => this.plan.find(q => q.piece === p)!.at + W.burn <= this.t);
    if (ready.length && this.t - this.lastBreak >= W.batch) {
      this.lastBreak = this.t;
      this.due = this.due.filter(p => !ready.includes(p));
      this.breakNow(sim, ready.filter(p => !sim.broken.has(p)));
    }
    if (this.lit >= this.plan.length && !this.due.length && this.t >= (this.plan.at(-1)?.at ?? 0) + W.burn + W.after) this.done = true;
  }
}

/**
 * Tsunami (Island only, where there is a sea): a wall of water rolls in from the sea on one side, crosses the whole run
 * in `come` seconds, leaves it under water for `hold`, then drains back out over `back`. The water behind the front
 * stands `over` above the lowest point of one of the three lowest pieces, with a crest `crest` higher at the front.
 * Every piece the water reaches breaks. Marbles in it float (as in the flood), are swept along with the wave, hard at
 * the front, and pulled back out to sea as it drains. The sim's own water line is not used: it is one height
 * everywhere, and this water has a front.
 */
export const TSUNAMI = { come: 4, hold: 2, back: 3, over: 0.6, crest: 3, from: 40, past: 20, push: 7, front: 10, out: 3.5, drag: 2.5, float: 1.25 };
/**
 * Round 6 (owner, 2026-12-22: as real as we can make it). First the sea draws back: for `draw` seconds it drops `drop`,
 * baring the sea bed, while the wave is seen far out coming in. Only then does it come ashore (the times above count
 * from then).
 */
export const TSUNAMI_MORE = { draw: 4, drop: 2.5 };

export class Tsunami extends Disaster {
  readonly kind = 'tsunami';
  readonly target: number;
  /** The way the wave travels, the run's middle, the water's height once in, and the sea's. */
  readonly dir: { x: number; z: number };
  readonly centre: P3;
  readonly line: number;
  readonly sea: number;
  private lows = new Map<number, P3[]>();
  constructor(run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1) {
    super(run, random);
    const pool = breakable(run, broken);
    const low = (i: number) => Math.min(...pointsOf(run, i).map(q => q.y));
    for (const i of pool) this.lows.set(i, pointsOf(run, i));
    const low3 = [...pool].sort((a, b) => low(a) - low(b)).slice(0, 3);
    this.target = choose(low3, random, aim, pool);
    const all = run.placements.flatMap((_, i) => pointsOf(run, i));
    this.centre = all.reduce((c, q) => ({ x: c.x + q.x / all.length, y: 0, z: c.z + q.z / all.length }), { x: 0, y: 0, z: 0 });
    this.sea = Number.isFinite(run.terrain.water) ? run.terrain.water : 0;
    this.line = Math.max(this.sea + 2, this.target >= 0 ? low(this.target) + TSUNAMI.over : this.sea + 2);
    // It comes from the sea: the side of the run nearest the island's edge, give or take.
    const away = Math.hypot(this.centre.x, this.centre.z) > 1 ? Math.atan2(this.centre.z, this.centre.x) : random() * 2 * Math.PI, a = away + Math.PI + (random() - 0.5);
    this.dir = { x: Math.cos(a), z: Math.sin(a) };
    if (this.target < 0) this.done = true;
    this.events.push({ type: 'drawback', secs: TSUNAMI_MORE.draw });
  }
  /** The wave's own clock: negative while the sea draws back, 0 as it starts to come ashore. */
  get w() { return this.t - TSUNAMI_MORE.draw; }
  /** How far the sea has drawn back below its level now (0 to TSUNAMI_MORE.drop): out, then back in under the wave. */
  get drawn() {
    const M = TSUNAMI_MORE, w = this.w;
    if (w < 0) { const k = 1 + w / M.draw; return M.drop * k * k * (3 - 2 * k); }
    return M.drop * Math.max(0, 1 - w / 1.5);
  }
  private waved = false;
  /** Where the front is, along `dir` from the centre. */
  get front() {
    const T = TSUNAMI, w = this.w, k = Math.min(1, w / T.come);
    // Before it comes ashore it is far out, running in at the speed it starts with.
    if (w < 0) return -T.from + w * (T.from + T.past) * 1.6 / T.come;
    return -T.from + (T.from + T.past) * (1 - (1 - k) ** 1.6);
  }
  /** How full the water is behind the front, 1 until it drains, then down to 0. */
  get full() {
    const T = TSUNAMI, t = this.w - T.come - T.hold;
    return t <= 0 ? 1 : Math.max(0, 1 - t / T.back);
  }
  get draining() { return this.w > TSUNAMI.come + TSUNAMI.hold; }
  /** The water's height at (x, z), or -Infinity where it has not reached. */
  levelAt(x: number, z: number): number {
    const u = (x - this.centre.x) * this.dir.x + (z - this.centre.z) * this.dir.z - this.front;
    if (u > 0 || this.full <= 0 || this.w < 0) return -Infinity;
    const crest = this.w < TSUNAMI.come ? TSUNAMI.crest * Math.exp(-((u / 3) ** 2)) : 0;
    return this.sea + (this.line - this.sea) * this.full + crest;
  }
  get focus(): P3 | null { return this.done ? null : { x: this.centre.x, y: this.line, z: this.centre.z }; }
  get shot() { return { radius: 52, phi: 1.22, toward: { x: this.centre.x - this.dir.x * 40, z: this.centre.z - this.dir.z * 40 } }; }
  step(sim: Sim, dt: number) {
    this.t += dt;
    const T = TSUNAMI;
    if (this.w < 0) return;
    if (!this.waved) { this.waved = true; this.events.push({ type: 'wave', secs: T.come + T.hold + T.back }); }
    if (!this.draining) {
      const hit: number[] = [];
      for (const [i, pts] of this.lows) if (!sim.broken.has(i) && pts.some(q => q.y < this.levelAt(q.x, q.z))) hit.push(i);
      if (hit.length) this.breakNow(sim, hit);
    }
    const k = T.drag * sim.scale, f = 1 - Math.exp(-k * dt);
    for (const m of sim.marbles) {
      if (m.home) continue;
      const p = m.body.translation(), level = this.levelAt(p.x, p.z), wet = Math.min(1, Math.max(0, (level - p.y) / (2 * MR) + 0.5));
      if (!(wet > 0)) continue;
      // Swept along: hard at the front, gently behind it, back out to sea as it drains. And it floats.
      const u = (p.x - this.centre.x) * this.dir.x + (p.z - this.centre.z) * this.dir.z - this.front;
      const speed = this.draining ? -T.out : u > -T.front ? T.push : T.push * 0.3;
      const v = m.body.linvel(), cx = this.dir.x * speed, cz = this.dir.z * speed;
      const lift = (T.float - 1) * sim.g * dt * wet + (0 - v.y) * f * wet * 0.5;
      m.body.setLinvel({ x: v.x + (cx - v.x) * f * wet, y: v.y + lift + sim.g * dt * wet, z: v.z + (cz - v.z) * f * wet }, true);
    }
    if (this.w >= T.come + T.hold + T.back) this.done = true;
  }
}

/** A giant creature's attack (src/core/creatures: what it is and does). */
export class CreatureAttack extends Disaster {
  readonly creature: Creature;
  constructor(readonly kind: CreatureKind, run: Run, random: () => number, broken?: ReadonlySet<number>, aim = -1) {
    super(run, random);
    this.creature = makeCreature(kind, { run, random, events: this.events, held: this.held, broken, break: (sim, pieces) => this.breakNow(sim, pieces) }, aim);
    this.done = this.creature.done;
  }
  override get quiet() { return true; }
  override get focus(): P3 | null { return this.done ? null : this.creature.focus; }
  override get shot() { return { radius: this.creature.radius, phi: 1.3, toward: this.creature.toward }; }
  step(sim: Sim, dt: number) { this.t += dt; this.creature.step(sim, dt); this.done = this.creature.done; }
  override dispose(sim: Sim) { this.creature.dispose(sim); }
}

/** Starts a disaster. `aim`: the piece the player tapped for it to hit (-1, or one it cannot hit: its own random choice). */
export function startDisaster(kind: DisasterKind, run: Run, seed = (Math.random() * 2 ** 32) >>> 0, broken?: ReadonlySet<number>, aim = -1): Disaster {
  const random = rng(seed);
  if (isWorld(kind)) return startWorld(kind, run, random, broken, aim);
  switch (kind) {
    case 'meteor': return new Meteor(run, random, broken, aim);
    case 'lightning': return new Lightning(run, random, broken, aim);
    case 'earthquake': return new Earthquake(run, random, broken, aim);
    case 'tornado': return new TornadoStorm(run, random, broken, aim);
    case 'flood': return new Flood(run, random, broken);
    case 'hail': return new Hail(run, random, broken, aim);
    case 'beavers': return new Beavers(run, random, broken, aim);
    case 'wildfire': return new Wildfire(run, random, broken, aim);
    case 'tsunami': return new Tsunami(run, random, broken, aim);
    case 'eruption': return new Eruption(run, random, broken, aim);
    case 'candy': return candyStorm(run, random, broken, aim);
    default: return new CreatureAttack(kind, run, random, broken, aim);
  }
}
