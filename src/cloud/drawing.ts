/** A small top-down drawing of a whole run in its paint colors, for gallery cards. Made from the build's data, so it always matches this version of the game. */
import { Run } from '../core/run';

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

export function drawRun(run: Run, size = 160): string {
  const { n, P, piece, brk } = run.path;
  if (n < 2) return `<svg viewBox="0 0 ${size} ${size}" aria-hidden="true"></svg>`;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = P[3 * i], z = P[3 * i + 2];
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  const pad = 12, k = (size - 2 * pad) / Math.max(x1 - x0, z1 - z0, 1);
  const ox = size / 2 - ((x0 + x1) / 2) * k, oz = size / 2 - ((z0 + z1) / 2) * k;
  const px = (i: number) => `${(P[3 * i] * k + ox).toFixed(1)} ${(P[3 * i + 2] * k + oz).toFixed(1)}`;
  // One path per run of samples with the same piece, so each piece shows its own paint.
  const paths: string[] = [];
  let d = `M${px(0)}`, cur = piece[0];
  for (let i = 1; i < n; i++) {
    if (piece[i] !== cur || brk[i]) {
      paths.push(`<path d="${d}" stroke="${hex(run.colorOf(cur))}"/>`);
      d = brk[i] ? `M${px(i)}` : `M${px(i - 1)}L${px(i)}`;
      cur = piece[i];
    } else d += `L${px(i)}`;
  }
  paths.push(`<path d="${d}" stroke="${hex(run.colorOf(cur))}"/>`);
  const start = `<circle cx="${(P[0] * k + ox).toFixed(1)}" cy="${(P[2] * k + oz).toFixed(1)}" r="6" class="start"/>`;
  return `<svg class="drawing" viewBox="0 0 ${size} ${size}" aria-hidden="true"><g class="under">${paths.join('')}</g><g>${paths.join('')}</g>${start}</svg>`;
}
