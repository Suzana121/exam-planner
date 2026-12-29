import { mergeConfig } from 'vite';
import { defineConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      coverage: {
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/**/*.test.ts'],
        reporter: ['text-summary', 'html'],
        // Today's coverage, rounded down (December 2026). Raise it as tests are added; never lower it.
        thresholds: { statements: 18, branches: 16, functions: 15, lines: 17 },
      },
    },
  }),
);
