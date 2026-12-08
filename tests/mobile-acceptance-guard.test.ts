import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertMobileAcceptanceEnvironment,
  validateMobileAcceptanceUrl,
} from '../scripts/local-database/mobile-acceptance-guard';

test('mobile acceptance accepts only the dedicated loopback database and role', () => {
  assert.equal(
    validateMobileAcceptanceUrl(
      'postgresql://mentoralm_mobile_app:synthetic@127.0.0.1:5435/mentoralm_mobile_test?schema=public',
      'app',
    ).port,
    '5435',
  );
  assert.equal(
    validateMobileAcceptanceUrl(
      'postgresql://mentoralm_mobile_migrator:synthetic@127.0.0.1:5435/mentoralm_mobile_test?schema=public',
      'migrator',
    ).pathname,
    '/mentoralm_mobile_test',
  );
});

test('mobile acceptance rejects remote, Production-like and ambiguous database targets', () => {
  for (const url of [
    'postgresql://mentoralm_mobile_app:synthetic@example.com:5435/mentoralm_mobile_test?schema=public',
    'postgresql://mentoralm_mobile_app:synthetic@127.0.0.1:5432/mentoralm_mobile_test?schema=public',
    'postgresql://mentoralm_mobile_app:synthetic@127.0.0.1:5435/mentoralm_dev?schema=public',
    'postgresql://mentoralm_dev_app:synthetic@127.0.0.1:5435/mentoralm_mobile_test?schema=public',
    'postgresql://mentoralm_mobile_app:synthetic@127.0.0.1:5435/mentoralm_mobile_test?schema=public&sslmode=disable',
  ])
    assert.throws(() => validateMobileAcceptanceUrl(url, 'app'));
  assert.throws(() => validateMobileAcceptanceUrl(undefined, 'app'));
});

test('mobile acceptance requires explicit local Development and Clerk test mode', () => {
  const valid = {
    MENTORALM_ENV: 'local',
    NODE_ENV: 'development',
    ALLOW_MOBILE_LMS_TESTS: '1',
    CLERK_SECRET_KEY: 'sk_test_synthetic',
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_synthetic',
  };
  assert.doesNotThrow(() => assertMobileAcceptanceEnvironment(valid));
  for (const invalid of [
    { ...valid, MENTORALM_ENV: 'production' },
    { ...valid, NODE_ENV: 'production' },
    { ...valid, ALLOW_MOBILE_LMS_TESTS: '0' },
    { ...valid, REPLIT_DEPLOYMENT: '1' },
    { ...valid, CI: 'true' },
    { ...valid, CLERK_SECRET_KEY: 'sk_live_synthetic' },
    { ...valid, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_synthetic' },
  ])
    assert.throws(() => assertMobileAcceptanceEnvironment(invalid));
});
