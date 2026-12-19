import { describe, expect, test } from 'vitest';
import { rapier } from './helpers';
import { noTunnels } from '../src/core/tunnels';
import { Run, DEMO_RUN, WHY } from '../src/core/run';
import { Sim, WATER } from '../src/core/sim';
import { PIECES } from '../src/core/pieces';
import { FLAT, REACH, CELL, MAPS, HILLS, roll, roomy, cutTrench, TRENCH, CANYON, ISLAND, MOUNTAIN, SUMMIT, makeTerrain, gridTerrain, gridHeight, checksum, mapOf, terrainOf, defaultSeed } from '../src/core/terrain';
import { eyeAt, blocked, pickVantage } from '../src/core/vantage';
import { along, STEP } from '../src/core/sim';
import { Gate, Pileup, stillComing } from '../src/core/machines';
import { WORLDS, G0 } from '../src/core/constants';
import { placeProps, skinOf, PROP_GROUP } from '../src/core/scenery';

const N = 2 * REACH / CELL + 1;
/** A ground made by hand: level at 0 except what `shape` says. */
function handMade(shape: (x: number, z: number) => number, water = -Infinity) {
  const h = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] = shape(-REACH + i * CELL, -REACH + j * CELL);
  return gridTerrain('flat', 0, 0, water, h);
}

describe('Flat', () => {
  test('is height 0 everywhere, with no water, and is what a run gets by default', () => {
    expect(makeTerrain('flat', 7)).toBe(FLAT);
    expect(FLAT.height(12, -300)).toBe(0);
    expect(FLAT.water).toBe(-Infinity);
    expect(new Run().terrain).toBe(FLAT);
  });

  test('gives the same verdicts as no terrain at all, for every piece after a spread of runs', () => {
    for (const ids of [['start'], DEMO_RUN.slice(0, 5), ['start', 'chute', 'chute', 'chute', 'chute'], ['start', 'spiral-l', 'spiral-r', 'helix-l']]) {
      const a = new Run(ids), b = new Run(ids, undefined, [], FLAT);
      for (const id of PIECES.map(p => p.id)) expect(b.check(id), `${ids.join(' ')} + ${id}`).toEqual(a.check(id));
    }
  });
});

describe('shaped ground', () => {
  test('height() cuts each cell the way the physics heightfield does', async () => {
    let s = 9;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const t = handMade(() => rnd() * 6 - 3), R = await rapier(), sim = new Sim(R, t);
    sim.world.step();
    let worst = 0;
    for (let k = 0; k < 400; k++) {
      const x = (rnd() - 0.5) * 40, z = (rnd() - 0.5) * 40;
      const hit = sim.world.castRay(new R.Ray({ x, y: 50, z }, { x: 0, y: -1, z: 0 }), 100, true);
      expect(hit).not.toBeNull();
      worst = Math.max(worst, Math.abs(50 - hit!.timeOfImpact - t.height(x, z)));
    }
    expect(worst).toBeLessThan(1e-3);
    // Beyond the grid: level at the outer height, on both sides.
    for (const [x, z] of [[REACH + 5, 0], [0, -REACH - 40], [-REACH - 1, REACH + 1]]) {
      const hit = sim.world.castRay(new R.Ray({ x, y: 50, z }, { x: 0, y: -1, z: 0 }), 100, true);
      expect(50 - hit!.timeOfImpact).toBeCloseTo(0, 3);
    }
  });

  test('height() matches the grid at its points and is level beyond it', () => {
    const t = handMade((x, z) => x * 0.01 + z * 0.02);
    expect(t.height(10, 20)).toBeCloseTo(0.5, 5);
    expect(t.height(11, 21)).toBeCloseTo(0.11 + 0.42, 5);
    expect(t.height(REACH + 1, 0)).toBe(0);
    expect(gridHeight(t.grid!, -2, NaN, 0)).toBe(-2);
  });

  test('a hill in the way is told apart from a run that has come down too low', () => {
    // A ridge across the way ahead, 6 high, 30 out.
    const ridge = handMade(x => Math.max(0, 6 - Math.abs(x - 30) * 0.8));
    // With tunnels off: on shaped ground a hill in the way of plain track is a tunnel (test/tunnels.test.ts).
    const run = new Run(['start', 'long', 'long'], undefined, [], noTunnels(ridge));
    const flat = new Run(['start', 'long', 'long']);
    expect(flat.check('long').ok).toBe(true);
    let ids = [...run.ids], why = '';
    for (let k = 0; k < 12 && !why; k++) { const v = run.check('long'); if (!v.ok) why = v.why; else { run.append('long'); ids = run.ids; } }
    expect(why, ids.join(' ')).toBe('hill');
    // Too low on level ground is still "too low" (the ridge is behind the start this time).
    const behind = handMade(x => Math.max(0, 6 - Math.abs(x + 40) * 0.8));
    const down = (t: typeof FLAT) => { const r = new Run(['start'], undefined, [], t); let v = r.check('chute'); while (v.ok) { r.append('chute'); v = r.check('chute'); } return { ids: r.ids, v }; };
    const onFlat = down(FLAT);
    expect(onFlat.v).toEqual({ ok: false, why: 'low' });
    expect(down(behind)).toEqual(onFlat);
  });

  test('editing in the middle keeps the run on its ground', () => {
    const t = handMade(() => 0.1), run = new Run(['start', 'long', 'curve-l', 'long'], undefined, [], t);
    const r = run.removeAt(2);
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.run.terrain).toBe(t); expect(typeof r.run.check('long').ok).toBe('boolean'); }
  });

  test('the camera stays above the ground and counts a hill as in the way', () => {
    const hill = handMade((x, z) => Math.max(0, 8 - Math.hypot(x - 20, z) * 0.6));
    const at = { x: 40, y: 1, z: 0 };
    const eye = eyeAt(at, { theta: -Math.PI / 2, phi: 1.5 }, 30, hill);     // looking from x = 10, across the hill
    expect(eye.y).toBeGreaterThanOrEqual(hill.height(eye.x, eye.z) + 0.6 - 1e-9);
    const run = new Run(['start']);
    expect(blocked(run.swept, [], eye, at, -100, hill)).toBe(true);
    expect(blocked(run.swept, [], eye, at, -100, FLAT)).toBe(false);
  });
});

/**
 * Generation is frozen: a saved run is only valid on the ground it was built on. If one of these fails, the map's
 * shape changed. Do not update the number: give the changed map a new id instead (see terrain.ts).
 */
const PINNED: Record<string, string> = { flat: 'flat', hills: 'f6528d62', canyon: '186bdc70', island: '7d6664ed', summit: '6c876878', mountain: 'b671b484' };

describe('Rolling hills', () => {
  const hills = makeTerrain('hills', defaultSeed('hills'));

  test('every map\'s default ground is pinned', () => {
    for (const m of MAPS) expect(checksum(makeTerrain(m.id, m.seed)), m.id).toBe(PINNED[m.id]);
  });

  test('the same seed gives the same ground, another seed other ground', () => {
    expect(makeTerrain('hills', defaultSeed('hills'))).toBe(hills);
    expect(checksum(makeTerrain('hills', 12345))).not.toBe(checksum(hills));
  });

  test('a level start pad, hills and hollows within range, fading to the plain at the edge', () => {
    for (const seed of [defaultSeed('hills'), 1, 2, 77, 4242, 999999]) {
      const t = makeTerrain('hills', seed), g = t.grid!;
      let lo = Infinity, hi = -Infinity;
      for (let k = 0; k < g.h.length; k++) { lo = Math.min(lo, g.h[k]); hi = Math.max(hi, g.h[k]); }
      expect(hi, `seed ${seed}`).toBeLessThanOrEqual(HILLS.top + 1e-4);
      expect(lo, `seed ${seed}`).toBeGreaterThanOrEqual(HILLS.bottom - 1e-4);
      expect(hi - lo, `seed ${seed}`).toBeGreaterThan(8);
      for (let a = 0; a < 32; a++) for (const r of [0, 4, 8, HILLS.pad]) expect(t.height(r * Math.cos(a / 5.1), r * Math.sin(a / 5.1))).toBe(0);
      for (const v of [-REACH, -REACH + 1, REACH - 1, REACH]) { expect(t.height(v, 37)).toBeCloseTo(t.outer, 5); expect(t.height(-12, v)).toBeCloseTo(t.outer, 5); }
      expect(t.height(REACH + 30, 3)).toBe(t.outer);
      // Ponds lie in the deepest hollows, never deeper than 3, and never near the start.
      expect(t.water, `seed ${seed}`).toBe(HILLS.pond);
      expect(t.water - lo, `seed ${seed}`).toBeLessThanOrEqual(3);
      expect(t.water - lo, `seed ${seed}`).toBeGreaterThan(1);
    }
  });

  test('the demo run fits, and hills turn up among the reasons a piece does not', () => {
    expect(new Run(DEMO_RUN, undefined, [], hills).ids).toEqual(DEMO_RUN);
    // Long straights from the start toward the hills ahead, at a few headings.
    const why = new Set<string>();
    for (const turn of [[], ['curve-l'], ['curve-r'], ['curve-l', 'curve-l'], ['curve-r', 'curve-r']]) {
      const run = new Run(['start', ...turn], undefined, [], noTunnels(hills));   // tunnels off (else plain track bores through)
      for (let k = 0; k < 40; k++) { const v = run.check('long'); if (!v.ok) { why.add(v.why); break; } run.append('long'); }
    }
    expect([...why]).toContain('hill');
  });

  test('a save keeps its map; older saves and unknown maps are Flat', () => {
    expect(mapOf(FLAT)).toBeUndefined();
    expect(terrainOf(undefined)).toBe(FLAT);
    expect(terrainOf(mapOf(hills))).toBe(hills);
    expect(terrainOf(JSON.parse(JSON.stringify({ id: 'hills', seed: 31 })))).toBe(makeTerrain('hills', 31));
    expect(terrainOf({ id: 'moonscape', seed: 1 })).toBe(FLAT);
  });

  test('the physics ground is the drawn and ruled ground', async () => {
    const R = await rapier(), sim = new Sim(R, hills);
    sim.world.step();
    let worst = 0, s = 5;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let k = 0; k < 300; k++) {
      const x = (rnd() - 0.5) * 2 * (REACH + 20), z = (rnd() - 0.5) * 2 * (REACH + 20);
      const hit = sim.world.castRay(new R.Ray({ x, y: 50, z }, { x: 0, y: -1, z: 0 }), 100, true);
      worst = Math.max(worst, Math.abs(50 - hit!.timeOfImpact - hills.height(x, z)));
    }
    expect(worst).toBeLessThan(1e-3);
  });

  test('a marble dropped on a slope rolls downhill and is out of the race', async () => {
    // The steepest spot within 60 of the start.
    let best = { x: 0, z: 0, s: 0 };
    for (let x = -60; x <= 60; x += 2) for (let z = -60; z <= 60; z += 2) {
      const sl = Math.hypot(hills.height(x + 1, z) - hills.height(x - 1, z), hills.height(x, z + 1) - hills.height(x, z - 1)) / 2;
      if (sl > best.s) best = { x, z, s: sl };
    }
    const R = await rapier(), sim = new Sim(R, hills);
    sim.setGravity(WORLDS.jupiter.g);
    const y0 = hills.height(best.x, best.z), m = sim.spawnAt({ x: best.x, y: y0 + 0.6, z: best.z }, 0);
    for (let t = 0; t < 4 * Math.sqrt(G0 / sim.g); t += STEP) sim.step();
    const p = m.body.translation();
    expect(p.y - hills.height(p.x, p.z)).toBeLessThan(0.4);           // on the ground, not in it or under it
    expect(hills.height(p.x, p.z)).toBeLessThan(y0 - 0.5);            // and further down
    expect(m.at).toBe(-1);
    expect(along(m, hills)).toBe(-Infinity);
  });

  test('a race on Rolling hills gets everyone home', async () => {
    const R = await rapier(), run = new Run(DEMO_RUN, undefined, [], hills), sim = new Sim(R, hills);
    sim.setGravity(WORLDS.jupiter.g);
    sim.setTrack(run.swept, run.extras, run.finish, run.machines);
    (sim.machines.find(m => m instanceof Gate) as Gate).race(sim, 10);
    for (let t = 0; t < 90 * Math.sqrt(G0 / sim.g) && sim.home < 10; t += STEP) sim.step();
    expect(sim.home).toBe(10);
  });
});

describe('water', () => {
  test('counts as ground for the height rule, and track may cross it', () => {
    // A lake from 6 ahead of the start onward: its bed at -4, its water at -1. The same land without the water.
    const bed = (x: number) => (x > 6 ? -4 : 0), wet = handMade(bed, -1), dried = handMade(bed);
    const down = (t: typeof FLAT) => { const r = new Run(['start'], undefined, [], t); let v = r.check('chute'); while (v.ok) { r.append('chute'); v = r.check('chute'); } return { y: r.end.y, v, over: t.height(r.end.x, r.end.z) }; };
    const a = down(wet), b = down(dried);
    expect(a.over).toBe(-4);                                    // stopped out over the lake
    expect(a.v).toEqual({ ok: false, why: 'low' });             // "too low", not "a hill"
    expect(a.y).toBeGreaterThan(b.y + 2);                       // the water stopped it about 3 higher than the bed would
  });

  test('the finish needs dry land; everything else may stand over water', () => {
    const lake = (x: number, z: number) => (x > 8 && x < 150 && Math.abs(z) < 60 ? -4 : 0), t = handMade(lake, -1);
    const run = new Run(['start'], undefined, [], t);
    expect(run.check('finish')).toEqual({ ok: true });
    const seen: string[] = [];
    for (let k = 0; k < 4; k++) {
      expect(run.append('long').ok).toBe(true);
      expect(t.height(run.end.x, run.end.z)).toBe(-4);          // track out over the lake
      const v = run.check('finish');
      seen.push(v.ok ? 'ok' : v.why);
    }
    expect(seen).toEqual(['wet', 'wet', 'wet', 'wet']);
    expect(WHY.wet).toBe('The finish needs dry land.');
    // Mechanisms may stand in it on legs.
    expect(run.check('toilet').ok || run.check('frog').ok || run.check('well').ok).toBe(true);
  });

  test('Flat verdicts are unchanged by the water rules (no water anywhere)', () => {
    for (const ids of [DEMO_RUN.slice(0, 7), ['start', 'long', 'long', 'curve-l']]) {
      const a = new Run(ids), b = new Run(ids, undefined, [], handMade(() => 0));
      for (const id of PIECES.map(p => p.id)) expect(b.check(id), `${ids.join(' ')} + ${id}`).toEqual(a.check(id));
    }
  });

  test('a marble dropped in a pond floats, drifts and is out of the race', async () => {
    const hills = makeTerrain('hills', defaultSeed('hills')), g = hills.grid!;
    // The deepest pond point within 80 of the start.
    let at = { x: 0, z: 0, h: Infinity };
    for (let j = 0; j < g.n; j++) for (let i = 0; i < g.n; i++) {
      const x = g.x0 + i * g.cell, z = g.z0 + j * g.cell, h = g.h[j * g.n + i];
      if (Math.hypot(x, z) < 80 && h < at.h) at = { x, z, h };
    }
    expect(at.h).toBeLessThan(hills.water - 1);
    const R = await rapier(), sim = new Sim(R, hills);
    sim.setGravity(WORLDS.jupiter.g);
    expect(sim.water).toBe(hills.water);
    const m = sim.spawnAt({ x: at.x, y: hills.water + 3, z: at.z }, 0);
    const lows: number[] = [];
    for (let t = 0; t < 6; t += STEP) { sim.step(); if (t > 3) lows.push(m.body.translation().y); }
    const p = m.body.translation(), v = m.body.linvel();
    // Riding at the water line, its top out of the water, never down on the bed.
    expect(Math.min(...lows)).toBeGreaterThan(hills.water - 2 * 0.22);
    expect(Math.max(...lows)).toBeLessThan(hills.water + 0.22);
    expect(Math.min(...lows)).toBeGreaterThan(hills.height(p.x, p.z) + 0.22);
    expect(sim.afloat(m)).toBe(true);
    expect(Math.hypot(v.x, v.z)).toBeGreaterThan(0.3 * WATER.current);        // drifting
    expect(Math.hypot(p.x - at.x, p.z - at.z)).toBeGreaterThan(0.5);
    expect(m.at).toBe(-1);
    expect(along(m, hills, sim.water)).toBe(-Infinity);
    expect(stillComing(sim, 1e9, () => false)).toBe(false);
  });

  test('a pile-up gate does not wait for a marble floating in water, even above the usual ground (a raised water line)', async () => {
    const R = await rapier(), run = new Run(['start', 'long', 'pileup', 'straight', 'finish']), sim = new Sim(R);
    expect(run.ids.length).toBe(5);
    sim.setGravity(WORLDS.jupiter.g);
    sim.setTrack(run.swept, run.extras, run.finish, run.machines);
    sim.water = 2;                                               // as a flood would raise it: everything below 2 is under water
    (sim.machines.find(m => m instanceof Gate) as Gate).race(sim, 3);
    let t = 0, dunked = false;
    for (; t < 60 && sim.home < 2; t += STEP) {
      const m = sim.marbles[2];
      // Knocked off the track into the water beside it (by hand, as the stuck-marble test pins one).
      if (!dunked && m.at > 25) { dunked = true; m.body.setTranslation({ x: 0, y: 4, z: -20 }, true); m.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }
      sim.step(); sim.events.length = 0;
    }
    const m = sim.marbles[2];
    expect({ dunked, home: sim.home, afloat: sim.afloat(m) }).toEqual({ dunked: true, home: 2, afloat: true });
    expect(sim.machines.some(x => x instanceof Pileup)).toBe(true);
  }, 120000);
});

/** Checks every shaped map shares: a level start pad, water never deeper than 3, the demo run fits. */
function common(id: string, seeds: number[], water: (t: typeof FLAT) => void = () => {}) {
  test('a level start pad, water at most 3 deep, the demo run fits, on a spread of seeds', () => {
    for (const seed of seeds) {
      const t = makeTerrain(id, seed), g = t.grid!;
      expect(t.id).toBe(id);
      for (let a = 0; a < 32; a++) for (const r of [0, 4, 8, 10]) expect(t.height(r * Math.cos(a / 5.1), r * Math.sin(a / 5.1)), `seed ${seed}`).toBe(0);
      let lo = Infinity;
      for (let k = 0; k < g.h.length; k++) lo = Math.min(lo, g.h[k]);
      expect(t.water - Math.min(lo, t.outer), `seed ${seed}`).toBeLessThanOrEqual(3);
      expect(t.height(REACH + 30, 3)).toBe(t.outer);
      expect(new Run(DEMO_RUN, undefined, [], t).ids, `seed ${seed}`).toEqual(DEMO_RUN);
      water(t);
    }
  });
}

/** A race of ten at the game's gravity on a run built on a map: everyone home. */
async function raceHome(ids: string[], t: typeof FLAT) {
  const run = new Run(ids, undefined, [], t);
  expect(run.ids).toEqual(ids);
  const R = await rapier(), sim = new Sim(R, t);
  sim.setGravity(WORLDS.jupiter.g);
  sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  (sim.machines.find(m => m instanceof Gate) as Gate).race(sim, 10);
  for (let k = 0; k < 120 * 120 && sim.home < 10; k++) sim.step();
  expect(sim.home).toBe(10);
}

describe('Canyon', () => {
  const canyon = makeTerrain('canyon', defaultSeed('canyon'));
  /** Out over the rim, down three spirals over the river, and a finish on the floor beside it. */
  const DOWN = ['start', 'long', 'long', 'long', 'long', 'spiral-l', 'spiral-l', 'spiral-l', 'straight', 'finish'];
  common('canyon', [defaultSeed('canyon'), 0, 1, 77, 4242], t => {
    // About 19 deep, with a river on the floor.
    let lo = Infinity;
    for (let x = 20; x < 110; x += 1) lo = Math.min(lo, t.height(x, 0));
    expect(lo).toBeLessThan(-CANYON.depth);
    expect(lo).toBeGreaterThan(t.water - 3);
    expect(t.water).toBe(CANYON.river);
  });

  test('a run can drop into the canyon and finish on its floor, beside the river', () => {
    const run = new Run(DOWN, undefined, [], canyon);
    expect(run.ids).toEqual(DOWN);
    const f = run.finish!;
    expect(canyon.height(f.x, f.z)).toBeLessThan(-17);
    // Over the river the finish is refused.
    const wet = new Run(DOWN.slice(0, -2), undefined, [], canyon);
    expect(wet.check('finish')).toEqual({ ok: false, why: 'wet' });
  });

  test('the camera finds a clear view of a marble down in the canyon', () => {
    const run = new Run(DOWN, undefined, [], canyon), sw = run.swept;
    let tried = 0, clear = 0;
    for (let i = 0; i < sw.n; i += 6) {
      const at = { x: sw.P[3 * i], y: sw.P[3 * i + 1] - 0.3, z: sw.P[3 * i + 2] };
      if (canyon.height(at.x, at.z) > -12 || at.y > -8) continue;
      for (let k = 0; k < 8; k++) {
        tried++;
        const v = pickVantage(sw, run.occluders, at, i, { theta: k * 0.785, phi: 0.98 }, 30, canyon);
        if (v && !blocked(sw, run.occluders, eyeAt(at, v, 30, canyon), at, i, canyon)) clear++;
      }
    }
    expect(tried).toBeGreaterThan(40);
    expect(clear).toBe(tried);
  });

  test('a race into the canyon gets everyone home', async () => { await raceHome(DOWN, canyon); });
});

describe('Island', () => {
  const island = makeTerrain('island', defaultSeed('island'));
  /** Out over the sea on straights, round, and back to a finish on the island. */
  const OUT = ['start', 'curve-r', ...Array(14).fill('straight'), 'uturn-r', 'straight', 'straight', 'straight', 'finish'];
  common('island', [defaultSeed('island'), 1, 2, 77, 4242], t => {
    // The sea all round, as the level beyond the grid; the start 10 above it; the island about 150 across.
    expect(t.water).toBe(ISLAND.sea);
    expect(t.outer).toBeLessThan(t.water);
    for (const [x, z] of [[400, 0], [0, -400], [170, 170]]) expect(t.height(x, z)).toBe(t.outer);
    let across = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { let r = 0; while (t.height(r * dx, r * dz) > t.water) r++; across += r; }
    expect(across / 2).toBeGreaterThan(120);
    expect(across / 2).toBeLessThan(190);
    // Two islets: dry land well out at sea, not joined to the island.
    const dryFar: [number, number][] = [];
    for (let x = -150; x <= 150; x += 2) for (let z = -150; z <= 150; z += 2) if (Math.hypot(x, z) > 105 && t.height(x, z) > t.water) dryFar.push([x, z]);
    const groups: [number, number][] = [];
    for (const p of dryFar) if (!groups.some(g => Math.hypot(g[0] - p[0], g[1] - p[1]) < 40)) groups.push(p);
    expect(groups.length, `seed ${t.seed}`).toBeGreaterThanOrEqual(2);
  });

  test('track may run out over the sea, but the finish has to come back to land', () => {
    const run = new Run(OUT, undefined, [], island);
    expect(run.ids).toEqual(OUT);
    const sw = run.swept;
    let over = 0;
    for (let i = 0; i < sw.n; i++) if (island.height(sw.P[3 * i], sw.P[3 * i + 2]) < island.water) over++;
    expect(over).toBeGreaterThan(100);
    expect(new Run(OUT.slice(0, 17), undefined, [], island).check('finish')).toEqual({ ok: false, why: 'wet' });
  });

  test('a race out over the sea and back gets everyone home', async () => { await raceHome(OUT, island); });
});

describe('Mountain', () => {
  const mountain = makeTerrain('mountain', defaultSeed('mountain'));
  /** A long run down the mountain, through mechanisms, to a finish about 25 below the start. */
  const DOWN = ['start', 'drop', 'long', 'long', 'drums', 's-r', 'long', 'drums', 'drop', 'spiral-l', 'finish'];
  common('mountain', [defaultSeed('mountain'), 1, 2, 77, 4242], t => {
    // The summit about 20 above the start and behind it; the valley about 30 below, ahead, with a lake.
    let top = -Infinity, at = 0;
    for (let x = -100; x <= 0; x += 1) if (t.height(x, 0) > top) { top = t.height(x, 0); at = x; }
    expect(top).toBeGreaterThan(17);
    expect(top).toBeLessThan(24);
    expect(at).toBeLessThan(-25);
    expect(t.height(140, 0)).toBeLessThan(-27);
    expect(t.outer).toBe(MOUNTAIN.valley);
    let wet = 0;
    for (let x = 40; x <= 150; x += 2) for (let z = -100; z <= 100; z += 2) if (t.height(x, z) < t.water) wet++;
    expect(wet).toBeGreaterThan(50);
  });

  test('gives about 35 of height to use: a run can finish about 25 below the start', () => {
    const run = new Run(DOWN, undefined, [], mountain);
    expect(run.ids).toEqual(DOWN);
    expect(run.finish!.y).toBeLessThan(-20);
  });

  test('the camera finds a clear view of a marble on the way down, with the mountain behind', () => {
    const run = new Run(DOWN, undefined, [], mountain), sw = run.swept;
    let tried = 0, clear = 0;
    for (let i = 0; i < sw.n; i += 8) {
      const at = { x: sw.P[3 * i], y: sw.P[3 * i + 1] - 0.3, z: sw.P[3 * i + 2] };
      for (let k = 0; k < 8; k++) {
        tried++;
        const v = pickVantage(sw, run.occluders, at, i, { theta: k * 0.785, phi: 0.98 }, 30, mountain);
        if (v && !blocked(sw, run.occluders, eyeAt(at, v, 30, mountain), at, i, mountain)) clear++;
      }
    }
    expect(tried).toBeGreaterThan(80);
    expect(clear / tried).toBeGreaterThan(0.97);
  });

  test('a race down the mountain gets everyone home', async () => { await raceHome(DOWN, mountain); });
});

describe('Mountain (the start on the summit)', () => {
  const peak = makeTerrain('summit', defaultSeed('summit'));
  /** A long run down the mountain, through mechanisms, to a finish far below the start. */
  const DOWN = ['start', 'long', 'long', 'drop', 'long', 'drums', 'long', 'drop', 'spiral-l', 'long', 'drop', 'spiral-r', 'long', 'finish'];
  common('summit', [defaultSeed('summit'), 0, 1, 77, 4242], t => {
    const g = t.grid!;
    // Nothing anywhere is higher than the start pad: it is the summit.
    let hi = -Infinity, lo = Infinity;
    for (let k = 0; k < g.h.length; k++) { hi = Math.max(hi, g.h[k]); lo = Math.min(lo, g.h[k]); }
    expect(hi, `seed ${t.seed}`).toBeLessThanOrEqual(0);
    // The ground falls away on every side, to the valley floor about 46 below, level beyond the grid.
    expect(t.outer).toBe(SUMMIT.valley);
    for (let a = 0; a < 16; a++) {
      const c = Math.cos(a * Math.PI / 8), s = Math.sin(a * Math.PI / 8), at = (r: number) => t.height(r * c, r * s);
      expect(at(30), `seed ${t.seed} dir ${a}`).toBeLessThan(-3);
      expect(at(60)).toBeLessThan(at(30) - 8);
      expect(at(100)).toBeLessThan(at(60) - 8);
      expect(at(165)).toBeLessThan(-44);
      expect(at(165)).toBeGreaterThan(-50);
    }
    // A lake in the valley: at most 2.5 deep, and well away from the start.
    expect(t.water).toBe(SUMMIT.lake);
    expect(t.water - lo, `seed ${t.seed}`).toBeLessThanOrEqual(2.5);
    let wet = 0, near = Infinity;
    for (let k = 0; k < g.h.length; k++) if (g.h[k] < t.water) { wet++; near = Math.min(near, Math.hypot(g.x0 + (k % g.n) * g.cell, g.z0 + Math.floor(k / g.n) * g.cell)); }
    expect(wet, `seed ${t.seed}`).toBeGreaterThan(100);
    expect(near, `seed ${t.seed}`).toBeGreaterThan(105);
    // Snow from its own line, below the start: the start pen stands in snow.
    expect(t.snow).toBe(SUMMIT.snow);
    expect(t.snow!).toBeLessThan(-3);
  });

  test('is the Mountain in the picker; the first Mountain is hidden there but still loads, on the same ground', () => {
    const shown = MAPS.filter(m => !m.hidden);
    expect(shown.find(m => m.id === 'summit')?.name).toBe('Mountain');
    expect(shown.some(m => m.id === 'mountain')).toBe(false);
    // An old save or shared run on the first Mountain gets its own ground back.
    const old = terrainOf(JSON.parse(JSON.stringify({ id: 'mountain', seed: 0 })));
    expect(old.id).toBe('mountain');
    expect(checksum(old)).toBe('b671b484');
    expect(terrainOf(mapOf(peak))).toBe(peak);
    // Only the summit Mountain sets its own snow line; every other map keeps the usual one.
    for (const m of MAPS) if (m.id !== 'summit') expect(makeTerrain(m.id, m.seed).snow, m.id).toBeUndefined();
  });

  test('a long run down finishes far below the start', () => {
    const run = new Run(DOWN, undefined, [], peak);
    expect(run.ids).toEqual(DOWN);
    expect(run.finish!.y).toBeLessThan(-30);
    // Its supports stay a sensible length: never more than 20 above the ground under the track.
    const sw = run.swept;
    let tallest = 0;
    for (let i = 0; i < sw.n; i++) tallest = Math.max(tallest, sw.P[3 * i + 1] - peak.height(sw.P[3 * i], sw.P[3 * i + 2]));
    expect(tallest).toBeLessThan(20);
  });

  test('no trees on the snow', () => {
    for (const skin of ['meadow', 'snow']) {
      const kinds = skinOf(skin).kinds, props = placeProps(skin, peak);
      expect(props.length).toBeGreaterThan(50);
      for (const p of props) if (PROP_GROUP[kinds[p.kind].id] === 'tree') expect(p.y, `${skin} ${kinds[p.kind].id}`).toBeLessThan(peak.snow!);
    }
  });

  test('the camera finds a clear view of a marble on the way down the slope', () => {
    const run = new Run(DOWN, undefined, [], peak), sw = run.swept;
    let tried = 0, clear = 0;
    for (let i = 0; i < sw.n; i += 8) {
      const at = { x: sw.P[3 * i], y: sw.P[3 * i + 1] - 0.3, z: sw.P[3 * i + 2] };
      for (let k = 0; k < 8; k++) {
        tried++;
        const v = pickVantage(sw, run.occluders, at, i, { theta: k * 0.785, phi: 0.98 }, 30, peak);
        if (v && !blocked(sw, run.occluders, eyeAt(at, v, 30, peak), at, i, peak)) clear++;
      }
    }
    expect(tried).toBeGreaterThan(80);
    expect(clear / tried).toBeGreaterThan(0.97);
  });

  test('a race down from the summit gets everyone home', async () => { await raceHome(DOWN, peak); });
});

describe('the dice', () => {
  test('offer only roomy lands of the same map, never the one showing', () => {
    let s = 3;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (const id of ['hills', 'canyon', 'island', 'summit', 'mountain'] as const) for (let k = 0; k < 4; k++) {
      const t = roll(id, defaultSeed(id), rnd);
      expect(t.id).toBe(id);
      expect(t.seed).not.toBe(defaultSeed(id));
      expect(roomy(t), `${id} ${t.seed}`).toBe(true);
    }
    // The check turns some Rolling hills lands down: water or a rise ahead of the start.
    let no = 0;
    for (let seed = 0; seed < 12; seed++) if (!roomy(makeTerrain('hills', seed))) no++;
    expect(no).toBeGreaterThan(3);
  });
});

describe('trenches (a hook for disasters)', () => {
  const line = [{ x: 30, z: -40 }, { x: 20, z: 0 }, { x: 34, z: 36 }];
  test('cutTrench gives a new ground with a trench of the stated depth, leaves the old one and the start pad alone, and its grid matches height()', () => {
    for (const t of [FLAT, makeTerrain('hills', 0), makeTerrain('mountain', 0)]) {
      const before = checksum(t), copy = t.grid ? Float32Array.from(t.grid.h) : null;
      const cut = cutTrench(t, line, 6, 3);
      expect(cut).not.toBe(t);
      expect([cut.id, cut.seed, cut.water, cut.outer]).toEqual([t.id, t.seed, t.water, t.outer]);
      expect(cut.grid).not.toBeNull();
      expect(cut.grid!.h).not.toBe(t.grid?.h);
      // The old ground is unchanged, and so is its checksum (and the cached map's).
      expect(checksum(t)).toBe(before);
      if (copy) expect(t.grid!.h).toEqual(copy);
      if (t.grid) expect(checksum(makeTerrain(t.id, t.seed))).toBe(before);
      // As deep as asked at the bottom, never deeper, and nothing raised.
      let deepest = 0, raised = 0, differ = 0;
      const g = cut.grid!;
      for (let j = 0; j < g.n; j++) for (let i = 0; i < g.n; i++) {
        const x = g.x0 + i * g.cell, z = g.z0 + j * g.cell, drop = t.height(x, z) - g.h[j * g.n + i];
        if (drop < -1e-5) raised++;
        deepest = Math.max(deepest, drop);
        // Its grid and height() agree.
        if (Math.abs(cut.height(x, z) - g.h[j * g.n + i]) > 1e-5) differ++;
      }
      expect({ raised, differ }).toEqual({ raised: 0, differ: 0 });
      expect(deepest).toBeCloseTo(3, 4);
      // Wide enough to show: at least two grid points across, anywhere along it away from the start.
      expect(t.height(20, 0) - cut.height(20, 0)).toBeCloseTo(3, 4);
      expect(t.height(22, 0) - cut.height(22, 0)).toBeGreaterThan(0.5);
      expect(t.height(30, 0) - cut.height(30, 0)).toBe(0);
      // The start pad stays level and uncut, even for a trench right through it.
      const through = cutTrench(t, [{ x: -40, z: 0 }, { x: 40, z: 0 }], 4, 5);
      for (let a = 0; a < 64; a++) for (const r of [0, 3, 6, 9, 10]) {
        const x = Math.cos(a * Math.PI / 32) * r, z = Math.sin(a * Math.PI / 32) * r;
        expect(through.height(x, z)).toBe(t.height(x, z));
      }
      expect(t.height(30, 0) - through.height(30, 0)).toBeCloseTo(5, 4);
    }
    // A width under 4 is widened to 4.
    const thin = cutTrench(FLAT, [{ x: 40, z: -20 }, { x: 40, z: 20 }], 1, 2);
    expect(-thin.height(40, 0)).toBeCloseTo(2, 4);
    expect(-thin.height(41, 0)).toBeGreaterThan(0);
    expect(TRENCH.minWidth).toBe(4);
  });

  test('a marble resting on the ground falls into a trench cut under it mid-race', async () => {
    const R = await rapier(), sim = new Sim(R, FLAT);
    sim.setGravity(WORLDS.jupiter.g);
    const m = sim.spawnAt({ x: 30, y: 0.3, z: 0 }, 0);
    for (let t = 0; t < 1.5; t += STEP) sim.step();
    expect(m.body.translation().y).toBeLessThan(0.3);              // at rest on the ground
    expect(m.body.translation().y).toBeGreaterThan(0.15);
    sim.setTerrain(cutTrench(FLAT, [{ x: 30, z: -20 }, { x: 30, z: 20 }], 6, 3));
    for (let t = 0; t < 1.5; t += STEP) sim.step();
    const p = m.body.translation();
    expect(p.y).toBeLessThan(-2.5);                               // down in the trench, on its floor
    expect(p.y).toBeGreaterThan(-3);
    expect(Math.abs(p.x - 30)).toBeLessThan(1.5);
  });
});
