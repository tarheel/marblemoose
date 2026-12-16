import { defineConfig } from 'vitest/config';

// Served from https://<user>.github.io/marblemoose/ on GitHub Pages.
export default defineConfig({
  base: '/marblemoose/',
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  // Each test file runs the physics on one core; use them all (vitest's default leaves one free, which on a two-core machine runs the files one at a time).
  test: { environment: 'node', testTimeout: 240_000, include: ['test/**/*.test.ts'], maxWorkers: '100%' },
});
