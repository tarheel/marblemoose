# Handoff: where marblemoose stands

Written 2026-12-12 (Pacific) at commit `5e733af`, at the end of a long working session, so a new session can pick up without the conversation. The README describes how the game works; this file covers what the README does not: how the owner wants the work done, why things are the way they are, what was tried and dropped, what has never been checked, and what was agreed for the next piece of work (trains).

Statements here are facts unless marked **(speculation)** or **(proposed)**.

## 1. What this is

A marble run builder for a young child to play on an iPad, as a web page. Live at https://tarheel.github.io/marblemoose/, deployed by GitHub Actions from `main` (test, build, deploy to Pages).

The child it is for likes simulations of marble runs, weather and natural disasters, trains and other transit, and space (planets, black holes). Reading or math content would be a bonus and is not required. He already has a 3D marble run app (Pocket Marble Runs), which is the bar: this has to be 3D, and better or more customizable.

What exists and works today:
- Piece-based builder: pick a piece from the strip, it is added to the end of the run. Delete removes the last piece. Clear, Saves (on the device), Settings (sound, music; added 2026-12-16).
- 19 pieces: start, straight, long, left and right curves, U-turns, S-bends and spirals, chute, bumps, loop, air lift, toilet, drum set, Ferris wheel, finish.
- Rules that refuse a piece that cannot work (ended, too low, too high, no room, too slow for a loop).
- Three gravities (Earth, Moon, Jupiter), per-piece paint, a follow camera that moves to a clear view, see-through track.
- Sound synthesized on the spot, including an original waltz for the Ferris wheel.
- 171 tests that run real physics, about three minutes.
- (Added 2026-12-13, 12-14.) Railways through build step 2: marbles ride trains. See section 6.

## 2. How the owner wants the work done

Standing instructions, in his words where quoted:

- **Merge straight to `main` whenever the tests pass, and say what went out.** No pull request step.
- **The repository is public.** No names or personal details of the child or family in any committed file. This file follows that.
- **Ask before building anything big or ambiguous** ("clarify before approximating"). For new pieces he has twice asked to discuss details before any code. Small, clear requests: just do them.
- **Reports**: blunt, short, precise. Label fact versus speculation. Say what was checked and what was not. American spelling. When referring back to an earlier term, re-explain it briefly. No recap of steps.
- **Which model does what (2026-12-15):** Fable for planning, and for debugging something really tricky; Opus for implementation; Sonnet when that is all a job needs.
- **Delegate to a cheaper model when appropriate.** Tightly coupled physics tuning is not a fit. Models, sounds, README updates and other well-specified, checkable work are.
- **Nothing copyrighted.** Music is original; characters and machines are generic (the toilet's hand is a plain white glove, the planned steam engine has no face).
- Do not hide unfinished features behind URL parameters; nobody is playing the game yet (2026-12-15). Say in the README what is unfinished instead.
- Commit messages are plain sentences about what changed. Each session supplies its own attribution lines to end them with.

## 3. Design principles he has set

- "Each 'piece' should just work... You shouldn't have to do a lot of trial and error to get the angles just right." So every piece is certified by tests in every context it can be placed in, on all three gravities.
- "I do want the user to have to put some thought into connecting things in a valid way." So there are rules, and they are about real constraints (height, speed, room).
- **Real physics.** He rejected scripted motion twice: marbles that "teleport" between drums, and Ferris wheel loading that "isn't realistic". The rule now in the code: a mechanism only ever moves its own parts (a plug, a trapdoor, a drum, a bucket). Nothing carries, steers or places a marble. The air lift is the one place a force acts on marbles directly (moving air).
- Freeform drawing "gets repetitive quickly": the builder is pieces, appended to the end. The board is unbounded.
- Later, in his order of mention: terrain and natural disasters, server-side saves, trains as "a significant part".

## 4. Things worth knowing that the README does not say

### The feeder took most of a session, and why

The drum set and Ferris wheel need marbles one at a time, each from rest in the same spot. Getting one marble out of a queue is the hard part: **a queue under pressure packs two abreast in the track and wedges itself in front of any single-marble opening.** Two marbles lean on each other across the opening, or one rides up the wall on another's shoulder, and nothing moves. This is static, so it never clears on its own.

Tried and dropped, so nobody tries them again:
- Bowl with a narrow drain and a plug: marbles bridge the drain.
- Narrow cage with a bar gate and a trapdoor floor: perfect for single-file arrivals, wedges at the cage mouth under a crowd.
- A wide flare on the slot mouth: more marbles intrude, more kicks, more jams.
- Rocking the drum a fixed amount, or trying left, right, center in turn on a timer: works but slow (2.3 to 4.9 seconds a marble) and erratic.

What works (shipped): a slotted drum that **looks where the nearest waiting marble is and points the slot at it**, holds still once a marble is part way in, and sweeps slowly if nothing goes in. Details that each fixed a real failure:
- The drum is built from solid convex shapes. As a hollow mesh, marbles were pushed through its wall and ended up inside it.
- Slots are open to 0.76 high, not 0.5: a marble riding high on its neighbors has to rest on the moving drum, not on a fixed ledge above the slot.
- The floor under the near slot slopes toward the drum, and reaches back under the slanted end of the track. A level floor let the last marble stop short; a gap there let marbles be squeezed through.
- Side walls beside the drum are no wider than the track, so a marble cannot tuck in where no slot can reach.
- The drum never moves more than a small step per tick. A one-step snap back to center once threw a whole queue backward at 8 units a second.
- The marble over the trapdoor drops from wherever the drum stopped (it settles in the corner between slot and wall), so loading the next one overlaps with dropping this one.

Ideas not built, if more speed is ever wanted **(speculation)**: two lanes with a divider and a two-pocket drum (no narrowing at all, maybe 0.85 seconds a marble); a spinning-floor bowl with a tangential exit (marbles that cannot enter go round again instead of pushing).

### Friction

Marble on track is 0.6. Marble on marble is 0.09 (was 0.6 until `5e733af`). With grippy marbles a queue wedged solid across open track and stayed there after the way ahead cleared. Rapier takes one number per solid, so marbles carry 0.3 with the Multiply rule and every other solid's number goes through `grip()` in `src/core/sim.ts`. Use `grip()` for any new solid.

### Drum pads are measured, not designed

`DRUM_PADS` x positions are where the engine lands a marble on Earth. Any change to the drop (feeder floor, trapdoor lean, friction, restitution) moves them. After such a change run `VITE_CALIBRATE=1 npx vitest run test/drums.test.ts`, copy the printed numbers into `DRUM_PADS`, and set `DRUM_TRAY.from` about 0.6 before the printed tray landing point. The ordinary drum tests fail if this is forgotten.

### Queues back up, and that is physics

Feeders pass about one marble every 1.5 seconds on Earth; the Ferris wheel one per bucket (1.87 seconds). GO can drop up to 10 marbles half a second apart, and can be pressed again (cap 60 in play). So queues form. A long queue backs up along open track, fast arrivals can knock marbles off it, and a queue that backs into a loop falls out of the loop. Seen in stress runs with 20 to 30 marbles. Not fixed; faster service is the only real cure.

### Working tips

- `window.marblemoose = { view, sim }` exists in dev builds only (`npm run dev`), for poking at the camera and mechanisms from a browser script.
- Headless Chrome with software rendering runs the sim at about half speed. Good for "does it draw, are there script errors", not for watching a whole run.
- `test/helpers.ts` has `play()` (did every marble get home, any strays, event counts) and `pace()` (seconds between marbles through a feeder). Most diagnosis this session was a throwaway test printing marble positions relative to a mechanism.
- Kinematic bodies (drum, buckets) push with unlimited force. Anything that can trap a marble between a moving part and a fixed one will fire it out or through. Check every new moving part for pinch points.
- The Ferris wheel's exit track runs 1.2 to the side of the wheel because the buckets are solid; at 0.75 they swept through the track.

## 5. Never verified

- **Sound and music have never been heard.** Everything in `src/audio.ts` was written blind, including the waltz. Needs a listen on a real device.
- **iPad:** he has tested on one some (2026-12-15) and will go on doing so; nothing here has been checked on one by Claude. Originally: never run on an iPad or in Safari. Touch gestures (drag to orbit, pinch to zoom) are untested on a real device.
- The live page was not loaded after the last two deploys; the workflow reported success.
- The hand on the toilet was seen in one close-up screenshot. It may be too small to notice from the default camera **(speculation)**.
- No browser check was done after the faster-feeder change (`5e733af`); it changed timing and the glass side panes, not the models.

## 6. Trains

### Progress (2026-12-13)

Build step 1 is done and on `main`, hidden from the strip unless the address has `?trains` (always shown in `npm run dev`), because marbles cannot ride yet and the first station's marble track ends in the air. What exists:
- Pieces `station`, `rail`, `rail-long`, `rail-l`, `rail-r`, `station-end` (the far station; the strip calls both "Station"). Roles `station` and `rail` keep them out of the ordinary piece tests and random runs.
- `Run.onRails`, the strip switch, the rules in section "Railways" of the README, and `Run.lines`. Rail samples are kept apart from marble track samples (`RawPt.rail`), so the sweep never sees them.
- `src/core/rails.ts`: `layTracks` lays both tracks and the turnarounds; `Loop` measures the closed track. Every curve stays above radius 1.4 (tested; tightest is the turnaround at 1.6).
- `Trains` in `src/core/machines.ts`: kinematic engine and open car per train, all on one timetable with an offset each (no state but a clock, `tau`, in Earth seconds). Speed 2 a second, half-cosine speed ramps of 2.5 seconds, 1.2 seconds stopped at each apex with the car centered on it.
- `test/trains.test.ts`: rules, rebuild and undo, ground and room, curve radius, and trains on all three gravities (both stops, dwell, full lap, body matches timetable, clearance).

Where this departs from the proposal below:
- **Train count.** One per 10 units left about 1 unit between trains on long lines, because slowing down and speeding up costs more than the 2 units estimated. Now: as many pairs as fit with 2 units of clearance (`TRAIN.clear`). A 29-unit loop gets 2 trains, a 95-unit loop gets 8.
- **No paired stops.** The two tracks differ in length on curves, so the two apexes are not exactly half a loop apart. Trains keep to the timetable regardless; nothing depends on pairing.
- Far station: marble track leaves 1.4 below the rails (proposed 1.2), 1.4 beyond the apex. The first station's rails are 2.6 below the incoming track. All in `RAIL`; step 2 will likely change them.
- Stations draw nothing but track yet (no platform, roof, hopper or tray).

### Progress (2026-12-14): step 2 done, and his first round of feedback

He tried step 1 with `?trains` and an air lift into a station; marbles fell to the ground. Now:
- **Loading changed from the proposal.** A hopper (a heap over a gated funnel) jammed on every world: marbles arch over any sloped opening narrower than a few marble widths, and two marbles can wedge across anything between one and two widths. Shaking helped but not enough. What works: marbles queue single file in a clear tube against a gate (`HOPPER`, `Trains.step`), which lifts only while a car is stopped below and until five have gone through; they roll off into a straight-sided chute (0.6 across, so single file and nothing to arch against). The gate never shuts on a marble while the car is still there.
- **Unloading:** the car tips 2.0 rad (past upright, so its side slopes down) about a hinge on its outer bottom edge (`Trains.poses`, `TRAIN.tip`) into a long gentle tray. The tray's back wall sits below the lowest the car's edge goes, after marbles got crushed between them and flung.
- **Bugs worth remembering:** (1) a kinematic body given q one step and -q the next spins a whole turn in one step and flings what it carries; `Trains.place` keeps quaternions on the same side. (2) A queue can reach back into the start tube; `Sim.spawn` now refuses while the spawn spot is occupied, and the frame loop waits.
- Stops: 2.2 s at the first station, 3.4 s at the far one. Car is 1.4 long with 0.5 walls. Train count: one pair per 60 units of loop (`TRAIN.pairPer`); he said 10 on a short line was too many.
- Looks: traditional track (ballast, ties, rails, concrete piers), no paint on railways; tank engines in four liveries, plank wagons; each station has a deck, platform with canopy, and a brick house (`STATION`, `rails3d.ts`).
- Tested: 10 marbles home with no strays on two lines (one straight after the start, one after an air lift with curves), all three worlds (`test/trains.test.ts`).
- The Station piece is no longer hidden.

Later on 2026-12-14: the camera follows marbles riding a train (`along` in sim.ts ranks a marble off the track just past the furthest track sample it reached, `Marble.reach`); engines chuff (two beats a wheel turn, synthesized), puff steam from the chimney, and whistle as a train pulls out, at most every 9 s, only while marbles are waiting, riding, or just off (`Trains.active`, `TRAIN.linger`). Real recorded sounds could replace the synthesized ones if he supplies files (the workspace cannot download them).

Still to do on trains: not checked on an iPad.

### Progress (2026-12-17): step 3, hills

- **Pieces.** Hill up (`rail-up`) and Hill down (`rail-down`): 0.3 level, the grade easing from 0 to 1 in 4 over 2, 4 straight at 1 in 4, easing back over 2, 0.3 level (`RAIL.hill`). Each rises or falls 1.5. No new machinery: `Loop` and `Trains.pose` were already 3D, so cars pitch on the climb by themselves. Ties now pitch with the rails. Engines chuff louder climbing and softer coming down (`TRAIN.climb`).
- **Height.** A flat line costs about 3.8 from the marble track into the first station to the track out of the far one. Three Hill ups more than pay that back (+0.7), so a line is a third way to gain height.
- **Tests:** rise and grade, the ground rule on the way down, curve radius on a hilly line, ten marbles over a hilly line on all three worlds.
- **Wide check** (`tools/dev/checks/train_lines.test.ts`; 60 random lines each after about 25 lead-ins, from a start height of 22, ten marbles, one race in 20 with 1 and one with 25). Hills lose no more than flat lines: clean races were 39 of 60 with hills against 46 flat on Jupiter, 27 against 28 on Earth (different random lines, so noisy). **The railway itself loses marbles in both, and this predates hills.** Most losses are at the first station: the car's floor holds only two marbles (0.84 inside, a marble is 0.44 across), the rest stack above the 0.82 rim and roll off as the train pulls out. Some are at the far station, flung while the car tips. Not seen in the suite's ride tests (gentle lead-ins, start height 16-20).
- **Tried and dropped** for the first station: a car 0.96 wide (two abreast) and 0.7 deep with a shorter chute fixed many first-station losses but made far-station losses much worse (the taller side sweeps lower as the car tips); 0.96 wide alone made both worse. Not yet tried: a longer car (single file, second layer nested lower), a lower load per car, or a different unloading. Next step in this stream.

The owner's brief: a train station is a piece; the player then builds a rail line from rail pieces until it ends at another station; a steam engine is waiting to carry the marble; the destination station connects back to ordinary pieces.

### Decisions he has made

| Question | Decision |
|---|---|
| How trains run | Several trains on a loop: double track, a turnaround at each station |
| Hills | Yes, gentle hills. Trains are a third way to gain height (after the air lift and the Ferris wheel) |
| Strip | Rail pieces replace the strip while the run is on rails; it switches back after the far station |
| Stops | A train stops only when it is at a station, and takes everything waiting. Trains between stations keep rolling |
| Number of trains | Automatic (decided 2026-12-13) |

### The design as proposed to him (he has read it; only the table above is confirmed)

Building a line **(proposed)**:
- The player builds one path: Station, rail pieces, Station. The game lays two tracks along it, out and back, and a turnaround loop inside each station.
- Rail strip: Rail, Long rail, Left, Right, Hill up, Hill down, Station. Tunnels wait for terrain.
- Sizes, none tested: tracks 1.6 apart; stations about 3.4 wide by 4.5 long; curves wide enough that the inner track's radius stays above 1.4.
- Rules: the whole corridor (both tracks, both turnarounds) needs room; rails stay clear of the ground; a hill climbs at most about 1 in 4.
- Height: the first station uses about 2, the far station about 1.2, each Hill up gains about 1.5.

Trains **(proposed)**:
- A steam engine pulling one open car. Both are solid moving bodies that follow the rail; marbles ride in the car as real marbles, the way they ride in the Ferris wheel's buckets.
- An even number of trains, roughly one per 10 units of loop, evenly spaced. The stations are at opposite ends of the loop, so one train reaches the first station as another reaches the far one, and they stop as a pair for about a second.
- A train between stations keeps moving while others are stopped. It closes about 2 units on the one ahead, and the gap opens again when it makes its own stop. This needs a minimum gap, which one train per 10 units gives.
- About 2 units a second on Earth, scaled with gravity like the wheel.

Stations **(proposed)**:
- Loading: marbles collect in a hopper with a plug (the toilet's bowl and plug, without the hand). When a car is stopped underneath, the plug opens and everything waiting drops in. No feeder: nothing here needs marbles one at a time. A car holds about six in one layer.
- Unloading: the car tips sideways into a tray, as the wheel's buckets do, and ordinary track carries on from the tray.
- Loading and unloading are at the outer ends of the loop, so marbles come straight in at one end of the line and straight out at the other.

Look and sound **(proposed)**: a generic steam engine (boiler, funnel, cab, wheels with rods, smoke puffs), each train a different paint color, no faces. Chuff in time with the wheels, whistle on leaving, bell on arriving.

Build order **(proposed)**:
1. Rail pieces, strip switching, rules, and trains circling an empty loop.
2. Stations: hopper loading and tip unloading, with every marble home on all three gravities.
3. Hills and curves, certified the same way.
4. Looks and sounds (a good candidate to delegate).

### How it could fit the code (speculation, not designed in detail)

- A rail piece can be a centerline drawn by the same `Turtle` as track pieces, flagged as rail so the sweep builds rails and ties instead of a trough and no marble collider. The two tracks are that centerline offset to each side.
- `Run.check` needs a notion of "on rails": after a station only rail pieces and a station are allowed; after the far station, ordinary pieces again. The strip reads the same state.
- Cars are kinematic boxes like `Wheel`'s buckets, placed each tick from distance along the loop; tipping is the same sideways rotation.
- The hopper can reuse the `Plug` class from the toilet.
- Risks: marbles sloshing out when a car starts, stops, turns or climbs (limit acceleration, tall walls, test at Jupiter gravity); the corridor's size making lines hard to place; the hopper dropping more than a car holds; a marble pinched between a moving car and a platform.

## 6b. Rollercoaster

The design agreed 2026-12-15, with his decisions, is in [COASTER.md](COASTER.md). Progress notes go there.

## 7. Backlog

Done 2026-12-14 from his feedback: sound starts from more kinds of tap (Safari only allows it from some); Ferris wheel music plays only while a marble rides and a little after, picks up where it left off, and no longer blips when a piece is added; see-through wheel cars; drum kit with different shells, a hi-hat and its own sound per drum; a toilet that looks like one (deep tank with lid, white seat, a big hand that takes hold of a lever) and a slower flush in which the water swirls marbles round the bowl (a force on marbles below the water line) before the drain opens.


- **Pieces (2026-12-14).** Built: trampoline (the drum machinery with its own measured layout, `TRAMP_PADS`, re-measure with `VITE_CALIBRATE=trampoline`), gumball machine (marbles wait on a spiral in the globe; a feeder lets one go when the hand, having put in a quarter, turns the dial). He approved the rest of the list and left the order to Claude; Claude's plan: lazy Susan, hamster wheel, tornado, then the others. (Dominoes are done, 2026-12-15; next proposed: the rollercoaster, with a written design agreed before any code.) Done 2026-12-14 late: lazy Susan (`Susan`: an eighth-turn turntable, feeder drops into the pocket under it, outward-leaning pocket floors, gap in the fence half a turn on), hamster wheel (the Ferris wheel machine with `look: 'hamster'`: cage, running hamster, squeaks, no music), tornado (a rising two-turn spiral tube using the air lift's flow, inside a funnel cloud with debris and a cow; `Tornado.wind` drives the look and a roar). He also asked to drop the world buttons for now and have marbles go fast: play uses Earth's look and Jupiter's gravity (`PLAY` in main.ts); tests still run all three gravities. His notes: dominoes (asked how the marble gets to the next piece; Claude's answer: it waits behind a gate while the chain falls, and the last domino knocks the gate open); claw crane (fiddly physics is fine, failing now and then is funny, add stuffed-animal prizes, but the claw must always position to try for at least one marble); bullfrog (hop a few times with marbles in its mouth before spitting); rollercoaster (new track pieces and also a real coaster: marbles ride in cars with people who scream on the drops). Other ideas in the list: trebuchet, rubber duck, gondola, jack-in-the-box, hamster wheel, black/white hole, volcano, tornado, rocket.
- **Racing (2026-12-15).** He said marbles always finish in the order they started and asked for chaos, collisions and lead changes. He agreed to: a race start as the normal way every run begins, Plinko, and a finishing order. Done:
  - **Race start.** The start piece is a pen (`PEN` in pieces.ts) holding ten numbered racers (`RACERS` in constants.ts, each with a name and color) behind a gate (`Gate` machine). GO fills the pen and runs the countdown beeps, red/red/green on a light post. The barrier swings up and the pen's long gentle taper funnels them onto the track. A short, steep taper jammed (marbles arch across a narrow funnel), so keep it long.
  - **Finishing order.** `Sim.finished`, shown as a podium (`#podium`) with a fanfare and "X wins!".
  - **Plinko** (`PLINKO`): a sloped board with alternating rows (one peg plus a wedge off each wall, then two pegs; every gap is about 1.5 marble widths). Pegs are `slick` (springy, no friction). A clear cover keeps fast marbles in. Lessons: with gaps of about 1.1 widths, two marbles arch across two pegs and jam. Extras must use one winding per triangle: doubled triangles defeat the two-sided internal-edge fix, and squeezed marbles pop through. The board must start under the track's end, level, or marbles pushed back by the pack drop through the gap. `test/race.test.ts` covers races.
  - **Wishing well** (`WELL`): a coin-funnel bowl (height falls as 1/r) that the track enters tangentially over its rim. Marbles spiral in, jostling, and drop through a hole two marbles wide (narrower lets two bridge it) into a tray. The rim wall is tall with an inward lip except where the incoming track crosses it; one fast marble jumped a low wall. Its room blobs sit low so the incoming track clears them. Shuffle about 0.5–0.7, the best of any piece. No decoration yet (roof, bucket, crank would suit it).
  - **Split lanes** (`LANES`): a covered board split by a divider into a steep fast lane and a shallow slow lane on a raised, ribbed shelf that ends in a step down; a long taper merges them. Shuffle about 0.3–0.45. Lessons: bumps must have faces gentler than the board's slope or a marble stops against one. Nothing on the board may meet a marble's path at a face: the cover first dropped vertically past the step and walled the slow lane in. In single-file play every marble comes in exactly on the middle line, so a divider point on that line balanced a marble on the Moon forever; the point is now off center. One Moon race after a chute lost a marble (play no longer uses Moon gravity).
  - **Bullfrog** (`Frog` machine, `FROG` dims; built 2026-12-15 from his notes): marbles roll off the track into its lower jaw, a kinematic box with a lip. Once 4 are in (or 1.4 s after the first), a barrier drops across the track behind them. It hops three times (croaking) to turn round, drops its jaw 1.8 rad to spit them onto a tray, closes it, and hops back; then the barrier lifts. Lessons: the first jaw was too shallow, so the second layer of a full mouthful rode over the side walls on the turn. Sides were then 0.8 and the lip 0.45 (with a deeper drop in so the track clears it); sides are 1.3 since 2026-12-15 (see COASTER.md, Progress). A hop's upward pull stays below gravity (`HIGH`, `HOP`; time scales with gravity like other machines). The jaw is a plain box: a rounder look would help.
  - **Pinball** (`PINBALL`, `Bumpers` machine): a covered board with six round bumpers (restitution 0.7, `kick`), which light up and ding when hit (the machine only watches; the bumpers are board parts). Plinko and pinball now share `board()`. Lessons: the first bumper must sit off the middle line, because every marble arrives on it and a fast one (two chutes, Jupiter) bounced straight back up the chute and over its side. Every covered board has a hood over its landing, high enough for the incoming track whatever its slope, plus back-wall panels up to it either side of the track, so nothing can bounce back out over the board's back.
  - Bullfrog fixes found by random runs: its tray reaches well back under it (a marble perched on the tray's back wall got scooped by the closing jaw); it squats before hopping so a marble perched on the mouthful at the track's end drops in, and it waits while anyone is between the barrier and its mouth. The throat wall is now part of the frog, not the jaw: on the jaw it swung out flat into a shelf that caught marbles and flicked them away.
  - **Volcano** (`VOLCANO`, `Volcano` machine): the track ends over a crater at the top of a cone. After 1.2 s with marbles in it, the volcano rumbles (smoke, glow, low noise) and then blows: a steam blast accelerates the marbles that were in the crater up and outward, like the tornado's wind. They land on the cone and roll into a moat that slopes both ways to the exit. Lessons from a long fight:
    - A piston launch failed: the crater wall killed the outward kick, so marbles went straight up and back in forever.
    - The blast caps speed (`TOP`, `SIDE`) rather than only pushing, because stacked marbles added up and threw outliers over everything.
    - It pushes only marbles that were in the crater when it blew, leaning away from the incoming track.
    - The crater's floor and wall are solid convex bodies the machine adds. Crowds of fast marbles pushed through thin trimesh floors and walls, and got trapped inside the cone.
    - The far lip is low, upright and dead: a springy lip bounced fast marbles back out; one leaning in caught the eruption.
    - The track ends 0.5 above the rim, so no marble wedges between the track end and the cone.
    - A clear screen above the moat wall, notched where the track crosses, catches mid-air collisions.
  - **Black hole and white hole** (2026-12-17; `HOLE` and `blackHole()` in pieces.ts, `Hole` machine in src/core/hole.ts, look in src/hole3d.ts, sound `warp`). The track ends over the rim of a dark funnel with the wishing well's shape and entry (same sizes: it already handled every lead-in, fast arrivals included). Marbles spiral in and drop through a hole two marbles wide into a closed chamber (floor 0.85 under the hole, a solid disc the machine adds). The machine takes the lowest marble in the chamber and puts it down in the white hole, 2.0 beyond the funnel's edge, in a V tray that falls 0.45 over about 2.4 into the track, rolling at 0.6 (Earth; scaled by the square root of gravity). One every 0.45 s (Earth) at most, and only while no marble is within three marble radii of the white hole's spot. Marbles in the chamber, and piled over the hole, are `held`. It moves a marble, which he allowed for this piece only. The white hole sits a little under the funnel's rim, so the piece uses only about 1.3 of height, though the chamber hangs about 3.4 under the entry (that is what "too low" sees).
    - Wide check (throwaway, not in the suite): 300 races of ten at Jupiter, 300 at Earth, 100 at the Moon, after 29 lead-ins with 7 different pieces after it and start heights 20 to 27; and 25 streams each of 1 and of 25 marbles at Jupiter and Earth. Zero lost, stranded or held at the end, in all of them. At most 6 marbles were in the chamber at once. It cannot go straight after the boards, the well, the volcano, the pile-up or the Ferris wheel (no room, as the well); with a Long between, it can, and those were checked too.
    - Look: a deep purple funnel with glowing arcs (orange, pink, violet) turning faster nearer the middle, a black disc over the drain, a purple glow; the white hole is a bright ring standing across the tray with rays, which flashes and throws sparkles as each marble comes out, while the black hole's swirl speeds up. Sound: a falling whoosh, then three rising bells. Neither heard nor seen on an iPad yet.
  - Random-layout tests now run at Jupiter's and Earth's gravity only (play uses Jupiter's). Known Moon issue: a fast marble can circle up a toilet bowl and out through the gap where the track comes in.
  - A Ferris and hamster wheel now has a short clear tube after its tray: a marble tipped out sideways could roll over the trough's lip (found by random run 20).
  - **Pile-up gate** (`HOLD`, `Pileup` machine) and **dominoes** (`DOMINO`, `Dominoes` machine), both built 2026-12-15 on one shared holding pen (`hold()`, `PenGate`).
    - Measured over 20 lead-ins, order going in against order coming out: shuffle about 0.4 for either (Plinko and pinball about 0.1), and the field comes out within about 2 seconds.
    - The pile-up gate waits for every marble still on the run behind it, with no timeout, as he prefers for holding pieces. It does not count one on the ground, or one that has sat still 4 s without a mechanism holding it.
    - The dominoes are real bodies, each knocked over by the one before, under a fifth of the world's gravity (so a row takes about 5 s at Earth pace, time for the pack to gather). Two things are not contact physics: the flap swings when a marble reaches it rather than being pushed by it (no marble is slowed), and the button is a check on how far the last domino has fallen.
    - The gate only shuts with the pen empty and the dominoes up, so nobody can be shut in without having set them off. `stalls` counts rows that failed and were timed out (20 s); tests require 0.
    - Lessons: an S-shaped row with tight half turns (0.43 radius, 34 degrees a domino) stalled about one time in five, depending on where it stood; a wide U (17 degrees a domino) has not in 48 tries. Two slow marbles side by side can stand still on the standard 0.15 slope, so the track steepens on the way into a pen. The hood must clear a marble riding up the track's wall, or it pinches it.
  - Every covered board (`board()`) now slopes a little under the track's end. It was level, and a marble knocked back beside the track could stop there for good (pinball, found by random run 14).
  - **Older faults fixed the same day,** found by racing ten marbles through each piece after about 30 different lead-ins (a smaller version is now in `test/race.test.ts`; 378 such races over Plinko, pinball, tornado and the pile-up gate ended with everyone home):
    - Plinko held two marbles for good between a peg and a wedge (always, when placed right after the start at play gravity). Its pegs are now a machine (`Pegs`): when a marble has stopped, they all slide 0.11 from side to side until it goes. Marbles also left the board hopping, and one flew over the next piece's hood: the track out is now a short steep clear tube.
    - Plinko, pinball: a pair could be pinched under the front of the hood, or hop on top of it. Boards are now entered through a short steepening tube (`boardEntry`). The volcano still has the old open entry; no failure seen. (Split lanes got the tubed entry and a hood on 2026-12-15, after fast arrivals flew off it.)
    - Tornado: a slow marble could rest in the dip just before the air starts. The air now starts 0.4 earlier.
  - Adding a piece changes which layouts the random-run tests build, so they can turn up older faults.
  - **Rocky road** (id `rough`, `ROUGH` in pieces.ts; built 2026-12-16). A wide covered board (4 across, 0.25 slope) like a dry creek bed: seven boulders (round slick posts from floor to cover, drawn as lumpy stones inside them), each on a low round mound, with pebbles between. Entered and left like pinball (short clear tubes).
    - Shuffle, order into the piece against order out, ten racers after 24 lead-ins at Jupiter's gravity, measured with one throwaway harness for every piece so the numbers compare: rocky road about 0.16; pinball 0.19, split lanes 0.17, Plinko 0.24, pile-up 0.41, wishing well 0.63, plain straight 0.00. It does not reach the 0.3 aimed for.
    - Why (measured, then reasoned): the pen sends the field out about 0.3 s apart (Earth time), 2.5 to 4 s first to last. To mix them a piece must delay marbles by different amounts of the order of seconds. A board that never holds a marble cannot: on a floor that falls everywhere marbles only speed up, and a line that is a few tenths of a unit longer costs a few hundredths of a second. Bounces back up the slope (off boulders, bumpers, pegs) are the only big delays, and they top out about 0.2. The pieces that mix more hold marbles (pile-up) or send them round and round (wishing well).
    - Tried and dropped (shuffle at Jupiter's gravity, 12 lead-ins unless said): cobbles alone, gentle along the board and steep across, 0.05; steeper cobbles 0.08 to 0.13, and they stranded marbles; a dished floor 0.01; an air brake before a shallow board 0.03; a shaking floor (a moving kinematic bed) 0.05 to 0.22, and shaken hard it stranded marbles; boulders closer together 0.13 (marbles follow each other down the lanes between them).
    - Lessons: overlapping bumps (the higher of two) leave a crease between them, and a crease next to a boulder held a marble leaning on the boulder for good (2 of 12 races). So no pebble comes near a boulder: each stands on its own mound. Two marbles side by side can lean on each other across a gap narrower than two marbles between a round post and a wall (a static arch even with slick posts); gaps here are about two marbles or more. A wider board needs a longer narrowing (3.4).
    - Checks: wide check (ten racers, 30 kinds of lead-in including a coaster line, 9 pieces after, starts 10 to 35): 0 lost or stuck in 300 races at Jupiter's gravity, 300 at Earth's and 100 at the Moon's. `test/race.test.ts` races it in RUNS, after every lead-in of the full-field block and after the fast lead-ins.
    - Only a straight version. Curved ones were not built: the board is straight, and a curved board would need its own floor, cover and narrowing.
  - **Marbles of different weights** (2026-12-16). `MARBLE_KINDS` and `RACERS` in constants.ts; `Marble.heft` in sim.ts. All the same size (mechanisms count marbles by where they are, and many clearances are set for 0.44, so sizes were not tried). Steel 1.2 (Blue, Silver, Black: shiny metal), glass 1.0 (Red, Green, Purple, Orange: the swirl), bubble 0.65 (Yellow, Pink, Teal: clear). Kinds alternate along both rows of the pen. Each kind has its own knock sound (`clack` in audio.ts; not heard by anyone).
    - Physics: the marble's density is scaled, so contacts use the real mass. Moving air and water push every marble alike, so the air lift, tornado, air brakes, the toilet's water and the volcano's steam change a marble's speed by 1/heft. Drag (`LIN_DAMP`) is not scaled: it is about ten times what air drag on a real marble would be, so it stands mostly for rolling losses, which grow with weight.
    - The range is set by the volcano. Its steam left marbles of 1.25 in the crater now and then (3 of 60 races) and 1.3 often; at 0.5 a light marble knocked by heavier ones was thrown clear of the moat. 1.2 and 0.65: 0 of 108. A first try that also scaled drag by mass lost bubble marbles off the trampoline at 0.75 and less (they fell short of the tray), and a feeder jammed once at 1.4.
    - Checks: 120 mechanism races (11 mechanisms, 6 heights, both gravities) at 1.3/0.8 and 220 at 1.3/0.6 and 1.35/0.5 found only the volcano limits above. Wide check at 1.2/0.65: 250 races of ten at Jupiter's gravity, about 11 each through 23 mechanisms and lines (toilet, drums, trampoline, Ferris and hamster wheels, Lazy Susan, gumball, bullfrog, volcano, tornado, air lift, pile-up, dominoes, wishing well, Plinko, pinball, split lanes, rocky road, two coaster lines, a railway, a loop, a corkscrew), random lead-ins and pieces after: 10 races went wrong, all faults that happen with equal masses too (below). `play()` in the tests still drops glass marbles: with mixed kinds, the Moon railway test failed on that fault.
    - Is racing less predictable? Twelve layouts (plain track, drums, Plinko, well, lanes, volcano, pinball, toilet, frog, pile-up, a coaster line), each raced six times from start heights 0.01 apart, Jupiter's gravity. Equal masses: mean shuffle of start order against finish order 0.40; the winner differs in 66% of pairs of runs, the podium in 84%; 3.4 different winners per layout. With weights: 0.38, 54%, 78%, 2.9. So the weights did not make races less predictable in this measure (the differences are about the size of the noise). On plain track the racer at the middle of the front row (Yellow) wins every time either way: the order the pen lets them out decides it. Four layouts with the rocky road against the same with pinball, with weights: shuffle 0.30 and 0.29, winner differs 50% and 42%.
  - **Found, not fixed (2026-12-16)**, both with equal masses too:
    - **A race through a railway station loses a marble.** `start, station, rail, station-end, straight, finish`: one racer, sometimes two, lost in 6 of 8 races (heights 14, 20, 26, 33; Jupiter's and Earth's gravity); in the wide check 8 of 10 races with a station lost one (station after a straight, chutes, a pile-up, a toilet, the rocky road and others). Every lost marble was last on the track at the end of the first station's track (the loading gate): it fell down the chute (about 1.9 along from the station piece's start, 0.8 to 1.5 below it) and missed the car, landing on the ground 1 to 5 to the side. Any kind. A stream of ten dropped at the top of the track 0.5 or 0.05 s apart (not a race) loses one in 2 of 16 runs, the same on today's code and on ff8a826 (2026-12-14, before races existed), so a crowd at the gate makes it much worse. On the Moon, the trains test's air-lift line loses two at start height 17 (and 16 with mixed kinds): thrown up and out of the first station's loading end.
    - **A loop or corkscrew straight into a volcano strands all ten.** `start, pileup, drop, corkscrew, volcano, finish` from 21 and `start, frog, chute, chute, loop, volcano, finish` from 25, Jupiter's gravity: all ten end at rest in the bottom of the corkscrew or loop (or the chute just before it). Cause: the volcano's clear screen (the extra over the moat wall) passes through the loop's path, within 0.01 to 0.13 of the track's axis, so marbles cannot get round. The room rule does not see it because the screen takes no room. Fix: give the screen room blobs (or keep it inside the volcano's existing blobs). The volcano did not exist before 2026-12-15.
  - Railway races on Moon gravity strand about 3 of 10 marbles. Play no longer uses Moon gravity.
- **Trebuchet (2026-12-16; `trebuchet`, `TREB`, `Trebuchet` machine).** Fires for a single marble.
  - Mechanism: the track in starts with the bullfrog's air brake, then a clear tube to a feeder (the drum set's). The feeder drops one marble at a time, 1.1 down, into the cup on the end of the arm. The arm turns on an axle that runs along the track, so it swings in the upright plane across it. Cocked, it hangs at 250 degrees (measured from the piece's right, counterclockwise seen from behind; the cup just under the feeder). Once the marble has lain still 0.15 s, the arm swings left, up and over with constant angular acceleration and stops dead at 150 degrees. The cup's floor is then parallel to the way the marble is going and its back wall falls away behind it, so the marble flies on: about 57 degrees up, to the right, at v*v/g = 8.5 (scaled with the square root of gravity, like every machine's timing, so the flight is the same on every world). It lands in a funnel 1.6 across the rim, and the track out starts under it as a clear tube heading straight down (the toilet's way out), turning to run on the way the track came in. The arm holds 0.2 s and winds back down in 1.1 s. About 3.3 s a marble on Earth, 2.1 on Jupiter.
  - The arm is one kinematic body: the cup is a floor across the arm's end (as far out as a marble's outside, 3.0 + 0.22 from the axle), a back wall on the trailing side, and low cheeks, all solid boxes. Marbles in the cup ride with continuous collision detection off (the coaster's lesson). The funnel's cone is also solid blocks under the drawn mesh, where marbles land hard.
  - Numbers: arm 3.0, launch 4.4 above the cup's rest; the funnel is placed by a forecast of the flight with the engine's drag, where the marble has fallen 2.0 from the top of its flight (so it comes down at about 55 degrees, well clear of the near rim), aiming 0.75 past the funnel's middle. Measured landings (test/throwers.test.ts; `VITE_CALIBRATE=trebuchet` prints them): Jupiter 0.60, Earth 0.68, Moon 0.80 past the middle; throws on one world differ by under 0.05.
  - Height: it gains about 1.2. Chosen because a throw up to a higher funnel is a fun way to climb, and it costs nothing in reliability. More gain needs a longer arm or a harder throw (a bigger piece, harder landings); not tried.
  - The piece exits about 4.5 to the right of where it came in, heading the same way.
  - Tried and dropped (on paper, before code): an arm swinging along the track. A cup that throws forward must swing back first, and its circle crosses the track coming in, whatever the pivot. Swinging across the track keeps the cup's path clear of the incoming track; its beam sits beyond the feeder's far end, the cup reaching back to it on a crossbar.
  - First build: the funnel placed 2.65 right of the axle caught the marble near the top of its flight; it skimmed the near rim and hit the screen there. Fixed by placing the funnel by how far the marble has fallen.
  - A barrier 1.0 before the feeder (the bullfrog's kind, `TREB.meter`) lets at most three marbles down to the drum at a time and never comes down on a marble. Without it, in streams of 25 the queue's weight wedged two marbles side by side high in the end of the tube, against the drum, where no slot could take either, for good (1 of 30 streams at Earth's gravity). The drum set does the same on the same layouts (2 of 30 streams of 25 at Earth's gravity, with the feeder as it was); not fixed there.
  - Wide check on the final code (races of ten after 35 lead-ins, among them every mechanism, fast drops, a coaster line and another trebuchet, and one of 11 pieces after; start heights 10 to 35): Jupiter's gravity 300 races, Earth's 300, the Moon's 100: nothing lost or stuck. Streams of 1 marble (60 at Jupiter's gravity, 60 at Earth's): clean. Streams of 25 (30 and 30): one at Jupiter's gravity left 5 marbles in the wishing well before the trebuchet: the queue backs up into the well and they arch over its drain. Not fixed; the drum set after the well does the same (6 left in the same layout).
  - Older faults found with it, fixed: the volcano's solid block behind the crater's lip had a flat top 0.24 wide, and a marble thrown onto it came to rest there for good (1 of 6 races of volcano then trebuchet at Earth's gravity; the queue backs up into the moat). The lip's block is now a wedge whose top falls away outward; `test/race.test.ts` "rare faults" has the layout; 300 races of volcano before a feeder piece after the fix: none stuck at the volcano. And the feeder counted a waiting marble only within 1.05 of the drum, with a penalty for riding high; two side by side at the end of the tube sit high on its walls, neither counted, and the drum stood still between them (trebuchet right after the start, Jupiter's gravity, 9 marbles). It now counts out to 1.3; 600 races through trebuchet, drum set, gumball, lazy Susan and Ferris wheel afterward: none stuck.
- Holding pieces: he chose "wait indefinitely" for pieces that hold marbles until something happens, then changed the toilet to flush for a single marble. Ask per piece.
- Terrain and natural disasters.
- Server-side saves (today: `localStorage`, key `marblemoose.v2`).
- **Deleting, swapping and inserting in the middle (done 2026-12-16, branch `stream/editing`).** Tap a piece to choose it; a bar offers Delete, Swap, Add after, Paint, Done. The rest of the run is laid again by the usual rules; a refusal changes nothing and names the later piece ("The loop after it would be too slow."), which blinks red. Swap and Add after show each candidate's verdict as a strip tag before it is tapped. Rules chosen: the start cannot be deleted or swapped; a station at either end deletes its whole line, after "Delete the whole railway?"; line pieces swap only within their line; stations are not swappable; the Finish is like any piece. A change in the middle during a race sends marbles back to the start and builds mechanisms afresh (`Sim.setTrack(..., fresh)`): piece numbers shift, so state carried over by piece number would land on the wrong machine. General Undo (snapshots of ids and colors, 50 steps, not saved). Verdicts are worked out in 12 ms slices: up to 0.4 s in all in headless Chrome for 35 candidates before a full coaster line, a few ms otherwise (`tools/dev/checks/edit_timing.test.ts` measures it in Node). Left as is: unpainted pieces take the rainbow color of their place, so they change color when they move up. Not checked on an iPad: tap versus drag was driven with mouse pointer events in headless Chrome (`tools/dev/shots/edit.py`), not real touch.
- Ferris wheel throughput is capped by bucket spacing; more buckets or a faster wheel would raise it.
- Educational content, if a natural place for it turns up.

**Several sessions now work in parallel: read [PARALLEL.md](PARALLEL.md). Handoffs for separate sessions: [disasters](handoffs/DISASTERS.md), [server and gallery](handoffs/SERVER.md).** Server decisions (Django, Strawberry, Cloud Run with a warm instance per app, shared Postgres, parent sign-in with child profiles, names from word lists) are in the server handoff.

### Decisions and queue, 2026-12-16

He wants rapid progress and everything discussed built. Work one item at a time, merging each when tests pass. The session's server can stop while idle, so stay in an active turn while an agent works, and have agents keep a running log in /tmp.

Queue, in order: rare failures (volcano floor, Wave slide dip, crest tilt, the frog's way out); coaster people, sounds, lattice, ride-along camera; rough track and marbles of different weights; train hills; delete or swap a piece mid-run (tap a piece; the rest is re-laid; refused with a reason if a later piece no longer fits); new pieces (trebuchet, jack-in-the-box, rubber duck, gondola, claw crane, rocket, black/white hole), each firing for a single marble; small leftovers (Ferris wheel throughput, wishing well roof and bucket, a rounder frog); terrain and disasters; server.

His answers:
- **Black/white hole:** may teleport. He is fine breaking the no-teleport rule here because the piece is deliberately fanciful.
- **Disasters:** player-triggered, and they may wreck the run, provided the player can reset afterward (undo the disaster). Write up the list before building.
- **Terrain:** shaped ground the run has to deal with; themed scenery also interests him. Write up before building.
- **Disasters (agreed 2026-12-16):** earthquake, tornado, meteor, lightning, hailstorm (pieces survive), flood. A Disasters button; hit pieces break into chunks and stop being solid; Rebuild restores the run and returns marbles to the start; the saved build is never touched. Targets are random to start, but the randomness must make sure something gets hit.
- **Terrain (agreed 2026-12-16):** preset maps generated from a seed (Flat, Rolling hills, Canyon, Island, Mountain); hills block track in the first version; valleys let a run go lower; track crosses water on supports but the finish is on land; scenery skins as a second layer. Tunnels come later, and he does want them.
- **Ambient music and a settings menu (asked 2026-12-16):** several original tunes to choose from, so he can give feedback, with the choice in settings; a settings menu so the screen is not crowded further. Queue it right after the rare failures. Music uses the white-elephant-style note format already in `src/audio.ts` (a reimplementation, not shared code).
- **Done 2026-12-16 (not yet heard by anyone): settings and ambient music.** A gear button opens a settings sheet (`src/settingsPanel.ts`: sections, each with a heading; add a section for disasters, terrain maps or a gallery with one `panel.section()` call in main.ts). In it: the Sound switch (moved off the main screen; nothing else moved: Delete, Clear, Saves, Follow, the marble count, GO, Pause and Reset are used mid-build or mid-race), sound-effects volume, music choice, music volume. Stored under `marblemoose.settings`; the old `marblemoose.sound` switch is carried over; saves are untouched.
  - Four original ambient tunes in `src/music.ts`: Meadow (default), Bounce, Starlight, Parade. They were written without being heard and await his feedback; renders of one loop each were made for listening.
  - `Song` now carries `id`, `name`, `meter` (sixteenths a bar), `key` and `scale`, `chords` (same "name/length" form as notes), `chromatic` (notes outside the key used on purpose), `level` (loudness trim from offline measurement) and a `role` per part (melody, counter, harmony, bass, perc), with `quietBars` where a part is silent by design.
  - To add a tune: write it in `src/music.ts` with that metadata, add it to `SONGS`, run `npx vitest run test/music.test.ts`, then measure its loudness offline (A-weighted, the way the others were: about -38 dB at the default music volume; script kept outside the repo) and set `level` to match the others.
  - New voices in `audio.ts`: flute, pad, bell, pluck, tick, built from oscillators and noise like the old ones; music is capped at 36 oscillators at once (measured peak 24). The waltz was turned down (`WALTZ_LEVEL`) so it is about 7 dB over the ambient tunes, not louder than the sound effects.
- **Songs from MIDI files (2026-12-16; not yet heard by anyone).** He asked to bring in MIDI files he picks, through the white-elephant game's converter. Built:
  - `tools/midi2song.py`: that game's converter, same command line, writing `src/songs.imported.json` (one song per name; replaces by name, keeps the rest; the game's own tunes stay in `src/music.ts`). It also moves notes outside an instrument's range by octaves (the original does not). Its note strings are identical to the original's on the two MIDI files in that repo's `originals/` (checked in /tmp only; nothing derived from them is committed: they are commercial songs).
  - `src/audio.ts` plays that game's format natively: its `tone`/`noise` helpers, ten instruments and six drums ported line for line, per-part `cc` volume curves on a fader per part, part and song `vol`, each part and drum row looping on its own length, and `swing`/`lp` if a hand-pasted song has them. Rendered side by side with that game's own code in one browser, the pitched parts match to a residual 43 to 70 dB down; drums differ only in their random noise. Not ported: that game's "high" effects and "laptop builds". Unlike that game, the 36-oscillator cap applies: each step's notes start loudest first and the quietest are skipped. The game's tunes and voices are unchanged (same measured levels and oscillator counts as before).
  - Loudness: `npm run levels` (tools/levels.mjs: starts the dev server and a headless Chrome, plays every tune offline through src/loudness.ts, A-weighted the same way as before) sets each imported song's `level` to the four tunes' mean (-38.0 dB) and stores what it measured with a hash; the tests fail if a song changed since it was measured, peaks above -3 dB, or is more than 1.5 dB off. Long songs are rendered a few seconds at a time (`renderSongOffline`); scheduled all at once, a four-minute song took over ten minutes.
  - "Demo" in the tune list is `tools/examples/demo.mid` (an original eight bars made by `tools/examples/make_demo.py`) converted; a test re-runs the converter (needs python3, present on GitHub's runners) and compares. Settings list imported songs after the four tunes, then Off; the list wraps and the sheet scrolls by touch.
  - Not verified: how any of it sounds (no listening; renders only), and the settings sheet on a real iPad. Busy commercial arrangements go over the cap (in /tmp tests: about 270 and 900 notes skipped in a whole song); whether that is audible is unknown **(speculation: mostly quiet inner chord notes)**.
- **Server:** a social side: share creations with the world, others try them and +1 them, and it is a more reliable save. Needs a backend; he must create the project (Firebase proposed). Proposed, not yet answered: auto-generated build names and no comments, so there is nothing to moderate.

## 8. Suggested first steps for the next session

(Updated 2026-12-14: steps 3 and 4 below are done. Trains are through build step 2; see section 6. The iPad checks in section 5 had still not been done.)

1. Read the README, then this file.
2. `npm install`, `npm test` (171 pass at `5e733af`), `npm run dev`.
3. Ask the owner the open train question (who sets the number of trains), and whether anything from section 5 has been checked on a real iPad since. (2026-12-15: he has tested on an iPad some and will go on doing so.)
4. Start trains at build-order step 1.
