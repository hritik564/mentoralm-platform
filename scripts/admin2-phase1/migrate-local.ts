import { loadEnvConfig } from '@next/env';
import { Client } from 'pg';
import { execFileSync } from 'node:child_process';
import { verifyReleaseManifest } from '../production/manifest';
import { migrationManifest } from '../../src/lib/production/migrations';
import {
  assertAdmin2MigrationBaseline,
  assertApprovedAdmin2PendingMigrations,
  assertLocalDevelopmentEnvironment,
  validateLoopbackDatabaseUrl,
} from './guard';
import {
  migrationsReady,
  type MigrationRow,
} from '../../src/lib/production/readiness';

const target = process.argv[2];
const callerEnvironment = process.env.NODE_ENV;
loadEnvConfig(process.cwd(), true);

function loopbackDatabaseUrl(
  value: string | undefined,
  name: string,
  port: string,
  role: string,
) {
  return validateLoopbackDatabaseUrl(value, name, port, role);
}

function connectionFor(name: string) {
  if (target !== 'dev' && target !== 'test')
    throw Error('Specify exactly one supported local target: dev or test.');
  assertLocalDevelopmentEnvironment(process.env, callerEnvironment);
  if (name === 'mentoralm_dev')
    return loopbackDatabaseUrl(
      process.env.MENTORALM_DEV_MIGRATION_DATABASE_URL,
      name,
      '5432',
      'mentoralm_dev_migrator',
    );
  if (process.env.ALLOW_DATABASE_TESTS !== '1')
    throw Error('Explicit isolated Test database permission required.');
  return loopbackDatabaseUrl(
    process.env.TEST_DATABASE_URL,
    name,
    '5434',
    'mentoralm_test_migrator',
  );
}

async function main() {
  const databaseName = target === 'dev' ? 'mentoralm_dev' : 'mentoralm_test';
  const connectionString = connectionFor(databaseName);
  const manifestCount = verifyReleaseManifest();
  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 5000,
  });
  await client.connect();
  try {
    const identity = await client.query<{
      name: string;
      schema: string;
      host: string;
      port: number;
    }>(
      'SELECT current_database() AS name, current_schema() AS schema, inet_server_addr()::text AS host, inet_server_port() AS port',
    );
    if (
      identity.rows.length !== 1 ||
      identity.rows[0].name !== databaseName ||
      identity.rows[0].schema !== 'public' ||
      !['127.0.0.1/32', '::1/128'].includes(identity.rows[0].host) ||
      identity.rows[0].port !== (target === 'test' ? 5434 : 5432)
    )
      throw Error('Database identity mismatch.');
    const before = (
      await client.query<MigrationRow>(
        'SELECT migration_name, checksum, finished_at, rolled_back_at FROM public."_prisma_migrations" ORDER BY migration_name',
      )
    ).rows;
    if (!migrationsReady(before, false))
      throw Error('Migration history is not an approved prefix.');
    const appliedCount = before.filter(
      (row) => !row.rolled_back_at && row.finished_at,
    ).length;
    assertAdmin2MigrationBaseline(
      appliedCount,
      migrationManifest.map((migration) => migration.name),
    );
    const pending = (
      await import('../../src/lib/production/migrations')
    ).migrationManifest.filter(
      (migration) =>
        !before.some(
          (row) => !row.rolled_back_at && row.migration_name === migration.name,
        ),
    );
    assertApprovedAdmin2PendingMigrations(
      pending.map((migration) => migration.name),
    );
    if (pending.length) {
      execFileSync(
        process.execPath,
        ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
        {
          env: { ...process.env, DATABASE_URL: connectionString },
          stdio: 'pipe',
          timeout: 120_000,
        },
      );
    }
    const after = (
      await client.query<MigrationRow>(
        'SELECT migration_name, checksum, finished_at, rolled_back_at FROM public."_prisma_migrations" ORDER BY migration_name',
      )
    ).rows;
    if (!migrationsReady(after))
      throw Error('Post-migration release ledger verification failed.');
    console.info(
      JSON.stringify({
        target: databaseName,
        manifestCount,
        applied: pending.map((migration) => migration.name),
        migrationsReady: true,
      }),
    );
  } finally {
    await client.end();
  }
}

main().catch(() => {
  console.error(
    'Guarded Admin 2.0 local migration refused or failed; connection details withheld.',
  );
  process.exitCode = 1;
});
