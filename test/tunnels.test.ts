// Tunnels and cuttings (docs/handoffs/TUNNELS.md): the fitting rule, what the run reports, and the physics ground.
import { describe, expect, test } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { pieceGeom, PIECES } from '../src/core/pieces';
import { MR } from '../src/core/constants';
import { FLAT, REACH, CELL, gridTerrain, makeTerrain, checksum, type Terrain } from '../src/core/terrain';
import { tunnelsOf, bores, noTunnels, drawnHeight, TUNNEL, TUNNEL_PIECES, OPEN, CUT, BORE } from '../src/core/tunnels';

const N = 2 * REACH / CELL + 1;
/** A ground made by hand: `shape` at every grid point. */
function handMade(shape: (x: number, z: number) => number, water = -Infinity): Terrain {
  const h = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] = shape(-REACH + i * CELL, -REACH + j * CELL);
  return gridTerrain('hills', 0, 0, water, h);
}
/** Appends the pieces while they fit; the first refusal, if any. */
function lay(run: Run, ids: string[]): string {
  for (const id of ids) { const v = run.check(id); if (!v.ok) return `${id}:${v.why}`; run.append(id); }
  return '';
}
const LONGS = Array(8).fill('long');
/** A ridge across the way ahead, `top` high, its sides 1 in 1, its crest from x = 40 to 50; a valley 8 deep beyond it. */
const ridge = (top: number) => handMade(x => Math.max(x < 45 ? 0 : -8, Math.min(top, top + 5 - Math.abs(x - 45))));
const kinds = (run: Run) => new Set(tunnelsOf(run)?.kind ?? []);

describe('the fitting rule', () => {
  test('straight track into a hillside goes through it, and the run reports the tunnel and its portals', () => {
    const t = ridge(12), run = new Run(['start'], 10, [], t);
    lay(run, LONGS);
    const tn = tunnelsOf(run)!;
    expect(run.ids.length).toBeGreaterThan(6);
    expect(tn.portals.map(p => p.entry)).toEqual([true, false]);
    const [a, b] = tn.portals;
    expect(a.x).toBeLessThan(45); expect(b.x).toBeGreaterThan(45);
    expect(a.dx).toBeCloseTo(1, 3); expect(b.dx).toBeCloseTo(-1, 3);
    // The tunnel has cuttings either side of it, and comes out into the open.
    expect(tn.stretches.length).toBeGreaterThan(0);
    expect(tn.kind[a.at - 1]).toBe(CUT);
    expect(tn.kind[b.at + 1]).toBe(CUT);
    expect(tn.kind[tn.n - 1]).toBe(OPEN);
    for (let i = a.at; i <= b.at; i++) expect(tn.bored(i)).toBe(true);
    // Without tunnels the same ground says a hill is in the way.
    expect(lay(new Run(['start'], 10, [], noTunnels(t)), LONGS)).toMatch(/:hill$/);
  });

  test('thin cover over the track is a cutting, not a tunnel', () => {
    const run = new Run(['start'], 10, [], ridge(4));
    lay(run, LONGS);
    expect(kinds(run)).toEqual(new Set([OPEN, CUT]));
    expect(tunnelsOf(run)!.portals).toEqual([]);
  });

  test('never below the water level near water', () => {
    // A plateau with a pond on it, beside the track's way through.
    const pond = (water: number) => handMade((x, z) => (x > 40 && x < 56 && z > 4 && z < 12 ? 12 : Math.max(0, Math.min(16, (x - 25) * 3))), water);
    const dry = new Run(['start'], 20, [], pond(-Infinity)), wet = new Run(['start'], 20, [], pond(13));
    expect(lay(dry, Array(6).fill('long'))).toBe('');
    expect(lay(wet, Array(6).fill('long'))).not.toBe('');
    expect(wet.ids.length).toBeLessThan(dry.ids.length);
  });

  test('never near the start', () => {
    const near = handMade(x => Math.max(0, Math.min(20, 12 + (x - 14) * 3)));
    const far = handMade(x => Math.max(x < 50 ? 0 : -20, Math.min(20, 12 + (x - 34) * 3, 20 - (x - 60) * 3)));   // a ridge with a valley beyond
    expect(lay(new Run(['start'], 10, [], near), ['long', 'long'])).toBe('long:hill');
    const run = new Run(['start'], 10, [], far);
    expect(lay(run, ['long', 'long', 'long', 'long'])).toBe('');
    expect(kinds(run).has(BORE)).toBe(true);
  });

  test(`never more than ${TUNNEL.deepest} under the ground`, () => {
    // A ridge `top` high from x = 40 to 50, a deep valley beyond: through the low one; the high one would be deeper than
    // allowed on the way, so there is no way through it and the track may not go in at all.
    const steep = (top: number) => handMade(x => Math.max(x < 45 ? 0 : -30, Math.min(top, (x - 30) * 3, top - (x - 50) * 3)));
    const deep = new Run(['start'], 10, [], steep(70)), shallow = new Run(['start'], 10, [], steep(30));
    expect(lay(deep, LONGS)).toBe('long:hill');
    expect(kinds(deep).has(BORE)).toBe(false);
    expect(lay(shallow, Array(6).fill('long'))).toBe('');
    expect(kinds(shallow).has(BORE)).toBe(true);
    const most = (run: Run) => { const tn = tunnelsOf(run)!; let d = -Infinity; for (let i = 0; i < tn.n; i++) if (tn.kind[i]) d = Math.max(d, tn.cover[i]); return d; };
    expect(most(shallow)).toBeGreaterThan(15); expect(most(shallow)).toBeLessThanOrEqual(TUNNEL.deepest);
    expect(most(deep)).toBeLessThan(TUNNEL.cover);
  });

  test('a tunnel keeps clear of the run\'s other tunnels', () => {
    const t = ridge(12), run = new Run(['start'], 10, [], t);
    lay(run, LONGS);
    const tn = tunnelsOf(run)!, k = 3 * (tn.portals[0].at + 15), P = run.swept.P, geom = pieceGeom('long');
    // A piece laid along the tunnel's own route, or 1 beside it, would touch it; one 6 to the side is clear.
    expect(bores(run, 'long', geom, { x: P[k], y: P[k + 1], z: P[k + 2], yaw: 0 }, 'hill')).toBe(false);
    expect(bores(run, 'long', geom, { x: P[k], y: P[k + 1], z: P[k + 2] + 1, yaw: 0 }, 'hill')).toBe(false);
    expect(bores(run, 'long', geom, { x: P[k], y: P[k + 1], z: P[k + 2] + 6, yaw: 0 }, 'hill')).toBe(true);
  });

  test('a tunnel only starts where plain track can come out again', () => {
    // A hillside with a valley beyond: the track goes in and fits all the way through.
    const through = new Run(['start'], 10, [], ridge(12));
    expect(lay(through, LONGS)).toBe('');
    expect(tunnelsOf(through)!.kind[through.swept.n - 1]).toBe(OPEN);
    // A soft hill that rises and never falls away again (slower than track can fall): there is no way out, so going in
    // is refused as before tunnels, with 'hill', at the same piece.
    const soft = handMade(x => Math.max(0, Math.min(8, (x - 20) * 0.1)));
    const run = new Run(['start'], 10, [], soft), old = new Run(['start'], 10, [], noTunnels(soft));
    const v = lay(run, LONGS);
    expect(v).toBe('long:hill');
    expect(v).toBe(lay(old, LONGS));
    expect(run.ids).toEqual(old.ids);
    expect(tunnelsOf(run)).toBeNull();
  });

  test('every piece laid underground leaves a way out (random builds on hilly maps)', () => {
    // Pieces chosen at random among those that fit, plain track mostly: whenever the run is in the ground, something
    // still fits (the look-ahead never lets a piece lead into a dead end).
    function lcg(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
    const plain = [...TUNNEL_PIECES];
    let under = 0;
    for (const [map, seed] of [['canyon', 9], ['summit', 3], ['canyon', 0]] as const) {
      const t = makeTerrain(map, seed);
      for (let k = 0; k < 12; k++) {
        const rnd = lcg(k * 7919 + seed), run = new Run(['start'], 10 + 2 * Math.floor(rnd() * 7), [], t);
        for (let g = 0; g < 30; g++) {
          const ok = plain.filter(id => run.check(id).ok);
          const inGround = !!tunnelsOf(run) && tunnelsOf(run)!.kind[run.swept.n - 1] !== OPEN;
          if (inGround) { under++; expect(ok.length, `${map}:${seed} ${run.ids.join(' ')}`).toBeGreaterThan(0); }
          if (!ok.length) break;
          run.append(rnd() < 0.35 && ok.includes('chute') ? 'chute' : ok[Math.floor(rnd() * ok.length)]);
        }
      }
    }
    expect(under).toBeGreaterThan(20);
  });

  test('the piece menu stays quick with the look-ahead', () => {
    // Every piece checked at the end of a run that has gone into a mountainside (as refreshPalette does after a change).
    const t = makeTerrain('summit', 3);
    function lcg(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
    // Timed against the same menu check at states above ground on the same machine (CI machines are several times slower).
    const times: number[] = [], above: number[] = [];
    for (let k = 0; k < 30 && times.length < 15; k++) {
      const rnd = lcg(k * 7919 + 3), run = new Run(['start'], 10 + 2 * Math.floor(rnd() * 7), [], t);
      for (let g = 0; g < 24 && times.length < 15; g++) {
        const ok = [...TUNNEL_PIECES].filter(id => run.check(id).ok);
        if (!ok.length) break;
        run.append(ok[Math.floor(rnd() * ok.length)]);
        const inGround = !!tunnelsOf(run) && tunnelsOf(run)!.kind[run.swept.n - 1] !== OPEN;
        const fresh = new Run(run.ids, run.startHeight, [], t), t0 = performance.now();
        for (const p of PIECES) fresh.check(p.id);
        (inGround ? times : above).push(performance.now() - t0);
      }
    }
    expect(times.length).toBeGreaterThan(5);
    expect(above.length).toBeGreaterThan(5);
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    // Measured, on the machine that wrote this: about 16 ms on average in the ground, 22 at worst; about 4 above it.
    expect(mean(times)).toBeLessThan(12 * mean(above) + 10);
    expect(mean(times)).toBeLessThan(400);
    expect(Math.max(...times)).toBeLessThan(1500);
  });

  test('a run gone too low on level ground is still too low', () => {
    const run = new Run(['start'], 4, [], makeTerrain('hills'));
    let v = run.check('chute');
    for (let k = 0; k < 30 && v.ok; k++) { run.append('chute'); v = run.check('chute'); }
    expect(v).toEqual({ ok: false, why: 'low' });
  });

  test('machines, lifts and the finish still stay out of the ground', () => {
    const run = new Run(['start'], 10, [], ridge(12));
    lay(run, ['long', 'long', 'long']);
    for (const id of ['drums', 'wheel', 'plinko', 'spiral-l', 'lift', 'finish']) {
      expect(TUNNEL_PIECES.has(id)).toBe(false);
      const v = run.check(id);
      expect(v.ok, id).toBe(false);
    }
    // And inside a tunnel, nothing but plain track.
    lay(run, ['long', 'long']);
    expect(tunnelsOf(run)!.kind[run.swept.n - 1]).toBe(BORE);
    for (const id of ['drums', 'lift', 'finish']) expect(run.check(id).ok, id).toBe(false);
  });

  test('Flat has no tunnels, and the rules there are as before', () => {
    const run = new Run(['start'], 10, [], FLAT);
    let v = run.check('chute');
    for (let k = 0; k < 30 && v.ok; k++) { run.append('chute'); v = run.check('chute'); }
    expect(v).toEqual({ ok: false, why: 'low' });
    expect(tunnelsOf(run)).toBeNull();
    expect(bores(run, 'long', pieceGeom('long'), run.end, 'low')).toBe(false);
  });

  test('random builders on tunnel-free ground lay the same runs as before', () => {
    // With tunnels off, every verdict is the old one: the only verdicts that differ with tunnels on are plain track
    // accepted where the old rule said hill (or low, in the ground).
    function lcg(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
    const ids = ['straight', 'long', 'curve-l', 'curve-r', 'chute', 'uturn-l', 's-r', 'lift', 'drums', 'spiral-l'];
    for (const map of ['hills', 'canyon', 'island', 'summit'] as const) {
      const t = makeTerrain(map), off = noTunnels(t), rnd = lcg(map.length);
      expect(checksum(off)).toBe(checksum(t));
      const run = new Run(['start'], 10, [], off), other = new Run(['start'], 10, [], t);
      for (let k = 0; k < 60; k++) {
        const id = ids[Math.floor(rnd() * ids.length)], v = run.check(id), w = other.check(id);
        if (v.ok || !w.ok || !TUNNEL_PIECES.has(id) || (v.why !== 'hill' && v.why !== 'low')) expect(w, `${map} ${run.ids.join(' ')} + ${id}`).toEqual(v);
        if (v.ok) { run.append(id); other.append(id); }
      }
      expect(tunnelsOf(run)).toBeNull();
    }
  });
});

describe('the ground under a tunnel', () => {
  test('the run\'s own ground never changes; the trench and lids are made beside it', async () => {
    const t = ridge(12), before = checksum(t), h = Float32Array.from(t.grid!.h);
    const run = new Run(['start'], 10, [], t);
    lay(run, LONGS);
    const tn = tunnelsOf(run)!, R = await rapier(), sim = new Sim(R, t);
    sim.setTrack(run.swept, run.extras, run.finish, run.machines);
    sim.setTunnels(tn);
    for (let k = 0; k < 30; k++) sim.step();
    expect(run.terrain).toBe(t);
    expect(sim.terrain).toBe(t);
    expect(checksum(t)).toBe(before);
    expect(t.grid!.h).toEqual(h);
    // The physics ground is lower along the whole route; the drawn ground only at the cuttings.
    const mid = 3 * Math.round((tn.portals[0].at + tn.portals[1].at) / 2), x = run.swept.P[mid], z = run.swept.P[mid + 2], y = run.swept.P[mid + 1];
    expect(tn.ground(t).height(x, z)).toBeLessThan(y - 0.57);
    expect(drawnHeight(tn, t, x, z)).toBeCloseTo(t.height(x, z), 5);
    const c = 3 * (tn.portals[0].at - 8);
    expect(drawnHeight(tn, t, run.swept.P[c], run.swept.P[c + 2])).toBeLessThan(run.swept.P[c + 1] - 0.57);
    // Same ground object for the same terrain (a disaster's ground gets its own).
    expect(tn.ground(t)).toBe(tn.ground(t));
  });

  test('lids close the trench over the tunnel, at the hill\'s own height', () => {
    const t = ridge(12), run = new Run(['start'], 10, [], t);
    lay(run, LONGS);
    const tn = tunnelsOf(run)!, lid = tn.lids(t)!;
    expect(lid).not.toBeNull();
    expect(lid.idx.length % 3).toBe(0);
    const mid = 3 * Math.round((tn.portals[0].at + tn.portals[1].at) / 2), x = run.swept.P[mid], z = run.swept.P[mid + 2];
    let over = 0;
    for (let k = 0; k < lid.verts.length; k += 3) if (Math.abs(lid.verts[k] - x) <= 2 && Math.abs(lid.verts[k + 2] - z) <= 2) { over++; expect(lid.verts[k + 1]).toBeCloseTo(t.height(lid.verts[k], lid.verts[k + 2]), 4); }
    expect(over).toBeGreaterThan(0);
    // A cutting has no lid: a run with cuttings only has none at all.
    const cut = new Run(['start'], 10, [], ridge(4));
    lay(cut, LONGS);
    expect(tunnelsOf(cut)!.lids(cut.terrain)).toBeNull();
  });

  test('a marble dropped on the hill above a tunnel rests on the hill; one on the track goes through', async () => {
    const t = ridge(12), run = new Run(['start'], 10, [], t);
    lay(run, [...LONGS]);
    const tn = tunnelsOf(run)!, R = await rapier(), sim = new Sim(R, t);
    sim.setTrack(run.swept, run.extras, run.finish, run.machines);
    sim.setTunnels(tn);
    const mid = 3 * Math.round((tn.portals[0].at + tn.portals[1].at) / 2), P = run.swept.P;
    const spots = [[P[mid], P[mid + 2]], [P[mid] + 2, P[mid + 2] + 1.5], [P[mid] - 1, P[mid + 2] - 2.5]];
    const ms = spots.map(([x, z], i) => sim.spawnAt({ x, y: t.height(x, z) + 2, z }, i));
    for (let k = 0; k < 3 / STEP; k++) sim.step();
    for (const [i, m] of ms.entries()) {
      const p = m.body.translation();
      expect(p.y, `marble ${i}`).toBeGreaterThan(t.height(p.x, p.z) + MR - 0.15);
    }
    // A marble rolled down the track comes out the far side.
    const m = sim.spawn()!;
    let far = -Infinity;
    for (let k = 0; k < 20 / STEP; k++) { sim.step(); far = Math.max(far, m.body.translation().x); }
    expect(far).toBeGreaterThan(tn.portals[1].x + 3);
  });
});
