import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { validateEnvironment } from './src/lib/production/config-runtime.mjs';

const baseURL = process.env.STAGING_BASE_URL || '';
if (baseURL !== process.env.STAGING_PUBLIC_ORIGIN)
  throw new Error('STAGING_BASE_URL must equal the reviewed staging origin.');
validateEnvironment({
  ...process.env,
  MENTORALM_ENV: 'staging',
  NODE_ENV: 'production',
  DATABASE_URL: process.env.STAGING_DATABASE_URL,
});
const accessState = process.env.STAGING_ACCESS_STORAGE_STATE || '';
const accessStatePath = resolve(accessState);
const localStageRoot = resolve('.local/staging') + sep;
if (
  !accessState ||
  isAbsolute(accessState) ||
  !resolve(accessStatePath).startsWith(localStageRoot) ||
  relative(localStageRoot, accessStatePath).startsWith('..') ||
  !existsSync(accessStatePath)
)
  throw new Error(
    'An ignored Replit Invite-only storage-state file under .local/staging is required.',
  );

export default defineConfig({
  testDir: './tests',
  testMatch: 'continuous-school-lifecycle.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 300000,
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
