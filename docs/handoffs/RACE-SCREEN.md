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

Not done: everything else in the plan doc (camera, building help, paint on rail and coaster pieces, pick your marble).
