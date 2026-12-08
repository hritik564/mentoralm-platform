import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';

const baseURL = process.env.STAGING_BASE_URL || '';
if (!/^https:\/\/staging\.mentoralm\.com$/.test(baseURL))
  throw new Error('A reviewed HTTPS staging hostname is required.');
const accessState = process.env.STAGING_ACCESS_STORAGE_STATE || '';
const accessStatePath = resolve(accessState);
const localStageRoot = resolve('.local/staging') + sep;
if (
  !accessState ||
  isAbsolute(accessState) ||
  !accessStatePath.startsWith(localStageRoot) ||
  relative(localStageRoot, accessStatePath).startsWith('..') ||
  !existsSync(accessStatePath)
)
  throw new Error(
    'An ignored Replit Invite-only storage-state file under .local/staging is required.',
  );

export default defineConfig({
  testDir: './tests',
  testMatch: 'staging-smoke.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 30000,
  reporter: 'list',
  use: {
    baseURL,
    storageState: accessStatePath,
    browserName: 'chromium',
    viewport: { width: 1440, height: 1000 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
