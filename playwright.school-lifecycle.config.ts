import { defineConfig } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { loadEnvConfig } from '@next/env';
import { testDatabaseUrl } from './tests/helpers/d4-database';

loadEnvConfig(process.cwd());
testDatabaseUrl();
process.env.D4_TEST_SCHEMA ||= `d4_${randomBytes(12).toString('hex')}`;

export default defineConfig({
  testDir: './tests',
  testMatch: 'continuous-school-lifecycle.spec.ts',
  globalTeardown: './tests/helpers/d4-teardown.ts',
  workers: 1,
  retries: 0,
  timeout: 300000,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:3124',
    browserName: 'chromium',
    viewport: { width: 1440, height: 1000 },
    trace: 'off',
    screenshot: 'off',
  },
  webServer: {
    command: 'npx tsx tests/helpers/continuous-school-lifecycle-server.ts',
    url: 'http://127.0.0.1:3124/api/health',
    reuseExistingServer: false,
    timeout: 120000,
  },
});
