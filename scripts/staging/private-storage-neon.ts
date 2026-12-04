import { readFile, stat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { StudentError } from '../../src/lib/student/errors';

const credentialsFile = '.local/staging/private-storage.env';
const approvedHost =
  'br-quiet-sky-big831dg.storage.c-5.ap-southeast-1.aws.neon.tech';
const approvedBucket = 'mentoralm-stage-private-media';
const approvedRegion = 'ap-southeast-1';
const allowedKeys = new Set([
  'PRIVATE_STORAGE_PROVIDER',
  'PRIVATE_STORAGE_ENDPOINT',
  'PRIVATE_STORAGE_REGION',
  'PRIVATE_STORAGE_BUCKET',
  'PRIVATE_STORAGE_ACCESS_KEY_ID',
  'PRIVATE_STORAGE_SECRET_ACCESS_KEY',
]);

function parseEnvironment(contents: string) {
  const values = new Map<string, string>();
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(trimmed);
    if (!match || !allowedKeys.has(match[1]) || values.has(match[1]))
      throw new Error('invalid local staging storage configuration');
    values.set(match[1], match[2]);
  }
  return values;
}

async function main() {
  const file = await stat(credentialsFile);
  if ((file.mode & 0o077) !== 0)
    throw new Error('local credential file permissions are too broad');
  const values = parseEnvironment(await readFile(credentialsFile, 'utf8'));
  const endpoint = new URL(values.get('PRIVATE_STORAGE_ENDPOINT') || '');
  if (
    values.get('PRIVATE_STORAGE_PROVIDER') !== 's3-compatible' ||
    endpoint.protocol !== 'https:' ||
    endpoint.hostname !== approvedHost ||
    endpoint.pathname !== '/' ||
    values.get('PRIVATE_STORAGE_REGION') !== approvedRegion ||
    values.get('PRIVATE_STORAGE_BUCKET') !== approvedBucket ||
    !values.get('PRIVATE_STORAGE_ACCESS_KEY_ID') ||
    !values.get('PRIVATE_STORAGE_SECRET_ACCESS_KEY')
  )
    throw new Error('local file does not match the approved staging target');

  Object.assign(process.env, Object.fromEntries(values));
  const { configuredPrivateObjectStorage, privateObjectFileResponse } =
    await import('../../src/lib/storage/object-storage');
  const store = configuredPrivateObjectStorage();
  if (!store || !(await store.probe()))
    throw new Error('staging storage probe failed');

  const id = randomUUID().replaceAll('-', '');
  const pdfKey = `objects/staging-smoke-${id}.pdf`;
  const videoKey = `objects/staging-smoke-${id}.mp4`;
  const pdf = Buffer.from('%PDF-1.7\n% synthetic private staging test\n');
  const videoHeader = Buffer.from([
    0, 0, 0, 24, 102, 116, 121, 112, 0, 0, 0, 0, 0, 0, 0, 0,
  ]);
  const videoSize = 17 * 1024 * 1024;
  const { validatedVideoStream } =
    await import('../../src/lib/storage/private-files');
  let operationFailed = false;
  try {
    await store.put(pdfKey, pdf, 'application/pdf', { smoke: id });
    const pdfHead = await store.head(pdfKey);
    if (
      pdfHead.ContentLength !== pdf.length ||
      pdfHead.ContentType !== 'application/pdf' ||
      pdfHead.Metadata?.smoke !== id
    )
      throw new Error('PDF metadata check failed');
    const pdfResult = await store.get(pdfKey);
    if (
      !pdfResult.Body ||
      !Buffer.from(await readStream(pdfResult.Body)).equals(pdf)
    )
      throw new Error('PDF content check failed');

    async function* syntheticVideo() {
      yield videoHeader;
      let remaining = videoSize - videoHeader.length;
      while (remaining > 0) {
        const part = Buffer.alloc(Math.min(1024 * 1024, remaining), 0x41);
        remaining -= part.length;
        yield part;
      }
    }
    if (!store.putStream)
      throw new Error('streaming storage adapter unavailable');
    await store.putStream(
      videoKey,
      validatedVideoStream(
        Readable.from(syntheticVideo()),
        videoSize,
        'video/mp4',
        videoSize,
      ),
      videoSize,
      'video/mp4',
      { smoke: id },
    );
    const videoHead = await store.head(videoKey);
    if (
      videoHead.ContentLength !== videoSize ||
      videoHead.Metadata?.smoke !== id
    )
      throw new Error('video metadata check failed');
    const range = await privateObjectFileResponse(
      new Request('https://staging.invalid/private-recording', {
        headers: { range: 'bytes=4-11' },
      }),
      {
        storageKey: videoKey,
        mimeType: 'video/mp4',
        fileName: 'synthetic-recording.mp4',
        downloadAllowed: false,
      },
      store,
    );
    if (
      range.status !== 206 ||
      Buffer.from(await range.arrayBuffer()).compare(
        videoHeader.subarray(4, 12),
      ) !== 0
    )
      throw new Error('video range check failed');

    const anonymous = await fetch(
      `${endpoint.origin}/${approvedBucket}/${pdfKey}`,
      { redirect: 'manual' },
    );
    if (![403, 404].includes(anonymous.status))
      throw new Error('anonymous private-object check failed');
  } catch {
    operationFailed = true;
  }
  const removals = await Promise.allSettled([
    store.remove(pdfKey),
    store.remove(videoKey),
  ]);
  if (removals.some((result) => result.status === 'rejected'))
    throw new Error('private smoke object cleanup failed');
  for (const key of [pdfKey, videoKey]) {
    let missing = false;
    try {
      await store.head(key);
    } catch (error) {
      if (error instanceof StudentError && error.code === 'NOT_FOUND')
        missing = true;
      else
        throw new Error('private smoke object deletion could not be verified', {
          cause: error,
        });
    }
    if (!missing)
      throw new Error('private smoke object remained after deletion');
  }
  if (operationFailed)
    throw new Error('provider storage smoke did not complete');
  console.log(
    JSON.stringify({
      result: 'NEON_PRIVATE_STORAGE_PASS',
      bucket: approvedBucket,
      pdf: 'upload/head/download verified',
      video:
        '17 MiB streaming/multipart upload and application byte range verified',
      anonymous: 'private object denied',
      credentials: 'not displayed',
    }),
  );
}

async function readStream(stream: NodeJS.ReadableStream) {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

main().catch(() => {
  console.error(
    JSON.stringify({
      result: 'NEON_PRIVATE_STORAGE_BLOCKED_OR_FAILED',
      details: 'configuration or provider operation failed; values withheld',
    }),
  );
  process.exitCode = 1;
});
