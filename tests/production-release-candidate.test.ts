import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { migrationManifest } from '../src/lib/production/migrations';
import { verifyReleaseManifest } from '../scripts/production/manifest';
import { expectedPublicColumns } from '../scripts/production/schema-inventory';

test('release candidate retains prior migrations and excludes deferred admission schema', () => {
  assert.equal(migrationManifest.length, 33);
  assert.equal(verifyReleaseManifest(), 33);
  const names = migrationManifest.map(({ name }) => name);
  const nameSet = new Set<string>(names);
  assert.ok(names.includes('20261205120000_webinar_provider_mapping'));
  assert.ok(names.includes('20261207120000_admin2_program_metadata'));
  assert.ok(names.includes('20261207150000_admin2_phase1_batch_sessions'));
  assert.ok(!nameSet.has('20261207170000_admin2_phase1_batch_enrollment'));
  assert.ok(
    !nameSet.has('20261208120000_school_batch_admission_authorization'),
  );
  assert.ok(nameSet.has('20261209120000_welcome_email_outbox'));
  assert.ok(
    nameSet.has('20261209130000_welcome_email_outbox_runtime_privileges'),
  );
  assert.equal(
    existsSync(
      'prisma/migrations/20261205120000_webinar_provider_mapping/migration.sql',
    ),
    true,
  );
  assert.equal(
    existsSync(
      'prisma/migrations/20261207170000_admin2_phase1_batch_enrollment/migration.sql',
    ),
    false,
  );
  assert.equal(
    existsSync(
      'prisma/migrations/20261208120000_school_batch_admission_authorization/migration.sql',
    ),
    false,
  );
  assert.equal(
    existsSync(
      'prisma/migrations/20261209120000_welcome_email_outbox/migration.sql',
    ),
    true,
  );
  assert.equal(
    existsSync(
      'prisma/migrations/20261209130000_welcome_email_outbox_runtime_privileges/migration.sql',
    ),
    true,
  );

  const columns = expectedPublicColumns(
    readFileSync('prisma/schema.prisma', 'utf8'),
  );
  const excluded = new Set([
    'BatchRegistrationLink',
    'BatchRosterEntry',
    'SchoolBatchAdmissionAuthorization',
  ]);
  assert.ok(columns.length > 0);
  assert.ok(columns.every(({ table }) => !excluded.has(table)));
  assert.ok(
    !columns.some(
      ({ table, column }) => table === 'Batch' && column === 'seatLimit',
    ),
  );
  assert.ok(!existsSync('src/app/batch-register'));
  assert.ok(!existsSync('src/app/api/batch-registration'));
});

test('retained Admin schema migrations only add optional fields and constraints/indexes', () => {
  for (const name of [
    '20261207120000_admin2_program_metadata',
    '20261207150000_admin2_phase1_batch_sessions',
  ]) {
    const sql = readFileSync(`prisma/migrations/${name}/migration.sql`, 'utf8');
    assert.doesNotMatch(
      sql,
      /^\s*(?:DROP\b|TRUNCATE\b|DELETE\s+FROM\b|UPDATE\b)/im,
    );
    assert.doesNotMatch(sql, /ALTER\s+COLUMN\s+\w+\s+TYPE/i);
  }
});

test('welcome email migration is additive, idempotent per Clerk user, and has bounded runtime grants', () => {
  const sql = readFileSync(
    'prisma/migrations/20261209120000_welcome_email_outbox/migration.sql',
    'utf8',
  );
  assert.doesNotMatch(
    sql,
    /^\s*(?:DROP\b|TRUNCATE\b|DELETE\s+FROM\b|UPDATE\s+)\b/im,
  );
  assert.match(sql, /UNIQUE INDEX "WelcomeEmailOutbox_clerkUserId_key"/);
  assert.match(
    sql,
    /GRANT SELECT, INSERT, UPDATE ON TABLE "WelcomeEmailOutbox"/,
  );
  assert.doesNotMatch(sql, /\bGRANT\s+ALL\b|\bDELETE\b|\bTRUNCATE\b/i);
});

test('welcome outbox privilege correction revokes only runtime DELETE on that table', () => {
  const sql = readFileSync(
    'prisma/migrations/20261209130000_welcome_email_outbox_runtime_privileges/migration.sql',
    'utf8',
  );
  assert.match(
    sql,
    /REVOKE DELETE ON TABLE "WelcomeEmailOutbox" FROM mentoralm_runtime/,
  );
  assert.doesNotMatch(
    sql,
    /\bALTER DEFAULT PRIVILEGES\b|\bDROP\b|\bTRUNCATE\b|\bDELETE\s+FROM\b|\bUPDATE\b/i,
  );
});
