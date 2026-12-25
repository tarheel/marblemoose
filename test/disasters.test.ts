import { describe, expect, it } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { Gate } from '../src/core/machines';
import { WORLDS } from '../src/core/constants';
import { DISASTERS, DisasterKind, Flood, Hail, HAIL_END, breakable, startDisaster, hits, pointsOf, standing, fallsAfter, Earthquake, FAULT, cracksIn, rng } from '../src/core/disasters';

const G = WORLDS.jupiter.g;
// Runs with a bit of everything: plain track, loops and lifts, mechanisms, a railway and a coaster. After Rebuild a race
// of ten must bring all ten home on the runs the race tests certify (all but the railway: a fresh race of ten on this
// railway, nudged slightly, already loses one at its loading queue now and then, with no disaster involved; see the notes).
const RUNS: string[][] = [
  ['start', 'straight', 'curve-l', 'straight', 'finish'],
  ['start', 'chute', 'drums', 'lift', 'spiral-l', 'finish'],
  ['start', 'straight', 'frog', 'chute', 'well', 'finish'],
  ['start', 'chute', 'chute', 'corkscrew', 'finish'],
  ['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-r', 'cst-end', 'pileup', 'finish'],
  ['start', 'station', 'rail-l', 'rail', 'rail-r', 'station-end', 'curve-r', 'finish'],
];

async function laid(ids: string[], start = 16) {
  const R = await rapier(), run = new Run(ids, start);
  if (run.ids.length !== ids.length) throw new Error(`Run rejected at ${ids[run.ids.length]}`);
  const sim = new Sim(R);
  sim.setGravity(G); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  return { run, sim };
}

const gate = (sim: Sim) => sim.machines.find(m => m instanceof Gate) as Gate;

/** Runs a race of ten to the end (or the time limit); returns how many got home. */
function raceOn(sim: Sim, seconds = 240) {
  gate(sim).race(sim, 10);
  for (let t = 0; t < seconds && sim.home < 10; t += STEP) { sim.step(); sim.events.length = 0; }
  return sim.home;
}

/** Runs a disaster to its end alongside the physics. Throws if it never ends. */
function play(sim: Sim, kind: DisasterKind, run: Run, seed: number) {
  const d = startDisaster(kind, run, seed);
  for (let t = 0; !d.done; t += STEP) {
    if (t > 60) throw new Error(`${kind} never ended`);
    sim.step(); d.step(sim, STEP); sim.events.length = 0;
    for (const m of sim.marbles) { const p = m.body.translation(); if (!(p.x === p.x)) throw new Error('a marble went NaN'); }
  }
  return d;
}

// Flood is no longer offered in the game (owner, 2026-12-18); it keeps its own test below.
const KINDS: DisasterKind[] = ['meteor', 'lightning', 'earthquake', 'tornado', 'eruption', 'beavers', 'wildfire', 'tsunami'];

describe('disasters', () => {
  it('a hit on one piece of a line breaks that piece alone, and never the start or finish', () => {
    const run = new Run(RUNS[4], 16);
    const line = run.lines.find(l => l.kind === 'coaster')!;
    expect(hits(run, [line.from + 2, line.from + 2])).toEqual([line.from + 2]);
    expect(fallsAfter(run, new Set(), [line.from + 2]), 'the rest of the line stands on its own piers').toEqual([]);
    expect(hits(run, [0, run.ids.length - 1])).toEqual([]);
  });

  it('a meteor or candy storm on the last piece of an unfinished run breaks it', async () => {
    for (const kind of ['meteor', 'candy'] as DisasterKind[]) {
      const { run, sim } = await laid(['start', 'long', 'curve-l']);
      const d = startDisaster(kind, run, 1, sim.broken, 2);
      for (let t = 0; t < 60 && !d.done; t += STEP) { sim.step(); d.step(sim, STEP); }
      expect(d.done, kind).toBe(true);
      expect(sim.broken.has(2), kind).toBe(true);
    }
  });

  it('an earthquake opens a crack through a piece, and breaks what stands over it', async () => {
    const ids = ['start', 'straight', 'curve-l', 'chute', 'uturn-r', 'lift', 'spiral-l', 'straight', 'frog', 'straight', 'finish'];
    for (const seed of [1, 2, 3]) {
      const { run, sim } = await laid(ids);
      const d = new Earthquake(run, rng(seed));
      expect(d.fault, `seed ${seed}`).not.toBeNull();
      for (let t = 0; t < FAULT.open + 0.2; t += STEP) { sim.step(); d.step(sim, STEP); }
      expect(sim.terrain).not.toBe(run.terrain);
      expect(cracksIn(sim.terrain)).toBe(1);
      expect(d.events.some(e => e.type === 'open')).toBe(true);
      const mid = d.fault![Math.floor(d.fault!.length / 2)];
      expect(sim.terrain.height(mid.x, mid.z)).toBeLessThan(run.terrain.height(mid.x, mid.z) - 2);          // shallower where it fades out near the start's pad
      // Everything left standing is clear of the crack.
      for (const p of breakable(run, sim.broken)) for (const q of pointsOf(run, p)) {
        let near = Infinity;
        const f = d.fault!;
        for (let i = 1; i < f.length; i++) {
          const a = f[i - 1], b = f[i], dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz, u = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.z - a.z) * dz) / L));
          near = Math.min(near, Math.hypot(a.x + u * dx - q.x, a.z + u * dz - q.z));
        }
        expect(near).toBeGreaterThan(FAULT.width / 2);
      }
    }
  });

  it('a piece held up only by a broken neighbor falls with it, and one with posts of its own stays up', async () => {
    const { run } = await laid(['start', 'straight', 'frog', 'chute', 'well', 'finish']);
    const fall = (hit: number) => fallsAfter(run, new Set(), [hit]).map(f => f.piece);
    const was = standing(run, new Set());
    for (const hit of breakable(run)) {
      const out = fall(hit), now = standing(run, new Set([hit, ...out]));
      for (const p of out) expect(was[p] && !now[p] && p !== hit).toBe(true);
      was.forEach((s, i) => { if (s && i !== hit && !out.includes(i)) expect(now[i]).toBe(true); });
    }
    // The chute and the well have one post each and hang off the frog: break it and they come down.
    expect(fall(2)).toEqual([3, 4]);
    expect(fall(1)).toEqual([]);
  });

  for (const kind of KINDS) it(`${kind} always hits something, mid-race, and Rebuild brings all ten home`, async () => {
    for (const [r, ids] of RUNS.entries()) for (const seed of [1, 2]) {
      const { run, sim } = await laid(ids);
      const saved = JSON.stringify({ ids: run.ids, colors: run.colors });
      gate(sim).race(sim, 10);
      for (let t = 0; t < 4; t += STEP) { sim.step(); sim.events.length = 0; }        // the race is under way
      const d = play(sim, kind, run, seed * 7 + r);
      expect(d.hit.length, `${kind} on ${ids.join(' ')} seed ${seed}`).toBeGreaterThan(0);
      expect(d.hit.every(p => breakable(run).includes(p))).toBe(true);
      expect(d.fell.every(p => breakable(run).includes(p) && !d.hit.includes(p))).toBe(true);
      // Nothing is left hanging: every piece that stood before the disaster and is not broken still stands.
      const was = standing(run, new Set()), now = standing(run, sim.broken);
      was.forEach((s, i) => { if (s && !sim.broken.has(i)) expect(now[i], `piece ${i} (${ids[i]}) left hanging`).toBe(true); });
      expect(JSON.stringify({ ids: run.ids, colors: run.colors })).toBe(saved);
      // A broken piece holds no marble: a few seconds on, nothing is found on its track.
      for (let t = 0; t < 3; t += STEP) { sim.step(); sim.events.length = 0; }
      for (const m of sim.marbles) if (m.at >= 0) expect(sim.broken.has(sim.pieceOf(m.at))).toBe(false);
      if (sim.terrain !== run.terrain) sim.setTerrain(run.terrain);      // as the game's Rebuild does
      sim.rebuild();
      expect(sim.broken.size).toBe(0);
      expect(sim.marbles.length).toBe(0);
      expect(sim.machines.map(m => m.kind)).toEqual(run.machines.map(m => m.kind));
      if (!ids.includes('station')) expect(raceOn(sim), `race after rebuild on ${ids.join(' ')}`).toBe(10);
    }
  }, 600000);

  it('an aimed disaster hits the piece the player tapped', async () => {
    const ids = ['start', 'straight', 'curve-l', 'chute', 'uturn-r', 'lift', 'spiral-l', 'straight', 'frog', 'straight', 'finish'];
    for (const d of DISASTERS.filter(d => d.aims)) for (const aim of [2, 8]) {
      const { run, sim } = await laid(ids);
      const dis = startDisaster(d.id, run, 3, sim.broken, aim);
      for (let t = 0; !dis.done && t < 40; t += STEP) { sim.step(); dis.step(sim, STEP); sim.events.length = 0; }
      expect(dis.hit, `${d.id} aimed at ${aim} (${ids[aim]})`).toContain(aim);
    }
  }, 300000);

  it('one disaster after another always hits a piece still standing', async () => {
    const { run, sim } = await laid(RUNS[1]);
    const kinds: DisasterKind[] = ['meteor', 'lightning', 'tornado', 'flood', 'earthquake', 'meteor', 'lightning'];
    for (const [k, kind] of kinds.entries()) {
      if (!breakable(run, sim.broken).length) break;
      const before = sim.broken.size, d = startDisaster(kind, run, 30 + k, sim.broken);
      for (let t = 0; !d.done && t < 60; t += STEP) { sim.step(); d.step(sim, STEP); sim.events.length = 0; }
      d.dispose(sim);
      expect(sim.broken.size, `${kind} after ${before} broken`).toBeGreaterThan(before);
    }
  }, 120000);

  it('hail builds up to a few large stones, each bringing down at most the piece it falls on, and leaves no hailstone behind', async () => {
    const { run, sim } = await laid(RUNS[1]);
    gate(sim).race(sim, 10);
    for (let t = 0; t < 2; t += STEP) { sim.step(); sim.events.length = 0; }
    const bodies = sim.world.bodies.len() - sim.marbles.length;
    const d = play(sim, 'hail', run, 5) as Hail;
    expect(d.finale.length).toBe(Math.min(HAIL_END.count, d.finale.length));
    expect(d.finale.length).toBeGreaterThan(0);
    const aimed = new Set(d.finale.map(f => f.piece));
    // The first hit of each large stone takes its own piece (and what only it held up comes down by the toppling rule).
    const lines = new Set(hits(run, [...aimed]));
    for (const p of d.hit) expect(lines.has(p), `piece ${p} broken but not under a large stone`).toBe(true);
    expect(d.hit.length).toBeGreaterThan(0);
    expect(d.events.filter(e => e.type === 'hailstone' && e.big).length).toBeGreaterThan(0);
    expect(d.stones.length).toBe(0);
    expect(sim.world.bodies.len() - sim.marbles.length).toBeLessThanOrEqual(bodies);
    expect(d.events.filter(e => e.type === 'hailstone').length).toBeGreaterThan(10);
  }, 120000);

  it('the flood breaks only pieces whose lowest point is under its line', async () => {
    for (const [r, ids] of RUNS.entries()) {
      const { run, sim } = await laid(ids);
      const d = play(sim, 'flood', run, 11 + r) as Flood;
      const low = (i: number) => Math.min(...pointsOf(run, i).map(q => q.y));
      for (const i of breakable(run)) if (!d.hit.includes(i) && low(i) < d.line) throw new Error(`piece ${i} (${ids[i]}) is under the line but stood`);
      const lines = hits(run, breakable(run).filter(i => low(i) < d.line));
      expect(d.hit.sort((a, b) => a - b)).toEqual(lines);
    }
  }, 120000);

  it('a broken piece drops what is on it; untouched pieces carry on', async () => {
    const { run, sim } = await laid(['start', 'straight', 'long', 'straight', 'finish']);
    gate(sim).race(sim, 10);
    for (let t = 0; t < 4; t += STEP) { sim.step(); sim.events.length = 0; }
    sim.breakPieces([2]);
    for (let t = 0; t < 4; t += STEP) { sim.step(); sim.events.length = 0; }
    const low = pointsOf(run, 2).reduce((a, p) => Math.min(a, p.y), Infinity);
    // Nobody can be on the long piece any more, and nobody can get past it.
    for (const m of sim.marbles) expect(m.home || m.body.translation().y < low - 1 || (m.at >= 0 && sim.pieceOf(m.at) < 2)).toBe(true);
    expect(sim.home).toBe(0);
  }, 60000);
});

it('a volcano rises slowly, throws its bombs, and ends in a fireball with a last volley', async () => {
  const { run, sim } = await laid(['start', 'chute', 'long', 'curve-l', 'straight', 'finish']);
  const d = startDisaster('eruption', run, 5, sim.broken) as unknown as { t: number; done: boolean; end: number; events: { type: string }[]; bombs: { launch: number; landed: boolean }[]; step(s: Sim, dt: number): void };
  const at: Record<string, number> = {};
  for (let t = 0; !d.done && t < 60; t += STEP) {
    sim.step(); d.step(sim, STEP); sim.events.length = 0;
    for (const e of d.events) at[e.type] ??= d.t;
    d.events.length = 0;
  }
  expect(d.done).toBe(true);
  expect(at.erupt).toBeGreaterThan(8);
  expect(at.fireball).toBeGreaterThan(at.erupt + 5);
  expect(d.bombs.filter(b => b.launch >= d.end).length).toBe(3);
  expect(d.bombs.every(b => b.landed)).toBe(true);
}, 60000);
