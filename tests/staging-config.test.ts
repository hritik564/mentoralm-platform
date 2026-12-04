import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEnvironment } from '../src/lib/production/config-runtime.mjs';
import { UpstashMutationLimiter } from '../src/lib/production/upstash';
import { readiness } from '../src/lib/production/readiness';

const stageKey = ['pk', '_', 'test', '_'].join('');
const stageSecret = ['sk', '_', 'test', '_'].join('');
const storage = {
  PRIVATE_STORAGE_PROVIDER: 's3-compatible',
  PRIVATE_STORAGE_ENDPOINT: 'https://stage-storage.neon.invalid',
  PRIVATE_STORAGE_REGION: 'ap-southeast-1',
  PRIVATE_STORAGE_BUCKET: 'mentoralm-stage-files',
  PRIVATE_STORAGE_ACCESS_KEY_ID: ['synthetic', 'stage', 'key'].join('-'),
  PRIVATE_STORAGE_SECRET_ACCESS_KEY: ['synthetic', 'stage', 'secret'].join('-'),
  STAGING_STORAGE_HOST: 'stage-storage.neon.invalid',
  STAGING_PRODUCTION_STORAGE_HOST: 'prod-storage.neon.invalid',
  STAGING_STORAGE_BUCKET: 'mentoralm-stage-files',
  STAGING_PRODUCTION_STORAGE_BUCKET: 'mentoralm-production-files',
};
const base = {
  MENTORALM_ENV: 'staging',
  NODE_ENV: 'production',
  STAGING_PUBLIC_ORIGIN: 'https://staging.mentoralm.com',
  STAGING_PUBLIC_HOST: 'staging.mentoralm.com',
  NEXT_PUBLIC_SITE_URL: 'https://staging.mentoralm.com',
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:
    stageKey + Buffer.from('stage.accounts.dev$').toString('base64'),
  CLERK_SECRET_KEY: stageSecret + 'SyntheticOnly',
  STAGING_PRODUCTION_CLERK_FRONTEND_API: 'clerk.mentoralm.com',
  DATABASE_URL:
    'postgresql://stage_user:stage_pass@ep-stage123.c-2.ap-southeast-1.aws.neon.tech/mentoralm_staging?sslmode=require&sslaccept=strict',
  STAGING_DATABASE_NAME: 'mentoralm_staging',
  STAGING_DATABASE_HOST: 'ep-stage123.c-2.ap-southeast-1.aws.neon.tech',
  STAGING_PRODUCTION_DATABASE_HOST:
    'ep-production.c-2.ap-southeast-1.aws.neon.tech',
  RATE_LIMIT_BACKEND: 'upstash',
  UPSTASH_REDIS_REST_URL: 'https://stage-redis.upstash.io',
  UPSTASH_REDIS_REST_TOKEN: 'synthetic-stage-token',
  STAGING_UPSTASH_REDIS_HOST: 'stage-redis.upstash.io',
  STAGING_PRODUCTION_UPSTASH_REDIS_HOST: 'prod-redis.upstash.io',
  STAGING_SYNTHETIC_DATA_ONLY: '1',
  STAGING_HTTPS_CONFIRMED: '1',
  ...storage,
};

test('staging requires separate Clerk, Neon, and Upstash identities', () => {
  assert.equal(validateEnvironment(base).mode, 'staging');
  assert.throws(() =>
    validateEnvironment({
      ...base,
      STAGING_DATABASE_HOST: base.STAGING_PRODUCTION_DATABASE_HOST,
      DATABASE_URL: base.DATABASE_URL.replace('ep-stage123', 'ep-production'),
    }),
  );
  assert.throws(() =>
    validateEnvironment({
      ...base,
      STAGING_UPSTASH_REDIS_HOST: base.STAGING_PRODUCTION_UPSTASH_REDIS_HOST,
      UPSTASH_REDIS_REST_URL: 'https://prod-redis.upstash.io',
    }),
  );
  assert.throws(() =>
    validateEnvironment({
      ...base,
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:
        ['pk', '_', 'live', '_'].join('') +
        Buffer.from('clerk.mentoralm.com$').toString('base64'),
    }),
  );
});

test('staging rejects Production, payment, local media, and test DB settings', () => {
  for (const override of [
    { PRODUCTION_DATABASE_NAME: 'mentoralm_prod' },
    { MIGRATION_DATABASE_URL: 'redacted' },
    { TEST_DATABASE_URL: 'redacted' },
    { ALLOW_DATABASE_TESTS: '1' },
    { RAZORPAY_KEY_ID: 'disabled' },
    { LMS_FILES_ROOT: '/tmp/private' },
    { PRODUCTION_HTTPS_CONFIRMED: '1' },
    { NEXT_PUBLIC_SITE_URL: 'http://staging.mentoralm.com' },
  ])
    assert.throws(() => validateEnvironment({ ...base, ...override }));
});

test('staging object storage requires a distinct private bucket and endpoint identity', () => {
  assert.equal(validateEnvironment(base).mode, 'staging');
  assert.throws(() =>
    validateEnvironment({
      ...base,
      PRIVATE_STORAGE_ENDPOINT: 'https://prod-storage.neon.invalid',
      STAGING_STORAGE_HOST: 'prod-storage.neon.invalid',
    }),
  );
  assert.throws(() =>
    validateEnvironment({
      ...base,
      PRIVATE_STORAGE_BUCKET: 'mentoralm-production-files',
      STAGING_STORAGE_BUCKET: 'mentoralm-production-files',
    }),
  );
  assert.throws(() =>
    validateEnvironment({
      ...base,
      PRIVATE_STORAGE_ENDPOINT: 'http://stage-storage.neon.invalid',
    }),
  );
  assert.throws(() =>
    validateEnvironment({ ...base, PRIVATE_STORAGE_ENDPOINT: '' }),
  );
});

test('staging distributed rate-limit keys have an isolated environment prefix', async () => {
  let requestBody: string | undefined;
  const limiter = new UpstashMutationLimiter(
    () => base,
    async (_input, init) => {
      requestBody = String(init?.body);
      return new Response(JSON.stringify({ result: [1, 60000] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  );
  await limiter.check('synthetic-user', 'academic');
  assert.match(requestBody || '', /mentoralm:staging:mutation:v1:/);
  assert.doesNotMatch(requestBody || '', /mentoralm:production:/);
});

test('staging readiness requires both shared rate limiting and private storage availability', async () => {
  assert.equal(
    await readiness(
      base,
      async () => true,
      async () => true,
      async () => false,
    ),
    false,
  );
  assert.equal(
    await readiness(
      base,
      async () => true,
      async () => false,
      async () => true,
    ),
    false,
  );
  assert.equal(
    await readiness(
      base,
      async () => true,
      async () => true,
      async () => true,
    ),
    true,
  );
});
