import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { S3Client } from '@aws-sdk/client-s3';
import { StudentError } from '../src/lib/student/errors';
import {
  privateObjectFileResponse,
  S3CompatiblePrivateObjectStorage,
  type PrivateObjectHead,
  type PrivateObjectStorage,
} from '../src/lib/storage/object-storage';
import { S3PrivateRecordingStore } from '../src/lib/admin/s3-recording-store';

class MemoryStorage implements PrivateObjectStorage {
  readonly name = 's3-private-v1';
  readonly objects = new Map<
    string,
    { body: Buffer; contentType: string; metadata: Record<string, string> }
  >();
  fail = '';
  aborted = false;

  async probe() {
    return this.fail !== 'probe';
  }

  async put(
    key: string,
    body: Buffer,
    contentType: string,
    metadata: Record<string, string> = {},
  ) {
    if (this.fail === 'put') throw new StudentError('UNAVAILABLE');
    this.objects.set(key, { body: Buffer.from(body), contentType, metadata });
  }

  async putStream(
    key: string,
    body: Readable,
    contentLength: number,
    contentType: string,
    metadata: Record<string, string> = {},
  ) {
    if (this.fail === 'put') throw new StudentError('UNAVAILABLE');
    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of body) {
      const bytes = Buffer.from(chunk);
      chunks.push(bytes);
      length += bytes.length;
    }
    if (length !== contentLength) throw new StudentError('INVALID_INPUT');
    this.objects.set(key, {
      body: Buffer.concat(chunks),
      contentType,
      metadata,
    });
  }

  async head(key: string): Promise<PrivateObjectHead> {
    if (this.fail === 'head') throw new StudentError('UNAVAILABLE');
    const object = this.objects.get(key);
    if (!object) throw new StudentError('NOT_FOUND');
    return {
      ContentLength: object.body.length,
      ContentType: object.contentType,
      Metadata: object.metadata,
    };
  }

  async get(key: string, range?: string, signal?: AbortSignal) {
    if (this.fail === 'get') throw new StudentError('UNAVAILABLE');
    const object = this.objects.get(key);
    if (!object) throw new StudentError('NOT_FOUND');
    const match = range && /^bytes=(\d+)-(\d+)$/.exec(range);
    const start = match ? Number(match[1]) : 0;
    const end = match
      ? Math.min(Number(match[2]), object.body.length - 1)
      : object.body.length - 1;
    const body = Readable.from([object.body.subarray(start, end + 1)]);
    signal?.addEventListener(
      'abort',
      () => {
        this.aborted = true;
        body.destroy();
      },
      { once: true },
    );
    return {
      Body: body,
      ContentLength: end - start + 1,
      ContentRange: match
        ? `bytes ${start}-${end}/${object.body.length}`
        : undefined,
      ContentType: object.contentType,
    };
  }

  async remove(key: string) {
    if (this.fail === 'remove') throw new StudentError('UNAVAILABLE');
    this.objects.delete(key);
  }
}

test('S3-compatible adapter sends private bounded uploads and rejects unsafe keys', async () => {
  const commands: { type: string; input: Record<string, unknown> }[] = [];
  const client = {
    async send(command: {
      constructor: { name: string };
      input: Record<string, unknown>;
    }) {
      commands.push({ type: command.constructor.name, input: command.input });
      return { ContentLength: 4, ContentType: 'application/pdf', Metadata: {} };
    },
  } as unknown as S3Client;
  const storage = new S3CompatiblePrivateObjectStorage(client, 'stage-private');
  await storage.put(
    'objects/academic-123.pdf',
    Buffer.from('%PDF'),
    'application/pdf',
  );
  await storage.head('objects/academic-123.pdf');
  await storage.get('objects/academic-123.pdf', 'bytes=0-2');
  await storage.remove('objects/academic-123.pdf');
  assert.deepEqual(
    commands.map((command) => command.type),
    [
      'PutObjectCommand',
      'HeadObjectCommand',
      'GetObjectCommand',
      'DeleteObjectCommand',
    ],
  );
  assert.equal(commands[0].input.CacheControl, 'private, no-store');
  assert.equal(commands[0].input.ACL, undefined);
  assert.equal(commands[2].input.Range, 'bytes=0-2');
  await assert.rejects(storage.head('../private.pdf'), StudentError);
  await assert.rejects(
    storage.put(
      'objects/too-large.pdf',
      Buffer.alloc(50 * 1024 * 1024 + 1),
      'application/pdf',
    ),
    StudentError,
  );
});

test('private object delivery enforces authorization input, range bounds and no-store headers', async () => {
  const store = new MemoryStorage();
  store.objects.set('objects/lesson.pdf', {
    body: Buffer.from('%PDF-1.7 synthetic document'),
    contentType: 'application/pdf',
    metadata: {},
  });
  const record = {
    storageKey: 'objects/lesson.pdf',
    mimeType: 'application/pdf',
    fileName: 'private lesson.pdf',
    downloadAllowed: false,
  };
  const response = await privateObjectFileResponse(
    new Request('https://stage.invalid/media', {
      headers: { Range: 'bytes=2-5' },
    }),
    record,
    store,
  );
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('Content-Range'), 'bytes 2-5/27');
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(Buffer.from(await response.arrayBuffer()).toString(), 'DF-1');
  const malformed = await privateObjectFileResponse(
    new Request('https://stage.invalid/media', {
      headers: { Range: 'bytes=wat' },
    }),
    record,
    store,
  );
  assert.equal(malformed.status, 416);
  await assert.rejects(
    privateObjectFileResponse(
      new Request('https://stage.invalid/media?download=1'),
      record,
      store,
    ),
    (error: unknown) =>
      error instanceof StudentError && error.code === 'FORBIDDEN',
  );
  store.fail = 'get';
  await assert.rejects(
    privateObjectFileResponse(
      new Request('https://stage.invalid/media'),
      record,
      store,
    ),
    (error: unknown) =>
      error instanceof StudentError && error.code === 'UNAVAILABLE',
  );
});

test('recording revisions stay private, support range playback and remove all revision objects', async () => {
  const storage = new MemoryStorage();
  const store = new S3PrivateRecordingStore(storage);
  const revision = '12345678-1234-4234-9234-123456789abc';
  const pending = await store.begin(revision);
  assert.equal(pending.assetRef, `objects/recording-${revision}.pending`);
  const mp4 = Buffer.from([
    0, 0, 0, 24, 102, 116, 121, 112, 0, 0, 0, 0, 0, 0, 0, 0,
  ]);
  const saved = await store.upload(
    revision,
    pending.assetRef,
    new File([mp4], 'class.mp4', { type: 'video/mp4' }),
  );
  assert.match(saved.assetRef, /^objects\/recording-/);
  assert.doesNotMatch(saved.assetRef, /^https?:/);
  const inspected = await store.inspect(revision, saved.assetRef);
  assert.equal(inspected.ready, true);
  const response = await store.deliver(
    saved.assetRef,
    new Request('https://stage.invalid/recording', {
      headers: { Range: 'bytes=0-7' },
    }),
  );
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('Accept-Ranges'), 'bytes');
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.equal((await response.arrayBuffer()).byteLength, 8);
  await store.remove(revision, saved.assetRef);
  assert.equal(storage.objects.size, 0);
});

test('recording stream uploads validate signatures and exact byte counts without a File buffer', async () => {
  const storage = new MemoryStorage();
  const store = new S3PrivateRecordingStore(storage);
  const revision = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const pending = await store.begin(revision);
  const mp4 = Buffer.from([
    0, 0, 0, 24, 102, 116, 121, 112, 0, 0, 0, 0, 0, 0, 0, 0,
  ]);
  const saved = await store.uploadStream(
    revision,
    pending.assetRef,
    Readable.from([mp4.subarray(0, 2), mp4.subarray(2, 7), mp4.subarray(7)]),
    mp4.length,
    'class.mp4',
    'video/mp4',
  );
  assert.equal(saved.bytes, BigInt(mp4.length));
  assert.deepEqual(storage.objects.get(saved.assetRef)?.body, mp4);

  const otherRevision = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const otherPending = await store.begin(otherRevision);
  await assert.rejects(
    store.uploadStream(
      otherRevision,
      otherPending.assetRef,
      Readable.from([Buffer.from('not a video payload')]),
      19,
      'bad.mp4',
      'video/mp4',
    ),
    (error: unknown) =>
      error instanceof StudentError && error.code === 'INVALID_INPUT',
  );
  const shortRevision = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const shortPending = await store.begin(shortRevision);
  await assert.rejects(
    store.uploadStream(
      shortRevision,
      shortPending.assetRef,
      Readable.from([mp4.subarray(0, 8)]),
      mp4.length,
      'short.mp4',
      'video/mp4',
    ),
    (error: unknown) =>
      error instanceof StudentError && error.code === 'INVALID_INPUT',
  );
  assert.equal(storage.objects.size, 1);
});

test('storage outage fails closed and rejected uploads do not create an object', async () => {
  const storage = new MemoryStorage();
  const store = new S3PrivateRecordingStore(storage);
  const revision = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const pending = await store.begin(revision);
  storage.fail = 'put';
  const bytes = Buffer.from([
    0, 0, 0, 24, 102, 116, 121, 112, 0, 0, 0, 0, 0, 0, 0, 0,
  ]);
  await assert.rejects(
    store.upload(
      revision,
      pending.assetRef,
      new File([bytes], 'bad.mp4', { type: 'video/mp4' }),
    ),
    (error: unknown) =>
      error instanceof StudentError && error.code === 'UNAVAILABLE',
  );
  assert.equal(storage.objects.size, 0);
  await assert.rejects(
    store.deliver(
      'https://public.invalid/video.mp4',
      new Request('https://stage.invalid'),
    ),
    StudentError,
  );
});
