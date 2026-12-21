# Day and night

Owner's ask (2026-12-20): the sky follows the real-world time where the player is, with sunrises and sunsets and a
night, on every land (the Moon and Jupiter pretend to share Earth's day). Owner's decisions: the place is guessed from the
device's time zone (no location prompt); a Settings "Time of day" choice, Real time by default; night is moonlit and
easy to build in. Plan doc: https://claude.ai/artifact/3Xu8J66bfvkhES96E3rvsf

## How it works (stage 1, 2026-12-21)

- `src/core/sunclock.ts`: sun and moon position and moon phase for a time and place (low-precision formulas, tested
  against published sunrise tables in test/daynight.test.ts); `placeOf(zone)` maps a time zone to its main city.
- `src/daylight.ts`: `DayClock` (real time, a chosen time of today, or a fast day), `dayLook` (keyframes by the sun's
  height per land kind: earth, candy, moon, jupiter; the day end is always the skin's own colors), `lightFrom` (the
  scene light's direction: the sun's real compass direction turned so solar noon matches the skin's designed light; at
  least MIN_LIGHT_UP high; the moon's direction at night), `sunDrawnAt`.
- `src/view.ts` `applyDay` (each frame): eases the shown sky toward the clock's, sets light colors, fog, stars, and
  multiplies the light strengths (`day.hemiK`, `sunK`, `envK`) under the storm darkening. `view.day.night` (0 day to 1
  night) is for glows (prize marbles). The environment map turns with the sun (`scene.environmentRotation`).
- `src/sky3d.ts` `setDay`: dome colors, drawn sun and glow, cloud tint, rainbow fades at night, photo skies are turned,
  tinted and veiled toward the drawn colors at night (uniforms in `photoSkyMaterial`, dome mode only).
- Settings: `timeOfDay` ('real' | 'morning' | 'day' | 'sunset' | 'night'), Settings section "Time of day". With
  `?debug`, Graphics has a "Fast day" button (a whole day in a minute).
- Pictures: tools/dev/shots/daynight_shot.cjs.

## Stages 2 to 5 (2026-12-21)

- `src/night3d.ts` NightSky: real stars (public/moon/stars.bin, fetched at the first dusk, turned for the time and
  place with `starAt`, the same compass turn as the light), dimmed near the horizon; the moon in its real compass
  direction and phase (lit at the real phase angle toward the sun's side), drawn 4.5 times life size and held at most
  MOON_UP high (the camera sees only the lowest 10 degrees or so), faint by day; Jupiter's night: auroras (a ring of
  curtains over the horizon) and far lightning flares. The view's own scattered stars now show only on the Moon.
- `glowAtNight(material, k, boost?)` and `NIGHT_GLOW`: a material glows in its own colors by k times how dark it is
  (the track's tubes at 0.35, stylized Candy sweets at 0.4; realistic Candy's sugar glass in candy3d.ts). `boost` is
  the caller's own extra (a prize marble in a tunnel: `view.underground(position)`).
- Moon: night light comes from the Earth's direction (earthshine), and sky things shaded by the sun (realistic Moon's
  Earth, Jupiter's moons) follow the light (sky3d setDay updates any `sunDir` uniform in a look's extras).
- Nice and Best: `toneMappingExposure` rises to 1.6 at night (the eye adapting), so realistic lands stay readable.
- MIN_LIGHT_UP is 20 degrees.

## Later ideas

- Night sounds and calmer music after dark (sound and music threads; read `view.day.night`).
- Real sunset photos per realistic skin, if the tinted day photos look wrong on an iPad.
- Lit windows or lanterns on pieces at night.
