import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { migrationManifest } from '../src/lib/production/migrations';
import { verifyReleaseManifest } from '../scripts/production/manifest';
import { expectedPublicColumns } from '../scripts/production/schema-inventory';

test('release candidate retains prior migrations and excludes deferred admission schema', () => {
  assert.equal(migrationManifest.length, 31);
  assert.equal(verifyReleaseManifest(), 31);
  const names = migrationManifest.map(({ name }) => name);
  const nameSet = new Set<string>(names);
  assert.ok(names.includes('20261205120000_webinar_provider_mapping'));
  assert.ok(names.includes('20261207120000_admin2_program_metadata'));
  assert.ok(names.includes('20261207150000_admin2_phase1_batch_sessions'));
  assert.ok(!nameSet.has('20261207170000_admin2_phase1_batch_enrollment'));
  assert.ok(
    !nameSet.has('20261208120000_school_batch_admission_authorization'),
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
