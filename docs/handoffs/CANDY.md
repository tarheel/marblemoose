# Realistic Candy trial

Started 2026-12-18 (thread "Try a nicer Candy scenery"). The owner wants to try "a nicer Candy version and see which we
prefer", next to today's stylized Candy. Brief: the project's `looks/skins-brief.md` (Candy: "a real table of sweets").
Rules as for the realistic Meadow (docs/handoffs/SCENERY.md): Nice and Best only, Simple unchanged, fetched after the
game is playable, today's look as the fallback, CC0 only.

## The look

- **Sky**: a pastel sunset (Poly Haven "Belfast Sunset (Pure Sky)"), graded a little pinker and more lilac. Its sun is low, so the light is warm.
- **Ground** (the four slots of the shared ground shader): grass slot = mint icing (ambientCG Plaster003 recolored, rainbow sprinkles drawn on); rock slot = chocolate (the Meadow's Rock044 softened and turned dark brown); sand slot = brown sugar (Ground054 recolored); snow slot = powdered sugar (Snow010A). Best adds the icing's and rock's normal maps.
- **Sweets** (src/candy3d.ts, one geometry and one material per kind, same sizes and places as today's): lollipops (thick sugar-glass discs with a swirl, paper sticks), gumdrops (sugared domes), candy canes (a striped tube with a hook; stripes from ambientCG Candy001), cotton candy (a solid core and 42 cut-out cards of spun sugar, plain stand-in for its shadow), peppermints. Colors per sweet from `CANDY_TINTS`, chosen by place as today's.
- The atlas is not a picture but four layers (R: how much of the sweet's color shows; G: shade; B: shine; A: cut-out), so one model and one material serve every color, and hard candy is glossy while sugar and paper are matte.

## Files

- `tools/candy/build.py` makes `public/candy/` (reuses the Meadow build's checked download). `tools/candy/preview.html`: a quick look at the sweets alone (copy to the repo root and open it from the dev server).
- `src/candy3d.ts`: models, material, tints, atlas layout.

## Sources (all CC0)

Poly Haven (polyhaven.com/license): "Belfast Sunset (Pure Sky)" HDRI (2k). ambientCG (docs.ambientcg.com/license): Plaster003 (color and normal), Rock044 (color and normal), Ground054, Snow010A, Candy001. Fetched from the zuujis-cc0 GitHub mirrors, each checked against the mirror's SHA-256. Swirls, pinwheels, sugar, cotton candy fluff, paper and sprinkles are drawn by the build script.

## Status

Assets and models built and looked at alone. Waiting for the scenery thread's per-skin seam (Step 0 of the brief) before wiring Candy in.
