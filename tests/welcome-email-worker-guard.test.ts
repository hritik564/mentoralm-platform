import test from 'node:test';
import assert from 'node:assert/strict';
import { assertDevelopmentWelcomeWorkerReady } from '../scripts/development/welcome-email-worker-guard';

const validEnvironment = {
  MENTORALM_ENV: 'local',
  NODE_ENV: 'development',
  CLERK_SECRET_KEY: 'sk_test_synthetic',
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_synthetic',
  DATABASE_URL:
    'postgresql://mentoralm_dev_app:synthetic@127.0.0.1:5432/mentoralm_dev?schema=public',
  RESEND_API_KEY: 'synthetic-development-key',
  RESEND_WELCOME_TEMPLATE_ID: 'template_development',
} as const;

test('Development worker requires local Test Clerk, local Development DB, and explicit intent', () => {
  assert.doesNotThrow(() =>
    assertDevelopmentWelcomeWorkerReady(validEnvironment, [
      '--confirm-development',
    ]),
  );
});

test('Development worker refuses Production mode or non-loopback database targets', () => {
  assert.throws(() =>
    assertDevelopmentWelcomeWorkerReady(
      { ...validEnvironment, MENTORALM_ENV: 'production' },
      ['--confirm-development'],
    ),
  );
  assert.throws(() =>
    assertDevelopmentWelcomeWorkerReady(
      {
        ...validEnvironment,
        DATABASE_URL:
          'postgresql://mentoralm_runtime:synthetic@db.example/mentoralm',
      },
      ['--confirm-development'],
    ),
  );
});

test('Development worker refuses missing confirmation or Resend configuration', () => {
  assert.throws(() =>
    assertDevelopmentWelcomeWorkerReady(validEnvironment, []),
  );
  assert.throws(() =>
    assertDevelopmentWelcomeWorkerReady(
      { ...validEnvironment, RESEND_API_KEY: undefined },
      ['--confirm-development'],
    ),
  );
});
