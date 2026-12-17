# Working in parallel

Several Claude sessions and agents now work on this repo at once (owner's request, 2026-12-16: rapid progress, no long idle stretches). Sessions cannot message each other. The repo is the only channel: these files, branches, and commit messages. Read docs/HANDOFF.md first for how the owner wants work done; this file only covers how streams stay out of each other's way.

## Streams

| Stream | Branch prefix | Notes file | What it owns |
|---|---|---|---|
| Main session (pieces, racing, trains, delete/swap, leftovers, terrain) | `main` or `stream/<topic>` | docs/HANDOFF.md, docs/COASTER.md | `src/core/pieces.ts`, `machines.ts`, `run.ts`, `sim.ts`, `sweep.ts` |
| Disasters | `stream/disasters` | docs/handoffs/DISASTERS.md | new files `src/core/disasters.ts`, `src/disasters3d.ts`; a section in the settings panel; small hooks elsewhere |
| Server and gallery | its own repo for the server; `stream/gallery` here for the client | docs/handoffs/SERVER.md | everything in the server repo; new files `src/cloud.ts`, `src/gallery.ts` here |

If a stream needs a change in a file another stream owns, keep it small and additive (a hook, an event, an exported helper), and say so in the commit message.

## Branches, tests, merging

- Work on your stream's branch. Push often: GitHub tests every branch (the workflow "Test, build and deploy" runs on every push; only `main` deploys). Use that instead of running the 9-minute suite locally when you can: `gh run watch` shows the result.
- The owner's standing go-ahead: merge to `main` whenever the tests pass, without asking. To merge: `git fetch origin main`, rebase your branch onto `origin/main`, push the branch, wait for its tests to pass on GitHub, then push it to `main` (fast-forward). If `main` moved meanwhile, repeat. Never force-push `main`.
- After a rebase, rerun the tests even if nothing conflicted. Adding a piece changes which layouts the random-run tests build, and a rule change can change which pieces fit, so another stream's merge can break yours without touching your files.
- Keep the suite fast. It is near 9 minutes; the local command limit is 10. Add few, well-chosen cases. Wide checks (hundreds of races) stay out of the suite: see tools/dev/README.md.

## Where conflicts come from

- Lists that everyone appends to: `PIECES` in `src/core/pieces.ts`, the `buildMachine` switch and `MachineEvent` types in `src/core/machines.ts`, event wiring in `src/main.ts`, the Pieces table in README.md. Add your entry next to related ones, change no neighboring lines, and do not reformat.
- Notes: write progress in your own notes file, not in docs/HANDOFF.md. The main session folds decisions the owner makes into HANDOFF.md.
- `package.json` and the lockfile: say in the commit message when you add a dependency.

## Status

One line per stream, newest first. Update it in the same commit as each merge to `main`.

- 2026-12-16 main: coaster finished (ride, looks, sounds, polish); settings and music; MIDI song import; branch testing on. Next: racing pieces, train hills, delete/swap, new pieces.
- 2026-12-16 disasters: not started. Handoff written.
- 2026-12-16 server: not started. Handoff written. Waiting on the owner for a Google Cloud project and a repo.
