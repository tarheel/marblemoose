# Giant creatures (disasters)

Owner's decisions (2026-12-22, doc https://claude.ai/artifact/NciJeV6X7VwSpAPvemacEN): a monster for each scene, a giant
house cat everywhere and a rival robot everywhere, each its own disaster. An attack is a warning, an arrival, a roar, a few
moves on the run starting with the tapped piece, and an exit. No steering, no slow motion, no banner, and Marblebot says
nothing. Original designs only (not a copy of any famous monster). Pieces stay whole. The finish never breaks.

| Id | Scene | What it does |
|---|---|---|
| `mossback` | Meadow | a giant of boulders and moss: pounds with both fists, bites a piece and tosses it over its shoulder, sweeps or stamps |
| `icecrab` | Snow | scuttles sideways, snips posts through, flings what it catches |
| `serpent` | Desert | runs in under the sand, rears up, leaps through the run twice, bites a piece off and flings it |
| `crater` | Moon | opens a crater beside the run; six arms whip and wave pieces about; breathes marbles in and burps them out |
| `jelly` | Jupiter | floats over: shocks pieces, lifts one off, draws marbles up under its bell |
| `gummy` | Candy | bounces in, belly flops, slurps marbles you can see inside it, burps them out |
| `cat` | all | walks in, sits, pushes a piece over while looking at the player, bats marbles, licks a paw, walks off tail up |
| `robot` | all | rolls in on treads, scans the run, lifts pieces out and lays them in a neat row |

## Where things are

- `src/core/creatures/creature.ts`: the base. A creature is a **script** (a generator that yields once a physics step), with
  shared beats: `walk`, `approach`, `smash`, `sweep`, `grab`/`move`/`drop`, `munch`, `slurp`/`burp`, `leave`. It says where its
  feet and hands are; those are moving solid balls marbles bounce off. `kinds.ts`: the eight builds and scripts (tune here).
  `nav.ts`: finds ways round the track on a 2-unit grid (start and finish never crossed). `index.ts`: names, icons, scenes.
- `src/core/disasters.ts`: `CreatureAttack` wraps one as a `Disaster`. `Disaster.held` (piece to `Held`) is how anything carries
  a piece: set it before breaking the piece, move it, then give it `v` to let it go. `quiet` keeps Marblebot silent.
- `src/creatures/`: drawing. `puppets.ts` poses each skeleton so its hands and feet are where the core says (`pose.ts` has the
  joint math); `jelly.ts` and `robot.ts` are built in code; `view.ts` does dust, footprints, the roar's ring, trees; `model.ts` and
  `looks.ts` load bodies and make hide, fur, ice and eyes. Fur is thin shells: none at Simple, 7 at Nice, 12 at Best.
- `public/creatures/*.bin`: bodies sculpted by `tools/creatures` (`python3 tools/creatures/bake.py [name]`; needs numpy,
  scikit-image, fast-simplification). Fetched when the disasters' list opens; the attack runs on if one fails to load.
- Sounds: `Sound.creature` in `src/audio.ts`; recordings named `cr-` in `tools/sfx/build.py` (all CC0, build.py cr-).

## Good to know

- Everything random in core comes from the disaster's seed, so See replay shows the same attack.
- `Nav.from` must keep its costs in 64 bits: rounded to 32, some maps sent it round in circles for ten seconds.
- An attack takes 16 to 35 seconds; no new move starts after `ENOUGH` seconds. The test allows 40.
- Pictures: `tools/dev/shots/disaster_shot.cjs` with `"settle":2500,"useShot":true`; bodies alone: `tools/creatures/preview.cjs`.
