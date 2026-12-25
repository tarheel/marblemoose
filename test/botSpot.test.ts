import { describe, it, expect } from 'vitest';
import { Run, DEMO_RUN } from '../src/core/run';
import { standSpot, clearance, blocksView, type Room } from '../src/core/botSpot';

const roomOf = (run: Run): Room => {
  const track: number[] = [];
  for (let i = 0; i < run.ids.length; i++) for (const line of run.centerOf(i)) for (let k = 0; k < line.length; k += 3) track.push(line[k], line[k + 1], line[k + 2]);
  return { track, blobs: run.room };
};
/** Its lift as bot3d.ts works it out: up to about the piece's height. */
const lift = (y: number) => (g: number) => { const h = y - 2.4 - g; return h < 1.8 ? 0 : Math.min(30, h); };

describe('Marblebot stands clear of the run', () => {
  const runs = [DEMO_RUN, ['start', 'long', 'uturn-l', 'long', 'uturn-l', 'long', 'finish'], ['start', 'spiral-l', 'spiral-l', 'chute', 'curve-r', 'loop', 'long', 'finish'], ['start', 'long', 'volcano', 'long', 'finish']];
  it('beside every piece of a few runs, nothing built is within its reach (track looping back over it included)', () => {
    for (const ids of runs) {
      const run = new Run(['start']);
      for (const id of ids.slice(1)) run.append(id);
      const room = roomOf(run);
      expect(run.ids.length).toBeGreaterThan(3);
      for (const p of run.placements) {
        const s = standSpot(room, p.at, () => 0, lift(p.at.y), { x: p.at.x + 20, y: 15, z: p.at.z + 20 }, run.finish);
        expect(s.clear, `${run.ids.join(' ')} at ${p.at.x.toFixed(1)},${p.at.z.toFixed(1)}`).toBe(true);
        expect(clearance(room, s.x, s.z)).toBeGreaterThanOrEqual(0);
      }
    }
  });
  it('stays out of the camera\'s view of the Finish', () => {
    const run = new Run(DEMO_RUN), F = run.finish!, room = roomOf(run);
    const at = run.placements[run.placements.length - 1].at;
    for (let a = 0; a < 6.28; a += 0.5) {
      const eye = { x: F.x + Math.cos(a) * 14, y: F.y + 6, z: F.z + Math.sin(a) * 14 };
      const s = standSpot(room, at, () => 0, () => 0, eye, F);
      expect(blocksView({ x: s.x, y: 2.5, z: s.z }, eye, F)).toBe(false);
    }
  });
});
