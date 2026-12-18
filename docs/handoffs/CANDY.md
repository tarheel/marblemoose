# Realistic Candy trial

Started 2026-12-18 (thread "Try a nicer Candy scenery"). The owner wants to try "a nicer Candy version and see which we
prefer", next to today's stylized Candy. Brief: the project's `looks/skins-brief.md` (Candy: "a real table of sweets").
Rules as for the realistic Meadow (docs/handoffs/SCENERY.md): Nice and Best only, Simple unchanged, fetched after the
game is playable, today's look as the fallback, CC0 only.

## The look

- **Sky**: a pastel sunset (Poly Haven "Belfast Sunset (Pure Sky)"), graded a little pinker and more lilac. Its sun is low, so the light is warm.
- **Ground** (the four slots of the shared ground shader): grass slot = mint icing (ambientCG Plaster003 recolored, rainbow sprinkles drawn on); rock slot = chocolate (the Meadow's Rock044 softened and turned dark brown); sand slot = pink sugar by the shore (Ground054 recolored; brown sugar read as a stain under the pink water); snow slot = powdered sugar (Snow010A). Best adds the icing's normal map and Meadow's rock normal map (shared file, meadow/rock_n.webp). Roughness 0.75 (0.6 mirrored the sky's clouds as streaks).
- **Water**: strawberry syrup (0xf27aa6, opacity 0.86, roughness 0.55).
- **Sky extras**: the photo's clouds replace the cotton candy clouds; the rainbow stays.
- **Passers-by** (src/candyLife3d.ts, through the seam's `rigs`): gummy snake beads, gingerbread walkers (baked cookie, piped icing), gummy sharks and fish; same rigs and motion as today's.
- **Sweets** (src/candy3d.ts, one geometry and one material per kind, same sizes and places as today's): lollipops (thick sugar-glass discs with a swirl, paper sticks), gumdrops (sugared domes), candy canes (a striped tube with a hook; stripes from ambientCG Candy001), cotton candy (a solid core and 42 cut-out cards of spun sugar, plain stand-in for its shadow), peppermints. Colors per sweet from `CANDY_TINTS`, chosen by place as today's.
- The atlas is not a picture but four layers (R: how much of the sweet's color shows; G: shade; B: shine; A: cut-out), so one model and one material serve every color, and hard candy is glossy while sugar and paper are matte.

## Files

- `tools/candy/build.py` makes `public/candy/` (reuses the Meadow build's checked download). `tools/candy/preview.html`: a quick look at the sweets alone (copy to the repo root and open it from the dev server).
- `src/candy3d.ts`: models, material, tints, atlas layout.

## Sources (all CC0)

Poly Haven (polyhaven.com/license): "Belfast Sunset (Pure Sky)" HDRI (2k). ambientCG (docs.ambientcg.com/license): Plaster003 (color and normal), Rock044 (color and normal), Ground054, Snow010A, Candy001. Fetched from the zuujis-cc0 GitHub mirrors, each checked against the mirror's SHA-256. Swirls, pinwheels, sugar, cotton candy fluff, paper and sprinkles are drawn by the build script.

## Wiring and switching it off

`src/real/candy.ts` is the skin's spec for the shared seam; one line in `src/real/index.ts` (`candy: ...`) turns it on. Delete that line and Candy is today's stylized look at every level again. `test/scenery.test.ts` now expects a realistic look for exactly the skins in REAL_SKINS.

## Numbers

- Download: Nice 0.44 MB (sky 17 KB, icing 107 KB, chocolate 32 KB, sugars 3 KB, atlas 150 KB); Best adds 134 KB of normal maps (one shared with Meadow).
- Triangles per model: lollipop 630, gumdrop 288, cane 548, cotton candy 338, peppermints 504: about 143k if all 320 props showed (budget 150k); about 132k shown on Rolling hills (today's 45k). Draws unchanged (one per kind).
- Cotton candy casts through a plain stand-in at Nice (ball and stick), card by card at Best.

## Status (2026-12-18)

Built and checked in headless Chromium at Nice on all five maps (before and after sheet: the project's candy/candy-before-after.jpg). Not checked: an iPad; Best; passers-by in the game (only alone, tools/candy/life-preview.html); disasters taking realistic sweets.

## What does not look right yet

- The far land fades into a flat pink fog band at the horizon.
- The sky photo's clouds are grey-lilac; graded lighter, still a little overcast for a candy land.
- Cotton candy reads as fuzzy balls more than spun sugar at the usual distance.
- The track and pieces are still today's toys: next to glossy sweets the clear tubes look plain.

## Round 2 (owner's notes, 2026-12-18)
- Puffy clouds kept (`extras.keep.clouds`), rainbow standing on the far land, winged unicorns flying across the view every 28 to 50 s (src/candySky3d.ts, `debug.flyNow`), unicorns walking past (one species line in core/wander.ts, rig in life3d.ts, model src/candyUnicorn3d.ts).
- Sweets as heaps and bouquets (swirl lollipop bouquets replace the cotton-candy balls), 64 giant sweets round the horizon, jelly beans in the icing. Props about 200k triangles at most (over the 150k budget): thin the far heaps first if Candy is slow.
- Candy storm (Candy only): src/core/candyStorm.ts (physics, lazy class to avoid a circular import with disasters.ts), src/candyStorm3d.ts (drawing, vertex-coloured models, about ten draws), test/candyStorm.test.ts. Not hooked in until the disasters round 4 merge: hooks are DisasterKind 'candy', DISASTERS entry (breaks, aims), offered() for skin 'candy', startDisaster case `candyStorm(run, random, broken, aim)`, an icon in main.ts, and in disasters3d.ts a CandyStormView (update, clear, add its group), no ice for 'hailstone' when d.kind is 'candy', and the impact calling `candy.burst` instead of blast and crater. A draft of the disasters files' part: /mnt/project-files/candy/storm-hooks.patch.
