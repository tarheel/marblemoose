// Railway and coaster tunnels (docs/handoffs/TUNNELS.md, design step 6): the fitting rule for line pieces, what the run
// reports, the look-ahead with each line's own pieces, the physics ground under a line, and marbles riding through.
import { describe, expect, test } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Gate } from '../src/core/machines';
import { WORLDS } from '../src/core/constants';
import { REACH, CELL, gridTerrain, type Terrain } from '../src/core/terrain';
import { PIECES } from '../src/core/pieces';
import { tunnelsOf, linesOf, noTunnels, lineStats, BORES, LINE_TUNNEL_PIECES, OPEN, BORE } from '../src/core/tunnels';

const N = 2 * REACH / CELL + 1;
function handMade(shape: (x: number, z: number) => number, water = -Infinity): Terrain {
  const h = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] = shape(-REACH + i * CELL, -REACH + j * CELL);
  return gridTerrain('hills', 0, 0, water, h);
}
/** A ridge across the way, 14 high at x = 60, its sides 1 in 1, level ground either side. */
const ridge = handMade(x => Math.max(0, Math.min(14, 14 - Math.abs(x - 60))));
/** Lays `mid`, then `more` until `end` fits, then `end` and `tail`. */
function build(t: Terrain, lead: string[], h: number, mid: string[], more: string, end: string, tail: string[]): Run {
  const run = new Run(lead, h, [], t);
  for (const id of mid) run.append(id);
  for (let k = 0; k < 20 && !run.check(end).ok; k++) if (!run.append(more).ok) break;
  run.append(end);
  for (const id of tail) run.append(id);
  return run;
}
const railRun = (t: Terrain) => build(t, ['start', 'long', 'long', 'station'], 12, Array(10).fill('rail-long'), 'rail-long', 'station-end', ['straight', 'finish']);
const coasterRun = (t: Terrain) => build(t, ['start', 'long', 'long', 'coaster', 'cst-drop'], 14, [...Array(8).fill('cst-track'), 'cst-lift', 'cst-drop'], 'cst-track', 'cst-end', ['lift', 'straight', 'finish']);

describe('railway and coaster tunnels: the rule', () => {
  test('a railway into a hillside goes through it, and the run reports its tunnel on the line', () => {
    const run = railRun(ridge), tn = tunnelsOf(run)!;
    expect(run.ended).toBe(true);
    const ps = tn.portals.filter(p => p.route === 1);
    expect(ps.map(p => p.entry)).toEqual([true, false]);
    expect(ps.every(p => p.size === BORES.rail)).toBe(true);
    expect(ps[0].x).toBeLessThan(60); expect(ps[1].x).toBeGreaterThan(60);
    // The line's samples follow the marble track's; the marble track itself is never in the ground here.
    for (let i = 0; i < tn.n; i++) expect(tn.kind[i]).toBe(OPEN);
    expect(tn.total).toBe(tn.n + run.lines[0].center.length / 3);
    // Without tunnels the same railway meets the hill.
    const off = new Run(['start', 'long', 'long', 'station'], 12, [], noTunnels(ridge));
    let why = '';
    for (let k = 0; k < 10 && !why; k++) { const v = off.check('rail-long'); if (!v.ok) why = v.why; else off.append('rail-long'); }
    expect(why).toBe('hill');
  });

  test('a coaster into a hillside goes through it', () => {
    const run = coasterRun(ridge), tn = tunnelsOf(run)!;
    expect(run.ended).toBe(true);
    const ps = tn.portals.filter(p => p.route === 1);
    expect(ps.length).toBe(2);
    expect(ps[0].size).toBe(BORES.coaster);
    expect([...tn.kind].slice(tn.n).filter(k => k === BORE).length).toBeGreaterThan(50);
  });

  test('stations, the end stations and the loop never go into the ground', () => {
    for (const id of ['station', 'coaster', 'station-end', 'cst-end', 'cst-loop']) expect(LINE_TUNNEL_PIECES.rail.has(id) || LINE_TUNNEL_PIECES.coaster.has(id)).toBe(false);
    // A station laid into the hill is refused as before.
    const run = new Run(['start', 'long', 'long', 'long', 'long', 'long'], 8, [], handMade(x => Math.max(0, Math.min(20, (x - 34) * 2))));
    expect(run.check('station')).toEqual({ ok: false, why: 'hill' });
    // A loop on a coaster line underground is refused; a track piece in the same place goes through.
    const c = new Run(['start', 'long', 'long', 'coaster', 'cst-drop'], 14, [], ridge);
    for (let k = 0; k < 4; k++) c.append('cst-track');
    const under = () => { const l = linesOf(c)[0]; return !!l.under[l.n - 1]; };
    expect(under()).toBe(true);
    expect(c.check('cst-loop').ok).toBe(false);
    expect(c.check('cst-track').ok).toBe(true);
  });

  test('a line keeps its lining clear of the marble track\'s tunnels (and the marble track of the line\'s)', () => {
    const run = railRun(ridge), l = linesOf(run)[0];
    expect(l.any).toBe(true);
    // Every line sample in the ground keeps both linings' room from every other line sample in the ground further along it than that.
    for (let i = 0; i < l.n; i += 4) for (let j = i + 60; j < l.n; j += 4) {
      if (!l.under[i] || !l.under[j]) continue;
      // Along a straight line samples that far apart are far apart anyway; the rule is for lines that come back on themselves.
      expect(Math.hypot(l.P[3 * i] - l.P[3 * j], l.P[3 * i + 2] - l.P[3 * j + 2])).toBeGreaterThan(2 * BORES.rail.apart - 1e-3);
    }
  });
});

describe('the way out (each line with its own pieces)', () => {
  // A ramp up to a plateau 9 high: a line that goes into it level can only come out by climbing (Hill up, a lift hill), or
  // by turning back. Every piece the rules take in the ground must leave a way out: random builds never get stuck.
  const ramp = handMade(x => Math.max(0, Math.min(9, (x - 45) * 0.4)));
  const walk = (lead: string[], h: number, pieces: string[], seed: number) => {
    const run = new Run(lead, h, [], ramp);
    let s = seed, inGround = 0;
    for (let k = 0; k < 40; k++) {
      const ok = pieces.filter(id => run.check(id).ok);
      if (!ok.length) return { stuck: true, inGround, run };
      s = (s * 1664525 + 1013904223) >>> 0;
      run.append(ok[s % ok.length]);
      const l = linesOf(run)[0];
      if (l.under[l.n - 1]) inGround++;
      if (!run.onLine) break;
    }
    return { stuck: false, inGround, run };
  };
  test('a railway', () => {
    let went = 0;
    const before = lineStats.searches;
    for (let seed = 1; seed <= 12; seed++) {
      const w = walk(['start', 'long', 'long', 'station'], 10, ['rail-long', 'rail', 'rail-up', 'rail-down', 'rail-l', 'rail-r'], seed);
      const l = linesOf(w.run)[0];
      if (w.stuck) expect(l.under[l.n - 1]).toBe(0);
      if (w.inGround) went++;
    }
    expect(went).toBeGreaterThan(0);
    expect(lineStats.searches).toBeGreaterThan(before);
  });
  test('a coaster', () => {
    let went = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const w = walk(['start', 'long', 'long', 'coaster', 'cst-drop'], 14, ['cst-track', 'cst-l', 'cst-r', 'cst-lift', 'cst-hill'], seed);
      // A coaster also stops when it is too slow for anything but the pieces it has (not the tunnels' doing); never in the ground.
      if (w.stuck) expect(linesOf(w.run)[0].under[linesOf(w.run)[0].n - 1]).toBe(0);
      if (w.inGround) went++;
    }
    expect(went).toBeGreaterThan(0);
  });
  test('the piece menu stays quick on a line in the ground', () => {
    // Every piece checked at the end of each walk's line (as refreshPalette does after a change), in the ground and
    // above it, on the same machine (CI machines are several times slower).
    const inside: number[] = [], above: number[] = [];
    const time = (run: Run) => {
      const l = linesOf(run)[0];
      if (!l || !run.onLine) return;
      const fresh = new Run(run.ids, run.startHeight, [], ramp), t0 = performance.now();
      for (const p of PIECES) fresh.check(p.id);
      (l.under[l.n - 1] ? inside : above).push(performance.now() - t0);
    };
    for (let seed = 1; seed <= 6; seed++) {
      for (const [lead, h, pieces] of [[['start', 'long', 'long', 'station'], 10, ['rail-long', 'rail', 'rail-up', 'rail-down']], [['start', 'long', 'long', 'coaster', 'cst-drop'], 14, ['cst-track', 'cst-l', 'cst-r', 'cst-lift']]] as const) {
        const run = new Run([...lead], h, [], ramp);
        let s = seed;
        for (let k = 0; k < 14; k++) {
          const ok = pieces.filter(id => run.check(id).ok);
          if (!ok.length) break;
          s = (s * 1664525 + 1013904223) >>> 0;
          run.append(ok[s % ok.length]);
          time(run);
        }
      }
    }
    expect(inside.length).toBeGreaterThan(3);
    expect(above.length).toBeGreaterThan(3);
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    // Measured, on the machine that wrote this: about 9 ms on average in the ground (34 at worst), 7 above it.
    expect(mean(inside)).toBeLessThan(12 * mean(above) + 10);
    expect(Math.max(...inside)).toBeLessThan(1500);
  });
});

describe('railway and coaster tunnels: physics', () => {
  test('the trench under a line is below what runs on it, and the lids are over its lining', () => {
    for (const run of [railRun(ridge), coasterRun(ridge)]) {
      const tn = tunnelsOf(run)!, g = tn.ground(ridge), lids = tn.lids(ridge)!;
      expect(lids).not.toBeNull();
      for (let i = tn.n; i < tn.total; i++) {
        if (!tn.kind[i]) continue;
        const s = tn.sizeAt(i), x = tn.P[3 * i], y = tn.P[3 * i + 1], z = tn.P[3 * i + 2], l = Math.hypot(tn.T[3 * i], tn.T[3 * i + 2]);
        for (const side of [-2.1, -1.3, 0, 1.3, 2.1]) expect(g.height(x - (tn.T[3 * i + 2] / l) * side, z + (tn.T[3 * i] / l) * side)).toBeLessThan(y - s.base);
      }
      // No lid comes within the lining's reach of a line sample in a tunnel.
      for (let k = 0; k < lids.verts.length; k += 3) for (let i = tn.n; i < tn.total; i += 3) {
        if (tn.kind[i] !== BORE) continue;
        const s = tn.sizeAt(i), dx = lids.verts[k] - tn.P[3 * i], dz = lids.verts[k + 2] - tn.P[3 * i + 2];
        if (dx * dx + dz * dz < s.ring * s.ring) expect(lids.verts[k + 1]).toBeGreaterThan(tn.P[3 * i + 1] + s.lift + s.ring);
      }
    }
  });

  test.each([['railway', railRun], ['coaster', coasterRun]] as const)('ten marbles ride a %s through its tunnel on all three worlds', async (_name, make) => {
    const run = make(ridge);
    expect(run.ended).toBe(true);
    for (const w of ['jupiter', 'earth', 'moon'] as const) {
      const sim = new Sim(await rapier(), ridge), g = WORLDS[w].g;
      sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish, run.machines); sim.setTunnels(tunnelsOf(run));
      const n = (sim.machines.find(m => m instanceof Gate) as Gate).race(sim, 10).length;
      for (let t = 0; t < 400 * Math.sqrt(9.81 / g) && sim.home < n; t += STEP) { sim.step(); sim.events.length = 0; }
      expect(sim.home).toBe(n);
    }
  }, 240_000);
});
