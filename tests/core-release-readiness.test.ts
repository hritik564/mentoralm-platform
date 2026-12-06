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
  databaseName: 'mentoralm_rehearsal',
  connectionUrl:
    'postgresql://rehearsal_user:synthetic@ep-isolated.us-east-2.aws.neon.tech/mentoralm_rehearsal?sslmode=require&sslaccept=strict',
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
    true,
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
    true,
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

test('rehearsal migration checks require the pinned 25-migration prefix', () => {
  assert.equal(verifyReleaseManifest(), 28);
  assert.throws(() => assertExpectedMigrationPrefix([]));
  assert.throws(() =>
    assertExpectedMigrationPrefix([{ migration_name: 'unknown' }]),
  );
  assert.deepEqual(
    assertExpectedMigrationPrefix(
      migrationManifest.slice(0, 25).map((migration) => ({
        migration_name: migration.name,
        checksum: migration.checksum,
        finished_at: new Date(),
        rolled_back_at: null,
      })),
    ),
    [
      '20261203120000_guided_live_classes',
      '20261203160000_guided_school_batches',
      '20261203190000_school_registration',
    ],
  );
  assert.throws(() =>
    assertExpectedMigrationPrefix([
      ...Array.from({ length: 25 }, (_, i) => ({
        migration_name: `migration-${i}`,
      })),
      { migration_name: 'unexpected-extra' },
    ]),
  );
});
