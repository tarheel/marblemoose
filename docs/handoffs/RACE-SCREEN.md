# Race screen and buttons

Stream from the owner's beta-test review and a play-test (2026-12-18; plan doc "Marble run beta test", package A).

Done on `claude/project-thread-1sjqty`:
- `body.racing` (set each frame in main.ts while marbles run or the race is paused, and no piece is chosen) hides the top bar's buttons, paint pots, tabs, strip, marble count and GO (style.css, end). Pause and Stop (the old Reset) grow and take GO's place.
- Race order: `src/raceBoard.ts`, fed from the frame loop (progress = `along()`, the same number the follow camera uses for the leader), `sim.finished` (home) and marble removal (out). Replaces "x of y home" (`#score` and `#podium` stay in the page, hidden, for now).
- Top bar: Delete (last piece) removed, Clear moved into the My runs sheet as New run, Saves renamed My runs, Gallery moved into that sheet (cloud/index.ts), music-note toggle added.
- A card tapped on a finished run chooses the Finish so its Delete shows; the message is "Finished! To keep building, delete the finish."
- "Too slow. Add a chute first." becomes "Too low. Add a lift." when a chute would itself be too low (play-test).
- Paint pots: shown while a piece is chosen, for 5 s after adding one (a pot then paints that piece), or when the Paint button opens them.
- Debug tools in Settings (frame rate, test scenes) only with `?debug`. tools/dev/shots/test_scenes.cjs and tools/chaos/monkey.cjs updated.

- Start height (owner, 2026-12-18): a new run starts at 18 (`NEW_START_HEIGHT`); older saves, challenge levels and tests keep 10. The Start's bar has Higher and Lower (steps of 2, 6 to 40); a move that would leave a piece too low or high is refused, naming it. Saved as `start` in SavedRun and in undo steps. The height cap is now 120 (`MAX_HEIGHT`) except for the coaster, which keeps 40 (`COASTER_CEILING`).
- Sound off greys out the music switch, both volume sliders and the music-note button (owner).

- Camera group (owner): Whole run (the camera's reset: `View.frame(run, true)`, now framing the run's full height, so a high start shows), Follow and Ride in one labeled box.
- Confirmations use the dialog in src/ask.ts (owner disliked tap-again "Sure?"): New run (only when something is built), deleting a saved run (local or online), and the cloud's `sureButton` (Delete player, Remove device, Sign out, Delete my account). Rebuild no longer asks: nothing the player made is lost.

- Panning (owner, 2026-12-18: "try both"): `View.panScreen` slides the view in the screen's plane (sideways, and up or down the screen). Two fingers pan; pinch and twist join only once the fingers have spread (12%) or turned (0.3 rad). Desktop: right-drag or Shift-drag pans. Move in the Camera group shows four held arrows. Settings > Camera: "One finger turns" (default) or "One finger moves" (then two fingers turn). Panning turns Follow off.

- Overnight round (2026-12-18): a race that ends with no one home and no Finish says "No one got home. Add a Finish..."; piece icons share one scale (Straight is half of Long); props between the camera and what it follows are left out for now (`SceneryView.veil`, `src/sightline.ts`, checked every 0.15 s); train wagons' long sides drawn as a low plank and a top rail with a gap so riders show (physics wall unchanged); **Pick yours**: a dot per racer under the marble count (`#pick`, kept in localStorage `marblemoose.mine`), the camera follows the picked marble until it is home, the race order stars it, and its own cheer ("Your marble won!", "came 2nd. So close!", "made it home!").

- Remaining-items round (2026-12-21): railway paint (piers per piece through instance colors, station walls, engine livery from the first station; `trainsView(tr, livery)`, -1 = traditional), Ideas tab (`PieceMenu.setIdeas`, `Tab = Cat | 'ideas'`, `ideaPieces`), Ride on any marble (`src/marbleEye.ts`, Ride always shown), Replay finish (`src/replay.ts`, `#replay`, `playing` in main.ts). Voice clips rebuilt for the new labels.
