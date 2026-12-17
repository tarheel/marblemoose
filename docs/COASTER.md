# Rollercoaster: agreed design

Agreed with the owner 2026-12-15. Numbers are starting points, not tested, unless marked **(decided)**. Read docs/HANDOFF.md first: its rules (real physics, pieces just work, no family names, American spelling) apply here.

## Decisions he made

| Question | Decision |
|---|---|
| How the train gets back | One train. It is hauled backward along the same track, empty, and **very quickly** |
| When it leaves | When full, or when no marble is still on its way (the pile-up gate's rule). One marble alone still gets a ride |
| Fixed piece or builder | Builder mode, like railways: a station switches the strip to coaster pieces until an end station |
| Inversions | Try to include one (a vertical loop on the ridden coaster) |
| Coaster-style marble track pieces | Big drop, Camelback, Corkscrew, Helix: approved as proposed |

## Part A: track pieces marbles roll through themselves

Ordinary pieces (no role), drawn with the turtle in `src/core/pieces.ts`. Icons, mesh, collider, banking, covers and the per-piece tests come from the centerline. Each must pass `test/pieces.test.ts` after every lead-in on all three gravities.

| id | Name | Shape | Notes |
|---|---|---|---|
| `drop` | Big drop | Steeper and taller than the chute: falls about 7, steepest slope about 1.5 | Marbles leave fast; check what follows it copes (loop, covered boards) |
| `camelback` | Camelback | Its own first drop, then two tall hills, in a clear tube so marbles may float over the crests | Self-powered: no "too slow" rule. Net downhill. Must not strand a slow marble in a dip, alone or in a pack of ten |
| `corkscrew` | Corkscrew | Two loops in a row, each sliding sideways as it goes round, like a stretched spring (`Turtle.loop` with more drift) | Needs speed, like the loop: the existing `minQ` rule should cover it. The loop energy top-up in `sim.ts` applies |
| `helix-l`, `helix-r` | Helix left/right | 1.5 tight banked turns downward (radius about 1.4, slope about 0.35), so it leaves heading back the way it came | |

## Part B: the ridden coaster

### Building

- `Coaster station` starts a line; the strip then shows only coaster pieces until `End station`; then ordinary pieces again. Same machinery as railways (`Run.onRails`, roles), generalized to two kinds of line. Railways must keep working unchanged.
- Pieces: Track (straight, level), Lift hill (chain; gains about 6), Drop (falls about 5), Hill (up about 2.5 and down again), Left, Right (banked quarter turns, radius about 2.2), Loop (vertical, radius about 1.5, slides sideways to clear itself), End station.
- One track, not two. Its centerline is drawn by the turtle with real slopes and kept apart from marble track samples, as rail samples are.
- Rules, each with a tag on the strip:
  - too slow: the forecast says the train would not crest this piece with a margin, or would be too slow over the top of a loop to keep marbles pressed into the car (v*v/r at least 1.5 g there). Cure: a Drop or a Lift hill first. A Lift hill may go anywhere on a line.
  - no room, too low, too high: as for other pieces. Room covers the train's swept space, loop included.
  - too short: an End station straight after the station.
- Rails take the player's paint. Supports are white lattice.

### The train's motion

- One train of two cars. Solid kinematic bodies, like railway cars. Marbles are ordinary marbles held in by the tub.
- Speed is computed from height, not simulated: energy conservation with a small rolling loss, from a standing start plus a short push out of the station. On a Lift hill the chain sets the speed. A global cap on speed (trim brakes) keeps every later piece inside what it was designed for.
- Positions come from a table of distance against time worked out once when the line is built, with time scaled by the square root of gravity like every other machine. So a line that works on one world works on all.
- **The car's floor always faces apparent gravity.** At each point, "up" for the car is the direction of (speed squared times curvature, toward the center) plus (gravity, upward), with the part along the track removed. This one rule gives banking in turns and the right way up in a loop, and it means a coasting car presses its marbles straight into the floor: no sliding on drops, no flinging in turns. Smooth it along the track; store it with the track so the fast empty return uses the same poses.
- Apparent gravity must stay above about 0.35 g everywhere the train coasts (crests are the tight spot). Guaranteed by the speed cap plus the Hill's crest radius; a test checks it on every line built in tests.
- At the End station: brakes (gentle; marbles press on the front wall), stop, tip, then return.
- Return: backward along the same track, empty, fast (about 14 units a second on Earth as a start; he asked for "very quickly"), eased at both ends. It does not leave until the tubs are empty; if a marble is still aboard, tip again.

### Cars

- Each car: a front seat with two people (visual only, behind a solid front wall) and a tub behind it for five marbles. Tub walls about 0.75 high (the frog lesson: a second layer of marbles rides over low walls).
- Use solid shapes for the tub, and check every moving part for pinch points against fixed ones (kinematic bodies push with unlimited force).
- `Trains.place` keeps quaternions on the same side from step to step; the loop makes that matter here too.

### Stations

- Loading reuses the railway's loader: single file in a clear tube against a gate, a straight chute down into the car. Five into the first car; the train creeps one car length; five into the second.
- Dispatch **(decided)**: when ten are aboard, or at least one is aboard and no marble is still on its way (not home, not on the ground, not stuck, and further back along the run), and nobody is in the chute or on the gate's line.
- Marbles arriving while the train is away wait behind the gate, marked `held`.
- Unloading reuses the dump-car tip: both cars tip over the outside edge into a long tray beside the track, which leads into marble track again. The exit may be offset to the side; it should head the way the line was heading.

### Look and sound (after the physics is certified)

- Generic people, no faces borrowed from anywhere: arms go up and they scream on drops and in the loop (synthesized, a different pitch each). Chain clack on the lift, a roar that follows speed, a hiss of brakes.
- Camera already follows marbles riding a mechanism (`along` in sim.ts). A ride-along camera is a maybe for later.

### Tests to write (as `test/coaster.test.ts`, modeled on `test/trains.test.ts`)

- Rules, the strip switch, rebuild and undo, room and ground.
- The forecast: too-slow lines are refused; allowed lines keep apparent gravity above the floor; loop tops meet their minimum.
- Empty train: out, tip, back, on all three gravities; bodies match the table; no quaternion flips.
- Marbles: 1, 5, 10 and 12 marbles all home with no strays on all three gravities, on at least: station, lift, drop, end; one with hill and both turns; one with a loop; one entered from a chute and one after an air lift.
- Races through a coaster in `test/race.test.ts`, and coaster stations added to the random-run builder only if that stays reliable.

### Build order

1. Part A pieces.
2. Line, pieces, rules, forecast, and an empty train going out and back.
3. Loading, riding, unloading: every marble home.
4. People, sounds, lattice.
5. Maybe: ride-along camera.

### Known risks (speculation)

- A fast kinematic car carrying dynamic marbles may jitter or shed them: at 12 units a second the car moves 0.1 a step.
- The lift crest and the brakes are where acceleration is along the track, so marbles lean on the end walls.
- The loop inverts the car; if the engine cannot hold marbles in an open tub through it even with the forecast's margin, fall back to a harness (his idea, 2026-12-15): a padded lap bar on each car that comes down over the tub before the train leaves and lifts at the end station. It is a part of the car, so it is allowed to move; it lowers slowly and stops just above the highest marble, so it never squeezes one. Say so if it is needed.

## Progress

### 2026-12-15: Part A built

All five pieces are in `PIECES`, after the loop. Numbers as built (lengths in board units; "q" is v*v/g, the speed forecast's number):

| Piece | Shape | Uses | Long |
|---|---|---|---|
| Big drop | Falls 7.1; steepest slope 1.5. Clear tube from 0.6 in to 1.0 before the end | 7.1 | 8.6 (path 11.8) |
| Camelback | A first drop of about 2.5, a hill that climbs 0.3, a fall of 2.0, a hill that climbs 0.2, a fall of 1.5. Clear tube except 0.6 at each end | 6.0 | 15.4 (path 17.8) |
| Corkscrew | Two loops of radius 0.6, each sliding 1.4 to the right. Clear tube from its first point to 0.6 before the end | 0.3 | 1.8, ends 2.8 to the right (path 10.0) |
| Helix left/right | 1.5 turns, radius 1.4, slope 0.35. Leaves 2.9 to the side, heading back | 5.2 | path 16.0 |

- Speed rule: the corkscrew needs q 4.64 on arrival (the loop needs 4.21). One chute gives 3.44 (refused), two chutes 4.75 and a big drop 5.55 (allowed). A camelback (2.2) or a helix (2.2) is not enough. Two corkscrews in a row are refused (one leaves at 3.1).
- Checked: ten racers home after 24 lead-ins (20 fast ones for the corkscrew, which the rules refuse after slow ones) on all three gravities, including each piece twice in a row; and the loop, corkscrew, Plinko, pinball, well, lanes, frog, volcano, toilet, drums, wheel and finish after one big drop, two, and a chute then a drop.
- Split lanes now has the tubed entry and the hood the other covered boards have, and its floor slopes a little under the track's end. Fast arrivals (two chutes at Jupiter's gravity, or a big drop) flew off it over the walls, and with the hood alone marbles knocked back came to rest on the level floor beside the track.
- `test/pieces.test.ts`: if a piece has no room after a lead-in, it now also tries a turn after the piece. A helix leaves heading back, and the straight after it ran into the lead-in.

Lessons, and things tried and dropped:
- Hills cost far more than height in this engine. Rolling drag and the losses where the slope changes take most of the energy: a 3.5 drop gave q of about 2.5 to 3 at its foot, not 5, and climbing 1.0 after it cost more than 2. Steeper, shorter hills lost more, not less. The forecast and the engine roughly agree on this.
- Any dip can strand a marble. In a pack, a marble that runs into a slower one keeps about a third of its speed, and the last one has nobody behind it to push. Hills climbing 1.0, 0.8, 0.6 and 0.45 all left a racer sitting in a dip in some races, and so did a climb of 0.3 after a fall of 1.8. The final climbs (0.3 after a drop of 2.5, 0.2 after a fall of 2.0) have not in about 170 races. So the hills are low from the front and tall from behind.
- Corkscrew loops of radius 0.75 (the loop's size) needed q of about 5.9, more than a big drop gives. A short drop between the loops made it worse: the forecast charges the bend at its foot by speed.
- Corkscrew entry: open, or with the tube starting 0.3 in, about one race in 60 fast ones lost a marble. Marbles bunch where the first loop climbs; one riding on the others fell off the open trough, or struck the tube's rim and went over it. With the tube from the very first point, none in 69.
- The big drop was open at first: after another big drop a marble floated off the top and out of the trough. It is now a tube.

Found, not fixed (updated 2026-12-16, see "rare faults" at the end):
- ~~Volcano: a racer comes to rest for good where the track leaves the moat.~~ Fixed.
- ~~Races started 32 or more up never release at Jupiter's gravity.~~ Fixed (it was a jam in the start pen).
- ~~After a big drop then a chute, a marble can fly off the foot of the chute.~~ Fixed.
- ~~Wave slide after two big drops: a racer can come to rest for good in one of its dips.~~ Fixed 2026-12-16 (it no longer climbs).
- ~~Volcano after a fast lead-in: a marble lost from the moat.~~ Fixed 2026-12-16. The cause was not the moat's floor (see that day's notes).
- ~~On a straight crest where a marble is weightless, the trough is banked up to 60 degrees.~~ Fixed 2026-12-16.
- Tube rings are now spaced by distance (one every 0.8), not by sample count: the corkscrew, sampled finely, was a knot of rings with the marbles hidden inside.

### 2026-12-15: bullfrog, toilet and wishing well fixed for fast arrivals

Each was raced with ten marbles after 30 lead-ins (slow ones, chutes, big drops, a lift, other mechanisms) on all three gravities, from several start heights, with a log of how every lost marble left.

- **Toilet.** Causes: a fast marble hitting the heap in the bowl was thrown up and over the low rim; and on the Moon (and once on Earth) a marble carried round by the swirling water climbed out through the gap where the track comes in and over the side of the open trough. Fix: a clear splash guard on the seat, 1.25 above the rim, leaning in at the top, with a hole only as big as the track; the last 0.6 of the track in is a clear tube through that hole, with clear cheeks closing the corners beside it. Wide check: 0 of 432 races lost a marble at the toilet (starts 16, 19, 22, 25, 30).
- **Wishing well.** Causes: two, both at the ends. A fast marble colliding with another over the well was knocked back onto the open end of the track and off its side. And marbles leave the drain still circling; one rode up the edge of the tray's square mouth and over the side of the trough. Fix: the way in is a short clear tube, and the tray narrows into the track (`tray(..., taper)`). A clear tube at the start of the way out was tried first; marbles then rode along its outside and fell, so it was dropped. Wide check: 0 of 387 races (starts 16 to 30). The shuffle test still passes.
- **Bullfrog.** Causes, in the order they showed up: fast marbles hit the queue at the barrier and rode up over it and off the open track; fast marbles landing on the mouthful were thrown over the jaw's sides; a marble could sit on the lip wedged under the end of the track while the frog squatted, and be crushed as it rose; a full mouthful lost marbles over the sides and off the lip while it hopped (mostly on the Moon); spat marbles flew off the end of the tray, or rode up the edge of its square mouth. Fixes:
  - An air brake (`FLOW_BRAKE`, `BRAKE_Q`, `BRAKE_GRIP`): 0.7 of moving air in a short clear tube at the start of the frog's track. It slows only marbles faster than q = 1.6 (no slow lead-in gives more than about 1.5), and slows their spin with them so they roll, not skid. It never speeds a marble up. The speed forecast caps q there.
  - Jaw sides and throat 1.3 tall (were 0.8 and 1.0).
  - A hidden plate hanging from the end of the track, past the squatting lip.
  - A clear pond under the frog instead of the narrow tray: 4.8 wide, reaching back under the end of the track, with clear walls 3.0 high (the back wall stays low, under the track in), narrowing into the track out. A clear plate across the top of the narrows and a short clear tube at the start of the track out keep bouncing marbles in.
  - Wide check: 0 of 357 races (starts 19, 22, 25, 30), and 0 of 267 more (starts 16, 21, 27) apart from losses in the lead-ins.
- Tried and dropped on the frog: a clear tube over the queue (alone it changed how the queue packed, more marbles crowded into the mouth, and one perched on the full mouthful against the end of the track fell when the frog turned); taller cheeks on the back half of the jaw only; a longer jaw (1.7) and a deeper jaw with a taller lip (worse); a wider gap between the track and the lip; a lid over the narrows instead of the plate (marbles landed on it and rolled off its sides). The earlier report that a tube over the queue caused losses at the tray is explained: the tray's square mouth was already losing marbles, and small changes upstream move which race it happens in.
- Lesson: these mechanisms are chaotic. Any change upstream, even one that cannot touch a given marble, changes which races lose one, so a fix is only judged on hundreds of races, never on the one that failed.
- `test/race.test.ts`: the frog, toilet and well are in the full-field block, and a new block races each after five fast lead-ins from 30 up, at Jupiter's and Earth's gravity.
- The owner chose to keep the camelback as a slide and rename it "Wave slide" (id unchanged, so saves load), because hills tall enough to be hills strand marbles.


### 2026-12-15: Part B, build step 2 (line, pieces, rules, forecast, empty train)

Hidden from the strip unless the address has `?coaster` (`COASTER_ON` in `src/main.ts`): marbles cannot ride yet, and a marble that reaches a coaster station waits at its shut gate for good. Saved runs with a coaster still load. Not in the random-run tests or the per-piece certification (`middle` in `test/pieces.test.ts` leaves them out explicitly); step 3 adds them once marbles ride.

What exists:
- Pieces (`PIECES`, role `station` or `rail`, `line: 'coaster'`): `coaster` (Coaster station), `cst-track`, `cst-lift`, `cst-drop`, `cst-hill`, `cst-l`, `cst-r`, `cst-loop`, `cst-end` (`ends: true`). Railway pieces now carry `line: 'rail'`; the far station has `ends: true`. `Run.onLine` says which kind of line is open (`onRails` is now "any line"); `Run.lines` carries `kind` and per-sample `flags` (chain, loop). Coaster samples use the railway's `rail` flag, so the sweep never sees them.
- `src/core/coaster.ts`: `COASTER` (all numbers below), `stationLayout`, `endLayout`, and `CoasterTrack`: the line resampled every 0.1, tangents and curvature, the forecast, apparent gravity, the car's "up", and the timetable.
- `Coaster` in `src/core/machines.ts`: two kinematic cars, a shut gate collider at the end of the station's marble track, and the cycle as a state machine: `wait` (2.5 s; step 3: loading and dispatch) → `out` (timetable) → `stop` (0.5 s) → `tip` (the railway's dump-car motion, now `dumpAngle`/`tipAbout`; step 3: tip again while a marble is aboard) → `back` → `wait`. An unfinished line's train waits in its station. A rebuild with the same track carries on exactly; a changed track sends the train home from where it was.
- `src/coaster3d.ts`: two round rails and a spine in the piece's paint (red, `COASTER_PAINT.rails`, unless painted), ties, plain white posts (none where the track is tipped past about 53 degrees, or where built track or other coaster track is below). Cars are boxes in the station's paint (blue unless painted).
- `test/coaster.test.ts` (12 tests, about 4 s): rules and the strip switch, rebuild and undo, too slow, ground, ceiling and room, room covering every car corner along six lines, the forecast on six lines, banking, two full cycles on all three gravities for six lines (body matches machine, cars on the track, no flips, speed matches forecast within 5%, tip reaches 2.0, fast return), timetable scaling, mid-ride rebuild and undo, and marbles held at the gate.

Numbers as built (lengths in board units, speeds as q = v*v/g, times Earth seconds):

| Piece | Shape | Height | Path |
|---|---|---|---|
| Coaster station | Marble track in 3.2 (last 1.3 a clear tube) to the gate; the railway's chute (HOPPER) 0.3 beyond. Rails 3.45 below the track in, level, 7.9 long, from 0.8 to 8.7 along | rails 3.45 below entry | 7.9 |
| Track | Straight, level | 0 | 4.0 |
| Lift hill | Chain from its start to the top of its crest: foot radius 2.5 up to 0.8 rad (46 degrees), straight climb, crest radius 2.5, then 0.6 level without chain | +6.0 | 11.2 |
| Drop | 0.3 level, a shaped crest (below), straight down at 0.75 rad, pull-out radius 2.5, 0.6 level | -5.0 | 10.1 |
| Hill | Foot radius 2.5 up to 0.7 rad, straight, a shaped crest both ways, straight, foot, level ends | up 2.5 and down | 12.8 |
| Left, Right | Level quarter turn, radius 2.2, the bend (and banking) coming in and out over 2.0 | 0 | 6.3 |
| Loop | Vertical circle, radius 1.5, sliding 1.6 to the right on the way round, level in and out | top 3.0 up | 11.4 |
| End station | Rails 7.2: brake run 5.0 to the stop, then 2.2 more. Tray on the right (middle 1.55 from the track, 0.95 half-width) from behind the rear car to past the front one, floor 0.8 below the rails at the back, falling to the marble track out, which starts 1.4 below the rails, 1.55 to the right, heading the way the line was | marble track out 1.6 below | 7.2 |

Cars: 1.7 long, 0.15 apart (pitch 1.85). Tub inside 1.0 long by 0.9 wide, walls 0.75, floor 0.35 above the rails; a seat block 0.55 long, 0.4 high in front. The rear car's tub stops under the chute when the train waits; the car's top passes 0.35 under the chute. The station's rails reach one car pitch further back, for step 3 (fill the front car, creep, fill the rear one).

Forecast (`COASTER`): push out of the station to q 0.9 over 1.5; chain q 0.6; global cap q 10 (about 9.9 a second on Earth); coasting q at least 0.4 everywhere ("crests with a margin"); apparent gravity at least 0.35 g everywhere from dispatch to the stop, and trim brakes keep it at 0.45 or more; loop top v*v/r at least 1.5 g; rolling loss: q falls 2 * 0.012 * (apparent gravity) a unit; trim brakes up to 0.8 g, the end station's brakes 0.4 g. Example lines (from 12 up): station, lift, drop, end: 30 units in 10.0 s; with hill and turns: 60 units in 14.3 s; with a loop: 46 units in 11.8 s. Return: 14 a second, eased over 0.9 s at each end (slower on a line too short to reach it).

Where this differs from the design above, and why:
- **Crests are shaped, and trim brakes act before them.** The design said the speed cap plus the Hill's crest radius would keep apparent gravity above 0.35 g. A circular crest cannot: going over a circle into a slope steeper than about 38 degrees, apparent gravity where the circle meets the slope drops below 0.35 g at any speed (it is 3 cos(angle) - 2 g even starting from rest). So the Drop's and the Hill's crests are drawn by integrating the bend that keeps a car at a design speed (Drop: q 1.0; Hill: q 1.2 at the top) pressed in with 0.5 g; the bend eases off as the track steepens. Faster than that, the forecast works out, for every point, the fastest the car may go there and keep 0.45 g, and brakes the train before it (trim brakes, worked backward along the track with room to brake, gravity included). So "too fast" never refuses a piece; the train is slowed.
- **One "too slow" rule for the whole line.** Each check works out the whole line with the new piece added. "Too slow" is refused if the train would stall, drop below q 0.4 anywhere it is not deliberately braked, fall below 0.35 g, or be too slow over a loop top. This also catches a long flat stretch: the station's push lasts about 17 units of level track (four Track pieces; the fifth is too slow).
- The far station's turnaround logic is not used: the coaster has one track and no turnaround.
- Unpainted rails are red, not the rainbow cycle, and the cars blue: the rainbow's white and yellow looked washed out.

Lessons, and things tried and dropped:
- A drop crest designed for q 1.6 and a 0.9 rad drop fell 7.4 by itself; the shaped crest is long when it is gentle. q 1.0 and 0.75 rad give a crest that falls about 1.8, leaving room for a straight.
- The marble loop's speed rule (`minQ`, from the `roll` flag) fired on the coaster's loop and refused it after any station. It now applies to marble samples only.
- Linear interpolation of the timetable inside a sample made the speed jump by up to 8% between samples; positions inside a sample now assume constant acceleration.
- Banking that came in over 1.2 (the marble turns' ramp) rolled the car 1.6 rad a unit at full speed: on Jupiter's fast return that was 0.29 rad a step. The bend now comes in over 2.0.
- Room blobs placed upright only missed the top corners of a car banked 70 degrees; bends now also get a blob leaning into the turn. The test checks every corner of a car along each test line.

Not done or not verified:
- Marbles do not ride. The gate never opens; nothing loads or unloads; the tray and chute have not carried a marble.
- Apparent gravity at a loop's bottom reaches about 7.5 g at the speed cap (a circle, no easing curve), and trim brakes decelerate at up to 0.8 g. Both are fine for an empty train; whether marbles in an open tub survive them is for step 3 **(speculation: the loop bottom presses them into the floor, which is harmless; the 0.8 g trims push them hard against the front wall)**.
- Looked at in headless Chrome with software rendering only: a line with lift, drop, loop, hill and a right turn from above, from two angles and from the side; the train in the station under the chute, mid-drop, in the banked turn, upside down at the loop's top, and tipping over the tray. Not on an iPad.
- People, sounds, lattice supports, station buildings: step 4.

### 2026-12-15: three faults fixed (fast marbles after a big drop, the volcano's way out, the start pen)

Each was reproduced with a throwaway race test that logged where every lost or stuck marble was, relative to the track (sample, distance from the trough's axis, angle from its open side) and its speed, step by step.

- **Fast marbles after a big drop.** Two causes.
  - The narrow slot left open under a full cover (40 degrees, 0.34 wide; a marble is 0.44) let marbles through. The engine's fix for internal edges ignores contacts on a mesh's open edges unless they push along the face's own normal, so a marble aimed at the middle of the slot touched neither edge. Fired straight at the slot with no gravity, a marble got out at 1.5 a second. A racer knocked sideways at the top of a chute after a big drop left this way. Fix: where a cover leaves a gap narrower than a marble, the collider has no gap (`SHUT` in sweep.ts). The drawn cover is unchanged.
  - In a pack, a fast marble that runs into a slower one is thrown up, and from an open trough it flies out. After a big drop (q about 5 to 6) racers were knocked out of curves, U-turns, S-bends and spirals, and off the foot of a chute. A single marble's speed matches the forecast well enough there; the forecast was not the problem, the open trough was. Fix: the trough starts to close over above q 3.6 and is fully covered from q 4.4 (`FAST_Q`, `FAST_Q_FULL`; loops keep their own rule). One chute (3.4) stays open; two chutes (4.75) and a big drop are covered.
  - Check: 822 races (a big drop, two drops, a drop then a chute, two drops then a chute, before each of 15 open pieces, starts 14 to 38) at Jupiter's and Earth's gravity: 0 lost. The older code lost 20 of 206 of the drop-then-chute ones (15 at Earth's gravity, mostly from 25 up). Moon: 0 of 170. With the slot fix alone, 11 of 822 were still lost, 10 of them knocked out of open curves at q 3.9 to 6.
- **Volcano.** The way out of the moat was a level, flat apron 0.4 long. A slow marble beside the middle line stopped on it against the rising edge of the trough, with nothing to push it on. Fix: the apron falls 0.12 (`VOLCANO.fall`) and its floor curves from flat at the moat into the trough's own shape. Check: 0 stuck in 648 races (six lead-ins into the volcano, 16 pieces after it, three gravities); the older code had 2 stuck in 115 races at Earth's gravity.
- **High starts.** The gate did open; the racers then arched across the pen's narrowing, three abreast, and stayed there. Whether it happened depended on rounding: from 32 up at Jupiter's gravity it happened at most heights, and with the starting spots moved by up to 0.005 it happened about 1 race in 100 on every world, at any height (3, 3 and 2 of 300). The game always starts at 10, where it did not happen, so players were unlikely to see it, but the funnel was marginal. Fix: the pen's walls are slick (no grip), so an arch's ends slip: 0 of 300 on each world, and 0 of 121 heights from 10 to 40 on each. `race()` in test/helpers.ts now throws if no racer has reached the track 20 seconds in, instead of running out the clock.
- **Dominoes,** found by the full suite after the pen change (the field now leaves the pen sooner and arrives as a tighter pack). Two causes: the deck the dominoes stand on began only about 0.05 above the trough's axis over the last of the track in, and a fast marble riding up the trough's wall ran into its edge and stopped dead under the flap, with the queue behind it; and the pen's hood, built for an open trough end, sat inside a covered one, and a marble floating along the cover came to rest on it. Fix: the deck is 0.95 above the track's end (was 0.4), and the steepening way in is a clear tube, as on the other covered boards. 0 stuck in 258 races (4 of 144 before this fix, with the other changes in; 0 of 144 on the older code, by luck or by the older pen's timing **(speculation)**).
- Tried and not kept: a steeper pen floor (0.45) and a longer narrowing (4.0) each cleared the pen jam in 120 tries at Jupiter's and Earth's gravity, but the steeper floor jammed 3 of 120 on the Moon. A slick floor and walls together also cleared it; only the walls were made slick, so racers still roll, not slide, onto the track.
- `test/race.test.ts`: new blocks for open pieces after big drops, a full field after a volcano, and the start pen from heights that used to jam. Each fails on the older code.

### 2026-12-16: Part B, build step 3 (loading, riding, unloading)

Marbles board at the Coaster station, ride the whole line, are tipped out at the End station and go on home. The `?coaster` address flag is gone (the owner's instruction of 2026-12-15: nothing unfinished is hidden behind URL parameters; the README says what is unfinished instead). The harness was needed (see below), so every ride uses it.

How it works now (numbers as built; lengths in board units, times Earth seconds):
- **Station.** The marble track in is 3.2 long; its last 2.8 is a clear tube that starts with the bullfrog's air brake (0.7 of `FLOW_BRAKE`), so a crowd after a big drop arrives no faster than a slow lead-in brings it. At its end a **gate** (a slick plate as wide and tall as the tube, a kinematic body) slides up while a car stands under the chute, and comes down at 5 a second, stopping just above any marble under it. Beyond it a straight clear **chute** (`CHUTE`: radius 0.5, as wide as the track; wall 1.4 high all round except where the track comes in, with clear cheeks between the tube and the chute and solid blocks under the end of the track) drops marbles into the car. 0.45 down the chute is a **door** (a disc, `Coaster.DOOR`) that slides out sideways to open. It opens while the car below has room and someone is waiting, and closes once four have dropped through for that car (`COASTER_LOAD.load`); it never closes on a marble (it waits; if one is wedged at its edge for 0.5 s it opens fully again and lets it drop).
- **Loading.** Four or five into the front car, the train creeps one car length (2.5 s, eased), four or five into the rear car. The train leaves when the rear car has its load or ten are aboard, or when at least one is aboard and no marble is still on its way (`stillComing`, shared with the pile-up gate), with nobody falling through the chute and the door shut, after 0.7 s of that. Marbles arriving while the train is away wait at the gate and on the door, held.
- **Cars.** Origin under the middle of the tub (was 0.3 behind it). Tub 1.0 long, 1.2 wide (five fit on its floor), side walls 0.95 high, end walls 1.25 except toward the right, where the cars tip. Walls and floor are solid, 0.2 thick at the floor and 0.06 at the top. A cowl over the seat slopes down into the tub. Cars 0.25 apart (pitch 1.95).
- **Harness** (the owner's fallback, built after the open tub was shown not to hold): two padded flaps per car, hinged along the tops of the side walls, meeting over the tub. They come down at 1.4 rad a second and stop 0.03 above the highest marble; open, they stand up and out (1.75 rad), clear of the chute. At the End station they lift and the right-hand flap swings on down the outside of the car before the cars tip; they come down again for the haul back (an open flap would sweep through the chute in the station).
- **Riding.** The car rolls about its **heartline**, 0.65 above the rails (about where the marbles ride): `CoasterTrack` now works everything out along the heartline, and the rails are drawn where the car's wheels are (`railAt`). Marbles riding have the engine's continuous collision detection turned off (`Marble.riding`, set each step by the machine): with it on, the engine held a marble resting against a fast kinematic wall back by up to a step's travel, 0.2 into the wall at Jupiter's gravity.
- **Loop.** Rails radius 2.2 (was 1.5), so the heartline's radius is 1.55; drift 1.8. Not reshaped clothoid-style: the bigger circle was enough.
- **End station.** Tip 2.3 rad (was 2.0), up over 1.6 s, held 1.0, down 1.0; again while a marble is aboard. The tray reaches in under the cars (from 0.7 left of the track to 2.5 right), 1.1 below the rails at its back, with a clear screen 2.4 high along its far side, and narrows over its last 2.2 (beyond where the cars pour) into the marble track out, which starts with a 0.9 clear tube.
- **Rebuilds.** Same line: the train carries on exactly. Line changed while the train is in the station: it goes on loading. Line changed while it is out with riders (the End station deleted, say): it finishes on the track it was on, and then comes home along it, playing its timetable backward (`home`), and waits with its riders until the line is finished again. Empty: hauled home along the new line.
- `along`: a rider's `reach` is raised to the station's gate, so the camera ranks riders ahead of those queueing, and a pile-up gate downstream counts them as still coming.
- Room the train takes (`COASTER.room`): blobs 0.7 up, radius 1.27 (was 0.5 and 1.1), for the bigger car. 1.28 makes the loop collide with itself.

What differs from the design, and why:
- **A harness on every ride.** The design hoped an open tub would do. With the car rolling about its rails, banked turns threw marbles out; rolling about the heartline cured that. But the top marble of a pile was squeezed up and out by the push out of the station, the brakes and the loop (gentler pushes and brakes did not stop it, and broke the "too slow" rule), so the owner's fallback was built.
- **A door in the chute, not only the gate.** The gate cannot count a crowd: marbles in single file touch, and a plate that never closes on a marble cannot get between two. Under pressure (25 marbles, or a fast race) up to ten went into one car. Marbles falling through a chute pull apart, so a door partway down closes in a gap.
- Front car four or five (sometimes six or seven in a fast crowd), not exactly five.
- An air brake on the station's track in (fast crowds overfilled cars and bounced out of the open trough).

Tried and dropped:
- Thin (0.05) walls: marbles were pressed through them. Walls 1.15 high: many more losses (not understood). Wall tops that slope up outward: marbles got held in the tipped tub. A harness hinged at the back of the tub: open, it overhung the other car and knocked pouring marbles sideways; swinging up under the chute it reached marbles waiting on the door. Gentler push and brakes (0.15 g, 0.4 g trims, 0.25 g brakes): the top marble still came out, and lines were refused as too slow.
- Lesson: in this engine a marble slips through the seam between two meshes' open edges, or over a thin mesh's open edge, even where the gap is far narrower than a marble. Blockers next to open track ends are solid convex shapes, or overlap.

Checked:
- `test/coaster.test.ts` (45 tests): every step 2 test still there (adjusted where the design changed: an empty train only runs with `runEmpty`; it is hauled back to the front car's place; the cars sit on `railAt`), plus: nine lines (station, lift, drop, end; hill and both turns; a loop; two lift hills; after a chute; after a big drop; after an air lift; then a pile-up gate; then dominoes), each on all three gravities, a race of ten and streams of 1, 5, 12 and 25 all home with no strays; two races in a row; riders never more than about 0.1 outside the space they have in their tub between the stations (the test allows 0.15); the harness down before leaving, up while tipping, never pressing a marble; rebuilds with marbles aboard, queued and in the tray; deleting the End station mid-ride; the camera follows riders.
- `test/race.test.ts`: two coaster lines in `RUNS`, and a coaster line in the full-field block after every lead-in. `test/pieces.test.ts`: the random-run builder may place whole coaster lines (three shapes).
- The whole suite now takes about eight minutes on two cores; `vite.config.ts` lets vitest use every core (its default left one free, which on two cores ran the files one at a time, about 13 minutes).
- Wide check (a throwaway test; random lines of two to six coaster pieces between thirteen lead-ins and ten pieces after, start heights 10 to 25): 0 lost, stranded or left aboard in 300 races of ten on Jupiter's gravity and 100 on the Moon's. On Earth's, 1 of 300 races lost a marble, at a bullfrog after the coaster (on the frog's way out, not in the coaster); not fixed. Also 100 streams of 25 marbles (50 on Jupiter's gravity, 50 on Earth's): 0 lost. Every fault found on the way (about 30 races, listed above as causes) was re-run and is clean.

Not done or not verified:
- People, sounds, lattice, station buildings: step 4. The harness and the door are drawn simply.
- The car's ends are up to about 0.45 off the drawn rails in loops and where the banking changes fastest (the car rolls about its heartline). Step 4 could draw bogies that follow `railAt` at each end.
- Moon gravity in long random layouts with a coaster: 100 races only.
- Not on an iPad.

### 2026-12-16: rare faults (volcano, bullfrog, Wave slide, crest banking, left and right)

Each was reproduced with a throwaway race test that logged, for every lost or stuck racer, its last four seconds: position relative to the track or to the mechanism, and speed. A marble is now counted lost as soon as it falls below the track (the suite's helpers count it only after about 15 seconds off the track, because the "lost" clock runs only on full searches). Counts below are races of ten, start heights 14 to 38. "Before" is the code from this morning, on the same layouts where it says "paired".

- **Volcano.** The moat's floor was not the problem: no marble went through it in about 2,600 races. Two other causes.
  - A marble knocked out over the crater's back rim (which has no lip) just before the eruption was still in the list of marbles the steam pushes, and the push did not care where it was. Pushed up from the cone's side, it flew over the clear screen. Now the steam pushes a marble only within 0.3 of the crater's edge (`Volcano.PLUME`).
  - A fast marble that skipped the crater, or was thrown hard, bounced off the cone toward the way out and slipped through the corner where the moat's thin outer wall ends and the way out's thin side wall begins (a seam of two open mesh edges, the lesson from the coaster). Now a solid post stands outside each side wall of the way out, from the moat's wall to the track (`Volcano` constructor). Tried first: posts that reached 0.1 into the moat. Marbles arched across the way out between them and stayed (3 of about 500 races); the posts now start just outside the moat's wall.
  - Before (with the banking fix in): 6 of 400 at Jupiter's gravity, 3 of 400 at Earth's; this morning's code: 1 of 300 at each. Fast lead-ins: big drops, two or three chutes, a drop and a chute. After: 0 of 400 at each.
- **Bullfrog.** Three causes, two of them new.
  - The loss on the way out: the pond's V-shaped floor met the round trough of the track out at a seam. A marble rolling across the narrows in the corner between the floor and the wall reached the pond's end beside the round trough and went out between the two. Now a tray that narrows into the track (`taperedTray` in pieces.ts) turns its V floor into the trough's round one as it narrows, so the two match where they meet, and runs on 0.3 past the end, falling away just outside the track, so there is no open seam. The wishing well's tray and the coaster's end tray use it too.
  - New: a deadlock. With a full mouth the queue cannot move, and a marble sitting where the barrier comes down held the frog, and everyone behind it, for good (after a pile-up gate, which releases the whole field at once). Now, loaded and blocked for 2 seconds (`Frog.BLOCKED`), the frog goes without the barrier; followers roll off the end of the track into the pond, which leads on.
  - New: three marbles arched across the pond's narrows. Not changed on its own; the rounder narrows from the tray fix has not arched since (speculation: the round floor stops the side marbles from wedging against the wall).
  - Before: 2 of 400 paired races at Jupiter's gravity (one loss at the seam, one arch), 2 of about 215 more (a deadlock and an arch), 0 of 306 at Earth's. After: 0 of 400 at each (lead-ins that deliver clumps: coaster end stations, dominoes, pile-up gates, toilets, another frog).
- **Wave slide.** The racer that stopped was alone, resting on the floor of a dip: the last one of a pack, slowed by running into the others, with nobody behind to push it, could not climb even 0.2 or 0.3. Any climb can do this. The piece no longer climbs: three drops (4, 3 and 3 long, peaking at slopes 1.0, 0.9 and 0.7) with gentle stretches of 2.0 and 1.6 between them that slope as much as plain track (0.15). It still falls about 5.7 over the same length, in a clear tube. Before: 1 of 400 paired races at Earth's gravity (and the case from the earlier report). After: 0 of 400 at Jupiter's and 0 of 400 at Earth's.
- **Banking on a straight crest.** Not rounding near zero: at the top of a chute after a big drop the marble is thrown up off the floor, so the push it needs from the track points up into the cover, and with no sideways push the bank's side came from the sign of a zero (plus or minus 180 degrees, clamped to 60). Now the bank follows only the sideways push where the push onto the floor is below 0.05 of the marble's weight (`LEVEL_PUSH` in sweep.ts). `test/model.test.ts` checks that no straight stretch banks more than 3 degrees after seven fast lead-ins (it was 6 to 60 before).
- **Left and right.** No asymmetry found. Curves, S-bends, U-turns, spirals and helixes after fast lead-ins (one or two big drops, a drop and a chute, two or three chutes), the same layouts and start heights for each side: left 0 lost of 600 (300 at Jupiter's gravity, 300 at Earth's), right 0 lost of 600. The 11 losses on left-turning pieces were most likely chance **(speculation)**.
- `test/race.test.ts`: a "rare faults" block races one layout for each of these (all but one fail on this morning's code).
- Coaster check after these changes (the end station's tray changed; random lines between lead-ins and pieces after, as in the step 3 wide check): 0 lost, stranded or left aboard in 100 races at Jupiter's gravity and 200 at Earth's.

### 2026-12-16: Part B, build step 4 (looks and sounds)

Looks and sounds only. Nothing under `src/core/` changed: no collider, car size, timing, forecast, station geometry or stepping. Everything new reads the `Coaster` machine's public state (`phase`, `t`, `s()`, `ride`, `bar`, `riders`, `creep`) and the worked-out track.

What was built:
- **Cars** (`src/coasterCar.ts`), drawn over the physics' solids: the tub's walls are the physics' own shapes, colored by which way each face looks (a dark padded seat well inside, a lighter padded rim on top, the front wall's front face a seat back); floor slab rounded along its bottom edges, with a padded floor in two pads; a stripe in white on dark paint or deep blue on pale paint; bumpers; a rounded nose with a lamp on the front car only (the gap to the rear car is 0.1). The physics' cowl over the seat is solid up to 1.3 to 1.45; it is drawn lower (1.1 to 1.2) as an open seat with a padded lap bar, so the riders show from the chest up. Each car body is one mesh with a color per vertex.
- **Wheel sets.** Each car has a frame underneath that follows the rails (`railFrame` at the car's middle) and a wheel set at each end placed with `railFrame` at the end itself (road wheels on top of each rail, wheels under it, side wheels), joined to the frame by a link that stretches where the car's ends are off the rails (up to 0.45 in loops). At the End station the tub tips off its frame, which stays on the rails with its hinge.
- **Riders**: two per car, in the seat, head tops 1.55 above the rails (the chute passes 1.65 above them while loading, so no ducking is needed). Round heads with dot eyes, rosy cheeks and a smile; two have caps, two have ponytails; red, yellow, green and purple shirts. Arms go up over drops and in loops (`RideNotes.thrills`), they lean into turns by the level bend of the track, and ponytails blow back with the train's speed. Three meshes a car (bodies, arms, ponytails), no colliders.
- **Harness flaps** drawn as padded lap bars: a padded roll along the free edge, side arms, a hinge and a grab handle, over a clear plate.
- **Structure** (`src/coaster3d.ts`): white lattice supports (two legs across the track, rungs every 0.9 or so, crossed braces, a cap beam under the spine; a single leg where one leg would be in the way), a grated catwalk with a two-rail handrail on the left of every lift hill and a dark chain band between its rails, and at each station a platform on the left (0.28 above the rails, from 1.0 to 2.5 out) on legs, a roof on posts (2.95 above the rails, from 1.5 to 2.7 out, red at the Coaster station, blue at the End station) and a bench; a "COASTER" sign on the Coaster station's roof. All of it is one merged mesh with a color per vertex, plus the sign.
- **Sounds** (`src/audio.ts`, decided by `CoasterSounds` in `src/coasterRide.ts`): a two-strike bell as the train leaves; a chain clack every 0.33 along the track while either car is on a chain; a roar (filtered noise and a faint wheel whine) by speed; on entering each thrill (a stretch falling at least 1.5 with slope steeper than 0.3, or a loop, starting 0.6 early, as the car tips over the crest) each car's two riders scream "wheee" or "aaah", each at their own pitch, never two at once from one rider; a hiss of air on entering a braking stretch (trim brakes losing at least 0.5 of q, the End station's brakes) and as the cars tip; the harness's ratchet clicks as it comes down, a clunk as it stops, a puff as it lifts. Screams only in the `out` phase, so not on the haul back. At most four screams (two oscillators each) at once.
- **Ride view** (`rideEye`, `View.ride`): eye 2.15 above the rails at the track 1.4 behind the front car's middle (over the rear car's riders), placed from the track there and not from the front car, so in a loop it stays inside the loop and clear of the rear car; it looks between the track 2.5 ahead of the front car and straight along it; it rolls with banking by 30%, and fully round loops. Look and up are damped; the camera glides in and out over 0.7 s, widening from 42 to 70 degrees. Used only while Ride is on, Follow is on, the followed marble is riding, and a coaster with riders is out, stopped or tipping; anything else is the usual camera.

Numbers:
- Draw calls and triangles (renderer.info, headless Chrome, 1024x768, the shadow pass included; line: Coaster station, lift, drop, right, track, lift, drop, loop, left, End station, 87 units of track, framed whole): before this step the coaster was 91 draw calls and 92,896 triangles; now 55 draw calls and 130,000 triangles. The rails' tubes (41,600 triangles, unchanged) are most of it; new: structure 12,100, train about 8,500 (each drawn twice with shadows). Draw calls fell because each car is a few merged meshes instead of 15 boxes.
- Sound levels (offline render with the game's own voices at the default volumes; loudest 50 ms, dB of full scale): screams -22 to -25, bell -22, roar at full speed -26.5, brake hiss -24, harness clunk -21, chain clack -36 alone; for comparison the floor tom -10.7, fanfare -21, gate release -18, bucket ding -27. A whole ride (`/tmp/render_ride.py`, ten marbles at Jupiter's gravity through station, lift, drop, loop, track, right, end): peak -8 dB, no clipped samples.

Not done, or not verified:
- **Never heard.** The levels are measured, not listened to. `/tmp/render_ride.py` renders a ride to a WAV for listening.
- Not on an iPad. Frame rate there is not known; draw calls fell and triangles rose by about 37,000.
- The physics' cowl is solid above the drawn seat: a marble that bounces onto the cowl while loading would look as if it were resting on the riders' heads (none was seen).
- The station platforms and roofs are not in the room rule: a piece built beside a station can pass through them (drawing only).
- The follow camera's clear-view search does not know about the roofs; the End station's roof was narrowed (eave 1.5 out) after it hid the tipping from the platform side.
- The car still looks boxy from behind: the tub's end walls (1.6 high) are the physics' and were not changed.
- Ride view: looked at in still frames only (top of the drop, in the loop, a banked turn), not in motion.

Lessons:
- In the ride view, an eye placed in the front car's frame swung into the rear car in the loop (the cars are 72 degrees apart there); placing it from the track at its own spot fixed that.
- The level right of a steeply banked car is short; the ride view's roll fell back to the car's own up there (a 75 degree lean). Using the level right of the track's direction instead keeps the lean small.

### 2026-12-16: ride view from the front seat, lower-looking cars, room for station platforms

Three fixes the owner asked for after step 4. Physics unchanged: no collider, car size, timing, forecast or stepping edits. The only change under `src/core/` is to the room rule (below).

- **Ride view** (`rideEye`, `RIDE` in `src/coasterRide.ts`). The eye was 2.15 above the rails over the rear car's riders, so the rear car filled the bottom of the picture. It is now 2.0 above the rails, 0.15 ahead of the front car's middle (over the front of its tub, just behind its riders), looking between the track 3.2 ahead (1.2 above the rails) and straight along the car. The picture is mostly track, with the front riders' heads and raised arms and the top of the front car's front screen at the bottom. Still placed from the track at its own spot (not from the car), damped, and rolling with 30% of the bank. At the End station it rises 1.3 while the train stands (eased over the 0.5 s stop) and stays up while the cars tip: the tipping tub and its open harness flap sweep up to about 2.9 from the tip hinge, and the eye would otherwise have been inside that sweep. `test/coasterLooks.test.ts` checks the eye stays over the front car's tub and above its end walls' tops, more than 1.4 from the rails anywhere else along the line (a loop's far side included), and outside the tip's sweep at the End station.
- **Cars** (`src/coasterCar.ts`). The physics' tub walls (1.3 high at the sides, 1.6 at the ends) are cut at 1.02 above the rails (`BODY.paint`, `clipAt`): below that they are painted as before; above it they are drawn as clear screens (`carScreen`, one clear mesh per car) with a slim frame along their top edges and up the end walls' outer corners, so their full height still shows. The painted body ends in a rounded shoulder all the way round the tub. The seat sides come down to the same line. The rear car has a tapered tail with two ringed red lamps and a bumper; the stripe moved down to 0.68 to 0.78. The physics' walls are exactly as they were.
- **Station platforms take room** (`stationRoom` in `src/core/pieces.ts`; `PLATFORM` moved from `coaster3d.ts` to `src/core/coaster.ts` so the drawing and the rule share one set of numbers). Each Coaster and End station adds blobs matching what is drawn: two rows of small blobs along the deck (bench included), two along the sloping roof, a thin column for each of the three roof posts, and three for the Coaster station's sign. A piece that would pass through any of them is refused as "no room". The legs under the deck take no room: like every support in the game they are left out wherever something built is in the way. The camera's clear-view search uses the same blobs (`Run.occluders`), so it now knows about the roofs.
  - Checks: the wide check's random-line builder (3,000 layouts, the same seeds before and after) refuses exactly as often as before (74 coaster pieces refused for no room while building lines, 13 End stations, 7 and 106 ordinary pieces one and two after the End station). Every coaster layout in the test files builds as before. One random run in `test/pieces.test.ts` (seed 22) now differs: a coaster line was one of its options, and that line's Coaster station roof passes through a domino run built earlier (seen in a screenshot); the run picks other pieces instead. A targeted search (runs that come back past a station) found 31 of 494 refused placements that were allowed before; in all but one the piece goes 0.2 to 1.0 into a deck, roof, post or sign. The exception comes within 0.1 of a roof post (the track's room is 0.18 wider than the trough everywhere).
  - First tries were too big: single rows of 0.75 blobs and fat posts refused a Coaster station beside a pinball board that it does not touch.
  - `test/coaster.test.ts` ("station platforms and roofs take room"): three placements found by search are refused, are allowed without the platforms' room, and really reach into the platform as drawn; every coaster piece but the drops, hills and loops ("too slow" there) after a Coaster station after 14 lead-ins; every ordinary piece one and two after the End station on six lines, painted and unpainted, refused exactly as without the platforms; every drawn part of each platform inside its room; no platform blob reaching the train (open harness flaps included) at either station.
- Wide check after this change: 150 races of ten at Jupiter's gravity and 150 at Earth's, 0 lost, stranded or left aboard.

Not done, or not verified:
- Ride view: still frames and two live frames in headless Chrome (software rendering), not watched in motion; not on an iPad. In a tight banked turn the front car's side screen and a rider's head can fill one side of the picture.
- The front screen's frame runs across the bottom of the ride view like a windshield's edge. Speculation: it may read as clutter on a small screen.
