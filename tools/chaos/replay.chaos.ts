// Replays given runs many times and says where marbles get left behind or stuck, and in what state.
//   REPLAY=/path/runs.json REPEAT=6 npx vitest run --config tools/chaos/vitest.config.ts replay --silent=false
// runs.json: [{ "tag": "...", "ids": [...], "map": { "id": "hills", "seed": 0 }, "start": 18, "skin": "meadow" }]
// Writes replay.txt and replay-<i>.json to OUT (default /tmp/chaos).
import { test } from 'vitest';
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { Run } from '../../src/core/run';
import { Sim, STEP } from '../../src/core/sim';
import { Gate } from '../../src/core/machines';
import { makeTerrain } from '../../src/core/terrain';
import { tunnelsOf } from '../../src/core/tunnels';
import { demoGravity } from '../../src/core/demo';

interface Spec { tag: string; ids: string[]; map: { id: string; seed?: number }; start: number; skin: string }
const SPECS: Spec[] = process.env.REPLAY ? JSON.parse(fs.readFileSync(process.env.REPLAY, 'utf8')) : [];
const REPEAT = Number(process.env.REPEAT ?? 6);
const OUT = process.env.OUT ?? '/tmp/chaos';
fs.mkdirSync(OUT, { recursive: true });
function mulberry(seed: number) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

test.each(SPECS.map((s, i) => [i, s.tag] as const))('replay %i %s', async i => {
  await RAPIER.init();
  const s = SPECS[i], terrain = makeTerrain(s.map.id as never, s.map.seed), run = new Run(s.ids, s.start, [], terrain);
  const lines: string[] = [];
  if (run.ids.length !== s.ids.length) { lines.push(`${s.tag}: builds only ${run.ids.length} of ${s.ids.length} (${run.ids.join(' ')}): ${JSON.stringify(run.check(s.ids[run.ids.length]))}`); fs.appendFileSync(`${OUT}/replay.txt`, lines.join('\n') + '\n'); return; }
  const g = demoGravity(s.skin as never), tn = tunnelsOf(run), rnd = mulberry((s as Spec & { rseed?: number }).rseed ?? 1000 + i);
  const all: unknown[] = [];
  for (let r = 0; r < REPEAT; r++) {
    const sim = new Sim(RAPIER, terrain);
    sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish, run.machines, true); sim.setTunnels(tn);
    const gate = sim.machines.find(m => m instanceof Gate) as Gate;
    gate.race(sim, 10, Gate.randomSpots(gate.spec.spots.length, rnd));
    let t = 0, best = 0, stuckFor = 0, why = '';
    // Where each marble left the track for good: its last sample on the track, and how it was moving then.
    const paths = new Map<object, number[][]>();
    const was = new Map<object, { at: number; p: number[]; v: number[]; t: number }>(), gone = new Map<object, { from: number; p: number[]; v: number[]; t: number }>();
    const pieceTime: Record<string, number> = {};
    while (t < 300 && sim.home < 10) {
      sim.step(); t += STEP; sim.events.length = 0;
      let prog = sim.home * 1e4;
      for (const m of sim.marbles) {
        prog += Math.max(0, m.reach);
        const p = m.body.translation(), v = m.body.linvel();
        if (Math.round(t / STEP) % 6 === 0 || (t > Number(process.env.FINE_A ?? 1e9) && t < Number(process.env.FINE_B ?? 0))) { let tr = paths.get(m); if (!tr) paths.set(m, tr = []); tr.push([+t.toFixed(2), +p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), m.at, +Math.hypot(v.x, v.y, v.z).toFixed(1)]); }
        if (m.at >= 0) { was.set(m, { at: m.at, p: [p.x, p.y, p.z], v: [v.x, v.y, v.z], t }); gone.delete(m); }
        else if (!m.home && !gone.has(m) && was.has(m)) { const w = was.get(m)!; gone.set(m, { from: w.at, p: w.p, v: w.v, t: w.t }); }
      }
      if (prog > best + 1) { best = prog; stuckFor = 0; } else stuckFor += STEP;
      if (stuckFor > 60) { why = 'stuck 60s'; break; }
    }
    const left = sim.marbles.filter(m => !m.home).map(m => {
      const p = m.body.translation(), v = m.body.linvel(), pc = sim.pieceOf(m.at >= 0 ? m.at : m.reach);
      const lf = gone.get(m), sw = run.swept;
      const exit = lf ? { t: +lf.t.toFixed(2), sample: lf.from, of: [sw.piece.indexOf(sw.piece[lf.from]), sw.piece.lastIndexOf(sw.piece[lf.from])], piece: run.ids[sw.piece[lf.from]], p: lf.p.map(x => +x.toFixed(2)), v: lf.v.map(x => +x.toFixed(2)), track: [sw.P[3 * lf.from], sw.P[3 * lf.from + 1], sw.P[3 * lf.from + 2]].map(x => +x.toFixed(2)) } : null;
      const path = lf ? (paths.get(m) ?? []).filter(q => q[0] > lf.t - 1.5 && q[0] < lf.t + 4) : [];
      return { exit, path, piece: `${run.ids[pc]}#${pc}`, onTrack: m.at >= 0, reach: m.reach, pos: [p.x, p.y, p.z].map(x => +x.toFixed(2)), speed: +Math.hypot(v.x, v.y, v.z).toFixed(2), held: m.held, riding: m.riding, rest: +m.rest.toFixed(1), lost: +m.lost.toFixed(1), ground: +sim.floor(p.x, p.z).toFixed(2), afloat: sim.afloat(m) };
    });
    const where: Record<string, number> = {};
    for (const l of left) where[l.piece + (l.onTrack ? '' : ' (off track)')] = (where[l.piece + (l.onTrack ? '' : ' (off track)')] ?? 0) + 1;
    lines.push(`${s.tag} race ${r + 1}: ${sim.home}/10 in ${t.toFixed(0)}s ${why} ${left.length ? JSON.stringify(where) : ''}`);
    all.push({ tag: s.tag, race: r + 1, home: sim.home, secs: +t.toFixed(1), why, left, machines: sim.machines.map(m => ({ kind: m.kind, piece: m.piece, ...(Object.fromEntries(Object.entries(m).filter(([, v]) => typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean').slice(0, 12))) })) });
    void pieceTime;
  }
  fs.appendFileSync(`${OUT}/replay.txt`, lines.join('\n') + '\n');
  fs.writeFileSync(`${OUT}/replay-${i}.json`, JSON.stringify(all, null, 1));
});
