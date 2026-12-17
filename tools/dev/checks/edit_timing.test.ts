import { test } from 'vitest';
import { Run } from '../src/core/run';
import { PIECES } from '../src/core/pieces';
const middle = PIECES.filter(p => !p.role).map(p => p.id);
const LINES = [['station', 'rail', 'rail-l', 'rail-long', 'station-end'], ['coaster', 'cst-lift', 'cst-drop', 'cst-loop', 'cst-hill', 'cst-r', 'cst-end']];
function lcg(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function fits(run: Run, line: string[]) { const p = new Run(run.ids, run.startHeight); return line.every(id => p.append(id).ok); }
function big(seed: number, length: number) {
  const rnd = lcg(seed), run = new Run();
  for (let g = 0; g < 300 && run.ids.length < length; g++) {
    const ok: (string | string[])[] = middle.filter(id => run.check(id).ok);
    for (const l of LINES) if (rnd() < 0.3 && fits(run, l)) ok.push(l);
    if (!ok.length) { run.undo(); continue; }
    const pick = ok[Math.floor(rnd() * ok.length)];
    for (const id of typeof pick === 'string' ? [pick] : pick) run.append(id);
  }
  return run;
}
test('timing', () => {
  for (const seed of [3, 11, 29]) {
    const run = big(seed, 45);
    console.log(run.ids.length, run.ids.join(' '));
    for (const i of [1, Math.floor(run.ids.length / 2), run.ids.length - 3]) {
      const t0 = performance.now(); const pre = run.prefix(i); let n = 0, ok = 0, worst = 0;
      for (const id of run.swapChoices(i)) { const a = performance.now(); const r = run.replaceAt(i, id, pre); worst = Math.max(worst, performance.now() - a); n++; if (r.ok) ok++; }
      const t1 = performance.now();
      const t2 = performance.now(); const d = run.removeAt(i);
      console.log(`swap at ${i} (${run.ids[i]}): ${n} candidates, ${ok} ok, ${(t1 - t0).toFixed(0)} ms, worst ${worst.toFixed(1)} ms; delete ${d.ok || `${d.why}@${d.at}`} ${(performance.now() - t2).toFixed(1)} ms`);
    }
  }
});
test('lines timing', () => {
  for (const ids of [['start', 'chute', 'coaster', 'cst-lift', 'cst-drop', 'cst-loop', 'cst-hill', 'cst-r', 'cst-lift', 'cst-drop', 'cst-l', 'cst-loop', 'cst-end', 'straight', 'chute', 'loop', 'curve-l', 'finish'],
    ['start', 'straight', 'station', 'rail', 'rail-l', 'rail-long', 'rail-r', 'station-end', 'straight', 'chute', 'chute', 'loop', 'finish']]) {
    const run = new Run(ids);
    console.log(run.ids.length === ids.length, run.ids.join(' '));
    for (let i = 1; i < run.ids.length; i++) {
      const t0 = performance.now(); const pre = run.prefix(i); let n = 0, ok = 0;
      const ch = run.swapChoices(i);
      for (const id of ch) { const r = run.replaceAt(i, id, pre); n++; if (r.ok) ok++; }
      const t1 = performance.now(); const d = run.removeAt(i), sp = run.deleteSpan(i);
      console.log(`${i} ${run.ids[i]}: swap ${ok}/${n} ${(t1 - t0).toFixed(0)} ms; delete ${JSON.stringify(sp)} ${d.ok || `${d.why}@${d.at} ${d.id}`} ${(performance.now() - t1).toFixed(1)} ms`);
    }
  }
});
