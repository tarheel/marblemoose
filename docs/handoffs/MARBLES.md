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
- Picker layout C: lineup on top with one Add square; the selected racer's Design, Color and Made of rows show only the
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
- `src/unlocks.ts`: won prizes on this device (`marblemoose.unlocks`), how-to-win text. Nothing awards prizes yet.

## Still to do

- Step 4: award prizes from challenges (chapter finished, three stars), the result card's "Race with it", the account
  copy of unlocks, prize effects (glow, trail, sparkles).
- Voice: racer names other than the default ten have no recordings, so lines like "Orange Cat wins!" stay quiet.
  Recording every name and line is too many clips; split commentary into a name clip plus a phrase clip.
- Own clack recordings for wood, stone, slime and mud. A wide race check per new material before they matter in
  challenges (weights are inside the range the pieces were checked for).
