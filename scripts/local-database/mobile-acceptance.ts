import { loadEnvConfig } from '@next/env';
import { execFileSync } from 'node:child_process';
import {
  assertMobileAcceptanceEnvironment,
  assertMobileCluster,
  validateMobileAcceptanceUrl,
  verifyMobileAcceptanceDatabase,
} from './mobile-acceptance-guard';

async function main() {
  loadEnvConfig(process.cwd());
  const action = process.argv[2];
  assertMobileAcceptanceEnvironment(process.env);
  assertMobileCluster(process.env);
  const appUrl = validateMobileAcceptanceUrl(
    process.env.MOBILE_ACCEPTANCE_DATABASE_URL,
    'app',
  );
  const migrationUrl = validateMobileAcceptanceUrl(
    process.env.MOBILE_ACCEPTANCE_MIGRATION_DATABASE_URL,
    'migrator',
  );
  if (
    appUrl.hostname !== migrationUrl.hostname ||
    appUrl.port !== migrationUrl.port ||
    appUrl.pathname !== migrationUrl.pathname
  )
    throw Error(
      'Mobile acceptance application and migration roles must share only the isolated target database.',
    );

  if (action === 'app') {
    const state = await verifyMobileAcceptanceDatabase('app', appUrl, {
      requireCurrent: true,
    });
    console.info(
      JSON.stringify({
        result: 'READY',
        database: 'mentoralm_mobile_test',
        port: 5435,
        role: 'mentoralm_mobile_app',
        applied: state.applied,
        pending: state.pending.length,
        readOnly: true,
      }),
    );
    return;
  }
  if (action === 'migrator') {
    const state = await verifyMobileAcceptanceDatabase(
      'migrator',
      migrationUrl,
      {
        allowEmptyLedger: true,
      },
    );
    console.info(
      JSON.stringify({
        result: 'PREFLIGHT_PASS',
        database: 'mentoralm_mobile_test',
        port: 5435,
        role: 'mentoralm_mobile_migrator',
        applied: state.applied,
        pending: state.pending.length,
        readOnly: true,
      }),
    );
    return;
  }
  if (action !== 'migrate')
    throw Error('Choose one action: app, migrator, or migrate.');

  const before = await verifyMobileAcceptanceDatabase(
    'migrator',
    migrationUrl,
    {
      allowEmptyLedger: true,
    },
  );
  if (before.applied !== 0 || before.pending.length !== 33)
    throw Error(
      'Migration execution is permitted only against the newly initialized empty mobile acceptance database.',
    );
  execFileSync(
    process.execPath,
    ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
    {
      env: {
        ...process.env,
        DATABASE_URL: migrationUrl.toString(),
        NODE_ENV: 'development',
        MENTORALM_ENV: 'local',
      },
      stdio: 'pipe',
      timeout: 120_000,
    },
  );
  const afterMigrator = await verifyMobileAcceptanceDatabase(
    'migrator',
    migrationUrl,
    { requireCurrent: true },
  );
  if (
    afterMigrator.applied !== 33 ||
    afterMigrator.pending.length !== 0
  )
    throw Error('Post-migration release ledger verification failed.');
  await verifyMobileAcceptanceDatabase('app', appUrl, { requireCurrent: true });
  console.info(
    JSON.stringify({
      result: 'MIGRATION_PASS',
      database: 'mentoralm_mobile_test',
      port: 5435,
      applied: 33,
      failed: 0,
      pending: 0,
      retry: 'none',
    }),
  );
}

main().catch((error: unknown) => {
  const message =
    error instanceof Error
      ? error.message
      : 'Unknown local acceptance check failure.';
  console.error(`Mobile acceptance check stopped: ${message}`);
  process.exitCode = 1;
});
