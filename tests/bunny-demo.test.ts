import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { bunnyDemoConfig, signedBunnyDemoEmbed } from '../src/lib/lms/bunny-demo';

const values = {
  MENTORALM_ENV: 'staging',
  BUNNY_STREAM_DEMO_LIBRARY_ID: '838647',
  BUNNY_STREAM_DEMO_VIDEO_ID: '9ebb7225-7ec8-4b97-ad77-46e90ed1b7df',
  BUNNY_STREAM_DEMO_COURSE_ID: 'course-test',
  BUNNY_STREAM_DEMO_LESSON_ID: 'lesson-test',
  BUNNY_STREAM_EMBED_TOKEN_KEY: 'an-example-secret-for-tests-only',
};

test('demo remains disabled unless explicitly running in isolated Staging', () => {
  assert.equal(bunnyDemoConfig({ ...values, MENTORALM_ENV: 'production' }), null);
  assert.equal(bunnyDemoConfig({ ...values, MENTORALM_ENV: 'development' }), null);
  assert.equal(bunnyDemoConfig({ ...values, MENTORALM_ENV: undefined }), null);
});

test('invalid or missing demo configuration fails closed', () => {
  assert.equal(bunnyDemoConfig({ ...values, BUNNY_STREAM_EMBED_TOKEN_KEY: undefined }), null);
  assert.equal(bunnyDemoConfig({ ...values, BUNNY_STREAM_DEMO_VIDEO_ID: 'bad' }), null);
  assert.equal(bunnyDemoConfig({ ...values, BUNNY_STREAM_DEMO_COURSE_ID: '../x' }), null);
});

test('signing uses Bunny SHA256 embed token format and ten minute expiry', () => {
  const config = bunnyDemoConfig(values);
  assert.ok(config);
  const url = new URL(signedBunnyDemoEmbed(config, 1_700_000_000));
  assert.equal(url.origin, 'https://player.mediadelivery.net');
  assert.equal(url.pathname, '/embed/838647/9ebb7225-7ec8-4b97-ad77-46e90ed1b7df');
  assert.equal(url.searchParams.get('expires'), '1700000600');
  assert.equal(
    url.searchParams.get('token'),
    createHash('sha256')
      .update(config.signingKey + config.videoId + '1700000600')
      .digest('hex'),
  );
  assert.ok(!url.toString().includes(config.signingKey));
});

test('invalid signing clock is rejected', () => {
  const config = bunnyDemoConfig(values);
  assert.ok(config);
  assert.throws(() => signedBunnyDemoEmbed(config, Number.NaN));
});
