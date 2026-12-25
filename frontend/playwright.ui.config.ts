import { defineConfig, devices } from '@playwright/test';

// Small UI regression tests. The API is mocked in the tests, so they need no backend, database or account and
// run on every push (.github/workflows/test.yml). The full flows are in e2e/ (playwright.config.ts).
export default defineConfig({
  testDir: './ui-tests',
  timeout: 20_000,
  outputDir: './test-results/ui',
  reporter: 'list',
  use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:5199', trace: 'retain-on-failure' },
  webServer: {
    command: 'npx vite --port 5199 --strictPort --host 127.0.0.1',
    url: 'http://127.0.0.1:5199',
  },
});
