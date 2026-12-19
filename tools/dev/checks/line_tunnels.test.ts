// @ts-nocheck
// Wide check for railway and coaster tunnels (docs/handoffs/TUNNELS.md, design step 6). Copy into test/ to run, remove
// afterward. Settings by environment: MAPS="hills:0,canyon:9,island:0,summit:3" KINDS="rail,coaster" RUNS=6
// OUT=/tmp/wide_lines.txt GRAV="jupiter,earth,moon" (none: no races) MARBLES="1,5,10" BASE=1 (the same builder on the
// same maps with tunnels off: lines that never go into the ground, for the loss rates without tunnels) LIST=1 (log every
// kept run, for pictures).
// For each map and seed: a random lead-in of plain track kept out of the ground, a station, then a random line that is
// steered into the ground where it can be (a piece whose end is in the ground is taken when one fits), dug out with the
// line's own pieces (at most 12 deep, 600 tries), ended with its far station, and finished; kept if it went through a
// tunnel or cutting (or, BASE, if it did not). A race on each at every gravity and marble count asked for. Counts dead
// ends underground: the dig's states with nothing of the line's that fits (`deadEnds`), and random walks of the line's
// pieces from where it went in, as a child might build (`walkStuck`: left with nothing that fits while in the ground).
import * as fs from 'fs';
import { test } from 'vitest';
import { rapier } from './helpers';
import { Run } from '../src/core/run';
import { PIECES } from '../src/core/pieces';
import { Sim, STEP } from '../src/core/sim';
import { Gate } from '../src/core/machines';
import { WORLDS, G0, MR } from '../src/core/constants';
import { makeTerrain } from '../src/core/terrain';
import { tunnelsOf, noTunnels, BORE, CUT } from '../src/core/tunnels';

const OUT = process.env.OUT ?? '/tmp/wide_lines.txt';
const log = (...a) => fs.appendFileSync(OUT, a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ') + '\n');
function lcg(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const LEAD = ['straight', 'long', 'curve-l', 'curve-r', 's-l', 's-r', 'chute'], FINISHERS = ['straight', 'long', 'curve-l', 'curve-r', 'lift', 'chute'];
const KIND = {
  rail: { station: 'station', end: 'station-end', pieces: ['rail', 'rail-long', 'rail-l', 'rail-r', 'rail-up', 'rail-down'] },
  coaster: { station: 'coaster', end: 'cst-end', pieces: ['cst-track', 'cst-l', 'cst-r', 'cst-hill', 'cst-drop', 'cst-lift', 'cst-loop'] },
};

/** Is the line's end in the ground (its last sample in a tunnel or cutting)? */
const lineIn = run => { const t = tunnelsOf(run); return !!t && t.total > t.n && t.kind[t.total - 1] !== 0; };
const shuffle = (a, rnd) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export function lineRun(seed, terrain, kind) {
  const K = KIND[kind], rnd = lcg(seed), run = new Run(['start'], 10 + 2 * Math.floor(rnd() * 9), [], terrain);
  let deadEnd = 0, tries = 0, entered = false, into = null;
  // A lead-in of plain track that stays out of the ground, then the station.
  const leads = 2 + Math.floor(rnd() * 8);
  for (let g = 0; g < 30 && run.ids.length < 1 + leads; g++) {
    const ok = LEAD.filter(id => { if (!run.append(id).ok) return false; const t = tunnelsOf(run), under = !!t && t.kind[t.n - 1] !== 0; run.undo(); return !under; });
    if (!ok.length) break;
    run.append(ok[Math.floor(rnd() * ok.length)]);
  }
  if (!run.append(K.station).ok) return { ok: false };
  // The line: steered into the ground where a piece can go there.
  const len = 3 + Math.floor(rnd() * 8);
  for (let k = 0; k < len && !entered; k++) {
    const ok = shuffle(K.pieces, rnd).filter(id => run.check(id).ok);
    if (!ok.length) break;
    const down = ok.filter(id => { run.append(id); const d = lineIn(run); run.undo(); return d; });
    run.append(down.length && rnd() < 0.8 ? down[0] : ok[0]);
    if (lineIn(run)) { entered = true; into = run.ids.slice(); }
  }
  // Dig out with the line's own pieces.
  const dig = depth => {
    if (!lineIn(run)) return true;
    if (depth >= 12 || tries > 600) return false;
    const ok = shuffle(K.pieces, rnd).filter(id => run.check(id).ok);
    if (!ok.length) { deadEnd++; return false; }
    for (const id of ok) { tries++; run.append(id); if (dig(depth + 1)) return true; run.undo(); if (tries > 600) return false; }
    return false;
  };
  const out = entered ? dig(0) : true;
  // The far station (after a few more of the line's pieces if it does not fit yet), then marble track to a finish.
  for (let k = 0; out && k < 12 && run.onLine; k++) {
    if (run.append(K.end).ok) break;
    const ok = shuffle(kind === 'coaster' ? ['cst-lift', 'cst-track', 'cst-drop', 'cst-l', 'cst-r'] : K.pieces, rnd).filter(id => run.check(id).ok);
    if (!ok.length) break;
    run.append(kind === 'coaster' && ok.includes('cst-lift') && rnd() < 0.5 ? 'cst-lift' : ok[0]);
  }
  for (let k = 0; out && !run.onLine && k < 30 && !run.ended; k++) {
    if (run.append('finish').ok) break;
    const ok = FINISHERS.filter(id => run.check(id).ok);
    if (!ok.length) break;
    run.append(ok[Math.floor(rnd() * ok.length)]);
  }
  const t = tunnelsOf(run), line = t ? [...t.kind].slice(t.n) : [];
  return { ok: true, ids: run.ids, start: run.startHeight, ended: run.ended && out, hasBore: line.includes(BORE), hasCut: line.includes(CUT), deadEnd, entered, out, into };
}

export async function raceOn(ids, start, terrain, g, n) {
  const R = await rapier(), run = new Run(ids, start, [], terrain), sim = new Sim(R, terrain);
  sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish, run.machines); sim.setTunnels(tunnelsOf(run));
  n = (sim.machines.find(m => m instanceof Gate)).race(sim, n).length;
  const metered = run.machines.reduce((k, m) => k + (m.kind === 'toilet' || m.kind === 'gate' || m.kind === 'tornado' || m.kind === 'pegs' ? 0 : m.kind === 'train' || m.kind === 'coaster' ? 3 : 1), 0);
  const scale = Math.sqrt(G0 / g), limit = (30 + run.swept.n * 0.2 * 1.2 + metered * (25 + n * 4) + run.lines.reduce((k, l) => k + l.center.length / 3 * 0.1, 0)) * scale;
  let t = 0;
  for (; t < limit && sim.home < n; t += STEP) { sim.step(); sim.events.length = 0; }
  let ground = 0, water = 0, stranded = 0;
  const where = [];
  for (const m of sim.marbles) {
    if (m.home) continue;
    const p = m.body.translation();
    where.push(`${m.at}/${m.reach}@${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`);
    if (p.y < sim.water + MR) water++;
    else if (m.at < 0 && p.y < sim.floor(p.x, p.z, p.y) + 0.6) ground++;
    else stranded++;
  }
  return { home: sim.home, of: n, ground, water, stranded, secs: +t.toFixed(1), where };
}

/** As a child might build: from where the line went in, random pieces of the line that fit until it is out. True if left with nothing that fits in the ground. */
export function walkStuck(ids, start, terrain, kind, seed) {
  const rnd = lcg(seed), run = new Run(ids, start, [], terrain);
  for (let k = 0; k < 40 && lineIn(run); k++) {
    const ok = KIND[kind].pieces.filter(id => run.check(id).ok);
    if (!ok.length) return !PIECES.some(p => run.check(p.id).ok);
    run.append(ok[Math.floor(rnd() * ok.length)]);
  }
  return false;
}

const maps = (process.env.MAPS ?? 'hills:0,canyon:9,island:0,summit:3').split(',').map(s => { const [id, seed] = s.split(':'); return { id, seed: +seed }; });
const KINDS = (process.env.KINDS ?? 'rail,coaster').split(',');
const RUNS = +(process.env.RUNS ?? 6), GRAV = (process.env.GRAV ?? 'jupiter,earth,moon').split(',').filter(g => g && g !== 'none'), COUNTS = (process.env.MARBLES ?? '1,5,10').split(',').map(Number);
const BASE = !!process.env.BASE;
for (const m of maps) for (const kind of KINDS) test(`${kind} ${m.id} ${m.seed}${BASE ? ' base' : ''}`, async () => {
  const own = makeTerrain(m.id, m.seed), terrain = BASE ? noTunnels(own) : own;
  const sum = { built: 0, entered: 0, noWayOut: 0, walks: 0, walkStuck: 0, kept: 0, withBore: 0, withCut: 0, deadEnds: 0, races: 0, clean: 0, marbles: 0, home: 0, ground: 0, water: 0, stranded: 0 };
  for (let k = 1; sum.kept < RUNS && k < RUNS * 40; k++) {
    const b = lineRun(k * 7919 + m.seed, terrain, kind);
    if (!b.ok) continue;
    sum.built++; sum.deadEnds += b.deadEnd; if (b.entered) sum.entered++;
    if (b.entered && !b.out) { sum.noWayOut++; log(`  ${kind} ${m.id}:${m.seed} run ${k} no way out: start ${b.start}:`, b.ids.join(' ')); }
    if (b.entered) for (let w = 0; w < 5; w++) { sum.walks++; if (walkStuck(b.into, b.start, terrain, kind, k * 31 + w)) { sum.walkStuck++; log(`  ${kind} ${m.id}:${m.seed} run ${k} walk ${w} stuck: start ${b.start}:`, b.into.join(' ')); } }
    if (!b.ended || (BASE ? b.entered : !(b.hasBore || b.hasCut))) continue;
    sum.kept++; if (b.hasBore) sum.withBore++; if (b.hasCut) sum.withCut++;
    if (process.env.LIST) log(`  ${kind} ${m.id}:${m.seed} run ${k} kept${b.hasBore ? ' bore' : ''}${b.hasCut ? ' cut' : ''} start ${b.start}:`, b.ids.join(' '));
    for (const gname of GRAV) for (const n of COUNTS) {
      const r = await raceOn(b.ids, b.start, terrain, WORLDS[gname].g, n);
      sum.races++; sum.marbles += r.of; sum.home += r.home; sum.ground += r.ground; sum.water += r.water; sum.stranded += r.stranded;
      if (r.home === r.of) sum.clean++;
      else log(`  ${kind} ${m.id}:${m.seed} run ${k} ${gname} ${r.of}: not all home`, { ...r }, `start ${b.start}:`, b.ids.join(' '));
    }
  }
  log(`${kind} ${m.id}:${m.seed}${BASE ? ' base' : ''}`, sum);
}, 7_200_000);
