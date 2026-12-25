# Tunnels

Design approved by the owner on 2026-12-18 (all recommendations; tunnels are to cover plain track, railway and coaster
lines, plain track first). Progress notes go at the end of this file.

## What the player sees

- **No new piece.** Track that would run into a hill goes through it. Today that piece is refused with "would run into
  a hill"; now it fits, the game bores the tunnel, and a round toy portal in the piece's color appears where the track
  enters the hill and another where it leaves.
- **Thin ground is a cutting.** With less than about 1.5 units of ground above the track's top, the ground is cut open
  in a sloped trench, so the marbles stay in plain sight. Deeper than that it is a tunnel.
- **Marbles are never lost.** From the normal view the tunnel's track and the marbles in it show through the hill as a
  soft ghost outline, and the ground above the tunnel carries a faint dotted line along the route.
- **Cameras.** The follow camera stays outside and tracks the ghost. Only the ride view goes inside: a dark tube with
  a strip of small lights, daylight growing at the far portal.
- **No supports inside.** Supports stop at the portal.

## Where tunnels are allowed

| Case | Rule |
| --- | --- |
| Plain track (straight, long, curves, U-turns, slides, chute, tube) | May go underground on any shaped terrain |
| Machines, lifts, the start and the finish | Stay above ground; refused as today |
| Railway and coaster lines | Step two (the owner wants them); refused as today until then |
| Flat terrain | No tunnels; track still may not go below the ground |
| Near water | No tunnel or cutting below the water level within 6 units of water |
| The level pad round the start | Never cut |
| How deep | At most 40 below the surface above it |
| Crossing another tunnel or anything else | The usual room rule; they may not touch |
| Shallow entries | An entry into a face at too shallow an angle (a long ragged portal) is refused; the number comes from pictures |

Saves need nothing new: a tunnel follows from the pieces and the terrain.

## How it works underneath

The ground is a height grid (one height per point, 2 units apart): no holes or overhangs, drawn or in physics.

- **Physics.** Marbles roll on the track's own colliders, so track under the surface already carries them. The
  ground's collision surface is the problem at the portal. The physics ground gets a trench along the tunnel's route
  (`cutTrench` in `src/core/terrain.ts`, as the earthquake uses, through `Sim.setTerrain`); the drawn ground keeps its
  hill. Flat lid colliders at the surface close the trench from above, so a stray marble landing on the hill over a
  tunnel does not fall through. Whether Rapier 0.21 can remove single height-field cells is not verified; the design
  does not need it.
- **The fitting rule.** One additive, local change in `src/core/run.ts`: where a plain track piece is refused for
  "hill", it is accepted when the table's rules hold. The run reports its tunnel stretches (from, to, tunnel or
  cutting) for the physics and the drawing.
- **Drawing.** The ground mesh drops the triangles at each portal and gets a portal ring; inside, the track as today
  plus a dark lining. The ghost is the tunnel's track and marbles drawn again, faint, without the depth test. Cuttings
  change the drawn ground too (same trench cutter); scenery props in a cutting or at a portal are hidden.

## The owner's answers

1. Automatic tunnels, no tunnel piece. 2. Ghost outline plus dotted line. 3. Open cutting below 1.5 of cover.
4. Plain track, railway and coaster all get tunnels; sequence is ours (plain track first). 5. Random runs and
"Redraw the map" use tunnels on hilly terrain, seldom (one or two a run at most). 6. Underground track is safe from
the tornado, meteor and wildfire; the earthquake still shakes it and a crack crossing a tunnel breaks it; a flood
fills tunnels below its level. 7. The follow camera never goes inside; only the ride view does.

## Build steps

1. Rule and physics: fitting rule, tunnel stretches, physics trench and lids. Wide check of races through tunnels on
   Rolling hills, Canyon, Island and Mountain (all marbles home, as for today's terrains), and marbles dropped on the
   hill above a tunnel.
2. Drawing: portals, lining, cuttings, ghost, dotted line. Runs with no tunnel stay pixel-identical.
3. Ride view inside; follow camera on the ghost.
4. Tunnels in the random builder (re-measure the random-run tests' pinned numbers).
5. Disaster rules, with the disasters code.
6. Railway and coaster tunnels.

Steps 1 to 3 are one merge. Each later step is its own.

## Risks

- `run.ts` is shared: a rule change can shift what fits elsewhere; full suite and a wide check before merging.
- The ghost draws tunnel track and marbles twice: measure, don't assume.
- Dead ends underground: count them in the wide check; the "nothing fits" hint and Undo cover the rest.

## Progress notes

### 2026-12-19: step 1, the rule and the physics (plain track)

Built: `src/core/tunnels.ts` (all the logic), one-line hooks in `src/core/run.ts` (Run.check) and `src/core/sim.ts`
(setTerrain, setTunnels), `test/tunnels.test.ts`, and the reusable wide check `tools/dev/checks/tunnels.test.ts`.

- **What is a tunnel.** Each track sample of a plain track piece is open, a cutting or a tunnel. In the ground means
  the height rule would refuse it (the trough's underside nearer the ground under it than 0.3). Cover is the ground
  over the trough's top, the least of the middle and 0.97 to each side. Cover under 1.5 is a cutting; 1.5 or more for
  at least 2 along the track is a tunnel (a shorter deep stretch is cut open too). A portal is where a tunnel begins or
  ends. `tunnelsOf(run)` gives the kinds, the stretches in the ground and the portals (null if none, always on Flat).
- **The rule.** Where Run.check would refuse plain track with "hill", `bores()` accepts it if: the ground is shaped
  and not marked `noTunnels`; the run is not on a railway or coaster line; no sample in the ground is within 20 of the
  start (the pad is 13 round; a cutting's sides reach further); no sample is more than 40 under the ground over it;
  the trench never goes below the water level within 6 of water; open samples still clear the water as before; and
  its tunnels keep 1.8 from the run's other stretches in the ground (the run's usual room rule then follows as
  before). A piece refused with "low" (ground ahead not higher than where it starts) is accepted only when the run is
  already in the ground, and only if the ground over it rises more than 0.5 above where the run went in, or the piece
  comes out: else a run that has come down too low on level ground would dig a cutting forever.
- **Physics.** `Tunnels.ground(t)` is `t` with a trench under the whole route, tunnels and cuttings: its floor 0.15
  under the trough, level 3.7 each side of the route (so no triangle of the 2-unit grid comes near the track; the
  nearest-point first version left the floor too high where the route passes near a higher part of itself, and three
  in six Canyon races stranded; now each grid point takes the lowest of every route segment in reach), cuttings with
  sides of 1 in 1. `Tunnels.lids(t)` closes it over tunnels with the original ground's own triangles, kept where all
  three corners stand 0.6 or more over every tunnel segment within reach (so not over cuttings, and not at portals,
  where the hill comes down to the track). `Sim.setTunnels(t)` lays the ground again (only when the tunnels' key
  changes). `Sim.terrain` and `run.terrain` stay the run's own ground; the trench is applied to whatever ground
  setTerrain gets, so a disaster's `cutTrench` ground composes with it.
- **Marbles off the track in a tunnel.** They land on the trench floor (0.15 under the trough, 3.7 each side, closed by
  the lids above): they cannot fall out of the world or rest on the hill's inside. By today's rules they are off the
  track (along() uses the run's own ground), so main.ts clears them after 3 s still, as for any stray. None did so in
  the wide check.
- **Supports.** None stand inside a tunnel (the drawn ground over it is the hill, above the track); in a cutting they
  stand on the cutting's floor (the supports use the drawn ground). Step 2.
- **Gating.** Random builders do not bore yet (design step 4): `noTunnels(terrain)` gives the same ground with tunnels
  off; `tools/chaos/physics.chaos.ts` and `tools/dev/checks/terrain_wide.test.ts` use it. The app has no random-run
  builder; the random-run tests in `test/pieces.test.ts` are on Flat, which never bores. `test/terrain.test.ts`'s two
  "hill" tests now build on `noTunnels(...)` (with tunnels, plain track no longer meets a hill there).

Differs from the design:
- **No shallow-entry refusal.** Built first as "the cover must rise 0.1 per unit for 3 units from a portal"; it refused
  ordinary entries (a track descending 0.15 per unit under a level plateau). It is not needed: a shallow entry is a
  cutting until the cover reaches 1.5, so every portal is a face with at least 1.5 over the trough's top, and the
  drawn portal (step 2) is a square cut face there, never a long ragged hole.
- **Lids are the original ground's triangles**, not flat boxes: a marble on the hill above rolls on the hill as drawn.
- **"Low" continuation** (above) is an added rule.

### 2026-12-19: step 2, the drawing

Built: `src/tunnels3d.ts`, hooks in `src/view.ts` and `src/terrain3d.ts` (buildGround takes cells to leave out), and
`tools/dev/shots/tunnel_shot.cjs` for pictures. Nothing is made for a run with no tunnel; no light is added.

- **Portals.** A cream arch (plastic, the looks kit, so the graphics level swaps it as it does the rest) with a round
  hole and a ring in the piece's paint, instanced (two draw calls for all portals).
- **The ground at a portal.** The grid cells round each portal (5 behind, 5 ahead, 9.5 to each side) are left out of
  the ground mesh and drawn again 8 times finer, with the ground mesh's own attributes (colors; the realistic ground's
  shade and weights), so they are lit and textured alike, blending into the grid's surface at the patch's edge. In it:
  an apron in front of the portal at the arch's foot (rising 1 in 1 beyond its sides and further out), so the track
  leaving a slope at a slant never buries half the arch; a square face behind; the mouth (no triangle with a corner in
  the lining's circle, from just in front of the portal to 1.2 in). A steep face's cut is rock-colored (by its slope).
- **Lining.** A tube round the tunnel (radius 0.95), unlit, dark inside, lighter over the 4 next to each portal; lights
  are small unlit dots along its top every 1.6 (instanced, one draw call). Drawn both sides.
- **Cuttings.** The drawn ground is `Tunnels.drawn(t)`: the cuttings' trench (sloped sides 1 in 1) on whatever skin,
  plain or realistic. Over a tunnel the drawn hill is kept at least 0.9 over the trough's top (sloped 1 in 1 to each
  side), so a cutting nearby (a run zigzagging down a slope) never cuts the hill off the tunnel; the first pictures
  showed the lining in the open there.
- **Props.** The scenery and the animals are handed the run with its tunnels' track lifted to the surface over it (so
  trees stay on the hill, none on the route) and keep-out blobs over cuttings and portals.
- **Supports.** They stand on the drawn ground: none inside a tunnel, on the floor in a cutting.
- **The ghost.** The tunnel's stretch of the drawn track (its geometry shared, its own index) and each marble under the
  drawn ground (one instanced mesh, no allocation per frame), unlit, faint (0.3 and 0.85), with the depth test reversed
  (`GreaterDepth`: drawn only where something nearer hides it). It is drawn among the opaque things, right after the
  ground (the ground of a run with tunnels is drawn first, render order -2, the ghosts -1), so only the ground hides it
  and supports, arches and trees in front cover it as usual. Hidden in the ride view.
- **Dotted line.** Small flat dots on the drawn ground over the tunnel, every 1.1.
- **Marbles in deep tunnels.** main.ts cleared a marble more than 10 below the run's ground; in a tunnel that is the
  normal path (the pictures caught a whole race vanishing in a Canyon tunnel). The check now uses the physics ground.

Differs from the design: the ghost is not drawn "without the depth test" but with it reversed, after the ground only:
without it the tunnel's track would show through itself, the arches and the supports in front of it.

Measured (Playwright, Chromium with SwiftShader, 1024 x 768): runs with no tunnel are pixel-identical to before the
tunnels (the base commit 03b50e2): Flat and Rolling hills, Simple and Nice, two views each, 8 of 8 identical (the
helper robot hidden: it blinks by itself and differs between two runs of the same code). Cost of a tunnel (renderer
counters, the same picture with and without the tunnels' meshes): Canyon run, 8 more draw calls and 19,204 more
triangles at Simple, Nice and Best; Mountain run, 8 more draw calls and 26,444 more triangles.

### 2026-12-19: step 3, the cameras

- **Follow camera.** It stays outside: while the followed marble is in a tunnel it does not look for a clearer view
  (the marble shows through the hill as its ghost, and swinging round would only dive into the ground); elsewhere it
  judges sightlines against the drawn ground (cuttings cut), as before against the plain ground.
- **Ride view.** The existing ride view was the coaster's only. The Ride button now also shows when the run has a
  tunnel, and while the followed marble is within 15 samples behind or 25 ahead of a tunnel, the camera sits on the
  track 1.6 behind it, 0.42 up, looking 3.2 down the track: into the portal ring, the dark tube with its strip of
  lights, daylight growing at the far portal (`tunnelEye`, no allocation). The tunnel's ghost is hidden then.

### 2026-12-19: wide check (tools/dev/checks/tunnels.test.ts)

Semi-random runs that head into the ground (plain track mostly, some mechanisms and lifts), dig a way out through
plain track (8 pieces deep at most, 400 tries) and finish; kept only if they finish having gone through a tunnel or a
cutting. 8 kept runs per map and seed, each raced at Jupiter, Earth and Moon gravity with 1, 5 and 10 marbles (the
start gate holds 10). Measured:

| Map and seed | Runs built | Went in | No way out | Kept (with a tunnel) | Races | All home | Marbles home |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Canyon 9 | 55 | 22 | 13 | 8 (8) | 72 | 72 | 384 / 384 |
| Canyon 0 | 25 | 12 | 3 | 8 (5) | 72 | 72 | 384 / 384 |
| Canyon 5 | 40 | 21 | 12 | 8 (6) | 72 | 72 | 384 / 384 |
| Mountain 3 | 59 | 45 | 34 | 8 (3) | 72 | 72 | 384 / 384 |
| Mountain 0 | 31 | 26 | 18 | 8 (3) | 72 | 71 | 383 / 384 |
| Mountain 1 | 38 | 33 | 24 | 8 (4) | 72 | 72 | 384 / 384 |
| Rolling hills 0 | 159 | 152 | 151 | 1 (0) | 9 | 9 | 48 / 48 |
| Rolling hills 1 | 159 | 150 | 149 | 1 (0) | 9 | 9 | 48 / 48 |
| Island 0 | 159 | 99 | 95 | 4 (0) | 36 | 35 | 191 / 192 |
| Island 1 | 159 | 91 | 87 | 3 (0) | 27 | 27 | 144 / 144 |

513 races, 511 with every marble home; 2734 of 2736 marbles home. The two lost marbles left the track far from any
stretch in the ground: Mountain 0 run 26 (Moon, 5 marbles) at a volcano, sample 612 (its cutting is at 992 to 1030),
and Island 0 run 112 (Earth, 10) at the end of a curve after two chutes, sample 148 (its cutting at 225 to 259); the
same races with the trench left out of the physics: on the Mountain run none of the five gets home (they leave at the
same volcano); on the Island run all ten do. The trench changes the physics world enough to tip a marginal spot
elsewhere in the run; neither loss is in or near a tunnel or cutting.

Dead ends: of the runs that went into the ground, the share with no way out within 8 plain pieces was 3/12 to 13/22
on Canyon, 18/26 to 34/45 on Mountain, and 149/150 to 151/152 on Rolling hills, 87/91 to 95/99 on Island. On Rolling
hills (hills at most 5 over the start) and Island no searched or random build found a way through a hill and out
again: plain track only goes down, and their hills are too low and soft for a track to come out below the far side
having had 1.5 of cover; their "cuttings" are mostly track just under the 0.3 clearance. A hand search (four leads
into the Rolling hills, every plain piece, 5 deep) found no way out either. Tunnels there are dead ends in practice:
the "nothing fits" hint and Undo cover it, and the random builder (step 4) should not bore on those maps.

### 2026-12-19: a way out before going in (the exit rule)

The wide check above found that most builds that went into the ground could not come out again (151 of 152 on
Rolling hills): the old rule took any piece into a hill and left the child at a dead end underground.

- **Rule.** A piece that goes into the ground (tunnel or cutting) is accepted only if plain track can come out again
  from its end with the usual clearance, within 60 along the track (`AHEAD.reach`); the same for every further piece
  in the ground. Otherwise the piece is refused as before tunnels ('hill' or 'low'). `bores()` in tunnels.ts; run.ts
  is untouched (its one-line hook is step 1's).
- **Search.** Best-first over plain pieces (straight, curves, S-bends, U-turns; the pieces that can bore) from the
  piece's end, each step laid with the same rules as `Run.check` would use (height, room against the run and the
  search's own path, tunnel rules, 1.8 apart), lazily: a step is only laid when it is taken from the queue. Ordered
  by length so far plus twice an estimate of the way to daylight (`toDaylight`: the nearest grid point, outside the
  start's pad, low enough that falling track could reach it, with a penalty for turning round); a step with no such
  point within reach is dropped without laying it. Budget: 150 steps per candidate, 400 for all the candidates of
  one menu refresh, which share one search (`aheadAll`, per run end, cached until the run changes).
- **Cost.** All pieces checked per menu refresh (tools/dev/checks/tunnel_timing.test.ts, 150 states per map, this
  machine): before, 2.1 to 3.6 ms on average, at worst 14.5 in the ground; now 3.3 to 4.7 ms on average over all
  states, 8.6 to 15.9 on average with the end in the ground, 20 to 24 at worst (Rolling hills' 53 is the first
  check, compiling; it was 58 to 74 before). test/tunnels.test.ts bounds it (60 average, 250 worst).
- **False refusals** (a way out exists but the budget missed it), against a search with 5000 steps, on candidates
  in the ground: Mountain 3 6 of 131, Mountain 0 0 of 76, Mountain 1 14 of 271, Canyon 9 0 of 74, Canyon 5 0 of 206.
  A refusal only means "not that piece here"; it never strands the run.
- **Hint.** In the ground, a refused piece says "No way out of the hill that way. Try another piece." and a dead
  end (should not happen now) "No way out of the hill from here. Tap Delete to back the track out of the hill."
  (no recorded voice yet; the device voice says them).

Wide check again (same settings; dig up to 12 pieces, 600 tries; random walks of plain pieces from where each run
went in, 5 per run, counting walks left with nothing that fits while in the ground):

| Map and seed | Runs built | Went in | No way out | Walks stuck | Kept (with a tunnel) | Races | All home |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Canyon 9 | 24 | 9 | 1 | 0 of 45 | 8 (8) | 72 | 72 |
| Canyon 0 | 19 | 9 | 0 | 0 of 45 | 8 (5) | 72 | 72 |
| Canyon 5 | 16 | 9 | 0 | 0 of 45 | 8 (5) | 72 | 72 |
| Mountain 3 | 13 | 9 | 0 | 0 of 45 | 8 (7) | 72 | 72 |
| Mountain 0 | 9 | 8 | 0 | 0 of 40 | 8 (3) | 72 | 72 |
| Mountain 1 | 9 | 9 | 0 | 0 of 45 | 8 (7) | 72 | 72 |
| Rolling hills 0 | 83 | 9 | 0 | 0 of 45 | 8 (0) | 72 | 72 |
| Rolling hills 1 | 84 | 8 | 0 | 0 of 40 | 8 (0) | 72 | 72 |
| Island 0 | 32 | 11 | 0 | 0 of 55 | 8 (0) | 72 | 72 |
| Island 1 | 27 | 10 | 0 | 0 of 50 | 8 (0) | 72 | 72 |

720 races, all marbles home (3840). The one "no way out" (Canyon 9 run 19) is the check's own dig giving up (12
pieces, 600 tries); an exhaustive search from the same end found a way out (11,210 steps). Rolling hills and Island
now get cuttings and no tunnels in these builds: their hills are too low and soft for track to come out below the far
side; "Runs built" there is high because most leads never get into the ground at all.

### 2026-12-19: the two lost marbles, explained

Island 0 run 112 (Earth, 10 marbles; cutting at samples 225 to 259, the marble left at sample 148): the same race
with the ground re-made in the physics world after the track, but with no trench (the ground exactly as without
tunnels), loses the same marble at the same time and place; with the trench made before the track, all ten get home.
So the trench itself does nothing there: `Sim.setTunnels` removes the ground body and makes it again after the
track's colliders, and the different insertion order changes the contact solving order, which is enough to tip a
marginal spot (chaotic, not a tunnel effect). Over 40 start heights (22 + 0.01 k), Earth, 10 marbles: no tunnels 39
of 40 races clean (the one loss at the same spot, sample ~151), ground re-made 38 of 40, trench 38 of 40 (the same
races and marbles as re-made). Mountain 0 run 26 (Moon, 5): fails with or without tunnels (0 of 40 start heights
clean in every mode; 175 to 191 of 200 marbles lost at the same volcano). Not changed: the failure rate is the same
with and without tunnels (1 and 2 of 40 races), ordinary chaos at a marginal spot; making the trench before the track
would mean changing the order in sim.ts (shared physics) for no gain in the rate.

### 2026-12-19: looks, second pass

Pictures (before and after) in the project files under terrain/tunnels/v2/.

- **Ghost.** One plain tube along each tunnel (front faces only: one layer), in the piece's paint: a flat tint at
  20% with a soft outline rising to about 58% (`ghostFlat`, `ghostRim`), lightened a little toward white. The old
  ghost (the track's own meshes, see-through) is gone, and with it the ground texture showing through it. Marbles in
  a tunnel are drawn as solid bright dots (their paint lightened, a white rim), 1.45 times a marble. Dotted line:
  smaller, paler dots at 60%.
- **Portal.** A thick arch (rounded front edge, 0.55 deep) set 0.25 into a cut face of rock in the portal's plane;
  the ring stands on its front. The ground round each portal is laid again finer (8 to a cell) as two sheets: the
  hill behind the face and the ground in front, with an apron sloping down to the arch's foot; the cut face closes
  the step between them, with a round hole for the lining. Faces steeper than 0.8 are rock (and no sand or snow, laid
  from above). Cut ground (cuttings and portal approaches) is gravel on the floor and rock on its sides, from how far
  the drawn ground moved (`dug` in terrain3d.ts), so no grass streaks in a trench.
- **Ride view.** The lining is cut square at each arch's front; ribs (over the track only, every 1.5), a pale strip of
  light along the crown with the small lamps on it, a disc of daylight just outside each arch facing in (drawn only
  from inside; from outside it is the light at the end of a tunnel). Going in, the lining lightens (up to 1.9 times,
  over the first 6) and the daylight brightens: the eye getting used to the dark (`tunnelEye` sets `deep`; the view
  scales the lining's and daylight's material colors; no light, no post-processing, nothing allocated per frame).
- **Measured:** runs with no tunnel pixel-identical to before these changes (Rolling hills and Mountain, Simple and
  Nice, 4 of 4, robot hidden). Draw calls on the Canyon run: 99 to 101 at Nice from above (was 99 with the old ghost).

Known rough edges: on the Canyon wall the realistic rock still streaks on near-vertical ground (the map's own, not the
tunnel's); a thin edge of the cut face can show beside an arch on a steep side slope (Mountain run 7); in the Desert
skin a cutting's floor is pale sand with stepped edges (the 2-unit grid); in the ride view the eye can leave the tube
for a moment on a tight U-turn (it sits on the track 1.6 behind the marble).

Island: no run in the wide check (16 kept runs on two seeds) or by hand had a tunnel, only cuttings: Island's hills
are too low for track to come out below the far side with 1.5 of cover.

### 2026-12-19: disasters on tunnel runs (checked, no tunnel rules built)

Every disaster (earthquake aimed at the portal piece so the crack crosses the tunnel, flood, tornado, meteor,
wildfire, tsunami, and lightning, eruption, beavers, hail) on the Canyon and Mountain tunnel runs and the Island run
(a cutting; no Island tunnel exists), 10 marbles at Earth, started 4 s into the race (test script, not kept):
no exception, no marble position NaN, every disaster ended (4 to 20 s). After the earthquake the physics ground keeps
the trench: everywhere along the stretches in the ground it stays at least 0.84 below the track (`Sim.setTerrain`
re-applies the tunnels to the cracked ground). After Rebuild (as the game does: ground back, `sim.rebuild()`), a new
race of ten brought all ten home in all 30 cases. Marbles not home after a disaster had left on broken track (one
stopped inside the Mountain tunnel after the meteor); the game's usual clearing applies to them. In the browser
(tools/dev/shots/disaster_shot.cjs, which now takes the start height) the earthquake, tsunami and tornado drew
without errors; the portals stand through all of them (they are not pieces: the disasters' tunnel rules are not
built).

### 2026-12-19: step 6, railway and coaster tunnels

**Built.** Railway lines (rail, long rail, left, right, hill up, hill down) and coaster lines (track, left, right,
hill, drop, lift) go into the ground by the plain track's rules: a tunnel under 1.5 or more of cover over what passes,
a cutting below that; never near water below its level, never deeper than 40 under the ground; never near the start
(the line's own station is above ground: stations, a line's far end, the coaster's loop and the marble track's
machines are never in the ground); two tunnels' linings never meet (a line's and the marble track's too); and a piece
goes in only if the line's own pieces can come out again from its end (railway: within its 60 along, climbing with
hill up and level track; coaster: by an energy forecast along the way out, with lifts and drops). Each line is its own
route in `Tunnels` (after the marble track's samples; `route`, `sizes`), so the marble track's numbers are unchanged
and a run with no line in the ground is exactly as before.

What passes, measured from the rails (`BORES` in tunnels.ts): railway 1.5 each side of the middle (both tracks 0.8
out, a car 0.45 each side of its track and a little room), 1.67 over the rails (a car and its marbles), floor 0.35
under them; coaster 1.27 each side (its car leaning in a turn: `COASTER.room`), 1.87 over the rails (car and riders),
0.35 under. On a slope the top is raised by the lining's pitch (`pitchedTop`), so a lining on a climbing coaster never
pokes out of the hill. The physics trench is 5 each side under a line's tunnel (the plain track's is 3.7), the lids
over it are the hill's own triangles as before; trains and cars are kinematic (they never touch the ground), and a
marble riding one through a tunnel lands on the trench's floor (`Sim.floor`, `along`, and the lift's `aloft` ask the
tunnels: see below).

**Drawn.** A toy railway tunnel mouth: a horseshoe arch in stone gray with a brick-red band round the mouth, set
into a cut face of rock as plain track's is; the coaster's cream with a band in the coaster's paint. The lining is a horseshoe (round top, straight
sides, flat floor), with ribs, the strip of lights and the daylight disc as for plain track. No posts, lattices or
catwalks inside a tunnel (a coaster's catwalk stops at the portal; a lift in a tunnel has no walkway); in a cutting
they stand on its floor. Over a line's tunnel the drawn hill is kept at least 1.4 over the lining (`raiseAt`), a
little higher than the map where the hill falls away to one side. Ghost: a faint tube along each rail of a railway, one
along the coaster's rails, and the trains and coaster cars in a tunnel as faint boxes (`VehicleGhosts`, one instanced
mesh); marbles in them as the plain track's bright dots.

**Ride view.** The coaster's ride view goes through the tunnel with the lining, ribs, lights and daylight, and the
eye's getting used to the dark (`lineDeep`). There is no train ride view (none existed before). The Ride button for
the marble track stays as it was (shown for plain-track tunnels).

**Different from the design, and why.**
- The coaster's loop never goes into the ground (a loop in a tunnel would need a lining 6 high; not worth it).
- The coaster's way out is an energy forecast (`coasterQ`: the forecast's own losses, lift to chain speed, a drop
  gains, a hill needs speed), not the full coaster physics: close enough to refuse a piece whose line would stall in
  the ground; the real forecast (`run.coasterWith`) still refuses as before when the built line is too slow.
- The hill over a line's tunnel is raised a little where needed (above), so the drawn ground differs from the map
  there; the physics ground does not (lids are the map's own).

**Shared physics files, every changed line.** `src/core/sim.ts` line 56 (`along` takes the tunnels, default null),
line 60 (`along` asks `tunnels.floorAt` when given), line 163 (`Sim.floor` takes an optional height and asks
`tunnels.floorAt` with it); `src/core/machines.ts` line 1219 (the lift's `aloft` passes the marble's height to
`sim.floor`). Without a tunnel the numbers are the same as before (floorAt is the ground's height outside a trench).
`run.ts`, `pieces.ts`, `sweep.ts` unchanged.

**Checks.** test/lineTunnels.test.ts (9): a railway and a coaster through a ridge make route-1 portals and are refused
('hill') with tunnels off; stations, the far ends and the loop are refused in the ground; linings apart; way-out walks
(railway and coaster) never left stuck in the ground; the trench under lines and lids over linings; 10 marbles ride a
railway and a coaster through a tunnel on Jupiter, Earth and Moon, all home. Wide check below.

**Wide check** (tools/dev/checks/line_tunnels.test.ts; Rolling hills 0 and 1, Island 0 and 1, Canyon 9 and 0,
Mountain 3 and 0; 6 kept runs a map and kind; a race at Jupiter, Earth and Moon with 1, 5 and 10 marbles on each):

| | runs kept | with a tunnel | with a cutting | races | marbles home | no way out | dead ends | walks stuck |
|---|---|---|---|---|---|---|---|---|
| Railway, tunnels on | 47 | 10 | 47 | 423 | 2256 of 2256 | 3 of 54 entered | 0 | 0 of 270 |
| Railway, tunnels off (same builder) | 48 | - | - | 432 | 2304 of 2304 | - | - | - |
| Coaster, tunnels on | 48 | 14 | 48 | 432 | 2304 of 2304 | 0 of 50 entered | 0 | 0 of 250 |
| Coaster, tunnels off | 48 | - | - | 432 | 2304 of 2304 | - | - | - |

Every race clean, no marble lost to the ground, water or stranded, with or without tunnels. "No way out": the
check's own builder (at most 12 more pieces, 600 tries) did not get a railway out of the ground after going in (Rolling
hills 1 twice, Canyon 9 once), though the look-ahead had found a way: its search may use pieces in an order the builder
did not try; no state with nothing that fits was met (dead ends 0), and a child's random walk of the line's pieces from
where it went in never got stuck in the ground. Island gets railway tunnels on seed 0 (2 runs), coaster on seed 0 (1).

**Drawn hill over a line's tunnel.** First pictures showed a bare, flattened shelf over the first few units of each
line tunnel: the cuttings' sides (5 wide for lines) reached over the tunnel and cut the hill down to the lining's
keep. Now the hill over a line's tunnel is never cut, only raised (`drawnAt`), and ground that was raised keeps the
map's own look (terrain3d.ts: `dug` below 0 is not bare). Plain track's drawing is unchanged.

**Cost.** The Canyon railway run at Nice, from above a cutting: 128 draw calls, 119 without the tunnels' meshes (+9:
portals, bands, lining, daylight, lights, dots, ghosts, patches); 550k triangles, 461k without. Line tunnels add no
light and allocate nothing per frame (the vehicle ghosts are one instanced mesh, updated in place). The piece menu
on a line in the ground (every piece checked, as after each change): about 9 ms on average, 34 at worst, against 7
above ground (test/lineTunnels.test.ts, this machine).

Pictures: /mnt/project-files/terrain/tunnels/v3/ (step6-*).

### 2026-12-19: step 4, tunnels on random runs (nothing to build)

There is no random run builder a player meets. What builds runs at random: the 30 random runs in
test/pieces.test.ts (on Flat, where nothing is ever in the ground), the chaos tool (tools/chaos/physics.chaos.ts) and
the terrain wide check (tools/dev/checks/terrain_wide.test.ts), both pinned with `noTunnels` and left so (their
numbers were measured without tunnels); this note's wide checks (tools/dev/checks/tunnels.test.ts,
line_tunnels.test.ts) are the random builders that do use tunnels. The dice on the land panel ("another land of this
map", `roll` in terrain.ts) only change the ground: the run is laid on it by the same rules as a hand-built one, so it
gets tunnels wherever the rules make them, already. The owner's answer 5 ("seldom, one or two a run at most") is kept
for when a random builder for players is made: give it the plain track's rules, steer it away from the ground unless
a hill is in the way, and stop it going in again after its second tunnel. Pinned layouts unchanged.

### 2026-12-19: step 5, the disasters' tunnel rules

**The rule.** A point is in a tunnel when it is inside a tunnel's lining (`Tunnels.inside`: alongside a stretch
between two tunnel samples, within the lining's half width and 0.4, between the trench floor and the top of what
passes and 0.4). A cutting is open to the sky. The sky and the surface reach only the points of a piece outside
tunnels (`openPointsOf` in disasters.ts); a piece with any such point is hit as before and breaks whole (as pieces
always do), so a portal's piece, partly in the tunnel, can break; a piece wholly in a tunnel (`exposed` leaves it out)
cannot. The ground and water reach every point. Marbles in a tunnel (`sheltered`) feel no blast, jolt or wind. A
railway or coaster line still breaks whole when any of it is hit (one machine runs it), its tunnel part with it. With
no tunnel every point is open and every disaster is exactly as before (same random numbers, same targets).

| Disaster | Inside a tunnel |
|---|---|
| Meteor | Goes for a piece in the open. Aimed at one wholly in a tunnel, it lands on the hill over that piece's middle: a crater on the hill, the tunnel whole; it breaks only open pieces within its blast (3), not the target or its neighbors. Its shove does not reach marbles inside. |
| Lightning | Strikes the highest open points; never a piece wholly inside; its jolt does not reach marbles inside. |
| Tornado | Crosses through an open piece and breaks what its core passes over in the open; its wind does not reach marbles inside. |
| Wildfire | Starts in and spreads through pieces in the open only (fire needs air); it can jump past a tunnel as it jumps between any pieces near each other. |
| Hail, candy storm | Stones and sweets fall over open pieces; real bodies, they land on the hill (its lids) and never get in. The candy storm's giant jawbreaker is the meteor's rule without the aimed landing on the hill (aimed at a piece inside, it picks an open one). |
| Eruption | Bombs land on open pieces, break by open points; their shove does not reach marbles inside. |
| Beavers | Go only for pieces in the open (they walk on the ground). |
| Earthquake | Shakes every marble, in tunnels too. The collapse share is drawn from open pieces (a piece in the rock does not fall). A crack crossing a tunnel breaks the pieces there, tunnel or not; the physics ground is the crack's trench and the tunnel's together (`Sim.setTerrain` lays the tunnels again on the cracked ground); the portals stay; the ghost shows the gap (`ghostBroken`). |
| Flood (not offered in the game) | Its water line is one height: it fills every tunnel below it, as if through the ground. Track whose lowest point is under it washes out, tunnel track too. A flood aimed (at random) at track in a tunnel rises from the tunnel's floor, not the hilltop. Marbles under the water in a tunnel float up against the lining and are counted out where they are (today's rule, `Sim.afloat`), seen as ghost dots through the hill; nothing is washed out of a portal. |
| Tsunami | Its water reaches every point under it, tunnels too, as for the flood; marbles in it are floated and pushed as anywhere. |

Portals are not pieces: every disaster leaves them standing (a crater or a crack can be drawn over one). Rebuild puts
everything back (the ground, the track, the ghost whole). After a break, railway and coaster posts stand on the ground
as drawn with the cuttings, as when the run is laid (view.ts `setBroken`; it used the map's ground before).

**Different from the design.** The flood's water does not have to find a way in through a portal: one water line for
the whole board (as the flood always was). The meteor on the hill can still break a portal's piece within its blast.

Tests: test/tunnelDisasters.test.ts (a plain-track run through a plateau, three pieces wholly in the tunnel): the
rule's points and pieces, and none change with no tunnel; meteor, lightning, tornado, wildfire, eruption, beavers,
candy and hail on six seeds each never break the buried pieces; a meteor aimed at one lands on the hill and breaks
nothing; the earthquake never dooms buried pieces, its crack through the tunnel breaks the piece there, the physics
ground under the tunnel is never above either trench, and after Rebuild ten marbles all come home; the flood on
twelve seeds washes out every piece under its line (the tunnel's too, on some seeds) and never rises from the hilltop.

Pictures: /mnt/project-files/terrain/tunnels/v3/step5-* (every disaster on a Canyon run with a plain-track tunnel,
Meadow at Simple and Nice and Snow at Nice: before, during, after, and after Rebuild; one sheet per scenery, rows in
the order meteor, lightning, earthquake, tornado, flood, flood on the tunnel, hail, beavers, wildfire, tsunami,
eruption, candy). tools/dev/shots/disaster_shot.cjs takes `focus: 'tunnel'` and `rebuild`.

### 2026-12-25: portals on steep side slopes, and the ride view kept in the bore

- **The sliver.** On a steep side slope the sky showed through thin gaps beside an arch: the cut face, the hill over it
  and the finer ground round them were separate sheets that only overlapped, and on steep ground two sheets sampled at
  different points stand apart. The finer ground is now one skin (`portalPatches`): its triangles are split along each
  portal's plane, the points on the plane are made once for each side, and the cut face is laid between those very
  points, so there is nothing to see through but the mouth, however steep the slope (also where two cut faces cross).
  The hill behind an arch comes up to the arch where it falls away to one side (a bank along its round top, then down at
  45 degrees; `BANK`). The arch's hole is a little wider than the lining, which leans in it on sloped track (it cut
  shards out of the lining's floor), and the ring a little thicker to cover that. The same code serves plain track,
  railway and coaster portals. Drawing only; the physics ground is unchanged.
- **Ride view.** Measured on six runs (Mountain 3 and Canyon 9, one race each, 60 frames a second, camera against the
  lining and the drawn hill). Before: the camera was inside the hill but outside the lining in frames of four of the six
  races, up to 4 from the bore's middle, because it began gliding down from outside only 5 units before the portal and
  because a new leader deep in a tunnel made it glide through the hill; and it stepped 0.2 at a time (a whole track
  sample). Now: 0 such frames on all six, with Follow and with "Follow from behind"; the change of its step from frame to
  frame is at most 0.04 (was 0.22). How: `src/ridePlace.ts` keeps the marble's place as a smooth fraction of a sample and
  carries on for 0.6 s when the marble hops clear; `tunnelEye` begins a second ahead; and a ride that begins or ends deep
  in a tunnel is a cut, not a glide (`View.rideView`). "Follow from behind" uses the same place.
- **Tests:** test/tunnelRide.test.ts (the eye inside the lining through a race, for plain track and the coaster; the patch
  welded and checked for holes on a plain, a railway and a coaster run).
- **Not checked:** an iPad. The rock photo still streaks on steep ground beside some line portals, and the 2-unit grid's
  jagged rock patches in front of a line's portal (Mountain) are as before.

### 2026-12-25: a test scene for tunnels, towers and passers-by

- **Test scenes** plays a fourth scene after Small, Medium and Large: **Tunnels** (`TEST_SCENES[3]`, src/testScenes.ts), on the Mountain from a start 18 high: a tunnel of plain track (all ten marbles are in it from about 13 s), a railway tunnel with its trains, tall towers, and passers-by (`passers`, a seed: `Wander.stage` brings the same party of each kind on every play, near the run; two unicorns and a gummy snake on Candy, three deer and two rabbits on Meadow; the other scenes keep whoever comes by chance). 20 seconds, same report, one more row. The first three scenes and their timing are unchanged. The four take about 85 seconds and the getting ready.
- **What costs what** plays the Tunnels scene seven times after the Medium scene's fifteen: "No tunnel ghosts", "No towers", "No passers-by", each between two plays of "Tunnels, all on" (`TUNNEL_COSTS`; `View.probe` 'no-ghosts', 'no-towers', 'no-passers'). About a minute longer, three in all. No row for tree stand-ins: they were not built (SCENERY.md, same date).
- **What a frame of it asks** (headless, Nice, 900x675, ratio 1, at 19 s; draws and triangles, shadow pass included): Meadow 439 and 673k; without ghosts 437 and 669k, towers 434 and 668k, passers-by 433 and 662k. Candy 450 and 757k; 448 and 753k, 445 and 753k, 439 and 721k. For scale, in the same headless report on Candy: Large 297 and 1,037k. Frame rates there say nothing about an iPad.
- **Fixed on the way:** after any test the player's run came back starting 10 high whatever its height had been (new runs start at 18); `restore` in main.ts now keeps the start height.
- **Seen, not fixed (older than this work: the same on the version before it):** on the Mountain the hill over a line's tunnel can show a speckle of small rock triangles where the ground between two cuttings is only just steep enough for rock; plainest on Candy.
- **Not checked:** an iPad (that is what the scene is for). Both tests were played through headless, Test scenes on Candy at Nice and What costs what on Meadow at Simple, with the new rows in place.

### 2026-12-25: rock streaks at portals and rock speckle over a tunnel, fixed

Both came from how the finer ground round a portal (`portalPatches`) was colored; its shape is unchanged.

- **Streaks in front of (and just above) a portal.** The finer ground took its rock, sand and snow weights from the grid
  points 2 apart round it. Those see the step at a portal's cut face as one steep slope, so level ground beside the arch
  got rock; the rock photo is laid from the sides, so on level ground it smears.
- **Speckle on the hill over a tunnel, and saw teeth along the rock's edges.** Rock was added again by each finer point's
  own normal. Where the hill is not cut the finer ground is the grid's flat triangles again, so one triangle a little
  steeper than its neighbor came out rock and the other not. Plainest on Candy, whose rock is dark on a pale ground.
- **Now** each point is colored for the surface drawn there: the map's own look (as if nothing were cut) where the hill
  is not cut, level dug ground (gravel, or snow up high) on a floor, and rock by the surface's steepness, measured over
  0.75 to each side on the point's own side of the portal's plane. Toward the patch's edge it fades into the ground mesh's
  own colors and normals, so no line shows there. `buildGround` hands over the two looks (`GroundLooks`, in the ground's
  `userData.looks`, only when cells are left out) and works out the normals before it leaves those cells out.
- **Measured:** Flat and Rolling hills, Meadow at Nice, robot hidden: 0 pixels differ from before. The Canyon coaster run:
  the same draw calls and triangles as before. Nothing in the shaders or the physics changed.
- **Pictures:** tunnel_shot.cjs takes `now` (holds the clock and the random numbers). The game's light follows the time of
  day, so without it two pictures of the same code differ all over.
- **Test:** test/tunnelRide.test.ts (level ground by a portal is not rock; the uncut hill has the map's own rock).
- **Still there:** a cutting's sides away from the portals are on the 2-unit grid as before; small snowy flecks at the end
  of a cut face where two trenches cross; the Canyon's own steep walls still streak at their rims (the map's, not a tunnel's).
- **Not checked:** an iPad.

### 2026-12-25: the sides of cuttings, and the flecks at the end of a cut face, fixed

- **Saw teeth and shards: the cause.** Away from the portals a cutting was drawn, and its rock and snow chosen, on the
  2-unit grid. The dug ground also ended in sheer drops (up to about 3.5) where a trench's reach stops or meets the hill
  kept over a line's tunnel, and the hill just behind a line's portal was cut away on the outside of a bend.
- **Flecks: the cause.** Not a sliver of ground, but wrong colors. Between two portals' planes a point had one neighbor
  left to measure steepness from and came out level (snow on a wall); points where a cut face tapers out were joined to
  the floor's; and points a hair in front of a slightly askew plane read the hill's height.
- **Now** `portalPatches` also covers every cutting, 4 points to a grid cell (`TUNNEL3D.fineCut`; portals keep 8), and the
  two are stitched where they meet. Sheer ends are 2:1 banks, and the hill behind a line's portal is kept. This is drawing
  only: src/core/tunnels.ts, the physics, the shaders and the lights are unchanged.
- **Seen in the pictures:** the sides now show more bare rock than before, where the coarse grid had blurred it to snow.
- **Measured:** Flat and Rolling hills, Meadow at Nice, robot hidden: 0 pixels differ. Draw calls the same; triangles
  +1.4% (Meadow), +1.3% (Candy), +0.7% (Canyon coaster). Building the ground of the Tunnels scene, headless: 210 to 300 ms
  before, 345 to 430 after, on each rebuild of a run with tunnels.
- **Tests:** test/tunnelRide.test.ts, "the ground along a cutting" (all three fail on the version before).
- **Still there:** small snowy ledges on the ridge beside the railway portal; soft teeth about half a unit long on Candy's
  rock edge close up; rock streaks low beside the railway; the Canyon's own steep walls streak at their rims.
- **Not checked:** an iPad; the disasters' cracked ground, Simple and Best, and the other skins in pictures.

### 2026-12-25: "Follow from behind" jumping outside tunnels (measured, nothing changed)

Camera movement per frame, 60 steps a second, drawing left out, the first six frames not counted. "Old" is 228edbfa, the
version before the ride-view work (the mode does not exist in 6e52162); "new" is b199cac8.

| Test scene | Old: largest, frames of 3 or more | New: largest, frames of 3 or more |
| --- | --- | --- |
| 1 (no tunnel) | 10.7, 53 | 10.4, 28 |
| 2 | 10.7, 31 | 10.2, 20 |
| 4, Tunnels | 88.0, 33 | 88.3, 18 |

- **What they are:** another marble is followed (the leader changes); a marble leaves or rejoins the track at a toy; and
  gaps in the track's samples at machines (8.6 to 10.8 in scenes 1 and 2, 86.8 over the railway), which the eye crosses
  six samples behind the marble.
- **New, and meant:** a ride view that starts more than 30 away now goes straight there; it used to glide.
- **So** they are older than the ride-view work or meant, and no code was changed. A smoother crossing of the gaps would
  be a change to what the mode does.

### 2026-12-25: the look of cutting sides, chosen by the owner

- **Chosen** (of today's, bare rock with a smooth edge as above, and this): the hill's own grass, snow or icing runs down a
  cutting's sides; gravel or snow on the floor; rock only on what is steeper than the sides (the face round a portal).
  Same shape and smooth edge as in the note above. Pictures: project files, terrain/cuttings/options/.
- **Cost.** Along a cutting each point asked every piece of the route; now each grid cell keeps a short list of those that
  can matter there, best first (`Tunnels.near`), with the very same result (compared point for point). Building the finer
  ground, headless in Node, medians of three runs: Tunnels scene 246 to 271 ms before the finer sides, 329 to 349 now;
  Canyon coaster 227 to 331 before, 255 to 305 now.
- **The Tunnels race "8 home against 10"** is not a loss. Twelve races with shuffled starting spots, physics only, on main:
  all ten home every time, the last at 124 or 141 s, by which trip of the train it catches. A count before that is short.
