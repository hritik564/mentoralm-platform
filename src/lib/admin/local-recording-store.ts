import 'server-only';
import { constants } from 'node:fs';
import { open, realpath, unlink } from 'node:fs/promises';
import { relative, resolve, join } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { StudentError } from '../student/errors';
import {
  privateFileResponse,
  validatePrivateContent,
  validatedVideoStream,
} from '../storage/private-files';
import { maxPrivateVideoBytes } from '../storage/object-storage';
import type { RecordingStore } from './recordings';

const maxBytes = maxPrivateVideoBytes;
const maxBufferedBytes = 50 * 1024 * 1024;
const fileNamePattern = /^recording-([0-9a-f-]{36})\.(mp4|webm)$/;

async function privateRoot(root: string) {
  let base: string;
  try {
    base = await realpath(root);
  } catch {
    throw new StudentError('UNAVAILABLE');
  }
  const relativeToPublic = relative(resolve(process.cwd(), 'public'), base);
  if (!relativeToPublic.startsWith('..') || relativeToPublic === '')
    throw new StudentError('UNAVAILABLE');
  return base;
}

/** Local, private, non-production adapter for development and isolated tests. */
export class LocalPrivateRecordingStore implements RecordingStore {
  readonly name = 'local-private-filesystem-v1';

  constructor(private readonly root: string) {}

  async begin(revision: string) {
    if (!/^[0-9a-f-]{36}$/i.test(revision))
      throw new StudentError('INVALID_INPUT');
    return { assetRef: `recording-${revision}.pending` };
  }

  async upload(revision: string, assetRef: string, file: File) {
    if (
      assetRef !== `recording-${revision}.pending` ||
      !/^[0-9a-f-]{36}$/i.test(revision) ||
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
    const ext = file.type === 'video/mp4' ? 'mp4' : 'webm';
    const key = `recording-${revision}.${ext}`;
    const handle = await open(
      join(await privateRoot(this.root), key),
      constants.O_WRONLY |
        constants.O_CREAT |
        constants.O_EXCL |
        constants.O_NOFOLLOW,
      0o600,
    );
    try {
      await handle.writeFile(bytes);
    } catch (error) {
      await unlink(join(await privateRoot(this.root), key)).catch(() => {});
      throw error;
    } finally {
      await handle.close();
    }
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
      assetRef !== `recording-${revision}.pending` ||
      !/^[0-9a-f-]{36}$/i.test(revision) ||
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
    const ext = mimeType === 'video/mp4' ? 'mp4' : 'webm';
    const key = `recording-${revision}.${ext}`;
    const path = join(await privateRoot(this.root), key);
    let handle;
    try {
      handle = await open(
        path,
        constants.O_WRONLY |
          constants.O_CREAT |
          constants.O_EXCL |
          constants.O_NOFOLLOW,
        0o600,
      );
      await pipeline(
        validatedVideoStream(stream, size, mimeType, maxBytes),
        handle.createWriteStream(),
        { signal },
      );
    } catch (error) {
      await handle?.close().catch(() => {});
      await unlink(path).catch(() => {});
      if (error instanceof StudentError) throw error;
      throw new StudentError('UNAVAILABLE');
    }
    return {
      assetRef: key,
      fileName: fileName.replace(/[^a-zA-Z0-9._-]/g, '_'),
      mimeType,
      bytes: BigInt(size),
    };
  }

  async inspect(revision: string, assetRef: string | null) {
    if (!/^[0-9a-f-]{36}$/i.test(revision))
      throw new StudentError('INVALID_INPUT');
    const candidates =
      assetRef && fileNamePattern.test(assetRef)
        ? [assetRef]
        : [`recording-${revision}.mp4`, `recording-${revision}.webm`];
    for (const candidate of candidates) {
      const match = fileNamePattern.exec(candidate);
      if (!match || match[1] !== revision) continue;
      let handle;
      try {
        handle = await open(
          join(await privateRoot(this.root), candidate),
          constants.O_RDONLY | constants.O_NOFOLLOW,
        );
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size <= 0 || stat.size > maxBytes)
          throw new StudentError('UNAVAILABLE');
        const header = Buffer.alloc(16);
        await handle.read(header, 0, 16, 0);
        const mimeType = match[2] === 'mp4' ? 'video/mp4' : 'video/webm';
        validatePrivateContent(header, mimeType);
        return {
          ready: true,
          assetRef: candidate,
          fileName: `recording.${match[2]}`,
          mimeType,
          bytes: BigInt(stat.size),
        };
      } catch (error) {
        if (error instanceof StudentError) throw error;
      } finally {
        await handle?.close().catch(() => {});
      }
    }
    return {
      ready: false,
      failed: true,
      assetRef: assetRef || `recording-${revision}.pending`,
    };
  }

  async remove(revision: string, assetRef: string | null) {
    if (!/^[0-9a-f-]{36}$/i.test(revision))
      throw new StudentError('INVALID_INPUT');
    const candidates =
      assetRef && fileNamePattern.test(assetRef)
        ? [assetRef]
        : [`recording-${revision}.mp4`, `recording-${revision}.webm`];
    const base = await privateRoot(this.root);
    for (const candidate of candidates) {
      const match = fileNamePattern.exec(candidate);
      if (!match || match[1] !== revision) continue;
      try {
        await unlink(join(base, candidate));
      } catch (error) {
        if (!(
          error &&
          typeof error === 'object' &&
          'code' in error &&
          error.code === 'ENOENT'
        ))
          throw new StudentError('UNAVAILABLE');
      }
    }
  }

  async deliver(assetRef: string, request: Request) {
    const match = fileNamePattern.exec(assetRef);
    if (!match) throw new StudentError('NOT_FOUND');
    return privateFileResponse(
      request,
      {
        storageKey: assetRef,
        mimeType: match[2] === 'mp4' ? 'video/mp4' : 'video/webm',
        fileName: `recording.${match[2]}`,
        downloadAllowed: false,
      },
      await privateRoot(this.root),
    );
  }
}
