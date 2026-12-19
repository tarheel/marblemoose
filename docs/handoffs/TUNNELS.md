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
