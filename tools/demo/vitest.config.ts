import { defineConfig } from 'vitest/config';

// The demo library maker (tools/demo/README.md): run by hand, never part of `npm test` or CI.
export default defineConfig({
  test: { environment: 'node', testTimeout: 900_000, include: ['tools/demo/**/*.demo.ts'], maxWorkers: '100%', fileParallelism: true },
});
