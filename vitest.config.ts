import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname) } },
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['lib/fees/**', 'lib/pnl/**', 'lib/orders/state-machine.ts'],
      thresholds: { lines: 90, functions: 90, statements: 90 },
    },
  },
});
