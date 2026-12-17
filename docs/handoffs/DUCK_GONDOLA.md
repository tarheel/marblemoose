# Rubber duck and gondola

Stream `stream/pieces-duck-gondola`, built by a project thread on 2026-12-17 to the "Brief for building a piece" in docs/PARALLEL.md. The owner had not agreed a mechanism for either piece; the designs below were proposed in the thread and built straight away (he can change them).

## Gondola (`GONDOLA`, `gondolaPath` in pieces.ts; `Gondola` in machines.ts)

A cable car that lifts marbles. It gains 5, the most of any piece (the Ferris wheel gains 4.5).

- The track ends at a feeder (the standard one). The cable loop runs round a bottom bullwheel under the feeder: a cabin passes under the trapdoor at the loop's back end, moving sideways, exactly as the Ferris wheel's buckets pass under its feeder. The feeder drops a marble when a cabin will be there by the time it has fallen (same rule as the wheel).
- Cabins are the Ferris wheel's buckets (`BUCKET`), kinematic, hung level. The loop: half round the bottom bullwheel (radius 1.4), level 0.8, a straight climb of 8 over 6.5, level 3.4 through the top station, round the top bullwheel, and the same back down. 16 cabins, 1.6 a second on Earth, scaled with the square root of gravity like the wheel.
- At the top station each cabin tips 2.1 rad toward the outside of the loop (the wheel's pour), over a tray 1.5 below the pivots, then rights itself before the bullwheel. The tray narrows into the track (a tapered tray): with a square mouth a marble rolling along the tray's outer edge slipped past the mouth and fell (after a Ferris wheel, at Jupiter's gravity).
- Drawing (a ski-resort gondola, after the owner's feedback): enclosed cabins drawn round the buckets (rounded belly in a paint, tinted windows with corner posts, a white belt stripe, a door line, skis in racks on both ends, and a roof with a big hatch that marbles drop in through and pour out past). Each hangs from a curved hanger, up from the roof's inner edge and over to a grip on the haul rope, which runs 0.95 inside the cabins' path so nothing passes through the feeder. Bullwheels on steel columns under housings with snowy gable roofs; a wide snowy canopy over the top station; a steel tower halfway up with a cross arm, wheel trains under the ropes and a ladder. A two-note chime as each marble is loaded.

## Rubber duck (`DUCK` in pieces.ts; `Duck` in machines.ts)

A rubber duck ferries marbles across a bath. It uses about 3.7 of height.

- The track ends at a feeder over the back end of a clear bath. The duck waits under it: its back is a bucket-shaped hollow (kinematic boxes, 0.94 wide so four fit side by side) whose left side is a low lip (0.1). The feeder drops marbles in while it is docked, up to three, never while one is still falling.
- It leaves (quack) when three are aboard, or 1.8 s after the first landed, but never while one is on its way down from the trapdoor, and not while one is still rolling about or perched on the others (unless that lasts 1.5 s more). It paddles 3.4 forward in 2.4 s (smoothstep, peak about 0.36 g), with a small bob that fades in and out with the trip. It leans 1.35 rad to its left (squeak) and holds 0.6 s; marbles roll over the lip into the bath. If anyone is still aboard it wobbles again (up to three times), then paddles back. All times on Earth, scaled with the square root of gravity.
- The bath is a tapered tray (the bullfrog pond's): wide, deep enough that the duck clears a marble on its floor by 0.2 even when leaning, clear walls 1.3 high and a taller clear wall behind the dock, sloping 0.12 and narrowing into the track, then a short clear tube. Anything that leaves the duck any way lands in it and goes on.
- Drawing: yellow duck (body, tail, chest, head, bill, eyes, wings, paddling feet), the hollow as yellow glass, water at the hollow's floor, soap bubbles, a white rim along the bath. The feeder's trapdoor slides forward over the duck's head while open (it is a drawer).

### Lessons

- A marble pressed into the corner of a grippy end wall and the floor cannot roll along it. With the bucket's walls at the usual grip, a marble stayed in the leaning duck at every angle tried. The duck's walls are slick (0.02); its floor is not.
- To roll over a lip of height h, the hollow must lean past atan(MR / (MR - h)): with a 0.16 lip that is 75 degrees, more than the 0.9 and then 1.2 rad first tried. With a 0.1 lip it is 61 degrees; it leans 77.
- Anything sudden throws marbles out on the Moon. A bob that started part way up moved the duck 0.02 in one step and flung a marble over the bath wall; so did setting off while a marble was dropping in on top of the others.
- Counting who is aboard: a marble resting on another in the hollow is aboard, not "falling". Counting it as falling kept the duck at the dock for good.

## Feeder jam found on the way (since fixed on main)

With the drum set's way in (a clear tube on the standard slope, steepening into the feeder), a slow pack wedged in front of the drum: two marbles rode high on one beneath and none could reach a slot. `start, chute, drums, straight, finish` from a start height of 14 on Earth got 1 of 10 home; the same with `susan`. The gondola and duck avoid it with a 0.25-slope queue tube (`feedEntry`).

The trebuchet stream's feeder change (waiting marbles counted out to 1.3, so the drum turns to one of a pair side by side) cured it for every feeder. Re-checked on main at 5e826bb with races of ten after 33 lead-ins, nothing else changed: drum set 569 races (Jupiter 12 heights, Earth and Moon 3 each), lazy Susan 576, trampoline 369, gumball 243, Ferris wheel 333, all clean; streams of 1 and 25 for the drum set and lazy Susan, 16 of 16. So the older feeders need neither the steeper tube nor the `mend` flag for now.

## Feeder `mend` flag (gondola and duck only)

Racing hundreds of fields found three rarer jams in the standard feeder. `new Feeder(spec, sim, true)` turns on fixes for them; the older feeders do not pass it, so they behave exactly as before.
- Marbles waiting but none counts as next (all ride high): sweep to and fro anyway. The drum used to stand still for good.
- A marble reaches the far slot while the drum is still easing toward a new aim: take the drum's angle as the aim. The drum used to freeze short of its aim and never let the marble go.
- Marbles have waited 6 s (Earth time) and none has gone in: turn half way round with both slots empty. On the Moon two marbles sat side by side against the drum, above its slots, propped up by one beneath and behind; no aim let any in. The drum's top rubs them round and breaks the wedge.

The drum set, lazy Susan, trampoline and gumball machine could pass `true` too, after their own wide checks.

## Feeder, well and bullfrog fixes (2026-12-17)

Open faults 1 to 3 from the main session's final handoff, each reproduced first with streams of 25 marbles (`play`).

1. Drum set under a long queue: `start, chute, drums, straight, finish`, start height 28, Jupiter's gravity, got 10 of 25 home. Two marbles sat side by side against the drum above its slots, propped up by one beneath and behind; the 6 s empty half turn did not shift them. Fix: `mend` is now on for every feeder (the constructor's default), and with it the Feeder puts its own meter across the queue 1.0 before the end of the track (the trebuchet's barrier, which keeps its own): at most three marbles past it, and it never comes down on a marble.
2. Wishing well right before a feeder piece: with the queue backed up to the well, marbles packed into the well's exit tray and arched across its narrowing mouth for good (7 left, speed 0, after a trebuchet). Fix: the tray narrows over 1.8 instead of 0.8, a gentler funnel. With the meter, the drum set and lazy Susan after a well were already clean.
3. Bullfrog: two causes. (a) The pond's narrows (2.4 each side down to the trough in 1.8) let a crowd arch across them: 13 of 25 home after a chute at Earth's gravity. The pond now narrows over 3.5. (b) When the frog has to go with a marble left on its lip (the queue backed up past the barrier), the hop threw it back and out sideways, over the pond's low back edge and down to the ground. Fix: a tall clear back wall either side of the track coming in.

Checks after all three (races of ten after 34 lead-ins, `race`; streams of 25, `play`): drum set 196 races at Jupiter's gravity, 130 at Earth's, 66 at the Moon's; lazy Susan 133; gumball 64; trampoline 93; Ferris wheel 171 (Earth) and 114 (Jupiter); rocket 97; claw crane 99; trebuchet 99; gondola 99; duck 95; wishing well 85; bullfrog 127 (Earth), 96 (Jupiter), 64 (Moon). One race lost a marble (below). Streams of 25: 103 across the nine feeder pieces at Earth's and Jupiter's gravity, 56 into the bullfrog, 18 of a well before a trebuchet, and the failing layouts above, all home.

Found, not fixed: the Ferris wheel's exit tray has a square mouth, and now and then a marble tipped out with a sideways roll crosses the tray and leaves over the edge of the track where it starts (1 of 171 races at Earth's gravity here; on main without these changes 2 of 114 at Jupiter's). Giving that tray the tapered mouth the gondola has made it far worse (most races lost a marble), because the wheel's tray does not line up with the track the way the gondola's does; it needs its own look.

## Other streams' tests

test/coaster.test.ts ("station platforms"): the gondola is skipped straight after `uturn-l` at the End station. Its cabins climb back through the station's platform and roof room, so the room rule refusing it there is right.

## Checks

Races of ten after each of 29 lead-ins (straight, long, curves, chutes, drops, spirals, S-bend, wave, U-turn, helix, lift, Ferris wheel, toilet, drum set, plinko, well, bullfrog, volcano, pile-up, camelback, twister, gondola, duck) into the piece, then a straight and the finish, from every start height the room rule allows. Final code (after all the fixes above):

| Piece | Jupiter (12 heights) | Earth (12 heights) | Moon (16, 22, 28, 34) | Streams of 1 and 25 (Jupiter, Earth) |
|---|---|---|---|---|
| Gondola | 326 of 326 clean | 326 of 326 | 109 of 109 | 16 of 16 |
| Rubber duck | 321 of 321 | 321 of 321 | 108 of 108 | 16 of 16 |

Clean means all ten home, none strayed. Before the fixes the same checks found: the queue jam (dozens of races), seven rarer feeder jams in about 1,290 races, three duck spills on the Moon (one marble thrown over the bath wall) and one gondola jam on the Moon. Each was traced, fixed, and its failing race re-run clean before the full checks above.

After the racers of three weights reached main, a shorter re-check with them (the same lead-ins at fewer heights): gondola 257 of 257 clean (Jupiter 111, Earth 82, Moon 64), rubber duck 265 of 265 (Jupiter 106, Earth 80, Moon 79).

After merging with the trebuchet's feeder change (waiting marbles counted out to 1.3): gondola 84 of 84 at Jupiter, 55 of 55 on the Moon, 8 of 8 streams; rubber duck 80 of 80, 54 of 54, 8 of 8; and each piece before and after the trebuchet and after the rocky road, on all three worlds, 18 of 18.

