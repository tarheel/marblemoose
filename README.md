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

- **Every piece just works.** A piece never needs its angle or position tuned. The track generator banks and covers each stretch for the speed a marble will have there, and `test/pieces.test.ts` proves it: every piece, entered slow, fast, after a lift, and after a spiral, under all three gravities, must deliver every marble to the finish. So must 24 random runs built only from allowed moves.
- **Connecting takes thought.** A piece can only go on if the rules in `src/core/run.ts` allow it. The strip dims what does not fit and says why.

| Rule | Tag on the piece | What the player does about it |
|---|---|---|
| Height: a run starts 10 up, every piece uses some, and nothing may dip to the ground | too low | Add an air lift (+8) |
| Room: a piece may not pass through anything already built; crossing over needs 1.5 of clearance | no room | Turn, or build elsewhere |
| A finish tub ends the run, and it needs about 2.2 of height under it | done / too low | Undo, or lift first |

## Paint

Pick a paint pot on the left, then add a piece or tap any piece already built. The rainbow pot puts a piece back on the automatic color cycle. Colors are saved with the run.

## Pieces

Start (always first), Straight, Long, Left, Right, U-turn left/right, Slide left/right, Spiral left/right, Chute, Bumps, Air lift, Finish.

A piece is a centerline drawn with a small turtle (`src/core/pieces.ts`). Adding one usually takes a few lines there plus nothing else: the icon, mesh, collider, banking, and tests all come from the centerline.

## Layout

| Path | What it holds |
|---|---|
| `src/core/` | No rendering. Pieces, run layout and rules, track sweep (frames, expected speed, banking, covers), and the Rapier physics world. Runs in Node for tests. |
| `src/core/vantage.ts` | Works out whether built pieces hide the followed marble from the camera, and which nearby angle is clear. |
| `src/view.ts` | three.js scene: ground, see-through track, marbles, camera. |
| `src/main.ts` | Controls, piece strip, frame loop. |
| `src/save.ts` | Local saves. Versioned format (`v: 2`), a run is a list of piece ids. |
| `public/prototype/` | The first single-file prototype with freehand track drawing, served at `/prototype/`. |

## Notes on the physics

- Marbles are Rapier rigid bodies rolling on a triangle-mesh collider built from the same sweep as the visible track.
- Marble drag scales with the square root of gravity, so a run plays out identically on every world, only faster or slower. The air lift is the exception: its blower has a fixed strength, so marbles rise fastest on the Moon and slowest on Jupiter.
- Expected speed along the run is integrated ahead of time (`q = v*v/g`, the same number in every gravity) and drives the banking.

## Known limits

- Only the last piece can be removed (Undo). No swapping or inserting in the middle yet.
- No sound yet.
- Saves live in `localStorage` on the device only.
- The bundle is about 1.8 MB gzipped, most of it the physics engine.
