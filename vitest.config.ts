import { defineConfig } from 'vitest/config';
//dszae
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 75,
        statements: 80,
      },
      exclude: [
        'dist/**',
        'node_modules/**',
        '**/*.test.ts',
        'src/types/**',
        'src/index.ts',
        'src/agent/cli.ts'
      ]
    }
  }
});
