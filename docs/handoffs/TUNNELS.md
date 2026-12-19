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
