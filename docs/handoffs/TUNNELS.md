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
