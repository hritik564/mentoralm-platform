import { loadEnvConfig } from '@next/env';
import { Client } from 'pg';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { migrationManifest } from '../../src/lib/production/migrations';
import {
  assertClusterSystemIdentifier,
  assertIdentity,
  assertLocalEnvironment,
  assertDevelopmentAppPrivileges,
  assertPostmasterIdentity,
  assertRolePolicy,
  assertSeparateTargets,
  inspectMigrationLedger,
  requireCurrentMigrations,
  validateTargetUrl,
  verifyMigrationSources,
  type DatabaseIdentity,
  type LocalDatabaseTarget,
} from './preflight-core';

async function main() {
  loadEnvConfig(process.cwd());
  const target = process.argv[2] as LocalDatabaseTarget | undefined;
  const requireCurrent = process.argv.includes('--require-current');
  if (target !== 'dev' && target !== 'test')
    throw Error(
      'Choose exactly one target: dev or test. Example: npm run db:preflight -- test.',
    );
  if (process.argv.slice(3).some((arg) => arg !== '--require-current'))
    throw Error(
      'Unsupported preflight option. Only --require-current is allowed.',
    );

  const env = process.env;
  assertLocalEnvironment(env, target);
  const devUrl = env.DATABASE_URL
    ? validateTargetUrl(env.DATABASE_URL, 'dev')
    : undefined;
  const testUrl = env.TEST_DATABASE_URL
    ? validateTargetUrl(env.TEST_DATABASE_URL, 'test')
    : undefined;
  assertSeparateTargets(devUrl, testUrl);
  const url = target === 'dev' ? devUrl : testUrl;
  if (!url)
    throw Error(
      `${target === 'dev' ? 'DATABASE_URL' : 'TEST_DATABASE_URL'} is required in this worktree’s ignored .env.local.`,
    );

  const migrationCount = verifyMigrationSources(
    migrationManifest,
    resolve(process.cwd(), 'prisma/migrations'),
  );
  const clusterFingerprint = verifyLocalCluster(target, env);
  const client = new Client({
    connectionString: url.toString(),
    connectionTimeoutMillis: 5000,
    application_name: `mentoralm-readonly-preflight-${target}`,
  });
  await client.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const identityResult = await client.query<DatabaseIdentity>(`
      SELECT current_database() AS database,
             current_schema() AS schema,
             inet_server_addr()::text AS host,
             inet_server_port() AS port,
             current_user AS "user",
             current_setting('server_version') AS "serverVersion",
             (SELECT oid::text FROM pg_database WHERE datname = current_database()) AS "databaseOid"
    `);
    const identity = identityResult.rows[0];
    assertIdentity(identity, target);
    if (decodeURIComponent(url.username) !== identity.user)
      throw Error(
        'Connected PostgreSQL role does not match the configured URL identity. Correct the worktree-local database role.',
      );
    const roleResult = await client.query<{
      rolsuper: boolean;
      rolcreaterole: boolean;
      rolcreatedb: boolean;
      rolreplication: boolean;
      rolbypassrls: boolean;
    }>(
      'SELECT rolsuper, rolcreaterole, rolcreatedb, rolreplication, rolbypassrls FROM pg_roles WHERE rolname = current_user',
    );
    if (!roleResult.rows[0])
      throw Error(
        'Connected PostgreSQL role cannot be verified from pg_roles.',
      );
    assertRolePolicy(target, identity.user, roleResult.rows[0]);
    let developmentCapabilities:
      | {
          canCreateDatabase: boolean;
          canCreateSchemaObjects: boolean;
          ownedObjectCount: number;
          membershipCount: number;
        }
      | undefined;
    if (target === 'dev') {
      developmentCapabilities = (
        await client.query<{
          canCreateDatabase: boolean;
          canCreateSchemaObjects: boolean;
          ownedObjectCount: number;
          membershipCount: number;
        }>(`
          SELECT has_database_privilege(current_user, current_database(), 'CREATE') AS "canCreateDatabase",
                 has_schema_privilege(current_user, 'public', 'CREATE') AS "canCreateSchemaObjects",
                 (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relowner = (SELECT oid FROM pg_roles WHERE rolname = current_user)) AS "ownedObjectCount",
                 (SELECT count(*)::int FROM pg_auth_members WHERE member = (SELECT oid FROM pg_roles WHERE rolname = current_user)) AS "membershipCount"
        `)
      ).rows[0];
      assertDevelopmentAppPrivileges(developmentCapabilities);
    }

    const ledgerExists = await client.query<{ ledger: string | null }>(
      "SELECT to_regclass('public._prisma_migrations')::text AS ledger",
    );
    if (!ledgerExists.rows[0]?.ledger)
      throw Error(
        'Prisma migration ledger is absent. This database has not received its approved historical baseline; do not initialize or migrate it automatically.',
      );
    const ledgerResult = await client.query<{
      migration_name: string;
      checksum: string;
      started_at: unknown;
      finished_at: unknown;
      rolled_back_at: unknown;
      applied_steps_count: number;
    }>(
      'SELECT migration_name, checksum, started_at, finished_at, rolled_back_at, applied_steps_count FROM public."_prisma_migrations" ORDER BY started_at, migration_name',
    );
    const pending = inspectMigrationLedger(
      ledgerResult.rows,
      migrationManifest,
    );
    if (requireCurrent) requireCurrentMigrations(pending);
    console.info(
      JSON.stringify({
        result: pending.length ? 'PENDING_MIGRATIONS' : 'READY',
        target,
        identity: {
          database: identity.database,
          schema: identity.schema,
          host: identity.host,
          port: identity.port,
          user: identity.user,
          roleAttributes: roleResult.rows[0],
          developmentCapabilities,
          serverVersion: identity.serverVersion,
          databaseOid: identity.databaseOid,
          clusterFingerprint,
        },
        appliedMigrations: ledgerResult.rows.length,
        migrationSourcesVerified: migrationCount,
        pendingMigrations: pending,
        readOnly: true,
      }),
    );
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
  }
}

function verifyLocalCluster(
  target: LocalDatabaseTarget,
  env: NodeJS.ProcessEnv,
) {
  const dataDirectory =
    target === 'dev' ? env.MENTORALM_DEV_PGDATA : env.MENTORALM_TEST_PGDATA;
  const expectedIdentifier =
    target === 'dev'
      ? env.MENTORALM_DEV_SYSTEM_IDENTIFIER
      : env.MENTORALM_TEST_SYSTEM_IDENTIFIER;
  const port = target === 'dev' ? '5432' : '5434';
  if (
    !dataDirectory ||
    !expectedIdentifier ||
    !/^\d{10,20}$/.test(expectedIdentifier)
  )
    throw Error(
      `Pinned ${target === 'dev' ? 'Development' : 'Test'} PostgreSQL cluster identity is missing. Configure its local data directory and system identifier in this worktree’s ignored .env.local.`,
    );
  let actualIdentifier: string;
  try {
    const output = execFileSync('pg_controldata', ['-D', dataDirectory], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    actualIdentifier =
      /Database system identifier:\s*(\d+)/.exec(output)?.[1] || '';
  } catch {
    throw Error(
      `Cannot read ${target} cluster identity from its configured local data directory. Verify PostgreSQL client tools and the PGDATA setting; no database access was attempted.`,
    );
  }
  const fingerprint = assertClusterSystemIdentifier(
    target,
    actualIdentifier,
    expectedIdentifier,
  );
  let pidFile: string[];
  try {
    pidFile = readFileSync(
      resolve(dataDirectory, 'postmaster.pid'),
      'utf8',
    ).split(/\r?\n/);
  } catch {
    throw Error(
      `${target} PostgreSQL cluster is not running from the pinned data directory. Start the approved local cluster before preflight.`,
    );
  }
  assertPostmasterIdentity(target, pidFile, dataDirectory, port);
  return fingerprint;
}

main().catch((error: unknown) => {
  const message =
    error instanceof Error ? error.message : 'Unknown preflight failure.';
  console.error(`Local database preflight failed: ${message}`);
  process.exitCode = 1;
});
