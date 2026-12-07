import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: 'lms-mobile.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 240_000,
  reporter: 'list',
  use: {
    baseURL: process.env.LMS_BASE_URL || 'http://127.0.0.1:3001',
    channel: 'chromium',
    viewport: { width: 390, height: 844 },
    trace: 'off',
    screenshot: 'off',
  },
});
