import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { MigrationRow } from '../../src/lib/production/readiness';

export type LocalDatabaseTarget = 'dev' | 'test';

export interface LocalDatabaseEnvironment {
  MENTORALM_ENV?: string;
  NODE_ENV?: string;
  DATABASE_URL?: string;
  TEST_DATABASE_URL?: string;
  ALLOW_DATABASE_TESTS?: string;
  CLERK_SECRET_KEY?: string;
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?: string;
  REPLIT_DEPLOYMENT?: string;
  VERCEL?: string;
  NETLIFY?: string;
  RENDER?: string;
  FLY_APP_NAME?: string;
  CI?: string;
  MENTORALM_DEV_PGDATA?: string;
  MENTORALM_TEST_PGDATA?: string;
  MENTORALM_DEV_SYSTEM_IDENTIFIER?: string;
  MENTORALM_TEST_SYSTEM_IDENTIFIER?: string;
}

export interface LocalMigration {
  name: string;
  checksum: string;
}

export interface DatabaseIdentity {
  database: string;
  schema: string;
  host: string | null;
  port: number | null;
  user: string;
  serverVersion: string;
  databaseOid: string;
}

export interface DatabaseRoleAttributes {
  rolsuper: boolean;
  rolcreaterole: boolean;
  rolcreatedb: boolean;
  rolreplication?: boolean;
  rolbypassrls?: boolean;
}

export function assertLocalEnvironment(
  env: LocalDatabaseEnvironment,
  target: LocalDatabaseTarget,
) {
  if (
    env.MENTORALM_ENV !== 'local' ||
    (env.NODE_ENV !== undefined && env.NODE_ENV !== 'development')
  )
    throw Error(
      'MENTORALM_ENV/NODE_ENV must identify local Development (local/development). Set both in this worktree’s ignored .env.local.',
    );
  if (
    env.REPLIT_DEPLOYMENT ||
    env.VERCEL ||
    env.NETLIFY ||
    env.RENDER ||
    env.FLY_APP_NAME ||
    env.CI
  )
    throw Error(
      'A deployed or CI environment was detected. Run preflight only in a local worktree terminal.',
    );
  if (
    !env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith('pk_test_') ||
    !env.CLERK_SECRET_KEY?.startsWith('sk_test_')
  )
    throw Error(
      'Clerk Development keys are required. Configure the Development instance in ignored .env.local; Production keys are not accepted.',
    );
  if (target === 'test' && env.ALLOW_DATABASE_TESTS !== '1')
    throw Error(
      'Test database access is not explicitly enabled. Set ALLOW_DATABASE_TESTS=1 in this worktree’s ignored .env.local.',
    );
}

export function validateTargetUrl(
  value: string | undefined,
  target: LocalDatabaseTarget,
) {
  const database = target === 'dev' ? 'mentoralm_dev' : 'mentoralm_test';
  const expectedPort = target === 'dev' ? '5432' : '5434';
  let url: URL;
  try {
    url = new URL(value || '');
  } catch {
    const key = target === 'dev' ? 'DATABASE_URL' : 'TEST_DATABASE_URL';
    throw Error(
      `${key} is missing or invalid. Add a PostgreSQL URL for ${database} to ignored .env.local.`,
    );
  }
  const host = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  const selectedKey = target === 'dev' ? 'DATABASE_URL' : 'TEST_DATABASE_URL';
  if (
    !host ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    url.port !== expectedPort ||
    decodeURIComponent(url.pathname.slice(1)) !== database ||
    url.hash ||
    [...url.searchParams].some(
      ([key, paramValue]) => key !== 'schema' || paramValue !== 'public',
    )
  )
    throw Error(
      `${selectedKey} points to an unexpected target. Expected loopback PostgreSQL ${database} on port ${expectedPort}, schema public; correct this worktree’s ignored .env.local.`,
    );
  return url;
}

export function assertSeparateTargets(
  devUrl: URL | undefined,
  testUrl: URL | undefined,
) {
  if (
    devUrl &&
    testUrl &&
    devUrl.hostname === testUrl.hostname &&
    devUrl.port === testUrl.port &&
    decodeURIComponent(devUrl.pathname) === decodeURIComponent(testUrl.pathname)
  )
    throw Error(
      'Development and Test resolve to the same endpoint/database. Configure mentoralm_dev:5432 and mentoralm_test:5434 separately.',
    );
}

export function verifyMigrationSources(
  migrations: readonly LocalMigration[],
  migrationsDirectory: string,
) {
  const actualNames = readdirSync(migrationsDirectory)
    .filter((name) => /^\d{14}_/.test(name))
    .sort();
  const expectedNames = migrations.map((migration) => migration.name);
  if (
    actualNames.length !== expectedNames.length ||
    actualNames.some((name, index) => name !== expectedNames[index])
  ) {
    const missing = expectedNames.filter((name) => !actualNames.includes(name));
    const unexpected = actualNames.filter(
      (name) => !expectedNames.includes(name),
    );
    throw Error(
      `Migration source directory mismatch. Missing: ${missing.join(', ') || 'none'}. Unexpected: ${unexpected.join(', ') || 'none'}. Restore the reviewed migration files/manifest before continuing.`,
    );
  }
  const changed: string[] = [];
  for (const migration of migrations) {
    let sql: Buffer;
    try {
      sql = readFileSync(
        join(migrationsDirectory, migration.name, 'migration.sql'),
      );
    } catch {
      throw Error(
        `Migration source missing: ${migration.name}/migration.sql. Restore the reviewed source before continuing.`,
      );
    }
    if (createHash('sha256').update(sql).digest('hex') !== migration.checksum)
      changed.push(migration.name);
  }
  if (changed.length)
    throw Error(
      `Migration source checksum mismatch: ${changed.join(', ')}. Restore the reviewed SQL; do not edit the migration ledger.`,
    );
  return actualNames.length;
}

export function inspectMigrationLedger(
  rows: readonly MigrationRow[],
  migrations: readonly LocalMigration[],
) {
  const applied = rows.filter((row) => row.rolled_back_at == null);
  const seen = new Set<string>();
  for (let index = 0; index < applied.length; index += 1) {
    const row = applied[index];
    const expected = migrations[index];
    if (!expected || row.migration_name !== expected.name)
      throw Error(
        `Migration ledger is not an approved ordered prefix at position ${index + 1}. Investigate the ledger; do not apply migrations or edit migration records.`,
      );
    if (seen.has(row.migration_name))
      throw Error(
        `Duplicate migration ledger entry: ${row.migration_name}. Investigate before continuing.`,
      );
    seen.add(row.migration_name);
    if (row.checksum !== expected.checksum)
      throw Error(
        `Migration ledger checksum differs for ${row.migration_name}. Restore the reviewed source or investigate; do not alter migration records.`,
      );
    if (!row.finished_at)
      throw Error(
        `Migration ${row.migration_name} is unfinished. Stop and investigate; do not retry automatically.`,
      );
  }
  const rolledBack = rows.filter((row) => row.rolled_back_at != null);
  if (rolledBack.length) {
    const historical = rolledBack[0];
    const approvedHistorical = migrations.find(
      (migration) =>
        migration.name === '20261001000000_student_foundation',
    );
    const retry = applied.find(
      (row) =>
        row.migration_name === historical.migration_name &&
        row.checksum === historical.checksum,
    );
    const timestamp = (value: unknown) =>
      value instanceof Date ? value.getTime() : Date.parse(String(value));
    const startedAt = timestamp(historical.started_at);
    const rolledBackAt = timestamp(historical.rolled_back_at);
    const retryStartedAt = timestamp(retry?.started_at);
    const retryFinishedAt = timestamp(retry?.finished_at);
    if (
      rolledBack.length !== 1 ||
      !approvedHistorical ||
      historical.migration_name !== approvedHistorical.name ||
      historical.checksum !== approvedHistorical.checksum ||
      historical.finished_at != null ||
      historical.applied_steps_count !== 0 ||
      !retry ||
      retry.applied_steps_count !== 1 ||
      !Number.isFinite(startedAt) ||
      !Number.isFinite(rolledBackAt) ||
      !Number.isFinite(retryStartedAt) ||
      !Number.isFinite(retryFinishedAt) ||
      !(startedAt < rolledBackAt && rolledBackAt < retryStartedAt) ||
      !(retryStartedAt < retryFinishedAt)
    )
      throw Error(
        'Migration ledger contains an unverified rollback record. Investigate before continuing; do not alter migration records.',
      );
  }
  return migrations.slice(applied.length).map((migration) => migration.name);
}

export function assertIdentity(
  identity: DatabaseIdentity,
  target: LocalDatabaseTarget,
) {
  const expectedDatabase =
    target === 'dev' ? 'mentoralm_dev' : 'mentoralm_test';
  const expectedPort = target === 'dev' ? 5432 : 5434;
  if (
    identity.database !== expectedDatabase ||
    identity.schema !== 'public' ||
    !['127.0.0.1/32', '::1/128'].includes(identity.host || '') ||
    identity.port !== expectedPort ||
    !identity.user ||
    !identity.serverVersion ||
    !identity.databaseOid
  )
    throw Error(
      `Connected PostgreSQL identity does not match ${expectedDatabase} on loopback port ${expectedPort}. Check the URL and local cluster, then retry read-only preflight.`,
    );
}

export function assertRolePolicy(
  target: LocalDatabaseTarget,
  role: string,
  attributes: DatabaseRoleAttributes,
) {
  if (
    target === 'test' &&
    (role !== 'mentoralm_test_migrator' ||
      attributes.rolsuper ||
      attributes.rolcreaterole ||
      attributes.rolcreatedb ||
      attributes.rolreplication ||
      attributes.rolbypassrls)
  )
    throw Error(
      'Test preflight requires the non-elevated mentoralm_test_migrator role. Configure that role; do not grant additional privileges.',
    );
  if (
    target === 'dev' &&
    (role !== 'mentoralm_dev_app' ||
      attributes.rolsuper ||
      attributes.rolcreaterole ||
      attributes.rolcreatedb ||
      attributes.rolreplication ||
      attributes.rolbypassrls)
  )
    throw Error(
      'Development application preflight requires the dedicated non-elevated mentoralm_dev_app role. Configure its connection; do not use the migration role or an owner account.',
    );
}

export function assertDevelopmentAppPrivileges(capabilities: {
  canCreateDatabase: boolean;
  canCreateSchemaObjects: boolean;
  ownedObjectCount: number;
  membershipCount: number;
}) {
  if (
    capabilities.canCreateDatabase ||
    capabilities.canCreateSchemaObjects ||
    capabilities.ownedObjectCount !== 0 ||
    capabilities.membershipCount !== 0
  )
    throw Error(
      'Development application role can perform migration or administrative operations. Remove DDL/ownership/membership privileges before using it as DATABASE_URL.',
    );
}

export function assertClusterSystemIdentifier(
  target: LocalDatabaseTarget,
  actual: string,
  expected: string,
) {
  if (!/^\d{10,20}$/.test(expected) || actual !== expected)
    throw Error(
      `${target} PostgreSQL system identifier differs from the pinned local cluster. Verify this worktree’s PGDATA and expected identity; do not repoint the database URL.`,
    );
  return createHash('sha256').update(actual).digest('hex').slice(0, 16);
}

export function assertPostmasterIdentity(
  target: LocalDatabaseTarget,
  lines: readonly string[],
  dataDirectory: string,
  expectedPort: string,
) {
  if (
    resolve(lines[1] || '') !== resolve(dataDirectory) ||
    lines[3] !== expectedPort
  )
    throw Error(
      `${target} postmaster identity does not match the approved data directory/port ${expectedPort}. Stop and verify the local PostgreSQL service.`,
    );
}

export function requireCurrentMigrations(pending: readonly string[]) {
  if (pending.length)
    throw Error(
      `Development schema is behind by ${pending.length} migration(s): ${pending.join(', ')}. Do not use the startup command until migrations are separately reviewed and authorized.`,
    );
}
