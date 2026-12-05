import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests',
  testMatch: 'school-registration.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 120000,
  reporter: 'list',
  use: {
    browserName: 'chromium',
    actionTimeout: 15000,
    baseURL: 'http://127.0.0.1:3191',
    serviceWorkers: 'block',
    trace: 'off',
    reducedMotion: 'reduce',
  },
});
