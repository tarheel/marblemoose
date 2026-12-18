/**
 * The realistic Moon (Moon at the Nice and Best graphics levels): its files and the numbers that go with them. No three.js
 * here, so tests can check it in Node. The files are made by tools/moon/build.py (sources and licences in
 * docs/handoffs/MOON.md) and served from public/moon/.
 */

/** Under public/: where the files are. */
export const MOON_DIR = 'moon/';

export interface MoonFile { file: string; w: number; h: number; bytes: number; from: 'nice' | 'best'; srgb: boolean }

/** Every file, its size in pixels and bytes (checked by test/moon.test.ts against public/moon/), and the lowest level that uses it. */
export const MOON_FILES = {
  regolith: { file: 'regolith.webp', w: 1024, h: 1024, bytes: 184376, from: 'nice', srgb: true },
  rock: { file: 'rock.webp', w: 1024, h: 1024, bytes: 149164, from: 'nice', srgb: true },
  rubble: { file: 'rubble.webp', w: 512, h: 512, bytes: 78784, from: 'nice', srgb: true },
  kit: { file: 'kit.webp', w: 768, h: 512, bytes: 14566, from: 'nice', srgb: true },
  earth: { file: 'earth.webp', w: 512, h: 512, bytes: 74534, from: 'nice', srgb: true },
  stars: { file: 'stars.bin', w: 0, h: 0, bytes: 50424, from: 'nice', srgb: false },
  regolithN: { file: 'regolith_n.webp', w: 512, h: 512, bytes: 109192, from: 'best', srgb: false },
  rockN: { file: 'rock_n.webp', w: 512, h: 512, bytes: 53888, from: 'best', srgb: false },
} satisfies Record<string, MoonFile>;
export type MoonName = keyof typeof MOON_FILES;

/** The most the realistic Moon may download, compressed (about 1 MB a skin is the aim; 3 MB the most). */
export const MOON_BUDGET = 1024 * 1024;

/**
 * The ground's photos on the ground: units across one picture. The regolith is the main ground (its small craters are
 * baked in, lit from the Moon's sun; see tools/moon/build.py), rock on slopes, rubble low down, and the regolith again,
 * lighter, on high ground (the Moon's highlands are brighter than its dark plains). `gain`: each photo's brightness.
 */
export const MOON_GROUND = { regolith: 9, rock: 9, rubble: 4, high: 11, gain: { regolith: 1.0, rock: 1.0, rubble: 0.95, high: 1.25 } };

/** The kit (kit.webp, 768 by 512): where each surface is, in pixels from its top left. */
export const KIT = { w: 768, h: 512, gold: [0, 0, 256, 256], dark: [256, 0, 256, 256], skin: [512, 0, 256, 256], panel: [0, 256, 256, 256], white: [256, 256, 256, 256], mesh: [512, 256, 256, 256] } as const;

/**
 * The stars (stars.bin, from the Yale Bright Star Catalogue to magnitude 6.5): 6 bytes a star, little-endian: right
 * ascension (uint16, 0 to 65535 for 0 to 24 h), declination (uint16, 0 to 65535 for -90 to +90 degrees), magnitude
 * (byte / 30 - 1.5) and colour temperature (byte * 100 + 2000 kelvin).
 */
export const STARS = { bytesPer: 6, magOf: (b: number) => b / 30 - 1.5, kelvinOf: (b: number) => b * 100 + 2000 };

/** Reads stars.bin: per star a unit direction (equatorial: x toward 0 h, y toward the north pole), its magnitude and temperature. */
export function readStars(buf: ArrayBuffer): { dir: Float32Array; mag: Float32Array; kelvin: Float32Array } {
  const v = new DataView(buf), n = Math.floor(buf.byteLength / STARS.bytesPer);
  const dir = new Float32Array(n * 3), mag = new Float32Array(n), kelvin = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * STARS.bytesPer;
    const ra = v.getUint16(o, true) / 65535 * Math.PI * 2, dec = (v.getUint16(o + 2, true) / 65535 * 180 - 90) * Math.PI / 180;
    dir[3 * i] = Math.cos(dec) * Math.cos(ra); dir[3 * i + 1] = Math.sin(dec); dir[3 * i + 2] = -Math.cos(dec) * Math.sin(ra);
    mag[i] = STARS.magOf(v.getUint8(o + 4)); kelvin[i] = STARS.kelvinOf(v.getUint8(o + 5));
  }
  return { dir, mag, kelvin };
}

/** A star's colour from its temperature (a blackbody, roughly; 1 at its brightest channel). */
export function starColor(k: number): [number, number, number] {
  const t = k / 100;
  const r = t <= 66 ? 1 : Math.min(1, Math.max(0, 1.2929 * Math.pow(t - 60, -0.1332)));
  const g = t <= 66 ? Math.min(1, Math.max(0, 0.3901 * Math.log(t) - 0.6318)) : Math.min(1, Math.max(0, 1.1298 * Math.pow(t - 60, -0.0755)));
  const b = t >= 66 ? 1 : t <= 19 ? 0 : Math.min(1, Math.max(0, 0.5432 * Math.log(t - 10) - 1.1962));
  // Paler than a blackbody: to the eye, and in photos, stars look nearly white with a tint.
  return [0.45 + 0.55 * r, 0.45 + 0.55 * g, 0.45 + 0.55 * b];
}
