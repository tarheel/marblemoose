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

## Times
Race times are game seconds at play gravity, from the gate opening to the winner reaching the finish tub. Measured for
the solutions (six races each): 1-1 about 2.7 s, 2-3 about 7.4 s, 2-5 about 14.4 s. Set a time goal with a margin over
the solution's slowest race.

## Not done yet
- Rewards (marble designs and colors, trophies), lead-change and long-race goals, chapters 3 to 8.
- The final Marblebot drawing (the face in `guide.ts` is a stand-in until the splash thread's `src/brand.ts` lands).
- Not checked on a real iPad.
