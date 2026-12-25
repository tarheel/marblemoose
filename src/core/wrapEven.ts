/**
 * Wraps words drawn on a canvas into lines of about the same length, so the last word is not left alone on a line
 * (the page's own text gets this from `text-wrap: balance` in style.css). It takes as few lines as `max` allows, then
 * narrows them as far as they go without needing one more.
 */
export function wrapEven(words: string[], max: number, width: (line: string) => number): string[] {
  const fill = (limit: number) => {
    const lines: string[] = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (cur && width(t) > limit) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    return lines;
  };
  let lines = fill(max);
  if (lines.length < 2) return lines;
  for (let limit = max * 0.97; limit > max * 0.3; limit -= max * 0.03) {
    const next = fill(limit);
    if (next.length > lines.length) break;
    lines = next;
  }
  return lines;
}
