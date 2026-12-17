# Terrain: design (approved 2026-12-16)

Written 2026-12-16 (Pacific) by the project thread "Design terrain for approval". This is the write-up the owner asked for before any terrain code. He approved it on 2026-12-16, with every recommendation in section 9; what is built is in Progress at the end. Statements are facts unless marked **(proposed)** or **(speculation)**; "proposed" in sections 2 to 8 now means approved but not yet built.

Read README.md, docs/HANDOFF.md and docs/PARALLEL.md first. Progress notes go at the end of this file.

## 1. What is already agreed (HANDOFF.md, 2026-12-16)

- Preset maps generated from a seed: Flat, Rolling hills, Canyon, Island, Mountain.
- Shaped ground the run has to deal with. Hills block track in the first version. Valleys let a run go lower.
- Track crosses water on supports. The finish is on land.
- Scenery skins are a second layer, after the shapes.
- Tunnels come later. He does want them.

## 2. What the player gets (proposed)

The ground stops being a flat sheet at height 0. A run still starts the same way: the start pen, 10 above the ground under it, heading the same direction. Each map is laid out around that spot, so the start is never somewhere awkward and the first few pieces always fit.

| Map | Shape | What it does to building |
|---|---|---|
| Flat | Today's ground | Nothing. Every existing run and save is a Flat run |
| Rolling hills | Soft hills and hollows, about 5 up and 6 down, a few ponds in the hollows | Low track has to turn or lift now and then; hollows give a little extra height; ponds to cross |
| Canyon | A level plateau with a winding canyon across the way ahead: about 30 wide, 19 deep, a river along its floor | Bridge it, or drop in and follow it: about 19 of extra height to use up before the next lift |
| Island | One island about 150 across, 10 above the sea at the start and sloping to beaches; two islets | Plenty of room on land, then water. Track can run out over the sea, but the finish has to come back to land (or reach an islet) |
| Mountain | The start sits on a ledge on the mountain's side. The summit is behind it (about 20 above the start); ahead the ground falls about 30 to a valley with a lake | The longest run without a lift: about 40 of height instead of 10. The summit blocks the way back |

Rough sketches from a throwaway prototype (not the game's renderer; shapes and sizes only): `terrain-map-sketches.png`, attached in the project thread. Not committed.

Sizes: the shaped part of a map reaches about 170 from the start. Past that the ground runs on level forever at the map's outer height (plain, sea bed, valley floor), so the board stays unbounded.

## 3. Rules (proposed)

One rule changes and one is new. On Flat, every verdict is exactly what it is today.

| Rule | Today | With terrain | Tag |
|---|---|---|---|
| Height above ground | A piece's lowest point must be 0.3 above height 0 | Its lowest point must be 0.3 above the highest ground (or water) anywhere under the piece | "Too low. Add a lift." when the ground under the piece is no higher than where the piece starts; "A hill is in the way. Turn, or lift over it." when it is |
| Finish on land | none | The finish tub must stand on ground that is above the water | "The finish needs dry land." |
| Nothing above 40 | Measured from height 0 | Unchanged: measured from the start pad's ground, not the local ground | too high |

- "Highest ground under the piece" is deliberately cautious: a piece on a slope is judged by the uphill side of its footprint. Pieces are short and slopes gentle, so it costs little. **(speculation)** If a map feels stingy, the track part of the rule can be judged point by point instead.
- Railways and coasters get the same rule through the same number (rails need 0.65 under them, measured from the local ground). A railway over water is a bridge on piers. Nothing else about lines changes.
- Everything except the finish may stand over water: mechanisms, stations and track are on legs, posts or piers that go down to the bed. Water is never deeper than 3, so posts stay a sensible length.
- The way out of "too low" is still an air lift, exactly as today. No map has ground near the height cap in front of the start.

## 4. Water and fallen marbles (proposed)

- Each map has one water level (ponds, river, sea, lake). Water is drawn as one see-through sheet.
- A marble that falls off lands on the real shape of the ground and rolls downhill, by the physics engine, like anything else. A marble that reaches water floats and drifts (a lift and drag force below the water line, the same kind of force as the toilet's swirl). Either way it is out of the race, as a marble on the ground is today.
- The disasters stream's flood needs the same floating. One implementation, in `sim.ts`, used by both (section 7).

## 5. How it fits the code

Facts about today's code:
- Physics ground: one huge box with its top at height 0 (`Sim` constructor, `sim.ts`).
- Drawn ground: one huge plane with a grid texture (`view.ts`).
- The height rule: one line in `Run.check` (`at.y + geom.lowest < GROUND_CLEAR`), `run.ts`.
- Posts, railway piers, coaster lattice and station legs are all drawn down to height 0 (`view.ts`, `rails3d.ts`, `coaster3d.ts`).
- The camera is kept above height 0.6 (`eyeAt` in `vantage.ts`); the clear-view search knows about track and tubs only.
- A save is a list of piece ids, colors, a world and a count (`save.ts`, store version 2).

Proposed:
- **`src/core/terrain.ts`** (new, no rendering, runs in Node). `makeTerrain(mapId, seed)` returns `{ height(x, z), water, outer, grid }`. Heights are generated once onto a grid (2 units a cell, about 181 by 181 points) from a small seeded noise function written here: no new dependency. `height()` reads the grid, so the rule, the physics and the drawing agree exactly. Flat is the same object with every height 0.
- **Generation is frozen.** A saved run is only valid on the ground it was built on. A test pins a checksum of each map's heights; changing a map's shape later means a new map id, never editing an old one.
- **`Run`** takes a terrain (default Flat). `check` uses it for the two rules in section 3. Nothing else in `run.ts` changes; `pieces.ts`, `machines.ts` and `sweep.ts` are not touched.
- **`Sim`** takes the same terrain: a heightfield collider over the grid, and the existing box moved to the map's outer height for everything beyond it. Marbles on the ground are already out of the race, so the engine's known trouble with mesh edges does not matter here. Floating force for marbles below the water line.
- **`view.ts`**: the plane becomes one mesh from the grid, colored per vertex by height and slope (grass, rock, sand at the water's edge, snow up high), no textures; one water sheet. About 65,000 triangles, one draw call.
- **Supports**: every post, pier, lattice and leg is drawn down to `height(x, z)` instead of 0. This is the most scattered part of the work (four files).
- **Camera**: kept above the local ground; hills count as something that can hide the followed marble, so the camera swings or rises in a canyon as it does behind a tub.
- **Saves**: `SavedRun` gains an optional `map: { id, seed }`. Missing means Flat. The store stays version 2; every existing save loads unchanged.
- **Picker**: a "Land" section in Settings with five picture buttons (`panel.section()`, as HANDOFF.md suggests). No new button on the main screen.

## 6. Tests and checks

- All existing tests run on Flat and must pass unchanged. Step 1 below is done only when they do.
- New `test/terrain.test.ts`. Fast, no physics: same seed gives the same ground; the checksum; the start pad is level on every map and seed tried; the demo run fits on every map; the three verdicts in section 3; a Flat run gets identical verdicts with and without terrain; save and load keep the map. With physics, kept small because the suite is at its time limit: one race per shaped map at play gravity, everyone home; one marble dropped on a slope rolls downhill and is counted out; one marble in water floats.
- Wide checks, outside the suite (tools/dev/checks): random runs on every map over many seeds, counting marbles lost, and a count of how often a random builder is left with no piece that fits. That second number is the measure of "the map is not frustrating"; today's Flat number is the baseline.
- Looked at in headless Chrome (tools/dev/shots) for each map.

## 7. Other streams

- **Disasters** is being designed now and was told to keep the ground level behind one function. Step 1 below gives it that function (`terrain.height`, `terrain.water`) on `main` early, while it is still Flat only. Flood: the water line becomes the higher of the map's water and the flood. Meteor craters stay a mark on the ground in the first version; the ground itself does not deform.
- **Train hills** changes how rails climb, in `rails.ts`. Terrain only changes what "under the rails" is measured from, in `run.ts`. Expect one small rebase.
- **Server and gallery**: a shared run needs the `map` field to travel with it. Nothing else.
- **Delete or swap a piece**: re-laying a run must pass the terrain to the new `Run`. One argument.

## 8. Build order (proposed)

Each step merges on its own when tests pass. Implementation by Opus, per the model split.

1. `terrain.ts` with Flat only; `Run`, `Sim`, the view, supports and camera all read the ground through it. No visible change; all tests unchanged.
2. Rolling hills end to end, without water: generator, rule and tags, collider, mesh, supports, camera, Settings picker, saves.
3. Water: ponds on Rolling hills, floating marbles, the finish-on-land rule.
4. Canyon, Island, Mountain, one at a time, each with its wide check.
5. Scenery skins: a separate short write-up first (section 10).

## 9. The owner's answers (approved 2026-12-16)

He approved every recommendation below.

| # | Question | Decision |
|---|---|---|
| 1 | Where does a run start on a shaped map? | Always the same spot, as described in section 2: the map is built around the start (plateau rim, island top, mountain ledge). The alternative, letting the player pick a start spot, is a new kind of control and can wait |
| 2 | What happens to the current run when the player picks another map? | It starts a new run on that map, after asking, as Clear does. The alternative is to re-lay the run on the new ground and cut it off at the first piece that no longer fits, which will usually destroy most of it |
| 3 | One fixed land per map, or many? | Both: each map opens on one checked seed, and a dice button in the Land section makes another. The seed is saved with the run |
| 4 | May mechanisms and stations stand over water? | Yes, on legs. Only the finish needs land, as agreed |
| 5 | Marbles in water | They float and drift and are out of the race |
| 6 | The height cap of 40 | Stays measured from the start, so Mountain and Canyon give extra depth, not extra ceiling |

## 10. Not in the first version

- **Tunnels.** The ground is a height grid, which cannot have holes. **(speculation)** The likely route later: a tunnel piece that cuts a marked corridor out of the grid's collider and mesh and lines it with a tube.
- **Scenery skins.** Trees, rocks, houses and a color palette per theme, placed from the seed, drawn only, never in the way of building (anything under a built piece is hidden). Themes to propose then, in line with the audience: meadow, desert, snow, moon, a railway town. The Earth, Moon and Jupiter looks already in `view.ts` become palettes.
- Ground that changes (craters, landslides), rivers that flow and carry marbles, picking the start spot, a map editor.

## 11. Not checked

- The sketches come from a Python prototype, not from the game. Final shapes will differ in detail.
- Rapier's heightfield collider has not been tried in this repo (version 0.21). If it misbehaves, the same grid as a triangle mesh is the fallback.
- A 65,000-triangle ground has not been measured on an iPad. The fallback is a coarser grid far from the start.
- Whether the cautious height rule makes any map feel stingy. The wide check in section 6 measures it.

## Progress

- 2026-12-16: stream claimed, this design written. Waiting for the owner's answers to section 9.
- 2026-12-16: the owner approved the design and every recommendation in section 9: (1) a fixed start spot, maps built around it; (2) picking another map starts a new run after asking, as Clear does; (3) one checked seed per map plus a dice button for another, the seed saved with the run; (4) mechanisms and stations may stand over water, only the finish needs land; (5) marbles in water float, drift and are out of the race; (6) the height cap of 40 stays measured from the start. Building steps 1 and 2 now (Opus).
- 2026-12-17: step 1 built. `src/core/terrain.ts` has the `Terrain` type (`height`, `highest`, `water`, `outer`, `grid`, `id`, `seed`), `FLAT` and `makeTerrain` (Flat only so far), and `gridTerrain`/`gridHeight` for grid maps. `Run` takes a terrain as a fourth constructor argument (default Flat) and its height rule measures from `groundUnder()` (the highest ground under the piece's samples, within the trough's radius, and under its room blobs); on Flat that is 0, so verdicts are unchanged. A new verdict `hill` ("A hill is in the way. Turn, or lift over it.") is given when that ground is more than 0.5 above the ground where the piece starts. `Sim` takes a terrain (constructor or `setTerrain`): Flat is the same single box as before; a grid map gets a Rapier heightfield plus four boxes round it at `outer`. Posts (view.ts), railway and station piers (rails3d.ts), coaster lattice, single legs and platform legs (coaster3d.ts), and the drum and cymbal stands, trampoline legs, lazy Susan pedestal and Ferris/hamster wheel legs (machines3d.ts) go down to `height(x, z)`. The camera floor (`eyeAt`, and the view's own camera) is 0.6 above the local ground, and `blocked`/`pickVantage` count the ground in the way (`hillBlocks`). `along()` and the game's stray and "inside a mechanism" tests measure from the local ground. Checked: the new terrain tests (including rays cast at a Rapier heightfield of random heights: `height()` agrees to 1e-3, so the heightfield cuts every cell along the diagonal from (ix, iz+1) to (ix+1, iz), with no zigzag), rules and vantage tests locally, typecheck and build, and one headless screenshot of the demo run (unchanged). Not changed: `machines.ts` still counts a marble above 0.6 as still coming to the pile-up gate (a marble resting on a hill stops counting after its 4 s of standing still).
- 2026-12-17: step 1 merged to `main` (`75bdc5e`). On the way, the editing stream's `Run.upTo` (a copy made with `Object.create`) needed `terrain` added to the fields it copies, or edited runs lost their ground.
- 2026-12-17: step 2 built: Rolling hills end to end, without water.
  - **Generator** (`rollingHills` in terrain.ts): seeded gradient noise written there (mulberry32 for the seed, a shuffled 256 lattice, 16 fixed directions, quintic fade), three octaves at wavelengths 64, 32 and 16 (weights 1, 0.45, 0.18). Positive values are scaled so the highest top is exactly 5, negative ones so the deepest hollow is exactly -6; hollows get flatter floors (`t * (1.5 - 0.5 t)`) and low rises stay soft (`t * (0.6 + 0.4 t)`). The start pad: grid points within 13 of the start are 0 (so everything within 10 is exactly level, whatever the triangle), shapes in full from 26. Fading to `outer` (0) between 150 and 176 along x or z. Grid 181 by 181 points, 2 a cell, -180 to 180. Only arithmetic, `Math.floor` and `Math.sqrt` are used, so every browser makes the same heights. About 5 to 20 ms to generate.
  - Measured over seeds 0 to 5: steepest grid slope 0.57 to 0.65 (rise over run), 0.1 to 0.2% of the land steeper than 0.5; 2.6 to 4.3% of the land is below -4.2 (where step 3's ponds will be), in 9 to 12 separate hollows. So ponds at about -4.2 will be a few small ones, not a lake. These numbers are from before the pad was widened by a cell; the change only touches the ring near the start.
  - **Frozen**: `test/terrain.test.ts` pins the default land's checksum (FNV-1a over the float bits): Rolling hills seed 0 is `f6528d62`.
  - **Default seed 0**, chosen by a rules-only check: 40 random runs (the random builder from test/pieces.test.ts, coaster lines included) on each of seeds 0 to 29 and on Flat. Flat: no piece fits at 8.7% of build steps. Seed 0: 6.9%. Over seeds 0 to 29 the share runs from 4.4% to 23.9% (mean about 12%), so the dice can give a stingier land than Flat; what makes the difference is mostly whether a hill or a hollow lies just past the pad. Seed 0 has a hill about 40 to 60 ahead (+3.4), hollows to the sides, and the demo run fits (it fits on every seed tried, since it stays on the pad).
  - **Rule**: `Run.groundUnder` takes `terrain.highest(x, z, r)` at every track sample (r = trough radius plus wall) and every room blob (its own radius); `highest` checks the height at the center, 12 points on the rim and every grid point inside. Tags: "hill" when that ground is more than 0.5 above the ground at the piece's start, else "too low". In a rules-only count (20 random runs on seed 0, before the pad was widened), the strip showed "hill" 1,027 times and "too low" 1,260 times (Flat: "too low" 2,063 times).
  - **Physics**: Rapier heightfield (not the trimesh fallback): heights column by column, rows along z, `FIX_INTERNAL_EDGES`, friction `grip(0.9)` and restitution 0.3 like the old ground box; four boxes round it at `outer`. Rays cast at it agree with `height()` to 1e-3 everywhere, beyond the grid too (tested).
  - **View** (`src/terrain3d.ts`): one mesh of 32,761 vertices and 64,800 triangles, the same diagonal as the physics, vertex colors (deeper green in hollows, yellow-green on tops, a pale stone gray from slope 0.4, full at 0.65, which on this map is only a few small patches), a small fixed speckle, the usual faint grid (5 a square), receives shadows, does not cast them. The level ground beyond is a frame of four rectangles in the same material. Flat still draws the old plane.
  - **Saves**: `SavedRun.map` (`{ id, seed }`, omitted on Flat). `terrainOf` turns a missing or unknown map into Flat. Store stays `v: 2`. The Saves list shows the map's name after the piece count.
  - **Land section** in Settings (`src/landPanel.ts`): Flat and Rolling hills with small drawn icons, and "Another" (a die) for a new seed of the current map (hidden on Flat; its tooltip shows the land's number). With more than the start piece built the first tap turns the button red, "Sure? New run", for 2.5 s, as Clear does. Choosing starts a new run on that land, closes Settings and says "New land! Add a piece." Changing the land empties the Undo history (Undo does not cross a change of ground; Clear is undoable, a land change is not).
  - **Wide check** (outside the suite; `/tmp` copy of the random builder plus a race of 10 at Jupiter's gravity, 24.79): 40 random runs each on Flat and on Rolling hills seeds 0, 1, 2, 3, 77, 4242 and 31337 (3,200 marbles). Flat: 400 of 400 home, none fell. Hills: 2,794 of 2,800 home, none fell to the ground. The 6 not home were one run on seed 2 (start, camelback, straight, long, right, lift, wishing well, bullfrog, lift, finish): six marbles sat still for about 75 s in the bullfrog's pond and exit, 2 above the ground (so not touching it), then went on; all 10 got home after 120 s, past the check's time limit. The same layout with the ground moved far away ran clean in 41 s; the engine's order of events changes with the colliders, so this is most likely a rare bullfrog stall that chaos happened to show, not a terrain fault. Not chased further. Builder steps with no piece that fits, in this check: Flat 6.8%, seeds 0, 1, 2, 3, 77, 4242, 31337: 7.3, 8.1, 14.9, 19.6, 17.3, 8.0, 6.2%.
  - **Looked at** in headless Chromium (software rendering): the demo run on seed 0 from three sides, a long run down into a hollow (posts reach the slope), the Land section, and a script that pressed the die and the Flat button twice each (land changed, save written, no errors). Not checked: an iPad (frame rate with the 65,000-triangle ground, touch), how the camera's hill test feels in play, coasters and railways on slopes (drawn supports were changed but not looked at on a slope).
  - Not changed: `pieces.ts`, `machines.ts`, `sweep.ts`. `stillComing` in machines.ts still treats a marble above 0.6 as on its way; on hills a fallen marble resting on high ground stops counting after its 4 s standing still, as before.
- 2026-12-17: scenery skins (section 10's second layer) built on their own branch, `stream/terrain-skins`: Meadow, Desert, Snow, Moon, Candy; palettes for the ground mesh, the flat ground, sky and lights, and seeded props that make way for the run. Notes in [SCENERY.md](SCENERY.md).
- 2026-12-17: step 3 built: water.
  - **Ponds**: Rolling hills' `water` is now `HILLS.pond` = -4.2 on every seed (heights unchanged: seed 0's checksum is still `f6528d62`). Every seed's deepest hollow is exactly -6, so ponds are at most 1.8 deep. Seed 0: 10 ponds, the nearest a pond of about 450 square units at (1, -41), 41 from the start; over seeds 0, 1, 2, 3, 77, 4242, 31337, 2.4 to 6.6% of the grid is under water and the nearest pond is 22 to 48 from the start.
  - **Rules** (`run.ts`): the height rule's ground is `max(highest ground, water)` under the piece (exact: where any ground under the piece is above the water, that ground is higher anyway); the "hill" test compares with the top of the ground or water where the piece starts (`surface()` in terrain.ts), so a run that came down low over a pond gets "too low", not "hill". The finish needs dry land: every point looked at within the tub's radius (center and two rings of 12, `dry()` in terrain.ts) must be above the water, else `wet`, "The finish needs dry land." (strip tag "water"). Everything else may stand over water; posts and legs already go down to `height()`, the bed. `WOULD` also gained `hill` (it was missing: an edit refused for a hill said "undefined") and `wet`.
  - **Floating** (`sim.ts`): `Sim.water` is the water line, one plain number: `setTerrain` sets it to the map's level, and the disasters stream's flood can raise it (`sim.water = Math.max(sim.terrain.water, surface)`, back to `sim.terrain.water` when it drains). Below it a marble gets a lift and drag each step (`WATER`: float 1.25, drag 2.5, current 0.45): the same shape and numbers as the flood's force on `stream/disasters` (`FLOOD` in its disasters.ts: wet share `(level - y) / 2MR + 0.5`, lift `wet * float * g`, drag `1 - exp(-drag * scale * dt)` toward a current), except that lift and drag are divided by the marble's heft, as the other water and air forces are, so steel rides low and bubble high; and the current is a slow one that wanders with position (`0.45` in the direction `0.11 x - 0.07 z`), so floating marbles drift and end at a shore. Forces only. The disasters stream merged while this was being built: its `Flood` (src/core/disasters.ts) now sets `sim.water` to its surface while it is up (back to the map's level when it drains, or in `dispose`) and keeps only its own current's drag; the lift is the sim's, so there is one floating force and the out-of-the-race tests see the flood's water too. Its `FLOOD.float` is no longer used. test/disasters.test.ts passes.
  - **Out of the race**: `along()` takes the water line (third argument, default the map's) and counts a marble below `max(ground, water) + 0.6` as down; `stillComing` in machines.ts (one line, so a pile-up gate or coaster never waits for a floating marble) now measures from `sim.floor(x, z)` = `max(ground, water)` instead of height 0.6 (the same on Flat; on Rolling hills a marble lying on a hilltop is now out at once instead of after 4 s still); the game's stray tidy-up removes a marble afloat for 3 s (it drifts, so it never "sits still"); test/helpers.ts counts strays from `sim.floor`. `Sim.afloat(m)`: a quarter of the marble under the line.
  - **Drawing** (`terrain3d.ts`): one see-through sheet (opacity 0.78, no depth writes, render order 1) 6000 wide at the water level in the skin's water color; the ground hides it where higher. The bed darkens toward a mix of the water and the hollow's grass with depth. Sand now runs up to 0.6 above the water with a soft edge (0.45 with a hard edge first: a jagged sawtooth at the grid's scale). Looked at on Meadow, Snow, Desert, Moon and Candy: all read as ponds; Moon's is a dark pool.
  - **Sound**: `Sound.splash` (a bandpass hiss and a falling sine plop), played by main.ts when a marble first goes afloat falling faster than 1.5 (scaled by gravity). Not heard by a person.
  - **Tests** (test/terrain.test.ts, no physics unless said): ponds on six seeds within 3 deep; water counts for the height rule (a lake stops a run of chutes about 3 higher than its bed would, with "too low"); the finish is refused over a lake with `wet`, allowed on its shore, and mechanisms are allowed over it; Flat verdicts unchanged; with physics, a marble dropped in seed 0's deepest pond rides at the line (between 0.44 below and 0.22 above it, never on the bed), drifts, and is out (`along`, `stillComing`); a pile-up gate with the water line raised to 2 (as a flood would) lets two racers through and does not wait for the third, floating. That last test fails with the old `stillComing` (height 0.6).
  - **Wide check** (tools/dev/checks/terrain_wide.test.ts, random builder of test/pieces.test.ts with the terrain passed to its coaster-line probe too, 40 runs per land, a race of ten at Jupiter's gravity on each): Flat and Rolling hills seeds 0, 1, 2, 3, 77, 4242, 31337: 3,200 of 3,200 marbles home; none lost to the ground or water, none stranded. So random runs seldom cross a pond low enough to drop a marble in; floating is covered by the tests above. Builder steps with no piece that fits, this builder: Flat 4.4%; hills 13.6, 8.9, 8.0, 24.1, 8.0, 9.4, 6.9%. With the water taken away the hills numbers are the same within 0.4, so water costs the builder almost nothing. These are not comparable with step 2's numbers (6.8% Flat): pieces were added since and the step counting differs.
  - Tried and dropped: judging track point by point (each sample's own bottom against the ground under it, mechanisms as before; exactly today's rule on Flat). On Rolling hills it moved the no-fit share about as much up as down (seed 0: 13.6 to 12.2%, seed 1: 8.9 to 15.9%, seed 3: 24.1 to 13.0%): a more lenient rule lets the builder wander deeper into hollows and get stuck there. Not kept for now; see Canyon.
- 2026-12-17: step 3 merged to `main` (`d35b59a`).
- 2026-12-17: Canyon built (step 4, first map).
  - **Generator** (`canyon` in terrain.ts, sizes in `CANYON`): a plateau at the start's level with a winding canyon across the way ahead. The canyon's middle line is `x = 54 + 13 * (noise(z / 70) + 0.35 noise(z / 23))`, so it crosses 33 to 75 ahead; it is about 38 wide at the rim (the width breathes 12%), 19 deep. Across it: a floor over the middle 58% of its half-width, sloping 0.5 down to the river, then smoothstep walls to the rim (average slope about 2.4, steepest about 3.6). The river: a channel 6 wide cut 1.8 into the floor, water at -19.4, at most 1.4 deep. The plateau rolls only 0.35 either way (1.1 at first: see below), and past the canyon rises up to 6 toward the edge as low hills. Level within 13 of the start (the rim is never nearer than about 20), faded to `outer` 0 from 150 to 176, so the river ends before the edge.
  - **Changes on the way**: a canyon 30 wide with a floor share of 0.34 left a floor 5 wide each side of the river, all sand and rock, and a finish could not stand on it (the tub's footprint met the wall's foot or the river); 32 wide with a step part way up the walls drew messy green stripes along the step. Plateau rolls of 1.1: builder steps with no piece that fits went from about 7 to 15% (the builder runs low over the plateau, and small rises stop it); with 0.35 it is close to Flat's.
  - **Height rule**: the cautious rule (highest ground under the whole piece) is kept. Checked that it leaves the floor buildable: out over the rim on long straights, three spirals down over the river (the last ends 4.6 above the river) and a straight and a finish on the floor beside it (tested). Tried the point-by-point rule again (see step 3): on six canyon seeds the no-fit share moved by -8 to +5 points, no better on average, so not kept.
  - **Walls on a 2-unit grid**: they read as steep rock walls from the usual camera. The rock-grass boundary at the rim and the wall's foot is jagged at the grid's scale (vertex colors), visible but not ugly. Not fixed.
  - **Default seed 9**: the demo run fits on every seed; no-fit share (this builder, rules only) over seeds 0, 1, 2, 3, 5, 9, 11 to 14 with 60 runs each: 14.6, 15.9, 7.9, 15.4, 20.7, 6.3, 8.3, 7.0, 15.4, 14.7%; seed 9 the lowest, and it looks well. Pinned checksum `186bdc70`. The numbers are noisy: with 40 runs (wide check below) seed 0 gave 5.5%.
  - **Camera**: tested that the clear-view search (`pickVantage`, which counts the ground in the way) finds a clear view of a marble anywhere on the run's stretch down in the canyon, from eight starting directions each (every try clear). Not looked at in a moving game.
  - **Wide check** (40 random runs per seed, a race of ten at Jupiter's gravity on each): seeds 9, 0, 5, 2, 77, 4242: 2,399 of 2,400 home, 1 lost to the ground, none to water, none stranded. The one: seed 5, run 17 (start drums curve-r lift duck curve-r pileup claw hamster s-r frog pileup tornado trebuchet finish), all of it on the level ground round the start; one marble fell off at the hamster wheel. The same layout on Flat brought all ten home, so most likely engine chaos (a different ground collider changes the order of events), as with step 2's bullfrog stall. Not chased. No-fit share: 5.9, 5.5, 17.6, 8.5, 5.6, 7.2% (Flat 4.4%).
  - **Tests**: pinned checksum; level pad, water at most 3 deep, demo run fits and the canyon is deeper than 19 with its river, on five seeds; the run into the canyon and its finish on the floor (and `wet` over the river); the camera test; a race of ten down into the canyon at Jupiter's gravity, all home.
  - Icon: a notch in rock with water at the bottom.
- 2026-12-17: Canyon merged to `main` (`965b9f5`).
- 2026-12-17: Island built (step 4, second map).
  - **Generator** (`island` in terrain.ts, sizes in `ISLAND`): the sea at -10 (the start is 10 above it), its bed at -12.5 (2.5 deep), which is also `outer`, so the sea runs on forever. The island's radius is 76 from the start, wandering by up to about 17 (noise read on a circle: `x / r` and `z / r` into the noise, no trigonometry). Across it: level near the start, sloping from 0.3 of the radius down to a beach 0.7 above the sea at 0.92, then the shore drops to the bed by 1.12. Low hills up to 2.2 away from the pad. Two islets, 114 and 124 out in two of sixteen fixed directions at least five apart (so never on the same side), 18 and 14 wide, 5 and 3.5 above the sea. Points within 13 of the start are set to exactly 0 (the profile's sum is not exactly 0 in floating point).
  - **Default seed 0**, checksum `7d6664ed`. Builder steps with no piece that fits (40 runs a seed, rules only, see "metric" below): seeds 0 to 5: 3.6, 4.8, 4.4, 3.7, 4.5, 3.6% (Flat 3.7%). The island is roomy: a random builder rarely reaches the sea in 6 to 14 pieces.
  - **Metric changed**: the wide check now counts only the builder's steps before it starts looking for a place to finish. Before, on the island, the finishing phase (only straights and lifts allowed, the finish refused over the sea) ran 30 steps a run and diluted the share to 1%. Re-measured with the new count: Flat 3.7%, Rolling hills seed 0 6.3%, Canyon seed 9 6.6%. Earlier numbers in these notes use the old count.
  - **Colors** (terrain3d.ts, looks only): grass is lighter on tops and deeper in hollows by height against the average of the ground within 10 grid points (20 units) each way, full at 3 above or below; before, it was height against `outer` with Rolling hills' range, which turned the whole island (and the mountain) the yellow-green of hilltops. Rock now from slope 0.5, full at 0.8 (was 0.4 to 0.65). Rolling hills and Canyon look a little different (their hollows and tops by local relief); looked at, fine.
  - **Tests**: pinned checksum; level pad, sea at most 3 deep, demo run fits, sea all round as `outer`, the island 120 to 190 across, two islets, on five seeds; a run out over the sea on 14 straights, round and back (over 100 track samples over the sea), finish refused while still over the sea; a race of ten on it at Jupiter's gravity, all home.
  - **Wide check** (40 random runs a seed, a race of ten at Jupiter's gravity on each): seeds 0, 1, 2, 77, 4242: 2,000 of 2,000 marbles home, none lost or stranded. Random runs of 6 to 14 pieces seldom reach the sea, so racing over the sea is covered only by the test race (14 straights out and back) and the picture.
