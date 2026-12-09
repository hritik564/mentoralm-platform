import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  assertClusterSystemIdentifier,
  assertIdentity,
  assertLocalEnvironment,
  assertPostmasterIdentity,
  assertRolePolicy,
  assertDevelopmentAppPrivileges,
  assertSeparateTargets,
  inspectMigrationLedger,
  requireCurrentMigrations,
  validateTargetUrl,
  verifyMigrationSources,
  type LocalMigration,
} from '../scripts/local-database/preflight-core';
import { migrationManifest } from '../src/lib/production/migrations';

const localEnv = {
  MENTORALM_ENV: 'local',
  NODE_ENV: 'development',
  CLERK_SECRET_KEY: ['sk_', 'test', '_local'].join(''),
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: ['pk_', 'test', '_local'].join(''),
};
const sources: LocalMigration[] = [
  { name: '20260101000000_base', checksum: 'a'.repeat(64) },
  { name: '20260102000000_admin', checksum: 'b'.repeat(64) },
];
const row = (migration: LocalMigration) => ({
  migration_name: migration.name,
  checksum: migration.checksum,
  finished_at: new Date(),
  rolled_back_at: null,
});

test('accepts correctly configured Development and Test worktree targets', () => {
  assert.doesNotThrow(() => assertLocalEnvironment(localEnv, 'dev'));
  assert.doesNotThrow(() =>
    assertLocalEnvironment({ ...localEnv, ALLOW_DATABASE_TESTS: '1' }, 'test'),
  );
  const dev = validateTargetUrl(
    'postgresql://dev:synthetic@127.0.0.1:5432/mentoralm_dev?schema=public',
    'dev',
  );
  const isolatedTest = validateTargetUrl(
    'postgresql://mentoralm_test_migrator:synthetic@127.0.0.1:5434/mentoralm_test?schema=public',
    'test',
  );
  assert.doesNotThrow(() => assertSeparateTargets(dev, isolatedTest));
  assert.doesNotThrow(() =>
    assertIdentity(
      {
        database: 'mentoralm_dev',
        schema: 'public',
        host: '127.0.0.1/32',
        port: 5432,
        user: 'dev',
        serverVersion: '16.15',
        databaseOid: '16384',
      },
      'dev',
    ),
  );
  assert.doesNotThrow(() =>
    assertIdentity(
      {
        database: 'mentoralm_test',
        schema: 'public',
        host: '127.0.0.1/32',
        port: 5434,
        user: 'mentoralm_test_migrator',
        serverVersion: '16.15',
        databaseOid: '16385',
      },
      'test',
    ),
  );
});

test('missing database configuration identifies the required variable', () => {
  assert.throws(() => validateTargetUrl(undefined, 'dev'), /DATABASE_URL/);
  assert.throws(
    () => validateTargetUrl(undefined, 'test'),
    /TEST_DATABASE_URL/,
  );
  assert.throws(
    () => assertLocalEnvironment(localEnv, 'test'),
    /ALLOW_DATABASE_TESTS=1/,
  );
});

test('reports pending migrations and local startup refuses a behind schema', () => {
  const pending = inspectMigrationLedger([row(sources[0])], sources);
  assert.deepEqual(pending, [sources[1].name]);
  assert.throws(
    () => requireCurrentMigrations(pending),
    /20260102000000_admin/,
  );
  assert.doesNotThrow(() => requireCurrentMigrations([]));
});

test('Test target requires the dedicated non-elevated migrator identity', () => {
  assert.doesNotThrow(() =>
    assertRolePolicy('test', 'mentoralm_test_migrator', {
      rolsuper: false,
      rolcreaterole: false,
      rolcreatedb: false,
    }),
  );
  assert.throws(
    () =>
      assertRolePolicy('test', 'other_role', {
        rolsuper: false,
        rolcreaterole: false,
        rolcreatedb: false,
      }),
    /mentoralm_test_migrator/,
  );
  assert.throws(
    () =>
      assertRolePolicy('test', 'mentoralm_test_migrator', {
        rolsuper: true,
        rolcreaterole: false,
        rolcreatedb: false,
      }),
    /do not grant additional privileges/,
  );
});

test('Development preflight requires an app-only role with no migration capability', () => {
  const lowPrivilege = {
    rolsuper: false,
    rolcreaterole: false,
    rolcreatedb: false,
    rolreplication: false,
    rolbypassrls: false,
  };
  assert.doesNotThrow(() =>
    assertRolePolicy('dev', 'mentoralm_dev_app', lowPrivilege),
  );
  assert.throws(
    () => assertRolePolicy('dev', 'hritikgupta', lowPrivilege),
    /mentoralm_dev_app/,
  );
  assert.throws(() =>
    assertRolePolicy('dev', 'mentoralm_dev_app', {
      ...lowPrivilege,
      rolsuper: true,
    }),
  );
  assert.doesNotThrow(() =>
    assertDevelopmentAppPrivileges({
      canCreateDatabase: false,
      canCreateSchemaObjects: false,
      ownedObjectCount: 0,
      membershipCount: 0,
    }),
  );
  assert.throws(
    () =>
      assertDevelopmentAppPrivileges({
        canCreateDatabase: false,
        canCreateSchemaObjects: true,
        ownedObjectCount: 0,
        membershipCount: 0,
      }),
    /migration or administrative operations/,
  );
});

test('local cluster system identifier and postmaster port are pinned', () => {
  const identifier = '1234567890123456789';
  assert.match(
    assertClusterSystemIdentifier('test', identifier, identifier),
    /^[a-f0-9]{16}$/,
  );
  assert.throws(
    () =>
      assertClusterSystemIdentifier('test', '9999999999999999999', identifier),
    /system identifier differs/,
  );
  assert.doesNotThrow(() =>
    assertPostmasterIdentity(
      'test',
      ['1234', '/local/test-data', '123', '5434'],
      '/local/test-data',
      '5434',
    ),
  );
  assert.throws(
    () =>
      assertPostmasterIdentity(
        'test',
        ['1234', '/local/other-data', '123', '5432'],
        '/local/test-data',
        '5434',
      ),
    /postmaster identity does not match/,
  );
});

test('rejects wrong database, port, shared target, production-like and unknown environments', () => {
  assert.throws(
    () =>
      validateTargetUrl(
        'postgresql://x:p@127.0.0.1:5434/mentoralm_dev?schema=public',
        'dev',
      ),
    /unexpected target/,
  );
  assert.throws(
    () =>
      validateTargetUrl(
        'postgresql://x:p@127.0.0.1:5433/mentoralm_dev?schema=public',
        'dev',
      ),
    /unexpected target/,
  );
  const same = new URL('postgresql://x:p@127.0.0.1:5432/mentoralm_dev');
  assert.throws(() => assertSeparateTargets(same, same), /same endpoint/);
  assert.throws(
    () =>
      assertLocalEnvironment(
        { ...localEnv, MENTORALM_ENV: 'production' },
        'dev',
      ),
    /local\/development/,
  );
  assert.throws(
    () =>
      assertLocalEnvironment({ ...localEnv, MENTORALM_ENV: 'unknown' }, 'dev'),
    /local\/development/,
  );
  assert.throws(
    () => assertLocalEnvironment({ ...localEnv, VERCEL: '1' }, 'dev'),
    /deployed or CI/,
  );
});

test('detects changed, missing and unexpected migration sources without writes', () => {
  const root = mkdtempSync(join(tmpdir(), 'mentoralm-preflight-'));
  try {
    for (const migration of sources) {
      const directory = join(root, migration.name);
      mkdirSync(directory);
      writeFileSync(join(directory, 'migration.sql'), `-- ${migration.name}\n`);
    }
    const contentMismatched = sources.map((migration) => ({
      ...migration,
      checksum: 'c'.repeat(64),
    }));
    assert.throws(
      () => verifyMigrationSources(sources, root),
      /checksum mismatch/,
    );
    assert.throws(
      () => verifyMigrationSources(sources.slice(0, 1), root),
      /directory mismatch.*Unexpected/,
    );
    rmSync(join(root, sources[1].name, 'migration.sql'));
    assert.throws(
      () => verifyMigrationSources(contentMismatched, root),
      /source missing/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('rejects changed, reordered and unfinished migration ledgers', () => {
  assert.throws(
    () =>
      inspectMigrationLedger([{ ...row(sources[0]), checksum: 'x' }], sources),
    /checksum differs/,
  );
  assert.throws(
    () => inspectMigrationLedger([row(sources[1])], sources),
    /ordered prefix/,
  );
  assert.throws(
    () =>
      inspectMigrationLedger(
        [{ ...row(sources[0]), finished_at: null }],
        sources,
      ),
    /unfinished/,
  );
});

type MigrationLedgerFixtureRow = {
  migration_name: string;
  checksum: string;
  started_at: Date;
  finished_at: Date | null;
  rolled_back_at: Date | null;
  applied_steps_count: number;
};

function approvedHistoricalRollbackRows(): MigrationLedgerFixtureRow[] {
  const first = migrationManifest.find(
    (migration) =>
      migration.name === '20261001000000_student_foundation',
  );
  assert.ok(first);
  const base = Date.UTC(2026, 11, 9, 10, 0, 0);
  const rollback: MigrationLedgerFixtureRow = {
    migration_name: first.name,
    checksum: first.checksum,
    started_at: new Date(base),
    finished_at: null,
    rolled_back_at: new Date(base + 1_000),
    applied_steps_count: 0,
  };
  const applied = migrationManifest
    .slice(0, -1)
    .map<MigrationLedgerFixtureRow>((migration, index) => ({
      migration_name: migration.name,
      checksum: migration.checksum,
      started_at: new Date(base + 2_000 + index * 1_000),
      finished_at: new Date(base + 2_500 + index * 1_000),
      rolled_back_at: null,
      applied_steps_count: 1,
    }));
  return [rollback, ...applied];
}

test('accepts the verified zero-step student-foundation rollback and later retry', () => {
  assert.deepEqual(
    inspectMigrationLedger(
      approvedHistoricalRollbackRows(),
      migrationManifest,
    ),
    ['20261209120000_welcome_email_outbox'],
  );
});

test('rejects unsafe rollback attempts and unresolved migration failures', () => {
  const valid = approvedHistoricalRollbackRows();
  const reject = (rows: MigrationLedgerFixtureRow[]) =>
    assert.throws(() => inspectMigrationLedger(rows, migrationManifest));

  reject([{ ...valid[0], checksum: 'tampered' }, ...valid.slice(1)]);
  reject([
    { ...valid[0], migration_name: migrationManifest[1].name },
    ...valid.slice(1),
  ]);
  reject([{ ...valid[0], applied_steps_count: 1 }, ...valid.slice(1)]);
  reject([{ ...valid[0], finished_at: new Date() }, ...valid.slice(1)]);
  reject([
    valid[0],
    ...valid.slice(1).map((row, index) =>
      index === 0
        ? { ...row, started_at: new Date(Date.UTC(2026, 11, 9, 9, 0, 0)) }
        : row,
    ),
  ]);
  reject([valid[0], valid[0], ...valid.slice(1)]);
  reject([
    ...valid,
    {
      migration_name: '20261209120000_welcome_email_outbox',
      checksum: migrationManifest.at(-1)!.checksum,
      started_at: new Date(),
      finished_at: null,
      rolled_back_at: null,
      applied_steps_count: 0,
    },
  ]);
});
