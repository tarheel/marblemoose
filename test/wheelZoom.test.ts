import { describe, expect, it } from 'vitest';
import { wheelZoomFactor } from '../src/wheelZoom';

describe('desktop wheel zoom', () => {
  it('a mouse notch moves the camera about a third nearer or further', () => {
    expect(wheelZoomFactor({ deltaY: 100, deltaMode: 0, ctrlKey: false })).toBeCloseTo(1.42, 2);
    expect(wheelZoomFactor({ deltaY: -100, deltaMode: 0, ctrlKey: false })).toBeCloseTo(1 / 1.42, 2);
  });
  it('a notch counted in lines (Firefox) zooms like one in pixels', () => {
    const lines = wheelZoomFactor({ deltaY: 3, deltaMode: 1, ctrlKey: false });
    expect(lines).toBeGreaterThan(1.3);
    expect(lines).toBeLessThan(1.6);
  });
  it('a trackpad pinch zooms strongly for its small deltas', () => {
    expect(wheelZoomFactor({ deltaY: -10, deltaMode: 0, ctrlKey: true })).toBeLessThan(0.9);
  });
  it('one event never zooms more than 1.6 times', () => {
    expect(wheelZoomFactor({ deltaY: 5000, deltaMode: 0, ctrlKey: false })).toBeLessThanOrEqual(1.6);
    expect(wheelZoomFactor({ deltaY: -1, deltaMode: 2, ctrlKey: false })).toBeGreaterThanOrEqual(1 / 1.6);
  });
});
