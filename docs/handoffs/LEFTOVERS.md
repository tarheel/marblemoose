# Small leftovers: notes (stream/leftovers)

2026-12-17, project thread "Finish the small leftovers".

- **Wishing well roof, crank and bucket: done.** Looks only. New `MeshData.decor` flag: `Sim.setTrack` skips it (no collider), `view.ts` draws it opaque (or see-through with `clear`). `wellRoof()` in `src/core/pieces.ts`: two posts outside the rim on the sides away from the track, an axle with a crank handle, a gabled roof (see-through, so the spiral can still be watched from above), and a bucket on a rope hung above the rim wall. Tapping any of it selects the piece. No new room blobs were added, so layouts and the random-run tests are unchanged.
- **Rounder bullfrog: done.** Looks only (`frogView` in `src/machines3d.ts`): the jaw's solid is still the same boxes; over them a half-egg underside, domed cheeks on the side walls and rolled rails along the wall and lip tops.
- **Ferris wheel throughput: not done.** It is physics (bucket spacing or wheel speed) and touches machines.ts; needs its own careful pass with the wide checks.
