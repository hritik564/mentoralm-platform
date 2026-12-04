import { spawn } from 'node:child_process';
import { mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isolatedDatabase, testDatabaseUrl } from './d4-database';

async function main() {
  const schema = process.env.D4_TEST_SCHEMA;
  if (!schema || !/^d4_[a-f0-9]{24}$/.test(schema))
    throw new Error('Fresh isolated Test schema required.');
  if (!testDatabaseUrl()) throw new Error('Guarded Test database required.');
  const isolated = await isolatedDatabase(schema);
  const files = join(tmpdir(), `mentoralm-school-lifecycle-${schema}`);
  await mkdir(files, { recursive: true });
  const child = spawn(
    process.execPath,
    [
      'node_modules/next/dist/bin/next',
      'dev',
      '--hostname',
      '127.0.0.1',
      '--port',
      '3124',
    ],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        MENTORALM_ENV: 'test',
        MENTORALM_NEXT_DIST_DIR: '.next-school-lifecycle',
        DATABASE_URL: isolated.url,
        NEXT_PUBLIC_SITE_URL: 'http://127.0.0.1:3124',
        NEXT_PUBLIC_LMS_ORIGIN: '',
        REFERRAL_APP_ORIGIN: 'http://127.0.0.1:3124',
        RESOURCE_FILES_ROOT: files,
        LMS_FILES_ROOT: files,
        LMS_SUBMISSIONS_ROOT: files,
        LMS_LIVE_JOIN_EARLY_MINUTES: '15',
      },
    },
  );
  let closing = false;
  async function cleanup() {
    if (closing) return;
    closing = true;
    await isolated.cleanup();
    await rm(files, { recursive: true, force: true });
  }
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.on(signal, () => child.kill(signal));
  child.on('exit', async (code) => {
    await cleanup();
    process.exit(code || 0);
  });
}

main().catch(() => {
  console.error(
    'Continuous school lifecycle server setup failed; configuration withheld.',
  );
  process.exit(1);
});
