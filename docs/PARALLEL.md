# Working in parallel

Several Claude sessions and agents now work on this repo at once (owner's request, 2026-12-16: rapid progress, no long idle stretches). Sessions cannot message each other. The repo is the only channel: these files, branches, and commit messages. Read docs/HANDOFF.md first for how the owner wants work done; this file only covers how streams stay out of each other's way.

## Streams

Updated 2026-12-16, evening. The main session has finished and closed: nothing of its is in progress, and it owns nothing. Everything is open to other sessions or project threads.

| Stream | Branch | Who | Notes file |
|---|---|---|---|
| Volcano screen takes room (a loop or corkscrew straight into a volcano stranded all ten) | `fix/volcano-screen` | merged 2026-12-16 | docs/HANDOFF.md |
| Trebuchet and jack-in-the-box | `stream/pieces-a` | merged 2026-12-16 | docs/HANDOFF.md |
| Delete or swap a piece mid-run | `stream/editing` | merged 2026-12-16 | docs/HANDOFF.md |
| Rocky road; marbles of three weights | `stream/racing` | merged 2026-12-16 | docs/HANDOFF.md |
| Disasters | `stream/disasters` | project thread "Build disasters": all six merged, round 2 merged | docs/handoffs/DISASTERS.md |
| Server and gallery | `server/` in this repo (owner's choice); `stream/gallery` | project thread "Build the gallery and server", in progress | docs/handoffs/SERVER.md |
| Rubber duck and gondola | `stream/pieces-duck-gondola` | project thread "Add rubber duck and gondola pieces", merged 2026-12-17 | docs/handoffs/DUCK_GONDOLA.md |
| Black/white hole | `stream/pieces-hole` | project thread "Add black and white hole piece", done (merged 2026-12-17) | docs/HANDOFF.md pieces section (add a dated note per piece) |
| Claw crane and rocket | `stream/pieces-crane-rocket` | project thread "Add claw crane and rocket pieces", done (merged 2026-12-17) | docs/HANDOFF.md pieces section (add a dated note per piece) | docs/HANDOFF.md pieces section (add a dated note per piece) |
| Train hills | `stream/train-hills` | project thread "Build train hills", in progress | docs/HANDOFF.md section 6 |
| Terrain | `stream/terrain` | project thread "Design terrain for approval": design approved 2026-12-16; steps 1 (ground read through terrain.ts), 2 (Rolling hills), 3 (water: ponds, floating marbles, finish on dry land), Canyon, Island, Mountain and a dice that offers only roomy lands on main 2026-12-17; scenery skins on main 2026-12-17 from `stream/terrain-skins`, with hooks for disasters, skies per skin and passers-by (all merged 2026-12-17); next per the design: tunnels (not started) | a new docs/handoffs/TERRAIN.md; skins: docs/handoffs/SCENERY.md |
| Pinball table: a fuller table (lanes, lights, slingshots) with flippers that sometimes knock a marble back up | `claude/project-thread-2g2gv1` | project thread "Make pinball a fuller game with flippers", in progress | docs/HANDOFF.md pieces section (dated note) |
| Jack-in-the-box: a sudden spring burst instead of a smooth rise; check the jack beside a coaster End station | `claude/project-thread-lc8utl` | project thread "Make the jack-in-the-box burst open", in progress | docs/HANDOFF.md pieces section (dated note) |
| Piece menu in two steps: category tabs above the strip, a `cat` field on each piece | `claude/project-thread-fxgziz` | project thread "Group pieces into a two-step menu", in progress | docs/handoffs/MENU.md |
| Trampoline and drum set apart: one big backyard trampoline that bounces marbles on the spot then flings them; the drum set as a real kit round a stool, marbles bouncing in a curve | `claude/project-thread-d39gg6` | project thread "Make the trampoline distinct from drums", in progress | docs/HANDOFF.md pieces section (dated note) |
| Small leftovers: Ferris wheel throughput, wishing well roof and bucket, a rounder bullfrog | `stream/leftovers` | project thread "Finish the small leftovers" | docs/handoffs/LEFTOVERS.md |
| Volcano looks: a rugged mountain, not a smooth cone (owner, 2026-12-17: "looks more like an upside down filter") | `stream/volcano-looks` | project thread "Add black and white hole piece", in progress | docs/HANDOFF.md |
| Room rule false refusals: Gumball (and Well, Black hole) refused straight after Dominoes or Pile-up with nothing in the way | `claude/project-thread-m6qtbg` | project thread "Explain or fix false no room refusals", in progress | docs/HANDOFF.md (dated note) |

To take an open stream, change its "Who" cell in a commit to `main` before starting, so two sessions do not pick the same one. The agreed mechanisms for the new pieces, and the owner's decisions on terrain, are in docs/HANDOFF.md under "Decisions and queue, 2026-12-16". The brief the main session gives its piece-building agents (requirements, wide checks, what "done" means) is at the end of this file: use it.

Shared core files (`src/core/pieces.ts`, `machines.ts`, `run.ts`, `sim.ts`, `sweep.ts`) have no single owner now. Several streams append to them. Keep changes additive and local to your piece.

If a stream needs a change in a file another stream owns, keep it small and additive (a hook, an event, an exported helper), and say so in the commit message.

## Branches, tests, merging

- Work on your stream's branch. Push often: GitHub tests every branch (the workflow "Test, build and deploy" runs on every push; only `main` deploys). Use that instead of running the 9-minute suite locally when you can: `gh run watch` shows the result. On GitHub the suite runs as four parallel jobs, "test (1 of 4)" to "test (4 of 4)", each taking every fourth test of every file (test/slice.ts); the check "done" is green only when all four and the build pass. To run one slice locally: `TEST_SLICE=2/4 npm test`.
- The owner's standing go-ahead: merge to `main` whenever the tests pass, without asking. To merge: `git fetch origin main`, rebase your branch onto `origin/main`, push the branch, wait for its tests to pass on GitHub, then push it to `main` (fast-forward). If `main` moved meanwhile, repeat. Never force-push `main`.
- After a rebase, rerun the tests even if nothing conflicted. Adding a piece changes which layouts the random-run tests build, and a rule change can change which pieces fit, so another stream's merge can break yours without touching your files.
- Keep the suite fast. It is near 9 minutes in one process (about a quarter of that on GitHub, split four ways); the local command limit is 10. Add few, well-chosen cases. Wide checks (hundreds of races) stay out of the suite: see tools/dev/README.md.

## Where conflicts come from

- Lists that everyone appends to: `PIECES` in `src/core/pieces.ts`, the `buildMachine` switch and `MachineEvent` types in `src/core/machines.ts`, event wiring in `src/main.ts`, the Pieces table in README.md. Add your entry next to related ones, change no neighboring lines, and do not reformat.
- Notes: write progress in your own notes file, not in docs/HANDOFF.md. The main session folds decisions the owner makes into HANDOFF.md.
- `package.json` and the lockfile: say in the commit message when you add a dependency.

## Status

One line per stream, newest first. Update it in the same commit as each merge to `main`.

- 2026-12-17 terrain: passers-by merged (`src/core/wander.ts`, `src/life3d.ts`, `view.life`): deer, rabbits, butterflies; tumbleweeds, a lizard, a tortoise; a waving yeti and sliding penguins; aliens and a rover; a gummy snake and gingerbread walkers; sharks' fins and leaping fish in deep water. Drawing only, at most 3 parties and 5 figures, paths outside the run's keep-out; they turn back or fade when built across. One line in main.ts passes floating marbles to `view.life.notice`. The terrain-skins thread's three pieces are done; next per the design: tunnels (not started).
- 2026-12-17 terrain: skies per skin merged (`src/sky3d.ts`, `view.sky`): a gradient dome whose horizon is the fog color, the sun drawn where the light comes from; Meadow clouds and birds, Desert a big low sun and a vulture, Snow falling snow, Moon a home planet, meteors and a saucer, Candy cotton-candy clouds and a rainbow. `view.sky.setStorm(0..1)` for disasters if wanted (nothing calls it). Next: passers-by.
- 2026-12-17 terrain: scenery and ground hooks for disasters merged: `view.scenery.props()`, `take(id)`, `hide(id)`, `restore()`; `cutTrench(terrain, points, width, depth)` in terrain.ts; `view.setGround(terrain)`. `sim.setTerrain` works mid-race unchanged. Signatures in docs/handoffs/SCENERY.md. Next: skies per skin, then passers-by.
- 2026-12-17 CI: the game's suite now runs on GitHub as four parallel jobs, each every fourth test of every file (test/slice.ts, `TEST_SLICE=k/n`), plus a separate build job; the check "done" gates deploy. Same 720 tests; tests took 5m55s in one job, now about 2.5 to 3.5 minutes per push. `npm test` locally is unchanged.
- 2026-12-17 selection (same thread): a tapped piece gets a stronger pulsing glow with a soft halo and a big bobbing arrow over it (sized to read at any zoom), and the camera eases to it and zooms to fit (`View.showSelected`); tapping a piece stops following a marble.
- 2026-12-17 zoom fix (project thread "Fix zooming back in after zooming out"): pinch and wheel now zoom toward the ground under the fingers or pointer (`groundHit`, `zoomAbout` in vantage.ts; `View.zoom` takes a screen point), not the middle of the view, unless the camera is following a marble or watching a disaster. Before, a pinch's small drift panned far when zoomed out, so zooming back in went toward empty ground away from the run.
- 2026-12-17 terrain: the dice (Settings, Land, "Another") only offer roomy lands: no water and no rise over 2.5 in the half disc ahead of the start out to 40 (`roomy()`, `roll()` in terrain.ts). Default lands unchanged. Numbers and what they do and do not show in docs/handoffs/TERRAIN.md.
- 2026-12-17 terrain: Mountain merged: the start on a ledge, a snowy summit 20 above and behind, the ground falling about 30 ahead to a valley with a lake. All five maps of the design are in. Next: a dice that only offers roomy lands.
- 2026-12-17 terrain: Island merged: one island about 150 across, the start on its top 10 above the sea, beaches, two islets, sea all round; track may go out over the sea, the finish comes back to land. The shaped ground's light tops and deep hollows are now measured against the local average height (so they work on every map), and rock starts at steeper slopes (0.5 to 0.8). Next: Mountain.
- 2026-12-16 main session: volcano screen fix merged. Its railway loading fix was NOT merged, because the train-hills stream fixed the same fault on main first (c8bc1de). The alternative is kept on branch `stream/fixes` (879b419) for the train-hills stream to compare if spills come back: it reuses the coaster station's chute, door and gate for railways, makes the door count the load, gives cars a thick floor and slick walls, and measured 640 of 640 races clean at Jupiter's and Earth's gravity on its own wide check (random lines of 1 to 4 rail pieces, about 30 lead-ins, races of ten), against 266 of 320 for main as of 64fe23c on the same check. Compared with c8bc1de and merged 2026-12-17 (see the train hills line). The main session has no streams left in progress.
- 2026-12-17 terrain: Canyon merged (Settings, Land): a plateau with a winding canyon about 38 wide and 19 deep ahead of the start, a river on its floor; bridge it or drop in and finish on the floor. Default land seed 9. Next: Island, Mountain.
- 2026-12-17 terrain: step 3 merged (water). Ponds in Rolling hills' deepest hollows (heights unchanged), one see-through water sheet in the skin's color, "The finish needs dry land.", marbles in water float and drift and are out of the race. `Sim.water` is the water line, one number a flood can raise; `stillComing` (machines.ts, one line) measures from the ground or water. Next: Canyon, Island, Mountain.
- 2026-12-17 disasters round 2 merged (owner's play-test): disasters aim only at standing pieces, Rebuild asks "Sure?", rubble stays, new lightning (thunder first, forked bolt), heavier hail, a real crater, the tornado lifts pieces and flings them. One dev-only getter added to main.ts. Next: design for toppling, fault lines, tsunami, wildfire, creature horde.
- 2026-12-17 disasters: all six merged (meteor, lightning, earthquake, tornado, flood, hailstorm), with Rebuild. `Sim.breakPieces`, `Sim.rebuild`, and `addFixed` records the piece being built (shared-file changes, additive). The Tornado piece is now named Twister. Two pre-existing fragilities found (railway loading queue, open straight after a corkscrew): docs/handoffs/DISASTERS.md.
- 2026-12-17 terrain: scenery skins merged. Settings, Scenery: Meadow (today's look, unchanged), Desert, Snow, Moon, Candy; a palette per skin (sky, lights, ground colors) and up to 320 seeded instanced props that hide near anything built. Kept on the device, not in the run. Hooks: `setSkin` and one call in `setRun` in view.ts, a palette argument to `buildGround`, `skin` in settings.ts. Notes in docs/handoffs/SCENERY.md.
- 2026-12-17 pieces-duck-gondola: merged. "Gondola" (id `gondola`): a cable car whose cabins lift marbles and tip them out at a top station; gains 5, the most of any piece. "Rubber duck" (id `duck`): a duck ferries marbles across a bath and wobbles them off; uses about 3.7. Feeder gains an opt-in `mend` flag (three rare jam fixes, on for these two only). Wide check clean: 2,264 races and 32 streams, then 522 more with the three-weight racers. Notes in docs/handoffs/DUCK_GONDOLA.md.
- 2026-12-17 train hills: railway loading decided. The `stream/fixes` fix (coaster gate, chute and door; the door counts the load) is merged over c8bc1de's. Shared check, same lines on both: 876 of 880 races clean against 869 of 880; races about 15% slower. Notes in HANDOFF.md section 6, script tools/dev/checks/rail_compare.test.ts.
- 2026-12-17 claw crane and rocket: merged. Pieces "Rocket" (id `rocket`, gains about 3.7: a feeder loads one marble into the cargo bay, countdown, flies up, rolls it out, comes back down) and "Claw crane" (id `claw`, uses about 3.1: a three-finger claw grabs each marble from a pit and drops it in the prize chute, and lets go over the pit one try in five). Wide check clean (1,832 races, 96 streams). Notes in docs/HANDOFF.md, pieces section.
- 2026-12-17 terrain: step 2 merged. Rolling hills (Settings, Land; dice for another seed; map saved with the run), the "hill" tag, heightfield ground, supports to the local ground. No water yet (`terrain.water` is -Infinity on both maps). Next: step 3, ponds and floating marbles.
- 2026-12-17 server and gallery: merged. Server in `server/` (Django, Postgres, Strawberry; own workflow, runs only on server changes; the game's workflow skips server-only pushes). Game side in `src/cloud/`, off until `src/cloud/config.ts` has the server's address, so the live game is unchanged. Hooks: a few lines in main.ts (Saves sheet, one `startCloud` call), optional cloud fields on slots in save.ts, `__GAME_VERSION__` in vite.config.ts. Next: deploy, once the owner's Google Cloud setup is done.
- 2026-12-17 terrain: step 1 merged. `src/core/terrain.ts` (`makeTerrain`, `FLAT`, `terrain.height(x, z)`, `terrain.water`, `terrain.outer`); `Run` (fourth constructor argument), `Sim` (`new Sim(R, terrain)` or `setTerrain`), supports and camera read the ground through it. Flat only, nothing visible changed. Next: Rolling hills.
- 2026-12-17 black/white hole: merged. Piece "Black hole" (id `hole`): a dark funnel; marbles come out one at a time from a white hole further on. Wide check clean (700 races, 100 streams). Notes in docs/HANDOFF.md, pieces section.
- 2026-12-16 main: coaster finished (ride, looks, sounds, polish); settings and music; MIDI song import; branch testing on. Next: racing pieces, train hills, delete/swap, new pieces.
- 2026-12-17 leftovers: wishing well roof, crank and bucket and a rounder bullfrog (looks only) on branch; Ferris wheel throughput not started. Notes: docs/handoffs/LEFTOVERS.md.
- 2026-12-16 disasters: not started. Handoff written.
- 2026-12-16 server: not started. Handoff written. Waiting on the owner for a Google Cloud project and a repo.

## Brief for building a piece

What every new piece must meet (the owner's rule: each piece just works; no trial and error for the player):

- Real physics for marbles: moved only by contact with solid parts, or by air or water acting as a force. No teleporting (the black/white hole is the one agreed exception), no freezing marbles in place. Mechanisms move only their own parts, on timing that scales with the square root of gravity.
- Each fires for a single marble unless the owner said otherwise. Marbles that arrive while it is busy wait, marked `held`, behind a feeder or gate that never closes on a marble.
- Use solid convex shapes, not thin meshes, wherever marbles land hard or crowd. Nothing may pinch a marble against a moving part. Funnels need long gentle tapers. A marble leaving a piece hopping needs a short clear tube. Fast arrivals (after a big drop) must be handled, with an air brake on the way in if needed, as the bullfrog does.
- Tests: the per-piece tests in test/pieces.test.ts pick a new piece up automatically. Add races to test/race.test.ts (`RUNS`, the "a full field gets through" block, the "fast arrivals" block).
- A wide check before calling it done (tools/dev/checks): at least 300 races of ten after about 25 varied lead-ins at Jupiter's gravity (24.79, what the game plays at) and at Earth's, 100 at the Moon's, plus streams of 1 and 25 marbles. Zero lost, stranded or held forever is the target. Report counts honestly.
- Look at it in headless Chrome (tools/dev/shots). It should be charming: the player is a young child.
- Icon, sounds, README Pieces list, and a dated note in docs/HANDOFF.md (mechanism, numbers, lessons, things tried and dropped).
