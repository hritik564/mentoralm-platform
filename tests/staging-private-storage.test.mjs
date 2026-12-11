import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stagingPrivateStorageIsolated } from '../src/lib/production/config-runtime.mjs';

const valid = {
  MENTORALM_ENV: 'staging',
  PRIVATE_STORAGE_PROVIDER: 's3-compatible',
  PRIVATE_STORAGE_ENDPOINT:
    'https://br-quiet-sky-big831dg.storage.c-5.ap-southeast-1.aws.neon.tech',
  PRIVATE_STORAGE_REGION: 'ap-southeast-1',
  PRIVATE_STORAGE_BUCKET: 'mentoralm-stage-private-media',
  STAGING_STORAGE_HOST: 'br-quiet-sky-big831dg.storage.c-5.ap-southeast-1.aws.neon.tech',
  STAGING_STORAGE_BUCKET: 'mentoralm-stage-private-media',
  PRIVATE_STORAGE_ACCESS_KEY_ID: 'fixture-id-not-a-credential',
  PRIVATE_STORAGE_SECRET_ACCESS_KEY: 'fixture-secret-not-a-credential',
};

test('exact isolated staging bucket is allowed without invented Production storage', () => {
  assert.equal(stagingPrivateStorageIsolated(valid), true);
});

test('production and incomplete configurations fail closed', () => {
  assert.equal(stagingPrivateStorageIsolated({ ...valid, MENTORALM_ENV: 'production' }), false);
  assert.equal(stagingPrivateStorageIsolated({ ...valid, PRIVATE_STORAGE_SECRET_ACCESS_KEY: '' }), false);
  assert.equal(stagingPrivateStorageIsolated({ ...valid, STAGING_PRODUCTION_STORAGE_HOST: 'different.example.com' }), false);
  assert.equal(stagingPrivateStorageIsolated({ ...valid, STAGING_PRODUCTION_STORAGE_BUCKET: 'some-prod-bucket' }), false);
});

test('cannot redirect storage to Production or a different bucket', () => {
  for (const changes of [
    { PRIVATE_STORAGE_ENDPOINT: 'https://production.example.com' },
    { PRIVATE_STORAGE_ENDPOINT: 'http://br-quiet-sky-big831dg.storage.c-5.ap-southeast-1.aws.neon.tech' },
    { PRIVATE_STORAGE_ENDPOINT: valid.PRIVATE_STORAGE_ENDPOINT + '/other/' },
    { PRIVATE_STORAGE_ENDPOINT: valid.PRIVATE_STORAGE_ENDPOINT + '?x=1' },
    { PRIVATE_STORAGE_BUCKET: 'prod-media' },
    { STAGING_STORAGE_BUCKET: 'prod-media' },
    { STAGING_STORAGE_HOST: 'production.example.com' },
    { PRIVATE_STORAGE_REGION: 'us-east-1' },
    { PRIVATE_STORAGE_PROVIDER: 'local' },
  ]) {
    assert.equal(stagingPrivateStorageIsolated({ ...valid, ...changes }), false);
  }
});

test('present production host and bucket must be distinct and both configured', () => {
  assert.equal(stagingPrivateStorageIsolated({
    ...valid, STAGING_PRODUCTION_STORAGE_HOST: 'prod.example.com',
    STAGING_PRODUCTION_STORAGE_BUCKET: 'production-media',
  }), true);
  assert.equal(stagingPrivateStorageIsolated({
    ...valid, STAGING_PRODUCTION_STORAGE_HOST: valid.STAGING_STORAGE_HOST,
    STAGING_PRODUCTION_STORAGE_BUCKET: 'production-media',
  }), false);
  assert.equal(stagingPrivateStorageIsolated({
    ...valid, STAGING_PRODUCTION_STORAGE_HOST: 'prod.example.com',
    STAGING_PRODUCTION_STORAGE_BUCKET: valid.STAGING_STORAGE_BUCKET,
  }), false);
});
