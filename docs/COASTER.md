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

Found, not fixed (older pieces, with fast arrivals the big drop makes common):
- Bullfrog: lost one marble in about one race in five after a big drop or three chutes, on every gravity, and once after two chutes on Earth. A marble bounces back off the queue at the barrier and off the open track. A clear tube over the queue made it worse (lost marbles at the tray even after slow lead-ins), so that was taken out.
- Toilet: lost one marble in 13 of 126 races (mostly Moon; also after two chutes on the Moon and after a spiral on Earth). A marble comes back up out of the bowl near where the track comes in.
- Wishing well: lost one marble in one of nine races after big drops (two drops, Jupiter's gravity).
- Tube rings are now spaced by distance (one every 0.8), not by sample count: the corkscrew, sampled finely, was a knot of rings with the marbles hidden inside.
