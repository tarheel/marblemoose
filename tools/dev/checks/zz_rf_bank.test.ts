import { test } from 'vitest';
// @ts-ignore
import * as fs from 'fs';
import { Run } from '../src/core/run';
test('bank', () => {
  const out: string[] = [];
  for (const ids of [['start', 'drop', 'chute', 'straight'], ['start', 'drop', 'drop', 'chute', 'straight'], ['start', 'chute', 'chute', 'chute', 'straight'], ['start','drop','wave','straight']]) {
    const run = new Run(ids, 30), sw = run.swept;
    out.push(ids.join(' '));
    for (let i = 0; i < sw.n; i++) {
      const b = sw.bank[i] * 57.3;
      if (Math.abs(sw.kh[i]) < 1e-3 && Math.abs(b) > 3) out.push(`${i} ${ids[sw.piece[i]]} bank ${b.toFixed(1)} q ${sw.q[i].toFixed(2)} kh ${sw.kh[i].toExponential(1)} kv ${sw.kv[i].toFixed(3)} press ${sw.press[i].toFixed(3)} open ${(sw.open[i]*57.3).toFixed(0)}`);
    }
  }
  fs.writeFileSync('/tmp/rf/bank.log', out.join('\n'));
});
