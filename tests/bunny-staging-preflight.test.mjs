import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConfigurationError, validateEnvironment } from '../src/lib/production/config-runtime.mjs';

// Entirely synthetic credentials; these tests make no provider/network requests.
const staging = {
  MENTORALM_ENV: 'staging',
  NODE_ENV: 'production',
  STAGING_PUBLIC_ORIGIN: 'https://staging.mentoralm.com/',
  STAGING_PUBLIC_HOST: 'staging.mentoralm.com',
  NEXT_PUBLIC_SITE_URL: 'https://staging.mentoralm.com/',
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:
    'pk_test_' + Buffer.from('staging-demo.accounts.dev$').toString('base64'),
  CLERK_SECRET_KEY: 'sk_test_fixture123456789',
  STAGING_PRODUCTION_CLERK_FRONTEND_API: 'clerk.mentoralm.com',
  DATABASE_URL:
    'postgresql://runtime:fixture@ep-royal-heart-biyzlh65.c-5.ap-southeast-1.aws.neon.tech/mentoralm_staging?sslmode=require&sslaccept=strict',
  STAGING_DATABASE_NAME: 'mentoralm_staging',
  STAGING_DATABASE_HOST: 'ep-royal-heart-biyzlh65.c-5.ap-southeast-1.aws.neon.tech',
  STAGING_PRODUCTION_DATABASE_HOST: 'ep-raspy-bonus-b38wpk9i.c-4.ap-southeast-1.aws.neon.tech',
  STAGING_SYNTHETIC_DATA_ONLY: '1',
  PRIVATE_STORAGE_PROVIDER: 's3-compatible',
  PRIVATE_STORAGE_ENDPOINT:
    'https://br-quiet-sky-big831dg.storage.c-5.ap-southeast-1.aws.neon.tech',
  PRIVATE_STORAGE_REGION: 'ap-southeast-1',
  PRIVATE_STORAGE_BUCKET: 'mentoralm-stage-private-media',
  PRIVATE_STORAGE_ACCESS_KEY_ID: 'fixture-staging-storage-id',
  PRIVATE_STORAGE_SECRET_ACCESS_KEY: 'fixture-staging-storage-secret',
  STAGING_STORAGE_HOST: 'br-quiet-sky-big831dg.storage.c-5.ap-southeast-1.aws.neon.tech',
  STAGING_STORAGE_BUCKET: 'mentoralm-stage-private-media',
  RATE_LIMIT_BACKEND: 'upstash',
  UPSTASH_REDIS_REST_URL: 'https://awaited-walleye-196592.upstash.io/',
  UPSTASH_REDIS_REST_TOKEN: 'fixture-staging-redis-token',
  STAGING_UPSTASH_REDIS_HOST: 'awaited-walleye-196592.upstash.io',
  STAGING_PRODUCTION_UPSTASH_REDIS_HOST: 'excited-slug-123934.upstash.io',
};

function reject(changes, expected) {
  assert.throws(
    () => validateEnvironment({ ...staging, ...changes }),
    (error) =>
      error instanceof ConfigurationError &&
      error.fields.some((field) => field.includes(expected)),
    'Staging validator must fail closed',
  );
}

test('synthetic complete Staging preflight passes without invented Production storage', () => {
  const result = validateEnvironment(staging);
  assert.equal(result.mode, 'staging');
});

test('staging cannot authenticate or connect to the Production systems', () => {
  reject({ DATABASE_URL: staging.DATABASE_URL.replace(staging.STAGING_DATABASE_HOST, staging.STAGING_PRODUCTION_DATABASE_HOST) }, 'isolated staging Neon database');
  reject({ STAGING_DATABASE_HOST: staging.STAGING_PRODUCTION_DATABASE_HOST }, 'isolated staging Neon database');
  reject({ UPSTASH_REDIS_REST_URL: 'https://excited-slug-123934.upstash.io/' }, 'isolated staging Upstash configuration');
  reject({ NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_' + Buffer.from('clerk.mentoralm.com$').toString('base64') }, 'staging Clerk Development identity');
  reject({ CLERK_SECRET_KEY: 'sk_live_fixture123456789' }, 'CLERK_SECRET_KEY');
});

test('bad runtime, missing isolation and wrong domain are denied', () => {
  reject({ NODE_ENV: 'development' }, 'staging NODE_ENV');
  reject({ STAGING_PUBLIC_ORIGIN: 'https://wrong.example/' }, 'STAGING_PUBLIC_ORIGIN');
  reject({ STAGING_SYNTHETIC_DATA_ONLY: '0' }, 'STAGING_SYNTHETIC_DATA_ONLY');
  reject({ RATE_LIMIT_BACKEND: 'process-local' }, 'RATE_LIMIT_BACKEND');
  reject({ STAGING_PRODUCTION_UPSTASH_REDIS_HOST: '' }, 'staging Upstash resource identities');
  reject({ UPSTASH_REDIS_REST_TOKEN: '' }, 'isolated staging Upstash configuration');
});

test('migration secrets and other forbidden Production settings are rejected', () => {
  reject({ STAGING_MIGRATION_DATABASE_URL: 'postgresql://fixture:secret@localhost/test' }, 'STAGING_MIGRATION_DATABASE_URL');
  reject({ PRODUCTION_DATABASE_NAME: 'mentoralm' }, 'Production database configuration forbidden');
  reject({ RAZORPAY_KEY_SECRET: 'fixture-secret' }, 'RAZORPAY_KEY_SECRET');
});

test('wrong or missing private storage identity still fails closed', () => {
  reject({ PRIVATE_STORAGE_BUCKET: 'another-bucket' }, 'isolated staging private object storage');
  reject({ PRIVATE_STORAGE_ACCESS_KEY_ID: '' }, 'isolated staging private object storage');
  reject({ PRIVATE_STORAGE_ENDPOINT: 'https://other.example.com/' }, 'isolated staging private object storage');
});
