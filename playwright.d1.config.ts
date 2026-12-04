import { defineConfig } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { testDatabaseUrl } from './tests/helpers/d4-database';

// D1 creates real Clerk test accounts and corresponding application users. Keep
// all application persistence in a uniquely isolated TEST schema per run.
if (!testDatabaseUrl())
  throw new Error('D1 requires the isolated local Test database.');
process.env.D4_TEST_SCHEMA ||= `d4_${randomBytes(12).toString('hex')}`;
export default defineConfig({
  testDir: './tests',
  testMatch: 'auth-dashboard.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90000,
  expect: { timeout: 15000 },
  reporter: [['list']],
  globalTeardown: './tests/helpers/d4-teardown.ts',
  use: {
    baseURL: 'http://127.0.0.1:3100',
    // Authentication traces can contain credentials/session tokens; keep them off.
    trace: 'off',
    screenshot: 'off',
  },
  webServer: {
    command: 'npx tsx tests/helpers/d4-server.ts',
    url: 'http://127.0.0.1:3100',
    reuseExistingServer: false,
    timeout: 90000,
  },
  projects: [
    {
      name: 'd1-desktop',
      use: { browserName: 'chromium', viewport: { width: 1440, height: 1000 } },
    },
    {
      name: 'd1-mobile',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
