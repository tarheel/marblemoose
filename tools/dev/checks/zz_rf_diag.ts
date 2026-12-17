// Throwaway diagnostics for the rare-faults work. Not part of the suite.
// @ts-ignore
import * as fs from 'fs';
import { Run } from '../src/core/run';
import { Sim, STEP } from '../src/core/sim';
import { G0 } from '../src/core/constants';
import { Gate } from '../src/core/machines';
import { rapier } from './helpers';

export function lcg(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

const H = 480; // steps of history kept per marble (4 s)

export interface DiagOut { home: number; lost: number; stuck: number; seconds: number; notes: string[] }

/** Races ten (or n) racers like helpers.race, keeping each marble's recent history; describes every lost or stuck one. */
export async function diagRace(ids: string[], g: number, start: number, n = 10, opts: { detail?: boolean; extraLimit?: number } = {}): Promise<DiagOut> {
  const R = await rapier(), run = new Run(ids, start);
  if (run.ids.length !== ids.length) throw new Error('rejected ' + ids.join(' '));
  const sim = new Sim(R);
  sim.setGravity(g); sim.setTrack(run.swept, run.extras, run.finish, run.machines);
  (sim.machines.find(m => m instanceof Gate) as Gate).race(sim, n);
  const metered = run.machines.reduce((k, m) => k + (m.kind === 'toilet' || m.kind === 'gate' || m.kind === 'tornado' || m.kind === 'pegs' ? 0 : m.kind === 'train' || m.kind === 'coaster' ? 3 : 1), 0);
  const scale = Math.sqrt(G0 / g), limit = (30 + run.swept.n * 0.2 * 1.2 + metered * (25 + n * 4) + (opts.extraLimit ?? 0)) * scale;
  const hist = new Map<object, Float32Array>(), head = new Map<object, number>();
  const sw = run.swept;
  let t = 0;
  const gone = new Map<object, number>();
  const notes: string[] = [];
  const pid = (at: number) => at >= 0 ? run.ids[sw.piece[at]] + '#' + sw.piece[at] : '-';
  const desc = (m: any, k: number, buf: Float32Array) => {
    const o = k * 9, at = buf[o + 7];
    let loc = '';
    if (at >= 0) {
      const c = 3 * at, dx = buf[o + 1] - sw.P[c], dy = buf[o + 2] - sw.P[c + 1], dz = buf[o + 3] - sw.P[c + 2];
      const s = dx * sw.S[c] + dy * sw.S[c + 1] + dz * sw.S[c + 2], nn = dx * sw.N[c] + dy * sw.N[c + 1] + dz * sw.N[c + 2];
      const ang = Math.atan2(s, -nn);
      loc = ` at ${at} ${pid(at)} s ${s.toFixed(2)} n ${nn.toFixed(2)} ang ${(ang * 57.3).toFixed(0)} open ${(sw.open[at] * 57.3).toFixed(0)} bank ${(sw.bank[at] * 57.3).toFixed(0)} qf ${sw.q[at].toFixed(2)}`;
    }
    for (const mc of run.machines as any[]) if (mc.c && (mc.kind === 'volcano' || mc.kind === 'frog')) {
      const dx = buf[o + 1] - mc.c.x, dz = buf[o + 3] - mc.c.z, cy = Math.cos(mc.yaw ?? 0), sy = Math.sin(mc.yaw ?? 0);
      if (Math.hypot(dx, dz) < 6) loc += ` ${mc.kind}#${mc.piece} fwd ${(dx * cy + dz * sy).toFixed(2)} side ${(-dx * sy + dz * cy).toFixed(2)} r ${Math.hypot(dx, dz).toFixed(2)} dy ${(buf[o + 2] - mc.c.y).toFixed(2)}`;
    }
    const sp = Math.hypot(buf[o + 4], buf[o + 5], buf[o + 6]);
    return `  t ${buf[o].toFixed(2)} p ${buf[o + 1].toFixed(2)},${buf[o + 2].toFixed(2)},${buf[o + 3].toFixed(2)} v ${buf[o + 4].toFixed(2)},${buf[o + 5].toFixed(2)},${buf[o + 6].toFixed(2)} q ${(sp * sp / g).toFixed(2)} lost ${buf[o + 8].toFixed(2)}${loc}`;
  };
  const dump = (m: any, why: string, every = 6) => {
    const buf = hist.get(m)!, h = head.get(m)!;
    const lines = [`${why} racer ${m.racer} reach ${m.reach} ${pid(m.reach)} at ${m.at}`];
    for (let k = 0; k < H; k += every) { const idx = (h + k) % H; if (buf[idx * 9] === 0 && buf[idx * 9 + 1] === 0) continue; lines.push(desc(m, idx, buf)); }
    notes.push(lines.join('\n'));
  };
  while (t < limit && sim.home < n) {
    sim.step(); t += STEP; sim.events.length = 0;
    for (const m of sim.marbles) {
      if (!hist.has(m)) { hist.set(m, new Float32Array(H * 9)); head.set(m, 0); }
      const buf = hist.get(m)!, h = head.get(m)!, p = m.body.translation(), v = m.body.linvel(), o = h * 9;
      buf[o] = t; buf[o + 1] = p.x; buf[o + 2] = p.y; buf[o + 3] = p.z; buf[o + 4] = v.x; buf[o + 5] = v.y; buf[o + 6] = v.z; buf[o + 7] = m.at; buf[o + 8] = m.lost;
      head.set(m, (h + 1) % H);
      if (!m.home && m.at < 0 && p.y < 0.4 && !gone.has(m)) { gone.set(m, t); dump(m, `LOST t ${t.toFixed(2)}`, opts.detail ? 2 : 6); }
    }
  }
  let stuck = 0;
  for (const m of sim.marbles) if (!m.home && !gone.has(m)) { stuck++; dump(m, `STUCK rest ${m.rest.toFixed(1)} held ${m.held}`, 24); }
  return { home: sim.home, lost: gone.size, stuck, seconds: t / scale, notes };
}

export function log(file: string, s: string) { fs.appendFileSync(file, s + '\n'); }
