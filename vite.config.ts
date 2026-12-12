import { defineConfig } from 'vitest/config';

// Served from https://<user>.github.io/marblemoose/ on GitHub Pages.
export default defineConfig({
  base: '/marblemoose/',
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  test: { environment: 'node', testTimeout: 240_000, include: ['test/**/*.test.ts'] },
});
