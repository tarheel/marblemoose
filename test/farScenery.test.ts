import { describe, expect, test } from 'vitest';
import { FAR, FAR_SLOPE, farHiddenBy, horizonRing, placeFar } from '../src/core/farScenery';
import { SKINS, skinOf, KEEP, type Built } from '../src/core/scenery';
import { makeTerrain, snowLine } from '../src/core/terrain';

const LANDS = [makeTerrain('flat'), makeTerrain('hills'), makeTerrain('canyon'), makeTerrain('island'), makeTerrain('summit')];
const skins = SKINS.map(s => s.id).filter(id => FAR[id]);

describe('far scenery', () => {
  test('every picture is made of kinds the skin has, and every layer of pictures it has', () => {
    for (const id of skins) {
      const F = FAR[id]!, kinds = new Set(skinOf(id).kinds.map(k => k.id)), pics = new Set(F.pictures.map(p => p.id));
      expect(pics.size).toBe(F.pictures.length);
      expect(F.pictures.length).toBeLessThanOrEqual(32);                        // 64 cells: an atlas of 1024 by 1024 at most
      for (const p of F.pictures) for (const q of p.pieces) expect(q.model.startsWith('far:') || kinds.has(q.model), q.model).toBe(true);
      for (const l of F.layers) for (const [p] of l.pics) expect(pics.has(p), p).toBe(true);
    }
  });

  test('the same land always gets the same far props; none in water, on steep ground or (trees) on snow', () => {
    for (const id of skins) for (const t of LANDS) {
      const a = placeFar(id, t), F = FAR[id]!, near = Math.min(...F.layers.map(l => l.from)) - 4;
      expect(placeFar(id, t)).toEqual(a);
      expect(a.length).toBeLessThan(12000);
      if (t.id !== 'island') expect(a.length).toBeGreaterThan(500);
      for (const p of a) {
        const P = F.pictures[p.pic], d = Math.hypot(p.x, p.z), h = t.height(p.x, p.z);
        expect(d).toBeGreaterThanOrEqual(near);
        if (t.outer < t.water && d > 430) { expect(p.y).toBeGreaterThan(t.water); continue; }      // the far shore of a land in the sea
        expect(h).toBeGreaterThan(t.water);
        expect(Math.abs(p.y - h)).toBeLessThanOrEqual(2 * P.r * p.size * FAR_SLOPE + 1e-6);
        if (P.noSnow) expect(h).toBeLessThanOrEqual(snowLine(t));
      }
    }
  });

  test('a run built out there is not stood in', () => {
    const t = makeTerrain('flat'), props = placeFar('candy', t);
    const at = (x: number, z: number): Built => ({ swept: { n: 1, P: new Float32Array([x, 1, z]) }, occluders: [], lines: [] });
    expect(farHiddenBy(props, 'candy', at(0, 0)).filter(Boolean).length).toBeLessThan(40);
    const far = farHiddenBy(props, 'candy', at(80, 0));
    props.forEach((p, i) => { if (Math.hypot(p.x - 80, p.z) < KEEP.margin) expect(far[i]).toBe(1); });
    expect(far.filter(Boolean).length).toBeGreaterThan(5);
  });

  test('the horizon closes on itself, meets the plain on both sides and stands over it', () => {
    for (const id of skins) for (const t of LANDS) {
      const R = horizonRing(id, t, 60, 7)!, row = 61;
      expect(Math.max(...R.h)).toBeGreaterThan(10);
      for (let j = 0; j < 7; j++) expect(R.h[j * row + 60]).toBeCloseTo(R.h[j * row], 5);
      for (let i = 0; i < row; i++) { expect(R.h[i]).toBeCloseTo(0, 5); expect(R.h[6 * row + i]).toBeCloseTo(0, 5); }
    }
  });
});
