/**
 * The rare dancing creatures (owner, 2026-12-20): one per scene (Bigfoot in the Meadow, the Yeti in the Snow, a little
 * green man on the Moon, a Jovian on Jupiter, the chupacabra in the Desert, the gingerbread man in Candy), much rarer
 * than the passers-by: about one appearance per 30 minutes of play, counted across visits. While it is out it wanders
 * by like a passer-by (its own src/core/wander.ts, so it keeps clear of the run, water and props), and once or twice
 * stops, turns to face the camera and dances a move (src/core/dances.ts). If the player zooms in on it while it is not
 * dancing, it stops, looks at the camera and waves or holds up a hand-lettered sign (src/core/signs.ts), once per
 * appearance.
 *
 * Pure logic (no drawing): src/rare3d.ts draws it. Time is the view's own, like the passers-by's.
 */
import { Wander, newPose, ease, wrap, type Party, type Pose as WalkPose, type Species } from './wander';
import type { Built, Prop, SkinId } from './scenery';
import type { Terrain } from './terrain';
import { DANCES, DANCE_IDS, blend, walk, wave, holdSign, smooth, C, N, type Dance, type DanceId, type Pose } from './dances';
import { pickSign } from './signs';

/** A rare creature: its drawing's id (src/dancer3d.ts CREATURES), name, size and walk. `leg` must match its build's thigh + shin. */
export interface RareKind { id: string; name: string; h: number; r: number; speed: number; leg: number; signRaise?: number }
export const RARE: Record<SkinId, RareKind> = {
  meadow: { id: 'bigfoot', name: 'Bigfoot', h: 2.75, r: 0.7, speed: 0.85, leg: 1.24 },
  snow: { id: 'yeti', name: 'Yeti', h: 2.65, r: 0.7, speed: 0.8, leg: 1.12 },
  moon: { id: 'greenalien', name: 'Little green man', h: 1.65, r: 0.35, speed: 0.55, leg: 0.61 },
  jupiter: { id: 'jovian', name: 'Jovian', h: 2.0, r: 0.6, speed: 0.5, leg: 0.57, signRaise: 0.35 },
  desert: { id: 'chupacabra', name: 'Chupacabra', h: 1.75, r: 0.4, speed: 0.75, leg: 0.72 },
  candy: { id: 'gingerbread', name: 'Gingerbread man', h: 1.45, r: 0.35, speed: 0.5, leg: 0.5 },
};

/** Timing. All in seconds of play unless it says. */
export const RARITY = {
  /** Seconds of play between appearances: picked evenly in this range (about 30 minutes on average). */
  every: [20 * 60, 40 * 60] as [number, number],
  /** If no path fits when it is due, try again this soon. */
  retry: 8,
  /** How long its walk lasts (sets its path's length; a dance or greeting adds to it). */
  walk: 150,
  /** Dances an appearance: 1 or 2 (chance of a second). Walking first (range), and between two. */
  second: 0.5, first: [6, 16] as [number, number], between: [18, 35] as [number, number],
  /** How big on the screen it must be to dance for you (fraction of the screen's height), and to count as zoomed in on. */
  seen: 0.05, zoom: 0.22,
  /** A greeting: chance of a sign (else a wave); a wave's length; a sign's length, by its text's length. */
  sign: 0.6, wave: 3.2, signMin: 5, signPerChar: 0.1, signMax: 9,
  /** Seconds after a dance before a zoom brings a greeting. */
  calm: 2,
  /** How far its head turns to look at the camera (radians). */
  look: 1.0,
};

/** The clock that brings a rare creature: seconds of play left, kept between visits in `store` (localStorage). */
export class RareClock {
  static KEY = 'marblemoose.rare';
  left: number;
  private saved: number;
  constructor(private store: Pick<Storage, 'getItem' | 'setItem'> | null = null, private rnd: () => number = Math.random) {
    const v = Number(store?.getItem(RareClock.KEY));
    this.left = Number.isFinite(v) && v > 0 ? v : this.draw();
    this.saved = this.left;
  }
  private draw() { return RARITY.every[0] + this.rnd() * (RARITY.every[1] - RARITY.every[0]); }
  /** Counts `dt` seconds of play; true once one is due (and stays due until `reset`). */
  tick(dt: number): boolean {
    this.left = Math.max(0, this.left - dt);
    if (Math.abs(this.saved - this.left) > 10 || (this.left === 0 && this.saved !== 0)) this.save();
    return this.left <= 0;
  }
  /** One came: wait a new while. */
  reset() { this.left = this.draw(); this.save(); }
  private save() { this.saved = this.left; try { this.store?.setItem(RareClock.KEY, String(Math.round(this.left))); } catch { /* private mode */ } }
}

export type RareState = 'away' | 'walk' | 'dance' | 'greet';

/** What the drawing needs each frame: where, which way, how big, and the pose (see src/core/dances.ts). */
export interface RareFrame { on: boolean; id: string; x: number; y: number; z: number; heading: number; size: number; pose: Pose; sign: string | null; signSeed: number }

export class Rare {
  readonly wander: Wander;
  readonly clock: RareClock;
  kind: RareKind | null = null;
  state: RareState = 'away';
  /** The move being danced (or next, while it stops and turns), beats into it. */
  dance: Dance | null = null;
  beat = 0;
  /** This appearance: dances done and allowed, seconds walked, seconds until the next dance may start. */
  danced = 0; dances = 1; walked = 0; nextDance = 0;
  /** This appearance's greeting (once): which, seconds into it, the sign's words. */
  greeted = false; greet: 'wave' | 'sign' | null = null; greetT = 0; signText: string | null = null; signSeed = 1;
  /** Signs shown lately (most recent last), so they do not come round again soon; kept between visits. */
  recent: string[] = [];
  /** Seconds since the last dance ended. */
  private since = 99;
  /** A summoned appearance's chosen move (tests and the debug button). */
  private want: DanceId | null = null;
  private rnd: () => number;
  private wp: WalkPose = newPose();
  private walkP: Pose = new Float32Array(N);
  private act: Pose = new Float32Array(N);
  private look = 0;
  readonly frame: RareFrame = { on: false, id: '', x: 0, y: 0, z: 0, heading: 0, size: 0, pose: new Float32Array(N), sign: null, signSeed: 1 };

  constructor(o: { store?: Pick<Storage, 'getItem' | 'setItem'> | null; rnd?: () => number; seed?: number } = {}) {
    this.rnd = o.rnd ?? Math.random;
    this.wander = new Wander(o.seed);
    this.wander.auto = false;
    this.clock = new RareClock(o.store ?? null, this.rnd);
    this.store = o.store ?? null;
    try { const r = JSON.parse(this.store?.getItem(Rare.RECENT) ?? '[]'); if (Array.isArray(r)) this.recent = r.filter(t => typeof t === 'string'); } catch { /* none */ }
  }
  static RECENT = 'marblemoose.rare.signs';
  private store: Pick<Storage, 'getItem' | 'setItem'> | null;

  /** The species its Wander walks it as. */
  static species(k: RareKind): Species {
    return {
      id: k.id, medium: 'land', r: k.r, h: k.h, speed: k.speed, group: [1, 1], spacing: 2, slope: 0.35, weight: 1, max: 1,
      // (Never pauses on its own: it stops only when told to, see `halt`.)
      pause: { every: [1e9, 1e9], secs: [1, 1], kind: 'look' }, secs: RARITY.walk, tau: 0.6,
    };
  }

  /** A new skin or land: whoever is out leaves; the skin's own creature comes next time. */
  setLand(skin: SkinId, terrain: Terrain, props: Prop[]) {
    this.kind = RARE[skin] ?? null;
    this.wander.setLand(skin, terrain, props, this.kind ? [Rare.species(this.kind)] : []);
    if (this.state !== 'away') this.state = 'away';
  }
  setRun(run: Built) { this.wander.setRun(run); }

  /** Brings it now (tests, the debug button), to dance `move` first if given. */
  summon(move?: DanceId) {
    this.want = move ?? null; this.clock.left = 0;
    // Already out: it dances next, as soon as it is in the picture.
    if (this.state === 'walk') { this.dances = this.danced + 1; this.nextDance = this.walked; }
  }

  get party(): Party | null { return this.wander.parties.find(p => p.active) ?? null; }

  /**
   * Moves on by `dt` seconds. `seen` is how tall it looks on the screen now (a fraction of the screen's height, 0 when
   * it is out of the picture); `eye` where the camera is.
   */
  step(dt: number, seen: number, eye: { x: number; z: number }) {
    if (!this.kind) return;
    if (this.state === 'away') {
      if (!this.clock.tick(dt)) return;
      const p = this.wander.bring();
      if (!p) { this.clock.left = RARITY.retry; return; }
      this.appear();
    }
    this.wander.step(dt);
    const p = this.party;
    if (!p) { this.state = 'away'; this.clock.reset(); return; }
    const leaving = p.state === 'leave';
    this.since += dt;
    if (this.state === 'walk') {
      this.walked += dt;
      const room = p.s > 3 && p.s < p.len[p.n - 1] - 8;
      if (!leaving && room && !this.greeted && seen >= RARITY.zoom && this.since > RARITY.calm) {
        this.state = 'greet'; this.greeted = true; this.greetT = 0;
        this.greet = this.rnd() < RARITY.sign ? 'sign' : 'wave';
        if (this.greet === 'sign') {
          this.signText = pickSign(this.kind.id, this.recent, this.rnd); this.signSeed = 1 + Math.floor(this.rnd() * 1e6);
          this.recent = [...this.recent, this.signText].slice(-40);
          try { this.store?.setItem(Rare.RECENT, JSON.stringify(this.recent)); } catch { /* private mode */ }
        }
        this.wander.halt(p, eye.x, eye.z);
      } else if (!leaving && room && this.danced < this.dances && this.walked >= this.nextDance && seen >= RARITY.seen) {
        this.state = 'dance'; this.beat = 0;
        const pick = this.want ?? DANCE_IDS[Math.floor(this.rnd() * DANCE_IDS.length)];
        this.want = null;
        this.dance = DANCES[pick];
        this.wander.halt(p, eye.x, eye.z);
      }
    } else if (this.state === 'dance') {
      this.wander.lookAt(p, eye.x, eye.z);
      // The beat runs once it has stopped and turned to face the camera.
      if (this.wp.hold >= 0.999 || p.hold >= 1) this.beat += dt * this.dance!.bpm / 60;
      if (this.beat >= this.dance!.beats || leaving) {
        this.danced++; this.since = 0; this.state = 'walk';
        this.nextDance = this.walked + this.pick(RARITY.between);
        this.wander.release(p);
      }
    } else if (this.state === 'greet') {
      this.wander.lookAt(p, eye.x, eye.z);
      if (p.hold >= 1) this.greetT += dt;
      const secs = this.greet === 'wave' ? RARITY.wave : Math.max(RARITY.signMin, Math.min(RARITY.signMax, (this.signText?.length ?? 0) * RARITY.signPerChar + 2));
      if (this.greetT >= secs || leaving) { this.state = 'walk'; this.since = 0; this.wander.release(p); }
    }
  }

  private appear() {
    this.state = 'walk'; this.danced = 0; this.walked = 0; this.since = 99;
    this.dances = this.want || this.rnd() < RARITY.second ? 2 : 1;
    this.nextDance = this.want ? 1 : this.pick(RARITY.first);
    this.greeted = false; this.greet = null; this.signText = null; this.dance = null;
    this.clock.reset();
  }
  private pick(r: [number, number]) { return r[0] + this.rnd() * (r[1] - r[0]); }

  /**
   * The frame to draw (into `this.frame`): `eye` is where the camera is, `dt` the frame's seconds (the head's glance
   * toward the camera eases).
   */
  pose(eye: { x: number; y: number; z: number }, dt: number): RareFrame {
    const f = this.frame, p = this.party, k = this.kind;
    f.on = !!(p && k);
    if (!p || !k) return f;
    const P = this.wander.pose(p, 0, this.wp);
    f.id = k.id; f.x = P.x; f.y = P.y; f.z = P.z; f.heading = P.heading; f.size = P.size;
    // Walking (planted feet: pace in leg lengths), blended into the dance or greeting as it settles.
    walk(P.pace / k.leg, P.gait, this.walkP);
    const hold = ease(p.hold), o = f.pose;
    if (this.state === 'dance' && this.dance) { this.dance.at(this.beat, this.act); blend(this.walkP, this.act, hold, o); }
    else if (this.state === 'greet') {
      if (this.greet === 'sign') holdSign(this.greetT, this.act, k.signRaise); else wave(this.greetT, this.act);
      blend(this.walkP, this.act, hold, o);
    } else o.set(this.walkP);
    f.sign = this.state === 'greet' && this.greet === 'sign' && this.greetT > 0.25 ? this.signText : null;
    f.signSeed = this.signSeed;
    // Its head turns to look at the camera: while greeting, and now and then a glance as it walks by close.
    const dx = eye.x - P.x, dz = eye.z - P.z, yaw = wrap(Math.atan2(dx, dz) - P.heading), dist = Math.hypot(dx, dz);
    const pitch = Math.atan2(P.y + k.h * 0.85 - eye.y, Math.max(0.5, dist));
    const wantLook = this.state === 'greet' ? 1 : this.state === 'walk' && dist < 14 && Math.abs(yaw) < 1.6 ? 0.8 : 0;
    this.look += (wantLook - this.look) * (1 - Math.exp(-dt / 0.35));
    const L = smooth(this.look);
    o[C.head + 1] += L * Math.max(-RARITY.look, Math.min(RARITY.look, yaw));
    o[C.head] += L * Math.max(-0.4, Math.min(0.5, pitch * 0.8));
    return f;
  }
}
