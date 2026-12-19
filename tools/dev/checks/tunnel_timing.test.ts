// @ts-nocheck
// Timing of the piece menu's verdicts on hilly maps (docs/handoffs/TUNNELS.md): every piece checked at the end of
// semi-random runs, as refreshPalette does on every change. Copy into test/ to run, remove afterward.
// Settings: MAPS="hills:0,canyon:9,island:0,summit:3" STATES=150 OUT=/tmp/timing.txt
import * as fs from 'fs';
import { test } from 'vitest';
import { Run } from '../src/core/run';
import { PIECES } from '../src/core/pieces';
import { makeTerrain } from '../src/core/terrain';
import { tunnelsOf, TUNNEL_PIECES } from '../src/core/tunnels';

const OUT = process.env.OUT ?? '/tmp/timing.txt';
function lcg(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const PLAIN = [...TUNNEL_PIECES];
const inGround = run => { const t = tunnelsOf(run); return !!t && t.kind[t.n - 1] !== 0; };
const maps = (process.env.MAPS ?? 'hills:0,canyon:9,island:0,summit:3').split(',').map(s => { const [id, seed] = s.split(':'); return { id, seed: +seed }; });
const STATES = +(process.env.STATES ?? 150);
for (const m of maps) test(`timing ${m.id} ${m.seed}`, () => {
  const terrain = makeTerrain(m.id, m.seed), all = [], under = [];
  for (let k = 1; all.length < STATES && k < 400; k++) {
    const rnd = lcg(k * 7919 + m.seed), run = new Run(['start'], 10 + 2 * Math.floor(rnd() * 7), [], terrain);
    for (let guard = 0; guard < 40 && run.ids.length < 24 && all.length < STATES; guard++) {
      // As refreshPalette: every piece's verdict (twice: first cold, as after a change).
      const t0 = performance.now();
      const ok = PIECES.filter(p => run.check(p.id).ok).map(p => p.id);
      const dt = performance.now() - t0;
      all.push(dt); if (inGround(run)) under.push(dt);
      const plain = ok.filter(id => PLAIN.includes(id));
      const pool = plain.length && rnd() < 0.85 ? plain : ok.filter(id => id !== 'finish');
      if (!pool.length) break;
      run.append(rnd() < 0.35 && pool.includes('chute') ? 'chute' : pool[Math.floor(rnd() * pool.length)]);
    }
  }
  const st = a => a.length ? { n: a.length, mean: +(a.reduce((s, x) => s + x, 0) / a.length).toFixed(2), worst: +Math.max(...a).toFixed(2) } : { n: 0 };
  fs.appendFileSync(OUT, `${m.id}:${m.seed} all pieces per refresh (ms): every state ${JSON.stringify(st(all))}, end in the ground ${JSON.stringify(st(under))}\n`);
}, 600_000);
