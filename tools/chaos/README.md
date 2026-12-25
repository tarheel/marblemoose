# Chaos runs: hunting bugs with random play

The owner asked (2026-12-18) for a much bigger, randomized test that tries wild combinations and sequences of building,
editing, terrains, scenery and disasters, to find bugs and poor experiences he would otherwise find by play testing.
It is run by hand a few times, never in `npm test` or on GitHub. Two parts:

## 1. Headless physics chaos (`physics.chaos.ts`)

Random runs on random terrains (the five maps, sometimes a rolled layout), built the way a child might: mostly adding a
piece that fits, sometimes deleting, swapping or inserting in the middle, undoing, painting. Each finished run is raced
with 1 to 10 marbles; half the time a piece is added on the end while marbles roll; then a random disaster strikes
part-way through a race, the track is rebuilt and raced again.

    npm run chaos                                    # 40 runs, seeds from the clock; about 4 minutes on 4 cores
    CHAOS_SEED=5000 CHAOS_RUNS=60 npm run chaos      # a chosen batch
    CHAOS_SEED=5011 CHAOS_RUNS=1 npm run chaos       # replay one

Checks: every edit gives the same run as building those pieces from scratch; "check said yes" matches what adding
does; undo gives back what was there; races finish with every marble home, none falling off, no NaN, nothing faster
than 80; no exceptions from the physics or a disaster; after Rebuild a race is clean again; dead ends (a run without a
finish where nothing at all can be added) with what each piece was told.

Output: a line per seed in `/tmp/chaos/physics.txt`, the details (pieces, terrain, the last steps, race results) in
`/tmp/chaos/physics-<seed>.json`. To see why a dead end is one:
`SEEDS=5011,5012 npx vitest run --config tools/chaos/vitest.config.ts why --silent=false`.

To replay given runs (for example Watch-mode runs that lost marbles) and see where each lost or stuck marble left the
track, with its speed and path: `REPLAY=/path/runs.json REPEAT=6 npx vitest run --config tools/chaos/vitest.config.ts
replay --silent=false` (format at the top of `replay.chaos.ts`; output `/tmp/chaos/replay.txt` and `replay-<i>.json`).

## 2. Browser monkey (`monkey.cjs`)

Plays the real game in headless Chromium, tapping like a child: tabs and piece cards (including greyed ones), Delete,
Undo, Clear, tapping pieces in the 3D view and using the edit bar (Delete, Swap, Add after, Paint, Done), GO, more or
fewer marbles, Pause, Reset, Follow, Ride, every disaster, Rebuild, Settings (terrain, new layout, scenery, graphics,
sound, music), Saves, paint pots, camera drags and zooms, and reloading the page. The game's clock is driven by hand
(50 ms a frame, drawn every fourth frame), so races run faster than real time even with software rendering.

    npx vite --port 5199 &        # the dev server: window.marblemoose only exists in dev
    npm run monkey -- --seed 7 --steps 300 --out /tmp/chaos        # about 5 to 9 minutes
    npm run monkey -- --seed 7 --steps 300 --w 820 --h 1180        # iPad held upright

Checks after every step: errors in the console or the page, failed requests; marbles with no position or very fast;
the saved run matching the run on screen, and a reload giving it back; the run matching a fresh build of its pieces;
dead ends; a finished run's race making no progress for a minute of game time (no disaster about); marbles off the
track; buttons a finger cannot reach (covered or off the screen) or smaller than 36 points; very slow frames or taps.

Output: `<out>/report-<seed>.json` with every finding, the last dozen steps before it, counts, and the whole trail of
steps. The same seed takes the same steps while the game behaves the same, so a finding can be replayed.

## 3. Every disaster

    npx vitest run --config tools/chaos/vitest.config.ts unfinished --silent=false   # all of them on short unfinished runs (CHAOS_SEED, CHAOS_RUNS)
    node tools/chaos/disasters.cjs --skin moon                                       # in the browser: end card, See replay, Rebuild, a race after
    node tools/chaos/disasters.cjs --skin moon --only ufo --again 10                 # the same one ten times: what the page holds after each
    node tools/chaos/disasters.cjs --skin meadow --line rail --twice                 # on a railway (or --line coaster), twice in a row, then Undo
    node tools/chaos/breaks.cjs --seed 1 --line rail                                 # Rebuild, Undo, replay, or another disaster in the first second of a break
    CHAOS_SEED=1 CHAOS_RUNS=40 npx vitest run --config tools/chaos/vitest.config.ts lines --silent=false   # railways and coasters broken part-way, mended, raced
    CHAPTER=5,6 RACES=30 npx vitest run --config tools/chaos/vitest.config.ts levels --silent=false        # each challenge level's solution, raced many times

## 4. Long sessions and lost marbles

    node tools/chaos/leaks.cjs --only edit,race                                      # does what the page holds keep growing?
    CHAOS_SKIN=moon npx vitest run --config tools/chaos/vitest.config.ts removed     # marbles the game itself would take off before they get home

## Adding checks

Both are plain scripts meant to grow: a new kind of action is one entry in `ACTIONS` (monkey) or one branch in the build
loop (physics); a new check goes in `check()` (monkey) or `find()` calls (physics). Keep findings specific enough to act
on: the pieces, the terrain, the step, and what the child would have seen.
