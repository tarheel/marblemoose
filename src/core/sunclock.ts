/**
 * Where the sun and the moon are in the sky, for a time and a place on Earth, and the moon's phase. Pure math, no
 * download: the usual low-precision formulas (as in the Astronomical Almanac's short forms and the SunCalc library),
 * good to about a minute for sunrise and sunset and a degree or so for the moon, far finer than the game needs.
 *
 * Angles are in radians. Azimuth is the compass direction, measured clockwise from north (east is π/2). Elevation is
 * the angle above the horizon (negative below it).
 *
 * The place is guessed from the device's time zone (placeOf): no location prompt, nothing leaves the device, and it
 * works offline. Someone far from their zone's main city sees sunrise up to about half an hour early or late.
 */

const RAD = Math.PI / 180;
const DAY_MS = 86400000;
const J1970 = 2440588;
const J2000 = 2451545;
/** The tilt of the Earth's axis. */
const TILT = RAD * 23.4397;

/** A place on Earth, in degrees: latitude north positive, longitude east positive. */
export interface Place { lat: number; lon: number }

/** A thing in the sky: its compass direction and its height above the horizon, in radians. */
export interface SkyPos { az: number; el: number }

/** The moon: where it is, how much of its face is lit (0 new to 1 full), and its phase (0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter). */
export interface MoonPos extends SkyPos { lit: number; phase: number }

/** The sun's height when its top edge touches the horizon, with the air's bending (what sunrise tables use). */
export const SUNRISE_EL = -0.833 * RAD;

const days = (t: number) => t / DAY_MS - 0.5 + J1970 - J2000;
const rightAscension = (l: number, b: number) => Math.atan2(Math.sin(l) * Math.cos(TILT) - Math.tan(b) * Math.sin(TILT), Math.cos(l));
const declination = (l: number, b: number) => Math.asin(Math.sin(b) * Math.cos(TILT) + Math.cos(b) * Math.sin(TILT) * Math.sin(l));
const sidereal = (d: number, lw: number) => RAD * (280.16 + 360.9856235 * d) - lw;

function sunCoords(d: number) {
  const M = RAD * (357.5291 + 0.98560028 * d);
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + RAD * 102.9372 + Math.PI;
  return { dec: declination(L, 0), ra: rightAscension(L, 0) };
}

function moonCoords(d: number) {
  const L = RAD * (218.316 + 13.176396 * d), M = RAD * (134.963 + 13.064993 * d), F = RAD * (93.272 + 13.22935 * d);
  const l = L + RAD * 6.289 * Math.sin(M), b = RAD * 5.128 * Math.sin(F), dist = 385001 - 20905 * Math.cos(M);
  return { ra: rightAscension(l, b), dec: declination(l, b), dist };
}

/** Compass direction (from north, clockwise) and height of a body at hour angle H, seen from latitude phi. */
function place(H: number, phi: number, dec: number): SkyPos {
  // The formula's own azimuth is measured from the south, toward the west: turn it to the compass's.
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) + Math.PI;
  const el = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  return { az: az % (2 * Math.PI), el };
}

/** Where the sun is at time `t` (milliseconds, as Date.getTime) from `at`. */
export function sunAt(t: number, at: Place): SkyPos {
  const d = days(t), c = sunCoords(d);
  return place(sidereal(d, -at.lon * RAD) - c.ra, at.lat * RAD, c.dec);
}

/** Where a star (right ascension and declination, radians) is at time `t` from `at`; no air bending. */
export function starAt(t: number, at: Place, ra: number, dec: number): SkyPos {
  const d = days(t);
  return place(sidereal(d, -at.lon * RAD) - ra, at.lat * RAD, dec);
}

/** Where the moon is at time `t` from `at`, and how it is lit. */
export function moonAt(t: number, at: Place): MoonPos {
  const d = days(t), m = moonCoords(d), s = sunCoords(d);
  const p = place(sidereal(d, -at.lon * RAD) - m.ra, at.lat * RAD, m.dec);
  // Parallax: the moon is close enough that it sits a little lower than it would seen from the Earth's middle.
  const el = p.el - Math.asin(6378 / m.dist) * Math.cos(p.el);
  const SUN_DIST = 149598000;
  const phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
  const inc = Math.atan2(SUN_DIST * Math.sin(phi), m.dist - SUN_DIST * Math.cos(phi));
  const angle = Math.atan2(Math.cos(s.dec) * Math.sin(s.ra - m.ra), Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra));
  return { az: p.az, el, lit: (1 + Math.cos(inc)) / 2, phase: 0.5 + 0.5 * inc * (angle < 0 ? -1 : 1) / Math.PI };
}

/** A day's sun times from `from` over the next `hours`: sunrise, sunset (null if it does not happen) and the highest moment. */
export interface SunDay { rise: number | null; set: number | null; noon: number; noonEl: number; midnight: number }

/**
 * The sun's day over the 24 hours from `from` (usually local midnight): when it rises and sets (its top edge at the
 * horizon) and when it stands highest and lowest. Found by stepping 10 minutes at a time and halving round each crossing.
 */
export function sunDay(from: number, at: Place, hours = 24): SunDay {
  const step = 10 * 60000, end = from + hours * 3600000, el = (t: number) => sunAt(t, at).el;
  let rise: number | null = null, set: number | null = null, noon = from, noonEl = -Infinity, midnight = from, low = Infinity;
  let t0 = from, e0 = el(t0);
  for (let t1 = from + step; t1 <= end; t1 += step) {
    const e1 = el(t1);
    if (e1 > noonEl) { noonEl = e1; noon = t1; }
    if (e1 < low) { low = e1; midnight = t1; }
    if ((e0 < SUNRISE_EL) !== (e1 < SUNRISE_EL)) {
      let a = t0, b = t1;
      for (let k = 0; k < 20; k++) { const m = (a + b) / 2; if ((el(m) < SUNRISE_EL) === (e0 < SUNRISE_EL)) a = m; else b = m; }
      if (e0 < SUNRISE_EL) { if (rise === null) rise = (a + b) / 2; } else if (set === null) set = (a + b) / 2;
    }
    t0 = t1; e0 = e1;
  }
  return { rise, set, noon, noonEl, midnight };
}

/**
 * Main cities of common time zones, [latitude, longitude] in degrees. A zone that is not here is placed by its UTC
 * offset (15 degrees of longitude an hour) at a latitude typical of its region (REGION_LAT).
 */
const ZONES: Record<string, [number, number]> = {
  'America/New_York': [40.7, -74], 'America/Detroit': [42.3, -83], 'America/Toronto': [43.7, -79.4], 'America/Montreal': [45.5, -73.6],
  'America/Chicago': [41.9, -87.6], 'America/Winnipeg': [49.9, -97.1], 'America/Mexico_City': [19.4, -99.1], 'America/Monterrey': [25.7, -100.3],
  'America/Denver': [39.7, -105], 'America/Phoenix': [33.4, -112.1], 'America/Edmonton': [53.5, -113.5], 'America/Boise': [43.6, -116.2],
  'America/Los_Angeles': [34.1, -118.2], 'America/Vancouver': [49.3, -123.1], 'America/Tijuana': [32.5, -117],
  'America/Anchorage': [61.2, -149.9], 'America/Juneau': [58.3, -134.4], 'Pacific/Honolulu': [21.3, -157.9], 'America/Halifax': [44.6, -63.6],
  'America/St_Johns': [47.6, -52.7], 'America/Puerto_Rico': [18.5, -66.1], 'America/Havana': [23.1, -82.4], 'America/Bogota': [4.7, -74.1],
  'America/Lima': [-12, -77], 'America/Caracas': [10.5, -66.9], 'America/Santiago': [-33.4, -70.7], 'America/Argentina/Buenos_Aires': [-34.6, -58.4],
  'America/Buenos_Aires': [-34.6, -58.4], 'America/Sao_Paulo': [-23.6, -46.6], 'America/Montevideo': [-34.9, -56.2], 'America/La_Paz': [-16.5, -68.1],
  'America/Guatemala': [14.6, -90.5], 'America/Panama': [9, -79.5], 'America/Costa_Rica': [9.9, -84.1], 'America/Indiana/Indianapolis': [39.8, -86.2],
  'America/Kentucky/Louisville': [38.3, -85.8], 'America/Regina': [50.4, -104.6],
  'Europe/London': [51.5, -0.1], 'Europe/Dublin': [53.3, -6.3], 'Europe/Lisbon': [38.7, -9.1], 'Europe/Madrid': [40.4, -3.7],
  'Europe/Paris': [48.9, 2.4], 'Europe/Brussels': [50.8, 4.4], 'Europe/Amsterdam': [52.4, 4.9], 'Europe/Berlin': [52.5, 13.4],
  'Europe/Zurich': [47.4, 8.5], 'Europe/Rome': [41.9, 12.5], 'Europe/Vienna': [48.2, 16.4], 'Europe/Prague': [50.1, 14.4],
  'Europe/Warsaw': [52.2, 21], 'Europe/Copenhagen': [55.7, 12.6], 'Europe/Stockholm': [59.3, 18.1], 'Europe/Oslo': [59.9, 10.8],
  'Europe/Helsinki': [60.2, 24.9], 'Europe/Athens': [38, 23.7], 'Europe/Istanbul': [41, 29], 'Europe/Kiev': [50.5, 30.5],
  'Europe/Kyiv': [50.5, 30.5], 'Europe/Moscow': [55.8, 37.6], 'Europe/Bucharest': [44.4, 26.1], 'Europe/Budapest': [47.5, 19],
  'Africa/Cairo': [30, 31.2], 'Africa/Lagos': [6.5, 3.4], 'Africa/Nairobi': [-1.3, 36.8], 'Africa/Johannesburg': [-26.2, 28],
  'Africa/Casablanca': [33.6, -7.6], 'Africa/Accra': [5.6, -0.2], 'Africa/Addis_Ababa': [9, 38.7],
  'Asia/Dubai': [25.2, 55.3], 'Asia/Jerusalem': [31.8, 35.2], 'Asia/Tel_Aviv': [32.1, 34.8], 'Asia/Riyadh': [24.7, 46.7], 'Asia/Tehran': [35.7, 51.4],
  'Asia/Karachi': [24.9, 67], 'Asia/Kolkata': [22.6, 88.4], 'Asia/Calcutta': [22.6, 88.4], 'Asia/Dhaka': [23.8, 90.4],
  'Asia/Bangkok': [13.8, 100.5], 'Asia/Jakarta': [-6.2, 106.8], 'Asia/Singapore': [1.3, 103.8], 'Asia/Kuala_Lumpur': [3.1, 101.7],
  'Asia/Manila': [14.6, 121], 'Asia/Hong_Kong': [22.3, 114.2], 'Asia/Shanghai': [31.2, 121.5], 'Asia/Taipei': [25, 121.6],
  'Asia/Seoul': [37.6, 127], 'Asia/Tokyo': [35.7, 139.7], 'Asia/Ho_Chi_Minh': [10.8, 106.7],
  'Australia/Perth': [-31.95, 115.9], 'Australia/Adelaide': [-34.9, 138.6], 'Australia/Darwin': [-12.5, 130.8], 'Australia/Brisbane': [-27.5, 153],
  'Australia/Sydney': [-33.9, 151.2], 'Australia/Melbourne': [-37.8, 145], 'Australia/Hobart': [-42.9, 147.3],
  'Pacific/Auckland': [-36.8, 174.8], 'Pacific/Fiji': [-18.1, 178.4], 'Pacific/Guam': [13.5, 144.8], 'Atlantic/Reykjavik': [64.1, -21.9],
};
const REGION_LAT: Record<string, number> = {
  America: 38, Europe: 50, Africa: 5, Asia: 30, Australia: -32, Pacific: -15, Atlantic: 35, Indian: -10, Antarctica: -75, Arctic: 78,
};

/**
 * The place a time zone stands for. `zone` is an IANA name (Intl's resolvedOptions().timeZone); `standardOffsetMin` is
 * the zone's offset from UTC in minutes, east positive, without summer time, used when the zone is not in the table.
 */
export function placeOf(zone: string | undefined, standardOffsetMin: number): Place {
  const z = zone && ZONES[zone];
  if (z) return { lat: z[0], lon: z[1] };
  const region = zone?.split('/')[0] ?? '';
  return { lat: REGION_LAT[region] ?? 40, lon: Math.max(-180, Math.min(180, standardOffsetMin / 4)) };
}

/** This device's place, from its time zone. */
export function devicePlace(): Place {
  let zone: string | undefined;
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { zone = undefined; }
  const y = new Date().getFullYear();
  // Date's offset is west positive; the larger of January's and July's is the zone's standard (winter) time.
  const std = -Math.max(new Date(y, 0, 1).getTimezoneOffset(), new Date(y, 6, 1).getTimezoneOffset());
  return placeOf(zone, std);
}
