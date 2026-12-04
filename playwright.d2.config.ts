import { defineConfig } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { testDatabaseUrl } from './tests/helpers/d4-database';

if (!testDatabaseUrl())
  throw new Error('D2 requires the isolated local Test database.');
process.env.D4_TEST_SCHEMA ||= `d4_${randomBytes(12).toString('hex')}`;
export default defineConfig({
  testDir: './tests',
  testMatch: 'dashboard-d2.spec.tsx',
  globalTeardown: './tests/helpers/d4-teardown.ts',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 60000,
  expect: { timeout: 15000 },
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:3100', trace: 'off', screenshot: 'off' },
  webServer: {
    command: 'npx tsx tests/helpers/d4-server.ts',
    url: 'http://127.0.0.1:3100',
    reuseExistingServer: false,
    timeout: 90000,
  },
  projects: [
    {
      name: 'd2-desktop',
      use: { browserName: 'chromium', viewport: { width: 1440, height: 1000 } },
    },
    {
      name: 'd2-mobile',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
