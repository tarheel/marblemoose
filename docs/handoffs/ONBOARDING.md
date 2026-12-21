# Onboarding and hints

Project thread "Improve new-player onboarding and hints", branch `claude/project-thread-m63hzo`. The owner approved these
in the game designer doc's "Louis's decisions (Dec 20)" table (a Claude Doc in the project, "Marblebot 3000: game
designer ideas").

## What it does

- **Blank run first.** A new player (nothing saved) opens on a run that is only the start, at the new-run height, instead
  of the finished example run (which made every piece card say "has finish"). Pressing Play on the splash starts
  Marblebot's hello (`HELLO` in `src/onboard.ts`): tap a piece, keep adding, add a Finish, press GO. The example races are
  in Watch mode; the splash's Watch button now says "Watch a race". `DEMO_RUN` stays in core/run.ts for the tests.
- **Gestures card.** The ? screen (the splash) has "Moving the view": four small looping pictures (look around, move,
  zoom, spin) drawn in HTML and CSS (`gestureArt`, `onboard.css`), following Settings "One finger pans".
- **One gesture per chapter 1 level.** 1-1 taps pieces, 1-2 swipes around the tree (was there), 1-3 slides with two
  fingers (new step, `until: { look: 'slide' }`, counted by `View.moved.slide` from `panScreen`), 1-4 pinches out (was
  there), 1-5 taps Whole run (new steps, `until: { tapped: 'view-all' }`; the guide notes button presses by id).
- **Ghost hand.** A gesture picture in the middle of the screen for five seconds. In a level, a camera step that has
  waited 7 s (`GHOST_AFTER` in guide.ts). In free play, after 30 s of building (three pieces or more) without ever
  turning, sliding or zooming, once per device (main.ts, `seen('ghost-turn')`). Once-per-device flags live in
  localStorage `marblemoose.seen` (`seen`, `markSeen`).
- **Level header on one row.** Level id, coins, then one small chip per goal (icon and a number; a piece to use shows its
  own card picture), bonus goals yellow with a star, style goals purple with a sparkle, then Hint and Exit. Tapping a chip
  says the whole goal. On a narrow screen the chips scroll sideways instead of wrapping.
- **Ghost-piece hint.** After two races in a level that passed nothing, Hint shows a glowing see-through tube where a
  piece should go (`ChallengeView.setGhost`), frames the camera on it, glows that piece's card and says what to do. If one
  change fixes the run (the near-miss tip Marblebot already gives), the ghost shows that change, so the two never
  disagree; otherwise it is the next piece of the level's solution (`ghostHint` in core/challenge.ts). It goes when the
  run changes. The result card says "Stuck? Tap Hint..." after the second failure.
- **Style star.** A level may list `style` goals; meeting any one adds a star to a passed race, up to three. Thrift
  (bonus goals) still works as before, so a careful builder and a showy builder can each get the third star. New goal
  kinds: `slow` ("Make the race last N seconds") and `lead` ("The lead changes N times", counted by `LeadCount` from the
  leader each frame; no level uses it yet, see below). Each level with style goals pins a `styleRun` that
  test/challenge.test.ts builds and races to prove the style star can be earned.
- **Planet map.** The Challenges sheet opens with Marblebot's home planet (`src/planetMap.ts`): one land per chapter
  (Meadow, Desert, Snow, Candy, Moon base, Jupiter), grey and cracked until its levels are passed, then colored with plants
  and life coming back level by level. A land that has just come fully back sparkles once and Marblebot says so.

## Style goals per level (measured 2026-12-21)

Winner times of the solutions at play gravity: 1-2 6.8 s, 1-3 5.5, 1-4 14.4, 1-5 9.6, 2-1 8.1, 2-2 9.0, 2-3 7.4,
2-4 11.6, 2-5 14.8. One change from the solution reaches: 1-3 7.1 s, 2-1 12.0, 2-2 13.0, 2-4 13.7. So: 1-3 slow 6.5,
1-4 use a Chute, 2-1 slow 11, 2-2 slow 12, 2-3 use Bumps, 2-4 slow 13, 2-5 use Bumps. 1-1, 1-2 and 1-5 have none (1-1
gives three stars on a pass; 1-2 and 1-5 have almost no other runs that pass).

Lead changes: in these levels marbles run single file, and a race has about one real change of leader at most, so a
lead goal would be luck. Use it in later chapters with toys and lifts that reshuffle the field; check with
`raceLevel(...).leads` (test/helpers.ts counts them the way the game does).

Found while measuring: 2-3 ("Fast lane", goal 9 s, bonus 8 s) can be won in about 4.6 s with 6 coins by runs other
than the solution, so its time goals are easy. Not changed here.

## Voice

New lines are in tools/voice/lines.json (the collector now also lists style goals, ghost hints, the hello and the
planet lines, and skips time zone names). Recorded with tools/voice/build.py.

## Level 2-3 retuned, Surprise me and Finish it (2026-12-21, owner asked)

- 2-3 "Fast lane": every run of up to five pieces was raced. Plain track to the circle wins in 5 to 6 s, a Chute first
  in about 4.5 s, while the old solution (Air lift, Big drop, Chute) took 7.4 s. Now: pass in 6 s, bonus 4.8 s,
  solution Chute, Straight, Long, Finish, hint "Start with a Chute". The circle moved with the solution (closer).
- Free play has a small "Help me build" group beside Disasters (hidden in levels and races): Surprise me adds a random
  piece that fits (toys and thrills three times as likely; never a station), Finish it adds the fewest pieces (up to 4,
  plain track, chute, lift, turns; on a railway or coaster its own pieces, end station first) to end in a Finish. Rules
  in `src/core/assist.ts`, tests in test/assist.test.ts. Undo takes either back.
