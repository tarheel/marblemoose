import * as THREE from 'three';
import type { Terrain } from './core/terrain';
import type { Palette } from './core/scenery';

/**
 * Drawing shaped ground: one mesh over the terrain's grid, cut into triangles exactly as `height()` and the physics cut
 * it, colored per vertex (grass that is lighter on the tops and deeper in the hollows, rock on steep slopes), with the
 * game's usual faint grid on it; and the level ground beyond the grid as a frame round it. No textures besides the grid.
 * The colors come from the scenery skin's palette (src/core/scenery.ts): Meadow's are the ground's first colors.
 */

/** Slopes (rise over run) where grass gives way to rock. */
const ROCK_FROM = 0.5, ROCK_FULL = 0.8;
/** Sand by the water's edge (up to this far above it), snow up high (from this height above the start, full 3 higher). */
const SAND_UP = 0.6, SNOW_FROM = 12;
/** Light tops and deep hollows: height above or below the ground's average within BLUR grid points, for full color. */
const RELIEF = 3, BLUR = 10;

/** The grid's heights averaged over a square `r` points each way (two passes of a running box sum). */
function blur(h: Float32Array, n: number, r: number): Float32Array {
  const a = new Float32Array(n * n), b = new Float32Array(n * n);
  for (let pass = 0; pass < 2; pass++) {
    const src = pass ? a : h, dst = pass ? b : a;
    for (let line = 0; line < n; line++) for (let i = 0; i < n; i++) {
      let sum = 0, cnt = 0;
      for (let d = Math.max(0, i - r); d <= Math.min(n - 1, i + r); d++) { sum += pass ? src[d * n + line] : src[line * n + d]; cnt++; }
      if (pass) dst[i * n + line] = sum / cnt; else dst[line * n + i] = sum / cnt;
    }
  }
  return b;
}

/** Grid squares are this wide, as on the flat ground. */
const TILE = 5;

const smooth = (a: number, b: number, x: number) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };
/** A small fixed speckle per grid point, so the grass is not one flat color. */
const speckle = (i: number, j: number) => { let h = Math.imul(i * 374761393 + j * 668265263, 1274126177); h ^= h >>> 13; return ((h >>> 0) % 1000) / 1000 - 0.5; };

export function buildGround(terrain: Terrain, tile: THREE.Texture, palette: Palette): THREE.Group {
  const GRASS = new THREE.Color(palette.grass), GRASS_LOW = new THREE.Color(palette.grassLow), GRASS_HIGH = new THREE.Color(palette.grassHigh);
  const ROCK = new THREE.Color(palette.rock), SAND = new THREE.Color(palette.sand), SNOW = new THREE.Color(palette.snow);
  const BED = new THREE.Color(palette.water).lerp(new THREE.Color(palette.grassLow), 0.35).multiplyScalar(0.55);
  const group = new THREE.Group(), g = terrain.grid!;
  const n = g.n, h = g.h, pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2);
  const c = new THREE.Color(), near = blur(h, n, BLUR);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, x = g.x0 + i * g.cell, z = g.z0 + j * g.cell, y = h[k];
    pos[3 * k] = x; pos[3 * k + 1] = y; pos[3 * k + 2] = z;
    uv[2 * k] = x / TILE; uv[2 * k + 1] = z / TILE;
    // Steepness from the neighbors on each side.
    const hx = (h[j * n + Math.min(n - 1, i + 1)] - h[j * n + Math.max(0, i - 1)]) / (2 * g.cell);
    const hz = (h[Math.min(n - 1, j + 1) * n + i] - h[Math.max(0, j - 1) * n + i]) / (2 * g.cell);
    const slope = Math.hypot(hx, hz);
    // Tops lighter, hollows deeper: measured against the ground's average round about, so it works on every map.
    const rel = y - near[k], up = smooth(0, RELIEF, rel), down = smooth(0, RELIEF, -rel);
    c.copy(GRASS);
    if (up > 0) c.lerp(GRASS_HIGH, up);
    if (down > 0) c.lerp(GRASS_LOW, down);
    c.lerp(ROCK, smooth(ROCK_FROM, ROCK_FULL, slope));
    if (y < terrain.water + SAND_UP) c.lerp(SAND, 1 - smooth(terrain.water + SAND_UP * 0.15, terrain.water + SAND_UP, y));
    // Under the water the bed darkens with depth, so the water looks deeper in the middle.
    if (y < terrain.water) c.lerp(BED, 0.75 * smooth(0, 1.6, terrain.water - y));
    if (y > SNOW_FROM) c.lerp(SNOW, smooth(SNOW_FROM, SNOW_FROM + 3, y) * (1 - smooth(ROCK_FULL, ROCK_FULL + 0.4, slope)));
    c.multiplyScalar(1 + speckle(i, j) * 0.08);
    col[3 * k] = c.r; col[3 * k + 1] = c.g; col[3 * k + 2] = c.b;
  }
  // Each cell as two triangles split along (i, j + 1)-(i + 1, j), as terrain.ts's gridHeight and Rapier's heightfield do.
  const idx = new Uint32Array((n - 1) * (n - 1) * 6);
  let q = 0;
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, cc = a + n, d = cc + 1;
    idx[q++] = a; idx[q++] = cc; idx[q++] = b;
    idx[q++] = b; idx[q++] = cc; idx[q++] = d;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  const map = tile.clone(); map.repeat.set(1, 1); map.needsUpdate = true;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: 0.95 });
  const land = new THREE.Mesh(geo, material); land.receiveShadow = true;
  group.add(land);

  // The level ground beyond the grid: four big rectangles round it, in plain grass.
  const far = 3000, x0 = g.x0, x1 = g.x0 + (n - 1) * g.cell, z0 = g.z0, z1 = g.z0 + (n - 1) * g.cell, y = terrain.outer;
  const rects = [[-far, -far, far, z0], [-far, z1, far, far], [-far, z0, x0, z1], [x1, z0, far, z1]];
  const fp: number[] = [], fu: number[] = [], fc: number[] = [], fi: number[] = [];
  for (const [ax, az, bx, bz] of rects) {
    const base = fp.length / 3;
    for (const [x, z] of [[ax, az], [bx, az], [ax, bz], [bx, bz]]) { fp.push(x, y, z); fu.push(x / TILE, z / TILE); fc.push(GRASS.r, GRASS.g, GRASS.b); }
    fi.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
  fg.setAttribute('uv', new THREE.Float32BufferAttribute(fu, 2));
  fg.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
  fg.setIndex(fi); fg.computeVertexNormals();
  const plain = new THREE.Mesh(fg, material); plain.receiveShadow = true;
  group.add(plain);
  if (terrain.water > -Infinity) group.add(buildWater(terrain.water, palette));
  return group;
}

/**
 * The water: one see-through sheet at the map's water level, reaching as far as the ground does. Wherever the ground is
 * higher it is simply hidden under it, so ponds, rivers, lakes and the sea are all the same sheet. It is drawn after the
 * ground and writes no depth, so marbles floating in it show through, tinted, below the line.
 */
export function buildWater(level: number, palette: Palette): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(6000, 6000);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: palette.water, transparent: true, opacity: 0.78, roughness: 0.2, metalness: 0.05, depthWrite: false });
  const water = new THREE.Mesh(geo, mat);
  water.position.y = level; water.receiveShadow = true; water.renderOrder = 1;
  return water;
}
