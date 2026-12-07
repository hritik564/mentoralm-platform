import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fileSubmissionAllowed,
  privateUploadsEnabled,
} from '../src/lib/platform/private-uploads';
import {
  assertRehearsalTarget,
  assertVerifiedNeonBranch,
  assertExpectedMigrationPrefix,
  type RehearsalTarget,
} from '../scripts/programs/rehearsal-guards';
import { migrationManifest } from '../src/lib/production/migrations';
import { verifyReleaseManifest } from '../scripts/production/manifest';

const baseTarget: RehearsalTarget = {
  projectId: 'wild-shadow-25953840',
  branchId: 'br-isolated-copy-123456',
  productionProjectId: 'wild-shadow-25953840',
  productionBranchId: 'br-production-987654',
  preservedRecoveryBranchId: 'br-preserved-recovery-123456',
  databaseName: 'mentoralm_rehearsal',
  connectionUrl:
    'postgresql://mentoralm_migrator:synthetic@ep-isolated.us-east-2.aws.neon.tech/mentoralm_rehearsal?sslmode=require&sslaccept=strict',
  confirmation: 'I_HAVE_VERIFIED_THIS_IS_AN_ISOLATED_NON_PRODUCTION_COPY',
};

test('private academic upload flag is default-off in Production and text-only remains allowed', () => {
  assert.equal(privateUploadsEnabled({ MENTORALM_ENV: 'production' }), false);
  assert.equal(
    privateUploadsEnabled({
      MENTORALM_ENV: 'production',
      MENTORALM_PRIVATE_UPLOADS_ENABLED: 'false',
    }),
    false,
  );
  assert.equal(
    privateUploadsEnabled({
      MENTORALM_ENV: 'production',
      MENTORALM_PRIVATE_UPLOADS_ENABLED: 'true',
    }),
    false,
  );
  assert.equal(
    fileSubmissionAllowed('TEXT', { MENTORALM_ENV: 'production' }),
    true,
  );
  assert.equal(
    fileSubmissionAllowed('FILE', { MENTORALM_ENV: 'production' }),
    false,
  );
  assert.equal(
    fileSubmissionAllowed('TEXT_AND_FILE', { MENTORALM_ENV: 'production' }),
    false,
  );
  assert.equal(
    fileSubmissionAllowed('FILE', {
      MENTORALM_ENV: 'production',
      MENTORALM_PRIVATE_UPLOADS_ENABLED: 'true',
    }),
    false,
  );
});

test('rehearsal target rejects missing, Production and ambiguous identities', () => {
  assert.throws(() => assertRehearsalTarget({ ...baseTarget, branchId: '' }));
  assert.throws(() =>
    assertRehearsalTarget({
      ...baseTarget,
      branchId: baseTarget.productionBranchId,
    }),
  );
  assert.throws(() =>
    assertRehearsalTarget({
      ...baseTarget,
      branchId: baseTarget.preservedRecoveryBranchId,
    }),
  );
  assert.throws(() =>
    assertRehearsalTarget({
      ...baseTarget,
      confirmation: '',
    }),
  );
  assert.throws(() =>
    assertRehearsalTarget({
      ...baseTarget,
      connectionUrl: baseTarget.connectionUrl.replace(
        'ep-isolated.us-east-2.aws.neon.tech',
        'localhost',
      ),
    }),
  );
  assert.throws(() =>
    assertRehearsalTarget({
      ...baseTarget,
      connectionUrl: baseTarget.connectionUrl.replace(
        'mentoralm_rehearsal',
        'mentoralm',
      ),
    }),
  );
  assert.doesNotThrow(() => assertRehearsalTarget(baseTarget));
});

test('rehearsal requires exactly mentoralm_migrator, never owner or runtime', () => {
  assert.doesNotThrow(() => assertRehearsalTarget(baseTarget));
  for (const role of ['neondb_owner', 'mentoralm_runtime', 'rehearsal_user']) {
    assert.throws(
      () =>
        assertRehearsalTarget({
          ...baseTarget,
          connectionUrl: baseTarget.connectionUrl.replace(
            'mentoralm_migrator',
            role,
          ),
        }),
      role,
    );
  }
});

test('rehearsal requires a verified non-primary Neon branch and matching endpoint', () => {
  assert.throws(() =>
    assertVerifiedNeonBranch(
      baseTarget,
      {
        id: baseTarget.branchId,
        project_id: baseTarget.projectId,
        name: 'production',
        primary: false,
      },
      [
        {
          branch_id: baseTarget.branchId,
          host: new URL(baseTarget.connectionUrl).hostname,
        },
      ],
    ),
  );
  assert.throws(() =>
    assertVerifiedNeonBranch(
      baseTarget,
      {
        id: baseTarget.branchId,
        project_id: baseTarget.projectId,
        name: 'rehearsal-copy',
        primary: true,
      },
      [
        {
          branch_id: baseTarget.branchId,
          host: new URL(baseTarget.connectionUrl).hostname,
        },
      ],
    ),
  );
  assert.throws(() =>
    assertVerifiedNeonBranch(
      baseTarget,
      {
        id: baseTarget.branchId,
        project_id: baseTarget.projectId,
        name: 'rehearsal-copy',
        primary: false,
      },
      [
        {
          branch_id: 'br-other-branch',
          host: new URL(baseTarget.connectionUrl).hostname,
        },
      ],
    ),
  );
  assert.doesNotThrow(() =>
    assertVerifiedNeonBranch(
      baseTarget,
      {
        id: baseTarget.branchId,
        project_id: baseTarget.projectId,
        name: 'rehearsal-copy',
        primary: false,
      },
      [
        {
          branch_id: baseTarget.branchId,
          host: new URL(baseTarget.connectionUrl).hostname,
        },
      ],
    ),
  );
});

test('rehearsal validates exactly one historic rollback followed by a successful retry', () => {
  assert.equal(verifyReleaseManifest(), migrationManifest.length);
  const applied = migrationManifest.slice(0, 25).map((migration, i) => ({
    migration_name: migration.name,
    checksum: migration.checksum,
    started_at: new Date(Date.UTC(2026, 9, 30, 9, i)),
    finished_at: new Date(Date.UTC(2026, 9, 30, 9, i, 10)) as Date | null,
    rolled_back_at: null as Date | null,
    applied_steps_count: 1,
  }));
  const historical = {
    ...applied[0],
    started_at: new Date(Date.UTC(2026, 9, 30, 7, 50)),
    finished_at: null as Date | null,
    rolled_back_at: new Date(Date.UTC(2026, 9, 30, 8, 9)),
    applied_steps_count: 0,
  };
  const valid = [historical, ...applied];
  assert.deepEqual(assertExpectedMigrationPrefix(valid), [
    '20261203120000_guided_live_classes',
    '20261203160000_guided_school_batches',
    '20261203190000_school_registration',
  ]);
  const reject = (rows: Parameters<typeof assertExpectedMigrationPrefix>[0]) =>
    assert.throws(() => assertExpectedMigrationPrefix(rows));
  reject([]);
  reject(applied);
  reject([...valid, historical]);
  reject(
    valid.map((row, i) => (i === 0 ? { ...row, checksum: 'tampered' } : row)),
  );
  reject(
    valid.map((row, i) => (i === 1 ? { ...row, checksum: 'tampered' } : row)),
  );
  reject(
    valid.map((row, i) => (i === 0 ? { ...row, rolled_back_at: null } : row)),
  );
  reject(
    valid.map((row, i) =>
      i === 0 ? { ...row, finished_at: new Date() } : row,
    ),
  );
  reject(
    valid.map((row, i) => (i === 0 ? { ...row, applied_steps_count: 1 } : row)),
  );
  reject(
    valid.map((row, i) =>
      i === 0
        ? { ...row, rolled_back_at: new Date(Date.UTC(2026, 9, 30, 9, 1)) }
        : row,
    ),
  );
  reject(
    valid.map((row, i) => (i === 2 ? { ...row, finished_at: null } : row)),
  );
  reject([...valid, { ...applied[0], migration_name: 'unexpected-extra' }]);
});
