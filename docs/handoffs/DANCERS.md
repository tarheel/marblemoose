# Rare dancing creatures

Owner's request, 2026-12-20: each scene has one rare creature, far rarer than the passers-by (about one appearance per
30 minutes of play), that now and then does a dance move, and that stops, looks at the camera and waves or holds up a
hand-lettered sign when you zoom in on it.

| Scene | Creature (id) |
|---|---|
| Meadow | Bigfoot (`bigfoot`) |
| Snow | Yeti (`yeti`) |
| Moon | Little green man (`greenalien`) |
| Jupiter | Jovian (`jovian`): banded like Jupiter, one big eye with the red spot as its iris |
| Desert | Chupacabra (`chupacabra`) |
| Candy | Gingerbread man (`gingerbread`) |

Owner, 2026-12-20: the common yeti (Snow) and gingerbread men (Candy) no longer walk by, so the rare ones feel
special (species lines removed from `PASSERS` in src/core/wander.ts; their rigs are left in place, unused).

## Files

- `src/core/dances.ts`: one skeleton for every creature, poses as flat channel lists (lengths in leg lengths, so a
  move is written once), the six moves (floss, running man, the Elaine, the Carlton, prisiadka, Thriller), the wave,
  holding a sign, and the walk. Conventions are in the file's header comment.
- `src/core/rare.ts`: `RARE` (creature per skin), `RARITY` (all timings), `RareClock` (seconds of play until the next,
  kept in localStorage `marblemoose.rare`), `Rare` (its own `Wander` with `auto = false`, so it keeps clear of the run
  like a passer-by; walk, dance, greet, leave).
- `src/core/signs.ts`: the sign phrases and `pickSign` (own list about 1 time in 4, BIGFOOT IS REAL weighted,
  skips the last 15 shown, kept in `marblemoose.rare.signs`). The list is Louis's approved one (2026-12-21). Physics
  equations keep textbook case, so the sign drawing never uppercases; long signs shrink and wrap between the hands.
- `src/dancer3d.ts`: the six models (jointed, smooth shaded, vertex colored, original), the solver (`solve`: arms
  forward, legs by two-bone reach so feet land where the move says, on slopes too), hand shapes, the cardboard sign.
- `src/rare3d.ts`: view glue: how tall it looks on screen (dances only where seen, greets when it is over 22% of the
  screen's height), builds the model when the skin changes, `?rare` / `?rare=<move>` brings it at once.
- Hooks: `src/core/wander.ts` (`auto`, `bring`, `halt`, `lookAt`, `release`, a `species` override in `setLand`);
  `src/view.ts` (`rare` beside each `life` call); `src/main.ts` (Settings, `?debug`: "Bring the dancer", each press
  the next move).
- Dev page: `tools/dev/dance/` (`/marblemoose/tools/dev/dance/?c=bigfoot&d=floss&cam=three`; `c=all` for a line-up;
  `d=wave|sign|walk|stand`; `b=<beat>` holds a beat; `window.at(beat)` for screenshots).
- Tests: `test/rare.test.ts`.

## Behavior

- Due after 20 to 40 minutes of play (view time, so not while the page is hidden). If no path fits it tries again in 8 s.
- Walks about 150 s. Dances once, or twice (half the time): first after 6 to 16 s of walking, then 18 to 35 s later,
  only while at least 5% of the screen tall. It stops, turns to face the camera, then dances one go of a random move.
- Zoomed in on (22% of the screen's height or more) while not dancing: stops, faces the camera and holds up a sign
  (60%) or waves, once per appearance. While walking close by it glances at the camera.
- Cost while out: one figure, about 20 to 45 thousand triangles and 25 to 45 draw calls; nothing when away.
