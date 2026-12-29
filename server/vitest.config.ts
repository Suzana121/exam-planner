import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      include: ['src/**/*.ts'],
      exclude: ['src/generated/**', 'src/test/**', 'src/**/*.test.ts'],
      reporter: ['text-summary', 'html'],
      // Today's coverage without a database, rounded down (December 2026). Raise it as tests are added; never lower it.
      thresholds: { statements: 84, branches: 81, functions: 79, lines: 86 },
    },
  },
});
