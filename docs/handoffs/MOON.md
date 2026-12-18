# The realistic Moon

Written 2026-12-18 (Pacific) on `claude/project-thread-h9t4od`, project thread "Make Moon scenery realistic". Brief: the project's looks/skins-brief.md. Built on the per-skin seam (docs/handoffs/SCENERY.md, "How to add a realistic skin"). Statements are facts unless marked **(speculation)**.

## What it is

Moon at Nice and Best (Simple unchanged): no air, so a black sky with the real stars and the Earth, one hard sun, light coming up off the grey ground.

- **Ground**: grey regolith (ambientCG Ground091, made grey) with about 95 small craters baked in, lit from the Moon's sun direction (22, 60, 26) so they read at Nice; at Best a normal map adds their bowls and rims. Rock (Rock016, grey) on slopes, fine rubble (Ground002, grey) by water, the regolith again but brighter up high (lunar highlands are lighter than the plains).
- **Sky**: no photo (`sky: null`); today's black gradient dome stays. 8,404 stars from the Yale Bright Star Catalogue (to magnitude 6.5) in their real places, sized and tinted by magnitude and temperature, one Points draw, never twinkling. NASA's Apollo 17 Earth photo on a camera-facing disc where the painted planet was, shaded as a ball lit from the scene's sun (it shows a phase), with a thin air glow on its lit edge. View's own stars, the painted planet and the meteors are hidden (meteors leave no streak without air); the saucer stays (Louis).
- **Light**: the surrounding light is made from a scene of black sky above and sunlit grey ground below (`moonEnvScene`, src/moonSky3d.ts), brighter toward the sun's side. Fog pushed out to 320 to 900 (no haze).
- **Water**: a grey-blue ice sheet (roughness 0.35, opacity 0.93).
- **Props** (src/moonProps3d.ts): craters wear `files.groundMaterial()` so their outer slope melts into the ground; boulders and small rocks are lumpy shapes cut by flat planes (broken rock) with the rock photo; the lander (foil-wrapped stage, panelled cabin, legs, footpads, engine bell, dish) and the antenna (tripod, dish with feed, foil box) wear the kit picture. Triangles per model: crater 616, boulder 340, pebbles about 250, lander 542, antenna 422. Props shown at Nice: 79k to 93k triangles (today's 25k to 29k), 5 draws as before.
- **Passers-by** (src/moonLife3d.ts, `rigs`): realistic grey-green aliens in the aliens' rig (body, glossy eyes, feet; today's per-alien tint shows at a third), a six-wheeled moon buggy with wire-mesh wheels in the rover's. Astronauts (suit, gold visor helmet, boots) are built but need a Moon astronaut species in src/core/wander.ts and a stylized rig in src/life3d.ts (asked of the scenery thread; Louis chose both astronauts and aliens).

## Files (public/moon/, made by tools/moon/build.py; sources' SHA-256 in tools/moon/sources.sha256)

| File | Bytes | From | Source and licence |
|---|---|---|---|
| regolith.webp 1024 | 179,080 | Nice | ambientCG Ground091 (CC0), craters drawn by the script |
| rock.webp 1024 | 149,164 | Nice | ambientCG Rock016 (CC0) |
| rubble.webp 512 | 78,784 | Nice | ambientCG Ground002 (CC0) |
| kit.webp 768x512 | 44,414 | Nice | drawn by the script (foil, panels, paint, alien skin, wire mesh) |
| earth.webp 512 | 74,534 | Nice | NASA Apollo 17 "Blue Marble" AS17-148-22727, public domain, via Wikimedia Commons |
| stars.bin | 50,424 | Nice | Yale Bright Star Catalogue 5th ed. (positions, magnitudes, temperatures: facts), JSON from github.com/brettonw/YaleBrightStarCatalog |
| regolith_n.webp 512 | 108,698 | Best | Ground091 normal map plus the craters' |
| rock_n.webp 512 | 53,888 | Best | Rock016 normal map |

Nice 576,400 bytes; Best 738,986 (0.70 MB of the 3 MB budget).

## Checked and not

Checked in headless Chromium (software rendering): the five maps from the usual camera and a low camera at Nice, before and after (project files moon/moon-before-after.jpg); the Earth and stars from several directions; tests real, scenery, wander, terrain. Headless counts with the demo run on Rolling hills at Nice: 87 draws, 329k triangles (today 86 and 238k).
Not checked: an iPad; Best by eye; passers-by close up in game; disasters on the new props; the ride view.

Known: the gradient dome's soft sun glow stays (shared sky code; an airless sun would be a crisp disc). The baked small craters repeat every 9 units, visible from high up.

## Moon gravity (2026-12-18)

The owner (beta-test review, package G, and in the thread): each scenery plays at its own world's gravity, keeping the
true ratios, but every world sped up by the same factor so the Earth scenes are not slow. The factor is Jupiter's real
gravity over Earth's (about 2.53), so the Earth scenes keep the pace every piece has always been tested at (24.79), the
Moon plays at 4.09 (races about 2.5 times as long as today) and a Jupiter scene would play at 62.7.
`applyGravity(skin)` in main.ts (`SKIN_WORLD`, `FASTER`) sets it on load, on a scenery change (mid-race too: machines
read `sim.g` every step), and around Test scenes. Challenge levels always play at 24.79, as their race-time goals expect.

Wide check (throwaway, 45 random 6-piece runs from every piece but trains, 8 racers, start 20, at 24.79 and at 1.62):
every marble home at both, none fell off. 1.62 is below the Moon's 4.09, so the Moon is covered.

Jupiter's sped-up gravity (62.7) checked ahead of the Jupiter scenery: 60 random runs, 46 clean; all 14 failures had an
air lift, whose fixed air speed could not lift heavy marbles. Fix in sim.ts: above `FAN_G` (24.79) the fan's speed and
grip grow with the square root of gravity (nothing changes at or below it). The 14 runs again: 13 clean, one (duck,
helix, drums, hamster, two lifts) 7 of 8 home with one marble off the track.

## Astronauts (2026-12-18)

The owner wanted both aliens and astronauts on the Moon. Species 'astronaut' in wander.ts PASSERS.moon (land, 1 or 2,
pauses to look) with a stylized three-part rig in life3d.ts (suit, helmet, two boots at the alien feet's pivots),
bounding on both feet in slow high hops; the realistic look's rig is moonLife3d.ts. Picture:
/mnt/project-files/jupiter/passers-by.jpg (top row).


## Ground repetition (2026-12-18)

The regolith tile's baked craters are now radius 3 to 25 pixels (were up to 63) and 170 of them, bright halos only on small
ones: a big baked crater repeated every 9 units and gave the tiling away from high up. Big craters are the crater props.
