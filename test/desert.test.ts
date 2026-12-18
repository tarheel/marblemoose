import { describe, expect, test } from 'vitest';
import { skinOf, placeProps } from '../src/core/scenery';
import { FLAT, makeTerrain } from '../src/core/terrain';

/** The realistic Desert (docs/handoffs/SCENERY.md, "The realistic Desert"). Files and budget are checked for every look by test/real.test.ts. */
describe('the realistic Desert (2026-12-18)', () => {
  // Node's file reading, without the Node types (the test files are type-checked with the game's settings).
  const read = async (f: string) => ((await import('node:' + 'fs')) as { readFileSync(f: string): Uint8Array }).readFileSync(f);
  const bin = async () => { const b = await read('public/desert/meshes.bin'); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

  test('the atlases match tools/desert/layout.json, which the build scripts read', async () => {
    const { DESERT_ATLAS } = await import('../src/real/desertProps');
    const { DESERT_LIFE_ATLAS } = await import('../src/real/desertLife');
    const L = JSON.parse(new TextDecoder().decode(await read('tools/desert/layout.json')));
    const { life, ...props } = L;
    expect(JSON.parse(JSON.stringify(DESERT_ATLAS))).toEqual(props);
    expect(JSON.parse(JSON.stringify(DESERT_LIFE_ATLAS))).toEqual(life);
  });

  test('meshes.bin reads to its listed meshes, every index in range, uvs inside the atlas, standing on the ground', async () => {
    const { readDesertMeshes, DESERT_MESHES } = await import('../src/real/desertProps');
    const m = readDesertMeshes(await bin());
    expect(Object.keys(m)).toEqual([...DESERT_MESHES]);
    for (const [name, g] of Object.entries(m)) {
      const n = g.getAttribute('position').count, idx = g.index!, uv = g.getAttribute('uv');
      for (let i = 0; i < idx.count; i++) expect(idx.getX(i) < n, name).toBe(true);
      for (let i = 0; i < uv.count; i++) { expect(uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1, name).toBe(true); }
      g.computeBoundingBox();
      expect(Math.abs(g.boundingBox!.min.y), name).toBeLessThan(1e-4);
    }
  });

  test('every kind has a model, under 150k triangles if every prop on every land showed, sized like today\'s', async () => {
    const { readDesertMeshes, desertPlants } = await import('../src/real/desertProps');
    const plants = desertPlants(readDesertMeshes(await bin())), desert = skinOf('desert'), tris: Record<string, number> = {};
    for (const k of desert.kinds) {
      expect(plants[k.id], k.id).toBeDefined();
      const g = plants[k.id]();
      tris[k.id] = g.index!.count / 3;
      expect(g.getAttribute('uv') && g.getAttribute('normal') && g.getAttribute('color'), k.id).toBeTruthy();
      g.computeBoundingBox();
      const h = g.boundingBox!.max.y;
      // Within a third of the kind's height, so placing and hiding (which use the kind's size) still fit.
      expect(h / k.h, k.id).toBeGreaterThan(0.6); expect(h / k.h, k.id).toBeLessThan(1.4);
      g.dispose();
    }
    for (const land of ['flat', 'hills', 'canyon', 'island', 'mountain'] as const) {
      const t = land === 'flat' ? FLAT : makeTerrain(land, 0);
      const sum = placeProps('desert', t).reduce((a, p) => a + tris[desert.kinds[p.kind].id], 0);
      expect(sum, land).toBeLessThan(150_000);
    }
  });

  test('the passers-by keep today\'s part counts (tumbleweed 1, lizard 3, tortoise 3), and the vulture is one shape', async () => {
    const { DESERT_LIFE, DESERT_VULTURE } = await import('../src/real/desertLife');
    expect(Object.fromEntries(Object.entries(DESERT_LIFE).map(([k, v]) => [k, v.parts.length]))).toEqual({ tumbleweed: 1, lizard: 3, tortoise: 3 });
    for (const v of Object.values(DESERT_LIFE)) for (const make of v.parts) {
      const g = make(), p = g.getAttribute('position');
      for (let i = 0; i < p.count * 3; i++) expect(Number.isFinite((p.array as Float32Array)[i])).toBe(true);
      const n = g.getAttribute('normal');
      for (let i = 0; i < n.count * 3; i++) expect(Number.isFinite((n.array as Float32Array)[i])).toBe(true);
    }
    expect(DESERT_VULTURE().index!.count / 3).toBeLessThan(200);
  });
});
