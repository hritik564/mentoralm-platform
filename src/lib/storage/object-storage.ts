import 'server-only';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { Readable } from 'node:stream';
import { StudentError } from '../student/errors';

export const privateObjectStoreName = 's3-private-v1';
export const maxPrivateVideoBytes = 2 * 1024 ** 3;
const objectKey = /^[a-z0-9][a-z0-9/_-]{0,180}\.[a-z0-9]{1,8}$/;
const bucketName = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;

export type PrivateObjectHead = {
  ContentLength?: number;
  ContentType?: string;
  Metadata?: Record<string, string>;
};

export interface PrivateObjectStorage {
  readonly name: string;
  probe(): Promise<boolean>;
  put(
    key: string,
    body: Buffer,
    contentType: string,
    metadata?: Record<string, string>,
  ): Promise<void>;
  putStream?(
    key: string,
    body: Readable,
    contentLength: number,
    contentType: string,
    metadata?: Record<string, string>,
    signal?: AbortSignal,
  ): Promise<void>;
  head(key: string): Promise<PrivateObjectHead>;
  get(
    key: string,
    range?: string,
    signal?: AbortSignal,
  ): Promise<{
    Body?: Readable;
    ContentLength?: number;
    ContentRange?: string;
    ContentType?: string;
  }>;
  remove(key: string): Promise<void>;
}

export class S3CompatiblePrivateObjectStorage implements PrivateObjectStorage {
  readonly name = privateObjectStoreName;

  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
  ) {
    if (!bucketName.test(bucket)) throw new StudentError('UNAVAILABLE');
  }

  private assertKey(key: string) {
    if (
      !objectKey.test(key) ||
      key.includes('..') ||
      key.startsWith('/') ||
      key.endsWith('/')
    )
      throw new StudentError('NOT_FOUND');
  }

  async probe() {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      return true;
    } catch {
      return false;
    }
  }

  async put(
    key: string,
    body: Buffer,
    contentType: string,
    metadata: Record<string, string> = {},
  ) {
    this.assertKey(key);
    if (
      body.length <= 0 ||
      body.length > 50 * 1024 * 1024 ||
      !/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(contentType) ||
      Object.keys(metadata).length > 8 ||
      Object.entries(metadata).some(
        ([name, value]) =>
          !/^[a-z0-9-]{1,40}$/i.test(name) ||
          typeof value !== 'string' ||
          value.length > 120,
      )
    )
      throw new StudentError('INVALID_INPUT');
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: body,
          ContentLength: body.length,
          ContentType: contentType,
          CacheControl: 'private, no-store',
          Metadata: metadata,
        }),
      );
    } catch {
      throw new StudentError('UNAVAILABLE');
    }
  }

  async putStream(
    key: string,
    body: Readable,
    contentLength: number,
    contentType: string,
    metadata: Record<string, string> = {},
    signal?: AbortSignal,
  ) {
    this.assertKey(key);
    if (
      !Number.isSafeInteger(contentLength) ||
      contentLength <= 0 ||
      contentLength > maxPrivateVideoBytes ||
      !contentType.startsWith('video/') ||
      !/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(contentType) ||
      Object.keys(metadata).length > 8 ||
      Object.entries(metadata).some(
        ([name, value]) =>
          !/^[a-z0-9-]{1,40}$/i.test(name) ||
          typeof value !== 'string' ||
          value.length > 120,
      )
    )
      throw new StudentError('INVALID_INPUT');
    if (signal?.aborted) throw new StudentError('INVALID_INPUT');

    const upload = new Upload({
      client: this.client,
      params: {
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentLength: contentLength,
        ContentType: contentType,
        CacheControl: 'private, no-store',
        Metadata: metadata,
      },
      queueSize: 2,
      partSize: 16 * 1024 * 1024,
      leavePartsOnError: false,
    });
    const abort = () => void upload.abort();
    signal?.addEventListener('abort', abort, { once: true });
    try {
      await upload.done();
    } catch (error) {
      if (error instanceof StudentError) throw error;
      throw new StudentError(signal?.aborted ? 'INVALID_INPUT' : 'UNAVAILABLE');
    } finally {
      signal?.removeEventListener('abort', abort);
    }
  }

  async head(key: string) {
    this.assertKey(key);
    try {
      const result = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      return {
        ContentLength: result.ContentLength,
        ContentType: result.ContentType,
        Metadata: result.Metadata,
      };
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        '$metadata' in error &&
        (error as { $metadata?: { httpStatusCode?: number } }).$metadata
          ?.httpStatusCode === 404
      )
        throw new StudentError('NOT_FOUND');
      throw new StudentError('UNAVAILABLE');
    }
  }

  async get(key: string, range?: string, signal?: AbortSignal) {
    this.assertKey(key);
    try {
      const result = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
          ...(range ? { Range: range } : {}),
        }),
        { abortSignal: signal },
      );
      return {
        Body: result.Body as Readable | undefined,
        ContentLength: result.ContentLength,
        ContentRange: result.ContentRange,
        ContentType: result.ContentType,
      };
    } catch {
      throw new StudentError('UNAVAILABLE');
    }
  }

  async remove(key: string) {
    this.assertKey(key);
    try {
      await this.client.send(
        new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
      );
    } catch {
      throw new StudentError('UNAVAILABLE');
    }
  }
}

let configured: PrivateObjectStorage | null | undefined;

export function configuredPrivateObjectStorage(): PrivateObjectStorage | null {
  if (configured !== undefined) return configured;
  const env = process.env;
  const values = [
    env.PRIVATE_STORAGE_PROVIDER,
    env.PRIVATE_STORAGE_ENDPOINT,
    env.PRIVATE_STORAGE_REGION,
    env.PRIVATE_STORAGE_BUCKET,
    env.PRIVATE_STORAGE_ACCESS_KEY_ID,
    env.PRIVATE_STORAGE_SECRET_ACCESS_KEY,
  ];
  if (values.every((value) => !value)) return (configured = null);
  if (
    env.PRIVATE_STORAGE_PROVIDER !== 's3-compatible' ||
    values.some((value) => !value)
  )
    throw new StudentError('UNAVAILABLE');
  try {
    const endpoint = new URL(env.PRIVATE_STORAGE_ENDPOINT!);
    if (
      endpoint.protocol !== 'https:' ||
      endpoint.username ||
      endpoint.password ||
      endpoint.search ||
      endpoint.hash ||
      endpoint.pathname !== '/' ||
      !env.PRIVATE_STORAGE_REGION!.match(/^[a-z0-9-]{2,32}$/i) ||
      !bucketName.test(env.PRIVATE_STORAGE_BUCKET!) ||
      env.PRIVATE_STORAGE_ACCESS_KEY_ID!.length > 256 ||
      env.PRIVATE_STORAGE_SECRET_ACCESS_KEY!.length > 512
    )
      throw Error();
    configured = new S3CompatiblePrivateObjectStorage(
      new S3Client({
        endpoint: endpoint.origin,
        region: env.PRIVATE_STORAGE_REGION,
        forcePathStyle: true,
        credentials: {
          accessKeyId: env.PRIVATE_STORAGE_ACCESS_KEY_ID!,
          secretAccessKey: env.PRIVATE_STORAGE_SECRET_ACCESS_KEY!,
        },
      }),
      env.PRIVATE_STORAGE_BUCKET!,
    );
    return configured;
  } catch {
    throw new StudentError('UNAVAILABLE');
  }
}

export function privateObjectStorageAvailable() {
  return configuredPrivateObjectStorage() !== null;
}

/** Test-only reset hook; production configuration is immutable for process lifetime. */
export function resetPrivateObjectStorageForTests() {
  configured = undefined;
}

export async function readPrivateObject(
  key: string,
  maxBytes: number,
  store = configuredPrivateObjectStorage(),
) {
  if (!store) throw new StudentError('UNAVAILABLE');
  const head = await store.head(key);
  const size = head.ContentLength;
  if (!size || size < 0 || size > maxBytes)
    throw new StudentError('UNAVAILABLE');
  const object = await store.get(key);
  if (!object.Body) throw new StudentError('UNAVAILABLE');
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of object.Body) {
    const bytes = Buffer.from(chunk);
    total += bytes.length;
    if (total > maxBytes) {
      object.Body.destroy();
      throw new StudentError('UNAVAILABLE');
    }
    chunks.push(bytes);
  }
  if (total !== size) throw new StudentError('UNAVAILABLE');
  return Buffer.concat(chunks, total);
}

function commonPrivateHeaders(
  record: { mimeType: string; fileName: string },
  download: boolean,
) {
  const name =
    record.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) ||
    'resource';
  return {
    'Content-Type': record.mimeType,
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${name}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'",
    'Referrer-Policy': 'no-referrer',
  };
}

export async function privateObjectFileResponse(
  request: Request,
  record: {
    storageKey: string | null;
    mimeType: string;
    fileName: string;
    downloadAllowed: boolean;
  },
  store = configuredPrivateObjectStorage(),
) {
  if (!store || !record.storageKey) throw new StudentError('UNAVAILABLE');
  const download = new URL(request.url).searchParams.get('download') === '1';
  if (download && !record.downloadAllowed) throw new StudentError('FORBIDDEN');
  const head = await store.head(record.storageKey);
  const size = head.ContentLength;
  if (
    !Number.isSafeInteger(size) ||
    !size ||
    size < 0 ||
    size >
      (record.mimeType.startsWith('video/') ? 2 * 1024 ** 3 : 25 * 1024 ** 2) ||
    (head.ContentType && head.ContentType !== record.mimeType)
  )
    throw new StudentError('UNAVAILABLE');
  const rangeHeader = request.headers.get('range');
  let start = 0,
    end = size - 1;
  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
    if (!match || (!match[1] && !match[2]))
      return new Response(null, {
        status: 416,
        headers: {
          'Content-Range': `bytes */${size}`,
          'Cache-Control': 'private, no-store',
        },
      });
    if (!match[1]) start = Math.max(0, size - Number(match[2]));
    else {
      start = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    }
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start > end ||
      start >= size ||
      (!match[1] && Number(match[2]) === 0)
    )
      return new Response(null, {
        status: 416,
        headers: {
          'Content-Range': `bytes */${size}`,
          'Cache-Control': 'private, no-store',
        },
      });
  }
  const object = await store.get(
    record.storageKey,
    rangeHeader ? `bytes=${start}-${end}` : undefined,
    request.signal,
  );
  if (!object.Body) throw new StudentError('UNAVAILABLE');
  return new Response(
    Readable.toWeb(object.Body) as ReadableStream<Uint8Array>,
    {
      status: rangeHeader ? 206 : 200,
      headers: {
        ...commonPrivateHeaders(record, download),
        'Content-Length': String(rangeHeader ? end - start + 1 : size),
        'Accept-Ranges': 'bytes',
        ...(rangeHeader
          ? { 'Content-Range': `bytes ${start}-${end}/${size}` }
          : {}),
      },
    },
  );
}
