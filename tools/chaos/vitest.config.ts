import { defineConfig } from 'vitest/config';

// The chaos runs (tools/chaos/README.md): never part of `npm test` or CI.
export default defineConfig({
  test: { environment: 'node', testTimeout: 900_000, include: ['tools/chaos/**/*.chaos.ts'], maxWorkers: '100%' },
});
