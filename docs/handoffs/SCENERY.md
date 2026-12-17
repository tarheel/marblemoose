# Scenery skins

Written 2026-12-17 (Pacific) on `stream/terrain-skins`. The second layer of the terrain design (docs/handoffs/TERRAIN.md, section 10), after the owner said he would like to experiment with scenery skins. Statements are facts unless marked **(speculation)**.

## What was built

A skin is a look for the world: drawing only, no physics, never in the way of building. Chosen in Settings, Scenery (one picture button per skin), kept on the device in the settings (`skin` in `marblemoose.settings`), not with the run. Choosing one changes the look at once; the run, the physics and the save are untouched.

| Skin | Props (kinds) | Palette |
|---|---|---|
| Meadow (default) | round tree, pointed tree, bush, flower patch, rock, hay bale, fence (7) | the game's look before skins, unchanged |
| Desert | tall cactus, round cactus with a flower, red rock stack, dry bush, bleached log, red rock (6) | warm peach sky, sandy ground, red rock on slopes |
| Snow | snowy pine, bare tree, snowman, ice rock, snow drift (5) | pale blue sky, white ground with blue-gray hollows, gray rock |
| Moon | crater (a low ring), boulder, small rocks, lander, antenna (5) | black sky with the stars view.ts already had, gray ground |
| Candy | lollipop, gumdrop (six colors), candy cane, cotton candy tree (four colors), peppermints (5) | pink sky, mint ground, lilac "rock" |

All shapes are original and generic; the lander and antenna have no flags or markings, and nothing has a face except the snowmen (two coal eyes, a carrot).

### Code

- `src/core/scenery.ts` (no three.js, runs in Node): `SKINS` (id, name, palette, prop kinds with height, footprint, weight, group size, spread, steepest slope, cap, nearest distance, whether it lies along the ground), `placeProps(skinId, terrain)` and `hiddenBy(props, skinId, run)`.
- `src/scenery3d.ts`: the models (merged primitives with a color per vertex, flat-shaded) and `SceneryView`, one InstancedMesh per kind. It places once per skin and land; when the run changes it only rewrites the shown instances' matrices (`count` shrinks to the shown ones).
- `src/view.ts`: `setSkin(id)`, one call in `setRun` (`this.scenery.update(skin, run)`), `setWorld` reads the palette, and the shaped ground is rebuilt with the palette when the skin changes.
- `src/terrain3d.ts`: `buildGround` takes the palette. Added sand within 0.8 above the water and snow from 12 above the start (full at 15, not on rock); neither can show yet (no map has water or ground that high), so Meadow is unchanged.
- `src/sceneryPanel.ts`, a few lines in `src/main.ts`, `src/settings.ts` (`skin`), `src/style.css` (two lines). `test/music.test.ts`'s settings round-trip got the new field.
- Not touched: `run.ts`, `pieces.ts`, `machines.ts`, `sim.ts`, `sweep.ts`, `terrain.ts`.

### Meadow is unchanged

Meadow uses the Earth look from view.ts (`LOOK`) exactly as before, and its palette holds the same numbers (checked by the test). The world buttons' Moon and Jupiter looks still apply under Meadow if they are ever turned back on; any other skin brings its own sky and light whatever the world. Checked by pixels: the demo run on Flat and on Rolling hills, rendered on `origin/main` and on this branch with the props hidden, are identical (difference 0 everywhere). With props, Meadow of course looks different: it has trees.

### Placement

- From a seeded random (mulberry32) keyed on `skin:map:seed`, so the same skin and land always give the same props (tested).
- Groups (a grove, a patch) are dropped at a distance `10 + 140 u^2` from the start, and those past 45 are kept only with probability `(45/d)^1.5`: dense round the run, sparse far out (tested: more than 4 times as dense within 40 as from 90 to 150). Up to 900 tries, capped at 320 props. Every land tried reaches the cap.
- A prop needs: no ground under its footprint within 0.3 of the water; the ground's rise across its footprint at most its kind's slope; room from every prop placed before it. Its base is the lowest ground under its footprint (center, 16 rim points and every grid point inside), sunk 0.03, so no edge floats. Kinds that lie (flowers, fence, log, drift, crater, small rocks) are sheared onto the ground's slope instead (verticals stay vertical).
- None within 10 of the start (the level pad). Fences, rock stacks, landers and antennas only from 20 to 26 out; hay bales, fences, logs, snowmen, landers and antennas are capped (18, 10, 12, 8, 2, 4).

### What a run hides

Worked out from what `Run` exposes, with no change to it:
- Track: `run.swept` samples, about every 0.5: hidden within the trough's outside (R + WALL = 0.57) plus 1.0 plus the prop's footprint, in plan. In plan means the supports under the track are covered too.
- `run.occluders` (each mechanism's and station's room, and the finish tub): within its radius plus 1.0 plus the footprint.
- `run.lines` (railways and coasters): within 2.6 + 1.0 of the line's middle, and 2.5 more round the samples of its stations (buildings, platforms).
- Sight: hidden if the prop's top reaches above a cone rising 0.5 per unit (about 27 degrees) from anything built within 40, measured from the prop's near edge. The usual camera looks down at about 34 degrees (`phi` 0.98), so from any side a prop under that cone cannot come between it and the run.
- Cost: about 0.2 to 4 ms for the demo run (Node), so it is simply redone on every `setRun`.

## Hooks for disasters

Added 2026-12-17 (Pacific), agreed with the disasters stream. Drawing and ground only; nothing here changes the run or its save.

- `view.scenery` is the `SceneryView` (src/scenery3d.ts):
  - `props(): ShownProp[]`, the props shown now: `{ id: number; kind: string; group: 'tree' | 'plant' | 'rock' | 'other'; x: number; y: number; z: number; h: number; r: number }`. `id` is the prop's place in `placeProps`' list, so it is the same for the same skin and land; `kind` is the skin's kind id (`tree`, `saguaro`, ...); `(x, y, z)` is its base; `h` its height and `r` its footprint radius, at its size. Groups are in `PROP_GROUP` (src/core/scenery.ts): trees, pines, logs, bare trees, lollipops, canes and cotton candy trees are `tree`; bushes, flowers, cacti, dry bushes and gumdrops `plant`; rocks, rock stacks, ice rocks, boulders and small rocks `rock`; hay, fences, snowmen, drifts, craters, landers, antennas and round sweets `other`.
  - `take(id: number): THREE.Mesh | null`: takes the prop out of the instanced scenery and returns a mesh of its own at its place (position = base, quaternion = its turn, uniform scale = its size; tint in the material's color; a lying prop's slope shear baked into the geometry), casting a shadow if its kind does. The caller adds it to the scene, and owns and disposes its geometry and material. Null for an unknown id, a prop hidden by the run, or one already taken or hidden.
  - `hide(id: number): boolean`: the same with no mesh. False if it was not shown.
  - `restore(): void`: everything taken or hidden comes back. A change of skin or land restores too. `update` (every `setRun`) does not: props stay gone while a wreck stands, so call `restore()` on Rebuild.
- `cutTrench(terrain: Terrain, points: { x: number; z: number }[], width: number, depth: number): Terrain` (src/core/terrain.ts): a new Terrain (same id, seed, water and outer level; its own grid; on Flat a grid of zeros over the usual reach) with a U-shaped trench along the polyline: a level floor `depth` down across the middle (at least 1 either side of the line, or 0.35 of the half width), sides sloping straight up to `width / 2` from the line. Width is at least 4 (`TRENCH.minWidth`), so it shows on the 2-unit grid. Never inside the level pad: the cut fades in from 13 to 17 from the start (`TRENCH.pad`, `TRENCH.padOut`). The terrain passed in, its cached map and every pinned checksum are unchanged. Cutting along a line through water makes the water show in the trench where it dips below the water level (one water sheet everywhere).
- `view.setGround(terrain: Terrain): void` (src/view.ts): draws only the ground mesh and water for that terrain. The run, supports (they still reach the run's own ground), the props' places and the camera are not touched; the camera's floor follows the shown ground. It stays through `setRun` until the run's land changes; pass `run.terrain` back to close the trench. Props standing over a trench keep their height: hide them with `props()` and `hide` if they would float.
- `sim.setTerrain(terrain)` (unchanged) can be called mid-race: it swaps the ground collider and resets `sim.water` to the terrain's level (a flood sets it again every step). Marbles never sleep (`setCanSleep(false)`), so one resting where a trench opens falls in at once. Tested: test/terrain.test.ts, "a marble resting on the ground falls into a trench cut under it mid-race". sim.ts was not changed.
- Tests: test/scenery.test.ts "hooks for disasters" (ids, groups, take/hide/restore bookkeeping through `update` and a change of skin, and that a taken lying prop's mesh puts every vertex where the instanced prop had it; SceneryView runs in Node without WebGL), test/terrain.test.ts "trenches".

## Skies (2026-12-17)

Each skin has its own sky (`src/sky3d.ts`, `SkyView`, `view.sky`), drawing only, timed by the view's own clock (it runs while building and stops when the page is hidden, with the frame loop).

- A dome (a sphere of radius 2000 carried with the camera, drawn first, writing no depth) with a gradient from the horizon to the top. The horizon is the skin's fog color, so far ground melts into the sky. The sun is drawn into the dome in the compass direction the scene's light comes from (`SKY_LOOKS[skin].sunAt`, the light's offset, which view.ts now reads), so it stands on the side shadows point away from. It is drawn lower than the light itself (10 to 20 degrees up): the orbit camera always looks down at its target and never sees more than about 17 degrees above the horizon, so a sun at the light's real height (about 58 degrees on Meadow) could never be seen. Meadow's light offset is unchanged (22, 60, 26), so its ground, props and shadows look as before; Desert's light is lower (40, 34, 46: longer shadows), Snow's a little lower (30, 46, 36).
- **Meadow**: blue gradient, a pale yellow sun with a soft glow, 26 puffy low-poly clouds drifting slowly round, and now and then (40 s of every 75) a flock of five birds circling far off the way the camera looks when they come, flapping.
- **Desert**: warm hazy gradient, a big low orange-yellow sun with a wide glow, 9 thin flat clouds, a vulture gliding in wide circles (70 s of every 90), flapping now and then. Heat shimmer was not tried: it needs a post-processing pass or a refracting sheet, and neither is cheap.
- **Snow**: pale gray-blue overcast gradient, a faint sun disc, 22 pale clouds, and 400 snowflakes falling and swaying round the camera (one `Points`, moved entirely in the vertex shader, wrapped in a 40 by 26 by 40 box round the camera and faded out from 15 to 19 away and within 4, so none is a big blob in front of the lens; with 400 it is a light flurry, not a storm; round opaque flakes, so nothing needs sorting against the see-through track).
- **Moon**: black sky with the stars view.ts already had, a blue-and-white home planet low in the sky ahead of the usual view (seas, a few lands, cloud streaks and ice caps painted once on a canvas, lit from the sun's side), meteors streaking down across the sky now and then (up to three, every 5 to 14 s each, added light, fading in and out over 1.1 s), and a saucer (a lens-shaped hull, a clear dome, ten chasing lights; no beam) gliding across far off every 50 to 90 s, taking 26 s.
- **Candy**: pink-to-lavender gradient, 22 cotton-candy clouds in pink, blue, lilac and cream, and a see-through rainbow standing far off ahead of the usual view. Falling sprinkles were left out: the ground already has many small bright things, and more would clutter it.
- Everything in the sky but the birds and the snow is carried with the camera and stands 400 to 2000 away, so it cannot come between the camera and the run. Disasters do not change the sky. `view.sky.setStorm(k)` (0 to 1) fades the sun and grays the sky and clouds; nothing calls it today: it is there for the disasters stream if it wants it.
- Counts (the sky's own, draw calls and triangles, with the camera low enough to see it): Meadow 3 draws, 15,530 triangles (the dome about 1,000, clouds 14,560, birds 10); Desert 3, 6,002; Snow 3, 13,280 and 400 points; Moon 6 (dome, planet, meteors, the saucer's hull, dome and lights), 3,414; Candy 3, 14,048. Per frame the sky sets a few uniforms and at most 16 instance matrices and colors, with no allocation (read in the code: `update`, `flyBirds`, `flyMeteors`, `flyUfo` use only preallocated objects).
- Tried and dropped: the sun at the light's own height (never on screen); clouds lit by the scene's lights (their undersides took the ground's green bounce light and looked gray-green: they are now unlit, with the shading painted on); 700 flakes in a 90-wide box (too sparse to see; 400 in a 40-wide box show as well).
- Checked in headless Chromium (software rendering), each skin with the demo run from a low camera; pictures in the project files' terrain folder (sky-*.png). Not checked: an iPad; the ride view (which looks higher and would show the sun, clouds and saucer from below); the fog color against the dome on maps with high ground at the far edge.

## Passers-by (2026-12-17)

Animals and other small figures that wander through the scenery and never touch the run. Drawing only: no physics bodies, no effect on marbles, the race or saves. Logic in `src/core/wander.ts` (no three.js; tested in Node), drawing in `src/life3d.ts` (`LifeView`, `view.life`), a few lines in view.ts and one in main.ts (a floating marble is passed to `view.life.notice(x, z)`).

- Who: Meadow: deer (a group of 2 or 3 that stops to graze, heads down, and trots off at the end), rabbits (hopping, stopping), butterflies (past flower patches, flapping, bobbing). Desert: tumbleweeds (roll and bounce the wind's way, which is fixed per land), a lizard (scurrying with a body wiggle), a tortoise (very slow, head poking). Snow: a yeti (round, white, rosy cheeks and a smile; trudges, and when it stops to look at the run it waves), penguins (2 to 4, waddling, now and then sliding on their bellies). Moon: aliens in twos and threes (round bodies in green, purple or teal, two antennae with yellow tips, big eyes; bouncing walk), a six-wheeled rover. Candy: a rainbow gummy snake that inches along (a hump runs down its body), gingerbread walkers with white icing. On every skin but the Moon, wherever the water is deep enough (the sea round the Island, the Mountain's lake, larger ponds): sharks (a fin, the body seen through the water, a tail that flicks up now and then; gummy blue on Candy) circling, and a fish that leaps now and then. All generic, original shapes.
- Paths: when a party (one figure or a small group walking together) appears, it gets a path laid on the ground: a gently winding line that passes a point of the run (or, 7 times in 10, the point the camera looks at) 16 to 55 away, from far on one side to far on the other, or a loop of radius 5 to 10 in deep water for sharks. Every point must be outside the run's keep-out (`builtPoints` from scenery.ts, the same room round track, supports, mechanisms and lines that hides props, plus the figure's size and 2 more), tall ones (the yeti) also under the same sight cone that hides tall props, off slopes too steep for the kind, out of water and its edge for land kinds, in water at least 1.1 deep (0.6 at the loop's edge) for sharks, and clear of every prop. Up to 80 tries, later ones shorter. Planned in about 0.2 to 1 ms (Node).
- When the run changes: a party whose way ahead is now blocked turns round and goes back the way it came (the group's order is kept); one standing in the new keep-out, or blocked both ways, shrinks away in under a second. Sharks whose loop is blocked sink.
- Sharks and floating marbles: a shark within 30 of a floating marble swims over and circles it 4.5 away (only if the water there allows; tried at most every 2 s), and one that ever comes within 3 of a marble sinks away. Never touching: drawing only.
- A few at a time: at most 3 parties and 5 figures (`MAX`), a new one 3 to 8 s after one is placed, appearing by growing in over 1.2 s (swimmers rise), and leaving by shrinking (swimmers sink) at the end of their walk. They walk through the view over a minute or two: at the usual distance they are small, and most of the time one or two are in sight.
- Motion is procedural, from the distance walked and the figure's age: leg and arm swings, hops, rolls, waddles, the snake's hump, wing flaps, tail flicks. No skeletal animation. Time is the view's own (it runs while building and stops with the frame loop when the page is hidden); nothing depends on the sim clock. Per frame: no allocation (read in the code: `Wander.step`, `move`, `pose`, `LifeView.tick` use preallocated poses, matrices and colors; planning, which allocates a little, happens only when a party appears, every few seconds, and a shark's lure at most every 2 s).
- Cost: one InstancedMesh per part of each kind on the current skin, drawn only while someone of that kind is out: with the limits, at most about 7 draws (plus shadow-pass draws for bodies), usually 3 to 5. Triangles per figure: deer 686, rabbit 410, butterfly 66, tumbleweed 1,196, lizard 302, tortoise 398, yeti 1,048, penguin 580, alien 780, rover 474, gummy snake 1,432, gingerbread 596, shark 112, fish 168; with the limits at most about 3,500 at once.
- Tests (test/wander.test.ts, under a second, no physics): on all five skins (on Rolling hills, Canyon, Mountain, Flat, Island) for 400 s, every figure stays outside the keep-out of the demo run by more than its size plus 1.5, land kinds out of water, swimmers in deep water, never more than 3 parties or 5 figures, and at least two kinds come; sharks and fish come on the Island; a wall built across a walker's way makes it turn back (or leave) and it never reaches the wall, and one built where it stands makes it shrink away; a shark circles a floating marble and never comes within 3 of it; the same seed gives the same walk, and no time means no movement.
- Tried and dropped: paths of a fixed length (many failed on hilly lands and among dense props: deer found a path on 11 of 30 tries on Rolling hills, now 27; later tries are shorter); paths planned only round the run (the passers-by were usually off screen; now most pass near where the camera looks).
- Checked in headless Chromium: every kind close up (a debug camera, from the front and behind), and Meadow and Moon at the usual distance; pictures life-*.png in the project files' terrain folder (the yeti picture shows it waving from in front, so the run is behind the camera; the shark picture shows the island, not the run). Not checked: an iPad; long sessions by eye (only the tests' 400 s); a figure walking in the ride view; passers-by during a disaster (they ignore disasters, and a trench under one only lowers it with the ground).

## Counts

Props per land: 320 on every skin and land tried (Flat, Rolling hills seeds 0, 1, 3). With the demo run on Rolling hills seed 0, about 300 show (15 to 25 hidden).

| Skin | Kinds = draw calls | Shadow-casting kinds (one more draw each in the shadow pass) | Triangles shown, demo run on hills seed 0 |
|---|---|---|---|
| Meadow | 7 | 2 (trees) | 29,624 |
| Desert | 6 | 2 (tall cactus, rock stack) | 37,130 |
| Snow | 5 | 3 (pines, bare trees, snowmen) | 36,086 |
| Moon | 5 | 3 (boulders, lander, antenna) | 28,344 |
| Candy | 5 | 3 (lollipops, canes, cotton candy) | 44,140 |

Triangles per model: tree 148, pine 76, bush 60, flowers 104, rock 72, hay 144, fence 60; saguaro 148, barrel 130, mesa 112, dry bush 120, log 84, red rock 72; snowy pine 124, snowman 478, ice rock 40, drift 128, bare tree 128; crater 180, boulder 72, small rocks 80, lander 312, antenna 156; lollipop 220, gumdrop 100, cane 176, cotton 144, peppermints 144. Only kinds at least 1.2 tall cast shadows; the rest would hardly show one. Props receive no shadows.

For scale: the Rolling hills ground is 64,800 triangles in one draw; the demo run's frame on Rolling hills in headless Chromium (three.js's `renderer.info`, which counts the last pass rendered) was 58 draws and about 160,000 triangles before skins; with skins, 66 or 67 draws and 197,000 (Moon) to 231,000 (Candy) triangles.

## Tests

`test/scenery.test.ts`, under a second, no physics: same skin and land give the same props, another skin or seed others; at most 320 props and 8 kinds a skin, every kind used, caps kept, rich near and sparse far; every prop on the ground (its base nowhere above the ground at 32 rim points, not sunk more than its slope allows, no overlaps); none in or at the edge of water (a hand-made land with a lake, since no map has water yet); for the demo run, a railway run and a coaster run, on Flat and on Rolling hills, no shown prop near the track, a mechanism's room or a line, or above the sight cone; adding pieces only hides more, and taking them off shows them again; every skin's palette complete; Meadow's colors are the old ones; the setting falls back to Meadow.

## Tried and dropped

- Craters as a flat-shaded torus: read as white tires or gears. Then a lathe colored per triangle: the two triangles of each face got different colors, a sawtooth edge. Now one lathe per band, each one color, with the outer slope the ground's own gray.
- A start clear of 8: a cotton candy tree behind the start pen looked as if it stood inside it through the clear walls. Now 10.
- Weight 5 for craters: too many, too regular. Now 3.

## Checked and not checked

Checked: the five skins on Flat and on Rolling hills from the usual camera in headless Chromium (software rendering), one low close view on Meadow and Moon, a railway run on hills and a coaster run on Flat; the Settings section (choosing Moon changed sky, ground and props, saved the setting, left the run and its save alone; after a reload Moon was still chosen); no script errors. Locally: test/scenery.test.ts, test/terrain.test.ts, test/music.test.ts, typecheck and build; the full suite on GitHub.

Not checked:
- Anything on a real iPad: frame rate with the extra 30,000 to 45,000 triangles and up to 10 more draw calls (shadows included), touch in the new section. **(speculation)** If it is slow, the first things to try are no prop shadows and a lower cap.
- Props against water and high ground: no map has them yet. Sand and snow on the ground are written but cannot show.
- The follow camera low down or zoomed in close: the sight rule protects the usual 34-degree view, not a camera dragged down near the ground, where a tree can stand in front of the marble or the camera can end up inside a far tree.
- Long or sprawling runs over many props, and how the hiding looks while a run is built piece by piece (props vanish as the run nears them; nothing fades).
- Under Meadow, the Moon and Jupiter world looks still show trees (the world buttons are set aside, so nobody sees this today).

## For the owner to decide

- Whether a skin should go with the land (a Moon skin with Moon gravity, say) or stay a free choice as now.
- Whether props should fade rather than pop when a piece comes near them.
- The density: 320 props is the cap; Meadow and Snow look full, Moon a little bare.
