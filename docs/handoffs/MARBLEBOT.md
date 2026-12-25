# Marblebot in the scene

Project thread "Bring Marblebot into the scene", branch `claude/project-thread-klcx0s`. Owner's decisions (game designer
doc, 2026-12-20): Marblebot in the scene following the player, with tap reactions, never annoying or repetitive; one face
(the 3D robot's screen face in the speech bubble); passers-by react to the run, kept small; when the player asks for
read-aloud, also say what is on screen. Personality, lines and timing follow the character bible (draft, 2026-12-21):
https://claude.ai/artifact/TuinLaJe3xjzYDE1V54Hie

**2026-12-21:** it rides a scissor lift up to the height of the piece it stands beside (bot3d.ts `LIFT`); race
commentary is gone. See docs/handoffs/RACE-FIXES.md.

## Files

- `src/bot3d.ts`: the 3D robot. `place` (beside the start, a new run), `goTo` (rolls beside the piece that changed, pops
  over if far; prefers spots no nearer the camera than the piece), `look`/`watch` (head follows a point; the leader in a
  race), `play(act)` (a move: the tap moves, `nod`, `bounce`, `ask`, `peek`, `chest`, `duck`, `fall`, `surprise`,
  `lean`, `cheer`), `cheer(color)` (trophy, confetti, winner's color on its face), `countdown(which)` (2, 1, then happy
  with the start light), `disaster()`, `impact(x, z, r)` (falls over if a meteor lands close), `setIdle` (sits and
  polishes a marble), `hit(ray)` (tap test, a generous box), `racing` (stays put; ducks out of sight if it stands between
  the camera and the leader).
- `src/botFace.ts`: the face screen (`FaceScreen`, moods: happy, wow, ask, idea, sleepy, dizzy, heart, tear, peek, ohno,
  grin, look, count, color) and `botFaceHtml()` for bubbles: every `canvas.bot-screen` on the page copies the 3D face, so
  the guide bubble and level cards blink, talk and react with the robot.
- `src/botLines.ts`: every line by moment, tap reactions (ten, a seventh-tap count, four quick taps make it dizzy, a rare
  magnifying glass), which pieces count as loops and big toys. Edit freely; re-record (docs/handoffs/VOICE.md).
- `src/core/botMind.ts`: when it speaks (tested in test/botMind.test.ts): reactions about one in three, chatter once in
  three minutes, never within 45 s of its last line, quiet while the player is busy (two touches in 5 s), never the same
  line twice a visit, nothing just because the player is idle (owner, 2026-12-25); a tap always gets a move, a line at most every 8 s.
- `src/botBubble.ts`: a small bubble over its head with what it said; tap it to hear it again.
- Hooks: `main.ts` (botFollows in `rebuilt`, botHears on machine events, botTapped in the canvas tap, the frame loop's race
  and idle block, `shake` plays `ask`, disasters); `voice.ts` kind `'chat'` (said only when nothing else is, never queued);
  `audio.ts` `botBeep`; `scenery3d.ts` `standAside` (props where it stands, shown again when it moves on);
  `core/wander.ts` `gawk` and `life3d.ts` `gawk` (walkers nearby stop and look: race start, the winner, volcano, rocket,
  jackpot, a meteor).
- Read-aloud (`readAloud` in guide.ts): Read it to me (level card, and now the result card), a tap on the guide bubble's
  words or on Marblebot's bubble turns it on for the visit: then level cards, results and messages are read out even with
  its talking Off or the sound off.

## For other streams

Race commentary (thread "Add race drama and commentary") owns race lines (GO, lead changes, photo finish, winner,
marbles falling off). It may call `bot.cheer(color)`, `bot.play('surprise')`, `bot.watch(x, y, z)`.

## Not done

Pointing at the fixing piece's card when a piece is refused; a podium to roll to at the finish; the yeti waving at the
winner (rare creatures' stream); the hint message is not tappable (it lets touches through to the scene).

## Standing clear (2026-12-24)

Owner's photo: its head and antenna came up through a see-through piece beside the Finish; the young-player test: after a
race it sometimes stood in front of the Finish and hid the marbles. Now `src/core/botSpot.ts` (tested in
test/botSpot.test.ts) picks its spot: rings of spots round the piece, nearest first, and only spots where nothing built
(any track point, at any height, and every piece's room blobs, `Run.room`) is within the robot-and-lift column's radius
plus the track's half width; not nearer the camera than the piece; not between the camera and the Finish. If its straight
path there crosses anything, it pops over instead of rolling through. Out of a race, if it stands in the camera's view of
the Finish for over half a second, it rolls (or pops) to a spot beside the Finish out of the view (`bot.onMove` clears
the scenery there).
