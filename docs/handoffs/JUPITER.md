# Jupiter scenery

Owner's ask (beta-test review 2026-12-18, package G): a Jupiter scene, at Jupiter's gravity. The gravity rule (owner, in
the thread): true planet ratios, all sped up by Jupiter/Earth (2.53) so the Earth scenes keep today's pace; Jupiter
plays at 62.7 (main.ts `applyGravity`, `SKIN_WORLD`), and lifts' air blows harder above 24.79 (sim.ts `FAN_G`).

The concept (my choice, Jupiter has no ground): the run stands on the cloud tops. Cream zone clouds, rusty belt clouds
low down and on steep sides, white ammonia cloud up high; a gap in the clouds (the map's water) shows the dark deep.
Props: storm-cloud towers (12 high, from 32 out), low cloud heaps, red storm ovals and small white ovals lying on the
deck. Passers-by: floaters (made-up drifting gas creatures, after Sagan and Salpeter's 1976 idea) and a probe on its
parachute. Sky: dark blue overhead, tan haze, a small far sun, thin haze bands, Io and Europa (realistic look only).

## Files

- Simple look: `src/core/scenery.ts` (skin, kinds), `src/scenery3d.ts` (models), `src/sky3d.ts` (sky), `src/core/wander.ts`
  and `src/life3d.ts` (floater, probe), `src/sceneryPanel.ts` (icon), `src/studio/songs/index.ts` (Moon's songs reused).
- Realistic look (Nice, Best): `src/real/jupiter.ts`, `src/jupiter3d.ts`, `public/jupiter/` (about 0.12 MB),
  made by `tools/jupiter/build.py`.

| File | Source | Licence |
|---|---|---|
| zone, belt, ice, zone_n, oval, white | NASA/JPL/Space Science Institute, Cassini, "Jupiter Cylindrical Map" PIA07782 (Wikimedia Commons, 1920-pixel rendition) | Public domain (NASA) |
| moons | painted by build.py | none needed |

## Checked

- Headless pictures at Simple and Nice (/mnt/project-files/jupiter/jupiter-scene.jpg). Props at Nice about 84k
  triangles, 4 draws.
- Gravity 62.7: wide check of random runs (see MOON.md, "Moon gravity").

## Not right yet

- The map is only 1920 pixels round, so the ground tiles are soft close up (made-up grain added).
- 2026-12-18 overnight: cloud towers rebuilt as a skirt, a leaning column and a spread anvil of 27 billows (props at Nice
  about 122k triangles); clouds get one of six slight tints per instance. Still smoother than real cumulonimbus.
