# Handoff: disasters

For a separate session. Read README.md, docs/HANDOFF.md (how the owner wants work done; the physics rules and lessons) and docs/PARALLEL.md (how streams share the repo) first. Work on branch `stream/disasters`. Write progress at the end of this file.

## What the owner agreed (2026-12-16)

- Disasters are triggered by the player, at any time, including mid-race. They may wreck the run. That is fine provided the player can reset afterward: a Rebuild button puts the run back exactly as built and returns marbles to the start. The saved build is never changed by a disaster.
- A hit piece breaks: it stops being solid, its model falls apart into tumbling chunks, and marbles on it drop. A race in progress carries on for whoever survives; marbles on the ground do not finish.
- Targets are random to start with, but the randomness must make sure something gets hit (his words). No aiming by tap in the first version.
- The list:

| Disaster | What it does | Pieces |
|---|---|---|
| Earthquake | The ground shakes; a share of pieces crack and collapse at random; marbles are jolted | Some break |
| Tornado | A funnel crosses the board on a path that passes through the run, lifting marbles with real wind and tearing out pieces it crosses | Those in its path break |
| Meteor | Falls from the sky onto a piece, destroys it and its neighbors, leaves a crater mark | Break |
| Lightning | Strikes a high piece and shatters it | One breaks |
| Hailstorm | Giant hailstones fall as real balls and knock marbles off open track | Survive |
| Flood | Water rises; marbles below the line float and drift; low pieces wash out; then it drains | Low ones break |

- Themes that suit the audience: weather and space. Sound for each (synthesized, in the style of src/audio.ts).
- The owner does not need to be told that nobody has listened to sounds. He does want honest counts and plain statements of what was and was not checked.

## Constraints

- Real physics for marbles, as everywhere else: wind, water and shaking act as forces or moving solids; nothing teleports. (Existing examples of forces on marbles: the air lift and tornado piece's flow in `sim.ts`, the toilet's swirl, the volcano's steam in `machines.ts`.)
- A disaster must never corrupt the run: `Run` (the list of pieces) is the source of truth and is not touched. Breaking is sim and view state only. Rebuild is "lay the track again from the run, send marbles home".
- Mechanism pieces (frog, wheel, coaster, trains and so on) are `Machine`s with bodies and state. Decide and document what "breaks" means for each kind: simplest is that the machine is disposed and its fixed parts removed, with marbles it held released as free bodies. Do not leave a kinematic body moving through debris.
- The track's collider is built from the whole run's sweep (`Sim.setTrack`). Find out how to remove one piece's stretch without rebuilding everything every frame, and without leaving open mesh edges that marbles cross (a known engine behavior: see the lessons in HANDOFF.md and COASTER.md about open edges and thin meshes). Capping the broken ends with solid shapes is the pattern used elsewhere.
- Debris is for show. Keep it cheap on an iPad: a few chunks per piece, instanced, short-lived, not colliding with marbles unless that proves both cheap and fun.
- Terrain is not built yet (a later main-session item). Until it is, the ground is flat at height 0: the flood's water line and the meteor's crater are relative to that. Keep the ground level behind one function so terrain can replace it.
- UI: a Disasters button on the main screen that opens a small picker, and Rebuild, which appears after any disaster. The settings panel (`src/settingsPanel.ts`) has sections if a setting is needed. The screen is crowded; add one button, not six.

## Suggested shape (the session may change it; say why)

- `src/core/disasters.ts`: pure logic, testable without three.js. Picks targets from the run with a seeded random source so tests are repeatable; guarantees at least one piece is hit when the run has any piece besides the start; schedules the disaster's phases; applies forces each step; marks pieces broken.
- A small API on `Sim`: `breakPiece(index)`, `rebuild()`, `broken: Set<number>`, and events (`sim.emit`) for the view and sounds.
- `src/disasters3d.ts`: the funnel, meteor, bolt, hail, water, shake and debris.
- Tests (`test/disasters.test.ts`): each disaster always hits something on a variety of runs and seeds; a broken piece no longer holds a marble; rebuild restores colliders, machines and marbles so that a race after rebuild brings all ten home (compare with a fresh sim); the run's saved form is byte-identical before and after; disasters mid-race do not throw or hang; hail leaves all pieces intact; flood only breaks pieces below its line.

## Order

1. Write the design back to the owner (short: what breaking means per piece kind, the UI, anything this file got wrong) and wait for his answer before building. He prefers a written design agreed first for anything this size.
2. Breaking and Rebuild with one disaster (meteor).
3. The rest, one at a time. Merge each when tests pass.

## Progress

- 2026-12-17: stream claimed by a project thread. Design written for the owner in docs/handoffs/DISASTERS-DESIGN.md, waiting on his answers (five questions at its end). Nothing built yet.
- 2026-12-17: the owner answered the design's questions: float; whole lines break; finish unbreakable; the Tornado piece is renamed Twister and the disaster keeps "Tornado"; Rebuild clears and waits for GO.
- 2026-12-17: all six built.
  - Breaking: `Sim.breakPieces` removes the pieces' fixed parts (`addFixed` now records the piece being built; extras carry their piece), disposes their machines, marks their samples dead (skipped when finding a marble's nearest sample, so a broken air lift or loop stops acting), and lays the track's one trimesh collider again without the broken stretches, with a short solid lip under the floor at each new end. `Sim.rebuild` disposes everything and lays the track again from the last `setTrack`.
  - Disaster events go on the disaster's own list (`Disaster.events`), not `sim.events`, so `MachineEvent` and main.ts's "ding" fallback are untouched (the design said otherwise).
  - Numbers are the constants beside each class in src/core/disasters.ts (METEOR, LIGHTNING, QUAKE, TORNADO_STORM, FLOOD, HAIL). The tornado disaster's class is `TornadoStorm`; `Tornado` is still the piece's machine.
  - Hailstones are Rapier balls (radius 0.3, density 0.9) kept on the disaster, not in `sim.marbles`; `Disaster.dispose` removes any left when a disaster is dropped.
  - Checked: test/disasters.test.ts runs each piece-breaking disaster mid-race on six runs (one with a railway, one with a coaster), two seeds each: it always hits something, only breakable pieces, the run's saved form is unchanged, nothing is left on broken track after 3 s, Rebuild restores the machines, and then a race of ten brings all ten home on the five non-railway runs. Hail breaks nothing and leaves no body behind; the flood breaks exactly the pieces under its line. Each looked at in headless Chrome. Not checked: an iPad (frame rate with 30 hailstones), the sounds by ear, how often the earthquake wedges a queue at a feeder.
  - Found, not caused by disasters (main session's areas): (1) a race of ten on `start station rail-l rail rail-r station-end curve-r finish` (start 16, Jupiter) loses a marble at the station's loading queue in about 4 of 120 marbles when nudged slightly (any change in the engine's internal ordering, with no disaster). (2) `start drop corkscrew straight finish` (start 16, Jupiter): a marble is thrown out of the open straight just after the corkscrew (around sample 200; it lands near x 40) in about 1 of 1000 marbles when nudged the same way, and about 14 of 1000 after a break and Rebuild. The race tests pass because each runs one unnudged race.

### Round 2 (2026-12-17, owner's play-test feedback)
- Every disaster aims only at pieces still standing (`breakable(run, sim.broken)`); the picker dims the breakers when nothing is left. Test: "one disaster after another always hits a piece still standing".
- Rebuild asks "Sure?" (a second tap within 2.5 s). Rubble no longer sinks; it stays until Rebuild (oldest go past 900 chunks).
- Lightning: the sky darkens, far thunder at 0.5 s, then a jagged forked bolt (leader, return stroke flicker) and a much bigger crash. Storm clouds overhead while dark.
- Hailstorm: 12 s, stones of mixed sizes up to 0.45, falling on a slant, drawn streaks round the camera, ice piling on the ground (melts 20 s after), a patter roar (`sound.hailStorm`).
- Meteor crater: a draped mesh with a raised ragged rim, scorched rays fading into the grass, thrown rocks, the meteor half buried and glowing as it cools, smoke rising for 18 s. No point light (a new light recompiles every material; it stalled the page).
- Tornado: broken pieces become lengths of tube and post bits that whirl up round the funnel for 2.5 to 5 s, then fly out and land as rubble (`DisasterView.lifted`).
- Agreed with the terrain/scenery thread: scenery hooks `view.scenery.props()/take(id)/hide(id)/restore()`, and `cutTrench(terrain, points, width, depth)` returning a new Terrain for `sim.setTerrain` and `view.setGround` (Rebuild passes the run's own terrain back). Those land on main in a commit titled "Scenery and ground hooks for disasters"; fault lines and scenery reactions build on them.

### Round 3, part 1 (2026-12-17): pieces topple whole (owner approved DISASTERS-DESIGN-3.md; Q1 modest rule)
- `supportsOf`, `standing`, `fallsAfter` in core/disasters.ts: a piece stands alone with 2 posts (or 1 under 4 high), resting on the ground, a mechanism, or start/finish; a stretch of one piece off a standing one, or two between standing ones, is held. `breakNow` also breaks pieces that stood before and not now (`Disaster.fell`, events `break` with `wave` 1-3 and `toward`). The quake's random share is now 1/5.
- Owner asked that pieces not crumble into bits. Drawing (`DisasterView.broke/whole/fall`): a broken piece is a copy of its own meshes that tips toward the gap (or away from a meteor), falls, and settles flat where it lands, until Rebuild; its posts fall too. Only the piece a meteor lands on smashes into rubble. The tornado whirls whole pieces up and flings them. Railway and coaster lines still fall apart (no per-piece mesh).
- view.ts (additive): `meshesOf(piece)`, `postsOf(piece)`. main.ts: dev-only `fx` getter.
- Scenery reactions (scenery thread's hooks): meteor knocks trees in the blast flat away from the crater and blows small props away; tornado takes up trees and props its core passes over (whirled with the pieces, then flung) and blows plants away; floods tip trees the water reaches halfway up and wash small props away; the quake topples up to 5 trees near the view. At most 14 props taken as their own meshes per disaster (`TAKE`), the rest hidden. `fx.clear()` (every Rebuild and run change) calls `view.scenery.restore()`. The dark sky also calls `view.sky.setStorm`.
- Earthquake fault line (`FAULT` in core/disasters.ts): a zigzag through one target piece at least 14 from the start and 8.5 from the finish, ends trimmed back from them, best of eight headings. At 1 s a dark line races out from the middle (drawn); at 1.5 s `cutTrench(sim.terrain, points, 5, 6)` goes to `sim.setTerrain` and (event `open`) `view.setGround`, and everything with a point over the crack breaks (then rule 1). Cracks add up on the cut ground, at most 3 (`cracksIn`). Main's `endDisaster` (every Rebuild and run change) hands back `run.terrain` to both. Props over the crack fall in or vanish; debris and fallers land on the cut ground. Test: "an earthquake opens a crack through a piece, and breaks what stands over it".
- Beavers (`Beavers`, `BEAVERS` in core/disasters.ts; drawing `drawBeavers` in disasters3d.ts, 8 instanced part meshes; sounds `chomp`, `slap`): up to 8 walkers come in from 24 away, each to a post foot or a low part (< 2.2 above ground) of a standing piece, three bites a second apart, then `breakNow` (and the toppling rule). They go on to more pieces until min(8, half the pieces) are eaten, then leave with a stick. Tail slap: an impulse up on a marble within 1.6 of a beaver and within 0.6 + MR of the ground, once a second per marble. Added to the KINDS test.
- Wildfire (`Wildfire`, `WILDFIRE`): planned at the start from the seed (spread in time order: each burning piece lights neighbors, next along the run or within 2.5, with chance 3/4 after 1.2 to 2.2 s; at most half the pieces; nothing that would burn past 14 s). Events `fire` (sound, and the sky darkens), `ignite` (drawing), breaks in batches at most every 0.5 s. Drawing: up to 160 unlit cone flames with instance colors, 60 burnt ground patches, the piece's materials darken over the burn, smoke puffs, trees near it taken and turned black (count against TAKE), plants vanish. The picker hides it unless the scenery look is Meadow or Desert. Added to the KINDS test.
- Tsunami (`Tsunami`, `TSUNAMI`; Island only, the picker hides it elsewhere): the water has a front, so it does not use `sim.water` (one height everywhere); `levelAt(x, z)` gives the water's height behind the front (the flood's rule for the line, plus a crest at the front while it comes in), and the step floats and sweeps marbles itself (lift float*g, drag toward the wave's current, back out to sea as it drains). Pieces with any point under the water break. Drawing: one 48x36 grid laid out from the front back toward the sea, heights and foam colors set every frame. No change to sim.ts. Added to the KINDS test (on flat ground, sea taken as 0).

### Realistic looks (2026-12-18, owner: "make the disasters realistic")
Drawing only: core/disasters.ts, the physics and the sounds are unchanged. No new lights (the meteor's flash light was already there).
- New `src/fx3d.ts`: `Particles`, a pool of soft camera-facing puffs from a generated noise texture, one draw each, made once so the warm-up prepares its shader. `DisasterView` has two: `smoke` (900, normal blending, sorted far to near: smoke, dust, steam, spray, storm cloud) and `fire` (700, additive, stretched upward: flames, fireballs, sparks). Every solid sphere puff and cone flame is gone. Simple graphics emits half as many.
- Meteor: lumpy glowing rock, a fiery tail and a smoke trail left hanging; the blast is a fireball cooling to smoke, a column of dirt, a dust ring racing out low, clods thrown; the crater is darker earth with grit, a lumpy stone and a soft glow, and smokes for 18 s.
- Tornado: two lathed shells of turning noise cloud (`funnelMaterial`, `funnelGeometry`) instead of gray rings, dust and debris whirling at its foot, a cloud base above, the sky darkens with it.
- Wildfire: tongues of fire rising and cooling yellow to red, sparks, thick dark smoke; burnt patches have soft edges.
- Flood: silty brown-green water with moving ripples (`rippleNormals`) and a soft edge. Tsunami: deep green-blue, lighter on the rising face, ragged foam on the crest, spray blown off it.
- Earthquake: dust billows along the crack and clods fly; dust shaken up off the ground round the run.
- Lightning and hail: storm clouds are soft dark puffs; the strike adds a burst of light, smoke and a scorch; hail and ice are lumpy and glossy, streaks thinner.
- Beavers: dark brown fur (generated fur map and bump), lighter muzzle, ears, orange teeth, a flat scaly black tail, hunched pear shape.
- Pieces that topple raise a puff of dust where they land (not under water).
- Pictures: `node tools/dev/shots/disaster_shot.cjs '<jobs>'` (dev server on 5199): starts a disaster with a fixed seed and steps it by hand, a picture at each time asked. Before/after sheets are in the project files (disasters/realistic).
- Not measured: frame rate on an iPad. Largest cost is overdraw from big puffs (storm clouds, tornado cloud base); puffs are capped at 34 m across (fire 14 m).

### Round 4 (2026-12-18, role-played beta test, package E of the beta-test doc)
- Flood is no longer offered (owner: "not fun"). `DISASTERS` drops it; the `Flood` class and its test stay. Where each disaster is offered is now one function, `offered(id, terrain, skin)`.
- Aiming: each disaster but Hailstorm (`aims` in `DISASTERS`) takes the piece the player taps. Picking one opens a bar ("Tap a piece for the meteor to hit", 🎲 Anywhere, Cancel); a tap on a breakable piece starts it there, Anywhere starts it as before. Core: `startDisaster(kind, run, seed, broken, aim)` and `choose()`; the random number is drawn either way, so an unaimed disaster is the same as before for a seed. Earthquake puts the aimed piece in its first wave and its fault through it; Beavers send the first beaver to it. Test: "an aimed disaster hits the piece the player tapped".
- Camera: `Disaster.shot` gives a good view (distance, height, and for some a place to look toward); the game moves there when one starts. Meteor looks toward where the rock comes from, Tsunami toward the sea, Eruption toward the volcano.
- Tsunami: crest 1.8 to 3 (physics too, so it hits harder at the front); drawn 1.25 times that, rising out of the sea over the first 1.2 s, its lip leaning forward over a green-blue face streaked with foam, white water boiling where it runs over land, settling over a second after it is in.
- Eruption (`Eruption`, Mountain and Island maps): a volcano pushes up beside the run (drawn only, `volcanoMesh` in fx3d.ts; 62 or more out, away from the start, foot capped so it never reaches the run), blows at 3.6 s with an ash column, fire and glowing lava channels, and throws 7 lava bombs in high arcs (`ERUPTION`), the first on the target. Each breaks what is within 2.4 of where it lands and shoves marbles, like a small meteor. Sounds: rumble, the volcano piece's erupt sound, a boom per bomb.
- The shot tool now uses the game's own `startDisaster` (exposed on `window.marblemoose` in dev): a second import of the module after a reload breaks `instanceof`, and the drawing then skipped the tsunami.

### Round 5 (2026-12-18, owner's play test of round 4)
- Sounds: the meteor roars in flight (recorded fire and rumble rising under the whoosh); the first, far thunder is louder; the earthquake rumbles while the ground shakes (`Sound.rumble(secs, fadeIn, vol)`); the tsunami and wildfire are louder; the volcano rising rumbles.
- Tornado: the funnel shader now bulges with noise and snakes (vertex shader), is thin and ragged where seen edge on, reaches down out of the cloud over its first 2.4 s (`uReach`, dust already whirling below) and pulls back up as it ends, and melts at the top into a dark wall cloud of puffs. Wisps whirl off its sides. Camera: `focus` stays on the target, leaning at most 10 toward the funnel, and `shot` looks across its path, so it crosses the picture instead of the camera chasing it off.
- Tsunami: the sheet is 170 wide; past 35% of its half width the crest sinks, the water behind settles, and the front curves back; water behind the wave runs down to sea level off the coast; vertex alpha fades whatever lies at or under the sea. No more vertical drop at the ends.
- Wildfire: each piece's flames run along it from the end nearest the fire (from the middle for the first spark) over up to 1.6 s, each starting small and taking hold; burnt patches spread out under them.
- Beavers: `shot` looks from high up (phi 0.72), so trees no longer block the view, and `focus` sits halfway between where they head and where they are, so the ones walking in are in the picture.

### Tunnels (2026-12-19)
- Runs can go through hills now. What each disaster does to track and marbles in a tunnel (the sky and the surface
  do not reach in; the ground and the water do) is in docs/handoffs/TUNNELS.md, "step 5, the disasters' tunnel
  rules". Core: `inTunnel`, `openPointsOf`, `exposed`, `sheltered` in disasters.ts; with no tunnel nothing changes.

### Round 6 (2026-12-22, owner's answers in the ideas doc)
- For every disaster: a siren or alert matching its type as it starts (`SIRENS` in disasters.ts, recorded CC0 clips in tools/sfx; `Sound.siren`/`stopSiren`); no banner, countdown or slow motion (owner). The world reacts a little: birds burst out of trees near it (`DisasterView.flush`), passers-by stop to look, then hurry (`Wander.scare`).
- End card (`src/disasterEnd.ts`), 1.5 s after a disaster is over: "The <name> is over", the pieces destroyed (`destroyedWords`, no marble count), and See replay / Rebuild / Close. See replay puts the run back as it was, plays the same disaster again with the same seed and aim (marbles as recorded ghosts, `DisasterTape`), from another side.
- Rebuild plays the damage backward (`DisasterView.rewind`, 1.8 s): pieces fly back up, rubble back in, craters and cracks close, lava runs back; then the track is laid again.
- Disaster test (Settings, debug): plays every disaster offered on each scene's ground (`disasterKinds`, `disasterScene`) and reports frame rate per disaster.
- Meteor: seen the whole way in (4.5 s, from 80 off), a real crater cut in the ground (`cutCrater`; not when the run has a tunnel), a soft shock ring.
- Lightning: 3 to 5 strikes walking across the run, the charge running along a struck piece in sparks (marbles on it hop); ground strikes set a tree alight on Meadow and Desert; rain with puddles that dry; far bolts; thunder late by distance.
- Earthquake: one or two aftershocks (`AFTERSHOCK`), each may bring down a piece beside a gap; pieces sway on their base before they fall; a ring of dust runs out from the fault; the sea rises and falls on its shores (the water sheet is named 'sea').
- Tornado (`TORNADO_MORE`): rain from the start and hail ahead of it; the target is carried whole and set down upright off to one side (`drop`); marbles high in the funnel are flung far; the debris cloud thickens; the roar grows as it nears the camera.
- Hailstorm (`HAIL_END`): starts light and small, grows thicker and bigger, ends with five large stones, each bringing down the piece it falls on (aimable now); the ice left on the ground piles up; a blizzard on Snow.
- Beavers (`BEAVER_TREE`): a baby follows the first beaver; tail slaps when the camera comes within 9 (`DisasterView.slaps`); one time in four the first fells a tree that is tall enough to reach a piece, and it falls on it (the game hands it the trees: `Beavers.setTrees`).
- Wildfire (`WILDFIRE_MORE`): embers jump gaps up to 7; faster uphill, slower down; an orange glow over the fire (the flash light), stronger at night.
- Tsunami (`TSUNAMI_MORE`): the sea draws back 2.5 for 4 s first (baring the bed) while the wave is a white line far out; the water over land is muddy and frothy. `Tsunami.w` is the wave's own clock.
- Eruption (`ERUPTION_MORE`): lava runs downhill from each bomb, sets alight low pieces in its way, and cools to black rock over 18 s; ash falls over the run; lightning in the ash cloud.
- Not done: marbles sliding on hail ice (marbles rarely roll on the open ground).

### Round 7 (2026-12-25, owner's play test)
- Railways and coasters break only where they are hit (was: one hit wrecked the whole line). `hits` in disasters.ts replaces `withLines`; pieces on a line stand by themselves (their own piers). A mechanism with `struck` (Trains, Coaster) is kept by `Sim.breakPieces`: each engine, wagon and coaster car runs on to its timetable until its middle is over a missing stretch, then turns into a free solid with the speed it had (`Wreck`, machines.ts) and spills its marbles. With no car left, or the first station gone, nobody is `held`: the station's gate and door stand open and marbles run on out, so the race ends.
- Drawing: `buildRails` and `buildCoaster` take the pieces to draw (`LinePart`); `View.linePart(piece)` gives a copy of one piece's stretch and its piers apart, which topple whole. Only the meteor's direct hit still smashes, in wood, gravel and steel colors.
- Rebuild flies engines and cars back to the line (`Wreck.gather`); See replay starts trains from where they were (`mark`).
- Eruption: the volcano rises over 8 s (was 3), slowly at first, the sea boiling and steaming (or earth pouring) round it as it grows; it blows and throws its bombs as before; then its whole top goes up in a fireball (`fireball` event, `DisasterView.fireball`), with a last volley of three bombs, burning rocks and a mushroom of smoke. What is left (`crown`: a wide, jagged crater) smokes on until Rebuild, which sinks it back. Its smoke has its own pool (`plume`), or the smoke of what burns below crowded it out.
- Nothing pops in or out: every disaster but the giant creatures was watched from its first moment to its last. Only the beavers did: they now come up out of the ground and dig down again.

### Round 8 (2026-12-25, owner: "every piece should break in a realistic way")
- Replaces "pieces topple whole" and the colored rubble. A broken piece is cut into its own drawn parts, which fall in a small physics world of their own and lie where they land. Drawing only: marbles never touch them, and the race is the same with or without.
- `src/fracture3d.ts` cuts (no three scene, no physics; tested in test/fracture.test.ts): track into jagged lengths with a wall's thickness and pale torn edges (`trackBits`); toys by what they are made of (`breakApart`: repeated parts such as cabins and dominoes come off one by one, curved glass in shards, big shells along rough planes, pictures kept); posts snap (`snapped`); steel rails bend (`bend`); a merged shape comes apart into its solids (`solidsOf`, `comeApart`); loose things spill (`spill`).
- `src/wreckage3d.ts` lets them fall: hulls in a second Rapier world (gravity by world, ground from `core/ground.ts`, the standing track to knock against, water to float or sink in). Parts let go `together` are one body until they hit something hard. What lies still is drawn in batches. At most `MOST_PARTS`; near it, pieces break into fewer. `gather` is the rewind.
- `DisasterView.broke` decides how: beside a blow (`blow`: meteor, bolt, lava bomb, big hailstone) a piece breaks there and is thrown; with its support gone it comes down whole and breaks on landing; a tornado tears it apart in the air; what a creature holds stays whole until dropped.
- Trains: an engine or wagon that runs off a gap and hits the ground hard is smashed (`Wreck.watch`, `View.crashes`, `DisasterView.crash`): the engine's boiler blows up, the wagon splinters into planks. The rocket has fuel and explodes too. Coaster cars carry riders, so they land whole, in sparks and dust. No explosion breaks anything else (no chain reactions).
- Marks a toy's view can set in `userData`: `unit: 'soft'` (a creature or stuffed toy: stays whole), `unit: 'fuel'` (explodes where it lands), `air: 'water' | 'cloud' | 'dust'` (not solid: pours out, blows away, or is just gone), `prizes` (loose things inside).
- Cost, measured on a desktop CPU without a GPU for the worst cases (tsunami breaking 17 of 32 pieces, earthquake 7 of 28, ten big toys): cutting is spread over frames (`CUT_MS`, `DisasterView.breaks`; a piece waiting its turn stays drawn, `View.standing`), so the longest frame is 60 to 150 ms where it was 580; a wave's 240 parts cost 2 ms a frame while they move, and 740 draw calls at most against 400 for the standing run. `View.setMachines(..., keep)` no longer redraws the toys that did not break (that alone took 100 ms at every break). No new lights; the wreckage's materials are warmed with the rest, and its world is built when the disaster starts (`prepare`).
- Shot tool: `crash: true` (times count from the first explosion), `rewind: true` (three pictures of Rebuild).
