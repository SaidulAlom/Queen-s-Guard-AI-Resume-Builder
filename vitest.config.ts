import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.{ts,tsx}', 'tests/integration/**/*.test.{ts,tsx}'],
    exclude: ['node_modules', '.next', 'tests/e2e/**'],
    testTimeout: 20000,
    hookTimeout: 20000,
    pool: 'forks',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'json-summary'],
      include: [
        'src/features/ats/scoring.ts',
        'src/lib/billing/entitlements.ts',
        'src/lib/billing/pricing.ts',
        'src/lib/billing/payment-policy.ts',
        'src/lib/ai/fact-validator.ts',
      ],
      thresholds: {
        lines: 90,
        statements: 90,
        functions: 85,
        branches: 82,
      },
    },
  },
});
