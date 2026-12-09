import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertAdmin2MigrationBaseline,
  assertApprovedAdmin2PendingMigrations,
  assertLocalDevelopmentEnvironment,
  validateLoopbackDatabaseUrl,
} from '../scripts/admin2-phase1/guard';
import { assertApprovedMigrationDirectories } from '../scripts/production/manifest';
import { migrationManifest } from '../src/lib/production/migrations';

const approved = [
  '20261207120000_admin2_program_metadata',
  '20261207150000_admin2_phase1_batch_sessions',
] as const;

test('release migration guard accepts only the two approved Admin migrations', () => {
  assert.doesNotThrow(() => assertApprovedAdmin2PendingMigrations(approved));
  assert.doesNotThrow(() =>
    assertApprovedAdmin2PendingMigrations(approved.slice(1)),
  );
  assert.doesNotThrow(() => assertApprovedAdmin2PendingMigrations([]));
  assert.throws(() =>
    assertApprovedAdmin2PendingMigrations([
      ...approved,
      '20261208120000_school_batch_admission_authorization',
    ]),
  );
  assert.throws(() =>
    assertApprovedAdmin2PendingMigrations([
      ...approved,
      '20261209120000_welcome_email_outbox',
    ]),
  );
  assert.throws(() =>
    assertApprovedAdmin2PendingMigrations([approved[0], 'unexpected']),
  );
});

test('empty or incomplete Test databases cannot skip historical migrations', () => {
  const names = migrationManifest.map(({ name }) => name);
  assert.throws(() => assertAdmin2MigrationBaseline(0, names));
  assert.throws(() => assertAdmin2MigrationBaseline(28, names));
  assert.doesNotThrow(() => assertAdmin2MigrationBaseline(29, names));
  assert.doesNotThrow(() => assertAdmin2MigrationBaseline(31, names));
  assert.throws(() => assertAdmin2MigrationBaseline(32, []));
});

test('a missing migration directory is rejected before Prisma deploy', () => {
  const manifest = ['migration_a', 'migration_b'];
  assert.doesNotThrow(() =>
    assertApprovedMigrationDirectories(manifest, manifest),
  );
  assert.throws(() =>
    assertApprovedMigrationDirectories(manifest, ['migration_a']),
  );
  assert.throws(() =>
    assertApprovedMigrationDirectories(manifest, [
      ...manifest,
      'unexpected_migration',
    ]),
  );
});

test('migration target must be mentoralm_test on the isolated loopback port', () => {
  assert.equal(
    new URL(
      validateLoopbackDatabaseUrl(
        'postgresql://mentoralm_test_migrator:synthetic@127.0.0.1:5434/mentoralm_test?schema=public',
        'mentoralm_test',
        '5434',
        'mentoralm_test_migrator',
      ),
    ).pathname,
    '/mentoralm_test',
  );
  assert.throws(() =>
    validateLoopbackDatabaseUrl(
      'postgresql://mentoralm_test_migrator:synthetic@127.0.0.1:5433/mentoralm_dev?schema=public',
      'mentoralm_test',
      '5434',
      'mentoralm_test_migrator',
    ),
  );
  assert.throws(() =>
    validateLoopbackDatabaseUrl(
      'postgresql://mentoralm_test_migrator:synthetic@127.0.0.1:5433/mentoralm_test?schema=public',
      'mentoralm_test',
      '5434',
      'mentoralm_test_migrator',
    ),
  );
  assert.throws(() =>
    validateLoopbackDatabaseUrl(
      'postgresql://mentoralm_test_migrator:synthetic@db.example.test:5433/mentoralm_test?schema=public',
      'mentoralm_test',
      '5434',
      'mentoralm_test_migrator',
    ),
  );
});

test('Development migration target is mentoralm_dev on its verified loopback cluster', () => {
  assert.equal(
    new URL(
      validateLoopbackDatabaseUrl(
        'postgresql://mentoralm_dev_migrator:synthetic@127.0.0.1:5432/mentoralm_dev?schema=public',
        'mentoralm_dev',
        '5432',
        'mentoralm_dev_migrator',
      ),
    ).pathname,
    '/mentoralm_dev',
  );
  for (const connection of [
    'postgresql://mentoralm_dev_migrator:synthetic@127.0.0.1:5433/mentoralm_dev?schema=public',
    'postgresql://mentoralm_dev_migrator:synthetic@127.0.0.1:5434/mentoralm_dev?schema=public',
    'postgresql://mentoralm_dev_migrator:synthetic@127.0.0.1:5432/mentoralm_test?schema=public',
  ])
    assert.throws(() =>
      validateLoopbackDatabaseUrl(
        connection,
        'mentoralm_dev',
        '5432',
        'mentoralm_dev_migrator',
      ),
    );
});

test('Production and deployed environments cannot use the local migration runner', () => {
  const development = {
    MENTORALM_ENV: 'local',
    CLERK_SECRET_KEY: 'sk_test_synthetic',
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_synthetic',
  };
  assert.doesNotThrow(() =>
    assertLocalDevelopmentEnvironment(development, 'development'),
  );
  assert.throws(() =>
    assertLocalDevelopmentEnvironment(
      { ...development, MENTORALM_ENV: 'production' },
      'production',
    ),
  );
  assert.throws(() =>
    assertLocalDevelopmentEnvironment(
      { ...development, VERCEL: '1' },
      'development',
    ),
  );
  assert.throws(() =>
    assertLocalDevelopmentEnvironment(
      { ...development, REPLIT_DEPLOYMENT: '1' },
      'development',
    ),
  );
});
