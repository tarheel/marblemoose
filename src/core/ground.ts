import type RAPIER_NS from '@dimforge/rapier3d-compat';
import type { Terrain } from './terrain';

type Rapier = typeof RAPIER_NS;

/**
 * Lays the ground's solid on `body`, which stands at (0, terrain.outer - 1, 0): on Flat one huge box with its top at
 * height 0; on shaped ground a heightfield over the grid (heights column by column, rows along z), and the level ground
 * beyond it as four boxes round it, so the boxes do not fill the hollows. `grid`: the shape, if not the terrain's own
 * (with a tunnel's trench). `solid` makes each collider (its friction and bounce are the caller's).
 */
export function layGround(RAPIER: Rapier, terrain: Terrain, solid: (d: RAPIER_NS.ColliderDesc) => void, grid = terrain.grid) {
  const g = grid;
  if (!g) { solid(RAPIER.ColliderDesc.cuboid(5000, 1, 5000)); return; }
  const cells = g.n - 1, span = cells * g.cell, hf = new Float32Array(g.n * g.n);
  for (let iz = 0; iz < g.n; iz++) for (let ix = 0; ix < g.n; ix++) hf[iz + ix * g.n] = g.h[iz * g.n + ix] - (terrain.outer - 1);
  solid(RAPIER.ColliderDesc.heightfield(cells, cells, hf, { x: span, y: 1, z: span }, RAPIER.HeightFieldFlags.FIX_INTERNAL_EDGES)
    .setTranslation(g.x0 + span / 2, 0, g.z0 + span / 2));
  const far = 5000, mid = (g.x0 + span / 2), half = span / 2;
  solid(RAPIER.ColliderDesc.cuboid(far, 1, (far - half) / 2).setTranslation(mid, 0, mid - half - (far - half) / 2));
  solid(RAPIER.ColliderDesc.cuboid(far, 1, (far - half) / 2).setTranslation(mid, 0, mid + half + (far - half) / 2));
  solid(RAPIER.ColliderDesc.cuboid((far - half) / 2, 1, half).setTranslation(mid - half - (far - half) / 2, 0, mid));
  solid(RAPIER.ColliderDesc.cuboid((far - half) / 2, 1, half).setTranslation(mid + half + (far - half) / 2, 0, mid));
}
