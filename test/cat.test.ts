import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COATS } from '../src/creatures/cat';
import { read } from '../src/creatures/model';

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
});
