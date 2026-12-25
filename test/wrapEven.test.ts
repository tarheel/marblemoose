import { expect, test } from 'vitest';
import { wrapEven } from '../src/core/wrapEven';

const width = (l: string) => l.length;
const wrap = (text: string, max: number) => wrapEven(text.split(' '), max, width);

test('the last word is not left alone on a line', () => {
  expect(wrap('Tap a piece for the storm jellyfish to hit', 40)).toEqual(['Tap a piece for the', 'storm jellyfish to hit']);
});

test('text that fits stays on one line, and no line is added or too long', () => {
  expect(wrap('BIGFOOT IS REAL', 20)).toEqual(['BIGFOOT IS REAL']);
  expect(wrapEven([], 20, width)).toEqual([]);
  const lines = wrap('one two three four five six seven eight nine ten', 20);
  expect(lines).toHaveLength(3);
  expect(Math.max(...lines.map(width))).toBeLessThanOrEqual(20);
  expect(lines.join(' ')).toBe('one two three four five six seven eight nine ten');
});
