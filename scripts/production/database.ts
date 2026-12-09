// Offline P1 creates this future operator command; never invoke it against Production during P1.
import { Client } from 'pg';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import {
  migrationsReady,
  migrationStatus,
  type MigrationRow,
} from '../../src/lib/production/readiness';
import { operatorIntent, readOnlyRoleHasExcessPrivileges } from './intent';
import { applicationSchemaEmpty } from './schema-preflight';
import { verifyReleaseManifest } from './manifest';
import {
  comparePublicColumns,
  expectedPublicColumns,
  type PublicColumn,
} from './schema-inventory';
async function main() {
  const command = process.argv[2],
    intent = operatorIntent(process.env, command, process.argv.slice(3));
  const releaseMigrations = verifyReleaseManifest();
  const clientUrl = new URL(intent.url.toString());

  // operatorIntent() validates either the restricted read-only preflight
  // role or the separately gated migration role and direct endpoint. pg
  // receives explicit TLS settings here without re-running the application
  // environment validator.
  clientUrl.searchParams.delete('sslmode');
  clientUrl.searchParams.delete('sslaccept');
  clientUrl.searchParams.delete('schema');

  const connection = new Client({
    connectionString: clientUrl.toString(),
    connectionTimeoutMillis: 5000,
    query_timeout: 10000,
    statement_timeout: 10000,
    ssl: { rejectUnauthorized: true },
  });
  await connection.connect();
  try {
    if (command !== 'deploy') {
      const role = (
        await connection.query<{
          rolsuper: boolean;
          rolcreatedb: boolean;
          rolcreaterole: boolean;
          rolreplication: boolean;
          rolbypassrls: boolean;
          database_create: boolean;
          schema_create: boolean;
          any_table_write: boolean;
          any_sequence_write: boolean;
          has_role_membership: boolean;
        }>(
          `SELECT r.rolsuper, r.rolcreatedb, r.rolcreaterole, r.rolreplication,
                  r.rolbypassrls,
                  has_database_privilege(current_user, current_database(), 'CREATE') AS database_create,
                  has_schema_privilege(current_user, 'public', 'CREATE') AS schema_create,
                  EXISTS (SELECT 1 FROM pg_catalog.pg_class t
                    JOIN pg_catalog.pg_namespace n ON n.oid=t.relnamespace
                    WHERE n.nspname='public' AND t.relkind IN ('r','p','v','m','f')
                    AND (has_table_privilege(current_user, format('%I.%I', n.nspname, t.relname), 'INSERT')
                      OR has_table_privilege(current_user, format('%I.%I', n.nspname, t.relname), 'UPDATE')
                      OR has_table_privilege(current_user, format('%I.%I', n.nspname, t.relname), 'DELETE')
                      OR has_table_privilege(current_user, format('%I.%I', n.nspname, t.relname), 'TRUNCATE')
                      OR has_table_privilege(current_user, format('%I.%I', n.nspname, t.relname), 'TRIGGER'))) AS any_table_write,
                  EXISTS (SELECT 1 FROM pg_sequences s WHERE s.schemaname='public'
                    AND (has_sequence_privilege(current_user, format('%I.%I', s.schemaname, s.sequencename), 'USAGE')
                      OR has_sequence_privilege(current_user, format('%I.%I', s.schemaname, s.sequencename), 'UPDATE'))) AS any_sequence_write,
                  EXISTS (
                    WITH RECURSIVE memberships(role_oid) AS (
                      SELECT roleid FROM pg_auth_members
                       WHERE member = (SELECT oid FROM pg_roles WHERE rolname=current_user)
                      UNION
                      SELECT grants.roleid FROM pg_auth_members grants
                        JOIN memberships inherited ON grants.member=inherited.role_oid
                    ) SELECT 1 FROM memberships
                  ) AS has_role_membership
           FROM pg_roles r WHERE r.rolname=current_user`,
        )
      ).rows[0];
      if (readOnlyRoleHasExcessPrivileges(role))
        throw Error('Read-only Production role has excess privileges.');
    }
    const identity = (
      await connection.query(
        'SELECT current_database() AS name, current_schema() AS schema, current_user AS role',
      )
    ).rows[0];
    if (
      identity?.name !== intent.database ||
      identity?.schema !== intent.schema ||
      (command !== 'deploy' && identity?.role !== 'mentoralm_readonly')
    )
      throw Error('Connected target mismatch.');
    if (
      !(
        await connection.query(
          "SELECT 1 FROM pg_namespace WHERE nspname='public'",
        )
      ).rowCount
    )
      throw Error('Expected schema absent.');
    const exists = (
      await connection.query(
        `SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS present`,
      )
    ).rows[0].present;
    const rows: MigrationRow[] = exists
      ? (
          await connection.query(
            'SELECT migration_name,checksum,finished_at,rolled_back_at FROM public."_prisma_migrations"',
          )
        ).rows
      : [];
    if (!exists && !(await applicationSchemaEmpty(connection)))
      throw Error('Unbaselined nonempty application schema.');
    const migrationInventory = migrationStatus(rows);
    const ledgerValid = migrationsReady(rows, command === 'status');
    const actualColumns: PublicColumn[] = (
      await connection.query<{ table_name: string; column_name: string }>(
        `SELECT relation.relname AS table_name, attribute.attname AS column_name
         FROM pg_catalog.pg_class relation
         JOIN pg_catalog.pg_namespace namespace ON namespace.oid = relation.relnamespace
         JOIN pg_catalog.pg_attribute attribute ON attribute.attrelid = relation.oid
         WHERE namespace.nspname = 'public'
           AND relation.relkind IN ('r', 'p', 'v', 'm', 'f')
           AND attribute.attnum > 0
           AND NOT attribute.attisdropped
         ORDER BY relation.relname, attribute.attnum`,
      )
    ).rows.map(({ table_name, column_name }) => ({
      table: table_name,
      column: column_name,
    }));
    const pendingNames = new Set(
      migrationInventory.pending.map((migration) => migration.name),
    );
    const pendingSchemaAdds = new Set<string>();
    const pendingSchemaTables = new Set<string>();
    if (pendingNames.has('20261205120000_webinar_provider_mapping'))
      pendingSchemaAdds.add('BatchSessionLiveAccess.providerWebinarId');
    if (pendingNames.has('20261207120000_admin2_program_metadata')) {
      pendingSchemaAdds.add('Program.description');
      pendingSchemaAdds.add('Program.thumbnailPath');
    }
    if (pendingNames.has('20261207150000_admin2_phase1_batch_sessions')) {
      pendingSchemaAdds.add('Batch.description');
      pendingSchemaAdds.add('BatchSession.sectionId');
      pendingSchemaAdds.add('BatchSession.completedAt');
    }
    if (pendingNames.has('20261209120000_welcome_email_outbox'))
      pendingSchemaTables.add('WelcomeEmailOutbox');
    const expectedColumns = expectedPublicColumns(
      readFileSync('prisma/schema.prisma', 'utf8'),
    ).filter(
      (column) =>
        !pendingSchemaTables.has(column.table) &&
        !pendingSchemaAdds.has(`${column.table}.${column.column}`),
    );
    const schemaDifferences = !exists
      ? {
          missingTables: [],
          unexpectedTables: [],
          missingColumns: [],
          unexpectedColumns: [],
        }
      : comparePublicColumns(expectedColumns, actualColumns);
    const reviewedRisk: Record<string, string> = {
      '20261205120000_webinar_provider_mapping':
        'nullable column plus unique index and format check; no provider automation; index/constraint locks need live sizing review',
      '20261207120000_admin2_program_metadata':
        'nullable Program fields plus checks; no backfill; constraint validation/locks need live sizing review',
      '20261207150000_admin2_phase1_batch_sessions':
        'nullable Batch/BatchSession fields plus FK/check/indexes; no backfill; index/constraint locks need live sizing review',
      '20261209120000_welcome_email_outbox':
        'new outbox table and enum plus indexes; no backfill or user-record writes; followed by a table-scoped runtime DELETE revoke',
      '20261209130000_welcome_email_outbox_runtime_privileges':
        'revokes inherited runtime DELETE on the welcome outbox only; no row writes and no default-privilege changes',
    };
    const migrationRisks = migrationInventory.pending.map(({ name }) => ({
      name,
      assessment:
        reviewedRisk[name] ||
        'not reviewed for this release; stop before deployment',
    }));
    const report = {
      command,
      target: {
        database: intent.database,
        schema: intent.schema,
        endpoint: intent.url.hostname,
      },
      applied: migrationInventory.applied,
      pending: migrationInventory.pending,
      checksumConsistency: migrationInventory.checksumConsistency,
      ledgerValid,
      schemaComparison:
        'public table/column names only; pending additive columns excluded',
      schemaDifferences,
      migrationRisks,
      releaseMigrations,
      changeTicket: intent.ticket,
    };
    console.info(JSON.stringify(report));
    if (!ledgerValid)
      throw Error('Production migration history is invalid or incomplete.');
    if (exists && migrationInventory.applied.length < 28)
      throw Error(
        'Production migration history predates the reviewed security baseline.',
      );
    if (
      schemaDifferences.missingTables.length ||
      schemaDifferences.unexpectedTables.length ||
      schemaDifferences.missingColumns.length ||
      schemaDifferences.unexpectedColumns.length
    )
      throw Error('Production public schema differs from the release model.');
    if (command === 'deploy') {
      execFileSync(
        process.execPath,
        ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
        {
          env: { ...process.env, DATABASE_URL: intent.url.toString() },
          stdio: 'pipe',
          timeout: 600000,
        },
      );
      const after: MigrationRow[] = (
        await connection.query(
          'SELECT migration_name,checksum,finished_at,rolled_back_at FROM public."_prisma_migrations"',
        )
      ).rows;
      if (!migrationsReady(after))
        throw Error('Post-deploy migration validation failed.');
      console.info(
        JSON.stringify({
          command,
          result: 'ALL_MIGRATIONS_APPLIED',
          applied: after.filter((r) => !r.rolled_back_at).length,
        }),
      );
    }
  } finally {
    await connection.end();
  }
}
main().catch(() => {
  console.error(
    'Production database operation refused or failed. Sensitive diagnostics withheld. Preserve evidence and follow the recovery runbook.',
  );
  process.exitCode = 1;
});
