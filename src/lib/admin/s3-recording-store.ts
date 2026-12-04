import 'server-only';
import type { Readable } from 'node:stream';
import { StudentError } from '../student/errors';
import {
  validatePrivateContent,
  validatedVideoStream,
} from '../storage/private-files';
import {
  configuredPrivateObjectStorage,
  maxPrivateVideoBytes,
  privateObjectFileResponse,
  type PrivateObjectStorage,
} from '../storage/object-storage';
import type { RecordingStore } from './recordings';

const revisionPattern = /^[0-9a-f-]{36}$/i;
const assetPattern = /^objects\/recording-([0-9a-f-]{36})\.(mp4|webm)$/i;
const maxBytes = maxPrivateVideoBytes;
const maxBufferedBytes = 50 * 1024 * 1024;

/** Private S3-compatible recording adapter. assetRef stores only an opaque object key. */
export class S3PrivateRecordingStore implements RecordingStore {
  readonly name = 's3-private-v1';

  constructor(private readonly storage: PrivateObjectStorage) {
    if (storage.name !== this.name) throw new StudentError('UNAVAILABLE');
  }

  async begin(revision: string) {
    if (!revisionPattern.test(revision))
      throw new StudentError('INVALID_INPUT');
    return { assetRef: `objects/recording-${revision}.pending` };
  }

  async upload(revision: string, assetRef: string, file: File) {
    if (
      !revisionPattern.test(revision) ||
      assetRef !== `objects/recording-${revision}.pending` ||
      !['video/mp4', 'video/webm'].includes(file.type) ||
      file.size <= 0 ||
      file.size > maxBufferedBytes ||
      file.name.length > 120 ||
      /[\\/]/.test(file.name) ||
      [...file.name].some((char) => char.charCodeAt(0) < 32)
    )
      throw new StudentError('INVALID_INPUT');
    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.length !== file.size) throw new StudentError('INVALID_INPUT');
    try {
      validatePrivateContent(bytes, file.type);
    } catch {
      throw new StudentError('INVALID_INPUT');
    }
    const extension = file.type === 'video/mp4' ? 'mp4' : 'webm';
    const key = `objects/recording-${revision}.${extension}`;
    await this.storage.put(key, bytes, file.type, { revision });
    return {
      assetRef: key,
      fileName: file.name.replace(/[^a-zA-Z0-9._-]/g, '_'),
      mimeType: file.type,
      bytes: BigInt(bytes.length),
    };
  }

  async uploadStream(
    revision: string,
    assetRef: string,
    stream: Readable,
    size: number,
    fileName: string,
    mimeType: string,
    signal?: AbortSignal,
  ) {
    if (
      !revisionPattern.test(revision) ||
      assetRef !== `objects/recording-${revision}.pending` ||
      !['video/mp4', 'video/webm'].includes(mimeType) ||
      !Number.isSafeInteger(size) ||
      size <= 0 ||
      size > maxBytes ||
      !fileName ||
      fileName.length > 120 ||
      /[\\/]/.test(fileName) ||
      [...fileName].some((char) => char.charCodeAt(0) < 32)
    )
      throw new StudentError('INVALID_INPUT');
    if (!this.storage.putStream) throw new StudentError('UNAVAILABLE');
    const extension = mimeType === 'video/mp4' ? 'mp4' : 'webm';
    const key = `objects/recording-${revision}.${extension}`;
    await this.storage.putStream(
      key,
      validatedVideoStream(stream, size, mimeType, maxBytes),
      size,
      mimeType,
      { revision },
      signal,
    );
    return {
      assetRef: key,
      fileName: fileName.replace(/[^a-zA-Z0-9._-]/g, '_'),
      mimeType,
      bytes: BigInt(size),
    };
  }

  async inspect(revision: string, assetRef: string | null) {
    if (!revisionPattern.test(revision))
      throw new StudentError('INVALID_INPUT');
    const supplied = assetRef ? assetPattern.exec(assetRef) : null;
    if (supplied && supplied[1] !== revision)
      throw new StudentError('NOT_FOUND');
    const candidates = supplied
      ? [assetRef!]
      : [
          `objects/recording-${revision}.mp4`,
          `objects/recording-${revision}.webm`,
        ];
    for (const key of candidates) {
      const match = assetPattern.exec(key);
      if (!match || match[1] !== revision) continue;
      try {
        const head = await this.storage.head(key);
        if (
          !Number.isSafeInteger(head.ContentLength) ||
          !head.ContentLength ||
          head.ContentLength < 0 ||
          head.ContentLength > maxBytes ||
          head.Metadata?.revision !== revision
        )
          throw new StudentError('UNAVAILABLE');
        const prefix = await this.storage.get(key, 'bytes=0-15');
        if (!prefix.Body) throw new StudentError('UNAVAILABLE');
        const header = Buffer.alloc(16);
        let offset = 0;
        for await (const chunk of prefix.Body) {
          const bytes = Buffer.from(chunk);
          const take = Math.min(bytes.length, 16 - offset);
          bytes.copy(header, offset, 0, take);
          offset += take;
          if (offset >= 16) break;
        }
        prefix.Body.destroy();
        const mimeType = match[2] === 'mp4' ? 'video/mp4' : 'video/webm';
        validatePrivateContent(header, mimeType);
        return {
          ready: true,
          assetRef: key,
          fileName: `recording.${match[2]}`,
          mimeType,
          bytes: BigInt(head.ContentLength),
        };
      } catch (error) {
        if (error instanceof StudentError && error.code === 'NOT_FOUND')
          continue;
        throw new StudentError('UNAVAILABLE');
      }
    }
    return {
      ready: false,
      failed: true,
      assetRef: assetRef || `objects/recording-${revision}.pending`,
    };
  }

  async remove(revision: string, assetRef: string | null) {
    if (!revisionPattern.test(revision))
      throw new StudentError('INVALID_INPUT');
    if (assetRef) {
      const match = assetPattern.exec(assetRef);
      if (match && match[1] !== revision) throw new StudentError('NOT_FOUND');
      if (assetRef !== `objects/recording-${revision}.pending` && !match)
        throw new StudentError('NOT_FOUND');
    }
    await Promise.all([
      this.storage.remove(`objects/recording-${revision}.pending`),
      this.storage.remove(`objects/recording-${revision}.mp4`),
      this.storage.remove(`objects/recording-${revision}.webm`),
    ]);
  }

  async deliver(assetRef: string, request: Request) {
    const match = assetPattern.exec(assetRef);
    if (!match) throw new StudentError('NOT_FOUND');
    return privateObjectFileResponse(
      request,
      {
        storageKey: assetRef,
        mimeType: match[2] === 'mp4' ? 'video/mp4' : 'video/webm',
        fileName: `recording.${match[2]}`,
        downloadAllowed: false,
      },
      this.storage,
    );
  }
}

let recordingStore: S3PrivateRecordingStore | undefined;

export function configuredS3RecordingStore(): S3PrivateRecordingStore | null {
  if (process.env.PRIVATE_STORAGE_PROVIDER !== 's3-compatible') return null;
  if (!recordingStore) {
    const storage = configuredPrivateObjectStorage();
    if (!storage) throw new StudentError('UNAVAILABLE');
    recordingStore = new S3PrivateRecordingStore(storage);
  }
  return recordingStore;
}

export function resetS3RecordingStoreForTests() {
  recordingStore = undefined;
}
