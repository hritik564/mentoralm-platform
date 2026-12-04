import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { LocalPrivateRecordingStore } from '../src/lib/admin/local-recording-store';

function mp4() {
  const bytes = Buffer.alloc(32);
  bytes.writeUInt32BE(24, 0);
  bytes.write('ftyp', 4);
  bytes.write('isom', 8);
  return bytes;
}

test('Development recording store keeps verified assets private and supports authorized byte ranges', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mentoralm-recording-')),
    revision = randomUUID(),
    store = new LocalPrivateRecordingStore(root);
  try {
    const file = new File([mp4()], 'class recording.mp4', {
        type: 'video/mp4',
      }),
      pending = await store.begin(revision),
      saved = await store.upload(revision, pending.assetRef, file),
      inspected = await store.inspect(revision, saved.assetRef);
    assert.equal(inspected.ready, true);
    assert.equal(inspected.assetRef, saved.assetRef);
    assert.equal(saved.fileName, 'class_recording.mp4');
    assert.equal((await stat(join(root, saved.assetRef))).mode & 0o777, 0o600);

    const response = await store.deliver(
      saved.assetRef,
      new Request('http://localhost/private-recording', {
        headers: { Range: 'bytes=4-11' },
      }),
    );
    assert.equal(response.status, 206);
    assert.equal(response.headers.get('Content-Range'), 'bytes 4-11/32');
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal((await response.arrayBuffer()).byteLength, 8);

    await store.remove(revision, saved.assetRef);
    assert.equal((await store.inspect(revision, null)).ready, false);
    await assert.rejects(readFile(join(root, saved.assetRef)));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Development recording store rejects spoofed MIME, over-limit video and path-like names', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mentoralm-recording-')),
    revision = randomUUID(),
    store = new LocalPrivateRecordingStore(root),
    pending = await store.begin(revision);
  try {
    await assert.rejects(
      store.upload(
        revision,
        pending.assetRef,
        new File(['not an mp4'], 'fake.mp4', { type: 'video/mp4' }),
      ),
    );
    await assert.rejects(
      store.upload(
        revision,
        pending.assetRef,
        new File([Buffer.alloc(50 * 1024 * 1024 + 1)], 'large.mp4', {
          type: 'video/mp4',
        }),
      ),
    );
    await assert.rejects(
      store.upload(
        revision,
        pending.assetRef,
        new File([mp4()], '../outside.mp4', { type: 'video/mp4' }),
      ),
    );
    await assert.rejects(
      store.deliver('../outside.mp4', new Request('http://localhost/')),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
