import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { sunAt, moonAt, sunDay, placeOf, starAt } from '../src/core/sunclock';
import { DayClock, dayLook, dayKind, lightFrom, shadowStrength, MIN_LIGHT_UP, type DayBase, type SkyTime } from '../src/daylight';

const RAD = Math.PI / 180;
/** "HH:MM" local time of `t` in a zone `off` hours from UTC. */
const hm = (t: number | null, off: number) => (t === null ? 'none' : new Date(t + off * 3600000).toISOString().slice(11, 16));
const mins = (s: string) => +s.slice(0, 2) * 60 + +s.slice(3);
/** Sunrise and sunset on a date, local "HH:MM", from local midnight. */
function times(zone: string, date: string, off: number) {
  const d = sunDay(Date.parse(date + 'T00:00:00Z') - off * 3600000, placeOf(zone, off * 60));
  return { rise: hm(d.rise, off), set: hm(d.set, off), noonEl: d.noonEl / RAD };
}

describe('sun clock', () => {
  // Published sunrise and sunset times (US Naval Observatory / timeanddate.com), to within 3 minutes.
  test.each([
    ['America/Los_Angeles', '2026-12-21', -8, '06:55', '16:48'],
    ['America/New_York', '2026-06-21', -4, '05:25', '20:31'],
    ['Europe/London', '2026-12-21', 0, '08:04', '15:54'],
    ['Australia/Sydney', '2026-12-21', 11, '05:41', '20:05'],
  ])('%s on %s: sunrise %s, sunset %s', (zone, date, off, rise, set) => {
    const t = times(zone, date, off);
    expect(Math.abs(mins(t.rise) - mins(rise))).toBeLessThanOrEqual(3);
    expect(Math.abs(mins(t.set) - mins(set))).toBeLessThanOrEqual(3);
  });

  test('the sun rises in the east and stands south at noon in the north, north in the south', () => {
    const la = placeOf('America/Los_Angeles', -480), d = sunDay(Date.parse('2026-12-21T08:00:00Z'), la);
    const rise = sunAt(d.rise!, la), noon = sunAt(d.noon, la);
    expect(rise.az / RAD).toBeGreaterThan(100); expect(rise.az / RAD).toBeLessThan(130);
    expect(Math.abs(noon.az / RAD - 180)).toBeLessThan(5);
    const syd = placeOf('Australia/Sydney', 600), n2 = sunDay(Date.parse('2026-12-20T13:00:00Z'), syd).noon, az = sunAt(n2, syd).az / RAD;
    expect(Math.min(az, 360 - az)).toBeLessThan(25);
  });

  test('the moon is full and new on the right dates', () => {
    for (const d of ['2026-03-03', '2026-08-28', '2026-12-24']) expect(moonAt(Date.parse(d + 'T12:00:00Z'), { lat: 0, lon: 0 }).lit).toBeGreaterThan(0.97);
    for (const d of ['2026-02-17', '2026-08-12']) expect(moonAt(Date.parse(d + 'T12:00:00Z'), { lat: 0, lon: 0 }).lit).toBeLessThan(0.03);
  });

  test('stars: the pole star stands as high as the latitude, due north; Sirius rises and sets', () => {
    const la = placeOf('America/Los_Angeles', -480), t = Date.parse('2026-12-21T08:00:00Z');
    const polaris = starAt(t, la, (2 + 31 / 60) * 15 * RAD, 89.26 * RAD);
    expect(polaris.el / RAD).toBeCloseTo(34.1, 0);
    expect(Math.min(polaris.az, 2 * Math.PI - polaris.az) / RAD).toBeLessThan(2);
    // Sirius (6h45m, -16.7): up at local midnight in December, down at noon.
    expect(starAt(t, la, 6.75 * 15 * RAD, -16.7 * RAD).el).toBeGreaterThan(0);
    expect(starAt(t + 12 * 3600000, la, 6.75 * 15 * RAD, -16.7 * RAD).el).toBeLessThan(0);
  });

  test('a zone not in the table is placed by its offset and region', () => {
    expect(placeOf('America/Los_Angeles', -480)).toEqual({ lat: 34.1, lon: -118.2 });
    const p = placeOf('Asia/Novosibirsk', 420);
    expect(p.lon).toBeCloseTo(105); expect(p.lat).toBe(30);
    expect(placeOf(undefined, 0)).toEqual({ lat: 40, lon: 0 });
  });
});

describe('time of day', () => {
  const base: DayBase = {
    top: new THREE.Color(0x3f93e8), horizon: new THREE.Color(0x8fd0ff), fog: new THREE.Color(0x8fd0ff),
    sun: new THREE.Color(0xffffff), hemi: new THREE.Color(0xffffff), bounce: new THREE.Color(0x9fd8ae),
  };
  const bright = (h: number) => { const D = dayLook('earth', h, 1, base); return D.hemiK * 1.9 + D.sunK * 2.3; };

  test('midday is the land’s own look', () => {
    for (const k of ['earth', 'candy', 'moon', 'jupiter'] as const) {
      const D = dayLook(k, 40, 1, base);
      expect(D.top.equals(base.top)).toBe(true); expect(D.fog.equals(base.fog)).toBe(true); expect(D.hemi.equals(base.hemi)).toBe(true);
      expect([D.sunK, D.hemiK, D.envK, D.veil, D.night]).toEqual([1, 1, 1, 0, 0]);
    }
  });

  test('night is moonlit: darker than day, never darker than a third of it, and dusk is never darker than night', () => {
    expect(bright(-30)).toBeLessThan(bright(30) * 0.5);
    expect(bright(-30)).toBeGreaterThan(bright(30) * 0.3);
    for (let h = -18; h <= 0; h += 0.5) expect(bright(h)).toBeGreaterThanOrEqual(bright(-30) * 0.97);
    expect(dayLook('earth', -30, 1, base).stars).toBe(1);
    expect(dayLook('earth', 10, 1, base).stars).toBe(0);
  });

  test('the light comes from the skin’s own direction at noon, and stays above the lowest height at sunrise', () => {
    const design = new THREE.Vector3(22, 60, 26), out = new THREE.Vector3();
    const sky = (az: number, el: number): SkyTime => ({ sun: { az: az * RAD, el: el * RAD }, moon: { az: 0, el: -0.5, lit: 0.5, phase: 0.5 }, noonEl: 32 * RAD });
    lightFrom(sky(180, 32), design, 1, false, out);
    expect(out.distanceTo(design)).toBeLessThan(1e-6);
    lightFrom(sky(118, 0.5), design, 1, false, out);
    expect(Math.asin(out.y / out.length()) / RAD).toBeCloseTo(MIN_LIGHT_UP + (Math.atan2(60, Math.hypot(22, 26)) / RAD - MIN_LIGHT_UP) * Math.sin(0.5 / 32 * Math.PI / 2), 3);
    // Morning light comes from the east side of noon's: a quarter turn back round the compass.
    const noonAz = Math.atan2(design.x, -design.z), az = Math.atan2(out.x, -out.z);
    expect(((noonAz - az) / RAD + 360) % 360).toBeCloseTo(62, 0);
  });

  test('the chosen times of day land where they should', () => {
    // Midday in Los Angeles (Sunday 2026-12-20, 20:00 UTC); the clock's own zone is the machine's, so pick by its day.
    const now = Date.parse('2026-12-21T20:00:00Z'), c = new DayClock(placeOf('America/Los_Angeles', -480), () => now);
    const el = () => c.sky().sun.el / RAD;
    c.mode = 'day'; expect(el()).toBeGreaterThan(25);
    c.mode = 'morning'; expect(el()).toBeGreaterThan(-1); expect(el()).toBeLessThan(3);
    c.mode = 'sunset'; expect(el()).toBeGreaterThan(-1); expect(el()).toBeLessThan(3);
    c.mode = 'night'; expect(el()).toBeLessThan(-40);
    c.mode = 'real'; expect(c.time()).toBe(now);
  });

  test('each land has its palette', () => {
    expect(dayKind('meadow', 'earth')).toBe('earth');
    expect(dayKind('candy', 'earth')).toBe('candy');
    expect(dayKind('moon', 'moon')).toBe('moon');
    expect(dayKind('meadow', 'jupiter')).toBe('jupiter');
  });
});

describe('shadows at night', () => {
  test('full by day; at night only with a moon up and lit; always on the Moon', () => {
    expect(shadowStrength('earth', 30, -40, 0.1)).toBe(1);
    expect(shadowStrength('earth', -20, -10, 1)).toBe(0);           // no moon in the sky
    expect(shadowStrength('earth', -20, 40, 0.02)).toBe(0);         // a new moon
    expect(shadowStrength('earth', -20, 40, 1)).toBe(1);            // a full moon high up
    expect(shadowStrength('moon', -20, -10, 0)).toBe(1);
  });
});
