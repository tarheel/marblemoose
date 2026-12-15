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
- The loop inverts the car; if the engine cannot hold marbles in an open tub through it even with the forecast's margin, fall back to a clear canopy over the tub, and say so.
