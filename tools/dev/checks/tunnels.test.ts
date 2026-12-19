// @ts-nocheck
// Wide check for tunnels and cuttings (docs/handoffs/TUNNELS.md). Copy into test/ to run, remove afterward. Settings by
// environment: MAPS="hills:0,canyon:9,island:0,summit:3" RUNS=30 OUT=/tmp/wide.txt GRAV="jupiter,earth" (none: no races)
// MARBLES="10" LIST=1 (log every kept run, for pictures).
// For each map and seed: semi-random runs that head for the ground (plain track mostly, some mechanisms and lifts on
// the way), kept only if they go through at least one tunnel or cutting and come out again, then finished; a race on
// each at every gravity and marble count asked for, counting marbles home, lost to the ground or water, and stranded.
// Also counts builds left with nothing that fits while in the ground (a dead end underground): the search for a way
// out (`noWayOut`), and random walks out of the ground from where each run went in (`walkStuck`, as a child might build).
import * as fs from 'fs';
import { test } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { PIECES } from '../src/core/pieces';
import { Sim, STEP } from '../src/core/sim';
import { Gate } from '../src/core/machines';
import { WORLDS, G0, MR } from '../src/core/constants';
import { makeTerrain } from '../src/core/terrain';
import { tunnelsOf, TUNNEL_PIECES, BORE, CUT } from '../src/core/tunnels';

const OUT = process.env.OUT ?? '/tmp/wide.txt';
const log = (...a) => fs.appendFileSync(OUT, a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ') + '\n');
function lcg(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const PLAIN = [...TUNNEL_PIECES], OTHER = ['lift', 'drums', 'spiral-l', 'spiral-r', 'wheel', 'helix-l', 'plinko', 'volcano', 'loop', 'well', 'frog', 'wave', 'camelback'];
const FINISHERS = ['straight', 'long', 'curve-l', 'curve-r', 'lift', 'chute'];

/** Where the run is in the ground at its end (its last track sample is in a tunnel or cutting). */
const inGround = run => { const t = tunnelsOf(run); return !!t && t.kind[t.n - 1] !== 0; };

/**
 * A run that goes into the ground and out again, then finishes: a random lead-in (plain track mostly) until the run's
 * end is in the ground, then a search through plain pieces for a way out (at most 12 pieces, 600 tries: as far as the look-ahead, AHEAD.reach), then pieces
 * that fit until a finish does. `deadEnd` counts the times the search found nothing that fits in the ground.
 */
export function tunnelRun(seed, terrain) {
  const rnd = lcg(seed), run = new Run(['start'], 10 + 2 * Math.floor(rnd() * 7), [], terrain);
  let deadEnd = 0, tries = 0;
  for (let guard = 0; guard < 40 && run.ids.length < 26 && !inGround(run); guard++) {
    const pool = rnd() < 0.8 ? PLAIN : OTHER, ok = pool.filter(id => run.check(id).ok);
    if (!ok.length) { run.undo(); continue; }
    run.append(rnd() < 0.35 && ok.includes('chute') ? 'chute' : ok[Math.floor(rnd() * ok.length)]);
  }
  if (!inGround(run)) return { ids: run.ids, start: run.startHeight, ended: false, hasBore: false, hasCut: false, deadEnd, entered: false };
  const into = run.ids.slice();
  const shuffled = () => { const a = [...PLAIN]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const dig = depth => {
    if (!inGround(run)) return true;
    if (depth >= 12 || tries > 600) return false;
    const ok = shuffled().filter(id => run.check(id).ok);
    if (!ok.length) { deadEnd++; return false; }
    for (const id of ok) { tries++; run.append(id); if (dig(depth + 1)) return true; run.undo(); if (tries > 600) return false; }
    return false;
  };
  const out = dig(0);
  for (let k = 0; out && k < 30 && !run.ended; k++) {
    if (run.append('finish').ok) break;
    const ok = FINISHERS.filter(id => run.check(id).ok);
    if (!ok.length) break;
    run.append(ok[Math.floor(rnd() * ok.length)]);
  }
  const t = tunnelsOf(run);
  return { ids: run.ids, start: run.startHeight, ended: run.ended && out, hasBore: !!t && [...t.kind].includes(BORE), hasCut: !!t && [...t.kind].includes(CUT), deadEnd, entered: true, out, into };
}

export async function raceOn(ids, start, terrain, g, n) {
  const R = await rapier(), run = new Run(ids, start, [], terrain), sim = new Sim(R, terrain);
  sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish, run.machines); sim.setTunnels(tunnelsOf(run));
  n = (sim.machines.find(m => m instanceof Gate)).race(sim, n).length;   // the start gate has room for so many
  const metered = run.machines.reduce((k, m) => k + (m.kind === 'toilet' || m.kind === 'gate' || m.kind === 'tornado' || m.kind === 'pegs' ? 0 : m.kind === 'train' || m.kind === 'coaster' ? 3 : 1), 0);
  const scale = Math.sqrt(G0 / g), limit = (30 + run.swept.n * 0.2 * 1.2 + metered * (25 + n * 4)) * scale;
  let t = 0;
  for (; t < limit && sim.home < n; t += STEP) { sim.step(); sim.events.length = 0; }
  let ground = 0, water = 0, stranded = 0;
  const where = [];
  for (const m of sim.marbles) {
    if (m.home) continue;
    const p = m.body.translation();
    where.push(`${m.at}@${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`);
    if (p.y < sim.water + MR) water++;
    else if (m.at < 0 && p.y < terrain.height(p.x, p.z) + 0.6) ground++;
    else stranded++;
  }
  return { home: sim.home, of: n, ground, water, stranded, secs: +t.toFixed(1), where };
}

/**
 * As a child might build: from a run that has gone into the ground, random plain pieces that fit (no going back),
 * until it is out of the ground. True if it ever reaches a state where nothing at all fits while in the ground.
 */
export function walkStuck(ids, start, terrain, seed) {
  const rnd = lcg(seed), run = new Run(ids, start, [], terrain);
  for (let k = 0; k < 40 && inGround(run); k++) {
    const ok = PLAIN.filter(id => run.check(id).ok);
    if (!ok.length) return !PIECES.some(p => run.check(p.id).ok);
    run.append(ok[Math.floor(rnd() * ok.length)]);
  }
  return false;
}

const maps = (process.env.MAPS ?? 'hills:0,canyon:9,island:0,summit:3').split(',').map(s => { const [id, seed] = s.split(':'); return { id, seed: +seed }; });
const RUNS = +(process.env.RUNS ?? 30), GRAV = (process.env.GRAV ?? 'jupiter,earth').split(',').filter(g => g && g !== 'none'), COUNTS = (process.env.MARBLES ?? '10').split(',').map(Number);
for (const m of maps) test(`${m.id} ${m.seed}`, async () => {
  const terrain = makeTerrain(m.id, m.seed);
  const sum = { built: 0, entered: 0, noWayOut: 0, walks: 0, walkStuck: 0, kept: 0, withBore: 0, withCut: 0, deadEnds: 0, races: 0, clean: 0, marbles: 0, home: 0, ground: 0, water: 0, stranded: 0 };
  for (let k = 1; sum.kept < RUNS && k < RUNS * 20; k++) {
    const b = tunnelRun(k * 7919 + m.seed, terrain);
    sum.built++; sum.deadEnds += b.deadEnd; if (b.entered) sum.entered++; if (b.entered && !b.out) { sum.noWayOut++; log(`  ${m.id}:${m.seed} run ${k} no way out: start ${b.start}:`, b.ids.join(' ')); }
    // Five random walks out of the ground from where it went in (as a child might build), counting those left with nothing that fits.
    if (b.entered) for (let w = 0; w < 5; w++) { sum.walks++; if (walkStuck(b.into, b.start, terrain, k * 31 + w)) { sum.walkStuck++; log(`  ${m.id}:${m.seed} run ${k} walk ${w} stuck: start ${b.start}:`, b.into.join(' ')); } }
    if (!b.ended || !(b.hasBore || b.hasCut)) continue;
    sum.kept++; if (b.hasBore) sum.withBore++; if (b.hasCut) sum.withCut++;
    if (process.env.LIST) log(`  ${m.id}:${m.seed} run ${k} kept${b.hasBore ? ' bore' : ''}${b.hasCut ? ' cut' : ''} start ${b.start}:`, b.ids.join(' '));
    for (const gname of GRAV) for (const n of COUNTS) {
      const r = await raceOn(b.ids, b.start, terrain, WORLDS[gname].g, n);
      sum.races++; sum.marbles += r.of; sum.home += r.home; sum.ground += r.ground; sum.water += r.water; sum.stranded += r.stranded;
      if (r.home === r.of) sum.clean++;
      else log(`  ${m.id}:${m.seed} run ${k} ${gname} ${r.of}: not all home`, { ...r }, `start ${b.start}:`, b.ids.join(' '));
    }
  }
  log(`${m.id}:${m.seed}`, sum);
}, 7_200_000);
