import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { environment: 'node', include: ['tools/voice/*.test.ts'], root: new URL('../..', import.meta.url).pathname } });
