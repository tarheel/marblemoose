// Gathers the candidates from make.demo.ts (/tmp/demo/cand-*.json) into Watch mode's library, src/demoRuns.json:
// the best-scoring clean runs (quicker races preferred), no two alike, every land and scenery represented.
//
//   npx vitest run --config tools/demo/vitest.config.ts pick       (DEMO_KEEP=60 by default)
import { test } from 'vitest';
import fs from 'node:fs';

const KEEP = Number(process.env.DEMO_KEEP ?? 60);

test('pick the library', () => {
  const all = fs.readdirSync('/tmp/demo').filter(f => f.startsWith('cand-')).map(f => JSON.parse(fs.readFileSync('/tmp/demo/' + f, 'utf8')));
  // Kids watch these: a race whose winner takes much over 45 s counts for less.
  const worth = (c: { score: number; races: { winner: number }[] }) => c.score - Math.max(0, c.races[0].winner - 45) / 4;
  const good = all.filter(c => c.kept).sort((a, b) => worth(b) - worth(a));
  const out: typeof good = [], seen = new Set<string>(), perMap: Record<string, number> = {};
  for (const c of good) {
    const key = [...new Set(c.ids)].sort().join();
    if (seen.has(key) || (perMap[c.map.id] ?? 0) >= Math.ceil(KEEP / 3)) continue;
    seen.add(key); perMap[c.map.id] = (perMap[c.map.id] ?? 0) + 1;
    out.push(c);
    if (out.length >= KEEP) break;
  }
  const lines = out.map(c => '  ' + JSON.stringify({ ids: c.ids, map: c.map, start: c.start, skin: c.skin }));
  fs.writeFileSync('src/demoRuns.json', '[\n' + lines.join(',\n') + '\n]\n');
  console.log(`${all.length} candidates, ${good.length} clean, kept ${out.length}; by land ${JSON.stringify(perMap)}; scores ${out[0]?.score} to ${out[out.length - 1]?.score}`);
});
