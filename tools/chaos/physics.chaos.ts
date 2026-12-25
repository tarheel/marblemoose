// Headless chaos: random runs on random terrains, built and edited the way a child might (add, delete, swap, insert,
// undo, paint), raced with random numbers of marbles while pieces are added on the end mid-race, with disasters
// part-way through, then rebuilt and raced again. Checks the same things the game relies on. Not part of `npm test`.
//
//   npm run chaos                                  # CHAOS_RUNS=40 by default, seeds from CHAOS_SEED (default: time)
//   CHAOS_SEED=123 CHAOS_RUNS=1 npm run chaos      # replay one case
//
// Findings go to /tmp/chaos/physics-<seed>.json and a summary line each to /tmp/chaos/physics.txt.
import { test } from 'vitest';
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { Run } from '../../src/core/run';
import { Sim, STEP } from '../../src/core/sim';
import { Gate } from '../../src/core/machines';
import { PIECES, pieceDef } from '../../src/core/pieces';
import { WORLDS, G0 } from '../../src/core/constants';
import { MAPS, makeTerrain, roll, MapId } from '../../src/core/terrain';
import { noTunnels, tunnelsOf } from '../../src/core/tunnels';
import { SKINS } from '../../src/core/scenery';
import { DISASTERS, startDisaster, Disaster, breakable, offered } from '../../src/core/disasters';

const OUT = '/tmp/chaos';
fs.mkdirSync(OUT, { recursive: true });
const RUNS = Number(process.env.CHAOS_RUNS ?? 40);
const SEED0 = Number(process.env.CHAOS_SEED ?? (Date.now() % 1e6));
/** What the game plays at (main.ts gravityOf): each scenery's own world, all sped up alike. */
const gravityOf = (skin: string) => (skin === 'moon' ? WORLDS.moon : skin === 'jupiter' ? WORLDS.jupiter : WORLDS.earth).g * WORLDS.jupiter.g / WORLDS.earth.g;
const TUNNELS = process.env.CHAOS_TUNNELS !== '0';           // plain track and lines go through hills, as in the game

function mulberry(seed: number) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const snap = (r: Run) => JSON.stringify({ ids: r.ids, colors: r.colors, P: Array.from(r.path.P).map(v => +v.toFixed(4)), at: r.placements.map(p => [p.at, p.from, p.to]), m: r.machines.length });
const IDS = PIECES.filter(p => p.role !== 'start').map(p => p.id);

interface Finding { kind: string; detail: string; ids: string[]; terrain: string; seed: number; log: string[] }

test.each(Array.from({ length: RUNS }, (_, k) => SEED0 + k))('chaos seed %i', async seed => {
  await RAPIER.init();
  const rnd = mulberry(seed), pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)], chance = (p: number) => rnd() < p;
  const log: string[] = [], findings: Finding[] = [];
  const map = pick(MAPS).id as MapId;
  const land = chance(0.3) && map !== 'flat' ? roll(map, -1, rnd) : makeTerrain(map), terrain = TUNNELS ? land : noTunnels(land);
  const skin = (process.env.CHAOS_SKIN ?? pick(SKINS).id), G = gravityOf(skin);
  let run = new Run(['start'], undefined, [], terrain);
  const where = () => `${skin} ${terrain.id}/${terrain.seed}`;
  const find = (kind: string, detail: string) => findings.some(f => f.kind === kind && f.detail === detail) || findings.push({ kind, detail, ids: run.ids.slice(), terrain: where(), seed, log: log.slice(-15) });
  const same = (r: Run, what: string) => { const f = new Run(r.ids, r.startHeight, r.colors, r.terrain); if (snap(f) !== snap(r)) find('edit differs from fresh build', what); };
  const fits = () => IDS.filter(id => run.check(id).ok);
  /** Why nothing fits: how many pieces each reason refuses, and what the lifts were told. */
  const deadEnd = () => {
    const why: Record<string, number> = {}, lifts: string[] = [];
    for (const id of IDS) { const v = run.check(id); if (v.ok) continue; if (v.why !== 'unknown') why[v.why] = (why[v.why] ?? 0) + 1; if (pieceDef(id)?.cat === 'lifts' || id === 'cst-lift') lifts.push(`${id} ${v.why}`); }
    const e = run.end;
    find('dead end', `nothing fits and the run has no finish (${run.onLine ? 'on an unfinished ' + run.onLine + ' line, ' : ''}end ${(e.y - terrain.height(e.x, e.z)).toFixed(1)} above the ground; refused: ${JSON.stringify(why)}; lifts: ${[...new Set(lifts.map(l => l.split(' ')[1]))].join('/') || 'none offered'})`);
  };

  // --- Build like a child: mostly add what fits, now and then edit the middle or take something back. ---
  const want = 4 + Math.floor(rnd() * 22);
  const history: Run[] = [];
  for (let k = 0; k < want * 3 && !run.ended; k++) {
    const ok = fits();
    if (!ok.length) { deadEnd(); break; }
    const r = rnd();
    if (r < 0.65 || run.ids.length < 3) {
      // Lines (railway, coaster) come in a burst once started; the finish only once the run is long enough.
      let choice = pick(ok.filter(id => id !== 'finish'));
      if (!choice || (run.ids.length >= want && ok.includes('finish') && chance(0.6))) choice = 'finish';
      if (!choice) choice = pick(ok);
      history.push(new Run(run.ids, run.startHeight, run.colors, terrain));
      const v = run.append(choice, chance(0.2) ? Math.floor(rnd() * 0xffffff) : null);
      log.push(`add ${choice}`);
      if (!v.ok) find('check said yes, append said no', `${choice}: ${JSON.stringify(v)}`);
    } else if (r < 0.73 && run.ids.length > 2) {
      const i = 1 + Math.floor(rnd() * (run.ids.length - 1)), out = run.removeAt(i);
      log.push(`delete #${i} ${run.ids[i]} -> ${out.ok ? 'ok' : out.why + ' ' + out.id}`);
      if (out.ok) { history.push(run); same(out.run, `delete #${i}`); run = out.run; }
    } else if (r < 0.83 && run.ids.length > 2) {
      const i = 1 + Math.floor(rnd() * (run.ids.length - 1)), ch = run.swapChoices(i);
      if (!ch.length) continue;
      const id = pick(ch), out = run.replaceAt(i, id);
      log.push(`swap #${i} ${run.ids[i]} for ${id} -> ${out.ok ? 'ok' : out.why + ' ' + out.id}`);
      if (out.ok) { history.push(run); same(out.run, `swap #${i}`); run = out.run; }
    } else if (r < 0.93 && run.ids.length > 2) {
      const i = Math.floor(rnd() * (run.ids.length - 1)), ch = run.insertChoices(i);
      if (!ch.length) continue;
      const id = pick(ch), out = run.insertAfter(i, id, null);
      log.push(`insert ${id} after #${i} -> ${out.ok ? 'ok' : out.why + ' ' + out.id}`);
      if (out.ok) { history.push(run); same(out.run, `insert after #${i}`); run = out.run; }
    } else if (history.length) {
      const back = history.pop()!;
      run = new Run(back.ids, back.startHeight, back.colors, terrain);
      log.push('undo');
      if (run.ids.join() !== back.ids.join()) find('undo lost pieces', `${back.ids.join(' ')} rebuilt as ${run.ids.join(' ')}`);
    } else if (run.ids.length > 1) { run.undo(); log.push('delete last'); }
  }
  // Finishing: if the run is long but has no finish, try a few more pieces toward one, as a child would.
  for (let k = 0; k < 30 && !run.ended; k++) {
    const ok = fits();
    if (!ok.length) { deadEnd(); break; }
    // A line under way is finished with its end station when it can be; otherwise plain pieces before lines.
    const plain = ok.filter(id => !pieceDef(id)?.line || run.onLine);
    const c = ok.includes('finish') ? 'finish' : ok.find(id => pieceDef(id)?.ends) ?? pick(plain.length ? plain : ok);
    run.append(c, null); log.push(`add ${c} (to finish)`);
  }
  const results: Record<string, unknown> = { seed, terrain: where(), ids: run.ids, ended: run.ended };
  if (!run.ended) { results.note = 'no finish reached'; write(); return; }

  // --- Race it ---
  const sim = new Sim(RAPIER, terrain);
  sim.setGravity(G);
  sim.setTrack(run.swept, run.extras, run.finish, run.machines, true);
  sim.setTunnels(tunnelsOf(run));
  const metered = run.machines.reduce((n, m) => n + (m.kind === 'toilet' || m.kind === 'gate' || m.kind === 'tornado' || m.kind === 'pegs' ? 0 : m.kind === 'train' || m.kind === 'coaster' || m.kind === 'claw' ? 3 : 1), 0);
  const scale = Math.sqrt(G0 / G);

  /** Plays until every marble is home or the time is up; with a disaster started at `at` seconds if given. */
  const play = (n: number, label: string, disasterAt = -1, kind = '') => {
    const gate = sim.machines.find(m => m instanceof Gate) as Gate;
    if (!gate || !gate.ready(sim)) { find('gate not ready', label); return null; }
    sim.home = 0; sim.finished = [];
    gate.race(sim, n, Gate.randomSpots(gate.spec.spots.length, rnd));
    const limit = (40 + run.swept.n * 0.2 * 1.2 + metered * (25 + n * 4)) * scale * 1.5;
    let t = 0, disaster: Disaster | null = null, bad = false, best = 0, since = 0, maxSpeed = 0;
    const strays = new Set<object>();
    while (t < limit && sim.home < n) {
      try {
        sim.step();
        if (disasterAt >= 0 && !disaster && t >= disasterAt) disaster = startDisaster(kind as never, run, Math.floor(rnd() * 2 ** 32), sim.broken);
        if (disaster && !disaster.done) disaster.step(sim, STEP);
      } catch (e) { find('exception', `${label}: ${(e as Error).stack?.split('\n').slice(0, 4).join(' | ')}`); return null; }
      t += STEP; sim.events.length = 0; if (disaster) disaster.events.length = 0;
      let prog = sim.home * 1e4;
      for (const m of sim.marbles) {
        const p = m.body.translation(), v = m.body.linvel(), sp = Math.hypot(v.x, v.y, v.z);
        if (!(p.x === p.x) || !(sp === sp)) bad = true;
        maxSpeed = Math.max(maxSpeed, sp);
        prog += Math.max(0, m.reach);
        if (!disaster && !m.home && !m.riding && !m.held && m.at < 0 && m.lost > 1 && p.y < sim.floor(p.x, p.z) + 0.4 && !sim.afloat(m)) strays.add(m);
      }
      if (prog > best + 1) { best = prog; since = t; }
      if (!disaster && t - since > 120 * scale) break;         // nobody has got further in 2 minutes (Earth time): stuck
    }
    disaster?.dispose(sim);
    const left = sim.marbles.filter(m => !m.home);
    const at: Record<string, number> = {};
    for (const m of left) { const pc = sim.pieceOf(m.at >= 0 ? m.at : m.reach); const k = `${run.ids[pc] ?? '?'}#${pc}`; at[k] = (at[k] ?? 0) + 1; }
    const out = { label, n, home: sim.home, secs: +t.toFixed(1), strays: strays.size, bad, maxSpeed: +maxSpeed.toFixed(1), left: at, broken: [...sim.broken] };
    log.push(`race ${label}: ${sim.home}/${n} in ${out.secs}s${left.length ? ' left ' + JSON.stringify(at) : ''}`);
    if (bad) find('marble NaN', label);
    if (!disaster) {
      if (strays.size) find('marble fell off', `${label}: ${strays.size} of ${n}`);
      if (sim.home < n) find('race unfinished', `${label}: ${sim.home}/${n} home in ${out.secs}s; left ${JSON.stringify(at)}`);
    }
    if (maxSpeed > 80) find('marble very fast', `${label}: ${out.maxSpeed}`);
    return out;
  };

  const races: unknown[] = [];
  const n1 = 1 + Math.floor(rnd() * 10);
  races.push(play(n1, 'first race'));
  sim.clearMarbles();

  // Add on the end while a race is under way, the way the game does (marbles and mechanisms kept), then finish.
  if (chance(0.5)) {
    const cut = run.ids.slice(0, -1), extended = new Run(cut, run.startHeight, run.colors.slice(0, -1), terrain);
    const extra = IDS.filter(id => extended.check(id).ok && id !== 'finish' && !pieceDef(id)?.line);
    if (extra.length) {
      const gate = sim.machines.find(m => m instanceof Gate) as Gate;
      // Race on the run without its finish, then add a piece and the finish while the marbles roll.
      sim.setTrack(extended.swept, extended.extras, extended.finish, extended.machines, true); sim.setTunnels(tunnelsOf(extended));
      const g2 = sim.machines.find(m => m instanceof Gate) as Gate;
      g2.race(sim, 5, Gate.randomSpots(g2.spec.spots.length, rnd));
      for (let i = 0; i < 240; i++) sim.step();
      const id = pick(extra);
      extended.append(id, null);
      if (extended.check('finish').ok) {
        extended.append('finish', null);
        log.push(`mid-race: add ${id} then finish`);
        try { sim.setTrack(extended.swept, extended.extras, extended.finish, extended.machines, false); sim.setTunnels(tunnelsOf(extended)); for (let i = 0; i < 120 * 60; i++) sim.step(); }
        catch (e) { find('exception', `adding on the end mid-race: ${(e as Error).message}`); }
        if (sim.marbles.some(m => { const p = m.body.translation(); return !(p.x === p.x); })) find('marble NaN', 'after adding mid-race');
      }
      void gate;
      sim.clearMarbles();
      sim.setTrack(run.swept, run.extras, run.finish, run.machines, true); sim.setTunnels(tunnelsOf(run));
    }
  }

  // A disaster part-way through a race, then Rebuild (lay the track again, as main.ts does) and race clean.
  for (let again = 0; again < 3 && breakable(run).length; again++) {
    const options = DISASTERS.filter(d => offered(d.id, terrain.id, skin) && (!process.env.CHAOS_DISASTER || d.id === process.env.CHAOS_DISASTER)).map(d => d.id);
    const kind = pick(options);
    races.push(play(1 + Math.floor(rnd() * 10), `during ${kind}`, rnd() * 6, kind));
    sim.clearMarbles();
    if (sim.terrain !== terrain) sim.setTerrain(terrain);
    sim.setTrack(run.swept, run.extras, run.finish, run.machines); sim.setTunnels(tunnelsOf(run));
    races.push(play(1 + Math.floor(rnd() * 10), `after ${kind} and rebuild`));
    sim.clearMarbles();
  }
  results.skin = skin; results.races = races;
  write();

  function write() {
    results.findings = findings;
    results.log = log;
    fs.writeFileSync(`${OUT}/physics-${seed}.json`, JSON.stringify(results, null, 1));
    fs.appendFileSync(`${OUT}/physics.txt`, `${seed} ${where()} ${run.ids.length} pieces${run.ended ? '' : ' (unfinished)'}: ${findings.length ? findings.map(f => f.kind + ' (' + f.detail.slice(0, 120) + ')').join('; ') : 'clean'}\n`);
  }
});
