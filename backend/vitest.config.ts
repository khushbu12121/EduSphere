import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['http-tests/**/*.test.ts'] } });
