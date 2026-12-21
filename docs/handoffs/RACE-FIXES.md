# Race, camera and Marblebot fixes (owner's play notes, 2026-12-21)

Project thread "Fix race, camera and Marblebot issues", branch `claude/project-thread-ipoul6`. From the owner's list of
2026-12-21; the button and menu layout items (Surprise me, Finish it, Ride and Follow, Paint, Undo, the main menu, sound
button, Swap) and the sounds are other threads' work.

## What changed

- **Marbles stay in the Finish.** A marble home that has settled (or after 6 s) is parked: `Sim.park` takes it out of
  `sim.marbles` (so the race still ends when the last one is home or out) and makes its body fixed (no physics cost;
  later marbles still land on it). `sim.parked` is cleared at the next fresh race (GO with nothing running), on any
  rebuild of the run, when a disaster starts, and by `clearMarbles`. Replay finish hides them while it plays.
- **No live slow motion.** The physics clock always runs at 1 (main.ts frame loop). `RaceDrama` still says `close`
  and `slowing`, which only decide whether the finish-line photo is taken. Replay finish (replay.ts) is the slow look.
- **Race commentary dropped.** `src/commentary.ts` and the Settings toggle are gone; the lines are out of the recording
  list (their clips were removed by build.py). The lead-change flash and crowd "ooh", the photo, and "X wins!" stay.
- **Race board.** Rows home are green with a checkered flag; a dashed line sets them apart from rows still running,
  whose color dot spins (raceBoard.ts `split`, `running`; style.css `.board li.home`, `.split`, `.running`).
- **Pause in Watch mode.** A Pause/Resume button on the Watching bar; pausing also holds the camera tour (`demo.tick`
  is skipped while paused). Next run and Stop watching unpause.
- **Marble colors at night.** A marble's own reflection map is a daytime picture that the scene's environment
  intensity does not reach, so steel marbles stayed mirror-bright at night and lost their color. `View.shineByDay`
  scales every racer material's `envMapIntensity` by the daylight (envK squared). Steel's tint is stronger (lerp to grey
  0.22, Silver keeps 0.55), so Black and Blue read as such; bubble glass is a little less clear.
- **Taps on toys.** `View.pick` also tries the mechanisms' own drawings (`machineHit`: visible meshes in `machineGroup`,
  each view's group tagged with its piece), nearest hit wins. The gumball machine's base, the jack's box, a wheel's
  frame etc. now choose their piece.
- **Shadows at night.** `shadowStrength` (daylight.ts, tested) sets `sun.shadow.intensity`: full by day, at night only
  as much as the moon is up and lit; none with no moon to see. Always full on the Moon (earthshine).
- **Marblebot easier to see.** It rides a toy scissor lift (bot3d.ts `LIFT`, `setLift`) up to about the height of the
  piece it stands beside, its head a little above the track; on the ground for low pieces. `spot` counts track below
  its raised head as in the way. Everything that read `bot.group.position` (bubble, tap box, ducking out of the
  camera's way) follows it up.
- **Camera keeps the sky.** Whole run tilts to phi 1.32 (was 1.2). Sky disasters (meteor, lightning, hail) use
  `SKY_PHI` 1.38 (core/disasters.ts); the eruption 1.3. Hail has no focus, so the camera only tilts up if it looked
  down more steeply.
- **"Gondola".** build.py `SOUND_AS` replaces the voice's sounds for a word (espeak said gon-DOLE-ah); lines with it are
  spoken from phonemes. `python3 tools/voice/build.py --redo gondola` re-records the lines with a word.
