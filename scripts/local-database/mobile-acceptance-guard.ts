import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { Client } from 'pg';
import type { MigrationRow } from '../../src/lib/production/readiness';
import { migrationManifest } from '../../src/lib/production/migrations';
import {
  inspectMigrationLedger,
  verifyMigrationSources,
} from './preflight-core';

export type MobileAcceptanceRole = 'app' | 'migrator';

export function assertMobileAcceptanceEnvironment(
  env: Record<string, string | undefined>,
) {
  if (
    env.MENTORALM_ENV !== 'local' ||
    env.NODE_ENV !== 'development' ||
    env.ALLOW_MOBILE_LMS_TESTS !== '1' ||
    env.REPLIT_DEPLOYMENT ||
    env.CI ||
    env.VERCEL ||
    env.NETLIFY ||
    env.RENDER ||
    env.FLY_APP_NAME
  )
    throw Error(
      'Mobile acceptance requires explicit local Development mode and opt-in; deployed and CI environments are rejected.',
    );
  if (
    !env.CLERK_SECRET_KEY?.startsWith('sk_test_') ||
    !env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith('pk_test_')
  )
    throw Error('Only Clerk Development credentials are accepted.');
}

export function validateMobileAcceptanceUrl(
  value: string | undefined,
  role: MobileAcceptanceRole,
) {
  const expectedRole =
    role === 'app' ? 'mentoralm_mobile_app' : 'mentoralm_mobile_migrator';
  let url: URL;
  try {
    url = new URL(value || '');
  } catch {
    throw Error('Mobile acceptance database URL is missing or invalid.');
  }
  if (url.protocol !== 'postgresql:' && url.protocol !== 'postgres:')
    throw Error('Mobile acceptance database must use PostgreSQL.');
  if (
    url.hostname !== '127.0.0.1' ||
    url.port !== '5435' ||
    decodeURIComponent(url.pathname.slice(1)) !== 'mentoralm_mobile_test' ||
    decodeURIComponent(url.username) !== expectedRole ||
    url.hash ||
    [...url.searchParams].some(
      ([key, param]) => key !== 'schema' || param !== 'public',
    )
  )
    throw Error(
      `Mobile acceptance URL must target the isolated loopback database and ${expectedRole} role.`,
    );
  return url;
}

export function assertMobileCluster(env: Record<string, string | undefined>) {
  const dataDirectory = env.MENTORALM_MOBILE_PGDATA;
  const expectedIdentifier = env.MENTORALM_MOBILE_SYSTEM_IDENTIFIER;
  if (
    !dataDirectory ||
    !expectedIdentifier ||
    !/^\d{10,20}$/.test(expectedIdentifier)
  )
    throw Error('Pinned mobile acceptance cluster identity is missing.');
  const output = execFileSync(
    '/opt/homebrew/opt/postgresql@16/bin/pg_controldata',
    ['-D', dataDirectory],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  );
  const actualIdentifier =
    /Database system identifier:\s*(\d+)/.exec(output)?.[1] || '';
  if (actualIdentifier !== expectedIdentifier)
    throw Error('Mobile acceptance PostgreSQL cluster identity mismatch.');
  const pidLines = readFileSync(
    resolve(dataDirectory, 'postmaster.pid'),
    'utf8',
  ).split(/\r?\n/);
  if (
    resolve(pidLines[1] || '') !== resolve(dataDirectory) ||
    pidLines[3] !== '5435'
  )
    throw Error('Mobile acceptance cluster is not pinned to port 5435.');
}

export async function verifyMobileAcceptanceDatabase(
  role: MobileAcceptanceRole,
  url: URL,
  options: { allowEmptyLedger?: boolean; requireCurrent?: boolean } = {},
) {
  if (migrationManifest.length !== 33)
    throw Error(
      'Release manifest does not contain the approved 33 migrations.',
    );
  verifyMigrationSources(
    migrationManifest,
    resolve(process.cwd(), 'prisma/migrations'),
  );
  const client = new Client({
    connectionString: url.toString(),
    connectionTimeoutMillis: 5000,
    application_name: `mentoralm-mobile-acceptance-${role}`,
  });
  await client.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const identity = await client.query<{
      database: string;
      schema: string;
      host: string | null;
      port: number | null;
      user: string;
    }>(`
      SELECT current_database() AS database,
             current_schema() AS schema,
             inet_server_addr()::text AS host,
             inet_server_port() AS port,
             current_user AS user
    `);
    const row = identity.rows[0];
    const expectedRole =
      role === 'app' ? 'mentoralm_mobile_app' : 'mentoralm_mobile_migrator';
    if (
      !row ||
      row.database !== 'mentoralm_mobile_test' ||
      row.schema !== 'public' ||
      !['127.0.0.1/32', '::1/128'].includes(row.host || '') ||
      row.port !== 5435 ||
      row.user !== expectedRole ||
      decodeURIComponent(url.username) !== row.user
    )
      throw Error(
        'Connected database identity does not match the pinned target.',
      );
    const roles = await client.query<{
      rolsuper: boolean;
      rolcreaterole: boolean;
      rolcreatedb: boolean;
      rolreplication: boolean;
      rolbypassrls: boolean;
      canCreateDatabase: boolean;
      canCreateSchemaObjects: boolean;
      ownedObjectCount: number;
      membershipCount: number;
    }>(`
      SELECT r.rolsuper,
             r.rolcreaterole,
             r.rolcreatedb,
             r.rolreplication,
             r.rolbypassrls,
             has_database_privilege(current_user, current_database(), 'CREATE') AS "canCreateDatabase",
             has_schema_privilege(current_user, 'public', 'CREATE') AS "canCreateSchemaObjects",
             (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relowner=r.oid) AS "ownedObjectCount",
             (SELECT count(*)::int FROM pg_auth_members WHERE member=r.oid) AS "membershipCount"
      FROM pg_roles r WHERE r.rolname=current_user
    `);
    const attributes = roles.rows[0];
    if (
      !attributes ||
      attributes.rolsuper ||
      attributes.rolcreaterole ||
      attributes.rolcreatedb ||
      attributes.rolreplication ||
      attributes.rolbypassrls
    )
      throw Error('Mobile acceptance database role has prohibited attributes.');
    if (
      role === 'app' &&
      (attributes.canCreateDatabase ||
        attributes.canCreateSchemaObjects ||
        attributes.ownedObjectCount !== 0 ||
        attributes.membershipCount !== 0)
    )
      throw Error('Mobile acceptance application role is not read/write-only.');
    if (role === 'migrator' && !attributes.canCreateSchemaObjects)
      throw Error(
        'Mobile acceptance migrator lacks schema migration privileges.',
      );

    const ledger = await client.query<{ ledger: string | null }>(
      "SELECT to_regclass('public._prisma_migrations')::text AS ledger",
    );
    if (!ledger.rows[0]?.ledger) {
      if (!options.allowEmptyLedger)
        throw Error('Mobile acceptance migration ledger is absent.');
      if (options.requireCurrent)
        throw Error('An empty mobile acceptance ledger is not current.');
      return { applied: 0, pending: migrationManifest.map((m) => m.name) };
    }
    const rows = await client.query<MigrationRow>(
      'SELECT migration_name, checksum, started_at, finished_at, rolled_back_at, applied_steps_count FROM public."_prisma_migrations" ORDER BY started_at, migration_name',
    );
    const pending = inspectMigrationLedger(rows.rows, migrationManifest);
    if (options.requireCurrent && pending.length)
      throw Error(
        `Mobile acceptance database has ${pending.length} pending release migration(s).`,
      );
    return { applied: rows.rows.length, pending };
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
  }
}
