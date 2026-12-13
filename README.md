# marblemoose

A 3D marble run builder for the browser. Pick a piece from the strip and it snaps onto the end of the run. Press GO to drop marbles, and switch between Earth, Moon, and Jupiter gravity.

Status: early. Not yet tested on an iPad.

## Run

```sh
npm install
npm run dev      # local server with reload
npm test         # physics certification and rule tests
npm run build    # typecheck and production build into dist/
```

Pushing to `main` runs the tests, builds, and deploys to GitHub Pages. The repo's Pages source must be set to "GitHub Actions" (Settings, Pages) for that to work.

## How building works

Two promises, kept by different parts of the code:

- **Every piece just works.** A piece never needs its angle or position tuned. The track generator banks and covers each stretch for the speed a marble will have there, and `test/pieces.test.ts` proves it: every piece, after every kind of lead-in (slow start, fast chutes, lift, spiral, Ferris wheel, toilet, drum set), under all three gravities, must account for every marble. So must 30 random runs built only from allowed moves.
- **Connecting takes thought.** A piece can only go on if the rules in `src/core/run.ts` allow it. The strip dims what does not fit and says why.

| Rule | Tag on the piece | What the player does about it |
|---|---|---|
| Height: a run starts 10 up, every piece uses some, and nothing may dip to the ground | too low | Add an air lift (+8) |
| Room: a piece may not pass through anything already built; crossing over needs 1.5 of clearance | no room | Turn, or build elsewhere |
| A finish tub ends the run, and it needs about 2.2 of height under it | done / too low | Undo, or lift first |
| Speed: a loop only works if marbles arrive fast enough. One chute is not enough; two are | too slow | Add a chute first |

## Paint

Pick a paint pot on the left, then add a piece or tap any piece already built. The rainbow pot puts a piece back on the automatic color cycle. Colors are saved with the run.

## Pieces

**Track:** Start (always first), Straight, Long, Left, Right, U-turn left/right, Slide left/right, Spiral left/right, Chute, Bumps, Loop, Air lift, Finish.

A track piece is a centerline drawn with a small turtle (`src/core/pieces.ts`). Adding one usually takes a few lines there plus nothing else: the icon, mesh, collider, banking, and tests all come from the centerline.

**Mechanisms** (`src/core/machines.ts`). The track stops at one end of the piece and starts again at the other; the mechanism moves marbles across the gap.

| Piece | Kind | What it does | Height |
|---|---|---|---|
| Toilet | Hold and release | Marbles wait on a plug in the bowl. When three have gathered it flushes them down the drain. It waits as long as it takes. | Uses 3.6 |
| Drum set | Hop | Marbles are thrown from drum to drum to cymbal and set back down in the track. | Uses 3.5 |
| Ferris wheel | Carrier | Buckets take marbles from a queue tube at the bottom and set them down at the top. Motor-driven, so its pace is the same on every world. | Gains 6 |

Two shortcuts keep mechanisms dependable:

- A marble in the air between drums, or riding a bucket, touches nothing. Its flight is plain gravity, but it cannot be knocked off course.
- A marble riding the wheel is carried, not simulated.

## Layout

| Path | What it holds |
|---|---|
| `src/core/` | No rendering. Pieces, run layout and rules, track sweep (frames, speed forecast, banking, covers), mechanisms, and the Rapier physics world. Runs in Node for tests. |
| `src/core/vantage.ts` | Works out whether built pieces hide the followed marble from the camera, and which nearby angle is clear. |
| `src/view.ts` | three.js scene: ground, see-through track, marbles, camera. |
| `src/machines3d.ts` | The moving and decorative parts of mechanisms. |
| `src/audio.ts` | Sound, synthesized with Web Audio. No sound files. |
| `src/main.ts` | Controls, piece strip, frame loop. |
| `src/save.ts` | Local saves. Versioned format (`v: 2`), a run is a list of piece ids. |
| `public/prototype/` | The first single-file prototype with freehand track drawing, served at `/prototype/`. |

## Notes on the physics

- Marbles are Rapier rigid bodies rolling on a triangle-mesh collider built from the same sweep as the visible track.
- Marble drag scales with the square root of gravity, so a run plays out identically on every world, only faster or slower. The air lift is the exception: its blower has a fixed strength, so marbles rise fastest on the Moon and slowest on Jupiter.
- A speed forecast along the run (`q = v*v/g`, the same number in every gravity) drives the banking and the "too slow" rule. Its loss terms are fitted to the engine, and `test/model.test.ts` fails if forecast and engine drift apart.
- A tight loop built from flat facets and fixed time steps loses far more speed in the engine than a real one would. Marbles inside a loop are topped back up to plain rolling, with a floor that always clears the top. This is a correction for the engine, not extra physics.

## Known limits

- Only the last piece can be removed (Undo). No swapping or inserting in the middle yet.
- Sound exists but was written without being heard; the mix needs a listen on a real device.
- A toilet strands marbles when fewer than three reach it. That is the chosen behavior for now.
- Saves live in `localStorage` on the device only.
- The bundle is about 1.8 MB gzipped, most of it the physics engine.
