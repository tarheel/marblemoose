# Piece menu in two steps

Stream: branch `claude/project-thread-fxgziz`, 2026-12-17. Statements are facts unless marked **(speculation)**.

2026-12-21: the first tab, Ideas, is now Suggestions; Swap and Add after are Replace and Insert piece after; helpers (Random piece, Finish it for me) come last, past a divider.

2026-12-21, later: tabs with nothing to offer are grayed out, never hidden. A finished run takes more pieces: they go in before the Finish (`Run.insertSpot`, `beforeFinish` in main.ts). Follow is now Follow during race. The note button beside Menu is a shortcut for the Sound switch in Settings.

2026-12-24: tap to swap (owner chose A of three mocks). The Replace, Insert and Paint buttons are gone: with a piece chosen the strip swaps it, a + at each end (`src/pieceHandles.ts`) inserts, Remove stands under it. `select(ix, gap)` in main.ts picks the mode; `gap` is the place in the run the next piece takes.

## What was built

- Six tabs in a row directly over the piece strip: Track, Thrills, Lifts, Toys, Trains, Coaster, each with a line drawing and its name. Only the chosen tab's cards show. It starts on Track, and the chosen tab stays chosen while adding pieces. Tapping a tab scrolls the strip back to its start.
- `cat` on `PieceDef` (`src/core/pieces.ts`), with `CATEGORIES` (id, name, glyph, in tab order) and `catOf(def)`. `cat` is optional: a piece without one falls back to Trains or Coaster by `line` for station and rail pieces, and to Toys otherwise.
- Lifts are the marble-track pieces whose exit is higher than their entry, measured from `pieceGeom(id).exit.y`: Air lift 8.0, Twister 7.6, Gondola 4.9, Ferris wheel and Hamster wheel 4.6, Rocket 3.7, Jack-in-the-box 2.9, Trebuchet 1.2. Twister and Hamster wheel were not in the planned list but gain height, so they are Lifts. Bullfrog, Volcano and Trampoline lose height, so they are Toys. `test/menu.test.ts` holds this rule: a new piece that gains height must be under Lifts, and one that does not must not be.
- Lines: while a railway or coaster is unfinished, its tab is chosen and the other five are locked (gray, a padlock in place of the drawing); tapping one shakes it and says "Finish the train first." or "Finish the coaster first." The line's starting station is not shown on its own line (as before). When the line ends, the tab open before it started comes back (in practice that is the line's own tab, since its station is added from there).
- Off a line, the Trains and Coaster tabs show everything: the station is tappable, and the line pieces are dimmed and tagged "station first", with "Start with a station." or "Start with a coaster station." when tapped. This reuses `run.check`, which answers `unknown` for a rail piece off a line; main.ts maps that case to the tag and sentence. No rule in run.ts changed.
- Swap and Add after: cards are the allowed choices in the chosen tab. It opens on the chosen piece's own tab if that has choices, else the first that does; tabs with none are dimmed and say "None of these fit there." when tapped. Once a tab's verdicts are all in, it shows a count of the choices that fit, in place of its drawing. The tab row turns amber with the strip. Back returns to the tab open before.
- Layout: `--cards` (the strip, 112px), `--tabs` (66px) and `--strip` (both, 178px; 98, 56 and 154 under 640px wide). Everything that stayed clear of the strip with `--strip` (launch bar, edit bar, paint pots) now clears the tabs too, and so does the 3D view, which centers itself above `--strip` (view.ts parses it, so it must stay a plain number). A phone-width row scrolls sideways and keeps the chosen tab in sight.
- Code: `src/pieceMenu.ts` (`PieceMenu`: builds the tabs and cards, chooses and locks tabs, says which cards show); main.ts keeps the card verdicts and tags. index.html has one new element, `#tabs`.

## Giving a new piece a category

Add `cat: 'track' | 'thrills' | 'lifts' | 'toys' | 'trains' | 'coaster'` to its entry in `PIECES`. Lifts if its exit is higher than its entry, Toys for other machines, Thrills for track with drops, loops, spirals or rough going, Track for plain track. Left out, it lands in Toys (or its line's tab) and still shows.

## Checked

- `npx tsc --noEmit`; `npx vitest run test/menu.test.ts test/rules.test.ts test/edit.test.ts` (39 tests). The full suite was not run locally; GitHub runs it on push.
- A Playwright script against the dev server (touch emulation): iPad portrait 768x1024, landscape 1024x768, and a phone 390x844. 59 checks passed: each tab shows exactly its cards (10, 11, 8, 15, 8, 9); nothing overlaps the tabs; tabs at least 44px high (54 on iPad, 46 on the phone); the row fits without scrolling on both iPad orientations; adding twice from one tab keeps the tab; train and coaster lines lock and unlock, locked taps give the sentences; "station first" tags and sentences; Swap and Add after open on the right tab, dim empty tabs, show counts, and add a piece; after Finish every card in every tab says "done", and a refused tap shakes and gives "The run is finished."
- Screenshots looked at: tabs-track, tabs-toys, train-locked, coaster-locked, swap, landscape, and the phone.

## Not checked

- A real iPad (Safari): only Chrome with touch emulation. `:has()` is used for the counts (Safari 15.4 and later).
- Safe-area insets on a device with a home bar.
- Loading a save that ends mid-line (the tab before the line would then be whatever was open; **(speculation)** harmless).
