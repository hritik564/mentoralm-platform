import { loadEnvConfig } from '@next/env';
import { Client } from 'pg';
import { execFileSync } from 'node:child_process';
import { migrationManifest } from '../../src/lib/production/migrations';
import {
  migrationsReady,
  type MigrationRow,
} from '../../src/lib/production/readiness';
import { verifyReleaseManifest } from '../production/manifest';
import {
  assertExpectedMigrationPrefix,
  assertVerifiedNeonBranch,
  parseRehearsalTarget,
  programsRehearsalMigrations,
} from './rehearsal-guards';

loadEnvConfig(process.cwd());

const API_ORIGIN = 'https://console.neon.tech/api/v2';

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Invalid Neon identity response.');
  return value as Record<string, unknown>;
}

async function neonJson(path: string, apiKey: string) {
  const response = await fetch(`${API_ORIGIN}${path}`, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error('Neon target identity verification failed.');
  return (await response.json()) as unknown;
}

function quoteIdentifier(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
}

async function tableRowCounts(client: Client) {
  const tables = await client.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       AND table_name <> '_prisma_migrations'
     ORDER BY table_name`,
  );
  const counts = new Map<string, string>();
  for (const { table_name: name } of tables.rows) {
    const result = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM public.${quoteIdentifier(name)}`,
    );
    counts.set(name, result.rows[0].count);
  }
  return counts;
}

async function migrationRows(client: Client): Promise<MigrationRow[]> {
  const exists = await client.query<{ present: boolean }>(
    `SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS present`,
  );
  if (!exists.rows[0]?.present) throw Error('Migration ledger is missing.');
  const result = await client.query<MigrationRow>(
    `SELECT migration_name, checksum, started_at, finished_at, rolled_back_at, applied_steps_count
     FROM public."_prisma_migrations" ORDER BY migration_name, started_at`,
  );
  return result.rows;
}

function assertPreservedRows(
  before: Map<string, string>,
  after: Map<string, string>,
) {
  for (const [table, count] of before)
    if (after.get(table) !== count)
      throw Error('Existing application row counts changed during rehearsal.');
}

async function run() {
  if (
    process.env.MENTORALM_ENV === 'production' ||
    process.env.NODE_ENV === 'production'
  )
    throw Error('Rehearsal is forbidden in Production environment.');
  const target = parseRehearsalTarget(process.argv.slice(2), process.env),
    apiKey = process.env.NEON_API_KEY;
  if (!apiKey) throw Error('Neon read-only identity credential is required.');

  // Require the Neon control plane to confirm that the exact connection host
  // belongs to the explicitly named non-primary branch, not merely trust CLI IDs.
  const branchResponse = object(
      await neonJson(
        `/projects/${encodeURIComponent(target.projectId)}/branches/${encodeURIComponent(target.branchId)}`,
        apiKey,
      ),
    ),
    branch = object(branchResponse.branch),
    endpointResponse = object(
      await neonJson(
        `/projects/${encodeURIComponent(target.projectId)}/endpoints`,
        apiKey,
      ),
    );
  if (!Array.isArray(endpointResponse.endpoints))
    throw Error('Neon endpoint identity response is invalid.');
  assertVerifiedNeonBranch(
    target,
    branch,
    endpointResponse.endpoints.map((value) => object(value)),
  );

  const manifestCount = verifyReleaseManifest();
  if (
    manifestCount !== 28 ||
    !programsRehearsalMigrations.every(
      (name, index) =>
        migrationManifest[migrationManifest.length - 3 + index]?.name === name,
    )
  )
    throw Error('Programs V2 release migration manifest is unexpected.');

  const url = new URL(target.connectionUrl),
    database = decodeURIComponent(url.pathname.slice(1));
  url.searchParams.delete('sslmode');
  url.searchParams.delete('sslaccept');
  const client = new Client({
    connectionString: url.toString(),
    connectionTimeoutMillis: 8000,
    query_timeout: 15000,
    statement_timeout: 15000,
    ssl: { rejectUnauthorized: true },
  });
  await client.connect();
  try {
    const identity = (
      await client.query<{ database: string; schema: string }>(
        'SELECT current_database() AS database, current_schema() AS schema',
      )
    ).rows[0];
    if (identity.database !== database || identity.schema !== 'public')
      throw Error(
        'Connected database identity does not match rehearsal target.',
      );

    const beforeRows = await migrationRows(client);
    assertExpectedMigrationPrefix(beforeRows);
    const beforeCounts = await tableRowCounts(client);

    // Prisma receives only its migration URL and basic process environment;
    // the Neon API credential and unrelated app credentials are not inherited.
    execFileSync(
      process.execPath,
      ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
      {
        env: {
          PATH: process.env.PATH || '',
          HOME: process.env.HOME || '',
          TMPDIR: process.env.TMPDIR || '/tmp',
          NODE_ENV: process.env.NODE_ENV || 'development',
          DATABASE_URL: target.connectionUrl,
        },
        stdio: 'pipe',
        timeout: 600000,
      },
    );

    const afterRows = await migrationRows(client);
    assertExpectedMigrationPrefix(
      afterRows.filter(row => !programsRehearsalMigrations.some(name => name === row.migration_name)),
    );
    const afterCounts = await tableRowCounts(client),
      appliedBefore = new Set(beforeRows.map((row) => row.migration_name)),
      newlyApplied = afterRows
        .filter((row) => !appliedBefore.has(row.migration_name))
        .map((row) => row.migration_name);
    if (
      !migrationsReady(afterRows) ||
      newlyApplied.length !== 3 ||
      newlyApplied.some(
        (name, index) => name !== programsRehearsalMigrations[index],
      )
    )
      throw Error('Post-rehearsal migration ledger verification failed.');
    assertPreservedRows(beforeCounts, afterCounts);
    console.info(
      JSON.stringify({
        result: 'PROGRAMS_V2_REHEARSAL_PASS',
        projectId: target.projectId,
        branchId: target.branchId,
        database,
        applied: newlyApplied,
        totalMigrations: afterRows.filter(row => row.finished_at && !row.rolled_back_at).length,
        migrationLedgerRows: afterRows.length,
        existingTablesChecked: beforeCounts.size,
        existingApplicationRowsPreserved: true,
      }),
    );
  } finally {
    await client.end();
  }
}

run().catch(() => {
  console.error(
    'Programs V2 migration rehearsal refused or failed. Target details and credentials withheld; inspect the isolated rehearsal copy before retrying.',
  );
  process.exitCode = 1;
});
