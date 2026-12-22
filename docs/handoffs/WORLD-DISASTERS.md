# World disasters

Five disasters that belong to a place: a UFO (Moon), an avalanche (Snow on the Mountain or Summit), a sandstorm (Desert),
the Great Red Storm (Jupiter) and a sinkhole (everywhere). Approved by the owner on 2026-12-22 with the wider list of
disaster improvements. The shared parts (sirens, end card, replay, Rebuild played backward) are in
[DISASTERS.md](DISASTERS.md).

## Where things are

- `src/core/world/`: the rules and physics, no drawing. `list.ts` has the names, where each is offered and the `world`
  events; `index.ts` starts one. One file each: `ufo.ts`, `avalanche.ts`, `sandstorm.ts`, `redstorm.ts`, `sinkhole.ts`.
  Every number worth tuning is in the constant at the top of the file.
- `src/world3d/`: the drawing, one file each, and `sounds.ts`. `stage.ts` is all they may use of the other disasters'
  drawing (puffs, clods, knocking props over, the one point light, cutting the ground).
- Hooks: `isWorld` in `core/disasters.ts` (`offered`, `startDisaster`), `SIRENS`; `this.world` in `disasters3d.ts`;
  `worldSound` in the event loop of `main.ts`; `View.haze` (dust in the air) in `view.ts`.
- `test/worldDisasters.test.ts`.

## What each does

- **UFO**: flies in, hovers, and its beam lifts the target piece whole and any marbles in reach. It drops the piece and all
  the marbles but the first, which rides off in the dome beside the pilot. That marble is out of the race.
- **Avalanche**: a crack, then the slab goes. It follows the slope from above the target, buries low pieces, sweeps up
  to three high ones near its middle off their posts, and carries marbles along. The snow it leaves is real ground
  (`gridTerrain` and `sim.setTerrain`) until Rebuild. It prefers pieces over a steep slope.
- **Sandstorm**: a dust wall comes from upwind; then eight seconds of wind pushes marbles off open track, with three
  gusts. Each gust brings down a tall piece (the target first), so it does something without a race on too.
- **Great Red Storm**: a wheel of cloud drifts across the run. Marbles on open track go round in it, light pieces are lifted, carried
  round and let go. How high it carries things follows the target's height, as runs stand up to 16 off the ground.
- **Sinkhole**: a ring crack, then the ground drops and the piece over it slides in. The hole is real ground too.

## Learned

- A see-through piece of track does not write depth, so anything see-through drawn after it covers it even when it
  is behind. The dust wall and the snow's powder are drawn before the track (`renderOrder` below 0); the wall also has a
  pass that writes only depth, so what is inside it is hidden.
- The fog is not tone mapped. A sky shell that has to match it needs `toneMapped: false`.
- The hole's sides are a painted texture, not vertex colors: too few points to show layers.
- Pieces are carried with `Disaster.held`, which came with the creature disasters.
- Pictures: `tools/dev/shots/disaster_shot.cjs` can now run a race first (`race`) and set the time of day (`time`).
