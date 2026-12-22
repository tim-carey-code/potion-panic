import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  server: { port: 5317 },
  preview: { port: 5318 },
  test: { include: ['tests/**/*.test.ts', 'scripts/**/*.test.ts'] },
});
