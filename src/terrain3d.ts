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
/** Sand by the water's edge (up to this far above it), snow up high (from this height above the start, full 3 higher; a map may set its own: terrain.snow). */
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

/**
 * The shaped ground. With `real` (the realistic Meadow's ground material, from realGround below), the mesh wears it
 * instead of the palette's colors and grid: the same mesh, with the photo textures blended by the same weights.
 */
export function buildGround(terrain: Terrain, tile: THREE.Texture, palette: Palette, real: THREE.Material | null = null): THREE.Group {
  const GRASS = new THREE.Color(palette.grass), GRASS_LOW = new THREE.Color(palette.grassLow), GRASS_HIGH = new THREE.Color(palette.grassHigh);
  const ROCK = new THREE.Color(palette.rock), SAND = new THREE.Color(palette.sand), SNOW = new THREE.Color(palette.snow);
  const BED = new THREE.Color(palette.water).lerp(new THREE.Color(palette.grassLow), 0.35).multiplyScalar(0.55);
  const group = new THREE.Group(), g = terrain.grid!;
  const n = g.n, h = g.h, pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2);
  // For the realistic ground: a shade per point (light tops, deep hollows, the bed under water) and the weights of rock
  // and of sand or snow, which pick the photos.
  const tint = real ? new Float32Array(n * n * 3) : null, splat = real ? new Float32Array(n * n * 4) : null;
  const c = new THREE.Color(), near = blur(h, n, BLUR), snowAt = terrain.snow ?? SNOW_FROM;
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
    if (y > snowAt) c.lerp(SNOW, smooth(snowAt, snowAt + 3, y) * (1 - smooth(ROCK_FULL, ROCK_FULL + 0.4, slope)));
    c.multiplyScalar(1 + speckle(i, j) * 0.08);
    col[3 * k] = c.r; col[3 * k + 1] = c.g; col[3 * k + 2] = c.b;
    if (tint && splat) {
      const rock = smooth(ROCK_FROM, ROCK_FULL, slope);
      const sand = y < terrain.water + SAND_UP ? 1 - smooth(terrain.water + SAND_UP * 0.15, terrain.water + SAND_UP, y) : 0;
      const snow = y > snowAt ? smooth(snowAt, snowAt + 3, y) * (1 - smooth(ROCK_FULL, ROCK_FULL + 0.4, slope)) : 0;
      // Tops a little lighter and drier, hollows a little darker and lusher; darker with depth under water.
      const bed = y < terrain.water ? 1 - 0.6 * smooth(0, 1.6, terrain.water - y) : 1, s0 = (1 + 0.1 * up - 0.16 * down) * bed;
      tint[3 * k] = s0 * (1 + 0.05 * up); tint[3 * k + 1] = s0; tint[3 * k + 2] = s0 * (1 - 0.06 * up);
      // The third weight says which photo the second is: snow from a little below the snow line (no accent there), else sand.
      splat[4 * k] = rock; splat[4 * k + 1] = Math.max(sand, snow); splat[4 * k + 2] = y > snowAt - 8 ? 1 : 0;
    }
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
  let material = real;
  if (!material) { const map = tile.clone(); map.repeat.set(1, 1); map.needsUpdate = true; material = new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: 0.95 }); }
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
  if (real && tint && splat) {
    geo.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    geo.setAttribute('splat', new THREE.BufferAttribute(splat, 4));
    // The level ground beyond: plain grass, full shade, no rock.
    fg.setAttribute('tint', new THREE.Float32BufferAttribute(new Float32Array(16 * 3).fill(1), 3));
    fg.setAttribute('splat', new THREE.Float32BufferAttribute(new Float32Array(16 * 4), 4));
  }
  if (terrain.water > -Infinity) group.add(buildWater(terrain.water, palette, !!real));
  return group;
}

/**
 * The water: one see-through sheet at the map's water level, reaching as far as the ground does. Wherever the ground is
 * higher it is simply hidden under it, so ponds, rivers, lakes and the sea are all the same sheet. It is drawn after the
 * ground and writes no depth, so marbles floating in it show through, tinted, below the line.
 */
const WATER_ROUGH_REAL = 0.8;

export function buildWater(level: number, palette: Palette, real = false): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(6000, 6000);
  geo.rotateX(-Math.PI / 2);
  // Under the photographed sky a glossy flat sheet mirrors one spot of sky, so a pond flashed bright as the camera turned
  // past the sun's reflection. There the sheet is rougher: the sun's glare is spread into a soft sheen.
  const mat = new THREE.MeshStandardMaterial({ color: palette.water, transparent: true, opacity: 0.78, roughness: real ? WATER_ROUGH_REAL : 0.2, metalness: 0.05, depthWrite: false });
  const water = new THREE.Mesh(geo, mat);
  water.position.y = level; water.receiveShadow = true; water.renderOrder = 1;
  return water;
}

/** Sizes of the realistic ground's photos on the ground (units across one picture), and the height above which the accent photo is snow rather than sand. */
export const REAL_GROUND = { grass: 4.5, rock: 9, sand: 5, snow: 7, snowFrom: 4, grid: 0.05, grassGain: [2.05, 2.25, 2.5] };

/** The textures the realistic ground blends, filled in when they arrive (meadow3d.ts). */
export interface GroundMaps { grass: THREE.Texture | null; rock: THREE.Texture | null; sand: THREE.Texture | null; snow: THREE.Texture | null; grassN: THREE.Texture | null; rockN: THREE.Texture | null }

/**
 * The realistic Meadow's ground material: a standard (lit, shadowed, fogged) material whose color is the grass photo,
 * with the rock photo blended in by the `splat` attribute's first weight and the sand or snow photo by its second, times
 * the `tint` attribute's shade and a gentle large-scale patchiness (worked out in the shader, no texture) that hides the
 * grass photo's repeats. Grass, sand and snow are laid on from above; rock from the two sides (blended by which way the
 * slope faces), so canyon walls do not stretch it. Samples per pixel: grass always, rock (two) only where there is rock,
 * sand or snow (one) only where there is some: at most four. `flat`: for the flat ground plane, which has neither
 * attribute (all grass). `best`: also the grass and rock normal maps (two or three more samples), for the Best level.
 */
export function realGround(maps: { [K in keyof GroundMaps]: { value: THREE.Texture | null } }, flat: boolean, best: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.97, metalness: 0 });
  const G = REAL_GROUND;
  m.userData.keep = true;
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { grassMap: maps.grass, rockMap: maps.rock, sandMap: maps.sand, snowMap: maps.snow, grassNMap: maps.grassN, rockNMap: maps.rockN });
    const defs = `#define RG_GRASS ${(1 / G.grass).toFixed(5)}\n#define RG_ROCK ${(1 / G.rock).toFixed(5)}\n#define RG_SAND ${(1 / G.sand).toFixed(5)}\n#define RG_SNOW ${(1 / G.snow).toFixed(5)}\n#define RG_SNOW_FROM ${G.snowFrom.toFixed(2)}\n#define RG_GRID ${G.grid.toFixed(3)}\n#define RG_GRASS_GAIN vec3(${G.grassGain.map(x => x.toFixed(3)).join(', ')})\n${flat ? '#define RG_FLAT\n' : ''}${best ? '#define RG_BEST\n' : ''}`;
    shader.vertexShader = defs + `
      varying vec3 vRgPos; varying vec3 vRgNorm; varying vec4 vRgSplat; varying vec3 vRgTint;
      #ifndef RG_FLAT
      attribute vec4 splat; attribute vec3 tint;
      #endif
    ` + shader.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
      vRgPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vRgNorm = normalize(mat3(modelMatrix) * objectNormal);
      #ifdef RG_FLAT
      vRgSplat = vec4(0.0); vRgTint = vec3(1.0);
      #else
      vRgSplat = splat; vRgTint = tint;
      #endif`);
    shader.fragmentShader = defs + `
      uniform sampler2D grassMap; uniform sampler2D rockMap; uniform sampler2D sandMap; uniform sampler2D snowMap;
      #ifdef RG_BEST
      uniform sampler2D grassNMap; uniform sampler2D rockNMap;
      #endif
      varying vec3 vRgPos; varying vec3 vRgNorm; varying vec4 vRgSplat; varying vec3 vRgTint;
      float rgHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float rgNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(rgHash(i), rgHash(i + vec2(1.0, 0.0)), f.x), mix(rgHash(i + vec2(0.0, 1.0)), rgHash(i + vec2(1.0, 1.0)), f.x), f.y); }
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
      vec3 rgP = vRgPos, rgDx = dFdx(rgP), rgDy = dFdy(rgP);
      vec3 rgN = normalize(vRgNorm);
      vec2 rgW = pow(abs(rgN.xz) + 0.001, vec2(4.0)); rgW /= rgW.x + rgW.y;
      vec3 rgCol = texture2D(grassMap, rgP.xz * RG_GRASS).rgb * RG_GRASS_GAIN;
      // Patchiness over tens of units: some ground drier and lighter, some lusher and darker.
      float rgM = rgNoise(rgP.xz * 0.045) * 0.65 + rgNoise(rgP.xz * 0.19 + 17.0) * 0.35;
      rgCol *= mix(vec3(0.86, 0.93, 0.84), vec3(1.12, 1.08, 0.9), rgM);
      if (vRgSplat.x > 0.003) {
        vec3 r = rgW.x * textureGrad(rockMap, rgP.zy * RG_ROCK, rgDx.zy * RG_ROCK, rgDy.zy * RG_ROCK).rgb
               + rgW.y * textureGrad(rockMap, rgP.xy * RG_ROCK, rgDx.xy * RG_ROCK, rgDy.xy * RG_ROCK).rgb;
        rgCol = mix(rgCol, r, vRgSplat.x);
      }
      if (vRgSplat.y > 0.003) {
        vec3 a = vRgSplat.z > 0.5 ? textureGrad(snowMap, rgP.xz * RG_SNOW, rgDx.xz * RG_SNOW, rgDy.xz * RG_SNOW).rgb
                                      : textureGrad(sandMap, rgP.xz * RG_SAND, rgDx.xz * RG_SAND, rgDy.xz * RG_SAND).rgb;
        rgCol = mix(rgCol, a, vRgSplat.y);
      }
      rgCol *= vRgTint;
      // The faint building grid, 5 a square, fading out with distance.
      vec2 rgG = abs(fract(rgP.xz / 5.0 + 0.5) - 0.5) * 5.0, rgF = max(fwidth(rgP.xz), vec2(1e-4));
      float rgLine = 1.0 - clamp(min(rgG.x / (rgF.x * 1.2 + 0.035), rgG.y / (rgF.y * 1.2 + 0.035)), 0.0, 1.0);
      rgCol *= 1.0 - RG_GRID * rgLine * (1.0 - smoothstep(40.0, 110.0, length(rgP - cameraPosition)));
      diffuseColor.rgb *= rgCol;
    `).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      #ifdef RG_BEST
      {
        // Grass and rock bumps, as a nudge to the world normal (good enough for ground seen from above), then back to view space.
        vec3 gN = texture2D(grassNMap, rgP.xz * RG_GRASS).xyz * 2.0 - 1.0;
        vec3 nW = normalize(vRgNorm);
        vec3 bump = vec3(gN.x, 0.0, -gN.y) * (1.0 - vRgSplat.x) * 0.8;
        if (vRgSplat.x > 0.003) {
          vec3 ra = textureGrad(rockNMap, rgP.zy * RG_ROCK, rgDx.zy * RG_ROCK, rgDy.zy * RG_ROCK).xyz * 2.0 - 1.0;
          vec3 rb = textureGrad(rockNMap, rgP.xy * RG_ROCK, rgDx.xy * RG_ROCK, rgDy.xy * RG_ROCK).xyz * 2.0 - 1.0;
          bump += (rgW.x * vec3(0.0, ra.y, ra.x) * sign(nW.x) + rgW.y * vec3(ra.x * 0.0 + rb.x, rb.y, 0.0) * sign(nW.z)) * vRgSplat.x;
        }
        normal = normalize(normal + (viewMatrix * vec4(bump, 0.0)).xyz);
      }
      #endif`);
  };
  m.customProgramCacheKey = () => `realGround:${flat ? 1 : 0}:${best ? 1 : 0}`;
  return m;
}
