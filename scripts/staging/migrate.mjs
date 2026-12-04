import { spawnSync } from 'node:child_process';
import {
  validateEnvironment,
  neonDirectUrl,
} from '../../src/lib/production/config-runtime.mjs';

try {
  const env = { ...process.env };
  const migrationValue = env.STAGING_MIGRATION_DATABASE_URL || '';
  delete env.STAGING_MIGRATION_DATABASE_URL;
  if (validateEnvironment(env).mode !== 'staging') throw Error();
  if (process.argv[2] !== '--confirm-staging-migration') throw Error();
  const runtime = neonDirectUrl(env.DATABASE_URL, env.STAGING_DATABASE_NAME);
  const migration = neonDirectUrl(migrationValue, env.STAGING_DATABASE_NAME);
  if (
    migration.hostname !== runtime.hostname ||
    migration.pathname !== runtime.pathname ||
    migration.username === runtime.username ||
    migration.hostname === env.STAGING_PRODUCTION_DATABASE_HOST
  )
    throw Error();
  const result = spawnSync(
    process.execPath,
    ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
    {
      stdio: 'inherit',
      env: {
        ...env,
        DATABASE_URL: migration.toString(),
        STAGING_MIGRATION_DATABASE_URL: '',
      },
    },
  );
  if (result.error || result.status !== 0)
    process.exitCode = result.status || 1;
} catch {
  console.error(JSON.stringify({ result: 'STAGING_MIGRATION_REFUSED' }));
  process.exitCode = 1;
}
