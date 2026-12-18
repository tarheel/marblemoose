import { describe, expect, test } from 'vitest';
import { skinOf, placeProps } from '../src/core/scenery';
import { makeTerrain, FLAT } from '../src/core/terrain';
import { SNOW_PLANTS, SNOW_CUT_OUT, SNOW_SHADOW_STAND_INS } from '../src/real/snowProps';
import { SNOW_LIFE } from '../src/real/snowLife';

/** The realistic Snow's models (src/real/snow.ts; its files are checked with every skin's by test/real.test.ts). */
describe('realistic Snow', () => {
  test('a model for every Snow kind, props under 150k triangles on every land', () => {
    const snow = skinOf('snow'), tris: Record<string, number> = {};
    for (const k of snow.kinds) {
      expect(SNOW_PLANTS[k.id], k.id).toBeDefined();
      const g = SNOW_PLANTS[k.id]();
      tris[k.id] = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
      expect(g.getAttribute('uv') && g.getAttribute('normal') && g.getAttribute('color')).toBeTruthy();
      g.dispose();
    }
    for (const k of SNOW_CUT_OUT) expect(SNOW_PLANTS[k], k).toBeDefined();
    for (const k of Object.keys(SNOW_SHADOW_STAND_INS)) expect(SNOW_PLANTS[k], k).toBeDefined();
    for (const land of ['flat', 'hills', 'canyon', 'island', 'mountain'] as const) {
      const t = land === 'flat' ? FLAT : makeTerrain(land, 0);
      const sum = placeProps('snow', t).reduce((a, p) => a + tris[snow.kinds[p.kind].id], 0);
      expect(sum, land).toBeLessThan(150_000);
    }
  });

  test('the yeti and the penguins have as many parts as their faceted rigs', () => {
    // life3d.ts RIGS: yeti body, arm, leg; penguin body, flipper, foot.
    expect(SNOW_LIFE.yeti.length).toBe(3);
    expect(SNOW_LIFE.penguin.length).toBe(3);
    for (const parts of Object.values(SNOW_LIFE)) for (const make of parts) {
      const g = make();
      expect(g.getAttribute('uv') && g.getAttribute('normal')).toBeTruthy();
      g.dispose();
    }
  });
});
