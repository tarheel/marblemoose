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
| `cat` | all | gallops in, sits, pushes a piece over while looking at the player, bats marbles, licks a paw, walks off tail up |
| `robot` | all | rolls in on treads, scans the run, lifts pieces out and lays them in a neat row |

## Where things are

- `src/core/creatures/creature.ts`: the base. A creature is a **script** (a generator that yields once a physics step), with
  shared beats: `walk`, `approach`, `smash`, `sweep`, `grab`/`move`/`drop`, `munch`, `slurp`/`burp`, `leave`. It says where its
  feet and hands are; those are moving solid balls marbles bounce off. `kinds.ts`: the eight builds and scripts (tune here).
  `nav.ts`: finds ways round the track on a 2-unit grid (start and finish never crossed). `index.ts`: names, icons, scenes.
- `src/core/disasters.ts`: `CreatureAttack` wraps one as a `Disaster`. `Disaster.held` (piece to `Held`) is how anything carries
  a piece: set it before breaking the piece, move it, then give it `v` to let it go. `quiet` keeps Marblebot silent.
- `src/creatures/`: drawing. `puppets.ts` (`sculpted.ts` is what they share) poses each skeleton so its hands and feet are where the core says (`pose.ts` has the
  joint math); `jelly.ts` and `robot.ts` are built in code; `view.ts` does dust, footprints, the roar's ring, trees; `model.ts` and
  `looks.ts` load bodies and make hide, fur, ice and eyes. Fur is thin shells: none at Simple, 7 at Nice, 12 at Best.
- The cat: `src/creatures/cat.ts` (pose, face, `COATS`), `coat.ts` (combed fur: shells whose hairs lean along a baked lie,
  read from one small block of noise), `tools/creatures/cat.py` (body, and `COATS`: a list of markings each). The seed picks the
  look (`Creature.luck`): four coats, each only a colors file for the same body (`cat-<coat>.bin`), or a stuffed tiger with its own
  body on the same bones. Each coat has its own build and face (`shape` in `COATS`: size, legs, trunk, head, ears, belly, a swinging pouch, eyes, muzzle, nose, cheeks, jaw), worked out from the
  shared body when it loads (`src/creatures/shape.ts`), so builds cost no download. To add a coat: an entry in both `COATS`, then `bake.py cat`. To pose it alone:
  `tools/creatures/preview.cjs` (see its second example). A coat's name must stay the same in both places.
- The four real coats' faces are photographs (`photo` in `COATS`, `public/creatures/cat-<coat>-face.webp`), laid out by
  `tools/creatures/chart.py` from a recipe (its keys are listed at its top) and drawn over the painted coat by `pelt()` in `coat.ts`.
  The repository is public: only the cut-out face is in the file, everything outside it is blurred fur color, and the photos and
  recipes stay out. The eyes are the photo's own, on a slight bulge (`gaze()`); a blink draws the photo's skin down (`Pelt.shut`).
  Slanted or low lids look angry: keep `tilt` near 0. Long fur is `src/creatures/locks.ts` (`locks`: length, `brush`: the tail's
  share of it, `even`: how plain a black coat's strands are); `smile` in `shape` lifts the corners of the mouth.
- `public/creatures/*.bin`: bodies sculpted by `tools/creatures` (`python3 tools/creatures/bake.py [name]`; needs numpy,
  scikit-image, fast-simplification). Fetched when the disasters' list opens; the attack runs on if one fails to load.
- Sounds: `Sound.creature` in `src/audio.ts`; recordings named `cr-` in `tools/sfx/build.py` (all CC0, build.py cr-).

## Play test, 2026-12-25 (owner)

- They come from the horizon and go back to it (`fromAfar`, `comeIn`, `goAway`), running far off and walking near the run. Only
  the serpent and the crater beast use the ground. `Creature.faint` draws them smaller while far off, so none pops in or out.
- Nothing passes through track. `parts()` gives a body as balls; `touch()` knocks over any piece (or post) they meet, that very
  step, shoved the way that part was going. `gentle` is the piece a head or hand is busy with. `goFor` moves on to another piece
  if the body knocked the first one over on the way. The test fails if a body is ever inside whole track.
- Running gait: `Build.bound` (stride), `beat` (when each foot lands), `top` (speed); `gallop` and `phase` tell the drawing.
- The rival robot was invisible when a new version of the game went live while a page was open: its code was a separate file with
  a name of that version, gone by then. It and the jellyfish are now part of the game's main file. Do not `import()` a puppet.
- Sounds: `mix` in `tools/sfx/build.py` lays recordings over each other (`cr-far-*` on the horizon, `cr-step`, `cr-tread`, `cr-growl`).

## Good to know

- Everything random in core comes from the disaster's seed, so See replay shows the same attack.
- `Nav.from` must keep its costs in 64 bits: rounded to 32, some maps sent it round in circles for ten seconds.
- An attack takes 16 to 38 seconds; no new move starts after `ENOUGH` seconds. The test allows 40.
- Pictures: `tools/dev/shots/disaster_shot.cjs` with `"settle":2500,"useShot":true`; bodies alone: `tools/creatures/preview.cjs`.
