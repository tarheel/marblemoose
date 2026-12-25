# marblemoose

A 3D marble run builder for the browser. Pick a piece from the strip and it snaps onto the end of the run. Tap a built piece to delete it, swap it, or add a piece after it. Press GO, choose the marbles and press Start to drop them, and switch between Earth, Moon, and Jupiter gravity.

Status: early. Tested a little on an iPad.

Working notes, what has and has not been checked, and the plan for trains are in [docs/HANDOFF.md](docs/HANDOFF.md).

## Run

```sh
npm install
npm run dev      # local server with reload
npm test         # physics certification and rule tests (about eight minutes on two cores)
npm run build    # typecheck and production build into dist/
npm run levels   # after adding a song from a MIDI file: sets its loudness (see Settings and music)
```

Pushing to `main` runs the tests, builds, and deploys to GitHub Pages. The repo's Pages source must be set to "GitHub Actions" (Settings, Pages) for that to work.

## How building works

Two promises, kept by different parts of the code:

- **Every piece just works.** A piece never needs its angle or position tuned. The track generator banks and covers each stretch for the speed a marble will have there, and `test/pieces.test.ts` proves it: every piece, after every kind of lead-in (slow start, fast chutes, lift, spiral, Ferris wheel, toilet, drum set), under all three gravities, must account for every marble. So must 30 random runs built only from allowed moves (which may include whole coaster lines).
- **Connecting takes thought.** A piece can only go on if the rules in `src/core/run.ts` allow it. The strip dims what does not fit and says why.
- **The piece menu has two steps.** Six tabs over the strip (Track, Thrills, Lifts, Toys, Trains, Coaster) each show one group of cards; the chosen tab stays chosen while adding. Lifts are the pieces that leave higher than they came in. While a railway or coaster is unfinished its tab is chosen and the others are locked ("Finish the train first."). Off a line, the Trains and Coaster tabs show their whole set, the line pieces dimmed and tagged "station first". In Replace and Insert, tabs with no choices are dimmed and the others count the choices that fit. Each piece's tab is its `cat` in `src/core/pieces.ts`. A first tab, **Suggestions**, shows up to five pieces that fit now, the Finish first once it fits and from varied kinds (`ideaPieces` in `src/core/assist.ts`); grayed out on a line, in Replace or Insert, in a challenge level and on a finished run. Tabs never disappear: one with nothing to offer is grayed out, and a tap on it says why. On a finished run a tapped piece goes in just before the Finish, which moves along.

| Rule | Tag on the piece | What the player does about it |
|---|---|---|
| Height: a new run starts 18 up (older saves and challenge levels 10; tap the Start, then Higher or Lower, to move it between 6 and 40), every piece uses some, and nothing may dip to the ground (on shaped land: clear the highest ground under the piece by 0.3) | too low | Add an air lift (+8) |
| On shaped land, the ground under a piece rises more than 0.5 above the ground where it starts, and the piece would not clear it | hill | Turn, or lift over it |
| Room: a piece may not pass through anything already built; crossing over needs 1.5 of clearance | no room | Turn, or build elsewhere |
| A finish tub ends the run, and it needs about 2.2 of height under it | done / too low | Delete, or lift first |
| Speed: a loop or a corkscrew only works if marbles arrive fast enough. One chute is not enough; two are, or a big drop | too slow | Add a chute or a big drop first |

## Changing a piece in the middle

Tap a piece to choose it. It gets a glowing outline (`src/outline.ts`). Only a short press that hardly moves chooses; a drag turns the camera as before. A small bar in GO's place says what a tap will do, and three buttons stand on the piece itself (`src/pieceHandles.ts`):

- **Tap a piece on the strip** and it takes the chosen piece's place, in that piece's paint. Each is tagged before it is tapped: no tag means it fits; "too low" means it does not fit there itself; "loop too slow" means it fits, but a later piece (here, a loop) would not. The new piece stays chosen, so others can be tried.
- **+** at either end chooses the place there: the next piece tapped goes in (in the chosen pot's paint), and the + after it is chosen, so several can go in one after another. A second tap on the + goes back to swapping. The Finish has one in front only.
- **Remove**, under the piece, takes it out, and everything after it moves up to join the piece before. The Finish can be removed too.
- **A paint pot** paints it.
- **Done**, a second tap on the piece, or a tap on empty ground, lets go of it.

Everything after the change is laid again by the same rules as adding. If a later piece no longer fits, nothing changes: the hint names it ("The loop after it would be too slow.") and its outline blinks red.

Rules, kept few:

| Piece | Remove | Swap | At a + |
|---|---|---|---|
| Start | no | no (Higher and Lower move it) | after it; chosen from the outset |
| Ordinary piece, Finish | yes | for any ordinary piece or the Finish | ordinary pieces |
| Station (either end of a railway or coaster) | the whole line goes, after "Remove the whole railway?" (or coaster) | no; the + after it is chosen from the outset | that line's pieces inside the line, ordinary pieces outside it |
| Rail or coaster piece | yes | for another piece of the same line | that line's pieces |

Deleting the Finish leaves the run unfinished. With nothing chosen, a piece tapped on a finished run goes in before the Finish; a station card chooses the Finish, so its Remove is right there. **Undo** goes back one step for any change: adding, deleting, swapping, painting, Clear, opening a save (up to 50 steps, not saved).

Marbles: a change in the middle during a race sends every marble back to the start (as Stop does), and the mechanisms start afresh, because everything after the change has moved. Adding to or deleting from the end keeps marbles and mechanisms going, as before. Saves are unchanged: a run is its list of pieces and colors, and paint stays with its piece. (Pieces left on the automatic rainbow take their color from their place in the run, so their color changes when they move up.)

The logic is in `Run` (`src/core/run.ts`): `edit`, `removeAt`, `replaceAt`, `insertAfter`, which return a new run or the first piece that no longer fits and why; `deleteSpan`, `swapChoices`, `insertChoices` for the rules above. The run they are called on never changes. `test/edit.test.ts` covers them, and races edited runs.

Checking every candidate for the swap strip means laying the rest of the run again for each one. In headless Chrome on the build machine that took up to about 0.4 s for 35 candidates in front of a full coaster line, and 1 to 25 ms for ordinary runs. The strip works it out in slices of at most 12 ms, so the page never stalls; a tag shows "…" until its answer is in, and tapping such a piece just tries it.

## Terrain

The run is built on a map, chosen in Settings under Terrain: **Flat** (the ground at height 0 everywhere; every older save is a Flat run), **Rolling hills** (soft hills up to 5 above the start and hollows down to 6 below it, with ponds in the deepest hollows), **Canyon** (a plateau with a canyon about 19 deep across the way ahead, a river on its floor), **Island** (the start on an island 10 above the sea, two islets offshore) or **Mountain** (the start on the summit, snow round it; the ground falls on every side, with ridges and gullies, to a valley about 46 below with a lake). The first Mountain (the start on a ledge on its side, the summit behind it; map id `mountain`) is no longer offered, but runs saved or shared on it still load on their own ground; while one is showing, no terrain button is pressed. A run always starts in the same place, 10 above a level pad round the start (level within 10, the shapes in full from about 26). Each terrain opens on one checked layout; the "Redraw the map" button, in a row of its own under the terrain buttons, keeps the terrain and makes another layout of it. Choosing a map or redrawing it with more than the start piece built asks first in a dialog (Cancel or "New run"), then starts a new run on that land. The map and its seed are saved with the run (`map: { id, seed }`; missing means Flat).

- Heights are generated once from the seed onto a grid (2 units a cell, reaching 180 from the start; beyond it the ground is level forever) by `src/core/terrain.ts`, with its own small seeded noise. The rules (`terrain.height`), the physics (a Rapier heightfield) and the drawing (`src/terrain3d.ts`) cut each grid cell into the same two triangles, so they agree exactly (tested by casting rays at the collider).
- Generation is frozen: `test/terrain.test.ts` pins a checksum of each map's default land. Changing a map's shape means a new map id.
- Height rule: a piece's lowest point must clear the highest ground (or water) under any of its track and the room it takes up by 0.3 (cautious on slopes). Lifts stand on the ground and only need to clear it, so an air lift or Twister always fits however low the run has come. The tag says "hill" when that ground is a rise in front of the piece, "too low" otherwise.
- Water: each map has one water level (on Rolling hills, ponds 4.2 below the start, at most 1.8 deep), drawn as one see-through sheet in the scenery skin's water color, with sand at its edge. Track, mechanisms and stations may stand over water on legs that reach the bed; only the finish needs dry land ("The finish needs dry land."). A marble that lands in water floats (a lift and drag force below the water line, in `sim.ts`), drifts on a slow current, splashes, and is out of the race as one on the ground is.
- Supports, piers, lattices and legs reach down to the ground under them. The camera stays 0.6 above the ground and swings round when a hill hides the marble it follows. A marble that falls off lands on the real ground, rolls downhill and is out of the race.
- Snow is drawn from 12 above the start unless a map sets its own snow line (`Terrain.snow`; the Mountain's is 8 below the start). No trees, flowers or hay stand on a map's own snow.
- Tunnels (plain track): track that would run into a hill goes through it. With less than 1.5 of ground over the track the ground is cut open (a cutting, sloped sides); deeper, it is a tunnel, with a toy portal set into a rock face at each end (a cream arch and a ring in the piece's paint), a lining with ribs, a strip of small lights and daylight at each end, the tunnel's track showing faintly through the hill and its marbles as bright dots, and a dotted line on the ground above. Never near the start, below water near water, or more than 40 deep; machines, lifts and the finish stay above ground. A piece may go into the ground only if plain track can come out again from its end (within 60 along the track): a hill with no way out beyond it is refused as before, so the gentle maps (Rolling hills, Island) get cuttings but seldom or never a tunnel. The Ride button rides through a tunnel too. Nothing new is saved. Railway and coaster lines go through hills too (their own bigger portals and linings; stations, a line's far end and the coaster's loop stay above ground; the line's own pieces must be able to come out again), with the trains and coaster cars showing faintly through the hill and the coaster's ride view going through. Disasters: the sky and the surface (meteor, lightning, tornado, wildfire, hail, candy, lava bombs, beavers) do not reach track wholly in a tunnel; the earthquake's crack, the flood and the tsunami do. There is no random run builder for players; the land panel's dice lay the run by these rules. Design and progress notes: [docs/handoffs/TUNNELS.md](docs/handoffs/TUNNELS.md).

## Scenery

A look for the world, chosen in Settings under Scenery: **Meadow** (the usual look: round and pointed trees, bushes, flowers, rocks, hay bales, a few fences), **Desert** (tall and round cacti, red rock stacks, dry bushes, old logs, sandy ground, a warm sky), **Snow** (snowy pines, bare trees, snowmen, ice rocks, drifts, white ground), **Moon** (gray ground, craters, boulders, a lander and antennas, a black sky with stars) and **Candy** (lollipops, gumdrops, candy canes, cotton candy trees, peppermints, pastel ground and sky). It is drawing only: no physics, never in the way of building. The choice is kept on the device with the other settings, not with the run, and changes the look at once without touching the run.

- Each skin is a palette (sky, fog, lights, the flat ground, and the shaped ground's grass, rock, sand, snow and water colors) and a few kinds of low-poly prop (`src/core/scenery.ts`, no rendering). Meadow's palette is the game's look before skins.
- Props are scattered once per skin and land, from the skin, the map and its seed, so the same land always looks the same: thick near the start, sparse far out, none within 10 of the start, none in water or on slopes too steep for them, each sitting on the ground (things that lie flat, like craters and fences, tilt with it).
- Props near anything built are hidden: within a margin of the track and the supports under it, of mechanisms and the finish (their room), and of railways and coasters (wider round stations). So is anything tall enough to stand between the usual camera (looking down at about 34 degrees) and the run close by. Only this is worked out again when the run changes.
- Each skin has its own sky (`src/sky3d.ts`): a gradient dome whose horizon is the fog's color, with the sun drawn in the direction the light comes from. Meadow has drifting clouds and now and then a flock of birds; Desert a big low sun, thin clouds and a circling vulture; Snow an overcast sky, a pale sun and snow falling round the camera; Moon the stars, a blue-and-white home planet, shooting meteors and now and then a saucer gliding past; Candy cotton-candy clouds and a rainbow. The camera always looks down a little, so the sky shows when it is tilted low.
- Passers-by wander through the scenery and never touch the run (drawing only): deer, rabbits and butterflies on Meadow; tumbleweeds, a lizard and a tortoise on Desert; a friendly yeti that waves at the run and sliding penguins on Snow; little aliens and a rover on the Moon; a gummy snake and gingerbread walkers on Candy; and wherever the water is deep, sharks' fins circling (they may circle a floating marble, at a distance) and a fish jumping now and then. A few at a time; their paths keep out of the room round anything built, and when a piece is built across one, the walker turns back or fades away (`src/core/wander.ts`, `src/life3d.ts`).
- At Nice and Best, Meadow becomes realistic once its pictures have arrived (about 0.9 MB, 1.0 MB at Best, fetched after the game is playable): a photographed sky that also lights the scene, photo-textured ground and realistic trees, bushes, flowers, rocks, bales and fences (`src/real/meadow.ts`, `src/real3d.ts`, `src/plants3d.ts`; CC0 sources in docs/handoffs/SCENERY.md). Simple and the other skins are unchanged.
- Drawn as one instanced mesh per kind (`src/scenery3d.ts`): at most 320 props and 7 draw calls a skin, about 28,000 to 45,000 triangles with the demo run built; only the taller kinds cast shadows. Notes and counts: [docs/handoffs/SCENERY.md](docs/handoffs/SCENERY.md).

## Settings and music

The gear button (top left, at the end of the top bar) opens Settings; Done or a tap outside closes it. It holds the Sound switch (it used to be a button on the main screen), a sound-effects volume, the music choice and a music volume. Settings are kept on the device under their own key (`marblemoose.settings`), apart from the saved runs.

Graphics (for a grown-up): **Auto** (the default), **Simple**, **Nice** or **Best**. Simple is the plain look and the fastest. Nice adds a soft surrounding light, shine on round and metal parts, and softer shadows. Best is Nice drawn at the screen's full sharpness. Auto starts on Nice and, if the first seconds of a race draw under 45 frames a second, goes to Simple for the rest of the visit. With `?debug` in the address, **Show frame rate** puts a small readout under the top buttons (frames a second, the slowest recent frame, draw calls, triangles). **Test scenes** plays three fixed races for 20 seconds each and shows a result screen to screenshot or copy; the player's own run comes back afterward. How to read it: [docs/handoffs/LOOKS.md](docs/handoffs/LOOKS.md).

Music plays all the time, quietly under the sound effects, once a first tap has woken the sound. Four original tunes, then any songs made from MIDI files (below), then Off; choosing one starts it at once so it can be tried. A new player gets Meadow.

| Tune | Feel | Key | Beats a minute | One time round |
|---|---|---|---|---|
| Meadow | calm and warm: flute, soft pad, bass, a bell at phrase ends | F major | 76 | about 51 s |
| Bounce | cheerful: plucked tune, off-beat chords, hopping bass, light tick | G major | 112 | about 34 s |
| Starlight | spacey: bell arpeggios, pad, a few long flute notes | D major | 72 | about 53 s |
| Parade | a toy march: pipe tune, oom-pah, glockenspiel, snare-like tick | C major | 104 | about 37 s |

Under "New styles" are songs in many styles made with the studio engine (`src/studio/`): bossa nova, 80s synth pop, lo-fi, G-funk, acid jazz funk, yacht rock, psychedelic, 90s guitar rock, and Grieg's "In the Hall of the Mountain King" for orchestra. Guitars, brass, saxes, orchestra, pianos, organ, choir and basses are recorded instruments (small MP3s in `public/samples/`, from a CC BY-SA soundfont, fetched only for songs that use them); synths and drum kits are synthesized. Everything is mixed like a record, with stereo, reverb, delay, amp drive and a compressor. How it works and how to add a song: docs/handoffs/MUSIC.md.

While a marble rides a Ferris wheel, its waltz takes over (the chosen tune fades out); afterward the tune fades back in where it left off. The hamster wheel has no music.

Tunes live in `src/music.ts` as note strings with their key, chords and any notes outside the key; `test/music.test.ts` checks every tune by rule (lengths, ranges, key, chords, silences, the loop's last chord, 30 to 60 seconds).

### Adding a song from a MIDI file

Songs can also be made from MIDI files. They are listed in Settings after the four tunes above, by name. The converter and the instruments come from the white-elephant game, so a song sounds the same in both.

The game is public: add only songs you have the right to use (your own, public domain, or licensed for this). Do not commit conversions of commercial songs.

1. From the repo's top folder: `python3 tools/midi2song.py path/to/tune.mid --name "Tune name" --out src/songs.imported.json`. Plain Python 3, nothing to install. A song with the same name is replaced; the others are kept. Options as in the white-elephant game: `--bars 16` keeps only the first 16 bars, `--skip-bars`, `--transpose`, `--bpm`, `--voices`, `--flat`, `--no-drums`, `--inst sax,bass,...` (choices: sax, bell, ep, organ, harp, marimba, sq, bass, pad, sitar). Without `--out` it just prints the song.
2. `npm run levels`. It plays each new or changed song offline in a headless Chrome (or Chromium or Edge; set `CHROME=/path/to/browser` if it is not found) and stores its loudness trim (`level`) and what it measured, so every tune plays at about the same loudness (about -38 dB A-weighted at the default music volume). It takes seconds for a short song, ten or twenty for a four-minute one.
3. `npx vitest run test/music.test.ts`. It checks each song parses, every note is in its instrument's range, every part is one loop long, and the measurement is current, does not clip and is not silent.

What to expect: notes are snapped to sixteenths, each MIDI track becomes one to three parts on one of ten simple synth instruments, and drums map onto six sounds (kick, snare, click, hi-hat, ride, pop). Volume and expression changes become per-part volume curves. Notes outside an instrument's range are moved by octaves into it. The song loops, so trim it with `--bars`. Busy songs can go over the cap of 36 oscillators sounding at once (kept for the iPad); then the quietest new notes are skipped, and `npm run levels` reports how many.

`tools/examples/make_demo.py` writes `tools/examples/demo.mid`, a short original tune (sax, electric piano, a pad that swells, bass, drums), and "Demo" in the tune list is that file converted; the tests check that converting it again gives the same song.

## Online: players, cloud saves, sharing, gallery (not live yet)

Built, but switched off in the deployed game until the server is up (`src/cloud/config.ts`). With it on, Settings gets a Players section: a grown-up signs in once with Google (behind a multiplication question) and makes players with names from word lists; a child then just picks who is playing. Runs saved while a player is picked also go to the server, and the Saves sheet lists that player's runs from other devices. Share gives a saved run a three-word name; the Gallery button in My runs shows everyone's shared runs (newest, most +1s, surprise me), each opened in the real game to play, +1. Nothing online is needed to build or play. The server is in `server/` ([server/README.md](server/README.md)); the design is [docs/handoffs/SERVER-DESIGN.md](docs/handoffs/SERVER-DESIGN.md).

To try it locally: run the server (server/README.md), then `VITE_API_URL=http://localhost:8000/graphql npm run dev`. Google sign-in also needs `VITE_GOOGLE_CLIENT_ID`; without it, link a device by creating a token in `manage.py shell` (`Device.issue(user)`) and putting it in localStorage under `marblemoose.cloud` as `{"token": "..."}`.

## Race screen and buttons

- The top bar holds Undo, **My runs** (a sheet with the saved runs, Save this run, Gallery and **New run**, which asks first in a dialog), Challenges, a music-note button (music on or off, the same switch as in Settings) and the gear.
- While a race runs, almost everything else steps aside so it can be watched: the top bar's buttons, the paint pots, the piece tabs and strip, and all of the Menu but Disasters and Settings. The green GO turns into **Pause**, with a red **Stop** (takes every marble off) beside it; the Camera group stays. It holds **Reset** (back to a view of the whole run: the camera's reset), **Move** (four arrows, held to slide the view), **Follow** and **Ride**. Two fingers slide the view (a pinch or twist joins in once the fingers clearly spread or turn); on a desktop, right-drag or Shift-drag. Settings > Camera chooses whether one finger turns the camera (the default) or slides the view. Choosing a piece mid-race brings the controls back.
- **Replay finish** (`src/replay.ts`): every race keeps the last 3.5 s before the winner got home and 1.5 s after; once the race is over a Replay finish button plays it back at 0.35 speed, the camera close on the winner (Stop ends it).
- **Railway paint:** a painted rail piece colors the piers under it, a painted station its house walls, and the first station's paint goes on that line's engines (rails3d.ts). Unpainted pieces keep the traditional look.
- **Race order** (top right, `src/raceBoard.ts`): a row per racer with its place, color and name. Rows follow how far along the run each marble is; one home keeps its place (1st, 2nd...), one that falls out goes to the bottom, faded. The final order stays until the next GO or Stop. **Pick yours** (the star on a marble in Select marbles, which opens after GO): the camera follows that marble, the race order stars it, and it gets its own cheer home. Trees and rocks between the camera and the marble it follows step aside while they are in the way.
- Debug tools (Show frame rate, Test scenes, What costs what, Scenery parts, Reset to new player) show in Settings only with `?debug` in the address. Reset to new player erases everything the game has saved on the device, after asking, and opens it again as a new player sees it.

## Paint

The paint pots come out on the left while a piece is chosen, for five seconds after a piece is added (a pot tapped then paints that piece), or when the Paint button above them is tapped. The chosen pot also colors the pieces added after it; or tap a piece already built to choose it, then tap a pot. The rainbow pot puts a piece back on the automatic color cycle. Colors are saved with the run.

## Pieces

**Track:** Start (always first; a race pen, see below), Straight, Long, Left, Right, U-turn left/right, Slide left/right, Spiral left/right, Helix left/right (one and a half tight turns down, out the way it came), Chute, Big drop (falls about 7, in a clear tube), Bumps, Wave slide (three drops with gentle stretches between, in a clear tube; it never climbs), Loop, Corkscrew (two loops in a row, each sliding sideways), Air lift, Finish.

A track piece is a centerline drawn with a small turtle (`src/core/pieces.ts`). Adding one usually takes a few lines there plus nothing else: the icon, mesh, collider, banking, and tests all come from the centerline.

**Mechanisms** (`src/core/machines.ts`). The track stops at one end of the piece and starts again at the other. In between, marbles are on their own: a mechanism only ever moves its own parts (a plug, a trapdoor, a drum, a bucket), and what the marbles do is up to the physics engine. Nothing carries, steers, or places a marble.

| Piece | What it does | Height |
|---|---|---|
| Toilet | Marbles pour in through a short clear tube into the bowl, which has a clear splash guard, and sit on a plug. One marble sitting still is enough: a hand comes out of the tank, pushes the handle, the plug opens, and everything in the bowl goes down the drain. | Uses 3.6 |
| Drum set | A real kit: hi-hat, snare, two toms, floor tom and crash in a curve round the drummer's stool, with a kick drum in front. A feeder drops marbles one at a time onto the hi-hat, and each bounces round the curve, playing every drum and the crash, into a tray. The bounces are real: each head leans a little to the side to turn the marble, and they land where they do because every marble starts the same way, from a standstill in the same spot. | Uses 3.6 |
| Trampoline | A backyard trampoline with springs, a padded frame and a safety net. A feeder drops marbles one at a time onto the middle of the mat; each bounces twice on the spot, then the mat leans forward and springs up with it, throwing it high over the net into a basket. | Uses 5.2 |
| Plinko | A sloped board with rows of springy pegs under a clear cover. Marbles in a pack knock each other about and the order changes. If two lodge between pegs, the pegs slide from side to side until they are free. | Uses about 5 |
| Wishing well | The track runs in through a short clear tube over the rim of a wide funnel; marbles circle, bump and spiral down to a hole in the middle. The biggest shuffler. | Uses about 3 |
| Split lanes | A divider sends marbles into a steep fast lane or a shallow bumpy one that ends in a step; the lanes merge again. Leads change hands. | Uses about 4 |
| Volcano | Marbles drop into the crater; it rumbles and smokes, then erupts, throwing them out onto the cone to roll round the moat. A clear screen stands above the moat's wall, so a loop, corkscrew or helix cannot come straight before it (no room). | Uses about 4.5 |
| Black hole | Marbles circle down a dark, swirling funnel and drop into the black hole. Each then rises in a column of light and fades away, fades back in at a glowing white hole some way further on, one at a time, and rolls off down a tray into the track. The one piece where marbles jump from place to place: it is make-believe. | Uses about 1.3 |
| Trebuchet | Marbles come in through an air brake and a barrier that lets a few at a time on to a feeder, which drops them one at a time into the cup on the end of the arm. The arm swings out, up and over, and stops dead; the marble flies on in a high arc to the right, into a funnel with a red and white rim, and the track carries on from under it. Then the arm winds back down for the next one. The throw is the same every time. | Gains about 1.2 |
| Jack-in-the-box | Marbles come in through an air brake and drop into the clown's hat, inside a box with a lid. The first one starts the crank turning and a music box playing "Pop Goes the Weasel"; marbles that arrive during the tune join in. On "Pop!" a gate shuts behind them, the lid flies open and the clown springs up, throwing everything in its hat in an arc into a tall clear catch tray, which leads on. The clown bobs, sinks back, and the lid closes. | Gains about 3 |
| Pinball | A pinball table: rollover lanes that light up (all three for a jackpot), four pop bumpers that flash and ding, slingshots, chasing arrow lights, and two flippers that sometimes knock a marble back up the table. | Uses about 3 |
| Rocky road | A wide covered creek bed with seven boulders standing on low mounds and pebbles between. Marbles wobble over the bumps, glance off the boulders or bounce back up the slope, and knock each other about. | Uses about 3 |
| Pile-up | A covered pen with a gate and a traffic light. It holds everyone until the whole field has caught up (or ten are in), then lets them go together, so leads are wiped out. | Uses about 2.5 |
| Dominoes | The first marble in swings a flap that tips the first of a row of dominoes standing on a glass deck. Each knocks over the next, and the last one lands on a button that opens the pen's gate. Then they stand up again. | Uses about 2.5 |
| Bullfrog | Marbles come in through an air brake (fast ones are slowed to the speed of a slow lead-in) and roll into its mouth; a barrier holds the rest back (if a marble sits where it comes down, the frog goes without it after two seconds, and followers drop into the pond) while it hops round, croaking, spits its mouthful out the far side, and hops back. It sits over a clear-walled pond that catches anything that falls or is thrown out and leads it on. | Uses about 3 |
| Ferris wheel | A feeder holds a marble over the buckets' path and opens its trapdoor when a bucket is coming. Buckets hang level, tip over sideways at the top, and pour into a tray. Plays a fairground tune while it has riders. | Gains 4.5 |
| Rocket | Marbles come in through an air brake to a feeder, which drops them one at a time down a chute into the rocket's cargo bay. The back hatch slides shut, three lamps on the tower count down, and the rocket blasts off straight up with the marble riding behind a glass band. At the top the front hatch opens and the marble rolls out onto a chute into the track; the rocket comes back down to its pad on a landing burn. About 7 s a marble on Earth, 4.5 s at play speed. | Gains about 3.7 |
| Claw crane | An arcade cabinet on the ground, its pit piled with stuffed toys, plastic eggs and little toys. A feeder drops each marble into the pit, where it rolls to a small hole in the middle. The claw, parked over the prize chute, whirs over to it one rail at a time, as if someone were steering with the joystick (which leans as it goes), overshooting a little and nudging back, then goes down slowly, closes its three hooked fingers under the marble and lifts it. About one grab in three fails, sagging open at the top or slipping over the pit, to a sad trombone, and the claw goes round again (never three misses running). A win drops the marble down the prize chute with a jingle. About 15 s a marble on Earth, 9 s at play speed. | Uses about 3.1 |
| Gondola | A cable car. A feeder over the bottom station drops a marble into each cabin as it comes round under it (with a chime). Cabins hang level as they climb a steep cable, tip over sideways at the top station into a tray, and go back down empty. | Gains 5 |
| Rubber duck | A rubber duck floats in a bath under a feeder, which drops up to three marbles into the hollow in its back. It quacks, paddles across, leans right over (squeak) so they roll off over a low lip into the water, and paddles back. The bath's floor slopes into the track. | Uses about 3.7 |

**The feeder** is how the drum set and the Ferris wheel take marbles one at a time. The track ends at an upright drum with two marble-sized slots. The marble at the front rolls into the slot facing it, the drum makes a half turn and carries it round to a trapdoor, and it settles there in the corner between the slot and the wall. Marbles queueing behind push and pile up as they like; the drum turns past them. When a crowd is pushing, the marbles in front sit side by side and hold each other out of a slot that points between them, so the feeder looks where the nearest marble is and stops with the slot pointing at it. Through a burst of marbles it passes one about every 1.5 seconds on Earth.

The drum pads sit where the engine actually lands a marble. `test/drums.test.ts` checks that and fails if the engine or the tuning moves; `VITE_CALIBRATE=1 npx vitest run test/drums.test.ts` prints fresh numbers for `DRUM_PADS`.

**Races.** Every run is a race: GO puts up to ten numbered marbles in the start pen, a light counts down, the barrier lifts, and the podium shows the finishing order. The racers are of three kinds, all the same size: three steel ball bearings (shiny metal, 1.2 times a glass marble's mass: Blue, Silver, Black), four swirled glass marbles (Red, Green, Purple, Orange) and three clear bubble-glass ones (0.65: Yellow, Pink, Teal). In a knock the heavier keeps more of its speed and pushes the lighter aside, and each kind has its own knock sound (a lower ringing clank for steel, a light high tick for bubble glass). Air and water push every marble alike, so a light marble rises faster in an air lift or a tornado, is braked harder by an air brake, swirled faster by the toilet's water and thrown higher by the volcano's steam.

## Challenge mode

The Challenges button opens a map of levels. Each level sets the land, the pieces on the strip and a budget of coins (every piece shows its price), and gives goals: use a piece, send the track through a gold ring, end in the glowing circle, get 8 marbles home, have the winner home within a time. The bar on top says which level it is and how many coins remain, with Goal (the goal card; the button turns green once every goal about the run is met), Hint (only when tapped: the next piece for the run as it stands, with a glowing ghost where it goes) and Levels. Race goals are judged when the race ends, then a card shows 1 to 3 stars. Levels open in order. Chapter 1 is First runs, chapter 2 Need for speed. The player's own run is put aside while a level is open and comes back with Levels, then Back to free play. The tutorial is apart from the levels: **Show me how** on the welcome screen has Marblebot, a robot with a giant marble for a head, talk the player through building, racing, painting and moving the view on a practice run. Every level has a reference solution that `test/challenge.test.ts` builds and races. Notes: [docs/handoffs/CHALLENGE.md](docs/handoffs/CHALLENGE.md). Not done yet: rewards for stars, chapters 3 and on, Marblebot's voice.

## Disasters

Disasters, in the Menu (free play only), opens a picker of those that fit where you are: meteor, lightning, earthquake, tornado, hailstorm, beavers and sinkhole anywhere; wildfire (on the Meadow and Desert looks only), tsunami (on the Island only), eruption (Mountain and Island), and one of its own for each world: a UFO on the Moon, an avalanche on snowy mountains, a sandstorm in the Desert, the Great Red Storm on Jupiter and a candy storm on Candy. Tapping one starts it at once, even mid-race. Design and the owner's decisions: [docs/handoffs/DISASTERS-DESIGN.md](docs/handoffs/DISASTERS-DESIGN.md).

- A disaster picks a piece to hit at random and builds itself round it, so something is always hit. The start and the finish never break. A hit on a railway or a coaster breaks only the pieces hit: the rest stands on its own piers, and trains and cars run off at the gap and fall.
- A broken piece stops being solid: its stretch of track, its covers and its mechanism go, it comes down whole (see Falling; drawing only, it never touches a marble), and marbles on it drop. A race carries on for whoever survives.
- **Meteor:** a glowing rock comes in on a slant for two seconds and lands on the target, breaking it, the pieces either side and anything within 3 of where it lands. The blast throws nearby marbles outward, and a scorched crater stays on the ground.
- **Lightning:** the sky darkens, and a bolt strikes one of the three highest pieces, knocks it over and jolts marbles near it. Distant thunder first, then a crash.
- **Earthquake:** four seconds of shaking. The track is fixed to the ground, so marbles feel the shaking as a sideways push that sways back and forth; about a fifth of the pieces collapse in three waves, and a crack opens through one piece.
- **Tornado:** a funnel crosses the board in a straight line in eight seconds, through a random piece. Pieces under its core break; marbles near it are dragged toward its swirling, rising air, lifted and flung out.
- **Flood:** water rises to just above one of the three lowest pieces, holds, and drains. Every piece whose lowest point it reaches washes out. Marbles under the surface float (real glass sinks; floating was chosen) and drift with the current.
- **Hailstorm:** twelve seconds of hailstones, real balls bigger than a marble, falling over the run and knocking marbles off open track. Each melts two seconds after it lands, so none clogs a mechanism. Nothing breaks.
- **Beavers:** a few beavers waddle in, gnaw through posts and low track (three bites each), and go home with a stick. A marble rolling on the ground next to one gets its tail slapped and pops up.
- **Wildfire:** a spark catches one piece and fire spreads along the run and to pieces close by. Each burning piece blackens and breaks after two and a half seconds; at most half the run burns, and it is out within fourteen seconds. Trees near it burn black and the grass is left with burnt patches.
- **Tsunami:** a wall of water with a white crest rolls in from the sea, crosses the whole run in four seconds, stays two and drains back out over three. Every piece the water reaches breaks; marbles float, are swept along hard at the front, and are pulled back out as it drains.
- **Giant creatures:** a monster for each scene (Moss giant on the Meadow, Ice crab in the Snow, Sand serpent in the Desert, Crater beast on the Moon, Storm jellyfish on Jupiter, Gummy bear in Candy), and on every scene a Giant cat and a Rival robot. Each arrives, makes itself heard, goes for the tapped piece and a few more, and wanders off. They stamp, snip, bite, fling, swallow marbles and burp them out; the robot lays the pieces in a neat row. Marblebot keeps quiet. Notes: [docs/handoffs/CREATURES.md](docs/handoffs/CREATURES.md).
- **UFO** (Moon): a saucer hovers over the run and its beam lifts a piece and the marbles in reach. It drops them again, all but one marble, which flies off with it.
- **Avalanche** (Snow, on a mountain): a slab of snow breaks off above a piece and slides down the slope, burying low pieces, knocking over high ones in its way and sweeping marbles along. The snow lies there until Rebuild.
- **Sandstorm** (Desert): a wall of dust rolls in, everything goes dim and orange, and the wind pushes marbles off open track. Three gusts each bring down a tall piece.
- **Great Red Storm** (Jupiter): a wide spinning storm crosses the run, carrying marbles round in a circle and lifting light pieces.
- **Sinkhole** (everywhere): the ground under a piece cracks in a ring and drops away, and the piece slides in. On a map with water, a hole deeper than the water fills up.
- **Falling:** a broken piece tips over and lies on the ground whole (only the meteor's direct hit smashes into bits), and a piece left with no posts and nothing standing to hold it falls too. The earthquake also opens a crack in the ground that pieces, trees and marbles fall into. Trees are knocked flat, lifted, or toppled.
- **Rebuild** shows after a disaster. It lays the track again exactly as built and takes every marble off, ready for GO. Any change to the run also mends everything. The run and its save are never changed by a disaster.

## Railways

A **Station** starts a railway line. The strip then holds only rail pieces (Rail, Long rail, Left, Right, Hill up, Hill down, the sights below, Station) until the far station ends the line, and then the ordinary pieces again. The player builds the middle of the line; the game lays two tracks along it and a turnaround loop in each station, and steam trains go round: out on one track, back on the other, stopping at each station.

- **Loading.** Marbles come into the first station through a clear tube with an air brake at its start (the bullfrog's) and queue against a gate at its end. The gate, the chute beyond it and the door in the chute are the coaster station's. While a car stands under the chute the gate slides up, they roll off into the chute, and the door slides open to let them drop into the car: a long open wagon with tall ends, four marbles single file on its floor. The door counts them and shuts in a gap between two falling marbles once the car has four (a single file touches, so the gate cannot count them). Neither ever closes on a marble. Marbles that come on after that wait on the door for the next car.
- **Unloading.** At the far station the car tips over its outside edge on a hinge, like a dump car, into a long tray that narrows into the track again.
- **Trains** run one timetable, each a fixed time behind the one in front, so they never bunch. One pair of trains per 60 units of loop (a short line gets two), never so many that one comes within 2 units of the one in front.
- **Hills.** Hill up and Hill down climb or descend 1.5 at no more than 1 in 4, easing into and out of the grade. Three hills up and the marbles leave the far station higher than they came into the first: trains are a third way to gain height, after the air lift and the Ferris wheel. Engines chuff harder on the way up and softer coming down.
- **Sights** (2026-12-21): straight rails with something beside or over them that reacts to the trains, drawn only (the trains and marbles run as on plain Rail). **Crossing**: a road over the line with striped barriers that come down, red lights that flash in turn and a bell. **Old gates**: a wide road with four white wooden gates and a keeper's hut; the gates shut the railway off until a train comes, then swing slowly round to shut the road. **Wigwag**: a red-lamped disc that swings like a pendulum, with a bell. On each crossing a toy car drives over and back, waiting at the stop line while it is shut. **Signal**: a semaphore on each track's right that rises to clear for an oncoming train and drops behind it. **Water tank**: a wooden water tower whose spout swings down over engines on the left-hand track, and pours. **Bridge**: a red steel truss the trains run through. Code: src/core/railSights.ts (room, timing rules), src/railSights3d.ts.
- **Ride view:** while Follow is on, the camera rides just behind and above the wagon of the marble it follows, looking ahead over the marbles, the wagon's front edge and the engine, through tunnels too. It begins once the train is clear of the loading chute, rises as the wagon tips at the far station, and goes back to the usual camera when the marbles are out or the line is broken.
- Engines and cars are solid moving bodies; marbles ride by friction alone. Railways are drawn the traditional way (ballast, ties, steel rails, concrete piers, a station house and platform at each end) and do not take the player's paint.

| Rule | Tag |
|---|---|
| Only rail pieces on an unfinished line, and the far station needs at least one rail piece before it | (hidden), too short |
| A line needs room for both tracks, a train on each, the turnaround loops and the station buildings | no room |
| Rails need about 0.65 under them | too low |

Rail pieces go through hills in tunnels and cuttings (stations stay above ground; see [docs/handoffs/TUNNELS.md](docs/handoffs/TUNNELS.md)). Not done yet: real recorded train sounds (the chuff and whistle are synthesized).

## Rollercoaster

Marbles ride a coaster train (design and progress notes in [docs/COASTER.md](docs/COASTER.md)). Coaster track goes through hills in tunnels and cuttings, and the ride view goes through them (the loop and the stations stay above ground; see [docs/handoffs/TUNNELS.md](docs/handoffs/TUNNELS.md)). Not done yet: a listen to the sounds on a real device.

- A **Coaster station** starts a coaster line. The strip then holds only coaster pieces (Track, Lift hill, Drop, Hill, Left, Right, Loop, End station) until the End station, and then the ordinary pieces again. The line is one track, drawn with real slopes.
- **Loading.** Marbles come into the station through a clear tube with an air brake at its start (the bullfrog's), and queue single file against a gate. While a car stands under the chute beyond it, the gate slides up, they roll off into the chute, and a door across the chute slides open to let them drop into the car's tub (five fit on its floor). The gate and the door never close on a marble: they wait while one is in the way. About four or five go into the front car, the train creeps one car length, and about four or five go into the rear car.
- **Leaving.** The train leaves when the rear car has its load or ten are aboard, or when at least one is aboard and no marble is still on its way to the station (the pile-up gate's rule). One marble alone gets a ride. Marbles that arrive while the train is away wait at the gate and on the chute's door.
- **Riding.** Each car has a padded harness: two flaps that come down over the tub before the car moves on, stop just above the highest marble, and lift again at the End station. Marbles are held by the tub and the harness, nothing else. Each car's floor faces apparent gravity, which banks the turns and turns the cars over in the loop, and the car rolls about its heartline (where the marbles ride), not its wheels.
- **Unloading.** At the End station both cars tip over their right-hand edges into a wide tray (with a clear screen on its far side), which narrows into the marble track out; that starts with a short clear tube. The cars tip again while a marble is still aboard. Then, harnesses down, the train is hauled back backward, empty, at about 14 units a second.
- Its speed comes from height (a forecast with a small rolling loss, a short push out of the station, a chain on each lift hill, trim brakes, and gentle brakes into the end station), worked out once when the line is built.
- Rails take the piece's paint (red unless painted), on white lattice supports. Each lift hill has a catwalk with a handrail beside it and a chain between the rails. Each station has a platform on its left with a roof and a bench; the Coaster station's roof carries a sign.
- **Cars** take the station's paint (blue unless painted): a low painted body with rounded shoulders, and above it the upper part of the tub's walls drawn as clear screens with a slim frame (the walls are as tall as ever; the marbles show through), a padded seat well for the marbles, a stripe, a rounded nose on the front car, a tapered tail with two red lamps on the rear one, and the harness flaps drawn as padded lap bars over clear plates. Two riders sit in the seat at the front of each car (generic round-headed people, a different shirt each). They put their arms up over drops and in the loop, lean into turns, and their ponytails blow back with speed. Wheel sets ride the rails at each end of a car, joined to its frame by links that stretch where the car rolls about its heartline; at the End station the tub tips off its frame. All of this is drawing only: the physics' car is unchanged.
- **Sounds:** a bell as the train leaves, the lift chain's clack, a roar that follows the train's speed, the riders screaming (each in their own voice) as each car tips into a drop or a loop, a hiss of air at trim brakes, the End station's brakes and the tip, and the harnesses' ratchet, clunk and puff. Nobody screams on the empty haul back.
- **Ride view:** Follow rides along by itself where watching from outside shows little: on a coaster, on a train (src/trainRide.ts) and through a tunnel. Settings, "Follow from behind" and Watch mode also ride behind the followed marble everywhere else (src/marbleEye.ts: on the track a little behind it, raised along the track's own up, so it goes round loops; off the track it trails the marble's velocity). On a coaster it puts the camera in the front car's seat, just behind its riders, looking ahead along the track, while the marble it is following is aboard: mostly track, with the riders' heads and raised arms at the bottom. At the End station it rises while the cars tip. It goes round the loop with the car but rolls only a little in banked turns, and glides back to the usual camera once the marbles are tipped out.

| Rule | Tag |
|---|---|
| Only coaster pieces on an unfinished line, and the End station needs at least one piece before it | (hidden), too short |
| The train must get over every crest with some speed to spare, and be going fast enough over a loop's top (v*v/r at least 1.5 g). A Lift hill may go anywhere and always helps; a Drop gives the speed for a Hill or a Loop | too slow |
| Room for the train everywhere it goes, the loop included, and for each station's platform, roof and sign; the rails need about 0.65 under them; nothing above 40 | no room, too low, too high |

## Layout

| Path | What it holds |
|---|---|
| `src/core/` | No rendering. Pieces, run layout and rules, track sweep (frames, speed forecast, banking, covers), mechanisms, and the Rapier physics world. Runs in Node for tests. |
| `src/core/creatures/`, `src/creatures/`, `tools/creatures/` | The giant creatures: what they do (no drawing), how they are drawn and moved, and the scripts that sculpt their bodies into `public/creatures/`. |
| `src/core/world/`, `src/world3d/` | The world disasters (UFO, avalanche, sandstorm, Great Red Storm, sinkhole): what each does, and how each is drawn and sounds. Notes: [docs/handoffs/WORLD-DISASTERS.md](docs/handoffs/WORLD-DISASTERS.md). |
| `src/core/disasters.ts`, `src/disasters3d.ts` | Disasters: what they hit and do to marbles (no drawing; tests run it), and how they are drawn. Breaking is `Sim.breakPieces` and `Sim.rebuild`. |
| `src/core/vantage.ts` | Works out whether built pieces hide the followed marble from the camera, and which nearby angle is clear; and the one place Follow starts from. |
| `src/view.ts` | three.js scene: ground, see-through track, marbles, camera. |
| `src/machines3d.ts` | The moving and decorative parts of mechanisms. |
| `src/core/rails.ts` | Railway lines: sizes, the two tracks and turnaround loops laid along the middle of a line, and the closed loop trains run on. |
| `src/trainRide.ts` | The ride view's eye on a train (no drawing, no physics). |
| `src/rails3d.ts` | Drawing railways (ballast, ties, rails, piers, stations) and trains. |
| `src/core/coaster.ts` | The ridden coaster: sizes and speeds, the station layouts, and the worked-out track (heartline, frames, speed forecast, the car's "up", timetable). The machine that runs the train, the gate, the harnesses and the loading is `Coaster` in `src/core/machines.ts`. |
| `src/coaster3d.ts` | Drawing the coaster: rails, ties, lattice supports, catwalks, stations and sign (one merged mesh), and the train (`coasterView`). |
| `src/coasterCar.ts` | The coaster's car body, frame, wheel sets, riders and dressed harness, as merged geometries with a color per vertex. |
| `src/coasterRide.ts` | What the coaster's looks and sounds read from the ride (no drawing, no physics): the rails' frame without allocating, where the thrills and brakes are, the sounds driver, and the ride view's eye. |
| `src/audio.ts` | Sound, synthesized with Web Audio. No sound files. The music voices (organ pipe, chord, bass, flute, pad, bell, pluck, tick), the white-elephant game's ten instruments and six drums (ported, for songs made from MIDI files), the tune players and their cross-fades, and the coaster's voices (chain, roar, screams, brakes, harness, bell). |
| `src/studio/` | The studio engine and its songs: `samples.ts` (recorded instruments, from `public/samples/`), `instruments.ts` (synthesized instruments and drum kits, made into sample buffers), `engine.ts` (song format, synth voices, mixing desk, player), `compose.ts` (writing helpers), `songs/` (one file per song). See docs/handoffs/MUSIC.md. |
| `src/music.ts` | The tunes: the Ferris wheel's waltz and the four ambient tunes, written as note strings in the format the white-elephant game uses (`pitch/length`, lengths in sixteenths, `r` rests, `+` chords), with key and chords for the tests. Also loads the songs made from MIDI files. |
| `src/songs.imported.json` | Songs made from MIDI files, written by `tools/midi2song.py` and `npm run levels`; not edited by hand. |
| `tools/midi2song.py`, `tools/levels.mjs`, `src/loudness.ts` | The MIDI converter, and the loudness measurement behind `npm run levels` (`tools/levels.html` is the empty page it measures in). |
| `src/settings.ts`, `src/settingsPanel.ts` | Settings storage, and the settings sheet (built from sections, so new settings are one more section). |
| `src/perf.ts`, `src/testScenes.ts`, `src/looks.ts` | Frame rate meter, readout and the Auto graphics rule; the test scenes and their result screen; the toy looks kit (shared materials and shapes for drawing pieces as toys). |
| `src/main.ts` | Controls, piece strip, frame loop. |
| `src/pieceMenu.ts` | The piece menu's tabs, and which cards of the strip each tab shows. |
| `src/save.ts` | Local saves. Versioned format (`v: 2`), a run is a list of piece ids, and the land it is built on. |
| `src/core/terrain.ts`, `src/terrain3d.ts`, `src/landPanel.ts` | The ground: maps generated from a seed onto a height grid, `height(x, z)` (no rendering); drawing shaped ground; the Terrain section of Settings. |
| `src/core/scenery.ts`, `src/scenery3d.ts`, `src/sceneryPanel.ts` | Scenery skins: palettes, where props go and which a run hides (no rendering); drawing the props; the Scenery section of Settings. |
| `src/real/`, `src/real3d.ts`, `src/plants3d.ts`, `public/meadow/`, `tools/meadow/` | The realistic looks at Nice and Best: one spec per skin (`src/real/<skin>.ts`, registered in `src/real/index.ts`; Meadow's is the only one so far) with its files, ground, sky, light, water and props; the shared machinery that fetches them and switches a look on (`real3d.ts`); Meadow's realistic models; the pictures, and the script that makes them from CC0 sources. |
| `src/sky3d.ts`, `src/core/wander.ts`, `src/life3d.ts` | Skies per skin; passers-by: where they walk (no rendering) and how they are drawn. |
| `public/prototype/` | The first single-file prototype with freehand track drawing, served at `/prototype/`. |

## Notes on the physics

- Marbles are Rapier rigid bodies rolling on a triangle-mesh collider built from the same sweep as the visible track.
- Racers differ in mass only (`MARBLE_KINDS` in constants.ts). Mass is just mass: contacts between marbles use it, and the moving air and water (lift, tornado, air brakes, toilet, volcano) change a marble's speed in inverse proportion to it. Drag does not depend on mass: it stands mostly for rolling losses, which grow with weight. The range (0.65 to 1.2) is what the volcano tolerates.
- Marbles grip the track (friction 0.6) but slide on each other (0.09), as glass does. With grippy marbles, a queue wedges itself solid across the track and stays put even when the way ahead clears.
- Marble drag scales with the square root of gravity, so a run plays out identically on every world, only faster or slower. The air lift is the exception: its blower has a fixed strength, so marbles rise fastest on the Moon and slowest on Jupiter.
- Moving air is the one force that acts on marbles directly: the air lift and the twister blow them along, and the air brakes (at the bullfrog and the coaster station) slow only marbles faster than a slow lead-in gives (`BRAKE_Q`, as v*v/g, so the same on every world).
- A speed forecast along the run (`q = v*v/g`, the same number in every gravity) drives the banking and the "too slow" rule. Its loss terms are fitted to the engine, and `test/model.test.ts` fails if forecast and engine drift apart.
- Covers come from the forecast too: where a marble would be nearly weightless, where banking falls short, and where marbles are fast enough (q above about 4) that one knocked by another in a pack would fly out of an open trough.
- A cover leaves a slot along its top that is too narrow for a marble. In the collider that slot is shut: the engine ignores contacts on a mesh's open edges, and a marble aimed at the middle of the slot went through it.
- A tight loop built from flat facets and fixed time steps loses far more speed in the engine than a real one would. Marbles inside a loop are topped back up to plain rolling, with a floor that always clears the top. This is a correction for the engine, not extra physics.

## Known limits

- Stations cannot be swapped, only deleted with their whole line. Unpainted (rainbow) pieces change color when they move up after a delete.
- Sound and music were written without being heard; the mix and the tunes need a listen on a real device.
- Feeders take one marble at a time (about one every 1.5 seconds on Earth; the Ferris wheel one per bucket, about every 2), so a burst of marbles queues behind them. A long queue backs up along the track, and marbles arriving fast into the back of it can be knocked off open track. A queue that backs up into a loop falls out of the loop.
- The Ferris wheel and the feeders are motor-driven, and their motors run faster on heavier worlds, so each run plays out the same way on every world, only faster or slower.
- Saves live in `localStorage` on the device only.
