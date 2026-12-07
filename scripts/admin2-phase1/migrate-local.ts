import { loadEnvConfig } from '@next/env';
import { Client } from 'pg';
import { execFileSync } from 'node:child_process';
import { localSeedUrl } from '../lms-owner/safety';
import { verifyReleaseManifest } from '../production/manifest';
import {
  migrationsReady,
  type MigrationRow,
} from '../../src/lib/production/readiness';

const target = process.argv[2];
const allowedAdmin2Migrations = new Set([
  '20261207150000_admin2_phase1_batch_sessions',
  '20261207170000_admin2_phase1_batch_enrollment',
]);
const callerEnvironment = process.env.NODE_ENV;
loadEnvConfig(process.cwd(), true);

function loopbackDatabaseUrl(value: string | undefined, name: string) {
  let url: URL;
  try {
    url = new URL(value || '');
  } catch {
    throw Error(`${name} is not a local PostgreSQL URL.`);
  }
  const host = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (
    !host ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    url.port !== '5433' ||
    decodeURIComponent(url.pathname.slice(1)) !== name ||
    url.hash ||
    [...url.searchParams].some(
      ([key, value]) => key !== 'schema' || value !== 'public',
    )
  )
    throw Error(`${name} must use the isolated loopback PostgreSQL target.`);
  return url.toString();
}

function connectionFor(name: string) {
  if (target !== 'dev' && target !== 'test')
    throw Error('Specify exactly one supported local target: dev or test.');
  if (
    process.env.MENTORALM_ENV !== 'local' ||
    callerEnvironment !== 'development' ||
    process.env.REPLIT_DEPLOYMENT === '1' ||
    process.env.CI ||
    process.env.VERCEL ||
    process.env.NETLIFY ||
    process.env.RENDER ||
    process.env.FLY_APP_NAME
  )
    throw Error('Local Development environment required.');
  if (
    !process.env.CLERK_SECRET_KEY?.startsWith('sk_test_') ||
    !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith('pk_test_')
  )
    throw Error('Clerk Development configuration required.');
  if (name === 'mentoralm_dev')
    return loopbackDatabaseUrl(
      localSeedUrl({ ...process.env, NODE_ENV: callerEnvironment }),
      name,
    );
  if (process.env.ALLOW_DATABASE_TESTS !== '1')
    throw Error('Explicit isolated Test database permission required.');
  return loopbackDatabaseUrl(process.env.TEST_DATABASE_URL, name);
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
    const identity = await client.query<{ name: string; schema: string }>(
      'SELECT current_database() AS name, current_schema() AS schema',
    );
    if (
      identity.rows.length !== 1 ||
      identity.rows[0].name !== databaseName ||
      identity.rows[0].schema !== 'public'
    )
      throw Error('Database identity mismatch.');
    const before = (
      await client.query<MigrationRow>(
        'SELECT migration_name, checksum, finished_at, rolled_back_at FROM public."_prisma_migrations" ORDER BY migration_name',
      )
    ).rows;
    if (!migrationsReady(before, false))
      throw Error('Migration history is not an approved prefix.');
    const pending = (
      await import('../../src/lib/production/migrations')
    ).migrationManifest.filter(
      (migration) =>
        !before.some(
          (row) => !row.rolled_back_at && row.migration_name === migration.name,
        ),
    );
    if (
      pending.length > 2 ||
      pending.some((migration) => !allowedAdmin2Migrations.has(migration.name))
    )
      throw Error('Only approved Admin 2.0 Phase 1 migrations may be pending.');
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
