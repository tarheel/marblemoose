import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COATS } from '../src/creatures/cat';
import { read } from '../src/creatures/model';
import { shaped } from '../src/creatures/shape';

const file = (name: string) => { const b = readFileSync(`public/creatures/${name}.bin`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

describe('the giant cat', () => {
  const cat = read('cat', file('cat')), verts = cat.geo.getAttribute('position').count;
  it('has fur that lies some way everywhere it grows', () => {
    const flow = cat.geo.getAttribute('aFlow'), free = cat.geo.getAttribute('aFree'); let bare = 0;
    for (let i = 0; i < verts; i++) if (free.getX(i) > 0.1 && Math.hypot(flow.getX(i), flow.getY(i), flow.getZ(i)) < 0.5) bare++;
    expect(bare / verts).toBeLessThan(0.01);
  });
  it('has a file for every coat, made for the same body', () => {
    for (const [name, c] of Object.entries(COATS)) if (name !== 'plume' && !c.plush) expect(file(`cat-${name}`).byteLength, name).toBe(verts * 4);
  });
  it('can put the toy through the same moves: its bones are the cat\'s', () => {
    for (const [name, c] of Object.entries(COATS)) if (c.plush) expect(read(name, file(name)).bones).toEqual(cat.bones);
  });
  it('keeps every build on its four paws, with its joints inside it', () => {
    const low = (b: typeof cat, front: boolean) => { const p = b.geo.getAttribute('position'); let y = 9; for (let i = 0; i < p.count; i++) if (p.getX(i) > 0 === front) y = Math.min(y, p.getY(i)); return y; }, rest = (b: typeof cat, n: string) => b.bones.find(o => o[0] === n)![2];
    for (const [name, c] of Object.entries(COATS)) if (c.shape) {
      const b = shaped(cat, c.shape), p = b.geo.getAttribute('position').array; expect(p.every(Number.isFinite), name).toBe(true);
      for (const front of [true, false]) expect(Math.abs(low(b, front) - low(cat, front)), name).toBeLessThan(0.06);
      expect(rest(b, 'armCL')[1] / rest(b, 'legDL')[1], name).toBeCloseTo(rest(cat, 'armCL')[1] / rest(cat, 'legDL')[1], 5);
      expect(rest(b, 'armAL')[1] - rest(b, 'armBL')[1], name).toBeGreaterThan(1.5); expect(rest(b, 'legAL')[1] - rest(b, 'legBL')[1], name).toBeGreaterThan(1.5);
    }
  });
  it('hangs a pouch on a bone of its own', () => {
    const c = Object.values(COATS).find(o => o.shape?.pouch)!, b = shaped(cat, c.shape!), w = b.geo.getAttribute('skinWeight'), ix = b.geo.getAttribute('skinIndex'), bone = b.bones.findIndex(o => o[0] === 'pouch'); let held = 0;
    expect(bone).toBe(cat.bones.length);
    for (let i = 0; i < w.count; i++) { let all = 0; for (let q = 0; q < 4; q++) { all += w.getComponent(i, q); if (ix.getComponent(i, q) === bone && w.getComponent(i, q) > 0.5) held++; } if (Math.abs(all - 1) > 0.02) expect(all).toBeCloseTo(1, 1); }
    expect(held).toBeGreaterThan(50);
  });
  it('is the same cat in no build at all', () => {
    const a = cat.geo.getAttribute('position').array, b = shaped(cat, {}).geo.getAttribute('position').array; let far = 0; for (let i = 0; i < a.length; i++) far = Math.max(far, Math.abs(a[i] - b[i])); expect(far).toBeLessThan(1e-4);
  });
});
