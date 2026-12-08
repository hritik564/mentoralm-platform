import { loadEnvConfig } from '@next/env';
import { spawn, spawnSync } from 'node:child_process';
import { validateMobileAcceptanceUrl } from './mobile-acceptance-guard';

loadEnvConfig(process.cwd());
const mode = process.argv[2];
if (mode !== 'start' && mode !== 'test') throw Error('Choose start or test.');
const suite = process.argv[3] || 'mobile';
const acceptanceOrigin = 'http://localhost:3137';
if (suite !== 'mobile' && suite !== 'auth')
  throw Error('Choose the mobile or auth acceptance suite.');
const appUrl = validateMobileAcceptanceUrl(
  process.env.MOBILE_ACCEPTANCE_DATABASE_URL,
  'app',
);
const env: NodeJS.ProcessEnv = {
  ...process.env,
  DATABASE_URL: appUrl.toString(),
  MENTORALM_ENV: 'local',
  MOBILE_ACCEPTANCE_MODE: '1',
  NODE_ENV: 'development',
  LMS_BASE_URL: acceptanceOrigin,
};
const checked = spawnSync(
  process.execPath,
  [
    'node_modules/tsx/dist/cli.mjs',
    'scripts/local-database/mobile-acceptance.ts',
    'app',
  ],
  { env, stdio: 'inherit' },
);
if (checked.status !== 0) process.exit(checked.status || 1);

if (mode === 'test') {
  const result = spawnSync(
    process.execPath,
    [
      'node_modules/playwright/cli.js',
      'test',
      `--config=playwright.lms-${suite}${suite === 'auth' ? '-mobile' : ''}-acceptance.config.ts`,
      ...process.argv.slice(4),
    ],
    { env, stdio: 'inherit' },
  );
  process.exit(result.status || 0);
}

const server = spawn(
  process.execPath,
  [
    'node_modules/next/dist/bin/next',
    'dev',
    '--hostname',
    'localhost',
    '--port',
    '3137',
  ],
  { env, stdio: 'inherit' },
);
server.on('exit', (code) => process.exit(code ?? 1));
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => server.kill(signal));
