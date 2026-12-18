import { describe, expect, it } from 'vitest';
import { inTheWay } from '../src/sightline';
import type { ShownProp } from '../src/core/scenery';

const tree = (id: number, x: number, z: number, h = 5, r = 1.5): ShownProp => ({ id, kind: 'tree', group: 'tree', x, y: 0, z, h, r } as ShownProp);

describe('inTheWay', () => {
  const eye = { x: 0, y: 3, z: 20 }, at = { x: 0, y: 1, z: 0 };
  it('finds a tree on the line of sight', () => {
    expect(inTheWay([tree(1, 0, 10)], eye, at)).toEqual([1]);
  });
  it('leaves trees off to the side', () => {
    expect(inTheWay([tree(2, 8, 10)], eye, at)).toEqual([]);
  });
  it('leaves a short bush the line passes over', () => {
    expect(inTheWay([tree(3, 0, 10, 0.5, 1)], { x: 0, y: 12, z: 20 }, at)).toEqual([]);
  });
  it('leaves a tree right beside the marble', () => {
    expect(inTheWay([tree(4, 0, -0.5, 5, 0.6)], eye, at)).toEqual([]);
  });
  it('finds a tree behind the eye-side half too, and only the one in the way', () => {
    expect(inTheWay([tree(5, 0, 17), tree(6, -9, 3)], eye, at)).toEqual([5]);
  });
});
