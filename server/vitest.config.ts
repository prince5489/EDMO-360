import { defineConfig } from 'vitest/config';

export default defineConfig({
  css: {
    postcss: {
      plugins: [],
    },
  },
  test: {
    environment: 'node',
    globals: true,
    testTimeout: 15000,
    include: ['src/tests/**/*.test.ts'],
  },
});
