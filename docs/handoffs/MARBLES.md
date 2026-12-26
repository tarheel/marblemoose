# Marbles: starter designs, the Select marbles picker, prizes

Owner's ask (2026-12-20): more interesting marbles from the start (colors, patterns, funny faces, cats, poop), with
extra-special ones won in challenges; "choose your marble" becomes a fuller Select marbles picker.
Plan doc: https://claude.ai/artifact/QzMSWGF7iYQ3PabUyaLEPR. Clickable mock (owner chose version C):
https://claude.ai/artifact/XG9MnuZcixL2srX8bGNyPF.

## Owner's decisions (2026-12-20)

- Design, color and material are three separate choices. Designs drawn over the color take any color; designs with
  their own colors (Poop, Pizza, Panda, prizes) lock it.
- Faces tumble with the roll (real roll). Our own drawings that read like emoji.
- No two racers with the same look. Silver is a prize color. Prizes: one per chapter; three-star and secret prizes
  still to be fleshed out. Unlocks kept on the iPad and in the account.
- Materials: Glass, Steel, Bubble, Wood, Stone to start; Diamond, Ice, Cheese, Slime, Mud as prizes. Joke materials
  still finish races.
- Picker layout C: lineup on top with one Add square; the selected racer's Design, Color, and Material rows (no Color row for a design with its own colors) show only the
  current pick, tap to open all options.

## What is in

- `src/core/marbles.ts`: the catalog (COLORS, DESIGNS, MATERIALS with `prize` rules), racer names ("Red", "Orange Cat",
  "Poop"), and the lineup: always ten different racers written into RACERS in place (`setLineup`), saved as
  `marblemoose.lineup`. The default lineup is today's ten racers, so recorded voice lines and old saves still match.
- `MARBLE_KINDS` (constants.ts) has the new materials, weights 0.8 to 1.15, same grip and bounce; `sound` is the clack
  each borrows until it has its own.
- `src/marblePicker.ts` + `src/marbles.css`: the picker, opened by "Select marbles" under the pick dots.
- `src/marbleBall.ts`: a marble drawn in the page (picker, pick dots). `src/marbleTexture.ts`: the same drawings wrapped
  round the 3D marble (faces once on one side, patterns twice round, the material's drawing over all).
- `public/marbles/*.svg`: 49 designs and 7 material overlays, drawn in code by
  `tools/marbles/draw.py` (first drafts: change the drawing there and rerun it).
- `src/unlocks.ts`: won prizes on this device (`marblemoose.unlocks`), how-to-win text..

## Still to do

- Prizes from secrets still unwired: Slime ("get really, really stuck") and Mud ("lose a race to a storm") need a
  hook for a stuck marble and for a disaster race lost. Chapters 3 to 8 prizes come with those chapters.
- Comet trail and sparkles (prize effects beyond glow, metal and see-through).
- Own clack recordings: done 2026-12-21 (CLACKS in src/audio.ts). A wide race check per new material before they matter in
  challenges (weights are inside the range the pieces were checked for).

## Step 4 (2026-12-21)

- `earnedPrizes(stars, LEVELS)` in src/core/marbles.ts: chapter finished = every level of it has a star; `stars` = three
  on every level of the chapter; `starsOn` = that many levels at three stars; Mini Marblebot = three stars everywhere.
  A chapter with no levels earns nothing. ChallengePanel gives earned prizes silently on start (old progress counts),
  and after a race shows each new one on the result card with "Race with it" (`ChallengeGame.raceWith` in main.ts:
  `withPrize` on the player's racer, or the first racer; a racer already holding the new name swaps looks).
- Secrets won in free play (main.ts, first home is the player's marble, not in a level, a test or Watch): Jupiter on
  the Jupiter scenery, Cheese on the Moon, Ghost when the sky is dark (`View.isNight`).
- Looks (view.ts `prizeLook`): glow, lava, comet, hologram, galaxy glow from their picture (emissiveMap); gold and
  disco are metal; ghost is see-through.
- Voice: src/voice.ts `clipsFor` says a line with a racer's name as before-words + name + after-words when the whole
  line has no recording. tools/voice/lines.test.ts adds every possible racer name and the phrase pieces; 465 new clips.
- Account copy (Louis chose "build it now", 2026-12-21): `Profile.progress` (server/gallery/progress.py, mutation
  `saveProgress`) holds stars, prizes and the lineup per player; best stars, every prize, newer lineup win.
  src/cloud/progress.ts sends this device's copy 2 s after any change (event `marblemoose:progress`), when a player is
  chosen and on coming online, and writes the merge back. Progress on the device is shared by everyone who plays on it,
  so two players on one iPad both get it.

