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

## Next stages

2. Real stars (public/moon/stars.bin, turned for the place and time) and a drawn moon in its phase on the Earth lands;
   a faint glow on track, start and finish at night; readability check (realistic grass is dark under blue light).
3. Realistic skies: sunset photos per skin if the tinted day photos look wrong.
4. Moon earthshine from the Earth's direction, Jupiter auroras and lightning, glowing sweets on Candy. Realistic Moon and
   Jupiter still shade their Earth and moons from a fixed sun (src/real/moon.ts, jupiter.ts SUN_AT).
5. Glowing prize marbles read `view.day.night`.
