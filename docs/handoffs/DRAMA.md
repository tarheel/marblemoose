# Race drama and commentary

**2026-12-21 (owner): commentary dropped and the live slow motion removed** (it looked like the marbles got stuck);
see docs/handoffs/RACE-FIXES.md. What follows is the original build; the flash, the ooh and the photo remain.

Owner's decisions on the game designer doc (2026-12-20): yes to "lead changes you can feel" (flash the race board
row, a crowd "ooh"), a photo finish within 0.2 s that slows time and shows a finish-line photo, and race commentary at
the big moments ("showing the sportscasters themselves later").

## What is in

- `src/core/drama.ts` (`RaceDrama`, pure, tested in test/drama.test.ts): fed each frame with the racers still on the
  run (how far along, track left to the finish, speed). It says when:
  - the lead changes hands: a new leader must stay in front 0.4 s, nothing counts in the first 1.5 s after the gate
    opens, and at most one change is told every 1.2 s;
  - a photo finish is coming (`close`): the two nearest the finish will get there within 0.15 s of each other and
    the first is under 0.9 s away. Time then runs at 0.3 (eased in and out over 0.3 s) until the winner is decided,
    1.4 physics seconds at most;
  - the winner is decided (`won`): 0.2 s after it got home, or when the second gets home first. `photo` when the second
    came within 0.2 s; `comeback` when the winner was once in the back 40% of a field of 4 or more.
- `src/main.ts`: `pace` scales the physics clock (`clock`, `acc`) during the slow motion; runners are gathered in the
  marble loop; `onDrama` handles the events; the winner's "X wins!" now waits for `won` (a photo finish says its own
  line instead). Nothing changes in the physics itself.
- `src/raceBoard.ts`: `flash(racer)` gives the row a `flash` class for 1 s (`@keyframes leadflash` in style.css).
- `src/audio.ts` `ooh()`: a crowd's "ooh", Freesound 870650 "Group Ooh 1" by CHallSmith (CC0), added to
  tools/sfx/build.py (level 0.03 in levels.json, as there was no made-up sound to match).
- `src/photoFinish.ts`: when a close finish is on, a 320x240 crop round the winner is copied from the 3D canvas straight
  after the frame it got home in is drawn (`snapWinner` in main.ts), and shown as a tilted print on the right with a
  dashed finish line, 1st and 2nd and the margin. Goes after 6 s or on a tap.
- `src/commentary.ts`: Marblebot's lines (start, lead change with sometimes a place such as "In the loop!", close,
  photo finish, comeback). No line twice in a row, lead changes called at most every 6 s, anything else at most every
  2.5 s (the finish never waits), the start called in about two races in three. Spoken sentence by sentence through the
  usual voice queue and shown in the hint. Settings, Sound: "Race commentary" on or off (`settings.commentary`).
  Quiet during challenge levels (the guide talks there) and test scenes; on in Watch mode.
- Voice: every line, for every racer's name, is in tools/voice/lines.test.ts (`allLines`), and recorded. Also recorded
  now: "Pink wins! Your marble won!", "Pink came 2nd. So close!" and "Pink made it home!" for every racer, which used to
  fall back to the device's voice. Time zone names are kept out of the line list.

## If the racers change

The marbles thread may replace the fixed RACERS with chosen designs. Commentary takes the name from `RACERS[r].name` at
the moment it speaks, so new names work, but their lines need recording (`allLines` with the new names).

## Ideas not done

- Show the sportscasters (owner: later).
- The 3D Marblebot could look at the finish and cheer at a photo finish (`bot.watch`, from the "Marblebot in the scene" thread).
- A short replay of the photo finish instead of a still.
