# Train features (railway sights)

Owner, 2026-12-21: "I'd like to add a variety of more interesting train features. Different kinds of crossing gates, for example."
Project thread "Add more interesting train features", branch `claude/project-thread-ircqlv`.

## What is built

Six new rail pieces in the Trains tab, each a plain straight rail (4 long; Old gates 6) with something beside or over it:

| Piece | id | What it does |
|---|---|---|
| Crossing | `rail-xing` | Road over the line; a mast with a crossbuck and two red lamps at two opposite corners, each with a red-and-white boom. Lights flash in turn from 7 units out, booms come down 0.9 s later over 1.3 s, rise once the train's tail is 0.6 clear. Bell. |
| Old gates | `rail-gates` | Wide road, four white wooden gates with red discs, keeper's hut. Gates fence the railway off until a train is 11 out, then swing (2.6 s) to shut the road. |
| Wigwag | `rail-wigwag` | Mast with an arm over the road edge; a disc with a red lamp swings like a pendulum while a train is near. Bell. |
| Signal | `rail-signal` | A semaphore on the right of each track where its trains come onto the piece: level and red at danger, rises 45 degrees to green for a train within 10, drops as soon as its front passes. |
| Water tank | `rail-tower` | Wooden water tower on the left; its spout swings down over engines on the left-hand track and pours while one is under it. |
| Bridge | `rail-bridge` | Red steel Pratt truss either side, braced overhead; trains run through. Static. |

Each crossing has a toy car that drives over and back (parks at the road's end, turns round), waiting at the stop line while the crossing is shut, and only setting off when no train is within 16 (21 for the old gates), so it is always over before anything moves.

## How it works

- Drawing only: the piece's track is a plain straight, so trains, loading and races are exactly as on Rail. No colliders.
- `src/core/railSights.ts`: which pieces are sights, their sizes, their room (`sightBlobs`, pushed in `pieceGeom`), and the rules: `passesOf` finds the two stretches of the train loop that run over the piece (out on the right-hand track, back on the left), `shut` and `signalClear` decide from each train's span (back of its car to front of its engine, along the loop). Tested in test/railSights.test.ts.
- `src/railSights3d.ts`: builds each sight (called from `buildRails` in rails3d.ts, one line) and registers its animation under the line's first station; `trainsView.update` calls `animateSights` with the trains' spans (one line). Shapes are kept and shared; lamps light by swapping two shared materials.
- Bell: `sightSound.bell`, wired in main.ts to `Sound.crossingBell` (synthesized, one crossing at a time).
- Not in the tunnel sets (`LINE_TUNNEL_PIECES`): a sight never goes underground; it is refused where the ground is in the way.
- Voice: piece names and refusals recorded (tools/voice).

## Ideas not built

Points (a switch to a siding), a turntable, a level crossing with a road vehicle that is a bus or tractor, cows that wander over a farm crossing, a tunnel portal piece, a station with a ticket office and passengers.
