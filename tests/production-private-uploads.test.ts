import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fileSubmissionAllowed,
  privateUploadsEnabled,
} from '../src/lib/platform/private-uploads';
import {
  schoolRegistrationAdminMutationAllowed,
  schoolRegistrationEnabled,
} from '../src/lib/platform/school-registration';

test('Production private uploads default to disabled and text-only remains available', () => {
  const production = { MENTORALM_ENV: 'production', NODE_ENV: 'production' };
  assert.equal(privateUploadsEnabled(production), false);
  assert.equal(fileSubmissionAllowed('TEXT', production), true);
  assert.equal(fileSubmissionAllowed('FILE', production), false);
  assert.equal(fileSubmissionAllowed('TEXT_AND_FILE', production), false);
});

test('explicit upload disable overrides development defaults', () => {
  const disabled = {
    MENTORALM_ENV: 'development',
    NODE_ENV: 'development',
    MENTORALM_PRIVATE_UPLOADS_ENABLED: 'false',
  };
  assert.equal(privateUploadsEnabled(disabled), false);
  assert.equal(fileSubmissionAllowed('TEXT', disabled), true);
  assert.equal(fileSubmissionAllowed('FILE', disabled), false);
  assert.equal(fileSubmissionAllowed('TEXT_AND_FILE', disabled), false);
});

test('Production upload configuration cannot enable private file operations', () => {
  const enabled = {
    MENTORALM_ENV: 'production',
    NODE_ENV: 'production',
    MENTORALM_PRIVATE_UPLOADS_ENABLED: 'true',
  };
  assert.equal(privateUploadsEnabled(enabled), false);
  assert.equal(fileSubmissionAllowed('TEXT', enabled), true);
  assert.equal(fileSubmissionAllowed('FILE', enabled), false);
  assert.equal(fileSubmissionAllowed('TEXT_AND_FILE', enabled), false);
  assert.equal(
    privateUploadsEnabled({
      MENTORALM_ENV: 'staging',
      MENTORALM_PRIVATE_UPLOADS_ENABLED: 'true',
    }),
    false,
  );
});

test('real school onboarding stays closed in Production and staging', () => {
  assert.equal(
    schoolRegistrationEnabled({
      MENTORALM_ENV: 'production',
      MENTORALM_SCHOOL_REGISTRATION_ENABLED: 'true',
    }),
    false,
  );
  assert.equal(
    schoolRegistrationEnabled({
      MENTORALM_ENV: 'staging',
      MENTORALM_SCHOOL_REGISTRATION_ENABLED: 'true',
    }),
    false,
  );
  assert.equal(schoolRegistrationEnabled({ MENTORALM_ENV: 'local' }), true);
  assert.equal(
    schoolRegistrationAdminMutationAllowed(
      ['course', 'batch', 'invitations'],
      {},
      false,
    ),
    false,
  );
  assert.equal(
    schoolRegistrationAdminMutationAllowed(
      ['course', 'batch', 'sponsors'],
      {},
      false,
    ),
    false,
  );
  assert.equal(
    schoolRegistrationAdminMutationAllowed(
      ['course', 'batch', 'applications', 'application'],
      { action: 'APPROVE' },
      false,
    ),
    false,
  );
  assert.equal(
    schoolRegistrationAdminMutationAllowed(
      ['course', 'batch', 'applications', 'application'],
      { action: 'VERIFY_CONSENT' },
      false,
    ),
    false,
  );
  assert.equal(
    schoolRegistrationAdminMutationAllowed(
      ['course', 'batch', 'applications', 'application'],
      { action: 'REJECT' },
      false,
    ),
    true,
  );
});
