import { describe, expect, it } from 'vitest';
import { inTheWay, Veil, VEIL_HOLD } from '../src/sightline';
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

describe('Veil', () => {
  const eye = { x: 0, y: 3, z: 20 }, at = { x: 0, y: 1, z: 0 }, props = [tree(1, 0, 10)], step = 0.15;
  it('leaves out a tree in the way of a marble in play, and keeps it out a while once clear', () => {
    const v = new Veil();
    expect(v.update(props, eye, at, [], step)).toEqual([1]);
    for (let t = step; t < VEIL_HOLD - step; t += step) expect(v.update(props, eye, null, [], step)).toEqual([1]);
    for (let k = 0; k < 3; k++) v.update(props, eye, null, [], step);
    expect(v.update(props, eye, null, [], step)).toEqual([]);
  });
  it('never hides a tree for a marble that has left the track', () => {
    expect(new Veil().update(props, eye, null, [{ x: 0, y: 0.2, z: 9 }], step)).toEqual([]);
  });
  it('does not make a tree vanish round a loose marble while the camera follows another', () => {
    expect(new Veil().update(props, eye, at, [{ x: 0.5, y: 0.2, z: 10 }], step)).toEqual([]);
    expect(new Veil().update(props, eye, at, [{ x: 9, y: 0.2, z: 10 }], step)).toEqual([1]);
  });
  it('keeps a tree already out as a loose marble reaches it', () => {
    const v = new Veil();
    v.update(props, eye, at, [], step);
    expect(v.update(props, eye, at, [{ x: 0, y: 0.2, z: 10 }], step)).toEqual([1]);
  });
  it('brings everything back when the race is over', () => {
    const v = new Veil();
    v.update(props, eye, at, [], step);
    expect(v.clear()).toEqual([]);
    expect(v.update(props, eye, null, [], step)).toEqual([]);
  });
});
