# Disasters: design for approval

From the thread on `stream/disasters`, 2026-12-17. Nothing is built and nothing was run. "Fact" means read in the code today; the rest is proposal. Five questions for you are at the end.

## What "breaks" means

A disaster never touches `Run` or the save. Breaking is physics and drawing state only, kept as `sim.broken` (a set of piece numbers).

- **Track pieces.** Fact: the run's track is one triangle-mesh collider, built with the engine's option that smooths contacts across the mesh's inner edges, and the mesh builder can already leave a gap between two samples. Proposal: when pieces break, swap that collider for one with the broken stretches left out, once per wave of breaking, never every frame. A surviving piece that now ends in mid-air gets a short solid lip under its last bit of floor, so marbles leave over a solid edge, not an open mesh edge. One collider per piece was dropped: I expect a seam at every join that changes how certified pieces roll (not tested).
- **A broken stretch must go dead, not only hollow.** Fact: each step the sim finds the track sample nearest each marble and applies that sample's lift air, air brake or loop speed top-up. A marble falling through where an air lift or loop was would still be blown or sped up. So broken pieces' samples are skipped in that search. Samples are not renumbered, so surviving mechanisms are unaffected.
- **Mechanisms on one piece** (toilet, drums, frog, Ferris wheel, volcano and the rest). Fact: every machine with moving bodies has a `dispose` that removes them; fixed parts (plugs, gates, trapdoors) all hang on the shared track body through `Sim.addFixed`; solid extras (bowls, bumpers) already carry their piece number. Proposal: `addFixed` records the piece, so a break removes exactly that piece's fixed parts and extras, and the machine is disposed and dropped from the step loop. Fact: machines never attach marbles, so the ones it held simply fall. No kinematic body is left moving.
- **Railways and coasters.** Fact: one machine runs a whole line (all its trains, or the whole coaster). Proposal: a hit on any piece of a line wrecks the whole line, first station to last; trains and cars become debris and riders fall. So lightning ("one piece") on a rail removes the entire railway (question 2).
- **Start and finish never break**, by any disaster, including as a meteor's neighbor or under the flood: the start because GO needs its pen and gate, the finish so survivors can get home. The handoff excluded only the start (question 3).
- **Debris** is drawing only: 6 to 10 chunks per piece in its own paint, one instanced mesh for all, gone in about 3 seconds. Chunks do not touch marbles.

## Buttons, Rebuild, and the race

- One **Disasters** button opens a picker of six. One disaster at a time. With nothing built but start and finish, the five piece-breaking ones are dimmed ("Build some track first"); hail still works.
- **Rebuild** appears after any disaster. It lays the track again from the run with fresh machines and takes every marble off, like today's Reset. Fact: the start gate lines racers up and starts the countdown in one action, so "marbles back in the pen, waiting" does not exist today (question 5).
- Fact: adding a piece, Undo, Clear and opening a save already replace the whole track and every machine, so each of those also ends a disaster and clears the wreck. Tap-to-paint only redraws; the redraw must keep broken pieces hidden.
- GO stays live on a wrecked run: marbles roll to the first gap and fall. Only Rebuild repairs.
- The race code needs no change. Fact: places are given as marbles get home, so the first survivor home still wins, and a marble at rest off the track is tidied away after 3 seconds.

## Picking targets

`src/core/disasters.ts` holds the logic, with no three.js and a seeded random source so tests repeat. Each piece-breaking disaster first picks one target piece (never start or finish), then builds its effect around it, so something is always hit.

## The six disasters

Wind, water and shaking nudge each marble's velocity every step toward the moving air or water, the way the air lift does (fact). Nothing teleports. Each has a synthesized sound. They run on the physics clock, so Pause freezes them.

| Disaster | How it plays | What breaks |
|---|---|---|
| Earthquake | About 4 seconds of rumble and camera shake. Marbles get an oscillating sideways push (departure 1). Pieces collapse in three or four waves. | About a third of the pieces, at least one |
| Tornado | A funnel crosses the board in a straight line in about 8 seconds, through the target. Marbles within reach are dragged toward swirling, rising air, so they are lifted and flung. | Every piece the funnel's core crosses |
| Meteor | A glowing rock streaks in over about 1.5 seconds and hits the target. A blast pushes nearby marbles outward. A scorch mark stays until Rebuild. | The target, its two neighbors, anything else in the blast |
| Lightning | Dark sky, flash, bolt, thunder. Strikes one of the three highest pieces. Runs descend except at lifts, so that is usually near the top, and the run below it goes dead. | One piece |
| Hailstorm | About 10 seconds of hailstones falling as real balls, at most about 30 at once. Bigger than a marble, so none fits a slot, drain or tube. Each is gone about 2 seconds after it first touches anything. | Nothing |
| Flood | Water rises over about 3 seconds, holds a few seconds with a current, drains. Marbles under the line get water drag, buoyancy and the current. The target is one of the three lowest pieces; the line sits just above it. | Every piece whose lowest point is under the line |

## Risks, none tested

- **Hail in mechanisms.** For its 2 seconds a hailstone can sit in a train car, Ferris bucket, bowl or feeder mouth, and a moving part can pinch it and fire it out (known behavior of kinematic parts). Fact: finishing, counting, the camera and every mechanism look only at the marble list; hail is not in it, so it cannot finish, count as a rider or trigger anything.
- **Earthquake and queues.** Jolting a packed queue at a surviving feeder could wedge it (speculation). Rebuild clears it.
- **Swapping the collider**: its cost on a long run is unmeasured, and it might jolt marbles on untouched pieces (speculation). A test covers the jolt; if it stutters, all physics breaks happen in the first wave and only the drawing is staggered.
- iPad speed with 30 hailstones and up to 60 marbles: not checked.

## Where this departs from the handoff, and why

1. **Earthquake shakes marbles, not the track.** Shaking the real ground means turning the fixed track into a moving body, which changes the physics of every piece. Seen from the ground, a shake is exactly a sideways push on everything loose. The pieces are drawn shaking.
2. **Floating marbles are not real physics** (question 1).
3. **One collider swapped per wave**, not one per piece; **whole lines break**; **the finish never breaks** (reasons above).

## Building order and tests

Breaking and Rebuild with the meteor first; then lightning, earthquake, tornado, flood, hail. Each merges when tests pass.

Tests (`test/disasters.test.ts`, kept few to protect the suite's time): each disaster hits something across several runs and seeds; a broken piece holds no marble and its lift or loop no longer acts; a marble on an untouched piece is not disturbed by a break elsewhere; after Rebuild a race brings all ten home, as on a fresh sim; the saved run is byte-identical before and after; disasters mid-race neither throw nor hang, including with a railway and a coaster; hail leaves every piece whole; the flood breaks only pieces below its line.

Shared files: additive changes to `Sim` (piece recorded per fixed part, `breakPiece`, a rebuild, the skip in the sample search) and new event names in `machines.ts`. Fact: the frame loop plays a "ding" for any event it does not know, so disaster events get their own handling. The "delete or swap mid-run" stream also changes how the track is rebuilt; I rebase after it merges.

## Questions for you

1. **Flood: float or sink?** Glass is 2.5 times denser than water (fact: the marbles have that density). (a) Real: marbles sink and the current carries them along the bottom. (b) Game: buoyancy a little above their weight, so they bob and drift, as the handoff described. I recommend (b); still a force, not true to life.
2. **One hit wrecks a whole railway or coaster: acceptable?** A line that partly survives, with trains that stop short, is much more work; possible later.
3. **Finish unbreakable: acceptable?**
4. **The name "Tornado" is taken** by a piece in the strip. Call the disaster "Twister" in the picker, or keep "Tornado" for both? In code it is `twister` either way.
5. **Rebuild leaves the board empty and waits for GO** (like Reset). Or should Rebuild start a new race itself?

## Owner's answers (2026-12-16)

1. Float is OK. 2. Yes, one hit wrecks a whole line. 3. Finish unbreakable: OK. 4. Rename the existing Tornado piece to Twister; the disaster is Tornado. 5. Rebuild clears marbles and waits for GO.
