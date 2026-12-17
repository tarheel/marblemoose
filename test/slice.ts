import { beforeEach } from 'vitest';

// GitHub splits the suite across parallel jobs (.github/workflows/deploy.yml). With TEST_SLICE=k/n a job runs only every
// n-th test of each file, starting at the k-th, and skips the rest before they start, so the n jobs together run every
// test exactly once. Taking every n-th test, rather than whole files, keeps the slow files (pieces, races, coaster) from
// setting the pace. Without TEST_SLICE (npm test on your own machine) everything runs.
const slice = /^(\d+)\/(\d+)$/.exec(import.meta.env.TEST_SLICE ?? '');
const k = slice ? Number(slice[1]) - 1 : 0, n = slice ? Number(slice[2]) : 1;
if (slice && !(n >= 1 && k >= 0 && k < n)) throw new Error(`TEST_SLICE=${import.meta.env.TEST_SLICE}: want k/n with 1 <= k <= n`);

type Node = { type: string; id: string; tasks?: Node[] };
const order = new Map<string, Map<string, number>>();

/** Each test's place in its file, counting every test in source order (the same in every job). */
function place(file: Node, id: string): number {
  let ids = order.get(file.id);
  if (!ids) {
    ids = new Map();
    const walk = (t: Node) => { if (t.type === 'test') ids!.set(t.id, ids!.size); else t.tasks?.forEach(walk); };
    walk(file);
    order.set(file.id, ids);
  }
  return ids.get(id) ?? 0;
}

if (n > 1) beforeEach(ctx => {
  if (place(ctx.task.file as unknown as Node, ctx.task.id) % n !== k) ctx.skip();
});
