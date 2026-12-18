// Explains dead ends found by physics.chaos.ts: for each seed in SEEDS (comma-separated), rebuilds the saved run and
// counts every piece's verdict at its end. Usage: SEEDS=1003,1006 npx vitest run --config tools/chaos/vitest.config.ts why --silent=false
import { test } from 'vitest';
import fs from 'node:fs';
import { Run } from '../../src/core/run';
import { PIECES } from '../../src/core/pieces';
import { makeTerrain } from '../../src/core/terrain';
test('why', () => {
  if (!process.env.SEEDS) return;
  for (const s of (process.env.SEEDS ?? '').split(',')) {
    const r0 = JSON.parse(fs.readFileSync(`/tmp/chaos/physics-${s}.json`, 'utf8'));
    const [id, seed] = r0.terrain.split('/');
    const r = new Run(r0.ids, undefined, [], makeTerrain(id, +seed));
    const v: Record<string, string[]> = {};
    for (const p of PIECES) { const c = r.check(p.id); const k = c.ok ? 'ok' : c.why; (v[k] ??= []).push(p.id); }
    const e = r.end;
    console.log(s, r0.terrain, r.ids.join(' '), `end y ${e.y.toFixed(1)} ground ${r.terrain.height(e.x, e.z).toFixed(1)} water ${r.terrain.water}`, JSON.stringify(Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'unknown').map(([k, a]) => [k, a.length + ' ' + a.slice(0, 12).join(',')]))));
  }
});
