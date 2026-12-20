import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';
import { obfuscate } from './tools/build/obfuscate';

/** This build's date and commit, stored with each cloud save (src/cloud/config.ts). */
function gameVersion(): string {
  try { return execFileSync('git', ['log', '-1', '--format=%cd.%h', '--date=format:%Y%m%d'], { encoding: 'utf8' }).trim(); } catch { return 'dev'; }
}

// Served from https://<user>.github.io/marblemoose/ on GitHub Pages.
export default defineConfig({
  base: '/marblemoose/',
  define: { __GAME_VERSION__: JSON.stringify(gameVersion()) },
  // Library code gets its own chunk so the game's own code can be scrambled without touching it (tools/build/obfuscate.ts).
  build: {
    target: 'es2022', chunkSizeWarningLimit: 4000,
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'vendor', test: /node_modules/ }] } } },
  },
  plugins: [obfuscate()],
  // Each test file runs the physics on one core; use them all (vitest's default leaves one free, which on a two-core machine runs the files one at a time).
  test: { environment: 'node', testTimeout: 240_000, include: ['test/**/*.test.ts'], setupFiles: ['test/slice.ts'], maxWorkers: '100%' },
});
