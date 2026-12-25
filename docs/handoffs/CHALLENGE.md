# Challenge mode

Project thread "Sketch a challenge mode with levels", branch `claude/project-thread-4h9tes`. The owner approved the design
on 2026-12-18 and asked for chapters 1 and 2 first. The design doc (with his decisions) is a Claude Doc in the project,
"Challenge mode sketch".

## What it is
A ladder of levels. Each level sets the land, the pieces on the strip, a coin budget (every piece has a price) and goals.
Goals about the run (use a piece, go through a gold ring, finish in the target circle, a piece or coin limit) tick green
on the goal bar while building; goals about the race (marbles home, the winner's time) are judged when the race ends.
Star 1 is every main goal; the bonus goals share out the other two. Levels open strictly in order (owner's choice).
Chapter 1 is the tutorial: Marblebot (the owner's robot with a giant marble for a head) talks the player through it.

## Owner's decisions (2026-12-17 evening, Pacific)
- Some reading is fine; icons beside the words. Each level shows only its own pieces. Coins: yes (a little adding).
- Rewards he wants (not built yet): new marble designs and colors first, trophies, new scenery elements, new piece patterns.
- Levels in order. Chapter 1 doubles as the tutorial, with more guidance. Goal types and chapters as sketched for now.
- He wants Marblebot to speak (button names, error messages, the guide). Not built: every guide line goes through
  `voice.speak` in `src/guide.ts`, a no-op for now. The goal card has a "Read it to me" button (the browser's own voice).

## Code
- `src/core/challenge.ts`: levels as data (`LEVELS`, `CHAPTERS`), prices, goals (`met`, `stars`), coin and keep-out
  limits (`refuse`), where rings and circles go (`places`), progress rules (`unlocked`). No drawing.
- Rings and the circle are placed from each level's reference solution: a ring sits in the middle of one of its pieces
  (`rings: [{ piece: k }]`), the circle under its finish. So they always line up with the pieces as drawn now.
- `test/challenge.test.ts`: every level's solution builds within its limits, meets every build goal, and wins three
  stars in each of six races at play gravity (Jupiter). Fix the level, not the test, when a piece change breaks one.
- `src/challengePanel.ts`: level map, goal card, goal bar, result card, progress in localStorage under
  `marblemoose.challenge` (stars, and the run last built in each level). `openChallengeLevel(n)` opens level n (for the
  splash screen's "Show me how").
- `src/challenge3d.ts`: gold rings, the target circle with a bobbing arrow, the level's big trees (drawing only).
- `src/guide.ts`: Marblebot's bubble and pointing hand, adapted from the first tutorial (branch
  `claude/project-thread-hnnadk`). Steps are data (`guide` on a level). A step that only tells moves on when the player
  builds; a step the player is already past is skipped.
- `src/challenge.css`. Hooks in `src/main.ts` (search for `ch?.`), `src/pieceMenu.ts` (`limit`), `index.html` (the
  Challenges button).
- While a level is open the player's own run is put aside, unsaved changes are kept with the level instead, and the run
  comes back on Exit. Saves, Disasters, the marble count and the Terrain setting are hidden; races use ten marbles.

## Praise and the race agree (2026-12-18)
The owner built 1-2 as Left, Right, Long, Finish: the guide cheered "You made it around!" (its step waited only for a
finish), then the race failed the run for not finishing in the circle. Now:
- Guide steps that end a build wait for `{ goals: true }`: every main goal about the run met (`buildDone`). The old
  `{ finished: true }` is gone. A finished run that misses one gets Marblebot's "not quite" line for that goal
  (`missText`, red in the bubble, the hand on Undo) instead of a cheer. The step rules live in core (`stepDone`).
- A ring counts only when the track's middle crosses the ring's disk inside its hole less the track's half width
  (`RING_HOLE`), so a counted track is drawn inside the ring; passing near it no longer counts.
- `test/challengeAgree.test.ts`: for every level, every run one change from the solution (a piece swapped, added or
  removed) plus 150 random runs from the level's pieces, built as the strip allows: the guide's cheer, its "not quite"
  line, the goal chips and the stars of a perfect race must all agree; green rings and circles must look right. Then a
  few other passing runs and a failing one per level are raced. The owner's 1-2 run is pinned.
- `tools/chaos/challenge.cjs` (on demand, like the monkey): plays every level in a real browser through the buttons,
  the solution (chips green, three stars) and wrong runs (Marblebot says what is wrong, no stars), and checks Exit gives
  the player's run back. 29 of 29 checks passed on 2026-12-18.
- New guide lines were recorded with tools/voice (Kokoro "Alice", little robot), as docs/handoffs/VOICE.md says.

## Times
Race times are game seconds at play gravity, from the gate opening to the winner reaching the finish tub. Measured for
the solutions (six races each): 1-1 about 2.7 s, 2-3 about 7.4 s, 2-5 about 14.4 s. Set a time goal with a margin over
the solution's slowest race.

## Not done yet
- Rewards (marble designs and colors, trophies), lead-change and long-race goals, chapters 3 to 8.
- Not checked on a real iPad.

## Near-miss tips and camera steps (2026-12-18, from beta round 2)

- A finished run that misses a goal gets a tip when one change fixes the build: `nearMiss` (core/challenge.ts) tries
  every swap for a strip piece, every delete and every add-after, nearest the finish first, within the coins and the
  level's keep-out zones. Marblebot says the reason, then "So close! Tap this piece and swap it for a Long." with the hand
  on that piece (Point `{ piece }`). With no tip it says "Tap Undo and try another way" and points at Undo. Levels without
  a guide (or after it) open the bubble just for this (`Guide.start(steps, brief)`), and it closes when the run changes.
- Tip lines are recorded per level from `tipLines(l)`; a new piece on a level's strip needs a voice re-record.
- Camera steps: `until: { look: 'around' | 'zoom' }`, counted by `View.moved` (orbit, pan, twist, zoom by the player
  only; `zoomTo` and the camera's own moves do not count). 1-2 asks for a swipe around the tree, 1-4 for a pinch out.
- In levels the start cannot be raised or lowered (rings and circles are placed for the usual height).
- test/challengeAgree.test.ts checks every tip really fixes the build and is a recorded line, and that the tip for the
  owner's 1-2 run wins its race.
- Circles widened at the owner's choice (2026-12-18): 1-2 2.4 to 3.0, 1-5 2.6 to 3.5; rings unchanged. Before: 1-2 had 10 of
  1,680 builds in the circle at r 2.4 (19 at 3.0, 25 at 4.0); in 1-5 the rings are the narrow part (76 builds through
  both, 9 in the circle at 2.6, 16 at 3.5).

## Simpler screens, hints from the player's run, a real tutorial (2026-12-21, owner's play notes)

Project thread "Simplify challenge screens and hints", branch `claude/project-thread-edjpdq`. This replaces what is said
above about the guide in chapter 1, the "not quite" line, near-miss tips said unasked, goal chips and ghost hints.

- **No help unasked.** Levels have no guide and Marblebot says nothing by itself. Hint works at any time, on the first tap.
- **Hints start from the player's run** (`src/core/hints.ts`). The old ones followed the level's own solution, so another
  good way was "wrong". `hintFor(level, run, lastRace)`: an unfinished run gets the next piece of a way to finish it
  (`finishFrom`, a bounded search of about 0.1 s at most here); a finished run that misses a goal gets the one change that
  fixes it, the piece marked red; else the red pieces come off first. A ghost piece shows where. A run that is ready is
  told "Press GO to start."; after a race the hint knows how it went.
- **2-3 is won on time**, so it lists `ways`, the 26 runs of up to five pieces that win in under 5.8 s, and hints lead only
  to those. A new level with a tight time goal needs the same (race every short build, keep the winners).
- `test/challengeAgree.test.ts` follows the hints from a sample of runs in every level: each ends in a run that passes.
- **Bar**: "Chapter 1, Level 2" and "Coins remaining: x of y" (not buttons), Goal (opens the card; green with a tick once
  every goal about the run is met), Hint, Levels (the Challenges screen; Back to free play is there). Hidden in a race.
- **Result card**: Next level, or Try again; Levels after the last level. A tap outside it stays in the level.
- **Tutorial** (`src/core/tutorial.ts`, `Challenges.openTutorial`): Show me how builds Chute, Chute, Loop, Air lift, Finish
  on a practice run, races, paints, swaps the loop for a Straight and takes it back with Undo (`SWAP_IN`, `swapsIn`;
  those two steps are `hold`, so the guide does not go back while the loop is missing), then turns, slides, zooms and resets the view. Words follow the device
  (mouse, touch, "One finger pans"). `lesson: true` on its Level turns coins, goals and hints off, and only the asked-for
  piece goes on. Undoing a piece takes the guide back a step.
- **Countdown**: `Gate.race(..., hold)` waits for `release`, which main.ts calls once `view.arrived` (at most 3 s).
- **Smile**: `botFaceHtml(true)` (level and result cards) always smiles but still blinks, looks about and talks.
- **Logo**: `public/bot/marblebot.webp`, the 3D robot itself (tools/dev/shots/bot_portrait.cjs).

## Chapter 3, Tight spots, and seeing the circle (2026-12-24, owner: "let's try the suggested puzzle improvements")

Project thread "Get game designer ideas to improve the game", branch `claude/project-thread-vlivl3`. Study behind it: the
Claude Doc "Puzzle levels: can our pieces make real puzzles?".

- **The idea.** The track pieces all do one job, but each leaves the marble somewhere different (a Slide shifts 2.2
  sideways without turning, a Spiral drops 6.2 on the spot, a U-turn points back 4.5 over). A puzzle level blocks the
  obvious way so only one or two shapes fit. Distance-and-coins levels do not work: a Long costs the same per meter as
  a Straight, so they have thousands of answers.
- **How levels were checked.** A throwaway search built every run each level allows (its strip, its coins, the run's
  rules, keep-out trees) and counted the finished runs and the ones that meet the build goals. The script is in the
  project files (`puzzles/tight_spots_count.test.ts`; vitest hides console output in passing tests, so it writes to
  /tmp). Counts are in the comment above the levels in core/challenge.ts. Before adding a puzzle level, run it the same
  way and read the solutions: they should come down to one or two ideas.
- **Levels.** 3-1 Behind you (U-turn back past the pen, trees either side), 3-2 Squeeze (two trees, a gap only a
  Slide or a Left, U-turn, Left weave fits), 3-3 Down the stairs (a low ring close by: Spiral then a turn, or a turn and
  a Helix back), 3-4 Over the hedge (a row of five trees: Air lift first, then over), 3-5 Loop, then ring (speed, loop,
  then straight into the low ring). The chapter prize was already set (Lava, `marbles.ts`); the planet's third land is Snow.
- **Seeing the circle** (owner: from the usual camera it is hard to tell whether the finish is in the circle). The
  circle now has a soft column of light (`ChallengeView`, 26 tall, fading upward; gold, green when met, red when the
  finished run misses), and a dashed drop line runs from the finish, or from where a Finish added now would sit, down
  to a spot on the ground, green when the spot is in the circle (`setDrop`, `Challenges.dropLine`). Reset and the first
  view of a level frame the circle, rings and trees with the run (`View.frame` takes extra points, `Challenges.framePoints`).
- Pictures: `tools/dev/shots/challenge_shot.cjs LEVEL piece,piece out.jpg [reset]` (stepped frames).
- `tools/chaos/challenge.cjs --only` takes a comma list of level ids.

## Beta test round 2 leftovers (2026-12-25)

- **Ring sizes per level**: `RingSpec.r` (default `RING_R` 1.6); `ringHole(ring)` is the hole a track's middle must cross.
  Chapter 1's rings are 2.4: 1-3 passes for 53 of its 936 short runs (34 before), 1-5 for 32 of 103,147 (16). 1-5 stays the
  narrowest because it chains three exact targets; dropping ring 2 would give 99.
- **Ring stands**: each ring has a thin pole to the ground, a glowing spot and a soft shade under it, colored with the ring
  (`Places.rings[].ground`), and the ring casts a shadow, so its height can be judged.
- Measured with the search tools in /mnt/project-files/beta-test-2/scripts (ring.beta.ts takes level variants).
- 3-6 Only lefts (only left pieces, the circle on the right: round and back under your own track; 1,021 runs, 9 in the
  circle) and 3-7 Make it last (9 coins buy two toys; only slow toys make the winner take 18 s; timings in the comment).
  A level won only in the race has no build goal to miss: `hints.ts` says "That was too quick." for a missed `slow` goal,
  and challengeAgree skips its fail/near-miss counts.
- Chapter 4, Going up (the Dec 17 plan's chapter of lifts and height): lessons, not puzzles. Rings high up, a Gondola ride,
  up and back, the highest ring (an Air lift climbs most per coin), and a big build. The Rolling hills land is too gentle
  (about 4 up or down near the start) for "hills in the way" levels, so this chapter is on flat land.
- Chapters 5 Toy box, 6 All aboard, 7 Coaster park (lessons). Toys drop the marbles low from a level's start height, so toy
  levels carry an Air lift. A rail or coaster line must end at its far station before the Finish (chaos's wrong runs skip
  one that would drop it). Coaster loops and camel hills need the lift hill and drop first ("too slow").
- Chapter 8, Space: `Level.skin` sets a level's scenery and gravity (`levelGravity`: the Moon's, sped up like the free-play
  sceneries). main.ts shows it on enter and gives the player's own back on leave or on going on to a level without one;
  settings.skin never changes, so a reload is back in the player's own scenery. The Rocket is left out on the Moon: its
  race took about two minutes. Planet lands 7 and 8 are Fairground and Far side.
- Chapter 9, Disaster zone (2 levels so far): `Level.disaster` launches a disaster `at` seconds after the gate opens, aimed
  at the last piece before the Finish, seed `STRIKE_SEED` (main.ts via `Challenges.due`; test/helpers.ts raceLevel does
  the same). GO after a strike mends the track first. Each level's `ways` are the runs to the circle that got 9 or 10 home
  in each of 3 races (search scripts in the project files, puzzles/zz_d2.test.ts). More levels: same method, one
  disaster each; mind that disasters change often in other threads, so re-race the ways after a disaster change.
