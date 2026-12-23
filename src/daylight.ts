import * as THREE from 'three';
import { sunAt, moonAt, sunDay, devicePlace, type Place, type SkyPos, type MoonPos, type SunDay } from './core/sunclock';

/**
 * Day and night. The sky follows the real clock where the player is (core/sunclock.ts): the sun rises in the east,
 * crosses the sky and sets in the west at the real times, with warm light and long shadows at sunrise and sunset, a blue
 * dusk and a moonlit night. Every land keeps Earth's day (the Moon and Jupiter pretend to share it).
 *
 * Two parts:
 * - DayClock: what time it is in the sky (the real time, or a chosen one from Settings "Time of day", or a fast day for
 *   testing), and so where the sun and the moon are.
 * - dayLook: how a land looks with the sun at a given height: each light's strength and color, the sky's colors, how
 *   bright the stars are, the clouds' tint. The day end of it is always the skin's own look (what the game looked like
 *   before there was a night), so midday is unchanged.
 *
 * The view (view.ts) eases the shown sky toward the clock's, so a change of setting plays a quick sunrise or sunset
 * rather than jumping. The scene's light comes from the sun's real compass direction, turned so that at solar noon it
 * comes from where the skin's light always came from. Its height is kept at least MIN_LIGHT_UP, so shadows stay long
 * at sunrise but never run off the shadow map. After dusk the same light is the moonlight: still one shadow-casting
 * light, so a night costs no more to draw than a day.
 */

export type TimeOfDay = 'real' | 'morning' | 'day' | 'sunset' | 'night';
export const TIMES_OF_DAY: { id: TimeOfDay; label: string }[] = [
  { id: 'real', label: 'Real' }, { id: 'morning', label: 'Sunrise' }, { id: 'day', label: 'Day' }, { id: 'sunset', label: 'Sunset' }, { id: 'night', label: 'Night' },
];
export const isTimeOfDay = (x: unknown): x is TimeOfDay => TIMES_OF_DAY.some(t => t.id === x);

/** The sky at a moment: where the sun and the moon are, and (for turning the light) the sun's height at noon that day. */
export interface SkyTime { sun: SkyPos; moon: MoonPos; noonEl: number }

const RAD = Math.PI / 180;
const HOUR = 3600000;

/** What time the sky shows. */
export class DayClock {
  mode: TimeOfDay = 'real';
  readonly place: Place;
  /** A fast day (Test scenes, ?debug): the sky's clock runs `fast` times faster from when it was started. 0: off. */
  private fast = 0;
  private fastFrom = 0;
  private fastWall = 0;
  private days = new Map<number, SunDay>();

  constructor(place: Place = devicePlace(), private now: () => number = () => Date.now()) { this.place = place; }

  /** Runs a whole day in `seconds` (from now, at the time shown), or back to normal with 0. */
  setFast(seconds: number) {
    this.fastFrom = this.time(); this.fastWall = this.now();
    this.fast = seconds > 0 ? 24 * HOUR / (seconds * 1000) : 0;
  }
  get fastOn() { return this.fast > 0; }

  /** The sun's day for the local date of `t` (local midnight to midnight), kept per date. */
  day(t: number): SunDay {
    const d = new Date(t); d.setHours(0, 0, 0, 0);
    const k = d.getTime();
    let s = this.days.get(k);
    if (!s) { if (this.days.size > 8) this.days.clear(); s = sunDay(k, this.place); this.days.set(k, s); }
    return s;
  }

  /** The moment the sky shows, in milliseconds: now, a chosen time of today, or the fast day's. */
  time(): number {
    const now = this.now();
    if (this.fast) return this.fastFrom + (now - this.fastWall) * this.fast;
    if (this.mode === 'real') return now;
    const D = this.day(now);
    // Where the sun never rises or never sets that day (far north or south), the chosen moments fall back on noon and midnight.
    switch (this.mode) {
      case 'morning': return D.rise !== null ? D.rise + 6 * 60000 : D.noon;
      case 'day': return D.noon;
      case 'sunset': return D.set !== null ? D.set - 6 * 60000 : D.noon;
      case 'night': return D.midnight;
    }
  }

  sky(t = this.time()): SkyTime {
    return { sun: sunAt(t, this.place), moon: moonAt(t, this.place), noonEl: this.day(t).noonEl };
  }
}

/** Which day-and-night palette a land uses. */
export type DayKind = 'earth' | 'candy' | 'moon' | 'jupiter';

/** A land's day colors: what the game always showed. */
export interface DayBase { top: THREE.Color; horizon: THREE.Color; fog: THREE.Color; sun: THREE.Color; hemi: THREE.Color; bounce: THREE.Color }

/**
 * A land's look by the sun's height (degrees). Each row: the height, then colors for the sky's top and horizon, the
 * sunlight, the sky light from above and from the ground, the clouds, and the photo sky's tint; `null` is the land's own
 * day color. Between rows the colors blend. Strengths: `hemi` and `env` scale the sky light and the surrounding light,
 * `veil` is how much of a photographed sky gives way to these colors.
 */
interface Key {
  h: number; top: number | null; hor: number | null; sun: number | null; hemi: number | null; bounce: number | null; cloud: number; tint: number;
  hemiK: number; envK: number; veil: number;
}
const K = (h: number, top: number | null, hor: number | null, sun: number | null, hemi: number | null, bounce: number | null, cloud: number, tint: number, hemiK: number, envK: number, veil: number): Key =>
  ({ h, top, hor, sun, hemi, bounce, cloud, tint, hemiK, envK, veil });

const KEYS: Record<DayKind, Key[]> = {
  earth: [
    K(-18, 0x050a1c, 0x121d3d, 0xa9bbff, 0x6c82c0, 0x232a3e, 0x262e48, 0x141a2c, 0.48, 0.55, 0.9),
    K(-9, 0x0b1838, 0x283664, 0xa9bbff, 0x6a7cc0, 0x232a40, 0x3a4060, 0x262c48, 0.52, 0.55, 0.8),
    K(-4, 0x22407a, 0x8a6f9a, 0xffb48a, 0x8c88b8, 0x3a3848, 0x8a7a98, 0x5a5478, 0.92, 0.65, 0.55),
    K(0, 0x3d68a8, 0xf09a6a, 0xff8a45, 0xffc7a8, 0x7a6a60, 0xffb08c, 0xc08c70, 0.92, 0.75, 0.3),
    K(6, 0x5a88c8, 0xf5c49a, 0xffc27a, 0xffe2c8, null, 0xffdcc0, 0xf0d0b0, 0.94, 0.85, 0.12),
    K(16, null, null, null, null, null, 0xffffff, 0xffffff, 1, 1, 0),
  ],
  // Candy: a cotton-candy sunset and a lavender night, lighter than Earth's.
  candy: [
    K(-18, 0x1e1546, 0x4a2f78, 0xc8b4ff, 0x8a74d0, 0x3a2a58, 0x4a3a7a, 0x3a2c60, 0.55, 0.35, 0.85),
    K(-9, 0x2c2060, 0x6a4294, 0xc8b4ff, 0x9a80d8, 0x45305e, 0x6a4c90, 0x5a4080, 0.56, 0.38, 0.75),
    K(-4, 0x4a3a8f, 0xd886b8, 0xffa0c0, 0xc89ad8, 0x6a4a70, 0xd890c0, 0x9a70a8, 0.85, 0.55, 0.5),
    K(0, 0x8a7ad8, 0xffa0b4, 0xff9a8a, 0xffc8d8, 0xb08890, 0xffb0c8, 0xe0a0b0, 0.85, 0.75, 0.28),
    K(6, 0xa8a8f0, 0xffd0c8, 0xffc8a8, 0xffe8f0, null, 0xffe0ec, 0xf8e0e0, 0.9, 0.88, 0.1),
    K(16, null, null, null, null, null, 0xffffff, 0xffffff, 1, 1, 0),
  ],
  // The Moon: no air, so a black sky all day, no colored sunrise, and night lit by the Earth (earthshine).
  moon: [
    K(-18, null, null, 0xb8c8ff, 0x8a98c8, 0x2a2e3a, 0xffffff, 0x404858, 0.5, 0.35, 0),
    K(-2, null, null, 0xb8c8ff, 0x8a98c8, 0x2a2e3a, 0xffffff, 0x404858, 0.5, 0.35, 0),
    K(0.5, null, null, null, null, null, 0xffffff, 0xffffff, 0.92, 0.92, 0),
    K(8, null, null, null, null, null, 0xffffff, 0xffffff, 1, 1, 0),
  ],
  // Jupiter: a small far sun sets amber behind the haze; the night is dim and violet.
  jupiter: [
    K(-18, 0x05060f, 0x2a1e26, 0xc8b0ff, 0x7a6a8a, 0x3a2820, 0x3a2c2e, 0x241c24, 0.46, 0.3, 0.85),
    K(-9, 0x0a0d20, 0x45303a, 0xc8b0ff, 0x7e6c8c, 0x3a2820, 0x50403e, 0x3a2c30, 0.48, 0.33, 0.75),
    K(-4, 0x141a38, 0x8a5a48, 0xffa070, 0x9a7c80, 0x4a3022, 0x9a7060, 0x6a4c48, 0.8, 0.5, 0.5),
    K(0, 0x1a2040, 0xd08a5a, 0xffb070, 0xffd0a8, 0x7a5030, 0xe0a070, 0xc08860, 0.8, 0.7, 0.28),
    K(6, null, 0xdcae84, 0xffd8a8, 0xffe4c8, null, 0xeed0b0, 0xf0d8c0, 0.88, 0.85, 0.1),
    K(16, null, null, null, null, null, 0xffffff, 0xffffff, 1, 1, 0),
  ],
};

/** How a land looks at a moment (dayLook's answer). Colors are in the renderer's working space; strengths multiply the level's own. */
export interface DayLook {
  top: THREE.Color; horizon: THREE.Color; fog: THREE.Color; sunColor: THREE.Color; hemi: THREE.Color; bounce: THREE.Color; cloud: THREE.Color; tint: THREE.Color;
  /** The direct light (sun or moon) and the sky light, as parts of the level's own strengths; the surrounding light (env) likewise. */
  sunK: number; hemiK: number; envK: number;
  /** How much a photographed sky gives way to `top` and `horizon` (0 day, near 1 at night). */
  veil: number;
  /** Stars, 0 to 1. */
  stars: number;
  /** How dark it is, 0 full day to 1 night: for glows (marbles that glow at night, lit windows). */
  night: number;
  /** The drawn sun: how strongly it shows, and its glow's strength and spread as parts of the skin's own. */
  sunShow: number; glowK: number; spreadK: number;
  /** 1 while the direct light is the sun, 0 while it is the moon (or the sky's glow). */
  sunLit: number;
}

export const newDayLook = (): DayLook => ({
  top: new THREE.Color(), horizon: new THREE.Color(), fog: new THREE.Color(), sunColor: new THREE.Color(), hemi: new THREE.Color(), bounce: new THREE.Color(),
  cloud: new THREE.Color(), tint: new THREE.Color(), sunK: 1, hemiK: 1, envK: 1, veil: 0, stars: 0, night: 0, sunShow: 1, glowK: 1, spreadK: 1, sunLit: 1,
});

const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const ca = new THREE.Color(), cb = new THREE.Color();
const pick = (out: THREE.Color, v: number | null, base: THREE.Color) => (v === null ? out.copy(base) : out.setHex(v));

/**
 * The look of a land of kind `kind` with the sun `sunEl` degrees high (negative below the horizon) and a moon lit
 * `moonLit` (0 to 1), blended from the rows above; `base` holds the land's day colors. Writes into `out` and returns it.
 */
export function dayLook(kind: DayKind, sunEl: number, moonLit: number, base: DayBase, out: DayLook = newDayLook()): DayLook {
  const keys = KEYS[kind], h = Math.max(keys[0].h, Math.min(keys[keys.length - 1].h, sunEl));
  let i = 0;
  while (i < keys.length - 2 && h > keys[i + 1].h) i++;
  const a = keys[i], b = keys[i + 1], t = smooth(0, 1, (h - a.h) / (b.h - a.h));
  const mix = (out: THREE.Color, va: number | null, vb: number | null, baseC: THREE.Color) => (t >= 1 ? pick(out, vb, baseC) : out.copy(pick(ca, va, baseC)).lerp(pick(cb, vb, baseC), t));
  mix(out.top, a.top, b.top, base.top);
  mix(out.horizon, a.hor, b.hor, base.horizon);
  // The fog is the horizon's color, from the land's own fog by day.
  mix(out.fog, a.hor, b.hor, base.fog);
  mix(out.sunColor, a.sun, b.sun, base.sun);
  mix(out.hemi, a.hemi, b.hemi, base.hemi);
  mix(out.bounce, a.bounce, b.bounce, base.bounce);
  out.cloud.setHex(a.cloud).lerp(cb.setHex(b.cloud), t);
  out.tint.setHex(a.tint).lerp(cb.setHex(b.tint), t);
  out.hemiK = a.hemiK + (b.hemiK - a.hemiK) * t;
  out.envK = a.envK + (b.envK - a.envK) * t;
  out.veil = a.veil + (b.veil - a.veil) * t;
  const airless = kind === 'moon';
  // The sun's light: gone just after it sets (on the Moon, at once: no air to scatter it), a little weaker while low.
  const sunK = airless ? smooth(-1, 1.5, sunEl) : smooth(-1.5, 5, sunEl) * (0.7 + 0.3 * smooth(5, 25, sunEl));
  // The moonlight (or on the Moon, earthshine): there once the sun's light has gone, stronger with more of the moon lit.
  const moonK = (airless ? 1 - smooth(-3, -1, sunEl) : 1 - smooth(-7, -2, sunEl)) * (airless ? 0.38 : 0.38 * (0.8 + 0.2 * moonLit));
  out.sunLit = sunEl > (airless ? -1 : -2) ? 1 : 0;
  out.sunK = out.sunLit ? sunK : moonK;
  out.stars = kind === 'moon' ? 1 : 1 - smooth(-12, -4, sunEl);
  out.night = 1 - smooth(-8, 2, sunEl);
  out.sunShow = smooth(-1.5, 0.5, sunEl);
  // Low, the sun's glow spreads wide along the horizon: a sunset sky (not on the Moon).
  const low = airless ? 0 : smooth(-6, 0, sunEl) * (1 - smooth(2, 14, sunEl));
  out.glowK = 1 + 1.6 * low;
  out.spreadK = 1 - 0.6 * low;
  return out;
}

/**
 * How strong shadows are (0 to 1) for the sun's and moon's heights (degrees) and how much of the moon is lit. By day,
 * full. At night they come from the moon, so they fade as it sets or thins: with no moon to be seen, nothing casts a
 * shadow (owner, 2026-12-21). On the Moon the Earth is always up, and its earthshine keeps them.
 */
export function shadowStrength(kind: DayKind, sunEl: number, moonEl: number, moonLit: number): number {
  if (kind === 'moon') return 1;
  const byMoon = 1 - smooth(-7, -2, sunEl);                     // the moon's light taking over from the sun's (as moonK)
  const moon = smooth(-2, 8, moonEl) * smooth(0.08, 0.4, moonLit);
  return 1 - byMoon * (1 - moon);
}

/** The palette a skin uses. */
export function dayKind(skin: string, world: string): DayKind {
  if (skin === 'moon' || world === 'moon') return 'moon';
  if (skin === 'jupiter' || world === 'jupiter') return 'jupiter';
  return skin === 'candy' ? 'candy' : 'earth';
}

/** The lowest the scene's direct light comes from, so shadows stay on the shadow map (degrees). */
export const MIN_LIGHT_UP = 20;

/**
 * Where the scene's light comes from, as an offset from what it lights (like SkyView.sunAt): the sun's compass
 * direction turned so that at solar noon it comes from `design`'s, at a height that climbs from MIN_LIGHT_UP at sunrise
 * to `design`'s at noon; after dusk the moon's direction (or, with the moon down, a high glow from the north side).
 * `sunLit` picks sun or moon. Writes into `out`.
 */
export function lightFrom(sky: SkyTime, design: THREE.Vector3, sunLit: number, southern: boolean, out: THREE.Vector3, nightFrom?: THREE.Vector3): THREE.Vector3 {
  const len = design.length(), dAz = Math.atan2(design.x, -design.z), dUp = Math.atan2(design.y, Math.hypot(design.x, design.z));
  const noonAz = southern ? 0 : Math.PI, min = MIN_LIGHT_UP * RAD;
  const turn = (az: number) => dAz + az - noonAz;
  const set = (v: THREE.Vector3, az: number, up: number) => v.set(Math.sin(az) * Math.cos(up), Math.sin(up), -Math.cos(az) * Math.cos(up));
  if (sunLit) {
    const k = Math.max(0, Math.min(1, sky.sun.el / Math.max(sky.noonEl, 10 * RAD)));
    set(out, turn(sky.sun.az), min + (Math.max(dUp, min) - min) * Math.sin(k * Math.PI / 2));
  } else if (nightFrom) {
    // A fixed night light (the Earth's glow on the Moon): from its compass direction, 25 degrees up.
    const az = Math.atan2(nightFrom.x, -nightFrom.z);
    set(out, az, 25 * RAD);
  } else {
    // The moon where it is (held between 25 degrees and the day's own light height), blending into a high glow when it is down.
    const w = smooth(-3 * RAD, 6 * RAD, sky.moon.el);
    set(out, turn(sky.moon.az), Math.max(25 * RAD, Math.min(sky.moon.el, Math.max(dUp, 25 * RAD))));
    set(tmpV, dAz + Math.PI, 55 * RAD);
    out.multiplyScalar(w).addScaledVector(tmpV, 1 - w).normalize();
  }
  return out.multiplyScalar(len);
}
const tmpV = new THREE.Vector3();

/**
 * A direction in the scene (unit) for a compass direction and height in the real sky, turned as the light is (solar
 * noon's direction is `design`'s compass direction).
 */
export function sceneDir(az: number, el: number, design: THREE.Vector3, southern: boolean, out: THREE.Vector3): THREE.Vector3 {
  const a = Math.atan2(design.x, -design.z) + az - (southern ? 0 : Math.PI);
  return out.set(Math.sin(a) * Math.cos(el), Math.sin(el), -Math.cos(a) * Math.cos(el));
}

/**
 * Where the sun is drawn in the sky (a unit direction): the light's compass direction, at the real height until it
 * reaches `drawnUp` (radians, the skin's sun height: the camera rarely sees higher), then held there.
 */
export function sunDrawnAt(sky: SkyTime, design: THREE.Vector3, drawnUp: number, southern: boolean, out: THREE.Vector3): THREE.Vector3 {
  const dAz = Math.atan2(design.x, -design.z), az = dAz + sky.sun.az - (southern ? 0 : Math.PI), up = Math.min(sky.sun.el, drawnUp);
  return out.set(Math.sin(az) * Math.cos(up), Math.sin(up), -Math.cos(az) * Math.cos(up));
}
