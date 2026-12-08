import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: 'lms-mobile-acceptance.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 180_000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3137',
    channel: 'chromium',
    viewport: { width: 390, height: 844 },
    trace: 'off',
    screenshot: 'off',
  },
  webServer: {
    command: 'npm run dev:mobile-acceptance',
    url: 'http://localhost:3137/api/health',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
