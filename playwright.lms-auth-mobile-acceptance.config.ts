import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: 'lms-auth.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 180_000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3137',
    channel: 'chromium',
    viewport: { width: 1440, height: 1000 },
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
