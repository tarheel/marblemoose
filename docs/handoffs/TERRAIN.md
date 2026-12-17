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
