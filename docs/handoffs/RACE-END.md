# Race ending, Follow, ride photo and black hole (owner's play notes, 2026-12-21)

Project thread "Fix race ending, Follow and black hole", branch `claude/project-thread-oknrsm`. The menu, control and
secrets-book items of the same list are other threads' work.

- **A race ends when everyone left is on the ground.** `Marble.down` (sim.ts) counts the seconds since a marble came down
  on the ground off the track, rolling or not; it is 0 while the marble is on the track, home, held or riding. main.ts
  takes it out after `DOWN_END` (3 s), as it already did for one sitting still or afloat. On the Moon marbles used to
  roll on for minutes.
- **Follow starts from one place.** `followVantage` (core/vantage.ts) picks it from the run alone: beside the marble and
  a little behind, whichever side and height shows it and the next 12 units of track best, with Marblebot not in the
  foreground. main.ts goes there (distance 13) whenever Follow is turned on or a race begins (`toVantage`); touching the
  view during the glide still wins. After that the camera swings only when something hides the marble, as before.
- **Ride photo.** `photoMoment` (coasterRide.ts) says when: front car on a drop of 3 or more (not a loop), steep, arms up.
  It gives two places in front of the train; main.ts `ridePhoto` takes the first with a clear view, by a picture drawn
  from there (`View.snapshot`), not a crop of the player's view. Riders now open their mouths on drops and in loops.
  Still one ride in four. The Big drop's photo of a plain marble is no longer built.
- **Black hole.** The white hole is 6 past the funnel (was 2; `HOLE.ahead`) and larger. Each marble rises in a column of
  light over the black hole and fades (`Hole.OUT`), then fades in at the white hole (`Hole.IN`), then rolls off. Its body
  waits in the chamber until then: `Marble.beam` only says where to draw it and point the camera (beam3d.ts draws the
  light). Two may be on their way at once. Sounds: `beamOut` (Freesound 453390) and `beamIn` (735062), about twice as loud as the old one.
  Of 190 random runs with a black hole that fit before, 188 still fit; one Watch mode run no longer did and was dropped.
